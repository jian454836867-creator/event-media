import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface TimelineTravelStop {
  /** 时间节点刻度（如 "2023 Q4" / "Day 14" / "Jul 2026"） */
  readonly date: string;
  /** 里程碑标题（建议 <= 12 字） */
  readonly title: string;
  /** 可选节点说明（建议 <= 26 字） */
  readonly detail?: string;
  /** 是否标记为重要节点 */
  readonly highlight?: boolean;
}

export interface TimelineTravelShotProps extends BaseArchetypeProps {
  /** 时间轴里程碑列表（建议 3-5 个节点） */
  readonly stops: readonly TimelineTravelStop[];
  /** 播放头最终刹停聚焦的节点索引（0-based） */
  readonly focusIndex: number;
  /** 可选时间轴左上角单位/主题标尺名（如 "TIMELINE · RELEASE"） */
  readonly unitLabel?: string;
  /** 播放头到达 focusIndex 的刹停帧（默认 Math.min(Math.round(duration * 0.42), duration - 105)） */
  readonly arriveFrame?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const CLAMP_LINEAR = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
} as const;

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

function travelCurve(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return interpolate(clamped, [0, 0.14, 0.78, 1], [0, 0.08, 0.9, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });
}

function findReachFrame(
  targetRatio: number,
  travelStart: number,
  travelEnd: number,
): number {
  if (targetRatio <= 0 || travelEnd <= travelStart) return travelStart;
  for (let f = travelStart; f <= travelEnd; f++) {
    const t = (f - travelStart) / Math.max(1, travelEnd - travelStart);
    if (travelCurve(t) >= targetRatio) return f;
  }
  return travelEnd;
}

/**
 * 受控叙事母版：时间轴横移刹停聚焦（TimelineTravelShot · Optical Bento 3.0）
 * 刹停焦点站立为 TitaniumVault 黑钛焦点暗舱，其余里程碑为 PaperChamber 对照舱，底部配满量程内凹激光标尺轨
 */
export const TimelineTravelShot: React.FC<TimelineTravelShotProps> = (props) => {
  const { shotId, duration, theme, stops, focusIndex, unitLabel, arriveFrame } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const count = Math.max(1, stops.length);
  const clampedFocus = Math.max(0, Math.min(count - 1, focusIndex));

  const defaultArrive = Math.max(
    20,
    Math.min(Math.round(duration * 0.42), Math.max(20, duration - 105)),
  );
  const resolvedArrive = Math.max(16, arriveFrame ?? defaultArrive);
  const travelStart = Math.min(10, Math.max(2, resolvedArrive - 12));

  const cardP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);

  const rawTravelT = interpolate(frame, [travelStart, resolvedArrive], [0, 1], CLAMP_LINEAR);
  const travelP = travelCurve(rawTravelT);

  const playheadStopPos = clampedFocus === 0 ? 0 : travelP * clampedFocus;
  const arriveSettleP = interpolate(
    frame,
    [resolvedArrive - 4, resolvedArrive + 12],
    [0, 1],
    CLAMP_OUT,
  );

  const centerPct = (idx: number) => ((idx + 0.5) / count) * 100;
  const startPct = centerPct(0);
  const playheadPct = ((playheadStopPos + 0.5) / count) * 100;
  const activeTrackWidthPct = Math.max(0, playheadPct - startPct);

  const isLightCard = tokens.preferLightSurface;
  const ink = isLightCard ? tokens.paperInk : tokens.textPrimary;
  const muted = isLightCard ? tokens.paperInkMuted : tokens.textMuted;

  const currentIdx = Math.min(clampedFocus, Math.round(playheadStopPos));
  const activeStop = stops[currentIdx] ?? stops[0];

  const RULER_W = 1600;
  const RULER_H = 58;
  const RAIL_Y = 29;
  const xForPct = (pct: number) => (pct / 100) * RULER_W;
  const minorTickCount = count * 6;

  const dense = count >= 5;
  const roomy = count <= 3;
  const cardPad = dense ? '16px 18px' : roomy ? '26px 28px' : '22px 24px';
  const cardGap = dense ? 10 : roomy ? 18 : 14;

  return (
    <ArchetypeStage {...props} component="TimelineTravelShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            minWidth: 0,
            minHeight: 0,
          }}
        >
        <BentoChassis
          tokens={tokens}
          padding={14}
          gap={16}
          style={{
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 上层：里程碑分舱阵列（焦点站 TitaniumVault × 其余站 PaperChamber） */}
          <div
            style={{
              flex: '0 1 auto',
              minHeight: 0,
              display: 'grid',
              gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`,
              gap: dense ? 10 : 14,
              alignItems: 'stretch',
            }}
          >
            {stops.map((stop, idx) => {
              const isFocus = idx === clampedFocus;
              const isBeforeOrAtFocus = idx <= clampedFocus;
              const targetRatio = clampedFocus === 0 ? 0 : idx / clampedFocus;
              const reachFrame = isBeforeOrAtFocus
                ? Math.max(4, findReachFrame(targetRatio, travelStart, resolvedArrive) - 4)
                : travelStart + 6 + idx * 3;

              const popP = interpolate(frame, [reachFrame, reachFrame + 12], [0, 1], CLAMP_OUT);
              const cardOpacity = isFocus
                ? popP
                : isBeforeOrAtFocus
                  ? popP * interpolate(arriveSettleP, [0, 1], [0.96, 0.72], CLAMP_LINEAR)
                  : popP * 0.58;

              const isEmphasized = isFocus && arriveSettleP > 0.15;
              const isSubHighlight = Boolean(stop.highlight) && !isFocus;
              const titleFontSize = dense
                ? 27
                : roomy
                  ? stop.title.length > 11
                    ? 33
                    : 38
                  : stop.title.length > 11
                    ? 29
                    : 33;
              const dateFontSize = dense ? 26 : 28;
              const detailFontSize = dense ? 26 : roomy ? 28 : 26;
              const stepTag = String(idx + 1).padStart(2, '0');

              if (isFocus) {
                return (
                  <TitaniumVault
                    key={`stop-card-${idx}`}
                    tokens={tokens}
                    topBeamColor={tokens.accent}
                    topBeamGlow={tokens.accentGlow}
                    glowColor={tokens.accentSoft}
                    borderColor={isEmphasized ? colorMix(tokens.accent, 55) : undefined}
                    watermark={stepTag}
                    borderRadius={20}
                    style={{
                      padding: cardPad,
                      gap: cardGap,
                      justifyContent: 'flex-start',
                      opacity: cardOpacity,
                      transform: `translateY(${((1 - popP) * 14).toFixed(2)}px)`,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        minWidth: 0,
                      }}
                    >
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          padding: '5px 14px',
                          borderRadius: 10,
                          background: isEmphasized ? tokens.accent : tokens.vaultWellBg,
                          border: `1px solid ${isEmphasized ? tokens.accent : tokens.vaultWellBorder}`,
                          color: isEmphasized ? tokens.accentInk : tokens.accent,
                          boxShadow: isEmphasized ? `0 0 14px ${tokens.accentGlow}` : 'none',
                          fontSize: dateFontSize,
                          fontWeight: 900,
                          fontFamily: tokens.monoFamily,
                          fontVariantNumeric: 'tabular-nums',
                          minWidth: 0,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {stop.date}
                      </div>
                      <VectorIcon name="target" color={tokens.accent} size={24} />
                    </div>

                    <div
                      style={{
                        fontSize: titleFontSize,
                        fontWeight: 900,
                        lineHeight: 1.24,
                        color: tokens.darkPanelText,
                        minWidth: 0,
                      }}
                    >
                      {stop.title}
                    </div>

                    {stop.detail && (
                      <div
                        style={{
                          padding: roomy ? '14px 16px' : '11px 13px',
                          borderRadius: 12,
                          background: tokens.vaultWellBg,
                          border: `1px solid ${tokens.vaultWellBorder}`,
                          borderLeft: `3.5px solid ${tokens.accent}`,
                          fontSize: detailFontSize,
                          fontWeight: 600,
                          lineHeight: 1.36,
                          color: tokens.darkPanelMuted,
                          minWidth: 0,
                        }}
                      >
                        {stop.detail}
                      </div>
                    )}
                  </TitaniumVault>
                );
              }

              return (
                <PaperChamber
                  key={`stop-card-${idx}`}
                  tokens={tokens}
                  dots={isSubHighlight}
                  borderColor={isSubHighlight ? colorMix(tokens.accent, 45) : undefined}
                  borderRadius={20}
                  style={{
                    padding: cardPad,
                    gap: cardGap,
                    justifyContent: 'flex-start',
                    opacity: cardOpacity,
                    transform: `translateY(${((1 - popP) * 14).toFixed(2)}px)`,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      minWidth: 0,
                    }}
                  >
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        padding: '5px 14px',
                        borderRadius: 10,
                        background: tokens.recessedWellBg,
                        boxShadow: tokens.recessedWellShadow,
                        color: ink,
                        fontSize: dateFontSize,
                        fontWeight: 800,
                        fontFamily: tokens.monoFamily,
                        fontVariantNumeric: 'tabular-nums',
                        minWidth: 0,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {stop.date}
                    </div>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                      {isSubHighlight && (
                        <span
                          aria-hidden="true"
                          style={{
                            width: 9,
                            height: 9,
                            borderRadius: 999,
                            background: tokens.accent,
                          }}
                        />
                      )}
                      <span
                        aria-hidden="true"
                        style={{
                          fontSize: 22,
                          fontWeight: 800,
                          color: muted,
                          opacity: 0.72,
                          fontFamily: tokens.monoFamily,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {stepTag}
                      </span>
                    </div>
                  </div>

                  <div
                    style={{
                      fontSize: titleFontSize,
                      fontWeight: 900,
                      lineHeight: 1.24,
                      color: ink,
                      minWidth: 0,
                    }}
                  >
                    {stop.title}
                  </div>

                  {stop.detail && (
                    <div
                      style={{
                        padding: roomy ? '14px 16px' : '11px 13px',
                        borderRadius: 12,
                        background: tokens.recessedWellBg,
                        border: `1px solid ${tokens.surfaceBorder}`,
                        borderLeft: `3.5px solid ${isSubHighlight ? tokens.accent : tokens.chartAxis}`,
                        fontSize: detailFontSize,
                        fontWeight: 600,
                        lineHeight: 1.36,
                        color: muted,
                        minWidth: 0,
                      }}
                    >
                      {stop.detail}
                    </div>
                  )}
                </PaperChamber>
              );
            })}
          </div>

          {/* 下层：光学白纸满量程内凹时间标尺与激光播放头 */}
          <PaperChamber
            tokens={tokens}
            borderRadius={20}
            style={{
              flexShrink: 0,
              padding: '16px 26px 14px',
              gap: 10,
            }}
          >
            {/* 标尺遥测顶条 */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '4px 14px',
                    borderRadius: 999,
                    background: tokens.darkPanelBg,
                    color: tokens.accent,
                    fontSize: 26,
                    fontWeight: 900,
                    fontFamily: tokens.monoFamily,
                  }}
                >
                  <VectorIcon name="clock" color={tokens.accent} size={20} />
                  <span>{unitLabel ?? 'TIMELINE'}</span>
                </div>
                <div
                  style={{
                    fontSize: 26,
                    fontWeight: 800,
                    color: muted,
                    fontFamily: tokens.monoFamily,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {`${String(currentIdx + 1).padStart(2, '0')} / ${String(count).padStart(2, '0')}`}
                </div>
              </div>

              {activeStop && (
                <div
                  style={{
                    padding: '4px 16px',
                    borderRadius: 999,
                    background: arriveSettleP > 0.35 ? tokens.accent : tokens.recessedWellBg,
                    color: arriveSettleP > 0.35 ? tokens.accentInk : ink,
                    boxShadow:
                      arriveSettleP > 0.35
                        ? `0 0 16px ${tokens.accentGlow}`
                        : tokens.recessedWellShadow,
                    fontSize: 26,
                    fontWeight: 900,
                    fontFamily: tokens.monoFamily,
                    fontVariantNumeric: 'tabular-nums',
                    maxWidth: '50%',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {activeStop.date}
                </div>
              )}
            </div>

            {/* 满量程内凹标尺 SVG */}
            <svg
              width="100%"
              height={RULER_H}
              viewBox={`0 0 ${RULER_W} ${RULER_H}`}
              preserveAspectRatio="none"
              style={{ display: 'block', overflow: 'visible' }}
            >
              {/* 满量程内凹槽底 */}
              <rect
                x={0}
                y={RAIL_Y - 8}
                width={RULER_W}
                height={16}
                rx={8}
                fill={tokens.recessedWellBg}
                stroke={tokens.surfaceBorder}
                strokeWidth={1}
              />

              {Array.from({ length: minorTickCount + 1 }).map((_, idx) => {
                const tx = (idx / minorTickCount) * RULER_W;
                const isMajorStep = idx % 6 === 0;
                return (
                  <line
                    key={`minor-${idx}`}
                    x1={tx}
                    y1={RAIL_Y - (isMajorStep ? 13 : 7)}
                    x2={tx}
                    y2={RAIL_Y + (isMajorStep ? 13 : 7)}
                    stroke={tokens.chartAxis}
                    strokeWidth={isMajorStep ? 1.8 : 1.2}
                  />
                );
              })}

              <line
                x1={xForPct(startPct)}
                y1={RAIL_Y}
                x2={xForPct(centerPct(count - 1))}
                y2={RAIL_Y}
                stroke={tokens.chartAxis}
                strokeWidth="3"
                strokeLinecap="round"
              />

              {/* 已走过的发光激光轨迹 */}
              <line
                x1={xForPct(startPct)}
                y1={RAIL_Y}
                x2={xForPct(startPct + activeTrackWidthPct)}
                y2={RAIL_Y}
                stroke={tokens.accent}
                strokeOpacity={0.28}
                strokeWidth="12"
                strokeLinecap="round"
              />
              <line
                x1={xForPct(startPct)}
                y1={RAIL_Y}
                x2={xForPct(startPct + activeTrackWidthPct)}
                y2={RAIL_Y}
                stroke={tokens.accent}
                strokeWidth="5.5"
                strokeLinecap="round"
              />

              {/* 双环里程碑锚点 */}
              {stops.map((stop, idx) => {
                const cx = xForPct(centerPct(idx));
                const isFocus = idx === clampedFocus;
                const isPassed = playheadStopPos >= idx - 0.05;
                const haloR = isFocus && arriveSettleP > 0.2 ? 19 : isPassed ? 13 : 9;
                const coreR = isFocus && arriveSettleP > 0.2 ? 9 : 6.5;
                return (
                  <g key={`node-${idx}`}>
                    <circle
                      cx={cx}
                      cy={RAIL_Y}
                      r={haloR}
                      fill={isFocus || stop.highlight ? tokens.accentSoft : tokens.surfaceAltBg}
                    />
                    <circle
                      cx={cx}
                      cy={RAIL_Y}
                      r={coreR}
                      fill={
                        isFocus && arriveSettleP > 0.2
                          ? tokens.accent
                          : isPassed
                            ? ink
                            : tokens.surfaceBg
                      }
                      stroke={isFocus || (stop.highlight && isPassed) ? tokens.accent : ink}
                      strokeWidth="2.5"
                    />
                  </g>
                );
              })}

              {/* 激光播放头 */}
              <g transform={`translate(${xForPct(playheadPct).toFixed(2)}, ${RAIL_Y})`}>
                <line
                  x1="0"
                  y1="-22"
                  x2="0"
                  y2="20"
                  stroke={tokens.accent}
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
                <polygon points="0,-26 9,-14 -9,-14" fill={tokens.accent} />
                <circle
                  cx="0"
                  cy="0"
                  r="5.5"
                  fill={tokens.accentInk}
                  stroke={tokens.accent}
                  strokeWidth="2.5"
                />
              </g>
            </svg>

            {/* 底部刻度标签 */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`,
                gap: dense ? 10 : 12,
              }}
            >
              {stops.map((stop, idx) => {
                const isFocus = idx === clampedFocus;
                return (
                  <div
                    key={`ruler-date-${idx}`}
                    data-hf-role="axis-tick"
                    style={{
                      textAlign: 'center',
                      fontSize: 23,
                      fontWeight: isFocus ? 900 : 700,
                      color: isFocus && arriveSettleP > 0.2 ? ink : muted,
                      fontFamily: tokens.monoFamily,
                      fontVariantNumeric: 'tabular-nums',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      minWidth: 0,
                    }}
                  >
                    {stop.date}
                  </div>
                );
              })}
            </div>
          </PaperChamber>
        </BentoChassis>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

TimelineTravelShot.displayName = 'TimelineTravelShot';
