import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface LiveSignalShotProps extends BaseArchetypeProps {
  /** 波形采样点序列（8–24 个原始或归一化数值） */
  readonly samples: readonly number[];
  /** 峰值/异常点的索引（0 .. samples.length - 1） */
  readonly peakIndex: number;
  /** 峰值事件标签（如 "突发尖峰"、"峰值告警"） */
  readonly peakLabel: string;
  /** 峰值读数文案（如 "2,840 fps"、"98.4%"） */
  readonly peakValueLabel: string;
  /** 可选实时读数单位（如 "fps"、"ms"、"%"） */
  readonly unit?: string;
  /** 波形刹停并锁定峰值的帧号（默认 Math.min(Math.round(duration * 0.42), duration - 105)） */
  readonly freezeFrame?: number;
  /** 可选常态基线说明（如 "常态基线"） */
  readonly baselineLabel?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

const estimateTextWidth = (text: string, fontSize: number): number => {
  let width = 0;
  for (const ch of text) {
    width += ch.charCodeAt(0) > 127 ? fontSize * 1.02 : fontSize * 0.62;
  }
  return Math.ceil(width);
};

const formatSampleValue = (val: number, unit?: string): string => {
  const formatted =
    Math.abs(val) >= 100
      ? Math.round(val).toLocaleString('en-US')
      : Math.abs(val) >= 10
        ? (Math.round(val * 10) / 10).toString()
        : (Math.round(val * 100) / 100).toString();
  return unit ? `${formatted} ${unit}` : formatted;
};

/**
 * 余弦平滑采样：对任意连续索引 s（可为负数，循环历史基线）做无折角插值
 */
const sampleSmooth = (arr: readonly number[], s: number): number => {
  const n = arr.length;
  if (n === 0) return 0;
  if (n === 1) return arr[0];

  const wrappedIndex = (i: number): number => {
    if (i >= 0 && i < n) return i;
    const mod = ((i % n) + n) % n;
    return mod;
  };

  const i0 = Math.floor(s);
  const frac = s - i0;
  const v0 = arr[wrappedIndex(i0)];
  const v1 = arr[wrappedIndex(i0 + 1)];
  const mu = (1 - Math.cos(frac * Math.PI)) * 0.5;
  return v0 + (v1 - v0) * mu;
};

/**
 * 编辑部受控叙事母版：实时示波信号锁定（LiveSignalShot）
 * 示波器监控卡片内波形流畅向左滚动 -> 到达 freezeFrame 平滑刹停完全静止 -> 十字准星与红标锁定 peakIndex
 */
export const LiveSignalShot: React.FC<LiveSignalShotProps> = (props) => {
  const {
    shotId,
    duration,
    theme,
    samples,
    peakIndex,
    peakLabel,
    peakValueLabel,
    unit,
    freezeFrame: freezeFrameProp,
    baselineLabel,
  } = props;

  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);
  const uid = shotId.replace(/[^a-zA-Z0-9_-]/g, '') || 'sig';

  const safeSamples: readonly number[] =
    samples.length >= 2
      ? samples.slice(0, 24)
      : [0.32, 0.38, 0.35, 0.42, 0.92, 0.44, 0.36, 0.34];
  const n = safeSamples.length;
  const safePeakIndex = Math.max(0, Math.min(n - 1, Math.round(peakIndex)));

  const defaultFreezeFrame = Math.max(
    20,
    Math.min(Math.round(duration * 0.42), duration - 105),
  );
  const freezeFrame = Math.max(
    14,
    Math.min(duration - 48, freezeFrameProp ?? defaultFreezeFrame),
  );

  // 刹车段：在 freezeFrame 前 12f 以 out-cubic 速度连续刹停至绝对静止
  const brakeDur = 12;
  const brakeStart = Math.max(4, freezeFrame - brakeDur);
  const scrollSpeed = 0.14; // 每帧滚动采样步进
  const brakeDist = (scrollSpeed * brakeDur) / 3;

  const remainingScroll = (f: number): number => {
    if (f >= freezeFrame) return 0;
    if (f >= brakeStart) {
      const u = (freezeFrame - f) / brakeDur;
      return brakeDist * u * u * u;
    }
    return brakeDist + (brakeStart - f) * scrollSpeed;
  };

  const rem = remainingScroll(frame);
  const isFrozen = frame >= freezeFrame;
  const cardP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const gridP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const liveP = 1 - interpolate(frame, [brakeStart, freezeFrame], [0, 1], CLAMP_OUT);
  const lockP = interpolate(frame, [freezeFrame, freezeFrame + 12], [0, 1], CLAMP_OUT);
  const rippleP = interpolate(frame, [freezeFrame, freezeFrame + 18], [0, 1], CLAMP_OUT);

  // 数据值域与基线估算
  let rawMin = safeSamples[0];
  let rawMax = safeSamples[0];
  for (const v of safeSamples) {
    if (v < rawMin) rawMin = v;
    if (v > rawMax) rawMax = v;
  }
  const span = Math.max(1e-6, rawMax - rawMin);
  const yMin = rawMin - span * 0.14;
  const yMax = rawMax + span * 0.16;

  // 用中位数作为常态基线
  const sortedVals = [...safeSamples].sort((a, b) => a - b);
  const baselineVal = sortedVals[Math.floor(sortedVals.length / 2)];

  // SVG 坐标系（宽裕边界，保证 HF_SVG_CLIPPED 零触发）
  const W = 1360;
  const H = 510;
  const padL = 120;
  const padR = 84;
  const padT = 44;
  const padB = 56;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const baseY = padT + plotH;

  const toY = (val: number): number => {
    const ratio = (val - yMin) / Math.max(1e-6, yMax - yMin);
    return baseY - Math.max(0.02, Math.min(0.98, ratio)) * plotH;
  };

  // 生成流畅波形路径（frame >= freezeFrame 时 rem === 0，精确对齐 safeSamples）
  const stepPx = 8;
  const wavePts: Array<readonly [number, number, number]> = [];
  for (let dx = 0; dx <= plotW; dx += stepPx) {
    const s = (dx / plotW) * (n - 1) - rem;
    const val = sampleSmooth(safeSamples, s);
    wavePts.push([padL + dx, toY(val), s]);
  }
  if (wavePts[wavePts.length - 1][0] < padL + plotW) {
    const s = n - 1 - rem;
    wavePts.push([padL + plotW, toY(sampleSmooth(safeSamples, s)), s]);
  }

  const toPath = (pts: readonly (readonly [number, number, number])[]): string =>
    pts
      .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`)
      .join(' ');

  const lineD = toPath(wavePts);
  const areaD = `${lineD} L ${(padL + plotW).toFixed(1)} ${baseY.toFixed(1)} L ${padL.toFixed(1)} ${baseY.toFixed(1)} Z`;

  // 峰值高亮段（锁定区域附近）
  const peakBandPts = wavePts.filter(
    ([, , s]) => s >= safePeakIndex - 1.15 && s <= safePeakIndex + 1.15,
  );
  const peakBandD = peakBandPts.length > 1 ? toPath(peakBandPts) : '';

  // 写入头坐标
  const headX = padL + plotW;
  const headY = wavePts[wavePts.length - 1][1];

  // 实时读数（每 3 帧采样保持；刹停后锁死 peakValueLabel）
  const heldFrame = Math.min(freezeFrame, Math.floor(frame / 3) * 3);
  const heldVal = sampleSmooth(safeSamples, n - 1 - remainingScroll(heldFrame));
  const liveReadout = isFrozen ? peakValueLabel : formatSampleValue(heldVal, unit);

  // 峰值静止锁定坐标
  const peakX = padL + (safePeakIndex / (n - 1)) * plotW;
  const peakY = toY(safeSamples[safePeakIndex]);
  const baselineY = toY(baselineVal);

  // 峰值浮标安全排版（按左右半区自动翻边，确保不贴边不溢出）
  const pillContentW = Math.max(
    estimateTextWidth(peakLabel, 26),
    estimateTextWidth(peakValueLabel, 32),
  );
  const pillW = Math.max(230, Math.min(400, pillContentW + 52));
  const pillH = 96;
  const placeLeft = peakX > padL + plotW * 0.56;
  const rawPillX = placeLeft ? peakX - pillW - 26 : peakX + 26;
  const pillX = Math.max(padL + 14, Math.min(W - padR - pillW, rawPillX));
  const pillY = Math.max(
    padT + 10,
    Math.min(baseY - pillH - 12, peakY - pillH / 2),
  );

  // 仅在流动期做柔和指示灯呼吸，刹停后归零完全静止
  const livePulse = liveP > 0.02 ? 0.5 + 0.5 * Math.cos((frame / 18) * Math.PI * 2) : 0;

  return (
    <ArchetypeStage {...props} component="LiveSignalShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: 24,
            background: tokens.darkPanelBg,
            border: `1.5px solid ${tokens.darkPanelBorder}`,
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
          {/* 示波监控顶栏 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 24,
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '6px 18px 6px 14px',
                  borderRadius: 999,
                  background: isFrozen
                    ? colorMix(tokens.danger, 18)
                    : colorMix(tokens.positive, 16),
                  border: `1.5px solid ${
                    isFrozen
                      ? colorMix(tokens.danger, 55)
                      : colorMix(tokens.positive, 48)
                  }`,
                  fontFamily: tokens.monoFamily,
                  fontSize: 26,
                  fontWeight: 800,
                  letterSpacing: '0.06em',
                  color: isFrozen ? tokens.danger : tokens.positive,
                  lineHeight: 1.25,
                  whiteSpace: 'nowrap',
                }}
              >
                <span
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 6,
                    background: isFrozen ? tokens.danger : tokens.positive,
                    boxShadow:
                      !isFrozen && liveP > 0.05
                        ? `0 0 0 ${(2 + 4 * livePulse).toFixed(1)}px ${colorMix(
                            tokens.positive,
                            Math.round(28 * (1 - livePulse) * liveP),
                          )}`
                        : 'none',
                  }}
                />
                {isFrozen ? 'LOCKED' : 'LIVE'}
              </div>

              {baselineLabel && (
                <div
                  style={{
                    fontSize: 26,
                    fontWeight: 600,
                    color: tokens.darkPanelMuted,
                    lineHeight: 1.3,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {baselineLabel}
                </div>
              )}
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                gap: 14,
                flexShrink: 0,
              }}
            >
              <span
                style={{
                  fontSize: 26,
                  fontWeight: 600,
                  color: isFrozen ? tokens.danger : tokens.darkPanelMuted,
                  whiteSpace: 'nowrap',
                }}
              >
                {isFrozen ? peakLabel : 'SIGNAL'}
              </span>
              <span
                style={{
                  fontFamily: tokens.monoFamily,
                  fontSize: 36,
                  fontWeight: 800,
                  color: isFrozen ? tokens.danger : tokens.darkPanelText,
                  lineHeight: 1.15,
                  whiteSpace: 'nowrap',
                }}
              >
                {liveReadout}
              </span>
            </div>
          </div>

          {/* 示波主屏 */}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              width: '100%',
              display: 'flex',
              alignItems: 'center',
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
                <linearGradient
                  id={`sigArea-${uid}`}
                  x1="0"
                  y1={padT}
                  x2="0"
                  y2={baseY}
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" stopColor={tokens.info} stopOpacity="0.28" />
                  <stop offset="100%" stopColor={tokens.info} stopOpacity="0" />
                </linearGradient>
                <linearGradient
                  id={`sigFade-${uid}`}
                  x1={padL}
                  y1="0"
                  x2={padL + plotW}
                  y2="0"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" stopColor={tokens.maskWhite} stopOpacity="0.18" />
                  <stop offset="12%" stopColor={tokens.maskWhite} stopOpacity="1" />
                  <stop offset="100%" stopColor={tokens.maskWhite} stopOpacity="1" />
                </linearGradient>
                <mask
                  id={`sigMask-${uid}`}
                  maskUnits="userSpaceOnUse"
                  x={padL - 8}
                  y={padT - 16}
                  width={plotW + 16}
                  height={plotH + 32}
                >
                  <rect
                    x={padL - 8}
                    y={padT - 16}
                    width={plotW + 16}
                    height={plotH + 32}
                    fill={`url(#sigFade-${uid})`}
                  />
                </mask>
                <filter
                  id={`sigGlow-${uid}`}
                  x="-10%"
                  y="-30%"
                  width="120%"
                  height="160%"
                >
                  <feGaussianBlur stdDeviation="6" />
                </filter>
              </defs>

              {/* 示波器刻度网 */}
              <g opacity={gridP}>
                {Array.from({ length: 9 }, (_, i) => {
                  const gx = padL + (i / 8) * plotW;
                  return (
                    <line
                      key={`gv-${i}`}
                      x1={gx}
                      y1={padT}
                      x2={gx}
                      y2={baseY}
                      stroke={tokens.info}
                      strokeOpacity={i === 0 || i === 8 ? 0.28 : 0.12}
                      strokeWidth="1.2"
                    />
                  );
                })}
                {Array.from({ length: 5 }, (_, i) => {
                  const gy = padT + (i / 4) * plotH;
                  return (
                    <line
                      key={`gh-${i}`}
                      x1={padL}
                      y1={gy}
                      x2={padL + plotW}
                      y2={gy}
                      stroke={tokens.info}
                      strokeOpacity={i === 0 || i === 4 ? 0.28 : 0.12}
                      strokeWidth="1.2"
                    />
                  );
                })}
                {/* 中心标尺细刻度 */}
                {Array.from({ length: 33 }, (_, i) => {
                  const tx = padL + (i / 32) * plotW;
                  const midY = padT + plotH / 2;
                  const half = i % 4 === 0 ? 8 : 4;
                  return (
                    <line
                      key={`tk-${i}`}
                      x1={tx}
                      y1={midY - half}
                      x2={tx}
                      y2={midY + half}
                      stroke={tokens.info}
                      strokeOpacity="0.24"
                      strokeWidth="1.2"
                    />
                  );
                })}
              </g>

              {/* Y 轴量程刻度 */}
              {[
                { label: formatSampleValue(rawMax), y: toY(rawMax) },
                { label: formatSampleValue((rawMax + rawMin) / 2), y: toY((rawMax + rawMin) / 2) },
                { label: formatSampleValue(rawMin), y: toY(rawMin) },
              ].map((tk, idx) => (
                <text
                  key={`ytk-${idx}`}
                  data-hf-role="axis-tick"
                  x={padL - 14}
                  y={tk.y + 8}
                  textAnchor="end"
                  fill={tokens.darkPanelMuted}
                  fontSize="22"
                  fontWeight="700"
                  fontFamily={tokens.monoFamily}
                  opacity={gridP}
                >
                  {tk.label}
                </text>
              ))}

              {/* 常态基线虚线 */}
              <line
                x1={padL}
                y1={baselineY}
                x2={padL + plotW}
                y2={baselineY}
                stroke={tokens.darkPanelMuted}
                strokeOpacity="0.45"
                strokeWidth="1.8"
                strokeDasharray="8 8"
              />

              {/* 磷光波形迹线 */}
              <g mask={`url(#sigMask-${uid})`}>
                <path d={areaD} fill={`url(#sigArea-${uid})`} />
                <path
                  d={lineD}
                  fill="none"
                  stroke={tokens.info}
                  strokeWidth="10"
                  opacity="0.42"
                  filter={`url(#sigGlow-${uid})`}
                />
                <path
                  d={lineD}
                  fill="none"
                  stroke={tokens.info}
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d={lineD}
                  fill="none"
                  stroke={tokens.maskWhite}
                  strokeOpacity="0.68"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* 峰值区段红光高亮 */}
                {peakBandD && (
                  <>
                    <path
                      d={peakBandD}
                      fill="none"
                      stroke={tokens.danger}
                      strokeWidth="13"
                      opacity={0.35 + 0.25 * lockP}
                      filter={`url(#sigGlow-${uid})`}
                    />
                    <path
                      d={peakBandD}
                      fill="none"
                      stroke={tokens.danger}
                      strokeWidth="5.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </>
                )}
              </g>

              {/* 右侧写入扫描头（流动期点亮，刹停后熄灭） */}
              {liveP > 0.02 && (
                <g opacity={liveP}>
                  <line
                    x1={headX}
                    y1={padT}
                    x2={headX}
                    y2={baseY}
                    stroke={tokens.info}
                    strokeOpacity="0.45"
                    strokeWidth="2"
                  />
                  <circle
                    cx={headX}
                    cy={headY}
                    r="16"
                    fill={tokens.info}
                    opacity="0.28"
                  />
                  <circle
                    cx={headX}
                    cy={headY}
                    r="7"
                    fill={tokens.maskWhite}
                    stroke={tokens.info}
                    strokeWidth="3"
                  />
                </g>
              )}

              {/* 底部时间刻度 */}
              {['T-4', 'T-3', 'T-2', 'T-1', isFrozen ? 'LOCK' : 'NOW'].map((lbl, idx) => (
                <text
                  key={`xtk-${idx}`}
                  data-hf-role="axis-tick"
                  x={padL + (idx / 4) * plotW}
                  y={baseY + 38}
                  textAnchor="middle"
                  fill={
                    idx === 4
                      ? isFrozen
                        ? tokens.danger
                        : tokens.darkPanelText
                      : tokens.darkPanelMuted
                  }
                  fontSize="22"
                  fontWeight="700"
                  fontFamily={tokens.monoFamily}
                  opacity={gridP}
                >
                  {lbl}
                </text>
              ))}

              {/* 刹停锁定：十字准星 + 峰顶圆环 + 标注胶囊 */}
              {lockP > 0.01 && (
                <g opacity={lockP}>
                  <line
                    x1={peakX}
                    y1={padT}
                    x2={peakX}
                    y2={baseY}
                    stroke={tokens.danger}
                    strokeOpacity="0.82"
                    strokeWidth="2.5"
                    strokeDasharray="7 6"
                  />
                  <line
                    x1={padL}
                    y1={peakY}
                    x2={padL + plotW}
                    y2={peakY}
                    stroke={tokens.danger}
                    strokeOpacity="0.42"
                    strokeWidth="1.8"
                    strokeDasharray="6 6"
                  />
                  {rippleP < 0.99 && (
                    <circle
                      cx={peakX}
                      cy={peakY}
                      r={12 + 38 * rippleP}
                      fill="none"
                      stroke={tokens.danger}
                      strokeWidth="3"
                      opacity={0.7 * (1 - rippleP)}
                    />
                  )}
                  <circle
                    cx={peakX}
                    cy={peakY}
                    r="12"
                    fill={tokens.danger}
                    stroke={tokens.maskWhite}
                    strokeWidth="4"
                  />

                  {/* 引线 + 锁定读数胶囊 */}
                  <line
                    x1={placeLeft ? pillX + pillW : pillX}
                    y1={pillY + pillH / 2}
                    x2={placeLeft ? peakX - 14 : peakX + 14}
                    y2={peakY}
                    stroke={tokens.danger}
                    strokeWidth="2.5"
                  />
                  <rect
                    x={pillX}
                    y={pillY}
                    width={pillW}
                    height={pillH}
                    rx="16"
                    fill={tokens.darkPanelAltBg}
                    stroke={tokens.danger}
                    strokeWidth="2.5"
                  />
                  <text
                    x={pillX + 24}
                    y={pillY + 40}
                    fill={tokens.danger}
                    fontSize="26"
                    fontWeight="800"
                    fontFamily={tokens.fontFamily}
                  >
                    {peakLabel}
                  </text>
                  <text
                    x={pillX + 24}
                    y={pillY + 78}
                    fill={tokens.darkPanelText}
                    fontSize="32"
                    fontWeight="800"
                    fontFamily={tokens.monoFamily}
                  >
                    {peakValueLabel}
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

LiveSignalShot.displayName = 'LiveSignalShot';
