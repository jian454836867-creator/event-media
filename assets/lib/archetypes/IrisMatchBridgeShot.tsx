import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface IrisMatchBridgeShotProps extends BaseArchetypeProps {
  /** 中心圆形徽章核心数字或短标识（如 "02" / "38%"） */
  readonly ringMetric: string;
  /** 展开后的章节标签（如 "CHAPTER 02 · 机制拆解"） */
  readonly chapterTag: string;
  /** 展开后的主标题 */
  readonly headline: string;
  /** 展开后的副标题或导语 */
  readonly subheadline: string;
  /** 圆环展开为宽幅展示卡的起始帧（默认 24） */
  readonly expandFrame?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const CLAMP_IN_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.inOut(Easing.cubic),
} as const;

/**
 * 受控叙事母版：圆形虹膜匹配展开换幕（IrisMatchBridgeShot）
 * 中心圆形 SVG 强调环携 ringMetric 亮相 → 到达 expandFrame 平滑舒展为宽幅编辑部主卡，揭示章节标签与正副标题
 */
export const IrisMatchBridgeShot: React.FC<IrisMatchBridgeShotProps> = (props) => {
  const {
    shotId,
    theme,
    ringMetric,
    chapterTag,
    headline,
    subheadline,
    expandFrame = 24,
  } = props;

  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardBg = tokens.preferLightSurface ? tokens.paperBg : tokens.surfaceAltBg;
  const cardInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const cardMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  const ringDrawP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const expandP = interpolate(frame, [expandFrame, expandFrame + 24], [0, 1], CLAMP_IN_OUT);
  const contentP = interpolate(frame, [expandFrame + 12, expandFrame + 26], [0, 1], CLAMP_OUT);

  const boxWidth = interpolate(expandP, [0, 1], [320, 1360], CLAMP_OUT);
  const boxHeight = interpolate(expandP, [0, 1], [320, 520], CLAMP_OUT);
  const boxRadius = interpolate(expandP, [0, 1], [160, 28], CLAMP_OUT);

  const medallionOpacity = interpolate(expandP, [0, 0.38], [1, 0], CLAMP_OUT) * ringDrawP;
  const showMedallion = medallionOpacity > 0.01;
  const showCardContent = contentP > 0.01;

  const haloRadius = interpolate(expandP, [0, 1], [146, 290], CLAMP_OUT);
  const haloOpacity = interpolate(expandP, [0, 0.35, 1], [0.22, 0.45, 0], CLAMP_OUT);

  const rOuter = 136;
  const circumOuter = 2 * Math.PI * rOuter;
  const dashOffsetOuter = circumOuter * (1 - ringDrawP);

  const rBadge = 82;
  const circumBadge = 2 * Math.PI * rBadge;
  const badgeDashOffset = circumBadge * (1 - contentP);

  return (
    <ArchetypeStage {...props} hideHeader component="IrisMatchBridgeShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={120} bottom={180} padX={110}>
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {/* 展开瞬间的装饰光环（纯视觉，aria-hidden） */}
          {haloOpacity > 0.01 && (
            <svg
              aria-hidden="true"
              viewBox="0 0 640 640"
              width="640"
              height="640"
              style={{
                position: 'absolute',
                pointerEvents: 'none',
                overflow: 'visible',
                opacity: haloOpacity,
              }}
            >
              <circle
                cx="320"
                cy="320"
                r={haloRadius}
                fill="none"
                stroke={tokens.accent}
                strokeWidth="4"
                strokeDasharray="16 12"
              />
            </svg>
          )}

          {/* 变形主容器：从 320x320 圆形徽章平滑展开为 1360x520 编辑部主卡（纯宽高变形，零文字缩放） */}
          <div
            style={{
              position: 'relative',
              width: `${boxWidth.toFixed(1)}px`,
              height: `${boxHeight.toFixed(1)}px`,
              borderRadius: `${boxRadius.toFixed(1)}px`,
              background: expandP > 0.35 ? cardBg : tokens.darkPanelBg,
              border: `3px solid ${tokens.accent}`,
              boxShadow: tokens.shadowLg,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {/* 阶段一：紧凑圆形徽章 + SVG 强调圆环 */}
            {showMedallion && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: medallionOpacity,
                }}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 320 320"
                  width="320"
                  height="320"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    overflow: 'visible',
                  }}
                >
                  <circle
                    cx="160"
                    cy="160"
                    r={rOuter}
                    fill="none"
                    stroke={tokens.darkPanelBorder}
                    strokeWidth="6"
                  />
                  <circle
                    cx="160"
                    cy="160"
                    r={rOuter}
                    fill="none"
                    stroke={tokens.accent}
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={circumOuter}
                    strokeDashoffset={dashOffsetOuter}
                    transform="rotate(-90 160 160)"
                  />
                </svg>
                <div
                  style={{
                    fontSize: ringMetric.length > 4 ? 52 : 76,
                    fontWeight: 900,
                    color: tokens.darkPanelText,
                    fontFamily: tokens.monoFamily,
                    letterSpacing: '-0.02em',
                    textAlign: 'center',
                  }}
                >
                  {ringMetric}
                </div>
              </div>
            )}

            {/* 阶段二：展开后的宽幅编辑部主卡内容 */}
            {showCardContent && (
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  padding: '48px 60px',
                  boxSizing: 'border-box',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 48,
                  opacity: contentP,
                  transform: `translateY(${((1 - contentP) * 16).toFixed(2)}px)`,
                }}
              >
                {/* 左侧匹配保留的圆形 SVG 指标徽章 */}
                <div
                  style={{
                    position: 'relative',
                    width: 210,
                    height: 210,
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 210 210"
                    width="210"
                    height="210"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      overflow: 'visible',
                    }}
                  >
                    <circle
                      cx="105"
                      cy="105"
                      r={rBadge}
                      fill={tokens.accentSoft}
                      stroke={`color-mix(in srgb, ${cardInk} 14%, transparent)`}
                      strokeWidth="4"
                    />
                    <circle
                      cx="105"
                      cy="105"
                      r={rBadge}
                      fill="none"
                      stroke={tokens.accent}
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray={circumBadge}
                      strokeDashoffset={badgeDashOffset}
                      transform="rotate(-90 105 105)"
                    />
                  </svg>
                  <div
                    style={{
                      fontSize: ringMetric.length > 4 ? 38 : 54,
                      fontWeight: 900,
                      color: cardInk,
                      fontFamily: tokens.monoFamily,
                      letterSpacing: '-0.02em',
                      textAlign: 'center',
                    }}
                  >
                    {ringMetric}
                  </div>
                </div>

                {/* 右侧章节标签 + 主副标题 */}
                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    gap: 20,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    <span
                      style={{
                        padding: '10px 24px',
                        borderRadius: 999,
                        background: tokens.accent,
                        color: tokens.accentInk,
                        fontSize: 28,
                        fontWeight: 900,
                        letterSpacing: '0.06em',
                        fontFamily: tokens.monoFamily,
                      }}
                    >
                      {chapterTag}
                    </span>
                  </div>

                  <div
                    style={{
                      fontSize: 58,
                      fontWeight: 900,
                      lineHeight: 1.22,
                      color: cardInk,
                      letterSpacing: '-0.02em',
                    }}
                  >
                    {headline}
                  </div>

                  <div
                    style={{
                      fontSize: 32,
                      fontWeight: 600,
                      lineHeight: 1.45,
                      color: cardMuted,
                    }}
                  >
                    {subheadline}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

IrisMatchBridgeShot.displayName = 'IrisMatchBridgeShot';
