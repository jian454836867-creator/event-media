import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface ShuffleCardsShotProps extends BaseArchetypeProps {
  /** 旧格局卡牌（3-4 张，洗牌后退场） */
  readonly oldCards: readonly string[];
  /** 洗牌重排后翻出的最终赢家牌 */
  readonly winner: {
    readonly badge: string;
    readonly title: string;
    readonly subtitle: string;
  };
  /** 揭晓赢家牌的帧号（默认 32） */
  readonly revealWinnerFrame?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 22：格局重排洗牌卡（ShuffleCardsShot）
 * 复刻 motionlib/odfx.js shuffle：旧格局卡片展开压暗 → 新格局赢家主卡高亮翻出
 */
export const ShuffleCardsShot: React.FC<ShuffleCardsShotProps> = (props) => {
  const { shotId, theme, oldCards, winner, revealWinnerFrame = 32 } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const fanP = interpolate(frame, [0, 18], [0, 1], CLAMP_OUT);
  const winP = interpolate(frame, [revealWinnerFrame, revealWinnerFrame + 16], [0, 1], CLAMP_OUT);
  const oldDim = interpolate(winP, [0, 1], [1, 0.38]);

  return (
    <ArchetypeStage {...props} component="ShuffleCardsShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={96}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 28,
          }}
        >
          {/* 旧格局卡牌排 */}
          <div
            style={{
              width: '100%',
              display: 'grid',
              gridTemplateColumns: `repeat(${Math.max(2, Math.min(4, oldCards.length))}, minmax(0, 1fr))`,
              gap: 20,
              opacity: fanP * oldDim,
            }}
          >
            {oldCards.slice(0, 4).map((label, idx) => (
              <div
                key={`old-${idx}`}
                style={{
                  borderRadius: 18,
                  background: tokens.darkPanelAltBg,
                  border: `1.5px solid ${tokens.darkPanelBorder}`,
                  padding: '24px 20px',
                  textAlign: 'center',
                  fontSize: 32,
                  fontWeight: 800,
                  color: tokens.darkPanelText,
                  textDecoration: winP > 0.4 ? 'line-through' : 'none',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {label}
              </div>
            ))}
          </div>

          {/* 赢家新格局主卡 */}
          <div
            style={{
              width: '72%',
              borderRadius: 26,
              background: tokens.preferLightSurface ? tokens.surfaceBg : tokens.surfaceAltBg,
              border: `4px solid ${tokens.accent}`,
              boxShadow: tokens.shadowLg,
              padding: '42px 52px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: 16,
              opacity: winP,
              transform: `translateY(${((1 - winP) * 28).toFixed(2)}px)`,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '6px 22px',
                borderRadius: 999,
                background: tokens.accent,
                color: tokens.accentInk,
                fontSize: 26,
                fontWeight: 900,
                fontFamily: tokens.monoFamily,
              }}
            >
              {winner.badge}
            </div>
            <div
              style={{
                fontSize: 64,
                fontWeight: 900,
                color: tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary,
                lineHeight: 1.2,
              }}
            >
              {winner.title}
            </div>
            <div
              style={{
                fontSize: 32,
                fontWeight: 700,
                color: tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary,
              }}
            >
              {winner.subtitle}
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

ShuffleCardsShot.displayName = 'ShuffleCardsShot';
