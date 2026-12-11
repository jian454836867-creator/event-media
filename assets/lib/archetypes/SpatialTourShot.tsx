import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface SpatialTourStopSpec {
  /** 站点编号（如 "01" / "NODE-A"） */
  readonly code: string;
  /** 站点核心标题 */
  readonly title: string;
  /** 关键量化指标或结论值 */
  readonly metric: string;
  /** 简要说明文案 */
  readonly detail: string;
}

export interface SpatialTourShotProps extends BaseArchetypeProps {
  /** 3–4 个空间巡航证据站点 */
  readonly stops: readonly SpatialTourStopSpec[];
  /** 全景总览定格态顶部徽章文案（默认 "OVERVIEW · 全景总览"） */
  readonly overviewLabel?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const CLAMP_IN_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.inOut(Easing.cubic),
} as const;

interface PointPct {
  readonly x: number;
  readonly y: number;
}

function getStopAnchorPct(index: number, count: number): PointPct {
  if (count >= 4) {
    const col = index % 2;
    const row = Math.floor(index / 2);
    return {
      x: col === 0 ? 25 : 75,
      y: row === 0 ? 26 : 74,
    };
  }
  const safeCount = Math.max(1, count);
  return {
    x: ((index + 0.5) / safeCount) * 100,
    y: 50,
  };
}

/**
 * 受控叙事母版：空间巡航证据网格（SpatialTourShot）
 * 融合空间节点网格 + 光标逐站巡航聚焦 + 点击涟漪 + 全景总览定格：
 * - 支持 4 站 2×2 网格或 3 站三列网格
 * - SVG 光标沿站点依次平滑滑移，激活当前站点的强调边框与涟漪环
 * - 巡航结束后在 0.7 * duration 之前平滑定格为全亮点亮的全景总览态
 */
export const SpatialTourShot: React.FC<SpatialTourShotProps> = (props) => {
  const {
    shotId,
    theme,
    duration,
    stops,
    overviewLabel = 'OVERVIEW · 全景总览',
  } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);
  const isLightCard = tokens.preferLightSurface;

  const visibleStops = stops.slice(0, 4);
  const count = visibleStops.length;
  const isFourGrid = count >= 4;

  // 时序计算：确保在 0.68 * duration 前完全落定全景总览态，避开抽帧坍塌或未定格
  const safeDuration = Math.max(60, duration);
  const tourStart = 8;
  const maxTourEnd = Math.max(tourStart + Math.max(1, count) * 8, Math.floor(safeDuration * 0.56));
  const preferredTourEnd = tourStart + Math.max(1, count) * 16;
  const tourEnd = Math.min(maxTourEnd, preferredTourEnd);
  const overviewSettleEnd = Math.min(tourEnd + 12, Math.floor(safeDuration * 0.68));
  const stepSpan = count > 0 ? (tourEnd - tourStart) / count : 1;

  const entryP = interpolate(frame, [0, 10], [0, 1], CLAMP_OUT);
  const overviewP = interpolate(
    frame,
    [tourEnd, Math.max(tourEnd + 1, overviewSettleEnd)],
    [0, 1],
    CLAMP_OUT,
  );
  const inOverview = frame >= tourEnd;

  // 计算当前巡航站点索引与站内局部进度
  let activeIndex = 0;
  let localProgress = 0;
  if (count > 0 && !inOverview && frame >= tourStart) {
    const rawIdx = Math.floor((frame - tourStart) / stepSpan);
    activeIndex = Math.max(0, Math.min(count - 1, rawIdx));
    const slotStart = tourStart + activeIndex * stepSpan;
    localProgress = Math.max(0, Math.min(1, (frame - slotStart) / Math.max(1, stepSpan)));
  } else if (count > 0 && inOverview) {
    activeIndex = count - 1;
    localProgress = 1;
  }

  // 计算光标在网格中的百分比位置（平顺滑移 + 停驻点击）
  const anchors = visibleStops.map((_, idx) => getStopAnchorPct(idx, count));
  let cursorX = anchors[0]?.x ?? 50;
  let cursorY = anchors[0]?.y ?? 50;

  if (count > 0) {
    if (frame < tourStart) {
      cursorX = anchors[0].x;
      cursorY = anchors[0].y;
    } else if (inOverview) {
      cursorX = anchors[count - 1].x;
      cursorY = anchors[count - 1].y;
    } else {
      const prevAnchor = activeIndex > 0 ? anchors[activeIndex - 1] : anchors[0];
      const targetAnchor = anchors[activeIndex];
      const glideT = interpolate(localProgress, [0, 0.42], [0, 1], CLAMP_IN_OUT);
      cursorX = prevAnchor.x + (targetAnchor.x - prevAnchor.x) * glideT;
      cursorY = prevAnchor.y + (targetAnchor.y - prevAnchor.y) * glideT;
    }
  }

  // 点击涟漪进度（在光标抵达站点后的 0.42..0.92 区间绽放并淡出）
  const rippleT =
    !inOverview && frame >= tourStart
      ? interpolate(localProgress, [0.42, 0.92], [0, 1], CLAMP_OUT)
      : 0;
  const rippleOpacity =
    !inOverview && frame >= tourStart && localProgress >= 0.42
      ? interpolate(localProgress, [0.42, 0.56, 0.92], [0, 0.9, 0], CLAMP_OUT)
      : 0;
  const cursorOpacity =
    count === 0
      ? 0
      : interpolate(frame, [tourStart - 4, tourStart + 2], [0, 1], CLAMP_OUT) * (1 - overviewP);

  const cardBg = isLightCard ? tokens.paperBg : tokens.surfaceBg;
  const cardBgDim = isLightCard ? tokens.surfaceAltBg : tokens.darkPanelBg;
  const cardInk = isLightCard ? tokens.paperInk : tokens.textPrimary;
  const cardInkMuted = isLightCard ? tokens.paperInkMuted : tokens.textSecondary;

  const activeStop = visibleStops[activeIndex];
  const topStatusText = inOverview
    ? overviewLabel
    : activeStop
      ? `${activeStop.code} · ${activeStop.title}`
      : overviewLabel;

  return (
    <ArchetypeStage {...props} component="SpatialTourShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={84}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            minHeight: 0,
            minWidth: 0,
            opacity: entryP,
          }}
        >
          {/* 顶部巡航状态 / 全景总览徽章栏 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 20,
              flexShrink: 0,
            }}
          >
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 14,
                padding: '10px 24px',
                borderRadius: 999,
                background: inOverview
                  ? tokens.accent
                  : isLightCard
                    ? tokens.surfaceBg
                    : tokens.surfaceAltBg,
                border: `2px solid ${inOverview ? tokens.accent : tokens.surfaceBorder}`,
                boxShadow: tokens.shadowSm,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: '50%',
                  background: inOverview ? tokens.accentInk : tokens.accent,
                  flexShrink: 0,
                }}
              />
              <span
                style={{
                  fontSize: 26,
                  fontWeight: 900,
                  lineHeight: 1.2,
                  fontFamily: tokens.monoFamily,
                  color: inOverview ? tokens.accentInk : cardInk,
                  letterSpacing: '0.03em',
                }}
              >
                {topStatusText}
              </span>
            </div>

            {/* 站点进度指示胶囊 */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 20px',
                borderRadius: 999,
                background: isLightCard ? tokens.surfaceBg : tokens.surfaceAltBg,
                border: `1.5px solid ${tokens.surfaceBorder}`,
              }}
            >
              {visibleStops.map((stop, idx) => {
                const isLit = inOverview || idx <= activeIndex;
                const isCurrent = !inOverview && idx === activeIndex && frame >= tourStart;
                return (
                  <span
                    key={`pip-${stop.code}-${idx}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '2px 12px',
                      borderRadius: 999,
                      background: isCurrent || inOverview ? tokens.accent : isLit ? tokens.accentSoft : 'transparent',
                      color: isCurrent || inOverview ? tokens.accentInk : cardInkMuted,
                      fontSize: 26,
                      fontWeight: 800,
                      fontFamily: tokens.monoFamily,
                      lineHeight: 1.2,
                    }}
                  >
                    {stop.code}
                  </span>
                );
              })}
            </div>
          </div>

          {/* 空间证据网格舞台 + 聚光与 SVG 光标叠加层 */}
          <div
            style={{
              position: 'relative',
              flex: 1,
              minHeight: 0,
              minWidth: 0,
              display: 'grid',
              gridTemplateColumns: isFourGrid
                ? 'repeat(2, minmax(0, 1fr))'
                : `repeat(${Math.max(1, count)}, minmax(0, 1fr))`,
              gridTemplateRows: isFourGrid ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)',
              gap: 16,
            }}
          >
            {/* 空间聚光底晕（跟随光标，定格后柔和展开为全景均匀底光） */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius: 28,
                pointerEvents: 'none',
                background: inOverview
                  ? `radial-gradient(ellipse 80% 70% at 50% 50%, ${tokens.accentSoft} 0%, transparent 74%)`
                  : `radial-gradient(circle 340px at ${cursorX.toFixed(1)}% ${cursorY.toFixed(1)}%, ${tokens.accentSoft} 0%, transparent 72%)`,
                opacity: inOverview ? 0.55 + 0.35 * overviewP : 0.85,
              }}
            />

            {visibleStops.map((stop, idx) => {
              const isCurrent = !inOverview && frame >= tourStart && idx === activeIndex;
              const isVisited = !inOverview && frame >= tourStart && idx < activeIndex;
              const isHighlighted = isCurrent || inOverview;

              // 严控缩放上限 <= 1.03（远低于 1.15 几何红线）
              const cardScale = isCurrent
                ? 1 + 0.025 * interpolate(localProgress, [0.35, 0.58], [0, 1], CLAMP_OUT)
                : inOverview
                  ? 1
                  : 0.99;

              const cardOpacity = isHighlighted
                ? 1
                : isVisited
                  ? 0.86
                  : frame < tourStart
                    ? 0.88
                    : 0.68;

              return (
                <div
                  key={`stop-${stop.code}-${idx}`}
                  style={{
                    position: 'relative',
                    borderRadius: 22,
                    background: isHighlighted ? cardBg : cardBgDim,
                    border: `2.5px solid ${isHighlighted ? tokens.accent : tokens.surfaceBorder}`,
                    boxShadow: isHighlighted ? tokens.shadowMd : tokens.shadowSm,
                    padding: isFourGrid ? '16px 26px' : '28px 30px',
                    boxSizing: 'border-box',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: isFourGrid ? 8 : 18,
                    minHeight: 0,
                    minWidth: 0,
                    opacity: cardOpacity,
                    transform: `scale(${cardScale.toFixed(4)})`,
                    transformOrigin: 'center center',
                  }}
                >
                  {/* 顶部编号与关键指标行 */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 16,
                      paddingBottom: 10,
                      borderBottom: `2px solid ${isHighlighted ? tokens.accentSoft : tokens.surfaceBorder}`,
                    }}
                  >
                    <div
                      style={{
                        padding: '6px 16px',
                        borderRadius: 10,
                        background: isHighlighted ? tokens.accent : tokens.surfaceAltBg,
                        color: isHighlighted ? tokens.accentInk : cardInkMuted,
                        fontSize: 26,
                        fontWeight: 900,
                        fontFamily: tokens.monoFamily,
                        lineHeight: 1.2,
                        flexShrink: 0,
                      }}
                    >
                      {stop.code}
                    </div>

                    <div
                      style={{
                        fontSize: isFourGrid ? 38 : 44,
                        fontWeight: 900,
                        fontFamily: tokens.monoFamily,
                        fontVariantNumeric: 'tabular-nums',
                        lineHeight: 1.15,
                        color: isHighlighted
                          ? isLightCard
                            ? tokens.paperInk
                            : tokens.accent
                          : cardInkMuted,
                        textAlign: 'right',
                      }}
                    >
                      {stop.metric}
                    </div>
                  </div>

                  {/* 站点主标题 */}
                  <div
                    style={{
                      fontSize: isFourGrid ? 30 : 34,
                      fontWeight: 900,
                      lineHeight: 1.26,
                      color: cardInk,
                    }}
                  >
                    {stop.title}
                  </div>

                  {/* 站点细节说明 */}
                  <div
                    style={{
                      fontSize: 26,
                      fontWeight: 500,
                      lineHeight: 1.42,
                      color: cardInkMuted,
                    }}
                  >
                    {stop.detail}
                  </div>
                </div>
              );
            })}

            {/* SVG 光标与点击涟漪叠加层（overflow: visible 防贴边裁切） */}
            {cursorOpacity > 0.01 && (
              <svg
                aria-hidden="true"
                viewBox="0 0 1000 600"
                preserveAspectRatio="none"
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  pointerEvents: 'none',
                  overflow: 'visible',
                  zIndex: 20,
                  opacity: cursorOpacity,
                }}
              >
                {/* 点击扩散涟漪环 */}
                {rippleOpacity > 0.01 && (
                  <g
                    transform={`translate(${(cursorX * 10).toFixed(1)}, ${(cursorY * 6).toFixed(1)})`}
                  >
                    <circle
                      cx={0}
                      cy={0}
                      r={(16 + rippleT * 44).toFixed(1)}
                      fill="none"
                      stroke={tokens.accent}
                      strokeWidth={3.5}
                      opacity={rippleOpacity}
                    />
                    <circle
                      cx={0}
                      cy={0}
                      r={(8 + rippleT * 24).toFixed(1)}
                      fill={tokens.accentSoft}
                      opacity={rippleOpacity * 0.7}
                    />
                  </g>
                )}

                {/* 锐利编辑部矢量光标 */}
                <g
                  transform={`translate(${(cursorX * 10).toFixed(1)}, ${(cursorY * 6).toFixed(1)})`}
                >
                  <path
                    d="M 0 0 L 0 38 L 10 29 L 18 44 L 24 41 L 16 26 L 29 26 Z"
                    fill={tokens.accent}
                    stroke={tokens.darkPanelBg}
                    strokeWidth={2.5}
                    strokeLinejoin="round"
                  />
                </g>
              </svg>
            )}
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

SpatialTourShot.displayName = 'SpatialTourShot';
