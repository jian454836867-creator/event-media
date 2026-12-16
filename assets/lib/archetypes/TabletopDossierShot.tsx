import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault, VectorIcon } from './bento';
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
 * 受控叙事母版：桌面卷宗俯仰展平 / 三卡落桌卡板（TabletopDossierShot · Optical Bento 3.0）
 * - 核心数据指标行升级为 TitaniumVault 高冲击金库阵列 + 下方 PaperChamber 点阵结论栏
 * - 保留 3D 俯仰动效，3D 变换层严禁挂 filter / backdropFilter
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

  const safeDuration = Math.max(48, duration);
  const safeSettle = Math.max(12, Math.min(settleFrame, Math.floor(safeDuration * 0.6)));
  const visibleMetrics = metrics.slice(0, 3);

  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  const tiltP = interpolate(frame, [0, safeSettle], [0, 1], CLAMP_OUT);
  const tiltRotX = (1 - tiltP) * 34;
  const tiltY = (1 - tiltP) * 28;

  const headerP = interpolate(frame, [0, Math.max(8, Math.round(safeSettle * 0.55))], [0, 1], CLAMP_OUT);
  const summaryDropP = interpolate(
    frame,
    [Math.round(safeSettle * 0.45), safeSettle + 4],
    [0, 1],
    CLAMP_OUT,
  );

  const useSummaryAsThirdCard = visibleMetrics.length <= 2;

  return (
    <ArchetypeStage {...props} component="TabletopDossierShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={80}>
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
            <BentoChassis
              tokens={tokens}
              padding={14}
              gap={14}
              style={{
                maxWidth: 1620,
                height: 'auto',
                maxHeight: '100%',
                flexDirection: 'column',
                backdropFilter: 'none',
                transform: `translateY(${tiltY.toFixed(2)}px) rotateX(${tiltRotX.toFixed(2)}deg)`,
                transformOrigin: 'center bottom',
              }}
            >
              {/* 顶部卷宗题头舱 */}
              <PaperChamber
                tokens={tokens}
                borderRadius={20}
                style={{
                  padding: '18px 26px',
                  gap: 12,
                  flexShrink: 0,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 16,
                    flexWrap: 'wrap',
                    minWidth: 0,
                  }}
                >
                  <BentoPill
                    tokens={tokens}
                    text={dossierTag}
                    bg={tokens.accent}
                    fg={tokens.accentInk}
                    icon="doc"
                    mono
                    style={{ whiteSpace: 'normal', flexShrink: 1 }}
                  />
                  <span
                    aria-hidden="true"
                    style={{
                      fontSize: 26,
                      fontWeight: 800,
                      fontFamily: tokens.monoFamily,
                      color: paperMuted,
                      letterSpacing: '0.06em',
                    }}
                  >
                    DOSSIER BRIEF
                  </span>
                </div>
                <div
                  style={{
                    fontSize: 38,
                    fontWeight: 900,
                    lineHeight: 1.22,
                    color: paperInk,
                    minWidth: 0,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {headline}
                </div>
              </PaperChamber>

              {/* 核心指标 TitaniumVault 金库阵列 */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${Math.max(1, visibleMetrics.length)}, minmax(0, 1fr))`,
                  gap: 14,
                  minWidth: 0,
                  minHeight: 0,
                }}
              >
                {visibleMetrics.map((item, idx) => {
                  const cardStart = Math.min(safeSettle - 8, 8 + idx * 4);
                  const cardEnd = Math.min(safeSettle + 4, cardStart + 12);
                  const itemP = interpolate(frame, [cardStart, Math.max(cardStart + 1, cardEnd)], [0, 1], CLAMP_OUT);
                  const itemY = (1 - itemP) * 12;
                  const isLead = idx === 0;
                  return (
                    <TitaniumVault
                      key={`tm-${idx}`}
                      tokens={tokens}
                      topBeamColor={isLead ? tokens.accent : tokens.info}
                      topBeamGlow={isLead ? tokens.accentGlow : tokens.infoGlow}
                      glowColor={isLead ? tokens.accentSoft : tokens.infoSoft}
                      watermark={`0${idx + 1}`}
                      borderRadius={20}
                      style={{
                        padding: '18px 24px',
                        justifyContent: 'space-between',
                        gap: 10,
                        transform: `translateY(${itemY.toFixed(2)}px)`,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 27,
                          fontWeight: 700,
                          lineHeight: 1.26,
                          color: tokens.textSecondary,
                          minWidth: 0,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {item.label}
                      </div>
                      <div
                        style={{
                          fontSize: 42,
                          fontWeight: 900,
                          fontFamily: tokens.monoFamily,
                          fontVariantNumeric: 'tabular-nums',
                          lineHeight: 1.14,
                          color: isLead ? tokens.accent : tokens.darkPanelText,
                          minWidth: 0,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {item.value}
                      </div>
                    </TitaniumVault>
                  );
                })}
              </div>

              {/* 下方 PaperChamber 点阵结论栏 */}
              <PaperChamber
                tokens={tokens}
                dots
                borderColor={`color-mix(in srgb, ${tokens.accent} 52%, ${tokens.surfaceBorder})`}
                borderRadius={20}
                style={{
                  padding: '18px 26px',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 16,
                  flexShrink: 0,
                }}
              >
                <div
                  aria-hidden="true"
                  style={{
                    width: 6,
                    alignSelf: 'stretch',
                    borderRadius: 999,
                    background: tokens.accent,
                    boxShadow: `0 0 12px ${tokens.accentGlow}`,
                    flexShrink: 0,
                  }}
                />
                <VectorIcon name="shield" color={tokens.accent} size={28} />
                <div
                  style={{
                    fontSize: 28,
                    fontWeight: 700,
                    lineHeight: 1.36,
                    color: paperInk,
                    minWidth: 0,
                    flex: 1,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {summary}
                </div>
              </PaperChamber>
            </BentoChassis>
          ) : (
            <BentoChassis
              tokens={tokens}
              padding={14}
              gap={14}
              style={{
                flexDirection: 'column',
                justifyContent: 'space-between',
                backdropFilter: 'none',
              }}
            >
              {/* 顶部卷宗题头横幅 */}
              <PaperChamber
                tokens={tokens}
                borderRadius={20}
                style={{
                  padding: '14px 24px',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 18,
                  flexShrink: 0,
                  transform: `translateY(${((1 - headerP) * -16).toFixed(2)}px)`,
                }}
              >
                <BentoPill
                  tokens={tokens}
                  text={dossierTag}
                  bg={tokens.accent}
                  fg={tokens.accentInk}
                  icon="doc"
                  mono
                  style={{ whiteSpace: 'normal', flexShrink: 0 }}
                />
                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: 32,
                    fontWeight: 900,
                    lineHeight: 1.22,
                    color: paperInk,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {headline}
                </div>
              </PaperChamber>

              {/* 3 卡水平横移 + 3D 俯落展平金库轨道 */}
              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  minWidth: 0,
                  perspective: 1400,
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: 16,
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

                  const tx = (1 - panP) * 100;
                  const ty = (1 - dropP) * -24;
                  const rotX = (1 - dropP) * 24;
                  const rotZ = (1 - dropP) * (idx === 0 ? -2 : idx === 2 ? 2 : 0);

                  const isSummaryCard = useSummaryAsThirdCard && idx === 2;
                  const metricItem = visibleMetrics[idx];
                  const transform3d = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0px) rotateX(${rotX.toFixed(2)}deg) rotateZ(${rotZ.toFixed(2)}deg)`;

                  if (isSummaryCard) {
                    return (
                      <PaperChamber
                        key={`drop-card-${idx}`}
                        tokens={tokens}
                        dots
                        borderColor={tokens.accent}
                        borderRadius={22}
                        style={{
                          padding: '22px 24px',
                          justifyContent: 'space-between',
                          gap: 14,
                          transform: transform3d,
                          transformOrigin: 'center bottom',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            paddingBottom: 12,
                            borderBottom: `1px solid ${tokens.surfaceBorder}`,
                          }}
                        >
                          <span
                            style={{
                              padding: '4px 14px',
                              borderRadius: 999,
                              background: tokens.accent,
                              color: tokens.accentInk,
                              fontSize: 26,
                              fontWeight: 900,
                              fontFamily: tokens.monoFamily,
                              lineHeight: 1.15,
                            }}
                          >
                            SUMMARY
                          </span>
                          <VectorIcon name="shield" color={tokens.accent} size={24} />
                        </div>
                        <div
                          style={{
                            flex: 1,
                            minHeight: 0,
                            minWidth: 0,
                            display: 'flex',
                            alignItems: 'center',
                            fontSize: 28,
                            fontWeight: 700,
                            lineHeight: 1.38,
                            color: paperInk,
                            overflowWrap: 'anywhere',
                          }}
                        >
                          {summary}
                        </div>
                      </PaperChamber>
                    );
                  }

                  return (
                    <TitaniumVault
                      key={`drop-card-${idx}`}
                      tokens={tokens}
                      topBeamColor={idx === 0 ? tokens.accent : tokens.info}
                      topBeamGlow={idx === 0 ? tokens.accentGlow : tokens.infoGlow}
                      glowColor={idx === 0 ? tokens.accentSoft : tokens.infoSoft}
                      watermark={`0${idx + 1}`}
                      borderRadius={22}
                      style={{
                        padding: '22px 24px',
                        justifyContent: 'space-between',
                        gap: 14,
                        transform: transform3d,
                        transformOrigin: 'center bottom',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingBottom: 12,
                          borderBottom: `1px solid ${tokens.vaultWellBorder}`,
                        }}
                      >
                        <span
                          style={{
                            padding: '4px 14px',
                            borderRadius: 999,
                            background: tokens.vaultWellBg,
                            border: `1px solid ${tokens.vaultWellBorder}`,
                            color: tokens.accent,
                            fontSize: 26,
                            fontWeight: 900,
                            fontFamily: tokens.monoFamily,
                            lineHeight: 1.15,
                          }}
                        >
                          {`0${idx + 1}`}
                        </span>
                        <span
                          aria-hidden="true"
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: 999,
                            background: tokens.accent,
                            boxShadow: `0 0 10px ${tokens.accentGlow}`,
                          }}
                        />
                      </div>

                      {metricItem ? (
                        <div
                          style={{
                            flex: 1,
                            minHeight: 0,
                            minWidth: 0,
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'center',
                            gap: 12,
                          }}
                        >
                          <div
                            style={{
                              fontSize: 28,
                              fontWeight: 700,
                              lineHeight: 1.28,
                              color: tokens.textSecondary,
                              overflowWrap: 'anywhere',
                            }}
                          >
                            {metricItem.label}
                          </div>
                          <div
                            style={{
                              fontSize: 46,
                              fontWeight: 900,
                              fontFamily: tokens.monoFamily,
                              fontVariantNumeric: 'tabular-nums',
                              lineHeight: 1.12,
                              color: idx === 0 ? tokens.accent : tokens.darkPanelText,
                              overflowWrap: 'anywhere',
                            }}
                          >
                            {metricItem.value}
                          </div>
                        </div>
                      ) : null}
                    </TitaniumVault>
                  );
                })}
              </div>

              {/* 底部 PaperChamber 点阵结论栏 */}
              {!useSummaryAsThirdCard && (
                <PaperChamber
                  tokens={tokens}
                  dots
                  borderColor={tokens.accent}
                  borderRadius={18}
                  style={{
                    padding: '16px 24px',
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 16,
                    flexShrink: 0,
                    transform: `translateY(${((1 - summaryDropP) * 16).toFixed(2)}px)`,
                  }}
                >
                  <div
                    aria-hidden="true"
                    style={{
                      width: 6,
                      alignSelf: 'stretch',
                      borderRadius: 999,
                      background: tokens.accent,
                      flexShrink: 0,
                    }}
                  />
                  <div
                    style={{
                      fontSize: 28,
                      fontWeight: 700,
                      lineHeight: 1.36,
                      color: paperInk,
                      minWidth: 0,
                      flex: 1,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {summary}
                  </div>
                </PaperChamber>
              )}
            </BentoChassis>
          )}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

TabletopDossierShot.displayName = 'TabletopDossierShot';
