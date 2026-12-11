import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface TallyNumberShotProps extends BaseArchetypeProps {
  /** 目标大数字 */
  readonly value: number;
  /** 小数位数（默认 0） */
  readonly decimals?: number;
  /** 可选后缀（如 "+" / "%"） */
  readonly suffix?: string;
  /** 中文单位（如 "万" / "亿元"） */
  readonly unit?: string;
  /** 数字下方核心说明（建议 <= 20 字） */
  readonly caption: string;
  /** 可选顶部英文乱码解码小标 */
  readonly kickerEn?: string;
  /** 可选对比增量胶囊（如 "↑ 同比 +68%"） */
  readonly deltaBadge?: string;
  /** 滚动结束帧（默认 38） */
  readonly settleFrame?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function decodeKicker(target: string, progress: number): string {
  if (progress >= 0.96) return target;
  return [...target]
    .map((ch, idx) => {
      if (ch === ' ' || ch === '·') return ch;
      if (progress >= (idx + 1) / Math.max(1, target.length)) return ch;
      return CODE_CHARS[(Math.floor(progress * 24) + idx * 5) % CODE_CHARS.length];
    })
    .join('');
}

/**
 * 受控叙事母版 12：里程表滚轮大数字（TallyNumberShot）
 * 融合 motionlib tally + number：编辑部浅色白卡 + 里程表大数字滚升 + 英文乱码解码小标
 */
export const TallyNumberShot: React.FC<TallyNumberShotProps> = (props) => {
  const {
    shotId,
    theme,
    value,
    decimals = 0,
    suffix = '',
    unit = '',
    caption,
    kickerEn,
    deltaBadge,
    settleFrame = 38,
  } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const rollP = interpolate(frame, [6, Math.max(18, settleFrame)], [0, 1], CLAMP_OUT);
  const badgeP = interpolate(frame, [settleFrame - 4, settleFrame + 10], [0, 1], CLAMP_OUT);

  const currentVal = value * rollP;
  const formatted =
    decimals > 0
      ? currentVal.toFixed(decimals)
      : Math.round(currentVal).toLocaleString('en-US');

  const isLightCard = tokens.preferLightSurface;
  const cardBg = isLightCard ? tokens.surfaceBg : tokens.surfaceBg;
  const ink = isLightCard ? tokens.paperInk : tokens.textPrimary;
  const muted = isLightCard ? tokens.paperInkMuted : tokens.textMuted;

  return (
    <ArchetypeStage {...props} component="TallyNumberShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={150}>
        <div
          style={{
            width: '100%',
            height: '88%',
            borderRadius: 26,
            background: cardBg,
            border: `2px solid ${tokens.surfaceBorder}`,
            boxShadow: tokens.shadowLg,
            padding: '44px 64px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 24,
            boxSizing: 'border-box',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 18).toFixed(2)}px)`,
            overflow: 'hidden',
          }}
        >
          {kickerEn && (
            <div
              style={{
                fontSize: 28,
                fontWeight: 800,
                letterSpacing: '0.12em',
                color: muted,
                fontFamily: tokens.monoFamily,
              }}
            >
              {decodeKicker(kickerEn.toUpperCase(), rollP)}
            </div>
          )}

          {/* 里程表大数字 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'center',
              gap: 14,
              lineHeight: 1.05,
            }}
          >
            <span
              style={{
                fontSize: 164,
                fontWeight: 900,
                color: ink,
                fontFamily: tokens.latinFamily,
                letterSpacing: '-0.03em',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {formatted}
            </span>
            {suffix && (
              <span
                style={{
                  fontSize: 96,
                  fontWeight: 900,
                  color: tokens.accent,
                  fontFamily: tokens.latinFamily,
                }}
              >
                {suffix}
              </span>
            )}
            {unit && (
              <span
                style={{
                  fontSize: 58,
                  fontWeight: 900,
                  color: ink,
                }}
              >
                {unit}
              </span>
            )}
          </div>

          <div
            style={{
              fontSize: 40,
              fontWeight: 800,
              color: muted,
              textAlign: 'center',
            }}
          >
            {caption}
          </div>

          {deltaBadge && (
            <div
              style={{
                padding: '10px 28px',
                borderRadius: 999,
                background: tokens.accent,
                color: tokens.accentInk,
                fontSize: 30,
                fontWeight: 900,
                opacity: badgeP,
                transform: `translateY(${((1 - badgeP) * 10).toFixed(2)}px)`,
              }}
            >
              {deltaBadge}
            </div>
          )}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

TallyNumberShot.displayName = 'TallyNumberShot';
