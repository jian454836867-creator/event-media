/**
 * 子分镜底座纯函数度量与时间轴调度器（零浏览器/Three.js 依赖，供 Remotion 组件与 Node QA 门禁共享同一事实源）
 */

export interface SourceCreditLayoutInput {
  source: string;
  date?: string;
  tag?: string;
  /** 容器最大像素总宽（全局单一事实源锁定 780px） */
  maxWidth?: number;
  /** 标准字号（默认 20px） */
  baseFontSize?: number;
  /** 临近超宽时的最小微缩字号（默认 17px） */
  minFontSize?: number;
}

export interface SourceCreditLayoutResult {
  label: string;
  fullText: string;
  fontSize: number;
  estimatedWidth: number;
  maxWidth: number;
  isShrunk: boolean;
  overflows: boolean;
}

const CJK_FULLWIDTH_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
const NARROW_ASCII_RE = /^[ilI1.,:;|!'`()\[\]]$/;
const UPPER_ASCII_RE = /^[A-Z]$/;
const WIDE_SYMBOL_RE = /^[WM@%—·…]$/;

/**
 * 确定性视觉像素宽度估算（PingFang SC / -apple-system, fontWeight 500–600）
 */
export function estimateVisualTextWidth(text: string, fontSizePx: number): number {
  if (!text || fontSizePx <= 0) return 0;
  let ems = 0;
  for (const ch of Array.from(text)) {
    if (ch === ' ') {
      ems += 0.32;
    } else if (CJK_FULLWIDTH_RE.test(ch)) {
      ems += 1.02;
    } else if (NARROW_ASCII_RE.test(ch)) {
      ems += 0.36;
    } else if (WIDE_SYMBOL_RE.test(ch)) {
      ems += 0.82;
    } else if (UPPER_ASCII_RE.test(ch)) {
      ems += 0.68;
    } else {
      ems += 0.58;
    }
  }
  return ems * fontSizePx;
}

/**
 * 计算 <SourceCredit> 在 maxWidth: 780 下的自适应字号与超宽判定：
 * - 总估算宽度 <= maxWidth - 30（750px）时保持 20px；
 * - 临近 750px..780px 时平滑微缩字号至 17–19.5px，绝不静默截断末尾年份；
 * - 若缩至 17px 仍超出 maxWidth（780px），标记 overflows = true 触发预览红框告警与 QA 静态阻断。
 */
export function computeSourceCreditLayout({
  source,
  date,
  tag,
  maxWidth = 780,
  baseFontSize = 20,
  minFontSize = 17,
}: SourceCreditLayoutInput): SourceCreditLayoutResult {
  const cleanSource = String(source ?? '').trim();
  const cleanDate = String(date ?? '').trim();
  const cleanTag = String(tag ?? '').trim();
  const label = [cleanSource, cleanDate].filter(Boolean).join(' · ');
  const fullText = cleanSource ? `来源：${label}` : '';

  if (!cleanSource) {
    return {
      label: '',
      fullText: '',
      fontSize: baseFontSize,
      estimatedWidth: 0,
      maxWidth,
      isShrunk: false,
      overflows: false,
    };
  }

  // 外层 padding: '7px 14px' (28px) + 左右 1px border (2px) = 30px
  // 若含 tag：padding '2px 7px' (14px) + 16px 字号 tag 宽 + flex gap 10px
  const tagChrome = cleanTag ? 14 + Math.ceil(estimateVisualTextWidth(cleanTag, 16)) + 10 : 0;
  const chromeWidth = 30 + tagChrome;
  const unitTextEm = Math.max(0.1, estimateVisualTextWidth(fullText, 1));
  const softLimit = Math.max(120, maxWidth - 30); // 750px @ maxWidth=780

  const baseTotal = Math.ceil(chromeWidth + unitTextEm * baseFontSize);
  let fontSize = baseFontSize;
  let isShrunk = false;

  if (baseTotal > softLimit) {
    const availForText = Math.max(40, softLimit - chromeWidth);
    const idealSize = Math.floor((availForText / unitTextEm) * 2) / 2; // 0.5px 步进确定性量化
    fontSize = Math.max(minFontSize, Math.min(baseFontSize, idealSize));
    isShrunk = fontSize < baseFontSize;
  }

  const estimatedWidth = Math.ceil(chromeWidth + unitTextEm * fontSize);
  return {
    label,
    fullText,
    fontSize,
    estimatedWidth,
    maxWidth,
    isShrunk,
    overflows: estimatedWidth > maxWidth,
  };
}

export interface LoopPassWindow {
  readonly index: number;
  readonly from: number;
  readonly durationInFrames: number;
  readonly fadeIn: number;
  readonly fadeOut: number;
  readonly step: number;
}

export interface LoopScheduleResult {
  readonly playableFrames: number;
  readonly crossfadeFrames: number;
  readonly step: number;
  readonly canLoop: boolean;
  readonly passes: readonly LoopPassWindow[];
}

/**
 * 统一计算视频交叉淡化无缝循环排期：
 * 严格按 playableFrames = clipDurationInFrames - startFrom 计算真实可播帧数，
 * 根治带 startFrom 裁切时手写循环提前撞 EOF 冻帧的问题。
 */
export function computeLoopSchedule(params: {
  clipDurationInFrames?: number;
  startFrom?: number;
  crossfadeInFrames?: number;
  targetDurationInFrames: number;
}): LoopScheduleResult {
  const startFrom = Math.max(0, Math.round(params.startFrom ?? 0));
  const rawClip = params.clipDurationInFrames !== undefined ? Math.round(params.clipDurationInFrames) : 0;
  const playableFrames = rawClip > startFrom ? rawClip - startFrom : 0;
  const crossfadeFrames = Math.max(0, Math.round(params.crossfadeInFrames ?? 12));
  const step = playableFrames > crossfadeFrames ? playableFrames - crossfadeFrames : 0;
  const canLoop = playableFrames > 0 && step > 0 && step >= crossfadeFrames;
  const target = Math.max(1, Math.round(params.targetDurationInFrames));

  if (!canLoop) {
    return {
      playableFrames,
      crossfadeFrames,
      step: 0,
      canLoop: false,
      passes: [],
    };
  }

  const count = Math.max(1, Math.ceil(target / step));
  const passes: LoopPassWindow[] = Array.from({ length: count }, (_, i) => ({
    index: i,
    from: i * step,
    durationInFrames: playableFrames,
    fadeIn: i === 0 ? 0 : crossfadeFrames,
    fadeOut: crossfadeFrames,
    step,
  }));

  return {
    playableFrames,
    crossfadeFrames,
    step,
    canLoop: true,
    passes,
  };
}

/**
 * 尾部安全夹紧：强制将荧光笔起扫帧夹紧在 <= shotDuration - strokeDur - minTailReadFrames，
 * 保证划完后至少留足 16f 清晰阅读期再进入退场淡出。
 */
export function clampHighlightTiming(params: {
  at: number;
  strokeDur: number;
  shotDuration: number;
  minTailReadFrames?: number;
}): { at: number; dur: number } {
  const safeShotDur = Math.max(1, Math.round(params.shotDuration));
  const minTail = Math.max(0, Math.round(params.minTailReadFrames ?? 16));
  const dur = Math.max(6, Math.min(Math.max(6, safeShotDur - 4), Math.round(params.strokeDur)));
  const maxStart = Math.max(0, safeShotDur - dur - minTail);
  const clampedAt = Math.max(0, Math.min(maxStart, Math.round(params.at)));
  return { at: clampedAt, dur };
}

/**
 * 在按 frame 升序排列的关键帧序列中定位包含目标 frame 的区间 [a, b]。
 * 短序列（<=8）直接顺序扫描，长序列使用二分查找，与原线性遍历语义完全等价。
 */
export function findKeyframeSegment<T extends { frame: number }>(
  keys: readonly T[],
  frame: number,
): [T, T] {
  const n = keys.length;
  if (n <= 1 || frame <= keys[0].frame) return [keys[0], keys[0]];
  if (frame >= keys[n - 1].frame) return [keys[n - 1], keys[n - 1]];
  if (n <= 8) {
    for (let i = 0; i < n - 1; i++) {
      if (frame >= keys[i].frame && frame <= keys[i + 1].frame) {
        return [keys[i], keys[i + 1]];
      }
    }
    return [keys[0], keys[n - 1]];
  }
  let lo = 0;
  let hi = n - 2;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (frame < keys[mid].frame) {
      hi = mid - 1;
    } else if (frame > keys[mid + 1].frame) {
      lo = mid + 1;
    } else {
      // 遇到同帧跳切（如两个相邻关键帧 frame 相同）时向左回退定位最小下标区间，与线性 for-break 100% 等价
      let idx = mid;
      while (idx > 0 && frame >= keys[idx - 1].frame && frame <= keys[idx].frame) {
        idx -= 1;
      }
      return [keys[idx], keys[idx + 1]];
    }
  }
  return [keys[0], keys[n - 1]];
}

/** 1920 映射坐标系下可单屏同框全包的最大纵向跨度（供 EvidenceShot 与 QA 门禁共享单一事实源） */
export const EVIDENCE_MAX_SINGLE_VIEW_SPAN_Y = 460;

export interface EvidenceBoxInput {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface EvidenceFocusSpanAnalysis {
  readonly scaleTo1920: number;
  readonly hlSpanY: number;
  readonly unionSpanY: number;
  readonly verticalGap: number;
  readonly focusDragsOverLimit: boolean;
  readonly includeFocusInFraming: boolean;
}

/**
 * 分析 EvidenceShot 的 focusBox 与 highlights[] 在 1920 坐标系下的纵向跨度关系：
 * 若 highlights[] 本身可单屏容纳（<= maxSingleViewSpanY），但加入了与其垂直脱节的远距 focusBox
 * 导致并集跨度越界并诱发 Mode A 过度放大裁切，则判定 focusDragsOverLimit = true。
 */
export function analyzeEvidenceFocusSpan(
  focusBox: EvidenceBoxInput | null | undefined,
  highlightBoxes: readonly EvidenceBoxInput[],
  pageW = 1440,
  maxSingleViewSpanY = EVIDENCE_MAX_SINGLE_VIEW_SPAN_Y,
): EvidenceFocusSpanAnalysis {
  const scaleTo1920 = 1920 / Math.max(320, pageW);
  const scaleY = (b: EvidenceBoxInput) => {
    const y = b.y * scaleTo1920;
    const h = Math.max(36, b.h * scaleTo1920);
    return { minY: y, maxY: y + h };
  };

  const hlRanges = highlightBoxes.map(scaleY);
  const hasHighlights = hlRanges.length > 0;
  const hlMinY = hasHighlights ? Math.min(...hlRanges.map((r) => r.minY)) : 0;
  const hlMaxY = hasHighlights ? Math.max(...hlRanges.map((r) => r.maxY)) : 0;
  const hlSpanY = hasHighlights ? hlMaxY - hlMinY : 0;

  if (!focusBox) {
    return {
      scaleTo1920,
      hlSpanY,
      unionSpanY: hlSpanY,
      verticalGap: 0,
      focusDragsOverLimit: false,
      includeFocusInFraming: false,
    };
  }

  const fRange = scaleY(focusBox);
  const allMinY = hasHighlights ? Math.min(fRange.minY, hlMinY) : fRange.minY;
  const allMaxY = hasHighlights ? Math.max(fRange.maxY, hlMaxY) : fRange.maxY;
  const unionSpanY = hasHighlights ? allMaxY - allMinY : 0;
  const verticalGap = hasHighlights
    ? Math.max(0, hlMinY - fRange.maxY, fRange.minY - hlMaxY)
    : 0;
  const focusDragsOverLimit =
    hasHighlights &&
    hlSpanY <= maxSingleViewSpanY &&
    unionSpanY > maxSingleViewSpanY &&
    verticalGap > 120;

  return {
    scaleTo1920,
    hlSpanY,
    unionSpanY,
    verticalGap,
    focusDragsOverLimit,
    includeFocusInFraming: !focusDragsOverLimit,
  };
}
