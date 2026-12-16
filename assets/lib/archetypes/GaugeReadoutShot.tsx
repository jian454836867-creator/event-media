import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import type { ArchetypeThemeTokens } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export type GaugeReadoutVariant = 'dial' | 'tape';
export type GaugeReadoutTone = 'accent' | 'danger' | 'positive' | 'info';

export interface GaugeReadoutShotProps extends BaseArchetypeProps {
  /** 仪表形态：'dial' 半圆扫针表盘 / 'tape' 水平定针滚带标尺（默认 'dial'） */
  readonly variant?: GaugeReadoutVariant;
  /** 目标落定数值 */
  readonly value: number;
  /** 量程最小值 */
  readonly min: number;
  /** 量程最大值 */
  readonly max: number;
  /** 数值单位（如 "%" / "ms" / "元"） */
  readonly unit: string;
  /** 指标名称标签 */
  readonly label: string;
  /** 可选阈值警戒线 */
  readonly threshold?: number;
  /** 可选落定后弹出的状态胶囊文案 */
  readonly statusText?: string;
  /** 语义强调色（默认 'accent'） */
  readonly tone?: GaugeReadoutTone;
  /** 指针/滚带完全落定的帧号（默认 Math.min(Math.round(duration * 0.40), duration - 105)） */
  readonly settleFrame?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

function resolveTone(
  tokens: ArchetypeThemeTokens,
  tone: GaugeReadoutTone,
): { main: string; soft: string; glow: string } {
  switch (tone) {
    case 'danger':
      return { main: tokens.danger, soft: tokens.dangerSoft, glow: tokens.dangerGlow };
    case 'positive':
      return { main: tokens.positive, soft: tokens.positiveSoft, glow: tokens.positiveGlow };
    case 'info':
      return { main: tokens.info, soft: tokens.infoSoft, glow: tokens.infoGlow };
    case 'accent':
    default:
      return { main: tokens.accent, soft: tokens.accentSoft, glow: tokens.accentGlow };
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function cubicOut(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}

function dampedOvershoot(u: number): number {
  const c = clamp(u, 0, 1);
  if (c <= 0) return 0;
  if (c >= 1) return 1;
  return 1 - Math.exp(-3.55 * c) * Math.cos(Math.PI * 1.5 * c);
}

function inferDecimals(n: number): number {
  const rounded = Math.round(n * 100) / 100;
  if (Math.abs(rounded - Math.round(rounded)) < 1e-6) return 0;
  if (Math.abs(rounded * 10 - Math.round(rounded * 10)) < 1e-6) return 1;
  return 2;
}

function formatMetric(val: number, decimals: number): string {
  if (decimals > 0) return val.toFixed(decimals);
  return Math.round(val).toLocaleString('en-US');
}

function pickNiceStep(rawStep: number): number {
  if (rawStep <= 0) return 1;
  const exp = Math.floor(Math.log10(rawStep));
  const base = Math.pow(10, exp);
  const frac = rawStep / base;
  if (frac <= 1.2) return base;
  if (frac <= 2.5) return 2 * base;
  if (frac <= 5.5) return 5 * base;
  return 10 * base;
}

function polarPoint(cx: number, cy: number, deg: number, r: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function semiArcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const safeEnd = Math.max(startDeg + 0.05, endDeg);
  const [x0, y0] = polarPoint(cx, cy, startDeg, r);
  const [x1, y1] = polarPoint(cx, cy, safeEnd, r);
  const large = safeEnd - startDeg > 180 ? 1 : 0;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

/**
 * 受控叙事母版：精密仪表读数（GaugeReadoutShot · Optical Bento 3.0）
 * - variant="dial"：左舱光学白纸半圆扫针表盘 × 右舱黑钛大数字与阈值读数暗舱
 * - variant="tape"：上舱光学白纸内凹水平精密标尺滚带 × 下舱黑钛数字读数金库
 */
export const GaugeReadoutShot: React.FC<GaugeReadoutShotProps> = (props) => {
  const {
    shotId,
    duration,
    theme,
    variant = 'dial',
    value,
    min,
    max,
    unit,
    label,
    threshold,
    statusText,
    tone = 'accent',
    settleFrame,
  } = props;

  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);
  const tonePalette = resolveTone(tokens, tone);

  const safeMin = Math.min(min, max);
  const safeMax = max > min ? max : min + 1;
  const span = safeMax - safeMin;
  const clampedValue = clamp(value, safeMin, safeMax);
  const targetRatio = (clampedValue - safeMin) / span;
  const decimals = inferDecimals(clampedValue);

  const hasThreshold = threshold !== undefined && threshold > safeMin && threshold < safeMax;
  const thresholdRatio = hasThreshold ? (threshold - safeMin) / span : 0;

  const defaultSettle = Math.min(Math.round(duration * 0.4), duration - 105);
  const activeSettleFrame = Math.max(36, settleFrame ?? defaultSettle);

  const cardP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const readoutPopP = interpolate(
    frame,
    [activeSettleFrame - 6, activeSettleFrame + 8],
    [0, 1],
    CLAMP_OUT,
  );

  const isLightCard = tokens.preferLightSurface;
  const ink = isLightCard ? tokens.paperInk : tokens.textPrimary;
  const muted = isLightCard ? tokens.paperInkMuted : tokens.textMuted;
  const pointerColor = tone === 'accent' && isLightCard ? tokens.danger : tonePalette.main;

  const rangeStr = `${formatMetric(safeMin, inferDecimals(safeMin))} – ${formatMetric(safeMax, inferDecimals(safeMax))} ${unit}`;

  // ── 形态 A：半圆扫针表盘（左纸舱表盘 × 右黑钛数字舱） ──
  const renderDial = () => {
    const START_F = 8;
    const SWEEP_END = START_F + 12;

    const ratioAt = (f: number): number => {
      if (f <= START_F) return 0;
      if (f <= SWEEP_END) return cubicOut((f - START_F) / 12);
      if (f >= activeSettleFrame) return targetRatio;
      const u = (f - SWEEP_END) / Math.max(12, activeSettleFrame - SWEEP_END);
      const val = 1 + (targetRatio - 1) * dampedOvershoot(u);
      return clamp(val, -0.02, 1.03);
    };

    const currentRatio = ratioAt(frame);
    const prevRatio = ratioAt(Math.max(0, frame - 1));
    const currentDeg = 180 + currentRatio * 180;
    const deltaDeg = (currentRatio - prevRatio) * 180;

    const SVG_W = 860;
    const SVG_H = 388;
    const CX = 430;
    const CY = 330;
    const R = 248;

    const ticks: React.ReactNode[] = [];
    for (let i = 0; i <= 20; i++) {
      const rTick = i / 20;
      const deg = 180 + rTick * 180;
      const isMajor = i % 5 === 0;
      const isDangerZone = hasThreshold && rTick >= thresholdRatio;
      const [x0, y0] = polarPoint(CX, CY, deg, R - 18);
      const [x1, y1] = polarPoint(CX, CY, deg, isMajor ? R - 42 : R - 30);
      ticks.push(
        <line
          key={`dt-${i}`}
          x1={x0}
          y1={y0}
          x2={x1}
          y2={y1}
          stroke={isDangerZone ? tokens.danger : tokens.chartAxis}
          strokeWidth={isMajor ? 3 : 1.8}
          strokeLinecap="round"
        />,
      );
      if (isMajor) {
        const [lx, ly] = polarPoint(CX, CY, deg, R - 70);
        const tickVal = safeMin + rTick * span;
        ticks.push(
          <text
            key={`dl-${i}`}
            x={lx}
            y={ly}
            textAnchor="middle"
            dominantBaseline="central"
            data-hf-role="axis-tick"
            fontFamily={tokens.monoFamily}
            fontSize={23}
            fontWeight={700}
            fill={isDangerZone ? tokens.danger : muted}
          >
            {formatMetric(tickVal, inferDecimals(tickVal))}
          </text>,
        );
      }
    }

    const renderNeedleShape = (deg: number, opacity: number, key?: string) => (
      <g key={key} transform={`rotate(${deg.toFixed(3)} ${CX} ${CY})`} opacity={opacity}>
        <path
          d={`M ${CX - 28} ${CY - 5} L ${CX + R - 14} ${CY - 2} L ${CX + R - 14} ${CY + 2} L ${CX - 28} ${CY + 5} Z`}
          fill={pointerColor}
        />
      </g>
    );

    const ghosts =
      Math.abs(deltaDeg) > 3.5
        ? [1, 2, 3].map((step) =>
            renderNeedleShape(
              currentDeg - (deltaDeg * step) / 3.5,
              0.18 * (1 - step / 4),
              `gh-${step}`,
            ),
          )
        : null;

    const thresholdDeg = 180 + thresholdRatio * 180;
    const [tx0, ty0] = polarPoint(CX, CY, thresholdDeg, R + 15);
    const [tx1, ty1] = polarPoint(CX, CY, thresholdDeg, R - 15);

    const valFormatted = formatMetric(clampedValue, decimals);
    const totalWeight = valFormatted.length + unit.length * 1.3;
    const dialNumSize = totalWeight <= 6 ? 94 : totalWeight <= 10 ? 74 : 56;
    const dialUnitSize = Math.max(30, Math.round(dialNumSize * 0.44));

    return (
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
        <BentoChassis
          tokens={tokens}
          padding={10}
          gap={12}
          style={{
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 左舱：光学点阵半圆表盘 */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              flex: 1.24,
              padding: '22px 28px',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                paddingBottom: 12,
                borderBottom: `1px solid ${tokens.surfaceBorder}`,
                flexWrap: 'wrap',
              }}
            >
              <div
                style={{
                  fontSize: label.length > 16 ? 28 : 32,
                  fontWeight: 900,
                  color: ink,
                  lineHeight: 1.2,
                  minWidth: 0,
                }}
              >
                {label}
              </div>
              <div
                style={{
                  padding: '5px 16px',
                  borderRadius: 999,
                  background: tokens.recessedWellBg,
                  boxShadow: tokens.recessedWellShadow,
                  fontFamily: tokens.monoFamily,
                  fontSize: 26,
                  fontWeight: 700,
                  color: muted,
                }}
              >
                {rangeStr}
              </div>
            </div>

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
                viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                style={{
                  width: '100%',
                  maxWidth: 860,
                  height: '100%',
                  maxHeight: 388,
                  overflow: 'visible',
                }}
              >
                <path
                  d={semiArcPath(CX, CY, R + 18, 180, 360)}
                  fill="none"
                  stroke={tokens.chartGrid}
                  strokeWidth={1.6}
                />
                {/* 满量程内凹轨道弧 */}
                <path
                  d={semiArcPath(CX, CY, R, 180, 360)}
                  fill="none"
                  stroke={tokens.skeletonSoft}
                  strokeWidth={22}
                  strokeLinecap="round"
                />
                {hasThreshold && (
                  <path
                    d={semiArcPath(CX, CY, R, thresholdDeg, 360)}
                    fill="none"
                    stroke={colorMix(tokens.danger, 30)}
                    strokeWidth={22}
                    strokeLinecap="round"
                  />
                )}
                {currentRatio > 0.005 && (
                  <>
                    <path
                      d={semiArcPath(CX, CY, R, 180, 180 + clamp(currentRatio, 0, 1) * 180)}
                      fill="none"
                      stroke={tonePalette.main}
                      strokeOpacity={0.24}
                      strokeWidth={30}
                      strokeLinecap="round"
                    />
                    <path
                      d={semiArcPath(CX, CY, R, 180, 180 + clamp(currentRatio, 0, 1) * 180)}
                      fill="none"
                      stroke={tonePalette.main}
                      strokeWidth={22}
                      strokeLinecap="round"
                    />
                  </>
                )}
                {ticks}
                {hasThreshold && (
                  <line
                    x1={tx0}
                    y1={ty0}
                    x2={tx1}
                    y2={ty1}
                    stroke={tokens.danger}
                    strokeWidth={3.5}
                    strokeLinecap="round"
                  />
                )}
                {ghosts}
                {renderNeedleShape(currentDeg, 1)}
                {/* 双环光学轴帽 */}
                <circle cx={CX} cy={CY} r={26} fill={tonePalette.soft} />
                <circle cx={CX} cy={CY} r={18} fill={ink} />
                <circle cx={CX} cy={CY} r={7.5} fill={tonePalette.main} />
              </svg>
            </div>
          </PaperChamber>

          {/* 右舱：阳极黑钛落定读数与状态暗舱 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tonePalette.main}
            topBeamGlow={tonePalette.glow}
            glowColor={tonePalette.soft}
            watermark={unit.slice(0, 3) || '%'}
            style={{
              flex: 0.86,
              padding: '26px 32px',
              justifyContent: 'center',
              gap: 20,
            }}
          >
            {statusText && (
              <div
                style={{
                  alignSelf: 'flex-start',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 20px',
                  borderRadius: 999,
                  background: tonePalette.soft,
                  border: `1px solid ${colorMix(tonePalette.main, 52)}`,
                  color: tonePalette.main,
                  fontSize: 26,
                  fontWeight: 800,
                  lineHeight: 1.25,
                  opacity: readoutPopP,
                  transform: `scale(${(0.94 + 0.06 * readoutPopP).toFixed(4)})`,
                  maxWidth: '100%',
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    background: tonePalette.main,
                    boxShadow: `0 0 10px ${tonePalette.glow}`,
                    flexShrink: 0,
                  }}
                />
                <span style={{ minWidth: 0 }}>{statusText}</span>
              </div>
            )}

            {/* 落定核心大数字井 */}
            <div
              style={{
                padding: '22px 24px',
                borderRadius: 18,
                background: tokens.vaultWellBg,
                border: `1px solid ${tokens.vaultWellBorder}`,
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                opacity: Math.max(0.25, readoutPopP),
                transform: `translateY(${((1 - readoutPopP) * 8).toFixed(2)}px)`,
                minWidth: 0,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  flexWrap: 'wrap',
                  gap: 12,
                  minWidth: 0,
                }}
              >
                <span
                  style={{
                    fontSize: dialNumSize,
                    fontWeight: 900,
                    lineHeight: 1.02,
                    background: tokens.heroNumGradient,
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    color: tokens.darkPanelText,
                    fontFamily: tokens.latinFamily,
                    letterSpacing: '-0.03em',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {valFormatted}
                </span>
                <span
                  style={{
                    fontSize: dialUnitSize,
                    fontWeight: 800,
                    color: tonePalette.main,
                  }}
                >
                  {unit}
                </span>
              </div>

              {/* 满量程内凹线性刻度轨 */}
              <div
                aria-hidden="true"
                style={{
                  width: '100%',
                  height: 10,
                  borderRadius: 999,
                  background: tokens.vaultWellBg,
                  border: `1px solid ${tokens.vaultWellBorder}`,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${(clamp(currentRatio, 0.03, 1) * 100).toFixed(1)}%`,
                    height: '100%',
                    borderRadius: 999,
                    background: tonePalette.main,
                    boxShadow: `0 0 14px ${tonePalette.glow}`,
                  }}
                />
              </div>
            </div>

            {hasThreshold && (
              <div
                style={{
                  alignSelf: 'flex-start',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 18px',
                  borderRadius: 12,
                  background: tokens.dangerSoft,
                  border: `1px solid ${colorMix(tokens.danger, 45)}`,
                  color: tokens.danger,
                  fontFamily: tokens.monoFamily,
                  fontSize: 26,
                  fontWeight: 800,
                  maxWidth: '100%',
                }}
              >
                <VectorIcon name="alert" color={tokens.danger} size={22} />
                <span>{`阈值 ${formatMetric(threshold, inferDecimals(threshold))}${unit}`}</span>
              </div>
            )}
          </TitaniumVault>
        </BentoChassis>
      </ShotFrame>
    );
  };

  // ── 形态 B：水平精密滚带定针（上纸舱滚带标尺 × 下黑钛数字金库） ──
  const renderTape = () => {
    const SCROLL_START = 8;
    const startVal = targetRatio >= 0.35 ? safeMin : safeMax;

    const valAt = (f: number): number => {
      if (f <= SCROLL_START) return startVal;
      if (f >= activeSettleFrame) return clampedValue;
      const u = (f - SCROLL_START) / Math.max(16, activeSettleFrame - SCROLL_START);
      return startVal + (clampedValue - startVal) * dampedOvershoot(u);
    };

    const currentVal = valAt(frame);

    const SVG_W = 1560;
    const SVG_H = 216;
    const CENTER_X = SVG_W / 2;
    const RULER_LEFT = 20;
    const RULER_RIGHT = SVG_W - 20;
    const RULER_TOP = 28;
    const RULER_H = 156;

    const majorStep = pickNiceStep(span / 8);
    const minorStep = majorStep / 5;
    const pxPerUnit = Math.max(1080 / span, 180 / majorStep);

    const visibleUnitsHalf = SVG_W / 2 / pxPerUnit;
    const firstTickIndex = Math.floor((currentVal - visibleUnitsHalf) / minorStep);
    const lastTickIndex = Math.ceil((currentVal + visibleUnitsHalf) / minorStep);

    const tapeTicks: React.ReactNode[] = [];
    for (let idx = firstTickIndex; idx <= lastTickIndex; idx++) {
      const tickVal = idx * minorStep;
      const x = CENTER_X + (tickVal - currentVal) * pxPerUnit;
      if (x < RULER_LEFT + 18 || x > RULER_RIGHT - 18) continue;

      const edgeDist = Math.min(x - (RULER_LEFT + 18), RULER_RIGHT - 18 - x);
      const edgeAlpha = clamp(edgeDist / 110, 0, 1);
      const isMajor = Math.abs(idx % 5) === 0;
      const isOutOfRange = tickVal < safeMin - minorStep * 0.2 || tickVal > safeMax + minorStep * 0.2;
      const isDangerTick =
        hasThreshold && tickVal >= threshold && tickVal <= safeMax + minorStep * 0.2;

      const tickH = isMajor ? 52 : 26;
      tapeTicks.push(
        <line
          key={`tt-${idx}`}
          x1={x}
          y1={RULER_TOP + 12}
          x2={x}
          y2={RULER_TOP + 12 + tickH}
          stroke={isDangerTick ? tokens.danger : isMajor ? ink : tokens.chartAxis}
          strokeOpacity={(isOutOfRange ? 0.28 : isMajor ? 0.9 : 0.62) * edgeAlpha}
          strokeWidth={isMajor ? 3 : 1.8}
          strokeLinecap="round"
        />,
      );

      if (isMajor && edgeAlpha > 0.15) {
        tapeTicks.push(
          <text
            key={`tl-${idx}`}
            x={x}
            y={RULER_TOP + 108}
            textAnchor="middle"
            dominantBaseline="central"
            data-hf-role="axis-tick"
            fontFamily={tokens.monoFamily}
            fontSize={24}
            fontWeight={700}
            fill={isDangerTick ? tokens.danger : muted}
            fillOpacity={(isOutOfRange ? 0.35 : 0.92) * edgeAlpha}
          >
            {formatMetric(tickVal, inferDecimals(tickVal))}
          </text>,
        );
      }
    }

    const thresholdX = hasThreshold ? CENTER_X + (threshold - currentVal) * pxPerUnit : -999;
    const showThresholdMarker =
      hasThreshold && thresholdX >= RULER_LEFT + 28 && thresholdX <= RULER_RIGHT - 28;
    const thresholdAlpha = showThresholdMarker
      ? clamp(
          Math.min(thresholdX - (RULER_LEFT + 28), RULER_RIGHT - 28 - thresholdX) / 90,
          0,
          1,
        )
      : 0;

    const currentFormatted = formatMetric(currentVal, decimals);
    const tapeWeight = currentFormatted.length + unit.length * 1.25;
    const tapeNumSize = tapeWeight <= 8 ? 82 : tapeWeight <= 13 ? 66 : 52;

    return (
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={80}>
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
          {/* 上舱：光学白纸水平精密滚带标尺 */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              flex: 1.32,
              padding: '20px 30px',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 20,
                paddingBottom: 10,
                borderBottom: `1px solid ${tokens.surfaceBorder}`,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ fontSize: 32, fontWeight: 900, color: ink, minWidth: 0 }}>{label}</div>
              <div
                style={{
                  padding: '5px 16px',
                  borderRadius: 999,
                  background: tokens.recessedWellBg,
                  boxShadow: tokens.recessedWellShadow,
                  fontFamily: tokens.monoFamily,
                  fontSize: 26,
                  fontWeight: 700,
                  color: muted,
                }}
              >
                {rangeStr}
              </div>
            </div>

            <div
              style={{
                flex: 1,
                minHeight: 0,
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <svg
                viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                style={{
                  width: '100%',
                  height: 216,
                  overflow: 'visible',
                }}
              >
                {/* 满量程内凹标尺槽底 */}
                <rect
                  x={RULER_LEFT}
                  y={RULER_TOP}
                  width={RULER_RIGHT - RULER_LEFT}
                  height={RULER_H}
                  rx={18}
                  fill={tokens.recessedWellBg}
                  stroke={tokens.surfaceBorder}
                  strokeWidth={1.5}
                />
                <line
                  x1={RULER_LEFT + 20}
                  y1={RULER_TOP + 12}
                  x2={RULER_RIGHT - 20}
                  y2={RULER_TOP + 12}
                  stroke={tokens.chartGrid}
                  strokeWidth={1.6}
                />

                {tapeTicks}

                {showThresholdMarker && (
                  <g opacity={thresholdAlpha}>
                    <line
                      x1={thresholdX}
                      y1={RULER_TOP + 4}
                      x2={thresholdX}
                      y2={RULER_TOP + RULER_H - 4}
                      stroke={tokens.danger}
                      strokeWidth={2.5}
                      strokeDasharray="7 6"
                    />
                    <polygon
                      points={`${thresholdX - 9},${RULER_TOP + RULER_H - 4} ${thresholdX + 9},${RULER_TOP + RULER_H - 4} ${thresholdX},${RULER_TOP + RULER_H - 17}`}
                      fill={tokens.danger}
                    />
                  </g>
                )}

                {/* 固定激光中心准针 */}
                <polygon
                  points={`${CENTER_X - 14},6 ${CENTER_X + 14},6 ${CENTER_X},28`}
                  fill={pointerColor}
                />
                <line
                  x1={CENTER_X}
                  y1={24}
                  x2={CENTER_X}
                  y2={RULER_TOP + RULER_H + 6}
                  stroke={pointerColor}
                  strokeWidth={4}
                  strokeLinecap="round"
                />
                <polygon
                  points={`${CENTER_X - 14},${RULER_TOP + RULER_H + 26} ${CENTER_X + 14},${RULER_TOP + RULER_H + 26} ${CENTER_X},${RULER_TOP + RULER_H + 4}`}
                  fill={pointerColor}
                />
              </svg>
            </div>
          </PaperChamber>

          {/* 下舱：阳极黑钛高精度数字读数与告警金库 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tonePalette.main}
            topBeamGlow={tonePalette.glow}
            glowColor={tonePalette.soft}
            style={{
              flex: 0.72,
              padding: '18px 34px',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 24,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, flexWrap: 'wrap', minWidth: 0 }}>
              <span
                style={{
                  fontSize: tapeNumSize,
                  fontWeight: 900,
                  lineHeight: 1.0,
                  background: tokens.heroNumGradient,
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  color: tokens.darkPanelText,
                  fontFamily: tokens.monoFamily,
                  letterSpacing: '-0.03em',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {currentFormatted}
              </span>
              <span
                style={{
                  fontSize: 36,
                  fontWeight: 800,
                  color: tonePalette.main,
                }}
              >
                {unit}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', minWidth: 0 }}>
              {statusText && (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '8px 20px',
                    borderRadius: 999,
                    background: tonePalette.soft,
                    border: `1px solid ${colorMix(tonePalette.main, 52)}`,
                    color: tonePalette.main,
                    fontSize: 26,
                    fontWeight: 800,
                    opacity: readoutPopP,
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 999,
                      background: tonePalette.main,
                      boxShadow: `0 0 10px ${tonePalette.glow}`,
                      flexShrink: 0,
                    }}
                  />
                  <span>{statusText}</span>
                </div>
              )}
              {hasThreshold && (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '8px 18px',
                    borderRadius: 12,
                    background: tokens.dangerSoft,
                    border: `1px solid ${colorMix(tokens.danger, 45)}`,
                    color: tokens.danger,
                    fontFamily: tokens.monoFamily,
                    fontSize: 26,
                    fontWeight: 800,
                  }}
                >
                  <VectorIcon name="alert" color={tokens.danger} size={22} />
                  <span>{`阈值 ${formatMetric(threshold, inferDecimals(threshold))}${unit}`}</span>
                </div>
              )}
            </div>
          </TitaniumVault>
        </BentoChassis>
      </ShotFrame>
    );
  };

  return (
    <ArchetypeStage {...props} component="GaugeReadoutShot" contractProps={props}>
      {variant === 'tape' ? renderTape() : renderDial()}
    </ArchetypeStage>
  );
};

GaugeReadoutShot.displayName = 'GaugeReadoutShot';
