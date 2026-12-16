import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault, VectorIcon } from './bento';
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
 * 受控叙事母版 22：格局重排洗牌卡（ShuffleCardsShot · Optical Bento 3.0）
 * 上排旧牌在 PaperChamber 内凹退暗划除 → 下方 winner 新赢家在 TitaniumVault 中高光接管
 */
export const ShuffleCardsShot: React.FC<ShuffleCardsShotProps> = (props) => {
  const { shotId, theme, oldCards, winner, revealWinnerFrame = 32 } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const fanP = interpolate(frame, [0, 18], [0, 1], CLAMP_OUT);
  const winP = interpolate(frame, [revealWinnerFrame, revealWinnerFrame + 16], [0, 1], CLAMP_OUT);
  const oldDim = interpolate(winP, [0, 1], [1, 0.56]);

  const visibleOld = oldCards.slice(0, 4);
  const colCount = Math.max(2, visibleOld.length);
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;
  const winnerTitleSize = winner.title.length > 22 ? 44 : 56;

  return (
    <ArchetypeStage {...props} component="ShuffleCardsShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={80}>
        <BentoChassis
          tokens={tokens}
          padding={14}
          gap={14}
          style={{
            width: '88%',
            maxWidth: 1340,
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
          }}
        >
          {/* 上排：旧格局卡牌在 PaperChamber 内凹槽退暗划除 */}
          <PaperChamber
            tokens={tokens}
            dots
            borderRadius={22}
            style={{
              padding: '16px 20px',
              gap: 10,
              flexShrink: 0,
              opacity: fanP * oldDim,
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
                gap: 12,
                minWidth: 0,
              }}
            >
              {visibleOld.map((label, idx) => {
                const struck = winP > 0.4;
                return (
                  <div
                    key={`old-${idx}`}
                    style={{
                      borderRadius: 14,
                      background: tokens.recessedWellBg,
                      boxShadow: tokens.recessedWellShadow,
                      border: `1px solid ${tokens.surfaceBorder}`,
                      padding: '14px 16px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 10,
                      minWidth: 0,
                    }}
                  >
                    {struck && (
                      <VectorIcon name="cross" color={tokens.danger} size={22} />
                    )}
                    <div
                      style={{
                        fontSize: 27,
                        fontWeight: 800,
                        lineHeight: 1.24,
                        color: struck ? paperMuted : paperInk,
                        textDecoration: struck ? 'line-through' : 'none',
                        textDecorationColor: tokens.danger,
                        textAlign: 'center',
                        minWidth: 0,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {label}
                    </div>
                  </div>
                );
              })}
            </div>
          </PaperChamber>

          {/* 下方：winner 新赢家在 TitaniumVault 中高光接管 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            borderColor={tokens.accent}
            watermark="WIN"
            borderRadius={24}
            style={{
              padding: '32px 46px',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              gap: 16,
              opacity: winP,
              transform: `translateY(${((1 - winP) * 24).toFixed(2)}px)`,
            }}
          >
            <BentoPill
              tokens={tokens}
              text={winner.badge}
              bg={tokens.accent}
              fg={tokens.accentInk}
              icon="bolt"
              mono
              style={{ whiteSpace: 'normal', flexShrink: 1 }}
            />

            <div
              style={{
                fontSize: winnerTitleSize,
                fontWeight: 900,
                color: tokens.darkPanelText,
                lineHeight: 1.2,
                letterSpacing: '-0.015em',
                maxWidth: '100%',
                overflowWrap: 'anywhere',
              }}
            >
              {winner.title}
            </div>

            <div
              style={{
                padding: '10px 24px',
                borderRadius: 16,
                background: tokens.vaultWellBg,
                border: `1px solid ${tokens.vaultWellBorder}`,
                fontSize: 30,
                fontWeight: 700,
                lineHeight: 1.32,
                color: tokens.textSecondary,
                maxWidth: '100%',
                overflowWrap: 'anywhere',
              }}
            >
              {winner.subtitle}
            </div>
          </TitaniumVault>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

ShuffleCardsShot.displayName = 'ShuffleCardsShot';
