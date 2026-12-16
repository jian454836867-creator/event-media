import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { updateSourceFeedConfig } from './calibrator.ts';
import { compactNegativeFirewall } from './compactor.ts';
import { generateDownstreamProductionPack } from './downstream.ts';
import { runFilteringPipeline } from './evaluator.ts';
import { exportDailyMarkdownReport } from './exporter.ts';
import {
  applyTriageDecision,
  loadBriefs,
  loadFirewall,
  removeFirewallEntry,
  saveBriefs,
  updateBriefTier,
} from './feedback.ts';
import { clearHealthProbeCache, probeSystemHealth } from './health.ts';
import type { DownstreamProductionPack } from './schema.ts';
import {
  clusterSignalsAsync,
  harvestLiveSignalsWithReport,
  injectCustomSignal,
  loadOrSeedSignals,
  loadSourcesConfig,
} from './sources.ts';
import {
  DEFAULT_WB_ROOT,
  isExplicitValidTier,
  isSafeBriefId,
  normalizeDurationTier,
  resolveProjectPath,
  withStorageLock,
  writeJsonAtomic,
} from './utils.ts';

const PORT = Number(process.env.PORT || 4321);
const MAX_BODY_BYTES = 1024 * 1024; // 1 MB 请求体防爆上限

export interface WorkbenchHttpRequest extends AsyncIterable<Buffer | string> {
  method?: string;
  url?: string;
  headers: http.IncomingHttpHeaders;
}

export interface WorkbenchHttpResponse {
  writeHead(statusCode: number, headers?: Record<string, string>): unknown;
  end(chunk?: string | Buffer): unknown;
}

class PayloadTooLargeError extends Error {
  constructor() {
    super('请求体超过 1MB 安全上限');
  }
}

class CrossOriginForbiddenError extends Error {
  constructor(detail: string) {
    super(`拒绝跨站状态变更请求 (${detail})`);
  }
}

class UnsupportedContentTypeError extends Error {
  constructor() {
    super('修改接口必须携带 Content-Type: application/json 请求头');
  }
}

function assertLocalSameOrigin(req: WorkbenchHttpRequest): void {
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (secFetchSite === 'cross-site') {
    throw new CrossOriginForbiddenError('Sec-Fetch-Site=cross-site');
  }

  const origin = String(req.headers.origin || '').trim();
  if (origin) {
    const parts = origin.split([':', '/', '/'].join(''));
    const hostPort = (parts[1] || '').split('/')[0];
    const hostOnly = hostPort.split(':')[0].toLowerCase();
    if (hostOnly !== '127.0.0.1' && hostOnly !== 'localhost') {
      throw new CrossOriginForbiddenError(`非法 Origin: ${origin}`);
    }
  }
}

async function readJsonBody(req: WorkbenchHttpRequest): Promise<Record<string, unknown>> {
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (!ct.includes('application/json')) {
    throw new UnsupportedContentTypeError();
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new PayloadTooLargeError();
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf-8');
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

function sendJson(res: WorkbenchHttpResponse, status: number, payload: unknown) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

async function refreshPendingCardsWithFirewall() {
  const firewall = await loadFirewall();
  const signals = await loadOrSeedSignals();
  const clusters = await clusterSignalsAsync(signals);
  const incoming = await runFilteringPipeline(clusters, firewall);
  const briefs = await saveBriefs(incoming, { preserveDecisions: true });
  await exportDailyMarkdownReport(briefs);
  return { firewall, briefs };
}

function resolveOptionalWbRoot(): string | undefined {
  if (process.env.CONFLICTLENS_WB_ROOT) {
    return path.resolve(process.env.CONFLICTLENS_WB_ROOT);
  }
  // 隔离沙箱自检且未显式指定 CONFLICTLENS_WB_ROOT 时不触碰真实工作区 项目输出/
  if (process.env.CONFLICTLENS_DATA_DIR) {
    return undefined;
  }
  return DEFAULT_WB_ROOT;
}

export async function handleWorkbenchHttpRequest(
  req: WorkbenchHttpRequest,
  res: WorkbenchHttpResponse
): Promise<void> {
  try {
    const [pathname, queryStr = ''] = (req.url || '/').split('?');
    const params = new URLSearchParams(queryStr);

    if (req.method === 'POST') {
      assertLocalSameOrigin(req);
    }

    if (req.method === 'GET' && pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === 'GET' && pathname === '/') {
      const html = await readFile(resolveProjectPath('public', 'index.html'), 'utf-8');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
      });
      res.end(html);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/state') {
      const fastBriefs = await loadBriefs();
      if (fastBriefs.length > 0) {
        const [firewall, feeds] = await Promise.all([
          loadFirewall(),
          loadSourcesConfig(),
        ]);
        sendJson(res, 200, { briefs: fastBriefs, firewall, feeds });
        return;
      }
      const state = await withStorageLock(async () => {
        let briefs = await loadBriefs();
        const firewall = await loadFirewall();
        if (briefs.length === 0) {
          const signals = await loadOrSeedSignals();
          const clusters = await clusterSignalsAsync(signals);
          const incoming = await runFilteringPipeline(clusters, firewall);
          briefs = await saveBriefs(incoming, { preserveDecisions: true });
          await exportDailyMarkdownReport(briefs);
        }
        const feeds = await loadSourcesConfig();
        return { briefs, firewall, feeds };
      });
      sendJson(res, 200, state);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/health') {
      const mode = params.get('mode') === 'quick' ? 'quick' : 'deep';
      const force = params.get('force') === '1' || params.get('force') === 'true';
      const health = await probeSystemHealth({
        wbRoot: resolveOptionalWbRoot(),
        mode,
        force,
      });
      sendJson(res, 200, { ok: true, health });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/sources') {
      const feeds = await loadSourcesConfig();
      sendJson(res, 200, { ok: true, feeds });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/sources/update') {
      const body = await readJsonBody(req);
      const feedId = String(body.feedId || '').trim();
      if (!feedId) {
        sendJson(res, 400, { error: '缺少 feedId 参数' });
        return;
      }
      const result = await withStorageLock(async () => {
        const updated = await updateSourceFeedConfig({
          feedId,
          enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
          path: body.path ? String(body.path) : undefined,
          host: body.host ? String(body.host) : undefined,
          baselineMedianMetric:
            body.baselineMedianMetric !== undefined
              ? Number(body.baselineMedianMetric)
              : undefined,
          outlierMultiplier:
            body.outlierMultiplier !== undefined
              ? Number(body.outlierMultiplier)
              : undefined,
        });
        const feeds = await loadSourcesConfig();
        return { updated, feeds };
      });
      sendJson(res, 200, { ok: true, ...result });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/briefs/tier') {
      const body = await readJsonBody(req);
      const briefId = String(body.briefId || '').trim();
      const tier = String(body.tier || '').trim();
      const payload = await withStorageLock(async () => {
        const out = await updateBriefTier(briefId, tier, {
          wbRoot: resolveOptionalWbRoot(),
        });
        const briefs = await loadBriefs();
        return { ok: true, ...out, briefs };
      });
      sendJson(res, 200, payload);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/downstream') {
      const briefId = (params.get('briefId') || '').trim();
      const rawTierParam = (params.get('tier') || '').trim();
      if (!isSafeBriefId(briefId)) {
        sendJson(res, 400, { error: '非法的 briefId 参数' });
        return;
      }
      const briefs = await loadBriefs();
      const card = briefs.find((b) => b.id === briefId);
      if (!card) {
        sendJson(res, 404, { error: `未找到卡片 ${briefId}` });
        return;
      }

      const effectiveTier = isExplicitValidTier(rawTierParam)
        ? normalizeDurationTier(rawTierParam)
        : normalizeDurationTier(card.recommendedTier);

      if (card.status === 'approved') {
        const jsonPath = resolveProjectPath(
          'output',
          'approved',
          `${briefId}-production-pack.json`
        );
        try {
          const cached = JSON.parse(
            await readFile(jsonPath, 'utf-8')
          ) as DownstreamProductionPack;
          if (
            cached.targetTier === effectiveTier &&
            cached.workingTitle === card.workingTitle
          ) {
            sendJson(res, 200, { ok: true, pack: cached });
            return;
          }
        } catch {
          // 缓存不存在或过期，重新生成
        }
        const pack = await withStorageLock(async () => {
          const generated = await generateDownstreamProductionPack(card, {
            persistToDisk: true,
            overrideTier: effectiveTier,
          });
          return generated.pack;
        });
        sendJson(res, 200, { ok: true, pack });
        return;
      }

      const preview = await generateDownstreamProductionPack(card, {
        persistToDisk: false,
        overrideTier: effectiveTier,
      });
      sendJson(res, 200, { ok: true, pack: preview.pack });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/run-pipeline') {
      const payload = await withStorageLock(async () => {
        const firewall = await loadFirewall();
        const signals = await loadOrSeedSignals();
        const clusters = await clusterSignalsAsync(signals);
        const incoming = await runFilteringPipeline(clusters, firewall);
        const briefs = await saveBriefs(incoming, { preserveDecisions: true });
        const reportPath = await exportDailyMarkdownReport(briefs);
        return { ok: true, briefs, firewall, reportPath };
      });
      sendJson(res, 200, payload);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/harvest-and-filter') {
      const { signals: live, diagnostics } = await harvestLiveSignalsWithReport();
      clearHealthProbeCache();
      const payload = await withStorageLock(async () => {
        const signals = live.length > 0 ? live : await loadOrSeedSignals();
        const firewall = await loadFirewall();
        const clusters = await clusterSignalsAsync(signals);
        const incoming = await runFilteringPipeline(clusters, firewall);
        const briefs = await saveBriefs(incoming, { preserveDecisions: true });
        const reportPath = await exportDailyMarkdownReport(briefs);
        return {
          ok: true,
          harvestedLiveCount: live.length,
          diagnostics,
          briefs,
          firewall,
          reportPath,
        };
      });
      sendJson(res, 200, payload);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/signals/inject') {
      const body = await readJsonBody(req);
      const validTiers = new Set([
        'high_potential',
        'public_sentiment',
        'outlier_benchmark',
      ]);
      const rawTier = String(body.tier || 'high_potential');
      const tier = (validTiers.has(rawTier) ? rawTier : 'high_potential') as
        | 'high_potential'
        | 'public_sentiment'
        | 'outlier_benchmark';

      const payload = await withStorageLock(async () => {
        const signal = await injectCustomSignal({
          tier,
          title: String(body.title || ''),
          summary: String(body.summary || ''),
          url: body.url ? String(body.url) : undefined,
          controversyOrDelta: body.controversyOrDelta
            ? String(body.controversyOrDelta)
            : undefined,
          outlierRatio:
            body.outlierRatio !== undefined ? Number(body.outlierRatio) : undefined,
        });
        const { firewall, briefs } = await refreshPendingCardsWithFirewall();
        return { ok: true, signal, briefs, firewall };
      });
      sendJson(res, 200, payload);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/triage') {
      const body = await readJsonBody(req);
      const briefId = String(body.briefId || '').trim();
      if (!isSafeBriefId(briefId)) {
        sendJson(res, 400, { error: '非法的 briefId 参数' });
        return;
      }
      const payload = await withStorageLock(async () => {
        const outcome = await applyTriageDecision({
          briefId,
          action: String(body.action || ''),
          overrideTier: body.overrideTier ? String(body.overrideTier) : undefined,
          rejectCategory: body.rejectCategory ? String(body.rejectCategory) : undefined,
          rejectReason: body.rejectReason ? String(body.rejectReason) : undefined,
          blockedKeywords: Array.isArray(body.blockedKeywords)
            ? body.blockedKeywords.map(String)
            : undefined,
          wbRoot: resolveOptionalWbRoot(),
          launchSession: body.launchSession === true,
        });
        const briefs = await loadBriefs();
        const firewall = await loadFirewall();
        return { ok: true, ...outcome, briefs, firewall };
      });
      sendJson(res, 200, payload);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/firewall/compact') {
      const payload = await withStorageLock(async () => {
        const firewall = await loadFirewall();
        const result = await compactNegativeFirewall(firewall, true);
        return {
          ok: true,
          compactedCount: result.compactedCount,
          newStandingRules: result.newStandingRules,
          firewall: result.updatedFirewall,
        };
      });
      sendJson(res, 200, payload);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/firewall/add') {
      const body = await readJsonBody(req);
      const payload = await withStorageLock(async () => {
        const fw = await loadFirewall();
        const newRule = body.rule ? String(body.rule).trim() : '';
        const newKw = body.keyword ? String(body.keyword).trim() : '';

        if (newRule && !fw.standingNegativeRules.includes(newRule)) {
          fw.standingNegativeRules.push(newRule);
        }
        if (newKw && !fw.globalLexicalBlacklist.includes(newKw)) {
          fw.globalLexicalBlacklist.push(newKw);
        }
        fw.updatedAt = new Date().toISOString();
        await writeJsonAtomic(
          resolveProjectPath('data', 'rejected_patterns.json'),
          fw
        );
        const { firewall, briefs } = await refreshPendingCardsWithFirewall();
        return { ok: true, firewall, briefs };
      });
      sendJson(res, 200, payload);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/firewall/remove') {
      const body = await readJsonBody(req);
      const payload = await withStorageLock(async () => {
        await removeFirewallEntry({
          standingRuleIndex:
            body.standingRuleIndex !== undefined
              ? Number(body.standingRuleIndex)
              : undefined,
          blacklistWord: body.blacklistWord ? String(body.blacklistWord) : undefined,
        });
        const { firewall, briefs } = await refreshPendingCardsWithFirewall();
        return { ok: true, firewall, briefs };
      });
      sendJson(res, 200, payload);
      return;
    }

    sendJson(res, 404, { error: 'Not Found' });
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      sendJson(res, 413, { error: err.message });
      return;
    }
    if (err instanceof CrossOriginForbiddenError) {
      sendJson(res, 403, { error: err.message });
      return;
    }
    if (err instanceof UnsupportedContentTypeError) {
      sendJson(res, 415, { error: err.message });
      return;
    }
    const msg = err instanceof Error ? err.message : String(err);
    const isClientErr =
      msg.includes('无效的审稿动作') ||
      msg.includes('无效的时长档位') ||
      msg.includes('非法') ||
      msg.includes('未找到选题卡片') ||
      msg.includes('未找到信源') ||
      msg.includes('手动投喂线索需要') ||
      msg.includes('baselineMedianMetric') ||
      msg.includes('outlierMultiplier') ||
      err instanceof SyntaxError;
    sendJson(res, isClientErr ? 400 : 500, { error: msg });
  }
}

export function createWorkbenchServer() {
  return http.createServer((req, res) => {
    void handleWorkbenchHttpRequest(req, res);
  });
}

const isDirectEntry =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectEntry) {
  const server = createWorkbenchServer();
  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `端口 ${PORT} 已被占用，请关闭已有进程或使用新端口启动：PORT=${PORT + 1} npm run ui`
      );
    } else {
      console.error('审阅台服务异常:', err.message);
    }
    process.exit(1);
  });
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`ConflictLens v2.3 本地独立审阅工作台已启动 -> 127.0.0.1:${PORT}`);
    console.log(
      '快捷键支持：[A] 立项建题并生成 Scene IR | [S] 暂存 | [R] 毙掉并训练品味防火墙 | [U] 撤销回滚'
    );
  });
}
