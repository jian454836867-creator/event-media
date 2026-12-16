import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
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

const formatSampleValue = (val: number, unit?: string): string => {
  const formatted =
    Math.abs(val) >= 100
      ? Math.round(val).toLocaleString('en-US')
      : Math.abs(val) >= 10
        ? (Math.round(val * 10) / 10).toString()
        : (Math.round(val * 100) / 100).toString();
  return unit ? `${formatted} ${unit}` : formatted;
};

const sampleSmooth = (arr: readonly number[], s: number): number => {
  const n = arr.length;
  if (n === 0) return 0;
  if (n === 1) return arr[0];

  const wrappedIndex = (i: number): number => {
    if (i >= 0 && i < n) return i;
    return ((i % n) + n) % n;
  };

  const i0 = Math.floor(s);
  const frac = s - i0;
  const v0 = arr[wrappedIndex(i0)];
  const v1 = arr[wrappedIndex(i0 + 1)];
  const mu = (1 - Math.cos(frac * Math.PI)) * 0.5;
  return v0 + (v1 - v0) * mu;
};

/**
 * 受控叙事母版：实时示波信号锁定（LiveSignalShot · Optical Bento 3.0）
 * 左侧阳极黑钛磷光示波主屏 × 右侧光学白纸峰值读数与电平检视副舱，彻底根治长峰值文案撞线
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

  const brakeDur = 12;
  const brakeStart = Math.max(4, freezeFrame - brakeDur);
  const scrollSpeed = 0.14;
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

  let rawMin = safeSamples[0];
  let rawMax = safeSamples[0];
  for (const v of safeSamples) {
    if (v < rawMin) rawMin = v;
    if (v > rawMax) rawMax = v;
  }
  const span = Math.max(1e-6, rawMax - rawMin);
  const yMin = rawMin - span * 0.14;
  const yMax = rawMax + span * 0.16;

  const sortedVals = [...safeSamples].sort((a, b) => a - b);
  const baselineVal = sortedVals[Math.floor(sortedVals.length / 2)];

  // 左侧示波主屏 SVG 坐标系（匹配左舱实际像素比 ~1080×560）
  const W = 1040;
  const H = 480;
  const padL = 96;
  const padR = 46;
  const padT = 32;
  const padB = 52;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const baseY = padT + plotH;

  const toY = (val: number): number => {
    const ratio = (val - yMin) / Math.max(1e-6, yMax - yMin);
    return baseY - Math.max(0.03, Math.min(0.97, ratio)) * plotH;
  };

  const stepPx = 7;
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

  const peakBandPts = wavePts.filter(
    ([, , s]) => s >= safePeakIndex - 1.15 && s <= safePeakIndex + 1.15,
  );
  const peakBandD = peakBandPts.length > 1 ? toPath(peakBandPts) : '';

  const headX = padL + plotW;
  const headY = wavePts[wavePts.length - 1][1];

  const heldFrame = Math.min(freezeFrame, Math.floor(frame / 3) * 3);
  const heldVal = sampleSmooth(safeSamples, n - 1 - remainingScroll(heldFrame));
  const liveReadout = isFrozen ? peakValueLabel : formatSampleValue(heldVal, unit);
  const levelRatio = isFrozen
    ? 1
    : Math.max(0.12, Math.min(1, (heldVal - rawMin) / Math.max(1e-6, rawMax - rawMin)));

  const peakX = padL + (safePeakIndex / (n - 1)) * plotW;
  const peakY = toY(safeSamples[safePeakIndex]);
  const baselineY = toY(baselineVal);

  const livePulse = liveP > 0.02 ? 0.5 + 0.5 * Math.cos((frame / 18) * Math.PI * 2) : 0;

  const isLight = tokens.preferLightSurface;
  const paperInk = isLight ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = isLight ? tokens.paperInkMuted : tokens.textMuted;

  const readoutFontSize =
    liveReadout.length <= 7 ? 56 : liveReadout.length <= 12 ? 44 : liveReadout.length <= 18 ? 34 : 28;
  const peakLabelFontSize = peakLabel.length > 14 ? 27 : 31;

  return (
    <ArchetypeStage {...props} component="LiveSignalShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          padding={10}
          gap={12}
          style={{
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 14).toFixed(2)}px)`,
          }}
        >
          {/* 左舱：阳极黑钛磷光示波器暗舱 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={isFrozen ? tokens.danger : tokens.info}
            topBeamGlow={isFrozen ? tokens.dangerGlow : tokens.infoGlow}
            glowColor={isFrozen ? tokens.dangerSoft : tokens.infoSoft}
            style={{
              flex: 1.56,
              padding: '16px 24px 12px',
              gap: 10,
            }}
          >
            {/* 示波屏状态栏 */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                flexShrink: 0,
                flexWrap: 'wrap',
              }}
            >
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '5px 18px 5px 14px',
                  borderRadius: 999,
                  background: isFrozen ? tokens.dangerSoft : tokens.positiveSoft,
                  border: `1px solid ${colorMix(isFrozen ? tokens.danger : tokens.positive, 52)}`,
                  fontFamily: tokens.monoFamily,
                  fontSize: 26,
                  fontWeight: 800,
                  letterSpacing: '0.06em',
                  color: isFrozen ? tokens.danger : tokens.positive,
                  lineHeight: 1.2,
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 999,
                    background: isFrozen ? tokens.danger : tokens.positive,
                    boxShadow:
                      !isFrozen && liveP > 0.05
                        ? `0 0 ${Math.round(8 + 8 * livePulse)}px ${tokens.positiveGlow}`
                        : `0 0 10px ${tokens.dangerGlow}`,
                  }}
                />
                <span>{isFrozen ? 'LOCKED' : 'LIVE'}</span>
              </div>

              {baselineLabel && (
                <div
                  style={{
                    fontSize: 26,
                    fontWeight: 600,
                    color: tokens.darkPanelMuted,
                    lineHeight: 1.25,
                    minWidth: 0,
                  }}
                >
                  {baselineLabel}
                </div>
              )}
            </div>

            {/* 示波主屏 SVG */}
            <div style={{ flex: 1, minHeight: 0, width: '100%', display: 'flex', alignItems: 'center' }}>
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
                  <filter id={`sigGlow-${uid}`} x="-10%" y="-30%" width="120%" height="160%">
                    <feGaussianBlur stdDeviation="6" />
                  </filter>
                </defs>

                {/* 内凹示波槽底 */}
                <rect
                  x={padL}
                  y={padT}
                  width={plotW}
                  height={plotH}
                  rx={14}
                  fill={tokens.vaultWellBg}
                  stroke={tokens.vaultWellBorder}
                  strokeWidth="1"
                />

                {/* 示波刻度网 */}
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
                        strokeOpacity={i === 0 || i === 8 ? 0.24 : 0.11}
                        strokeWidth="1.1"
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
                        strokeOpacity={i === 0 || i === 4 ? 0.24 : 0.11}
                        strokeWidth="1.1"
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
                    fontSize="23"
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
                  strokeWidth="1.6"
                  strokeDasharray="7 7"
                />

                {/* 磷光波形迹线 */}
                <g mask={`url(#sigMask-${uid})`}>
                  <path d={areaD} fill={`url(#sigArea-${uid})`} />
                  <path
                    d={lineD}
                    fill="none"
                    stroke={tokens.info}
                    strokeWidth="10"
                    opacity="0.4"
                    filter={`url(#sigGlow-${uid})`}
                  />
                  <path
                    d={lineD}
                    fill="none"
                    stroke={tokens.info}
                    strokeWidth="4.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d={lineD}
                    fill="none"
                    stroke={tokens.maskWhite}
                    strokeOpacity="0.65"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />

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
                        strokeWidth="5.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </>
                  )}
                </g>

                {/* 右侧扫描头 */}
                {liveP > 0.02 && (
                  <g opacity={liveP}>
                    <line
                      x1={headX}
                      y1={padT}
                      x2={headX}
                      y2={baseY}
                      stroke={tokens.info}
                      strokeOpacity="0.45"
                      strokeWidth="1.8"
                    />
                    <circle cx={headX} cy={headY} r="16" fill={tokens.info} opacity="0.26" />
                    <circle
                      cx={headX}
                      cy={headY}
                      r="6.5"
                      fill={tokens.maskWhite}
                      stroke={tokens.info}
                      strokeWidth="2.5"
                    />
                  </g>
                )}

                {/* 底部时间刻度 */}
                {['T-4', 'T-3', 'T-2', 'T-1', isFrozen ? 'LOCK' : 'NOW'].map((lbl, idx) => (
                  <text
                    key={`xtk-${idx}`}
                    data-hf-role="axis-tick"
                    x={padL + (idx / 4) * plotW}
                    y={baseY + 36}
                    textAnchor="middle"
                    fill={
                      idx === 4
                        ? isFrozen
                          ? tokens.danger
                          : tokens.darkPanelText
                        : tokens.darkPanelMuted
                    }
                    fontSize="23"
                    fontWeight="700"
                    fontFamily={tokens.monoFamily}
                    opacity={gridP}
                  >
                    {lbl}
                  </text>
                ))}

                {/* 刹停锁定：十字准星 + 双环光学锚点 */}
                {lockP > 0.01 && (
                  <g opacity={lockP}>
                    <line
                      x1={peakX}
                      y1={padT}
                      x2={peakX}
                      y2={baseY}
                      stroke={tokens.danger}
                      strokeOpacity="0.82"
                      strokeWidth="2"
                      strokeDasharray="6 6"
                    />
                    <line
                      x1={padL}
                      y1={peakY}
                      x2={padL + plotW}
                      y2={peakY}
                      stroke={tokens.danger}
                      strokeOpacity="0.42"
                      strokeWidth="1.6"
                      strokeDasharray="6 6"
                    />
                    {rippleP < 0.99 && (
                      <circle
                        cx={peakX}
                        cy={peakY}
                        r={12 + 38 * rippleP}
                        fill="none"
                        stroke={tokens.danger}
                        strokeWidth="2.5"
                        opacity={0.7 * (1 - rippleP)}
                      />
                    )}
                    <circle cx={peakX} cy={peakY} r="22" fill={tokens.dangerSoft} />
                    <circle
                      cx={peakX}
                      cy={peakY}
                      r="10"
                      fill={tokens.danger}
                      stroke={tokens.maskWhite}
                      strokeWidth="3"
                    />
                  </g>
                )}
              </svg>
            </div>
          </TitaniumVault>

          {/* 右舱：光学白纸实时电平与锁定峰值检视舱 */}
          <PaperChamber
            tokens={tokens}
            dots
            borderColor={isFrozen ? colorMix(tokens.danger, 52) : undefined}
            style={{
              flex: 0.84,
              padding: '22px 26px',
              justifyContent: 'space-between',
              gap: 14,
            }}
          >
            {isFrozen && (
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 28,
                  right: 28,
                  height: 3,
                  borderRadius: 2,
                  background: tokens.danger,
                  boxShadow: `0 0 16px ${tokens.dangerGlow}`,
                }}
              />
            )}

            {/* 顶部事件识别头 */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <span
                  aria-hidden="true"
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: isFrozen ? tokens.dangerSoft : tokens.infoSoft,
                    border: `1px solid ${colorMix(isFrozen ? tokens.danger : tokens.info, 45)}`,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <VectorIcon
                    name={isFrozen ? 'alert' : 'target'}
                    color={isFrozen ? tokens.danger : tokens.info}
                    size={22}
                  />
                </span>
                <span
                  style={{
                    fontSize: peakLabelFontSize,
                    fontWeight: 900,
                    color: isFrozen ? tokens.danger : paperInk,
                    lineHeight: 1.25,
                    minWidth: 0,
                  }}
                >
                  {peakLabel}
                </span>
              </div>
            </div>

            {/* 核心内凹数字读数井 + 满量程电平轨 */}
            <div
              style={{
                padding: '20px 22px',
                borderRadius: 18,
                background: tokens.recessedWellBg,
                boxShadow: tokens.recessedWellShadow,
                border: `1px solid ${isFrozen ? colorMix(tokens.danger, 40) : tokens.surfaceBorder}`,
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
                minWidth: 0,
              }}
            >
              <div
                style={{
                  fontFamily: tokens.monoFamily,
                  fontSize: readoutFontSize,
                  fontWeight: 900,
                  color: isFrozen ? tokens.danger : paperInk,
                  lineHeight: 1.12,
                  fontVariantNumeric: 'tabular-nums',
                  overflowWrap: 'anywhere',
                }}
              >
                {liveReadout}
              </div>

              {/* 满量程内凹电平条 */}
              <div
                aria-hidden="true"
                style={{
                  width: '100%',
                  height: 12,
                  borderRadius: 999,
                  background: tokens.recessedWellBg,
                  boxShadow: tokens.recessedWellShadow,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${(levelRatio * 100).toFixed(1)}%`,
                    height: '100%',
                    borderRadius: 999,
                    background: isFrozen
                      ? tokens.danger
                      : `linear-gradient(90deg, ${tokens.info} 0%, ${tokens.accent} 100%)`,
                    boxShadow: `0 0 14px ${isFrozen ? tokens.dangerGlow : tokens.infoGlow}`,
                  }}
                />
              </div>
            </div>

            {/* 底部采样点位与常态基线对照 */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                paddingTop: 12,
                borderTop: `1px solid ${tokens.surfaceBorder}`,
                minWidth: 0,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  fontSize: 26,
                  fontWeight: 700,
                  color: paperMuted,
                  fontFamily: tokens.monoFamily,
                }}
              >
                <span>{`CH-${String(safePeakIndex + 1).padStart(2, '0')}`}</span>
                <span style={{ color: isFrozen ? tokens.danger : paperInk, fontWeight: 800 }}>
                  {formatSampleValue(baselineVal, unit)}
                </span>
              </div>
            </div>
          </PaperChamber>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

LiveSignalShot.displayName = 'LiveSignalShot';
