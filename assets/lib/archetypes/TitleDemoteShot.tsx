import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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
 * 受控叙事母版：大标题降格为节标签（TitleDemoteShot）
 * 开场居中展示 chapterTag + 72px 超大标题，到达 demoteFrame 后平滑上移并缩至 34px
 * 成为左上角带强调圆点的节标签栏，下方同步生长出编辑部白色证据卡（主标题 + 2–3 条要点）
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
  const isLightCard = tokens.preferLightSurface;

  // Phase 1: 开场居中显影
  const introP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);

  // Phase 2: 大标题平滑降格至左上角节标签（不对称缓动：起步果断、落点轻柔）
  const demoteP = interpolate(frame, [demoteFrame, demoteFrame + 22], [0, 1], CLAMP_DEMOTE);

  // 居中态眉题淡出；左上角节标签圆点与右侧章节胶囊接班淡入
  const heroTagOutP = interpolate(frame, [demoteFrame, demoteFrame + 8], [0, 1], CLAMP_OUT);
  const heroTagOpacity = introP * (1 - heroTagOutP);
  const labelBarMetaP = interpolate(frame, [demoteFrame + 12, demoteFrame + 24], [0, 1], CLAMP_OUT);
  const ruleP = interpolate(frame, [demoteFrame + 12, demoteFrame + 26], [0, 1], CLAMP_OUT);

  // Phase 3: 编辑部白卡在降格中段错峰生长，交接零空档
  const cardP = interpolate(frame, [demoteFrame + 10, demoteFrame + 28], [0, 1], CLAMP_OUT);

  // 通过 fontSize 与 translate 插值实现降格，绝不对文本容器做 CSS scale 缩小
  const titleFontSize = interpolate(demoteP, [0, 1], [72, 34]);
  const titleOffsetY = interpolate(demoteP, [0, 1], [250, 0]) + (1 - introP) * 24;
  const titleLeftPct = (1 - demoteP) * 50;
  const titleTranslateXPct = -(1 - demoteP) * 50;
  // 补偿左侧圆点占位，确保居中态绝对居中、落位态贴齐左缘
  const dotSlotCompPx = -30 * (1 - demoteP);

  const visiblePoints = bodyPoints.slice(0, 3);

  return (
    <ArchetypeStage {...props} hideHeader component="TitleDemoteShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={116} bottom={180} padX={110}>
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'stretch',
            justifyContent: 'flex-start',
            gap: 24,
            boxSizing: 'border-box',
          }}
        >
          {/* 顶部节标签槽位：开场阶段由 translate 居中展示，降格后落位左上角 */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              minHeight: 62,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexShrink: 0,
            }}
          >
            {/* 可移动标题组（居中 72px → 左上 34px + 强调圆点） */}
            <div
              style={{
                position: 'relative',
                left: `${titleLeftPct.toFixed(3)}%`,
                transform: `translate(${titleTranslateXPct.toFixed(3)}%, ${titleOffsetY.toFixed(2)}px)`,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 16,
                opacity: introP,
              }}
            >
              {/* 开场居中态顶部章节标签胶囊（起飞后迅速淡出并卸载，避免落位时顶边碰撞） */}
              {heroTagOpacity > 0.01 && (
                <div
                  style={{
                    position: 'absolute',
                    left: '50%',
                    bottom: 'calc(100% + 22px)',
                    transform: `translateX(-50%) translateY(${((1 - introP) * 10).toFixed(2)}px)`,
                    padding: '8px 26px',
                    borderRadius: 999,
                    background: tokens.accent,
                    color: tokens.accentInk,
                    fontSize: 28,
                    fontWeight: 900,
                    letterSpacing: '0.08em',
                    fontFamily: tokens.monoFamily,
                    whiteSpace: 'nowrap',
                    opacity: heroTagOpacity,
                  }}
                >
                  {chapterTag}
                </div>
              )}

              {/* 左上角节标签强调圆点 */}
              <span
                aria-hidden="true"
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 999,
                  background: tokens.accent,
                  flexShrink: 0,
                  opacity: labelBarMetaP,
                  marginLeft: `${dotSlotCompPx.toFixed(2)}px`,
                }}
              />

              {/* 主标题：平滑收缩 fontSize 72px → 34px */}
              <div
                style={{
                  fontSize: Number(titleFontSize.toFixed(2)),
                  fontWeight: 900,
                  lineHeight: 1.22,
                  letterSpacing: '-0.02em',
                  color: tokens.textPrimary,
                  whiteSpace: 'nowrap',
                }}
              >
                {bigTitle}
              </div>

              {/* 开场居中态下方细光带（随起飞同步淡出） */}
              {heroTagOpacity > 0.01 && (
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: 'calc(100% + 22px)',
                    transform: 'translateX(-50%)',
                    width: `${(introP * 420).toFixed(1)}px`,
                    height: 4,
                    borderRadius: 2,
                    background: `linear-gradient(90deg, transparent, ${tokens.accent}, transparent)`,
                    opacity: heroTagOpacity,
                  }}
                />
              )}
            </div>

            {/* 落位后右上侧章节标签胶囊 */}
            {labelBarMetaP > 0.01 && (
              <div
                style={{
                  padding: '8px 22px',
                  borderRadius: 999,
                  background: tokens.darkPanelAltBg,
                  border: `1.5px solid ${tokens.darkPanelBorder}`,
                  color: tokens.darkPanelMuted,
                  fontSize: 28,
                  fontWeight: 800,
                  letterSpacing: '0.06em',
                  fontFamily: tokens.monoFamily,
                  whiteSpace: 'nowrap',
                  opacity: labelBarMetaP,
                  transform: `translateY(${((1 - labelBarMetaP) * 8).toFixed(2)}px)`,
                  flexShrink: 0,
                }}
              >
                {chapterTag}
              </div>
            )}
          </div>

          {/* 节标签栏底部分隔线 */}
          <div
            aria-hidden="true"
            style={{
              width: '100%',
              height: 2,
              background: tokens.darkPanelBorder,
              position: 'relative',
              flexShrink: 0,
              opacity: ruleP,
            }}
          >
            <div
              style={{
                width: `${(ruleP * 24).toFixed(2)}%`,
                height: '100%',
                background: tokens.accent,
              }}
            />
          </div>

          {/* 编辑部白色证据卡：在标题降格后平滑生长 */}
          {cardP > 0.01 && (
            <div
              style={{
                flex: '0 1 auto',
                width: '100%',
                borderRadius: 24,
                background: isLightCard ? tokens.surfaceBg : tokens.surfaceAltBg,
                border: `1.5px solid ${tokens.surfaceBorder}`,
                boxShadow: tokens.shadowLg,
                padding: '38px 46px 40px',
                display: 'flex',
                flexDirection: 'column',
                gap: 24,
                boxSizing: 'border-box',
                opacity: cardP,
                transform: `translateY(${((1 - cardP) * 26).toFixed(2)}px)`,
              }}
            >
              {/* 卡片标题区 */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
                <span
                  aria-hidden="true"
                  style={{
                    width: 8,
                    height: 44,
                    borderRadius: 4,
                    background: tokens.accent,
                    flexShrink: 0,
                  }}
                />
                <div
                  style={{
                    fontSize: 42,
                    fontWeight: 900,
                    lineHeight: 1.25,
                    letterSpacing: '-0.015em',
                    color: isLightCard ? tokens.paperInk : tokens.textPrimary,
                  }}
                >
                  {bodyHeading}
                </div>
              </div>

              <div
                aria-hidden="true"
                style={{
                  width: '100%',
                  height: 1.5,
                  background: tokens.surfaceBorder,
                  flexShrink: 0,
                }}
              />

              {/* 2–3 条核心要点（30px，错峰平滑显影） */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 16,
                }}
              >
                {visiblePoints.map((point, idx) => {
                  const pointStart = demoteFrame + 16 + idx * 5;
                  const pointP = interpolate(frame, [pointStart, pointStart + 14], [0, 1], CLAMP_OUT);

                  return (
                    <div
                      key={`pt-${idx}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 22,
                        padding: '20px 26px',
                        borderRadius: 16,
                        background: isLightCard ? tokens.surfaceAltBg : tokens.darkPanelAltBg,
                        border: `1px solid ${tokens.surfaceBorder}`,
                        opacity: pointP,
                        transform: `translateY(${((1 - pointP) * 14).toFixed(2)}px)`,
                        boxSizing: 'border-box',
                      }}
                    >
                      <div
                        style={{
                          minWidth: 50,
                          height: 50,
                          borderRadius: 12,
                          background: tokens.accent,
                          color: tokens.accentInk,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 28,
                          fontWeight: 900,
                          fontFamily: tokens.monoFamily,
                          flexShrink: 0,
                        }}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </div>
                      <div
                        style={{
                          fontSize: 30,
                          fontWeight: 700,
                          lineHeight: 1.38,
                          color: isLightCard ? tokens.paperInk : tokens.textPrimary,
                        }}
                      >
                        {point}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

TitleDemoteShot.displayName = 'TitleDemoteShot';
