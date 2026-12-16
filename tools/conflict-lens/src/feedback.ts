import { readFile } from 'node:fs/promises';
import { compactNegativeFirewall } from './compactor.ts';
import {
  cleanupApprovedPackFiles,
  generateDownstreamProductionPack,
} from './downstream.ts';
import {
  type PromotedEpisodeResult,
  promoteBriefCardToEpisode,
  safeCleanupPromotedEpisode,
} from './promote-bridge.ts';
import { ensureCardVisualMotifIntegrity } from './prompt.ts';
import type {
  DownstreamProductionPack,
  DurationTier,
  NegativeFirewallStore,
  RejectCategory,
  RejectedPattern,
  TopicBriefCard,
} from './schema.ts';
import {
  isExplicitValidTier,
  isSafeBriefId,
  normalizeCreatorTrackId,
  normalizeDurationTier,
  normalizeNarrativeModel,
  normalizeRejectCategory,
  normalizeTriageAction,
  resolveProjectPath,
  writeJsonAtomic,
} from './utils.ts';

const CATEGORY_RULE_TEMPLATES: Record<RejectCategory, string> = {
  common_sense_fluff: '顺着大众直觉讲正确的废话，缺乏深层财务/物理/制度机制反转',
  unshootable_abstract: '概念过于抽象宏大，无法落地为空间对比、数据演化、结构拆解或时间线画面',
  overwashed_cliche: '已被大众自媒体反复洗稿的陈旧母题，缺乏一手增量事实',
  weak_evidence: '硬核事实锚点单薄，缺少精确量级对比或极端切片支撑',
  ephemeral_gossip: '48小时短命情绪吃瓜，无法挂载常青底层机制',
  cheap_marketing_tone: '带有廉价营销号贩卖焦虑或阴谋论腔调',
};

export async function loadFirewall(): Promise<NegativeFirewallStore> {
  const firewallPath = resolveProjectPath('data', 'rejected_patterns.json');
  try {
    const raw = await readFile(firewallPath, 'utf-8');
    return JSON.parse(raw) as NegativeFirewallStore;
  } catch {
    const fallback: NegativeFirewallStore = {
      updatedAt: new Date().toISOString(),
      globalLexicalBlacklist: ['震惊全球', '彻底凉了', '睡后收入'],
      standingNegativeRules: [],
      rejectedHistory: [],
    };
    await writeJsonAtomic(firewallPath, fallback);
    return fallback;
  }
}

export async function removeFirewallEntry(params: {
  standingRuleIndex?: number;
  blacklistWord?: string;
}): Promise<NegativeFirewallStore> {
  const firewallPath = resolveProjectPath('data', 'rejected_patterns.json');
  const firewall = await loadFirewall();

  if (
    params.standingRuleIndex !== undefined &&
    Number.isInteger(params.standingRuleIndex) &&
    params.standingRuleIndex >= 0 &&
    params.standingRuleIndex < firewall.standingNegativeRules.length
  ) {
    firewall.standingNegativeRules.splice(params.standingRuleIndex, 1);
  }

  if (params.blacklistWord && params.blacklistWord.trim()) {
    const target = params.blacklistWord.trim();
    firewall.globalLexicalBlacklist = firewall.globalLexicalBlacklist.filter(
      (w) => w !== target
    );
  }

  firewall.updatedAt = new Date().toISOString();
  await writeJsonAtomic(firewallPath, firewall);
  return firewall;
}

export async function loadBriefs(): Promise<TopicBriefCard[]> {
  const briefsPath = resolveProjectPath('data', 'briefs.json');
  try {
    const raw = await readFile(briefsPath, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as Array<Partial<TopicBriefCard>>).map((c) => {
      const ctx = `${c.workingTitle || ''} ${c.conflictSkeleton || ''}`;
      const normalized: TopicBriefCard = {
        ...(c as TopicBriefCard),
        narrativeType: normalizeNarrativeModel(c.narrativeType, ctx),
        trackId: normalizeCreatorTrackId(c.trackId, ctx),
      };
      if (normalized.status !== 'auto_vetoed') {
        ensureCardVisualMotifIntegrity(normalized, { requireVerifiedUrl: false });
      }
      return normalized;
    });
  } catch {
    return [];
  }
}

export async function saveBriefs(
  incomingBriefs: TopicBriefCard[],
  options: { preserveDecisions?: boolean } = { preserveDecisions: true }
): Promise<TopicBriefCard[]> {
  const briefsPath = resolveProjectPath('data', 'briefs.json');

  if (options.preserveDecisions === false) {
    await writeJsonAtomic(briefsPath, incomingBriefs);
    return incomingBriefs;
  }

  const existing = await loadBriefs();
  const decidedById = new Map<string, TopicBriefCard>();
  const decidedByTitle = new Map<string, TopicBriefCard>();

  for (const oldCard of existing) {
    if (
      oldCard.status === 'approved' ||
      oldCard.status === 'stashed' ||
      oldCard.status === 'rejected'
    ) {
      decidedById.set(oldCard.id, oldCard);
      decidedByTitle.set(oldCard.workingTitle.trim(), oldCard);
    }
  }

  const mergedIds = new Set<string>();
  const merged: TopicBriefCard[] = incomingBriefs.map((card) => {
    const matched =
      decidedById.get(card.id) || decidedByTitle.get(card.workingTitle.trim());
    if (matched) {
      mergedIds.add(matched.id);
      return {
        ...card,
        id: matched.id,
        recommendedTier: matched.recommendedTier,
        status: matched.status,
        triageDecision: matched.triageDecision,
      };
    }
    mergedIds.add(card.id);
    return card;
  });

  for (const oldDecided of decidedById.values()) {
    if (!mergedIds.has(oldDecided.id)) {
      merged.push(oldDecided);
    }
  }

  await writeJsonAtomic(briefsPath, merged);
  return merged;
}

export async function updateBriefTier(
  briefId: string,
  rawTier: string,
  options: { wbRoot?: string } = {}
): Promise<{
  updatedCard: TopicBriefCard;
  productionPack?: DownstreamProductionPack;
  promotedEpisode?: PromotedEpisodeResult;
}> {
  if (!isSafeBriefId(briefId)) {
    throw new Error(`非法的选题卡片 ID: ${briefId}`);
  }
  if (!isExplicitValidTier(rawTier)) {
    throw new Error(`无效的时长档位: ${rawTier}`);
  }
  const nextTier: DurationTier = normalizeDurationTier(rawTier);
  const briefsPath = resolveProjectPath('data', 'briefs.json');
  const briefs = await loadBriefs();
  const target = briefs.find((b) => b.id === briefId);
  if (!target) {
    throw new Error(`未找到选题卡片: ${briefId}`);
  }

  target.recommendedTier = nextTier;
  let productionPack: DownstreamProductionPack | undefined;
  let promotedEpisode: PromotedEpisodeResult | undefined;

  if (target.status === 'approved') {
    const generated = await generateDownstreamProductionPack(target, {
      persistToDisk: true,
      overrideTier: nextTier,
    });
    productionPack = generated.pack;
    if (target.triageDecision) {
      target.triageDecision.downstreamExportPath = generated.markdownPath;
      target.triageDecision.productionPackJsonPath = generated.jsonPath;
    }
    if (options.wbRoot || target.triageDecision?.promotedTopicId) {
      promotedEpisode = await promoteBriefCardToEpisode({
        card: target,
        pack: generated.pack,
        wbRoot: options.wbRoot,
        launchSession: false,
      });
      if (target.triageDecision) {
        target.triageDecision.promotedTopicId = promotedEpisode.topic.id;
        target.triageDecision.promotedTopicDir = promotedEpisode.topic.dir;
      }
    }
  }

  await writeJsonAtomic(briefsPath, briefs);
  return { updatedCard: target, productionPack, promotedEpisode };
}

export async function applyTriageDecision(params: {
  briefId: string;
  action: string;
  overrideTier?: string;
  customTitle?: string;
  rejectCategory?: string;
  rejectReason?: string;
  blockedKeywords?: string[];
  wbRoot?: string;
  launchSession?: boolean;
}): Promise<{
  updatedCard: TopicBriefCard;
  newNegativePattern?: RejectedPattern;
  exportedPath?: string;
  productionPackJsonPath?: string;
  productionPack?: DownstreamProductionPack;
  promotedEpisode?: PromotedEpisodeResult;
  episodeCleanup?: { cleaned: boolean; note: string };
  autoCompactedCount?: number;
}> {
  if (!isSafeBriefId(params.briefId)) {
    throw new Error(`非法的选题卡片 ID: ${params.briefId}`);
  }
  const normalizedAction = normalizeTriageAction(params.action);
  const briefsPath = resolveProjectPath('data', 'briefs.json');
  const firewallPath = resolveProjectPath('data', 'rejected_patterns.json');

  const briefs = await loadBriefs();
  const target = briefs.find((b) => b.id === params.briefId);
  if (!target) {
    throw new Error(`未找到选题卡片: ${params.briefId}`);
  }

  if (params.overrideTier && isExplicitValidTier(params.overrideTier)) {
    target.recommendedTier = normalizeDurationTier(params.overrideTier);
  }
  if (params.customTitle && params.customTitle.trim()) {
    target.workingTitle = params.customTitle.trim().slice(0, 120);
  }

  const prevStatus = target.status;
  const prevPromotedId = target.triageDecision?.promotedTopicId;
  const prevPromotedDir = target.triageDecision?.promotedTopicDir;
  const now = new Date().toISOString();
  let episodeCleanup: { cleaned: boolean; note: string } | undefined;

  // 若原先已立项，现改判为待审/暂存/毙稿，同步清理 output/approved 过期交接文件，并安全检查项目输出空目录
  if (prevStatus === 'approved' && normalizedAction !== 'approved') {
    await cleanupApprovedPackFiles(target.id);
    if (prevPromotedId || prevPromotedDir) {
      episodeCleanup = safeCleanupPromotedEpisode({
        topicId: prevPromotedId,
        topicDir: prevPromotedDir,
        wbRoot: params.wbRoot,
      });
    }
  }

  // 若原先已毙稿，现撤销回滚或改判立项/暂存，同步清除该题在 rejectedHistory 中的负样本误记
  if (prevStatus === 'rejected' && normalizedAction !== 'rejected') {
    const firewall = await loadFirewall();
    firewall.rejectedHistory = (firewall.rejectedHistory || []).filter(
      (r) => r.briefId !== target.id
    );
    firewall.updatedAt = now;
    await writeJsonAtomic(firewallPath, firewall);
  }

  if (normalizedAction === 'pending') {
    target.status = 'pending';
    target.triageDecision = undefined;
    await writeJsonAtomic(briefsPath, briefs);
    return { updatedCard: target, episodeCleanup };
  }

  target.status = normalizedAction;

  let exportedPath: string | undefined;
  let productionPackJsonPath: string | undefined;
  let productionPack: DownstreamProductionPack | undefined;
  let promotedEpisode: PromotedEpisodeResult | undefined;
  let newNegativePattern: RejectedPattern | undefined;
  let autoCompactedCount = 0;

  if (normalizedAction === 'approved') {
    const generated = await generateDownstreamProductionPack(target, {
      persistToDisk: true,
    });
    exportedPath = generated.markdownPath;
    productionPackJsonPath = generated.jsonPath;
    productionPack = generated.pack;

    if (params.wbRoot) {
      promotedEpisode = await promoteBriefCardToEpisode({
        card: target,
        pack: generated.pack,
        wbRoot: params.wbRoot,
        customTitle: params.customTitle,
        launchSession: params.launchSession,
      });
    }
  }

  const validCategory = normalizeRejectCategory(params.rejectCategory);

  if (normalizedAction === 'rejected') {
    const reason = (params.rejectReason || CATEGORY_RULE_TEMPLATES[validCategory]).trim();
    const firewall = await loadFirewall();

    const explicitBlocked = (params.blockedKeywords || [])
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);

    const extractedNegativeRule = `禁止类似《${target.workingTitle}》的表层切口（归类：${CATEGORY_RULE_TEMPLATES[validCategory]}；审稿人批注：「${reason}」）。`;

    newNegativePattern = {
      id: `rej_${Date.now()}`,
      rejectedAt: now,
      briefId: target.id,
      rejectedTitle: target.workingTitle,
      conflictSkeleton: target.conflictSkeleton,
      category: validCategory,
      userOneLineReason: reason,
      extractedNegativeRule,
      blockedKeywords: explicitBlocked,
      compactedIntoRule: false,
    };

    firewall.rejectedHistory = (firewall.rejectedHistory || []).filter(
      (r) => r.briefId !== target.id
    );
    firewall.rejectedHistory.push(newNegativePattern);
    firewall.updatedAt = now;
    await writeJsonAtomic(firewallPath, firewall);

    const compactRes = await compactNegativeFirewall(firewall, false);
    autoCompactedCount = compactRes.compactedCount;
  }

  target.triageDecision = {
    decidedAt: now,
    action: normalizedAction,
    rejectCategory: normalizedAction === 'rejected' ? validCategory : undefined,
    rejectReason: params.rejectReason,
    downstreamExportPath: exportedPath,
    productionPackJsonPath,
    promotedTopicId: promotedEpisode?.topic.id,
    promotedTopicDir: promotedEpisode?.topic.dir,
    conversationId: promotedEpisode?.conversationId,
    episodeCleanupNote: episodeCleanup?.note,
  };

  await writeJsonAtomic(briefsPath, briefs);
  return {
    updatedCard: target,
    newNegativePattern,
    exportedPath,
    productionPackJsonPath,
    productionPack,
    promotedEpisode,
    episodeCleanup,
    autoCompactedCount,
  };
}
