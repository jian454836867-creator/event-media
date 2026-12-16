import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

type SourceTier = "high_potential" | "public_sentiment" | "outlier_benchmark";

type DurationTier =
  | "T1_60S_SLICE"
  | "T2_3M_MECHANISM"
  | "T3_8M_DEEP_DIVE"
  | "T4_15M_DOCUMENTARY";

type VisualArchetype =
  | "data_contrast"
  | "system_breakdown"
  | "timeline_cascade"
  | "spatial_scale";

type NarrativeModelType =
  | "ledger"
  | "contrast"
  | "rule"
  | "identity"
  | "cost"
  | "process";

type CreatorTrackId =
  | "wealth-biz"
  | "hard-sci"
  | "society-data"
  | "career-eff"
  | "health-body"
  | "psych-mind";

type TriageStatus =
  | "pending"
  | "approved"
  | "stashed"
  | "rejected"
  | "auto_vetoed";

type RejectCategory =
  | "common_sense_fluff"
  | "unshootable_abstract"
  | "overwashed_cliche"
  | "weak_evidence"
  | "ephemeral_gossip"
  | "cheap_marketing_tone";

type SourceFeedType =
  | "rss"
  | "hn_api"
  | "arxiv_api"
  | "github_api"
  | "outlier_rss"
  | "hf_papers_api"
  | "github_trending_html"
  | "zhihu_hot_api"
  | "bilibili_ranking_api"
  | "bilibili_up_api"
  | "douyin_hot_api"
  | "toutiao_hot_api";

type SourceFeedConfig = {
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
};

type FeedHarvestDiagnostic = {
  feedId: string;
  name: string;
  tier: SourceTier;
  ok: boolean;
  fetchedCount: number;
  acceptedCount: number;
  note?: string;
};

type DimensionJudgment = {
  passed: boolean;
  vetoTriggered: boolean;
  vetoReason?: string;
  reasoning: string;
};

type FourDimEvaluation = {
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
    halfLifeCategory:
      | "ephemeral_48h"
      | "timely_hook_evergreen_core"
      | "evergreen_fundamental";
  };
};

type FactAnchor = {
  claim: string;
  evidenceType: string;
  sourceTitle: string;
  sourceUrl: string;
  urlVerifiedInInput: boolean;
};

type VisualMotif = {
  archetype: VisualArchetype;
  climaxSceneDescription: string;
  dataOrStructureElements: string;
};

type TopicBriefCard = {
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
  evaluationEngine?: "llm" | "deterministic_heuristic";
  engineDiagnostic?: string;
  alreadyPublishedTopicIds?: string[];
  triageDecision?: {
    decidedAt: string;
    action: "approved" | "stashed" | "rejected";
    rejectCategory?: RejectCategory;
    rejectReason?: string;
    promotedTopicId?: string;
    promotedTopicDir?: string;
    conversationId?: string;
    episodeCleanupNote?: string;
  };
};

type RejectedPattern = {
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
};

type NegativeFirewallStore = {
  updatedAt: string;
  lastCompactedAt?: string;
  globalLexicalBlacklist: string[];
  standingNegativeRules: string[];
  rejectedHistory: RejectedPattern[];
};

type DownstreamSceneBlock = {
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
};

type DownstreamProductionPack = {
  briefId: string;
  generatedAt: string;
  workingTitle: string;
  targetTier: DurationTier;
  shortTier: "T1" | "T2" | "T3" | "T4";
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
};

type LlmProviderPreset = {
  id: "ark" | "deepseek" | "openai";
  label: string;
  baseUrl: string;
  defaultModel: string;
  envKey: string;
};

type PublicLlmApiStatus = {
  configured: boolean;
  mode: "llm" | "deterministic";
  provider: "ark" | "deepseek" | "openai";
  providerLabel: string;
  baseUrl: string;
  model: string;
  keyHint: string;
  source: "env" | "local" | "none";
  presets: LlmProviderPreset[];
};

type HistoryTopicSummary = {
  id: string;
  dir: string;
  title: string;
  createdAt: string;
  startedAt: string;
  status: "created" | "in_production" | "delivered" | "exported";
  durationTier: string;
  conflictLensTier?: string;
  narrativeType?: string;
  trackId?: string;
  briefId?: string;
  conflictSkeleton?: string;
  visualArchetype?: string;
  halfLifeCategory?: string;
  conversationId: string;
  outcome: "pending" | "win" | "flat" | "drop";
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
};

type BridgeStatus = {
  configured?: boolean;
  reachable?: boolean;
  connected: boolean;
  hasHttpBridge: boolean;
  hasProject: boolean;
  lsAddressMasked?: string;
  updatedAt: string;
  latencyMs?: number;
  error?: string;
};

type HealthLightLevel = "green" | "amber" | "red";

type HealthModuleId =
  | "rpc_storage"
  | "public_feeds"
  | "domestic_feeds"
  | "llm_engine"
  | "agy_bridge"
  | "automation_ops";

type HealthModuleIndicator = {
  id: HealthModuleId;
  label: string;
  shortValue: string;
  level: HealthLightLevel;
  summary: string;
  checkMethod: string;
  latencyMs?: number;
  actionHint?: string;
};

type SystemHealthReport = {
  checkedAt: string;
  mode: "quick" | "deep";
  overallLevel: HealthLightLevel;
  modules: HealthModuleIndicator[];
};

type ConflictLensStatePayload = {
  briefs: TopicBriefCard[];
  firewall: NegativeFirewallStore | null;
  feeds: SourceFeedConfig[];
  topics: HistoryTopicSummary[];
  apiStatus: PublicLlmApiStatus | null;
  bridgeStatus: BridgeStatus | null;
};

type ActiveTab = "pending" | "approved" | "stashed" | "vetoed" | "history";

const TIER_MAP: Record<DurationTier, string> = {
  T1_60S_SLICE: "T1 · 60秒极速爆款 (4拍穿透)",
  T2_3M_MECHANISM: "T2 · 2-4分钟深度拆解 (先果后因5幕)",
  T3_8M_DEEP_DIVE: "T3 · 5-10分钟专题调查 (深水区6幕)",
  T4_15M_DOCUMENTARY: "T4 · 10分钟+纪录长片 (零序幕+4章+终章)",
};

const ARCHETYPE_MAP: Record<VisualArchetype, string> = {
  data_contrast: "悬殊数据动态对比",
  system_breakdown: "黑盒系统结构拆解",
  timeline_cascade: "崩溃链路时间线推演",
  spatial_scale: "空间尺度与流向对比",
};

const SOURCE_TIER_LABEL: Record<SourceTier, string> = {
  high_potential: "高势能一手源",
  public_sentiment: "评论区反驳切口",
  outlier_benchmark: "对标 >=3x 爆款",
};

const REJECT_CATS: Array<{ key: RejectCategory; label: string }> = [
  { key: "common_sense_fluff", label: "太水 / 正确的废话" },
  { key: "unshootable_abstract", label: "视觉没法拍 / 纯嘴炮" },
  { key: "overwashed_cliche", label: "洗过八百遍的老生常谈" },
  { key: "weak_evidence", label: "缺乏硬核数据锚点" },
  { key: "ephemeral_gossip", label: "48h短命吃瓜" },
  { key: "cheap_marketing_tone", label: "廉价营销号味" },
];

async function parseJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`接口返回非 JSON 数据 (HTTP ${res.status})`);
  }
}

async function getApi<T>(pathWithQuery: string): Promise<T> {
  const res = await fetch(`/api/conflict-lens/${pathWithQuery}`, {
    cache: "no-store",
  });
  const data = await parseJson<T & { error?: string }>(res);
  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
  return data;
}

async function postApi<T>(
  route: string,
  body: Record<string, unknown>
): Promise<T> {
  const res = await fetch(`/api/conflict-lens/${route}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await parseJson<T & { error?: string }>(res);
  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
  return data;
}

export const ConflictLensModal: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    const saved = localStorage.getItem("wb-conflict-lens-theme");
    return saved === "light" ? "light" : "dark";
  });

  const [state, setState] = useState<ConflictLensStatePayload>({
    briefs: [],
    firewall: null,
    feeds: [],
    topics: [],
    apiStatus: null,
    bridgeStatus: null,
  });

  const [currentTab, setCurrentTab] = useState<ActiveTab>("pending");
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [diagnostics, setDiagnostics] = useState<FeedHarvestDiagnostic[]>([]);
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [autoLaunchSession, setAutoLaunchSession] = useState(true);
  const [activeAgentConvId, setActiveAgentConvId] = useState("");
  const [activeAgentRunState, setActiveAgentRunState] = useState("");
  const [healthReport, setHealthReport] = useState<SystemHealthReport | null>(
    null
  );
  const [healthChecking, setHealthChecking] = useState(false);
  const [healthDrawerOpen, setHealthDrawerOpen] = useState(false);

  // 手动快速建题
  const [manualTitle, setManualTitle] = useState("");

  // 卡片抽屉与草稿状态
  const [openPackIds, setOpenPackIds] = useState<Record<string, boolean>>({});
  const [loadedPacks, setLoadedPacks] = useState<
    Record<string, DownstreamProductionPack>
  >({});
  const [openRejectIds, setOpenRejectIds] = useState<Record<string, boolean>>({});
  const [selectedCatByCard, setSelectedCatByCard] = useState<
    Record<string, RejectCategory>
  >({});
  const [draftReasonByCard, setDraftReasonByCard] = useState<
    Record<string, string>
  >({});
  const [draftKwByCard, setDraftKwByCard] = useState<Record<string, string>>({});

  // 右侧边栏状态
  const [newRuleText, setNewRuleText] = useState("");
  const [newBlacklistWord, setNewBlacklistWord] = useState("");
  const [injectTier, setInjectTier] = useState<SourceTier>("high_potential");
  const [injectTitle, setInjectTitle] = useState("");
  const [injectSummary, setInjectSummary] = useState("");
  const [injectUrl, setInjectUrl] = useState("");
  const [sourcesExpanded, setSourcesExpanded] = useState(false);
  const [medianDrafts, setMedianDrafts] = useState<Record<string, string>>({});

  // API 配置抽屉
  const [apiDrawerOpen, setApiDrawerOpen] = useState(false);
  const [apiProvider, setApiProvider] = useState<"ark" | "deepseek" | "openai">(
    "deepseek"
  );
  const [apiBaseUrl, setApiBaseUrl] = useState("");
  const [apiModel, setApiModel] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");

  // 历史选题筛选
  const [historyFilter, setHistoryFilter] = useState<
    "all" | "exported" | "delivered" | "in_production" | "created"
  >("all");
  const [historyQuery, setHistoryQuery] = useState("");
  const [selectedHistoryId, setSelectedHistoryId] = useState("");

  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const rejectInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const palette = useMemo(
    () =>
      theme === "dark"
        ? {
            bg: "#0d0f12",
            panel: "#151921",
            panelAlt: "#11151d",
            panelHover: "#1b202b",
            border: "#262d3d",
            text: "#e8ecf4",
            muted: "#8b95a7",
            accent: "#4f8cff",
            accentBg: "rgba(79, 140, 255, 0.14)",
            green: "#30c48d",
            greenBg: "rgba(48, 196, 141, 0.14)",
            amber: "#f5b041",
            amberBg: "rgba(245, 176, 65, 0.14)",
            red: "#f05252",
            redBg: "rgba(240, 82, 82, 0.14)",
            inputBg: "#0b0e14",
          }
        : {
            bg: "#f4f6fa",
            panel: "#ffffff",
            panelAlt: "#f8fafc",
            panelHover: "#eef2f7",
            border: "#d5dce6",
            text: "#18202c",
            muted: "#5b677a",
            accent: "#2563eb",
            accentBg: "rgba(37, 99, 235, 0.10)",
            green: "#0d9468",
            greenBg: "rgba(13, 148, 104, 0.11)",
            amber: "#c27803",
            amberBg: "rgba(194, 120, 3, 0.11)",
            red: "#dc2626",
            redBg: "rgba(220, 38, 38, 0.10)",
            inputBg: "#ffffff",
          },
    [theme]
  );

  useEffect(() => {
    localStorage.setItem("wb-conflict-lens-theme", theme);
  }, [theme]);

  const loadState = useCallback(async () => {
    try {
      setError("");
      const data = await getApi<ConflictLensStatePayload>("state");
      setState({
        briefs: Array.isArray(data.briefs) ? data.briefs : [],
        firewall: data.firewall || null,
        feeds: Array.isArray(data.feeds) ? data.feeds : [],
        topics: Array.isArray(data.topics) ? data.topics : [],
        apiStatus: data.apiStatus || null,
        bridgeStatus: data.bridgeStatus || null,
      });
      if (data.apiStatus) {
        setApiProvider(data.apiStatus.provider);
        setApiBaseUrl(data.apiStatus.baseUrl);
        setApiModel(data.apiStatus.model);
      }
      if (Array.isArray(data.topics) && data.topics.length > 0) {
        setSelectedHistoryId((prev) => prev || data.topics[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const loadHealth = useCallback(async (force = false) => {
    setHealthChecking(true);
    try {
      const res = await getApi<{ ok: boolean; health: SystemHealthReport }>(
        force ? "health?mode=deep&force=1" : "health?mode=deep"
      );
      if (res.health) {
        setHealthReport(res.health);
      }
    } catch {
      // 保留上一次体检快照
    } finally {
      setHealthChecking(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadState();
      void loadHealth(false);
    }
  }, [open, loadState, loadHealth]);

  useEffect(() => {
    if (!open || !activeAgentConvId) return;
    const timer = window.setInterval(() => {
      void getApi<{
        agent: { runState: string };
        topics: HistoryTopicSummary[];
        bridgeStatus: BridgeStatus;
      }>(`agent-status?conversationId=${encodeURIComponent(activeAgentConvId)}`)
        .then((res) => {
          setActiveAgentRunState(res.agent.runState);
          setState((prev) => ({
            ...prev,
            topics: Array.isArray(res.topics) ? res.topics : prev.topics,
            bridgeStatus: res.bridgeStatus || prev.bridgeStatus,
          }));
          if (res.agent.runState !== "RUN_STATE_RUNNING") {
            setActiveAgentConvId("");
          }
        })
        .catch(() => {
          // 忽略瞬时轮询波动
        });
    }, 4500);
    return () => window.clearInterval(timer);
  }, [open, activeAgentConvId]);

  const filteredBriefs = useMemo(() => {
    if (currentTab === "history") return [];
    if (currentTab === "vetoed") {
      return state.briefs.filter(
        (b) => b.status === "auto_vetoed" || b.status === "rejected"
      );
    }
    return state.briefs.filter((b) => b.status === currentTab);
  }, [state.briefs, currentTab]);

  useEffect(() => {
    if (filteredBriefs.length === 0) {
      setFocusedIndex(0);
    } else if (focusedIndex >= filteredBriefs.length) {
      setFocusedIndex(filteredBriefs.length - 1);
    }
  }, [filteredBriefs.length, focusedIndex]);

  const runAction = useCallback(
    async (label: string, fn: () => Promise<void>) => {
      setBusy(true);
      setBusyLabel(label);
      setError("");
      try {
        await fn();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
        setBusyLabel("");
      }
    },
    []
  );

  const handleRerunPipeline = useCallback(() => {
    void runAction("正在执行跨语种聚类与四维一票否决...", async () => {
      const data = await postApi<{
        briefs: TopicBriefCard[];
        firewall: NegativeFirewallStore;
        topics: HistoryTopicSummary[];
      }>("run-pipeline", {});
      setState((prev) => ({
        ...prev,
        briefs: Array.isArray(data.briefs) ? data.briefs : prev.briefs,
        firewall: data.firewall || prev.firewall,
        topics: Array.isArray(data.topics) ? data.topics : prev.topics,
      }));
      setCurrentTab("pending");
      setFocusedIndex(0);
      setNotice("已重跑四维冲突过滤并刷新立项卡片池");
    });
  }, [runAction]);

  const handleHarvestAndFilter = useCallback(() => {
    void runAction("正在 8 路并发探测 39 源、提取反驳评论并过滤...", async () => {
      const data = await postApi<{
        harvestedLiveCount: number;
        diagnostics: FeedHarvestDiagnostic[];
        briefs: TopicBriefCard[];
        firewall: NegativeFirewallStore;
        topics: HistoryTopicSummary[];
      }>("harvest-and-filter", {});
      const diags = Array.isArray(data.diagnostics) ? data.diagnostics : [];
      setDiagnostics(diags);
      setState((prev) => ({
        ...prev,
        briefs: Array.isArray(data.briefs) ? data.briefs : prev.briefs,
        firewall: data.firewall || prev.firewall,
        topics: Array.isArray(data.topics) ? data.topics : prev.topics,
      }));
      setCurrentTab("pending");
      setFocusedIndex(0);
      const okCount = diags.filter((d) => d.ok).length;
      setNotice(
        data.harvestedLiveCount > 0
          ? `连通 ${okCount}/${diags.length} 源，采集 ${data.harvestedLiveCount} 条新线索并完成四维过滤`
          : `连通 ${okCount}/${diags.length} 源，暂无过门槛新线索，已按本地线索池完成过滤`
      );
      void loadHealth(true);
    });
  }, [runAction, loadHealth]);

  const handleTriage = useCallback(
    (
      briefId: string,
      action: "approved" | "stashed" | "rejected" | "pending",
      extra: {
        rejectCategory?: RejectCategory;
        rejectReason?: string;
        blockedKeywords?: string[];
      } = {}
    ) => {
      const labelMap = {
        approved: "正在立项创建选题目录并生成 Scene IR 生产包...",
        stashed: "正在移入暂存池...",
        rejected: "正在毙掉并写入品味防火墙...",
        pending: "正在撤销回滚至待审状态...",
      };
      void runAction(labelMap[action], async () => {
        const data = await postApi<{
          briefs: TopicBriefCard[];
          firewall: NegativeFirewallStore;
          topics: HistoryTopicSummary[];
          productionPack?: DownstreamProductionPack;
          promotedEpisode?: {
            topic: { id: string; title: string; dir: string };
            conversationId?: string;
            sessionLaunchError?: string;
          };
          episodeCleanup?: { cleaned: boolean; note: string };
          autoCompactedCount?: number;
        }>("triage", {
          briefId,
          action,
          launchSession: action === "approved" ? autoLaunchSession : false,
          ...extra,
        });

        setState((prev) => ({
          ...prev,
          briefs: Array.isArray(data.briefs) ? data.briefs : prev.briefs,
          firewall: data.firewall || prev.firewall,
          topics: Array.isArray(data.topics) ? data.topics : prev.topics,
        }));

        if (data.productionPack) {
          setLoadedPacks((prev) => ({
            ...prev,
            [briefId]: data.productionPack!,
          }));
        } else if (action !== "approved") {
          setLoadedPacks((prev) => {
            const copy = { ...prev };
            delete copy[briefId];
            return copy;
          });
        }

        if (action === "approved") {
          const ep = data.promotedEpisode;
          if (ep?.conversationId) {
            setActiveAgentConvId(ep.conversationId);
            setActiveAgentRunState("RUN_STATE_RUNNING");
          }
          if (ep) {
            setSelectedHistoryId(ep.topic.id);
            setNotice(
              `已立项 ${ep.topic.id}「${ep.topic.title}」并生成 Scene IR 生产包${
                ep.conversationId
                  ? `，已启动 Antigravity 专属会话 (${ep.conversationId.slice(0, 8)})`
                  : ep.sessionLaunchError
                    ? `（会话未自动启动：${ep.sessionLaunchError}）`
                    : ""
              }`
            );
          } else {
            setNotice("已立项并生成 Scene IR 生产包");
          }
        } else if (action === "stashed") {
          setNotice("已移入暂存观察池");
        } else if (action === "pending") {
          setNotice(
            `已撤销回滚至待审状态${
              data.episodeCleanup?.note ? `（${data.episodeCleanup.note}）` : ""
            }`
          );
        } else if (action === "rejected") {
          setNotice(
            data.autoCompactedCount
              ? `已毙掉并自动将 ${data.autoCompactedCount} 条历史记录归纳为母题防线`
              : "已毙掉并写入 rejected_patterns.json 品味防火墙"
          );
        }
      });
    },
    [runAction, autoLaunchSession]
  );

  const toggleRejectDrawer = useCallback((cardId: string) => {
    setOpenRejectIds((prev) => {
      const nextOpen = !prev[cardId];
      if (nextOpen) {
        window.setTimeout(() => {
          rejectInputRefs.current[cardId]?.focus();
        }, 40);
      }
      return { ...prev, [cardId]: nextOpen };
    });
  }, []);

  const confirmRejectCard = useCallback(
    (cardId: string) => {
      const cat = selectedCatByCard[cardId] || "common_sense_fluff";
      const reason =
        (draftReasonByCard[cardId] || "").trim() ||
        "缺乏足够反常识机制深度或程序化视觉抓手";
      const rawKw = (draftKwByCard[cardId] || "").trim();
      const blockedKeywords = rawKw
        ? rawKw
            .split(/[,，;；]/)
            .map((s) => s.trim())
            .filter((s) => s.length >= 2)
        : [];

      setOpenRejectIds((prev) => ({ ...prev, [cardId]: false }));
      setDraftReasonByCard((prev) => ({ ...prev, [cardId]: "" }));
      setDraftKwByCard((prev) => ({ ...prev, [cardId]: "" }));
      handleTriage(cardId, "rejected", {
        rejectCategory: cat,
        rejectReason: reason,
        blockedKeywords,
      });
    },
    [selectedCatByCard, draftReasonByCard, draftKwByCard, handleTriage]
  );

  const handleChangeTier = useCallback(
    (briefId: string, nextTier: DurationTier) => {
      void runAction("正在切换时长档位并重算分幕...", async () => {
        const data = await postApi<{
          briefs: TopicBriefCard[];
          topics: HistoryTopicSummary[];
          productionPack?: DownstreamProductionPack;
        }>("briefs/tier", { briefId, tier: nextTier });

        setState((prev) => ({
          ...prev,
          briefs: Array.isArray(data.briefs) ? data.briefs : prev.briefs,
          topics: Array.isArray(data.topics) ? data.topics : prev.topics,
        }));

        if (data.productionPack) {
          setLoadedPacks((prev) => ({
            ...prev,
            [briefId]: data.productionPack!,
          }));
        } else if (openPackIds[briefId]) {
          const preview = await getApi<{ pack: DownstreamProductionPack }>(
            `downstream?briefId=${encodeURIComponent(briefId)}&tier=${encodeURIComponent(nextTier)}`
          );
          setLoadedPacks((prev) => ({ ...prev, [briefId]: preview.pack }));
        }
        setNotice(`已切换档位为 ${TIER_MAP[nextTier]}`);
      });
    },
    [runAction, openPackIds]
  );

  const handleTogglePreview = useCallback(
    (card: TopicBriefCard) => {
      const briefId = card.id;
      if (openPackIds[briefId]) {
        setOpenPackIds((prev) => ({ ...prev, [briefId]: false }));
        return;
      }
      const cached = loadedPacks[briefId];
      if (cached && cached.targetTier === card.recommendedTier) {
        setOpenPackIds((prev) => ({ ...prev, [briefId]: true }));
        return;
      }
      void runAction("正在生成 Scene IR 声画分镜预览...", async () => {
        const res = await getApi<{ pack: DownstreamProductionPack }>(
          `downstream?briefId=${encodeURIComponent(briefId)}&tier=${encodeURIComponent(card.recommendedTier)}`
        );
        setLoadedPacks((prev) => ({ ...prev, [briefId]: res.pack }));
        setOpenPackIds((prev) => ({ ...prev, [briefId]: true }));
      });
    },
    [openPackIds, loadedPacks, runAction]
  );

  const handleAddFirewallRule = useCallback(() => {
    const rule = newRuleText.trim();
    if (!rule) return;
    void runAction("正在写入常驻红线并即时重算卡片池...", async () => {
      const data = await postApi<{
        firewall: NegativeFirewallStore;
        briefs: TopicBriefCard[];
      }>("firewall/add", { rule });
      setState((prev) => ({
        ...prev,
        firewall: data.firewall || prev.firewall,
        briefs: Array.isArray(data.briefs) ? data.briefs : prev.briefs,
      }));
      setNewRuleText("");
      setNotice(`已添加红线「${rule}」并即时重算待审卡片池`);
    });
  }, [newRuleText, runAction]);

  const handleAddBlacklistWord = useCallback(() => {
    const keyword = newBlacklistWord.trim();
    if (!keyword) return;
    void runAction("正在拉黑词条并即时重算卡片池...", async () => {
      const data = await postApi<{
        firewall: NegativeFirewallStore;
        briefs: TopicBriefCard[];
      }>("firewall/add", { keyword });
      setState((prev) => ({
        ...prev,
        firewall: data.firewall || prev.firewall,
        briefs: Array.isArray(data.briefs) ? data.briefs : prev.briefs,
      }));
      setNewBlacklistWord("");
      setNotice(`已拉黑「${keyword}」并即时重算待审池`);
    });
  }, [newBlacklistWord, runAction]);

  const handleRemoveRule = useCallback(
    (idx: number) => {
      void runAction("正在移除红线并即时重算卡片池...", async () => {
        const data = await postApi<{
          firewall: NegativeFirewallStore;
          briefs: TopicBriefCard[];
        }>("firewall/remove", { standingRuleIndex: idx });
        setState((prev) => ({
          ...prev,
          firewall: data.firewall || prev.firewall,
          briefs: Array.isArray(data.briefs) ? data.briefs : prev.briefs,
        }));
        setNotice("已移除该条常驻红线并即时恢复误拦卡片");
      });
    },
    [runAction]
  );

  const handleRemoveKeyword = useCallback(
    (word: string) => {
      void runAction("正在移除黑名单词并重算...", async () => {
        const data = await postApi<{
          firewall: NegativeFirewallStore;
          briefs: TopicBriefCard[];
        }>("firewall/remove", { blacklistWord: word });
        setState((prev) => ({
          ...prev,
          firewall: data.firewall || prev.firewall,
          briefs: Array.isArray(data.briefs) ? data.briefs : prev.briefs,
        }));
        setNotice(`已移除黑名单词「${word}」并即时重算卡片池`);
      });
    },
    [runAction]
  );

  const handleCompactFirewall = useCallback(() => {
    void runAction("正在归纳压缩历史毙稿为母题防线...", async () => {
      const data = await postApi<{
        compactedCount: number;
        newStandingRules: string[];
        firewall: NegativeFirewallStore;
      }>("firewall/compact", {});
      setState((prev) => ({
        ...prev,
        firewall: data.firewall || prev.firewall,
      }));
      setNotice(
        `已归纳 ${data.compactedCount} 条毙稿记录，提炼 ${data.newStandingRules.length} 条常驻母题防线`
      );
    });
  }, [runAction]);

  const handleInjectSignal = useCallback(() => {
    const title = injectTitle.trim();
    const summary = injectSummary.trim();
    const url = injectUrl.trim();
    if (title.length < 4 || summary.length < 10) {
      setError("手动投喂线索需要至少 4 字标题与 10 字事实/反驳摘要");
      return;
    }
    void runAction("正在投喂线索并跨层合簇重算...", async () => {
      const data = await postApi<{
        briefs: TopicBriefCard[];
        firewall: NegativeFirewallStore;
      }>("signals/inject", {
        tier: injectTier,
        title,
        summary,
        url: url || undefined,
      });
      setState((prev) => ({
        ...prev,
        briefs: Array.isArray(data.briefs) ? data.briefs : prev.briefs,
        firewall: data.firewall || prev.firewall,
      }));
      setInjectTitle("");
      setInjectSummary("");
      setInjectUrl("");
      setCurrentTab("pending");
      setFocusedIndex(0);
      setNotice("线索已投喂入池并完成四维重算");
    });
  }, [injectTier, injectTitle, injectSummary, injectUrl, runAction]);

  const handleToggleFeed = useCallback(
    (feedId: string, nextEnabled: boolean) => {
      void runAction("正在更新信源开关...", async () => {
        const data = await postApi<{ feeds: SourceFeedConfig[] }>(
          "sources/update",
          { feedId, enabled: nextEnabled }
        );
        setState((prev) => ({
          ...prev,
          feeds: Array.isArray(data.feeds) ? data.feeds : prev.feeds,
        }));
      });
    },
    [runAction]
  );

  const handleSaveMedian = useCallback(
    (feedId: string, fallbackVal: number) => {
      const raw = medianDrafts[feedId];
      const num = raw !== undefined ? Number(raw) : fallbackVal;
      if (!Number.isFinite(num) || num <= 0) {
        setError("请输入大于 0 的中位数播放量");
        return;
      }
      void runAction("正在保存对标频道中位数基准...", async () => {
        const data = await postApi<{ feeds: SourceFeedConfig[] }>(
          "sources/update",
          { feedId, baselineMedianMetric: Math.round(num) }
        );
        setState((prev) => ({
          ...prev,
          feeds: Array.isArray(data.feeds) ? data.feeds : prev.feeds,
        }));
        setNotice(`已更新 ${feedId} 中位数基准为 ${Math.round(num).toLocaleString()}`);
      });
    },
    [medianDrafts, runAction]
  );

  const handleCalibrateMedians = useCallback(() => {
    void runAction("正在并发校准对标频道近 15 期播放中位数...", async () => {
      const data = await postApi<{
        calibratedFeeds: Array<{ id: string }>;
        skippedFeeds: string[];
        feeds: SourceFeedConfig[];
      }>("sources/calibrate", {});
      setState((prev) => ({
        ...prev,
        feeds: Array.isArray(data.feeds) ? data.feeds : prev.feeds,
      }));
      setNotice(
        `已完成中位数动态校准：更新 ${data.calibratedFeeds.length} 个频道（跳过 ${data.skippedFeeds.length} 个）`
      );
    });
  }, [runAction]);

  const handleManualCreate = useCallback(() => {
    const title = manualTitle.trim();
    if (!title) {
      setError("请输入手动新建的选题标题");
      return;
    }
    void runAction("正在创建选题目录并启动阶段 0 调研会话...", async () => {
      const res = await postApi<{
        topic: { id: string; title: string };
        conversationId?: string;
        sessionLaunchError?: string;
        topics: HistoryTopicSummary[];
      }>("manual-create", {
        title,
        launchSession: autoLaunchSession,
      });
      setState((prev) => ({
        ...prev,
        topics: Array.isArray(res.topics) ? res.topics : prev.topics,
      }));
      setManualTitle("");
      setSelectedHistoryId(res.topic.id);
      setCurrentTab("history");
      if (res.conversationId) {
        setActiveAgentConvId(res.conversationId);
        setActiveAgentRunState("RUN_STATE_RUNNING");
      }
      setNotice(
        `已手动创建 ${res.topic.id}「${res.topic.title}」${
          res.conversationId
            ? `，已拉起专属会话 (${res.conversationId.slice(0, 8)})`
            : res.sessionLaunchError
              ? `（会话未启动：${res.sessionLaunchError}）`
              : ""
        }`
      );
    });
  }, [manualTitle, autoLaunchSession, runAction]);

  const handleStartTopicSession = useCallback(
    (topicId: string) => {
      void runAction("正在启动 Antigravity 选题专属制作会话...", async () => {
        const res = await postApi<{
          topicId: string;
          conversationId: string;
          topics: HistoryTopicSummary[];
        }>("start-topic", { topicId });
        setState((prev) => ({
          ...prev,
          topics: Array.isArray(res.topics) ? res.topics : prev.topics,
        }));
        if (res.conversationId) {
          setActiveAgentConvId(res.conversationId);
          setActiveAgentRunState("RUN_STATE_RUNNING");
          setNotice(
            `已为 ${res.topicId} 启动专属制作会话 (${res.conversationId.slice(0, 8)})`
          );
        }
      });
    },
    [runAction]
  );

  const handleRecordOutcome = useCallback(
    (topicId: string, outcome: "win" | "flat" | "drop") => {
      void runAction("正在记录发布表现回标...", async () => {
        const res = await postApi<{ topics: HistoryTopicSummary[] }>(
          "topic-outcome",
          { topicId, outcome }
        );
        setState((prev) => ({
          ...prev,
          topics: Array.isArray(res.topics) ? res.topics : prev.topics,
        }));
        setNotice(`已回标 ${topicId} 表现为 ${outcome.toUpperCase()}`);
      });
    },
    [runAction]
  );

  const handleSaveApiConfig = useCallback(
    (clearKey = false) => {
      void runAction("正在保存大模型接口配置...", async () => {
        const res = await postApi<{ apiStatus: PublicLlmApiStatus }>(
          "api-config",
          {
            provider: apiProvider,
            baseUrl: apiBaseUrl,
            model: apiModel,
            apiKey: apiKeyInput,
            clearApiKey: clearKey,
          }
        );
        setState((prev) => ({ ...prev, apiStatus: res.apiStatus }));
        setApiKeyInput("");
        setApiDrawerOpen(false);
        void loadHealth(true);
        setNotice(
          res.apiStatus.configured
            ? `已启用 ${res.apiStatus.providerLabel} (${res.apiStatus.model})`
            : "已切换至本地确定性四维引擎"
        );
      });
    },
    [apiProvider, apiBaseUrl, apiModel, apiKeyInput, runAction]
  );

  // 键盘快捷键：J/K 切换卡片，A 立项，S 暂存，R 毙掉，U 撤销回滚，Esc 关闭
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || "";
      if (e.key === "Escape") {
        if (apiDrawerOpen) setApiDrawerOpen(false);
        else setOpen(false);
        return;
      }
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (currentTab === "history" || filteredBriefs.length === 0) return;
      const activeCard = filteredBriefs[focusedIndex];
      if (!activeCard) return;

      if (e.key === "j" || e.key === "J") {
        e.preventDefault();
        const next = Math.min(filteredBriefs.length - 1, focusedIndex + 1);
        setFocusedIndex(next);
        const nextCard = filteredBriefs[next];
        if (nextCard) {
          cardRefs.current[nextCard.id]?.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          });
        }
      } else if (e.key === "k" || e.key === "K") {
        e.preventDefault();
        const prev = Math.max(0, focusedIndex - 1);
        setFocusedIndex(prev);
        const prevCard = filteredBriefs[prev];
        if (prevCard) {
          cardRefs.current[prevCard.id]?.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          });
        }
      } else if (e.key === "a" || e.key === "A") {
        e.preventDefault();
        handleTriage(activeCard.id, "approved");
      } else if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        handleTriage(activeCard.id, "stashed");
      } else if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        toggleRejectDrawer(activeCard.id);
      } else if (e.key === "u" || e.key === "U") {
        if (
          activeCard.status === "approved" ||
          activeCard.status === "stashed" ||
          activeCard.status === "rejected"
        ) {
          e.preventDefault();
          handleTriage(activeCard.id, "pending");
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    open,
    apiDrawerOpen,
    currentTab,
    filteredBriefs,
    focusedIndex,
    handleTriage,
    toggleRejectDrawer,
  ]);

  const counts = useMemo(
    () => ({
      pending: state.briefs.filter((b) => b.status === "pending").length,
      approved: state.briefs.filter((b) => b.status === "approved").length,
      stashed: state.briefs.filter((b) => b.status === "stashed").length,
      vetoed: state.briefs.filter(
        (b) => b.status === "auto_vetoed" || b.status === "rejected"
      ).length,
      history: state.topics.length,
    }),
    [state.briefs, state.topics]
  );

  const filteredHistoryTopics = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return state.topics.filter((t) => {
      if (historyFilter !== "all" && t.status !== historyFilter) return false;
      if (!q) return true;
      return (
        t.id.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        (t.conflictSkeleton || "").toLowerCase().includes(q)
      );
    });
  }, [state.topics, historyFilter, historyQuery]);

  const selectedHistoryTopic = useMemo(
    () =>
      filteredHistoryTopics.find((t) => t.id === selectedHistoryId) ||
      filteredHistoryTopics[0] ||
      null,
    [filteredHistoryTopics, selectedHistoryId]
  );

  const btnStyle: React.CSSProperties = {
    cursor: busy ? "not-allowed" : "pointer",
    border: `1px solid ${palette.border}`,
    background: palette.panel,
    color: palette.text,
    padding: "6px 12px",
    borderRadius: 7,
    fontSize: 12.5,
    opacity: busy ? 0.7 : 1,
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    background: palette.inputBg,
    border: `1px solid ${palette.border}`,
    color: palette.text,
    padding: "7px 10px",
    borderRadius: 6,
    fontSize: 12.5,
    fontFamily: "inherit",
  };

  return (
    <>
      <button
        className="btn"
        onClick={() => setOpen(true)}
        title="ConflictLens 结构化冲突过滤器 · 四维一票否决与 Scene IR 立项台"
      >
        新建选题
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="新建选题 · ConflictLens 结构化冲突过滤器"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 999,
            background: "rgba(5, 7, 11, 0.74)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            style={{
              width: "96vw",
              height: "93vh",
              borderRadius: 14,
              overflow: "hidden",
              background: palette.bg,
              color: palette.text,
              border: `1px solid ${palette.border}`,
              boxShadow: "0 24px 80px rgba(0,0,0,0.65)",
              display: "flex",
              flexDirection: "column",
              fontSize: 13,
            }}
          >
            {/* 顶栏 */}
            <header
              style={{
                minHeight: 54,
                padding: "8px 16px",
                background: palette.panel,
                borderBottom: `1px solid ${palette.border}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <strong style={{ fontSize: 14.5 }}>
                  新建选题 · ConflictLens 结构化冲突过滤器
                </strong>
                {activeAgentConvId &&
                  activeAgentRunState === "RUN_STATE_RUNNING" && (
                    <span
                      style={{
                        fontSize: 11,
                        padding: "2px 8px",
                        borderRadius: 999,
                        background: palette.accentBg,
                        color: palette.accent,
                      }}
                    >
                      专属会话运行中 ({activeAgentConvId.slice(0, 8)})...
                    </span>
                  )}
                <span style={{ fontSize: 11.5, color: palette.muted }}>
                  快捷键: [J/K]切卡 [A]立项 [S]暂存 [R]毙稿 [U]撤销
                </span>
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                  <input
                    type="text"
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleManualCreate();
                    }}
                    placeholder="直接输入标题手动建题..."
                    style={{ ...inputStyle, width: 205, padding: "5px 9px" }}
                  />
                  <button
                    style={btnStyle}
                    disabled={busy}
                    onClick={handleManualCreate}
                  >
                    快速建题
                  </button>
                </div>

                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 12,
                    color: palette.muted,
                    cursor: "pointer",
                  }}
                  title="立项时自动在 Antigravity 开启专属制作会话"
                >
                  <input
                    type="checkbox"
                    checked={autoLaunchSession}
                    onChange={(e) => setAutoLaunchSession(e.target.checked)}
                  />
                  立项拉起会话
                </label>

                <button
                  style={btnStyle}
                  disabled={busy}
                  onClick={handleRerunPipeline}
                >
                  重跑本地过滤
                </button>
                <button
                  style={{
                    ...btnStyle,
                    background: palette.accentBg,
                    borderColor: palette.accent,
                    color: palette.accent,
                    fontWeight: 600,
                  }}
                  disabled={busy}
                  onClick={handleHarvestAndFilter}
                >
                  {busy ? busyLabel || "处理中..." : "在线拉取 39 源并过滤"}
                </button>
                <button
                  style={btnStyle}
                  onClick={() => setApiDrawerOpen((v) => !v)}
                >
                  API 配置
                </button>
                <button
                  style={btnStyle}
                  onClick={() =>
                    setTheme((t) => (t === "dark" ? "light" : "dark"))
                  }
                >
                  {theme === "dark" ? "浅色" : "深色"}
                </button>
                <button style={btnStyle} onClick={() => setOpen(false)}>
                  关闭
                </button>
              </div>
            </header>

            {/* 6 模块实时信号指示灯条 */}
            <div
              style={{
                padding: "7px 16px",
                background: palette.panelAlt,
                borderBottom: `1px solid ${palette.border}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 7,
                  flexWrap: "wrap",
                }}
              >
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: palette.muted,
                    marginRight: 2,
                  }}
                >
                  系统状态灯：
                </span>
                {(healthReport?.modules || []).map((mod) => {
                  const dotColor =
                    mod.level === "green"
                      ? palette.green
                      : mod.level === "amber"
                        ? palette.amber
                        : palette.red;
                  const pillBg =
                    mod.level === "green"
                      ? palette.greenBg
                      : mod.level === "amber"
                        ? palette.amberBg
                        : palette.redBg;
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => {
                        setHealthDrawerOpen(true);
                        if (mod.id === "llm_engine" && mod.level !== "green") {
                          setApiDrawerOpen(true);
                        }
                      }}
                      title={`${mod.label}：${mod.summary}${
                        mod.actionHint ? `\n处理建议：${mod.actionHint}` : ""
                      }`}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "3px 9px",
                        borderRadius: 999,
                        border: `1px solid ${dotColor}`,
                        background: pillBg,
                        color: palette.text,
                        fontSize: 11.5,
                        cursor: "pointer",
                      }}
                    >
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: "50%",
                          background: dotColor,
                          boxShadow: `0 0 6px ${dotColor}`,
                          display: "inline-block",
                        }}
                      />
                      <span style={{ fontWeight: 600 }}>{mod.label}</span>
                      <span style={{ color: dotColor }}>{mod.shortValue}</span>
                    </button>
                  );
                })}
                {!healthReport && (
                  <span style={{ fontSize: 11.5, color: palette.muted }}>
                    正在并发探活 6 大配合模块...
                  </span>
                )}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <button
                  type="button"
                  style={{ ...btnStyle, padding: "3px 9px", fontSize: 11.5 }}
                  onClick={() => setHealthDrawerOpen((v) => !v)}
                >
                  {healthDrawerOpen ? "收起诊断矩阵" : "展开诊断详情"}
                </button>
                <button
                  type="button"
                  style={{ ...btnStyle, padding: "3px 9px", fontSize: 11.5 }}
                  disabled={healthChecking}
                  onClick={() => void loadHealth(true)}
                >
                  {healthChecking ? "探活中..." : "重新实时体检"}
                </button>
              </div>
            </div>

            {/* 6 模块展开诊断矩阵抽屉 */}
            {healthDrawerOpen && healthReport && (
              <div
                style={{
                  padding: "12px 16px",
                  background: palette.panel,
                  borderBottom: `1px solid ${palette.border}`,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: 8,
                    fontSize: 12,
                    color: palette.muted,
                  }}
                >
                  <span>
                    六模块真探活报告（杜绝“静态非空假绿灯”，所有外部端点均经实时 HTTP/端口校验 · 检测时间{" "}
                    {new Date(healthReport.checkedAt).toLocaleTimeString()}）
                  </span>
                  <button
                    type="button"
                    style={{ ...btnStyle, padding: "2px 8px", fontSize: 11 }}
                    onClick={() => setHealthDrawerOpen(false)}
                  >
                    收起
                  </button>
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
                    gap: 10,
                  }}
                >
                  {healthReport.modules.map((mod) => {
                    const accentColor =
                      mod.level === "green"
                        ? palette.green
                        : mod.level === "amber"
                          ? palette.amber
                          : palette.red;
                    return (
                      <div
                        key={mod.id}
                        style={{
                          background: palette.panelAlt,
                          border: `1px solid ${palette.border}`,
                          borderLeft: `3px solid ${accentColor}`,
                          borderRadius: 8,
                          padding: "9px 11px",
                          fontSize: 12,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginBottom: 4,
                          }}
                        >
                          <strong>{mod.label}</strong>
                          <span style={{ color: accentColor, fontWeight: 600 }}>
                            {mod.shortValue}
                            {mod.latencyMs !== undefined
                              ? ` (${mod.latencyMs}ms)`
                              : ""}
                          </span>
                        </div>
                        <div style={{ color: palette.text, marginBottom: 4 }}>
                          {mod.summary}
                        </div>
                        <div style={{ color: palette.muted, fontSize: 11 }}>
                          判定依据：{mod.checkMethod}
                        </div>
                        {mod.actionHint && (
                          <div
                            style={{
                              marginTop: 5,
                              color: accentColor,
                              fontSize: 11.5,
                            }}
                          >
                            建议动作：{mod.actionHint}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* API 配置抽屉 */}
            {apiDrawerOpen && (
              <div
                style={{
                  padding: "12px 18px",
                  background: palette.panelAlt,
                  borderBottom: `1px solid ${palette.border}`,
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                <strong style={{ fontSize: 12.5 }}>
                  大模型评估引擎配置（保存在本地 .conflict-lens-api.json，不进 Git）：
                </strong>
                <select
                  value={apiProvider}
                  onChange={(e) => {
                    const next = e.target.value as
                      | "ark"
                      | "deepseek"
                      | "openai";
                    setApiProvider(next);
                    const preset = state.apiStatus?.presets.find(
                      (p) => p.id === next
                    );
                    if (preset) {
                      setApiBaseUrl(preset.baseUrl);
                      setApiModel(preset.defaultModel);
                    }
                  }}
                  style={{ ...inputStyle, width: 155 }}
                >
                  {(state.apiStatus?.presets || []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={apiBaseUrl}
                  onChange={(e) => setApiBaseUrl(e.target.value)}
                  placeholder="Base URL"
                  style={{ ...inputStyle, width: 250 }}
                />
                <input
                  type="text"
                  value={apiModel}
                  onChange={(e) => setApiModel(e.target.value)}
                  placeholder="Model ID"
                  style={{ ...inputStyle, width: 200 }}
                />
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={`API Key (${state.apiStatus?.keyHint || "未配置"})`}
                  style={{ ...inputStyle, width: 210 }}
                />
                <button
                  style={{
                    ...btnStyle,
                    background: palette.greenBg,
                    borderColor: palette.green,
                    color: palette.green,
                  }}
                  disabled={busy}
                  onClick={() => handleSaveApiConfig(false)}
                >
                  保存配置
                </button>
                {state.apiStatus?.source === "local" &&
                  state.apiStatus.configured && (
                    <button
                      style={{
                        ...btnStyle,
                        background: palette.redBg,
                        borderColor: palette.red,
                        color: palette.red,
                      }}
                      disabled={busy}
                      onClick={() => handleSaveApiConfig(true)}
                    >
                      清除本地 Key
                    </button>
                  )}
              </div>
            )}

            {/* 状态提示条 */}
            {(notice || error) && (
              <div
                style={{
                  padding: "8px 18px",
                  background: error ? palette.redBg : palette.accentBg,
                  color: error ? palette.red : palette.text,
                  borderBottom: `1px solid ${palette.border}`,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: 12.5,
                }}
              >
                <span>{error || notice}</span>
                <button
                  style={{ ...btnStyle, padding: "2px 8px", fontSize: 11 }}
                  onClick={() => {
                    setError("");
                    setNotice("");
                  }}
                >
                  知道了
                </button>
              </div>
            )}

            {/* 顶部 Tabs */}
            <div
              style={{
                padding: "10px 18px",
                borderBottom: `1px solid ${palette.border}`,
                display: "flex",
                gap: 8,
                flexWrap: "wrap",
                background: palette.panelAlt,
              }}
            >
              {(
                [
                  ["pending", `待审立项卡片 (${counts.pending})`],
                  ["approved", `已立项 & 分镜生产包 (${counts.approved})`],
                  ["stashed", `暂存观察 (${counts.stashed})`],
                  ["vetoed", `红线一票否决 & 已毙 (${counts.vetoed})`],
                  ["history", `历史选题库 (${counts.history})`],
                ] as Array<[ActiveTab, string]>
              ).map(([tabId, label]) => {
                const active = currentTab === tabId;
                return (
                  <button
                    key={tabId}
                    onClick={() => {
                      setCurrentTab(tabId);
                      setFocusedIndex(0);
                    }}
                    style={{
                      cursor: "pointer",
                      padding: "5px 14px",
                      borderRadius: 999,
                      fontSize: 12.5,
                      border: `1px solid ${active ? palette.accent : palette.border}`,
                      background: active ? palette.accentBg : palette.panel,
                      color: active ? palette.accent : palette.muted,
                      fontWeight: active ? 600 : 400,
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {/* 主体内容区 */}
            {currentTab === "history" ? (
              <div
                style={{
                  flex: 1,
                  display: "grid",
                  gridTemplateColumns: "360px 1fr",
                  overflow: "hidden",
                }}
              >
                {/* 左栏：历史选题列表 */}
                <div
                  style={{
                    borderRight: `1px solid ${palette.border}`,
                    display: "flex",
                    flexDirection: "column",
                    overflow: "hidden",
                    background: palette.panelAlt,
                  }}
                >
                  <div
                    style={{
                      padding: 12,
                      borderBottom: `1px solid ${palette.border}`,
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}
                  >
                    <input
                      type="text"
                      value={historyQuery}
                      onChange={(e) => setHistoryQuery(e.target.value)}
                      placeholder="按编号、标题、冲突骨架搜索历史选题..."
                      style={inputStyle}
                    />
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {(
                        [
                          ["all", "全部"],
                          ["in_production", "制作中"],
                          ["delivered", "已归档"],
                          ["exported", "已导出"],
                          ["created", "待启动"],
                        ] as const
                      ).map(([fKey, fLabel]) => (
                        <button
                          key={fKey}
                          onClick={() => setHistoryFilter(fKey)}
                          style={{
                            ...btnStyle,
                            padding: "2px 8px",
                            fontSize: 11.5,
                            borderColor:
                              historyFilter === fKey
                                ? palette.accent
                                : palette.border,
                            color:
                              historyFilter === fKey
                                ? palette.accent
                                : palette.muted,
                          }}
                        >
                          {fLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div style={{ flex: 1, overflowY: "auto", padding: 10 }}>
                    {filteredHistoryTopics.length === 0 ? (
                      <div
                        style={{
                          padding: 24,
                          textAlign: "center",
                          color: palette.muted,
                        }}
                      >
                        暂无匹配的历史选题记录
                      </div>
                    ) : (
                      filteredHistoryTopics.map((item) => {
                        const selected = selectedHistoryTopic?.id === item.id;
                        return (
                          <div
                            key={item.id}
                            onClick={() => setSelectedHistoryId(item.id)}
                            style={{
                              padding: "10px 12px",
                              borderRadius: 9,
                              marginBottom: 8,
                              cursor: "pointer",
                              background: selected
                                ? palette.accentBg
                                : palette.panel,
                              border: `1px solid ${selected ? palette.accent : palette.border}`,
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                fontSize: 11,
                                color: palette.muted,
                                marginBottom: 4,
                              }}
                            >
                              <span>{item.id}</span>
                              <span>
                                {item.durationTier || "待定档"} · {item.status}
                              </span>
                            </div>
                            <div style={{ fontWeight: 600, lineHeight: 1.4 }}>
                              {item.title}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* 右栏：历史选题详情 */}
                <div style={{ flex: 1, overflowY: "auto", padding: 22 }}>
                  {!selectedHistoryTopic ? (
                    <div style={{ color: palette.muted }}>
                      请从左侧选择一条历史选题查看详情
                    </div>
                  ) : (
                    <div
                      style={{
                        background: palette.panel,
                        border: `1px solid ${palette.border}`,
                        borderRadius: 12,
                        padding: 22,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "flex-start",
                          gap: 12,
                          flexWrap: "wrap",
                          marginBottom: 14,
                        }}
                      >
                        <div>
                          <div
                            style={{
                              fontSize: 12,
                              color: palette.muted,
                              marginBottom: 4,
                            }}
                          >
                            {selectedHistoryTopic.id} · 目录:{" "}
                            <code>{selectedHistoryTopic.dir}</code>
                          </div>
                          <h2 style={{ margin: 0, fontSize: 20 }}>
                            {selectedHistoryTopic.title}
                          </h2>
                        </div>
                        <div style={{ display: "flex", gap: 8 }}>
                          <button
                            style={{
                              ...btnStyle,
                              background: palette.greenBg,
                              borderColor: palette.green,
                              color: palette.green,
                              fontWeight: 600,
                            }}
                            disabled={busy}
                            onClick={() =>
                              handleStartTopicSession(selectedHistoryTopic.id)
                            }
                          >
                            {selectedHistoryTopic.conversationId
                              ? "重开/续跑专属制作会话"
                              : "启动 Antigravity 专属制作会话"}
                          </button>
                        </div>
                      </div>

                      {selectedHistoryTopic.conflictSkeleton && (
                        <div
                          style={{
                            padding: "12px 15px",
                            background: palette.panelAlt,
                            borderLeft: `3px solid ${palette.accent}`,
                            borderRadius: 6,
                            marginBottom: 16,
                          }}
                        >
                          <strong>一句话冲突骨架：</strong>
                          {selectedHistoryTopic.conflictSkeleton}
                        </div>
                      )}

                      <div
                        style={{
                          display: "flex",
                          gap: 8,
                          flexWrap: "wrap",
                          marginBottom: 18,
                        }}
                      >
                        <span
                          style={{
                            padding: "3px 10px",
                            borderRadius: 999,
                            border: `1px solid ${palette.border}`,
                            fontSize: 12,
                          }}
                        >
                          档位: {selectedHistoryTopic.durationTier || "待调研定档"}
                        </span>
                        <span
                          style={{
                            padding: "3px 10px",
                            borderRadius: 999,
                            border: `1px solid ${palette.border}`,
                            fontSize: 12,
                          }}
                        >
                          已锁真实证据: {selectedHistoryTopic.lockedFactCount} 条
                        </span>
                        {(
                          [
                            ["hasBrief", "立项简报"],
                            ["hasSceneIr", "Scene IR"],
                            ["hasDossier", "证据档案"],
                            ["hasScript", "口播脚本"],
                            ["hasCoverage", "素材台账"],
                            ["hasSubtitles", "成片字幕"],
                            ["hasDeliverPackage", "8平台交付包"],
                          ] as const
                        ).map(([k, label]) => {
                          const ok = selectedHistoryTopic.artifacts[k];
                          return (
                            <span
                              key={k}
                              style={{
                                padding: "3px 10px",
                                borderRadius: 999,
                                fontSize: 12,
                                background: ok
                                  ? palette.greenBg
                                  : palette.panelAlt,
                                color: ok ? palette.green : palette.muted,
                                border: `1px solid ${ok ? palette.green : palette.border}`,
                              }}
                            >
                              {ok ? "✓" : "·"} {label}
                            </span>
                          );
                        })}
                      </div>

                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          paddingTop: 14,
                          borderTop: `1px solid ${palette.border}`,
                        }}
                      >
                        <span style={{ fontSize: 12.5, color: palette.muted }}>
                          发布表现回标（当前: {selectedHistoryTopic.outcome}）：
                        </span>
                        {(
                          [
                            ["win", "爆款 WIN"],
                            ["flat", "平盘 FLAT"],
                            ["drop", "不及预期 DROP"],
                          ] as const
                        ).map(([oKey, oLabel]) => (
                          <button
                            key={oKey}
                            style={{
                              ...btnStyle,
                              padding: "4px 10px",
                              borderColor:
                                selectedHistoryTopic.outcome === oKey
                                  ? palette.accent
                                  : palette.border,
                            }}
                            disabled={busy}
                            onClick={() =>
                              handleRecordOutcome(selectedHistoryTopic.id, oKey)
                            }
                          >
                            {oLabel}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div
                style={{
                  flex: 1,
                  display: "grid",
                  gridTemplateColumns: "1fr 390px",
                  overflow: "hidden",
                }}
              >
                {/* 左侧主卡片审阅流 */}
                <div style={{ overflowY: "auto", padding: "18px 22px" }}>
                  {/* 在线采集诊断横幅 */}
                  {diagnostics.length > 0 && (
                    <div
                      style={{
                        background: palette.panelAlt,
                        border: `1px solid ${palette.border}`,
                        borderRadius: 10,
                        padding: "11px 14px",
                        marginBottom: 16,
                        fontSize: 12,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <div>
                          <strong>最近一次在线三层采集诊断：</strong>连通{" "}
                          <span style={{ color: palette.green }}>
                            {diagnostics.filter((d) => d.ok).length}
                          </span>{" "}
                          / {diagnostics.length} 个信源
                          {diagnostics.some((d) => !d.ok) && (
                            <span style={{ color: palette.amber }}>
                              {" "}
                              （未连通{" "}
                              {diagnostics.filter((d) => !d.ok).length}{" "}
                              个，可展开右侧信源列表核查单源状态）
                            </span>
                          )}
                        </div>
                        <button
                          style={{
                            ...btnStyle,
                            padding: "2px 8px",
                            fontSize: 11,
                          }}
                          onClick={() => setDiagnostics([])}
                        >
                          收起
                        </button>
                      </div>
                    </div>
                  )}

                  {filteredBriefs.length === 0 ? (
                    <div
                      style={{
                        background: palette.panel,
                        border: `1px solid ${palette.border}`,
                        borderRadius: 12,
                        padding: 48,
                        textAlign: "center",
                        color: palette.muted,
                      }}
                    >
                      当前分组暂无卡片。可点击右上角「在线拉取 39 源并过滤」或在右侧手动投喂新线索。
                    </div>
                  ) : (
                    filteredBriefs.map((card, idx) => {
                      const ev = card.evaluation;
                      const focused = idx === focusedIndex;
                      const pack = loadedPacks[card.id];
                      const isPackOpen = Boolean(openPackIds[card.id]);
                      const isRejectOpen = Boolean(openRejectIds[card.id]);
                      const selectedCat =
                        selectedCatByCard[card.id] || "common_sense_fluff";
                      const canUndo =
                        card.status === "approved" ||
                        card.status === "stashed" ||
                        card.status === "rejected";
                      const promotedTopicId =
                        card.triageDecision?.promotedTopicId;

                      return (
                        <div
                          key={card.id}
                          ref={(el) => {
                            cardRefs.current[card.id] = el;
                          }}
                          onClick={() => setFocusedIndex(idx)}
                          style={{
                            background: palette.panel,
                            border: `1px solid ${focused ? palette.accent : palette.border}`,
                            boxShadow: focused
                              ? `0 0 0 1px ${palette.accent}`
                              : "none",
                            borderRadius: 12,
                            padding: "18px 20px",
                            marginBottom: 16,
                          }}
                        >
                          {/* 徽标栏 */}
                          <div
                            style={{
                              display: "flex",
                              gap: 8,
                              flexWrap: "wrap",
                              alignItems: "center",
                              marginBottom: 10,
                            }}
                          >
                            <select
                              value={card.recommendedTier}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) =>
                                handleChangeTier(
                                  card.id,
                                  e.target.value as DurationTier
                                )
                              }
                              style={{
                                background: palette.panelAlt,
                                color: palette.text,
                                border: `1px solid ${palette.border}`,
                                borderRadius: 999,
                                padding: "2px 10px",
                                fontSize: 11.5,
                                cursor: "pointer",
                              }}
                            >
                              {(
                                Object.entries(TIER_MAP) as Array<
                                  [DurationTier, string]
                                >
                              ).map(([tKey, tLabel]) => (
                                <option key={tKey} value={tKey}>
                                  {tLabel}
                                </option>
                              ))}
                            </select>

                            <span
                              title={card.engineDiagnostic || ""}
                              style={{
                                fontSize: 11,
                                padding: "2px 9px",
                                borderRadius: 999,
                                border: `1px solid ${palette.border}`,
                                background:
                                  card.evaluationEngine === "llm"
                                    ? palette.greenBg
                                    : palette.panelAlt,
                                color:
                                  card.evaluationEngine === "llm"
                                    ? palette.green
                                    : palette.muted,
                              }}
                            >
                              {card.evaluationEngine === "llm"
                                ? "LLM 在线主评"
                                : "本地四维确定性引擎"}
                            </span>

                            {card.crossTierSynergy && (
                              <span
                                style={{
                                  fontSize: 11,
                                  padding: "2px 9px",
                                  borderRadius: 999,
                                  background: palette.accentBg,
                                  border: `1px solid ${palette.accent}`,
                                  color: palette.accent,
                                }}
                              >
                                跨语种/跨层势能交叉命中
                              </span>
                            )}

                            {(card.sourceTiersInvolved || []).map((t) => (
                              <span
                                key={t}
                                style={{
                                  fontSize: 11,
                                  padding: "2px 8px",
                                  borderRadius: 999,
                                  border: `1px solid ${palette.border}`,
                                  color: palette.muted,
                                }}
                              >
                                {SOURCE_TIER_LABEL[t] || t}
                              </span>
                            ))}

                            {promotedTopicId && (
                              <span
                                style={{
                                  fontSize: 11,
                                  padding: "2px 9px",
                                  borderRadius: 999,
                                  background: palette.greenBg,
                                  border: `1px solid ${palette.green}`,
                                  color: palette.green,
                                  fontWeight: 600,
                                }}
                              >
                                已建目录: {promotedTopicId}
                              </span>
                            )}

                            {card.alreadyPublishedTopicIds &&
                              card.alreadyPublishedTopicIds.length > 0 && (
                                <span
                                  style={{
                                    fontSize: 11,
                                    padding: "2px 9px",
                                    borderRadius: 999,
                                    background: palette.amberBg,
                                    border: `1px solid ${palette.amber}`,
                                    color: palette.amber,
                                  }}
                                >
                                  信源曾用于:{" "}
                                  {card.alreadyPublishedTopicIds.join(", ")}
                                </span>
                              )}
                          </div>

                          <h2
                            style={{
                              margin: "4px 0 12px",
                              fontSize: 18.5,
                              lineHeight: 1.4,
                            }}
                          >
                            {card.workingTitle}
                          </h2>

                          <div
                            style={{
                              background: palette.panelAlt,
                              borderLeft: `3px solid ${palette.accent}`,
                              padding: "11px 14px",
                              borderRadius: 6,
                              fontSize: 14,
                              marginBottom: 14,
                            }}
                          >
                            <strong>一句话冲突骨架：</strong>
                            {card.conflictSkeleton}
                          </div>

                          {/* 四维正交一票否决网格 */}
                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns: "1fr 1fr",
                              gap: 10,
                              marginBottom: 14,
                            }}
                          >
                            <div
                              style={{
                                background: palette.panelAlt,
                                border: `1px solid ${palette.border}`,
                                borderRadius: 8,
                                padding: "10px 12px",
                                fontSize: 12.5,
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  fontWeight: 600,
                                  marginBottom: 4,
                                }}
                              >
                                <span>1. 认知反差度</span>
                                <span
                                  style={{
                                    color: ev.cognitiveContrast.passed
                                      ? palette.green
                                      : palette.red,
                                  }}
                                >
                                  {ev.cognitiveContrast.passed
                                    ? "PASS"
                                    : "VETO 一票否决"}
                                </span>
                              </div>
                              <div>
                                <strong>大众直觉 A：</strong>
                                {ev.cognitiveContrast.publicIntuition}
                              </div>
                              <div>
                                <strong>真实机制 B：</strong>
                                {ev.cognitiveContrast.actualMechanism}
                              </div>
                              {ev.cognitiveContrast.vetoReason && (
                                <div
                                  style={{ color: palette.red, marginTop: 4 }}
                                >
                                  {ev.cognitiveContrast.vetoReason}
                                </div>
                              )}
                            </div>

                            <div
                              style={{
                                background: palette.panelAlt,
                                border: `1px solid ${palette.border}`,
                                borderRadius: 8,
                                padding: "10px 12px",
                                fontSize: 12.5,
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  fontWeight: 600,
                                  marginBottom: 4,
                                }}
                              >
                                <span>2. 事实颗粒度</span>
                                <span
                                  style={{
                                    color: ev.factGranularity.passed
                                      ? palette.green
                                      : palette.red,
                                  }}
                                >
                                  {ev.factGranularity.passed
                                    ? `PASS (${ev.factGranularity.verifiedAnchorCount} 锚点)`
                                    : "VETO 一票否决"}
                                </span>
                              </div>
                              <div>{ev.factGranularity.reasoning}</div>
                              {ev.factGranularity.vetoReason && (
                                <div
                                  style={{ color: palette.red, marginTop: 4 }}
                                >
                                  {ev.factGranularity.vetoReason}
                                </div>
                              )}
                            </div>

                            <div
                              style={{
                                background: palette.panelAlt,
                                border: `1px solid ${palette.border}`,
                                borderRadius: 8,
                                padding: "10px 12px",
                                fontSize: 12.5,
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  fontWeight: 600,
                                  marginBottom: 4,
                                }}
                              >
                                <span>3. 视觉可拍性</span>
                                <span
                                  style={{
                                    color: ev.visualShootability.passed
                                      ? palette.green
                                      : palette.red,
                                  }}
                                >
                                  {ev.visualShootability.passed
                                    ? "PASS"
                                    : "VETO 一票否决"}
                                </span>
                              </div>
                              <div>
                                <strong>主导视觉模型：</strong>
                                {ARCHETYPE_MAP[
                                  ev.visualShootability.primaryVisualForm
                                ] || ev.visualShootability.primaryVisualForm}
                              </div>
                              <div>{ev.visualShootability.reasoning}</div>
                            </div>

                            <div
                              style={{
                                background: palette.panelAlt,
                                border: `1px solid ${palette.border}`,
                                borderRadius: 8,
                                padding: "10px 12px",
                                fontSize: 12.5,
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  fontWeight: 600,
                                  marginBottom: 4,
                                }}
                              >
                                <span>4. 时效半衰期</span>
                                <span
                                  style={{
                                    color: ev.halfLife.passed
                                      ? palette.green
                                      : palette.red,
                                  }}
                                >
                                  {ev.halfLife.passed
                                    ? "PASS"
                                    : "VETO 一票否决"}
                                </span>
                              </div>
                              <div>
                                <strong>分类：</strong>
                                {ev.halfLife.halfLifeCategory}
                              </div>
                              <div>{ev.halfLife.reasoning}</div>
                            </div>
                          </div>

                          {/* 核心视觉母题 */}
                          {card.visualMotifs && card.visualMotifs.length > 0 && (
                            <div style={{ marginBottom: 10 }}>
                              <div
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: 600,
                                  color: palette.muted,
                                  marginBottom: 5,
                                }}
                              >
                                核心视觉母题预判（高潮分镜画面）
                              </div>
                              <ul
                                style={{
                                  margin: 0,
                                  paddingLeft: 18,
                                  fontSize: 13,
                                }}
                              >
                                {card.visualMotifs.map((m, mIdx) => (
                                  <li key={mIdx} style={{ marginBottom: 4 }}>
                                    <strong>
                                      [{ARCHETYPE_MAP[m.archetype] || m.archetype}]
                                    </strong>{" "}
                                    {m.climaxSceneDescription}{" "}
                                    <span style={{ color: palette.muted }}>
                                      （要素：{m.dataOrStructureElements}）
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* 硬核事实锚点 */}
                          <div>
                            <div
                              style={{
                                fontSize: 11.5,
                                fontWeight: 600,
                                color: palette.muted,
                                marginBottom: 5,
                              }}
                            >
                              硬核事实锚点（防幻觉输入信源 URL 白名单核验）
                            </div>
                            <ul
                              style={{
                                margin: 0,
                                paddingLeft: 18,
                                fontSize: 13,
                              }}
                            >
                              {(card.factAnchors || []).map((a, aIdx) => (
                                <li key={aIdx} style={{ marginBottom: 5 }}>
                                  <span
                                    style={{
                                      display: "inline-block",
                                      fontSize: 10.5,
                                      padding: "1px 6px",
                                      borderRadius: 4,
                                      marginRight: 6,
                                      background: a.urlVerifiedInInput
                                        ? palette.greenBg
                                        : palette.amberBg,
                                      color: a.urlVerifiedInInput
                                        ? palette.green
                                        : palette.amber,
                                    }}
                                  >
                                    {a.urlVerifiedInInput
                                      ? "已核验原始信源"
                                      : "未匹配输入源"}
                                  </span>
                                  {a.claim}{" "}
                                  <span style={{ color: palette.muted }}>
                                    — {a.sourceTitle} (
                                    {/^https?:\/\//i.test(a.sourceUrl) ? (
                                      <a
                                        href={a.sourceUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        style={{ color: palette.accent }}
                                      >
                                        查看原文
                                      </a>
                                    ) : (
                                      a.sourceUrl
                                    )}
                                    )
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          {/* 底部操作栏 */}
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: 10,
                              flexWrap: "wrap",
                              marginTop: 14,
                              paddingTop: 12,
                              borderTop: `1px solid ${palette.border}`,
                            }}
                          >
                            <div
                              style={{ fontSize: 12, color: palette.muted }}
                            >
                              {card.tierRationale}
                            </div>
                            <div
                              style={{
                                display: "flex",
                                gap: 8,
                                flexWrap: "wrap",
                              }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                style={btnStyle}
                                disabled={busy}
                                onClick={() => handleTogglePreview(card)}
                              >
                                {isPackOpen
                                  ? "收起 Scene IR 分镜表"
                                  : "预览口播与 Scene IR 分镜表"}
                              </button>
                              {promotedTopicId && (
                                <button
                                  style={{
                                    ...btnStyle,
                                    borderColor: palette.accent,
                                    color: palette.accent,
                                  }}
                                  disabled={busy}
                                  onClick={() =>
                                    handleStartTopicSession(promotedTopicId)
                                  }
                                >
                                  拉起专属制作会话
                                </button>
                              )}
                              {canUndo && (
                                <button
                                  style={btnStyle}
                                  disabled={busy}
                                  onClick={() =>
                                    handleTriage(card.id, "pending")
                                  }
                                >
                                  [U] 撤销回滚
                                </button>
                              )}
                              <button
                                style={{
                                  ...btnStyle,
                                  background: palette.greenBg,
                                  borderColor: palette.green,
                                  color: palette.green,
                                  fontWeight: 600,
                                }}
                                disabled={busy}
                                onClick={() =>
                                  handleTriage(card.id, "approved")
                                }
                              >
                                [A] 立项建题
                              </button>
                              <button
                                style={{
                                  ...btnStyle,
                                  background: palette.amberBg,
                                  borderColor: palette.amber,
                                  color: palette.amber,
                                }}
                                disabled={busy}
                                onClick={() => handleTriage(card.id, "stashed")}
                              >
                                [S] 暂存
                              </button>
                              <button
                                style={{
                                  ...btnStyle,
                                  background: palette.redBg,
                                  borderColor: palette.red,
                                  color: palette.red,
                                }}
                                disabled={busy}
                                onClick={() => toggleRejectDrawer(card.id)}
                              >
                                [R] 毙掉 + 一句话原因
                              </button>
                            </div>
                          </div>

                          {/* Scene IR 预览抽屉 */}
                          {isPackOpen && pack && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              style={{
                                marginTop: 12,
                                padding: 14,
                                background: palette.panelAlt,
                                border: `1px solid ${palette.green}`,
                                borderRadius: 8,
                              }}
                            >
                              <div
                                style={{
                                  fontWeight: 600,
                                  color: palette.green,
                                  marginBottom: 8,
                                }}
                              >
                                声画严格对齐 Scene IR 生产包（
                                {TIER_MAP[pack.targetTier]} · 共{" "}
                                {pack.scenes.length} 幕 · 预计{" "}
                                {pack.estimatedTotalDurationSec}s ·
                                编辑部受控母版直连）
                              </div>
                              {pack.scenes.map((sc) => (
                                <div
                                  key={sc.sceneId}
                                  style={{
                                    background: palette.panel,
                                    border: `1px solid ${palette.border}`,
                                    borderRadius: 7,
                                    padding: "9px 12px",
                                    marginBottom: 8,
                                    fontSize: 12.5,
                                  }}
                                >
                                  <div
                                    style={{
                                      display: "flex",
                                      justifyContent: "space-between",
                                      gap: 8,
                                      flexWrap: "wrap",
                                    }}
                                  >
                                    <strong>
                                      [{sc.sceneId}] {sc.phaseLabel} (
                                      {sc.startSec}s -{" "}
                                      {sc.startSec + sc.durationSec}s)
                                    </strong>
                                    <span style={{ color: palette.accent }}>
                                      推荐母版:{" "}
                                      {sc.motionGraphicsSpec.recommendedArchetypes.join(
                                        " / "
                                      )}
                                    </span>
                                  </div>
                                  <div style={{ marginTop: 4 }}>
                                    <strong>口播初稿：</strong>
                                    {sc.spokenCopyDraft}
                                  </div>
                                  <div
                                    style={{
                                      marginTop: 3,
                                      color: palette.muted,
                                    }}
                                  >
                                    <strong>画面动作：</strong>
                                    {sc.motionGraphicsSpec.animationAction}（要素：
                                    {sc.motionGraphicsSpec.primaryDataOrNodes}）
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* 毙稿训练防火墙抽屉 */}
                          {isRejectOpen && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              style={{
                                marginTop: 12,
                                padding: 14,
                                background: palette.panelAlt,
                                border: `1px solid ${palette.red}`,
                                borderRadius: 8,
                              }}
                            >
                              <div
                                style={{
                                  fontSize: 12,
                                  color: palette.red,
                                  marginBottom: 8,
                                }}
                              >
                                选择毙稿定性标签并输入一句话原因（仅显式填写的套路词才进入词法黑名单，绝不盲截标题误伤领域主语）：
                              </div>
                              <div
                                style={{
                                  display: "flex",
                                  gap: 6,
                                  flexWrap: "wrap",
                                  marginBottom: 8,
                                }}
                              >
                                {REJECT_CATS.map((cat) => (
                                  <button
                                    key={cat.key}
                                    onClick={() =>
                                      setSelectedCatByCard((prev) => ({
                                        ...prev,
                                        [card.id]: cat.key,
                                      }))
                                    }
                                    style={{
                                      ...btnStyle,
                                      padding: "3px 9px",
                                      borderRadius: 999,
                                      fontSize: 11.5,
                                      borderColor:
                                        selectedCat === cat.key
                                          ? palette.red
                                          : palette.border,
                                      background:
                                        selectedCat === cat.key
                                          ? palette.redBg
                                          : palette.panel,
                                      color:
                                        selectedCat === cat.key
                                          ? palette.red
                                          : palette.text,
                                    }}
                                  >
                                    {cat.label}
                                  </button>
                                ))}
                              </div>
                              <input
                                ref={(el) => {
                                  rejectInputRefs.current[card.id] = el;
                                }}
                                type="text"
                                value={draftReasonByCard[card.id] || ""}
                                onChange={(e) =>
                                  setDraftReasonByCard((prev) => ({
                                    ...prev,
                                    [card.id]: e.target.value,
                                  }))
                                }
                                placeholder="一句话毙稿原因，例如：没有拆到单店财务科目、视觉上只能靠嘴干讲..."
                                style={{ ...inputStyle, marginBottom: 8 }}
                              />
                              <input
                                type="text"
                                value={draftKwByCard[card.id] || ""}
                                onChange={(e) =>
                                  setDraftKwByCard((prev) => ({
                                    ...prev,
                                    [card.id]: e.target.value,
                                  }))
                                }
                                placeholder="可选：顺手永久拉黑的营销套路词（逗号分隔，留空则不写词法黑名单）..."
                                style={{ ...inputStyle, marginBottom: 8 }}
                              />
                              <div
                                style={{
                                  display: "flex",
                                  justifyContent: "flex-end",
                                  gap: 8,
                                }}
                              >
                                <button
                                  style={btnStyle}
                                  onClick={() => toggleRejectDrawer(card.id)}
                                >
                                  取消
                                </button>
                                <button
                                  style={{
                                    ...btnStyle,
                                    background: palette.redBg,
                                    borderColor: palette.red,
                                    color: palette.red,
                                    fontWeight: 600,
                                  }}
                                  disabled={busy}
                                  onClick={() => confirmRejectCard(card.id)}
                                >
                                  确认毙掉并训练防火墙
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* 右侧控制栏：品味防火墙 + 手动投喂线索 + 39源与中位数管理 */}
                <aside
                  style={{
                    borderLeft: `1px solid ${palette.border}`,
                    background: palette.panelAlt,
                    overflowY: "auto",
                    padding: 16,
                  }}
                >
                  {/* 面板 1：品味防火墙 */}
                  <div
                    style={{
                      background: palette.panel,
                      border: `1px solid ${palette.border}`,
                      borderRadius: 11,
                      padding: 14,
                      marginBottom: 14,
                    }}
                  >
                    <h3 style={{ margin: "0 0 6px", fontSize: 14 }}>
                      品味防火墙 (即时重算)
                    </h3>
                    <div
                      style={{
                        fontSize: 11.5,
                        color: palette.muted,
                        marginBottom: 8,
                      }}
                    >
                      支持直输自然语言红线（如“禁止预制菜”）或引号词条，增删后立即重算待审池。
                    </div>
                    <input
                      type="text"
                      value={newRuleText}
                      onChange={(e) => setNewRuleText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleAddFirewallRule();
                      }}
                      placeholder="新增淘汰红线（如：禁止预制菜）..."
                      style={{ ...inputStyle, marginBottom: 6 }}
                    />
                    <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                      <button
                        style={{ ...btnStyle, flex: 1 }}
                        disabled={busy}
                        onClick={handleAddFirewallRule}
                      >
                        + 写入红线并重算
                      </button>
                      <button
                        style={{
                          ...btnStyle,
                          flex: 1,
                          background: palette.amberBg,
                          borderColor: palette.amber,
                          color: palette.amber,
                        }}
                        disabled={busy}
                        onClick={handleCompactFirewall}
                      >
                        归纳压缩负样本
                      </button>
                    </div>
                    <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
                      <input
                        type="text"
                        value={newBlacklistWord}
                        onChange={(e) => setNewBlacklistWord(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleAddBlacklistWord();
                        }}
                        placeholder="新增全局套路黑名单词..."
                        style={{ ...inputStyle, flex: 1 }}
                      />
                      <button
                        style={btnStyle}
                        disabled={busy}
                        onClick={handleAddBlacklistWord}
                      >
                        + 拉黑词
                      </button>
                    </div>

                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: palette.muted,
                        marginBottom: 5,
                      }}
                    >
                      常驻与母题归纳红线 (
                      {state.firewall?.standingNegativeRules.length || 0})
                    </div>
                    {(state.firewall?.standingNegativeRules || []).map(
                      (r, rIdx) => (
                        <div
                          key={rIdx}
                          style={{
                            fontSize: 11.5,
                            borderLeft: `2px solid ${palette.amber}`,
                            paddingLeft: 8,
                            marginBottom: 7,
                            display: "flex",
                            justifyContent: "space-between",
                            gap: 6,
                          }}
                        >
                          <span style={{ flex: 1 }}>{r}</span>
                          <button
                            style={{
                              ...btnStyle,
                              padding: "0 6px",
                              fontSize: 11,
                            }}
                            disabled={busy}
                            onClick={() => handleRemoveRule(rIdx)}
                          >
                            ×
                          </button>
                        </div>
                      )
                    )}

                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: palette.muted,
                        margin: "10px 0 5px",
                      }}
                    >
                      词法黑名单（点击 × 移除）
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {(state.firewall?.globalLexicalBlacklist || []).map(
                        (w) => (
                          <span
                            key={w}
                            style={{
                              fontSize: 11,
                              padding: "2px 8px",
                              borderRadius: 999,
                              background: palette.redBg,
                              border: `1px solid ${palette.red}`,
                              color: palette.red,
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                            }}
                          >
                            {w}
                            <span
                              style={{ cursor: "pointer", fontWeight: 700 }}
                              onClick={() => handleRemoveKeyword(w)}
                            >
                              ×
                            </span>
                          </span>
                        )
                      )}
                    </div>
                  </div>

                  {/* 面板 2：手动投喂三层高势能/反驳线索 */}
                  <div
                    style={{
                      background: palette.panel,
                      border: `1px solid ${palette.border}`,
                      borderRadius: 11,
                      padding: 14,
                      marginBottom: 14,
                    }}
                  >
                    <h3 style={{ margin: "0 0 8px", fontSize: 14 }}>
                      + 手动投喂高势能/反驳线索
                    </h3>
                    <select
                      value={injectTier}
                      onChange={(e) =>
                        setInjectTier(e.target.value as SourceTier)
                      }
                      style={{ ...inputStyle, marginBottom: 7 }}
                    >
                      <option value="high_potential">
                        第一层：高势能信息源（论文/财报/工程复盘）
                      </option>
                      <option value="public_sentiment">
                        第二层：大众舆论反驳切口（评论区算账/误区）
                      </option>
                      <option value="outlier_benchmark">
                        第三层：对标频道异常爆款（&gt;=3x 中位数）
                      </option>
                    </select>
                    <input
                      type="text"
                      value={injectTitle}
                      onChange={(e) => setInjectTitle(e.target.value)}
                      placeholder="线索标题（含具体冲突或异常现象）..."
                      style={{ ...inputStyle, marginBottom: 7 }}
                    />
                    <textarea
                      value={injectSummary}
                      onChange={(e) => setInjectSummary(e.target.value)}
                      placeholder="输入核心事实数字、账本对比或评论区高赞反驳内容（至少 10 字）..."
                      style={{
                        ...inputStyle,
                        minHeight: 68,
                        resize: "vertical",
                        marginBottom: 7,
                      }}
                    />
                    <input
                      type="text"
                      value={injectUrl}
                      onChange={(e) => setInjectUrl(e.target.value)}
                      placeholder="原始 https:// 出处直链（立项自动锁入 locked-evidence）..."
                      style={{ ...inputStyle, marginBottom: 8 }}
                    />
                    <button
                      style={{
                        ...btnStyle,
                        width: "100%",
                        background: palette.accentBg,
                        borderColor: palette.accent,
                        color: palette.accent,
                        fontWeight: 600,
                      }}
                      disabled={busy}
                      onClick={handleInjectSignal}
                    >
                      投喂线索并立即重算立项卡
                    </button>
                  </div>

                  {/* 面板 3：39 个三层信源与基准管理 */}
                  <div
                    style={{
                      background: palette.panel,
                      border: `1px solid ${palette.border}`,
                      borderRadius: 11,
                      padding: 14,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: 6,
                      }}
                    >
                      <strong style={{ fontSize: 13.5 }}>
                        三层信源与中位数 (
                        {state.feeds.filter((f) => f.enabled).length}/
                        {state.feeds.length})
                      </strong>
                      <div style={{ display: "flex", gap: 5 }}>
                        <button
                          style={{
                            ...btnStyle,
                            padding: "2px 7px",
                            fontSize: 11,
                          }}
                          disabled={busy}
                          onClick={handleCalibrateMedians}
                        >
                          动态校准
                        </button>
                        <button
                          style={{
                            ...btnStyle,
                            padding: "2px 7px",
                            fontSize: 11,
                          }}
                          onClick={() => setSourcesExpanded((v) => !v)}
                        >
                          {sourcesExpanded ? "收起" : "展开"}
                        </button>
                      </div>
                    </div>
                    <div style={{ fontSize: 11.5, color: palette.muted }}>
                      在线启停 39 个 RSS/API 信源，并维护对标频道 3x 爆款中位数基准。
                    </div>

                    {sourcesExpanded && (
                      <div
                        style={{
                          maxHeight: 320,
                          overflowY: "auto",
                          marginTop: 8,
                          paddingRight: 4,
                        }}
                      >
                        {state.feeds.map((f) => (
                          <div
                            key={f.id}
                            style={{
                              padding: "7px 0",
                              borderBottom: `1px dashed ${palette.border}`,
                              fontSize: 12,
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 6,
                              }}
                            >
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div
                                  style={{
                                    fontWeight: 500,
                                    color: f.enabled
                                      ? palette.text
                                      : palette.muted,
                                    whiteSpace: "nowrap",
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                  }}
                                >
                                  {f.name}
                                </div>
                                <div
                                  style={{ fontSize: 11, color: palette.muted }}
                                >
                                  {SOURCE_TIER_LABEL[f.tier] || f.tier}
                                </div>
                              </div>
                              <button
                                style={{
                                  ...btnStyle,
                                  padding: "2px 7px",
                                  fontSize: 11,
                                  borderColor: f.enabled
                                    ? palette.green
                                    : palette.border,
                                  color: f.enabled
                                    ? palette.green
                                    : palette.muted,
                                }}
                                disabled={busy}
                                onClick={() =>
                                  handleToggleFeed(f.id, !f.enabled)
                                }
                              >
                                {f.enabled ? "已启用" : "已停用"}
                              </button>
                            </div>
                            {f.tier === "outlier_benchmark" && (
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 5,
                                  marginTop: 5,
                                }}
                              >
                                <span
                                  style={{ fontSize: 11, color: palette.muted }}
                                >
                                  中位数:
                                </span>
                                <input
                                  type="number"
                                  min={100}
                                  step={1000}
                                  value={
                                    medianDrafts[f.id] ??
                                    String(f.baselineMedianMetric || 100000)
                                  }
                                  onChange={(e) =>
                                    setMedianDrafts((prev) => ({
                                      ...prev,
                                      [f.id]: e.target.value,
                                    }))
                                  }
                                  style={{
                                    ...inputStyle,
                                    width: 115,
                                    padding: "2px 6px",
                                    fontSize: 11,
                                  }}
                                />
                                <button
                                  style={{
                                    ...btnStyle,
                                    padding: "2px 7px",
                                    fontSize: 11,
                                  }}
                                  disabled={busy}
                                  onClick={() =>
                                    handleSaveMedian(
                                      f.id,
                                      f.baselineMedianMetric || 100000
                                    )
                                  }
                                >
                                  存基准
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </aside>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
