import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

export type MarkerKind = 'highlight' | 'circle' | 'underline' | 'strike';

export interface MarkerStrokeProps {
  readonly children: React.ReactNode;
  readonly kind: MarkerKind;
  readonly startFrame: number;
  readonly durationFrames?: number;
  readonly color?: string;
  readonly textColorWhenHighlighted?: string;
}

/**
 * 手绘马克笔 / 手绘圈 / 下划线 / 删除线原语（纯 SVG 确定性路径，复刻 motionlib mkStroke）
 */
export const MarkerStroke: React.FC<MarkerStrokeProps> = ({
  children,
  kind,
  startFrame,
  durationFrames = 14,
  color = '#FACC15',
  textColorWhenHighlighted = '#111214',
}) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [startFrame, startFrame + Math.max(4, durationFrames)], [0, 1], CLAMP_OUT);

  if (kind === 'highlight') {
    return (
      <span
        style={{
          position: 'relative',
          display: 'inline-block',
          padding: '0 10px',
          margin: '0 2px',
          zIndex: 1,
        }}
      >
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: '6%',
            bottom: '4%',
            background: color,
            borderRadius: 4,
            transformOrigin: 'left center',
            transform: `skewX(-8deg) scaleX(${p.toFixed(4)})`,
            zIndex: -1,
          }}
        />
        <span
          style={{
            color: p > 0.45 ? textColorWhenHighlighted : undefined,
            transition: 'none',
          }}
        >
          {children}
        </span>
      </span>
    );
  }

  if (kind === 'circle') {
    const dashLen = 640;
    const offset = dashLen * (1 - p);
    return (
      <span
        style={{
          position: 'relative',
          display: 'inline-block',
          padding: '0 14px',
          margin: '0 4px',
        }}
      >
        {children}
        <svg
          aria-hidden="true"
          viewBox="0 0 260 120"
          preserveAspectRatio="none"
          style={{
            position: 'absolute',
            left: -14,
            right: -14,
            top: -16,
            bottom: -16,
            width: 'calc(100% + 28px)',
            height: 'calc(100% + 32px)',
            pointerEvents: 'none',
            overflow: 'visible',
          }}
        >
          <path
            d="M 38 22 C 95 6, 208 8, 242 42 C 262 66, 236 106, 152 112 C 62 118, 12 96, 16 56 C 20 26, 78 14, 158 18"
            fill="none"
            stroke={color}
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={dashLen}
            strokeDashoffset={offset.toFixed(2)}
            opacity={p > 0.01 ? 1 : 0}
          />
        </svg>
      </span>
    );
  }

  if (kind === 'strike') {
    const dashLen = 280;
    const offset = dashLen * (1 - p);
    return (
      <span style={{ position: 'relative', display: 'inline-block' }}>
        {children}
        <svg
          aria-hidden="true"
          viewBox="0 0 240 40"
          preserveAspectRatio="none"
          style={{
            position: 'absolute',
            left: -6,
            top: '28%',
            width: 'calc(100% + 12px)',
            height: '44%',
            pointerEvents: 'none',
          }}
        >
          <path
            d="M 6 24 Q 116 14 234 20"
            fill="none"
            stroke={color}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={dashLen}
            strokeDashoffset={offset.toFixed(2)}
            opacity={p > 0.01 ? 0.94 : 0}
          />
        </svg>
      </span>
    );
  }

  // underline
  const dashLen = 280;
  const offset = dashLen * (1 - p);
  return (
    <span style={{ position: 'relative', display: 'inline-block', paddingBottom: 4 }}>
      {children}
      <svg
        aria-hidden="true"
        viewBox="0 0 240 24"
        preserveAspectRatio="none"
        style={{
          position: 'absolute',
          left: 0,
          bottom: -4,
          width: '100%',
          height: 14,
          pointerEvents: 'none',
        }}
      >
        <path
          d="M 4 14 Q 118 6 236 13"
          fill="none"
          stroke={color}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={dashLen}
          strokeDashoffset={offset.toFixed(2)}
          opacity={p > 0.01 ? 1 : 0}
        />
      </svg>
    </span>
  );
};

export interface InkStampProps {
  readonly text: string;
  readonly subtext?: string;
  readonly startFrame: number;
  readonly color?: string;
  readonly size?: number;
  readonly rotateDeg?: number;
}

/**
 * 墨迹缺口双环圆章原语（全 SVG 渲染，带阻尼落地微震，绝不触发 DOM 文本缩放门禁）
 */
export const InkStamp: React.FC<InkStampProps> = ({
  text,
  subtext = 'VERIFIED',
  startFrame,
  color = '#DC2626',
  size = 188,
  rotateDeg = -11,
}) => {
  const frame = useCurrentFrame();
  if (frame < startFrame) return null;

  const t = frame - startFrame;
  const p = interpolate(t, [0, 8], [0, 1], CLAMP_OUT);
  const opacity = interpolate(t, [0, 4], [0, 0.94], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  // 严格保持 scale <= 1.14，符合 HyperFrames 缩放红线
  const scale = interpolate(p, [0, 1], [1.14, 1]);
  // 阻尼归零落地震动（6 帧内完全归零）
  const shakeDecay = t < 7 ? Math.max(0, 1 - t / 7) : 0;
  const jitterX = Math.sin(t * 2.7) * 4 * shakeDecay;
  const jitterY = Math.cos(t * 3.1) * 3 * shakeDecay;

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 220 220"
      width={size}
      height={size}
      style={{
        display: 'block',
        opacity,
        transform: `translate(${jitterX.toFixed(2)}px, ${jitterY.toFixed(2)}px) rotate(${rotateDeg}deg) scale(${scale.toFixed(4)})`,
        pointerEvents: 'none',
      }}
    >
      <circle
        cx="110"
        cy="110"
        r="96"
        fill="none"
        stroke={color}
        strokeWidth="6"
        strokeDasharray="112 7 84 6 146 8 92 6 130 7"
      />
      <circle
        cx="110"
        cy="110"
        r="78"
        fill="none"
        stroke={color}
        strokeWidth="2.4"
        strokeDasharray="72 5 110 4 95 6"
      />
      <line x1="42" y1="82" x2="178" y2="82" stroke={color} strokeWidth="2.4" />
      <line x1="42" y1="138" x2="178" y2="138" stroke={color} strokeWidth="2.4" />
      <text
        x="110"
        y="68"
        textAnchor="middle"
        fill={color}
        fontSize="16"
        fontWeight="800"
        letterSpacing="3"
        fontFamily='"SF Mono", Menlo, monospace'
      >
        {subtext.toUpperCase()}
      </text>
      <text
        x="110"
        y="121"
        textAnchor="middle"
        fill={color}
        fontSize={text.length > 4 ? '28' : '36'}
        fontWeight="900"
        letterSpacing="2"
        fontFamily='"PingFang SC", "Noto Sans SC", sans-serif'
      >
        {text}
      </text>
      <text
        x="110"
        y="162"
        textAnchor="middle"
        fill={color}
        fontSize="14"
        fontWeight="800"
        letterSpacing="3"
        fontFamily='"SF Mono", Menlo, monospace'
      >
        ★ ★ ★
      </text>
    </svg>
  );
};
