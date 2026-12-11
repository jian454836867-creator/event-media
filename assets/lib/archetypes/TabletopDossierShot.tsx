import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface TabletopMetricSpec {
  /** 指标标签 */
  readonly label: string;
  /** 指标数值或核心结论 */
  readonly value: string;
}

export interface TabletopDossierShotProps extends BaseArchetypeProps {
  /** 动效变体：'tilt' 俯仰抬升展平（默认） | 'drop' 三卡横移落桌展平 */
  readonly variant?: 'drop' | 'tilt';
  /** 档案卷宗顶部编号/分类标签 */
  readonly dossierTag: string;
  /** 档案核心主标题 */
  readonly headline: string;
  /** 2–3 项核心指标 */
  readonly metrics: readonly TabletopMetricSpec[];
  /** 档案结论摘要 */
  readonly summary: string;
  /** 落定展平帧号（默认 36） */
  readonly settleFrame?: number;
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

/**
 * 受控叙事母版：桌面卷宗俯仰展平 / 三卡落桌卡板（TabletopDossierShot）
 * - variant === 'tilt'（默认）：单幅编辑部卷宗板在 perspective(1400px) 中由 rotateX(38deg) 平滑抬升至 0deg 展平
 * - variant === 'drop'：三列证据卡排先水平横移入镜，再平滑俯落至 0deg 桌面平铺定格
 * - 严格遵守 3D 合成红线：3D 容器零 filter、零半透明 opacity，所有文字 >= 26px，在 settleFrame + 6 前彻底定格
 */
export const TabletopDossierShot: React.FC<TabletopDossierShotProps> = (props) => {
  const {
    shotId,
    theme,
    duration,
    variant = 'tilt',
    dossierTag,
    headline,
    metrics,
    summary,
    settleFrame = 36,
  } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);
  const isLightCard = tokens.preferLightSurface;

  const safeDuration = Math.max(48, duration);
  const safeSettle = Math.max(12, Math.min(settleFrame, Math.floor(safeDuration * 0.6)));
  const visibleMetrics = metrics.slice(0, 3);

  const boardBg = isLightCard ? tokens.paperBg : tokens.surfaceBg;
  const subCardBg = isLightCard ? tokens.surfaceAltBg : tokens.darkPanelAltBg;
  const inkPrimary = isLightCard ? tokens.paperInk : tokens.textPrimary;
  const inkMuted = isLightCard ? tokens.paperInkMuted : tokens.textSecondary;

  // 'tilt' 变体进度：0 -> safeSettle 从 rotateX(38deg) 平滑展平至 0deg
  const tiltP = interpolate(frame, [0, safeSettle], [0, 1], CLAMP_OUT);
  const tiltRotX = (1 - tiltP) * 38;
  const tiltY = (1 - tiltP) * 32;

  // 'drop' 变体顶部标题栏与底部摘要栏的平滑落位
  const headerP = interpolate(frame, [0, Math.max(8, Math.round(safeSettle * 0.55))], [0, 1], CLAMP_OUT);
  const summaryDropP = interpolate(
    frame,
    [Math.round(safeSettle * 0.45), safeSettle + 4],
    [0, 1],
    CLAMP_OUT,
  );

  // 'drop' 变体的 3 张桌面卡片：若传入 3 项指标则 3 卡皆为指标卡 + 底部摘要条；若仅 2 项则第 3 卡承载结论摘要
  const useSummaryAsThirdCard = visibleMetrics.length <= 2;

  return (
    <ArchetypeStage {...props} component="TabletopDossierShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={92}>
        <div
          style={{
            width: '100%',
            height: '100%',
            perspective: 1400,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 0,
            minWidth: 0,
          }}
        >
          {variant === 'tilt' ? (
            /* 'tilt' 变体：单幅编辑部卷宗板由 rotateX(38deg) 平滑抬升至 0deg（严禁挂 filter 或半透明 opacity） */
            <div
              style={{
                width: '100%',
                maxWidth: 1560,
                borderRadius: 26,
                background: boardBg,
                border: `2.5px solid ${tokens.accent}`,
                boxShadow: tokens.shadowLg,
                padding: '34px 44px',
                boxSizing: 'border-box',
                display: 'flex',
                flexDirection: 'column',
                gap: 24,
                transform: `translateY(${tiltY.toFixed(2)}px) rotateX(${tiltRotX.toFixed(2)}deg)`,
                transformOrigin: 'center bottom',
              }}
            >
              {/* 顶部卷宗标签栏 */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 20,
                  paddingBottom: 16,
                  borderBottom: `2px solid ${tokens.surfaceBorder}`,
                }}
              >
                <div
                  style={{
                    padding: '6px 20px',
                    borderRadius: 10,
                    background: tokens.accent,
                    color: tokens.accentInk,
                    fontSize: 26,
                    fontWeight: 900,
                    fontFamily: tokens.monoFamily,
                    lineHeight: 1.2,
                  }}
                >
                  {dossierTag}
                </div>
                <div
                  style={{
                    fontSize: 26,
                    fontWeight: 800,
                    fontFamily: tokens.monoFamily,
                    color: inkMuted,
                    letterSpacing: '0.06em',
                  }}
                >
                  DOSSIER BRIEF
                </div>
              </div>

              {/* 卷宗主标题 */}
              <div
                style={{
                  fontSize: 44,
                  fontWeight: 900,
                  lineHeight: 1.24,
                  color: inkPrimary,
                }}
              >
                {headline}
              </div>

              {/* 2–3 列量化指标卡 */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${Math.max(1, visibleMetrics.length)}, minmax(0, 1fr))`,
                  gap: 20,
                }}
              >
                {visibleMetrics.map((item, idx) => {
                  const cardStart = Math.min(safeSettle - 8, 8 + idx * 4);
                  const cardEnd = Math.min(safeSettle + 4, cardStart + 12);
                  const itemP = interpolate(frame, [cardStart, Math.max(cardStart + 1, cardEnd)], [0, 1], CLAMP_OUT);
                  const itemY = (1 - itemP) * 14;
                  return (
                    <div
                      key={`tm-${idx}`}
                      style={{
                        borderRadius: 18,
                        background: subCardBg,
                        border: `1.5px solid ${tokens.surfaceBorder}`,
                        padding: '22px 26px',
                        boxSizing: 'border-box',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                        transform: `translateY(${itemY.toFixed(2)}px)`,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 26,
                          fontWeight: 700,
                          lineHeight: 1.3,
                          color: inkMuted,
                        }}
                      >
                        {item.label}
                      </div>
                      <div
                        style={{
                          fontSize: 44,
                          fontWeight: 900,
                          fontFamily: tokens.monoFamily,
                          fontVariantNumeric: 'tabular-nums',
                          lineHeight: 1.15,
                          color: isLightCard ? tokens.paperInk : tokens.accent,
                        }}
                      >
                        {item.value}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* 底部结论摘要条 */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'stretch',
                  gap: 18,
                  borderRadius: 16,
                  background: `color-mix(in srgb, ${tokens.accent} 14%, ${subCardBg})`,
                  border: `1.5px solid ${tokens.accentSoft}`,
                  padding: '20px 26px',
                }}
              >
                <div
                  aria-hidden="true"
                  style={{
                    width: 8,
                    borderRadius: 999,
                    background: tokens.accent,
                    flexShrink: 0,
                  }}
                />
                <div
                  style={{
                    fontSize: 28,
                    fontWeight: 600,
                    lineHeight: 1.44,
                    color: inkPrimary,
                  }}
                >
                  {summary}
                </div>
              </div>
            </div>
          ) : (
            /* 'drop' 变体：顶部卷宗栏 + 3 卡水平横移并俯落展平至 0deg */
            <div
              style={{
                width: '100%',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 22,
                minHeight: 0,
                minWidth: 0,
              }}
            >
              {/* 顶部卷宗横幅 */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 24,
                  padding: '18px 30px',
                  borderRadius: 20,
                  background: boardBg,
                  border: `2px solid ${tokens.surfaceBorder}`,
                  boxShadow: tokens.shadowSm,
                  flexShrink: 0,
                  transform: `translateY(${((1 - headerP) * -18).toFixed(2)}px)`,
                }}
              >
                <div
                  style={{
                    padding: '6px 20px',
                    borderRadius: 10,
                    background: tokens.accent,
                    color: tokens.accentInk,
                    fontSize: 26,
                    fontWeight: 900,
                    fontFamily: tokens.monoFamily,
                    lineHeight: 1.2,
                    flexShrink: 0,
                  }}
                >
                  {dossierTag}
                </div>
                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: 34,
                    fontWeight: 900,
                    lineHeight: 1.24,
                    color: inkPrimary,
                  }}
                >
                  {headline}
                </div>
              </div>

              {/* 3 卡水平横移 + 俯落展平轨道 */}
              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  perspective: 1400,
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: 24,
                  alignItems: 'stretch',
                }}
              >
                {Array.from({ length: 3 }, (_, idx) => {
                  const stagger = idx * 3;
                  const panEnd = Math.max(8, Math.round(safeSettle * 0.56)) + stagger;
                  const dropEnd = Math.min(safeSettle + 4, safeSettle + idx);
                  const panP = interpolate(frame, [stagger, Math.max(stagger + 1, panEnd)], [0, 1], CLAMP_IN_OUT);
                  const dropP = interpolate(
                    frame,
                    [Math.round(safeSettle * 0.35) + stagger, Math.max(Math.round(safeSettle * 0.35) + stagger + 1, dropEnd)],
                    [0, 1],
                    CLAMP_OUT,
                  );

                  const tx = (1 - panP) * 110;
                  const ty = (1 - dropP) * -28;
                  const rotX = (1 - dropP) * 26;
                  const rotZ = (1 - dropP) * (idx === 0 ? -2.2 : idx === 2 ? 2.2 : 0);

                  const isSummaryCard = useSummaryAsThirdCard && idx === 2;
                  const metricItem = visibleMetrics[idx];

                  return (
                    <div
                      key={`drop-card-${idx}`}
                      style={{
                        borderRadius: 24,
                        background: isSummaryCard
                          ? `color-mix(in srgb, ${tokens.accent} 16%, ${boardBg})`
                          : boardBg,
                        border: `2.5px solid ${isSummaryCard ? tokens.accent : tokens.surfaceBorder}`,
                        boxShadow: tokens.shadowMd,
                        padding: '28px 30px',
                        boxSizing: 'border-box',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: 18,
                        minHeight: 0,
                        minWidth: 0,
                        transform: `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0px) rotateX(${rotX.toFixed(2)}deg) rotateZ(${rotZ.toFixed(2)}deg)`,
                        transformOrigin: 'center bottom',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingBottom: 14,
                          borderBottom: `2px solid ${tokens.surfaceBorder}`,
                        }}
                      >
                        <span
                          style={{
                            padding: '4px 14px',
                            borderRadius: 8,
                            background: isSummaryCard ? tokens.accent : tokens.accentSoft,
                            color: isSummaryCard ? tokens.accentInk : isLightCard ? tokens.paperInk : tokens.accent,
                            fontSize: 26,
                            fontWeight: 900,
                            fontFamily: tokens.monoFamily,
                            lineHeight: 1.2,
                          }}
                        >
                          {isSummaryCard ? 'SUMMARY' : `0${idx + 1}`}
                        </span>
                        <span
                          aria-hidden="true"
                          style={{
                            width: 12,
                            height: 12,
                            borderRadius: '50%',
                            background: tokens.accent,
                          }}
                        />
                      </div>

                      {isSummaryCard ? (
                        <div
                          style={{
                            flex: 1,
                            display: 'flex',
                            alignItems: 'center',
                            fontSize: 28,
                            fontWeight: 700,
                            lineHeight: 1.48,
                            color: inkPrimary,
                          }}
                        >
                          {summary}
                        </div>
                      ) : metricItem ? (
                        <div
                          style={{
                            flex: 1,
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'center',
                            gap: 16,
                          }}
                        >
                          <div
                            style={{
                              fontSize: 28,
                              fontWeight: 700,
                              lineHeight: 1.32,
                              color: inkMuted,
                            }}
                          >
                            {metricItem.label}
                          </div>
                          <div
                            style={{
                              fontSize: 50,
                              fontWeight: 900,
                              fontFamily: tokens.monoFamily,
                              fontVariantNumeric: 'tabular-nums',
                              lineHeight: 1.12,
                              color: isLightCard ? tokens.paperInk : tokens.accent,
                            }}
                          >
                            {metricItem.value}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {/* 当 3 张卡全部用于展示指标时，底部展示独立结论摘要条 */}
              {!useSummaryAsThirdCard && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'stretch',
                    gap: 18,
                    borderRadius: 18,
                    background: boardBg,
                    border: `2px solid ${tokens.accent}`,
                    boxShadow: tokens.shadowSm,
                    padding: '20px 28px',
                    flexShrink: 0,
                    transform: `translateY(${((1 - summaryDropP) * 18).toFixed(2)}px)`,
                  }}
                >
                  <div
                    aria-hidden="true"
                    style={{
                      width: 8,
                      borderRadius: 999,
                      background: tokens.accent,
                      flexShrink: 0,
                    }}
                  />
                  <div
                    style={{
                      fontSize: 28,
                      fontWeight: 600,
                      lineHeight: 1.42,
                      color: inkPrimary,
                    }}
                  >
                    {summary}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

TabletopDossierShot.displayName = 'TabletopDossierShot';
