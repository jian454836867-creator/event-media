import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { useHyperFramesAuditProbe } from './HyperFramesLayoutProbe';

export interface NarrationCaptionProps {
  /** 单行字幕文案（AGENTS.md 口径：每条 <= 22 字） */
  text?: string;
  /** 字幕窗口持续帧数 */
  duration?: number;
  /** 字号（锁定默认 46px） */
  size?: number;
  /** 字色（默认高对比暖白） */
  color?: string;
  /** 底部安全距（锁定默认 24px，占 bottom 24–103） */
  bottom?: number;
}

const CLAMP = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/**
 * 标准 1080p 单行口播字幕组件（严格对齐 AGENTS.md）：
 * - 锁定 bottom: 24, fontSize: 46（占 bottom 24–103），严格位于 SourceCredit（bottom: 114）下方
 * - Props 全可选，直接兼容 tools/narration withNarration() 类型签名
 */
export const NarrationCaption: React.FC<NarrationCaptionProps> = ({
  text = '',
  duration = 60,
  size = 46,
  color = '#F8FAFC',
  bottom = 24,
}) => {
  useHyperFramesAuditProbe();
  const frame = useCurrentFrame();
  if (!text.trim()) return null;

  const safeDur = Math.max(1, duration);
  const fade = Math.min(6, Math.max(1, Math.floor(safeDur / 3)));
  const inT = interpolate(frame, [0, fade], [0, 1], CLAMP);
  const outStart = Math.max(fade, safeDur - fade);
  const outT = outStart < safeDur ? interpolate(frame, [outStart, safeDur], [1, 0], CLAMP) : 1;
  const opacity = Math.min(inT, outT);
  if (opacity <= 0.005) return null;

  return (
    <div
      data-hf-overlay="narration-caption"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom,
        zIndex: 80,
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          maxWidth: 1760,
          padding: '10px 26px',
          borderRadius: 10,
          background: 'rgba(10, 12, 16, 0.78)',
          border: '1px solid rgba(255, 255, 255, 0.10)',
          fontFamily: '"PingFang SC", "Hiragino Sans GB", -apple-system, sans-serif',
          fontSize: size,
          fontWeight: 700,
          lineHeight: 1.28,
          letterSpacing: '0.02em',
          color,
          textShadow: '0 2px 10px rgba(0, 0, 0, 0.65)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          opacity,
        }}
      >
        {text}
      </div>
    </div>
  );
};

NarrationCaption.displayName = 'NarrationCaption';
