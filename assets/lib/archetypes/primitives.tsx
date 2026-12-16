import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ARCHETYPE_THEME_PRESETS } from '../themeTokens';

const DEFAULT_TOKENS = ARCHETYPE_THEME_PRESETS['light-ui'];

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
  color = DEFAULT_TOKENS.accent,
  textColorWhenHighlighted = DEFAULT_TOKENS.accentInk,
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
            top: '5%',
            bottom: '3%',
            background: color,
            borderRadius: 6,
            boxShadow: `0 4px 16px color-mix(in srgb, ${color} 32%, transparent)`,
            transformOrigin: 'left center',
            transform: `skewX(-6deg) scaleX(${p.toFixed(4)})`,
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
    const dashLen = 680;
    const offset = dashLen * (1 - p);
    return (
      <span
        style={{
          position: 'relative',
          display: 'inline-block',
          padding: '2px 16px',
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
            left: -16,
            right: -16,
            top: -18,
            bottom: -18,
            width: 'calc(100% + 32px)',
            height: 'calc(100% + 36px)',
            pointerEvents: 'none',
            overflow: 'visible',
          }}
        >
          <path
            d="M 28 12 C 92 2, 212 3, 248 36 C 260 64, 242 110, 150 115 C 58 119, 8 98, 10 56 C 12 20, 74 4, 164 7"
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
  color = DEFAULT_TOKENS.stampColor,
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
        r="102"
        fill="none"
        stroke={color}
        strokeWidth="1.6"
        opacity="0.28"
      />
      <circle
        cx="110"
        cy="110"
        r="95"
        fill={`color-mix(in srgb, ${color} 6%, transparent)`}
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

export interface SheenSweepProps {
  readonly startFrame: number;
  readonly durationFrames?: number;
  readonly color?: string;
  readonly angleDeg?: number;
  readonly opacity?: number;
  readonly borderRadius?: number;
}

/**
 * 卡片表面单次斜向扫光原语（绝对定位叠加层，严格裁切于圆角内，窗口外返回 null 零残留）
 */
export const SheenSweep: React.FC<SheenSweepProps> = ({
  startFrame,
  durationFrames = 22,
  color = DEFAULT_TOKENS.maskWhite,
  angleDeg = 38,
  opacity = 0.35,
  borderRadius = 20,
}) => {
  const frame = useCurrentFrame();
  const safeDuration = Math.max(4, durationFrames);

  if (frame < startFrame || frame > startFrame + safeDuration) {
    return null;
  }

  const p = interpolate(frame, [startFrame, startFrame + safeDuration], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });

  // 首尾 8% 平滑淡入淡出，避免大角度斜切在边界处突变
  const edgeFade = interpolate(p, [0, 0.08, 0.92, 1], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const clampedOpacity = Math.max(0, Math.min(1, opacity)) * edgeFade;
  const leftPct = interpolate(p, [0, 1], [-70, 135]);

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        borderRadius,
        overflow: 'hidden',
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: '-40%',
          bottom: '-40%',
          left: `${leftPct.toFixed(2)}%`,
          width: '36%',
          transform: `skewX(${(-angleDeg).toFixed(2)}deg)`,
          opacity: clampedOpacity,
          pointerEvents: 'none',
        }}
      >
        {/* 宽柔光晕层 */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: `linear-gradient(90deg, transparent 0%, ${color} 50%, transparent 100%)`,
            opacity: 0.45,
          }}
        />
        {/* 窄亮芯高光带 */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: `linear-gradient(90deg, transparent 36%, ${color} 50%, transparent 64%)`,
            opacity: 1,
          }}
        />
      </div>
    </div>
  );
};

export interface TextRevealProps {
  readonly text: string;
  readonly startFrame: number;
  readonly staggerFrames?: number;
  readonly itemDurationFrames?: number;
  readonly splitBy?: 'word' | 'char';
  readonly style?: React.CSSProperties;
}

type RevealSegment =
  | { readonly kind: 'break' }
  | { readonly kind: 'space'; readonly value: string }
  | { readonly kind: 'token'; readonly value: string; readonly index: number };

function tokenizeRevealText(text: string, splitBy: 'word' | 'char'): readonly RevealSegment[] {
  const segments: RevealSegment[] = [];
  let tokenIndex = 0;

  if (splitBy === 'char') {
    for (const ch of Array.from(text)) {
      if (ch === '\n') {
        segments.push({ kind: 'break' });
      } else if (/\s/.test(ch)) {
        segments.push({ kind: 'space', value: ch });
      } else {
        segments.push({ kind: 'token', value: ch, index: tokenIndex++ });
      }
    }
    return segments;
  }

  // word 模式：若存在空白分隔则按词切分；无空格（如中文整句）则回退为紧凑字符块
  const lines = text.split('\n');
  lines.forEach((line, lineIdx) => {
    if (lineIdx > 0) {
      segments.push({ kind: 'break' });
    }
    if (!line) return;

    if (/\s/.test(line.trim())) {
      const parts = line.split(/(\s+)/);
      for (const part of parts) {
        if (!part) continue;
        if (/^\s+$/.test(part)) {
          segments.push({ kind: 'space', value: part });
        } else {
          segments.push({ kind: 'token', value: part, index: tokenIndex++ });
        }
      }
    } else {
      const chars = Array.from(line);
      const chunkSize = chars.length > 8 ? 2 : 1;
      for (let i = 0; i < chars.length; i += chunkSize) {
        segments.push({
          kind: 'token',
          value: chars.slice(i, i + chunkSize).join(''),
          index: tokenIndex++,
        });
      }
    }
  });

  return segments;
}

/**
 * 逐词/逐块虚焦上浮入场原语（translateY + opacity + blur 同进度收敛，落定后精确归零无残留）
 */
export const TextReveal: React.FC<TextRevealProps> = ({
  text,
  startFrame,
  staggerFrames = 4,
  itemDurationFrames = 12,
  splitBy = 'word',
  style,
}) => {
  const frame = useCurrentFrame();
  const safeStagger = Math.max(0, staggerFrames);
  const safeItemDuration = Math.max(4, itemDurationFrames);
  const segments = tokenizeRevealText(text, splitBy);

  return (
    <span style={style}>
      {segments.map((seg, idx) => {
        if (seg.kind === 'break') {
          return <br key={`br-${idx}`} />;
        }
        if (seg.kind === 'space') {
          return <React.Fragment key={`sp-${idx}`}>{seg.value}</React.Fragment>;
        }

        const itemStart = startFrame + seg.index * safeStagger;
        const p = interpolate(
          frame,
          [itemStart, itemStart + safeItemDuration],
          [0, 1],
          CLAMP_OUT,
        );
        const settled = p >= 0.999;
        const opacity = settled ? 1 : p;
        const translateY = settled ? 0 : (1 - p) * 16;
        const blurPx = settled ? 0 : (1 - p) * 8;

        return (
          <span
            key={`tk-${idx}`}
            style={{
              display: 'inline-block',
              opacity,
              transform: settled ? 'translateY(0)' : `translateY(${translateY.toFixed(2)}px)`,
              filter: settled ? 'none' : `blur(${blurPx.toFixed(2)}px)`,
            }}
          >
            {seg.value}
          </span>
        );
      })}
    </span>
  );
};
