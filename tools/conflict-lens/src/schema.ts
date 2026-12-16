/**
 * ConflictLens 核心数据结构契约 (Schema v2.3 - event-media-v3 深度集成版)
 */

export type SourceTier =
  | 'high_potential'
  | 'public_sentiment'
  | 'outlier_benchmark';

export type DurationTier =
  | 'T1_60S_SLICE'
  | 'T2_3M_MECHANISM'
  | 'T3_8M_DEEP_DIVE'
  | 'T4_15M_DOCUMENTARY';

export type EventMediaShortTier = 'T1' | 'T2' | 'T3' | 'T4';

export type VisualArchetype =
  | 'data_contrast'
  | 'system_breakdown'
  | 'timeline_cascade'
  | 'spatial_scale';

/**
 * 与 references/narrative-architectures.md 2.0 及 tools/taste-engine 严格 1:1 对齐的 6 大叙事模型
 */
export type NarrativeModelType =
  | 'ledger'
  | 'contrast'
  | 'rule'
  | 'identity'
  | 'cost'
  | 'process';

/**
 * 与 .creator-profile/profile.json trackWeights 对齐的 6 大内容赛道
 */
export type CreatorTrackId =
  | 'wealth-biz'
  | 'hard-sci'
  | 'society-data'
  | 'career-eff'
  | 'health-body'
  | 'psych-mind';

export type TriageStatus =
  | 'pending'
  | 'approved'
  | 'stashed'
  | 'rejected'
  | 'auto_vetoed';

export type SourceFeedType =
  | 'rss'
  | 'hn_api'
  | 'arxiv_api'
  | 'github_api'
  | 'outlier_rss'
  | 'hf_papers_api'
  | 'github_trending_html'
  | 'zhihu_hot_api'
  | 'bilibili_ranking_api'
  | 'bilibili_up_api'
  | 'douyin_hot_api'
  | 'toutiao_hot_api';

export interface SourceFeedConfig {
  id: string;
  name: string;
  tier: SourceTier;
  type: SourceFeedType;
  host: string;
  path: string;
  enabled: boolean;
  tags: string[];
  baselineMedianMetric?: number;
  outlierMultiplier?: number;
  lastCalibratedAt?: string;
}

export interface FeedHarvestDiagnostic {
  feedId: string;
  name: string;
  tier: SourceTier;
  ok: boolean;
  fetchedCount: number;
  acceptedCount: number;
  note?: string;
}

export interface RebuttalComment {
  author?: string;
  upvotes: number;
  excerpt: string;
  rebuttalSignal: string;
}

export interface RawSignal {
  id: string;
  sourceId: string;
  sourceName: string;
  tier: SourceTier;
  title: string;
  summary: string;
  controversyOrDelta?: string;
  topRebuttals?: RebuttalComment[];
  url: string;
  publishedAt: string;
  metrics?: {
    viewsOrScore?: number;
    commentsCount?: number;
    baselineMedian?: number;
    outlierRatio?: number;
    medianSource?: 'rolling_feed_window' | 'configured_baseline';
  };
  tags: string[];
}

export interface SignalCluster {
  clusterId: string;
  topicTag: string;
  primarySignal: RawSignal;
  supportingSignals: RawSignal[];
  hasCrossTierSynergy: boolean;
  similarityScore?: number;
  matchingMethod?: 'llm_semantic' | 'bilingual_tfidf' | 'single_signal';
}

export interface DimensionJudgment {
  passed: boolean;
  vetoTriggered: boolean;
  vetoReason?: string;
  reasoning: string;
}

export interface FourDimEvaluation {
  cognitiveContrast: DimensionJudgment & {
    publicIntuition: string;
    actualMechanism: string;
  };
  factGranularity: DimensionJudgment & {
    verifiedAnchorCount: number;
  };
  visualShootability: DimensionJudgment & {
    primaryVisualForm: VisualArchetype;
  };
  halfLife: DimensionJudgment & {
    halfLifeCategory: 'ephemeral_48h' | 'timely_hook_evergreen_core' | 'evergreen_fundamental';
  };
}

export interface FactAnchor {
  claim: string;
  evidenceType: 'exact_metric' | 'historical_slice' | 'extreme_case' | 'actor_game';
  sourceTitle: string;
  sourceUrl: string;
  urlVerifiedInInput: boolean;
}

export interface VisualMotif {
  archetype: VisualArchetype;
  climaxSceneDescription: string;
  dataOrStructureElements: string;
}

export interface TopicBriefCard {
  id: string;
  createdAt: string;
  status: TriageStatus;
  workingTitle: string;
  conflictSkeleton: string;
  recommendedTier: DurationTier;
  tierRationale: string;
  narrativeType: NarrativeModelType;
  trackId: CreatorTrackId;
  visualMotifs: VisualMotif[];
  factAnchors: FactAnchor[];
  evaluation: FourDimEvaluation;
  sourceTiersInvolved: SourceTier[];
  crossTierSynergy: boolean;
  evaluationEngine?: 'llm' | 'deterministic_heuristic';
  engineDiagnostic?: string;
  alreadyPublishedTopicIds?: string[];
  triageDecision?: {
    decidedAt: string;
    action: 'approved' | 'stashed' | 'rejected';
    rejectCategory?: RejectCategory;
    rejectReason?: string;
    downstreamExportPath?: string;
    productionPackJsonPath?: string;
    promotedTopicId?: string;
    promotedTopicDir?: string;
    conversationId?: string;
    episodeCleanupNote?: string;
  };
}

export type RejectCategory =
  | 'common_sense_fluff'
  | 'unshootable_abstract'
  | 'overwashed_cliche'
  | 'weak_evidence'
  | 'ephemeral_gossip'
  | 'cheap_marketing_tone';

export interface RejectedPattern {
  id: string;
  rejectedAt: string;
  briefId: string;
  rejectedTitle: string;
  conflictSkeleton: string;
  category: RejectCategory;
  userOneLineReason: string;
  extractedNegativeRule: string;
  blockedKeywords: string[];
  compactedIntoRule?: boolean;
}

export interface NegativeFirewallStore {
  updatedAt: string;
  lastCompactedAt?: string;
  globalLexicalBlacklist: string[];
  standingNegativeRules: string[];
  rejectedHistory: RejectedPattern[];
}

export interface DownstreamSceneBlock {
  sceneId: string;
  phaseLabel: string;
  startSec: number;
  durationSec: number;
  visualArchetype: VisualArchetype;
  spokenCopyDraft: string;
  motionGraphicsSpec: {
    layoutType: string;
    recommendedArchetypes: string[];
    primaryDataOrNodes: string;
    animationAction: string;
    designTokenHint: string;
  };
  boundFactClaim?: string;
}

export interface DownstreamProductionPack {
  briefId: string;
  generatedAt: string;
  workingTitle: string;
  targetTier: DurationTier;
  shortTier: EventMediaShortTier;
  narrativeType: NarrativeModelType;
  trackId: CreatorTrackId;
  estimatedTotalDurationSec: number;
  coreConflictHook: string;
  naturalSpeechAudit: {
    passed: boolean;
    flaggedPhrasesRemoved: string[];
  };
  scenes: DownstreamSceneBlock[];
  deepResearchQueries: string[];
}

export type LlmProviderId = 'ark' | 'deepseek' | 'openai';

export interface LlmProviderPreset {
  id: LlmProviderId;
  label: string;
  baseUrl: string;
  defaultModel: string;
  envKey: string;
}

export interface PublicLlmApiStatus {
  configured: boolean;
  mode: 'llm' | 'deterministic';
  provider: LlmProviderId;
  providerLabel: string;
  baseUrl: string;
  model: string;
  keyHint: string;
  source: 'env' | 'local' | 'none';
  presets: LlmProviderPreset[];
}

export interface LlmLiveProbeResult {
  configured: boolean;
  reachable: boolean;
  provider: LlmProviderId;
  providerLabel: string;
  model: string;
  latencyMs?: number;
  httpStatus?: number;
  checkedAt: string;
  error?: string;
}

export interface BridgeLiveProbeResult {
  configured: boolean;
  reachable: boolean;
  connected: boolean;
  hasHttpBridge: boolean;
  hasProject: boolean;
  lsAddressMasked: string;
  updatedAt: string;
  checkedAt: string;
  latencyMs?: number;
  httpStatus?: number;
  error?: string;
}

export type HealthLightLevel = 'green' | 'amber' | 'red';

export type HealthModuleId =
  | 'rpc_storage'
  | 'public_feeds'
  | 'domestic_feeds'
  | 'llm_engine'
  | 'agy_bridge'
  | 'automation_ops';

export interface HealthModuleIndicator {
  id: HealthModuleId;
  label: string;
  shortValue: string;
  level: HealthLightLevel;
  summary: string;
  checkMethod: string;
  latencyMs?: number;
  actionHint?: string;
}

export interface SystemHealthReport {
  checkedAt: string;
  mode: 'quick' | 'deep';
  overallLevel: HealthLightLevel;
  modules: HealthModuleIndicator[];
}

export interface HistoryTopicSummary {
  id: string;
  dir: string;
  title: string;
  createdAt: string;
  startedAt: string;
  status: 'created' | 'in_production' | 'delivered' | 'exported';
  durationTier: string;
  conflictLensTier?: string;
  narrativeType?: string;
  trackId?: string;
  briefId?: string;
  conflictSkeleton?: string;
  visualArchetype?: string;
  halfLifeCategory?: string;
  conversationId: string;
  outcome: 'pending' | 'win' | 'flat' | 'drop';
  lockedFactCount: number;
  artifacts: {
    hasBrief: boolean;
    hasSceneIr: boolean;
    hasDossier: boolean;
    hasScript: boolean;
    hasCoverage: boolean;
    hasSubtitles: boolean;
    hasDeliverPackage: boolean;
  };
  qaSummary: {
    ok: boolean;
    blockersCount: number;
    warningsCount: number;
    checkedAt: string;
  } | null;
}
