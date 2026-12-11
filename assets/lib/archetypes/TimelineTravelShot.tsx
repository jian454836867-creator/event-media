import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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

/**
 * 加速巡航 + 末端急刹缓动曲线（0 -> 1）
 */
function travelCurve(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return interpolate(clamped, [0, 0.14, 0.78, 1], [0, 0.08, 0.9, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });
}

/**
 * 反查播放头扫过目标节点进度的帧号
 */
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
 * 受控叙事母版：时间轴横移刹停聚焦（TimelineTravelShot）
 * 编辑部水平刻度标尺 + 播放头自起点疾驰至 focusIndex 急刹 + 里程碑卡依次弹立并聚焦抬升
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

  // 播放头当前所在的节点连续坐标（0 .. clampedFocus）
  const playheadStopPos = clampedFocus === 0 ? 0 : travelP * clampedFocus;
  const arriveSettleP = interpolate(
    frame,
    [resolvedArrive - 4, resolvedArrive + 12],
    [0, 1],
    CLAMP_OUT,
  );

  // 节点中心在横向轨道中的百分比位置
  const centerPct = (idx: number) => ((idx + 0.5) / count) * 100;
  const startPct = centerPct(0);
  const playheadPct = ((playheadStopPos + 0.5) / count) * 100;
  const activeTrackWidthPct = Math.max(0, playheadPct - startPct);

  const isLightCard = tokens.preferLightSurface;
  const cardBg = isLightCard ? tokens.paperBg : tokens.surfaceBg;
  const ink = isLightCard ? tokens.paperInk : tokens.textPrimary;
  const muted = isLightCard ? tokens.paperInkMuted : tokens.textMuted;

  const currentIdx = Math.min(clampedFocus, Math.round(playheadStopPos));
  const activeStop = stops[currentIdx] ?? stops[0];

  // SVG 水平标尺坐标系
  const RULER_W = 1600;
  const RULER_H = 74;
  const RAIL_Y = 34;
  const xForPct = (pct: number) => (pct / 100) * RULER_W;
  const minorTickCount = count * 6;

  const titleFontSize = count >= 5 ? 26 : 30;
  const detailFontSize = 26;
  const cardPad = count >= 5 ? '18px 18px' : '22px 24px';

  return (
    <ArchetypeStage {...props} component="TimelineTravelShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: 24,
            background: cardBg,
            border: `1.5px solid ${tokens.surfaceBorder}`,
            boxShadow: tokens.shadowLg,
            padding: '26px 36px 24px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 18,
            boxSizing: 'border-box',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 顶栏：标尺标签 + 当前里程碑计数 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 20,
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div
                style={{
                  padding: '6px 18px',
                  borderRadius: 999,
                  background: tokens.darkPanelBg,
                  color: tokens.accent,
                  fontSize: 26,
                  fontWeight: 900,
                  fontFamily: tokens.monoFamily,
                  letterSpacing: '0.03em',
                }}
              >
                {unitLabel ?? 'TIMELINE'}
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
                  padding: '6px 18px',
                  borderRadius: 999,
                  background: arriveSettleP > 0.35 ? tokens.accent : tokens.surfaceAltBg,
                  color: arriveSettleP > 0.35 ? tokens.accentInk : ink,
                  border: `1.5px solid ${arriveSettleP > 0.35 ? tokens.accent : tokens.surfaceBorder}`,
                  fontSize: 26,
                  fontWeight: 900,
                  fontFamily: tokens.monoFamily,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {activeStop.date}
              </div>
            )}
          </div>

          {/* 里程碑卡片行（与下方标尺节点严格逐列对齐） */}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: 'grid',
              gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`,
              gap: count >= 5 ? 16 : 22,
              alignItems: 'end',
              paddingTop: 18,
              boxSizing: 'border-box',
            }}
          >
            {stops.map((stop, idx) => {
              const isFocus = idx === clampedFocus;
              const isBeforeOrAtFocus = idx <= clampedFocus;
              const targetRatio = clampedFocus === 0 ? 0 : idx / clampedFocus;
              const reachFrame = isBeforeOrAtFocus
                ? Math.max(
                    4,
                    findReachFrame(targetRatio, travelStart, resolvedArrive) - 4,
                  )
                : travelStart + 6 + idx * 3;

              const popP = interpolate(frame, [reachFrame, reachFrame + 12], [0, 1], CLAMP_OUT);
              const passed = playheadStopPos >= idx - 0.08;

              const liftY = isFocus
                ? -14 * arriveSettleP
                : (1 - popP) * 22;

              const cardOpacity = isFocus
                ? popP
                : isBeforeOrAtFocus
                  ? popP * interpolate(arriveSettleP, [0, 1], [0.96, 0.64], CLAMP_LINEAR)
                  : popP * 0.52;

              const isEmphasized = isFocus && arriveSettleP > 0.15;
              const isSubHighlight = Boolean(stop.highlight) && !isFocus;

              const boxBg = isEmphasized
                ? `color-mix(in srgb, ${tokens.accent} 10%, ${cardBg})`
                : tokens.surfaceAltBg;
              const boxBorder = isEmphasized
                ? `2.5px solid ${tokens.accent}`
                : isSubHighlight
                  ? `2px solid color-mix(in srgb, ${tokens.accent} 58%, ${tokens.surfaceBorder})`
                  : `1.5px solid ${tokens.surfaceBorder}`;

              return (
                <div
                  key={`stop-card-${idx}`}
                  style={{
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'flex-end',
                    alignItems: 'stretch',
                  }}
                >
                  <div
                    style={{
                      flex: 1,
                      borderRadius: 18,
                      padding: cardPad,
                      background: boxBg,
                      border: boxBorder,
                      boxShadow: isEmphasized ? tokens.shadowMd : tokens.shadowSm,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                      boxSizing: 'border-box',
                      opacity: cardOpacity,
                      transform: `translateY(${liftY.toFixed(2)}px)`,
                    }}
                  >
                    {/* 顶部日期徽章 */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          padding: '4px 14px',
                          borderRadius: 10,
                          background: isEmphasized
                            ? tokens.accent
                            : passed
                              ? `color-mix(in srgb, ${ink} 10%, transparent)`
                              : `color-mix(in srgb, ${ink} 6%, transparent)`,
                          color: isEmphasized ? tokens.accentInk : ink,
                          fontSize: 26,
                          fontWeight: 900,
                          fontFamily: tokens.monoFamily,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {stop.date}
                      </div>
                      {(isEmphasized || isSubHighlight) && (
                        <div
                          aria-hidden="true"
                          style={{
                            width: 12,
                            height: 12,
                            borderRadius: 999,
                            background: tokens.accent,
                            flexShrink: 0,
                          }}
                        />
                      )}
                    </div>

                    {/* 里程碑标题 */}
                    <div
                      style={{
                        fontSize: titleFontSize,
                        fontWeight: isEmphasized ? 900 : 800,
                        lineHeight: 1.25,
                        color: ink,
                      }}
                    >
                      {stop.title}
                    </div>

                    {/* 可选说明文案 */}
                    {stop.detail && (
                      <div
                        style={{
                          fontSize: detailFontSize,
                          fontWeight: 500,
                          lineHeight: 1.38,
                          color: isEmphasized ? ink : muted,
                          marginTop: 'auto',
                        }}
                      >
                        {stop.detail}
                      </div>
                    )}
                  </div>

                  {/* 卡片底沿到时间轴节点的垂直连杆 */}
                  <div
                    aria-hidden="true"
                    style={{
                      alignSelf: 'center',
                      width: isEmphasized ? 3 : 2,
                      height: 24,
                      background: isEmphasized
                        ? tokens.accent
                        : passed
                          ? tokens.chartAxis
                          : tokens.chartGrid,
                      opacity: popP,
                    }}
                  />
                </div>
              );
            })}
          </div>

          {/* 底部水平时间标尺与疾驰播放头 */}
          <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <svg
              width="100%"
              height={RULER_H}
              viewBox={`0 0 ${RULER_W} ${RULER_H}`}
              preserveAspectRatio="none"
              style={{ display: 'block', overflow: 'visible' }}
            >
              {/* 次刻度（速度参照标尺线） */}
              {Array.from({ length: minorTickCount + 1 }).map((_, idx) => {
                const tx = (idx / minorTickCount) * RULER_W;
                const isMajorStep = idx % 6 === 0;
                return (
                  <line
                    key={`minor-${idx}`}
                    x1={tx}
                    y1={RAIL_Y - (isMajorStep ? 12 : 7)}
                    x2={tx}
                    y2={RAIL_Y + (isMajorStep ? 12 : 7)}
                    stroke={tokens.chartAxis}
                    strokeWidth={isMajorStep ? 2 : 1.4}
                  />
                );
              })}

              {/* 水平底轨 */}
              <line
                x1={xForPct(startPct)}
                y1={RAIL_Y}
                x2={xForPct(centerPct(count - 1))}
                y2={RAIL_Y}
                stroke={tokens.chartAxis}
                strokeWidth="4"
                strokeLinecap="round"
              />

              {/* 已走过的高亮轨道 */}
              <line
                x1={xForPct(startPct)}
                y1={RAIL_Y}
                x2={xForPct(startPct + activeTrackWidthPct)}
                y2={RAIL_Y}
                stroke={tokens.accent}
                strokeWidth="6"
                strokeLinecap="round"
              />

              {/* 里程碑刻度节点 */}
              {stops.map((stop, idx) => {
                const cx = xForPct(centerPct(idx));
                const isFocus = idx === clampedFocus;
                const isPassed = playheadStopPos >= idx - 0.05;
                const haloR = isFocus && arriveSettleP > 0.2 ? 22 : isPassed ? 15 : 10;
                const coreR = isFocus && arriveSettleP > 0.2 ? 11 : 8;
                return (
                  <g key={`node-${idx}`}>
                    <circle
                      cx={cx}
                      cy={RAIL_Y}
                      r={haloR}
                      fill={
                        isFocus || stop.highlight
                          ? tokens.accentSoft
                          : tokens.surfaceAltBg
                      }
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
                            : cardBg
                      }
                      stroke={
                        isFocus || (stop.highlight && isPassed)
                          ? tokens.accent
                          : ink
                      }
                      strokeWidth="3.5"
                    />
                  </g>
                );
              })}

              {/* 疾驰播放头指示针 */}
              <g transform={`translate(${xForPct(playheadPct).toFixed(2)}, ${RAIL_Y})`}>
                <line
                  x1="0"
                  y1="-26"
                  x2="0"
                  y2="24"
                  stroke={tokens.accent}
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <polygon
                  points="0,-32 10,-18 -10,-18"
                  fill={tokens.accent}
                />
                <circle
                  cx="0"
                  cy="0"
                  r="6"
                  fill={tokens.accentInk}
                  stroke={tokens.accent}
                  strokeWidth="3"
                />
              </g>
            </svg>

            {/* 标尺底部时间刻度标签 */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`,
                gap: count >= 5 ? 16 : 22,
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
                      fontSize: 22,
                      fontWeight: isFocus ? 900 : 700,
                      color: isFocus && arriveSettleP > 0.2 ? ink : muted,
                      fontFamily: tokens.monoFamily,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {stop.date}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

TimelineTravelShot.displayName = 'TimelineTravelShot';
