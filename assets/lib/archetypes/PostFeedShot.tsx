import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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
 * 受控叙事母版 20：推文/评论双卡流（PostFeedShot）
 * 复刻 motionlib/xuge.js post：编辑部浅色评论卡 + 关键词明黄马克笔 + 互动热度标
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

  return (
    <ArchetypeStage {...props} component="PostFeedShot" contractProps={props}>
      <ShotFrame
        shotId={shotId}
        layout={posts.length >= 2 ? 'split-2col' : 'single'}
        top={168}
        bottom={180}
        padX={96}
        gap={32}
      >
        {posts.slice(0, 2).map((post, idx) => {
          const p = interpolate(frame, [post.revealFrame, post.revealFrame + 14], [0, 1], CLAMP_OUT);
          return (
            <div
              key={`post-${idx}`}
              style={{
                borderRadius: 24,
                background: tokens.paperBg,
                color: tokens.paperInk,
                border: `1.5px solid ${tokens.surfaceBorder}`,
                boxShadow: tokens.shadowLg,
                padding: '38px 40px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 24,
                opacity: p,
                transform: `translateY(${((1 - p) * 24).toFixed(2)}px)`,
                overflow: 'hidden',
              }}
            >
              {/* 作者栏 */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
                <div
                  aria-hidden="true"
                  style={{
                    width: 62,
                    height: 62,
                    borderRadius: '50%',
                    background: post.avatarColor ?? tokens.info,
                    color: tokens.maskWhite,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 30,
                    fontWeight: 900,
                    flexShrink: 0,
                  }}
                >
                  {post.avatarChar}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 32, fontWeight: 900, color: tokens.paperInk }}>
                    {post.author}
                  </div>
                  <div style={{ fontSize: 26, fontWeight: 600, color: tokens.paperInkMuted, fontFamily: tokens.monoFamily }}>
                    {post.handle}
                  </div>
                </div>
              </div>

              {/* 正文 */}
              <div style={{ fontSize: 38, fontWeight: 800, lineHeight: 1.45, color: tokens.paperInk }}>
                {renderPostText(post.content, post.highlightWord, post.revealFrame + 12)}
              </div>

              {/* 底部互动热度 */}
              <div
                style={{
                  paddingTop: 18,
                  borderTop: `1.5px solid color-mix(in srgb, ${tokens.paperInk} 10%, transparent)`,
                  fontSize: 28,
                  fontWeight: 800,
                  color: tokens.info,
                  fontFamily: tokens.monoFamily,
                }}
              >
                {post.metricLabel}
              </div>
            </div>
          );
        })}
      </ShotFrame>
    </ArchetypeStage>
  );
};

PostFeedShot.displayName = 'PostFeedShot';
