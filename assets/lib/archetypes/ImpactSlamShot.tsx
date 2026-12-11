import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import type { ArchetypeThemeTokens } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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
): { main: string; soft: string; ink: string } {
  switch (tone) {
    case 'danger':
      return { main: tokens.danger, soft: tokens.dangerSoft, ink: tokens.textPrimary };
    case 'info':
      return { main: tokens.info, soft: tokens.infoSoft, ink: tokens.textPrimary };
    case 'accent':
    default:
      return { main: tokens.accent, soft: tokens.accentSoft, ink: tokens.accentInk };
  }
}

const BURST_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315] as const;

/**
 * 受控叙事母版：连击重砸冲击叠层（ImpactSlamShot）
 * 融合 ScoreSlam、HitCounter、ImpactBurstKit 与 KanadaPerspectiveSnap：
 * - 每条卡片在 slamFrame 干脆砸入锁位，触发 1 帧锐利圆环爆闪（SVG）与 6 帧阻尼微震（6 帧后严格归零无抖动）
 * - 右上角连击计数徽章同步从 ×1 → ×2 → ×3 递增，所有文本容器缩放严格 <= 1.10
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
  const isLightCard = tokens.preferLightSurface;
  const cardBg = tokens.surfaceBg;
  const ink = isLightCard ? tokens.paperInk : tokens.textPrimary;
  const muted = isLightCard ? tokens.paperInkMuted : tokens.textMuted;

  // 统计已砸落条数与最近一次冲击帧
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

  // 右上角连击徽章阻尼微弹（6 帧内归零，缩放严格 <= 1.08）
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

  const badgeTone =
    landedCount > 0
      ? resolveHitTone(
          visibleHits[Math.min(landedCount - 1, visibleHits.length - 1)]?.tone ?? 'accent',
          tokens,
        )
      : { main: tokens.surfaceBorder, soft: tokens.surfaceAltBg, ink: muted };

  return (
    <ArchetypeStage {...props} component="ImpactSlamShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={96}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 20,
          }}
        >
          {/* 顶栏：右侧连击计数徽章（×1 → ×2 → ×3） */}
          <div
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
            }}
          >
            <div
              style={{
                fontSize: 26,
                fontWeight: 800,
                letterSpacing: '0.08em',
                color: tokens.textSecondary,
                fontFamily: tokens.monoFamily,
              }}
            >
              IMPACT STACK · {landedCount}/{visibleHits.length}
            </div>

            <div
              style={{
                position: 'relative',
                padding: '10px 28px',
                borderRadius: 999,
                background: landedCount > 0 ? badgeTone.main : tokens.surfaceAltBg,
                color: landedCount > 0 ? badgeTone.ink : muted,
                border: `2px solid ${landedCount > 0 ? badgeTone.main : tokens.surfaceBorder}`,
                boxShadow: tokens.shadowMd,
                fontSize: 34,
                fontWeight: 900,
                lineHeight: 1.1,
                fontFamily: tokens.latinFamily,
                fontVariantNumeric: 'tabular-nums',
                opacity: landedCount > 0 ? 1 : 0.45,
                transform: `scale(${counterScale.toFixed(4)})`,
                transformOrigin: 'right center',
              }}
            >
              {counterPrefix}
              {landedCount}
            </div>
          </div>

          {/* 连击冲击卡片叠层 */}
          <div
            style={{
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: 18,
            }}
          >
            {visibleHits.map((hit, idx) => {
              const toneColors = resolveHitTone(hit.tone ?? 'accent', tokens);
              const slam = hit.slamFrame;
              const since = frame - slam;

              // 3 帧极速砸入锁位（KanadaPerspectiveSnap 风格，但严格保持 scale <= 1.08）
              const snapLead = Math.max(0, slam - 3);
              const approachP = interpolate(frame, [snapLead, slam], [0, 1], CLAMP_IN);

              // 6 帧阻尼微震，第 6 帧起严格为 0，绝无持续抖动
              const shakeDecay = since >= 0 && since < 6 ? Math.max(0, 1 - since / 6) : 0;
              const shakeX =
                since >= 0 && since < 6 ? Math.sin(since * 2.9 + idx) * 7 * shakeDecay : 0;
              const shakeY =
                since >= 0 && since < 6 ? Math.cos(since * 3.5 + idx) * 4 * shakeDecay : 0;

              const translateY = since < 0 ? (1 - approachP) * -28 : shakeY;
              const translateX = since < 0 ? 0 : shakeX;
              const cardScale =
                since < 0
                  ? interpolate(approachP, [0, 1], [1.08, 1], CLAMP_LINEAR)
                  : 1 + 0.04 * shakeDecay;
              const cardOpacity =
                frame < snapLead
                  ? 0
                  : interpolate(frame, [snapLead, slam], [0.25, 1], CLAMP_LINEAR);

              // 1 帧锐利冲击环爆闪（since === 0 最亮，4 帧内干净消散）
              const showBurst = since >= 0 && since <= 4;
              const burstRadius = 26 + since * 14;
              const burstOpacity =
                since === 0 ? 1 : interpolate(since, [1, 4], [0.55, 0], CLAMP_LINEAR);

              return (
                <div
                  key={`hit-${idx}-${hit.tag}`}
                  style={{
                    position: 'relative',
                    width: '100%',
                    borderRadius: 22,
                    background: cardBg,
                    border: `2px solid ${
                      since >= 0 && since <= 2 ? toneColors.main : tokens.surfaceBorder
                    }`,
                    boxShadow: tokens.shadowLg,
                    padding: '24px 34px',
                    boxSizing: 'border-box',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 24,
                    opacity: cardOpacity,
                    transform: `translate3d(${translateX.toFixed(2)}px, ${translateY.toFixed(2)}px, 0) scale(${cardScale.toFixed(4)})`,
                    transformOrigin: 'center center',
                  }}
                >
                  {/* 左侧色调竖条 */}
                  <div
                    style={{
                      width: 10,
                      alignSelf: 'stretch',
                      minHeight: 54,
                      borderRadius: 999,
                      background: toneColors.main,
                      flexShrink: 0,
                    }}
                  />

                  {/* 标签胶囊 */}
                  <div
                    style={{
                      padding: '8px 20px',
                      borderRadius: 999,
                      background: toneColors.soft,
                      color: toneColors.main,
                      fontSize: 26,
                      fontWeight: 900,
                      lineHeight: 1.2,
                      fontFamily: tokens.monoFamily,
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    {hit.tag}
                  </div>

                  {/* 主陈述 */}
                  <div
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 34,
                      fontWeight: 800,
                      lineHeight: 1.28,
                      color: ink,
                    }}
                  >
                    {hit.headline}
                  </div>

                  {/* 右侧核心数值 + 1 帧锐利冲击环 SVG */}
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
                        width="180"
                        height="180"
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
                          const r2 = burstRadius + (since === 0 ? 22 : 12);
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
                        fontSize: 48,
                        fontWeight: 900,
                        lineHeight: 1.08,
                        color: toneColors.main,
                        fontFamily: tokens.latinFamily,
                        fontVariantNumeric: 'tabular-nums',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {hit.amount}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 底部收束总结栏 */}
          {summary && (
            <div
              style={{
                alignSelf: 'center',
                padding: '12px 34px',
                borderRadius: 999,
                background: tokens.accent,
                color: tokens.accentInk,
                fontSize: 28,
                fontWeight: 900,
                lineHeight: 1.3,
                boxShadow: tokens.shadowSm,
                opacity: summaryP,
                transform: `translateY(${((1 - summaryP) * 14).toFixed(2)}px)`,
                textAlign: 'center',
              }}
            >
              {summary}
            </div>
          )}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

ImpactSlamShot.displayName = 'ImpactSlamShot';
