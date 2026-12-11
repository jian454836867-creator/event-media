import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export type PullBackRevealVariant = 'reveal' | 'isolate';

export interface PullBackContextItem {
  /** 周边背景项标签（建议 <= 12 字） */
  readonly label: string;
  /** 周边背景项数值/结论（建议 <= 14 字符） */
  readonly value: string;
}

export interface PullBackRevealShotProps extends BaseArchetypeProps {
  /** 叙事变体：reveal（先紧盯焦点再拉远露全貌）| isolate（全貌先现再压暗周边锁定焦点） */
  readonly variant?: PullBackRevealVariant;
  /** 中央焦点主数字或核心指标（建议 <= 12 字符） */
  readonly focusMetric: string;
  /** 中央焦点说明文字（建议 <= 22 字） */
  readonly focusLabel: string;
  /** 3–4 条周边背景对照卡 */
  readonly contextItems: readonly PullBackContextItem[];
  /** 拉远揭示 / 周边压暗隔离的触发帧（默认 28） */
  readonly revealFrame?: number;
  /** 底部结论药丸（可选） */
  readonly verdict?: string;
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

const CLAMP_LINEAR = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
} as const;

/**
 * 受控叙事母版：拉远全景揭示 / 周边压暗隔离（PullBackRevealShot）
 * 融合 PullBackIsolation 与 CraneRiseReveal：
 * - reveal：先紧盯中央焦点指标卡，至 revealFrame 平滑拉远升镜，展露下方 3–4 条全景对照卡与底部结论药丸
 * - isolate：全景对照与焦点同屏起手，至 revealFrame 周边项退隐压暗，中央焦点卡保持锐利并锁定高亮框
 */
export const PullBackRevealShot: React.FC<PullBackRevealShotProps> = (props) => {
  const {
    shotId,
    theme,
    variant = 'reveal',
    focusMetric,
    focusLabel,
    contextItems,
    revealFrame = 28,
    verdict,
  } = props;

  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const safeReveal = Math.max(12, revealFrame);
  const entryP = interpolate(frame, [0, 10], [0, 1], CLAMP_OUT);
  const phaseP = interpolate(frame, [safeReveal, safeReveal + 18], [0, 1], CLAMP_IN_OUT);
  const verdictP = interpolate(frame, [safeReveal + 14, safeReveal + 24], [0, 1], CLAMP_OUT);

  const isLightCard = tokens.preferLightSurface;
  const cardBg = tokens.surfaceBg;
  const cardAltBg = tokens.surfaceAltBg;
  const ink = isLightCard ? tokens.paperInk : tokens.textPrimary;
  const muted = isLightCard ? tokens.paperInkMuted : tokens.textMuted;

  const visibleItems = contextItems.slice(0, 4);
  const colCount = Math.max(1, visibleItems.length);

  // reveal 模式：焦点卡初始略居中并较大字号，拉远后自然归位；所有容器缩放严格 <= 1.08
  const heroTranslateY =
    variant === 'reveal'
      ? (1 - phaseP) * 118 + (1 - entryP) * 18
      : (1 - entryP) * 16;

  const heroScale =
    variant === 'reveal'
      ? interpolate(phaseP, [0, 1], [1.06, 1], CLAMP_LINEAR)
      : interpolate(phaseP, [0, 1], [1, 1.04], CLAMP_LINEAR);

  const heroMetricSize =
    variant === 'reveal'
      ? Math.round(interpolate(phaseP, [0, 1], [112, 88], CLAMP_LINEAR))
      : 92;

  const heroLabelSize =
    variant === 'reveal'
      ? Math.round(interpolate(phaseP, [0, 1], [34, 28], CLAMP_LINEAR))
      : 30;

  const heroPadY =
    variant === 'reveal'
      ? Math.round(interpolate(phaseP, [0, 1], [38, 26], CLAMP_LINEAR))
      : 28;

  const heroAccentStrength =
    variant === 'isolate' ? phaseP : 1 - phaseP * 0.65;

  const bracketOpacity =
    variant === 'isolate'
      ? interpolate(phaseP, [0.15, 0.9], [0, 1], CLAMP_LINEAR)
      : interpolate(phaseP, [0, 0.85], [0.95, 0.28], CLAMP_LINEAR);

  const verdictOpacity =
    variant === 'isolate'
      ? interpolate(frame, [safeReveal + 8, safeReveal + 18], [0.45, 1], CLAMP_OUT) * entryP
      : verdictP;

  const verdictTranslateY =
    variant === 'isolate' ? (1 - entryP) * 12 : (1 - verdictP) * 16;

  return (
    <ArchetypeStage {...props} component="PullBackRevealShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={96}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 22,
          }}
        >
          {/* 中央焦点主卡 */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              maxWidth: 1080,
              borderRadius: 24,
              background: cardBg,
              border: `3px solid ${
                heroAccentStrength > 0.45 ? tokens.accent : tokens.surfaceBorder
              }`,
              boxShadow: tokens.shadowLg,
              padding: `${heroPadY}px 52px`,
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              opacity: entryP,
              transform: `translateY(${heroTranslateY.toFixed(2)}px) scale(${heroScale.toFixed(4)})`,
              transformOrigin: 'center center',
            }}
          >
            {/* 四角取景锁定框（SVG，永不裁切） */}
            <svg
              aria-hidden="true"
              viewBox="0 0 1080 220"
              preserveAspectRatio="none"
              style={{
                position: 'absolute',
                inset: -10,
                width: 'calc(100% + 20px)',
                height: 'calc(100% + 20px)',
                pointerEvents: 'none',
                overflow: 'visible',
                opacity: bracketOpacity,
              }}
            >
              <g
                fill="none"
                stroke={tokens.accent}
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M 4 32 L 4 4 L 32 4" />
                <path d="M 1048 4 L 1076 4 L 1076 32" />
                <path d="M 4 188 L 4 216 L 32 216" />
                <path d="M 1048 216 L 1076 216 L 1076 188" />
              </g>
            </svg>

            <div
              style={{
                fontSize: heroMetricSize,
                fontWeight: 900,
                lineHeight: 1.06,
                letterSpacing: '-0.025em',
                color: ink,
                fontFamily: tokens.latinFamily,
                fontVariantNumeric: 'tabular-nums',
                textAlign: 'center',
              }}
            >
              {focusMetric}
            </div>
            <div
              style={{
                fontSize: heroLabelSize,
                fontWeight: 800,
                lineHeight: 1.3,
                color: muted,
                textAlign: 'center',
              }}
            >
              {focusLabel}
            </div>
          </div>

          {/* 周边全景对照卡阵 */}
          <div
            style={{
              width: '100%',
              display: 'grid',
              gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
              gap: 20,
              alignItems: 'stretch',
            }}
          >
            {visibleItems.map((item, idx) => {
              const itemRevealP = interpolate(
                frame,
                [safeReveal + idx * 3, safeReveal + 14 + idx * 3],
                [0, 1],
                CLAMP_OUT,
              );

              const itemOpacity =
                variant === 'reveal'
                  ? itemRevealP
                  : entryP * interpolate(phaseP, [0, 1], [1, 0.34], CLAMP_LINEAR);

              const itemTranslateY =
                variant === 'reveal'
                  ? (1 - itemRevealP) * 26
                  : (1 - entryP) * 14 + phaseP * 6;

              const itemScale =
                variant === 'reveal'
                  ? interpolate(itemRevealP, [0, 1], [0.96, 1], CLAMP_LINEAR)
                  : interpolate(phaseP, [0, 1], [1, 0.96], CLAMP_LINEAR);

              const indexText = String(idx + 1).padStart(2, '0');

              return (
                <div
                  key={`ctx-${idx}-${item.label}`}
                  style={{
                    minWidth: 0,
                    borderRadius: 20,
                    background: cardAltBg,
                    border: `2px solid ${tokens.surfaceBorder}`,
                    boxShadow: tokens.shadowMd,
                    padding: '22px 26px',
                    boxSizing: 'border-box',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 10,
                    opacity: itemOpacity,
                    transform: `translateY(${itemTranslateY.toFixed(2)}px) scale(${itemScale.toFixed(4)})`,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 26,
                        fontWeight: 800,
                        fontFamily: tokens.monoFamily,
                        color: muted,
                        letterSpacing: '0.06em',
                      }}
                    >
                      {indexText}
                    </span>
                    <span
                      style={{
                        width: 28,
                        height: 5,
                        borderRadius: 999,
                        background: tokens.accentSoft,
                      }}
                    />
                  </div>

                  <div
                    style={{
                      fontSize: 38,
                      fontWeight: 900,
                      lineHeight: 1.15,
                      color: ink,
                      fontFamily: tokens.latinFamily,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {item.value}
                  </div>

                  <div
                    style={{
                      fontSize: 26,
                      fontWeight: 700,
                      lineHeight: 1.32,
                      color: muted,
                    }}
                  >
                    {item.label}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 底部全景结论药丸 */}
          {verdict && (
            <div
              style={{
                padding: '12px 34px',
                borderRadius: 999,
                background: tokens.accent,
                color: tokens.accentInk,
                fontSize: 28,
                fontWeight: 900,
                lineHeight: 1.3,
                boxShadow: tokens.shadowSm,
                opacity: verdictOpacity,
                transform: `translateY(${verdictTranslateY.toFixed(2)}px)`,
                textAlign: 'center',
              }}
            >
              {verdict}
            </div>
          )}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

PullBackRevealShot.displayName = 'PullBackRevealShot';
