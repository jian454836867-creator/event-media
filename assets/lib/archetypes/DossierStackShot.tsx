import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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
 * 受控叙事母版：编辑部证据档案斜向飞入叠压堆叠 + 计数器压弹跳格（DossierStackShot）
 * 每张档案卡沿干净对角轴飞入压上中心卡堆，触发整摞受压微沉回弹与右上角计数器压弹递增；
 * 仅最顶层激活卡渲染完整清晰正文，下层卡仅露出干净纸缘层次，零重叠糊字。
 */
export const DossierStackShot: React.FC<DossierStackShotProps> = (props) => {
  const { shotId, theme, stackTitle, cards, counterLabel = 'DOSSIER' } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);
  const isLightCard = tokens.preferLightSurface;

  const visibleCards = cards.slice(0, 5);
  const totalCount = visibleCards.length;

  let activeIdx = -1;
  visibleCards.forEach((card, idx) => {
    if (frame >= card.revealFrame) {
      activeIdx = idx;
    }
  });

  const shownCount = activeIdx + 1;
  const counterText = `${String(shownCount).padStart(2, '0')} / ${String(totalCount).padStart(2, '0')}`;

  // 顶部计数器压弹反馈：每张新卡触发 revealFrame 时短暂压下再回弹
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
  const counterScaleY = 1 - counterPress * 0.08;
  const counterOffsetY = counterPress * 4;

  // 下方已落定卡堆受后续新卡砸落时的整体受压微沉（6px 压下 -> 8f 弹回）
  const stackPressForIndex = (settledIndex: number): number => {
    let press = 0;
    for (let j = settledIndex + 1; j < visibleCards.length; j++) {
      const landStart = visibleCards[j].revealFrame + FLY_FRAMES - 2;
      const p = interpolate(frame, [landStart, landStart + 4, landStart + 9], [0, 8, 0], CLAMP_SIN);
      press = Math.max(press, p);
    }
    return press;
  };

  const cardSurfaceBg = isLightCard ? tokens.paperBg : tokens.surfaceAltBg;
  const cardBackEdgeBg = isLightCard ? tokens.surfaceAltBg : tokens.surfaceBg;
  const cardInk = isLightCard ? tokens.paperInk : tokens.textPrimary;
  const cardInkMuted = isLightCard ? tokens.paperInkMuted : tokens.textSecondary;

  const headerIn = interpolate(frame, [0, 10], [0, 1], CLAMP_OUT);

  return (
    <ArchetypeStage {...props} component="DossierStackShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={120}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            gap: 24,
            minHeight: 0,
            minWidth: 0,
          }}
        >
          {/* 顶部栏：左侧档案堆标题 + 右侧压弹计数器 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 24,
              flexShrink: 0,
              opacity: headerIn,
            }}
          >
            <div
              style={{
                padding: '10px 26px',
                borderRadius: 999,
                background: tokens.accent,
                color: tokens.accentInk,
                fontSize: 28,
                fontWeight: 900,
                lineHeight: 1.2,
              }}
            >
              {stackTitle}
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 18,
                padding: '10px 26px',
                borderRadius: 16,
                background: isLightCard ? tokens.surfaceBg : tokens.surfaceAltBg,
                border: `2px solid ${counterPress > 0.1 ? tokens.accent : tokens.surfaceBorder}`,
                boxShadow: tokens.shadowSm,
                transform: `translateY(${counterOffsetY.toFixed(2)}px) scaleY(${counterScaleY.toFixed(4)})`,
                transformOrigin: 'center bottom',
              }}
            >
              <span
                style={{
                  fontSize: 26,
                  fontWeight: 800,
                  fontFamily: tokens.monoFamily,
                  color: isLightCard ? tokens.paperInkMuted : tokens.textSecondary,
                  letterSpacing: '0.06em',
                }}
              >
                {counterLabel}
              </span>
              <span
                style={{
                  fontSize: 34,
                  fontWeight: 900,
                  fontFamily: tokens.monoFamily,
                  fontVariantNumeric: 'tabular-nums',
                  color: isLightCard ? tokens.paperInk : tokens.accent,
                  lineHeight: 1.1,
                }}
              >
                {counterText}
              </span>
            </div>
          </div>

          {/* 中心证据档案堆叠舞台 */}
          <div
            style={{
              flex: 1,
              position: 'relative',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'center',
              paddingTop: 12,
              minHeight: 0,
            }}
          >
            <div
              style={{
                position: 'relative',
                width: '100%',
                maxWidth: 1380,
                height: 460,
              }}
            >
              {/* 首卡入场前的极简虚线托盘 */}
              {activeIdx < 0 && (
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    borderRadius: 24,
                    border: `2px dashed ${tokens.surfaceBorder}`,
                    background: colorMixSoft(tokens.surfaceBg),
                    opacity: 0.5,
                  }}
                />
              )}

              {/* 下层已压入的干净纸缘（零重叠模糊文字，只呈现物理堆叠厚度） */}
              {visibleCards.map((card, idx) => {
                if (idx >= activeIdx || activeIdx < 0) return null;
                const depth = activeIdx - idx;
                const pressY = stackPressForIndex(idx);
                const edgeY = depth * 18 + pressY;
                const edgeX = depth * 14;
                const edgeScale = Math.max(0.92, 1 - depth * 0.02);
                const edgeOpacity = Math.max(0.42, 1 - depth * 0.16);

                return (
                  <div
                    key={`edge-${card.code}-${idx}`}
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      borderRadius: 24,
                      background: cardBackEdgeBg,
                      border: `1.5px solid ${tokens.surfaceBorder}`,
                      boxShadow: tokens.shadowSm,
                      zIndex: idx + 1,
                      opacity: edgeOpacity,
                      transform: `translate(${edgeX.toFixed(2)}px, ${edgeY.toFixed(2)}px) scale(${edgeScale.toFixed(4)})`,
                      transformOrigin: 'center top',
                    }}
                  />
                );
              })}

              {/* 当前最顶层激活卡：沿干净对角轴飞入并带落位压缩 */}
              {activeIdx >= 0 && (() => {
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
                const landSquash = interpolate(
                  frame,
                  [
                    activeCard.revealFrame + FLY_FRAMES - 2,
                    activeCard.revealFrame + FLY_FRAMES + 1,
                    activeCard.revealFrame + FLY_FRAMES + 5,
                  ],
                  [1, 0.975, 1],
                  CLAMP_SIN,
                );

                const dx = (1 - flyP) * 96;
                const dy = (1 - flyP) * -68;
                const scX = 0.96 + 0.04 * flyP;
                const scY = scX * landSquash;

                return (
                  <div
                    key={`active-${activeCard.code}-${activeIdx}`}
                    style={{
                      position: 'absolute',
                      inset: 0,
                      borderRadius: 24,
                      background: cardSurfaceBg,
                      border: `2.5px solid ${tokens.accent}`,
                      boxShadow: tokens.shadowLg,
                      padding: '34px 42px 34px 30px',
                      boxSizing: 'border-box',
                      display: 'flex',
                      alignItems: 'stretch',
                      gap: 28,
                      zIndex: totalCount + 5,
                      opacity: opP,
                      transform: `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) scale(${scX.toFixed(4)}, ${scY.toFixed(4)})`,
                      transformOrigin: 'center center',
                    }}
                  >
                    {/* 左侧强调色竖轨 */}
                    <div
                      aria-hidden="true"
                      style={{
                        width: 12,
                        borderRadius: 999,
                        background: tokens.accent,
                        flexShrink: 0,
                      }}
                    />

                    {/* 正文主栏 */}
                    <div
                      style={{
                        flex: 1,
                        minWidth: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: 18,
                      }}
                    >
                      {/* 顶部编号与作者元信息 */}
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 20,
                          paddingBottom: 16,
                          borderBottom: `2px solid ${tokens.surfaceBorder}`,
                        }}
                      >
                        <div
                          style={{
                            padding: '6px 18px',
                            borderRadius: 10,
                            background: tokens.accent,
                            color: tokens.accentInk,
                            fontSize: 26,
                            fontWeight: 900,
                            fontFamily: tokens.monoFamily,
                            flexShrink: 0,
                          }}
                        >
                          {activeCard.code}
                        </div>

                        <div
                          style={{
                            fontSize: 26,
                            fontWeight: 700,
                            color: cardInkMuted,
                            fontFamily: tokens.monoFamily,
                            textAlign: 'right',
                          }}
                        >
                          {activeCard.author}
                        </div>
                      </div>

                      {/* 档案核心标题 */}
                      <div
                        style={{
                          fontSize: 38,
                          fontWeight: 900,
                          lineHeight: 1.28,
                          color: cardInk,
                        }}
                      >
                        {activeCard.title}
                      </div>

                      {/* 档案摘要正文 */}
                      <div
                        style={{
                          fontSize: 28,
                          fontWeight: 500,
                          lineHeight: 1.5,
                          color: cardInkMuted,
                        }}
                      >
                        {activeCard.summary}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

function colorMixSoft(color: string): string {
  return `color-mix(in srgb, ${color} 18%, transparent)`;
}

DossierStackShot.displayName = 'DossierStackShot';
