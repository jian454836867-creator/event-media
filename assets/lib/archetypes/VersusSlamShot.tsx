import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import type { ArchetypeThemeTokens } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export type VersusSlamTone = 'danger' | 'info' | 'accent' | 'positive';

export interface VersusSlamSideSpec {
  /** 顶部身份/阵营标签 */
  readonly tag: string;
  /** 本侧核心标题 */
  readonly title: string;
  /** 本侧 2–3 条核心论点（字号 >= 26px） */
  readonly points: readonly string[];
  /** 语义色调（默认左侧 danger、右侧 positive） */
  readonly tone?: VersusSlamTone;
}

export interface VersusSlamShotProps extends BaseArchetypeProps {
  /** 左侧独立对比卡片 */
  readonly left: VersusSlamSideSpec;
  /** 右侧独立对比卡片 */
  readonly right: VersusSlamSideSpec;
  /** 中央对阵徽章文字（默认 "VS"） */
  readonly vsLabel?: string;
  /** 左右双卡撞击锁位帧（默认 14） */
  readonly impactFrame?: number;
  /** 底部结论药丸（可选） */
  readonly verdict?: string;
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

function resolveToneColors(
  tone: VersusSlamTone,
  tokens: ArchetypeThemeTokens,
): { main: string; soft: string; glow: string } {
  switch (tone) {
    case 'danger':
      return { main: tokens.danger, soft: tokens.dangerSoft, glow: tokens.dangerGlow };
    case 'info':
      return { main: tokens.info, soft: tokens.infoSoft, glow: tokens.infoGlow };
    case 'accent':
      return { main: tokens.accent, soft: tokens.accentSoft, glow: tokens.accentGlow };
    case 'positive':
      return { main: tokens.positive, soft: tokens.positiveSoft, glow: tokens.positiveGlow };
  }
}

/**
 * 受控叙事母版：Optical Bento 3.0 左黑钛警示负向舱 × 右光学纸正向实测舱 + 中央精密金属 VS 徽章 + 底部结论横舱（VersusSlamShot）
 */
export const VersusSlamShot: React.FC<VersusSlamShotProps> = (props) => {
  const {
    shotId,
    theme,
    left,
    right,
    vsLabel = 'VS',
    impactFrame = 14,
    verdict,
  } = props;

  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const safeImpact = Math.max(6, impactFrame);
  const rushStart = Math.max(0, safeImpact - 12);
  const slamP = interpolate(frame, [rushStart, safeImpact], [0, 1], CLAMP_IN);
  const since = frame - safeImpact;

  const bounceDecay = since >= 0 && since < 10 ? Math.max(0, 1 - since / 10) : 0;
  const postOffset = since >= 0 ? Math.cos(since * 1.15) * 18 * bounceDecay : 0;

  const leftTranslateX = since < 0 ? -360 + slamP * 378 : postOffset;
  const rightTranslateX = since < 0 ? 360 - slamP * 378 : -postOffset;
  const cardOpacity = interpolate(frame, [rushStart, Math.min(rushStart + 4, safeImpact)], [0, 1], CLAMP_LINEAR);

  // 严格限制文本祖先 scale <= 1.09（合规 <= 1.12 红线）且下限 >= 0.96
  const badgeOpacity = interpolate(frame, [safeImpact - 1, safeImpact + 2], [0, 1], CLAMP_LINEAR);
  const badgeScale = since < 0 ? 0.96 : 1 + 0.09 * Math.cos(since * 1.5) * bounceDecay;
  const shockP = interpolate(frame, [safeImpact, safeImpact + 12], [0, 1], CLAMP_OUT);
  const shockOpacity = since >= 0 && since <= 12 ? (1 - shockP) * 0.85 : 0;
  const shockScale = 0.6 + shockP * 1.35;

  const verdictP = interpolate(frame, [safeImpact + 14, safeImpact + 26], [0, 1], CLAMP_OUT);

  const leftTone = resolveToneColors(left.tone ?? 'danger', tokens);
  const rightTone = resolveToneColors(right.tone ?? 'positive', tokens);
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;

  const leftTitleSize = left.title.length > 18 ? 31 : 36;
  const rightTitleSize = right.title.length > 18 ? 31 : 36;
  const densePoints = Math.max(left.points.length, right.points.length) >= 3 || Boolean(verdict);

  return (
    <ArchetypeStage {...props} component="VersusSlamShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          style={{
            width: '90%',
            maxWidth: 1420,
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
          }}
        >
          {/* 主对冲竞技场 */}
          <div
            style={{
              position: 'relative',
              minHeight: 0,
              minWidth: 0,
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
              alignItems: 'stretch',
              gap: 14,
            }}
          >
            {/* 左舱：TitaniumVault 警示负向舱 */}
            <TitaniumVault
              tokens={tokens}
              topBeamColor={leftTone.main}
              topBeamGlow={leftTone.glow}
              glowColor={leftTone.soft}
              borderColor={leftTone.main}
              watermark="A"
              style={{
                padding: densePoints ? '22px 48px 22px 26px' : '26px 52px 26px 30px',
                justifyContent: 'flex-start',
                gap: densePoints ? 14 : 16,
                opacity: cardOpacity,
                transform: `translateX(${leftTranslateX.toFixed(2)}px)`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <BentoPill
                  tokens={tokens}
                  icon="cross"
                  text={left.tag}
                  bg={leftTone.soft}
                  fg={leftTone.main}
                  borderColor={leftTone.main}
                  style={{ whiteSpace: 'normal', flexShrink: 1 }}
                />
              </div>

              <div
                style={{
                  fontSize: leftTitleSize,
                  fontWeight: 900,
                  lineHeight: 1.24,
                  color: tokens.darkPanelText,
                  wordBreak: 'break-word',
                }}
              >
                {left.title}
              </div>

              <div
                style={{
                  minHeight: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  gap: 12,
                }}
              >
                {left.points.map((point, idx) => {
                  const pStart = safeImpact + 4 + idx * 4;
                  const pointP = interpolate(frame, [pStart, pStart + 10], [0, 1], CLAMP_OUT);
                  return (
                    <div
                      key={`left-pt-${idx}`}
                      style={{
                        padding: densePoints ? '9px 14px' : '12px 16px',
                        borderRadius: 13,
                        background: tokens.vaultWellBg,
                        border: `1px solid ${tokens.vaultWellBorder}`,
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 12,
                        opacity: pointP,
                        transform: `translateY(${((1 - pointP) * 10).toFixed(2)}px)`,
                        minWidth: 0,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 999,
                          background: leftTone.main,
                          boxShadow: `0 0 10px ${leftTone.glow}`,
                          marginTop: 12,
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          fontSize: 27,
                          fontWeight: 700,
                          lineHeight: 1.34,
                          color: tokens.textSecondary,
                          minWidth: 0,
                          wordBreak: 'break-word',
                        }}
                      >
                        {point}
                      </span>
                    </div>
                  );
                })}
              </div>
            </TitaniumVault>

            {/* 右舱：PaperChamber 正向实测舱 */}
            <PaperChamber
              tokens={tokens}
              dots
              borderColor={rightTone.main}
              style={{
                padding: densePoints ? '22px 26px 22px 48px' : '26px 30px 26px 52px',
                justifyContent: 'flex-start',
                gap: densePoints ? 14 : 16,
                opacity: cardOpacity,
                transform: `translateX(${rightTranslateX.toFixed(2)}px)`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <BentoPill
                  tokens={tokens}
                  icon="check"
                  text={right.tag}
                  bg={rightTone.soft}
                  fg={rightTone.main}
                  borderColor={rightTone.main}
                  style={{ whiteSpace: 'normal', flexShrink: 1 }}
                />
              </div>

              <div
                style={{
                  fontSize: rightTitleSize,
                  fontWeight: 900,
                  lineHeight: 1.24,
                  color: paperInk,
                  wordBreak: 'break-word',
                }}
              >
                {right.title}
              </div>

              <div
                style={{
                  minHeight: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  gap: 12,
                }}
              >
                {right.points.map((point, idx) => {
                  const pStart = safeImpact + 7 + idx * 4;
                  const pointP = interpolate(frame, [pStart, pStart + 10], [0, 1], CLAMP_OUT);
                  return (
                    <div
                      key={`right-pt-${idx}`}
                      style={{
                        padding: densePoints ? '9px 14px' : '12px 16px',
                        borderRadius: 13,
                        background: tokens.recessedWellBg,
                        boxShadow: tokens.recessedWellShadow,
                        border: `1px solid ${tokens.surfaceBorder}`,
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 12,
                        opacity: pointP,
                        transform: `translateY(${((1 - pointP) * 10).toFixed(2)}px)`,
                        minWidth: 0,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 999,
                          background: rightTone.main,
                          marginTop: 12,
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          fontSize: 27,
                          fontWeight: 700,
                          lineHeight: 1.34,
                          color: paperInk,
                          minWidth: 0,
                          wordBreak: 'break-word',
                        }}
                      >
                        {point}
                      </span>
                    </div>
                  );
                })}
              </div>
            </PaperChamber>

            {/* 中央精密金属 VS 徽章 */}
            <div
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                transform: 'translate(-50%, -50%)',
                zIndex: 5,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'none',
              }}
            >
              {shockOpacity > 0.01 && (
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    width: 112,
                    height: 112,
                    borderRadius: 999,
                    border: `4px solid ${tokens.accent}`,
                    opacity: shockOpacity,
                    transform: `scale(${shockScale.toFixed(4)})`,
                  }}
                />
              )}
              <div
                style={{
                  position: 'relative',
                  minWidth: 88,
                  height: 88,
                  padding: '0 16px',
                  borderRadius: 999,
                  background: tokens.vaultGradient,
                  border: `3.5px solid ${tokens.accent}`,
                  boxShadow: `${tokens.vaultShadow}, 0 0 24px ${tokens.accentGlow}`,
                  boxSizing: 'border-box',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: badgeOpacity,
                  transform: `scale(${badgeScale.toFixed(4)})`,
                }}
              >
                <span
                  style={{
                    fontSize: 34,
                    fontWeight: 900,
                    fontStyle: 'italic',
                    fontFamily: tokens.latinFamily,
                    color: tokens.accent,
                    letterSpacing: '-0.02em',
                    lineHeight: 1,
                  }}
                >
                  {vsLabel}
                </span>
              </div>
            </div>
          </div>

          {/* 底部结论横舱 */}
          {verdict && (
            <TitaniumVault
              tokens={tokens}
              glowColor={tokens.accentSoft}
              borderColor={tokens.accent}
              borderRadius={18}
              style={{
                flexShrink: 0,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 12,
                padding: '12px 26px',
                opacity: verdictP,
                transform: `translateY(${((1 - verdictP) * 12).toFixed(2)}px)`,
              }}
            >
              <VectorIcon name="bolt" color={tokens.accent} size={25} />
              <span
                style={{
                  fontSize: 27,
                  fontWeight: 800,
                  color: tokens.darkPanelText,
                  lineHeight: 1.3,
                  wordBreak: 'break-word',
                }}
              >
                {verdict}
              </span>
            </TitaniumVault>
          )}
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

VersusSlamShot.displayName = 'VersusSlamShot';
