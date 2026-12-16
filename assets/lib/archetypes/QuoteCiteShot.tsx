import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import { MarkerStroke } from './primitives';
import type { BaseArchetypeProps } from './types';

export interface QuoteCiteShotProps extends BaseArchetypeProps {
  /** 引述原话正文（单段核心原话，<= 56 字） */
  readonly quote: string;
  /** 需要重点高亮的关键词（须为 quote 子串，用主题强调色呈现） */
  readonly highlightWord?: string;
  /** 需要用红笔划线的核心词（须为 quote 子串） */
  readonly underlineWord?: string;
  /** 划词触发帧（默认 28） */
  readonly markFrame?: number;
  /** 发言人 / 机构名称 */
  readonly speaker: string;
  /** 发言人头衔 / 场合 */
  readonly roleTitle?: string;
  /** 卡片内右下角来源标注 */
  readonly citationTag?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 7：Optical Bento 3.0 左黑钛巨型衬线引号发言人立柱舱 × 右光学纸大字精排划词主舱（QuoteCiteShot）
 */
export const QuoteCiteShot: React.FC<QuoteCiteShotProps> = (props) => {
  const {
    shotId,
    theme,
    quote,
    highlightWord,
    underlineWord,
    markFrame = 28,
    speaker,
    roleTitle,
    citationTag,
  } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const textP = interpolate(frame, [6, 22], [0, 1], CLAMP_OUT);

  const renderRichQuote = () => {
    const spans: Array<{ text: string; kind?: 'hi' | 'ul' }> = [{ text: quote }];
    const splitByWord = (word: string | undefined, kind: 'hi' | 'ul') => {
      if (!word) return;
      for (let i = 0; i < spans.length; i++) {
        const seg = spans[i];
        if (seg.kind) continue;
        const pos = seg.text.indexOf(word);
        if (pos >= 0) {
          const next: Array<{ text: string; kind?: 'hi' | 'ul' }> = [];
          if (pos > 0) next.push({ text: seg.text.slice(0, pos) });
          next.push({ text: word, kind });
          if (pos + word.length < seg.text.length) next.push({ text: seg.text.slice(pos + word.length) });
          spans.splice(i, 1, ...next);
          break;
        }
      }
    };
    splitByWord(underlineWord, 'ul');
    splitByWord(highlightWord, 'hi');

    return spans.map((seg, idx) => {
      if (seg.kind === 'ul') {
        return (
          <MarkerStroke key={`s-${idx}`} kind="underline" startFrame={markFrame} color={tokens.danger}>
            <span style={{ color: tokens.danger }}>{seg.text}</span>
          </MarkerStroke>
        );
      }
      if (seg.kind === 'hi') {
        return (
          <MarkerStroke
            key={`s-${idx}`}
            kind="highlight"
            startFrame={Math.max(12, markFrame - 10)}
            color={tokens.accent}
            textColorWhenHighlighted={tokens.accentInk}
          >
            {seg.text}
          </MarkerStroke>
        );
      }
      return <React.Fragment key={`s-${idx}`}>{seg.text}</React.Fragment>;
    });
  };

  const quoteFontSize =
    quote.length > 72 ? 35 : quote.length > 52 ? 39 : quote.length > 36 ? 44 : 48;
  const speakerSize = speaker.length > 14 ? 32 : 36;
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;

  return (
    <ArchetypeStage {...props} component="QuoteCiteShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          style={{
            width: '88%',
            maxWidth: quote.length <= 28 ? 1240 : 1380,
            height: 'auto',
            minHeight: 300,
            maxHeight: '100%',
            alignItems: 'stretch',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 18).toFixed(2)}px)`,
          }}
        >
          {/* 左舱：TitaniumVault 巨型衬线引号与发言人立柱舱 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            borderColor={tokens.accent}
            watermark="CITE"
            style={{
              flex: '0 0 34%',
              padding: '28px 30px',
              justifyContent: 'center',
              gap: 20,
            }}
          >
            {/* 巨型衬线双引号徽章 */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div
                aria-hidden="true"
                style={{
                  width: 72,
                  height: 72,
                  borderRadius: 18,
                  background: tokens.vaultWellBg,
                  border: `1.5px solid ${tokens.accent}`,
                  boxShadow: `0 0 22px ${tokens.accentSoft}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 80 64"
                  width="44"
                  height="36"
                  style={{ overflow: 'visible' }}
                >
                  <path
                    d="M 8 56 L 8 30 C 8 14, 18 6, 34 6 L 34 18 C 26 18, 22 22, 22 30 L 34 30 L 34 56 Z M 46 56 L 46 30 C 46 14, 56 6, 72 6 L 72 18 C 64 18, 60 22, 60 30 L 72 30 L 72 56 Z"
                    fill={tokens.accent}
                  />
                </svg>
              </div>
            </div>

            {/* 发言人身份区 */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                minWidth: 0,
              }}
            >
              <div
                aria-hidden="true"
                style={{
                  width: 48,
                  height: 5,
                  borderRadius: 999,
                  background: tokens.accent,
                }}
              />
              <div
                style={{
                  fontSize: speakerSize,
                  fontWeight: 900,
                  lineHeight: 1.25,
                  color: tokens.darkPanelText,
                  wordBreak: 'break-word',
                }}
              >
                {speaker}
              </div>
              {roleTitle && (
                <div
                  style={{
                    fontSize: 26,
                    fontWeight: 600,
                    lineHeight: 1.36,
                    color: tokens.textSecondary,
                    wordBreak: 'break-word',
                  }}
                >
                  {roleTitle}
                </div>
              )}
            </div>

            {/* 出处标注暗槽 */}
            {citationTag ? (
              <div
                style={{
                  padding: '12px 16px',
                  borderRadius: 13,
                  background: tokens.vaultWellBg,
                  border: `1px solid ${tokens.vaultWellBorder}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  minWidth: 0,
                }}
              >
                <VectorIcon name="doc" color={tokens.accent} size={22} />
                <span
                  style={{
                    fontSize: 26,
                    fontWeight: 700,
                    lineHeight: 1.3,
                    color: tokens.accent,
                    fontFamily: tokens.monoFamily,
                    minWidth: 0,
                    wordBreak: 'break-word',
                  }}
                >
                  {citationTag}
                </span>
              </div>
            ) : (
              <div aria-hidden="true" style={{ height: 4 }} />
            )}
          </TitaniumVault>

          {/* 右舱：PaperChamber 大字精排划词主舱 */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              flex: '1 1 66%',
              padding: '34px 44px',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                fontSize: quoteFontSize,
                fontWeight: 900,
                lineHeight: 1.4,
                color: paperInk,
                letterSpacing: '-0.01em',
                opacity: textP,
                wordBreak: 'break-word',
                textWrap: 'pretty',
              }}
            >
              {renderRichQuote()}
            </div>
          </PaperChamber>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

QuoteCiteShot.displayName = 'QuoteCiteShot';
