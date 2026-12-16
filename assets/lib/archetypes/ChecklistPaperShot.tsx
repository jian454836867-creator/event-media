import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import { InkStamp, MarkerStroke } from './primitives';
import type { BaseArchetypeProps } from './types';

export interface ChecklistItemSpec {
  readonly text: string;
  readonly state: 'yes' | 'no' | 'pending';
  /** 勾/叉绘制触发帧 */
  readonly markFrame: number;
  /** 可选右侧步骤短标（如 "STEP 1"） */
  readonly meta?: string;
}

export interface ChecklistPaperShotProps extends BaseArchetypeProps {
  /** 纸面左上角编号/标题（如 "事实核查清单"） */
  readonly sheetTitle: string;
  /** 纸面右上角小标（如 "DOSSIER · P.01"） */
  readonly sheetTag?: string;
  /** 清单行（建议 3-4 行） */
  readonly items: readonly ChecklistItemSpec[];
  /** 可选右下角墨迹盖章 */
  readonly stamp?: {
    readonly text: string;
    readonly subtext?: string;
    readonly revealFrame: number;
    readonly tone?: 'positive' | 'danger' | 'accent';
  };
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 9：Optical Bento 3.0 黑钛卷宗眉栏 × 点阵核查清单舱（ChecklistPaperShot）
 */
export const ChecklistPaperShot: React.FC<ChecklistPaperShotProps> = (props) => {
  const { shotId, theme, sheetTitle, sheetTag, items, stamp } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const paperP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const stampColor =
    stamp?.tone === 'positive'
      ? tokens.positive
      : stamp?.tone === 'accent'
        ? tokens.accent
        : tokens.stampColor;

  const count = items.length;
  const dense = count >= 5;
  const isCompact = count <= 3;
  const rowFontSize = dense ? 31 : isCompact ? 40 : 36;
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  return (
    <ArchetypeStage {...props} component="ChecklistPaperShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={80}>
        <BentoChassis
          tokens={tokens}
          padding={dense ? 10 : 12}
          gap={dense ? 10 : 14}
          style={{
            width: isCompact ? '86%' : '90%',
            maxWidth: isCompact ? 1300 : 1400,
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
            opacity: paperP,
            transform: `translateY(${((1 - paperP) * 20).toFixed(2)}px)`,
          }}
        >
          {/* 顶部 TitaniumVault 卷宗眉栏 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            borderRadius={20}
            style={{
              flexShrink: 0,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: dense ? '13px 28px' : isCompact ? '20px 34px' : '16px 30px',
              gap: 20,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
              <VectorIcon name="shield" color={tokens.accent} size={dense ? 28 : 34} />
              <div
                style={{
                  fontSize: dense ? 33 : isCompact ? 40 : 38,
                  fontWeight: 900,
                  lineHeight: 1.22,
                  color: tokens.darkPanelText,
                  minWidth: 0,
                  wordBreak: 'break-word',
                }}
              >
                {sheetTitle}
              </div>
            </div>

            {sheetTag && (
              <BentoPill
                tokens={tokens}
                text={sheetTag}
                bg={tokens.vaultWellBg}
                fg={tokens.accent}
                borderColor={tokens.vaultWellBorder}
                ledColor={tokens.accent}
                ledGlow={tokens.accentGlow}
                mono
                style={{ whiteSpace: 'normal', flexShrink: 1 }}
              />
            )}
          </TitaniumVault>

          {/* 下方 PaperChamber 点阵核查清单 */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              minHeight: stamp ? 196 : undefined,
              padding: dense ? '14px 26px' : isCompact ? '24px 32px' : '20px 30px',
              justifyContent: 'center',
              gap: dense ? 8 : isCompact ? 16 : 12,
            }}
          >
            {items.map((item, idx) => {
              const rowIn = interpolate(frame, [6 + idx * 5, 16 + idx * 5], [0, 1], CLAMP_OUT);
              const markP = interpolate(frame, [item.markFrame, item.markFrame + 12], [0, 1], CLAMP_OUT);
              const isNo = item.state === 'no';
              const isYes = item.state === 'yes';
              const marked = markP > 0.5;

              const badgeBg =
                isYes && marked
                  ? tokens.positiveSoft
                  : isNo && marked
                    ? tokens.dangerSoft
                    : tokens.accentSoft;
              const badgeBorder =
                isYes && marked
                  ? tokens.positive
                  : isNo && marked
                    ? tokens.danger
                    : tokens.surfaceBorder;
              const clearForStamp = Boolean(stamp) && idx >= items.length - 2;
              const badgeBoxSize = dense ? 38 : isCompact ? 52 : 46;
              const badgeIconSize = dense ? 23 : isCompact ? 30 : 27;

              return (
                <div
                  key={`chk-${idx}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 18,
                    padding: dense ? '9px 18px' : isCompact ? '19px 26px' : '14px 24px',
                    paddingRight: clearForStamp ? (dense ? 198 : 210) : dense ? 18 : isCompact ? 26 : 24,
                    borderRadius: isCompact ? 18 : 15,
                    background: tokens.recessedWellBg,
                    boxShadow: tokens.recessedWellShadow,
                    border: `1.5px solid ${badgeBorder}`,
                    opacity: rowIn,
                    minWidth: 0,
                    minHeight: 0,
                    boxSizing: 'border-box',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 18, minWidth: 0, flex: 1 }}>
                    {/* 精致矢量勾叉徽章 */}
                    <div
                      aria-hidden="true"
                      style={{
                        width: badgeBoxSize,
                        height: badgeBoxSize,
                        borderRadius: isCompact ? 14 : 11,
                        background: badgeBg,
                        border: `1.5px solid ${badgeBorder}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 32 32"
                        width={badgeIconSize}
                        height={badgeIconSize}
                        style={{ overflow: 'visible' }}
                      >
                        {isYes && markP > 0.02 && (
                          <path
                            d="M 6 17 L 13 24 L 26 9"
                            fill="none"
                            stroke={tokens.positive}
                            strokeWidth="4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeDasharray="36"
                            strokeDashoffset={(36 * (1 - markP)).toFixed(2)}
                          />
                        )}
                        {isNo && markP > 0.02 && (
                          <g stroke={tokens.danger} strokeWidth="4" strokeLinecap="round" opacity={markP}>
                            <line x1="8" y1="8" x2="24" y2="24" />
                            <line x1="24" y1="8" x2="8" y2="24" />
                          </g>
                        )}
                        {item.state === 'pending' && (
                          <circle cx="16" cy="16" r="5" fill={tokens.accent} opacity={0.4 + 0.6 * markP} />
                        )}
                      </svg>
                    </div>

                    <div
                      style={{
                        fontSize: rowFontSize,
                        fontWeight: 900,
                        lineHeight: 1.28,
                        color: isNo && marked ? paperMuted : paperInk,
                        minWidth: 0,
                        wordBreak: 'break-word',
                      }}
                    >
                      {isNo ? (
                        <MarkerStroke kind="strike" startFrame={item.markFrame} color={tokens.danger}>
                          {item.text}
                        </MarkerStroke>
                      ) : item.state === 'pending' ? (
                        <MarkerStroke
                          kind="highlight"
                          startFrame={item.markFrame}
                          color={tokens.accent}
                          textColorWhenHighlighted={tokens.accentInk}
                        >
                          {item.text}
                        </MarkerStroke>
                      ) : (
                        item.text
                      )}
                    </div>
                  </div>

                  {item.meta && (
                    <div
                      style={{
                        padding: dense ? '4px 12px' : isCompact ? '7px 18px' : '6px 16px',
                        borderRadius: isCompact ? 11 : 9,
                        background: tokens.surfaceBg,
                        border: `1px solid ${tokens.surfaceBorder}`,
                        fontSize: dense ? 26 : isCompact ? 30 : 28,
                        fontWeight: 800,
                        lineHeight: 1.2,
                        color: paperMuted,
                        fontFamily: tokens.monoFamily,
                        flexShrink: 0,
                      }}
                    >
                      {item.meta}
                    </div>
                  )}
                </div>
              );
            })}

            {stamp && (
              <div style={{ position: 'absolute', right: 26, bottom: 20, pointerEvents: 'none' }}>
                <InkStamp
                  text={stamp.text}
                  subtext={stamp.subtext ?? 'VERIFIED'}
                  startFrame={stamp.revealFrame}
                  color={stampColor}
                  size={dense ? 148 : 162}
                  rotateDeg={-12}
                />
              </div>
            )}
          </PaperChamber>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

ChecklistPaperShot.displayName = 'ChecklistPaperShot';
