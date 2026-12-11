import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { MarkerStroke } from './primitives';
import type { BaseArchetypeProps } from './types';

export interface QuoteCiteShotProps extends BaseArchetypeProps {
  /** 引述原话正文（建议 25-60 字） */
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
 * 新受控叙事母版 7：权威原话引语卡（QuoteCiteShot）
 * 复刻 motionlib/zhangfei_apec.js zfcite：大双引号 + 暖白/高对比纸卡 + 划词下划线 + 署名出处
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

  return (
    <ArchetypeStage {...props} component="QuoteCiteShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={112}>
        <div
          style={{
            width: '100%',
            height: '88%',
            borderRadius: 26,
            background: tokens.paperBg,
            color: tokens.paperInk,
            border: `2px solid color-mix(in srgb, ${tokens.paperInk} 10%, transparent)`,
            boxShadow: tokens.shadowLg,
            padding: '48px 64px 40px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxSizing: 'border-box',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 20).toFixed(2)}px)`,
            overflow: 'hidden',
          }}
        >
          {/* 顶部装饰大引号 + 原话正文 */}
          <div style={{ display: 'flex', gap: 24, alignItems: 'flex-start', opacity: textP }}>
            <svg
              aria-hidden="true"
              viewBox="0 0 80 64"
              width="72"
              height="58"
              style={{ flexShrink: 0, marginTop: 8 }}
            >
              <path
                d="M 8 56 L 8 30 C 8 14, 18 6, 34 6 L 34 18 C 26 18, 22 22, 22 30 L 34 30 L 34 56 Z M 46 56 L 46 30 C 46 14, 56 6, 72 6 L 72 18 C 64 18, 60 22, 60 30 L 72 30 L 72 56 Z"
                fill={tokens.accent}
              />
            </svg>
            <div
              style={{
                fontSize: 48,
                fontWeight: 900,
                lineHeight: 1.42,
                color: tokens.paperInk,
                letterSpacing: '-0.01em',
              }}
            >
              {renderRichQuote()}
            </div>
          </div>

          {/* 底部署名与出处 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 24,
              paddingTop: 22,
              borderTop: `2px solid color-mix(in srgb, ${tokens.paperInk} 8%, transparent)`,
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 0 }}>
              <div
                aria-hidden="true"
                style={{ width: 40, height: 5, borderRadius: 3, background: tokens.accent, flexShrink: 0 }}
              />
              <div style={{ fontSize: 30, fontWeight: 900, color: tokens.paperInk, whiteSpace: 'nowrap' }}>
                {speaker}
              </div>
              {roleTitle && (
                <div
                  style={{
                    fontSize: 26,
                    fontWeight: 600,
                    color: tokens.paperInkMuted,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {roleTitle}
                </div>
              )}
            </div>
            {citationTag && (
              <div
                style={{
                  fontSize: 26,
                  fontWeight: 700,
                  color: tokens.paperInkMuted,
                  fontFamily: tokens.monoFamily,
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {citationTag}
              </div>
            )}
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

QuoteCiteShot.displayName = 'QuoteCiteShot';
