import { existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  buildDossier,
  renderDossierMarkdown,
  renderSourceLedgerMarkdown,
} from '../../paper-research/research.mjs';
import {
  createAgentConversation,
  renameAgentConversation,
} from '../../shared/agy-bridge.mjs';
import { isJunkFile, readdirClean } from '../../shared/fs-clean.mjs';
import {
  UPSTREAM_FIDELITY_CONTRACT,
  classifyEvidenceSourceRole,
} from '../../shared/investigation-rules.mjs';
import { dispatchSilentHarvest } from '../../taste-engine/dispatch-async.mjs';
import {
  createTopic,
  getTopic,
  invalidateTopicsCache,
  listTopics,
  readJson,
  writeJson,
} from '../../../workbench/scripts/topics.mjs';
import {
  buildDefaultCoverPrompts,
  renderCoverPromptsMarkdown,
} from '../../../workbench/scripts/cover-package.mjs';
import {
  buildConflictLensProductionPrompt,
  buildManualTopicProductionPrompt,
} from './agent-prompts.ts';
import {
  getRecommendedEditorialCards,
  renderProductionPackMarkdown,
} from './downstream.ts';
import type {
  DownstreamProductionPack,
  FactAnchor,
  HistoryTopicSummary,
  TopicBriefCard,
} from './schema.ts';
import {
  DEFAULT_WB_ROOT,
  normalizeCreatorTrackId,
  normalizeDurationTier,
  normalizeNarrativeModel,
  normalizeVisualArchetype,
  toShortDurationTier,
} from './utils.ts';

function safeRealPath(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
}

function inferPublisherFromUrl(rawUrl: string, fallbackTitle: string): string {
  try {
    const host = new URL(rawUrl).hostname.replace(/^www\./i, '');
    return host || fallbackTitle || '公开一手来源';
  } catch {
    return fallbackTitle || '公开一手来源';
  }
}

function extractYearOrDate(text: string): string {
  const iso = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso?.[1]) return iso[1];
  const yr = text.match(/\b(20\d{2})\b/);
  return yr?.[1] || '';
}

function isHttpUrl(raw: string): boolean {
  return /^https?:\/\/[^\s]+$/i.test(raw.trim());
}

function hasAnyFilesInDir(dirPath: string): boolean {
  if (!existsSync(dirPath)) return false;
  for (const name of readdirClean(dirPath)) {
    if (name.startsWith('.') || isJunkFile(name)) continue;
    const full = path.join(dirPath, name);
    try {
      const subEntries = readdirClean(full);
      if (Array.isArray(subEntries)) {
        if (hasAnyFilesInDir(full)) return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

function hasExportedMp4(topicDir: string): boolean {
  const outDir = path.join(topicDir, '成片');
  if (!existsSync(outDir)) return false;
  try {
    return readdirClean(outDir).some((n: string) => /\.mp4$/i.test(n));
  } catch {
    return false;
  }
}

function hasDeliveredProject(topicDir: string): boolean {
  const delivDir = path.join(topicDir, '交付');
  if (!existsSync(delivDir)) return false;
  try {
    return readdirClean(delivDir).some(
      (name: string) => !name.startsWith('.') && existsSync(path.join(delivDir, name, 'project'))
    );
  } catch {
    return false;
  }
}

export function isEpisodeSafeToRecycle(topicDir: string): {
  safe: boolean;
  reason: string;
} {
  if (!existsSync(topicDir)) {
    return { safe: true, reason: '选题目录已不存在' };
  }
  const copyDir = path.join(topicDir, '文案');
  if (
    existsSync(path.join(copyDir, 'script.json')) ||
    existsSync(path.join(copyDir, 'voiceover-draft.md')) ||
    existsSync(path.join(copyDir, 'vernacular-ledger.json'))
  ) {
    return { safe: false, reason: '该选题已产生口播/台账产物，已安全保留项目输出目录' };
  }
  if (hasAnyFilesInDir(path.join(topicDir, '工程'))) {
    return { safe: false, reason: '该选题工程目录已有源码产物，已安全保留项目输出目录' };
  }
  if (hasAnyFilesInDir(path.join(topicDir, '素材'))) {
    return { safe: false, reason: '该选题素材目录已有采集文件，已安全保留项目输出目录' };
  }
  if (hasDeliveredProject(topicDir) || hasExportedMp4(topicDir)) {
    return { safe: false, reason: '该选题已归档或导出成片，已安全保留项目输出目录' };
  }

  const dossier = readJson(path.join(copyDir, 'research-dossier.json')) as {
    facts?: Array<{ origin?: string }>;
  } | null;
  if (
    Array.isArray(dossier?.facts) &&
    dossier.facts.some((f) => f.origin && f.origin !== 'conflict_lens_verified')
  ) {
    return { safe: false, reason: '该选题已增量深挖补充新证据，已安全保留项目输出目录' };
  }

  return { safe: true, reason: '已回收尚未进入生产的初始空选题目录' };
}

export function safeCleanupPromotedEpisode(params: {
  topicId?: string;
  topicDir?: string;
  wbRoot?: string;
}): { cleaned: boolean; note: string } {
  const wbRoot = params.wbRoot || DEFAULT_WB_ROOT;
  const resolvedTopic = params.topicId ? getTopic(wbRoot, params.topicId) : null;
  const targetDir = resolvedTopic?.dir || params.topicDir || '';
  if (!targetDir || !existsSync(targetDir)) {
    return { cleaned: false, note: '无关联的待清理选题目录' };
  }

  const check = isEpisodeSafeToRecycle(targetDir);
  if (!check.safe) {
    return { cleaned: false, note: check.reason };
  }

  rmSync(targetDir, { recursive: true, force: true });
  invalidateTopicsCache(wbRoot);
  return { cleaned: true, note: check.reason };
}

export interface PromotedEpisodeResult {
  topic: { id: string; dir: string; title: string };
  shortTier: string;
  briefPath: string;
  sceneIrPath: string;
  storyboardMdPath: string;
  lockedEvidencePath: string;
  lockedHttpCount: number;
  conversationId?: string;
  sessionLaunchError?: string;
}

export async function promoteBriefCardToEpisode(params: {
  card: TopicBriefCard;
  pack: DownstreamProductionPack;
  wbRoot?: string;
  customTitle?: string;
  launchSession?: boolean;
  now?: Date;
}): Promise<PromotedEpisodeResult> {
  const wbRoot = params.wbRoot || DEFAULT_WB_ROOT;
  const now = params.now || new Date();
  const clTier = normalizeDurationTier(params.pack.targetTier || params.card.recommendedTier);
  const shortTier = toShortDurationTier(clTier);
  const selectedTitle = String(params.customTitle || params.card.workingTitle || '新建冲突选题')
    .trim()
    .slice(0, 120);

  const existingId = params.card.triageDecision?.promotedTopicId;
  const existingTopic = existingId ? getTopic(wbRoot, existingId) : null;
  const topic: { id: string; dir: string; title: string } = existingTopic
    ? { id: existingTopic.id, dir: existingTopic.dir, title: selectedTitle }
    : createTopic(wbRoot, selectedTitle, now);

  const metaPath = path.join(topic.dir, '选题.json');
  const prevMeta = (readJson(metaPath) as Record<string, unknown> | null) || {};
  const primaryVisual = normalizeVisualArchetype(
    params.card.visualMotifs?.[0]?.archetype ||
      params.card.evaluation.visualShootability.primaryVisualForm
  );

  const inferCtx = `${selectedTitle} ${params.card.conflictSkeleton || ''}`;
  const narrativeType = normalizeNarrativeModel(params.card.narrativeType, inferCtx);
  const trackId = normalizeCreatorTrackId(params.card.trackId, inferCtx);

  const nextMeta: Record<string, unknown> = {
    ...prevMeta,
    id: topic.id,
    title: selectedTitle,
    createdAt: typeof prevMeta.createdAt === 'string' ? prevMeta.createdAt : now.toISOString(),
    durationTier: shortTier,
    conflictLensTier: clTier,
    narrativeType,
    trackId,
    briefId: params.card.id,
    conflictSkeleton: params.card.conflictSkeleton,
    visualArchetype: primaryVisual,
    halfLifeCategory: params.card.evaluation.halfLife.halfLifeCategory,
    outcome: typeof prevMeta.outcome === 'string' ? prevMeta.outcome : 'pending',
    status: typeof prevMeta.status === 'string' ? prevMeta.status : 'created',
  };
  writeJson(metaPath, nextMeta);

  const copyDir = path.join(topic.dir, '文案');
  mkdirSync(copyDir, { recursive: true });

  const lockedAt = now.toISOString();
  const capturedAt = lockedAt.slice(0, 10);

  // 严格分流：仅将真实可核验 https?:// 信源锁入 locked-evidence.json，避免离线演练 urn: 污染下游取证门禁
  const httpVerifiedAnchors: FactAnchor[] = (params.card.factAnchors || []).filter(
    (a) => a.urlVerifiedInInput && isHttpUrl(a.sourceUrl)
  );
  const unverifiedOrUrnAnchors: FactAnchor[] = (params.card.factAnchors || []).filter(
    (a) => !a.urlVerifiedInInput || !isHttpUrl(a.sourceUrl)
  );

  const dossierJsonPath = path.join(copyDir, 'research-dossier.json');
  const dossierMdPath = path.join(copyDir, 'research-dossier.md');
  const sourceLedgerPath = path.join(copyDir, 'source-ledger.md');
  const lockedEvidencePath = path.join(copyDir, 'locked-evidence.json');

  const existingDossier = readJson(dossierJsonPath) as {
    facts?: Array<Record<string, unknown>>;
  } | null;
  const hasExtraFacts =
    Array.isArray(existingDossier?.facts) &&
    existingDossier.facts.some((f) => f.origin && f.origin !== 'conflict_lens_verified');

  const httpPrimaryAnchors: FactAnchor[] = httpVerifiedAnchors.filter(
    (a) => classifyEvidenceSourceRole(a.sourceUrl).evidenceRole === 'primary_doc'
  );
  const httpHookLeadAnchors: FactAnchor[] = httpVerifiedAnchors.filter(
    (a) => classifyEvidenceSourceRole(a.sourceUrl).evidenceRole === 'hook_lead'
  );

  let lockedHttpCount = 0;
  if (!hasExtraFacts) {
    const dossierInputs = httpVerifiedAnchors.map((anchor, idx) => {
      const dateStr = extractYearOrDate(anchor.claim);
      const isAcademic = /arxiv\.org|nature\.com|science\.org|doi\.org|ieee\.org|openalex\.org/i.test(
        anchor.sourceUrl
      );
      const roleInfo = classifyEvidenceSourceRole(anchor.sourceUrl);
      return {
        title: `F${String(idx + 1).padStart(2, '0')} · ${anchor.claim.slice(0, 80)}`,
        publisher: inferPublisherFromUrl(anchor.sourceUrl, anchor.sourceTitle),
        epistemicGrade: roleInfo.evidenceRole === 'primary_doc' ? 'primary_doc' : 'hook_lead',
        evidenceRole: roleInfo.evidenceRole,
        mustCiteInScript: roleInfo.mustCiteInScript,
        requiresPrimaryUpgrade: roleInfo.requiresPrimaryUpgrade,
        date: dateStr,
        capturedAt,
        year: dateStr.slice(0, 4) || String(now.getFullYear()),
        url: anchor.sourceUrl.trim(),
        track: isAcademic ? 'academic' : 'context',
        quote: anchor.claim,
        locked: true,
        origin: 'conflict_lens_verified',
        lockedAt,
      };
    });

    const dossier = buildDossier(
      selectedTitle,
      [selectedTitle, params.card.evaluation.cognitiveContrast.actualMechanism.slice(0, 24)],
      dossierInputs,
      Math.max(1, dossierInputs.length)
    );
    lockedHttpCount = dossier.facts.length;

    writeFileSync(dossierJsonPath, JSON.stringify(dossier, null, 2) + '\n', 'utf8');
    writeFileSync(dossierMdPath, renderDossierMarkdown(dossier), 'utf8');
    writeFileSync(sourceLedgerPath, renderSourceLedgerMarkdown(dossier), 'utf8');
    writeJson(lockedEvidencePath, {
      topicId: topic.id,
      topicTitle: selectedTitle,
      lockedAt,
      fidelityContractPurpose: UPSTREAM_FIDELITY_CONTRACT.purpose,
      note: 'ConflictLens 立项瞬间固化的已核实信源快照：evidenceRole="primary_doc" 为一手铁证（必须在 vernacular-ledger.json 与 script.json 中实际引用，严禁僵尸锁库）；evidenceRole="hook_lead" 为舆情/视频切口线索（阶段 0 须溯源补齐背后的一手论文/财报/法规原件，升级替代时在 vernacular-ledger.json 标注 superseded_by）。',
      lockedCount: dossier.facts.length,
      primaryDocCount: httpPrimaryAnchors.length,
      hookLeadCount: httpHookLeadAnchors.length,
      facts: dossier.facts,
    });
  } else {
    const prevLocked = readJson(lockedEvidencePath) as { lockedCount?: number } | null;
    lockedHttpCount = Number(prevLocked?.lockedCount || 0);
  }

  const recommendedCards = Array.from(
    new Set(
      params.pack.scenes.flatMap((sc) => sc.motionGraphicsSpec.recommendedArchetypes)
    )
  );

  const briefDoc = {
    schemaVersion: 3,
    engine: 'conflict-lens',
    topicId: topic.id,
    briefId: params.card.id,
    title: selectedTitle,
    durationTier: shortTier,
    conflictLensTier: clTier,
    narrativeType,
    trackId,
    estimatedTotalDurationSec: params.pack.estimatedTotalDurationSec,
    conflictSkeleton: params.card.conflictSkeleton,
    tierRationale: params.card.tierRationale,
    evaluation: params.card.evaluation,
    visualMotifs: params.card.visualMotifs,
    visualRecipe: {
      primaryVisualForm: primaryVisual,
      recommendedCards:
        recommendedCards.length > 0
          ? recommendedCards
          : getRecommendedEditorialCards(primaryVisual),
    },
    lockedEvidence: {
      snapshotFile: '文案/locked-evidence.json',
      lockedCount: lockedHttpCount,
      primaryDocCount: httpPrimaryAnchors.length,
      hookLeadCount: httpHookLeadAnchors.length,
      lockedAt,
    },
    fidelityContractPurpose: UPSTREAM_FIDELITY_CONTRACT.purpose,
    factAnchors: httpVerifiedAnchors,
    primaryFactAnchors: httpPrimaryAnchors,
    hookLeads: httpHookLeadAnchors,
    unverifiedSeedClaims: unverifiedOrUrnAnchors,
    deepResearchQueries: params.pack.deepResearchQueries,
    sceneIrFile: '文案/scene-ir.json',
    storyboardFile: '文案/script-storyboard.md',
    createdAt: typeof prevMeta.createdAt === 'string' ? prevMeta.createdAt : lockedAt,
    updatedAt: lockedAt,
    ...(typeof prevMeta.conversationId === 'string' && prevMeta.conversationId
      ? { conversationId: prevMeta.conversationId }
      : {}),
  };

  const briefPath = path.join(copyDir, 'topic-brief.json');
  const sceneIrPath = path.join(copyDir, 'scene-ir.json');
  const storyboardMdPath = path.join(copyDir, 'script-storyboard.md');
  const coverPromptsMdPath = path.join(copyDir, 'cover-prompts.md');

  const prevBrief = readJson(briefPath) as { coverPrompts?: Record<string, unknown> } | null;
  const coverPrompts = buildDefaultCoverPrompts({
    title: selectedTitle,
    conflictSkeleton: params.card.conflictSkeleton,
    coverPrompts: prevBrief?.coverPrompts,
  });

  writeJson(briefPath, {
    ...briefDoc,
    coverPrompts,
    coverPromptsFile: '文案/cover-prompts.md',
  });
  writeJson(sceneIrPath, params.pack);
  writeFileSync(storyboardMdPath, renderProductionPackMarkdown(params.pack), 'utf8');
  if (!existsSync(coverPromptsMdPath)) {
    writeFileSync(
      coverPromptsMdPath,
      renderCoverPromptsMarkdown(topic.id, selectedTitle, coverPrompts),
      'utf8'
    );
  }
  invalidateTopicsCache(wbRoot);

  if (
    process.env.CONFLICTLENS_DISABLE_TASTE_HARVEST !== '1' &&
    !process.env.CONFLICTLENS_DATA_DIR
  ) {
    dispatchSilentHarvest({
      event: 'promote',
      topicDir: topic.dir,
      trackId,
      narrativeType,
    });
  }

  let conversationId =
    typeof nextMeta.conversationId === 'string' ? nextMeta.conversationId : undefined;
  let sessionLaunchError: string | undefined;

  if (params.launchSession && !conversationId) {
    try {
      const prompt = buildConflictLensProductionPrompt({
        topicId: topic.id,
        title: selectedTitle,
        topicDir: safeRealPath(topic.dir),
        conflictLensTier: clTier,
        briefPath: safeRealPath(briefPath),
        sceneIrPath: safeRealPath(sceneIrPath),
        narrativeType,
        trackId,
      });
      const tags = ['conflict-lens', topic.id, shortTier];
      const created = await createAgentConversation({
        title: `${topic.id} · ${selectedTitle}`,
        prompt,
        tags,
        model: 'pro',
      });
      if (created.conversationId) {
        conversationId = created.conversationId;
        await renameAgentConversation(conversationId, {
          title: `${topic.id} · ${selectedTitle}`,
          tags,
          pinned: true,
        });
        const startedAt = new Date().toISOString();
        writeJson(metaPath, {
          ...nextMeta,
          conversationId,
          status: 'in_production',
          startedAt,
        });
        writeJson(briefPath, {
          ...briefDoc,
          conversationId,
          status: 'in_production',
          startedAt,
        });
      }
    } catch (err) {
      sessionLaunchError = err instanceof Error ? err.message : String(err);
    }
  }

  return {
    topic,
    shortTier,
    briefPath,
    sceneIrPath,
    storyboardMdPath,
    lockedEvidencePath,
    lockedHttpCount,
    conversationId,
    sessionLaunchError,
  };
}

export async function createManualEpisode(params: {
  title: string;
  wbRoot?: string;
  durationTier?: string;
  launchSession?: boolean;
  now?: Date;
}): Promise<{
  topic: { id: string; dir: string; title: string };
  conversationId?: string;
  sessionLaunchError?: string;
}> {
  const wbRoot = params.wbRoot || DEFAULT_WB_ROOT;
  const now = params.now || new Date();
  const topic = createTopic(wbRoot, params.title, now);
  const metaPath = path.join(topic.dir, '选题.json');
  const baseMeta = (readJson(metaPath) as Record<string, unknown> | null) || {
    id: topic.id,
    title: topic.title,
    createdAt: now.toISOString(),
  };

  const hasExplicitTier = Boolean(params.durationTier && /^T[1-4]/i.test(params.durationTier));
  const shortTier = hasExplicitTier ? toShortDurationTier(params.durationTier) : undefined;
  const narrativeType = normalizeNarrativeModel(undefined, topic.title);
  const trackId = normalizeCreatorTrackId(undefined, topic.title);

  const nextMeta: Record<string, unknown> = {
    ...baseMeta,
    ...(shortTier ? { durationTier: shortTier } : {}),
    narrativeType,
    trackId,
    outcome: 'pending',
    status: 'created',
  };
  writeJson(metaPath, nextMeta);

  let conversationId: string | undefined;
  let sessionLaunchError: string | undefined;

  if (params.launchSession !== false) {
    try {
      const prompt = buildManualTopicProductionPrompt({
        topicId: topic.id,
        title: topic.title,
        topicDir: safeRealPath(topic.dir),
        durationTier: shortTier,
        narrativeType,
      });
      const tags = ['conflict-lens', topic.id, ...(shortTier ? [shortTier] : [])];
      const created = await createAgentConversation({
        title: `${topic.id} · ${topic.title}`,
        prompt,
        tags,
        model: 'pro',
      });
      if (created.conversationId) {
        conversationId = created.conversationId;
        await renameAgentConversation(conversationId, {
          title: `${topic.id} · ${topic.title}`,
          tags,
          pinned: true,
        });
        writeJson(metaPath, {
          ...nextMeta,
          conversationId,
          status: 'in_production',
          startedAt: new Date().toISOString(),
        });
      }
    } catch (err) {
      sessionLaunchError = err instanceof Error ? err.message : String(err);
    }
  }

  return { topic, conversationId, sessionLaunchError };
}

export async function startTopicProductionSession(params: {
  topicId: string;
  wbRoot?: string;
}): Promise<{
  ok: boolean;
  topicId: string;
  conversationId: string;
}> {
  const wbRoot = params.wbRoot || DEFAULT_WB_ROOT;
  const topic = getTopic(wbRoot, params.topicId);
  if (!topic) {
    throw new Error(`选题不存在：${params.topicId}`);
  }
  const metaPath = path.join(topic.dir, '选题.json');
  const meta = (readJson(metaPath) as Record<string, unknown> | null) || {};
  const briefPath = path.join(topic.dir, '文案', 'topic-brief.json');
  const sceneIrPath = path.join(topic.dir, '文案', 'scene-ir.json');
  const hasBriefAndIr = existsSync(briefPath) && existsSync(sceneIrPath);
  const briefDoc = existsSync(briefPath)
    ? (readJson(briefPath) as Record<string, unknown> | null)
    : null;
  const rawTier = String(
    meta.conflictLensTier || meta.durationTier || briefDoc?.durationTier || ''
  );
  const shortTier = rawTier ? toShortDurationTier(rawTier) : '';
  const narrativeType = normalizeNarrativeModel(
    String(meta.narrativeType || briefDoc?.narrativeType || ''),
    topic.title
  );
  const trackId = normalizeCreatorTrackId(
    String(meta.trackId || briefDoc?.trackId || ''),
    topic.title
  );

  const prompt = hasBriefAndIr
    ? buildConflictLensProductionPrompt({
        topicId: topic.id,
        title: topic.title,
        topicDir: safeRealPath(topic.dir),
        conflictLensTier: rawTier || 'T2_3M_MECHANISM',
        briefPath: safeRealPath(briefPath),
        sceneIrPath: safeRealPath(sceneIrPath),
        narrativeType,
        trackId,
      })
    : buildManualTopicProductionPrompt({
        topicId: topic.id,
        title: topic.title,
        topicDir: safeRealPath(topic.dir),
        durationTier: shortTier || undefined,
        narrativeType,
      });

  const tags = ['conflict-lens', topic.id, ...(shortTier ? [shortTier] : [])];
  const created = await createAgentConversation({
    title: `${topic.id} · ${topic.title}`,
    prompt,
    tags,
    model: 'pro',
  });
  const startedAt = new Date().toISOString();
  if (created.conversationId) {
    await renameAgentConversation(created.conversationId, {
      title: `${topic.id} · ${topic.title}`,
      tags,
      pinned: true,
    });
    writeJson(metaPath, {
      ...meta,
      conversationId: created.conversationId,
      status: 'in_production',
      startedAt,
    });
    if (briefDoc) {
      writeJson(briefPath, {
        ...briefDoc,
        conversationId: created.conversationId,
        status: 'in_production',
        startedAt,
      });
    }
  }
  return {
    ok: Boolean(created.ok),
    topicId: topic.id,
    conversationId: String(created.conversationId || ''),
  };
}

export function recordHistoryTopicOutcome(params: {
  topicId: string;
  outcome: string;
  wbRoot?: string;
}): { topicId: string; outcome: 'pending' | 'win' | 'flat' | 'drop' } {
  const wbRoot = params.wbRoot || DEFAULT_WB_ROOT;
  const topic = getTopic(wbRoot, params.topicId);
  if (!topic) throw new Error(`选题不存在：${params.topicId}`);
  const valid = new Set(['pending', 'win', 'flat', 'drop']);
  const nextOutcome = valid.has(params.outcome)
    ? (params.outcome as 'pending' | 'win' | 'flat' | 'drop')
    : 'pending';
  const metaPath = path.join(topic.dir, '选题.json');
  const meta = (readJson(metaPath) as Record<string, unknown> | null) || {};
  writeJson(metaPath, {
    ...meta,
    outcome: nextOutcome,
    feedbackUpdatedAt: new Date().toISOString(),
  });
  invalidateTopicsCache(wbRoot);
  return { topicId: topic.id, outcome: nextOutcome };
}

export function listHistoryTopics(wbRoot = DEFAULT_WB_ROOT): HistoryTopicSummary[] {
  const topics = listTopics(wbRoot) as Array<{ id: string; dir: string; title: string }>;
  return topics
    .map((t) => {
      const meta = (readJson(path.join(t.dir, '选题.json')) as Record<string, unknown> | null) || {};
      const brief = readJson(path.join(t.dir, '文案', 'topic-brief.json')) as Record<
        string,
        unknown
      > | null;
      const locked = readJson(path.join(t.dir, '文案', 'locked-evidence.json')) as {
        facts?: unknown[];
      } | null;
      const qaReport = readJson(
        path.join(t.dir, '文案', 'review', 'pre-deliver-qa.json')
      ) as {
        ok?: boolean;
        blockers?: unknown[];
        warnings?: unknown[];
        checkedAt?: string;
      } | null;

      const conversationId = String(meta.conversationId || brief?.conversationId || '');
      const createdAt = String(meta.createdAt || '');
      const startedAt = String(
        meta.startedAt || brief?.startedAt || (conversationId ? createdAt : '')
      );
      const exported = hasExportedMp4(t.dir);
      const delivered = !exported && hasDeliveredProject(t.dir);
      const status: HistoryTopicSummary['status'] = exported
        ? 'exported'
        : delivered
          ? 'delivered'
          : meta.status === 'in_production' || conversationId
            ? 'in_production'
            : 'created';

      const rawOutcome = String(meta.outcome || 'pending');
      const outcome: HistoryTopicSummary['outcome'] =
        rawOutcome === 'win' || rawOutcome === 'flat' || rawOutcome === 'drop'
          ? rawOutcome
          : 'pending';

      return {
        id: t.id,
        dir: t.dir,
        title: String(meta.title || t.title),
        createdAt,
        startedAt,
        status,
        durationTier: String(meta.durationTier || brief?.durationTier || ''),
        conflictLensTier:
          typeof meta.conflictLensTier === 'string' ? meta.conflictLensTier : undefined,
        narrativeType:
          typeof meta.narrativeType === 'string'
            ? meta.narrativeType
            : typeof brief?.narrativeType === 'string'
              ? brief.narrativeType
              : undefined,
        trackId:
          typeof meta.trackId === 'string'
            ? meta.trackId
            : typeof brief?.trackId === 'string'
              ? brief.trackId
              : undefined,
        briefId: typeof meta.briefId === 'string' ? meta.briefId : undefined,
        conflictSkeleton: String(
          meta.conflictSkeleton || brief?.conflictSkeleton || brief?.openingContrast || ''
        ),
        visualArchetype:
          typeof meta.visualArchetype === 'string' ? meta.visualArchetype : undefined,
        halfLifeCategory:
          typeof meta.halfLifeCategory === 'string' ? meta.halfLifeCategory : undefined,
        conversationId,
        outcome,
        lockedFactCount: Array.isArray(locked?.facts) ? locked.facts.length : 0,
        artifacts: {
          hasBrief: Boolean(brief),
          hasSceneIr: existsSync(path.join(t.dir, '文案', 'scene-ir.json')),
          hasDossier: existsSync(path.join(t.dir, '文案', 'research-dossier.json')),
          hasScript: existsSync(path.join(t.dir, '文案', 'script.json')),
          hasCoverage: existsSync(path.join(t.dir, '素材', 'asset-coverage.json')),
          hasSubtitles: existsSync(path.join(t.dir, '文案', 'subtitles.srt')),
          hasDeliverPackage: existsSync(path.join(t.dir, '交付包', 'package.json')),
        },
        qaSummary: qaReport
          ? {
              ok: Boolean(qaReport.ok),
              blockersCount: Array.isArray(qaReport.blockers) ? qaReport.blockers.length : 0,
              warningsCount: Array.isArray(qaReport.warnings) ? qaReport.warnings.length : 0,
              checkedAt: String(qaReport.checkedAt || ''),
            }
          : null,
      };
    })
    .sort(
      (a, b) =>
        String(b.startedAt || b.createdAt).localeCompare(String(a.startedAt || a.createdAt)) ||
        b.id.localeCompare(a.id)
    );
}

export function annotateCardsWithHistoryOverlap(
  cards: TopicBriefCard[],
  wbRoot = DEFAULT_WB_ROOT
): TopicBriefCard[] {
  const topics = listTopics(wbRoot) as Array<{ id: string; dir: string; title: string }>;
  if (topics.length === 0) return cards;

  const urlToTopicIds = new Map<string, Set<string>>();
  for (const t of topics) {
    const locked = readJson(path.join(t.dir, '文案', 'locked-evidence.json')) as {
      facts?: Array<{ url?: string }>;
    } | null;
    for (const f of locked?.facts || []) {
      const u = String(f?.url || '').trim().toLowerCase();
      if (!u) continue;
      const set = urlToTopicIds.get(u) || new Set<string>();
      set.add(t.id);
      urlToTopicIds.set(u, set);
    }
  }

  return cards.map((card) => {
    const hitIds = new Set<string>();
    for (const anchor of card.factAnchors || []) {
      const u = String(anchor.sourceUrl || '').trim().toLowerCase();
      const matched = urlToTopicIds.get(u);
      if (matched) {
        matched.forEach((id) => hitIds.add(id));
      }
    }
    return hitIds.size > 0
      ? { ...card, alreadyPublishedTopicIds: Array.from(hitIds) }
      : card;
  });
}
