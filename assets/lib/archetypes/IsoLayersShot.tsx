import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface IsoLayerSpec {
  readonly name: string;
  readonly tag: string;
  readonly tone?: 'accent' | 'info' | 'positive';
}

export interface IsoLayersShotProps extends BaseArchetypeProps {
  /** 左侧“分层结构”标题（如 "可拆解的工程结构"） */
  readonly leftTitle: string;
  /** 3 层等轴测展开图层（自下而上） */
  readonly layers: readonly [IsoLayerSpec, IsoLayerSpec, IsoLayerSpec];
  /** 右侧“压平对比”标题（如 "黑盒成品 · 不可逆"） */
  readonly rightTitle: string;
  /** 右侧压平标签（如 "单层死板输出"） */
  readonly flatLabel: string;
  /** 展开触发帧（默认 12） */
  readonly explodeFrame?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 15：等轴测图层爆炸对比（IsoLayersShot）
 * 复刻 motionlib/layers.js：左侧多层沿 Z 轴爆炸展开 vs 右侧压平成单片打叉
 */
export const IsoLayersShot: React.FC<IsoLayersShotProps> = (props) => {
  const { shotId, theme, leftTitle, layers, rightTitle, flatLabel, explodeFrame = 12 } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const explodeP = interpolate(frame, [explodeFrame, explodeFrame + 24], [0, 1], CLAMP_OUT);
  const flatP = interpolate(frame, [explodeFrame + 14, explodeFrame + 28], [0, 1], CLAMP_OUT);

  const layerColors = [tokens.info, tokens.accent, tokens.positive];

  return (
    <ArchetypeStage {...props} component="IsoLayersShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="split-2col" columns="1.15fr 0.85fr" top={168} bottom={180} padX={76} gap={32}>
        {/* 左栏：多层等轴测展开 */}
        <div
          style={{
            borderRadius: 24,
            background: tokens.preferLightSurface ? tokens.surfaceBg : tokens.surfaceBg,
            border: `1.5px solid ${tokens.surfaceBorder}`,
            boxShadow: tokens.shadowLg,
            padding: '24px 32px',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              fontSize: 32,
              fontWeight: 900,
              color: tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary,
              flexShrink: 0,
            }}
          >
            {leftTitle}
          </div>
          <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg viewBox="0 0 780 500" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">
              {layers.map((layer, idx) => {
                const baseY = 340 - idx * (20 + explodeP * 102);
                const col = layerColors[idx % layerColors.length];
                return (
                  <g key={`iso-${idx}`}>
                    <polygon
                      points={`260,${baseY - 72} 460,${baseY} 260,${baseY + 72} 60,${baseY}`}
                      fill={col}
                      fillOpacity="0.22"
                      stroke={col}
                      strokeWidth="4"
                    />
                    <line x1="460" y1={baseY} x2="520" y2={baseY} stroke={col} strokeWidth="3" strokeDasharray="6 6" />
                    <text
                      x="536"
                      y={baseY - 4}
                      fill={tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary}
                      fontSize="30"
                      fontWeight="900"
                      fontFamily={tokens.fontFamily}
                    >
                      {layer.name}
                    </text>
                    <text
                      x="536"
                      y={baseY + 30}
                      fill={tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textMuted}
                      fontSize="26"
                      fontWeight="700"
                      fontFamily={tokens.monoFamily}
                    >
                      {layer.tag}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* 右栏：压平单片 + 红叉 */}
        <div
          style={{
            borderRadius: 24,
            background: tokens.preferLightSurface ? tokens.surfaceAltBg : tokens.surfaceBg,
            border: `1.5px solid ${tokens.surfaceBorder}`,
            boxShadow: tokens.shadowLg,
            padding: '24px 32px',
            display: 'flex',
            flexDirection: 'column',
            opacity: flatP,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              fontSize: 32,
              fontWeight: 900,
              color: tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary,
              flexShrink: 0,
            }}
          >
            {rightTitle}
          </div>
          <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg viewBox="0 0 560 500" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">
              <polygon
                points="280,196 470,264 280,332 90,264"
                fill={tokens.danger}
                fillOpacity="0.16"
                stroke={tokens.danger}
                strokeWidth="4"
              />
              <line x1="230" y1="224" x2="330" y2="304" stroke={tokens.danger} strokeWidth="9" strokeLinecap="round" />
              <line x1="330" y1="224" x2="230" y2="304" stroke={tokens.danger} strokeWidth="9" strokeLinecap="round" />
              <text
                x="280"
                y="398"
                textAnchor="middle"
                fill={tokens.danger}
                fontSize="32"
                fontWeight="900"
                fontFamily={tokens.fontFamily}
              >
                {flatLabel}
              </text>
            </svg>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

IsoLayersShot.displayName = 'IsoLayersShot';
