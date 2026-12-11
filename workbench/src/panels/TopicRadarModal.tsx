import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

type TrackQuota = {
  trackId: string;
  name: string;
  shortName: string;
  baseWeight: number;
  effectiveWeight: number;
  sharePct: number;
  quota: number;
  isExploration: boolean;
  wins: number;
  flats: number;
  drops: number;
};

type PlatformSpec = {
  id: string;
  name: string;
  maxChars: number;
  debrand: boolean;
  needChapters: boolean;
  hint: string;
};

type FactClaim = {
  factId: string;
  claim: string;
  epistemicGrade: string;
  anchors: string[];
  sourceUrl: string;
};

type AcademicBackboneItem = {
  title: string;
  publisher: string;
  year: string;
  citedBy?: number | null;
  url: string;
  numbers?: string[];
  quote?: string;
};

type DurationTierSpec = {
  id: "T1" | "T2" | "T3" | "T4";
  shortLabel: string;
  name: string;
  targetDuration: string;
  wordBudget: string;
  evidenceDepth: string;
  structureName: string;
};

type ScriptBeat = {
  act: string;
  writablePoint: string;
  visualPlan: string;
};

type CoverPrompts = {
  line1: string;
  line2: string;
  subTitle: string;
  sceneMood: string;
  sceneSummary: string;
  prompts: {
    cinema?: { zh: string; en: string };
    surreal?: { zh: string; en: string };
    macro?: { zh: string; en: string };
  };
  byRatio?: Record<
    string,
    {
      "3:4"?: { zh: string; en: string };
      "9:16"?: { zh: string; en: string };
      "16:9"?: { zh: string; en: string };
    }
  >;
};

type Candidate = {
  id: string;
  trackId: string;
  trackName: string;
  agentConversationId?: string;
  isHotAcademicFused?: boolean;
  hotTrigger?: {
    title: string;
    publisher: string;
    date: string;
    url: string;
    numbers?: string[];
  } | null;
  academicBackbone?: AcademicBackboneItem[];
  timelinessMode: "timely" | "evergreen";
  freshnessAnchor72h: string;
  narrativeType: string;
  narrativeLabel: string;
  narrativeLocked?: boolean;
  narrativeLockHint?: string;
  isAdjacentSpinOff?: boolean;
  parentTopicId?: string;
  uniqueThesis?: string;
  viewerTakeaway: string;
  openingContrast: string;
  missingEvidenceNote?: string;
  namedEntities: string[];
  categoryAlias?: string;
  xiaohongshuBrandProtected?: boolean;
  platformTitles: Record<string, string>;
  coverPrompts?: CoverPrompts;
  chapterOutline?: string[];
  scriptBeats?: ScriptBeat[];
  scriptBeatsByTier?: Record<string, ScriptBeat[]>;
  recommendedDurationTier?: "T1" | "T2" | "T3" | "T4";
  tierRecommendation?: {
    tier: "T1" | "T2" | "T3" | "T4";
    compact: boolean;
    score: number;
    cappedBy: string | null;
    verifiedSourceCount: number;
    academicCount: number;
    targetSourceRange: [number, number];
    minAdditionalSources: number;
    closingMode: string;
    reason: string;
  };
  factClaims: FactClaim[];
  sourceUrl?: string;
  visualRecipe?: {
    targetRealEvidenceRatio?: string;
    primaryEvidenceAssets?: string[];
    recommendedCards?: string[];
    readingBudgetHint?: string;
  };
};

type TopicMeta = {
  id: string;
  dir?: string;
  title: string;
  createdAt: string;
  startedAt?: string;
  status?: "created" | "in_production" | "delivered" | "exported" | string;
  trackId: string;
  trackName?: string;
  narrativeType: string;
  narrativeLabel: string;
  durationTier?: string;
  conversationId?: string;
  namedEntities: string[];
  outcome: "pending" | "win" | "flat" | "drop";
  uniqueThesis?: string;
  viewerTakeaway?: string;
  openingContrast?: string;
  platformTitles?: Record<string, string>;
  factClaims?: FactClaim[];
  academicBackbone?: AcademicBackboneItem[];
  hotTrigger?: Candidate["hotTrigger"];
  visualRecipe?: Candidate["visualRecipe"];
  hasComplianceLedger?: boolean;
  artifacts?: {
    hasBrief: boolean;
    hasDossier: boolean;
    hasScript: boolean;
    hasCoverage: boolean;
    hasSubtitles: boolean;
    hasDeliverPackage: boolean;
  };
  qaSummary?: {
    ok: boolean;
    profile: string;
    blockersCount: number;
    warningsCount: number;
    checkedAt: string;
    realMotionRatio: number | null;
  } | null;
};

type ApiPreset = {
  id: string;
  label: string;
  baseUrl: string;
  defaultModel: string;
  envKey: string;
};

type ApiStatus = {
  configured: boolean;
  mode: "llm" | "deterministic";
  provider: string;
  providerLabel: string;
  baseUrl: string;
  model: string;
  keyHint: string;
  source: string;
  presets: ApiPreset[];
};

type RadarState = {
  updatedAt: string;
  tracks: TrackQuota[];
  platforms: PlatformSpec[];
  durationTiers?: DurationTierSpec[];
  recentNarratives: Array<{ id: string; label: string }>;
  candidates: Candidate[];
  topics: TopicMeta[];
  apiStatus: ApiStatus;
  bridgeStatus?: {
    connected: boolean;
    hasHttpBridge: boolean;
    hasAgyCli: boolean;
    hasProject: boolean;
    updatedAt: string;
  };
};

type RecheckResult = {
  topicId: string;
  checkedAt: string;
  hasNewUpdates: boolean;
  summary: string;
  updates: Array<{ entity: string; title: string; url: string; date: string }>;
};

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`接口返回非 JSON 数据（HTTP ${res.status}），请确认工作台服务已重载`);
  }
}

async function postApi<T>(route: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`/api/topic-radar/${route}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await parseJsonResponse<T & { error?: string }>(res);
  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
  return data as T;
}

const charLen = (s: string) => Array.from((s || "").trim()).length;
const effectiveMaxChars = (plat: PlatformSpec) => (plat.id === "youtube" ? Math.max(plat.maxChars, 100) : plat.maxChars);

export const TopicRadarModal: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"discover" | "history">("discover");
  const [selectedHistoryId, setSelectedHistoryId] = useState<string>("");
  const [historyFilter, setHistoryFilter] = useState<"all" | "exported" | "delivered" | "in_production" | "win" | "flat" | "drop">("all");
  const [historyQuery, setHistoryQuery] = useState("");
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    const saved = localStorage.getItem("wb-topic-radar-theme");
    return saved === "light" ? "light" : "dark";
  });

  const [state, setState] = useState<RadarState | null>(null);
  const [activeTrack, setActiveTrack] = useState<string>("all");
  const [fusionFilter, setFusionFilter] = useState<"all" | "fused" | "timely">("all");
  const [hotKeyword, setHotKeyword] = useState("");
  const [selectedId, setSelectedId] = useState<string>("");
  const [preferredPlatform, setPreferredPlatform] = useState<string>("shipinhao");
  const [durationTier, setDurationTier] = useState<"T1" | "T2" | "T3" | "T4">("T2");
  const [activeAgentConvId, setActiveAgentConvId] = useState<string>("");
  const [activeAgentState, setActiveAgentState] = useState<string>("");
  const [manualTitle, setManualTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [copiedKey, setCopiedKey] = useState("");
  const [recheckModal, setRecheckModal] = useState<RecheckResult | null>(null);

  // API 配置面板状态
  const [showApiPanel, setShowApiPanel] = useState(false);
  const [apiProvider, setApiProvider] = useState("deepseek");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [apiBaseUrl, setApiBaseUrl] = useState("");
  const [apiModel, setApiModel] = useState("");
  const showApiPanelRef = useRef(false);
  const stateEpochRef = useRef(0);
  const dismissedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    showApiPanelRef.current = showApiPanel;
  }, [showApiPanel]);

  const applyServerState = useCallback((next: RadarState) => {
    const dismissed = dismissedIdsRef.current;
    const filtered = dismissed.size
      ? { ...next, candidates: (next.candidates ?? []).filter((c) => !dismissed.has(c.id)) }
      : next;
    setState(filtered);
  }, []);

  useEffect(() => {
    localStorage.setItem("wb-topic-radar-theme", theme);
  }, [theme]);

  const loadState = useCallback(async () => {
    const epochBefore = stateEpochRef.current;
    const res = await fetch("/api/topic-radar/state", { cache: "no-store" });
    const data = await parseJsonResponse<RadarState & { error?: string }>(res);
    if (!res.ok) throw new Error(data.error || `无法连接找选题服务 (HTTP ${res.status})`);
    if (stateEpochRef.current === epochBefore) {
      applyServerState(data);
    }
    if (!showApiPanelRef.current) {
      setApiProvider(data.apiStatus.provider || "deepseek");
      setApiBaseUrl(data.apiStatus.baseUrl || "");
      setApiModel(data.apiStatus.model || "");
    }
    return data;
  }, [applyServerState]);

  useEffect(() => {
    if (!open) return;
    void loadState().catch((e) => setError(e instanceof Error ? e.message : "加载失败"));
  }, [open, loadState]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (recheckModal) setRecheckModal(null);
        else if (showApiPanel) setShowApiPanel(false);
        else if (viewMode === "history") setViewMode("discover");
        else setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, recheckModal, showApiPanel, viewMode]);

  // 当有正在运行的 Antigravity Agent 会话时，每 3 秒自动轮询运行状态与最新写盘候选
  useEffect(() => {
    if (!open || !activeAgentConvId || activeAgentState === "RUN_STATE_IDLE" || activeAgentState === "RUN_STATE_UNKNOWN_STOPPED") return;
    let unknownCount = 0;
    let cancelled = false;
    const poll = async () => {
      const epochBefore = stateEpochRef.current;
      try {
        const res = await fetch(
          `/api/topic-radar/agent-status?conversationId=${encodeURIComponent(activeAgentConvId)}`,
          { cache: "no-store" },
        );
        if (!res.ok || cancelled) return;
        const data = await parseJsonResponse<{ agent: { runState: string }; state: RadarState }>(res);
        if (cancelled) return;
        if (stateEpochRef.current === epochBefore) {
          applyServerState(data.state);
        }
        const runState = data.agent?.runState || "RUN_STATE_UNKNOWN";
        if (runState === "RUN_STATE_UNKNOWN") {
          unknownCount += 1;
          if (unknownCount >= 3) {
            setActiveAgentState("RUN_STATE_UNKNOWN_STOPPED");
            setNotice("Agent 会话状态未知（可能已结束或桥接未连接），已自动停止轮询，可手动点击刷新查看结果。");
            return;
          }
          setActiveAgentState(runState);
          return;
        }
        unknownCount = 0;
        setActiveAgentState(runState);
        if (runState === "RUN_STATE_IDLE") {
          setNotice("Agent 已完成找选题并写回完整候选卡（含 8 平台标题与封面生图提示词），请挑选立项！");
        }
      } catch {
        // 忽略偶发轮询抖动
      }
    };
    const timer = window.setInterval(() => void poll(), 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [open, activeAgentConvId, activeAgentState, applyServerState]);

  const filteredCandidates = useMemo(() => {
    let list = state?.candidates ?? [];
    if (activeTrack !== "all") {
      list = list.filter((c) => c.trackId === activeTrack);
    }
    if (fusionFilter === "fused") {
      list = list.filter((c) => Boolean(c.isHotAcademicFused));
    } else if (fusionFilter === "timely") {
      list = list.filter((c) => c.timelinessMode === "timely");
    }
    return list;
  }, [state?.candidates, activeTrack, fusionFilter]);

  useEffect(() => {
    if (filteredCandidates.length === 0) {
      setSelectedId("");
      return;
    }
    if (!filteredCandidates.some((c) => c.id === selectedId)) {
      setSelectedId(filteredCandidates[0].id);
    }
  }, [filteredCandidates, selectedId]);

  const selectedCandidate = useMemo(
    () => filteredCandidates.find((c) => c.id === selectedId) ?? filteredCandidates[0] ?? null,
    [filteredCandidates, selectedId],
  );

  useEffect(() => {
    const rec = selectedCandidate?.recommendedDurationTier;
    if (rec === "T1" || rec === "T2" || rec === "T3" || rec === "T4") {
      setDurationTier(rec);
    }
  }, [selectedCandidate?.id, selectedCandidate?.recommendedDurationTier]);

  const filteredHistoryTopics = useMemo(() => {
    let list = state?.topics ?? [];
    if (historyFilter === "exported" || historyFilter === "delivered" || historyFilter === "in_production") {
      list = list.filter((t) => t.status === historyFilter);
    } else if (historyFilter !== "all") {
      list = list.filter((t) => t.outcome === historyFilter);
    }
    const q = historyQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((t) => {
        const hay = `${t.id} ${t.title} ${t.trackName || ""} ${t.narrativeLabel || ""} ${t.viewerTakeaway || ""} ${(t.namedEntities || []).join(" ")}`.toLowerCase();
        return hay.includes(q);
      });
    }
    return list;
  }, [state?.topics, historyFilter, historyQuery]);

  useEffect(() => {
    if (filteredHistoryTopics.length === 0) {
      setSelectedHistoryId("");
      return;
    }
    if (!filteredHistoryTopics.some((t) => t.id === selectedHistoryId)) {
      setSelectedHistoryId(filteredHistoryTopics[0].id);
    }
  }, [filteredHistoryTopics, selectedHistoryId]);

  const selectedHistoryTopic = useMemo(
    () => filteredHistoryTopics.find((t) => t.id === selectedHistoryId) ?? filteredHistoryTopics[0] ?? null,
    [filteredHistoryTopics, selectedHistoryId],
  );

  const runAction = async (label: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setBusyLabel(label);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败");
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  };

  const handleDiscover = (trackId = activeTrack === "all" ? "" : activeTrack) =>
    runAction("正在 Antigravity 新建唯一会话，由 Agent 联网找 6 类最优选题...", async () => {
      const res = await postApi<{
        conversationId: string;
        runState: string;
        via: string;
        state: RadarState;
      }>("agent-discover", { trackId });
      setState(res.state);
      if (res.conversationId) {
        setActiveAgentConvId(res.conversationId);
        setActiveAgentState(res.runState || "RUN_STATE_RUNNING");
      }
      setNotice(
        res.conversationId
          ? `已启动 Antigravity 唯一会话（${res.conversationId.slice(0, 8)}），Agent 正在后台找选题、写 8 平台标题与封面提示词，完成后将自动刷新列表...`
          : "已通过 agy CLI 启动 Agent 找选题，完成后点击刷新即可查看结果",
      );
    });

  const handleDiscoverKeyword = () => {
    const clean = hotKeyword.trim();
    if (!clean) {
      setError("请输入近期热点词（如：猪肉涨价）");
      return;
    }
    void runAction(`正在 Antigravity 新建唯一会话，围绕「${clean}」做热点+学术深挖...`, async () => {
      const res = await postApi<{
        conversationId: string;
        runState: string;
        state: RadarState;
      }>("agent-keyword", {
        keyword: clean,
        trackId: activeTrack === "all" ? "wealth-biz" : activeTrack,
      });
      setState(res.state);
      setHotKeyword("");
      if (res.conversationId) {
        setActiveAgentConvId(res.conversationId);
        setActiveAgentState(res.runState || "RUN_STATE_RUNNING");
      }
      setNotice(
        res.conversationId
          ? `已为「${clean}」新建唯一会话（${res.conversationId.slice(0, 8)}），Agent 正在联网查 72h 热点 + 学术论文 + 生成完整标题与封面生图词...`
          : `已启动「${clean}」深挖会话，完成后自动落盘`,
      );
    });
  };

  const handlePromote = (cand: Candidate) =>
    runAction(`正在按 ${durationTier} 一键立项并唤醒同一会话继续制作...`, async () => {
      const res = await postApi<{
        topic: { id: string; title: string };
        files: { complianceLedgerPath: string | null };
        agentResumed?: { ok: boolean; conversationId?: string; reason?: string };
        state: RadarState;
      }>("promote", {
        candidateId: cand.id,
        preferredPlatform,
        durationTier,
        conversationId: cand.agentConversationId || activeAgentConvId || "",
      });
      setState(res.state);
      if (res.agentResumed?.conversationId) {
        setActiveAgentConvId(res.agentResumed.conversationId);
        setActiveAgentState("RUN_STATE_RUNNING");
      }
      window.dispatchEvent(new Event("wb-films-changed"));
      setSelectedHistoryId(res.topic.id);
      setHistoryFilter("all");
      setHistoryQuery("");
      setViewMode("history");
      setNotice(
        `已按 ${durationTier} 立项 ${res.topic.id}「${res.topic.title}」并自动进入历史选题页${
          res.agentResumed?.ok
            ? ` · 已新开专属制作会话（${res.agentResumed.conversationId?.slice(0, 8)}）自动开始写稿/分镜/交付`
            : ""
        }`,
      );
    });

  const handleManualCreate = () => {
    const clean = manualTitle.trim();
    if (!clean) {
      setError("请输入选题标题");
      return;
    }
    void runAction("正在手动建目录并在 Antigravity 新建该选题唯一会话...", async () => {
      const res = await postApi<{
        topic: { id: string; title: string };
        conversationId?: string;
        state: RadarState;
      }>("manual-create", {
        title: clean,
      });
      setState(res.state);
      setManualTitle("");
      if (res.conversationId) {
        setActiveAgentConvId(res.conversationId);
        setActiveAgentState("RUN_STATE_RUNNING");
      }
      window.dispatchEvent(new Event("wb-films-changed"));
      setSelectedHistoryId(res.topic.id);
      setHistoryFilter("all");
      setHistoryQuery("");
      setViewMode("history");
      setNotice(
        `已手动立项 ${res.topic.id}「${res.topic.title}」并自动进入历史选题页${
          res.conversationId ? ` · 已新建唯一会话（${res.conversationId.slice(0, 8)}）并启动阶段 0 取证` : ""
        }`,
      );
    });
  };

  const handleDismiss = (candId: string) =>
    runAction("正在略过并写入去重锁...", async () => {
      dismissedIdsRef.current.add(candId);
      stateEpochRef.current += 1;
      setState((prev) => (prev ? { ...prev, candidates: prev.candidates.filter((c) => c.id !== candId) } : prev));
      const res = await postApi<{ state: RadarState }>("dismiss", { candidateId: candId });
      stateEpochRef.current += 1;
      applyServerState(res.state);
    });

  const handleFeedback = (topicId: string, outcome: "win" | "flat" | "drop") =>
    runAction("正在更新赛马权重...", async () => {
      const res = await postApi<{ state: RadarState }>("feedback", { topicId, outcome });
      setState(res.state);
      const label = outcome === "win" ? "🔥 爆了（已激活相邻题追击）" : outcome === "flat" ? "😐 一般" : "❄️ 淘汰";
      setNotice(`已回标 ${topicId}：${label}`);
    });

  const handleAdjacent = (topicId: string) =>
    runAction("正在围绕爆款痛点裂变异叙事相邻题...", async () => {
      const res = await postApi<{ count: number; state: RadarState }>("adjacent", { topicId, count: 4 });
      setState(res.state);
      setActiveTrack("all");
      if (res.state.candidates[0]) setSelectedId(res.state.candidates[0].id);
      setNotice(`已从 ${topicId} 裂变 ${res.count} 条异叙事模型相邻题并置顶候选流`);
    });

  const handleRecheck = (topicId: string) =>
    runAction("正在执行发前 5 分钟最新回应复核...", async () => {
      const res = await postApi<RecheckResult>("recheck", { topicId });
      setRecheckModal(res);
    });

  const handleSaveApiConfig = () =>
    runAction("正在保存 LLM API 配置...", async () => {
      const res = await postApi<{ apiStatus: ApiStatus }>("api-config", {
        provider: apiProvider,
        apiKey: apiKeyInput,
        baseUrl: apiBaseUrl,
        model: apiModel,
      });
      setState((prev) => (prev ? { ...prev, apiStatus: res.apiStatus } : prev));
      setApiKeyInput("");
      setShowApiPanel(false);
      setNotice(
        res.apiStatus.configured
          ? `已切换至 LLM 深度精炼模式（${res.apiStatus.providerLabel} · ${res.apiStatus.model}）`
          : "已清空本地密钥，当前运行于无 Key 确定性中文引擎",
      );
    });

  const copyText = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((cur) => (cur === key ? "" : cur)), 1500);
  };

  const palette =
    theme === "dark"
      ? {
          bg: "#0B0E14",
          panel: "#121722",
          card: "#171D2B",
          cardActive: "#1C2538",
          border: "rgba(255,255,255,0.1)",
          borderStrong: "rgba(96,165,250,0.45)",
          text: "#E5ECF6",
          muted: "#94A3B8",
          inputBg: "#0F1420",
          chipBg: "rgba(255,255,255,0.06)",
          accent: "#3B82F6",
          accentSoft: "rgba(59,130,246,0.16)",
          green: "#22C55E",
          greenBg: "rgba(34,197,94,0.14)",
          amber: "#F59E0B",
          amberBg: "rgba(245,158,11,0.14)",
          red: "#EF4444",
          redBg: "rgba(239,68,68,0.14)",
        }
      : {
          bg: "#F3F6FA",
          panel: "#FFFFFF",
          card: "#F8FAFC",
          cardActive: "#EFF6FF",
          border: "rgba(15,23,42,0.11)",
          borderStrong: "rgba(37,99,235,0.45)",
          text: "#0F172A",
          muted: "#475569",
          inputBg: "#FFFFFF",
          chipBg: "rgba(15,23,42,0.06)",
          accent: "#2563EB",
          accentSoft: "rgba(37,99,235,0.1)",
          green: "#15803D",
          greenBg: "rgba(22,163,74,0.12)",
          amber: "#B45309",
          amberBg: "rgba(217,119,6,0.12)",
          red: "#DC2626",
          redBg: "rgba(220,38,38,0.1)",
        };

  return (
    <>
      <button
        className="btn"
        onClick={() => setOpen(true)}
        title="全赛道自动找选题 + 手动快速新建"
      >
        新建选题
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="新建选题 · 全赛道自动找选题工作台"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 999,
            background: "rgba(5, 7, 11, 0.72)",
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
            {/* 顶栏：标题 + 手动快速新建 + 发现刷新 + API配置 + 亮/暗切换 + 关闭 */}
            <header
              style={{
                minHeight: 52,
                padding: "8px 14px",
                background: palette.panel,
                borderBottom: `1px solid ${palette.border}`,
                display: "flex",
                alignItems: "center",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <strong style={{ fontSize: 14 }}>新建选题 · Agent 驱动工作台</strong>
                <span
                  style={{
                    fontSize: 11,
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: state?.bridgeStatus?.connected ? palette.greenBg : palette.amberBg,
                    color: state?.bridgeStatus?.connected ? palette.green : palette.amber,
                  }}
                >
                  {state?.bridgeStatus?.connected ? "Antigravity 已连接" : "桥接待同步"}
                </span>
                {activeAgentConvId && activeAgentState === "RUN_STATE_RUNNING" && (
                  <span
                    style={{
                      fontSize: 11,
                      padding: "2px 8px",
                      borderRadius: 999,
                      background: palette.accentSoft,
                      color: palette.accent,
                    }}
                  >
                    Agent 运行中 ({activeAgentConvId.slice(0, 8)})...
                  </span>
                )}
                {state?.recentNarratives?.length ? (
                  <span
                    style={{
                      fontSize: 11,
                      padding: "2px 8px",
                      borderRadius: 999,
                      background: palette.amberBg,
                      color: palette.amber,
                    }}
                    title="最近已用叙事模型将自动触发连续两期防重锁"
                  >
                    上期：{state.recentNarratives[0].label}
                  </span>
                ) : null}
              </div>

              {/* 手动快速新建（保留轻量入口） */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  marginLeft: 8,
                  paddingLeft: 10,
                  borderLeft: `1px solid ${palette.border}`,
                }}
              >
                <input
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleManualCreate();
                  }}
                  placeholder="已有标题？输入直接手动立项..."
                  style={{
                    width: 220,
                    height: 28,
                    padding: "0 9px",
                    borderRadius: 6,
                    border: `1px solid ${palette.border}`,
                    background: palette.inputBg,
                    color: palette.text,
                    fontSize: 12,
                  }}
                />
                <button
                  className="btn"
                  disabled={busy || !manualTitle.trim()}
                  onClick={handleManualCreate}
                  style={{ height: 28, fontSize: 12 }}
                >
                  手动新建
                </button>
              </div>

              <span style={{ flex: 1 }} />

              <button
                className="btn"
                onClick={() => setViewMode((m) => (m === "history" ? "discover" : "history"))}
                style={{
                  height: 28,
                  fontSize: 12,
                  fontWeight: 600,
                  borderColor: viewMode === "history" ? palette.borderStrong : palette.border,
                  background: viewMode === "history" ? palette.accentSoft : "transparent",
                  color: viewMode === "history" ? palette.accent : palette.text,
                }}
                title="查看已启动制作与历史立项选题列表及完整溯源数据"
              >
                {viewMode === "history"
                  ? "← 返回新建选题"
                  : `历史选题 (${state?.topics?.length ?? 0})`}
              </button>

              <button
                className="btn primary"
                disabled={busy}
                onClick={() => {
                  setViewMode("discover");
                  void handleDiscover();
                }}
                style={{ height: 28, fontSize: 12 }}
              >
                {busy ? busyLabel || "处理中..." : "刷新找选题"}
              </button>

              <button
                className="btn"
                onClick={() => setShowApiPanel((v) => !v)}
                style={{
                  height: 28,
                  fontSize: 12,
                  borderColor: state?.apiStatus?.configured ? palette.green : palette.border,
                  color: state?.apiStatus?.configured ? palette.green : palette.text,
                }}
                title="配置火山方舟 ARK / DeepSeek / OpenAI 兼容 API Key"
              >
                {state?.apiStatus?.configured ? `API: ${state.apiStatus.providerLabel}` : "配置 LLM API"}
              </button>

              <button
                className="btn"
                onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
                style={{ height: 28, fontSize: 12 }}
                title="切换亮色 / 暗色模式"
              >
                {theme === "dark" ? "亮色" : "暗色"}
              </button>

              <button className="btn" onClick={() => setOpen(false)} style={{ height: 28, fontSize: 12 }}>
                关闭 (Esc)
              </button>
            </header>

            {/* 可折叠 API 配置栏 */}
            {showApiPanel && (
              <div
                style={{
                  padding: "10px 14px",
                  background: palette.card,
                  borderBottom: `1px solid ${palette.border}`,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                  fontSize: 12,
                }}
              >
                <span style={{ color: palette.muted }}>LLM 模式：</span>
                <select
                  value={apiProvider}
                  onChange={(e) => {
                    const next = e.target.value;
                    setApiProvider(next);
                    const preset = state?.apiStatus?.presets?.find((p) => p.id === next);
                    if (preset) {
                      setApiBaseUrl(preset.baseUrl);
                      setApiModel(preset.defaultModel);
                    }
                  }}
                  style={{
                    height: 28,
                    borderRadius: 6,
                    padding: "0 8px",
                    background: palette.inputBg,
                    color: palette.text,
                    border: `1px solid ${palette.border}`,
                  }}
                >
                  {(state?.apiStatus?.presets ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} ({p.envKey})
                    </option>
                  ))}
                </select>
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={state?.apiStatus?.keyHint ? `当前已配 ${state.apiStatus.keyHint}（留空保存即清空）` : "输入 API Key"}
                  style={{
                    width: 240,
                    height: 28,
                    borderRadius: 6,
                    padding: "0 8px",
                    background: palette.inputBg,
                    color: palette.text,
                    border: `1px solid ${palette.border}`,
                  }}
                />
                <input
                  value={apiModel}
                  onChange={(e) => setApiModel(e.target.value)}
                  placeholder="模型名 / Endpoint ID"
                  style={{
                    width: 190,
                    height: 28,
                    borderRadius: 6,
                    padding: "0 8px",
                    background: palette.inputBg,
                    color: palette.text,
                    border: `1px solid ${palette.border}`,
                  }}
                />
                <input
                  value={apiBaseUrl}
                  onChange={(e) => setApiBaseUrl(e.target.value)}
                  placeholder="Base URL"
                  style={{
                    flex: 1,
                    minWidth: 200,
                    height: 28,
                    borderRadius: 6,
                    padding: "0 8px",
                    background: palette.inputBg,
                    color: palette.text,
                    border: `1px solid ${palette.border}`,
                  }}
                />
                <button className="btn primary" disabled={busy} onClick={handleSaveApiConfig} style={{ height: 28 }}>
                  保存配置
                </button>
              </div>
            )}

            {/* 状态反馈条 */}
            {(notice || error) && (
              <div
                style={{
                  padding: "6px 14px",
                  fontSize: 12,
                  background: error ? palette.redBg : palette.greenBg,
                  color: error ? palette.red : palette.green,
                  borderBottom: `1px solid ${palette.border}`,
                }}
              >
                {error || notice}
              </div>
            )}

            {/* 主体：历史选题追溯页 OR 极简横屏三栏（24% / 44% / 32%） */}
            {viewMode === "history" ? (
              <div style={{ flex: 1, display: "flex", minHeight: 0, overflow: "hidden" }}>
                {/* 左栏（34%）：历史选题列表 + 筛选搜索 */}
                <aside
                  style={{
                    width: "34%",
                    minWidth: 320,
                    borderRight: `1px solid ${palette.border}`,
                    background: palette.panel,
                    display: "flex",
                    flexDirection: "column",
                    overflow: "hidden",
                  }}
                >
                  <div style={{ padding: 12, borderBottom: `1px solid ${palette.border}`, display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <strong style={{ fontSize: 13 }}>历史选题列表（{filteredHistoryTopics.length} / {state?.topics?.length ?? 0}）</strong>
                      <button
                        className="btn"
                        onClick={() => void loadState()}
                        style={{ height: 24, padding: "0 8px", fontSize: 11 }}
                      >
                        刷新状态
                      </button>
                    </div>
                    <input
                      value={historyQuery}
                      onChange={(e) => setHistoryQuery(e.target.value)}
                      placeholder="按编号、标题、赛道、品牌实体搜索历史选题..."
                      style={{
                        width: "100%",
                        height: 30,
                        padding: "0 10px",
                        borderRadius: 6,
                        border: `1px solid ${palette.border}`,
                        background: palette.inputBg,
                        color: palette.text,
                        fontSize: 12,
                        boxSizing: "border-box",
                      }}
                    />
                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                      {(
                        [
                          ["all", "全部"],
                          ["exported", "已导出"],
                          ["delivered", "待导出"],
                          ["in_production", "制作中"],
                          ["win", "🔥 爆了"],
                          ["flat", "😐 一般"],
                          ["drop", "❄️ 淘汰"],
                        ] as const
                      ).map(([val, label]) => {
                        const active = historyFilter === val;
                        return (
                          <button
                            key={val}
                            onClick={() => setHistoryFilter(val)}
                            style={{
                              padding: "3px 9px",
                              borderRadius: 999,
                              fontSize: 11,
                              cursor: "pointer",
                              border: `1px solid ${active ? palette.borderStrong : palette.border}`,
                              background: active ? palette.accentSoft : palette.card,
                              color: active ? palette.accent : palette.text,
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                    {filteredHistoryTopics.length === 0 ? (
                      <div style={{ padding: 24, textAlign: "center", color: palette.muted, fontSize: 12 }}>
                        暂无匹配的历史选题记录
                      </div>
                    ) : (
                      filteredHistoryTopics.map((tp) => {
                        const active = selectedHistoryTopic?.id === tp.id;
                        const art = tp.artifacts;
                        const doneStages = art
                          ? [art.hasBrief, art.hasDossier, art.hasScript, art.hasCoverage, art.hasSubtitles, art.hasDeliverPackage].filter(Boolean).length
                          : 0;
                        const statusMeta =
                          tp.status === "exported"
                            ? { label: "已导出", bg: palette.greenBg, color: palette.green }
                            : tp.status === "delivered"
                              ? { label: "待导出", bg: palette.amberBg, color: palette.amber }
                              : tp.status === "in_production" || Boolean(tp.conversationId)
                                ? { label: "制作中", bg: palette.accentSoft, color: palette.accent }
                                : null;
                        return (
                          <div
                            key={tp.id}
                            onClick={() => setSelectedHistoryId(tp.id)}
                            style={{
                              padding: "10px 12px",
                              borderRadius: 10,
                              cursor: "pointer",
                              background: active ? palette.cardActive : palette.card,
                              border: `1.5px solid ${active ? palette.borderStrong : palette.border}`,
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 5, flexWrap: "wrap" }}>
                              <span style={{ fontSize: 11, fontFamily: "monospace", color: palette.muted }}>{tp.id}</span>
                              <span
                                style={{
                                  fontSize: 10,
                                  padding: "1px 6px",
                                  borderRadius: 999,
                                  background: palette.chipBg,
                                  color: tp.durationTier ? palette.text : palette.muted,
                                }}
                              >
                                {tp.durationTier || "待调研定档"}
                              </span>
                              {statusMeta && (
                                <span
                                  style={{
                                    fontSize: 10,
                                    padding: "1px 6px",
                                    borderRadius: 999,
                                    background: statusMeta.bg,
                                    color: statusMeta.color,
                                  }}
                                >
                                  {statusMeta.label}
                                </span>
                              )}
                              {tp.outcome !== "pending" && (
                                <span
                                  style={{
                                    fontSize: 10,
                                    padding: "1px 6px",
                                    borderRadius: 999,
                                    background: tp.outcome === "win" ? palette.greenBg : tp.outcome === "drop" ? palette.redBg : palette.amberBg,
                                    color: tp.outcome === "win" ? palette.green : tp.outcome === "drop" ? palette.red : palette.amber,
                                  }}
                                >
                                  {tp.outcome === "win" ? "🔥 爆了" : tp.outcome === "flat" ? "😐 一般" : "❄️ 淘汰"}
                                </span>
                              )}
                              <span style={{ marginLeft: "auto", fontSize: 10.5, color: palette.muted }}>
                                {doneStages}/6 工序
                              </span>
                            </div>
                            <div style={{ fontWeight: 600, fontSize: 13, lineHeight: 1.4, marginBottom: 4 }}>
                              {tp.title}
                            </div>
                            <div style={{ fontSize: 11, color: palette.muted, display: "flex", gap: 8, flexWrap: "wrap" }}>
                              {tp.trackName && <span>{tp.trackName}</span>}
                              {tp.narrativeLabel && <span>· {tp.narrativeLabel}</span>}
                              {(tp.startedAt || tp.createdAt) && (
                                <span>· {String(tp.startedAt || tp.createdAt).slice(0, 16).replace("T", " ")}</span>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </aside>

                {/* 右栏（66%）：完整历史选题数据追溯详情 */}
                <section
                  style={{
                    flex: 1,
                    overflowY: "auto",
                    padding: 16,
                    display: "flex",
                    flexDirection: "column",
                    gap: 12,
                  }}
                >
                  {!selectedHistoryTopic ? (
                    <div style={{ padding: 40, textAlign: "center", color: palette.muted }}>
                      请从左侧选择一条历史选题查看完整追溯数据
                    </div>
                  ) : (
                    <>
                      {/* 顶部基础档案与快捷操作 */}
                      <div
                        style={{
                          padding: 14,
                          borderRadius: 10,
                          background: palette.card,
                          border: `1px solid ${palette.border}`,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                          <div>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
                              <span style={{ fontFamily: "monospace", fontSize: 12, color: palette.accent, fontWeight: 600 }}>
                                {selectedHistoryTopic.id}
                              </span>
                              <span
                                style={{
                                  fontSize: 11,
                                  padding: "2px 8px",
                                  borderRadius: 999,
                                  background: palette.chipBg,
                                  color: selectedHistoryTopic.durationTier ? palette.text : palette.muted,
                                }}
                              >
                                {selectedHistoryTopic.durationTier || "待调研定档"}
                              </span>
                              {selectedHistoryTopic.trackName && (
                                <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, background: palette.chipBg }}>
                                  {selectedHistoryTopic.trackName}
                                </span>
                              )}
                              {selectedHistoryTopic.narrativeLabel && (
                                <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, background: palette.amberBg, color: palette.amber }}>
                                  {selectedHistoryTopic.narrativeLabel}
                                </span>
                              )}
                            </div>
                            <h3 style={{ margin: "0 0 6px", fontSize: 16, lineHeight: 1.4 }}>{selectedHistoryTopic.title}</h3>
                            <div style={{ fontSize: 11.5, color: palette.muted, display: "flex", gap: 12, flexWrap: "wrap" }}>
                              {selectedHistoryTopic.createdAt && (
                                <span>立项时间：{selectedHistoryTopic.createdAt.slice(0, 19).replace("T", " ")}</span>
                              )}
                              {selectedHistoryTopic.startedAt && (
                                <span>启动制作：{selectedHistoryTopic.startedAt.slice(0, 19).replace("T", " ")}</span>
                              )}
                              {selectedHistoryTopic.conversationId && (
                                <span
                                  onClick={() => copyText(`conv:${selectedHistoryTopic.id}`, selectedHistoryTopic.conversationId || "")}
                                  style={{ cursor: "pointer", color: palette.accent }}
                                  title="点击复制完整会话 ID"
                                >
                                  会话 ID：{selectedHistoryTopic.conversationId.slice(0, 12)}…（
                                  {copiedKey === `conv:${selectedHistoryTopic.id}` ? "已复制" : "复制"}）
                                </span>
                              )}
                            </div>
                            {selectedHistoryTopic.dir && (
                              <div
                                onClick={() => copyText(`dir:${selectedHistoryTopic.id}`, selectedHistoryTopic.dir || "")}
                                style={{ marginTop: 4, fontSize: 11, color: palette.muted, fontFamily: "monospace", cursor: "pointer" }}
                                title="点击复制工程目录路径"
                              >
                                目录：{selectedHistoryTopic.dir}（{copiedKey === `dir:${selectedHistoryTopic.id}` ? "已复制" : "复制"}）
                              </div>
                            )}
                          </div>

                          <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-end" }}>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                              <button
                                className="btn"
                                disabled={busy}
                                onClick={() => void handleRecheck(selectedHistoryTopic.id)}
                                style={{ height: 28, fontSize: 12 }}
                              >
                                🛡️ 发前复核
                              </button>
                              {selectedHistoryTopic.outcome === "win" && (
                                <button
                                  className="btn"
                                  disabled={busy}
                                  onClick={() => {
                                    setViewMode("discover");
                                    void handleAdjacent(selectedHistoryTopic.id);
                                  }}
                                  style={{ height: 28, fontSize: 12, color: palette.green, borderColor: palette.borderStrong }}
                                >
                                  ⚡ 追击相邻题
                                </button>
                              )}
                            </div>
                            <div style={{ display: "flex", gap: 5 }}>
                              {(
                                [
                                  ["win", "🔥 爆了"],
                                  ["flat", "😐 一般"],
                                  ["drop", "❄️ 淘汰"],
                                ] as const
                              ).map(([val, label]) => {
                                const selected = selectedHistoryTopic.outcome === val;
                                return (
                                  <button
                                    key={val}
                                    disabled={busy}
                                    onClick={() => void handleFeedback(selectedHistoryTopic.id, val)}
                                    style={{
                                      padding: "3px 9px",
                                      borderRadius: 6,
                                      fontSize: 11.5,
                                      cursor: "pointer",
                                      border: `1px solid ${selected ? palette.borderStrong : palette.border}`,
                                      background: selected ? palette.accentSoft : "transparent",
                                      color: palette.text,
                                    }}
                                  >
                                    {label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        {/* 工序落盘进度 + QA 质检追溯 */}
                        <div style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${palette.border}`, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                          <span style={{ fontSize: 11.5, color: palette.muted, marginRight: 4 }}>工序落盘：</span>
                          {(
                            [
                              ["立项简报", selectedHistoryTopic.artifacts?.hasBrief],
                              ["论文档案", selectedHistoryTopic.artifacts?.hasDossier],
                              ["口播剧本", selectedHistoryTopic.artifacts?.hasScript],
                              ["素材覆盖表", selectedHistoryTopic.artifacts?.hasCoverage],
                              ["字幕 SRT", selectedHistoryTopic.artifacts?.hasSubtitles],
                              ["8 平台交付包", selectedHistoryTopic.artifacts?.hasDeliverPackage],
                            ] as const
                          ).map(([label, ok]) => (
                            <span
                              key={label}
                              style={{
                                fontSize: 11,
                                padding: "2px 8px",
                                borderRadius: 999,
                                background: ok ? palette.greenBg : palette.chipBg,
                                color: ok ? palette.green : palette.muted,
                              }}
                            >
                              {ok ? "✓" : "○"} {label}
                            </span>
                          ))}
                          {selectedHistoryTopic.qaSummary && (
                            <span
                              style={{
                                marginLeft: "auto",
                                fontSize: 11,
                                padding: "2px 9px",
                                borderRadius: 999,
                                background: selectedHistoryTopic.qaSummary.ok ? palette.greenBg : palette.redBg,
                                color: selectedHistoryTopic.qaSummary.ok ? palette.green : palette.red,
                              }}
                            >
                              QA {selectedHistoryTopic.qaSummary.ok ? "通过" : `阻塞 ${selectedHistoryTopic.qaSummary.blockersCount}`}
                              {selectedHistoryTopic.qaSummary.warningsCount > 0 ? ` · 预警 ${selectedHistoryTopic.qaSummary.warningsCount}` : ""}
                              {selectedHistoryTopic.qaSummary.realMotionRatio !== null
                                ? ` · 真实动态 ${(selectedHistoryTopic.qaSummary.realMotionRatio * 100).toFixed(0)}%`
                                : ""}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* 核心论点与开场钩子追溯 */}
                      {(selectedHistoryTopic.uniqueThesis || selectedHistoryTopic.viewerTakeaway || selectedHistoryTopic.openingContrast) && (
                        <div
                          style={{
                            padding: 12,
                            borderRadius: 10,
                            background: palette.card,
                            border: `1px solid ${palette.border}`,
                            display: "flex",
                            flexDirection: "column",
                            gap: 8,
                          }}
                        >
                          <strong style={{ fontSize: 12.5 }}>核心观点与开场钩子追溯</strong>
                          {selectedHistoryTopic.openingContrast && (
                            <div style={{ fontSize: 12.5, lineHeight: 1.55 }}>
                              <span style={{ color: palette.muted }}>开场反差：</span>
                              {selectedHistoryTopic.openingContrast}
                            </div>
                          )}
                          {selectedHistoryTopic.uniqueThesis && (
                            <div style={{ fontSize: 12.5, lineHeight: 1.55 }}>
                              <span style={{ color: palette.muted }}>独有观点：</span>
                              {selectedHistoryTopic.uniqueThesis}
                            </div>
                          )}
                          {selectedHistoryTopic.viewerTakeaway && (
                            <div style={{ fontSize: 12.5, lineHeight: 1.55 }}>
                              <span style={{ color: palette.muted }}>观众收获：</span>
                              {selectedHistoryTopic.viewerTakeaway}
                            </div>
                          )}
                        </div>
                      )}

                      {/* 一手证据链与原始信源追溯 */}
                      <div
                        style={{
                          padding: 12,
                          borderRadius: 10,
                          background: palette.card,
                          border: `1px solid ${palette.border}`,
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                        }}
                      >
                        <strong style={{ fontSize: 12.5 }}>
                          一手证据链与信源追溯（{selectedHistoryTopic.factClaims?.length ?? 0} 条硬数据
                          {selectedHistoryTopic.academicBackbone?.length ? ` · ${selectedHistoryTopic.academicBackbone.length} 篇论文` : ""}）
                        </strong>

                        {selectedHistoryTopic.hotTrigger && (
                          <div style={{ padding: 8, borderRadius: 8, background: palette.inputBg, border: `1px solid ${palette.border}`, fontSize: 12 }}>
                            <span style={{ color: palette.amber, fontWeight: 600 }}>72h 热点触发：</span>
                            <a href={selectedHistoryTopic.hotTrigger.url} target="_blank" rel="noreferrer" style={{ color: palette.accent }}>
                              {selectedHistoryTopic.hotTrigger.title}
                            </a>
                            <span style={{ color: palette.muted }}>
                              {" "}（{selectedHistoryTopic.hotTrigger.publisher} · {selectedHistoryTopic.hotTrigger.date}）
                            </span>
                          </div>
                        )}

                        {(selectedHistoryTopic.factClaims ?? []).length === 0 ? (
                          <div style={{ fontSize: 12, color: palette.muted }}>暂无记录的一手证据锚点（手动新建选题可在阶段 1 调研后自动补齐）</div>
                        ) : (
                          (selectedHistoryTopic.factClaims ?? []).map((fc) => (
                            <div
                              key={fc.factId}
                              style={{
                                padding: "8px 10px",
                                borderRadius: 8,
                                background: palette.inputBg,
                                border: `1px solid ${palette.border}`,
                                fontSize: 12,
                              }}
                            >
                              <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 4, flexWrap: "wrap" }}>
                                <span style={{ fontFamily: "monospace", fontWeight: 600, color: palette.accent }}>{fc.factId}</span>
                                <span style={{ fontSize: 10.5, padding: "1px 6px", borderRadius: 999, background: palette.chipBg, color: palette.muted }}>
                                  {fc.epistemicGrade}
                                </span>
                                {(fc.anchors ?? []).map((a, idx) => (
                                  <span key={idx} style={{ fontSize: 10.5, padding: "1px 6px", borderRadius: 4, background: palette.greenBg, color: palette.green }}>
                                    {a}
                                  </span>
                                ))}
                              </div>
                              <div style={{ lineHeight: 1.5, marginBottom: fc.sourceUrl ? 4 : 0 }}>{fc.claim}</div>
                              {fc.sourceUrl && (
                                <a href={fc.sourceUrl} target="_blank" rel="noreferrer" style={{ fontSize: 11, color: palette.accent, wordBreak: "break-all" }}>
                                  {fc.sourceUrl}
                                </a>
                              )}
                            </div>
                          ))
                        )}

                        {(selectedHistoryTopic.academicBackbone ?? []).length > 0 && (
                          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
                            <div style={{ fontSize: 11.5, color: palette.muted, fontWeight: 600 }}>学术论文底座</div>
                            {(selectedHistoryTopic.academicBackbone ?? []).map((p, idx) => (
                              <div key={idx} style={{ padding: "6px 10px", borderRadius: 8, background: palette.inputBg, border: `1px solid ${palette.border}`, fontSize: 11.5 }}>
                                <a href={p.url} target="_blank" rel="noreferrer" style={{ color: palette.accent, fontWeight: 600 }}>
                                  {p.title}
                                </a>
                                <span style={{ color: palette.muted }}>
                                  {" "}· {p.publisher} ({p.year}){p.citedBy ? ` · 引用 ${p.citedBy}` : ""}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* 8 平台标题追溯 */}
                      {selectedHistoryTopic.platformTitles && Object.keys(selectedHistoryTopic.platformTitles).length > 0 && (
                        <div
                          style={{
                            padding: 12,
                            borderRadius: 10,
                            background: palette.card,
                            border: `1px solid ${palette.border}`,
                          }}
                        >
                          <strong style={{ fontSize: 12.5, display: "block", marginBottom: 8 }}>8 平台标题追溯</strong>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8 }}>
                            {(state?.platforms ?? []).map((plat) => {
                              const val = selectedHistoryTopic.platformTitles?.[plat.id];
                              if (!val) return null;
                              const key = `hist:${selectedHistoryTopic.id}:${plat.id}`;
                              return (
                                <div
                                  key={plat.id}
                                  style={{
                                    padding: "8px 10px",
                                    borderRadius: 8,
                                    background: palette.inputBg,
                                    border: `1px solid ${palette.border}`,
                                  }}
                                >
                                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4, fontSize: 11 }}>
                                    <strong>{plat.name}</strong>
                                    <span style={{ marginLeft: "auto", color: palette.muted }}>
                                      {charLen(val)}/{effectiveMaxChars(plat)}
                                    </span>
                                    <button
                                      onClick={() => copyText(key, val)}
                                      style={{
                                        border: `1px solid ${palette.border}`,
                                        background: "transparent",
                                        color: palette.muted,
                                        borderRadius: 4,
                                        padding: "1px 6px",
                                        fontSize: 10,
                                        cursor: "pointer",
                                      }}
                                    >
                                      {copiedKey === key ? "已复制" : "复制"}
                                    </button>
                                  </div>
                                  <div style={{ fontSize: 12, lineHeight: 1.45 }}>{val}</div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </section>
              </div>
            ) : (
            <div style={{ flex: 1, display: "flex", minHeight: 0, overflow: "hidden" }}>
              {/* 左栏（24%）：赛道轮盘 + 历史已立项回标 */}
              <aside
                style={{
                  width: "24%",
                  minWidth: 250,
                  borderRight: `1px solid ${palette.border}`,
                  background: palette.panel,
                  display: "flex",
                  flexDirection: "column",
                  overflow: "hidden",
                }}
              >
                <div style={{ padding: "12px 12px 10px", borderBottom: `1px solid ${palette.border}` }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <strong style={{ fontSize: 12 }}>8 赛道赛马轮盘</strong>
                    <button
                      className="btn"
                      onClick={() => setActiveTrack("all")}
                      style={{
                        height: 22,
                        padding: "0 8px",
                        fontSize: 11,
                        background: activeTrack === "all" ? palette.accentSoft : "transparent",
                        borderColor: activeTrack === "all" ? palette.borderStrong : palette.border,
                      }}
                    >
                      全赛道
                    </button>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                    {(state?.tracks ?? []).map((tr) => {
                      const active = activeTrack === tr.trackId;
                      return (
                        <button
                          key={tr.trackId}
                          onClick={() => setActiveTrack(active ? "all" : tr.trackId)}
                          style={{
                            textAlign: "left",
                            padding: "6px 8px",
                            borderRadius: 8,
                            border: `1px solid ${active ? palette.borderStrong : palette.border}`,
                            background: active ? palette.accentSoft : palette.card,
                            color: palette.text,
                            cursor: "pointer",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            fontSize: 12,
                          }}
                          title={`${tr.name} · 有效权重 ${tr.effectiveWeight.toFixed(2)}`}
                        >
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {tr.shortName}
                          </span>
                          <span style={{ fontSize: 11, color: tr.isExploration ? palette.amber : palette.muted }}>
                            {tr.sharePct}%
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 下半部：目标时长架构选择（T1–T4 对齐 narrative-architectures.md）+ 实时脚本分镜铺垫 */}
                <div style={{ flex: 1, overflowY: "auto", padding: 12 }}>
                  {(() => {
                    const fallbackTiers: DurationTierSpec[] = [
                      { id: "T1", shortLabel: "T1 · 30–75s", name: "T1 · 极速爆款档", targetDuration: "30–75 秒", wordBudget: "150–360 字", evidenceDepth: "2–4 条核心一手锚点", structureName: "4 拍穿透结构" },
                      { id: "T2", shortLabel: "T2 · 75s–4m", name: "T2 · 深度拆解档", targetDuration: "75 秒–4 分钟", wordBudget: "360–1,200 字", evidenceDepth: "4–8 条论文/行业信源", structureName: "先果后因 5 幕（<110s 紧凑 4 幕）" },
                      { id: "T3", shortLabel: "T3 · 4–10m", name: "T3 · 专题调查档", targetDuration: "4–10 分钟", wordBudget: "1,200–3,000 字", evidenceDepth: "8–15 条交叉证据链", structureName: "6 幕深水区调查链" },
                      { id: "T4", shortLabel: "T4 · 10m+", name: "T4 · 纪录片长片档", targetDuration: "10 分钟以上", wordBudget: "3,000+ 字", evidenceDepth: "15+ 条全量事实台账", structureName: "零序幕直入 + 3–5 章递进 + 终章全景" },
                    ];
                    const tiers = state?.durationTiers?.length ? state.durationTiers : fallbackTiers;
                    const activeTierSpec = tiers.find((t) => t.id === durationTier);
                    const tierRec = selectedCandidate?.tierRecommendation;
                    const recommendedTierId = selectedCandidate?.recommendedDurationTier ?? tierRec?.tier;
                    const activeBeats =
                      selectedCandidate?.scriptBeatsByTier?.[durationTier] ??
                      selectedCandidate?.scriptBeats ??
                      [];
                    return (
                      <div
                        style={{
                          padding: 10,
                          borderRadius: 8,
                          background: palette.card,
                          border: `1px solid ${palette.border}`,
                          fontSize: 12,
                        }}
                      >
                        <div style={{ fontWeight: 600, marginBottom: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span>目标时长架构（T1–T4 2.0）</span>
                          {recommendedTierId && (
                            <span style={{ fontSize: 10.5, fontWeight: 500, color: palette.accent }}>
                              取证推荐：{recommendedTierId}{tierRec?.compact ? " · 紧凑4幕" : ""}
                            </span>
                          )}
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 6, marginBottom: 8 }}>
                          {tiers.map((t) => {
                            const active = durationTier === t.id;
                            const isRec = recommendedTierId === t.id;
                            return (
                              <button
                                key={t.id}
                                onClick={() => setDurationTier(t.id)}
                                style={{
                                  padding: "6px 6px",
                                  borderRadius: 6,
                                  fontSize: 11.5,
                                  fontWeight: active ? 600 : 400,
                                  cursor: "pointer",
                                  border: `1.5px solid ${active ? palette.borderStrong : palette.border}`,
                                  background: active ? palette.accentSoft : palette.inputBg,
                                  color: active ? palette.accent : palette.text,
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  gap: 4,
                                }}
                                title={`${t.name} · ${t.wordBudget} · ${t.structureName}`}
                              >
                                <span>{t.shortLabel}</span>
                                {isRec && (
                                  <span
                                    style={{
                                      fontSize: 9.5,
                                      padding: "1px 4px",
                                      borderRadius: 4,
                                      background: palette.accent,
                                      color: "#fff",
                                      fontWeight: 600,
                                    }}
                                  >
                                    推荐
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                        {tierRec?.reason && (
                          <div
                            style={{
                              fontSize: 11,
                              color: palette.text,
                              background: palette.accentSoft,
                              border: `1px solid ${palette.borderStrong}`,
                              borderRadius: 6,
                              padding: "6px 8px",
                              marginBottom: 8,
                              lineHeight: 1.5,
                            }}
                          >
                            {tierRec.reason}
                          </div>
                        )}
                        {activeTierSpec && (
                          <div style={{ fontSize: 11, color: palette.muted, marginBottom: 8, lineHeight: 1.45 }}>
                            {activeTierSpec.name}（{activeTierSpec.structureName}）· 口播 {activeTierSpec.wordBudget} · 证据深度：{activeTierSpec.evidenceDepth}
                          </div>
                        )}
                        {activeBeats.length > 0 && (
                          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                            {activeBeats.map((beat, idx) => (
                              <div
                                key={idx}
                                style={{
                                  padding: "6px 8px",
                                  borderRadius: 6,
                                  background: palette.inputBg,
                                  border: `1px solid ${palette.border}`,
                                }}
                              >
                                <div style={{ fontWeight: 600, fontSize: 11.5, marginBottom: 3 }}>{beat.act}</div>
                                <div style={{ fontSize: 11.5, color: palette.text, lineHeight: 1.45, marginBottom: 3 }}>
                                  写什么：{beat.writablePoint}
                                </div>
                                <div style={{ fontSize: 11, color: palette.muted, lineHeight: 1.4 }}>
                                  演什么：{beat.visualPlan}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </aside>

              {/* 中栏（44%）：热点词融合深挖栏 + S 级幸存候选精选卡片流 */}
              <section
                style={{
                  width: "44%",
                  borderRight: `1px solid ${palette.border}`,
                  overflowY: "auto",
                  padding: 14,
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                {/* 热点词跨源融合深挖 + 筛选胶囊 */}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    padding: 10,
                    borderRadius: 10,
                    background: palette.card,
                    border: `1px solid ${palette.border}`,
                  }}
                >
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      value={hotKeyword}
                      onChange={(e) => setHotKeyword(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleDiscoverKeyword();
                      }}
                      placeholder="输入热点词（如：猪肉涨价），自动融合 72h 热点 + 学术论文底座..."
                      style={{
                        flex: 1,
                        height: 30,
                        padding: "0 10px",
                        borderRadius: 6,
                        border: `1px solid ${palette.border}`,
                        background: palette.inputBg,
                        color: palette.text,
                        fontSize: 12,
                      }}
                    />
                    <button
                      className="btn primary"
                      disabled={busy || !hotKeyword.trim()}
                      onClick={handleDiscoverKeyword}
                      style={{ height: 30, fontSize: 12, whiteSpace: "nowrap" }}
                    >
                      热点+学术深挖
                    </button>
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11 }}>
                    <span style={{ color: palette.muted }}>筛选：</span>
                    {(
                      [
                        ["all", "全部候选"],
                        ["fused", "🔥 热点+学术融合"],
                        ["timely", "72h 时效"],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        onClick={() => setFusionFilter(mode)}
                        style={{
                          padding: "2px 8px",
                          borderRadius: 999,
                          fontSize: 11,
                          cursor: "pointer",
                          border: `1px solid ${fusionFilter === mode ? palette.borderStrong : palette.border}`,
                          background: fusionFilter === mode ? palette.accentSoft : "transparent",
                          color: palette.text,
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredCandidates.length === 0 ? (
                  <div
                    style={{
                      margin: "auto",
                      textAlign: "center",
                      maxWidth: 340,
                      color: palette.muted,
                      lineHeight: 1.7,
                    }}
                  >
                    <p style={{ marginBottom: 12 }}>
                      当前候选池为空。点击右上角「刷新找选题」启动全赛道并发嗅探与六关两锁验真，或直接在顶部输入标题手动新建。
                    </p>
                    <button className="btn primary" disabled={busy} onClick={() => void handleDiscover()}>
                      立即刷新找选题
                    </button>
                  </div>
                ) : (
                  filteredCandidates.map((cand) => {
                    const isSelected = selectedCandidate?.id === cand.id;
                    const anchors = cand.factClaims
                      .flatMap((f) => (f.anchors || []).slice(0, 2).map((a) => ({ label: a, url: f.sourceUrl })))
                      .slice(0, 3);

                    return (
                      <article
                        key={cand.id}
                        onClick={() => setSelectedId(cand.id)}
                        style={{
                          padding: 12,
                          borderRadius: 10,
                          background: isSelected ? palette.cardActive : palette.card,
                          border: `1px solid ${isSelected ? palette.borderStrong : palette.border}`,
                          cursor: "pointer",
                        }}
                      >
                        {/* 标签行 */}
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                          <span
                            style={{
                              fontSize: 11,
                              padding: "2px 7px",
                              borderRadius: 999,
                              background: palette.accentSoft,
                              color: palette.text,
                            }}
                          >
                            {cand.trackName}
                          </span>
                          <span
                            style={{
                              fontSize: 11,
                              padding: "2px 7px",
                              borderRadius: 999,
                              background: palette.chipBg,
                              color: palette.text,
                            }}
                          >
                            {cand.narrativeLabel}
                          </span>
                          {cand.isHotAcademicFused && (
                            <span
                              style={{
                                fontSize: 11,
                                padding: "2px 7px",
                                borderRadius: 999,
                                background: palette.greenBg,
                                color: palette.green,
                              }}
                            >
                              🔥 热点+学术融合
                            </span>
                          )}
                          {cand.isAdjacentSpinOff && (
                            <span
                              style={{
                                fontSize: 11,
                                padding: "2px 7px",
                                borderRadius: 999,
                                background: palette.greenBg,
                                color: palette.green,
                              }}
                            >
                              ⚡ 爆款追击
                            </span>
                          )}
                          {cand.narrativeLocked && (
                            <span
                              style={{
                                fontSize: 11,
                                padding: "2px 7px",
                                borderRadius: 999,
                                background: palette.amberBg,
                                color: palette.amber,
                              }}
                              title={cand.narrativeLockHint}
                            >
                              连续防重降权
                            </span>
                          )}
                          <span style={{ fontSize: 11, color: palette.muted, marginLeft: "auto" }}>
                            {cand.timelinessMode === "timely" ? "72h 时效" : "常青重讲"}
                          </span>
                        </div>

                        <div style={{ fontSize: 11, color: palette.muted, marginBottom: 6 }}>
                          {cand.freshnessAnchor72h}
                        </div>

                        {/* 5 秒具象反差首句 */}
                        <div style={{ fontWeight: 600, fontSize: 13.5, lineHeight: 1.5, marginBottom: 6 }}>
                          {cand.openingContrast}
                        </div>

                        {/* 独有观点（热点 × 学术融合论断） */}
                        {cand.uniqueThesis && (
                          <div
                            style={{
                              fontSize: 12,
                              lineHeight: 1.5,
                              marginBottom: 6,
                              padding: "6px 8px",
                              borderRadius: 6,
                              background: palette.accentSoft,
                              color: palette.text,
                            }}
                          >
                            <strong>独有观点：</strong>
                            {cand.uniqueThesis}
                          </div>
                        )}

                        {/* 一句话观众收获 */}
                        <div style={{ fontSize: 12, color: palette.muted, lineHeight: 1.45, marginBottom: 8 }}>
                          观众收获：{cand.viewerTakeaway}
                        </div>

                        {/* 双层证据锚点：72h 热点 + 学术底座 + 实锤数字 */}
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
                          {cand.hotTrigger?.url && (
                            <a
                              href={cand.hotTrigger.url}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              style={{
                                fontSize: 11,
                                padding: "2px 8px",
                                borderRadius: 6,
                                background: palette.amberBg,
                                color: palette.amber,
                                textDecoration: "none",
                              }}
                              title={`72h 热点来源：${cand.hotTrigger.title}`}
                            >
                              📰 72h热点 ↗
                            </a>
                          )}
                          {(cand.academicBackbone ?? []).slice(0, 2).map((acad, idx) => (
                            <a
                              key={`${acad.url}-${idx}`}
                              href={acad.url}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              style={{
                                fontSize: 11,
                                padding: "2px 8px",
                                borderRadius: 6,
                                background: palette.accentSoft,
                                color: palette.text,
                                textDecoration: "none",
                              }}
                              title={`学术底座：${acad.title}`}
                            >
                              🎓 学术({acad.year || acad.publisher}) ↗
                            </a>
                          ))}
                          {anchors.map((anc, i) => (
                            <a
                              key={`${anc.label}-${i}`}
                              href={anc.url}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              style={{
                                fontSize: 11,
                                padding: "2px 8px",
                                borderRadius: 6,
                                background: palette.greenBg,
                                color: palette.green,
                                textDecoration: "none",
                              }}
                              title={`点击核查一手原文：${anc.url}`}
                            >
                              实锤 {anc.label} ↗
                            </a>
                          ))}
                        </div>

                        {/* 底部仅两颗主操作按钮 */}
                        <div style={{ display: "flex", gap: 8 }}>
                          <button
                            className="btn primary"
                            disabled={busy}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handlePromote(cand);
                            }}
                            style={{ height: 28, fontSize: 12 }}
                          >
                            一键立项
                          </button>
                          <button
                            className="btn"
                            disabled={busy}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDismiss(cand.id);
                            }}
                            style={{ height: 28, fontSize: 12 }}
                          >
                            略过
                          </button>
                        </div>
                      </article>
                    );
                  })
                )}
              </section>

              {/* 右栏（32%）：8 平台限字标题预览（与封面工作台对齐） + 视觉/风控速览 */}
              <aside
                style={{
                  width: "32%",
                  minWidth: 300,
                  background: palette.panel,
                  overflowY: "auto",
                  padding: 14,
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                {!selectedCandidate ? (
                  <div style={{ color: palette.muted, marginTop: 40, textAlign: "center" }}>
                    在中间选择一条候选卡，预览 8 平台限字标题与预绑动效卡。
                  </div>
                ) : (
                  <>
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                        <strong style={{ fontSize: 13 }}>选择立项标题（AI 按 8 平台规则生成）</strong>
                        <span style={{ fontSize: 11, color: palette.muted }}>点击整张卡片即选定</span>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        {(state?.platforms ?? []).map((plat) => {
                          const currentVal = selectedCandidate.platformTitles?.[plat.id] ?? "";
                          const len = charLen(currentVal);
                          const limit = effectiveMaxChars(plat);
                          const over = len > limit;
                          const isPrimary = preferredPlatform === plat.id;

                          return (
                            <div
                              key={plat.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => setPreferredPlatform(plat.id)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  setPreferredPlatform(plat.id);
                                }
                              }}
                              style={{
                                padding: "8px 10px",
                                borderRadius: 8,
                                background: isPrimary ? palette.cardActive : palette.card,
                                border: `1.5px solid ${isPrimary ? palette.borderStrong : palette.border}`,
                                cursor: "pointer",
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 6,
                                  marginBottom: 4,
                                  fontSize: 11,
                                }}
                              >
                                <span
                                  style={{
                                    color: isPrimary ? palette.accent : palette.text,
                                    fontWeight: 600,
                                  }}
                                >
                                  {isPrimary ? "✓ " : ""}
                                  {plat.name}
                                </span>
                                {isPrimary && (
                                  <span
                                    style={{
                                      padding: "1px 6px",
                                      borderRadius: 999,
                                      background: palette.accentSoft,
                                      color: palette.accent,
                                      fontSize: 10,
                                      fontWeight: 600,
                                    }}
                                  >
                                    立项主标题
                                  </span>
                                )}
                                {plat.debrand && selectedCandidate.xiaohongshuBrandProtected && (
                                  <span
                                    style={{
                                      padding: "1px 6px",
                                      borderRadius: 999,
                                      background: palette.greenBg,
                                      color: palette.green,
                                      fontSize: 10,
                                    }}
                                  >
                                    已去品牌保护
                                  </span>
                                )}
                                <span
                                  style={{
                                    marginLeft: "auto",
                                    color: over ? palette.red : palette.green,
                                    fontVariantNumeric: "tabular-nums",
                                  }}
                                >
                                  {len}/{limit}
                                </span>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    copyText(`${selectedCandidate.id}:${plat.id}`, currentVal);
                                  }}
                                  style={{
                                    border: `1px solid ${palette.border}`,
                                    background: "transparent",
                                    color: palette.muted,
                                    borderRadius: 4,
                                    padding: "1px 6px",
                                    fontSize: 10,
                                    cursor: "pointer",
                                  }}
                                >
                                  {copiedKey === `${selectedCandidate.id}:${plat.id}` ? "已复制" : "复制"}
                                </button>
                              </div>
                              <div
                                style={{
                                  fontSize: 12.5,
                                  lineHeight: 1.45,
                                  color: palette.text,
                                  fontWeight: isPrimary ? 600 : 400,
                                }}
                              >
                                {currentVal}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* 底部紧凑视觉与风控速览 */}
                    <div
                      style={{
                        padding: 10,
                        borderRadius: 8,
                        background: palette.card,
                        border: `1px solid ${palette.border}`,
                        fontSize: 12,
                      }}
                    >
                      <div style={{ fontWeight: 600, marginBottom: 6 }}>预绑动效卡与一手素材提示</div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                        {(selectedCandidate.visualRecipe?.recommendedCards ?? []).map((card) => (
                          <span
                            key={card}
                            style={{
                              fontSize: 11,
                              padding: "2px 7px",
                              borderRadius: 6,
                              background: palette.chipBg,
                              color: palette.text,
                              fontFamily: "monospace",
                            }}
                          >
                            {card}
                          </span>
                        ))}
                      </div>
                      <ul style={{ margin: 0, paddingLeft: 16, color: palette.muted, lineHeight: 1.5 }}>
                        {(selectedCandidate.visualRecipe?.primaryEvidenceAssets ?? []).map((asset, i) => (
                          <li key={i}>{asset}</li>
                        ))}
                      </ul>
                      {selectedCandidate.missingEvidenceNote && (
                        <div style={{ marginTop: 8, fontSize: 11, color: palette.amber }}>
                          风控缩圈：{selectedCandidate.missingEvidenceNote}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </aside>
            </div>
            )}
          </div>

          {/* 发前 5 分钟复核结果弹窗 */}
          {recheckModal && (
            <div
              style={{
                position: "fixed",
                inset: 0,
                zIndex: 1010,
                background: "rgba(0,0,0,0.6)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: 16,
              }}
              onClick={() => setRecheckModal(null)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: 520,
                  maxWidth: "92vw",
                  borderRadius: 12,
                  padding: 16,
                  background: palette.panel,
                  color: palette.text,
                  border: `1px solid ${palette.border}`,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
                  <strong>🛡️ 发前 5 分钟回应复核 · {recheckModal.topicId}</strong>
                  <button className="btn" onClick={() => setRecheckModal(null)}>
                    关闭
                  </button>
                </div>
                <p style={{ fontSize: 12.5, lineHeight: 1.6, marginBottom: 10 }}>{recheckModal.summary}</p>
                {recheckModal.updates.length > 0 && (
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, lineHeight: 1.6 }}>
                    {recheckModal.updates.map((u, i) => (
                      <li key={i}>
                        <a href={u.url} target="_blank" rel="noreferrer" style={{ color: palette.accent }}>
                          [{u.date}] {u.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
};
