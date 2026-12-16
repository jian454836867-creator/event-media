import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface IsoLayerSpec {
  readonly name: string;
  readonly tag: string;
  /** 可选该层中文机理短注（建议 <= 18 字） */
  readonly detail?: string;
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

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

/**
 * 受控叙事母版 15：等轴测图层爆炸对比（IsoLayersShot · Optical Bento 3.0）
 * 左舱 PaperChamber 光学点阵展开三层等轴测白盒与内凹图层标注卡 × 右舱 TitaniumVault 黑钛黑盒压平警示暗舱
 */
export const IsoLayersShot: React.FC<IsoLayersShotProps> = (props) => {
  const { shotId, theme, leftTitle, layers, rightTitle, flatLabel, explodeFrame = 12 } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const explodeP = interpolate(frame, [explodeFrame, explodeFrame + 24], [0, 1], CLAMP_OUT);
  const flatP = interpolate(frame, [explodeFrame + 12, explodeFrame + 26], [0, 1], CLAMP_OUT);
  const labelOpacity = interpolate(explodeP, [0.35, 0.9], [0, 1], CLAMP_OUT);

  const isLight = tokens.preferLightSurface;
  const ink = isLight ? tokens.paperInk : tokens.textPrimary;
  const muted = isLight ? tokens.paperInkMuted : tokens.textMuted;

  const resolveLayerColor = (idx: number, tone?: 'accent' | 'info' | 'positive') => {
    if (tone === 'accent') return { main: tokens.accent, soft: tokens.accentSoft };
    if (tone === 'info') return { main: tokens.info, soft: tokens.infoSoft };
    if (tone === 'positive') return { main: tokens.positive, soft: tokens.positiveSoft };
    const defaults = [
      { main: tokens.info, soft: tokens.infoSoft },
      { main: tokens.accent, soft: tokens.accentSoft },
      { main: tokens.positive, soft: tokens.positiveSoft },
    ];
    return defaults[idx % defaults.length];
  };

  // 自顶向下渲染（layers[2] 顶层 → layers[0] 底层），与左侧等轴测图上下位置严格对齐
  const topDownIndices = [2, 1, 0] as const;

  return (
    <ArchetypeStage {...props} component="IsoLayersShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          padding={10}
          gap={12}
          style={{
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 左舱：光学点阵可拆解等轴测结构舱 */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              flex: 1.36,
              padding: '22px 28px',
              justifyContent: 'space-between',
              gap: 14,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                paddingBottom: 12,
                borderBottom: `1px solid ${tokens.surfaceBorder}`,
                flexShrink: 0,
                minWidth: 0,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 11,
                  background: tokens.infoSoft,
                  border: `1px solid ${colorMix(tokens.info, 45)}`,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <VectorIcon name="layers" color={tokens.info} size={22} />
              </span>
              <div
                style={{
                  fontSize: leftTitle.length > 16 ? 28 : 32,
                  fontWeight: 900,
                  color: ink,
                  lineHeight: 1.2,
                  minWidth: 0,
                }}
              >
                {leftTitle}
              </div>
            </div>

            <div
              style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                alignItems: 'center',
                gap: 18,
              }}
            >
              {/* 纯几何等轴测三层晶片 SVG（零文本，彻底免疫 HF_SVG_CLIPPED） */}
              <div
                style={{
                  flex: 0.96,
                  height: '100%',
                  minWidth: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 430 430"
                  width="100%"
                  height="100%"
                  preserveAspectRatio="xMidYMid meet"
                  style={{ overflow: 'visible' }}
                >
                  {/* 中轴虚线基准杆 */}
                  <line
                    x1="210"
                    y1="52"
                    x2="210"
                    y2="386"
                    stroke={tokens.chartAxis}
                    strokeWidth="1.6"
                    strokeDasharray="6 6"
                  />
                  {layers.map((layer, idx) => {
                    const baseY = 326 - idx * (20 + explodeP * 98);
                    const palette = resolveLayerColor(idx, layer.tone);
                    return (
                      <g key={`iso-${idx}`}>
                        {/* 晶片厚度侧沿 */}
                        <polygon
                          points={`44,${baseY} 210,${baseY + 66} 376,${baseY} 376,${baseY + 10} 210,${baseY + 76} 44,${baseY + 10}`}
                          fill={palette.main}
                          fillOpacity="0.34"
                        />
                        {/* 晶片受光主平面 */}
                        <polygon
                          points={`210,${baseY - 66} 376,${baseY} 210,${baseY + 66} 44,${baseY}`}
                          fill={palette.soft}
                          stroke={palette.main}
                          strokeWidth="2.5"
                        />
                        {/* 内部光学网格十字线 */}
                        <line
                          x1="127"
                          y1={baseY - 33}
                          x2="293"
                          y2={baseY + 33}
                          stroke={palette.main}
                          strokeOpacity="0.35"
                          strokeWidth="1.2"
                        />
                        <line
                          x1="293"
                          y1={baseY - 33}
                          x2="127"
                          y2={baseY + 33}
                          stroke={palette.main}
                          strokeOpacity="0.35"
                          strokeWidth="1.2"
                        />
                        {/* 右侧引出双环光学锚点 */}
                        <circle cx={376} cy={baseY} r={11} fill={palette.soft} />
                        <circle
                          cx={376}
                          cy={baseY}
                          r={5.5}
                          fill={palette.main}
                          stroke={tokens.maskWhite}
                          strokeWidth="2"
                        />
                        <line
                          x1="382"
                          y1={baseY}
                          x2="424"
                          y2={baseY}
                          stroke={palette.main}
                          strokeWidth="2"
                          strokeDasharray="5 5"
                          opacity={labelOpacity}
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* 右半：三层 HTML 内凹标注卡（长文案自动换行不溢出） */}
              <div
                style={{
                  flex: 1.08,
                  height: '100%',
                  minWidth: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-evenly',
                  gap: 12,
                }}
              >
                {topDownIndices.map((layerIdx) => {
                  const layer = layers[layerIdx];
                  const palette = resolveLayerColor(layerIdx, layer.tone);
                  return (
                    <div
                      key={`lbl-${layerIdx}`}
                      style={{
                        padding: '14px 18px',
                        borderRadius: 16,
                        background: tokens.recessedWellBg,
                        boxShadow: tokens.recessedWellShadow,
                        border: `1px solid ${colorMix(palette.main, 42)}`,
                        borderLeft: `4px solid ${palette.main}`,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                        minWidth: 0,
                        opacity: labelOpacity,
                        transform: `translateX(${((1 - labelOpacity) * 14).toFixed(2)}px)`,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          minWidth: 0,
                        }}
                      >
                        <div
                          style={{
                            fontSize: layer.name.length > 14 ? 26 : 29,
                            fontWeight: 900,
                            color: ink,
                            lineHeight: 1.22,
                            minWidth: 0,
                          }}
                        >
                          {layer.name}
                        </div>
                        <div
                          style={{
                            fontSize: 26,
                            fontWeight: 700,
                            color: muted,
                            fontFamily: tokens.monoFamily,
                            lineHeight: 1.2,
                            flexShrink: 0,
                          }}
                        >
                          {layer.tag}
                        </div>
                      </div>
                      {layer.detail && (
                        <div
                          style={{
                            fontSize: 25,
                            fontWeight: 600,
                            color: muted,
                            lineHeight: 1.3,
                            minWidth: 0,
                          }}
                        >
                          {layer.detail}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </PaperChamber>

          {/* 右舱：阳极黑钛黑盒压平警示暗舱 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.danger}
            topBeamGlow={tokens.dangerGlow}
            glowColor={tokens.dangerSoft}
            borderColor={colorMix(tokens.danger, 44)}
            style={{
              flex: 0.84,
              padding: '22px 28px',
              justifyContent: 'space-between',
              gap: 16,
              opacity: Math.max(0.2, flatP),
              transform: `translateX(${((1 - flatP) * 14).toFixed(2)}px)`,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                paddingBottom: 12,
                borderBottom: `1px solid ${tokens.vaultBorder}`,
                flexShrink: 0,
                minWidth: 0,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 11,
                  background: tokens.dangerSoft,
                  border: `1px solid ${colorMix(tokens.danger, 50)}`,
                  boxShadow: `0 0 14px ${tokens.dangerGlow}`,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <VectorIcon name="cross" color={tokens.danger} size={22} />
              </span>
              <div
                style={{
                  fontSize: rightTitle.length > 14 ? 28 : 32,
                  fontWeight: 900,
                  color: tokens.darkPanelText,
                  lineHeight: 1.2,
                  minWidth: 0,
                }}
              >
                {rightTitle}
              </div>
            </div>

            {/* 压平单层黑盒晶片几何示意 */}
            <div
              style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 420 240"
                width="100%"
                height="100%"
                preserveAspectRatio="xMidYMid meet"
                style={{ overflow: 'visible' }}
              >
                <polygon
                  points="44,126 210,188 376,126 376,138 210,200 44,138"
                  fill={tokens.danger}
                  fillOpacity="0.34"
                />
                <polygon
                  points="210,64 376,126 210,188 44,126"
                  fill={tokens.dangerSoft}
                  stroke={tokens.danger}
                  strokeWidth="2.5"
                />
                <circle cx="210" cy="126" r="38" fill={tokens.dangerSoft} stroke={tokens.danger} strokeWidth="2" />
                <line
                  x1="192"
                  y1="108"
                  x2="228"
                  y2="144"
                  stroke={tokens.danger}
                  strokeWidth="5.5"
                  strokeLinecap="round"
                />
                <line
                  x1="228"
                  y1="108"
                  x2="192"
                  y2="144"
                  stroke={tokens.danger}
                  strokeWidth="5.5"
                  strokeLinecap="round"
                />
              </svg>
            </div>

            {/* 压平警示结论槽 */}
            <div
              style={{
                padding: '14px 20px',
                borderRadius: 14,
                background: tokens.dangerSoft,
                border: `1px solid ${colorMix(tokens.danger, 52)}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                textAlign: 'center',
                minWidth: 0,
              }}
            >
              <VectorIcon name="alert" color={tokens.danger} size={23} />
              <span
                style={{
                  fontSize: flatLabel.length > 14 ? 27 : 30,
                  fontWeight: 900,
                  color: tokens.danger,
                  lineHeight: 1.25,
                  minWidth: 0,
                }}
              >
                {flatLabel}
              </span>
            </div>
          </TitaniumVault>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

IsoLayersShot.displayName = 'IsoLayersShot';
