import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import type { ArchetypeThemeTokens } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export type ImpactSlamTone = 'danger' | 'accent' | 'info';

export interface ImpactSlamHitSpec {
  /** 冲击卡片左侧短标签（建议 <= 8 字） */
  readonly tag: string;
  /** 冲击卡片主陈述（建议 <= 20 字） */
  readonly headline: string;
  /** 冲击卡片右侧核心数值（建议 <= 12 字符） */
  readonly amount: string;
  /** 本条卡片砸入锁位的精确帧号 */
  readonly slamFrame: number;
  /** 语义色调（默认 accent） */
  readonly tone?: ImpactSlamTone;
}

export interface ImpactSlamShotProps extends BaseArchetypeProps {
  /** 2–3 条连击冲击卡片 */
  readonly hits: readonly ImpactSlamHitSpec[];
  /** 右上角连击计数徽章前缀（默认 "×"） */
  readonly counterPrefix?: string;
  /** 底部收束总结栏（可选） */
  readonly summary?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const CLAMP_IN = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.in(Easing.cubic),
} as const;

const CLAMP_LINEAR = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
} as const;

function resolveHitTone(
  tone: ImpactSlamTone,
  tokens: ArchetypeThemeTokens,
): { main: string; soft: string; glow: string; ink: string } {
  switch (tone) {
    case 'danger':
      return {
        main: tokens.danger,
        soft: tokens.dangerSoft,
        glow: tokens.dangerGlow,
        ink: tokens.textPrimary,
      };
    case 'info':
      return {
        main: tokens.info,
        soft: tokens.infoSoft,
        glow: tokens.infoGlow,
        ink: tokens.textPrimary,
      };
    case 'accent':
    default:
      return {
        main: tokens.accent,
        soft: tokens.accentSoft,
        glow: tokens.accentGlow,
        ink: tokens.accentInk,
      };
  }
}

const BURST_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315] as const;

/**
 * 受控叙事母版：连击重砸冲击叠层（ImpactSlamShot · Optical Bento 3.0）
 * 左侧错位阶梯罚单（最终重锤项采用 TitaniumVault 高光锁定，前序项采用 PaperChamber）
 * × 右侧 TitaniumVault 巨型累计计数金库（×3）
 */
export const ImpactSlamShot: React.FC<ImpactSlamShotProps> = (props) => {
  const {
    shotId,
    theme,
    hits,
    counterPrefix = '×',
    summary,
  } = props;

  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const visibleHits = hits.slice(0, 3);
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;

  let landedCount = 0;
  let latestSlamFrame = -999;
  let lastConfiguredSlam = 12;

  for (const hit of visibleHits) {
    if (hit.slamFrame > lastConfiguredSlam) {
      lastConfiguredSlam = hit.slamFrame;
    }
    if (frame >= hit.slamFrame) {
      landedCount += 1;
      if (hit.slamFrame >= latestSlamFrame) {
        latestSlamFrame = hit.slamFrame;
      }
    }
  }

  const counterSince = frame - latestSlamFrame;
  const counterDecay =
    landedCount > 0 && counterSince >= 0 && counterSince < 6
      ? Math.max(0, 1 - counterSince / 6)
      : 0;
  const counterScale = 1 + 0.08 * counterDecay;

  const summaryP = interpolate(
    frame,
    [lastConfiguredSlam + 10, lastConfiguredSlam + 20],
    [0, 1],
    CLAMP_OUT,
  );

  const activeTone =
    landedCount > 0
      ? resolveHitTone(
          visibleHits[Math.min(landedCount - 1, visibleHits.length - 1)]?.tone ?? 'accent',
          tokens,
        )
      : resolveHitTone('accent', tokens);

  return (
    <ArchetypeStage {...props} component="ImpactSlamShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
        <BentoChassis
          tokens={tokens}
          padding={12}
          gap={14}
          style={{
            width: '90%',
            maxWidth: 1400,
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
          }}
        >
          {/* 主分舱区：左阶梯罚单列 × 右巨型累计计数金库 */}
          <div
            style={{
              minHeight: 0,
              minWidth: 0,
              display: 'flex',
              alignItems: 'stretch',
              gap: 14,
            }}
          >
            {/* 左列：错位阶梯罚单（前序 PaperChamber + 终锤 TitaniumVault） */}
            <div
              style={{
                flex: '1 1 68%',
                minWidth: 0,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 12,
              }}
            >
              {visibleHits.map((hit, idx) => {
                const isCulmination = idx === visibleHits.length - 1;
                const toneColors = resolveHitTone(hit.tone ?? 'accent', tokens);
                const slam = hit.slamFrame;
                const since = frame - slam;

                const snapLead = Math.max(0, slam - 3);
                const approachP = interpolate(frame, [snapLead, slam], [0, 1], CLAMP_IN);

                const shakeDecay = since >= 0 && since < 6 ? Math.max(0, 1 - since / 6) : 0;
                const shakeX =
                  since >= 0 && since < 6 ? Math.sin(since * 2.9 + idx) * 6 * shakeDecay : 0;
                const shakeY =
                  since >= 0 && since < 6 ? Math.cos(since * 3.5 + idx) * 4 * shakeDecay : 0;

                const translateY = since < 0 ? (1 - approachP) * -24 : shakeY;
                const translateX = since < 0 ? 0 : shakeX;
                const cardScale =
                  since < 0
                    ? interpolate(approachP, [0, 1], [1.06, 1], CLAMP_LINEAR)
                    : 1 + 0.035 * shakeDecay;
                const cardOpacity =
                  frame < snapLead
                    ? 0
                    : interpolate(frame, [snapLead, slam], [0.25, 1], CLAMP_LINEAR);

                const showBurst = since >= 0 && since <= 4;
                const burstRadius = 24 + since * 13;
                const burstOpacity =
                  since === 0 ? 1 : interpolate(since, [1, 4], [0.55, 0], CLAMP_LINEAR);

                const stepIndent = idx * 14;
                const sharedStyle: React.CSSProperties = {
                  marginLeft: stepIndent,
                  padding: '16px 22px',
                  justifyContent: 'center',
                  gap: 8,
                  opacity: cardOpacity,
                  transform: `translate3d(${translateX.toFixed(2)}px, ${translateY.toFixed(2)}px, 0) scale(${cardScale.toFixed(4)})`,
                  transformOrigin: 'center center',
                };

                const innerContent = (
                  <>
                    {/* 罚单顶行：标签胶囊 + 右侧核心数值与冲击爆闪 */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 14,
                        minWidth: 0,
                      }}
                    >
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: '4px 16px',
                          borderRadius: 999,
                          background: isCulmination ? toneColors.main : toneColors.soft,
                          color: isCulmination ? toneColors.ink : toneColors.main,
                          fontSize: 26,
                          fontWeight: 900,
                          lineHeight: 1.15,
                          fontFamily: tokens.monoFamily,
                          minWidth: 0,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {hit.tag}
                      </span>

                      <div
                        style={{
                          position: 'relative',
                          flexShrink: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'flex-end',
                        }}
                      >
                        {showBurst && (
                          <svg
                            aria-hidden="true"
                            viewBox="-90 -90 180 180"
                            width="150"
                            height="150"
                            style={{
                              position: 'absolute',
                              left: '50%',
                              top: '50%',
                              transform: 'translate(-50%, -50%)',
                              pointerEvents: 'none',
                              overflow: 'visible',
                              opacity: burstOpacity,
                            }}
                          >
                            <circle
                              cx="0"
                              cy="0"
                              r={burstRadius}
                              fill="none"
                              stroke={toneColors.main}
                              strokeWidth={since === 0 ? 5 : 2.5}
                            />
                            {BURST_ANGLES.map((deg) => {
                              const rad = (deg * Math.PI) / 180;
                              const r1 = burstRadius + 4;
                              const r2 = burstRadius + (since === 0 ? 20 : 11);
                              return (
                                <line
                                  key={`ray-${deg}`}
                                  x1={Math.cos(rad) * r1}
                                  y1={Math.sin(rad) * r1}
                                  x2={Math.cos(rad) * r2}
                                  y2={Math.sin(rad) * r2}
                                  stroke={toneColors.main}
                                  strokeWidth={since === 0 ? 4 : 2}
                                  strokeLinecap="round"
                                />
                              );
                            })}
                          </svg>
                        )}

                        <div
                          style={{
                            fontSize: 38,
                            fontWeight: 900,
                            lineHeight: 1.1,
                            color: toneColors.main,
                            fontFamily: tokens.latinFamily,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {hit.amount}
                        </div>
                      </div>
                    </div>

                    {/* 罚单主陈述行 */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        minWidth: 0,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 6,
                          height: 26,
                          borderRadius: 999,
                          background: toneColors.main,
                          flexShrink: 0,
                        }}
                      />
                      <div
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: 29,
                          fontWeight: 800,
                          lineHeight: 1.24,
                          color: isCulmination ? tokens.darkPanelText : paperInk,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {hit.headline}
                      </div>
                    </div>
                  </>
                );

                if (isCulmination) {
                  return (
                    <TitaniumVault
                      key={`hit-${idx}-${hit.tag}`}
                      tokens={tokens}
                      topBeamColor={toneColors.main}
                      topBeamGlow={toneColors.glow}
                      glowColor={toneColors.soft}
                      borderColor={toneColors.main}
                      borderRadius={20}
                      style={sharedStyle}
                    >
                      {innerContent}
                    </TitaniumVault>
                  );
                }

                return (
                  <PaperChamber
                    key={`hit-${idx}-${hit.tag}`}
                    tokens={tokens}
                    dots
                    borderColor={
                      since >= 0 && since <= 2 ? toneColors.main : tokens.surfaceBorder
                    }
                    borderRadius={20}
                    style={sharedStyle}
                  >
                    {innerContent}
                  </PaperChamber>
                );
              })}
            </div>

            {/* 右列：TitaniumVault 巨型累计计数金库（×3） */}
            <TitaniumVault
              tokens={tokens}
              topBeamColor={activeTone.main}
              topBeamGlow={activeTone.glow}
              glowColor={activeTone.soft}
              borderColor={`color-mix(in srgb, ${activeTone.main} 50%, ${tokens.vaultBorder})`}
              watermark={`${counterPrefix}${landedCount}`}
              borderRadius={22}
              style={{
                flex: '0 0 30%',
                padding: '24px 26px',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 20,
                textAlign: 'center',
              }}
            >
              <div
                aria-hidden="true"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '6px 14px',
                  borderRadius: 999,
                  background: tokens.vaultWellBg,
                  border: `1px solid ${tokens.vaultWellBorder}`,
                  color: tokens.darkPanelMuted,
                  fontFamily: tokens.monoFamily,
                  fontSize: 18,
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                }}
              >
                <VectorIcon name="bolt" color={activeTone.main} size={18} />
                CUMULATIVE HITS
              </div>

              <div
                style={{
                  fontSize: 96,
                  fontWeight: 900,
                  lineHeight: 1.05,
                  fontFamily: tokens.latinFamily,
                  fontVariantNumeric: 'tabular-nums',
                  color: landedCount > 0 ? activeTone.main : tokens.darkPanelMuted,
                  opacity: landedCount > 0 ? 1 : 0.45,
                  transform: `scale(${counterScale.toFixed(4)})`,
                  transformOrigin: 'center center',
                }}
              >
                {counterPrefix}
                {landedCount}
              </div>

              {/* 阶梯进度格与读数 */}
              <div
                style={{
                  width: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', gap: 8, width: '100%' }}>
                  {visibleHits.map((hit, idx) => {
                    const lit = idx < landedCount;
                    const hitTone = resolveHitTone(hit.tone ?? 'accent', tokens);
                    return (
                      <span
                        key={`seg-${idx}`}
                        aria-hidden="true"
                        style={{
                          flex: 1,
                          height: 8,
                          borderRadius: 999,
                          background: lit ? hitTone.main : tokens.vaultWellBg,
                          boxShadow: lit ? `0 0 12px ${hitTone.glow}` : undefined,
                        }}
                      />
                    );
                  })}
                </div>
                <div
                  style={{
                    fontSize: 26,
                    fontWeight: 800,
                    fontFamily: tokens.monoFamily,
                    color: tokens.textSecondary,
                    lineHeight: 1.15,
                  }}
                >
                  {`${landedCount} / ${visibleHits.length}`}
                </div>
              </div>
            </TitaniumVault>
          </div>

          {/* 底部收束定论栏 */}
          {summary && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 12,
                padding: '12px 28px',
                borderRadius: 16,
                background: tokens.accent,
                color: tokens.accentInk,
                boxShadow: `0 0 22px ${tokens.accentSoft}`,
                opacity: summaryP,
                transform: `translateY(${((1 - summaryP) * 12).toFixed(2)}px)`,
                flexShrink: 0,
                minWidth: 0,
              }}
            >
              <VectorIcon name="alert" color={tokens.accentInk} size={25} />
              <div
                style={{
                  fontSize: 28,
                  fontWeight: 900,
                  lineHeight: 1.28,
                  color: tokens.accentInk,
                  textAlign: 'center',
                  minWidth: 0,
                  overflowWrap: 'anywhere',
                }}
              >
                {summary}
              </div>
            </div>
          )}
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

ImpactSlamShot.displayName = 'ImpactSlamShot';
