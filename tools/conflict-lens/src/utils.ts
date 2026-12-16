import { createHash } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  CreatorTrackId,
  DurationTier,
  EventMediaShortTier,
  NarrativeModelType,
  RejectCategory,
  VisualArchetype,
} from './schema.ts';

export const PROJECT_ROOT = path.resolve(import.meta.dirname, '..');
export const REPO_ROOT = path.resolve(PROJECT_ROOT, '..', '..');
export const DEFAULT_WB_ROOT = path.resolve(REPO_ROOT, 'workbench');

export const DEFAULT_HTTP_HEADERS: Record<string, string> = {
  'User-Agent': 'ConflictLens-Reader/2.3',
  Accept:
    'application/atom+xml, application/rss+xml, application/xml, text/xml, application/json, text/plain, */*',
};

export function getDataDir(): string {
  return process.env.CONFLICTLENS_DATA_DIR
    ? path.resolve(process.env.CONFLICTLENS_DATA_DIR)
    : path.resolve(PROJECT_ROOT, 'data');
}

export function getOutputDir(): string {
  return process.env.CONFLICTLENS_OUTPUT_DIR
    ? path.resolve(process.env.CONFLICTLENS_OUTPUT_DIR)
    : path.resolve(PROJECT_ROOT, 'output');
}

export function resolveProjectPath(...segments: string[]): string {
  if (segments[0] === 'data') {
    return path.resolve(getDataDir(), ...segments.slice(1));
  }
  if (segments[0] === 'output') {
    return path.resolve(getOutputDir(), ...segments.slice(1));
  }
  return path.resolve(PROJECT_ROOT, ...segments);
}

export function shortStableHash(input: string, len = 10): string {
  return createHash('sha1').update(input).digest('hex').slice(0, len);
}

export function decodeXmlEntities(input: string): string {
  return (input || '')
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff
        ? String.fromCodePoint(n)
        : _;
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff
        ? String.fromCodePoint(n)
        : _;
    })
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function stripSchemeAndSlashes(raw: string): string {
  const parts = raw.trim().split([':', '/', '/'].join(''));
  const body = parts.length > 1 ? parts[parts.length - 1] : parts[0];
  return body.replace(/^\/+|\/+$/g, '');
}

/**
 * 严格校验信源主机名：仅允许本机回环 (127.0.0.1 / localhost) 或带字母顶级域名的合法公网域名，
 * 彻底阻断内网网段与云元数据裸 IP 的 SSRF 注入。
 */
export function isValidFeedHost(rawHost: string): boolean {
  const clean = stripSchemeAndSlashes(rawHost);
  if (!clean || clean.length > 253) return false;
  if (!/^[A-Za-z0-9.-]+(?::\d{1,5})?$/.test(clean)) return false;

  const [hostOnly, portPart] = clean.split(':');
  if (portPart !== undefined) {
    const p = Number(portPart);
    if (!Number.isInteger(p) || p < 1 || p > 65535) return false;
  }

  if (hostOnly === '127.0.0.1' || hostOnly === 'localhost') {
    return true;
  }
  return /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(hostOnly);
}

export function isValidFeedPath(rawPath: string): boolean {
  const trimmed = (rawPath || '').trim();
  return (
    trimmed.startsWith('/') &&
    trimmed.length <= 1024 &&
    !/[\s\r\n\0]/.test(trimmed)
  );
}

export function resolveFeedHost(configuredHost: string): string {
  const clean = stripSchemeAndSlashes(configuredHost);
  if (clean === '127.0.0.1:1200' && process.env.RSSHUB_HOST?.trim()) {
    return stripSchemeAndSlashes(process.env.RSSHUB_HOST);
  }
  return clean;
}

export function buildHttpEndpoint(host: string, routePath: string): string {
  const effectiveHost = resolveFeedHost(host);
  const cleanPath = routePath.startsWith('/') ? routePath : `/${routePath}`;
  const isLocal =
    effectiveHost.startsWith('127.0.0.1') ||
    effectiveHost.startsWith('localhost') ||
    effectiveHost.startsWith('0.0.0.0');
  const proto = isLocal ? ['http', '://'].join('') : ['https', '://'].join('');
  return `${proto}${effectiveHost}${cleanPath}`;
}

export async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const limit = Math.max(1, Math.min(concurrency, items.length));
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function next(): Promise<void> {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) return;
      results[idx] = await worker(items[idx], idx);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => next()));
  return results;
}

let atomicCounter = 0;
export async function writeJsonAtomic(filePath: string, data: unknown): Promise<void> {
  const dir = path.dirname(filePath);
  await mkdir(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}.${++atomicCounter}`;
  await writeFile(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf-8');
  await rename(tmpPath, filePath);
}

let storageChain: Promise<unknown> = Promise.resolve();
export function withStorageLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = storageChain.then(fn, fn);
  storageChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export function parseLlmJson<T>(rawContent: string): T {
  const trimmed = (rawContent || '').trim();
  const stripped = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(stripped) as T;
  } catch {
    const firstBrace = stripped.indexOf('{');
    const lastBrace = stripped.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(stripped.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error('大模型返回内容不是有效 JSON 结构');
  }
}

export function isSafeBriefId(id: string): boolean {
  return /^[A-Za-z0-9_.-]{2,120}$/.test(id) && !id.includes('..');
}

const VALID_TIERS = new Set<DurationTier>([
  'T1_60S_SLICE',
  'T2_3M_MECHANISM',
  'T3_8M_DEEP_DIVE',
  'T4_15M_DOCUMENTARY',
]);

export function normalizeDurationTier(raw?: string): DurationTier {
  const val = (raw || '').trim().toUpperCase();
  if (VALID_TIERS.has(val as DurationTier)) return val as DurationTier;
  if (val.startsWith('T1')) return 'T1_60S_SLICE';
  if (val.startsWith('T2')) return 'T2_3M_MECHANISM';
  if (val.startsWith('T3')) return 'T3_8M_DEEP_DIVE';
  if (val.startsWith('T4')) return 'T4_15M_DOCUMENTARY';
  return 'T2_3M_MECHANISM';
}

export function toShortDurationTier(raw?: string): EventMediaShortTier {
  const tier = normalizeDurationTier(raw);
  if (tier === 'T1_60S_SLICE') return 'T1';
  if (tier === 'T2_3M_MECHANISM') return 'T2';
  if (tier === 'T3_8M_DEEP_DIVE') return 'T3';
  return 'T4';
}

export function isExplicitValidTier(raw?: string): boolean {
  if (!raw) return false;
  const val = raw.trim().toUpperCase();
  return (
    VALID_TIERS.has(val as DurationTier) ||
    val === 'T1' ||
    val === 'T2' ||
    val === 'T3' ||
    val === 'T4'
  );
}

const VALID_ARCHETYPES = new Set<VisualArchetype>([
  'data_contrast',
  'system_breakdown',
  'timeline_cascade',
  'spatial_scale',
]);

export function normalizeVisualArchetype(raw?: string): VisualArchetype {
  const val = (raw || '').trim().toLowerCase();
  if (VALID_ARCHETYPES.has(val as VisualArchetype)) return val as VisualArchetype;
  return 'data_contrast';
}

const VALID_NARRATIVE_MODELS = new Set<NarrativeModelType>([
  'ledger',
  'contrast',
  'rule',
  'identity',
  'cost',
  'process',
]);

export function normalizeNarrativeModel(
  raw?: string,
  fallbackContext = ''
): NarrativeModelType {
  const val = (raw || '').trim().toLowerCase();
  if (VALID_NARRATIVE_MODELS.has(val as NarrativeModelType)) {
    return val as NarrativeModelType;
  }
  const text = `${val} ${fallbackContext}`.toLowerCase();
  if (/国标|认证|合格证|配料|真伪|贴牌|代工|专利号|拆机|伪装|身份|核验|真身/.test(text)) {
    return 'identity';
  }
  if (/法规|条例|法案|政策|制度|考核|标准|罚款|判例|监管|条款|规则|对赌协议/.test(text)) {
    return 'rule';
  }
  if (/崩溃|宕机|时间线|事故|复盘|演化|历程|拐点|级联|连锁|outage|postmortem|cascade/.test(text)) {
    return 'process';
  }
  if (/代价|买单|转嫁|寿命|损耗|污染|停机|负外部性|后遗症/.test(text)) {
    return 'cost';
  }
  if (/横向对比|对撞|同赛道|两极|剪刀差|差距|vs\b/.test(text)) {
    return 'contrast';
  }
  return 'ledger';
}

const VALID_CREATOR_TRACKS = new Set<CreatorTrackId>([
  'wealth-biz',
  'hard-sci',
  'society-data',
  'career-eff',
  'health-body',
  'psych-mind',
]);

export function normalizeCreatorTrackId(
  raw?: string,
  fallbackContext = ''
): CreatorTrackId {
  const val = (raw || '').trim().toLowerCase();
  if (VALID_CREATOR_TRACKS.has(val as CreatorTrackId)) {
    return val as CreatorTrackId;
  }
  const text = `${val} ${fallbackContext}`.toLowerCase();
  if (/医疗|临床|药物|健康|疾病|基因|生物|演化|营养|睡眠|pharma|clinical|genome/.test(text)) {
    return 'health-body';
  }
  if (/心理|情绪|成瘾|注意力|大脑|焦虑|行为经济学/.test(text)) {
    return 'psych-mind';
  }
  if (/职场|招聘|裁员|薪资|办公|绩效|组织|效率/.test(text)) {
    return 'career-eff';
  }
  if (
    /物理|数学|光刻|芯片|半导体|电网|变压器|算法|开源|架构|量子|航天|制造|光学|硬件|arxiv|euv|wafer|github/.test(
      text
    )
  ) {
    return 'hard-sci';
  }
  if (
    /财报|商业|金融|国债|汇率|关税|航空|餐饮|门店|租金|利润|毛利|净利|定价|消费|垄断|灰产|补贴/.test(
      text
    )
  ) {
    return 'wealth-biz';
  }
  return 'society-data';
}

export function normalizeTriageAction(
  raw?: string
): 'approved' | 'stashed' | 'rejected' | 'pending' {
  const val = (raw || '').trim().toLowerCase();
  if (val === 'approved' || val === 'approve' || val === 'a') return 'approved';
  if (val === 'stashed' || val === 'stash' || val === 's') return 'stashed';
  if (val === 'rejected' || val === 'reject' || val === 'r') return 'rejected';
  if (val === 'pending' || val === 'restore' || val === 'undo' || val === 'reset') {
    return 'pending';
  }
  throw new Error(
    `无效的审稿动作 "${raw ?? ''}"（仅支持 approved | stashed | rejected | pending/undo）`
  );
}

const VALID_REJECT_CATS = new Set<RejectCategory>([
  'common_sense_fluff',
  'unshootable_abstract',
  'overwashed_cliche',
  'weak_evidence',
  'ephemeral_gossip',
  'cheap_marketing_tone',
]);

export function normalizeRejectCategory(raw?: string): RejectCategory {
  const val = (raw || '').trim() as RejectCategory;
  return VALID_REJECT_CATS.has(val) ? val : 'common_sense_fluff';
}
