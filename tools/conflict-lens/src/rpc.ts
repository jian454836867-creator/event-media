import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  getAgentConversationState,
  probeBridgeHealth,
} from '../../shared/agy-bridge.mjs';
import {
  calibrateBenchmarkMedians,
  resolvePendingBilibiliViaRsshub,
  updateSourceFeedConfig,
} from './calibrator.ts';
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
import { getPublicLlmApiStatus, saveLocalLlmConfig } from './llm-config.ts';
import { clearHealthProbeCache, probeSystemHealth } from './health.ts';
import {
  annotateCardsWithHistoryOverlap,
  createManualEpisode,
  listHistoryTopics,
  recordHistoryTopicOutcome,
  startTopicProductionSession,
} from './promote-bridge.ts';
import type { DownstreamProductionPack, SourceTier } from './schema.ts';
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

async function refreshPendingCardsWithFirewall(wbRoot: string) {
  const firewall = await loadFirewall();
  const signals = await loadOrSeedSignals();
  const clusters = await clusterSignalsAsync(signals);
  const incoming = await runFilteringPipeline(clusters, firewall);
  const saved = await saveBriefs(incoming, { preserveDecisions: true });
  const briefs = annotateCardsWithHistoryOverlap(saved, wbRoot);
  await exportDailyMarkdownReport(briefs);
  return { firewall, briefs };
}

async function buildFullStatePayload(wbRoot: string) {
  const fastBriefs = await loadBriefs();
  if (fastBriefs.length > 0) {
    const [firewall, feeds, bridgeStatus] = await Promise.all([
      loadFirewall(),
      loadSourcesConfig(),
      probeBridgeHealth(),
    ]);
    return {
      briefs: annotateCardsWithHistoryOverlap(fastBriefs, wbRoot),
      firewall,
      feeds,
      topics: listHistoryTopics(wbRoot),
      apiStatus: getPublicLlmApiStatus(),
      bridgeStatus,
    };
  }

  return withStorageLock(async () => {
    let briefs = await loadBriefs();
    const firewall = await loadFirewall();
    if (briefs.length === 0) {
      const signals = await loadOrSeedSignals();
      const clusters = await clusterSignalsAsync(signals);
      const incoming = await runFilteringPipeline(clusters, firewall);
      briefs = await saveBriefs(incoming, { preserveDecisions: true });
      await exportDailyMarkdownReport(briefs);
    }
    const [feeds, bridgeStatus] = await Promise.all([
      loadSourcesConfig(),
      probeBridgeHealth(),
    ]);
    return {
      briefs: annotateCardsWithHistoryOverlap(briefs, wbRoot),
      firewall,
      feeds,
      topics: listHistoryTopics(wbRoot),
      apiStatus: getPublicLlmApiStatus(),
      bridgeStatus,
    };
  });
}

export interface RpcDispatchInput {
  route: string;
  root?: string;
  body?: Record<string, unknown>;
  query?: Record<string, string>;
}

export async function dispatch({
  route,
  root,
  body = {},
  query = {},
}: RpcDispatchInput): Promise<unknown> {
  const wbRoot = root ? path.resolve(root) : DEFAULT_WB_ROOT;

  if (route === '/state') {
    return buildFullStatePayload(wbRoot);
  }

  if (route === '/health') {
    const mode = query.mode === 'quick' ? 'quick' : 'deep';
    const force = query.force === '1' || query.force === 'true' || body.force === true;
    const health = await probeSystemHealth({ wbRoot, mode, force });
    return { ok: true, health };
  }

  if (route === '/api-config-get') {
    return getPublicLlmApiStatus();
  }

  if (route === '/api-config') {
    const apiStatus = saveLocalLlmConfig({
      provider: typeof body.provider === 'string' ? body.provider : undefined,
      apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
      baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : undefined,
      model: typeof body.model === 'string' ? body.model : undefined,
      clearApiKey: body.clearApiKey === true,
    });
    clearHealthProbeCache();
    return { ok: true, apiStatus };
  }

  if (route === '/agent-status') {
    const conversationId = String(query.conversationId || '').trim();
    const [agent, bridgeStatus] = await Promise.all([
      getAgentConversationState(conversationId),
      probeBridgeHealth(),
    ]);
    return {
      agent,
      topics: listHistoryTopics(wbRoot),
      bridgeStatus,
    };
  }

  if (route === '/sources') {
    const feeds = await loadSourcesConfig();
    return { ok: true, feeds };
  }

  if (route === '/sources/update') {
    const feedId = String(body.feedId || '').trim();
    if (!feedId) throw new Error('缺少 feedId 参数');
    return withStorageLock(async () => {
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
      return { ok: true, updated, feeds };
    });
  }

  if (route === '/sources/calibrate') {
    return withStorageLock(async () => {
      const resolved = await resolvePendingBilibiliViaRsshub();
      const cal = await calibrateBenchmarkMedians();
      const feeds = await loadSourcesConfig();
      return { ok: true, resolved, ...cal, feeds };
    });
  }

  if (route === '/downstream') {
    const briefId = String(query.briefId || '').trim();
    const rawTierParam = String(query.tier || '').trim();
    if (!isSafeBriefId(briefId)) {
      throw new Error('非法的 briefId 参数');
    }
    const briefs = await loadBriefs();
    const card = briefs.find((b) => b.id === briefId);
    if (!card) {
      throw new Error(`未找到选题卡片: ${briefId}`);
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
          return { ok: true, pack: cached };
        }
      } catch {
        // 重新生成
      }
      const pack = await withStorageLock(async () => {
        const generated = await generateDownstreamProductionPack(card, {
          persistToDisk: true,
          overrideTier: effectiveTier,
        });
        return generated.pack;
      });
      return { ok: true, pack };
    }

    const preview = await generateDownstreamProductionPack(card, {
      persistToDisk: false,
      overrideTier: effectiveTier,
    });
    return { ok: true, pack: preview.pack };
  }

  if (route === '/briefs/tier') {
    const briefId = String(body.briefId || '').trim();
    const tier = String(body.tier || '').trim();
    return withStorageLock(async () => {
      const out = await updateBriefTier(briefId, tier, { wbRoot });
      const briefs = annotateCardsWithHistoryOverlap(await loadBriefs(), wbRoot);
      return {
        ok: true,
        ...out,
        briefs,
        topics: listHistoryTopics(wbRoot),
      };
    });
  }

  if (route === '/run-pipeline') {
    return withStorageLock(async () => {
      const firewall = await loadFirewall();
      const signals = await loadOrSeedSignals();
      const clusters = await clusterSignalsAsync(signals);
      const incoming = await runFilteringPipeline(clusters, firewall);
      const saved = await saveBriefs(incoming, { preserveDecisions: true });
      const briefs = annotateCardsWithHistoryOverlap(saved, wbRoot);
      const reportPath = await exportDailyMarkdownReport(briefs);
      return {
        ok: true,
        briefs,
        firewall,
        reportPath,
        topics: listHistoryTopics(wbRoot),
      };
    });
  }

  if (route === '/harvest-and-filter') {
    const { signals: live, diagnostics } = await harvestLiveSignalsWithReport();
    clearHealthProbeCache();
    return withStorageLock(async () => {
      const signals = live.length > 0 ? live : await loadOrSeedSignals();
      const firewall = await loadFirewall();
      const clusters = await clusterSignalsAsync(signals);
      const incoming = await runFilteringPipeline(clusters, firewall);
      const saved = await saveBriefs(incoming, { preserveDecisions: true });
      const briefs = annotateCardsWithHistoryOverlap(saved, wbRoot);
      const reportPath = await exportDailyMarkdownReport(briefs);
      return {
        ok: true,
        harvestedLiveCount: live.length,
        diagnostics,
        briefs,
        firewall,
        reportPath,
        topics: listHistoryTopics(wbRoot),
      };
    });
  }

  if (route === '/signals/inject') {
    const validTiers = new Set<SourceTier>([
      'high_potential',
      'public_sentiment',
      'outlier_benchmark',
    ]);
    const rawTier = String(body.tier || 'high_potential');
    const tier: SourceTier = validTiers.has(rawTier as SourceTier)
      ? (rawTier as SourceTier)
      : 'high_potential';

    return withStorageLock(async () => {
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
      const { firewall, briefs } = await refreshPendingCardsWithFirewall(wbRoot);
      return { ok: true, signal, briefs, firewall };
    });
  }

  if (route === '/triage') {
    const briefId = String(body.briefId || '').trim();
    if (!isSafeBriefId(briefId)) {
      throw new Error('非法的 briefId 参数');
    }
    return withStorageLock(async () => {
      const outcome = await applyTriageDecision({
        briefId,
        action: String(body.action || ''),
        overrideTier: body.overrideTier ? String(body.overrideTier) : undefined,
        customTitle: body.customTitle ? String(body.customTitle) : undefined,
        rejectCategory: body.rejectCategory ? String(body.rejectCategory) : undefined,
        rejectReason: body.rejectReason ? String(body.rejectReason) : undefined,
        blockedKeywords: Array.isArray(body.blockedKeywords)
          ? body.blockedKeywords.map(String)
          : undefined,
        wbRoot,
        launchSession: body.launchSession === true,
      });
      const briefs = annotateCardsWithHistoryOverlap(await loadBriefs(), wbRoot);
      const firewall = await loadFirewall();
      return {
        ok: true,
        ...outcome,
        briefs,
        firewall,
        topics: listHistoryTopics(wbRoot),
      };
    });
  }

  if (route === '/firewall/compact') {
    return withStorageLock(async () => {
      const firewall = await loadFirewall();
      const result = await compactNegativeFirewall(firewall, true);
      return {
        ok: true,
        compactedCount: result.compactedCount,
        newStandingRules: result.newStandingRules,
        firewall: result.updatedFirewall,
      };
    });
  }

  if (route === '/firewall/add') {
    return withStorageLock(async () => {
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
      const { firewall, briefs } = await refreshPendingCardsWithFirewall(wbRoot);
      return { ok: true, firewall, briefs };
    });
  }

  if (route === '/firewall/remove') {
    return withStorageLock(async () => {
      await removeFirewallEntry({
        standingRuleIndex:
          body.standingRuleIndex !== undefined
            ? Number(body.standingRuleIndex)
            : undefined,
        blacklistWord: body.blacklistWord ? String(body.blacklistWord) : undefined,
      });
      const { firewall, briefs } = await refreshPendingCardsWithFirewall(wbRoot);
      return { ok: true, firewall, briefs };
    });
  }

  if (route === '/manual-create') {
    const title = String(body.title || '').trim();
    const durationTier = body.durationTier ? String(body.durationTier) : undefined;
    const launchSession = body.launchSession !== false;
    const res = await createManualEpisode({
      title,
      wbRoot,
      durationTier,
      launchSession,
    });
    return {
      ok: true,
      ...res,
      topics: listHistoryTopics(wbRoot),
    };
  }

  if (route === '/start-topic') {
    const topicId = String(body.topicId || '').trim();
    const res = await startTopicProductionSession({ topicId, wbRoot });
    return {
      ...res,
      topics: listHistoryTopics(wbRoot),
    };
  }

  if (route === '/topic-outcome') {
    const topicId = String(body.topicId || '').trim();
    const outcome = String(body.outcome || '').trim();
    const res = recordHistoryTopicOutcome({ topicId, outcome, wbRoot });
    return {
      ok: true,
      ...res,
      topics: listHistoryTopics(wbRoot),
    };
  }

  throw new Error(`未知接口：${route}`);
}

const isMain =
  Boolean(process.argv[1]) &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  const input = raw ? (JSON.parse(raw) as RpcDispatchInput) : { route: '/state' };
  dispatch(input)
    .then((data) => {
      process.stdout.write(JSON.stringify({ ok: true, data }));
    })
    .catch((err) => {
      process.stdout.write(
        JSON.stringify({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        })
      );
      process.exitCode = 1;
    });
}
