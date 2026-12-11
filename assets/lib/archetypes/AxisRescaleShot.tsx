import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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
 * 编辑部受控叙事母版：轴爆表重标（AxisRescaleShot）
 * 历史折线在旧刻度下爬升 -> 爆表节点冲破天花板并触发阻尼微震 -> Y 轴平滑重标压缩旧线 -> 锁定真值徽章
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

  // 关键时间节点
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

  // 当前有效量程
  const activeMax = safeOldMax + (safeNewMax - safeOldMax) * rescaleP;

  // SVG 坐标系（宽裕四周留白，杜绝 HF_SVG_CLIPPED）
  const W = 1360;
  const H = 530;
  const padL = 148;
  const padR = 96;
  const padT = 82;
  const padB = 64;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const baseY = padT + plotH;
  const ceilY = padT;
  const shockTopY = 26; // 冲破天花板但仍在 viewBox 顶部安全区内

  const totalCols = safeSeries.length + 1;
  const xOf = (idx: number): number => padL + (idx / (totalCols - 1)) * plotW;
  const yOf = (val: number): number => {
    const ratio = Math.max(0, Math.min(1.15, val / activeMax));
    return baseY - ratio * plotH;
  };

  // 历史折线进度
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

  // 爆表段坐标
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

  // 穿透天花板交点与裂口
  const crossDenom = Math.max(1, prevY - shockTopY);
  const crossRatio = Math.max(0, Math.min(1, (prevY - ceilY) / crossDenom));
  const crossX = prevX + crossRatio * (breakColX - prevX);
  const sincePierce = frame - pierceFrame;
  const crackP =
    sincePierce >= 0
      ? interpolate(frame, [pierceFrame, pierceFrame + 6], [0, 1], CLAMP_OUT) *
        (1 - rescaleP)
      : 0;

  // 阻尼微震（严格在 12f 内衰减归零，绝无残余抖动）
  const shakeY =
    sincePierce >= 0 && sincePierce < 12
      ? 8 * Math.exp(-sincePierce / 3.0) * Math.sin(sincePierce * 1.9)
      : 0;

  // 预警与悬停泛光
  const warnP =
    interpolate(frame, [warnStart, shockFrame], [0, 1], CLAMP_OUT) * (1 - rescaleP);
  const hangGlow = shockOn
    ? interpolate(frame, [shockEnd - 3, shockEnd + 2], [0, 1], CLAMP_OUT) *
      (1 - rescaleP)
    : 0;

  // 端点落座与真值徽章
  const badgeP = interpolate(frame, [badgeStart, badgeStart + 12], [0, 1], CLAMP_OUT);
  const rippleP = interpolate(frame, [badgeStart, badgeStart + 18], [0, 1], CLAMP_OUT);

  const isLight = tokens.preferLightSurface;
  const cardInk = isLight ? tokens.paperInk : tokens.textPrimary;
  const cardMuted = isLight ? tokens.paperInkMuted : tokens.textMuted;

  const tickFractions = [0.25, 0.5, 0.75, 1] as const;

  // 真值徽章尺寸与安全位置（严格锁定在 SVG 内部，距右缘 >= 48px）
  const valueText = formatTick(breakValue, unit);
  const badgeTextW = Math.max(
    estimateTextWidth(valueText, 34),
    estimateTextWidth(breakLabel, 26),
  );
  const badgeW = Math.max(220, Math.min(380, badgeTextW + 52));
  const badgeH = 98;
  const badgeX = Math.max(padL + 16, Math.min(W - padR - badgeW, breakColX - badgeW - 30));
  const badgeY = Math.max(
    padT + 10,
    Math.min(baseY - badgeH - 12, headY - badgeH / 2),
  );

  // 穿透碎屑（3 片，在 22f 内完全消散）
  const shards =
    sincePierce >= 0 && sincePierce <= 22
      ? [0, 1, 2].map((k) => {
          const t = sincePierce / 22;
          const easeT = 1 - Math.pow(1 - t, 3);
          const dir = k % 2 === 0 ? -1 : 1;
          const speed = [1, 0.74, 0.52][k];
          const sx = crossX + dir * (14 + 120 * speed * easeT);
          const sy = ceilY - (86 - k * 22) * easeT + 140 * t * t;
          const sw = [28, 22, 14][k];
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

  const statusText =
    rescaleP > 0.35
      ? `量程重标 · 上限 ${formatTick(safeNewMax, unit)}`
      : warnP > 0.15 || shockOn
        ? `突破上限 ${formatTick(safeOldMax, unit)}`
        : `基准量程 · 上限 ${formatTick(safeOldMax, unit)}`;

  return (
    <ArchetypeStage {...props} component="AxisRescaleShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: 24,
            background: tokens.surfaceBg,
            border: `1.5px solid ${tokens.surfaceBorder}`,
            boxShadow: tokens.shadowLg,
            padding: '22px 36px 18px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            boxSizing: 'border-box',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 14).toFixed(2)}px)`,
          }}
        >
          {/* 卡片顶栏 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 24,
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <div
                style={{
                  padding: '6px 18px',
                  borderRadius: 999,
                  background:
                    warnP > 0.15 || shockOn
                      ? tokens.dangerSoft
                      : tokens.surfaceAltBg,
                  border: `1.5px solid ${
                    warnP > 0.15 || shockOn
                      ? colorMix(tokens.danger, 45)
                      : tokens.surfaceBorder
                  }`,
                  fontSize: 26,
                  fontWeight: 700,
                  color: warnP > 0.15 || shockOn ? tokens.danger : cardInk,
                  lineHeight: 1.3,
                  whiteSpace: 'nowrap',
                }}
              >
                {statusText}
              </div>
              {note && (
                <div
                  style={{
                    fontSize: 26,
                    fontWeight: 500,
                    color: cardMuted,
                    lineHeight: 1.3,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {note}
                </div>
              )}
            </div>

            <div
              style={{
                fontFamily: tokens.monoFamily,
                fontSize: 30,
                fontWeight: 800,
                color: badgeP > 0.2 ? tokens.danger : cardMuted,
                lineHeight: 1.2,
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              {badgeP > 0.2 ? `${breakLabel} · ${valueText}` : `MAX ${formatTick(safeOldMax, unit)}`}
            </div>
          </div>

          {/* 爆表重标主画布 */}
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
                <pattern
                  id={`arsHatch-${uid}`}
                  width="12"
                  height="12"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="12"
                    stroke={cardInk}
                    strokeOpacity="0.10"
                    strokeWidth="2"
                  />
                </pattern>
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
                    strokeWidth="1.5"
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
                      strokeWidth="1.2"
                      strokeDasharray="4 8"
                      opacity={rescaleP * 0.85}
                    />
                  );
                })}

              {/* 历史面积排线 */}
              {areaD && <path d={areaD} fill={`url(#arsHatch-${uid})`} />}

              {/* 基线（0 轴） */}
              <line
                x1={padL}
                y1={baseY}
                x2={padL + plotW * ruleP}
                y2={baseY}
                stroke={cardInk}
                strokeOpacity="0.82"
                strokeWidth="3"
              />

              {/* 天花板规线：预警转红，穿透瞬间裂开 */}
              {(() => {
                const lineColor = warnP > 0.05 || crackP > 0.01 ? tokens.danger : cardInk;
                const lineOpacity = warnP > 0.05 || crackP > 0.01 ? 0.95 : 0.45;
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
                      strokeWidth="3"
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
                      strokeWidth="3"
                    />
                    <line
                      x1={Math.min(xRight, crossX + gap)}
                      y1={ceilY}
                      x2={xRight}
                      y2={ceilY}
                      stroke={lineColor}
                      strokeOpacity={lineOpacity}
                      strokeWidth="3"
                    />
                  </>
                );
              })()}

              {/* 穿透碎屑 */}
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
                        y={yy + 8 + sw * 28}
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
                        y={yy + 8 + (sw - 1) * 28}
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
                  y={baseY + 42}
                  textAnchor="middle"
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
                x={breakColX}
                y={baseY + 42}
                textAnchor="middle"
                fill={shockOn ? tokens.danger : cardMuted}
                fontSize="24"
                fontWeight={shockOn ? '800' : '700'}
                fontFamily={tokens.fontFamily}
                opacity={ruleP}
              >
                {breakLabel}
              </text>

              {/* 历史折线与数据圆点 */}
              {histLineD && (
                <path
                  d={histLineD}
                  fill="none"
                  stroke={cardInk}
                  strokeWidth="5.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {histPts.map(([px, py], idx) => (
                <circle
                  key={`hpt-${idx}`}
                  cx={px}
                  cy={py}
                  r="6.5"
                  fill={tokens.surfaceBg}
                  stroke={cardInk}
                  strokeWidth="3.5"
                />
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
                    strokeWidth="3"
                    opacity={0.75 * (1 - pulseT)}
                  />
                );
              })()}

              {/* 爆表突破段 */}
              {shockOn && (
                <>
                  {hangGlow > 0.01 && (
                    <line
                      x1={prevX}
                      y1={prevY}
                      x2={headX}
                      y2={headY}
                      stroke={tokens.danger}
                      strokeWidth="22"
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
                    strokeWidth={10 - 3 * rescaleP}
                    strokeLinecap="round"
                  />
                  {/* 突破点标记与单次落座波纹 */}
                  {badgeP > 0.01 && rippleP < 0.99 && (
                    <circle
                      cx={headX}
                      cy={headY}
                      r={14 + 42 * rippleP}
                      fill="none"
                      stroke={tokens.danger}
                      strokeWidth="3"
                      opacity={0.65 * (1 - rippleP)}
                    />
                  )}
                  <circle
                    cx={headX}
                    cy={headY}
                    r={badgeP > 0.01 ? 13 : 10}
                    fill={badgeP > 0.01 ? tokens.danger : tokens.surfaceBg}
                    stroke={badgeP > 0.01 ? tokens.maskWhite : tokens.danger}
                    strokeWidth="4.5"
                  />
                </>
              )}

              {/* 真值锁定徽章（位于爆表点左侧安全区内） */}
              {badgeP > 0.01 && (
                <g opacity={badgeP}>
                  <line
                    x1={badgeX + badgeW}
                    y1={badgeY + badgeH / 2}
                    x2={headX - 16}
                    y2={headY}
                    stroke={tokens.danger}
                    strokeWidth="2.5"
                    strokeDasharray="6 6"
                  />
                  <rect
                    x={badgeX}
                    y={badgeY}
                    width={badgeW}
                    height={badgeH}
                    rx="16"
                    fill={tokens.danger}
                  />
                  <text
                    x={badgeX + 24}
                    y={badgeY + 46}
                    fill={tokens.maskWhite}
                    fontSize="34"
                    fontWeight="800"
                    fontFamily={tokens.monoFamily}
                  >
                    {valueText}
                  </text>
                  <text
                    x={badgeX + 24}
                    y={badgeY + 80}
                    fill={colorMix(tokens.maskWhite, 90)}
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
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

AxisRescaleShot.displayName = 'AxisRescaleShot';
