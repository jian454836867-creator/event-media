import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface CardGlitchDemoShotProps extends BaseArchetypeProps {
  /** 演示卡片文案（如 "核心论点卡"） */
  readonly cardText: string;
  /** 三项常见故障标签 */
  readonly faultLabels: readonly [string, string, string];
  /** 恢复正常的帧号（默认 52） */
  readonly restoreFrame?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 36：Optical Bento 3.0 左黑钛青红微像散病灶靶卡 × 右三枚精密诊断分舱（CardGlitchDemoShot）
 */
export const CardGlitchDemoShot: React.FC<CardGlitchDemoShotProps> = (props) => {
  const { shotId, theme, cardText, faultLabels, restoreFrame = 52 } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const restored = frame >= restoreFrame;
  const phase = restored ? 3 : frame < 18 ? 0 : frame < 35 ? 1 : 2;
  const p = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);

  const specimenFontSize = cardText.length > 18 ? 44 : 56;
  const activeFaultText = faultLabels[Math.min(2, phase)];
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  return (
    <ArchetypeStage {...props} component="CardGlitchDemoShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          style={{
            width: '88%',
            maxWidth: 1360,
            height: 'auto',
            maxHeight: '100%',
            alignItems: 'stretch',
            opacity: p,
            transform: `translateY(${((1 - p) * 14).toFixed(2)}px)`,
          }}
        >
          {/* 左舱：TitaniumVault 青红微像散病灶靶卡 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={restored ? tokens.positive : tokens.danger}
            topBeamGlow={restored ? tokens.positiveGlow : tokens.dangerGlow}
            glowColor={restored ? tokens.positiveSoft : tokens.dangerSoft}
            borderColor={restored ? tokens.positive : tokens.danger}
            watermark={restored ? 'PASS' : 'ERR'}
            style={{
              flex: '1.2 1 0%',
              padding: '26px 32px',
              justifyContent: 'center',
              gap: 18,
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
                icon={restored ? 'shield' : 'alert'}
                text={restored ? 'SPECIMEN · STANDARD' : `FAULT · 0${phase + 1} / 03`}
                bg={restored ? tokens.positiveSoft : tokens.dangerSoft}
                fg={restored ? tokens.positive : tokens.danger}
                borderColor={restored ? tokens.positive : tokens.danger}
                mono
              />
            </div>

            {/* 中心青红微像散靶卡观察井 */}
            <div
              style={{
                position: 'relative',
                minHeight: 0,
                borderRadius: 18,
                background: tokens.darkPanelBg,
                border: `1.5px solid ${restored ? tokens.positive : tokens.vaultWellBorder}`,
                padding: '28px 32px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 20,
              }}
            >
              {/* 青红微像散病灶虚影层（恢复后清零） */}
              {!restored && (
                <>
                  <div
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      inset: 22,
                      borderRadius: 16,
                      border: `2px solid ${tokens.glitchCyan}`,
                      opacity: 0.45,
                      transform: `translate(${phase === 2 ? -8 : -5}px, -4px)`,
                      pointerEvents: 'none',
                    }}
                  />
                  <div
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      inset: 22,
                      borderRadius: 16,
                      border: `2px solid ${tokens.glitchRed}`,
                      opacity: 0.48,
                      transform: `translate(${phase === 2 ? 8 : 5}px, 4px)`,
                      pointerEvents: 'none',
                    }}
                  />
                </>
              )}

              <div
                style={{
                  position: 'relative',
                  fontSize: specimenFontSize,
                  fontWeight: 900,
                  lineHeight: 1.28,
                  color: restored
                    ? tokens.darkPanelText
                    : phase === 0
                      ? tokens.glitchRed
                      : tokens.darkPanelText,
                  letterSpacing: phase === 1 && !restored ? '-0.06em' : '0em',
                  textShadow: !restored
                    ? `-3px 0 0 color-mix(in srgb, ${tokens.glitchCyan} 46%, transparent), 3px 0 0 color-mix(in srgb, ${tokens.glitchRed} 46%, transparent)`
                    : 'none',
                  textAlign: 'center',
                  wordBreak: 'break-word',
                }}
              >
                {cardText}
              </div>

              <div
                style={{
                  padding: '8px 22px',
                  borderRadius: 999,
                  background: restored ? tokens.positiveSoft : tokens.dangerSoft,
                  border: `1.5px solid ${restored ? tokens.positive : tokens.danger}`,
                  color: restored ? tokens.positive : tokens.danger,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  fontSize: 27,
                  fontWeight: 900,
                  lineHeight: 1.25,
                }}
              >
                <VectorIcon
                  name={restored ? 'check' : 'cross'}
                  color={restored ? tokens.positive : tokens.danger}
                  size={24}
                />
                <span>{restored ? '已恢复标准规范' : activeFaultText}</span>
              </div>
            </div>
          </TitaniumVault>

          {/* 右侧：三枚精密诊断分舱 */}
          <div
            style={{
              flex: '0.8 1 0%',
              minWidth: 0,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              gap: 12,
            }}
          >
            {faultLabels.map((lbl, idx) => {
              const active = !restored && phase === idx;
              const codeStr = `0${idx + 1}`;

              if (active) {
                return (
                  <TitaniumVault
                    key={`fl-${idx}`}
                    tokens={tokens}
                    topBeamColor={tokens.danger}
                    topBeamGlow={tokens.dangerGlow}
                    glowColor={tokens.dangerSoft}
                    borderColor={tokens.danger}
                    borderRadius={20}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '18px 24px',
                      gap: 16,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                      <div
                        style={{
                          padding: '5px 12px',
                          borderRadius: 10,
                          background: tokens.danger,
                          color: tokens.maskWhite,
                          fontSize: 26,
                          fontWeight: 900,
                          fontFamily: tokens.monoFamily,
                          flexShrink: 0,
                        }}
                      >
                        {codeStr}
                      </div>
                      <span
                        style={{
                          fontSize: 29,
                          fontWeight: 900,
                          lineHeight: 1.26,
                          color: tokens.darkPanelText,
                          wordBreak: 'break-word',
                        }}
                      >
                        {lbl}
                      </span>
                    </div>

                    <VectorIcon name="alert" color={tokens.danger} size={28} />
                  </TitaniumVault>
                );
              }

              return (
                <PaperChamber
                  key={`fl-${idx}`}
                  tokens={tokens}
                  dots={restored}
                  borderColor={restored ? tokens.positive : tokens.surfaceBorder}
                  borderRadius={20}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '18px 24px',
                    gap: 16,
                    opacity: !restored && idx > phase ? 0.68 : 1,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                    <div
                      style={{
                        padding: '5px 12px',
                        borderRadius: 10,
                        background: restored ? tokens.positiveSoft : tokens.recessedWellBg,
                        border: `1px solid ${restored ? tokens.positive : tokens.surfaceBorder}`,
                        color: restored ? tokens.positive : paperMuted,
                        fontSize: 26,
                        fontWeight: 900,
                        fontFamily: tokens.monoFamily,
                        flexShrink: 0,
                      }}
                    >
                      {codeStr}
                    </div>
                    <span
                      style={{
                        fontSize: 29,
                        fontWeight: 800,
                        lineHeight: 1.26,
                        color: restored ? paperInk : paperMuted,
                        wordBreak: 'break-word',
                      }}
                    >
                      {lbl}
                    </span>
                  </div>

                  <VectorIcon
                    name={restored ? 'check' : 'clock'}
                    color={restored ? tokens.positive : paperMuted}
                    size={26}
                  />
                </PaperChamber>
              );
            })}
          </div>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

CardGlitchDemoShot.displayName = 'CardGlitchDemoShot';
