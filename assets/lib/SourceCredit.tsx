import React, { useMemo } from 'react';
import { Easing, getRemotionEnvironment, interpolate, useCurrentFrame } from 'remotion';
import { computeSourceCreditLayout } from './helpers/subshotMetrics';

export type SourceCreditProps = {
  /** 出处名称，如 "NeurIPS 2017 · arXiv:1706.03762" 或 "抖音开放平台官方文档" */
  source: string;
  /** 可选日期，如 "2026-12" 或 "2017" */
  date?: string;
  /** 可选性质标记，如 "AI 示意" | "脱敏演示" | "一手论文" */
  tag?: string;
  /**
   * 停靠位置：默认 bottom-left（bottom: 114, left: 76，位于字幕安全区上方，避开左上角 ShotHeader）；
   * 若左下角被画面主体占用可切 bottom-right（bottom: 114, right: 76）。
   * @deprecated 'top-left' 仅保留 TS 类型兼容，运行时自动映射到右下 { right: 76, bottom: 114 } 以防止遮挡左上角 ShotHeader。
   */
  placement?: 'bottom-left' | 'bottom-right' | 'top-left';
  /** 镜头总帧数，用于尾部平滑淡出 */
  duration?: number;
};

const CLAMP = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const CLAMP_OUT_QUAD = { ...CLAMP, easing: Easing.out(Easing.quad) } as const;
const CLAMP_IN_QUAD = { ...CLAMP, easing: Easing.in(Easing.quad) } as const;

export { computeSourceCreditLayout } from './helpers/subshotMetrics';

/**
 * 极克制来源角标组件（带视觉像素防截断自适应微缩 + 预览态超宽红框告警）：
 * - 默认停靠左下安全区（bottom: 114, left: 76, maxWidth: 780），严格位于 46px 字幕上方
 * - 估算 tag + "来源：" + source + date 总视觉像素宽度：临近 750px 时平滑微缩字号至 17–19.5px，绝不静默截断末尾年份
 * - 若缩至 17px 仍超出 780px，在预览态（非最终渲染）高亮红框告警，配合 pre-deliver-qa 静态阻断
 */
export const SourceCredit: React.FC<SourceCreditProps> = ({
  source,
  date,
  tag,
  placement = 'bottom-left',
  duration = 150,
}) => {
  const frame = useCurrentFrame();
  const layout = useMemo(
    () =>
      computeSourceCreditLayout({
        source,
        date,
        tag,
        maxWidth: 780,
        baseFontSize: 20,
        minFontSize: 17,
      }),
    [source, date, tag],
  );
  if (!source.trim()) return null;

  const safeDur = Math.max(1, duration);
  const fadeLen = Math.min(8, Math.max(1, Math.floor(safeDur / 3)));
  const inStart = safeDur > 20 ? 6 : 0;
  const inEnd = Math.min(safeDur, inStart + fadeLen);
  const fadeIn =
    inStart < inEnd
      ? interpolate(frame, [inStart, inEnd], [0, 1], CLAMP_OUT_QUAD)
      : 1;
  const outEnd = Math.max(inEnd, safeDur - (safeDur > 20 ? 2 : 0));
  const outStart = Math.max(inEnd, outEnd - fadeLen);
  const fadeOut =
    outStart < outEnd
      ? 1 - interpolate(frame, [outStart, outEnd], [0, 1], CLAMP_IN_QUAD)
      : 1;
  const opacity = Math.min(fadeIn, fadeOut) * 0.78;
  if (opacity <= 0.005) return null;

  let isPreviewWarning = false;
  if (layout.overflows) {
    try {
      isPreviewWarning = !getRemotionEnvironment().isRendering;
    } catch {
      isPreviewWarning = false;
    }
  }

  const posStyle: React.CSSProperties =
    placement === 'bottom-left'
      ? { left: 76, bottom: 114 }
      : { right: 76, bottom: 114 };

  return (
    <div
      data-hf-overlay="source-credit"
      data-source-credit-width={layout.estimatedWidth}
      data-source-credit-overflow={layout.overflows ? 'true' : 'false'}
      style={{
        position: 'absolute',
        ...posStyle,
        zIndex: 55,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
        maxWidth: 780,
        padding: '7px 14px',
        borderRadius: 8,
        background: isPreviewWarning ? 'rgba(127, 29, 29, 0.90)' : 'rgba(11, 13, 18, 0.72)',
        border: isPreviewWarning
          ? '2px solid rgba(248, 113, 113, 0.96)'
          : '1px solid rgba(255, 255, 255, 0.12)',
        fontFamily: '"PingFang SC", "Hiragino Sans GB", -apple-system, sans-serif',
        fontSize: layout.fontSize,
        fontWeight: 500,
        lineHeight: 1.2,
        color: 'rgba(226, 232, 240, 0.92)',
        opacity: isPreviewWarning ? 1 : opacity,
        pointerEvents: 'none',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}
    >
      {tag && (
        <span
          style={{
            padding: '2px 7px',
            borderRadius: 4,
            background: 'rgba(255, 255, 255, 0.12)',
            fontSize: 16,
            fontWeight: 600,
            color: '#F8FAFC',
            flexShrink: 0,
          }}
        >
          {tag}
        </span>
      )}
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {isPreviewWarning ? `[超宽 ${layout.estimatedWidth}px>780px] ` : ''}
        {layout.fullText}
      </span>
    </div>
  );
};

SourceCredit.displayName = 'SourceCredit';
