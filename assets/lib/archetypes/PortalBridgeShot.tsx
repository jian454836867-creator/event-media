import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault } from './bento';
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
 * 受控叙事母版：门户展开 / 字形分幕换幕（PortalBridgeShot · Optical Bento 3.0）
 * 开启后呈现 BentoChassis（左 TitaniumVault 光学字形门洞舱 × 右 PaperChamber 点阵章节主舱），全程零文字超缩放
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

  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  const introP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const openP = interpolate(frame, [openFrame, openFrame + 24], [0, 1], CLAMP_IN_OUT);
  const contentP = interpolate(frame, [openFrame + 10, openFrame + 26], [0, 1], CLAMP_OUT);

  const displayGlyph = portalGlyph.slice(0, 2);
  const headlineSize = headline.length > 24 ? 44 : 54;

  const settledBento = (
    <BentoChassis
      tokens={tokens}
      padding={14}
      gap={16}
      style={{
        width:
          variant === 'card'
            ? `${interpolate(openP, [0.35, 1], [66, 88], CLAMP_OUT).toFixed(1)}%`
            : '88%',
        maxWidth: 1340,
        height: 400,
        maxHeight: '100%',
        opacity:
          variant === 'card'
            ? interpolate(openP, [0.35, 0.72], [0, 1], CLAMP_OUT)
            : contentP,
        transform:
          variant === 'glyph'
            ? `translateY(${((1 - contentP) * 20).toFixed(2)}px)`
            : undefined,
      }}
    >
      {/* 左舱：TitaniumVault 光学字形门洞舱 */}
      <TitaniumVault
        tokens={tokens}
        topBeamColor={tokens.accent}
        topBeamGlow={tokens.accentGlow}
        glowColor={tokens.accentSoft}
        borderColor={`color-mix(in srgb, ${tokens.accent} 48%, ${tokens.vaultBorder})`}
        borderRadius={24}
        style={{
          flex: '0 0 28%',
          padding: '24px 20px',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 320 380"
          width="100%"
          height="100%"
          style={{ display: 'block', overflow: 'visible' }}
        >
          {/* 建筑感双层光学门洞拱框 */}
          <rect
            x="38"
            y="28"
            width="244"
            height="324"
            rx="122"
            fill={tokens.vaultWellBg}
            stroke={tokens.vaultWellBorder}
            strokeWidth="2.5"
          />
          <rect
            x="56"
            y="46"
            width="208"
            height="288"
            rx="104"
            fill="none"
            stroke={tokens.accent}
            strokeWidth="3"
            strokeDasharray="10 8"
          />
          <text
            x="160"
            y="196"
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={displayGlyph.length > 1 ? 92 : 136}
            fontWeight="900"
            fill={tokens.accent}
            fontFamily={tokens.fontFamily}
          >
            {displayGlyph}
          </text>
        </svg>
      </TitaniumVault>

      {/* 右舱：PaperChamber 点阵章节主舱 */}
      <PaperChamber
        tokens={tokens}
        dots
        borderColor={`color-mix(in srgb, ${tokens.accent} 52%, ${tokens.surfaceBorder})`}
        borderRadius={24}
        style={{
          flex: '1 1 72%',
          padding: '34px 46px',
          justifyContent: 'center',
          gap: 18,
          opacity: contentP,
          transform: `translateY(${((1 - contentP) * 14).toFixed(2)}px)`,
        }}
      >
        <BentoPill
          tokens={tokens}
          text={chapterTag}
          bg={tokens.accent}
          fg={tokens.accentInk}
          icon="arrowRight"
          mono
          style={{ alignSelf: 'flex-start', whiteSpace: 'normal', flexShrink: 1 }}
        />

        <div
          style={{
            fontSize: headlineSize,
            fontWeight: 900,
            lineHeight: 1.22,
            color: paperInk,
            letterSpacing: '-0.02em',
            minWidth: 0,
            overflowWrap: 'anywhere',
          }}
        >
          {headline}
        </div>

        <div
          style={{
            fontSize: 31,
            fontWeight: 700,
            lineHeight: 1.38,
            color: paperMuted,
            minWidth: 0,
            overflowWrap: 'anywhere',
          }}
        >
          {subheadline}
        </div>
      </PaperChamber>
    </BentoChassis>
  );

  if (variant === 'glyph') {
    const glyphOpacity = introP * interpolate(openP, [0, 0.78], [1, 0], CLAMP_OUT);
    const glyphPartX = openP * 240;
    const glyphScale = 1 + openP * 0.06;
    const showGlyphOverlay = glyphOpacity > 0.01;

    return (
      <ArchetypeStage {...props} hideHeader component="PortalBridgeShot" contractProps={props}>
        <ShotFrame shotId={shotId} layout="single" top={120} bottom={180} padX={80}>
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: '100%',
              minWidth: 0,
              minHeight: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {contentP > 0.01 && settledBento}

            {/* 前景巨型光学字形分幕快门（左右分幕隐退后卸载） */}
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
                  zIndex: 4,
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
                      y="278"
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={displayGlyph.length > 1 ? 250 : 350}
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
                      y="278"
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={displayGlyph.length > 1 ? 250 : 350}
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

  // 默认 'card' 模式：开启前为紧凑 TitaniumVault 门户预览窗，至 openFrame 展开为完整 BentoChassis
  const previewOpacity = introP * interpolate(openP, [0, 0.42], [1, 0], CLAMP_OUT);
  const showPreview = previewOpacity > 0.01;
  const showExpanded = openP > 0.35;

  return (
    <ArchetypeStage {...props} hideHeader component="PortalBridgeShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={120} bottom={180} padX={80}>
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            minWidth: 0,
            minHeight: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {showPreview && (
            <TitaniumVault
              tokens={tokens}
              topBeamColor={tokens.accent}
              topBeamGlow={tokens.accentGlow}
              glowColor={tokens.accentSoft}
              borderColor={tokens.accent}
              borderRadius={26}
              style={{
                position: 'absolute',
                width: 620,
                maxWidth: '92%',
                minHeight: 300,
                padding: '30px 38px',
                justifyContent: 'space-between',
                gap: 20,
                opacity: previewOpacity,
                zIndex: 4,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }} aria-hidden="true">
                <span style={{ width: 12, height: 12, borderRadius: 999, background: tokens.dotRed }} />
                <span style={{ width: 12, height: 12, borderRadius: 999, background: tokens.dotYellow }} />
                <span style={{ width: 12, height: 12, borderRadius: 999, background: tokens.dotGreen }} />
              </div>

              <div
                style={{
                  fontSize: 32,
                  fontWeight: 900,
                  color: tokens.accent,
                  fontFamily: tokens.monoFamily,
                  lineHeight: 1.24,
                  overflowWrap: 'anywhere',
                }}
              >
                {chapterTag}
              </div>

              <div
                aria-hidden="true"
                style={{
                  width: '64%',
                  height: 6,
                  borderRadius: 999,
                  background: `linear-gradient(90deg, ${tokens.accent}, transparent)`,
                }}
              />
            </TitaniumVault>
          )}

          {showExpanded && settledBento}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

PortalBridgeShot.displayName = 'PortalBridgeShot';
