import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * 深度调查模式（Investigation Profile）与三级子分镜架构单一事实源契约与纯函数校验器
 *
 * 供以下上下游共同复用（禁止重复维护正则或阈值）：
 *  - tools/shared/script-lint-rules.json（跨 Python / Node.js 共享口播词法与时长阈值 SSOT）
 *  - tools/conflict-lens/src/downstream.ts（选题立项 Scene IR 口播初稿清洗与门禁对齐）
 *  - tools/doubao-tts/tts_doubao_engine.py（阶段 1 配音前置 0 费用拦截与实测 28s 门禁）
 *  - tools/narration/prepare.mjs（阶段 1/5 衔接 28s 硬门禁）
 *  - tools/qa/pre-deliver-qa.mjs（归档前脚本黑名单、子分镜时长护栏、素材覆盖率、纯阅读时长、克制音效校验）
 */

const SCRIPT_LINT_SSOT = JSON.parse(
  readFileSync(new URL('./script-lint-rules.json', import.meta.url), 'utf8'),
);

export const VALID_PROFILES = /** @type {const} */ (['investigation']);

export const SHOT_MIX_CONTRACT = Object.freeze({
  minEvidenceVideoRatio: Number(SCRIPT_LINT_SSOT.shotMixContract?.minEvidenceVideoRatio ?? 0.55),
  maxMotionTemplateRatio: Number(SCRIPT_LINT_SSOT.shotMixContract?.maxMotionTemplateRatio ?? 0.25),
  maxMechanismCanvasRatio: Number(SCRIPT_LINT_SSOT.shotMixContract?.maxMechanismCanvasRatio ?? 0.10),
  maxConsecutiveMotionTemplates: Number(SCRIPT_LINT_SSOT.shotMixContract?.maxConsecutiveMotionTemplates ?? 1),
  maxConsecutiveNonVideoShots: Number(SCRIPT_LINT_SSOT.shotMixContract?.maxConsecutiveNonVideoShots ?? 2),
  evidenceVideoMaxSec: Number(SCRIPT_LINT_SSOT.shotMixContract?.evidenceVideoMaxSec ?? 14.0),
  requireRealFootageForNewTopics: Boolean(SCRIPT_LINT_SSOT.shotMixContract?.requireRealFootageForNewTopics ?? true),
  preGateTopicIds: Object.freeze(
    Array.isArray(SCRIPT_LINT_SSOT.shotMixContract?.preGateTopicIds)
      ? [...SCRIPT_LINT_SSOT.shotMixContract.preGateTopicIds]
      : [],
  ),
});

export function isPreShotMixGateExempt(topicId = '') {
  const id = String(topicId || '').trim();
  if (!id) return false;
  return SHOT_MIX_CONTRACT.preGateTopicIds.includes(id);
}

/**
 * 四类视觉子分镜职责边界与时长硬护栏（100% 兼容 READING_BUDGET_RULES）
 */
export const SUB_SHOT_ROLE_RULES = {
  evidence_video: {
    label: '证据视频子镜',
    minSec: 3.5,
    bufferMinSec: 3.0,
    maxSec: SHOT_MIX_CONTRACT.evidenceVideoMaxSec,
    openingMinSec: 1.5,
    openingMaxSec: 2.5,
    isVideo: true,
  },
  bridge_data: {
    label: '过桥拆数据子镜',
    minSec: 5.5,
    bufferMinSec: 5.0,
    maxSec: 14.0,
    isVideo: true,
  },
  evidence_doc: {
    label: '静态原件子镜',
    minSec: 8.0,
    maxSec: 16.0,
    minGapBetweenDocsSec: 25.0,
    isVideo: false,
  },
  mechanism_canvas: {
    label: '机制画布子镜',
    minSec: 6.0,
    bufferMinSec: 5.5,
    maxSec: 14.0,
    isVideo: false,
  },
};

export const STOCK_BROLL_DOMAIN_RE = /(?:pixabay\.com|pexels\.com|mixkit\.co)/i;

/**
 * 母分镜拆分数量铁律（<= 28s 硬上限内按实际证据自由切分 1–3 镜，不强拆凑模板）：
 * - < 9s：不拆子分镜（保持单镜 1 个；S01 开场快切钩子特例允许 2 子镜）
 * - 9s..17s：1–2 个子分镜（上限 <= 2，可一镜到底展示高质量证据视频）
 * - 18s..28s：1–3 个子分镜（上限严格 <= 3，T1 <= 2，严禁为凑子镜数量硬塞动效模板）
 * - > 28s：必须在写 script.json 时拆成两个母分镜
 */
export const PARENT_SHOT_MAX_DURATION_SEC = Number(SCRIPT_LINT_SSOT.parentShotMaxDurationSec ?? 28.0);
export const PARENT_SHOT_DURATION_TOLERANCE_SEC = Number(SCRIPT_LINT_SSOT.parentShotDurationToleranceSec ?? 0.05);
export const PARENT_SHOT_MAX_NET_CHARS = Number(SCRIPT_LINT_SSOT.parentShotMaxNetChars ?? 148);
export const CAPTION_MAX_VISUAL_CHARS = Number(SCRIPT_LINT_SSOT.maxClauseVisualChars ?? 22);
export const CAPTION_ASCII_WEIGHT = Number(SCRIPT_LINT_SSOT.asciiVisualWeight ?? 0.55);

export const DEFAULT_CONTRACT_LOCK = Object.freeze({
  defaultVoiceId: String(
    SCRIPT_LINT_SSOT.defaultContractLock?.defaultVoiceId || 'multi_male_youyoujunzi_v3_uranus_bigtts',
  ),
  defaultSpeedPct: Number(
    SCRIPT_LINT_SSOT.defaultContractLock?.defaultSpeedPct ?? SCRIPT_LINT_SSOT.ttsPacing?.defaultSpeedPct ?? 5,
  ),
  defaultThemeId: String(SCRIPT_LINT_SSOT.defaultContractLock?.defaultThemeId || 'light-ui'),
  defaultFps: Number(SCRIPT_LINT_SSOT.defaultContractLock?.defaultFps ?? 30),
  defaultOutroHoldSec: Number(SCRIPT_LINT_SSOT.defaultContractLock?.defaultOutroHoldSec ?? 2.0),
  legacyExemptTopicIds: Object.freeze(
    Array.isArray(SCRIPT_LINT_SSOT.defaultContractLock?.legacyExemptTopicIds)
      ? [...SCRIPT_LINT_SSOT.defaultContractLock.legacyExemptTopicIds]
      : [],
  ),
});

export function isLegacyContractExempt(topicId = '') {
  const id = String(topicId || '').trim();
  if (!id) return false;
  return DEFAULT_CONTRACT_LOCK.legacyExemptTopicIds.includes(id);
}

/**
 * 估算单条字幕的等效中文字符宽度（CJK/全角计 1，ASCII/Latin-1 计 0.55，向上取整）
 */
export function measureCaptionVisualChars(text) {
  let units = 0;
  for (const ch of String(text || '').trim()) {
    units += /[\u0000-\u00ff]/.test(ch) ? CAPTION_ASCII_WEIGHT : 1;
  }
  return Math.ceil(units - 1e-9);
}

/**
 * 判定当前选题应激活的制作模式：
 * 本仓库已彻底单轨化，T1–T4 全档位统一激活 investigation 深度调查与科普口播硬门禁。
 */
export function resolveProjectProfile() {
  return 'investigation';
}

/**
 * 前 30 秒 6 条句式黑名单（单一事实源，加载自 script-lint-rules.json）
 */
export const OPENING_BLACKLIST_RULES = SCRIPT_LINT_SSOT.openingBlacklist.map((r) => ({
  id: r.id,
  label: r.label,
  pattern: new RegExp(r.pattern),
}));

export const OPENING_BLACKLIST_PATTERNS = OPENING_BLACKLIST_RULES.map((r) => r.pattern);

export function checkOpeningBlacklist(text) {
  const clean = String(text || '').trim();
  const hits = [];
  for (const rule of OPENING_BLACKLIST_RULES) {
    const m = clean.match(rule.pattern);
    if (m) {
      hits.push({
        id: rule.id,
        label: rule.label,
        match: m[0],
        source: rule.pattern.source,
      });
    }
  }
  return { ok: hits.length === 0, hits };
}

export const VIDEO_SOURCE_PRIORITY = /** @type {const} */ (['real_footage', 'ai_video', 'stock_broll']);

/** 严格界定：只有真实实拍/查证动态影像计入案件真实动态占比 */
export const REAL_MOTION_VISUAL_TYPES = new Set(['real_footage']);

/** 可作为开场抓眼球镜头及模板之间转场过渡的三源真实视频类型 */
export const VIDEO_TRANSITION_TYPES = new Set(['real_footage', 'stock_broll', 'pexels_bridge', 'ai_video']);

/** 明确不计入案件真实动态的视觉类型 */
export const NON_REAL_MOTION_VISUAL_TYPES = new Set([
  'stock_broll',
  'pexels_bridge',
  'ai_video',
  'screenshot_pan',
  'ai_still',
  'ai_concept',
  'particles',
  'mg',
  'template',
  'image_to_mp4',
  'cutout',
  'evidence_doc',
  'mechanism_canvas',
]);

export const MAX_CONSECUTIVE_TEMPLATE_SHOTS = SHOT_MIX_CONTRACT.maxConsecutiveNonVideoShots;
export const MAX_CONSECUTIVE_MOTION_TEMPLATE_SHOTS = SHOT_MIX_CONTRACT.maxConsecutiveMotionTemplates;

export const AI_CONCEPT_DISCLAIMER_KEYWORD = 'AI 概念示意，非涉事实物';

/** T1–T4 2.0 档位专属子分镜编排约束策略 */
export const TIER_SUBSHOT_POLICIES = Object.freeze({
  T1: {
    maxSubsPerParent: 2,
    maxEvidenceDocs: 1,
    recommendedParentRange: [4, 6],
    recommendedSubShotRange: [6, 10],
    requireChapters: false,
  },
  T2: {
    maxSubsPerParent: 3,
    maxEvidenceDocs: Infinity,
    recommendedParentRange: [7, 12],
    recommendedSubShotRange: [14, 24],
    requireChapters: false,
  },
  T3: {
    maxSubsPerParent: 3,
    maxEvidenceDocs: Infinity,
    recommendedParentRange: [14, 22],
    recommendedSubShotRange: [30, 50],
    requireChapters: false,
  },
  T4: {
    maxSubsPerParent: 3,
    maxEvidenceDocs: Infinity,
    recommendedParentRange: [25, 40],
    recommendedSubShotRange: [60, 90],
    requireChapters: true,
    chapterCountRange: [3, 5],
  },
});

/**
 * 统一解析分镜台账条目的母分镜归属 ID：
 * 优先读取显式 `parentShotId` / `parentId`；若均未填且 `id` 呈子分镜命名（如 `S04-A` / `S04_B`），自动提取母镜前缀 `S04`。
 */
export function resolveSegmentParentId(seg) {
  const explicit = String(seg?.parentShotId || seg?.parentId || '').trim();
  if (explicit) return explicit;
  const sid = String(seg?.id || '').trim();
  const m = sid.match(/^(S\d{2,})[-_][A-Z0-9]+$/i);
  return m ? m[1].toUpperCase() : '';
}

function isOpeningShot(seg, index) {
  const id = String(seg?.id || '').toUpperCase();
  return (
    index === 0 ||
    id === 'S01' ||
    id === 'S01-A' ||
    id === 'S01_A' ||
    seg?.role === 'action_hook'
  );
}

/**
 * 校验某个子分镜的 shotRole 时长护栏与视觉角色边界
 */
export function validateSubShotRole(seg, index = 0) {
  const blockers = [];
  const warnings = [];
  const rawRole = seg?.shotRole;
  if (rawRole === undefined || rawRole === null || rawRole === '') {
    return { ok: true, blockers, warnings };
  }
  const shotRole = String(rawRole).trim();
  const segId = String(seg?.id || `S${String(index + 1).padStart(2, '0')}`);
  const rule = SUB_SHOT_ROLE_RULES[shotRole];
  if (!rule) {
    blockers.push(`${segId}：未知的子分镜角色 shotRole="${shotRole}"（仅允许 ${Object.keys(SUB_SHOT_ROLE_RULES).join(' / ')}）`);
    return { ok: false, blockers, warnings };
  }

  const dur = Number(seg?.durationSec ?? 0);
  const visualType = String(seg?.visualType || '').trim();
  const opening = isOpeningShot(seg, index);

  if (shotRole === 'evidence_video') {
    const minSec = opening ? rule.openingMinSec : rule.minSec;
    const hardMinSec = opening ? rule.openingMinSec : (rule.bufferMinSec ?? rule.minSec);
    const maxSec = opening ? rule.openingMaxSec : rule.maxSec;
    if (dur < hardMinSec - 1e-6) {
      blockers.push(`${segId}（${rule.label}）：时长 ${dur.toFixed(1)}s 低于护栏下限 ${hardMinSec}s（防走马灯鬼畜闪切）`);
    } else if (dur < minSec - 1e-6) {
      warnings.push(`${segId}（${rule.label}）：时长 ${dur.toFixed(1)}s 落在气口吸附缓冲带 [${hardMinSec}s, ${minSec}s)，可保留自然气口`);
    } else if (dur > maxSec + 1e-6) {
      blockers.push(`${segId}（${rule.label}）：时长 ${dur.toFixed(1)}s 超过护栏上限 ${maxSec}s（请按气口切分多角度证据视频或穿插原件）`);
    }
    const isCaseEvidence = seg?.isEvidence !== false;
    const srcUrl = String(seg?.sourceUrl || '').trim();
    if (isCaseEvidence && (visualType === 'stock_broll' || visualType === 'pexels_bridge' || STOCK_BROLL_DOMAIN_RE.test(srcUrl))) {
      blockers.push(`${segId}（${rule.label}）：涉案证据镜头严禁使用免费素材库（${visualType || srcUrl}）冒充案件证据视频（非涉案科普换气实拍请显式标 isEvidence: false）`);
    }
    if (!VIDEO_TRANSITION_TYPES.has(visualType) && visualType) {
      blockers.push(`${segId}（${rule.label}）：visualType 必须为真实视频类型（当前为 "${visualType}"）`);
    }
  } else if (shotRole === 'bridge_data') {
    // 收尾减法空镜（role === 'outro'）或标准 bridge_data：5.5s..14.0s（气口缓冲带 5.0s..5.5s）
    const hardMinSec = rule.bufferMinSec ?? rule.minSec;
    if (dur < hardMinSec - 1e-6) {
      blockers.push(`${segId}（${rule.label}）：时长 ${dur.toFixed(1)}s 低于护栏下限 ${hardMinSec}s（须守住短句纯阅读 >= 4.0s）`);
    } else if (dur < rule.minSec - 1e-6) {
      warnings.push(`${segId}（${rule.label}）：时长 ${dur.toFixed(1)}s 落在气口吸附缓冲带 [${hardMinSec}s, ${rule.minSec}s)`);
    } else if (dur > rule.maxSec + 1e-6) {
      blockers.push(`${segId}（${rule.label}）：时长 ${dur.toFixed(1)}s 超过护栏上限 ${rule.maxSec}s`);
    }
    if (seg?.isEvidence === true) {
      blockers.push(`${segId}（${rule.label}）：严禁拿有人物讲话/密集字幕的新闻证据原片（isEvidence: true）当过桥数据背景垫片`);
    }
  } else if (shotRole === 'evidence_doc') {
    if (dur < rule.minSec - 1e-6) {
      blockers.push(`${segId}（${rule.label}）：时长 ${dur.toFixed(1)}s 低于硬门槛 ${rule.minSec}s（入场划线 <= 2.5s + 纯阅读 >= 5.0s）`);
    }
  } else if (shotRole === 'mechanism_canvas') {
    const hardMinSec = rule.bufferMinSec ?? rule.minSec;
    if (dur < hardMinSec - 1e-6) {
      blockers.push(`${segId}（${rule.label}）：时长 ${dur.toFixed(1)}s 低于护栏下限 ${hardMinSec}s`);
    } else if (dur < rule.minSec - 1e-6) {
      warnings.push(`${segId}（${rule.label}）：时长 ${dur.toFixed(1)}s 落在气口吸附缓冲带 [${hardMinSec}s, ${rule.minSec}s)`);
    } else if (dur > rule.maxSec + 1e-6) {
      blockers.push(`${segId}（${rule.label}）：时长 ${dur.toFixed(1)}s 超过护栏上限 ${rule.maxSec}s`);
    }
  }

  return { ok: blockers.length === 0, blockers, warnings };
}

/**
 * 校验逐段素材覆盖表（素材/asset-coverage.json，兼容母分镜粒度与三级子分镜粒度）
 */
export function validateAssetCoverage(
  coverage,
  { profile = 'investigation', durationTier = '', topicId = '', minRealMotionRatio = 0.5 } = {},
) {
  const blockers = [];
  const warnings = [];
  const segments = Array.isArray(coverage?.segments) ? coverage.segments : [];

  if (segments.length === 0) {
    blockers.push('asset-coverage.json 缺少非空 segments 列表');
    return {
      ok: false,
      realMotionSec: 0,
      totalDurationSec: 0,
      realMotionRatio: 0,
      evidenceVideoSec: 0,
      evidenceVideoRatio: 0,
      motionTemplateSec: 0,
      motionTemplateRatio: 0,
      mechanismCanvasSec: 0,
      mechanismCanvasRatio: 0,
      segmentCount: 0,
      gaps: [],
      blockers,
      warnings,
    };
  }

  const resolvedTopicId = String(topicId || coverage?.topicId || '').trim();
  const exemptShotMix = isPreShotMixGateExempt(resolvedTopicId);
  const hasExplicitShotRoles = segments.some((s) => Boolean(String(s?.shotRole || '').trim()));

  let totalDurationSec = Number(coverage?.totalDurationSec || 0);
  if (!Number.isFinite(totalDurationSec) || totalDurationSec <= 0) {
    totalDurationSec = segments.reduce((sum, s) => sum + Math.max(0, Number(s?.durationSec || 0)), 0);
  }

  const seenRealAssets = new Set();
  let realMotionSec = 0;
  let evidenceVideoSec = 0;
  let motionTemplateSec = 0;
  let mechanismCanvasSec = 0;
  let realFootageCount = 0;
  let fallbackVideoCount = 0;
  const gaps = [];
  let consecutiveTemplates = [];
  let consecutiveMotionTemplates = [];
  let timelineCursorSec = 0;
  let lastEvidenceDoc = null; // { id, endSec }
  const parentGroups = new Map(); // parentShotId -> { totalSec, subIds: string[] }

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i] || {};
    const segId = String(seg.id || `S${String(i + 1).padStart(2, '0')}`);
    const visualType = String(seg.visualType || '').trim();
    const shotRole = seg.shotRole ? String(seg.shotRole).trim() : '';
    const dur = Math.max(0, Number(seg.durationSec || 0));
    const segStartSec = timelineCursorSec;
    const segEndSec = timelineCursorSec + dur;
    timelineCursorSec = segEndSec;

    const isEvidence = Boolean(seg.isEvidence) || seg.role === 'evidence' || shotRole === 'evidence_video';

    if (!visualType) {
      blockers.push(`${segId}：缺少必填字段 visualType`);
      continue;
    }

    // 子分镜角色时长护栏与边界校验（仅对显式子分镜命名且漏填 shotRole 的条目输出 warning，保持未拆母镜与历史台账 100% 兼容）
    if (shotRole) {
      const roleRes = validateSubShotRole(seg, i);
      blockers.push(...roleRes.blockers);
      warnings.push(...roleRes.warnings);
    } else if (/^S\d{2,}[-_][A-Z0-9]+$/i.test(segId)) {
      warnings.push(
        `${segId}：呈子分镜命名但未声明 shotRole（建议补填 evidence_video / bridge_data / evidence_doc / mechanism_canvas）`,
      );
    }

    // 相邻两张静态原件（evidence_doc）硬间隔 >= 25s 校验
    if (shotRole === 'evidence_doc' || (visualType === 'evidence_doc' && shotRole !== '')) {
      if (lastEvidenceDoc !== null) {
        const gapSec = segStartSec - lastEvidenceDoc.endSec;
        if (gapSec < SUB_SHOT_ROLE_RULES.evidence_doc.minGapBetweenDocsSec - 1e-6) {
          blockers.push(
            `相邻两张静态原件子镜（${lastEvidenceDoc.id} → ${segId}）间隔仅 ${gapSec.toFixed(1)}s，低于硬门槛 25s（严禁原件截图扎堆）`,
          );
        }
      }
      lastEvidenceDoc = { id: segId, endSec: segEndSec };
    }

    // 统计母分镜拆分数量铁律（兼容 parentShotId / parentId 与 S04-A 子镜命名）
    const resolvedParentId = resolveSegmentParentId(seg);
    if (resolvedParentId) {
      const prev = parentGroups.get(resolvedParentId) || { totalSec: 0, subIds: [] };
      prev.totalSec += dur;
      prev.subIds.push(segId);
      parentGroups.set(resolvedParentId, prev);
    }

    // 制度 1：开场首镜必须使用抓眼球的真实视频，且严禁图转 MP4
    if (i === 0) {
      if (seg.fromImage || seg.isImageToMp4) {
        blockers.push(`${segId}：开场首镜严禁使用图片转 MP4（fromImage/isImageToMp4）`);
      } else if (!VIDEO_TRANSITION_TYPES.has(visualType)) {
        blockers.push(`${segId}：开场画面必须使用真实视频抓眼球（首选 real_footage → 次选 ai_video → 备选 stock_broll），严禁纯模板开场`);
      }
    }

    // 制度 2A：动效模板（bridge_data / mechanism_canvas）严禁连续出现，并统计证据视频与动效模板时长配比
    const isMotionTemplate =
      shotRole === 'bridge_data' ||
      shotRole === 'mechanism_canvas' ||
      (!shotRole &&
        (visualType === 'mg' ||
          visualType === 'template' ||
          visualType === 'mechanism_canvas' ||
          visualType === 'particles'));
    const isMechanismCanvas =
      shotRole === 'mechanism_canvas' ||
      (!shotRole &&
        (visualType === 'mg' ||
          visualType === 'template' ||
          visualType === 'mechanism_canvas' ||
          visualType === 'particles'));
    const isPureEvidenceVideo = hasExplicitShotRoles
      ? shotRole === 'evidence_video' && !seg.fromImage && !seg.isImageToMp4
      : VIDEO_TRANSITION_TYPES.has(visualType) &&
        !seg.fromImage &&
        !seg.isImageToMp4 &&
        seg.role !== 'bridge';

    if (isMotionTemplate) {
      motionTemplateSec += dur;
      consecutiveMotionTemplates.push(segId);
      if (!exemptShotMix && consecutiveMotionTemplates.length > MAX_CONSECUTIVE_MOTION_TEMPLATE_SHOTS) {
        blockers.push(
          `动效模板严禁连续出现（命中：${consecutiveMotionTemplates.join(' → ')}），任意两个动效模板（bridge_data / mechanism_canvas）之间必须穿插纯净证据视频（evidence_video）或一手原件（evidence_doc）`,
        );
      }
    } else {
      consecutiveMotionTemplates = [];
    }
    if (isMechanismCanvas) {
      mechanismCanvasSec += dur;
    }
    if (isPureEvidenceVideo) {
      evidenceVideoSec += dur;
    }

    // 制度 2B：无视频画布/静态原件/模板子镜最多连续 2 个，第 3 个必须切回视频类子镜换气
    const isVideoCarrier =
      VIDEO_TRANSITION_TYPES.has(visualType) &&
      !seg.fromImage &&
      !seg.isImageToMp4 &&
      shotRole !== 'mechanism_canvas' &&
      shotRole !== 'evidence_doc';

    if (isVideoCarrier) {
      consecutiveTemplates = [];
    } else {
      consecutiveTemplates.push(segId);
      if (consecutiveTemplates.length > MAX_CONSECUTIVE_TEMPLATE_SHOTS) {
        blockers.push(
          `模板/无视频画布镜头严禁连续 3 个挨着用（命中：${consecutiveTemplates.join(' → ')}），第 3 个必须切回纯净证据视频（evidence_video）换气`,
        );
      }
    }

    // 制度 3：真实视频与替代视频必须留痕
    const hasProvenance = Boolean(
      String(seg.sourceUrl || '').trim() ||
      String(seg.sourceNote || '').trim() ||
      String(seg.provenance || '').trim() ||
      String(seg.manifestRef || '').trim() ||
      String(seg.prompt || '').trim(),
    );
    if (visualType === 'real_footage' && !seg.fromImage && !seg.isImageToMp4) {
      realFootageCount += 1;
      if (!hasProvenance) {
        blockers.push(`${segId}：真实查证视频必须留痕（请在 asset-coverage.json 登记 sourceUrl / sourceNote / provenance）`);
      }
    } else if (visualType === 'ai_video' || visualType === 'stock_broll' || visualType === 'pexels_bridge') {
      fallbackVideoCount += 1;
      if (!hasProvenance) {
        blockers.push(`${segId}：${visualType} 必须留痕（需登记 sourceUrl / manifestRef 或生成 prompt 与 fallbackReason）`);
      }
    }

    if (seg.gap && String(seg.gap).trim()) {
      gaps.push({ id: segId, gap: String(seg.gap).trim() });
    }

    if (
      (visualType === 'pexels_bridge' || visualType === 'stock_broll' || STOCK_BROLL_DOMAIN_RE.test(String(seg.sourceUrl || ''))) &&
      (Boolean(seg.isEvidence) || seg.role === 'evidence')
    ) {
      blockers.push(`${segId}：免费素材库只做备选环境转场或非涉案科普意象，严禁充当案件证据`);
    }

    if (visualType === 'ai_concept') {
      const label = String(seg.disclaimerLabel || '').trim();
      if (!label.includes(AI_CONCEPT_DISCLAIMER_KEYWORD)) {
        blockers.push(`${segId}：AI 概念物件必须标明「${AI_CONCEPT_DISCLAIMER_KEYWORD}」`);
      }
    }

    if (visualType === 'real_footage') {
      if (seg.fromImage || seg.isImageToMp4) {
        blockers.push(`${segId}：图片转 MP4（fromImage/isImageToMp4）不得计入真实动态`);
        continue;
      }
      const dedupeKey = String(seg.dedupeKey || seg.assetPath || seg.file || `${segId}#${i}`).trim();
      if (!seenRealAssets.has(dedupeKey)) {
        seenRealAssets.add(dedupeKey);
        realMotionSec += dur;
      }
    } else if (visualType && !NON_REAL_MOTION_VISUAL_TYPES.has(visualType)) {
      warnings.push(`${segId}：未知 visualType "${visualType}"，未计入真实动态`);
    }
  }

  // 校验母分镜拆分数量铁律与 T1–T4 档位专属子分镜策略
  const tier = String(durationTier || coverage?.durationTier || '').toUpperCase();
  const tierPolicy = TIER_SUBSHOT_POLICIES[tier] || null;
  const maxSubsAllowed = tierPolicy?.maxSubsPerParent ?? 3;
  const evidenceDocCount = segments.filter((s) => String(s?.shotRole || '').trim() === 'evidence_doc').length;
  const hasSubShotMeta = segments.some((s) => Boolean(s?.shotRole || resolveSegmentParentId(s)));

  const maxAllowedParentSec = PARENT_SHOT_MAX_DURATION_SEC + PARENT_SHOT_DURATION_TOLERANCE_SEC;
  for (const [pid, info] of parentGroups.entries()) {
    const count = info.subIds.length;
    const sec = info.totalSec;
    const isS01 = pid.toUpperCase() === 'S01';
    if (sec > maxAllowedParentSec + 1e-6) {
      blockers.push(
        `母分镜 ${pid} 总时长 ${sec.toFixed(1)}s 超过 ${PARENT_SHOT_MAX_DURATION_SEC}s 硬上限，请在 文案/script.json 中拆分为两个母分镜`,
      );
    } else if (tier === 'T1' && count > maxSubsAllowed) {
      blockers.push(
        `T1 极速爆款档严禁三拍全套（防切碎）：母分镜 ${pid} 最多拆为 ${maxSubsAllowed} 个子分镜（当前拆为 ${count} 个：${info.subIds.join(', ')}）`,
      );
    } else if (sec < 9.0 - 1e-6 && count > 1 && !isS01) {
      blockers.push(
        `母分镜 ${pid} 时长 ${sec.toFixed(1)}s < 9s，按铁律不应拆分子分镜（当前拆为 ${count} 个：${info.subIds.join(', ')}）`,
      );
    } else if (sec <= 17.0 + 1e-6 && count > 2) {
      blockers.push(
        `母分镜 ${pid} 时长 ${sec.toFixed(1)}s（9s–17s 区间）最多拆为 2 个子分镜（当前拆为 ${count} 个：${info.subIds.join(', ')}）`,
      );
    } else if (count > maxSubsAllowed) {
      blockers.push(
        `母分镜 ${pid} 最多拆为 ${maxSubsAllowed} 个子分镜（当前拆为 ${count} 个：${info.subIds.join(', ')}）`,
      );
    }
  }

  if (hasSubShotMeta && tierPolicy) {
    if (Number.isFinite(tierPolicy.maxEvidenceDocs) && evidenceDocCount > tierPolicy.maxEvidenceDocs) {
      blockers.push(
        `${tier} 档位全片最多允许 ${tierPolicy.maxEvidenceDocs} 次 evidence_doc 静态原件子镜（当前为 ${evidenceDocCount} 次）`,
      );
    }
    if (tierPolicy.requireChapters) {
      const hasChapterTags = segments.some((s) => Boolean(String(s?.chapterId || s?.actId || '').trim()));
      if (!hasChapterTags) {
        warnings.push(
          'T4 纪录片长片建议采用四级嵌套（章→母分镜→子分镜），在 segments 中标注 chapterId / actId 以便校验章节闭环并自动导出章节时间戳',
        );
      }
    }
  }

  const realMotionRatio = totalDurationSec > 0 ? realMotionSec / totalDurationSec : 0;
  const evidenceVideoRatio = totalDurationSec > 0 ? evidenceVideoSec / totalDurationSec : 0;
  const motionTemplateRatio = totalDurationSec > 0 ? motionTemplateSec / totalDurationSec : 0;
  const mechanismCanvasRatio = totalDurationSec > 0 ? mechanismCanvasSec / totalDurationSec : 0;
  const isLongForm = tier === 'T3' || tier === 'T4' || totalDurationSec >= 180;

  const hasRealSearchLog =
    (Array.isArray(coverage?.realVideoSearchLog) && coverage.realVideoSearchLog.length > 0) ||
    Boolean(String(coverage?.realVideoSearchNote || '').trim());
  if (realFootageCount === 0 && fallbackVideoCount > 0 && !hasRealSearchLog) {
    blockers.push(
      '必须先搜索真实查证视频并留痕：当前全片无 real_footage 且缺少 realVideoSearchLog 查证检索留痕（不得跳过真实素材直接全用生成视频或免费素材库）',
    );
  } else if (!exemptShotMix && SHOT_MIX_CONTRACT.requireRealFootageForNewTopics && realFootageCount === 0) {
    blockers.push(
      '必须采用真实查证视频（real_footage）：当前全片 real_footage 为 0，严禁全片仅靠免费素材库、生成视频或动效模板替代真实证据视频',
    );
  }

  if (!exemptShotMix && totalDurationSec > 0) {
    if (motionTemplateRatio > SHOT_MIX_CONTRACT.maxMotionTemplateRatio + 1e-6) {
      blockers.push(
        `动效模板（bridge_data + mechanism_canvas）总时长占比 ${(motionTemplateRatio * 100).toFixed(1)}%（${motionTemplateSec.toFixed(1)}s / ${totalDurationSec.toFixed(1)}s）超过 ${(SHOT_MIX_CONTRACT.maxMotionTemplateRatio * 100).toFixed(0)}% 硬上限（严禁为凑内容堆砌模板，请改用高质量纯净证据视频 evidence_video）`,
      );
    }
    if (mechanismCanvasRatio > SHOT_MIX_CONTRACT.maxMechanismCanvasRatio + 1e-6) {
      blockers.push(
        `纯画布动效（mechanism_canvas）总时长占比 ${(mechanismCanvasRatio * 100).toFixed(1)}%（${mechanismCanvasSec.toFixed(1)}s / ${totalDurationSec.toFixed(1)}s）超过 ${(SHOT_MIX_CONTRACT.maxMechanismCanvasRatio * 100).toFixed(0)}% 硬上限`,
      );
    }
    if (evidenceVideoRatio < SHOT_MIX_CONTRACT.minEvidenceVideoRatio - 1e-6) {
      blockers.push(
        `纯净证据视频（evidence_video）总时长占比 ${(evidenceVideoRatio * 100).toFixed(1)}%（${evidenceVideoSec.toFixed(1)}s / ${totalDurationSec.toFixed(1)}s）低于 ${(SHOT_MIX_CONTRACT.minEvidenceVideoRatio * 100).toFixed(0)}% 硬下限（高质量证据视频优先于动效模板）`,
      );
    }
  }

  if (isLongForm && realMotionRatio < minRealMotionRatio) {
    warnings.push(
      `长片真实动态占比 ${(realMotionRatio * 100).toFixed(1)}%（${realMotionSec.toFixed(1)}s / ${totalDurationSec.toFixed(1)}s），低于 ${(minRealMotionRatio * 100).toFixed(0)}% 规划起点（截图平移/AI静帧/粒子/MG/图转MP4均不计入）`,
    );
  }

  if (gaps.length > 0) {
    warnings.push(`素材覆盖表尚有 ${gaps.length} 处缺口待补齐：${gaps.map((g) => `${g.id}(${g.gap})`).join('；')}`);
  }

  return {
    ok: blockers.length === 0,
    realMotionSec: Number(realMotionSec.toFixed(2)),
    totalDurationSec: Number(totalDurationSec.toFixed(2)),
    realMotionRatio: Number(realMotionRatio.toFixed(4)),
    evidenceVideoSec: Number(evidenceVideoSec.toFixed(2)),
    evidenceVideoRatio: Number(evidenceVideoRatio.toFixed(4)),
    motionTemplateSec: Number(motionTemplateSec.toFixed(2)),
    motionTemplateRatio: Number(motionTemplateRatio.toFixed(4)),
    mechanismCanvasSec: Number(mechanismCanvasSec.toFixed(2)),
    mechanismCanvasRatio: Number(mechanismCanvasRatio.toFixed(4)),
    segmentCount: segments.length,
    gaps,
    blockers,
    warnings,
  };
}

/**
 * 纯阅读时间硬门槛（不含入场/退场）与入场帧数区间（30fps 基准）
 */
export const INVESTIGATION_ENTRANCE_FRAMES = { min: 13, max: 23 };

export const READING_BUDGET_RULES = {
  short_callout: { label: '短花字', minReadSec: 2.5 },
  short_sentence: { label: '完整短句', minReadSec: 4.0 },
  evidence_doc: { label: '证据原件', minTotalSec: 8.0, minReadSec: 5.0 },
  final_equation: { label: '最终总结等式', minReadSec: 3.0 },
};

function parseOptionalNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

export function validateReadingBudgets(items = [], { fps = 30, profile = 'investigation' } = {}) {
  const blockers = [];
  const warnings = [];
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: true, count: 0, blockers, warnings };
  }

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i] || {};
    const id = String(item.id || `R${i + 1}`);
    const rule = READING_BUDGET_RULES[item.kind];
    if (!rule) {
      warnings.push(`${id}：未知阅读预算类型 "${item.kind}"`);
      continue;
    }

    const rawPureRead = parseOptionalNumber(item.pureReadSec);
    const rawTotal = parseOptionalNumber(item.totalSec);
    const startFrame = parseOptionalNumber(item.startFrame);
    const readyFrame = parseOptionalNumber(item.readyFrame);
    const exitFrame = parseOptionalNumber(item.exitFrame);

    const pureReadSec =
      rawPureRead !== null
        ? rawPureRead
        : readyFrame !== null && exitFrame !== null
          ? (exitFrame - readyFrame) / fps
          : null;

    const totalSec =
      rawTotal !== null
        ? rawTotal
        : startFrame !== null && exitFrame !== null
          ? (exitFrame - startFrame) / fps
          : null;

    if (pureReadSec === null) {
      blockers.push(`${id}（${rule.label}）：缺少 pureReadSec 或 readyFrame/exitFrame，无法校验纯阅读时长`);
    } else if (pureReadSec < rule.minReadSec) {
      blockers.push(
        `${id}（${rule.label}）：纯阅读时长 ${pureReadSec.toFixed(2)}s 低于硬门槛 ${rule.minReadSec}s`,
      );
    }

    if (rule.minTotalSec) {
      if (totalSec === null) {
        blockers.push(`${id}（${rule.label}）：缺少 totalSec 或 startFrame/exitFrame，无法校验总停留时长`);
      } else if (totalSec < rule.minTotalSec) {
        blockers.push(
          `${id}（${rule.label}）：总停留时长 ${totalSec.toFixed(2)}s 低于硬门槛 ${rule.minTotalSec}s`,
        );
      }
    }

    const ef = parseOptionalNumber(item.entranceFrames);
    if (profile === 'investigation' && ef !== null) {
      if (ef < INVESTIGATION_ENTRANCE_FRAMES.min) {
        warnings.push(
          `${id}（${rule.label}）：入场动效 ${ef}f 低于调查模式建议下限 ${INVESTIGATION_ENTRANCE_FRAMES.min}f（0.43s），画面切换过急`,
        );
      } else if (ef > INVESTIGATION_ENTRANCE_FRAMES.max) {
        warnings.push(
          `${id}（${rule.label}）：入场动效 ${ef}f 超过调查模式建议上限 ${INVESTIGATION_ENTRANCE_FRAMES.max}f（0.77s）`,
        );
      }
    }
  }

  return { ok: blockers.length === 0, count: items.length, blockers, warnings };
}

export function isAllowedSfxLicense(license) {
  const lic = String(license || '').trim();
  if (!lic) return false;
  if (/(?:^|[^a-z])(?:nc|sa|nd|by-nc|by-sa|by-nd|sampling|unknown|proprietary)(?:$|[^a-z])/i.test(lic)) {
    return false;
  }
  if (
    /\bcc[\s-]?0\b/i.test(lic) ||
    /creative\s+commons\s+0\b/i.test(lic) ||
    /public\s+domain/i.test(lic) ||
    /creativecommons\.org\/publicdomain\/zero/i.test(lic)
  ) {
    return true;
  }
  if (
    /\bcc[\s-]?by(?:\s*[\d.]+)?\b/i.test(lic) ||
    /\battribution(?:\s*[\d.]+)?\b/i.test(lic) ||
    /creativecommons\.org\/licenses\/by\/[\d.]+\/?$/i.test(lic)
  ) {
    return true;
  }
  return false;
}

export const INVESTIGATION_BANNED_SFX_RE =
  /(?:^|[-_\s/])(punch|tick|typewriter|impact|boom|slam|page[-_]?turn|page[-_]?flip|paper[-_]?flip)(?:$|[-_\s./])/i;

export function validateInvestigationSfx(assets = [], { profile = 'investigation' } = {}) {
  const blockers = [];
  const warnings = [];
  if (!Array.isArray(assets) || assets.length === 0) {
    return { ok: true, checked: 0, blockers, warnings };
  }

  for (const asset of assets) {
    if (!asset) continue;
    const label = asset.file || asset.id || asset.title || 'unknown-sfx';
    if (!isAllowedSfxLicense(asset.license)) {
      blockers.push(`SFX 许可不在商用白名单（仅允许 CC0 / CC-BY）：${label}（当前：${asset.license || '缺失'}）`);
    }
    if (profile !== 'investigation' || asset.allowInInvestigation === true) continue;
    const probe = [
      asset.file,
      asset.id,
      asset.role,
      asset.query,
      asset.title,
      asset.category,
      asset.description,
    ]
      .filter(Boolean)
      .join(' ');
    const m = probe.match(INVESTIGATION_BANNED_SFX_RE);
    if (m) {
      blockers.push(
        `调查模式默认禁用 ${m[1]} 类音效（命中：${label}）；仅保留极少量低音量数据提示音`,
      );
    }
  }

  return { ok: blockers.length === 0, checked: assets.length, blockers, warnings };
}

export const SPOKEN_SCRIPT_STYLE_RULES = SCRIPT_LINT_SSOT.spokenScriptStyleRules.map((r) => ({
  id: r.id,
  label: r.label,
  pattern: new RegExp(r.pattern),
}));

export function loadUserBannedPhrases(profileDir) {
  try {
    const dir = profileDir || process.env.EVENT_MEDIA_PROFILE_DIR || path.resolve(__dirname, '../../.creator-profile');
    const p = path.join(dir, 'user-script-lint.json');
    if (!existsSync(p)) return [];
    const doc = JSON.parse(readFileSync(p, 'utf8'));
    return Array.isArray(doc?.bannedPhrases) ? doc.bannedPhrases.filter((s) => typeof s === 'string' && s.trim()) : [];
  } catch {
    return [];
  }
}

export function checkSpokenScriptStyle(text, options = {}) {
  const clean = String(text || '').trim();
  const track = options?.track || 'both';
  const hits = [];
  for (const rule of SPOKEN_SCRIPT_STYLE_RULES) {
    if (track === 'display' && rule.id === 'SP12_PAREN_ASIDE') continue;
    const m = clean.match(rule.pattern);
    if (m) {
      hits.push({
        id: rule.id,
        label: rule.label,
        match: m[0],
      });
    }
  }
  const userPhrases = loadUserBannedPhrases(options.profileDir);
  for (const phrase of userPhrases) {
    if (clean.includes(phrase)) {
      hits.push({
        id: 'USER_LINT',
        label: '个人自进化禁词',
        match: phrase,
      });
    }
  }
  return { ok: hits.length === 0, hits };
}

export const LISTENABILITY_CONFIG = SCRIPT_LINT_SSOT.listenability || {};
export const TIER_RHYTHM_CONTRACTS = SCRIPT_LINT_SSOT.tierRhythmContracts || {};
export const ACOUSTIC_CALIBRATION = SCRIPT_LINT_SSOT.acousticCalibration || {};
export const TTS_PACING_CONFIG = SCRIPT_LINT_SSOT.ttsPacing || {};

export function resolveScriptDurationTier(scriptData, fallbackTier = '') {
  const raw =
    fallbackTier ||
    scriptData?.durationTier ||
    scriptData?.duration_tier ||
    '';
  return String(raw).trim().toUpperCase();
}

export function resolveEffectiveSegmentGapSec({
  index,
  explicitGapBeforeS,
  prevActId = '',
  curActId = '',
  sameActGapSec = Number(TTS_PACING_CONFIG.sameActSegmentGapSec ?? ACOUSTIC_CALIBRATION.defaultInterBlockGapSec ?? 0.5),
  crossActGapSec = Number(TTS_PACING_CONFIG.crossActChapterGapSec ?? ACOUSTIC_CALIBRATION.crossActChapterGapSec ?? 0.9),
}) {
  if (index <= 0) return 0;
  const pAct = String(prevActId || '').trim();
  const cAct = String(curActId || '').trim();
  const actChanged = Boolean(pAct && cAct && pAct !== cAct);
  if (explicitGapBeforeS === null || explicitGapBeforeS === undefined || !Number.isFinite(Number(explicitGapBeforeS))) {
    return actChanged ? crossActGapSec : sameActGapSec;
  }
  const val = Math.max(0, Math.min(2.0, Number(explicitGapBeforeS)));
  if (actChanged && Math.abs(val - sameActGapSec) < 1e-6) {
    return crossActGapSec;
  }
  return val;
}

const CONTROL_TAG_RE = /<break\b[^>]*\/?>|\[(?:pause|breath|beat|sil|break)(?:=(\d+)ms)?\]|\|+/giu;
const BREATH_BEAT_TAG_RE = /\[(breath|beat)(?:=(\d+)ms)?\]/gi;

function stripControlTags(str) {
  return String(str || '').replace(CONTROL_TAG_RE, '');
}

function quantileSorted(sorted, q) {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  return sorted[base + 1] !== undefined
    ? sorted[base] + rest * (sorted[base + 1] - sorted[base])
    : sorted[base];
}

/**
 * 0 费用口播听感与节律门禁（LS01–LS18，与 Python tts_doubao_engine.py 共享 script-lint-rules.json 单一事实源）。
 * - schema_version >= 2 (v2)：LS08–LS18 硬阻断（按双轨分治扫描）；
 * - 无版本号或 < 2 (v1)：LS08–LS11/LS13/LS15/LS16 降级为告警，LS12/LS14/LS17/LS18 跳过并输出 legacy_schema_v1 警告。
 */
export function checkScriptListenability(scriptData, options = {}) {
  const cfg = LISTENABILITY_CONFIG;
  const cal = ACOUSTIC_CALIBRATION;
  const schemaVersion =
    options?.schemaVersion !== undefined && options?.schemaVersion !== null
      ? Number(options.schemaVersion)
      : Number(scriptData?.schema_version || 1);
  const isV2 = schemaVersion >= 2;
  const rawTier = resolveScriptDurationTier(scriptData, options?.durationTier);
  const tierContract = TIER_RHYTHM_CONTRACTS[rawTier] || null;

  const segs = Array.isArray(scriptData?.segments) ? scriptData.segments : [];
  const entries = segs
    .map((s, idx) => {
      const displayText = String(s?.display_text || s?.text || s?.narration || '').trim();
      const rawTtsText = String(s?.tts_text || s?.vo || s?.display_text || s?.text || '').trim();
      const actId = String(s?.actId || s?.act || s?.chapterId || '').trim();
      return {
        shotId: String(s?.shot_id || s?.id || `S${String(idx + 1).padStart(2, '0')}`),
        actId,
        displayText,
        rawTtsText,
        ttsText: stripControlTags(rawTtsText).trim(),
        bothText: displayText === stripControlTags(rawTtsText).trim()
          ? displayText
          : `${displayText}\n${stripControlTags(rawTtsText).trim()}`,
        factIds: Array.isArray(s?.fact_ids) ? s.fact_ids : null,
        factExempt: s?.fact_exempt !== undefined && s?.fact_exempt !== null ? String(s.fact_exempt).trim() : '',
        altitude: s?.altitude !== undefined && s?.altitude !== null ? String(s.altitude).trim() : '',
        gapBeforeS: s?.gap_before_s !== undefined && s?.gap_before_s !== null ? Number(s.gap_before_s) : null,
        holdAfterS: s?.hold_after_s !== undefined && s?.hold_after_s !== null ? Number(s.hold_after_s) : 0,
        voiceBlockBreak: Boolean(s?.voice_block_break),
      };
    })
    .filter((e) => Boolean(e.displayText || e.ttsText));

  const stripPunct = (str) =>
    String(str || '').replace(/[\s，。！？；：、,.!?;:（）()【】《》“”"'‘’—…·\-]+/g, '');
  const clauseSplitRe = /(?:[。！？!?；;，、：\n]|(?<!\d),(?!\d))+/;

  let openingAcc = '';
  let openingNetChars = 0;
  const openingLimit = Number(SCRIPT_LINT_SSOT.openingCheckNetChars || 195);
  for (const e of entries) {
    if (openingNetChars < openingLimit) {
      openingAcc += (openingAcc ? ' ' : '') + e.bothText;
      openingNetChars += stripPunct(e.ttsText).length;
    }
  }

  const fullTtsText = entries.map((e) => e.ttsText).join('\n');
  const fullBothText = entries.map((e) => e.bothText).join('\n');
  const totalNetChars = stripPunct(fullTtsText).length;
  const blockers = [];
  const warnings = [];

  const pushV2BlockOrWarn = (msg) => {
    if (isV2) blockers.push(msg);
    else warnings.push(msg.replace('[听感红线 ', '[听感提示(v1降级) '));
  };

  if (isV2) {
    const lockRes = validateEpisodeDefaultContractLock({
      topicId: options?.topicId || scriptData?.topic_id || scriptData?.topicId || '',
      schemaVersion,
      scriptData,
      topicBrief: options?.topicBrief || null,
    });
    blockers.push(...lockRes.blockers);
  }

  // 双轨读写分离静态检查（display_text 禁控制标签；tts_text 禁视觉复合符号；[breath]/[beat] 预算）
  const breathMin = Number(cfg.breathTagMinMs ?? 400);
  const breathMax = Number(cfg.breathTagMaxMs ?? 900);
  const beatMin = Number(cfg.beatTagMinMs ?? 1000);
  const beatMax = Number(cfg.beatTagMaxMs ?? 1800);
  const maxBreathPerSeg = Number(cfg.maxBreathPerSegment ?? 1);
  const maxBeatPerSeg = Number(cfg.maxBeatPerSegment ?? 2);
  const visualSymRes = (Array.isArray(cfg.ttsVisualSymbolPatterns) ? cfg.ttsVisualSymbolPatterns : []).map(
    (p) => new RegExp(p, 'g'),
  );
  let totalBreathCount = 0;
  let totalBreathMs = 0;
  let totalBeatMs = 0;
  let hammerBeatCount = 0;
  const hammerMaxShort = Number(cal.hammerMaxShortClauseChars ?? 6);
  const hammerMinPauseMs = Number(cal.hammerMinPauseMs ?? 1000);

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (Number(e.holdAfterS || 0) > 0) {
      pushV2BlockOrWarn(`[${e.shotId}][听感红线 HOLD_AFTER_DISABLED] 严禁声明 hold_after_s=${e.holdAfterS}（段间已禁用无旁白纯视觉留白窗，请删除 hold_after_s，改用段内 [beat] 或末镜 outroHoldSec）`);
    }
    if (CONTROL_TAG_RE.test(e.displayText)) {
      pushV2BlockOrWarn(`[${e.shotId}][听感红线 DUAL_TRACK_CONTROL_TAG_IN_DISPLAY] display_text 严禁混入 [breath]/[beat] 控制标签`);
    }
    CONTROL_TAG_RE.lastIndex = 0;

    for (const symRe of visualSymRes) {
      symRe.lastIndex = 0;
      const m = symRe.exec(e.ttsText);
      if (m) {
        pushV2BlockOrWarn(`[${e.shotId}][听感红线 DUAL_TRACK_TTS_VISUAL_SYMBOL] tts_text 含无法自然直读的视觉复合符号「${m[0]}」，请改写为口语汉字`);
        break;
      }
    }

    let segBreath = 0;
    let segBeat = 0;
    const tagMatches = [...e.rawTtsText.matchAll(BREATH_BEAT_TAG_RE)];
    for (const m of tagMatches) {
      const kind = m[1].toLowerCase();
      const ms = m[2] ? Number(m[2]) : (kind === 'breath' ? 600 : 1400);
      if (kind === 'breath') {
        segBreath += 1;
        totalBreathCount += 1;
        totalBreathMs += ms;
        if (ms < breathMin || ms > breathMax) {
          pushV2BlockOrWarn(`[${e.shotId}][听感红线 CONTROL_TAG_RANGE] [breath=${ms}ms] 超出合法区间 [${breathMin}, ${breathMax}]ms`);
        }
      } else {
        segBeat += 1;
        totalBeatMs += ms;
        if (ms < beatMin || ms > beatMax) {
          pushV2BlockOrWarn(`[${e.shotId}][听感红线 CONTROL_TAG_RANGE] [beat=${ms}ms] 超出合法区间 [${beatMin}, ${beatMax}]ms`);
        }
        const trimmedBefore = e.rawTtsText.slice(0, m.index).trimEnd();
        if (trimmedBefore && /[，,、；;：:]$/.test(trimmedBefore)) {
          warnings.push(
            `[${e.shotId}][听感提示 CONTROL_TAG_COMMA_BEAT] [beat=${ms}ms] 前为悬停标点「${trimmedBefore.slice(-1)}」，建议置于句号/问号/叹号完整收音之后以保持自然降调`,
          );
        }
        // 检查 [beat=...] 前后是否有 <=6 净字独立重锤短句
        const beforePart = stripControlTags(e.rawTtsText.slice(0, m.index));
        const afterPart = stripControlTags(e.rawTtsText.slice(m.index + m[0].length));
        const prevClauses = beforePart.split(clauseSplitRe).map((c) => stripPunct(c)).filter(Boolean);
        const nextClauses = afterPart.split(clauseSplitRe).map((c) => stripPunct(c)).filter(Boolean);
        const prevLen = prevClauses.length ? prevClauses[prevClauses.length - 1].length : 99;
        const nextLen = nextClauses.length ? nextClauses[0].length : 99;
        if (
          i + 1 < entries.length
          && trimmedBefore
          && /[。！？.!?]$/.test(trimmedBefore)
          && nextClauses.length === 1
          && nextLen <= 7
        ) {
          pushV2BlockOrWarn(
            `[${e.shotId}][听感红线 CONTROL_TAG_ISOLATED_TAIL] 段末短句（${nextLen}字）后紧接切段停顿，严禁再在短句前叠加 [beat=${ms}ms] 形成前后大空隙孤岛句`,
          );
        }
        if (ms >= hammerMinPauseMs && (prevLen <= hammerMaxShort || nextLen <= hammerMaxShort)) {
          hammerBeatCount += 1;
        }
      }
    }
    if (segBreath > maxBreathPerSeg) {
      pushV2BlockOrWarn(`[${e.shotId}][听感红线 CONTROL_TAG_BUDGET] 单段 [breath] 数量 ${segBreath} 超过上限 ${maxBreathPerSeg}`);
    }
    if (segBeat > maxBeatPerSeg) {
      pushV2BlockOrWarn(`[${e.shotId}][听感红线 CONTROL_TAG_BUDGET] 单段 [beat] 数量 ${segBeat} 超过上限 ${maxBeatPerSeg}`);
    }

    // 段边界重锤：若下一段有效切段气口 >= 1.0s 且本段尾句 <= 6 净字，同样计入重锤
    const nextEffGapSec = i + 1 < entries.length
      ? resolveEffectiveSegmentGapSec({
          index: i + 1,
          explicitGapBeforeS: entries[i + 1].gapBeforeS,
          prevActId: e.actId,
          curActId: entries[i + 1].actId,
        })
      : 0;
    if (nextEffGapSec * 1000 >= hammerMinPauseMs) {
      const clauses = e.ttsText.split(clauseSplitRe).map((c) => stripPunct(c)).filter(Boolean);
      const lastLen = clauses.length ? clauses[clauses.length - 1].length : 99;
      if (lastLen <= hammerMaxShort) {
        hammerBeatCount += 1;
      }
    }
  }
  const maxTotalBreath = Math.max(3, Math.ceil(entries.length * 0.25));
  if (totalBreathCount > maxTotalBreath) {
    pushV2BlockOrWarn(`[听感红线 CONTROL_TAG_BUDGET] 全片 [breath] 累计 ${totalBreathCount} 处超过上限 ${maxTotalBreath}`);
  }

  // 口播大数绕口令提示（5 位及以上非整千大样本数在 tts_text 中逐位直读）
  const exactLargeNumWarnMin = Number(cfg.exactLargeNumberWarnMinCount ?? 2);
  const exactLargeNumRe = /(?<![0-9,])\d{2,3},\d{3}(?:,\d{3})*(?![0-9])/g;
  const exactLargeHits = [];
  for (const e of entries) {
    let m;
    exactLargeNumRe.lastIndex = 0;
    while ((m = exactLargeNumRe.exec(e.ttsText)) !== null) {
      const token = m[0];
      const after = e.ttsText.slice(m.index + token.length, m.index + token.length + 3);
      if (/^(?:元|块|万|亿)/.test(after)) continue;
      if (token.endsWith(',000')) continue;
      exactLargeHits.push(`${e.shotId}:${token}`);
    }
  }
  if (isV2 && exactLargeHits.length >= exactLargeNumWarnMin) {
    warnings.push(
      `[听感提示 LS15_EXACT_LARGE_NUMBER] tts_text 含 ${exactLargeHits.length} 处 5 位以上精确非整大数（${exactLargeHits.slice(0, 4).join('、')}），建议屏幕 display_text 留精确值、口播改用约数以留出气口`,
    );
  }

  // LS01: 逗号占比（软提示，仅扫 tts_text）
  const commaCount = (fullTtsText.match(/，/g) || []).length;
  const periodLikeCount = (fullTtsText.match(/[。！？]/g) || []).length;
  const denom = commaCount + periodLikeCount;
  const commaRatio = denom > 0 ? Math.round((commaCount / denom) * 1000) / 1000 : 1;
  const minNet = Number(cfg.minNetCharsForCommaRatio ?? 200);
  const minBlock = Number(cfg.minCommaRatioBlock ?? 0.4);
  const minWarn = Number(cfg.minCommaRatioWarn ?? 0.55);
  if (totalNetChars >= minNet && denom > 0) {
    if (commaRatio < minBlock) {
      warnings.push(
        `[听感提示 LS01_COMMA_RATIO] 全片逗号占比 ${commaRatio.toFixed(2)}（，=${commaCount} / 句末=${periodLikeCount}）偏低（< ${minBlock.toFixed(2)}），建议检查是否存在电报结巴腔`,
      );
    } else if (commaRatio < minWarn) {
      warnings.push(
        `[听感提示 LS01_COMMA_RATIO] 全片逗号占比 ${commaRatio.toFixed(2)}（，=${commaCount} / 句末=${periodLikeCount}）< ${minWarn.toFixed(2)} 建议线`,
      );
    }
  }

  // LS02: 句号劈断半句（只扫 tts_text）
  const midPatterns = (cfg.midClausePeriodPatterns || []).map((p) => new RegExp(p, 'g'));
  const midHits = [];
  for (const e of entries) {
    for (const pat of midPatterns) {
      pat.lastIndex = 0;
      let m;
      while ((m = pat.exec(e.ttsText)) !== null) {
        const s0 = Math.max(0, m.index - 6);
        const s1 = Math.min(e.ttsText.length, m.index + m[0].length + 8);
        midHits.push(`${e.shotId}:「${e.ttsText.slice(s0, s1)}」`);
      }
    }
  }
  const midBlockN = Number(cfg.midClausePeriodBlockCount ?? 3);
  if (midHits.length >= midBlockN) {
    blockers.push(
      `[听感红线 LS02_MIDCLAUSE_PERIOD] 检测到 ${midHits.length} 处句号劈断半句（阻断线 ≥ ${midBlockN}）：${midHits.slice(0, 5).join(' / ')}`,
    );
  } else if (midHits.length > 0) {
    warnings.push(
      `[听感提示 LS02_MIDCLAUSE_PERIOD] 检测到 ${midHits.length} 处疑似句号劈断半句：${midHits.join(' / ')}`,
    );
  }

  // LS03: 单段百分比上限（只扫 tts_text，同时识别 % 与汉字「百分之…」）
  const maxPctBlock = Number(cfg.maxPctPerSegmentBlock ?? 4);
  const maxPctWarn = Number(cfg.maxPctPerSegmentWarn ?? 3);
  let maxPctPerSegment = 0;
  for (const e of entries) {
    const pcts = e.ttsText.match(/(?:\d+(?:\.\d+)?%|百分之[零一二三四五六七八九十百千万两〇点\d]+)/g) || [];
    if (pcts.length > maxPctPerSegment) maxPctPerSegment = pcts.length;
    if (pcts.length > maxPctBlock) {
      blockers.push(
        `[${e.shotId}][听感红线 LS03_PCT_PER_SEGMENT] 单段塞入 ${pcts.length} 个百分比（上限 ${maxPctBlock}）：${pcts.join(', ')}`,
      );
    } else if (pcts.length > maxPctWarn) {
      warnings.push(
        `[${e.shotId}][听感提示 LS03_PCT_PER_SEGMENT] 单段含 ${pcts.length} 个百分比（建议 ≤ ${maxPctWarn}）：${pcts.join(', ')}`,
      );
    }
  }

  // LS04: 人设模板句复读（双轨并扫）
  const personaPhrases = Array.isArray(cfg.personaTemplatePhrases) ? cfg.personaTemplatePhrases : [];
  const maxSameBlock = Number(cfg.maxSamePersonaPhraseBlock ?? 1);
  const maxTotalBlock = Number(cfg.maxTotalPersonaPhraseBlock ?? 3);
  const maxTotalWarn = Number(cfg.maxTotalPersonaPhraseWarn ?? 2);
  let totalPersonaHits = 0;
  const dupPhrases = [];
  for (const ph of personaPhrases) {
    if (!ph) continue;
    let cnt = 0;
    for (const e of entries) {
      const cDisp = e.displayText.split(ph).length - 1;
      const cTts = e.ttsText.split(ph).length - 1;
      cnt += Math.max(cDisp, cTts);
    }
    if (cnt > 0) {
      totalPersonaHits += cnt;
      if (cnt > maxSameBlock) dupPhrases.push(`「${ph}」×${cnt}`);
    }
  }
  if (dupPhrases.length > 0) {
    blockers.push(
      `[听感红线 LS04_PERSONA_TEMPLATE] 人设模板口头禅重复照搬（单句上限 ${maxSameBlock} 次）：${dupPhrases.join('、')}`,
    );
  }
  if (totalPersonaHits > maxTotalBlock) {
    blockers.push(
      `[听感红线 LS04_PERSONA_TEMPLATE] 全片人设模板句累计命中 ${totalPersonaHits} 次（上限 ${maxTotalBlock} 次）`,
    );
  } else if (totalPersonaHits >= maxTotalWarn) {
    warnings.push(
      `[听感提示 LS04_PERSONA_TEMPLATE] 全片人设模板句累计命中 ${totalPersonaHits} 次（建议自然改写）`,
    );
  }

  // LS05: 学术论文报幕腔（只扫 tts_text）
  const citPatterns = (cfg.citationPreamblePatterns || []).map((p) => new RegExp(p, 'gi'));
  const citHits = [];
  for (const e of entries) {
    for (const pat of citPatterns) {
      pat.lastIndex = 0;
      let m;
      while ((m = pat.exec(e.ttsText)) !== null) {
        citHits.push(`${e.shotId}:「${m[0]}」`);
      }
    }
  }
  const citBlockN = Number(cfg.citationPreambleBlockCount ?? 2);
  if (citHits.length >= citBlockN) {
    blockers.push(
      `[听感红线 LS05_CITATION_PREAMBLE] 检测到 ${citHits.length} 处学术论文报幕腔（阻断线 ≥ ${citBlockN}）：${citHits.slice(0, 5).join(' / ')}`,
    );
  } else if (citHits.length > 0) {
    warnings.push(
      `[听感提示 LS05_CITATION_PREAMBLE] 检测到 ${citHits.length} 处学术论文报幕腔：${citHits.join(' / ')}`,
    );
  }

  // LS06: 口播英文缩写警告（只扫 tts_text）
  const acronyms = Array.isArray(cfg.spokenAcronymWarnList) ? cfg.spokenAcronymWarnList : [];
  const acronymHits = [];
  if (acronyms.length > 0) {
    const acrRe = new RegExp(`(?<![A-Za-z])(${acronyms.map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![A-Za-z])`, 'g');
    for (const e of entries) {
      let m;
      while ((m = acrRe.exec(e.ttsText)) !== null) {
        acronymHits.push(`${e.shotId}:${m[1]}`);
      }
    }
  }
  if (acronymHits.length > 0) {
    warnings.push(
      `[听感提示 LS06_SPOKEN_ACRONYM] 口播出现难懂英文缩写（建议译为中文大白话）：${acronymHits.slice(0, 8).join('、')}`,
    );
  }

  // LS07: 开场 30 秒裸念绝对日期（双轨并扫）
  const bareDateStr = String(cfg.bareDateOpeningPattern || '').trim();
  const relAnchors = Array.isArray(cfg.relativeTimeAnchors) ? cfg.relativeTimeAnchors : [];
  const bareDateHits = [];
  if (bareDateStr && openingAcc) {
    const bareDateRe = new RegExp(bareDateStr);
    const opClauses = openingAcc
      .split(clauseSplitRe)
      .map((c) => c.trim())
      .filter(Boolean);
    for (let i = 0; i < opClauses.length; i++) {
      const cl = opClauses[i];
      if (!bareDateRe.test(cl)) continue;
      const win = `${i > 0 ? opClauses[i - 1] : ''} ${cl}`;
      if (!relAnchors.some((a) => win.includes(a))) {
        bareDateHits.push(`「${cl}」`);
      }
    }
  }
  if (bareDateHits.length > 0) {
    blockers.push(
      `[听感红线 LS07_BARE_DATE_OPENING] 开场 30 秒裸念绝对日期、缺少相对时间方位词：${bareDateHits.slice(0, 3).join(' / ')}`,
    );
  }

  // LS08: 段首前 4 字窗口复读（旧 LS08_QUESTION_RATIO 已由 LS16_TIER_QUESTION_QUOTA 彻底替换）
  const totalSegs = entries.length;
  const openerLen = Number(cfg.openerPrefixLen ?? 4);
  const openerWin = Number(cfg.openerRepeatWindow ?? 4);
  const openerWarn = Number(cfg.openerRepeatWarn ?? 2);
  const openerBlock = Number(cfg.openerRepeatBlock ?? 3);
  const prefixes = entries.map((e) => stripPunct(e.ttsText).slice(0, openerLen));
  const openerRepeats = [];
  for (let i = 0; i < prefixes.length; i++) {
    if (prefixes[i].length < openerLen) continue;
    for (let j = i + 1; j <= Math.min(prefixes.length - 1, i + openerWin); j++) {
      if (prefixes[i] === prefixes[j]) {
        openerRepeats.push(`${entries[i].shotId}/${entries[j].shotId}:「${prefixes[i]}」`);
      }
    }
  }
  if (openerRepeats.length >= openerWarn) {
    warnings.push(
      `[听感提示 LS08_OPENER_REPEAT] 相邻 ${openerWin} 段内段首前 ${openerLen} 字重复 ${openerRepeats.length} 次：${openerRepeats.slice(0, 5).join(' / ')}`,
    );
  }

  // LS09: 段长变速（软提示）
  const pacingMinSegs = Number(cfg.pacingMinSegments ?? 8);
  const pacingCvBlock = Number(cfg.pacingCvBlock ?? 0.12);
  const pacingMinShortBlock = Number(cfg.pacingMinShortCharsBlock ?? 95);
  const pacingCvWarn = Number(cfg.pacingCvWarn ?? 0.16);
  const segNetLengths = entries.map((e) => stripPunct(e.ttsText).length);
  const meanSegLen = totalSegs > 0 ? segNetLengths.reduce((a, b) => a + b, 0) / totalSegs : 0;
  const varianceSegLen = totalSegs > 0
    ? segNetLengths.reduce((acc, v) => acc + (v - meanSegLen) ** 2, 0) / totalSegs
    : 0;
  const pacingCv = meanSegLen > 0 ? Math.round((Math.sqrt(varianceSegLen) / meanSegLen) * 1000) / 1000 : 0;
  const minSegNetChars = segNetLengths.length > 0 ? Math.min(...segNetLengths) : 0;
  const maxConsecLongWarn = Number(cfg.maxConsecutiveLongSegmentsWarn ?? 4);
  const longSegThreshold = Number(cfg.longSegmentThresholdNetChars ?? 110);
  let consecLong = 0;
  let maxConsecutiveLongSegs = 0;
  for (const n of segNetLengths) {
    if (n >= longSegThreshold) {
      consecLong += 1;
      if (consecLong > maxConsecutiveLongSegs) maxConsecutiveLongSegs = consecLong;
    } else {
      consecLong = 0;
    }
  }
  if (totalSegs >= pacingMinSegs) {
    if (pacingCv < pacingCvBlock && minSegNetChars > pacingMinShortBlock) {
      warnings.push(
        `[听感提示 LS09_PACING_VARIANCE] 段长变异系数 cv=${pacingCv.toFixed(3)} < ${pacingCvBlock} 且最短段 ${minSegNetChars} 净字 > ${pacingMinShortBlock}，建议穿插 2–4 段短段拉开变速`,
      );
    } else if (pacingCv < pacingCvWarn) {
      warnings.push(
        `[听感提示 LS09_PACING_VARIANCE] 段长变异系数 cv=${pacingCv.toFixed(3)} < ${pacingCvWarn}（最短段 ${minSegNetChars} 净字），建议拉开长短段变速`,
      );
    } else if (totalSegs >= 12 && maxConsecutiveLongSegs >= maxConsecLongWarn) {
      warnings.push(
        `[听感提示 LS09_PACING_VARIANCE] 连续 ${maxConsecutiveLongSegs} 段母分镜净字数 ≥ ${longSegThreshold} 字，建议穿插 48–75 字短促转折段打破长段高原`,
      );
    }
  }

  // LS10: 同一机构冠名复读（静态词表 + 后缀正则）与直译词（只扫 tts_text）
  const instList = Array.isArray(cfg.institutions) ? cfg.institutions.filter(Boolean) : [];
  const instSuffixStr = String(cfg.institutionSuffixPattern || '').trim();
  const instSuffixRe = instSuffixStr ? new RegExp(instSuffixStr, 'g') : null;
  const instCounts = Object.create(null);
  const sortedInsts = [...instList].sort((a, b) => b.length - a.length);
  for (const e of entries) {
    let masked = e.ttsText;
    if (instSuffixRe) {
      instSuffixRe.lastIndex = 0;
      masked = masked.replace(instSuffixRe, (match) => {
        const canonical = sortedInsts.find((name) => match.includes(name)) || match;
        instCounts[canonical] = (instCounts[canonical] || 0) + 1;
        return ' '.repeat(match.length);
      });
    }
    for (const name of sortedInsts) {
      const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const isAscii = /^[A-Za-z0-9&.\s]+$/.test(name);
      const re = isAscii ? new RegExp(`(?<![A-Za-z0-9])${esc}(?![A-Za-z0-9])`, 'g') : new RegExp(esc, 'g');
      masked = masked.replace(re, (m) => {
        instCounts[name] = (instCounts[name] || 0) + 1;
        return ' '.repeat(m.length);
      });
    }
  }
  const instWarn = Number(cfg.institutionRepeatWarn ?? 4);
  const instBlock = Number(cfg.institutionRepeatBlock ?? 5);
  let maxInstCount = 0;
  let maxInstName = '';
  for (const [name, cnt] of Object.entries(instCounts)) {
    if (cnt > maxInstCount) {
      maxInstCount = cnt;
      maxInstName = name;
    }
    if (cnt >= instWarn) {
      warnings.push(
        `[听感提示 LS10_INSTITUTION_REPEAT] 机构「${name}」全片出现 ${cnt} 次（建议二次提及改用代称降重）`,
      );
    }
  }

  const transPatterns = (Array.isArray(cfg.translationesePatterns) ? cfg.translationesePatterns : []).map(
    (p) => new RegExp(p, 'g'),
  );
  const transHits = [];
  for (const e of entries) {
    for (const pat of transPatterns) {
      pat.lastIndex = 0;
      let m;
      while ((m = pat.exec(e.ttsText)) !== null) {
        transHits.push(`${e.shotId}:「${m[0]}」`);
      }
    }
  }
  if (transHits.length > 0) {
    pushV2BlockOrWarn(
      `[听感红线 LS10_TRANSLATIONESE] 检测到 ${transHits.length} 处直译/公文腔表达：${transHits.slice(0, 5).join(' / ')}`,
    );
  }

  // LS11: 外币失锚（只扫 tts_text）
  const weakCurrStr = String(cfg.foreignCurrencyWeakPattern || '').trim();
  const strongCurrStr = String(cfg.foreignCurrencyStrongPattern || '').trim();
  const weakCurrRe = weakCurrStr ? new RegExp(weakCurrStr, 'g') : null;
  const strongCurrRe = strongCurrStr ? new RegExp(strongCurrStr, 'g') : null;
  const rmbAnchorRes = (Array.isArray(cfg.rmbAnchorTerms) ? cfg.rmbAnchorTerms : []).map((p) => new RegExp(p));
  const hasRmbAnchor = (txt) => rmbAnchorRes.some((re) => re.test(txt));
  const weakCurrHits = [];
  const strongCurrHits = [];
  for (let i = 0; i < entries.length; i++) {
    const winText = entries[i].ttsText + (i + 1 < entries.length ? '\n' + entries[i + 1].ttsText : '');
    const anchored = hasRmbAnchor(winText);
    if (anchored) continue;
    if (weakCurrRe) {
      weakCurrRe.lastIndex = 0;
      let m;
      while ((m = weakCurrRe.exec(entries[i].ttsText)) !== null) {
        weakCurrHits.push(`${entries[i].shotId}:「${m[0]}」`);
      }
    }
    if (strongCurrRe) {
      strongCurrRe.lastIndex = 0;
      let m;
      while ((m = strongCurrRe.exec(entries[i].ttsText)) !== null) {
        strongCurrHits.push(`${entries[i].shotId}:「${m[0]}」`);
      }
    }
  }
  if (weakCurrHits.length > 0) {
    pushV2BlockOrWarn(
      `[听感红线 LS11_FOREIGN_CURRENCY_UNANCHORED] 弱体感外币缺少人民币折算锚点：${weakCurrHits.slice(0, 5).join(' / ')}`,
    );
  }
  if (strongCurrHits.length > 0) {
    warnings.push(
      `[听感提示 LS11_FOREIGN_CURRENCY_UNANCHORED] 美元/欧元/英镑金额未在本段或下段折算人民币：${strongCurrHits.slice(0, 5).join(' / ')}`,
    );
  }

  // LS12: 事实增益（仅 v2）
  let ls12Violations = 0;
  if (!isV2) {
    warnings.push(
      '[听感提示 legacy_schema_v1] script.json 未声明 schema_version: 2，LS08–LS11/LS13/LS15/LS16 已降级为告警且跳过 LS12/LS14/LS17/LS18 校验',
    );
  } else {
    const allowedExempt = new Set(Array.isArray(cfg.factExemptAllowed) ? cfg.factExemptAllowed : ['hook', 'bookend', 'beat']);
    const beatMaxCount = Number(cfg.beatMaxCount ?? 1);
    const beatMaxNetChars = Number(cfg.beatMaxNetChars ?? 55);
    let beatCount = 0;
    const extractNums = (txt) => new Set((txt.match(/\d+(?:[.,]\d+)?/g) || []).map((n) => n.replace(/,/g, '')));

    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const fids = e.factIds;
      const exempt = e.factExempt;
      const netLen = segNetLengths[i];
      if (!Array.isArray(fids)) {
        blockers.push(`[${e.shotId}][听感红线 LS12_FACT_GAIN] v2 分镜缺少必填数组 fact_ids`);
        ls12Violations += 1;
        continue;
      }
      if (exempt && !allowedExempt.has(exempt)) {
        blockers.push(`[${e.shotId}][听感红线 LS12_FACT_GAIN] 非法 fact_exempt="${exempt}"（仅允许 hook/bookend/beat）`);
        ls12Violations += 1;
      }
      if (exempt === 'hook' && i !== 0) {
        blockers.push(`[${e.shotId}][听感红线 LS12_FACT_GAIN] fact_exempt="hook" 仅允许用于首段`);
        ls12Violations += 1;
      }
      if (exempt === 'bookend' && i !== entries.length - 1) {
        blockers.push(`[${e.shotId}][听感红线 LS12_FACT_GAIN] fact_exempt="bookend" 仅允许用于末段`);
        ls12Violations += 1;
      }
      if (fids.length === 0) {
        if (!allowedExempt.has(exempt)) {
          blockers.push(
            `[${e.shotId}][听感红线 LS12_FACT_GAIN] fact_ids 为空且无合法 fact_exempt（需 hook/bookend/beat）`,
          );
          ls12Violations += 1;
        } else if (exempt === 'beat') {
          beatCount += 1;
          if (beatCount > beatMaxCount) {
            blockers.push(
              `[${e.shotId}][听感红线 LS12_FACT_GAIN] fact_exempt="beat" 全片超过上限 ${beatMaxCount} 段`,
            );
            ls12Violations += 1;
          }
          if (netLen > beatMaxNetChars) {
            blockers.push(
              `[${e.shotId}][听感红线 LS12_FACT_GAIN] fact_exempt="beat" 净字数 ${netLen} > ${beatMaxNetChars} 上限`,
            );
            ls12Violations += 1;
          }
        }
      } else if (i > 0 && Array.isArray(entries[i - 1].factIds) && entries[i - 1].factIds.length > 0) {
        const prevKey = [...new Set(entries[i - 1].factIds)].sort().join('|');
        const curKey = [...new Set(fids)].sort().join('|');
        if (prevKey === curKey) {
          const prevNums = extractNums(entries[i - 1].bothText);
          const curNums = extractNums(e.bothText);
          const hasNewNum = [...curNums].some((n) => !prevNums.has(n));
          if (!hasNewNum) {
            warnings.push(
              `[${e.shotId}][听感提示 LS12_FACT_GAIN] 与上一段 ${entries[i - 1].shotId} 的 fact_ids 相同（${curKey}）且无新增阿拉伯数字，请确认提供了新机理或类比而非水词复述`,
            );
          }
        }
      }
    }
  }

  // LS13: 收尾祈使打卡清单阻断（检查末 closingSegmentsWindow 段，双轨并扫）
  const closingWindow = Number(cfg.closingSegmentsWindow ?? 2);
  const impPatterns = (Array.isArray(cfg.imperativeChecklistPatterns) ? cfg.imperativeChecklistPatterns : []).map(
    (p) => new RegExp(p),
  );
  const ls13Hits = [];
  if (entries.length > 0 && impPatterns.length > 0) {
    const tailEntries = entries.slice(Math.max(0, entries.length - closingWindow));
    for (const e of tailEntries) {
      for (const pat of impPatterns) {
        const m = e.bothText.match(pat);
        if (m) {
          ls13Hits.push(`${e.shotId}:「${m[0]}」`);
          break;
        }
      }
    }
  }
  if (ls13Hits.length > 0) {
    pushV2BlockOrWarn(
      `[听感红线 LS13_IMPERATIVE_CHECKLIST_ENDING] 收尾段出现祈使指令/编号打卡口诀，破坏调查员平视陈述语态：${ls13Hits.join(' / ')}`,
    );
  }

  // LS14: 认知海拔 40 秒交替律（软提示，仅 v2）
  let maxConsecutiveAbstractSegs = 0;
  let maxConsecutiveAbstractChars = 0;
  if (isV2 && entries.length > 0) {
    const requireConcreteOpening = cfg.requireConcreteOpening !== false;
    const maxAbsSegs = Number(cfg.maxConsecutiveAbstractSegments ?? 2);
    const maxAbsChars = Number(cfg.maxConsecutiveAbstractNetChars ?? 220);
    const hasAltitudeDeclared = entries.some((e) => e.altitude === 'concrete' || e.altitude === 'abstract');
    if (hasAltitudeDeclared) {
      if (requireConcreteOpening && entries[0].altitude && entries[0].altitude !== 'concrete') {
        warnings.push(
          `[${entries[0].shotId}][听感提示 LS14_COGNITIVE_ALTITUDE_TUNNEL] 首段 altitude 建议为 "concrete"，优先从具象现场切入`,
        );
      }
      let curSegs = 0;
      let curChars = 0;
      let runStartId = '';
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (e.altitude === 'abstract') {
          if (curSegs === 0) runStartId = e.shotId;
          curSegs += 1;
          curChars += segNetLengths[i];
          if (curSegs > maxConsecutiveAbstractSegs) maxConsecutiveAbstractSegs = curSegs;
          if (curChars > maxConsecutiveAbstractChars) maxConsecutiveAbstractChars = curChars;
          if (curSegs > maxAbsSegs || curChars > maxAbsChars) {
            warnings.push(
              `[${runStartId}..${e.shotId}][听感提示 LS14_COGNITIVE_ALTITUDE_TUNNEL] 连续抽象段达 ${curSegs} 段 / ${curChars} 净字（建议 ≤ ${maxAbsSegs} 段 / ${maxAbsChars} 净字），建议穿插具象人事物或生活类比`,
            );
          }
        } else {
          curSegs = 0;
          curChars = 0;
        }
      }
    }
  }

  // LS15: 句长呼吸预算（软提示，只扫 tts_text）
  const clauseRhythmMinSegs = Number(cfg.clauseRhythmMinSegments ?? 4);
  const [clauseMedMin, clauseMedMax] = Array.isArray(cfg.clauseMedianRange) ? cfg.clauseMedianRange : [7.0, 14.0];
  const clauseP90Max = Number(cfg.clauseP90Max ?? 20.0);
  const ttsClauseHardMax = Number(cfg.ttsClauseHardMaxChars ?? 24);
  const clauseLens = [];
  const overHardMaxClauses = [];
  for (const e of entries) {
    const parts = e.ttsText.split(clauseSplitRe).map((c) => c.trim()).filter(Boolean);
    for (const part of parts) {
      const n = stripPunct(part).length;
      if (n <= 0) continue;
      clauseLens.push(n);
      if (n > ttsClauseHardMax) {
        overHardMaxClauses.push(`${e.shotId}(${n}字):「${part.slice(0, 22)}」`);
      }
    }
  }
  const sortedClauses = [...clauseLens].sort((a, b) => a - b);
  const clauseMedian = Number(quantileSorted(sortedClauses, 0.5).toFixed(1));
  const clauseP90 = Number(quantileSorted(sortedClauses, 0.9).toFixed(1));
  const clauseMax = sortedClauses.length ? sortedClauses[sortedClauses.length - 1] : 0;
  if (totalSegs >= clauseRhythmMinSegs && sortedClauses.length > 0) {
    if (overHardMaxClauses.length > 0) {
      warnings.push(
        `[听感提示 LS15_CLAUSE_RHYTHM_BUDGET] tts_text 存在超 ${ttsClauseHardMax} 净字长子句（${overHardMaxClauses.length} 处）：${overHardMaxClauses.slice(0, 4).join(' / ')}`,
      );
    }
    if (clauseP90 > clauseP90Max) {
      warnings.push(
        `[听感提示 LS15_CLAUSE_RHYTHM_BUDGET] 全片子句 P90=${clauseP90} 净字 > ${clauseP90Max} 建议值，可酌情拆分过长从句`,
      );
    }
    if (clauseMedian < clauseMedMin || clauseMedian > clauseMedMax) {
      warnings.push(
        `[听感提示 LS15_CLAUSE_RHYTHM_BUDGET] 全片子句中位数=${clauseMedian} 净字，偏离参考区间 [${clauseMedMin}, ${clauseMedMax}]`,
      );
    }
  }

  // LS16: 问号配额与伪设问提示（软提示）
  const questionCount = (fullTtsText.match(/[？?]/g) || []).length;
  const pseudoQRes = (Array.isArray(cfg.pseudoQuestionPatterns) ? cfg.pseudoQuestionPatterns : []).map(
    (p) => new RegExp(p, 'g'),
  );
  const pseudoQHits = [];
  for (const e of entries) {
    for (const pat of pseudoQRes) {
      pat.lastIndex = 0;
      let m;
      while ((m = pat.exec(e.ttsText)) !== null) {
        pseudoQHits.push(`${e.shotId}:「${m[0]}」`);
      }
    }
  }
  if (pseudoQHits.length > 0) {
    warnings.push(
      `[听感提示 LS16_TIER_QUESTION_QUOTA] 检测到过渡性伪设问（建议改为直接陈述或真换挡问句）：${pseudoQHits.slice(0, 4).join(' / ')}`,
    );
  }
  const [qMin, qMax] = tierContract?.questionQuota
    ? tierContract.questionQuota
    : [1, totalSegs >= 12 ? 4 : 3];
  if (totalSegs >= 6 || tierContract) {
    if (questionCount > qMax) {
      warnings.push(
        `[听感提示 LS16_TIER_QUESTION_QUOTA] 全片问号共 ${questionCount} 个 > ${rawTier || '默认'} 建议上限 ${qMax} 个`,
      );
    } else if (tierContract && questionCount < qMin) {
      warnings.push(
        `[听感提示 LS16_TIER_QUESTION_QUOTA] 全片问号共 ${questionCount} 个 < ${rawTier} 建议下限 ${qMin} 个`,
      );
    }
  }

  // LS17: 静音呼吸比与重锤配额（软提示，对齐 1.05x + 三级切段换气声学标定）
  const silenceMinSegs = Number(cfg.silenceQuotaMinSegments ?? 6);
  const commaPauseSec = Number(cal.commaPauseSec ?? 0.095);
  const sentEndPauseSec = Number(cal.sentenceEndPauseSec ?? 0.445);
  const speakingCps = Number(cal.speakingCharsPerSec ?? 5.6);
  const sameActGapSec = Number(TTS_PACING_CONFIG.sameActSegmentGapSec ?? cal.defaultInterBlockGapSec ?? 0.5);
  const crossActGapSec = Number(TTS_PACING_CONFIG.crossActChapterGapSec ?? cal.crossActChapterGapSec ?? 0.9);
  let holdSecSum = 0;
  let interSegGapEstSec = 0;
  for (let i = 0; i < entries.length; i++) {
    holdSecSum += Math.max(0, Number(entries[i].holdAfterS || 0));
    if (i > 0) {
      interSegGapEstSec += resolveEffectiveSegmentGapSec({
        index: i,
        explicitGapBeforeS: entries[i].gapBeforeS,
        prevActId: entries[i - 1].actId,
        curActId: entries[i].actId,
        sameActGapSec,
        crossActGapSec,
      });
    }
  }
  const estPauseSec =
    commaCount * commaPauseSec +
    periodLikeCount * sentEndPauseSec +
    (totalBeatMs + totalBreathMs) / 1000 +
    holdSecSum +
    interSegGapEstSec;
  const estTotalSec = totalNetChars / speakingCps + estPauseSec;
  const estSilenceRatio = estTotalSec > 0 ? Number((estPauseSec / estTotalSec).toFixed(4)) : 0;

  if (isV2 && tierContract && totalSegs >= silenceMinSegs) {
    const [silMin, silMax] = tierContract.targetSilenceRatio || [0.14, 0.22];
    if (estSilenceRatio < silMin || estSilenceRatio > silMax) {
      warnings.push(
        `[听感提示 LS17_SILENCE_AND_HAMMER_QUOTA] ${rawTier} 预估静音呼吸占比 ${(estSilenceRatio * 100).toFixed(1)}% 偏离参考走廊 [${(silMin * 100).toFixed(0)}%, ${(silMax * 100).toFixed(0)}%]`,
      );
    }
    const [hMin] = tierContract.hammerBeatQuota || [0, 3];
    if (hMin > 0 && hammerBeatCount < hMin) {
      warnings.push(
        `[听感提示 LS17_SILENCE_AND_HAMMER_QUOTA] ${rawTier} 重锤短句停顿 ${hammerBeatCount} 处 < 参考值 ${hMin} 处`,
      );
    }
  }

  // LS18: T4 防催眠提示（软提示）
  let ls18Violations = 0;
  if (isV2 && rawTier === 'T4' && totalSegs > 0) {
    const maxRunChars = Number(tierContract?.circuitBreakerMaxNetChars ?? 550);
    const cbPatterns = (Array.isArray(cfg.t4CircuitBreakerPatterns) ? cfg.t4CircuitBreakerPatterns : []).map(
      (p) => new RegExp(p),
    );
    let runChars = 0;
    let runStartId = entries[0].shotId;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const hasReset = e.altitude === 'concrete' || cbPatterns.some((re) => re.test(e.ttsText));
      if (hasReset) {
        runChars = 0;
        runStartId = entries[Math.min(i + 1, entries.length - 1)].shotId;
      } else {
        if (runChars === 0) runStartId = e.shotId;
        runChars += segNetLengths[i];
        if (runChars > maxRunChars) {
          warnings.push(
            `[${runStartId}..${e.shotId}][听感提示 LS18_T4_CIRCUIT_BREAKER] T4 连续 ${runChars} 净字（>${maxRunChars}）无具象故事段或观众视角打断句式，建议穿插换气`,
          );
          ls18Violations += 1;
          runChars = 0;
        }
      }
    }
  }

  return {
    ok: blockers.length === 0,
    blockers,
    warnings,
    metrics: {
      schemaVersion,
      durationTier: rawTier || null,
      totalNetChars,
      commaCount,
      periodLikeCount,
      commaRatio,
      midClausePeriodCount: midHits.length,
      maxPctPerSegment,
      personaTemplateHits: totalPersonaHits,
      citationPreambleCount: citHits.length,
      spokenAcronymCount: acronymHits.length,
      bareDateOpeningCount: bareDateHits.length,
      questionCount,
      pseudoQuestionCount: pseudoQHits.length,
      openerRepeatCount: openerRepeats.length,
      pacingCv,
      minSegNetChars,
      maxInstitutionCount: maxInstCount,
      maxInstitutionName: maxInstName,
      translationeseCount: transHits.length,
      weakCurrencyUnanchoredCount: weakCurrHits.length,
      strongCurrencyUnanchoredCount: strongCurrHits.length,
      ls12Violations,
      ls13HitsCount: ls13Hits.length,
      maxConsecutiveAbstractSegs,
      maxConsecutiveAbstractChars,
      clauseMedian,
      clauseP90,
      clauseMax,
      estSilenceRatio,
      hammerBeatCount,
      ls18Violations,
    },
  };
}

/**
 * 校验阶段 0.5 口语转译台账（文案/vernacular-ledger.json）：
 * 1. 每条 fact_id 必须存在于 research-dossier.json 的 facts[].fact_id；
 * 2. plain_conclusion 不得命中 LS10 直译词表；
 * 3. visual_only_terms 中的词（排除 spoken_allowlist）不得出现在任何分镜 tts_text 中；
 * 4. invariants：epistemic_level 必须在 5 类跨学科认识论枚举内；若传 requireInvariants=true 或存在 invariants，强校验结构。
 */
export function validateVernacularLedger(ledger, dossier = null, scriptData = null, options = {}) {
  const blockers = [];
  const warnings = [];
  const cfg = LISTENABILITY_CONFIG;
  const allowedEpistemic = new Set(
    Array.isArray(cfg.epistemicLevels)
      ? cfg.epistemicLevels
      : ['verified_actual', 'correlation_not_causation', 'lab_or_pilot_only', 'projected_estimate', 'contested_claim'],
  );

  if (!ledger || typeof ledger !== 'object') {
    blockers.push('缺少有效的 文案/vernacular-ledger.json');
    return { ok: false, blockers, warnings };
  }
  if (!Array.isArray(ledger.facts) || ledger.facts.length === 0) {
    blockers.push('vernacular-ledger.json 必须包含非空的 facts 数组');
    return { ok: false, blockers, warnings };
  }

  const dossierFactIds = new Set(
    Array.isArray(dossier?.facts)
      ? dossier.facts.map((f) => String(f?.fact_id || f?.id || '').trim()).filter(Boolean)
      : [],
  );
  const transPatterns = (Array.isArray(cfg.translationesePatterns) ? cfg.translationesePatterns : []).map(
    (p) => new RegExp(p),
  );
  const allowlistRaw = Array.isArray(cfg.spoken_allowlist) ? cfg.spoken_allowlist : [];
  const isSpokenAllowed = (term) =>
    allowlistRaw.some((rule) => {
      if (rule.startsWith('^') || rule.includes('\\d')) {
        return new RegExp(rule, 'i').test(term);
      }
      return rule.toLowerCase() === term.toLowerCase();
    });

  const requireInvariants = Boolean(options?.requireInvariants);
  const visualOnlySet = new Set();
  for (const [idx, fact] of ledger.facts.entries()) {
    const fid = String(fact?.fact_id || '').trim();
    if (!fid) {
      blockers.push(`vernacular-ledger.json facts[${idx}] 缺少 fact_id`);
      continue;
    }
    if (dossierFactIds.size > 0 && !dossierFactIds.has(fid)) {
      blockers.push(`vernacular-ledger.json fact_id="${fid}" 未在 research-dossier.json 的 facts[] 中找到`);
    }
    const plain = String(fact?.plain_conclusion || '').trim();
    if (!plain) {
      blockers.push(`vernacular-ledger.json ${fid} 缺少 plain_conclusion`);
    } else {
      if (plain.length > 35) {
        warnings.push(`vernacular-ledger.json ${fid} 的 plain_conclusion 长度 ${plain.length} > 35 字，建议进一步精简`);
      }
      for (const pat of transPatterns) {
        const m = plain.match(pat);
        if (m) {
          blockers.push(`vernacular-ledger.json ${fid} 的 plain_conclusion 命中直译词：「${m[0]}」`);
        }
      }
    }
    if (Array.isArray(fact?.visual_only_terms)) {
      for (const t of fact.visual_only_terms) {
        const clean = String(t || '').trim();
        if (clean && !isSpokenAllowed(clean)) {
          visualOnlySet.add(clean);
        }
      }
    }

    const inv = fact?.invariants;
    if (!inv || typeof inv !== 'object') {
      if (requireInvariants) {
        blockers.push(`vernacular-ledger.json ${fid} 缺少必填对象 invariants（定量倍率与证据模态锁）`);
      }
    } else {
      const level = String(inv?.modality_boundary?.epistemic_level || '').trim();
      if (!allowedEpistemic.has(level)) {
        blockers.push(
          `vernacular-ledger.json ${fid} 的 invariants.modality_boundary.epistemic_level="${level}" 非法（仅允许 ${[...allowedEpistemic].join('/')}）`,
        );
      }
      if (inv.quantitative_anchors !== undefined && !Array.isArray(inv.quantitative_anchors)) {
        blockers.push(`vernacular-ledger.json ${fid} 的 invariants.quantitative_anchors 必须为数组`);
      }
    }
  }

  if (scriptData && Array.isArray(scriptData.segments) && visualOnlySet.size > 0) {
    for (const [idx, seg] of scriptData.segments.entries()) {
      const sid = String(seg?.id || seg?.shot_id || `S${String(idx + 1).padStart(2, '0')}`);
      const tts = stripControlTags(String(seg?.tts_text || seg?.display_text || ''));
      for (const term of visualOnlySet) {
        const isAscii = /^[A-Za-z0-9._/-]+$/.test(term);
        const hit = isAscii
          ? new RegExp(`(?<![A-Za-z0-9])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`, 'i').test(tts)
          : tts.includes(term);
        if (hit) {
          blockers.push(`[${sid}] 口播 tts_text 泄露了画面专属词 visual_only_terms：「${term}」`);
        }
      }
    }
  }

  return {
    ok: blockers.length === 0,
    blockers,
    warnings,
    factCount: ledger.facts.length,
    visualOnlyCount: visualOnlySet.size,
  };
}

/**
 * 定量倍率与证据模态只读不变量校验（validateClaimInvariants）
 * - 硬阻断：绑定了该 fact_id 的分镜在 display_text 或 tts_text 中命中 disallowed_spoken_forms 精确错写词；
 * - 告警：非豁免分镜出现百分比/倍数词但所绑 fact_id 的 quantitative_anchors 为空（交 Stage 1.5 E5 裁定）。
 */
export function validateClaimInvariants(ledger, scriptData) {
  const blockers = [];
  const warnings = [];
  if (!ledger || !Array.isArray(ledger.facts) || !scriptData || !Array.isArray(scriptData.segments)) {
    return { ok: true, blockers, warnings };
  }

  const factMap = new Map();
  for (const f of ledger.facts) {
    const fid = String(f?.fact_id || '').trim();
    if (fid) factMap.set(fid, f);
  }

  const quantWordRe = /(?:\d+(?:\.\d+)?%|百分之[零一二三四五六七八九十百千万两〇点\d]+|[零一二三四五六七八九十百千万两\d]+倍|翻[一两二三四五六七八九十\d]+番)/;

  for (const [idx, seg] of scriptData.segments.entries()) {
    const sid = String(seg?.id || seg?.shot_id || `S${String(idx + 1).padStart(2, '0')}`);
    const fids = Array.isArray(seg?.fact_ids) ? seg.fact_ids : [];
    const disp = String(seg?.display_text || seg?.text || '');
    const tts = stripControlTags(String(seg?.tts_text || disp));
    const combined = `${disp}\n${tts}`;

    let hasAnyQuantAnchor = false;
    for (const fid of fids) {
      const fact = factMap.get(String(fid).trim());
      const anchors = Array.isArray(fact?.invariants?.quantitative_anchors)
        ? fact.invariants.quantitative_anchors
        : [];
      if (anchors.length > 0) hasAnyQuantAnchor = true;
      for (const anchor of anchors) {
        const disallowed = Array.isArray(anchor?.disallowed_spoken_forms) ? anchor.disallowed_spoken_forms : [];
        for (const badForm of disallowed) {
          const clean = String(badForm || '').trim();
          if (!clean) continue;
          if (combined.includes(clean)) {
            blockers.push(
              `[${sid}][不变量红线 INVARIANT_DISALLOWED_FORM] 绑定事实 ${fid}（标准值 ${anchor.canonical_value || '?'}）却出现易错禁写词「${clean}」`,
            );
          }
        }
      }
    }

    if (fids.length > 0 && !hasAnyQuantAnchor && quantWordRe.test(tts)) {
      warnings.push(
        `[${sid}][不变量提示 INVARIANT_UNREGISTERED_QUANT] 分镜出现百分比/倍数表达但所绑 fact_ids(${fids.join(',')}) 未登记 quantitative_anchors，请由 Stage 1.5 E5 复核`,
      );
    }
  }

  return { ok: blockers.length === 0, blockers, warnings };
}

// ============================================================================
// 上下游交接保真契约（单一事实源：tools/shared/script-lint-rules.json -> upstreamFidelityContract）
// 核心设计意义：防止前道 ConflictLens 严格筛选出的「硬核事实锚点」与「核心视觉母题高潮」在后道工序中
// 遭遇“僵尸锁库不写进台词”或“视觉高潮退化为纯文字列表卡糊弄过关”，以机器红线强迫全链路兑现立项初心。
// ============================================================================

/**
 * @typedef {'data_contrast' | 'system_breakdown' | 'timeline_cascade' | 'spatial_scale'} VisualMotifFamilyKey
 * @typedef {{
 *   label: string,
 *   layoutType: string,
 *   designTokenHint: string,
 *   primaryRecommended: string[],
 *   acceptedComponents: string[],
 * }} VisualMotifFamilyContract
 */

/**
 * @type {{
 *   purpose: string,
 *   lockedEvidenceCitationPolicy: {
 *     maxRequiredPrimaryCitations: number,
 *     supersededByField: string,
 *     hookLeadHostPatterns: string[],
 *   },
 *   visualMotifFamilies: Record<VisualMotifFamilyKey, VisualMotifFamilyContract>,
 * }}
 */
export const UPSTREAM_FIDELITY_CONTRACT = SCRIPT_LINT_SSOT.upstreamFidelityContract;

/** @type {Record<VisualMotifFamilyKey, VisualMotifFamilyContract>} */
export const VISUAL_MOTIF_FAMILIES = UPSTREAM_FIDELITY_CONTRACT.visualMotifFamilies;

const HOOK_LEAD_HOST_REGEXES = (
  Array.isArray(UPSTREAM_FIDELITY_CONTRACT.lockedEvidenceCitationPolicy?.hookLeadHostPatterns)
    ? UPSTREAM_FIDELITY_CONTRACT.lockedEvidenceCitationPolicy.hookLeadHostPatterns
    : []
).map((pat) => new RegExp(pat, 'i'));

/**
 * 按唯一事实源判定一条 URL 属于「一手文档铁证 (primary_doc)」还是「舆情/视频切口引子 (hook_lead)」。
 * - primary_doc：论文、官方博客、财报、法规、标准等可截取纸面原件并必须在剧本中兑现的一手锚点；
 * - hook_lead：知乎/抖音/头条热搜、V2EX、YouTube/B站视频等现象切口，允许并鼓励阶段 0 溯源升级为背后的一手原件。
 *
 * @param {string} rawUrl
 * @returns {{ evidenceRole: 'primary_doc' | 'hook_lead', mustCiteInScript: boolean, requiresPrimaryUpgrade: boolean }}
 */
export function classifyEvidenceSourceRole(rawUrl) {
  const clean = String(rawUrl || '').trim();
  if (!/^https?:\/\//i.test(clean)) {
    return { evidenceRole: 'hook_lead', mustCiteInScript: false, requiresPrimaryUpgrade: true };
  }
  try {
    const host = new URL(clean).hostname.toLowerCase();
    const isHookLead = HOOK_LEAD_HOST_REGEXES.some((re) => re.test(host));
    if (isHookLead) {
      return {
        evidenceRole: 'hook_lead',
        mustCiteInScript: false,
        requiresPrimaryUpgrade: true,
      };
    }
  } catch {
    return { evidenceRole: 'hook_lead', mustCiteInScript: false, requiresPrimaryUpgrade: true };
  }
  return {
    evidenceRole: 'primary_doc',
    mustCiteInScript: true,
    requiresPrimaryUpgrade: false,
  };
}

function normalizeEvidenceUrlKey(rawUrl) {
  return String(rawUrl || '').trim().toLowerCase().replace(/\/+$/, '');
}

/**
 * 校验立项固化的核心事实锚点（文案/locked-evidence.json）在下游阶段 0.5（vernacular-ledger.json）与
 * 阶段 1（script.json segments[].fact_ids）中的真实消费兑现度，根治“僵尸锁库、写稿弃用”。
 *
 * 规则：
 * 1. 所有 primary_doc 一手锁定锚点必须登记在 vernacular-ledger.json（直接登记，或通过 superseded_by 指向深挖后的新 fact_id）；
 * 2. 在 script.json 中，前 N（默认 min(primaryCount, 3)）条一手锁定锚点（或其合法的 superseded_by 替代锚点）必须被实际引用；
 * 3. 若立项快照仅含 hook_lead 舆情切口（无 primary_doc），剧本至少需引用其中 1 条或其升级后的一手 fact_id。
 *
 * @param {{
 *   lockedSnapshot?: Record<string, unknown> | null,
 *   dossier?: Record<string, unknown> | null,
 *   ledger?: Record<string, unknown> | null,
 *   scriptData?: Record<string, unknown> | null,
 * }} params
 */
export function validateLockedEvidenceConsumption({
  lockedSnapshot = null,
  dossier = null,
  ledger = null,
  scriptData = null,
} = {}) {
  const blockers = [];
  const warnings = [];
  const lockedFacts = Array.isArray(lockedSnapshot?.facts) ? lockedSnapshot.facts : [];
  if (lockedFacts.length === 0) {
    return {
      ok: true,
      skipped: true,
      requiredPrimaryCount: 0,
      honoredPrimaryCount: 0,
      missingLedgerIds: [],
      uncitedScriptIds: [],
      blockers,
      warnings,
    };
  }

  // 无 ledger 或无 scriptData 时仅返回快照统计（由外层缺文件门禁处理）
  if (!ledger || !Array.isArray(ledger.facts) || !scriptData || !Array.isArray(scriptData.segments)) {
    return {
      ok: true,
      skipped: true,
      requiredPrimaryCount: 0,
      honoredPrimaryCount: 0,
      missingLedgerIds: [],
      uncitedScriptIds: [],
      blockers,
      warnings,
    };
  }

  const dossierFacts = Array.isArray(dossier?.facts) ? dossier.facts : [];
  const dossierIdByUrl = new Map();
  const dossierIdSet = new Set();
  for (const df of dossierFacts) {
    const fid = String(df?.fact_id || df?.id || '').trim();
    const uKey = normalizeEvidenceUrlKey(df?.url);
    if (fid) dossierIdSet.add(fid);
    if (fid && uKey && !dossierIdByUrl.has(uKey)) dossierIdByUrl.set(uKey, fid);
  }

  const ledgerById = new Map();
  for (const lf of ledger.facts) {
    const fid = String(lf?.fact_id || '').trim();
    if (fid) ledgerById.set(fid, lf);
  }

  const scriptCitedIds = new Set();
  for (const seg of scriptData.segments) {
    for (const fid of Array.isArray(seg?.fact_ids) ? seg.fact_ids : []) {
      const clean = String(fid || '').trim();
      if (clean) scriptCitedIds.add(clean);
    }
  }

  const supField = String(
    UPSTREAM_FIDELITY_CONTRACT.lockedEvidenceCitationPolicy?.supersededByField || 'superseded_by',
  );
  const maxReq = Number(
    UPSTREAM_FIDELITY_CONTRACT.lockedEvidenceCitationPolicy?.maxRequiredPrimaryCitations ?? 3,
  );

  const resolvedLocked = lockedFacts
    .map((f) => {
      const uKey = normalizeEvidenceUrlKey(f?.url);
      const fid =
        (uKey && dossierIdByUrl.get(uKey)) || String(f?.fact_id || f?.id || '').trim();
      const roleInfo =
        f?.evidenceRole === 'primary_doc' || f?.evidenceRole === 'hook_lead'
          ? { evidenceRole: f.evidenceRole }
          : classifyEvidenceSourceRole(f?.url);
      const origin = String(f?.origin || '').trim();
      const isUpstreamPromoted =
        origin === 'conflict_lens_verified' || origin === 'radar_verified';
      return {
        fid,
        url: String(f?.url || ''),
        evidenceRole: roleInfo.evidenceRole,
        isUpstreamPromoted,
      };
    })
    .filter((item) => Boolean(item.fid));

  const isHonoredInScript = (fid) => {
    if (scriptCitedIds.has(fid)) return true;
    const lEntry = ledgerById.get(fid);
    const replacementId = String(lEntry?.[supField] || '').trim();
    if (
      replacementId &&
      (dossierIdSet.size === 0 || dossierIdSet.has(replacementId)) &&
      scriptCitedIds.has(replacementId)
    ) {
      return true;
    }
    return false;
  };

  const primaryItems = resolvedLocked.filter((x) => x.evidenceRole === 'primary_doc');
  const hookLeadItems = resolvedLocked.filter((x) => x.evidenceRole === 'hook_lead');
  const upstreamPrimaryItems = primaryItems.filter((x) => x.isUpstreamPromoted);

  // 若存在 ConflictLens 立项直锁的一手锚点，优先强制校验立项一手锚点（防止阶段 0 检索 12 篇论文一并 lock 后误逼未引用的背景论文全入台账）；
  // 若为手动立项或无 origin 标签快照，则按 min(primaryCount, maxReq) 校验核心锁定锚点兑现度。
  const targetPrimaryPool =
    upstreamPrimaryItems.length > 0 ? upstreamPrimaryItems : primaryItems;
  const requiredPrimaryCount = Math.min(targetPrimaryPool.length, Math.max(1, maxReq));

  const missingLedgerIds = [];
  const honoredPrimaryIds = [];
  const uncitedPrimaryIds = [];

  for (const item of targetPrimaryPool) {
    if (!ledgerById.has(item.fid)) {
      missingLedgerIds.push(item.fid);
    }
    if (isHonoredInScript(item.fid)) {
      honoredPrimaryIds.push(item.fid);
    } else {
      uncitedPrimaryIds.push(item.fid);
    }
  }

  // 当候选池超过 requiredPrimaryCount（如手动选题 lock 了 12 篇背景论文）且已完整入台账并引用的条数 >= requiredPrimaryCount 时，不强求未引用背景论文全入台账
  const fullyHonoredCount = targetPrimaryPool.filter(
    (item) => ledgerById.has(item.fid) && isHonoredInScript(item.fid),
  ).length;
  const enforceAllLedgerEntries =
    upstreamPrimaryItems.length > 0 || targetPrimaryPool.length <= requiredPrimaryCount;

  if (
    missingLedgerIds.length > 0 &&
    (enforceAllLedgerEntries || fullyHonoredCount < requiredPrimaryCount)
  ) {
    blockers.push(
      `[上下游契约断链 · 核心锚点漏入台账] 立项锁定的一手核心证据 ${missingLedgerIds.slice(0, 5).join(', ')} 未写入阶段 0.5 文案/vernacular-ledger.json（设计意义：防止上游筛选出的硬核反差证据被下游静默遗弃；请补入台账，若已被深挖新证据替代请在台账该条标注 "${supField}": "F0x"）`,
    );
  }

  if (targetPrimaryPool.length > 0 && honoredPrimaryIds.length < requiredPrimaryCount) {
    blockers.push(
      `[上下游契约断链 · 僵尸锁库未引用] 立项锁定的一手核心证据共 ${targetPrimaryPool.length} 条，剧本 script.json 至少须实际引用 ${requiredPrimaryCount} 条，当前仅兑现 ${honoredPrimaryIds.length} 条（未引用：${uncitedPrimaryIds.slice(0, 5).join(', ')}；设计意义：杜绝“证据只锁进档案袋、写稿却另起炉灶水词”，请在剧本 fact_ids 中引用或在 vernacular-ledger.json 声明合法的 "${supField}" 替代链）`,
    );
  } else if (primaryItems.length === 0 && hookLeadItems.length > 0) {
    const anyDossierFactCited = [...scriptCitedIds].some((id) => dossierIdSet.has(id));
    const anyHookOrUpgradeCited =
      hookLeadItems.some((x) => isHonoredInScript(x.fid)) ||
      (dossierFacts.length > hookLeadItems.length && anyDossierFactCited);
    if (!anyHookOrUpgradeCited) {
      blockers.push(
        '[上下游契约断链 · 立项切口零兑现] 立项锁定的舆情切口线索及后续深挖证据在 script.json 中引用数为 0',
      );
    }
    if (dossierFacts.length <= hookLeadItems.length) {
      warnings.push(
        `[阶段 0 溯源提醒] 立项快照仅含舆情/视频切口线索（${hookLeadItems.map((x) => x.fid).join(', ')}），建议增量检索并锁定背后的一手论文/财报/法规原件以支撑 EvidenceShot 纸面铁证`,
      );
    }
  }

  return {
    ok: blockers.length === 0,
    skipped: false,
    requiredPrimaryCount,
    honoredPrimaryCount: honoredPrimaryIds.length,
    missingLedgerIds,
    uncitedScriptIds: uncitedPrimaryIds,
    blockers,
    warnings,
  };
}

/**
 * 从 TSX 源码文本中提取实际引用的受控编辑部母版组件名（*Shot）。
 * @param {string} code
 * @returns {string[]}
 */
export function extractArchetypeComponentsFromTsx(code) {
  const clean = String(code || '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  const knownSet = new Set();
  for (const fam of Object.values(VISUAL_MOTIF_FAMILIES)) {
    for (const c of Array.isArray(fam?.acceptedComponents) ? fam.acceptedComponents : []) {
      knownSet.add(c);
    }
  }
  const found = new Set();
  const re = /\b([A-Z][A-Za-z0-9]+Shot)\b/g;
  let m;
  while ((m = re.exec(clean)) !== null) {
    if (knownSet.has(m[1])) {
      found.add(m[1]);
    }
  }
  return [...found];
}

/**
 * 校验成片分镜（shots-plan.json 或 工程/src/shots/Shot*.tsx）是否真实兑现了立项预判的核心视觉母题族群，
 * 根治“上游规划双曲线剪刀差/分层剖面高潮，下游全用纯文字列表卡糊弄过审”的视觉退化。
 *
 * @param {{
 *   topicBrief?: Record<string, unknown> | null,
 *   usedArchetypeComponents?: string[],
 *   durationTier?: string,
 * }} params
 */
export function validateVisualMotifFidelity({
  topicBrief = /** @type {Record<string, unknown> | null} */ (null),
  usedArchetypeComponents = /** @type {string[]} */ ([]),
  durationTier = '',
} = {}) {
  const blockers = [];
  const warnings = [];
  const rawMotifs = Array.isArray(topicBrief?.visualMotifs) ? topicBrief.visualMotifs : [];
  const orderedFamilies = [];
  for (const m of rawMotifs) {
    const arch = String(m?.archetype || '').trim();
    if (arch && VISUAL_MOTIF_FAMILIES[arch] && !orderedFamilies.includes(arch)) {
      orderedFamilies.push(arch);
    }
  }

  if (orderedFamilies.length === 0) {
    return {
      ok: true,
      skipped: true,
      requiredFamilies: [],
      matchedFamilies: [],
      missingFamilies: [],
      blockers,
      warnings,
    };
  }

  // T1 极速档（30–75s）动效子镜槽位紧凑，强制兑现首要高潮视觉母题（Top 1）；T2–T4 强制兑现前 2 类核心母题
  const tierNorm = String(durationTier || topicBrief?.durationTier || '').trim().toUpperCase();
  const maxRequired = tierNorm === 'T1' || tierNorm.startsWith('T1_') ? 1 : 2;
  const requiredFamilies = orderedFamilies.slice(0, maxRequired);

  const usedSet = new Set(
    (Array.isArray(usedArchetypeComponents) ? usedArchetypeComponents : []).map((c) =>
      String(c || '').trim(),
    ),
  );
  const matchedFamilies = [];
  const missingFamilies = [];

  for (const famKey of requiredFamilies) {
    const fam = VISUAL_MOTIF_FAMILIES[famKey];
    const accepted = Array.isArray(fam?.acceptedComponents) ? fam.acceptedComponents : [];
    const hit = accepted.some((comp) => usedSet.has(comp));
    if (hit) {
      matchedFamilies.push(famKey);
    } else {
      missingFamilies.push(famKey);
      const motifDetail = rawMotifs.find((m) => String(m?.archetype || '').trim() === famKey);
      const climaxHint = motifDetail?.climaxSceneDescription
        ? `（立项规划高潮：${String(motifDetail.climaxSceneDescription).slice(0, 56)}）`
        : '';
      const recList = Array.isArray(fam?.primaryRecommended)
        ? fam.primaryRecommended.join(' / ')
        : accepted.slice(0, 4).join(' / ');
      blockers.push(
        `[上下游契约断链 · 核心视觉母题未兑现] 立项预判的核心视觉母题「${famKey}（${fam?.label || famKey}）」${climaxHint}在分镜工程中零落地（设计意义：防止前道规划的高张力数据/结构视觉在后道被降级为纯文字列表卡糊弄过关；请至少选用 1 个对应族群编辑部母版实现该高潮镜：${recList}）`,
      );
    }
  }

  return {
    ok: blockers.length === 0,
    skipped: false,
    requiredFamilies,
    matchedFamilies,
    missingFamilies,
    blockers,
    warnings,
  };
}

/**
 * 默认与上游立项契约只读死锁门禁（防擅自调参、改档位、换音色/皮肤与自授豁免属性）
 */
export function validateEpisodeDefaultContractLock({
  topicId = '',
  schemaVersion = 2,
  scriptData = null,
  topicBrief = null,
  coverage = null,
  narrationData = null,
  shotSourceEntries = [],
} = {}) {
  const blockers = [];
  const warnings = [];
  if (Number(schemaVersion) < 2 || isLegacyContractExempt(topicId)) {
    return { ok: true, skipped: true, blockers, warnings };
  }

  const normalizeTierShort = (raw) => {
    const s = String(raw || '').trim().toUpperCase();
    const m = s.match(/^(T[1-4])\b|^T([1-4])_/);
    if (m) return m[1] || `T${m[2]}`;
    return s;
  };

  const lockedTier = normalizeTierShort(topicBrief?.durationTier || topicBrief?.duration_tier || '');

  // 1) script.json 默认音色、基准语速、分镜级私调与立项体量档位一致性
  if (scriptData && typeof scriptData === 'object') {
    const voiceCfg = scriptData.voice && typeof scriptData.voice === 'object' ? scriptData.voice : {};
    if (voiceCfg.speed_pct !== undefined && Number(voiceCfg.speed_pct) !== DEFAULT_CONTRACT_LOCK.defaultSpeedPct) {
      blockers.push(
        `[默认契约死锁 CONTRACT_SPEED_PCT_LOCKED] script.json 的 voice.speed_pct=${JSON.stringify(voiceCfg.speed_pct)} 偏离只读默认值 ${DEFAULT_CONTRACT_LOCK.defaultSpeedPct}（未经用户显式指令严禁改语速）`,
      );
    }
    if (scriptData.speed_pct !== undefined && Number(scriptData.speed_pct) !== DEFAULT_CONTRACT_LOCK.defaultSpeedPct) {
      blockers.push(
        `[默认契约死锁 CONTRACT_SPEED_PCT_LOCKED] script.json 顶层 speed_pct=${JSON.stringify(scriptData.speed_pct)} 偏离只读默认值 ${DEFAULT_CONTRACT_LOCK.defaultSpeedPct}`,
      );
    }
    if (voiceCfg.voice_id !== undefined && String(voiceCfg.voice_id).trim() !== DEFAULT_CONTRACT_LOCK.defaultVoiceId) {
      blockers.push(
        `[默认契约死锁 CONTRACT_VOICE_ID_LOCKED] script.json 的 voice.voice_id="${voiceCfg.voice_id}" 偏离只读默认音色 "${DEFAULT_CONTRACT_LOCK.defaultVoiceId}"`,
      );
    }
    const scriptTier = normalizeTierShort(scriptData.duration_tier || scriptData.durationTier || '');
    if (lockedTier && scriptTier && scriptTier !== lockedTier) {
      blockers.push(
        `[默认契约死锁 CONTRACT_TIER_DRIFT] script.json 的 duration_tier="${scriptTier}" 与立项 topic-brief.json 锁定的 "${lockedTier}" 不一致`,
      );
    }
    const segs = Array.isArray(scriptData.segments)
      ? scriptData.segments
      : Array.isArray(scriptData.shots)
        ? scriptData.shots
        : [];
    for (let i = 0; i < segs.length; i += 1) {
      const seg = segs[i];
      if (!seg || typeof seg !== 'object') continue;
      const sid = String(seg.id || seg.shot_id || `S${String(i + 1).padStart(2, '0')}`);
      if (seg.speed_pct !== undefined && seg.speed_pct !== null) {
        blockers.push(
          `[${sid}][默认契约死锁 CONTRACT_SEGMENT_VOICE_OVERRIDE_LOCKED] 严禁在分镜级声明 speed_pct=${JSON.stringify(seg.speed_pct)} 私调语速`,
        );
      }
      if (seg.voice_direction !== undefined && String(seg.voice_direction || '').trim() !== '') {
        blockers.push(
          `[${sid}][默认契约死锁 CONTRACT_SEGMENT_VOICE_OVERRIDE_LOCKED] 严禁在分镜级声明 voice_direction 私调语气`,
        );
      }
    }
  }

  // 2) asset-coverage.json 体量档位一致性
  if (coverage && typeof coverage === 'object' && lockedTier) {
    const covTier = normalizeTierShort(coverage.durationTier || coverage.duration_tier || '');
    if (covTier && covTier !== lockedTier) {
      blockers.push(
        `[默认契约死锁 CONTRACT_TIER_DRIFT] 素材/asset-coverage.json 的 durationTier="${covTier}" 与立项 topic-brief.json 锁定的 "${lockedTier}" 不一致`,
      );
    }
  }

  // 3) narration.generated.json 时间轴与合成参数死锁
  if (narrationData && typeof narrationData === 'object') {
    if (narrationData.fps !== undefined && Number(narrationData.fps) !== DEFAULT_CONTRACT_LOCK.defaultFps) {
      blockers.push(
        `[默认契约死锁 CONTRACT_FPS_LOCKED] narration.generated.json 的 fps=${JSON.stringify(narrationData.fps)} 偏离只读默认值 ${DEFAULT_CONTRACT_LOCK.defaultFps}`,
      );
    }
    if (
      narrationData.outroHoldSec !== undefined &&
      Math.abs(Number(narrationData.outroHoldSec) - DEFAULT_CONTRACT_LOCK.defaultOutroHoldSec) > 1e-6
    ) {
      blockers.push(
        `[默认契约死锁 CONTRACT_OUTRO_HOLD_LOCKED] narration.generated.json 的 outroHoldSec=${JSON.stringify(narrationData.outroHoldSec)} 偏离只读默认值 ${DEFAULT_CONTRACT_LOCK.defaultOutroHoldSec}`,
      );
    }
    if (narrationData.speedPct !== undefined && Number(narrationData.speedPct) !== DEFAULT_CONTRACT_LOCK.defaultSpeedPct) {
      blockers.push(
        `[默认契约死锁 CONTRACT_SPEED_PCT_LOCKED] narration.generated.json 的 speedPct=${JSON.stringify(narrationData.speedPct)} 偏离只读默认值 ${DEFAULT_CONTRACT_LOCK.defaultSpeedPct}`,
      );
    }
    if (narrationData.voiceId && String(narrationData.voiceId).trim() !== DEFAULT_CONTRACT_LOCK.defaultVoiceId) {
      blockers.push(
        `[默认契约死锁 CONTRACT_VOICE_ID_LOCKED] narration.generated.json 的 voiceId="${narrationData.voiceId}" 偏离只读默认音色 "${DEFAULT_CONTRACT_LOCK.defaultVoiceId}"`,
      );
    }
  }

  // 4) Shot*.tsx 默认主题皮肤与禁自授豁免属性
  for (const entry of Array.isArray(shotSourceEntries) ? shotSourceEntries : []) {
    const code = String(entry?.code || '');
    const rel = String(entry?.rel || entry?.id || 'Shot.tsx');
    if (/data-hf-custom-canvas\b/.test(code)) {
      blockers.push(
        `[默认契约死锁 CONTRACT_SELF_EXEMPT_BANNED] 严禁在镜头源码中使用 data-hf-custom-canvas 自授豁免属性绕过布局门禁（命中：${rel}）`,
      );
    }
    const themeMatches = code.matchAll(/\btheme\s*=\s*['"]([^'"]+)['"]/g);
    for (const tm of themeMatches) {
      const themeVal = String(tm[1] || '').trim();
      if (themeVal && themeVal !== 'paper' && themeVal !== 'dark' && themeVal !== DEFAULT_CONTRACT_LOCK.defaultThemeId) {
        blockers.push(
          `[默认契约死锁 CONTRACT_THEME_LOCKED] 镜头源码 theme="${themeVal}" 偏离只读默认主题 "${DEFAULT_CONTRACT_LOCK.defaultThemeId}"（命中：${rel}）`,
        );
      }
    }
  }

  return {
    ok: blockers.length === 0,
    skipped: false,
    blockers,
    warnings,
  };
}
