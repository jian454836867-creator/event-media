import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface AxisRescalePoint {
  /** 横轴节点标签（如 "Jan"、"2023"、"Q1"） */
  readonly label: string;
  /** 纵轴数值（旧量程内） */
  readonly value: number;
}

export interface AxisRescaleShotProps extends BaseArchetypeProps {
  /** 历史数据序列（2–6 个节点），先在旧刻度下爬升 */
  readonly series: readonly AxisRescalePoint[];
  /** 突破旧上限的爆表数值（高于 oldMax） */
  readonly breakValue: number;
  /** 爆表节点与真值徽章文案（如 "Dec · 340k"） */
  readonly breakLabel: string;
  /** 爆表前 Y 轴上限 */
  readonly oldMax: number;
  /** 重标后 Y 轴上限 */
  readonly newMax: number;
  /** 数值与纵轴单位（如 "k"、"%"、"亿"） */
  readonly unit: string;
  /** 爆表突破起始帧（默认 Math.min(Math.round(duration * 0.36), duration - 105)） */
  readonly shockFrame?: number;
  /** 可选卡片右上角口径说明 */
  readonly note?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const CLAMP_EXPO = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.exp),
} as const;

const CLAMP_SHOCK = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.bezier(0.68, 0, 0.34, 1),
} as const;

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

const formatTick = (val: number, unit: string): string => {
  const rounded = Math.abs(val) >= 10 ? Math.round(val) : Math.round(val * 100) / 100;
  return `${rounded}${unit}`;
};

const estimateTextWidth = (text: string, fontSize: number): number => {
  let width = 0;
  for (const ch of text) {
    width += ch.charCodeAt(0) > 127 ? fontSize * 1.02 : fontSize * 0.62;
  }
  return Math.ceil(width);
};

/**
 * 受控叙事母版：轴爆表重标（AxisRescaleShot · Optical Bento 3.0）
 * 顶部黑钛量程遥测暗舱 × 下方光学点阵白纸主坐标画布（剔除 45° 斜纹，升级为垂直光学渐变与双环锚点）
 */
export const AxisRescaleShot: React.FC<AxisRescaleShotProps> = (props) => {
  const {
    shotId,
    duration,
    theme,
    series,
    breakValue,
    breakLabel,
    oldMax,
    newMax,
    unit,
    shockFrame: shockFrameProp,
    note,
  } = props;

  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);
  const uid = shotId.replace(/[^a-zA-Z0-9_-]/g, '') || 'axis';

  const safeOldMax = Math.max(1e-6, oldMax);
  const safeNewMax = Math.max(safeOldMax * 1.2, newMax, breakValue);
  const safeSeries: readonly AxisRescalePoint[] =
    series.length >= 2
      ? series.slice(0, 6)
      : series.length === 1
        ? [
            { label: series[0].label, value: Math.max(0, series[0].value * 0.5) },
            series[0],
          ]
        : [
            { label: 'T1', value: safeOldMax * 0.35 },
            { label: 'T2', value: safeOldMax * 0.72 },
          ];

  const defaultShockFrame = Math.max(
    18,
    Math.min(Math.round(duration * 0.36), duration - 105),
  );
  const shockFrame = Math.max(12, Math.min(duration - 54, shockFrameProp ?? defaultShockFrame));

  const drawStart = 6;
  const drawEnd = Math.max(drawStart + 8, shockFrame - 4);
  const warnStart = Math.max(drawStart + 4, shockFrame - 8);
  const shockEnd = shockFrame + 12;
  const pierceFrame = shockFrame + 5;
  const rescaleStart = shockEnd + 10;
  const rescaleEnd = rescaleStart + 16;
  const badgeStart = rescaleEnd - 2;

  const cardP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const ruleP = interpolate(frame, [2, 16], [0, 1], CLAMP_OUT);
  const rescaleP = interpolate(frame, [rescaleStart, rescaleEnd], [0, 1], CLAMP_EXPO);

  const activeMax = safeOldMax + (safeNewMax - safeOldMax) * rescaleP;

  // 近似 1:1 SVG 坐标系（宽裕边界，杜绝 HF_SVG_CLIPPED）
  const W = 1600;
  const H = 468;
  const padL = 148;
  const padR = 104;
  const padT = 68;
  const padB = 56;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const baseY = padT + plotH;
  const ceilY = padT;
  const shockTopY = 20;

  const totalCols = safeSeries.length + 1;
  const xOf = (idx: number): number => padL + (idx / (totalCols - 1)) * plotW;
  const yOf = (val: number): number => {
    const ratio = Math.max(0, Math.min(1.15, val / activeMax));
    return baseY - ratio * plotH;
  };

  const histSegments = safeSeries.length - 1;
  const drawT =
    interpolate(frame, [drawStart, drawEnd], [0, 1], CLAMP_OUT) * histSegments;

  const histPts: Array<readonly [number, number]> = [];
  const lastFullIdx = Math.min(histSegments, Math.floor(drawT));
  for (let i = 0; i <= lastFullIdx; i++) {
    histPts.push([xOf(i), yOf(safeSeries[i].value)]);
  }
  if (drawT < histSegments && drawT > lastFullIdx) {
    const frac = drawT - lastFullIdx;
    const xA = xOf(lastFullIdx);
    const yA = yOf(safeSeries[lastFullIdx].value);
    const xB = xOf(lastFullIdx + 1);
    const yB = yOf(safeSeries[lastFullIdx + 1].value);
    histPts.push([xA + (xB - xA) * frac, yA + (yB - yA) * frac]);
  }

  const histLineD = histPts
    .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(' ');

  const prevIdx = safeSeries.length - 1;
  const prevX = xOf(prevIdx);
  const prevY = yOf(safeSeries[prevIdx].value);
  const breakColX = xOf(totalCols - 1);
  const settledBreakY = yOf(breakValue);
  const shockOn = frame >= shockFrame;
  const shockT = interpolate(frame, [shockFrame, shockEnd], [0, 1], CLAMP_SHOCK);
  const currentTargetY = shockTopY + (settledBreakY - shockTopY) * rescaleP;
  const headX = prevX + (breakColX - prevX) * shockT;
  const headY = prevY + (currentTargetY - prevY) * shockT;

  const allPts: Array<readonly [number, number]> = shockOn
    ? [...histPts, [headX, headY]]
    : histPts;
  const areaD =
    allPts.length > 1
      ? `M ${allPts[0][0].toFixed(1)} ${baseY.toFixed(1)} ` +
        allPts.map(([x, y]) => `L ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ') +
        ` L ${allPts[allPts.length - 1][0].toFixed(1)} ${baseY.toFixed(1)} Z`
      : '';

  const crossDenom = Math.max(1, prevY - shockTopY);
  const crossRatio = Math.max(0, Math.min(1, (prevY - ceilY) / crossDenom));
  const crossX = prevX + crossRatio * (breakColX - prevX);
  const sincePierce = frame - pierceFrame;
  const crackP =
    sincePierce >= 0
      ? interpolate(frame, [pierceFrame, pierceFrame + 6], [0, 1], CLAMP_OUT) *
        (1 - rescaleP)
      : 0;

  const shakeY =
    sincePierce >= 0 && sincePierce < 12
      ? 7 * Math.exp(-sincePierce / 3.0) * Math.sin(sincePierce * 1.9)
      : 0;

  const warnP =
    interpolate(frame, [warnStart, shockFrame], [0, 1], CLAMP_OUT) * (1 - rescaleP);
  const hangGlow = shockOn
    ? interpolate(frame, [shockEnd - 3, shockEnd + 2], [0, 1], CLAMP_OUT) *
      (1 - rescaleP)
    : 0;

  const badgeP = interpolate(frame, [badgeStart, badgeStart + 12], [0, 1], CLAMP_OUT);
  const rippleP = interpolate(frame, [badgeStart, badgeStart + 18], [0, 1], CLAMP_OUT);

  const isLight = tokens.preferLightSurface;
  const cardInk = isLight ? tokens.paperInk : tokens.textPrimary;
  const cardMuted = isLight ? tokens.paperInkMuted : tokens.textMuted;

  const tickFractions = [0.25, 0.5, 0.75, 1] as const;

  const valueText = formatTick(breakValue, unit);
  const badgeTextW = Math.max(
    estimateTextWidth(valueText, 34),
    estimateTextWidth(breakLabel, 26),
  );
  const badgeW = Math.max(220, Math.min(plotW - 80, badgeTextW + 52));
  const badgeH = 92;
  const badgeX = Math.max(padL + 16, Math.min(W - padR - badgeW - 16, breakColX - badgeW - 32));
  const badgeY = Math.max(
    padT + 10,
    Math.min(baseY - badgeH - 12, headY - badgeH / 2),
  );

  const shards =
    sincePierce >= 0 && sincePierce <= 22
      ? [0, 1, 2].map((k) => {
          const t = sincePierce / 22;
          const easeT = 1 - Math.pow(1 - t, 3);
          const dir = k % 2 === 0 ? -1 : 1;
          const speed = [1, 0.74, 0.52][k];
          const sx = crossX + dir * (14 + 120 * speed * easeT);
          const sy = ceilY - (78 - k * 20) * easeT + 132 * t * t;
          const sw = [26, 20, 14][k];
          const rot = dir * (180 - k * 40) * t;
          return (
            <rect
              key={`shard-${k}`}
              x={sx - sw / 2}
              y={sy - 2.5}
              width={sw}
              height={5}
              rx={2}
              fill={tokens.danger}
              opacity={Math.max(0, 1 - t)}
              transform={`rotate(${rot.toFixed(1)} ${sx.toFixed(1)} ${sy.toFixed(1)})`}
            />
          );
        })
      : null;

  const isAlertPhase = warnP > 0.15 || shockOn;
  const statusText =
    rescaleP > 0.35
      ? `量程重标 · 上限 ${formatTick(safeNewMax, unit)}`
      : isAlertPhase
        ? `突破上限 ${formatTick(safeOldMax, unit)}`
        : `基准量程 · 上限 ${formatTick(safeOldMax, unit)}`;

  const breakTickLong = estimateTextWidth(breakLabel, 24) > 160;

  return (
    <ArchetypeStage {...props} component="AxisRescaleShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          padding={10}
          gap={12}
          style={{
            flexDirection: 'column',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 14).toFixed(2)}px)`,
          }}
        >
          {/* 顶部黑钛量程监控暗舱 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={isAlertPhase ? tokens.danger : tokens.info}
            topBeamGlow={isAlertPhase ? tokens.dangerGlow : tokens.infoGlow}
            glowColor={isAlertPhase ? tokens.dangerSoft : tokens.infoSoft}
            style={{
              flexShrink: 0,
              padding: '14px 26px',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 18,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', minWidth: 0 }}>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '6px 18px',
                  borderRadius: 999,
                  background: isAlertPhase ? tokens.dangerSoft : tokens.vaultWellBg,
                  border: `1px solid ${
                    isAlertPhase ? colorMix(tokens.danger, 50) : tokens.vaultWellBorder
                  }`,
                  fontSize: 26,
                  fontWeight: 800,
                  color: isAlertPhase ? tokens.danger : tokens.darkPanelText,
                  lineHeight: 1.25,
                }}
              >
                <VectorIcon
                  name={isAlertPhase ? 'bolt' : 'up'}
                  color={isAlertPhase ? tokens.danger : tokens.info}
                  size={22}
                />
                <span>{statusText}</span>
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
            </div>

            <div
              style={{
                padding: '6px 18px',
                borderRadius: 12,
                background: tokens.vaultWellBg,
                border: `1px solid ${badgeP > 0.2 ? colorMix(tokens.danger, 48) : tokens.vaultWellBorder}`,
                fontFamily: tokens.monoFamily,
                fontSize: 28,
                fontWeight: 900,
                color: badgeP > 0.2 ? tokens.danger : tokens.accent,
                lineHeight: 1.2,
                minWidth: 0,
              }}
            >
              {badgeP > 0.2 ? `${breakLabel} · ${valueText}` : `MAX ${formatTick(safeOldMax, unit)}`}
            </div>
          </TitaniumVault>

          {/* 下方光学点阵白纸主坐标舱 */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              flex: 1,
              padding: '12px 22px 10px',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                flex: 1,
                minHeight: 0,
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                transform: `translateY(${shakeY.toFixed(2)}px)`,
              }}
            >
              <svg
                viewBox={`0 0 ${W} ${H}`}
                width="100%"
                height="100%"
                preserveAspectRatio="xMidYMid meet"
                style={{ overflow: 'visible' }}
              >
                <defs>
                  <linearGradient id={`arsArea-${uid}`} x1="0" y1={padT} x2="0" y2={baseY} gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor={shockOn ? tokens.danger : tokens.info} stopOpacity="0.22" />
                    <stop offset="100%" stopColor={tokens.info} stopOpacity="0.01" />
                  </linearGradient>
                  <filter
                    id={`arsGlow-${uid}`}
                    x="-30%"
                    y="-30%"
                    width="160%"
                    height="160%"
                  >
                    <feGaussianBlur stdDeviation="8" />
                  </filter>
                </defs>

                {/* 满量程内凹坐标槽 */}
                <rect
                  x={padL}
                  y={padT}
                  width={plotW}
                  height={plotH}
                  rx={14}
                  fill={tokens.recessedWellBg}
                  stroke={tokens.surfaceBorder}
                  strokeWidth="1"
                />

                {/* 水平网格线（基础 3 条 + 重标加密 4 条） */}
                {tickFractions.slice(0, 3).map((frac, idx) => {
                  const yy = baseY - frac * plotH;
                  return (
                    <line
                      key={`grid-main-${idx}`}
                      x1={padL}
                      y1={yy}
                      x2={padL + plotW * ruleP}
                      y2={yy}
                      stroke={tokens.chartGrid}
                      strokeWidth="1.4"
                    />
                  );
                })}

                {rescaleP > 0.02 &&
                  [0.125, 0.375, 0.625, 0.875].map((frac, idx) => {
                    const yy = baseY - frac * plotH;
                    return (
                      <line
                        key={`grid-dense-${idx}`}
                        x1={padL}
                        y1={yy}
                        x2={padL + plotW * rescaleP}
                        y2={yy}
                        stroke={tokens.chartGrid}
                        strokeWidth="1.1"
                        strokeDasharray="4 8"
                        opacity={rescaleP * 0.85}
                      />
                    );
                  })}

                {/* 光学垂直渐变面积（零斜纹） */}
                {areaD && <path d={areaD} fill={`url(#arsArea-${uid})`} />}

                {/* 基线（0 轴） */}
                <line
                  x1={padL}
                  y1={baseY}
                  x2={padL + plotW * ruleP}
                  y2={baseY}
                  stroke={tokens.chartAxis}
                  strokeWidth="2.2"
                />

                {/* 天花板规线：预警转红，穿透瞬间裂开 */}
                {(() => {
                  const lineColor = warnP > 0.05 || crackP > 0.01 ? tokens.danger : cardInk;
                  const lineOpacity = warnP > 0.05 || crackP > 0.01 ? 0.95 : 0.42;
                  const xRight = padL + plotW * ruleP;
                  const gap = 22 * crackP;
                  if (crackP <= 0.01) {
                    return (
                      <line
                        x1={padL}
                        y1={ceilY}
                        x2={xRight}
                        y2={ceilY}
                        stroke={lineColor}
                        strokeOpacity={lineOpacity}
                        strokeWidth="2.4"
                      />
                    );
                  }
                  return (
                    <>
                      <line
                        x1={padL}
                        y1={ceilY}
                        x2={Math.max(padL, crossX - gap)}
                        y2={ceilY}
                        stroke={lineColor}
                        strokeOpacity={lineOpacity}
                        strokeWidth="2.4"
                      />
                      <line
                        x1={Math.min(xRight, crossX + gap)}
                        y1={ceilY}
                        x2={xRight}
                        y2={ceilY}
                        stroke={lineColor}
                        strokeOpacity={lineOpacity}
                        strokeWidth="2.4"
                      />
                    </>
                  );
                })()}

                {shards}

                {/* Y 轴 0 刻度 */}
                <text
                  data-hf-role="axis-tick"
                  x={padL - 16}
                  y={baseY + 8}
                  textAnchor="end"
                  fill={cardMuted}
                  fontSize="24"
                  fontWeight="700"
                  fontFamily={tokens.monoFamily}
                  opacity={ruleP}
                >
                  0
                </text>

                {/* Y 轴旧刻度滑出 / 新刻度滑入 */}
                {tickFractions.map((frac, idx) => {
                  const yy = baseY - frac * plotH;
                  const isTop = idx === tickFractions.length - 1;
                  const sw = interpolate(
                    frame,
                    [rescaleStart + (3 - idx) * 1.5, rescaleEnd],
                    [0, 1],
                    CLAMP_EXPO,
                  );
                  return (
                    <g key={`ytick-${idx}`}>
                      {sw < 0.98 && (
                        <text
                          data-hf-role="axis-tick"
                          x={padL - 16}
                          y={yy + 8 + sw * 26}
                          textAnchor="end"
                          fill={isTop && warnP > 0.05 ? tokens.danger : cardMuted}
                          fontSize="24"
                          fontWeight={isTop && warnP > 0.05 ? '800' : '700'}
                          fontFamily={tokens.monoFamily}
                          opacity={(1 - sw) * ruleP}
                        >
                          {formatTick(safeOldMax * frac, unit)}
                        </text>
                      )}
                      {sw > 0.02 && (
                        <text
                          data-hf-role="axis-tick"
                          x={padL - 16}
                          y={yy + 8 + (sw - 1) * 26}
                          textAnchor="end"
                          fill={isTop ? cardInk : cardMuted}
                          fontSize="24"
                          fontWeight={isTop ? '800' : '700'}
                          fontFamily={tokens.monoFamily}
                          opacity={sw}
                        >
                          {formatTick(safeNewMax * frac, unit)}
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* X 轴标签 */}
                {safeSeries.map((pt, idx) => (
                  <text
                    key={`xlabel-${idx}`}
                    data-hf-role="axis-tick"
                    x={xOf(idx)}
                    y={baseY + 40}
                    textAnchor={idx === 0 && pt.label.length > 10 ? 'start' : 'middle'}
                    fill={cardMuted}
                    fontSize="24"
                    fontWeight="700"
                    fontFamily={tokens.fontFamily}
                    opacity={ruleP}
                  >
                    {pt.label}
                  </text>
                ))}
                <text
                  data-hf-role="axis-tick"
                  x={breakTickLong ? Math.min(W - 24, breakColX + 36) : breakColX}
                  y={baseY + 40}
                  textAnchor={breakTickLong ? 'end' : 'middle'}
                  fill={shockOn ? tokens.danger : cardMuted}
                  fontSize="24"
                  fontWeight={shockOn ? '800' : '700'}
                  fontFamily={tokens.fontFamily}
                  opacity={ruleP}
                >
                  {breakLabel}
                </text>

                {/* 历史折线与双环数据节点 */}
                {histLineD && (
                  <path
                    d={histLineD}
                    fill="none"
                    stroke={cardInk}
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {histPts.map(([px, py], idx) => (
                  <g key={`hpt-${idx}`}>
                    <circle cx={px} cy={py} r="12" fill={tokens.infoSoft} />
                    <circle
                      cx={px}
                      cy={py}
                      r="6"
                      fill={tokens.surfaceBg}
                      stroke={cardInk}
                      strokeWidth="2.5"
                    />
                  </g>
                ))}

                {/* 预警单次脉冲环 */}
                {frame >= warnStart && frame < shockFrame + 8 && (() => {
                  const pulseT = interpolate(
                    frame,
                    [warnStart, shockFrame + 6],
                    [0, 1],
                    CLAMP_OUT,
                  );
                  return (
                    <circle
                      cx={prevX}
                      cy={prevY}
                      r={10 + 34 * pulseT}
                      fill="none"
                      stroke={tokens.danger}
                      strokeWidth="2.5"
                      opacity={0.75 * (1 - pulseT)}
                    />
                  );
                })()}

                {/* 爆表突破段与双环光学锁定点 */}
                {shockOn && (
                  <>
                    {hangGlow > 0.01 && (
                      <line
                        x1={prevX}
                        y1={prevY}
                        x2={headX}
                        y2={headY}
                        stroke={tokens.danger}
                        strokeWidth="20"
                        strokeLinecap="round"
                        opacity={0.32 * hangGlow}
                        filter={`url(#arsGlow-${uid})`}
                      />
                    )}
                    <line
                      x1={prevX}
                      y1={prevY}
                      x2={headX}
                      y2={headY}
                      stroke={tokens.danger}
                      strokeWidth={8.5 - 2.5 * rescaleP}
                      strokeLinecap="round"
                    />
                    {badgeP > 0.01 && rippleP < 0.99 && (
                      <circle
                        cx={headX}
                        cy={headY}
                        r={14 + 40 * rippleP}
                        fill="none"
                        stroke={tokens.danger}
                        strokeWidth="2.5"
                        opacity={0.65 * (1 - rippleP)}
                      />
                    )}
                    <circle cx={headX} cy={headY} r={badgeP > 0.01 ? 22 : 16} fill={tokens.dangerSoft} />
                    <circle
                      cx={headX}
                      cy={headY}
                      r={badgeP > 0.01 ? 10 : 8}
                      fill={tokens.danger}
                      stroke={tokens.maskWhite}
                      strokeWidth="3"
                    />
                  </>
                )}

                {/* 真值锁定黑钛徽章（位于爆表点左侧安全区内） */}
                {badgeP > 0.01 && (
                  <g opacity={badgeP}>
                    <line
                      x1={badgeX + badgeW}
                      y1={badgeY + badgeH / 2}
                      x2={headX - 18}
                      y2={headY}
                      stroke={tokens.danger}
                      strokeWidth="2"
                      strokeDasharray="6 6"
                    />
                    <rect
                      x={badgeX}
                      y={badgeY}
                      width={badgeW}
                      height={badgeH}
                      rx="16"
                      fill={tokens.darkPanelBg}
                      stroke={tokens.danger}
                      strokeWidth="1.5"
                    />
                    <text
                      x={badgeX + 22}
                      y={badgeY + 43}
                      fill={tokens.danger}
                      fontSize="34"
                      fontWeight="900"
                      fontFamily={tokens.monoFamily}
                    >
                      {valueText}
                    </text>
                    <text
                      x={badgeX + 22}
                      y={badgeY + 76}
                      fill={tokens.darkPanelText}
                      fontSize="26"
                      fontWeight="700"
                      fontFamily={tokens.fontFamily}
                    >
                      {breakLabel}
                    </text>
                  </g>
                )}
              </svg>
            </div>
          </PaperChamber>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

AxisRescaleShot.displayName = 'AxisRescaleShot';
