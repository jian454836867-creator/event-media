/**
 * 深度调查模式（Investigation Profile）单一事实源契约与纯函数校验器
 *
 * 供以下上下游共同复用（禁止重复维护正则或阈值）：
 *  - tools/topic-radar/gates.mjs（选题阶段开场黑名单拦截）
 *  - tools/qa/pre-deliver-qa.mjs（归档前脚本黑名单、素材覆盖率、纯阅读时长、克制音效校验）
 */

export const VALID_PROFILES = /** @type {const} */ (['promo', 'investigation']);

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
 * 覆盖：
 *  1. 你付的 X 块到底买到了什么
 *  2. 贵出来的钱去了哪
 *  3. 这笔账怎么算
 *  4. 把公开资料摊开一笔一笔看
 *  5. 先别急，这不能直接判给…
 *  6. 我们要先看 X 再看 Y（路线预告）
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
    pattern: /先别急(?:[，,]?\s*(?:这不能直接判给|别急着下结论))?/,
  },
  {
    id: 'OB06_ROADMAP_PREVIEW',
    label: '禁用「我们要先看 X 再看 Y」路线预告',
    pattern: /(?:我们要?|要看清这件事[，,]?\s*)先看.{1,24}再看/,
  },
];

export const OPENING_BLACKLIST_PATTERNS = OPENING_BLACKLIST_RULES.map((r) => r.pattern);

/**
 * 检查一段开场文本（或前 30 秒口播拼接文本）是否命中 6 条句式黑名单
 */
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

/**
 * 真实视频三源严格优先级（单一事实源）：
 *  1. 首选（P1）：real_footage —— 真实搜索到的查证视频 / 官方发布会 / 新闻现场 / 实测原片 / 用户实拍（必须先搜，必须留痕）
 *  2. 次选（P2）：ai_video —— 大模型生成电影级视频（需记录检索留痕 + fallbackReason + prompt + model）
 *  3. 备选（P3）：stock_broll / pexels_bridge —— 免费可商用素材库（仅作环境/节奏转场，严禁冒充案件证据，必须留痕）
 */
export const VIDEO_SOURCE_PRIORITY = /** @type {const} */ (['real_footage', 'ai_video', 'stock_broll']);

/** 严格界定：只有真实实拍/查证动态影像计入案件真实动态占比 */
export const REAL_MOTION_VISUAL_TYPES = new Set(['real_footage']);

/** 可作为开场抓眼球镜头及模板之间转场过渡的三源真实视频类型（实拍原片 / 免费可商用素材库 / 大模型生成视频） */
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
]);

export const MAX_CONSECUTIVE_TEMPLATE_SHOTS = 2;

export const AI_CONCEPT_DISCLAIMER_KEYWORD = 'AI 概念示意，非涉事实物';

/**
 * 校验逐段素材覆盖表（素材/asset-coverage.json）
 *
 * 期望结构：
 * {
 *   "profile": "investigation",
 *   "durationTier": "T3",
 *   "totalDurationSec": 360,
 *   "segments": [
 *     {
 *       "id": "S01",
 *       "durationSec": 18,
 *       "visualType": "real_footage", // real_footage | pexels_bridge | screenshot_pan | ai_still | ai_concept | particles | mg | image_to_mp4 | cutout | evidence_doc
 *       "assetPath": "素材/raw/unbox.mp4",
 *       "role": "action_hook", // action_hook | evidence | bridge | explanation | summary
 *       "isEvidence": false,
 *       "fromImage": false,
 *       "disclaimerLabel": ""
 *     }
 *   ]
 * }
 */
export function validateAssetCoverage(coverage, { profile = 'investigation', durationTier = '', minRealMotionRatio = 0.5 } = {}) {
  const blockers = [];
  const warnings = [];
  const segments = Array.isArray(coverage?.segments) ? coverage.segments : [];

  if (segments.length === 0) {
    return {
      ok: true,
      realMotionSec: 0,
      totalDurationSec: 0,
      realMotionRatio: 0,
      segmentCount: 0,
      gaps: [],
      blockers,
      warnings: ['asset-coverage.json 缺少 segments 列表'],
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

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i] || {};
    const segId = String(seg.id || `S${String(i + 1).padStart(2, '0')}`);
    const visualType = String(seg.visualType || '').trim();
    const dur = Math.max(0, Number(seg.durationSec || 0));
    const isEvidence = Boolean(seg.isEvidence) || seg.role === 'evidence';

    // 制度 1：开场首镜必须使用抓眼球的真实视频（首选真实查证视频 → 次选大模型生成视频 → 备选免费素材库）
    if (i === 0 && profile === 'investigation' && visualType && !VIDEO_TRANSITION_TYPES.has(visualType)) {
      blockers.push(`${segId}：开场画面必须使用真实视频抓眼球（首选 real_footage → 次选 ai_video → 备选 stock_broll），严禁纯模板开场`);
    }

    // 制度 2：模板/非视频镜头严禁连续 3 个挨着用，中间必须穿插真实视频转场
    if (visualType && VIDEO_TRANSITION_TYPES.has(visualType) && !seg.fromImage && !seg.isImageToMp4) {
      consecutiveTemplates = [];
    } else if (visualType) {
      consecutiveTemplates.push(segId);
      if (consecutiveTemplates.length > MAX_CONSECUTIVE_TEMPLATE_SHOTS) {
        blockers.push(
          `模板/非真实视频镜头严禁连续 3 个挨着用（命中：${consecutiveTemplates.join(' → ')}），中间必须插入真实视频（首选查证视频 → 次选生成视频 → 备选免费素材库）转场`,
        );
      }
    }

    // 制度 3：真实视频与替代视频必须留痕（sourceUrl / sourceNote / provenance / prompt / fallbackReason）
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

    if ((visualType === 'pexels_bridge' || visualType === 'stock_broll') && isEvidence) {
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

  const realMotionRatio = totalDurationSec > 0 ? realMotionSec / totalDurationSec : 0;
  const tier = String(durationTier || coverage?.durationTier || '').toUpperCase();
  const isLongForm = profile === 'investigation' && (tier === 'T3' || tier === 'T4' || totalDurationSec >= 180);

  // 制度 4：必须先找真实查证素材并留痕 —— 若全片零 real_footage 且未记录真实查证检索日志 realVideoSearchLog，直接阻塞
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

/**
 * 校验阅读时间预算清单（可写在 文案/reading-budget.json 或 asset-coverage.json 的 readingBudgets 字段）
 * 每条项支持：
 *  - kind: 'short_callout' | 'short_sentence' | 'evidence_doc' | 'final_equation'
 *  - id: string
 *  - pureReadSec?: number（或由 readyFrame + exitFrame + fps 自动换算）
 *  - totalSec?: number（或由 startFrame + exitFrame + fps 自动换算）
 *  - entranceFrames?: number
 */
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

    const pureReadSec = Number.isFinite(Number(item.pureReadSec))
      ? Number(item.pureReadSec)
      : Number.isFinite(Number(item.readyFrame)) && Number.isFinite(Number(item.exitFrame))
        ? (Number(item.exitFrame) - Number(item.readyFrame)) / fps
        : null;

    const totalSec = Number.isFinite(Number(item.totalSec))
      ? Number(item.totalSec)
      : Number.isFinite(Number(item.startFrame)) && Number.isFinite(Number(item.exitFrame))
        ? (Number(item.exitFrame) - Number(item.startFrame)) / fps
        : null;

    if (pureReadSec !== null && pureReadSec < rule.minReadSec) {
      blockers.push(
        `${id}（${rule.label}）：纯阅读时长 ${pureReadSec.toFixed(2)}s 低于硬门槛 ${rule.minReadSec}s`,
      );
    }

    if (rule.minTotalSec && totalSec !== null && totalSec < rule.minTotalSec) {
      blockers.push(
        `${id}（${rule.label}）：总停留时长 ${totalSec.toFixed(2)}s 低于硬门槛 ${rule.minTotalSec}s`,
      );
    }

    if (profile === 'investigation' && Number.isFinite(Number(item.entranceFrames))) {
      const ef = Number(item.entranceFrames);
      if (ef > INVESTIGATION_ENTRANCE_FRAMES.max) {
        warnings.push(
          `${id}（${rule.label}）：入场动效 ${ef}f 超过调查模式建议上限 ${INVESTIGATION_ENTRANCE_FRAMES.max}f（0.77s）`,
        );
      }
    }
  }

  return { ok: blockers.length === 0, count: items.length, blockers, warnings };
}

/**
 * 调查模式默认禁用的高频/吵闹音效关键词（punch / 逐字 tick / impact / 翻页）
 */
export const INVESTIGATION_BANNED_SFX_RE =
  /(?:^|[-_\s/])(punch|tick|typewriter|impact|boom|slam|page[-_]?turn|page[-_]?flip|paper[-_]?flip)(?:$|[-_\s./])/i;

/**
 * 校验调查模式 SFX 克制规范
 */
export function validateInvestigationSfx(assets = [], { profile = 'investigation' } = {}) {
  const blockers = [];
  const warnings = [];
  if (profile !== 'investigation' || !Array.isArray(assets) || assets.length === 0) {
    return { ok: true, checked: assets.length || 0, blockers, warnings };
  }

  for (const asset of assets) {
    if (!asset || asset.allowInInvestigation === true) continue;
    const probe = `${asset.file || ''} ${asset.id || ''} ${asset.role || ''} ${asset.query || ''}`;
    const m = probe.match(INVESTIGATION_BANNED_SFX_RE);
    if (m) {
      blockers.push(
        `调查模式默认禁用 ${m[1]} 类音效（命中：${asset.file || asset.id}）；仅保留极少量低音量数据提示音`,
      );
    }
  }

  return { ok: blockers.length === 0, checked: assets.length, blockers, warnings };
}
