import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme, type ArchetypeThemeTokens } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export type BarCompareTone = 'accent' | 'danger' | 'positive' | 'info';

export interface BarCompareItem {
  /** 柱状条底部标签（建议 <= 8 字） */
  readonly label: string;
  /** 数值（用于按比例计算柱高） */
  readonly value: number;
  /** 可选自定义展示数值（覆盖默认 `${value}${unit}`） */
  readonly valueLabel?: string;
  /** 是否高亮聚焦该柱 */
  readonly highlight?: boolean;
  /** 可选语义色调 */
  readonly tone?: BarCompareTone;
}

export interface BarCompareBaseline {
  /** 基准虚线对应的数值 */
  readonly value: number;
  /** 基准线胶囊标签 */
  readonly label: string;
}

export interface BarCompareShotProps extends BaseArchetypeProps {
  /** 对比柱数据（建议 3-6 根） */
  readonly bars: readonly BarCompareItem[];
  /** 数值单位（如 "%" / "亿元" / "ms"） */
  readonly unit: string;
  /** 可选水平基准虚线与胶囊标签 */
  readonly baseline?: BarCompareBaseline;
  /** 可选右上角口径备注 */
  readonly note?: string;
  /** 首柱入场起始帧（默认 8） */
  readonly startFrame?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const CLAMP_SNAPPY = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.exp),
} as const;

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

interface ResolvedTone {
  readonly main: string;
  readonly soft: string;
  readonly ink: string;
  readonly glow: string;
}

function resolveTone(tokens: ArchetypeThemeTokens, tone: BarCompareTone): ResolvedTone {
  switch (tone) {
    case 'danger':
      return { main: tokens.danger, soft: tokens.dangerSoft, ink: tokens.maskWhite, glow: tokens.dangerGlow };
    case 'positive':
      return { main: tokens.positive, soft: tokens.positiveSoft, ink: tokens.maskWhite, glow: tokens.positiveGlow };
    case 'info':
      return { main: tokens.info, soft: tokens.infoSoft, ink: tokens.maskWhite, glow: tokens.infoGlow };
    case 'accent':
    default:
      return { main: tokens.accent, soft: tokens.accentSoft, ink: tokens.accentInk, glow: tokens.accentGlow };
  }
}

function computeNiceMax(rawMax: number): number {
  if (rawMax <= 0) return 100;
  const target = rawMax * 1.15;
  const exp = Math.floor(Math.log10(target));
  const base = Math.pow(10, exp);
  const norm = target / base;
  if (norm <= 1.2) return 1.2 * base;
  if (norm <= 1.5) return 1.5 * base;
  if (norm <= 2) return 2 * base;
  if (norm <= 2.5) return 2.5 * base;
  if (norm <= 3) return 3 * base;
  if (norm <= 4) return 4 * base;
  if (norm <= 5) return 5 * base;
  if (norm <= 6) return 6 * base;
  if (norm <= 8) return 8 * base;
  return 10 * base;
}

function formatTickValue(val: number): string {
  if (Number.isInteger(val)) return val.toLocaleString('en-US');
  if (Math.abs(val) >= 10) return Math.round(val).toLocaleString('en-US');
  return val.toFixed(1).replace(/\.0$/, '');
}

function formatAnimatedValue(target: number, progress: number, unit: string): string {
  const current = target * progress;
  const hasDecimal = !Number.isInteger(target);
  const formatted = hasDecimal
    ? current.toFixed(1)
    : Math.round(current).toLocaleString('en-US');
  return unit ? `${formatted}${unit}` : formatted;
}

/**
 * 受控叙事母版：多柱数值阶梯对比（BarCompareShot · Optical Bento 3.0）
 * 顶部黑钛单位与遥测暗舱 × 下方光学白纸柱群画布（每根柱配满量程内凹轨道，焦点柱采用黑钛暗槽与发光渐变柱体）
 */
export const BarCompareShot: React.FC<BarCompareShotProps> = (props) => {
  const { shotId, theme, bars, unit, baseline, note, startFrame = 8 } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);

  const isLightCard = tokens.preferLightSurface;
  const ink = isLightCard ? tokens.paperInk : tokens.textPrimary;
  const muted = isLightCard ? tokens.paperInkMuted : tokens.textMuted;

  const safeBars = bars.length > 0 ? bars : [];
  const rawMax = Math.max(
    1,
    ...safeBars.map((b) => Math.max(0, b.value)),
    baseline ? Math.max(0, baseline.value) : 0,
  );
  const scaleMax = computeNiceMax(rawMax);
  const tickRatios = [1, 0.75, 0.5, 0.25, 0] as const;

  const baselineStart = startFrame + Math.min(safeBars.length, 6) * 4 + 8;
  const baselineP = baseline
    ? interpolate(frame, [baselineStart, baselineStart + 14], [0, 1], CLAMP_OUT)
    : 0;
  const baselinePct = baseline
    ? Math.max(0, Math.min(100, (Math.max(0, baseline.value) / scaleMax) * 100))
    : 0;

  const barCount = Math.max(1, safeBars.length);
  const labelFontSize = barCount >= 6 ? 26 : 28;
  const barMaxWidth = barCount >= 6 ? 116 : barCount === 5 ? 136 : 162;

  const heroBar = safeBars.find((b) => b.highlight) ?? safeBars[0];
  const heroTone = resolveTone(tokens, heroBar?.tone ?? 'accent');

  return (
    <ArchetypeStage {...props} component="BarCompareShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          padding={10}
          gap={12}
          style={{
            flexDirection: 'column',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 顶部黑钛单位与口径暗舱 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={heroTone.main}
            topBeamGlow={heroTone.glow}
            glowColor={heroTone.soft}
            style={{
              flexShrink: 0,
              padding: '14px 26px',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 20,
              flexWrap: 'wrap',
            }}
          >
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                padding: '6px 18px',
                borderRadius: 999,
                background: tokens.vaultWellBg,
                border: `1px solid ${tokens.vaultWellBorder}`,
                fontSize: 26,
                fontWeight: 800,
                color: heroTone.main,
                fontFamily: tokens.monoFamily,
              }}
            >
              <VectorIcon name="layers" color={heroTone.main} size={21} />
              <span>{`UNIT · ${unit || '-'}`}</span>
            </div>

            {note && (
              <div
                style={{
                  fontSize: 26,
                  fontWeight: 600,
                  color: tokens.darkPanelMuted,
                  lineHeight: 1.25,
                  minWidth: 0,
                }}
              >
                {note}
              </div>
            )}
          </TitaniumVault>

          {/* 下方光学点阵白纸柱群画布 */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              flex: 1,
              padding: '18px 28px 16px',
              gap: 12,
            }}
          >
            <div
              style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                alignItems: 'stretch',
                gap: 18,
              }}
            >
              {/* 左侧 Y 轴刻度 */}
              <div
                style={{
                  width: 92,
                  flexShrink: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  alignItems: 'flex-end',
                  paddingTop: 52,
                  paddingBottom: 2,
                  boxSizing: 'border-box',
                }}
              >
                {tickRatios.map((r) => (
                  <div
                    key={`ytick-${r}`}
                    data-hf-role="axis-tick"
                    style={{
                      fontSize: 22,
                      fontWeight: 700,
                      lineHeight: 1,
                      color: muted,
                      fontFamily: tokens.monoFamily,
                      fontVariantNumeric: 'tabular-nums',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatTickValue(scaleMax * r)}
                  </div>
                ))}
              </div>

              {/* 绘图区域：水平网格 + 满量程内凹柱槽 + 基准虚线 */}
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  position: 'relative',
                  paddingTop: 52,
                  boxSizing: 'border-box',
                  display: 'flex',
                  alignItems: 'stretch',
                }}
              >
                {/* 背景水平网格与底轴 */}
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    top: 52,
                    bottom: 0,
                    pointerEvents: 'none',
                  }}
                >
                  {tickRatios.map((r) => {
                    const topPct = (1 - r) * 100;
                    const isBase = r === 0;
                    return (
                      <div
                        key={`grid-${r}`}
                        style={{
                          position: 'absolute',
                          left: 0,
                          right: 0,
                          top: `${topPct}%`,
                          height: isBase ? 2 : 1.2,
                          background: isBase ? tokens.chartAxis : tokens.chartGrid,
                        }}
                      />
                    );
                  })}
                </div>

                {/* 柱群容器 */}
                <div
                  style={{
                    position: 'relative',
                    zIndex: 2,
                    width: '100%',
                    height: '100%',
                    display: 'grid',
                    gridTemplateColumns: `repeat(${barCount}, minmax(0, 1fr))`,
                    gap: barCount >= 6 ? 16 : 24,
                    alignItems: 'stretch',
                    paddingLeft: 10,
                    paddingRight: 10,
                    boxSizing: 'border-box',
                  }}
                >
                  {safeBars.map((bar, idx) => {
                    const bStart = startFrame + idx * 5;
                    const growP = interpolate(frame, [bStart, bStart + 20], [0, 1], CLAMP_SNAPPY);
                    const pillP = interpolate(frame, [bStart + 6, bStart + 18], [0, 1], CLAMP_OUT);

                    const ratio = Math.max(0.04, Math.min(1, Math.max(0, bar.value) / scaleMax));
                    const heightPct = ratio * growP * 100;

                    const isHighlighted = Boolean(bar.highlight);
                    const effectiveTone: BarCompareTone =
                      bar.tone ?? (isHighlighted ? 'accent' : 'info');
                    const toneColors = resolveTone(tokens, effectiveTone);
                    const hasExplicitTone = Boolean(bar.tone);

                    const barBg = isHighlighted
                      ? `linear-gradient(180deg, ${toneColors.main} 0%, color-mix(in srgb, ${toneColors.main} 70%, ${tokens.darkPanelBg}) 100%)`
                      : hasExplicitTone
                        ? `linear-gradient(180deg, color-mix(in srgb, ${toneColors.main} 82%, ${tokens.surfaceBg}) 0%, color-mix(in srgb, ${toneColors.main} 42%, ${tokens.surfaceBg}) 100%)`
                        : `linear-gradient(180deg, color-mix(in srgb, ${ink} 32%, ${tokens.surfaceBg}) 0%, color-mix(in srgb, ${ink} 14%, ${tokens.surfaceBg}) 100%)`;

                    const displayValue =
                      bar.valueLabel ?? formatAnimatedValue(bar.value, growP, unit);

                    return (
                      <div
                        key={`bar-col-${idx}`}
                        style={{
                          position: 'relative',
                          height: '100%',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'flex-end',
                          alignItems: 'center',
                          minWidth: 0,
                        }}
                      >
                        {/* 柱顶数值胶囊（悬浮于满量程轨道上方） */}
                        <div
                          style={{
                            position: 'absolute',
                            top: -46,
                            padding: isHighlighted ? '5px 16px' : '4px 10px',
                            borderRadius: 999,
                            background: isHighlighted ? tokens.darkPanelBg : 'transparent',
                            border: isHighlighted
                              ? `1px solid ${colorMix(toneColors.main, 55)}`
                              : '1px solid transparent',
                            color: isHighlighted ? toneColors.main : ink,
                            boxShadow: isHighlighted ? `0 0 18px ${toneColors.glow}` : 'none',
                            fontSize: displayValue.length > 10 ? 26 : isHighlighted ? 28 : 26,
                            fontWeight: 900,
                            lineHeight: 1.15,
                            fontFamily: tokens.monoFamily,
                            fontVariantNumeric: 'tabular-nums',
                            whiteSpace: 'nowrap',
                            maxWidth: '100%',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            opacity: pillP,
                            transform: `translateY(${((1 - pillP) * 8).toFixed(2)}px)`,
                          }}
                        >
                          {displayValue}
                        </div>

                        {/* 满量程内凹底轨（焦点柱采用黑钛暗槽撞色） */}
                        <div
                          style={{
                            width: '100%',
                            maxWidth: barMaxWidth,
                            height: '100%',
                            borderRadius: '16px 16px 6px 6px',
                            background: isHighlighted ? tokens.darkPanelBg : tokens.recessedWellBg,
                            border: isHighlighted
                              ? `1.5px solid ${colorMix(toneColors.main, 46)}`
                              : `1px solid ${tokens.surfaceBorder}`,
                            boxShadow: isHighlighted ? tokens.vaultShadow : tokens.recessedWellShadow,
                            padding: 4,
                            boxSizing: 'border-box',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'flex-end',
                            overflow: 'hidden',
                          }}
                        >
                          {/* 生长柱体 */}
                          <div
                            style={{
                              position: 'relative',
                              width: '100%',
                              height: `${heightPct.toFixed(2)}%`,
                              minHeight: growP > 0.01 ? 10 : 0,
                              borderRadius: '12px 12px 4px 4px',
                              background: barBg,
                              boxShadow: isHighlighted ? `0 0 24px ${toneColors.glow}` : 'none',
                              opacity: Math.min(1, growP * 2.2),
                            }}
                          >
                            {/* 柱顶 2px 光学镜面高光刃 */}
                            <div
                              aria-hidden="true"
                              style={{
                                position: 'absolute',
                                top: 0,
                                left: 6,
                                right: 6,
                                height: 2,
                                borderRadius: 2,
                                background: colorMix(tokens.maskWhite, isHighlighted ? 70 : 40),
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* 可选水平基准虚线 + 黑钛胶囊标签 */}
                {baseline && baselineP > 0.01 && (
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      top: 52,
                      bottom: 0,
                      zIndex: 4,
                      pointerEvents: 'none',
                    }}
                  >
                    <div
                      style={{
                        position: 'absolute',
                        left: 0,
                        right: 0,
                        bottom: `${baselinePct.toFixed(2)}%`,
                        height: 54,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'flex-end',
                        opacity: baselineP,
                        transform:
                          baselineP < 0.999
                            ? `translateY(${((1 - baselineP) * 6).toFixed(2)}px)`
                            : undefined,
                      }}
                    >
                      <svg
                        width="100%"
                        height="6"
                        viewBox="0 0 1200 6"
                        preserveAspectRatio="none"
                        style={{ display: 'block', overflow: 'visible' }}
                      >
                        <line
                          x1="0"
                          y1="3"
                          x2="1200"
                          y2="3"
                          stroke={tokens.danger}
                          strokeWidth="2.4"
                          strokeDasharray="12 9"
                        />
                      </svg>
                      <div
                        style={{
                          position: 'absolute',
                          right: 8,
                          bottom: 10,
                          padding: '5px 18px',
                          borderRadius: 999,
                          background: tokens.darkPanelBg,
                          border: `1.5px solid ${tokens.danger}`,
                          color: tokens.danger,
                          boxShadow: `0 0 16px ${tokens.dangerGlow}`,
                          fontSize: 26,
                          fontWeight: 800,
                          lineHeight: 1.2,
                          maxWidth: '75%',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {baseline.label}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 底部柱标签行（字高 >= 26px） */}
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 18,
                flexShrink: 0,
              }}
            >
              <div style={{ width: 92, flexShrink: 0 }} />
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  display: 'grid',
                  gridTemplateColumns: `repeat(${barCount}, minmax(0, 1fr))`,
                  gap: barCount >= 6 ? 16 : 24,
                  paddingLeft: 10,
                  paddingRight: 10,
                  boxSizing: 'border-box',
                }}
              >
                {safeBars.map((bar, idx) => {
                  const labelStart = startFrame + idx * 4;
                  const lp = interpolate(frame, [labelStart, labelStart + 12], [0, 1], CLAMP_OUT);
                  const isHighlighted = Boolean(bar.highlight);
                  return (
                    <div
                      key={`bar-label-${idx}`}
                      style={{
                        fontSize: labelFontSize,
                        fontWeight: isHighlighted ? 900 : 700,
                        lineHeight: 1.22,
                        color: isHighlighted ? ink : muted,
                        textAlign: 'center',
                        opacity: lp,
                        minWidth: 0,
                        overflowWrap: 'break-word',
                      }}
                    >
                      {bar.label}
                    </div>
                  );
                })}
              </div>
            </div>
          </PaperChamber>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

BarCompareShot.displayName = 'BarCompareShot';
