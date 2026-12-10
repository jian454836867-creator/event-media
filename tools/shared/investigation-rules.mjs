/**
 * 深度调查模式（Investigation Profile）与三级子分镜架构单一事实源契约与纯函数校验器
 *
 * 供以下上下游共同复用（禁止重复维护正则或阈值）：
 *  - tools/topic-radar/gates.mjs（选题阶段开场黑名单拦截）
 *  - tools/qa/pre-deliver-qa.mjs（归档前脚本黑名单、子分镜时长护栏、素材覆盖率、纯阅读时长、克制音效校验）
 */

export const VALID_PROFILES = /** @type {const} */ (['promo', 'investigation']);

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
export const PARENT_SHOT_MAX_DURATION_SEC = 28.0;

/**
 * 判定当前选题应激活的制作模式：
 * - 显式指定 profile 时以显式为准
 * - T3 / T4 长片或来自 topic-radar 的非 T1 选题默认激活 investigation
 * - 其余（如 T1 产品宣传片 / 短视觉展示）默认走 promo
 */
export function resolveProjectProfile({ profile, durationTier, hasTopicBrief = false } = {}) {
  if (profile === 'investigation' || profile === 'promo') return profile;
  const tier = String(durationTier || '').toUpperCase();
  if (tier === 'T3' || tier === 'T4') return 'investigation';
  if (hasTopicBrief && tier !== 'T1') return 'investigation';
  return 'promo';
}

/**
 * 前 30 秒 6 条句式黑名单（单一事实源）
 */
export const OPENING_BLACKLIST_RULES = [
  {
    id: 'OB01_WHAT_YOU_PAID_FOR',
    label: '禁用「你付的 X 块到底买到了什么」',
    pattern: /那?你付的.{0,14}(?:到底|究竟)?买到了什么/,
  },
  {
    id: 'OB02_WHERE_EXTRA_MONEY_WENT',
    label: '禁用「贵出来的钱去了哪」',
    pattern: /(?:贵出来|多花|多付)的钱(?:到底)?去了哪/,
  },
  {
    id: 'OB03_HOW_TO_CALCULATE_BILL',
    label: '禁用「这笔账怎么算」',
    pattern: /这笔账(?:到底)?怎么算/,
  },
  {
    id: 'OB04_SPREAD_PUBLIC_DATA',
    label: '禁用「把公开资料摊开一笔一笔看」',
    pattern: /(?:我们)?把公开资料摊开.{0,10}(?:一笔一笔)?看/,
  },
  {
    id: 'OB05_DONT_RUSH_DISCLAIMER',
    label: '禁用「先别急，这不能直接判给…」',
    pattern: /先别急(?:[，,。！？!\s]*(?:这不能直接判给|别急着?下结论|下定论|给.{0,6}定性)|着下结论)/,
  },
  {
    id: 'OB06_ROADMAP_PREVIEW',
    label: '禁用「我们要先看 X 再看 Y」路线预告',
    pattern: /(?:我们要?|要看清这件事[，,]?\s*)先看[^。！？!?\n]{1,24}再看/,
  },
];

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

/** T1–T4 档位专属子分镜编排约束策略 */
export const TIER_SUBSHOT_POLICIES = Object.freeze({
  T1: {
    maxSubsPerParent: 2,
    maxEvidenceDocs: 1,
    recommendedParentRange: [4, 5],
    recommendedSubShotRange: [6, 8],
    requireChapters: false,
  },
  T2: {
    maxSubsPerParent: 3,
    maxEvidenceDocs: Infinity,
    recommendedParentRange: [8, 12],
    recommendedSubShotRange: [16, 24],
    requireChapters: false,
  },
  T3: {
    maxSubsPerParent: 3,
    maxEvidenceDocs: Infinity,
    recommendedParentRange: [14, 22],
    recommendedSubShotRange: [32, 50],
    requireChapters: false,
  },
  T4: {
    maxSubsPerParent: 3,
    maxEvidenceDocs: Infinity,
    recommendedParentRange: [25, 40],
    recommendedSubShotRange: [60, 90],
    requireChapters: true,
  },
});

function isOpeningShot(seg, index) {
  const id = String(seg?.id || '').toUpperCase();
  const pid = String(seg?.parentShotId || '').toUpperCase();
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
    if (profile === 'investigation') {
      blockers.push('asset-coverage.json 缺少非空 segments 列表');
    } else {
      warnings.push('asset-coverage.json 缺少 segments 列表');
    }
    return {
      ok: blockers.length === 0,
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

    // 子分镜角色时长护栏与边界校验
    if (shotRole) {
      const roleRes = validateSubShotRole(seg, i);
      blockers.push(...roleRes.blockers);
      warnings.push(...roleRes.warnings);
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

    // 统计母分镜拆分数量铁律（仅当显式声明了 parentShotId 时汇总该母分镜）
    if (seg.parentShotId) {
      const pid = String(seg.parentShotId).trim();
      const prev = parentGroups.get(pid) || { totalSec: 0, subIds: [] };
      prev.totalSec += dur;
      prev.subIds.push(segId);
      parentGroups.set(pid, prev);
    }

    // 制度 1：开场首镜必须使用抓眼球的真实视频，且严禁图转 MP4
    if (i === 0 && profile === 'investigation') {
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
      if (profile === 'investigation' && !hasProvenance) {
        blockers.push(`${segId}：真实查证视频必须留痕（请在 asset-coverage.json 登记 sourceUrl / sourceNote / provenance）`);
      }
    } else if (visualType === 'ai_video' || visualType === 'stock_broll' || visualType === 'pexels_bridge') {
      fallbackVideoCount += 1;
      if (profile === 'investigation' && !hasProvenance) {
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
  const hasSubShotMeta = segments.some((s) => Boolean(s?.shotRole || s?.parentShotId));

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
  const isLongForm = profile === 'investigation' && (tier === 'T3' || tier === 'T4' || totalDurationSec >= 180);

  const hasRealSearchLog =
    (Array.isArray(coverage?.realVideoSearchLog) && coverage.realVideoSearchLog.length > 0) ||
    Boolean(String(coverage?.realVideoSearchNote || '').trim());
  if (profile === 'investigation' && realFootageCount === 0 && fallbackVideoCount > 0 && !hasRealSearchLog) {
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

export const SPOKEN_SCRIPT_STYLE_RULES = [
  { id: 'SP01_ZONG_ER_YAN_ZHI', label: '禁用书面词「总而言之」', pattern: /总而言之/ },
  { id: 'SP02_ZONG_SHANG_SUO_SHU', label: '禁用书面词「综上所述」', pattern: /综上所述/ },
  { id: 'SP03_ZHI_DE_ZHU_YI', label: '禁用书面词「值得注意的是」', pattern: /值得注意的是/ },
  { id: 'SP04_BU_KE_FOU_REN', label: '禁用书面词「不可否认」', pattern: /不可否认/ },
  { id: 'SP05_SHUANG_REN_JIAN', label: '禁用陈词「双刃剑」', pattern: /双刃剑/ },
  { id: 'SP06_FU_NENG', label: '禁用黑话「赋能」', pattern: /赋能/ },
  { id: 'SP07_ZHUA_SHOU', label: '禁用黑话「抓手」', pattern: /抓手/ },
  { id: 'SP08_BI_HUAN', label: '禁用黑话「闭环」', pattern: /闭环/ },
  { id: 'SP09_IN_CONTEXT_OF', label: '禁用书面句式「在……的背景下」', pattern: /在[^。！？!?\n]{1,20}的背景下/ },
  { id: 'SP10_BU_JIN_RU_CI', label: '禁用书面词「不仅如此」', pattern: /不仅如此/ },
  { id: 'SP11_SHI_MU_YI_DAI', label: '禁用套话「让我们拭目以待」', pattern: /让我们拭目以待/ },
  { id: 'SP12_PAREN_ASIDE', label: '严禁在口播稿中出现括号补充说明', pattern: /[（(][^）)\n]{1,40}[）)]/ },
  { id: 'SP13_UNPRONOUNCEABLE_DOTS', label: '严禁输出「。。。」等无法发音的视觉符号', pattern: /。{2,}/ },
];

export function checkSpokenScriptStyle(text) {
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
  return { ok: hits.length === 0, hits };
}
