import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface DepthLayerSpec {
  /** 层级编号或短标签（如 "01" 或 "L1"） */
  readonly indexLabel: string;
  /** 该层核心观点（建议 <= 24 字） */
  readonly text: string;
  readonly revealFrame: number;
}

export interface DepthLayersShotProps extends BaseArchetypeProps {
  /** 深度层级列表（建议 3-4 层） */
  readonly layers: readonly DepthLayerSpec[];
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 新受控叙事母版 5：深度剖析层叠标尺（DepthLayersShot）
 * 复刻 motionlib/renzhi.js rzlayers：左侧深度标尺指针下移，右侧逐层下钻、上层压暗当前层亮边
 */
export const DepthLayersShot: React.FC<DepthLayersShotProps> = (props) => {
  const { shotId, theme, layers } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  let activeIdx = 0;
  layers.forEach((layer, idx) => {
    if (frame >= layer.revealFrame) activeIdx = idx;
  });

  const n = Math.max(1, layers.length);
  const pointerRatio = (activeIdx + 0.5) / n;

  return (
    <ArchetypeStage {...props} component="DepthLayersShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={96}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'stretch',
            gap: 36,
            boxSizing: 'border-box',
          }}
        >
          {/* 左侧深度标尺轨道 */}
          <div
            aria-hidden="true"
            style={{
              width: 48,
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              flexShrink: 0,
            }}
          >
            <div
              style={{
                position: 'absolute',
                top: 12,
                bottom: 12,
                width: 3,
                background: `color-mix(in srgb, ${tokens.textPrimary} 16%, transparent)`,
                borderRadius: 2,
              }}
            />
            <div
              style={{
                position: 'absolute',
                top: 12,
                height: `calc(${(pointerRatio * 100).toFixed(2)}% - 12px)`,
                width: 4,
                background: tokens.accent,
                borderRadius: 2,
              }}
            />
            <div
              style={{
                position: 'absolute',
                top: `${(pointerRatio * 100).toFixed(2)}%`,
                left: 26,
                transform: 'translateY(-50%)',
                width: 0,
                height: 0,
                borderTop: '10px solid transparent',
                borderBottom: '10px solid transparent',
                borderRight: `16px solid ${tokens.accent}`,
              }}
            />
          </div>

          {/* 右侧逐层下钻卡片 */}
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-evenly',
              gap: 18,
              minWidth: 0,
            }}
          >
            {layers.map((layer, idx) => {
              const p = interpolate(frame, [layer.revealFrame, layer.revealFrame + 14], [0, 1], CLAMP_OUT);
              const isActive = idx === activeIdx;
              const indentPx = idx * 24;
              const isPaperCard = tokens.preferLightSurface;
              const bg = isPaperCard
                ? isActive
                  ? tokens.paperBg
                  : `color-mix(in srgb, ${tokens.paperBg} 82%, transparent)`
                : isActive
                  ? tokens.surfaceAltBg
                  : tokens.surfaceBg;
              const textColor = isPaperCard
                ? tokens.paperInk
                : isActive
                  ? tokens.textPrimary
                  : tokens.textMuted;

              return (
                <div
                  key={`layer-${idx}`}
                  style={{
                    marginLeft: indentPx,
                    flex: 1,
                    minHeight: 0,
                    borderRadius: 18,
                    background: bg,
                    border: isActive ? `2.5px solid ${tokens.accent}` : `1.5px solid ${tokens.surfaceBorder}`,
                    boxShadow: isActive ? tokens.shadowMd : 'none',
                    padding: '18px 34px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 32,
                    opacity: p * (isActive ? 1 : 0.62),
                    transform: `translateY(${((1 - p) * 16).toFixed(2)}px)`,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      fontSize: 34,
                      fontWeight: 900,
                      fontStyle: 'italic',
                      color: tokens.accent,
                      fontFamily: tokens.monoFamily,
                      flexShrink: 0,
                      minWidth: 64,
                    }}
                  >
                    {layer.indexLabel}
                  </div>
                  <div
                    style={{
                      fontSize: 36,
                      fontWeight: isActive ? 900 : 700,
                      color: textColor,
                      lineHeight: 1.3,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {layer.text}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

DepthLayersShot.displayName = 'DepthLayersShot';
