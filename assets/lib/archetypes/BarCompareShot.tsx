import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme, type ArchetypeThemeTokens } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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

interface ResolvedTone {
  readonly main: string;
  readonly soft: string;
  readonly ink: string;
}

function resolveTone(tokens: ArchetypeThemeTokens, tone: BarCompareTone): ResolvedTone {
  switch (tone) {
    case 'danger':
      return { main: tokens.danger, soft: tokens.dangerSoft, ink: tokens.maskWhite };
    case 'positive':
      return { main: tokens.positive, soft: tokens.positiveSoft, ink: tokens.maskWhite };
    case 'info':
      return { main: tokens.info, soft: tokens.infoSoft, ink: tokens.maskWhite };
    case 'accent':
    default:
      return { main: tokens.accent, soft: tokens.accentSoft, ink: tokens.accentInk };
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
 * 受控叙事母版：多柱数值阶梯对比（BarCompareShot）
 * 编辑部白卡 + 错峰生长竖柱 + 高亮柱光晕与数值药丸 + 可选水平基准虚线
 */
export const BarCompareShot: React.FC<BarCompareShotProps> = (props) => {
  const { shotId, theme, bars, unit, baseline, note, startFrame = 8 } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);

  const isLightCard = tokens.preferLightSurface;
  const cardBg = isLightCard ? tokens.paperBg : tokens.surfaceBg;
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
  const barMaxWidth = barCount >= 6 ? 128 : barCount === 5 ? 148 : 176;

  return (
    <ArchetypeStage {...props} component="BarCompareShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: 24,
            background: cardBg,
            border: `1.5px solid ${tokens.surfaceBorder}`,
            boxShadow: tokens.shadowLg,
            padding: '26px 40px 24px',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            boxSizing: 'border-box',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 18).toFixed(2)}px)`,
          }}
        >
          {/* 卡片顶栏：单位与备注 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 24,
              flexShrink: 0,
            }}
          >
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                padding: '6px 16px',
                borderRadius: 999,
                background: tokens.surfaceAltBg,
                border: `1.5px solid ${tokens.surfaceBorder}`,
                fontSize: 26,
                fontWeight: 800,
                color: ink,
                fontFamily: tokens.monoFamily,
              }}
            >
              <span>{`UNIT · ${unit || '-'}`}</span>
            </div>
            {note && (
              <div
                style={{
                  fontSize: 26,
                  fontWeight: 600,
                  color: muted,
                  textAlign: 'right',
                }}
              >
                {note}
              </div>
            )}
          </div>

          {/* 柱状图主体区 */}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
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
                  width: 96,
                  flexShrink: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  alignItems: 'flex-end',
                  paddingTop: 54,
                  paddingBottom: 2,
                  boxSizing: 'border-box',
                }}
              >
                {tickRatios.map((r) => {
                  const tickVal = scaleMax * r;
                  return (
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
                      {formatTickValue(tickVal)}
                    </div>
                  );
                })}
              </div>

              {/* 绘图区域：网格线 + 柱群 + 基准虚线 */}
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  position: 'relative',
                  paddingTop: 62,
                  boxSizing: 'border-box',
                  display: 'flex',
                  alignItems: 'stretch',
                }}
              >
                {/* 背景水平网格与底轴 */}
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    top: 62,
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
                          height: isBase ? 2 : 1.5,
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
                    gap: barCount >= 6 ? 18 : 26,
                    alignItems: 'end',
                    paddingLeft: 12,
                    paddingRight: 12,
                    boxSizing: 'border-box',
                  }}
                >
                  {safeBars.map((bar, idx) => {
                    const bStart = startFrame + idx * 5;
                    const growP = interpolate(frame, [bStart, bStart + 20], [0, 1], CLAMP_SNAPPY);
                    const pillP = interpolate(frame, [bStart + 6, bStart + 18], [0, 1], CLAMP_OUT);

                    const ratio = Math.max(0.03, Math.min(1, Math.max(0, bar.value) / scaleMax));
                    const heightPct = ratio * growP * 100;

                    const isHighlighted = Boolean(bar.highlight);
                    const effectiveTone: BarCompareTone =
                      bar.tone ?? (isHighlighted ? 'accent' : 'info');
                    const toneColors = resolveTone(tokens, effectiveTone);

                    const hasExplicitTone = Boolean(bar.tone);
                    const barBg = isHighlighted
                      ? `linear-gradient(180deg, ${toneColors.main} 0%, color-mix(in srgb, ${toneColors.main} 72%, ${cardBg}) 100%)`
                      : hasExplicitTone
                        ? `linear-gradient(180deg, color-mix(in srgb, ${toneColors.main} 76%, ${cardBg}) 0%, color-mix(in srgb, ${toneColors.main} 34%, ${cardBg}) 100%)`
                        : `linear-gradient(180deg, color-mix(in srgb, ${ink} 28%, ${cardBg}) 0%, color-mix(in srgb, ${ink} 12%, ${cardBg}) 100%)`;

                    const barBorder = isHighlighted
                      ? `2.5px solid ${toneColors.main}`
                      : hasExplicitTone
                        ? `1.5px solid color-mix(in srgb, ${toneColors.main} 50%, transparent)`
                        : `1.5px solid color-mix(in srgb, ${ink} 22%, transparent)`;

                    const barShadow = isHighlighted
                      ? `0 0 28px color-mix(in srgb, ${toneColors.main} 36%, transparent), inset 0 2px 0 color-mix(in srgb, ${tokens.maskWhite} 45%, transparent)`
                      : `inset 0 1.5px 0 color-mix(in srgb, ${tokens.maskWhite} 30%, transparent)`;

                    const displayValue =
                      bar.valueLabel ?? formatAnimatedValue(bar.value, growP, unit);

                    return (
                      <div
                        key={`bar-col-${idx}`}
                        style={{
                          height: '100%',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'flex-end',
                          alignItems: 'center',
                        }}
                      >
                        {/* 柱顶数值药丸 */}
                        <div
                          style={{
                            marginBottom: 10,
                            padding: isHighlighted ? '6px 18px' : '4px 12px',
                            borderRadius: 999,
                            background: isHighlighted ? toneColors.main : 'transparent',
                            color: isHighlighted ? toneColors.ink : ink,
                            boxShadow: isHighlighted ? tokens.shadowSm : 'none',
                            fontSize: isHighlighted ? 28 : 26,
                            fontWeight: 900,
                            lineHeight: 1.15,
                            fontFamily: tokens.monoFamily,
                            fontVariantNumeric: 'tabular-nums',
                            whiteSpace: 'nowrap',
                            opacity: pillP,
                            transform: `translateY(${((1 - pillP) * 10).toFixed(2)}px)`,
                          }}
                        >
                          {displayValue}
                        </div>

                        {/* 柱体（底部锚定，height 生长保持圆角不压扁） */}
                        <div
                          style={{
                            position: 'relative',
                            width: '100%',
                            maxWidth: barMaxWidth,
                            height: `${heightPct.toFixed(2)}%`,
                            minHeight: growP > 0.01 ? 10 : 0,
                            borderRadius: '14px 14px 4px 4px',
                            background: barBg,
                            border: barBorder,
                            borderBottom: 'none',
                            boxShadow: barShadow,
                            boxSizing: 'border-box',
                            opacity: Math.min(1, growP * 2.2),
                          }}
                        >
                          {/* 左侧受光高光条 */}
                          <div
                            aria-hidden="true"
                            style={{
                              position: 'absolute',
                              left: 0,
                              top: 0,
                              bottom: 0,
                              width: '32%',
                              borderRadius: '12px 0 0 2px',
                              background: `linear-gradient(90deg, color-mix(in srgb, ${tokens.maskWhite} 24%, transparent), transparent)`,
                              pointerEvents: 'none',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* 可选水平基准虚线 + 胶囊标签 */}
                {baseline && baselineP > 0.01 && (
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      bottom: `${baselinePct.toFixed(2)}%`,
                      height: 56,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'flex-end',
                      zIndex: 4,
                      pointerEvents: 'none',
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
                        strokeWidth="3"
                        strokeDasharray="14 10"
                      />
                    </svg>
                    <div
                      style={{
                        position: 'absolute',
                        right: 8,
                        bottom: 12,
                        padding: '5px 18px',
                        borderRadius: 999,
                        background: cardBg,
                        border: `2px solid ${tokens.danger}`,
                        color: tokens.danger,
                        boxShadow: tokens.shadowSm,
                        fontSize: 26,
                        fontWeight: 800,
                        lineHeight: 1.2,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {baseline.label}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 底部柱标签行（与柱群列对齐，字高 >= 26px） */}
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 18,
                flexShrink: 0,
              }}
            >
              <div style={{ width: 96, flexShrink: 0 }} />
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  display: 'grid',
                  gridTemplateColumns: `repeat(${barCount}, minmax(0, 1fr))`,
                  gap: barCount >= 6 ? 18 : 26,
                  paddingLeft: 12,
                  paddingRight: 12,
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
                        lineHeight: 1.25,
                        color: isHighlighted ? ink : muted,
                        textAlign: 'center',
                        opacity: lp,
                      }}
                    >
                      {bar.label}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

BarCompareShot.displayName = 'BarCompareShot';
