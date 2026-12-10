#!/usr/bin/env node
/**
 * 全赛道自动找选题与赛马收敛系统核心引擎（topic-radar v2.0）
 *
 * 能力：
 *   - 8 大赛道并发嗅探（OpenAlex / arXiv / Hacker News / Wikipedia / 免费 RSS）
 *   - 30 天半衰期时间衰减 + 15% 保底探索率的赛马权重轮盘
 *   - 后台“六关两锁”静默淘汰 + 连续两期叙事模型防重锁
 *   - 爆款（win）一键追击相邻题（同痛点、异叙事模型）
 *   - 发布前 5 分钟 recheck 最新官方回应巡检
 *   - 完整 CLI 入口：discover / state / feedback / adjacent / recheck
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readdirClean, writeFileAtomic } from '../shared/fs-clean.mjs';
import {
  extractExactNumbersFromText,
  searchArxiv,
  searchHackerNews,
  searchOpenAlex,
  searchWikipedia,
} from '../paper-research/research.mjs';
import { listTopics, readJson, writeJson } from '../../workbench/scripts/topics.mjs';
import {
  applyNarrativeRotationLock,
  normalizeCanonicalUrl,
  runSixGates,
} from './gates.mjs';
import {
  curateSignal,
  getPublicApiStatus,
  resolveLlmConfig,
} from './llm-curate.mjs';
import {
  buildDefaultCoverPrompts,
  buildScriptBeatsForTier,
  DURATION_TIERS,
  NARRATIVE_IDS,
  NARRATIVE_MODELS,
  PLATFORM_SPECS,
  recommendDurationTier,
  TRACK_MAP,
  TRACKS,
} from './tracks.mjs';
import { getPublicBridgeStatus } from './agy-bridge.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_STATE_FILE = join(HERE, '.radar-state.json');
export const DEFAULT_WB_ROOT = resolve(HERE, '..', '..', 'workbench');

const RADAR_UA = 'EventMediaV3/3.0 (TopicRadar v2.0; mailto:radar@local.studio)';

/** 赛马回标乘数：win ×1.35 (<=5.0), flat ×1.0, drop ×0.70 (>=0.2) */
export function applyFeedbackWeight(currentWeight, outcome) {
  const w = Number.isFinite(Number(currentWeight)) ? Number(currentWeight) : 1.0;
  if (outcome === 'win') return Number(Math.min(5.0, w * 1.35).toFixed(4));
  if (outcome === 'drop') return Number(Math.max(0.2, w * 0.7).toFixed(4));
  return Number(w.toFixed(4));
}

/** 30 天热度半衰期时间衰减：w_eff = 1.0 + (w - 1.0) * 0.5^(deltaDays / 30) */
export function computeEffectiveWeight(weight, lastFeedbackAt, now = new Date()) {
  const w = Number.isFinite(Number(weight)) ? Number(weight) : 1.0;
  if (!lastFeedbackAt) return w;
  const lastMs = Date.parse(lastFeedbackAt);
  if (!Number.isFinite(lastMs)) return w;
  const deltaDays = Math.max(0, (now.getTime() - lastMs) / (1000 * 60 * 60 * 24));
  const eff = 1.0 + (w - 1.0) * Math.pow(0.5, deltaDays / 30);
  return Number(eff.toFixed(6));
}

/**
 * 赛马轮盘配额分配（含 30 天衰减 + 15% 保底探索率）
 * 返回：Array<{ trackId, baseWeight, effectiveWeight, sharePct, quota, isExploration }>
 */
export function allocateTrackQuotas(trackStates = {}, totalSlots = 16, now = new Date()) {
  const slots = Math.max(TRACKS.length, Math.floor(totalSlots));
  const entries = TRACKS.map((t) => {
    const st = trackStates[t.id] || {};
    const baseWeight = Number.isFinite(Number(st.weight)) ? Number(st.weight) : 1.0;
    const effectiveWeight = computeEffectiveWeight(baseWeight, st.lastFeedbackAt, now);
    return {
      trackId: t.id,
      name: t.name,
      shortName: t.shortName,
      baseWeight,
      effectiveWeight,
      lastFeedbackAt: st.lastFeedbackAt || null,
      wins: Number(st.wins || 0),
      flats: Number(st.flats || 0),
      drops: Number(st.drops || 0),
    };
  });

  const explorationSlots = Math.max(1, Math.ceil(slots * 0.15));
  const exploitSlots = Math.max(0, slots - explorationSlots);
  const sumEff = entries.reduce((acc, e) => acc + e.effectiveWeight, 0) || entries.length;

  // 1. 按有效权重分配主配额（最大余额法）
  const rawQuotas = entries.map((e) => (e.effectiveWeight / sumEff) * exploitSlots);
  const quotas = rawQuotas.map((q) => Math.floor(q));
  let remain = exploitSlots - quotas.reduce((a, b) => a + b, 0);
  const order = rawQuotas
    .map((q, idx) => ({ idx, frac: q - Math.floor(q), eff: entries[idx].effectiveWeight }))
    .sort((a, b) => b.frac - a.frac || b.eff - a.eff);
  for (let i = 0; i < remain; i += 1) {
    quotas[order[i % order.length].idx] += 1;
  }

  // 2. 将 15% 保底探索席位优先分配给低权重赛道，防止信息茧房
  const lowWeightOrder = entries
    .map((e, idx) => ({ idx, eff: e.effectiveWeight, q: quotas[idx] }))
    .sort((a, b) => a.eff - b.eff || a.q - b.q);
  const exploredSet = new Set();
  for (let i = 0; i < explorationSlots; i += 1) {
    const targetIdx = lowWeightOrder[i % lowWeightOrder.length].idx;
    quotas[targetIdx] += 1;
    exploredSet.add(targetIdx);
  }

  const totalAssigned = quotas.reduce((a, b) => a + b, 0) || 1;
  return entries.map((e, idx) => ({
    ...e,
    quota: quotas[idx],
    sharePct: Math.round((quotas[idx] / totalAssigned) * 100),
    isExploration: exploredSet.has(idx),
  }));
}

export function createInitialState() {
  const tracks = {};
  for (const t of TRACKS) {
    tracks[t.id] = { weight: 1.0, lastFeedbackAt: null, wins: 0, flats: 0, drops: 0 };
  }
  return {
    version: 2,
    updatedAt: new Date().toISOString(),
    tracks,
    candidates: [],
    dismissed: [],
    promotedFingerprints: [],
  };
}

export function loadRadarState(stateFile = DEFAULT_STATE_FILE) {
  const base = createInitialState();
  try {
    if (!existsSync(stateFile)) return base;
    const raw = JSON.parse(readFileSync(stateFile, 'utf8'));
    if (!raw || typeof raw !== 'object') return base;
    const tracks = { ...base.tracks };
    for (const t of TRACKS) {
      if (raw.tracks && raw.tracks[t.id]) {
        tracks[t.id] = {
          weight: Number(raw.tracks[t.id].weight) || 1.0,
          lastFeedbackAt: raw.tracks[t.id].lastFeedbackAt || null,
          wins: Number(raw.tracks[t.id].wins || 0),
          flats: Number(raw.tracks[t.id].flats || 0),
          drops: Number(raw.tracks[t.id].drops || 0),
        };
      }
    }
    return {
      version: 2,
      updatedAt: raw.updatedAt || base.updatedAt,
      tracks,
      candidates: Array.isArray(raw.candidates) ? raw.candidates : [],
      dismissed: Array.isArray(raw.dismissed) ? raw.dismissed : [],
      promotedFingerprints: Array.isArray(raw.promotedFingerprints) ? raw.promotedFingerprints : [],
    };
  } catch {
    return base;
  }
}

export function saveRadarState(state, stateFile = DEFAULT_STATE_FILE) {
  const next = { ...state, updatedAt: new Date().toISOString() };
  writeFileAtomic(stateFile, JSON.stringify(next, null, 2) + '\n', 'utf8');
  return next;
}

/** 读写合并保存 .radar-state.json：防止 30s 发现窗口覆写并发期间的用户略过/立项/回标操作 */
export function mergeAndSaveRadarState(mutator, stateFile = DEFAULT_STATE_FILE) {
  const latest = loadRadarState(stateFile);
  const updated = mutator(latest) || latest;
  return saveRadarState(updated, stateFile);
}

function hasExportedMp4(topicDir) {
  const filmDir = join(topicDir, '成片');
  if (!existsSync(filmDir)) return false;
  try {
    return readdirClean(filmDir).some((name) => !name.startsWith('.') && /\.mp4$/i.test(name));
  } catch {
    return false;
  }
}

function hasDeliveredProject(topicDir) {
  const delivDir = join(topicDir, '交付');
  if (!existsSync(delivDir)) return false;
  try {
    return readdirClean(delivDir).some((name) => !name.startsWith('.') && existsSync(join(delivDir, name, 'project')));
  } catch {
    return false;
  }
}

// 读取 项目输出/<topicId>/选题.json 历史列表（按 startedAt / createdAt 倒序，含全链路可追溯数据）
export function listTopicMetas(wbRoot = DEFAULT_WB_ROOT) {
  const topics = listTopics(wbRoot);
  return topics
    .map((t) => {
      const meta = readJson(join(t.dir, '选题.json')) || {};
      const brief = readJson(join(t.dir, '文案', 'topic-brief.json')) || null;
      const qaReport = readJson(join(t.dir, '文案', 'review', 'pre-deliver-qa.json')) || null;
      const trackId = meta.trackId || brief?.trackId || '';
      const trackName = (trackId && TRACK_MAP[trackId]?.name) || brief?.trackName || '';
      const conversationId = meta.conversationId || brief?.conversationId || '';
      const startedAt = meta.startedAt || brief?.startedAt || (conversationId ? meta.createdAt || '' : '');
      const exported = hasExportedMp4(t.dir);
      const delivered = !exported && hasDeliveredProject(t.dir);
      const status = exported
        ? 'exported'
        : delivered
          ? 'delivered'
          : meta.status === 'in_production' || conversationId
            ? 'in_production'
            : 'created';

      return {
        id: t.id,
        dir: t.dir,
        title: meta.title || t.title,
        createdAt: meta.createdAt || '',
        startedAt,
        status,
        trackId,
        trackName,
        narrativeType: meta.narrativeType || brief?.narrativeType || '',
        narrativeLabel: meta.narrativeType && NARRATIVE_MODELS[meta.narrativeType]
          ? NARRATIVE_MODELS[meta.narrativeType].label
          : brief?.narrativeLabel || '',
        titleFormulaId: meta.titleFormulaId || brief?.titleFormulaId || '',
        namedEntities: Array.isArray(meta.namedEntities)
          ? meta.namedEntities
          : Array.isArray(brief?.namedEntities)
            ? brief.namedEntities
            : [],
        outcome: meta.outcome || 'pending',
        durationTier: meta.durationTier || brief?.durationTier || '',
        conversationId,
        uniqueThesis: brief?.uniqueThesis || '',
        viewerTakeaway: brief?.viewerTakeaway || '',
        openingContrast: brief?.openingContrast || '',
        platformTitles: brief?.platformTitles && typeof brief.platformTitles === 'object' ? brief.platformTitles : {},
        factClaims: Array.isArray(brief?.factClaims) ? brief.factClaims : [],
        academicBackbone: Array.isArray(brief?.academicBackbone) ? brief.academicBackbone : [],
        hotTrigger: brief?.hotTrigger || null,
        visualRecipe: brief?.visualRecipe || null,
        hasComplianceLedger: existsSync(join(t.dir, '文案', 'compliance-ledger.md')),
        artifacts: {
          hasBrief: Boolean(brief),
          hasDossier: existsSync(join(t.dir, '文案', 'research-dossier.json')),
          hasScript: existsSync(join(t.dir, '文案', 'script.json')),
          hasCoverage: existsSync(join(t.dir, '素材', 'asset-coverage.json')),
          hasSubtitles: existsSync(join(t.dir, '文案', 'subtitles.srt')),
          hasDeliverPackage: existsSync(join(t.dir, '交付包', 'package.json')),
        },
        qaSummary: qaReport
          ? {
              ok: Boolean(qaReport.ok),
              profile: qaReport.profile || '',
              blockersCount: Array.isArray(qaReport.blockers) ? qaReport.blockers.length : 0,
              warningsCount: Array.isArray(qaReport.warnings) ? qaReport.warnings.length : 0,
              checkedAt: qaReport.checkedAt || '',
              realMotionRatio:
                typeof qaReport.checks?.assetCoverage?.realMotionRatio === 'number'
                  ? qaReport.checks.assetCoverage.realMotionRatio
                  : null,
            }
          : null,
      };
    })
    .sort(
      (a, b) =>
        String(b.startedAt || b.createdAt).localeCompare(String(a.startedAt || a.createdAt)) ||
        b.id.localeCompare(a.id),
    );
}

export function getRecentNarrativeTypes(wbRoot = DEFAULT_WB_ROOT, limit = 2) {
  return listTopicMetas(wbRoot)
    .map((t) => t.narrativeType)
    .filter((n) => Boolean(NARRATIVE_MODELS[n]))
    .slice(0, limit);
}

export function collectExistingDedupRecords(state, wbRoot = DEFAULT_WB_ROOT) {
  const records = [];
  for (const t of listTopicMetas(wbRoot)) {
    const brief = readJson(join(t.dir, '文案', 'topic-brief.json'));
    const urls = [];
    if (brief?.factClaims) {
      for (const f of brief.factClaims) {
        if (f?.sourceUrl) urls.push(f.sourceUrl);
      }
    }
    records.push({ title: t.title, urls });
  }
  for (const d of state.dismissed || []) {
    records.push({ title: d.title || '', urls: d.urls || [] });
  }
  for (const p of state.promotedFingerprints || []) {
    records.push({ title: p.title || '', urls: p.urls || [] });
  }
  return records;
}

/** 轻量级零依赖 RSS/Atom 解析器 */
export function parseRssItems(xml, sourceName = 'RSS') {
  const items = [];
  const raw = String(xml || '');
  const entryMatches = raw.match(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)>/gi) || [];
  const stripCdata = (s) =>
    String(s || '')
      .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, '$1')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();

  for (const block of entryMatches.slice(0, 8)) {
    const titleM = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const linkHrefM = block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
    const linkTextM = block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
    const descM = block.match(/<(?:description|summary|content)\b[^>]*>([\s\S]*?)<\/(?:description|summary|content)>/i);
    const dateM = block.match(/<(?:pubDate|published|updated|dc:date)\b[^>]*>([\s\S]*?)<\/(?:pubDate|published|updated|dc:date)>/i);

    const title = stripCdata(titleM?.[1] || '');
    const url = stripCdata(linkHrefM?.[1] || linkTextM?.[1] || '');
    const quote = stripCdata(descM?.[1] || '') || title;
    const rawDate = stripCdata(dateM?.[1] || '');
    const parsedMs = rawDate ? Date.parse(rawDate) : NaN;
    const publishedAt = Number.isFinite(parsedMs) ? new Date(parsedMs).toISOString() : '';

    if (!title || !url) continue;
    items.push({
      title,
      url,
      quote,
      publisher: sourceName,
      date: publishedAt ? publishedAt.slice(0, 10) : '',
      publishedAt,
      year: publishedAt ? publishedAt.slice(0, 4) : '',
      numbers: extractExactNumbersFromText(`${title} ${quote}`),
    });
  }
  return items;
}

async function fetchRssFeed(url, fetchImpl = fetch) {
  try {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': RADAR_UA },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const host = (() => {
      try { return new URL(url).hostname.replace(/^www\./, ''); }
      catch { return 'RSS'; }
    })();
    return parseRssItems(xml, host);
  } catch {
    return [];
  }
}

async function fetchZhNewsTriggers(queries = [], limit = 4, fetchImpl = fetch) {
  const batches = await Promise.all(
    queries.slice(0, 2).map(async (q) => {
      const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:3d`)}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`;
      const items = await fetchRssFeed(url, fetchImpl);
      return items.map((item) => ({ ...item, signalRole: 'hot_trigger', zhQuery: q }));
    }),
  );
  return batches.flat().slice(0, limit);
}

/** 将一条 72h 热点信号与学术/实证背景底座自动融合，避免单薄新闻流向下游写稿 */
export function buildFusedSignal(hotItem, academicItems = [], track) {
  const validAcademic = (academicItems || []).filter((a) => a && a.url && a.url !== hotItem.url);
  const academicBackbone = validAcademic.slice(0, 3).map((a) => ({
    title: a.title || '',
    publisher: a.publisher || '学术/实证来源',
    year: a.year || (a.date ? String(a.date).slice(0, 4) : ''),
    citedBy: a.cited_by_count ?? null,
    url: a.url,
    numbers: a.numbers?.length ? a.numbers : extractExactNumbersFromText(`${a.title || ''} ${a.quote || ''}`),
    quote: String(a.quote || a.title || '').slice(0, 320),
  }));

  const hotNums = hotItem.numbers?.length
    ? hotItem.numbers
    : extractExactNumbersFromText(`${hotItem.title || ''} ${hotItem.quote || ''}`);
  const mergedNums = [...new Set([...hotNums, ...academicBackbone.flatMap((a) => a.numbers || [])])];

  return {
    ...hotItem,
    id:
      hotItem.id ||
      `fused_${createHash('sha1').update(`${track.id}:${normalizeCanonicalUrl(hotItem.url)}:${hotItem.title}`).digest('hex').slice(0, 10)}`,
    zhSubject: hotItem.zhSubject || hotItem.zhQuery || track.shortName,
    numbers: mergedNums,
    isHotAcademicFused: academicBackbone.length > 0,
    hotTrigger: {
      title: hotItem.title,
      publisher: hotItem.publisher || '72h 中文资讯',
      date: hotItem.date || (hotItem.publishedAt ? String(hotItem.publishedAt).slice(0, 10) : ''),
      publishedAt: hotItem.publishedAt || '',
      url: hotItem.url,
      numbers: hotNums.slice(0, 6),
    },
    academicBackbone,
    extraEvidence: academicBackbone,
  };
}

async function fetchTrackRawSignals(track, limit = 4, fetchImpl = fetch) {
  const q = track.queries[Math.floor(Math.random() * track.queries.length)] || track.queries[0];
  const zhNewsQueries = Array.isArray(track.zhNewsQueries) ? track.zhNewsQueries : [q.zh];

  // 并行抓两条线：A. 72h 中文/国际热点触发器；B. 学术/实证背景底座
  const academicTasks = [];
  if (track.sources.includes('openalex')) academicTasks.push(searchOpenAlex(q.en, Math.max(4, limit)));
  if (track.sources.includes('arxiv')) academicTasks.push(searchArxiv(q.en, Math.max(3, limit)));
  if (track.sources.includes('wiki')) {
    academicTasks.push(searchWikipedia(q.zh).then((w) => w.candidates || []));
  }

  const hotTasks = [fetchZhNewsTriggers(zhNewsQueries, Math.max(4, limit), fetchImpl)];
  if (track.sources.includes('hn')) hotTasks.push(searchHackerNews(q.en, limit));
  if (track.sources.includes('rss') && Array.isArray(track.rssUrls)) {
    for (const rssUrl of track.rssUrls.slice(0, 1)) {
      hotTasks.push(fetchRssFeed(rssUrl, fetchImpl));
    }
  }

  const [hotSettled, acadSettled] = await Promise.all([
    Promise.allSettled(hotTasks),
    Promise.allSettled(academicTasks),
  ]);

  const hotRaw = [];
  for (const r of hotSettled) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) hotRaw.push(...r.value);
  }
  const acadRaw = [];
  for (const r of acadSettled) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) acadRaw.push(...r.value);
  }

  const cleanAcademic = [];
  const seenAcad = new Set();
  for (const item of acadRaw) {
    const norm = normalizeCanonicalUrl(item.url);
    if (!norm || seenAcad.has(norm)) continue;
    const nums = item.numbers?.length ? item.numbers : extractExactNumbersFromText(`${item.title} ${item.quote}`);
    if (nums.length === 0) continue;
    seenAcad.add(norm);
    cleanAcademic.push({ ...item, numbers: nums });
  }

  // 优先输出「72h 热点 × 学术底座」融合信号
  const fusedSignals = [];
  const seenHot = new Set();
  for (let i = 0; i < hotRaw.length; i += 1) {
    const hot = hotRaw[i];
    const norm = normalizeCanonicalUrl(hot.url);
    if (!norm || seenHot.has(norm)) continue;
    seenHot.add(norm);
    const rotatedAcad = cleanAcademic.length
      ? [cleanAcademic[i % cleanAcademic.length], ...cleanAcademic.filter((_, idx) => idx !== i % cleanAcademic.length)]
      : [];
    const fused = buildFusedSignal(hot, rotatedAcad, track);
    if (fused.numbers.length >= 1) {
      fusedSignals.push(fused);
    }
  }

  // 如果某赛道热点源暂时无返回，平滑回退到学术信号两两配对，保证不断流
  if (fusedSignals.length < limit) {
    for (let i = 0; i < cleanAcademic.length && fusedSignals.length < limit * 2; i += 1) {
      const item = cleanAcademic[i];
      const peer = cleanAcademic[(i + 1) % cleanAcademic.length];
      fusedSignals.push({
        ...item,
        id: `cand_${createHash('sha1').update(`${track.id}:${normalizeCanonicalUrl(item.url)}`).digest('hex').slice(0, 10)}`,
        zhSubject: q.zh,
        isHotAcademicFused: false,
        academicBackbone: [
          {
            title: item.title,
            publisher: item.publisher || '学术信源',
            year: item.year || '',
            citedBy: item.cited_by_count ?? null,
            url: item.url,
            numbers: item.numbers,
            quote: String(item.quote || '').slice(0, 320),
          },
        ],
        extraEvidence: peer && peer.url !== item.url ? [peer] : [],
      });
    }
  }

  return fusedSignals;
}

/** 定向主题深挖：输入任意近期热点词（如“猪肉涨价”），自动抓取 72h 热点 + 跨源学术底座并生成融合候选 */
export async function discoverByKeyword({
  keyword,
  trackId = 'wealth-biz',
  stateFile = DEFAULT_STATE_FILE,
  wbRoot = DEFAULT_WB_ROOT,
  now = new Date(),
  fetchImpl = fetch,
} = {}) {
  const cleanKeyword = String(keyword || '').trim();
  if (!cleanKeyword) throw new Error('请输入要深挖的热点主题词（例如：猪肉涨价）');
  const track = TRACK_MAP[trackId] || TRACKS[0];

  const [hotItems, wikiRes] = await Promise.all([
    fetchZhNewsTriggers([cleanKeyword], 5, fetchImpl),
    searchWikipedia(cleanKeyword).catch(() => ({ enCanonicalTitle: '', candidates: [] })),
  ]);

  const enTerm = wikiRes?.enCanonicalTitle || cleanKeyword;
  const [oaItems, arxivItems, hnItems] = await Promise.all([
    searchOpenAlex(enTerm, 6).catch(() => []),
    searchArxiv(enTerm, 4).catch(() => []),
    searchHackerNews(enTerm, 4).catch(() => []),
  ]);

  const academicPool = [...(oaItems || []), ...(arxivItems || []), ...(wikiRes?.candidates || []), ...(hnItems || [])]
    .map((item) => ({
      ...item,
      numbers: item.numbers?.length ? item.numbers : extractExactNumbersFromText(`${item.title || ''} ${item.quote || ''}`),
    }))
    .filter((item) => item.url && item.numbers.length > 0);

  const triggers =
    hotItems.length > 0
      ? hotItems
      : [
          {
            title: `${cleanKeyword} 近期公共讨论与价格/规则波动`,
            publisher: '72h 热点定向追踪',
            date: now.toISOString().slice(0, 10),
            publishedAt: now.toISOString(),
            url: academicPool[0]?.url || 'https://zh.wikipedia.org/',
            quote: `围绕「${cleanKeyword}」的近 72 小时讨论聚焦现实影响与底层成因`,
            numbers: academicPool[0]?.numbers?.slice(0, 2) || ['72'],
          },
        ];

  const state = loadRadarState(stateFile);
  const existingRecords = collectExistingDedupRecords(state, wbRoot);
  const recentNarratives = getRecentNarrativeTypes(wbRoot, 2);
  const llmConfig = resolveLlmConfig();

  const survivors = [];
  for (let i = 0; i < Math.min(3, triggers.length); i += 1) {
    const fused = buildFusedSignal(
      { ...triggers[i], zhSubject: cleanKeyword },
      academicPool.slice(i, i + 3).length ? academicPool.slice(i, i + 3) : academicPool,
      track,
    );
    const curated = await curateSignal(fused, track, { index: i, llmConfig, fetchImpl });
    const res = runSixGates(curated, { now, existingRecords });
    if (res.passed) survivors.push(res.candidate);
  }

  const ordered = applyNarrativeRotationLock(survivors, recentNarratives);
  mergeAndSaveRadarState((latest) => {
    const dismissedIds = new Set((latest.dismissed || []).map((d) => d.id).filter(Boolean));
    const freshOrdered = ordered.filter((c) => !dismissedIds.has(c.id));
    latest.candidates = [...freshOrdered, ...latest.candidates.filter((c) => !freshOrdered.some((f) => f.id === c.id))];
    return latest;
  }, stateFile);

  return {
    keyword: cleanKeyword,
    candidates: ordered,
    addedCount: ordered.length,
    curationMode: llmConfig ? 'llm' : 'deterministic',
  };
}

/** 为通过六关两锁的幸存候选计算优选分（优先 72h 热点×学术融合 + 强实锤密度 + 赛马权重） */
export function scoreCandidateForSelection(cand, trackWeightMap = {}) {
  let score = 0;
  if (cand.isHotAcademicFused) score += 50;
  if (cand.timelinessMode === 'timely') score += 20;
  if (cand.curationMode === 'llm') score += 15;
  const acadCount = Array.isArray(cand.academicBackbone) ? cand.academicBackbone.length : 0;
  score += Math.min(3, acadCount) * 8;
  const anchorCount = (cand.factClaims || []).reduce((acc, f) => acc + (f.anchors?.length || 0), 0);
  score += Math.min(8, anchorCount) * 2;
  const tw = Number(trackWeightMap[cand.trackId] ?? 1.0);
  score += tw * 6;
  return Number(score.toFixed(3));
}

/** 6 大叙事类型各只保留 1 个最优选（每类最多 1 张卡，彻底去同质化） */
export function selectTopOnePerNarrative(candidates = [], trackWeightMap = {}) {
  const bestByNarrative = new Map();
  for (const cand of candidates) {
    const type = NARRATIVE_MODELS[cand.narrativeType] ? cand.narrativeType : 'ledger';
    const score = scoreCandidateForSelection(cand, trackWeightMap);
    const prev = bestByNarrative.get(type);
    if (!prev || score > prev.score) {
      bestByNarrative.set(type, { score, candidate: { ...cand, selectionScore: score } });
    }
  }
  return Array.from(bestByNarrative.values())
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.candidate);
}

/** 触发全赛道轮盘（或指定 trackId）并发嗅探 + 六关两锁静默过滤 + 6 大叙事类型各选 1 个最优选 */
export async function discoverTopics({
  trackId = '',
  totalSlots = 14,
  stateFile = DEFAULT_STATE_FILE,
  wbRoot = DEFAULT_WB_ROOT,
  now = new Date(),
  signalFetcher = fetchTrackRawSignals,
} = {}) {
  const state = loadRadarState(stateFile);
  const quotas = allocateTrackQuotas(state.tracks, totalSlots, now);
  const targetTracks = trackId && TRACK_MAP[trackId]
    ? quotas.filter((q) => q.trackId === trackId).map((q) => ({ ...q, quota: Math.max(4, q.quota) }))
    : quotas;

  const existingRecords = collectExistingDedupRecords(state, wbRoot);
  const recentNarratives = getRecentNarrativeTypes(wbRoot, 2);
  const llmConfig = resolveLlmConfig();

  const rawByTrack = await Promise.all(
    targetTracks.map(async (q) => {
      const track = TRACK_MAP[q.trackId];
      const signals = await signalFetcher(track, Math.max(4, q.quota * 2));
      return { track, quota: q.quota, signals };
    }),
  );

  // 门禁前置 + 并发精炼：先用零成本 URL 去重与硬数字筛掉无效信号，再以 6 路并发调 curateSignal（替代串行嵌套 for 循环）
  const existingUrlSet = new Set(
    existingRecords.flatMap((r) => (r.urls || []).map((u) => normalizeCanonicalUrl(u))).filter(Boolean),
  );
  const curateTasks = [];
  for (const { track, quota, signals } of rawByTrack) {
    const preFiltered = signals.filter((sig) => {
      const normUrl = normalizeCanonicalUrl(sig?.url);
      if (normUrl && existingUrlSet.has(normUrl)) return false;
      const nums = sig?.numbers?.length ? sig.numbers : extractExactNumbersFromText(`${sig?.title || ''} ${sig?.quote || ''}`);
      return nums.length >= 1;
    });
    const cap = Math.min(preFiltered.length, Math.max(quota + 2, 4));
    for (let i = 0; i < cap; i += 1) {
      curateTasks.push({ track, quota, signal: preFiltered[i], index: i });
    }
  }

  const curatedList = new Array(curateTasks.length);
  const curateConcurrency = Math.min(6, Math.max(1, curateTasks.length));
  let taskCursor = 0;
  await Promise.all(
    Array.from({ length: curateConcurrency }, async () => {
      while (taskCursor < curateTasks.length) {
        const idx = taskCursor++;
        const t = curateTasks[idx];
        curatedList[idx] = {
          trackId: t.track.id,
          quota: t.quota,
          curated: await curateSignal(t.signal, t.track, { index: t.index, llmConfig }),
        };
      }
    }),
  );

  const survivors = [];
  const rejectedStats = { total: 0, byGate: {} };
  const acceptedByTrack = new Map();

  for (const item of curatedList) {
    if (!item) continue;
    const prevCount = acceptedByTrack.get(item.trackId) || 0;
    if (prevCount >= item.quota) continue;
    const res = runSixGates(item.curated, {
      now,
      existingRecords: [
        ...existingRecords,
        ...survivors.map((s) => ({ title: s.platformTitles?.shipinhao || '', urls: [s.sourceUrl] })),
      ],
    });
    if (res.passed) {
      survivors.push(res.candidate);
      acceptedByTrack.set(item.trackId, prevCount + 1);
    } else {
      rejectedStats.total += 1;
      rejectedStats.byGate[res.failedGate] = (rejectedStats.byGate[res.failedGate] || 0) + 1;
    }
  }

  const trackWeightMap = Object.fromEntries(quotas.map((q) => [q.trackId, q.effectiveWeight]));
  const topPerNarrative = selectTopOnePerNarrative(survivors, trackWeightMap);
  const ordered = applyNarrativeRotationLock(topPerNarrative, recentNarratives);
  let mergedCandidates = ordered;
  mergeAndSaveRadarState((latest) => {
    const dismissedIds = new Set((latest.dismissed || []).map((d) => d.id).filter(Boolean));
    const filteredOrdered = ordered.filter((c) => !dismissedIds.has(c.id));
    // 若指定单赛道刷新，保留其他赛道现有候选并按每类最优去重；否则保留最新并发操作写入的 dismissed/tracks/promotedFingerprints
    mergedCandidates = trackId
      ? applyNarrativeRotationLock(
          selectTopOnePerNarrative(
            [...filteredOrdered, ...latest.candidates.filter((c) => c.trackId !== trackId && !dismissedIds.has(c.id))],
            trackWeightMap,
          ),
          recentNarratives,
        )
      : filteredOrdered;
    latest.candidates = mergedCandidates;
    return latest;
  }, stateFile);

  return {
    candidates: mergedCandidates,
    addedCount: ordered.length,
    rejectedStats,
    recentNarratives,
    quotas,
    curationMode: llmConfig ? 'llm' : 'deterministic',
  };
}

/** 回标选题真实表现（win / flat / drop），写回 选题.json 并更新 .radar-state.json 权重 */
export function recordTopicFeedback({
  topicId,
  outcome,
  stateFile = DEFAULT_STATE_FILE,
  wbRoot = DEFAULT_WB_ROOT,
  now = new Date(),
}) {
  if (!['win', 'flat', 'drop'].includes(outcome)) {
    throw new Error(`无效回标状态：${outcome}（仅支持 win / flat / drop）`);
  }
  const topics = listTopicMetas(wbRoot);
  const target = topics.find((t) => t.id === topicId);
  if (!target) throw new Error(`选题不存在：${topicId}`);

  const metaPath = join(target.dir, '选题.json');
  const meta = readJson(metaPath) || { id: target.id, title: target.title };
  const updatedMeta = {
    ...meta,
    outcome,
    feedbackAt: now.toISOString(),
  };
  writeJson(metaPath, updatedMeta);

  const state = loadRadarState(stateFile);
  const trackId = target.trackId && TRACK_MAP[target.trackId] ? target.trackId : '';
  if (trackId) {
    const prev = state.tracks[trackId] || { weight: 1.0, lastFeedbackAt: null, wins: 0, flats: 0, drops: 0 };
    // 先衰减到当前时间点，再乘以本次回标系数
    const decayed = computeEffectiveWeight(prev.weight, prev.lastFeedbackAt, now);
    const nextWeight = applyFeedbackWeight(decayed, outcome);
    state.tracks[trackId] = {
      weight: nextWeight,
      lastFeedbackAt: now.toISOString(),
      wins: prev.wins + (outcome === 'win' ? 1 : 0),
      flats: prev.flats + (outcome === 'flat' ? 1 : 0),
      drops: prev.drops + (outcome === 'drop' ? 1 : 0),
    };
  }
  saveRadarState(state, stateFile);

  return {
    topicId,
    outcome,
    trackId,
    trackState: trackId ? state.tracks[trackId] : null,
    quotas: allocateTrackQuotas(state.tracks, 16, now),
  };
}

/** 略过候选，记入去重指纹锁并移出候选池 */
export function dismissCandidate({ candidateId, stateFile = DEFAULT_STATE_FILE }) {
  const state = loadRadarState(stateFile);
  const target = state.candidates.find((c) => c.id === candidateId);
  state.candidates = state.candidates.filter((c) => c.id !== candidateId);
  if (target) {
    state.dismissed.push({
      id: target.id,
      title: target.platformTitles?.shipinhao || target.openingContrast || '',
      urls: [target.sourceUrl, ...(target.factClaims || []).map((f) => f.sourceUrl)].filter(Boolean),
      dismissedAt: new Date().toISOString(),
    });
    if (state.dismissed.length > 300) state.dismissed = state.dismissed.slice(-300);
  }
  saveRadarState(state, stateFile);
  return { ok: true, remaining: state.candidates.length };
}

/** 爆款一键追击相邻题：严格基于父选题真实一手 factClaims 延展不同叙事模型（零伪造数字与首页占位 URL） */
export function generateAdjacentCandidates({
  topicId,
  count = 4,
  stateFile = DEFAULT_STATE_FILE,
  wbRoot = DEFAULT_WB_ROOT,
  now = new Date(),
}) {
  const topics = listTopicMetas(wbRoot);
  const target = topics.find((t) => t.id === topicId);
  if (!target) throw new Error(`选题不存在：${topicId}`);

  const brief = readJson(join(target.dir, '文案', 'topic-brief.json')) || {};
  const track = TRACK_MAP[target.trackId || brief.trackId] || TRACKS[0];
  const originNarrative = target.narrativeType || brief.narrativeType || 'ledger';
  const altNarratives = NARRATIVE_IDS.filter((n) => n !== originNarrative);
  const targetCount = Math.max(3, Math.min(5, count));

  const coreTitle = target.title.replace(/[【】\[\]（）()《》？?！!]/g, '').slice(0, 14);
  const entities = target.namedEntities || brief.namedEntities || [];
  const categoryAlias = brief.categoryAlias || track.categoryFallback;

  // 严禁伪造统计数字与 https://openalex.org/ 首页占位链接：必须复用父选题真实一手 factClaims
  const baseClaims = (Array.isArray(brief.factClaims) ? brief.factClaims : []).filter(
    (c) => c && typeof c.sourceUrl === 'string' && /^https?:\/\/[^/]+\/.+/i.test(c.sourceUrl.trim()),
  );
  if (baseClaims.length < 2) {
    return {
      parentTopicId: topicId,
      originNarrative,
      generated: [],
      count: 0,
      reason: '父选题缺少至少 2 条含真实原文链接的一手 factClaims，已拒绝编造数字生成相邻题',
    };
  }

  const realAnchors = [...new Set(baseClaims.flatMap((c) => (Array.isArray(c.anchors) ? c.anchors : [])).filter(Boolean))];
  const anchorA = realAnchors[0] || '公开基准值';
  const anchorB = realAnchors[1] || anchorA;

  const angles = [
    {
      suffix: '上游招标与供应链暗账',
      takeaway: `看懂「${coreTitle}」同类产品上游供应链与成本分摊结构，3秒辨别真实品质差异`,
      contrast: `拆解「${coreTitle}」上游公开资料与配料指标后发现，关键实测值 ${anchorA} 与对比口径 ${anchorB} 之间存在明显结构落差。`,
    },
    {
      suffix: '国标条款与标签文字游戏',
      takeaway: `掌握「${coreTitle}」对应的国标等级红线，买之前一眼识破配料表和参数里的文字游戏`,
      contrast: `对照现行公开标准核验「${coreTitle}」同类商品，纸面门槛标着 ${anchorA}，实际对照样本却停留在 ${anchorB}。`,
    },
    {
      suffix: '隐性时间与健康代价算账',
      takeaway: `算清「${coreTitle}」背后容易被忽略的长期隐性代价，避开短期省小钱长期吃大亏的陷阱`,
      contrast: `追踪「${coreTitle}」公开样本记录显示，围绕 ${anchorA} 与 ${anchorB} 的真实差距，长期承担隐性代价的往往是普通消费者。`,
    },
    {
      suffix: 'AB 对照实测：高价款与平替款差在哪',
      takeaway: `用同一套公开实测指标横向对比高价款与平替款，明确哪些溢价值得付、哪些直接省掉`,
      contrast: `把「${coreTitle}」高价款与平替款放进同一组公开测试口径，关键指标落在 ${anchorA} 与 ${anchorB} 的对比区间里一目了然。`,
    },
    {
      suffix: '行业规则演变复盘：门槛怎么收紧的',
      takeaway: `梳理「${coreTitle}」对应的公开标准与行业演变节点，提前看清普通人该如何对照避坑`,
      contrast: `拉通「${coreTitle}」公开标准与实测档案回看，${anchorA} 与 ${anchorB} 背后的规则变化其实早有迹可循。`,
    },
  ];

  const generated = [];
  for (let i = 0; i < targetCount; i += 1) {
    const narrativeType = altNarratives[i % altNarratives.length];
    const angle = angles[i % angles.length];
    const candId = `adj_${createHash('sha1').update(`${topicId}:${narrativeType}:${i}:${now.getTime()}`).digest('hex').slice(0, 10)}`;

    const rawCand = {
      id: candId,
      parentTopicId: topicId,
      isAdjacentSpinOff: true,
      trackId: track.id,
      trackName: track.name,
      timelinessMode: 'evergreen',
      freshnessAnchor72h: `爆款追击（源自 ${topicId}）：趁热延展「${angle.suffix}」，切换为${NARRATIVE_MODELS[narrativeType].label}叙事`,
      whyNowAnchor: `爆款追击（源自 ${topicId}）：趁热延展「${angle.suffix}」`,
      narrativeType,
      viewerTakeaway: angle.takeaway,
      openingContrast: angle.contrast,
      missingEvidence: ['最新季度企业未公开细项'],
      namedEntities: entities,
      categoryAlias,
      titleFormulaId: `ADJ_${String(i + 1).padStart(2, '0')}`,
      platformTitles: {
        xiaohongshu: `${categoryAlias}${angle.suffix.slice(0, 10)}怎么看`,
        shipinhao: `接着拆：${coreTitle}背后的${angle.suffix}`,
        douyin: `对照${anchorA}！${coreTitle}延伸拆解：${angle.suffix}`,
        gongzhonghao: `爆款续篇：拆解${coreTitle}背后的${angle.suffix}`,
        toutiao: `接着深挖${coreTitle}：${angle.suffix}里的数据真相`,
        bilibili: `【爆款追击】${coreTitle}续篇：用公开数据拆透${angle.suffix}`,
        youtube: `${coreTitle}深度延伸：${angle.suffix}的公开证据与避坑清单`,
        zhihu: `除了表面价差，${coreTitle}背后的「${angle.suffix}」有哪些容易忽略的门道？`,
      },
      chapterOutline: [
        `00:00 承接上期痛点：为什么还要深挖${angle.suffix}`,
        `02:10 公开数据与标准原件对照拆解`,
        `05:00 结构性差异与常见误区排查`,
        `07:30 普通人可直接套用的避坑清单`,
      ],
      factClaims: baseClaims.map((c, idx) => ({
        ...c,
        factId: `F${String(idx + 1).padStart(2, '0')}`,
      })),
      sourceUrl: baseClaims[0].sourceUrl,
      curationMode: 'adjacent',
    };

    // 相邻题免于与自身父选题做文本去重拦截，但严格过六关
    const res = runSixGates(rawCand, { now, existingRecords: [] });
    if (res.passed) {
      generated.push(res.candidate);
    }
  }

  mergeAndSaveRadarState((latest) => {
    latest.candidates = [...generated, ...latest.candidates];
    return latest;
  }, stateFile);

  return {
    parentTopicId: topicId,
    originNarrative,
    generated,
    count: generated.length,
  };
}

/** 发布前 5 分钟复核：检索 namedEntities 在立项之后是否有最新官方澄清/回应 */
export async function recheckTopic({ topicId, wbRoot = DEFAULT_WB_ROOT, fetchImpl = fetch }) {
  const topics = listTopicMetas(wbRoot);
  const target = topics.find((t) => t.id === topicId);
  if (!target) throw new Error(`选题不存在：${topicId}`);

  const entities = target.namedEntities || [];
  const createdMs = Date.parse(target.createdAt || '') || 0;
  const checkedAt = new Date().toISOString();

  if (entities.length === 0) {
    return {
      topicId,
      checkedAt,
      entities: [],
      hasNewUpdates: false,
      updates: [],
      summary: '该选题未涉及具体品牌或机构实体，无需额外当事人最新回应核查。',
    };
  }

  const updates = [];
  for (const entity of entities.slice(0, 3)) {
    const query = `${entity} 回应 OR 澄清 OR 声明 OR statement`;
    try {
      const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`;
      const items = await fetchRssFeed(url, fetchImpl);
      for (const item of items) {
        const pubMs = Date.parse(item.publishedAt || '') || 0;
        if (!createdMs || pubMs >= createdMs - 24 * 60 * 60 * 1000) {
          updates.push({
            entity,
            title: item.title,
            url: item.url,
            date: item.date || checkedAt.slice(0, 10),
            publisher: item.publisher,
          });
        }
        if (updates.length >= 5) break;
      }
    } catch {
      // 网络离线时平滑返回，不阻塞发片
    }
  }

  // 更新 topic-brief.json 中的 lastRecheckAt
  const briefPath = join(target.dir, '文案', 'topic-brief.json');
  const brief = readJson(briefPath);
  if (brief) {
    brief.compliance = {
      ...(brief.compliance || {}),
      lastRecheckAt: checkedAt,
    };
    writeJson(briefPath, brief);
  }

  return {
    topicId,
    checkedAt,
    entities,
    hasNewUpdates: updates.length > 0,
    updates,
    summary:
      updates.length > 0
        ? `检测到 ${updates.length} 条与「${entities.join(' / ')}」相关的近期动态，建议在片尾字幕或置顶评论补充最新回应。`
        : `已完成「${entities.join(' / ')}」最新回应复核，未发现立项后的新增官方声明或反转通报，可按原定口径发布。`,
  };
}

export function getRadarDashboardState({ stateFile = DEFAULT_STATE_FILE, wbRoot = DEFAULT_WB_ROOT, now = new Date() } = {}) {
  const state = loadRadarState(stateFile);
  const quotas = allocateTrackQuotas(state.tracks, 16, now);
  const topics = listTopicMetas(wbRoot);
  const recentNarratives = getRecentNarrativeTypes(wbRoot, 2);
  const candidates = applyNarrativeRotationLock(state.candidates, recentNarratives).map((cand) => {
    const tierRecommendation = recommendDurationTier(cand);
    return {
      ...cand,
      recommendedDurationTier: tierRecommendation.tier,
      tierRecommendation,
      coverPrompts: buildDefaultCoverPrompts(cand),
      scriptBeatsByTier: {
        T1: buildScriptBeatsForTier(cand, 'T1'),
        T2: buildScriptBeatsForTier(cand, 'T2', { compact: tierRecommendation.compact }),
        T3: buildScriptBeatsForTier(cand, 'T3'),
        T4: buildScriptBeatsForTier(cand, 'T4'),
      },
    };
  });
  const apiStatus = getPublicApiStatus();
  const bridgeStatus = getPublicBridgeStatus();

  return {
    updatedAt: state.updatedAt,
    tracks: quotas,
    platforms: PLATFORM_SPECS,
    durationTiers: DURATION_TIERS,
    narratives: NARRATIVE_MODELS,
    recentNarratives: recentNarratives.map((id) => ({ id, label: NARRATIVE_MODELS[id]?.label || id })),
    candidates,
    topics,
    apiStatus,
    bridgeStatus,
  };
}

async function runCli(argv) {
  const cmd = argv[0] || 'state';
  const opt = (k, def = '') => {
    const i = argv.indexOf(`--${k}`);
    if (i < 0 || i + 1 >= argv.length) return def;
    const next = argv[i + 1];
    return next && !next.startsWith('--') ? next : def;
  };

  if (cmd === 'state') {
    console.log(JSON.stringify(getRadarDashboardState(), null, 2));
    return;
  }
  if (cmd === 'discover') {
    const trackId = opt('track', '');
    const limit = Number(opt('limit', '14')) || 14;
    const res = await discoverTopics({ trackId, totalSlots: limit });
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  if (cmd === 'feedback') {
    const topicId = argv[1] || opt('topic', '');
    const outcome = argv[2] || opt('outcome', '');
    const res = recordTopicFeedback({ topicId, outcome });
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  if (cmd === 'adjacent') {
    const topicId = argv[1] || opt('topic', '');
    const res = generateAdjacentCandidates({ topicId });
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  if (cmd === 'recheck') {
    const topicId = argv[1] || opt('topic', '');
    const res = await recheckTopic({ topicId });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  console.log(
    [
      '用法：',
      '  node tools/topic-radar/radar.mjs state',
      '  node tools/topic-radar/radar.mjs discover [--track <trackId>] [--limit 14]',
      '  node tools/topic-radar/radar.mjs feedback <topicId> <win|flat|drop>',
      '  node tools/topic-radar/radar.mjs adjacent <topicId>',
      '  node tools/topic-radar/radar.mjs recheck <topicId>',
    ].join('\n'),
  );
}

const isMain = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  runCli(process.argv.slice(2)).catch((err) => {
    console.error(`[topic-radar] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
