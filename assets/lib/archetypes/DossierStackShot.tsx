import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface DossierCardSpec {
  readonly code: string;
  readonly title: string;
  readonly author: string;
  readonly summary: string;
  readonly revealFrame: number;
}

export interface DossierStackShotProps extends BaseArchetypeProps {
  /** 顶部左侧档案堆标题 */
  readonly stackTitle: string;
  /** 证据档案卡列表（建议 3-5 张） */
  readonly cards: readonly DossierCardSpec[];
  /** 可选顶部右侧计数器前缀标签（默认 "DOSSIER"） */
  readonly counterLabel?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const CLAMP_SIN = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.inOut(Easing.sin),
} as const;

const FLY_FRAMES = 12;

/**
 * 受控叙事母版：Optical Bento 3.0 左错层景深档案叠卡 × 右黑钛巨型文件计数金库（DossierStackShot）
 */
export const DossierStackShot: React.FC<DossierStackShotProps> = (props) => {
  const { shotId, theme, stackTitle, cards, counterLabel = 'DOSSIER' } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const visibleCards = cards.slice(0, 5);
  const totalCount = visibleCards.length;

  let activeIdx = -1;
  visibleCards.forEach((card, idx) => {
    if (frame >= card.revealFrame) {
      activeIdx = idx;
    }
  });

  const shownCount = activeIdx + 1;
  const shownStr = String(shownCount).padStart(2, '0');
  const totalStr = String(totalCount).padStart(2, '0');

  let counterPress = 0;
  for (const card of visibleCards) {
    const p = interpolate(
      frame,
      [card.revealFrame, card.revealFrame + 4, card.revealFrame + 9],
      [0, 1, 0],
      CLAMP_SIN,
    );
    counterPress = Math.max(counterPress, p);
  }
  const counterOffsetY = counterPress * 6;

  const stackPressForIndex = (settledIndex: number): number => {
    let press = 0;
    for (let j = settledIndex + 1; j < visibleCards.length; j++) {
      const landStart = visibleCards[j].revealFrame + FLY_FRAMES - 2;
      const p = interpolate(frame, [landStart, landStart + 4, landStart + 9], [0, 7, 0], CLAMP_SIN);
      press = Math.max(press, p);
    }
    return press;
  };

  const headerIn = interpolate(frame, [0, 10], [0, 1], CLAMP_OUT);
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  return (
    <ArchetypeStage {...props} component="DossierStackShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis tokens={tokens}>
          {/* 左舱：错层景深档案叠卡舞台 */}
          <div
            style={{
              flex: '1.36 1 0%',
              position: 'relative',
              minWidth: 0,
              minHeight: 0,
              padding: '6px 26px 26px 4px',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div style={{ position: 'relative', flex: 1, minHeight: 0, minWidth: 0 }}>
              {/* 首卡入场前的极简虚线归档槽 */}
              {activeIdx < 0 && (
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    borderRadius: 22,
                    border: `2px dashed ${tokens.chassisBorder}`,
                    background: tokens.vaultWellBg,
                  }}
                />
              )}

              {/* 下层已归档错层纸缘（仅呈现物理景深厚度，零重叠糊字） */}
              {visibleCards.map((card, idx) => {
                if (idx >= activeIdx || activeIdx < 0) return null;
                const depth = activeIdx - idx;
                const pressY = stackPressForIndex(idx);
                const edgeY = Math.min(26, depth * 8) + pressY;
                const edgeX = Math.min(24, depth * 7);
                const edgeOpacity = Math.max(0.38, 0.9 - depth * 0.14);

                return (
                  <div
                    key={`edge-${card.code}-${idx}`}
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      borderRadius: 22,
                      background: tokens.paperGradient,
                      border: `1.5px solid ${tokens.surfaceBorder}`,
                      boxShadow: tokens.paperShadow,
                      zIndex: idx + 1,
                      opacity: edgeOpacity,
                      transform: `translate(${edgeX.toFixed(2)}px, ${edgeY.toFixed(2)}px)`,
                    }}
                  />
                );
              })}

              {/* 顶层当前激活档案卡 */}
              {activeIdx >= 0 &&
                (() => {
                  const activeCard = visibleCards[activeIdx];
                  const flyP = interpolate(
                    frame,
                    [activeCard.revealFrame, activeCard.revealFrame + FLY_FRAMES],
                    [0, 1],
                    CLAMP_OUT,
                  );
                  const opP = interpolate(
                    frame,
                    [activeCard.revealFrame, activeCard.revealFrame + 6],
                    [0, 1],
                    CLAMP_OUT,
                  );
                  const landDip = interpolate(
                    frame,
                    [
                      activeCard.revealFrame + FLY_FRAMES - 2,
                      activeCard.revealFrame + FLY_FRAMES + 1,
                      activeCard.revealFrame + FLY_FRAMES + 5,
                    ],
                    [0, 6, 0],
                    CLAMP_SIN,
                  );

                  const dx = (1 - flyP) * 76;
                  const dy = (1 - flyP) * -52 + landDip;
                  const cardTitleSize = activeCard.title.length > 24 ? 33 : 38;
                  const summarySize = activeCard.summary.length > 68 ? 27 : 29;

                  return (
                    <PaperChamber
                      key={`active-${activeCard.code}-${activeIdx}`}
                      tokens={tokens}
                      dots
                      borderColor={tokens.accent}
                      style={{
                        position: 'absolute',
                        inset: 0,
                        padding: '28px 34px 28px 26px',
                        flexDirection: 'row',
                        alignItems: 'stretch',
                        gap: 22,
                        zIndex: totalCount + 5,
                        opacity: opP,
                        transform: `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px)`,
                      }}
                    >
                      <div
                        aria-hidden="true"
                        style={{
                          width: 10,
                          borderRadius: 999,
                          background: tokens.accent,
                          boxShadow: `0 0 14px ${tokens.accentGlow}`,
                          flexShrink: 0,
                        }}
                      />

                      <div
                        style={{
                          flex: 1,
                          minWidth: 0,
                          minHeight: 0,
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          gap: 16,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 16,
                            paddingBottom: 14,
                            borderBottom: `1.5px solid ${tokens.surfaceBorder}`,
                            flexWrap: 'wrap',
                          }}
                        >
                          <BentoPill
                            tokens={tokens}
                            icon="doc"
                            text={activeCard.code}
                            bg={tokens.accent}
                            fg={tokens.accentInk}
                            mono
                            style={{ whiteSpace: 'normal', flexShrink: 1 }}
                          />

                          <div
                            style={{
                              fontSize: 26,
                              fontWeight: 700,
                              lineHeight: 1.25,
                              color: paperMuted,
                              fontFamily: tokens.monoFamily,
                              wordBreak: 'break-word',
                            }}
                          >
                            {activeCard.author}
                          </div>
                        </div>

                        <div
                          style={{
                            fontSize: cardTitleSize,
                            fontWeight: 900,
                            lineHeight: 1.28,
                            color: paperInk,
                            wordBreak: 'break-word',
                          }}
                        >
                          {activeCard.title}
                        </div>

                        <div
                          style={{
                            padding: '18px 22px',
                            borderRadius: 15,
                            background: tokens.recessedWellBg,
                            boxShadow: tokens.recessedWellShadow,
                            border: `1px solid ${tokens.surfaceBorder}`,
                            fontSize: summarySize,
                            fontWeight: 600,
                            lineHeight: 1.4,
                            color: paperMuted,
                            wordBreak: 'break-word',
                          }}
                        >
                          {activeCard.summary}
                        </div>
                      </div>
                    </PaperChamber>
                  );
                })()}
            </div>
          </div>

          {/* 右舱：TitaniumVault 巨型文件计数金库 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            borderColor={counterPress > 0.1 ? tokens.accent : tokens.vaultBorder}
            watermark={shownStr}
            style={{
              flex: '0.64 1 0%',
              padding: '28px 30px',
              justifyContent: 'space-between',
              gap: 18,
              opacity: headerIn,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <VectorIcon name="layers" color={tokens.accent} size={26} />
                <span
                  style={{
                    fontSize: 26,
                    fontWeight: 800,
                    fontFamily: tokens.monoFamily,
                    color: tokens.accent,
                    letterSpacing: '0.05em',
                    wordBreak: 'break-word',
                  }}
                >
                  {counterLabel}
                </span>
              </div>

              <div
                style={{
                  padding: '12px 18px',
                  borderRadius: 14,
                  background: tokens.vaultWellBg,
                  border: `1px solid ${tokens.vaultWellBorder}`,
                  fontSize: 28,
                  fontWeight: 900,
                  lineHeight: 1.3,
                  color: tokens.darkPanelText,
                  wordBreak: 'break-word',
                }}
              >
                {stackTitle}
              </div>
            </div>

            {/* 巨型压弹计数器 */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                transform: `translateY(${counterOffsetY.toFixed(2)}px)`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: 96,
                    fontWeight: 900,
                    lineHeight: 1,
                    fontFamily: tokens.monoFamily,
                    fontVariantNumeric: 'tabular-nums',
                    backgroundImage: tokens.heroNumGradient,
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    color: tokens.darkPanelText,
                  }}
                >
                  {shownStr}
                </span>
                <span
                  style={{
                    fontSize: 38,
                    fontWeight: 800,
                    lineHeight: 1.1,
                    fontFamily: tokens.monoFamily,
                    fontVariantNumeric: 'tabular-nums',
                    color: tokens.darkPanelMuted,
                  }}
                >
                  {`/ ${totalStr}`}
                </span>
              </div>
            </div>

            {/* 归档槽位指示矩阵 */}
            <div
              aria-hidden="true"
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${Math.max(1, totalCount)}, minmax(0, 1fr))`,
                gap: 8,
              }}
            >
              {visibleCards.map((c, idx) => {
                const lit = idx <= activeIdx;
                return (
                  <div
                    key={`slot-bar-${c.code}-${idx}`}
                    style={{
                      height: 10,
                      borderRadius: 999,
                      background: lit ? tokens.accent : tokens.vaultWellBg,
                      border: `1px solid ${lit ? tokens.accent : tokens.vaultWellBorder}`,
                      boxShadow: lit ? `0 0 12px ${tokens.accentGlow}` : 'none',
                    }}
                  />
                );
              })}
            </div>
          </TitaniumVault>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

DossierStackShot.displayName = 'DossierStackShot';
