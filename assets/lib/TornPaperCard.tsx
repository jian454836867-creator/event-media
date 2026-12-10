import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';

export type TornPaperCardProps = {
  /** 触发入场帧（支持 cue()） */
  at?: number;
  /** 调查模式锁定 13–23f（默认 16f），动完立刻静止 */
  entranceFrames?: number;
  /** 微倾角（建议 -4°..+3°，默认 -1.5°） */
  rotate?: number;
  /** 顶部半透明胶带（默认 true） */
  showTape?: boolean;
  /** 纸张底色（默认暖米白 #FAF7F0） */
  paperColor?: string;
  /** 底部 SVG 强调下划线触发帧（传数值时开启手绘下划线） */
  underlineAt?: number;
  underlineColor?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
};

const CLAMP = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

// 17 顶点手撕纸边多边形（顶部与底部带自然纸张锯齿，不裁切内部文字安全区）
const TORN_CLIP_PATH =
  'polygon(0% 2%, 8% 0.5%, 19% 2.2%, 31% 0.8%, 45% 2%, 58% 0.4%, 72% 1.8%, 86% 0.6%, 100% 2%, 99.6% 98%, 88% 99.5%, 76% 97.8%, 62% 99.4%, 49% 98%, 35% 99.6%, 21% 98.2%, 8% 99.4%, 0.4% 98%)';

/**
 * L3 手撕纸卡片层（与 EvidenceShot 荧光笔原件特写互补）：
 * - 17 顶点手撕纸边 + 微倾角（-4°..+3°）+ 顶部半透明胶带 + 可选 SVG 信号色下划线
 * - 适合承接证据摘要卡、账目对比卡与最终总结等式
 * - 入场 13–23f 后完全静止，保障纯阅读时间硬门槛
 */
export const TornPaperCard: React.FC<TornPaperCardProps> = ({
  at = 0,
  entranceFrames = 16,
  rotate = -1.5,
  showTape = true,
  paperColor = '#FAF7F0',
  underlineAt,
  underlineColor = '#16A34A',
  style,
  children,
}) => {
  const frame = useCurrentFrame();
  const safeDur = Math.max(13, Math.min(23, entranceFrames));
  const p = interpolate(frame, [at, at + safeDur], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });

  if (p <= 0.001) return null;

  const ty = (1 - p) * 24;
  const sc = 0.97 + 0.03 * p;
  const underlineProgress =
    underlineAt !== undefined
      ? interpolate(frame, [underlineAt, underlineAt + 15], [0, 1], {
          ...CLAMP,
          easing: Easing.out(Easing.cubic),
        })
      : 0;

  const { transform: extraTransform, ...restStyle } = style ?? {};
  const motionTransform = `translateY(${ty.toFixed(2)}px) scale(${sc.toFixed(4)}) rotate(${rotate}deg)`;
  const transform = extraTransform ? `${motionTransform} ${extraTransform}` : motionTransform;

  return (
    <div
      style={{
        position: 'relative',
        opacity: p,
        filter: 'drop-shadow(0 14px 28px rgba(0, 0, 0, 0.28))',
        zIndex: 30,
        ...restStyle,
        transform,
      }}
    >
      {showTape && (
        <div
          style={{
            position: 'absolute',
            top: -14,
            left: '50%',
            width: 112,
            height: 28,
            transform: 'translateX(-50%) rotate(2.2deg)',
            background: 'rgba(235, 224, 194, 0.68)',
            borderLeft: '1px dashed rgba(120, 110, 88, 0.25)',
            borderRight: '1px dashed rgba(120, 110, 88, 0.25)',
            boxShadow: '0 2px 6px rgba(0, 0, 0, 0.12)',
            zIndex: 2,
            pointerEvents: 'none',
          }}
        />
      )}

      <div
        style={{
          background: paperColor,
          color: '#181A1F',
          clipPath: TORN_CLIP_PATH,
          padding: '34px 38px 36px',
          fontFamily: '"PingFang SC", "Hiragino Sans GB", -apple-system, sans-serif',
        }}
      >
        {children}

        {underlineAt !== undefined && (
          <svg
            viewBox="0 0 360 14"
            preserveAspectRatio="none"
            style={{ width: '100%', height: 12, marginTop: 12, display: 'block' }}
          >
            <path
              d="M 4 9 Q 120 3, 240 8 T 356 6"
              fill="none"
              stroke={underlineColor}
              strokeWidth={4.5}
              strokeLinecap="round"
              strokeDasharray={365}
              strokeDashoffset={(1 - underlineProgress) * 365}
              opacity={underlineProgress > 0.005 ? 1 : 0}
            />
          </svg>
        )}
      </div>
    </div>
  );
};

TornPaperCard.displayName = 'TornPaperCard';
