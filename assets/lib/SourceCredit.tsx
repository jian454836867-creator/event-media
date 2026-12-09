import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';

export type SourceCreditProps = {
  /** 出处名称，如 "NeurIPS 2017 · arXiv:1706.03762" 或 "抖音开放平台官方文档" */
  source: string;
  /** 可选日期，如 "2026-12" 或 "2017" */
  date?: string;
  /** 可选性质标记，如 "AI 示意" | "脱敏演示" | "一手论文" */
  tag?: string;
  /** 停靠位置：默认左上角避开底部字幕与右上角频道标；左上角有标题时切 bottom-left（位于字幕安全区上方） */
  placement?: 'top-left' | 'bottom-left';
  /** 镜头总帧数，用于尾部 8f 平滑淡出 */
  duration?: number;
};

const CLAMP = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/**
 * 极克制来源角标组件（防画面冲突）：
 * - 默认停靠左上角安全区（top: 48, left: 76），bottom-left 锁定在 bottom: 114（避开卡片与底部 46px 字幕）
 * - 仅 8f 淡入淡出，无发光无弹跳，不抢主画面动效
 */
export const SourceCredit: React.FC<SourceCreditProps> = ({
  source,
  date,
  tag,
  placement = 'top-left',
  duration = 150,
}) => {
  const frame = useCurrentFrame();
  if (!source.trim()) return null;

  const fadeIn = interpolate(frame, [6, 14], [0, 1], { ...CLAMP, easing: Easing.out(Easing.quad) });
  const fadeOut = 1 - interpolate(frame, [Math.max(16, duration - 10), Math.max(24, duration - 2)], [0, 1], {
    ...CLAMP,
    easing: Easing.in(Easing.quad),
  });
  const opacity = Math.min(fadeIn, fadeOut) * 0.78;
  if (opacity <= 0.005) return null;

  const posStyle: React.CSSProperties =
    placement === 'bottom-left'
      ? { left: 76, bottom: 114 }
      : { left: 76, top: 48 };

  const label = [source.trim(), date?.trim()].filter(Boolean).join(' · ');

  return (
    <div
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
        background: 'rgba(11, 13, 18, 0.72)',
        border: '1px solid rgba(255, 255, 255, 0.12)',
        fontFamily: '"PingFang SC", "Hiragino Sans GB", -apple-system, sans-serif',
        fontSize: 20,
        fontWeight: 500,
        lineHeight: 1.2,
        color: 'rgba(226, 232, 240, 0.92)',
        opacity,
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
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>来源：{label}</span>
    </div>
  );
};

SourceCredit.displayName = 'SourceCredit';
