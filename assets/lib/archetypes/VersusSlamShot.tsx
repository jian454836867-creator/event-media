import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import type { ArchetypeThemeTokens } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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
): { main: string; soft: string } {
  switch (tone) {
    case 'danger':
      return { main: tokens.danger, soft: tokens.dangerSoft };
    case 'info':
      return { main: tokens.info, soft: tokens.infoSoft };
    case 'accent':
      return { main: tokens.accent, soft: tokens.accentSoft };
    case 'positive':
      return { main: tokens.positive, soft: tokens.positiveSoft };
  }
}

/**
 * 受控叙事母版：双卡对撞对比（VersusSlamShot）
 * 官方并排双卡对比方案（替代禁用的滑杆拉帘）：
 * 左右两张完全独立的编辑部纸卡从画侧加速对冲并在 impactFrame 锁位，
 * 中央 VS 徽章阻尼微弹 10 帧内归零定格，底部可选 verdict 总结药丸。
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
  const slamP = interpolate(frame, [0, safeImpact], [0, 1], CLAMP_IN);
  const since = frame - safeImpact;

  // 撞击后 10 帧内阻尼归零的微回弹（10 帧后严格为 0，绝无持续抖动）
  const bounceDecay = since >= 0 && since < 10 ? Math.max(0, 1 - since / 10) : 0;
  const recoilPx = since >= 0 ? Math.sin(since * 1.9) * 6 * bounceDecay : 0;

  const leftTranslateX = since < 0 ? (1 - slamP) * -220 : -recoilPx;
  const rightTranslateX = since < 0 ? (1 - slamP) * 220 : recoilPx;
  const cardOpacity = interpolate(frame, [0, Math.min(6, safeImpact)], [0, 1], CLAMP_LINEAR);

  // 中央 VS 徽章：在 impactFrame 压出，严格保持 scale <= 1.12（合规 <= 1.15 红线）并在 10 帧内归零
  const badgeOpacity = interpolate(frame, [safeImpact - 1, safeImpact + 3], [0, 1], CLAMP_LINEAR);
  const badgeScale = since < 0 ? 0.88 : 1 + 0.12 * Math.cos(since * 1.6) * bounceDecay;

  const verdictP = interpolate(frame, [safeImpact + 14, safeImpact + 26], [0, 1], CLAMP_OUT);

  const renderCard = (
    spec: VersusSlamSideSpec,
    defaultTone: VersusSlamTone,
    translateX: number,
    sideKey: 'left' | 'right',
  ) => {
    const toneColors = resolveToneColors(spec.tone ?? defaultTone, tokens);
    const pointDelayOffset = sideKey === 'left' ? 0 : 3;

    return (
      <div
        style={{
          minWidth: 0,
          borderRadius: 24,
          background: tokens.paperBg,
          color: tokens.paperInk,
          border: `3px solid ${toneColors.main}`,
          boxShadow: tokens.shadowLg,
          padding: '32px 36px',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
          opacity: cardOpacity,
          transform: `translateX(${translateX.toFixed(2)}px)`,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <span
            style={{
              padding: '6px 18px',
              borderRadius: 999,
              background: toneColors.soft,
              border: `1.5px solid ${toneColors.main}`,
              color: toneColors.main,
              fontSize: 26,
              fontWeight: 800,
              lineHeight: 1.25,
            }}
          >
            {spec.tag}
          </span>
        </div>

        <div
          style={{
            fontSize: 40,
            fontWeight: 900,
            lineHeight: 1.24,
            color: tokens.paperInk,
            letterSpacing: '-0.015em',
          }}
        >
          {spec.title}
        </div>

        <div
          aria-hidden="true"
          style={{
            height: 2,
            background: `color-mix(in srgb, ${tokens.paperInk} 10%, transparent)`,
            flexShrink: 0,
          }}
        />

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}
        >
          {spec.points.map((point, idx) => {
            const pStart = safeImpact + 4 + pointDelayOffset + idx * 4;
            const pointP = interpolate(frame, [pStart, pStart + 10], [0, 1], CLAMP_OUT);
            return (
              <div
                key={`${sideKey}-pt-${idx}`}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 14,
                  opacity: pointP,
                  transform: `translateY(${((1 - pointP) * 12).toFixed(2)}px)`,
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 999,
                    background: toneColors.main,
                    marginTop: 14,
                    flexShrink: 0,
                  }}
                />
                <span
                  style={{
                    fontSize: 28,
                    fontWeight: 700,
                    lineHeight: 1.42,
                    color: tokens.paperInk,
                  }}
                >
                  {point}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <ArchetypeStage {...props} component="VersusSlamShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={80}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 24,
          }}
        >
          <div
            style={{
              width: '100%',
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
              alignItems: 'stretch',
              gap: 24,
            }}
          >
            {renderCard(left, 'danger', leftTranslateX, 'left')}

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                alignSelf: 'center',
                opacity: badgeOpacity,
                transform: `scale(${badgeScale.toFixed(4)})`,
              }}
            >
              <div
                style={{
                  minWidth: 108,
                  height: 108,
                  padding: '0 20px',
                  borderRadius: 999,
                  background: tokens.darkPanelBg,
                  border: `4px solid ${tokens.accent}`,
                  boxShadow: tokens.shadowMd,
                  boxSizing: 'border-box',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <span
                  style={{
                    fontSize: 38,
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

            {renderCard(right, 'positive', rightTranslateX, 'right')}
          </div>

          {verdict && (
            <div
              style={{
                padding: '12px 34px',
                borderRadius: 999,
                background: tokens.darkPanelBg,
                border: `2px solid ${tokens.accent}`,
                boxShadow: tokens.shadowMd,
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                opacity: verdictP,
                transform: `translateY(${((1 - verdictP) * 14).toFixed(2)}px)`,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 999,
                  background: tokens.accent,
                  flexShrink: 0,
                }}
              />
              <span
                style={{
                  fontSize: 28,
                  fontWeight: 800,
                  color: tokens.darkPanelText,
                  lineHeight: 1.3,
                }}
              >
                {verdict}
              </span>
            </div>
          )}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

VersusSlamShot.displayName = 'VersusSlamShot';
