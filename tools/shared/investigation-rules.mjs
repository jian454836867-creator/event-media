import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * 深度调查模式（Investigation Profile）与三级子分镜架构单一事实源契约与纯函数校验器
 *
 * 供以下上下游共同复用（禁止重复维护正则或阈值）：
 *  - tools/shared/script-lint-rules.json（跨 Python / Node.js 共享口播词法与时长阈值 SSOT）
 *  - tools/topic-radar/gates.mjs（选题阶段开场黑名单拦截）
 *  - tools/doubao-tts/tts_doubao_engine.py（阶段 1 配音前置 0 费用拦截与实测 28s 门禁）
 *  - tools/narration/prepare.mjs（阶段 1/5 衔接 28s 硬门禁）
 *  - tools/qa/pre-deliver-qa.mjs（归档前脚本黑名单、子分镜时长护栏、素材覆盖率、纯阅读时长、克制音效校验）
 */

const SCRIPT_LINT_SSOT = JSON.parse(
  readFileSync(new URL('./script-lint-rules.json', import.meta.url), 'utf8'),
);

export const VALID_PROFILES = /** @type {const} */ (['investigation']);

/**
 * 四类视觉子分镜职责边界与时长硬护栏（100% 兼容 READING_BUDGET_RULES）
 */
export const SUB_SHOT_ROLE_RULES = {
  evidence_video: {
    label: '证据视频子镜',
    minSec: 3.5,
    maxSec: 7.0,
    openingMinSec: 1.5,
    openingMaxSec: 7.0,
    isVideo: true,
  },
  bridge_data: {
    label: '过桥拆数据子镜',
    minSec: 5.5,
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
    maxSec: 14.0,
    isVideo: false,
  },
};

/**
 * 母分镜拆分数量铁律：
 * - < 9s：不拆子分镜（保持单镜 1 个；S01 开场快切钩子特例允许 2 子镜）
 * - 9s..17s：拆为 1–2 个子分镜
 * - 18s..28s：拆为 2–3 个子分镜（兼容单镜不拆的收束段如 12s S09，上限严格 <= 3）
 * - > 28s：必须在写 script.json 时拆成两个母分镜
 */
export const PARENT_SHOT_MAX_DURATION_SEC = Number(SCRIPT_LINT_SSOT.parentShotMaxDurationSec ?? 28.0);
export const PARENT_SHOT_DURATION_TOLERANCE_SEC = Number(SCRIPT_LINT_SSOT.parentShotDurationToleranceSec ?? 0.05);
export const PARENT_SHOT_MAX_NET_CHARS = Number(SCRIPT_LINT_SSOT.parentShotMaxNetChars ?? 148);
export const CAPTION_MAX_VISUAL_CHARS = Number(SCRIPT_LINT_SSOT.maxClauseVisualChars ?? 22);
export const CAPTION_ASCII_WEIGHT = Number(SCRIPT_LINT_SSOT.asciiVisualWeight ?? 0.55);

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

export const MAX_CONSECUTIVE_TEMPLATE_SHOTS = 2;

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
  const pid = resolveSegmentParentId(seg).toUpperCase();
  return index === 0 || id === 'S01' || id.startsWith('S01-') || id.startsWith('S01_') || pid === 'S01' || seg?.role === 'action_hook';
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
    const maxSec = opening ? rule.openingMaxSec : rule.maxSec;
    if (dur < minSec - 1e-6) {
      blockers.push(`${segId}（${rule.label}）：时长 ${dur.toFixed(1)}s 低于护栏下限 ${minSec}s（防走马灯鬼畜闪切）`);
    } else if (dur > maxSec + 1e-6) {
      blockers.push(`${segId}（${rule.label}）：时长 ${dur.toFixed(1)}s 超过护栏上限 ${maxSec}s（复杂数据段应拆出 bridge_data 子镜）`);
    }
    if (visualType === 'stock_broll' || visualType === 'pexels_bridge') {
      blockers.push(`${segId}（${rule.label}）：严禁使用免费环境素材库（${visualType}）冒充案件证据视频`);
    }
    if (!VIDEO_TRANSITION_TYPES.has(visualType) && visualType) {
      blockers.push(`${segId}（${rule.label}）：visualType 必须为真实视频类型（当前为 "${visualType}"）`);
    }
  } else if (shotRole === 'bridge_data') {
    // 收尾减法空镜（role === 'outro'）或标准 bridge_data：5.5s..14.0s
    if (dur < rule.minSec - 1e-6) {
      blockers.push(`${segId}（${rule.label}）：时长 ${dur.toFixed(1)}s 低于护栏下限 ${rule.minSec}s（须守住短句纯阅读 >= 4.0s）`);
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
    if (dur < rule.minSec - 1e-6) {
      blockers.push(`${segId}（${rule.label}）：时长 ${dur.toFixed(1)}s 低于护栏下限 ${rule.minSec}s`);
    } else if (dur > rule.maxSec + 1e-6) {
      blockers.push(`${segId}（${rule.label}）：时长 ${dur.toFixed(1)}s 超过护栏上限 ${rule.maxSec}s`);
    }
  }

  return { ok: blockers.length === 0, blockers, warnings };
}

/**
 * 校验逐段素材覆盖表（素材/asset-coverage.json，兼容母分镜粒度与三级子分镜粒度）
 */
export function validateAssetCoverage(coverage, { profile = 'investigation', durationTier = '', minRealMotionRatio = 0.5 } = {}) {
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
      segmentCount: 0,
      gaps: [],
      blockers,
      warnings,
    };
  }

  let totalDurationSec = Number(coverage?.totalDurationSec || 0);
  if (!Number.isFinite(totalDurationSec) || totalDurationSec <= 0) {
    totalDurationSec = segments.reduce((sum, s) => sum + Math.max(0, Number(s?.durationSec || 0)), 0);
  }

  const seenRealAssets = new Set();
  let realMotionSec = 0;
  let realFootageCount = 0;
  let fallbackVideoCount = 0;
  const gaps = [];
  let consecutiveTemplates = [];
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

    // 制度 2：无视频画布/静态原件/模板子镜最多连续 2 个，第 3 个必须切回视频类子镜换气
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
          `模板/无视频画布镜头严禁连续 3 个挨着用（命中：${consecutiveTemplates.join(' → ')}），第 3 个必须切回视频类子镜（evidence_video / bridge_data）换气`,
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

    if ((visualType === 'pexels_bridge' || visualType === 'stock_broll') && (Boolean(seg.isEvidence) || seg.role === 'evidence')) {
      blockers.push(`${segId}：免费素材库只做备选环境转场，严禁充当案件证据`);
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

  for (const [pid, info] of parentGroups.entries()) {
    const count = info.subIds.length;
    const sec = info.totalSec;
    const isS01 = pid.toUpperCase() === 'S01';
    if (sec > PARENT_SHOT_MAX_DURATION_SEC + 1e-6) {
      blockers.push(
        `母分镜 ${pid} 总时长 ${sec.toFixed(1)}s 超过 ${PARENT_SHOT_MAX_DURATION_SEC}s 硬上限，必须在写 script.json 时拆成两个母分镜`,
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
  const isLongForm = tier === 'T3' || tier === 'T4' || totalDurationSec >= 180;

  const hasRealSearchLog =
    (Array.isArray(coverage?.realVideoSearchLog) && coverage.realVideoSearchLog.length > 0) ||
    Boolean(String(coverage?.realVideoSearchNote || '').trim());
  if (realFootageCount === 0 && fallbackVideoCount > 0 && !hasRealSearchLog) {
    blockers.push(
      '必须先搜索真实查证视频并留痕：当前全片无 real_footage 且缺少 realVideoSearchLog 查证检索留痕（不得跳过真实素材直接全用生成视频或免费素材库）',
    );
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
  const hits = [];
  for (const rule of SPOKEN_SCRIPT_STYLE_RULES) {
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

/**
 * 0 费用口播听感门禁（LS01–LS12，与 Python tts_doubao_engine.py 共享 script-lint-rules.json 单一事实源）。
 * 注意：本函数保留缺失 schema_version 默认按 1 的兜底，但所有入口调用方（CLI / QA / 合成引擎）
 * 必须先经过 resolveScriptSchema(script, topicDirName) 校验版本号与历史白名单。
 * - schema_version >= 2 (v2)：LS08–LS12 硬阻断；
 * - 无版本号或 < 2 (v1)：LS08–LS11 降级为告警，LS12 跳过并输出 legacy_schema_v1 警告。
 */
export function checkScriptListenability(scriptData, options = {}) {
  const cfg = LISTENABILITY_CONFIG;
  const schemaVersion =
    options?.schemaVersion !== undefined && options?.schemaVersion !== null
      ? Number(options.schemaVersion)
      : Number(scriptData?.schema_version || 1);
  const isV2 = schemaVersion >= 2;
  const segs = Array.isArray(scriptData?.segments) ? scriptData.segments : [];
  const entries = segs
    .map((s, idx) => ({
      shotId: String(s?.shot_id || s?.id || `S${String(idx + 1).padStart(2, '0')}`),
      text: String(s?.display_text || s?.text || s?.narration || '').trim(),
      ttsText: String(s?.tts_text || s?.display_text || s?.text || '').trim(),
      factIds: Array.isArray(s?.fact_ids) ? s.fact_ids : null,
      factExempt: s?.fact_exempt !== undefined && s?.fact_exempt !== null ? String(s.fact_exempt).trim() : '',
    }))
    .filter((e) => Boolean(e.text));

  const stripPunct = (str) =>
    String(str || '').replace(/[\s，。！？；：、,.!?;:（）()【】《》“”"'‘’—…·\-]+/g, '');
  const clauseSplitRe = /(?:[。！？!?；;，、：\n]|(?<!\d),(?!\d))+/;

  let openingAcc = '';
  let openingNetChars = 0;
  const openingLimit = Number(SCRIPT_LINT_SSOT.openingCheckNetChars || 195);
  for (const e of entries) {
    if (openingNetChars < openingLimit) {
      openingAcc += (openingAcc ? ' ' : '') + e.text;
      openingNetChars += stripPunct(e.text).length;
    }
  }

  const fullText = entries.map((e) => e.text).join('\n');
  const totalNetChars = stripPunct(fullText).length;
  const blockers = [];
  const warnings = [];

  // LS01: 逗号占比
  const commaCount = (fullText.match(/，/g) || []).length;
  const periodLikeCount = (fullText.match(/[。！？]/g) || []).length;
  const denom = commaCount + periodLikeCount;
  const commaRatio = denom > 0 ? Math.round((commaCount / denom) * 1000) / 1000 : 1;
  const minNet = Number(cfg.minNetCharsForCommaRatio ?? 200);
  const minBlock = Number(cfg.minCommaRatioBlock ?? 0.4);
  const minWarn = Number(cfg.minCommaRatioWarn ?? 0.55);
  if (totalNetChars >= minNet && denom > 0) {
    if (commaRatio < minBlock) {
      blockers.push(
        `[听感红线 LS01_COMMA_RATIO] 全片逗号占比 ${commaRatio.toFixed(2)}（，=${commaCount} / 句末=${periodLikeCount}）< ${minBlock.toFixed(2)} 阻断线，存在严重电报结巴腔`,
      );
    } else if (commaRatio < minWarn) {
      warnings.push(
        `[听感提示 LS01_COMMA_RATIO] 全片逗号占比 ${commaRatio.toFixed(2)}（，=${commaCount} / 句末=${periodLikeCount}）< ${minWarn.toFixed(2)} 建议线`,
      );
    }
  }

  // LS02: 句号劈断半句
  const midPatterns = (cfg.midClausePeriodPatterns || []).map((p) => new RegExp(p, 'g'));
  const midHits = [];
  for (const e of entries) {
    for (const pat of midPatterns) {
      pat.lastIndex = 0;
      let m;
      while ((m = pat.exec(e.text)) !== null) {
        const s0 = Math.max(0, m.index - 6);
        const s1 = Math.min(e.text.length, m.index + m[0].length + 8);
        midHits.push(`${e.shotId}:「${e.text.slice(s0, s1)}」`);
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

  // LS03: 单段百分比上限
  const maxPctBlock = Number(cfg.maxPctPerSegmentBlock ?? 4);
  const maxPctWarn = Number(cfg.maxPctPerSegmentWarn ?? 3);
  let maxPctPerSegment = 0;
  for (const e of entries) {
    const pcts = e.text.match(/\d+(?:\.\d+)?%/g) || [];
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

  // LS04: 人设模板句复读
  const personaPhrases = Array.isArray(cfg.personaTemplatePhrases) ? cfg.personaTemplatePhrases : [];
  const maxSameBlock = Number(cfg.maxSamePersonaPhraseBlock ?? 1);
  const maxTotalBlock = Number(cfg.maxTotalPersonaPhraseBlock ?? 3);
  const maxTotalWarn = Number(cfg.maxTotalPersonaPhraseWarn ?? 2);
  let totalPersonaHits = 0;
  const dupPhrases = [];
  for (const ph of personaPhrases) {
    const cnt = ph ? fullText.split(ph).length - 1 : 0;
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

  // LS05: 学术论文报幕腔
  const citPatterns = (cfg.citationPreamblePatterns || []).map((p) => new RegExp(p, 'gi'));
  const citHits = [];
  for (const e of entries) {
    for (const pat of citPatterns) {
      pat.lastIndex = 0;
      let m;
      while ((m = pat.exec(e.text)) !== null) {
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

  // LS06: 口播英文缩写警告
  const acronyms = Array.isArray(cfg.spokenAcronymWarnList) ? cfg.spokenAcronymWarnList : [];
  const acronymHits = [];
  if (acronyms.length > 0) {
    const acrRe = new RegExp(`(?<![A-Za-z])(${acronyms.map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![A-Za-z])`, 'g');
    for (const e of entries) {
      let m;
      while ((m = acrRe.exec(e.text)) !== null) {
        acronymHits.push(`${e.shotId}:${m[1]}`);
      }
    }
  }
  if (acronymHits.length > 0) {
    warnings.push(
      `[听感提示 LS06_SPOKEN_ACRONYM] 口播出现难懂英文缩写（建议译为中文大白话）：${acronymHits.slice(0, 8).join('、')}`,
    );
  }

  // LS07: 开场 30 秒裸念绝对日期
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

  const pushV2BlockOrWarn = (msg) => {
    if (isV2) blockers.push(msg);
    else warnings.push(msg.replace('[听感红线 ', '[听感提示(v1降级) '));
  };

  // LS08: 设问密度与段首前 4 字窗口复读
  const totalSegs = entries.length;
  const qMinSegs = Number(cfg.questionSegRatioMinSegments ?? 6);
  const qWarn = Number(cfg.questionSegRatioWarn ?? 0.25);
  const qBlock = Number(cfg.questionSegRatioBlock ?? 0.34);
  const questionSegCount = entries.filter((e) => /[？?]/.test(e.text)).length;
  const questionSegRatio = totalSegs > 0 ? Math.round((questionSegCount / totalSegs) * 1000) / 1000 : 0;
  if (totalSegs >= qMinSegs) {
    if (questionSegRatio > qBlock) {
      pushV2BlockOrWarn(
        `[听感红线 LS08_QUESTION_RATIO] 全片含问号段占比 ${questionSegRatio.toFixed(2)}（${questionSegCount}/${totalSegs}）> ${qBlock.toFixed(2)} 阻断线，设问过多易显套路化`,
      );
    } else if (questionSegRatio > qWarn) {
      warnings.push(
        `[听感提示 LS08_QUESTION_RATIO] 全片含问号段占比 ${questionSegRatio.toFixed(2)}（${questionSegCount}/${totalSegs}）> ${qWarn.toFixed(2)} 告警线`,
      );
    }
  }
  const openerLen = Number(cfg.openerPrefixLen ?? 4);
  const openerWin = Number(cfg.openerRepeatWindow ?? 4);
  const openerWarn = Number(cfg.openerRepeatWarn ?? 2);
  const openerBlock = Number(cfg.openerRepeatBlock ?? 3);
  const prefixes = entries.map((e) => stripPunct(e.text).slice(0, openerLen));
  const openerRepeats = [];
  for (let i = 0; i < prefixes.length; i++) {
    if (prefixes[i].length < openerLen) continue;
    for (let j = i + 1; j <= Math.min(prefixes.length - 1, i + openerWin); j++) {
      if (prefixes[i] === prefixes[j]) {
        openerRepeats.push(`${entries[i].shotId}/${entries[j].shotId}:「${prefixes[i]}」`);
      }
    }
  }
  if (openerRepeats.length >= openerBlock) {
    pushV2BlockOrWarn(
      `[听感红线 LS08_OPENER_REPEAT] 相邻 ${openerWin} 段内段首前 ${openerLen} 字重复 ${openerRepeats.length} 次（阻断线 ≥ ${openerBlock}）：${openerRepeats.slice(0, 5).join(' / ')}`,
    );
  } else if (openerRepeats.length >= openerWarn) {
    warnings.push(
      `[听感提示 LS08_OPENER_REPEAT] 相邻 ${openerWin} 段内段首前 ${openerLen} 字重复 ${openerRepeats.length} 次：${openerRepeats.join(' / ')}`,
    );
  }

  // LS09: 段长变速（打破匀速模具）
  const pacingMinSegs = Number(cfg.pacingMinSegments ?? 8);
  const pacingCvBlock = Number(cfg.pacingCvBlock ?? 0.12);
  const pacingMinShortBlock = Number(cfg.pacingMinShortCharsBlock ?? 95);
  const pacingCvWarn = Number(cfg.pacingCvWarn ?? 0.16);
  const segNetLengths = entries.map((e) => stripPunct(e.text).length);
  const meanSegLen = totalSegs > 0 ? segNetLengths.reduce((a, b) => a + b, 0) / totalSegs : 0;
  const varianceSegLen = totalSegs > 0
    ? segNetLengths.reduce((acc, v) => acc + (v - meanSegLen) ** 2, 0) / totalSegs
    : 0;
  const pacingCv = meanSegLen > 0 ? Math.round((Math.sqrt(varianceSegLen) / meanSegLen) * 1000) / 1000 : 0;
  const minSegNetChars = segNetLengths.length > 0 ? Math.min(...segNetLengths) : 0;
  if (totalSegs >= pacingMinSegs) {
    if (pacingCv < pacingCvBlock && minSegNetChars > pacingMinShortBlock) {
      pushV2BlockOrWarn(
        `[听感红线 LS09_PACING_VARIANCE] 段长变异系数 cv=${pacingCv.toFixed(3)} < ${pacingCvBlock} 且最短段 ${minSegNetChars} 净字 > ${pacingMinShortBlock}，存在明显匀速模具感（请安排 2–4 段 56–75 字短段）`,
      );
    } else if (pacingCv < pacingCvWarn) {
      warnings.push(
        `[听感提示 LS09_PACING_VARIANCE] 段长变异系数 cv=${pacingCv.toFixed(3)} < ${pacingCvWarn}（最短段 ${minSegNetChars} 净字），建议拉开长短段变速`,
      );
    }
  }

  // LS10: 同一机构冠名复读（静态词表 + 后缀正则）与直译词
  const instList = Array.isArray(cfg.institutions) ? cfg.institutions.filter(Boolean) : [];
  const instSuffixStr = String(cfg.institutionSuffixPattern || '').trim();
  const instSuffixRe = instSuffixStr ? new RegExp(instSuffixStr, 'g') : null;
  const instCounts = Object.create(null);
  const sortedInsts = [...instList].sort((a, b) => b.length - a.length);
  for (const e of entries) {
    let masked = e.text;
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
    if (cnt >= instBlock) {
      pushV2BlockOrWarn(
        `[听感红线 LS10_INSTITUTION_REPEAT] 机构「${name}」全片冠名复读 ${cnt} 次（阻断线 ≥ ${instBlock}），二次提及请改用代称`,
      );
    } else if (cnt >= instWarn) {
      warnings.push(
        `[听感提示 LS10_INSTITUTION_REPEAT] 机构「${name}」全片出现 ${cnt} 次（告警线 ≥ ${instWarn}），建议二次指代降重`,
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
      while ((m = pat.exec(e.text)) !== null) {
        transHits.push(`${e.shotId}:「${m[0]}」`);
      }
    }
  }
  if (transHits.length > 0) {
    pushV2BlockOrWarn(
      `[听感红线 LS10_TRANSLATIONESE] 检测到 ${transHits.length} 处直译/公文腔表达：${transHits.slice(0, 5).join(' / ')}`,
    );
  }

  // LS11: 外币失锚
  const weakCurrStr = String(cfg.foreignCurrencyWeakPattern || '').trim();
  const strongCurrStr = String(cfg.foreignCurrencyStrongPattern || '').trim();
  const weakCurrRe = weakCurrStr ? new RegExp(weakCurrStr, 'g') : null;
  const strongCurrRe = strongCurrStr ? new RegExp(strongCurrStr, 'g') : null;
  const rmbAnchorRes = (Array.isArray(cfg.rmbAnchorTerms) ? cfg.rmbAnchorTerms : []).map((p) => new RegExp(p));
  const hasRmbAnchor = (txt) => rmbAnchorRes.some((re) => re.test(txt));
  const weakCurrHits = [];
  const strongCurrHits = [];
  for (let i = 0; i < entries.length; i++) {
    const winText = entries[i].text + (i + 1 < entries.length ? '\n' + entries[i + 1].text : '');
    const anchored = hasRmbAnchor(winText);
    if (anchored) continue;
    if (weakCurrRe) {
      weakCurrRe.lastIndex = 0;
      let m;
      while ((m = weakCurrRe.exec(entries[i].text)) !== null) {
        weakCurrHits.push(`${entries[i].shotId}:「${m[0]}」`);
      }
    }
    if (strongCurrRe) {
      strongCurrRe.lastIndex = 0;
      let m;
      while ((m = strongCurrRe.exec(entries[i].text)) !== null) {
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

  // LS12: 事实增益（仅 v2；v1 跳过并输出 legacy_schema_v1 警告）
  let ls12Violations = 0;
  if (!isV2) {
    warnings.push(
      '[听感提示 legacy_schema_v1] script.json 未声明 schema_version: 2，LS08–LS11 已降级为告警且跳过 LS12 事实增益校验',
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
          const prevNums = extractNums(entries[i - 1].text);
          const curNums = extractNums(e.text);
          const hasNewNum = [...curNums].some((n) => !prevNums.has(n));
          if (!hasNewNum) {
            blockers.push(
              `[${e.shotId}][听感红线 LS12_FACT_GAIN] 与上一段 ${entries[i - 1].shotId} 的 fact_ids 完全相同（${curKey}）且无新增阿拉伯数字，存在水词复述`,
            );
            ls12Violations += 1;
          }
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
      questionSegCount,
      questionSegRatio,
      openerRepeatCount: openerRepeats.length,
      pacingCv,
      minSegNetChars,
      maxInstitutionCount: maxInstCount,
      maxInstitutionName: maxInstName,
      translationeseCount: transHits.length,
      weakCurrencyUnanchoredCount: weakCurrHits.length,
      strongCurrencyUnanchoredCount: strongCurrHits.length,
      ls12Violations,
    },
  };
}

/**
 * 校验阶段 0.5 口语转译台账（文案/vernacular-ledger.json）：
 * 1. 每条 fact_id 必须存在于 research-dossier.json 的 facts[].fact_id；
 * 2. plain_conclusion 不得命中 LS10 直译词表；
 * 3. visual_only_terms 中的词（排除 spoken_allowlist）不得出现在任何分镜 tts_text 中。
 */
export function validateVernacularLedger(ledger, dossier = null, scriptData = null) {
  const blockers = [];
  const warnings = [];
  const cfg = LISTENABILITY_CONFIG;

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
  }

  if (scriptData && Array.isArray(scriptData.segments) && visualOnlySet.size > 0) {
    for (const [idx, seg] of scriptData.segments.entries()) {
      const sid = String(seg?.id || seg?.shot_id || `S${String(idx + 1).padStart(2, '0')}`);
      const tts = String(seg?.tts_text || seg?.display_text || '');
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
