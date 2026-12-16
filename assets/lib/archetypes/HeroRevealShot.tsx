import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, TitaniumVault } from './bento';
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
 * 受控叙事母版 11：光线揭示大字 / 章节切口标题 / 问题徽章（HeroRevealShot · Optical Bento 3.0）
 * 全幅电影发布级章节舞台（柔和双道顶光束 + 安全 aria-hidden 暗纹衬底 + 光学胶囊徽章 + 高反差大标题与衬线注脚）
 */
export const HeroRevealShot: React.FC<HeroRevealShotProps> = (props) => {
  const { shotId, theme, badge, headline, highlightWord, subheadline, serifNote } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const lineP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const titleP = interpolate(frame, [6, 20], [0, 1], CLAMP_OUT);
  const subP = interpolate(frame, [16, 28], [0, 1], CLAMP_OUT);

  const headlineSize = headline.length > 24 ? 54 : headline.length > 15 ? 70 : 88;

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
      <ShotFrame shotId={shotId} layout="single" top={130} bottom={180} padX={84}>
        <BentoChassis
          tokens={tokens}
          padding={14}
          style={{
            width: '86%',
            maxWidth: 1280,
            height: 'auto',
            maxHeight: '100%',
          }}
        >
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            borderColor={`color-mix(in srgb, ${tokens.accent} 44%, ${tokens.vaultBorder})`}
            watermark={badge ?? 'STAGE'}
            borderRadius={24}
            style={{
              width: '100%',
              padding: '40px 56px',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              gap: 22,
            }}
          >
            {/* 柔和双道顶光束晕染层 */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                background: [
                  `radial-gradient(62% 52% at 36% 0%, ${tokens.accentSoft} 0%, transparent 72%)`,
                  `radial-gradient(54% 46% at 72% 0%, ${tokens.infoSoft} 0%, transparent 70%)`,
                ].join(', '),
                pointerEvents: 'none',
              }}
            />

            {badge && (
              <div
                style={{
                  position: 'relative',
                  opacity: lineP,
                  transform: `translateY(${((1 - lineP) * 12).toFixed(2)}px)`,
                  maxWidth: '100%',
                }}
              >
                <BentoPill
                  tokens={tokens}
                  text={badge}
                  bg={tokens.accent}
                  fg={tokens.accentInk}
                  ledColor={tokens.accentInk}
                  mono
                  style={{ whiteSpace: 'normal', flexShrink: 1 }}
                />
              </div>
            )}

            {/* 高反差大标题 */}
            <div
              style={{
                position: 'relative',
                maxWidth: '100%',
                minWidth: 0,
                fontSize: headlineSize,
                fontWeight: 900,
                lineHeight: 1.2,
                color: tokens.darkPanelText,
                letterSpacing: '-0.02em',
                opacity: titleP,
                transform: `translateY(${((1 - titleP) * 32).toFixed(2)}px)`,
                overflowWrap: 'anywhere',
              }}
            >
              {renderHeadline()}
            </div>

            {/* 居中展开光学地平线光束 */}
            <div
              aria-hidden="true"
              style={{
                position: 'relative',
                width: `${(lineP * 520).toFixed(1)}px`,
                maxWidth: '80%',
                height: 3,
                borderRadius: 999,
                background: `linear-gradient(90deg, transparent, ${tokens.accent}, transparent)`,
                boxShadow: `0 0 16px ${tokens.accentGlow}`,
                flexShrink: 0,
              }}
            />

            {subheadline && (
              <div
                style={{
                  position: 'relative',
                  fontSize: 34,
                  fontWeight: 700,
                  lineHeight: 1.34,
                  color: tokens.textSecondary,
                  maxWidth: 1320,
                  minWidth: 0,
                  opacity: subP,
                  transform: `translateY(${((1 - subP) * 14).toFixed(2)}px)`,
                  overflowWrap: 'anywhere',
                }}
              >
                {subheadline}
              </div>
            )}

            {serifNote && (
              <div
                style={{
                  position: 'relative',
                  padding: '6px 22px',
                  borderRadius: 999,
                  background: tokens.vaultWellBg,
                  border: `1px solid ${tokens.vaultWellBorder}`,
                  fontSize: 30,
                  fontStyle: 'italic',
                  fontFamily: tokens.serifFamily,
                  color: tokens.darkPanelMuted,
                  letterSpacing: '0.03em',
                  lineHeight: 1.25,
                  opacity: subP,
                  maxWidth: '100%',
                  overflowWrap: 'anywhere',
                }}
              >
                {serifNote}
              </div>
            )}
          </TitaniumVault>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

HeroRevealShot.displayName = 'HeroRevealShot';
