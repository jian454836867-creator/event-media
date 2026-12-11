import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import type { ArchetypeThemeTokens } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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

function resolveTone(
  tokens: ArchetypeThemeTokens,
  tone: GaugeReadoutTone,
): { main: string; soft: string; inkOnMain: string } {
  switch (tone) {
    case 'danger':
      return { main: tokens.danger, soft: tokens.dangerSoft, inkOnMain: tokens.textPrimary };
    case 'positive':
      return { main: tokens.positive, soft: tokens.positiveSoft, inkOnMain: tokens.textPrimary };
    case 'info':
      return { main: tokens.info, soft: tokens.infoSoft, inkOnMain: tokens.textPrimary };
    case 'accent':
    default:
      return { main: tokens.accent, soft: tokens.accentSoft, inkOnMain: tokens.accentInk };
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function cubicOut(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}

/**
 * 确定性单次超调阻尼曲线：u=0 -> 0，u=2/3 附近平滑过冲 ~9%，u=1 精确归 1（cos(1.5π)=0），无接缝且落定后零抖动
 */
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
 * 受控叙事母版：精密仪表读数（GaugeReadoutShot）
 * - variant="dial"：半圆扫针表盘，12 帧满弧自检后带阻尼回摆精准落定，同步弹出大数字读数与状态胶囊
 * - variant="tape"：水平精密标尺滚带滑过固定中线指针，减速超调后锁死目标值，下方配高精度数字读数窗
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
  const statusPillBg = tonePalette.soft;
  const statusPillInk = tone === 'accent' && isLightCard ? ink : tonePalette.main;

  // ── 形态 A：半圆扫针表盘（dial） ──
  const renderDial = () => {
    const START_F = 8;
    const SWEEP_END = START_F + 12; // 12f 满弧自检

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

    const SVG_W = 920;
    const SVG_H = 385;
    const CX = 460;
    const CY = 328;
    const R = 252;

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
          strokeWidth={isMajor ? 3.5 : 2}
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
            fontSize={22}
            fontWeight={700}
            fill={isDangerZone ? tokens.danger : muted}
          >
            {formatMetric(tickVal, inferDecimals(tickVal))}
          </text>,
        );
      }
    }

    const renderNeedleShape = (deg: number, opacity: number, key?: string) => (
      <g
        key={key}
        transform={`rotate(${deg.toFixed(3)} ${CX} ${CY})`}
        opacity={opacity}
      >
        <path
          d={`M ${CX - 30} ${CY - 6} L ${CX + R - 16} ${CY - 2} L ${CX + R - 16} ${CY + 2} L ${CX - 30} ${CY + 6} Z`}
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
    const [tx0, ty0] = polarPoint(CX, CY, thresholdDeg, R + 16);
    const [tx1, ty1] = polarPoint(CX, CY, thresholdDeg, R - 16);

    return (
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={120}>
        <div
          style={{
            width: '100%',
            height: '95%',
            borderRadius: 28,
            background: tokens.surfaceBg,
            border: `2px solid ${tokens.surfaceBorder}`,
            boxShadow: tokens.shadowLg,
            padding: '32px 52px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxSizing: 'border-box',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 顶栏：指标名 + 落定状态胶囊 */}
          <div
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 20,
              paddingBottom: 14,
              borderBottom: `1.5px solid ${tokens.surfaceBorder}`,
            }}
          >
            <div
              style={{
                fontSize: 34,
                fontWeight: 800,
                color: ink,
                lineHeight: 1.2,
              }}
            >
              {label}
            </div>
            {statusText ? (
              <div
                style={{
                  padding: '8px 24px',
                  borderRadius: 999,
                  background: statusPillBg,
                  border: `2px solid color-mix(in srgb, ${tonePalette.main} 46%, transparent)`,
                  color: statusPillInk,
                  fontSize: 28,
                  fontWeight: 800,
                  opacity: readoutPopP,
                  transform: `scale(${(0.92 + 0.08 * readoutPopP).toFixed(4)})`,
                  whiteSpace: 'nowrap',
                }}
              >
                {statusText}
              </div>
            ) : (
              <div
                style={{
                  fontFamily: tokens.monoFamily,
                  fontSize: 28,
                  fontWeight: 700,
                  color: muted,
                  whiteSpace: 'nowrap',
                }}
              >
                {`${formatMetric(safeMin, inferDecimals(safeMin))} – ${formatMetric(safeMax, inferDecimals(safeMax))} ${unit}`}
              </div>
            )}
          </div>

          {/* 中央半圆表盘 SVG */}
          <div
            style={{
              width: '100%',
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 0,
            }}
          >
            <svg
              viewBox={`0 0 ${SVG_W} ${SVG_H}`}
              style={{
                width: '100%',
                maxWidth: 920,
                height: '100%',
                maxHeight: 385,
                overflow: 'visible',
              }}
            >
              {/* 外围细装饰弧 */}
              <path
                d={semiArcPath(CX, CY, R + 18, 180, 360)}
                fill="none"
                stroke={tokens.chartGrid}
                strokeWidth={2}
              />
              {/* 底层主轨道 */}
              <path
                d={semiArcPath(CX, CY, R, 180, 360)}
                fill="none"
                stroke={tokens.skeletonSoft}
                strokeWidth={22}
                strokeLinecap="round"
              />
              {/* 阈值警戒弧段 */}
              {hasThreshold && (
                <path
                  d={semiArcPath(CX, CY, R, thresholdDeg, 360)}
                  fill="none"
                  stroke={`color-mix(in srgb, ${tokens.danger} 34%, transparent)`}
                  strokeWidth={22}
                  strokeLinecap="round"
                />
              )}
              {/* 跟随指针的活跃进度弧 */}
              {currentRatio > 0.005 && (
                <path
                  d={semiArcPath(CX, CY, R, 180, 180 + clamp(currentRatio, 0, 1) * 180)}
                  fill="none"
                  stroke={tonePalette.main}
                  strokeWidth={22}
                  strokeLinecap="round"
                />
              )}
              {ticks}
              {/* 阈值径向标线 */}
              {hasThreshold && (
                <line
                  x1={tx0}
                  y1={ty0}
                  x2={tx1}
                  y2={ty1}
                  stroke={tokens.danger}
                  strokeWidth={4}
                  strokeLinecap="round"
                />
              )}
              {/* 指针拖影 + 实体指针 + 中心轴帽 */}
              {ghosts}
              {renderNeedleShape(currentDeg, 1)}
              <circle cx={CX} cy={CY} r={22} fill={ink} />
              <circle cx={CX} cy={CY} r={9} fill={tonePalette.main} />
            </svg>
          </div>

          {/* 底部大读数（落定同帧弹出） */}
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'center',
              gap: 16,
              opacity: readoutPopP,
              transform: `translateY(${((1 - readoutPopP) * 10).toFixed(2)}px) scale(${(0.92 + 0.08 * readoutPopP).toFixed(4)})`,
            }}
          >
            <span
              style={{
                fontSize: 92,
                fontWeight: 900,
                lineHeight: 1.0,
                color: ink,
                fontFamily: tokens.latinFamily,
                letterSpacing: '-0.03em',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {formatMetric(clampedValue, decimals)}
            </span>
            <span
              style={{
                fontSize: 42,
                fontWeight: 800,
                color: muted,
              }}
            >
              {unit}
            </span>
            {hasThreshold && (
              <span
                style={{
                  marginLeft: 18,
                  padding: '6px 18px',
                  borderRadius: 12,
                  background: tokens.dangerSoft,
                  color: tokens.danger,
                  fontFamily: tokens.monoFamily,
                  fontSize: 28,
                  fontWeight: 800,
                  whiteSpace: 'nowrap',
                }}
              >
                {`阈值 ${formatMetric(threshold, inferDecimals(threshold))}${unit}`}
              </span>
            )}
          </div>
        </div>
      </ShotFrame>
    );
  };

  // ── 形态 B：水平精密滚带定针（tape） ──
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

    const SVG_W = 1440;
    const SVG_H = 236;
    const CENTER_X = SVG_W / 2;
    const RULER_LEFT = 24;
    const RULER_RIGHT = SVG_W - 24;
    const RULER_TOP = 34;
    const RULER_H = 162;

    const majorStep = pickNiceStep(span / 8);
    const minorStep = majorStep / 5;
    const pxPerUnit = Math.max(1040 / span, 180 / majorStep);

    const visibleUnitsHalf = (SVG_W / 2) / pxPerUnit;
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
      const isDangerTick = hasThreshold && tickVal >= threshold && tickVal <= safeMax + minorStep * 0.2;

      const tickH = isMajor ? 56 : 28;
      tapeTicks.push(
        <line
          key={`tt-${idx}`}
          x1={x}
          y1={RULER_TOP + 12}
          x2={x}
          y2={RULER_TOP + 12 + tickH}
          stroke={isDangerTick ? tokens.danger : isMajor ? ink : tokens.chartAxis}
          strokeOpacity={(isOutOfRange ? 0.28 : isMajor ? 0.9 : 0.65) * edgeAlpha}
          strokeWidth={isMajor ? 3.5 : 2}
          strokeLinecap="round"
        />,
      );

      if (isMajor && edgeAlpha > 0.15) {
        tapeTicks.push(
          <text
            key={`tl-${idx}`}
            x={x}
            y={RULER_TOP + 114}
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

    const readoutBoxBg = isLightCard ? tokens.darkPanelBg : tokens.surfaceAltBg;
    const readoutBoxBorder = isLightCard ? tokens.darkPanelBorder : tokens.surfaceBorder;
    const readoutBoxText = isLightCard ? tokens.darkPanelText : tokens.textPrimary;

    return (
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={96}>
        <div
          style={{
            width: '100%',
            height: '92%',
            borderRadius: 28,
            background: tokens.surfaceBg,
            border: `2px solid ${tokens.surfaceBorder}`,
            boxShadow: tokens.shadowLg,
            padding: '34px 48px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxSizing: 'border-box',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 顶栏：指标名 + 状态胶囊 */}
          <div
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 20,
              paddingBottom: 14,
              borderBottom: `1.5px solid ${tokens.surfaceBorder}`,
            }}
          >
            <div style={{ fontSize: 34, fontWeight: 800, color: ink }}>{label}</div>
            {statusText ? (
              <div
                style={{
                  padding: '8px 24px',
                  borderRadius: 999,
                  background: statusPillBg,
                  border: `2px solid color-mix(in srgb, ${tonePalette.main} 46%, transparent)`,
                  color: statusPillInk,
                  fontSize: 28,
                  fontWeight: 800,
                  opacity: readoutPopP,
                  transform: `scale(${(0.92 + 0.08 * readoutPopP).toFixed(4)})`,
                  whiteSpace: 'nowrap',
                }}
              >
                {statusText}
              </div>
            ) : (
              <div
                style={{
                  fontFamily: tokens.monoFamily,
                  fontSize: 28,
                  fontWeight: 700,
                  color: muted,
                  whiteSpace: 'nowrap',
                }}
              >
                {`${formatMetric(safeMin, inferDecimals(safeMin))} – ${formatMetric(safeMax, inferDecimals(safeMax))} ${unit}`}
              </div>
            )}
          </div>

          {/* 中央水平精密标尺滚带 + 固定中心红/强调指针 */}
          <div
            style={{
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
                height: 236,
                overflow: 'visible',
              }}
            >
              {/* 标尺槽底 */}
              <rect
                x={RULER_LEFT}
                y={RULER_TOP}
                width={RULER_RIGHT - RULER_LEFT}
                height={RULER_H}
                rx={20}
                fill={tokens.surfaceAltBg}
                stroke={tokens.surfaceBorder}
                strokeWidth={2}
              />
              {/* 标尺顶缘基线 */}
              <line
                x1={RULER_LEFT + 20}
                y1={RULER_TOP + 12}
                x2={RULER_RIGHT - 20}
                y2={RULER_TOP + 12}
                stroke={tokens.chartGrid}
                strokeWidth={2}
              />

              {/* 滚动刻度与数字 */}
              {tapeTicks}

              {/* 随带滚动的阈值虚线标记 */}
              {showThresholdMarker && (
                <g opacity={thresholdAlpha}>
                  <line
                    x1={thresholdX}
                    y1={RULER_TOP + 4}
                    x2={thresholdX}
                    y2={RULER_TOP + RULER_H - 4}
                    stroke={tokens.danger}
                    strokeWidth={3}
                    strokeDasharray="8 6"
                  />
                  <polygon
                    points={`${thresholdX - 10},${RULER_TOP + RULER_H - 4} ${thresholdX + 10},${RULER_TOP + RULER_H - 4} ${thresholdX},${RULER_TOP + RULER_H - 18}`}
                    fill={tokens.danger}
                  />
                </g>
              )}

              {/* 固定中心指针：上三角 + 贯通竖针 + 下三角 */}
              <polygon
                points={`${CENTER_X - 16},8 ${CENTER_X + 16},8 ${CENTER_X},34`}
                fill={pointerColor}
              />
              <line
                x1={CENTER_X}
                y1={28}
                x2={CENTER_X}
                y2={RULER_TOP + RULER_H + 6}
                stroke={pointerColor}
                strokeWidth={4.5}
                strokeLinecap="round"
              />
              <polygon
                points={`${CENTER_X - 16},${RULER_TOP + RULER_H + 30} ${CENTER_X + 16},${RULER_TOP + RULER_H + 30} ${CENTER_X},${RULER_TOP + RULER_H + 4}`}
                fill={pointerColor}
              />
            </svg>
          </div>

          {/* 下方大型数字读数窗 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 24,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                justifyContent: 'center',
                gap: 14,
                padding: '18px 46px',
                borderRadius: 20,
                background: readoutBoxBg,
                border: `2px solid ${readoutBoxBorder}`,
                boxShadow: tokens.shadowMd,
              }}
            >
              <span
                style={{
                  fontSize: 82,
                  fontWeight: 900,
                  lineHeight: 1.0,
                  color: readoutBoxText,
                  fontFamily: tokens.monoFamily,
                  letterSpacing: '-0.03em',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatMetric(currentVal, decimals)}
              </span>
              <span
                style={{
                  fontSize: 38,
                  fontWeight: 800,
                  color: tonePalette.main,
                }}
              >
                {unit}
              </span>
            </div>

            {hasThreshold && (
              <div
                style={{
                  padding: '14px 24px',
                  borderRadius: 16,
                  background: tokens.dangerSoft,
                  border: `1.5px solid color-mix(in srgb, ${tokens.danger} 40%, transparent)`,
                  color: tokens.danger,
                  fontFamily: tokens.monoFamily,
                  fontSize: 28,
                  fontWeight: 800,
                  whiteSpace: 'nowrap',
                }}
              >
                {`阈值 ${formatMetric(threshold, inferDecimals(threshold))}${unit}`}
              </div>
            )}
          </div>
        </div>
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
