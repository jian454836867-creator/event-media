import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface ChatWallShotProps extends BaseArchetypeProps {
  /** 背景滚动反馈条（建议 4-6 条） */
  readonly messages: readonly { readonly sender: string; readonly text: string }[];
  /** 拉到前景置顶的精选反馈卡 */
  readonly featured: {
    readonly tag: string;
    readonly sender: string;
    readonly text: string;
    readonly revealFrame?: number;
  };
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 25：Optical Bento 3.0 背景退暗双列舆论流 + 中央黑钛核心证言主舱高光破屏（ChatWallShot）
 */
export const ChatWallShot: React.FC<ChatWallShotProps> = (props) => {
  const { shotId, theme, messages, featured } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const featStart = featured.revealFrame ?? 16;
  const featP = interpolate(frame, [featStart, featStart + 14], [0, 1], CLAMP_OUT);
  const driftEnd = Math.max(48, featStart + 28);
  const driftPx = interpolate(frame, [0, driftEnd], [0, 44], CLAMP_OUT);

  const safeMessages = messages.length > 0 ? messages : [{ sender: 'FEED', text: featured.text }];
  const leftFeed = [0, 1, 2].map((i) => safeMessages[i % safeMessages.length]);
  const rightFeed = [0, 1, 2].map((i) => safeMessages[(i + 1) % safeMessages.length]);

  const bgOpacity = interpolate(featP, [0, 1], [0.5, 0.24], CLAMP_OUT);
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;
  const featuredFontSize =
    featured.text.length > 68 ? 32 : featured.text.length > 44 ? 36 : 40;

  return (
    <ArchetypeStage {...props} component="ChatWallShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          style={{
            position: 'relative',
            width: '88%',
            maxWidth: 1380,
            height: 440,
            maxHeight: '100%',
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {/* 背景退暗双列舆论流（纯视觉衬底，aria-hidden） */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 14,
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 16,
              opacity: bgOpacity,
              filter: featP > 0.05 ? `blur(${(featP * 1.6).toFixed(2)}px)` : 'none',
              pointerEvents: 'none',
            }}
          >
            {[leftFeed, rightFeed].map((colItems, colIdx) => (
              <div
                key={`wall-col-${colIdx}`}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                  transform: `translateY(${(colIdx === 0 ? -driftPx * 0.45 : driftPx * 0.45 - 20).toFixed(1)}px)`,
                }}
              >
                {colItems.map((m, idx) => (
                  <div
                    key={`wall-msg-${colIdx}-${idx}`}
                    style={{
                      borderRadius: 18,
                      background: tokens.paperGradient,
                      border: `1px solid ${tokens.surfaceBorder}`,
                      boxShadow: tokens.paperShadow,
                      padding: '18px 24px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 26,
                        fontWeight: 800,
                        color: paperMuted,
                        fontFamily: tokens.monoFamily,
                      }}
                    >
                      {m.sender}
                    </div>
                    <div
                      style={{
                        fontSize: 28,
                        fontWeight: 700,
                        color: paperInk,
                        lineHeight: 1.34,
                      }}
                    >
                      {m.text}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>

          {/* 聚光暗角遮罩 */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              background: `radial-gradient(circle at 50% 50%, ${tokens.scrimStrong} 0%, ${tokens.scrimSoft} 68%, transparent 100%)`,
              opacity: featP,
              pointerEvents: 'none',
            }}
          />

          {/* 中央破屏核心证言 TitaniumVault */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            borderColor={tokens.accent}
            watermark="VOICE"
            borderRadius={24}
            style={{
              position: 'relative',
              zIndex: 2,
              width: '80%',
              maxHeight: '92%',
              padding: '28px 38px',
              justifyContent: 'center',
              gap: 18,
              opacity: featP,
              transform: `translateY(${((1 - featP) * 22).toFixed(2)}px)`,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <VectorIcon name="mic" color={tokens.accent} size={28} />
                <span
                  style={{
                    fontSize: 30,
                    fontWeight: 900,
                    lineHeight: 1.25,
                    color: tokens.accent,
                    wordBreak: 'break-word',
                  }}
                >
                  {featured.sender}
                </span>
              </div>

              <BentoPill
                tokens={tokens}
                text={featured.tag}
                bg={tokens.accent}
                fg={tokens.accentInk}
                ledColor={tokens.accentInk}
                mono
                style={{ whiteSpace: 'normal', flexShrink: 1 }}
              />
            </div>

            <div
              style={{
                padding: '22px 28px',
                borderRadius: 16,
                background: tokens.vaultWellBg,
                border: `1px solid ${tokens.vaultWellBorder}`,
                borderLeft: `5px solid ${tokens.accent}`,
                fontSize: featuredFontSize,
                fontWeight: 900,
                lineHeight: 1.38,
                color: tokens.darkPanelText,
                wordBreak: 'break-word',
              }}
            >
              {featured.text}
            </div>
          </TitaniumVault>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

ChatWallShot.displayName = 'ChatWallShot';
