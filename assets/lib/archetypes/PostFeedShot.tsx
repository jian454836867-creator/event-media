import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import { MarkerStroke } from './primitives';
import type { BaseArchetypeProps } from './types';

export interface PostCardSpec {
  readonly author: string;
  readonly handle: string;
  readonly avatarChar: string;
  readonly avatarColor?: string;
  readonly content: string;
  readonly highlightWord?: string;
  readonly metricLabel: string;
  readonly revealFrame: number;
}

export interface PostFeedShotProps extends BaseArchetypeProps {
  /** 推文 / 舆论评论卡（建议 2 条并排或上下叠放） */
  readonly posts: readonly PostCardSpec[];
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 20：Optical Bento 3.0 左黑钛一线信源卡 × 右光学纸机构研判卡（PostFeedShot）
 */
export const PostFeedShot: React.FC<PostFeedShotProps> = (props) => {
  const { shotId, theme, posts } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const renderPostText = (text: string, word: string | undefined, start: number) => {
    if (!word) return text;
    const idx = text.indexOf(word);
    if (idx < 0) return text;
    return (
      <>
        {text.slice(0, idx)}
        <MarkerStroke
          kind="highlight"
          startFrame={start}
          color={tokens.accent}
          textColorWhenHighlighted={tokens.accentInk}
        >
          {word}
        </MarkerStroke>
        {text.slice(idx + word.length)}
      </>
    );
  };

  const visiblePosts = posts.slice(0, 2);
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  return (
    <ArchetypeStage {...props} component="PostFeedShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          style={{
            width: visiblePosts.length === 1 ? '72%' : '88%',
            maxWidth: visiblePosts.length === 1 ? 980 : 1380,
            height: 'auto',
            maxHeight: '100%',
            alignItems: 'stretch',
          }}
        >
          {visiblePosts.map((post, idx) => {
            const p = interpolate(frame, [post.revealFrame, post.revealFrame + 14], [0, 1], CLAMP_OUT);
            const isVault = idx === 0;
            const contentFontSize =
              post.content.length > 68 ? 30 : post.content.length > 46 ? 34 : 38;

            const innerContent = (
              <>
                {/* 作者栏 */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 16,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 0 }}>
                    <div
                      aria-hidden="true"
                      style={{
                        width: 58,
                        height: 58,
                        borderRadius: 16,
                        background: post.avatarColor ?? (isVault ? tokens.accent : tokens.info),
                        color: post.avatarColor
                          ? tokens.maskWhite
                          : isVault
                            ? tokens.accentInk
                            : tokens.maskWhite,
                        boxShadow: isVault ? `0 0 18px ${tokens.accentSoft}` : 'none',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 28,
                        fontWeight: 900,
                        flexShrink: 0,
                      }}
                    >
                      {post.avatarChar}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 30,
                          fontWeight: 900,
                          lineHeight: 1.24,
                          color: isVault ? tokens.darkPanelText : paperInk,
                          wordBreak: 'break-word',
                        }}
                      >
                        {post.author}
                      </div>
                      <div
                        style={{
                          fontSize: 26,
                          fontWeight: 600,
                          lineHeight: 1.24,
                          color: isVault ? tokens.darkPanelMuted : paperMuted,
                          fontFamily: tokens.monoFamily,
                          wordBreak: 'break-word',
                        }}
                      >
                        {post.handle}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 评论正文 */}
                <div
                  style={{
                    minHeight: 0,
                    display: 'flex',
                    alignItems: 'center',
                    fontSize: contentFontSize,
                    fontWeight: 800,
                    lineHeight: 1.4,
                    color: isVault ? tokens.darkPanelText : paperInk,
                    wordBreak: 'break-word',
                  }}
                >
                  <div>{renderPostText(post.content, post.highlightWord, post.revealFrame + 12)}</div>
                </div>

                {/* 底部互动热度槽 */}
                <div
                  style={{
                    padding: '12px 18px',
                    borderRadius: 14,
                    background: isVault ? tokens.vaultWellBg : tokens.recessedWellBg,
                    border: `1px solid ${isVault ? tokens.vaultWellBorder : tokens.surfaceBorder}`,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    minWidth: 0,
                  }}
                >
                  <VectorIcon
                    name={isVault ? 'bolt' : 'shield'}
                    color={isVault ? tokens.accent : tokens.info}
                    size={23}
                  />
                  <span
                    style={{
                      fontSize: 26,
                      fontWeight: 800,
                      lineHeight: 1.25,
                      color: isVault ? tokens.accent : tokens.info,
                      fontFamily: tokens.monoFamily,
                      wordBreak: 'break-word',
                    }}
                  >
                    {post.metricLabel}
                  </span>
                </div>
              </>
            );

            if (isVault) {
              return (
                <TitaniumVault
                  key={`post-${idx}`}
                  tokens={tokens}
                  topBeamColor={tokens.accent}
                  topBeamGlow={tokens.accentGlow}
                  glowColor={tokens.accentSoft}
                  borderColor={tokens.accent}
                  watermark="01"
                  style={{
                    flex: 1,
                    padding: '28px 34px',
                    justifyContent: 'center',
                    gap: 20,
                    opacity: p,
                    transform: `translateY(${((1 - p) * 20).toFixed(2)}px)`,
                  }}
                >
                  {innerContent}
                </TitaniumVault>
              );
            }

            return (
              <PaperChamber
                key={`post-${idx}`}
                tokens={tokens}
                dots
                style={{
                  flex: 1,
                  padding: '28px 34px',
                  justifyContent: 'space-between',
                  gap: 18,
                  opacity: p,
                  transform: `translateY(${((1 - p) * 20).toFixed(2)}px)`,
                }}
              >
                {innerContent}
              </PaperChamber>
            );
          })}
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

PostFeedShot.displayName = 'PostFeedShot';
