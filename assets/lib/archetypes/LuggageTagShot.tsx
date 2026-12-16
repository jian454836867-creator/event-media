import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault } from './bento';
import type { BaseArchetypeProps } from './types';

export interface LuggageTagItemSpec {
  readonly code: string;
  readonly title: string;
  readonly detail: string;
  readonly revealFrame: number;
}

export interface LuggageTagShotProps extends BaseArchetypeProps {
  /** 3 枚并列垂挂吊牌 */
  readonly tags: readonly [LuggageTagItemSpec, LuggageTagItemSpec, LuggageTagItemSpec];
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 39：挂绳吊牌标签卡（LuggageTagShot · Optical Bento 3.0）
 * 三枚切角金属孔吊牌 Bento（前两枚 PaperChamber × 第三枚焦点牌 TitaniumVault 明暗对比）
 */
export const LuggageTagShot: React.FC<LuggageTagShotProps> = (props) => {
  const { shotId, theme, tags } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  return (
    <ArchetypeStage {...props} component="LuggageTagShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
        <BentoChassis
          tokens={tokens}
          padding={14}
          gap={18}
          style={{
            width: '90%',
            maxWidth: 1400,
            height: 'auto',
            maxHeight: '100%',
          }}
        >
          <div
            style={{
              width: '100%',
              minWidth: 0,
              minHeight: 0,
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              alignItems: 'stretch',
              gap: 18,
            }}
          >
            {tags.map((tag, idx) => {
              const t = Math.max(0, frame - tag.revealFrame);
              const p = interpolate(frame, [tag.revealFrame, tag.revealFrame + 14], [0, 1], CLAMP_OUT);
              const swingDecay = t < 18 ? Math.max(0, 1 - t / 18) : 0;
              const rotDeg = Math.sin(t * 0.55 + idx) * 3.2 * swingDecay;
              const isFocalVault = idx === 2;

              const grommetHeader = (
                <div
                  style={{
                    position: 'relative',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    paddingBottom: 14,
                    borderBottom: `1px solid ${isFocalVault ? tokens.vaultWellBorder : tokens.surfaceBorder}`,
                    minWidth: 0,
                  }}
                >
                  <span
                    style={{
                      padding: '5px 16px',
                      borderRadius: 999,
                      background: isFocalVault ? tokens.accent : tokens.recessedWellBg,
                      color: isFocalVault ? tokens.accentInk : tokens.info,
                      fontSize: 26,
                      fontWeight: 900,
                      fontFamily: tokens.monoFamily,
                      lineHeight: 1.15,
                      minWidth: 0,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {tag.code}
                  </span>

                  {/* 拟真金属鸡眼吊牌孔 */}
                  <span
                    aria-hidden="true"
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 999,
                      background: tokens.canvasBg,
                      border: `3.5px solid ${isFocalVault ? tokens.accent : tokens.registrationTick}`,
                      boxShadow: isFocalVault ? `0 0 12px ${tokens.accentGlow}` : tokens.recessedWellShadow,
                      flexShrink: 0,
                    }}
                  />
                </div>
              );

              const chamferDecor = (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 400 40"
                  preserveAspectRatio="none"
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: 36,
                    pointerEvents: 'none',
                    overflow: 'visible',
                  }}
                >
                  <path
                    d="M 0 28 L 28 0 M 372 0 L 400 28"
                    stroke={isFocalVault ? tokens.accent : tokens.surfaceBorder}
                    strokeWidth="2"
                    fill="none"
                    opacity="0.7"
                  />
                </svg>
              );

              return (
                <div
                  key={`lt-${idx}`}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    minWidth: 0,
                    minHeight: 0,
                    opacity: p,
                    transformOrigin: 'top center',
                    transform: `translateY(${((1 - p) * -28).toFixed(2)}px) rotate(${rotDeg.toFixed(2)}deg)`,
                  }}
                >
                  {/* 顶部阳极金属挂绳与扣环 */}
                  <div
                    aria-hidden="true"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <div
                      style={{
                        width: 6,
                        height: 28,
                        borderRadius: 3,
                        background: isFocalVault ? tokens.accent : tokens.registrationTick,
                        boxShadow: isFocalVault ? `0 0 12px ${tokens.accentGlow}` : undefined,
                      }}
                    />
                    <div
                      style={{
                        width: 18,
                        height: 8,
                        borderRadius: 4,
                        background: isFocalVault ? tokens.accent : tokens.darkPanelAltBg,
                        border: `1px solid ${tokens.darkPanelBorder}`,
                        marginBottom: -2,
                        zIndex: 2,
                      }}
                    />
                  </div>

                  {isFocalVault ? (
                    <TitaniumVault
                      tokens={tokens}
                      topBeamColor={tokens.accent}
                      topBeamGlow={tokens.accentGlow}
                      glowColor={tokens.accentSoft}
                      borderColor={tokens.accent}
                      watermark={tag.code}
                      borderRadius={22}
                      style={{
                        width: '100%',
                        flex: 1,
                        padding: '26px 26px',
                        justifyContent: 'flex-start',
                        gap: 18,
                      }}
                    >
                      {chamferDecor}
                      {grommetHeader}
                      <div
                        style={{
                          fontSize: 36,
                          fontWeight: 900,
                          color: tokens.darkPanelText,
                          lineHeight: 1.24,
                          minWidth: 0,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {tag.title}
                      </div>
                      <div
                        style={{
                          fontSize: 27,
                          fontWeight: 600,
                          color: tokens.textSecondary,
                          lineHeight: 1.36,
                          minWidth: 0,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {tag.detail}
                      </div>
                    </TitaniumVault>
                  ) : (
                    <PaperChamber
                      tokens={tokens}
                      dots
                      borderRadius={22}
                      style={{
                        width: '100%',
                        flex: 1,
                        padding: '26px 26px',
                        justifyContent: 'flex-start',
                        gap: 18,
                      }}
                    >
                      {chamferDecor}
                      {grommetHeader}
                      <div
                        style={{
                          fontSize: 36,
                          fontWeight: 900,
                          color: paperInk,
                          lineHeight: 1.24,
                          minWidth: 0,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {tag.title}
                      </div>
                      <div
                        style={{
                          fontSize: 27,
                          fontWeight: 600,
                          color: paperMuted,
                          lineHeight: 1.36,
                          minWidth: 0,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {tag.detail}
                      </div>
                    </PaperChamber>
                  )}
                </div>
              );
            })}
          </div>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

LuggageTagShot.displayName = 'LuggageTagShot';
