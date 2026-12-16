import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault } from './bento';
import type { BaseArchetypeProps } from './types';

export interface TitleDemoteShotProps extends BaseArchetypeProps {
  /** 章节标签（如 "CHAPTER 01" / "核心机制"） */
  readonly chapterTag: string;
  /** 开场居中大标题，降格后收缩为左上角节标签（72px → 34px） */
  readonly bigTitle: string;
  /** 降格后下方编辑部白卡主标题 */
  readonly bodyHeading: string;
  /** 降格后下方白卡核心要点（建议 2–3 条，30px） */
  readonly bodyPoints: readonly string[];
  /** 开始从居中大标题降格为左上角节标签的帧号（默认 26） */
  readonly demoteFrame?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const CLAMP_DEMOTE = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.bezier(0.6, 0, 0.18, 1),
} as const;

/**
 * 受控叙事母版：大标题降格为节标签（TitleDemoteShot · Optical Bento 3.0）
 * 顶部 TitaniumVault 章节主梁（开场居中展示，至 demoteFrame 平滑归位顶梁）
 * + 发光导引脊柱串联下方三座编号 PaperChamber 要点分舱
 */
export const TitleDemoteShot: React.FC<TitleDemoteShotProps> = (props) => {
  const {
    shotId,
    theme,
    chapterTag,
    bigTitle,
    bodyHeading,
    bodyPoints,
    demoteFrame = 26,
  } = props;

  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const introP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const demoteP = interpolate(frame, [demoteFrame, demoteFrame + 22], [0, 1], CLAMP_DEMOTE);
  const cardP = interpolate(frame, [demoteFrame + 10, demoteFrame + 26], [0, 1], CLAMP_OUT);

  const startFontSize = bigTitle.length > 22 ? 44 : 56;
  const titleFontSize = interpolate(demoteP, [0, 1], [startFontSize, 32]);
  const beamOffsetY = interpolate(demoteP, [0, 1], [72, 0]) + (1 - introP) * 16;

  const visiblePoints = bodyPoints.slice(0, 3);
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;

  return (
    <ArchetypeStage {...props} hideHeader component="TitleDemoteShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={116} bottom={180} padX={80}>
        <BentoChassis
          tokens={tokens}
          padding={14}
          gap={14}
          style={{
            width: '88%',
            maxWidth: 1360,
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
            justifyContent: 'flex-start',
            opacity: introP,
          }}
        >
          {/* 顶部 TitaniumVault 章节主梁（开场居中压场，降格后落位顶梁） */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            borderColor={`color-mix(in srgb, ${tokens.accent} 48%, ${tokens.vaultBorder})`}
            borderRadius={22}
            style={{
              padding: '18px 28px',
              gap: 12,
              flexShrink: 0,
              transform: `translateY(${beamOffsetY.toFixed(2)}px)`,
              zIndex: 3,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                minWidth: 0,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  minWidth: 0,
                  flex: 1,
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 999,
                    background: tokens.accent,
                    boxShadow: `0 0 12px ${tokens.accentGlow}`,
                    flexShrink: 0,
                  }}
                />
                <div
                  style={{
                    fontSize: Number(titleFontSize.toFixed(2)),
                    fontWeight: 900,
                    lineHeight: 1.2,
                    letterSpacing: '-0.015em',
                    color: tokens.darkPanelText,
                    minWidth: 0,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {bigTitle}
                </div>
              </div>

              <BentoPill
                tokens={tokens}
                text={chapterTag}
                bg={tokens.accent}
                fg={tokens.accentInk}
                mono
                style={{ whiteSpace: 'normal', flexShrink: 0 }}
              />
            </div>

            {cardP > 0.01 && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  paddingTop: 10,
                  borderTop: `1px solid ${tokens.vaultWellBorder}`,
                  opacity: cardP,
                  minWidth: 0,
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 24,
                    height: 4,
                    borderRadius: 999,
                    background: tokens.accent,
                    flexShrink: 0,
                  }}
                />
                <div
                  style={{
                    fontSize: 28,
                    fontWeight: 800,
                    lineHeight: 1.26,
                    color: tokens.accent,
                    minWidth: 0,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {bodyHeading}
                </div>
              </div>
            )}
          </TitaniumVault>

          {/* 下方发光导引脊柱 + 三座编号 PaperChamber 要点分舱 */}
          {cardP > 0.01 && (
            <div
              style={{
                position: 'relative',
                minHeight: 0,
                minWidth: 0,
                display: 'flex',
                gap: 16,
                opacity: cardP,
                transform: `translateY(${((1 - cardP) * 20).toFixed(2)}px)`,
              }}
            >
              {/* 左侧发光导引脊柱 */}
              <div
                aria-hidden="true"
                style={{
                  position: 'relative',
                  width: 34,
                  flexShrink: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'space-around',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    top: -14,
                    bottom: 24,
                    left: '50%',
                    width: 3,
                    transform: 'translateX(-50%)',
                    borderRadius: 999,
                    background: `linear-gradient(180deg, ${tokens.accent} 0%, ${tokens.info} 100%)`,
                    boxShadow: `0 0 14px ${tokens.accentGlow}`,
                  }}
                />
                {visiblePoints.map((_, idx) => (
                  <div
                    key={`spine-node-${idx}`}
                    style={{
                      position: 'relative',
                      width: 16,
                      height: 16,
                      borderRadius: 999,
                      background: tokens.accent,
                      border: `3px solid ${tokens.darkPanelBg}`,
                      boxShadow: `0 0 14px ${tokens.accentGlow}`,
                    }}
                  />
                ))}
              </div>

              {/* 三座编号 PaperChamber 要点分舱 */}
              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  minWidth: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                {visiblePoints.map((point, idx) => {
                  const pointStart = demoteFrame + 14 + idx * 5;
                  const pointP = interpolate(frame, [pointStart, pointStart + 14], [0, 1], CLAMP_OUT);

                  return (
                    <PaperChamber
                      key={`pt-${idx}`}
                      tokens={tokens}
                      dots
                      borderRadius={20}
                      style={{
                        padding: '18px 26px',
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 20,
                        opacity: pointP,
                        transform: `translateY(${((1 - pointP) * 14).toFixed(2)}px)`,
                      }}
                    >
                      <div
                        style={{
                          minWidth: 50,
                          height: 50,
                          borderRadius: 14,
                          background: tokens.accent,
                          color: tokens.accentInk,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 27,
                          fontWeight: 900,
                          fontFamily: tokens.monoFamily,
                          flexShrink: 0,
                          boxShadow: `0 0 14px ${tokens.accentSoft}`,
                        }}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </div>

                      <div
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: 29,
                          fontWeight: 700,
                          lineHeight: 1.34,
                          color: paperInk,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {point}
                      </div>
                    </PaperChamber>
                  );
                })}
              </div>
            </div>
          )}
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

TitleDemoteShot.displayName = 'TitleDemoteShot';
