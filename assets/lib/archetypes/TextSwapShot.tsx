import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault } from './bento';
import { MarkerStroke } from './primitives';
import type { BaseArchetypeProps } from './types';

export type TextSwapMode = 'expand' | 'retype';

export interface TextSwapShotProps extends BaseArchetypeProps {
  /** 替换前的短文案 */
  readonly beforeText: string;
  /** 替换后的长文案 */
  readonly afterText: string;
  /** 切换触发帧（默认 24） */
  readonly swapFrame?: number;
  /** 底部适配说明 */
  readonly note?: string;
  /** 动效模式：'expand' 为原版容器扩宽替换，'retype' 为打字机误删重打（默认 'expand'） */
  readonly mode?: TextSwapMode;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const CLAMP_LINEAR = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
} as const;

/**
 * 受控叙事母版 37：Optical Bento 3.0 上层光学纸划除旧公关口径 → 下层黑钛补齐前提真相主舱（TextSwapShot）
 */
export const TextSwapShot: React.FC<TextSwapShotProps> = (props) => {
  const {
    shotId,
    duration,
    theme,
    beforeText,
    afterText,
    swapFrame = 24,
    note = '自动扩宽 · 绝不压字出框',
    mode = 'expand',
  } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  const enterP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);

  if (mode === 'retype') {
    const beforeChars = Array.from(beforeText);
    const afterChars = Array.from(afterText);

    const t1Start = 2;
    const t1Dur = Math.max(8, Math.min(beforeChars.length * 2, Math.max(10, swapFrame - 10)));
    const pauseStart = t1Start + t1Dur;
    const deleteStart = Math.max(swapFrame, pauseStart + 12);
    const delDur = Math.max(8, Math.min(Math.ceil(beforeChars.length * 1.5), 18));
    const deleteEnd = deleteStart + delDur;
    const retypeStart = deleteEnd + 3;
    const maxType2Budget = Math.max(12, duration - retypeStart - 30);
    const t2Dur = Math.max(10, Math.min(Math.ceil(afterChars.length * 1.8), maxType2Budget));
    const retypeEnd = retypeStart + t2Dur;

    const typedBefore = Math.round(
      interpolate(frame, [t1Start, pauseStart], [0, beforeChars.length], CLAMP_LINEAR),
    );
    const deletedBefore = Math.round(
      interpolate(frame, [deleteStart, deleteEnd], [0, beforeChars.length], CLAMP_LINEAR),
    );
    const typedAfter = Math.round(
      interpolate(frame, [retypeStart, retypeEnd], [0, afterChars.length], CLAMP_LINEAR),
    );

    const inRetypePhase = frame >= retypeStart;
    const isStruck = frame >= deleteStart;
    const shownText = inRetypePhase
      ? afterChars.slice(0, typedAfter).join('')
      : beforeChars.slice(0, Math.max(0, typedBefore - deletedBefore)).join('');

    const isPausing = frame >= pauseStart && frame < deleteStart;
    const caretVisible = !isPausing || Math.floor((frame - pauseStart) / 4) % 2 === 0;

    const pillP = interpolate(frame, [retypeEnd, retypeEnd + 12], [0, 1], CLAMP_OUT);
    const maxLen = Math.max(beforeChars.length, afterChars.length);
    const textFontSize = maxLen > 42 ? 34 : maxLen > 24 ? 40 : 46;
    const upperSize = beforeChars.length > 30 ? 31 : 36;

    return (
      <ArchetypeStage {...props} component="TextSwapShot" contractProps={props}>
        <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={84}>
          <BentoChassis
            tokens={tokens}
            style={{
              width: '86%',
              maxWidth: 1260,
              height: 'auto',
              maxHeight: '100%',
              flexDirection: 'column',
              opacity: enterP,
              transform: `translateY(${((1 - enterP) * 14).toFixed(2)}px)`,
            }}
          >
            {/* 上层 PaperChamber：划除旧公关口径 */}
            <PaperChamber
              tokens={tokens}
              dots
              style={{
                padding: '20px 32px',
                justifyContent: 'center',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <BentoPill
                  tokens={tokens}
                  icon={isStruck ? 'cross' : 'doc'}
                  text={isStruck ? 'REVOKED · 旧口径' : 'CLAIM · 原始表述'}
                  bg={isStruck ? tokens.dangerSoft : tokens.infoSoft}
                  fg={isStruck ? tokens.danger : tokens.info}
                  borderColor={isStruck ? tokens.danger : tokens.info}
                  mono
                />
              </div>

              <div
                style={{
                  fontSize: upperSize,
                  fontWeight: 800,
                  lineHeight: 1.32,
                  color: isStruck ? paperMuted : paperInk,
                  wordBreak: 'break-word',
                }}
              >
                <MarkerStroke kind="strike" startFrame={deleteStart} color={tokens.danger}>
                  {beforeText}
                </MarkerStroke>
              </div>
            </PaperChamber>

            {/* 下层 TitaniumVault：补齐前提真相主舱 */}
            <TitaniumVault
              tokens={tokens}
              topBeamColor={inRetypePhase ? tokens.accent : tokens.info}
              topBeamGlow={inRetypePhase ? tokens.accentGlow : tokens.infoGlow}
              glowColor={inRetypePhase ? tokens.accentSoft : tokens.infoSoft}
              borderColor={inRetypePhase ? tokens.accent : tokens.vaultBorder}
              watermark="FACT"
              style={{
                padding: '22px 32px',
                justifyContent: 'center',
                gap: 16,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 14,
                  flexWrap: 'wrap',
                }}
              >
                <BentoPill
                  tokens={tokens}
                  icon={inRetypePhase ? 'check' : 'clock'}
                  text={inRetypePhase ? 'VERIFIED · 补齐前提' : 'RETYPING · 核验重校'}
                  bg={inRetypePhase ? tokens.accent : tokens.vaultWellBg}
                  fg={inRetypePhase ? tokens.accentInk : tokens.textSecondary}
                  borderColor={inRetypePhase ? tokens.accent : tokens.vaultWellBorder}
                  mono
                />

                <BentoPill
                  tokens={tokens}
                  text={note}
                  bg={tokens.vaultWellBg}
                  fg={tokens.accent}
                  borderColor={tokens.accent}
                  ledColor={tokens.accent}
                  ledGlow={tokens.accentGlow}
                  style={{ whiteSpace: 'normal', flexShrink: 1 }}
                />
              </div>

              <div
                style={{
                  minHeight: 104,
                  borderRadius: 18,
                  background:
                    pillP > 0.01
                      ? `color-mix(in srgb, ${tokens.accentSoft} ${Math.round(pillP * 100)}%, ${tokens.darkPanelBg})`
                      : tokens.darkPanelBg,
                  border: `2px solid ${
                    pillP > 0.01
                      ? tokens.accent
                      : inRetypePhase
                        ? tokens.accent
                        : tokens.vaultWellBorder
                  }`,
                  padding: '20px 30px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    fontSize: textFontSize,
                    fontWeight: 900,
                    lineHeight: 1.34,
                    color: tokens.darkPanelText,
                    wordBreak: 'break-word',
                  }}
                >
                  <span>{shownText || '\u00A0'}</span>
                  {caretVisible && (
                    <span
                      aria-hidden="true"
                      style={{
                        display: 'inline-block',
                        width: 6,
                        height: Math.round(textFontSize * 0.92),
                        marginLeft: 8,
                        borderRadius: 3,
                        background: inRetypePhase ? tokens.accent : tokens.info,
                        verticalAlign: 'text-bottom',
                      }}
                    />
                  )}
                </div>
              </div>
            </TitaniumVault>
          </BentoChassis>
        </ShotFrame>
      </ArchetypeStage>
    );
  }

  const p = interpolate(frame, [swapFrame, swapFrame + 18], [0, 1], CLAMP_OUT);
  const widthPct = interpolate(p, [0, 1], [62, 100]);
  const showAfter = frame >= swapFrame + 4;
  const activeText = showAfter ? afterText : beforeText;
  const activeFontSize = activeText.length > 44 ? 34 : activeText.length > 26 ? 40 : 46;
  const upperFontSize = beforeText.length > 30 ? 31 : 36;

  return (
    <ArchetypeStage {...props} component="TextSwapShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={84}>
        <BentoChassis
          tokens={tokens}
          style={{
            width: '86%',
            maxWidth: 1260,
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
            opacity: enterP,
            transform: `translateY(${((1 - enterP) * 14).toFixed(2)}px)`,
          }}
        >
          {/* 上层 PaperChamber：划除旧公关口径 */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              padding: '20px 32px',
              justifyContent: 'center',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <BentoPill
                tokens={tokens}
                icon={showAfter ? 'cross' : 'doc'}
                text={showAfter ? 'REVOKED · 旧口径' : 'CLAIM · 原始表述'}
                bg={showAfter ? tokens.dangerSoft : tokens.infoSoft}
                fg={showAfter ? tokens.danger : tokens.info}
                borderColor={showAfter ? tokens.danger : tokens.info}
                mono
              />
            </div>

            <div
              style={{
                fontSize: upperFontSize,
                fontWeight: 800,
                lineHeight: 1.32,
                color: showAfter ? paperMuted : paperInk,
                wordBreak: 'break-word',
              }}
            >
              <MarkerStroke kind="strike" startFrame={swapFrame} color={tokens.danger}>
                {beforeText}
              </MarkerStroke>
            </div>
          </PaperChamber>

          {/* 下层 TitaniumVault：弹性扩宽补齐前提真相主舱 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={showAfter ? tokens.accent : tokens.info}
            topBeamGlow={showAfter ? tokens.accentGlow : tokens.infoGlow}
            glowColor={showAfter ? tokens.accentSoft : tokens.infoSoft}
            borderColor={showAfter ? tokens.accent : tokens.vaultBorder}
            watermark="FACT"
            style={{
              padding: '22px 32px',
              justifyContent: 'center',
              gap: 16,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
                flexWrap: 'wrap',
              }}
            >
              <BentoPill
                tokens={tokens}
                icon={showAfter ? 'check' : 'clock'}
                text={showAfter ? 'VERIFIED · 补齐前提' : 'PENDING · 待核验'}
                bg={showAfter ? tokens.accent : tokens.vaultWellBg}
                fg={showAfter ? tokens.accentInk : tokens.textSecondary}
                borderColor={showAfter ? tokens.accent : tokens.vaultWellBorder}
                mono
              />

              <BentoPill
                tokens={tokens}
                text={note}
                bg={tokens.vaultWellBg}
                fg={tokens.accent}
                borderColor={tokens.accent}
                ledColor={tokens.accent}
                ledGlow={tokens.accentGlow}
                style={{ whiteSpace: 'normal', flexShrink: 1 }}
              />
            </div>

            <div
              style={{
                minHeight: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <div
                style={{
                  width: `${widthPct.toFixed(1)}%`,
                  minHeight: 104,
                  borderRadius: 18,
                  background: showAfter ? tokens.vaultWellBg : tokens.darkPanelBg,
                  border: `2px solid ${showAfter ? tokens.accent : tokens.vaultWellBorder}`,
                  boxShadow: showAfter ? `0 0 26px ${tokens.accentSoft}` : 'none',
                  padding: '20px 30px',
                  boxSizing: 'border-box',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    fontSize: activeFontSize,
                    fontWeight: 900,
                    lineHeight: 1.34,
                    color: showAfter ? tokens.darkPanelText : tokens.textSecondary,
                    wordBreak: 'break-word',
                  }}
                >
                  {activeText}
                </div>
              </div>
            </div>
          </TitaniumVault>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

TextSwapShot.displayName = 'TextSwapShot';
