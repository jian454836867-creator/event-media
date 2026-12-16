import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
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
 * 受控叙事母版：空间巡航证据网格（SpatialTourShot · Optical Bento 3.0）
 * 2×2 / 1×3 Bento 空间巡览矩阵：当前巡览激活节点或终局核心焦点节点采用 TitaniumVault 高反差突出，
 * 其余节点采用 PaperChamber，配精密光学十字准星与波纹脉冲。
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

  const visibleStops = stops.slice(0, 4);
  const count = visibleStops.length;
  const isFourGrid = count >= 4;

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

  const rippleT =
    !inOverview && frame >= tourStart
      ? interpolate(localProgress, [0.42, 0.92], [0, 1], CLAMP_OUT)
      : 0;
  const rippleOpacity =
    !inOverview && frame >= tourStart && localProgress >= 0.42
      ? interpolate(localProgress, [0.42, 0.56, 0.92], [0, 0.9, 0], CLAMP_OUT)
      : 0;
  const reticleOpacity =
    count === 0
      ? 0
      : interpolate(frame, [tourStart - 4, tourStart + 2], [0, 1], CLAMP_OUT) *
        (1 - overviewP * 0.78);

  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  const activeStop = visibleStops[activeIndex];
  const topStatusText = inOverview
    ? overviewLabel
    : activeStop
      ? `${activeStop.code} · ${activeStop.title}`
      : overviewLabel;

  const focalIdx = inOverview ? Math.max(0, count - 1) : activeIndex;

  return (
    <ArchetypeStage {...props} component="SpatialTourShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          padding={12}
          gap={10}
          style={{
            flexDirection: 'column',
            opacity: entryP,
          }}
        >
          {/* 顶部光学遥测巡航状态栏 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
              padding: '8px 16px',
              borderRadius: 18,
              background: tokens.darkPanelBg,
              border: `1px solid ${tokens.darkPanelBorder}`,
              flexShrink: 0,
              minWidth: 0,
            }}
          >
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                padding: '6px 18px',
                borderRadius: 999,
                background: inOverview ? tokens.accent : tokens.vaultWellBg,
                border: `1px solid ${inOverview ? tokens.accent : tokens.vaultWellBorder}`,
                minWidth: 0,
                flexShrink: 1,
              }}
            >
              <VectorIcon
                name="target"
                color={inOverview ? tokens.accentInk : tokens.accent}
                size={22}
              />
              <span
                style={{
                  fontSize: 26,
                  fontWeight: 900,
                  lineHeight: 1.18,
                  fontFamily: tokens.monoFamily,
                  color: inOverview ? tokens.accentInk : tokens.darkPanelText,
                  minWidth: 0,
                  overflowWrap: 'anywhere',
                }}
              >
                {topStatusText}
              </span>
            </div>

            {/* 站点锁定序列胶囊 */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexShrink: 0,
              }}
            >
              {visibleStops.map((stop, idx) => {
                const isFocal = idx === focalIdx;
                const isLit = inOverview || idx <= activeIndex;
                return (
                  <span
                    key={`pip-${stop.code}-${idx}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '4px 12px',
                      borderRadius: 999,
                      background: isFocal
                        ? tokens.accent
                        : isLit
                          ? tokens.vaultWellBg
                          : 'transparent',
                      border: `1px solid ${isFocal ? tokens.accent : tokens.vaultWellBorder}`,
                      color: isFocal ? tokens.accentInk : isLit ? tokens.darkPanelText : tokens.darkPanelMuted,
                      fontSize: 26,
                      fontWeight: 800,
                      fontFamily: tokens.monoFamily,
                      lineHeight: 1.15,
                    }}
                  >
                    {stop.code}
                  </span>
                );
              })}
            </div>
          </div>

          {/* 2×2 / 1×3 Bento 空间巡览矩阵 */}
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
              gap: 12,
            }}
          >
            {visibleStops.map((stop, idx) => {
              const isVaultNode = idx === focalIdx;
              const isCurrent = !inOverview && frame >= tourStart && idx === activeIndex;
              const isVisited = !inOverview && frame >= tourStart && idx < activeIndex;

              const cardScale = isCurrent
                ? 1 + 0.02 * interpolate(localProgress, [0.35, 0.58], [0, 1], CLAMP_OUT)
                : 1;

              const cardOpacity =
                inOverview || isVaultNode
                  ? 1
                  : isVisited
                    ? 0.92
                    : frame < tourStart
                      ? 0.9
                      : 0.76;

              const cardPadding = isFourGrid ? '14px 22px' : '22px 26px';
              const cardGap = isFourGrid ? 8 : 14;

              if (isVaultNode) {
                return (
                  <TitaniumVault
                    key={`stop-${stop.code}-${idx}`}
                    tokens={tokens}
                    topBeamColor={tokens.accent}
                    topBeamGlow={tokens.accentGlow}
                    glowColor={tokens.accentSoft}
                    borderColor={`color-mix(in srgb, ${tokens.accent} 65%, ${tokens.vaultBorder})`}
                    watermark={stop.code}
                    borderRadius={20}
                    style={{
                      padding: cardPadding,
                      justifyContent: 'space-between',
                      gap: cardGap,
                      opacity: cardOpacity,
                      transform: `scale(${cardScale.toFixed(4)})`,
                      transformOrigin: 'center center',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        paddingBottom: 8,
                        borderBottom: `1px solid ${tokens.vaultWellBorder}`,
                        minWidth: 0,
                      }}
                    >
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: '4px 14px',
                          borderRadius: 999,
                          background: tokens.accent,
                          color: tokens.accentInk,
                          fontSize: 26,
                          fontWeight: 900,
                          fontFamily: tokens.monoFamily,
                          lineHeight: 1.15,
                          flexShrink: 0,
                        }}
                      >
                        {stop.code}
                      </span>
                      <div
                        style={{
                          fontSize: isFourGrid ? 34 : 42,
                          fontWeight: 900,
                          fontFamily: tokens.monoFamily,
                          fontVariantNumeric: 'tabular-nums',
                          lineHeight: 1.12,
                          color: tokens.accent,
                          textAlign: 'right',
                          minWidth: 0,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {stop.metric}
                      </div>
                    </div>

                    <div
                      style={{
                        fontSize: isFourGrid ? 29 : 34,
                        fontWeight: 900,
                        lineHeight: 1.22,
                        color: tokens.darkPanelText,
                        minWidth: 0,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {stop.title}
                    </div>

                    <div
                      style={{
                        fontSize: 26,
                        fontWeight: 600,
                        lineHeight: 1.32,
                        color: tokens.textSecondary,
                        minWidth: 0,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {stop.detail}
                    </div>
                  </TitaniumVault>
                );
              }

              return (
                <PaperChamber
                  key={`stop-${stop.code}-${idx}`}
                  tokens={tokens}
                  dots
                  borderColor={inOverview ? `color-mix(in srgb, ${tokens.accent} 38%, ${tokens.surfaceBorder})` : undefined}
                  borderRadius={20}
                  style={{
                    padding: cardPadding,
                    justifyContent: 'space-between',
                    gap: cardGap,
                    opacity: cardOpacity,
                    transform: `scale(${cardScale.toFixed(4)})`,
                    transformOrigin: 'center center',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      paddingBottom: 8,
                      borderBottom: `1px solid ${tokens.surfaceBorder}`,
                      minWidth: 0,
                    }}
                  >
                    <span
                      style={{
                        padding: '4px 14px',
                        borderRadius: 999,
                        background: tokens.recessedWellBg,
                        color: paperInk,
                        fontSize: 26,
                        fontWeight: 900,
                        fontFamily: tokens.monoFamily,
                        lineHeight: 1.15,
                        flexShrink: 0,
                      }}
                    >
                      {stop.code}
                    </span>
                    <div
                      style={{
                        fontSize: isFourGrid ? 34 : 42,
                        fontWeight: 900,
                        fontFamily: tokens.monoFamily,
                        fontVariantNumeric: 'tabular-nums',
                        lineHeight: 1.12,
                        color: paperInk,
                        textAlign: 'right',
                        minWidth: 0,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {stop.metric}
                    </div>
                  </div>

                  <div
                    style={{
                      fontSize: isFourGrid ? 29 : 34,
                      fontWeight: 900,
                      lineHeight: 1.22,
                      color: paperInk,
                      minWidth: 0,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {stop.title}
                  </div>

                  <div
                    style={{
                      fontSize: 26,
                      fontWeight: 500,
                      lineHeight: 1.32,
                      color: paperMuted,
                      minWidth: 0,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {stop.detail}
                  </div>
                </PaperChamber>
              );
            })}

            {/* 精密光学十字准星与波纹脉冲层 */}
            {reticleOpacity > 0.01 && (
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
                  opacity: reticleOpacity,
                }}
              >
                <g transform={`translate(${(cursorX * 10).toFixed(1)}, ${(cursorY * 6).toFixed(1)})`}>
                  {rippleOpacity > 0.01 && (
                    <>
                      <circle
                        cx={0}
                        cy={0}
                        r={(20 + rippleT * 46).toFixed(1)}
                        fill="none"
                        stroke={tokens.accent}
                        strokeWidth={3}
                        opacity={rippleOpacity}
                      />
                      <circle
                        cx={0}
                        cy={0}
                        r={(10 + rippleT * 26).toFixed(1)}
                        fill={tokens.accentSoft}
                        opacity={rippleOpacity * 0.65}
                      />
                    </>
                  )}
                  {/* 精密光学十字准星环 */}
                  <circle
                    cx={0}
                    cy={0}
                    r={22}
                    fill="none"
                    stroke={tokens.accent}
                    strokeWidth={2.4}
                  />
                  <circle cx={0} cy={0} r={4.5} fill={tokens.accent} />
                  <line x1={-34} y1={0} x2={-12} y2={0} stroke={tokens.accent} strokeWidth={2.4} strokeLinecap="round" />
                  <line x1={12} y1={0} x2={34} y2={0} stroke={tokens.accent} strokeWidth={2.4} strokeLinecap="round" />
                  <line x1={0} y1={-34} x2={0} y2={-12} stroke={tokens.accent} strokeWidth={2.4} strokeLinecap="round" />
                  <line x1={0} y1={12} x2={0} y2={34} stroke={tokens.accent} strokeWidth={2.4} strokeLinecap="round" />
                </g>
              </svg>
            )}
          </div>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

SpatialTourShot.displayName = 'SpatialTourShot';
