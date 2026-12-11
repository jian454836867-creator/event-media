import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { InkStamp, MarkerStroke, type MarkerKind } from './primitives';
import type { BaseArchetypeProps } from './types';

export interface MarkerStatementLine {
  readonly text: string;
  readonly revealFrame: number;
  /** 可选需要加手绘强调的关键词（须为 text 子串） */
  readonly markWord?: string;
  readonly markKind?: MarkerKind;
  readonly markFrame?: number;
  /** 可选行下英文副注（字号锁定 28px） */
  readonly subtext?: string;
}

export interface MarkerStatementShotProps extends BaseArchetypeProps {
  /** 顶部小标（如 "NOTE · 核心结论"） */
  readonly badgeLabel?: string;
  /** 核心金句行（建议 2 行，每行 <= 14 中文字符） */
  readonly lines: readonly MarkerStatementLine[];
  /** 可选右下角印章 */
  readonly stamp?: {
    readonly text: string;
    readonly subtext?: string;
    readonly revealFrame: number;
  };
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 新受控叙事母版 10：手绘圈 + 马克笔核心结论大字（MarkerStatementShot）
 * 复刻 motionlib/odfx.js marker，彻底取代土味发布会大公式收尾页
 */
export const MarkerStatementShot: React.FC<MarkerStatementShotProps> = (props) => {
  const { shotId, theme, badgeLabel, lines, stamp } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const badgeP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);

  const renderMarkedLine = (line: MarkerStatementLine) => {
    if (!line.markWord) return line.text;
    const idx = line.text.indexOf(line.markWord);
    if (idx < 0) return line.text;
    const kind = line.markKind ?? 'highlight';
    const start = line.markFrame ?? line.revealFrame + 12;
    return (
      <>
        {line.text.slice(0, idx)}
        <MarkerStroke
          kind={kind}
          startFrame={start}
          color={kind === 'strike' ? tokens.danger : tokens.accent}
          textColorWhenHighlighted={tokens.accentInk}
        >
          {line.markWord}
        </MarkerStroke>
        {line.text.slice(idx + line.markWord.length)}
      </>
    );
  };

  return (
    <ArchetypeStage {...props} component="MarkerStatementShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={110}>
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'flex-start',
            gap: 28,
            boxSizing: 'border-box',
          }}
        >
          {badgeLabel && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 12,
                opacity: badgeP,
                transform: `translateY(${((1 - badgeP) * 10).toFixed(2)}px)`,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 3,
                  background: tokens.accent,
                  display: 'inline-block',
                }}
              />
              <span
                style={{
                  fontSize: 28,
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                  color: tokens.textSecondary,
                  fontFamily: tokens.monoFamily,
                }}
              >
                {badgeLabel}
              </span>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 26, width: '100%' }}>
            {lines.map((line, idx) => {
              const p = interpolate(frame, [line.revealFrame, line.revealFrame + 14], [0, 1], CLAMP_OUT);
              return (
                <div
                  key={`ln-${idx}`}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                    opacity: p,
                    transform: `translateY(${((1 - p) * 22).toFixed(2)}px)`,
                  }}
                >
                  <div
                    style={{
                      fontSize: 88,
                      fontWeight: 900,
                      lineHeight: 1.24,
                      color: tokens.textPrimary,
                      letterSpacing: '-0.02em',
                    }}
                  >
                    {renderMarkedLine(line)}
                  </div>
                  {line.subtext && (
                    <div
                      style={{
                        fontSize: 28,
                        fontWeight: 600,
                        letterSpacing: '0.06em',
                        color: tokens.textMuted,
                        fontFamily: tokens.monoFamily,
                      }}
                    >
                      {line.subtext}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {stamp && (
            <div style={{ position: 'absolute', right: 32, bottom: 24 }}>
              <InkStamp
                text={stamp.text}
                subtext={stamp.subtext ?? 'TAKEAWAY'}
                startFrame={stamp.revealFrame}
                color={tokens.accent}
                size={186}
                rotateDeg={-10}
              />
            </div>
          )}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

MarkerStatementShot.displayName = 'MarkerStatementShot';
