import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault } from './bento';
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
 * 受控叙事母版 12：里程表滚轮大数字（TallyNumberShot · Optical Bento 3.0）
 * 上方阳极黑钛核心数字金库（内置满量程激光内凹进度槽）× 下方光学白纸说明与增量副舱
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

  const targetFormatted =
    decimals > 0
      ? value.toFixed(decimals)
      : Math.round(value).toLocaleString('en-US');

  // 根据最终字符串等效长度自适应字号，确保在 --stress 极限长数字+长单位下绝不溢出
  const totalWeight = targetFormatted.length + suffix.length * 0.8 + unit.length * 1.35;
  const numSize =
    totalWeight <= 6 ? 132 : totalWeight <= 10 ? 104 : totalWeight <= 15 ? 80 : 62;
  const suffixSize = Math.max(38, Math.round(numSize * 0.62));
  const unitSize = Math.max(32, Math.round(numSize * 0.44));

  const isLightCard = tokens.preferLightSurface;
  const paperInk = isLightCard ? tokens.paperInk : tokens.textPrimary;
  const captionSize = caption.length > 26 ? 28 : caption.length > 18 ? 32 : 36;

  return (
    <ArchetypeStage {...props} component="TallyNumberShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={116}>
        <BentoChassis
          tokens={tokens}
          padding={10}
          gap={12}
          style={{
            width: '84%',
            maxWidth: 1220,
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 上舱：黑钛核心数字金库 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            watermark={suffix || '01'}
            style={{
              padding: '32px 44px',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 18,
            }}
          >
            {kickerEn && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '6px 18px',
                  borderRadius: 999,
                  background: tokens.vaultWellBg,
                  border: `1px solid ${tokens.vaultWellBorder}`,
                  fontSize: 26,
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                  color: tokens.accent,
                  fontFamily: tokens.monoFamily,
                  maxWidth: '100%',
                  textAlign: 'center',
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    background: tokens.accent,
                    boxShadow: `0 0 10px ${tokens.accentGlow}`,
                    flexShrink: 0,
                  }}
                />
                <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                  {decodeKicker(kickerEn.toUpperCase(), rollP)}
                </span>
              </div>
            )}

            {/* 里程表金属渐变大数字 */}
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                justifyContent: 'center',
                flexWrap: 'wrap',
                gap: 14,
                lineHeight: 1.05,
                maxWidth: '100%',
                textAlign: 'center',
              }}
            >
              <span
                style={{
                  fontSize: numSize,
                  fontWeight: 900,
                  background: tokens.heroNumGradient,
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  color: tokens.darkPanelText,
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
                    fontSize: suffixSize,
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
                    fontSize: unitSize,
                    fontWeight: 900,
                    color: tokens.darkPanelText,
                  }}
                >
                  {unit}
                </span>
              )}
            </div>

            {/* 满量程内凹激光进度轨 */}
            <div
              aria-hidden="true"
              style={{
                width: '64%',
                maxWidth: 680,
                height: 10,
                borderRadius: 999,
                background: tokens.vaultWellBg,
                border: `1px solid ${tokens.vaultWellBorder}`,
                overflow: 'hidden',
                padding: 1,
                boxSizing: 'border-box',
              }}
            >
              <div
                style={{
                  width: `${Math.max(4, rollP * 100).toFixed(1)}%`,
                  height: '100%',
                  borderRadius: 999,
                  background: `linear-gradient(90deg, ${tokens.info} 0%, ${tokens.accent} 100%)`,
                  boxShadow: `0 0 16px ${tokens.accentGlow}`,
                }}
              />
            </div>
          </TitaniumVault>

          {/* 下舱：光学白纸结论说明与对比增量 */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              padding: '20px 38px',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: deltaBadge ? 'space-between' : 'center',
              gap: 24,
              flexWrap: 'wrap',
            }}
          >
            <div
              style={{
                fontSize: captionSize,
                fontWeight: 800,
                color: paperInk,
                lineHeight: 1.3,
                textAlign: deltaBadge ? 'left' : 'center',
                flex: deltaBadge ? '1 1 360px' : undefined,
                minWidth: 0,
                textWrap: 'balance',
              }}
            >
              {caption}
            </div>

            {deltaBadge && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '10px 24px',
                  borderRadius: 999,
                  background: tokens.accent,
                  color: tokens.accentInk,
                  boxShadow: `0 0 22px ${tokens.accentGlow}`,
                  fontSize: 28,
                  fontWeight: 900,
                  lineHeight: 1.2,
                  opacity: badgeP,
                  transform: `translateY(${((1 - badgeP) * 10).toFixed(2)}px)`,
                  maxWidth: '100%',
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    background: tokens.accentInk,
                    flexShrink: 0,
                  }}
                />
                <span style={{ minWidth: 0 }}>{deltaBadge}</span>
              </div>
            )}
          </PaperChamber>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

TallyNumberShot.displayName = 'TallyNumberShot';
