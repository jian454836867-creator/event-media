import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface PortalBridgeShotProps extends BaseArchetypeProps {
  /** 门户开启模式：'card' 深色预览窗平滑展开为编辑部白卡；'glyph' 巨型字形分幕隐退露出白卡（默认 'card'） */
  readonly variant?: 'card' | 'glyph';
  /** glyph 模式下展示的 1–2 字巨型标识（默认 '转'） */
  readonly portalGlyph?: string;
  /** 章节标签 */
  readonly chapterTag: string;
  /** 章节主标题 */
  readonly headline: string;
  /** 章节副标题或导语 */
  readonly subheadline: string;
  /** 门户开启起始帧（默认 22） */
  readonly openFrame?: number;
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
 * 受控叙事母版：门户展开 / 字形分幕换幕（PortalBridgeShot）
 * - card：深色预览窗平滑扩张为全幅编辑部章节白卡
 * - glyph：巨型编辑部字形左右分幕淡出，后方章节白卡清晰聚焦呈现（全程零文字超缩放）
 */
export const PortalBridgeShot: React.FC<PortalBridgeShotProps> = (props) => {
  const {
    shotId,
    theme,
    variant = 'card',
    portalGlyph = '转',
    chapterTag,
    headline,
    subheadline,
    openFrame = 22,
  } = props;

  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardBg = tokens.preferLightSurface ? tokens.paperBg : tokens.surfaceAltBg;
  const cardInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const cardMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  const introP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const openP = interpolate(frame, [openFrame, openFrame + 24], [0, 1], CLAMP_IN_OUT);
  const contentP = interpolate(frame, [openFrame + 10, openFrame + 26], [0, 1], CLAMP_OUT);

  const displayGlyph = portalGlyph.slice(0, 2);

  if (variant === 'glyph') {
    const glyphOpacity = introP * interpolate(openP, [0, 0.78], [1, 0], CLAMP_OUT);
    const glyphPartX = openP * 240;
    const glyphScale = 1 + openP * 0.08;
    const showGlyphOverlay = glyphOpacity > 0.01;
    const cardScale = 0.96 + contentP * 0.04;

    return (
      <ArchetypeStage {...props} hideHeader component="PortalBridgeShot" contractProps={props}>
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
            {/* 后方清晰聚焦的编辑部章节白卡 */}
            <div
              style={{
                width: '100%',
                maxWidth: 1340,
                borderRadius: 28,
                background: cardBg,
                border: `2.5px solid ${tokens.accent}`,
                boxShadow: tokens.shadowLg,
                padding: '54px 64px',
                boxSizing: 'border-box',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 24,
                opacity: contentP,
                transform: `translateY(${((1 - contentP) * 24).toFixed(2)}px) scale(${cardScale.toFixed(3)})`,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 20,
                }}
              >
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
                <span
                  style={{
                    padding: '8px 20px',
                    borderRadius: 12,
                    background: tokens.accentSoft,
                    color: cardInk,
                    fontSize: 30,
                    fontWeight: 900,
                    fontFamily: tokens.fontFamily,
                  }}
                >
                  {displayGlyph}
                </span>
              </div>

              <div
                style={{
                  fontSize: 62,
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
                  fontSize: 34,
                  fontWeight: 600,
                  lineHeight: 1.45,
                  color: cardMuted,
                }}
              >
                {subheadline}
              </div>
            </div>

            {/* 前景巨型编辑部字形：左右分幕平滑隐退（严格 scale <= 1.08，淡出后卸载） */}
            {showGlyphOverlay && (
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  pointerEvents: 'none',
                  opacity: glyphOpacity,
                }}
              >
                <svg
                  viewBox="0 0 900 540"
                  width="900"
                  height="540"
                  style={{
                    overflow: 'visible',
                    transform: `scale(${glyphScale.toFixed(3)})`,
                  }}
                >
                  <defs>
                    <clipPath id={`portalGlyphLeft-${shotId}`}>
                      <rect x="0" y="0" width="450" height="540" />
                    </clipPath>
                    <clipPath id={`portalGlyphRight-${shotId}`}>
                      <rect x="450" y="0" width="450" height="540" />
                    </clipPath>
                  </defs>
                  <g
                    clipPath={`url(#portalGlyphLeft-${shotId})`}
                    transform={`translate(${(-glyphPartX).toFixed(2)}, 0)`}
                  >
                    <text
                      x="450"
                      y="390"
                      textAnchor="middle"
                      fontSize={displayGlyph.length > 1 ? '280' : '380'}
                      fontWeight="900"
                      fill={tokens.accent}
                      stroke={tokens.darkPanelBg}
                      strokeWidth="6"
                      fontFamily={tokens.fontFamily}
                    >
                      {displayGlyph}
                    </text>
                  </g>
                  <g
                    clipPath={`url(#portalGlyphRight-${shotId})`}
                    transform={`translate(${glyphPartX.toFixed(2)}, 0)`}
                  >
                    <text
                      x="450"
                      y="390"
                      textAnchor="middle"
                      fontSize={displayGlyph.length > 1 ? '280' : '380'}
                      fontWeight="900"
                      fill={tokens.accent}
                      stroke={tokens.darkPanelBg}
                      strokeWidth="6"
                      fontFamily={tokens.fontFamily}
                    >
                      {displayGlyph}
                    </text>
                  </g>
                </svg>
              </div>
            )}
          </div>
        </ShotFrame>
      </ArchetypeStage>
    );
  }

  // 默认 'card' 模式：深色预览窗平滑扩张为全幅编辑部章节白卡
  const boxWidth = interpolate(openP, [0, 1], [540, 1340], CLAMP_OUT);
  const boxHeight = interpolate(openP, [0, 1], [300, 520], CLAMP_OUT);
  const previewOpacity = introP * interpolate(openP, [0, 0.42], [1, 0], CLAMP_OUT);
  const showPreview = previewOpacity > 0.01;
  const showExpanded = contentP > 0.01;

  return (
    <ArchetypeStage {...props} hideHeader component="PortalBridgeShot" contractProps={props}>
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
          <div
            style={{
              position: 'relative',
              width: `${boxWidth.toFixed(1)}px`,
              height: `${boxHeight.toFixed(1)}px`,
              borderRadius: 28,
              background: openP > 0.38 ? cardBg : tokens.darkPanelBg,
              border: `2.5px solid ${openP > 0.38 ? tokens.accent : tokens.darkPanelBorder}`,
              boxShadow: tokens.shadowLg,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              opacity: introP,
            }}
          >
            {/* 开启前：深色面板预览瓦片 */}
            {showPreview && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  padding: '32px 40px',
                  boxSizing: 'border-box',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  opacity: previewOpacity,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }} aria-hidden="true">
                  <span style={{ width: 14, height: 14, borderRadius: 999, background: tokens.dotRed }} />
                  <span style={{ width: 14, height: 14, borderRadius: 999, background: tokens.dotYellow }} />
                  <span style={{ width: 14, height: 14, borderRadius: 999, background: tokens.dotGreen }} />
                </div>

                <div
                  style={{
                    fontSize: 32,
                    fontWeight: 900,
                    color: tokens.accent,
                    fontFamily: tokens.monoFamily,
                    letterSpacing: '0.06em',
                  }}
                >
                  {chapterTag}
                </div>

                <div
                  aria-hidden="true"
                  style={{
                    width: '62%',
                    height: 8,
                    borderRadius: 4,
                    background: tokens.darkPanelBorder,
                  }}
                />
              </div>
            )}

            {/* 开启后：全幅编辑部章节白卡 */}
            {showExpanded && (
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  padding: '52px 64px',
                  boxSizing: 'border-box',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  gap: 24,
                  opacity: contentP,
                  transform: `translateY(${((1 - contentP) * 16).toFixed(2)}px)`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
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
                  <div
                    aria-hidden="true"
                    style={{
                      width: 96,
                      height: 6,
                      borderRadius: 3,
                      background: tokens.accent,
                    }}
                  />
                </div>

                <div
                  style={{
                    fontSize: 62,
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
                    fontSize: 34,
                    fontWeight: 600,
                    lineHeight: 1.45,
                    color: cardMuted,
                  }}
                >
                  {subheadline}
                </div>
              </div>
            )}
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

PortalBridgeShot.displayName = 'PortalBridgeShot';
