import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, TitaniumVault } from './bento';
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
 * 受控叙事母版 10：手绘圈 + 马克笔核心结论大字（MarkerStatementShot · Optical Bento 3.0）
 * BentoChassis + 全幅 TitaniumVault 金句舞台（衬线引号暗纹 + MarkerStroke 高饱和标注 + InkStamp）
 */
export const MarkerStatementShot: React.FC<MarkerStatementShotProps> = (props) => {
  const { shotId, theme, badgeLabel, lines, stamp } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const badgeP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);

  const maxLineLen = lines.reduce((max, line) => Math.max(max, line.text.length), 0);
  const lineFontSize =
    lines.length >= 3
      ? maxLineLen > 18
        ? 52
        : 64
      : maxLineLen > 22
        ? 56
        : maxLineLen > 16
          ? 68
          : maxLineLen > 12
            ? 84
            : 96;
  const subtextFontSize = lines.length >= 3 ? 28 : 32;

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
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={84}>
        <BentoChassis
          tokens={tokens}
          padding={14}
          style={{
            width: '88%',
            maxWidth: maxLineLen <= 12 ? 1160 : 1360,
            height: 'auto',
            maxHeight: '100%',
          }}
        >
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            borderColor={`color-mix(in srgb, ${tokens.accent} 42%, ${tokens.vaultBorder})`}
            watermark="”"
            borderRadius={24}
            style={{
              width: '100%',
              minHeight: stamp ? 228 : undefined,
              padding: '36px 52px',
              justifyContent: 'center',
              alignItems: 'flex-start',
              gap: 22,
            }}
          >
            {/* 左上角衬线大引号暗纹 */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: 30,
                top: 6,
                fontFamily: tokens.serifFamily,
                fontStyle: 'italic',
                fontSize: 170,
                lineHeight: 0.9,
                color: tokens.vaultWatermark,
                pointerEvents: 'none',
                userSelect: 'none',
              }}
            >
              “
            </div>

            {badgeLabel && (
              <div
                style={{
                  position: 'relative',
                  opacity: badgeP,
                  transform: `translateY(${((1 - badgeP) * 10).toFixed(2)}px)`,
                  maxWidth: '100%',
                }}
              >
                <BentoPill
                  tokens={tokens}
                  text={badgeLabel}
                  bg={tokens.vaultWellBg}
                  fg={tokens.accent}
                  borderColor={tokens.vaultWellBorder}
                  ledColor={tokens.accent}
                  ledGlow={tokens.accentGlow}
                  mono
                  style={{ whiteSpace: 'normal', flexShrink: 1 }}
                />
              </div>
            )}

            <div
              style={{
                position: 'relative',
                display: 'flex',
                flexDirection: 'column',
                gap: lines.length >= 3 ? 20 : 28,
                width: '100%',
                minWidth: 0,
                paddingRight: stamp ? 184 : 0,
                boxSizing: 'border-box',
              }}
            >
              {lines.map((line, idx) => {
                const p = interpolate(frame, [line.revealFrame, line.revealFrame + 14], [0, 1], CLAMP_OUT);
                return (
                  <div
                    key={`ln-${idx}`}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      minWidth: 0,
                      opacity: p,
                      transform: `translateY(${((1 - p) * 20).toFixed(2)}px)`,
                    }}
                  >
                    <div
                      style={{
                        fontSize: lineFontSize,
                        fontWeight: 900,
                        lineHeight: 1.22,
                        color: tokens.darkPanelText,
                        letterSpacing: '-0.02em',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {renderMarkedLine(line)}
                    </div>
                    {line.subtext && (
                      <div
                        style={{
                          fontSize: subtextFontSize,
                          fontWeight: 600,
                          lineHeight: 1.28,
                          letterSpacing: '0.04em',
                          color: tokens.darkPanelMuted,
                          fontFamily: tokens.monoFamily,
                          overflowWrap: 'anywhere',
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
              <div style={{ position: 'absolute', right: 32, bottom: 22 }}>
                <InkStamp
                  text={stamp.text}
                  subtext={stamp.subtext ?? 'TAKEAWAY'}
                  startFrame={stamp.revealFrame}
                  color={tokens.accent}
                  size={172}
                  rotateDeg={-10}
                />
              </div>
            )}
          </TitaniumVault>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

MarkerStatementShot.displayName = 'MarkerStatementShot';
