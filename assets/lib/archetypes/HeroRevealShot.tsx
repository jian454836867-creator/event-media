import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { MarkerStroke } from './primitives';
import type { BaseArchetypeProps } from './types';

export interface HeroRevealShotProps extends BaseArchetypeProps {
  /** 可选顶部徽章（如 "Q1" / "CHAPTER 02"） */
  readonly badge?: string;
  /** 主视觉超大标题（建议 <= 14 字） */
  readonly headline: string;
  /** 可选需要用马克笔高亮的关键词（须为 headline 子串） */
  readonly highlightWord?: string;
  /** 副标题或补充提问 */
  readonly subheadline?: string;
  /** 可选底部英文斜体衬线（Instrument Serif） */
  readonly serifNote?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 11：光线揭示大字 / 章节切口标题 / 问题徽章（HeroRevealShot）
 * 融合 motionlib hero + cuttitle + q：中心光带拉开 → 大字切口升起 → 明黄马克笔划词
 */
export const HeroRevealShot: React.FC<HeroRevealShotProps> = (props) => {
  const { shotId, theme, badge, headline, highlightWord, subheadline, serifNote } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const lineP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const titleP = interpolate(frame, [6, 20], [0, 1], CLAMP_OUT);
  const subP = interpolate(frame, [16, 28], [0, 1], CLAMP_OUT);

  const renderHeadline = () => {
    if (!highlightWord) return headline;
    const idx = headline.indexOf(highlightWord);
    if (idx < 0) return headline;
    return (
      <>
        {headline.slice(0, idx)}
        <MarkerStroke
          kind="highlight"
          startFrame={20}
          color={tokens.accent}
          textColorWhenHighlighted={tokens.accentInk}
        >
          {highlightWord}
        </MarkerStroke>
        {headline.slice(idx + highlightWord.length)}
      </>
    );
  };

  return (
    <ArchetypeStage {...props} hideHeader component="HeroRevealShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={140} bottom={180} padX={110}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 28,
            textAlign: 'center',
          }}
        >
          {badge && (
            <div
              style={{
                padding: '10px 28px',
                borderRadius: 999,
                background: tokens.accent,
                color: tokens.accentInk,
                fontSize: 30,
                fontWeight: 900,
                letterSpacing: '0.08em',
                fontFamily: tokens.monoFamily,
                opacity: lineP,
                transform: `translateY(${((1 - lineP) * 12).toFixed(2)}px)`,
              }}
            >
              {badge}
            </div>
          )}

          {/* 主标题切口升起 */}
          <div style={{ overflow: 'hidden', padding: '12px 16px' }}>
            <div
              style={{
                fontSize: 96,
                fontWeight: 900,
                lineHeight: 1.2,
                color: tokens.textPrimary,
                letterSpacing: '-0.02em',
                opacity: titleP,
                transform: `translateY(${((1 - titleP) * 44).toFixed(2)}px)`,
              }}
            >
              {renderHeadline()}
            </div>
          </div>

          {/* 居中拉开光带 */}
          <div
            aria-hidden="true"
            style={{
              width: `${(lineP * 520).toFixed(1)}px`,
              height: 5,
              borderRadius: 3,
              background: `linear-gradient(90deg, transparent, ${tokens.accent}, transparent)`,
            }}
          />

          {subheadline && (
            <div
              style={{
                fontSize: 40,
                fontWeight: 700,
                lineHeight: 1.35,
                color: tokens.textSecondary,
                maxWidth: 1320,
                opacity: subP,
                transform: `translateY(${((1 - subP) * 14).toFixed(2)}px)`,
              }}
            >
              {subheadline}
            </div>
          )}

          {serifNote && (
            <div
              style={{
                fontSize: 34,
                fontStyle: 'italic',
                fontFamily: tokens.serifFamily,
                color: tokens.textMuted,
                letterSpacing: '0.04em',
                opacity: subP,
              }}
            >
              {serifNote}
            </div>
          )}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

HeroRevealShot.displayName = 'HeroRevealShot';
