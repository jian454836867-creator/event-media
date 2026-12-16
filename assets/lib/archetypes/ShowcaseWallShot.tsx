import React from 'react';
import { Easing, Img, interpolate, useCurrentFrame } from 'remotion';
import { resolveAssetSrc } from '../helpers/resolveAssetSrc';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface ShowcaseWallShotProps extends BaseArchetypeProps {
  /** 网格展示卡标题或图片列表（最多 8 项，可传图片路径或短标签卡） */
  readonly tiles: readonly { readonly label: string; readonly tag?: string; readonly imageSrc?: string }[];
  /** 中心主压场标题 */
  readonly headline: string;
  /** 中心副标 */
  readonly subheadline?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 23：开场多格网页/封面展示墙（ShowcaseWallShot · Optical Bento 3.0）
 * 背景 4×2 光学纸舱档案墙柔和景深退后 + 中央阳极黑钛金库主匾聚光破屏
 */
export const ShowcaseWallShot: React.FC<ShowcaseWallShotProps> = (props) => {
  const { shotId, theme, tiles, headline, subheadline } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const wallP = interpolate(frame, [0, 18], [0, 1], CLAMP_OUT);
  const heroP = interpolate(frame, [10, 26], [0, 1], CLAMP_OUT);
  const heroScale = interpolate(heroP, [0, 1], [0.98, 1.02], CLAMP_OUT);

  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  return (
    <ArchetypeStage {...props} hideHeader component="ShowcaseWallShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={120} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          padding={14}
          style={{ position: 'relative', overflow: 'hidden' }}
        >
          {/* 4×2 光学白纸档案墙背景层（柔和退景） */}
          <div
            style={{
              position: 'absolute',
              inset: 14,
              display: 'grid',
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              gridTemplateRows: 'repeat(2, minmax(0, 1fr))',
              gap: 14,
              opacity: wallP * 0.46,
              boxSizing: 'border-box',
              minWidth: 0,
              minHeight: 0,
            }}
          >
            {tiles.slice(0, 8).map((tile, idx) => (
              <PaperChamber
                key={`sw-${idx}`}
                tokens={tokens}
                dots
                borderRadius={18}
                style={{ minWidth: 0, minHeight: 0 }}
              >
                {/* 拟真光学视窗顶栏 */}
                <div
                  aria-hidden="true"
                  style={{
                    height: 28,
                    background: tokens.windowBarBg,
                    borderBottom: `1px solid ${tokens.surfaceBorder}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0 12px',
                    flexShrink: 0,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 999, background: tokens.dotRed }} />
                    <span style={{ width: 8, height: 8, borderRadius: 999, background: tokens.dotYellow }} />
                    <span style={{ width: 8, height: 8, borderRadius: 999, background: tokens.dotGreen }} />
                  </div>
                  <span
                    style={{
                      width: 44,
                      height: 5,
                      borderRadius: 999,
                      background: tokens.recessedWellBg,
                    }}
                  />
                </div>

                {tile.imageSrc ? (
                  <Img
                    src={resolveAssetSrc(tile.imageSrc)}
                    style={{ width: '100%', flex: 1, minHeight: 0, objectFit: 'cover' }}
                  />
                ) : (
                  <div
                    style={{
                      flex: 1,
                      minWidth: 0,
                      minHeight: 0,
                      padding: '14px 18px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      gap: 8,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 28,
                        fontWeight: 900,
                        lineHeight: 1.24,
                        color: paperInk,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {tile.label}
                    </div>
                    {tile.tag && (
                      <div
                        style={{
                          fontSize: 26,
                          fontWeight: 700,
                          lineHeight: 1.2,
                          color: paperMuted,
                          fontFamily: tokens.monoFamily,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {tile.tag}
                      </div>
                    )}
                  </div>
                )}
              </PaperChamber>
            ))}
          </div>

          {/* 景深暗角晕染隔离层 */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              background: `radial-gradient(ellipse 68% 64% at 50% 50%, ${tokens.scrimStrong} 0%, ${tokens.scrimSoft} 52%, transparent 86%)`,
              pointerEvents: 'none',
              opacity: heroP,
            }}
          />

          {/* 中央黑钛聚光主匾 */}
          <div
            style={{
              position: 'relative',
              zIndex: 2,
              width: '100%',
              height: '100%',
              minWidth: 0,
              minHeight: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px 32px',
              boxSizing: 'border-box',
            }}
          >
            <TitaniumVault
              tokens={tokens}
              topBeamColor={tokens.accent}
              topBeamGlow={tokens.accentGlow}
              glowColor={tokens.accentSoft}
              borderColor={`color-mix(in srgb, ${tokens.accent} 58%, ${tokens.vaultBorder})`}
              borderRadius={28}
              style={{
                maxWidth: 1220,
                width: '84%',
                maxHeight: '94%',
                padding: '38px 56px',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                gap: 16,
                opacity: heroP,
                transform: `translateY(${((1 - heroP) * 22).toFixed(2)}px) scale(${heroScale.toFixed(4)})`,
              }}
            >
              {/* 顶部光学装饰导引环 */}
              <div
                aria-hidden="true"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '6px 16px',
                  borderRadius: 999,
                  background: tokens.vaultWellBg,
                  border: `1px solid ${tokens.vaultWellBorder}`,
                  color: tokens.accent,
                }}
              >
                <VectorIcon name="layers" color={tokens.accent} size={22} />
                <span
                  style={{
                    width: 36,
                    height: 3,
                    borderRadius: 999,
                    background: tokens.accent,
                    boxShadow: `0 0 12px ${tokens.accentGlow}`,
                  }}
                />
              </div>

              <div
                style={{
                  fontSize: 58,
                  fontWeight: 900,
                  color: tokens.darkPanelText,
                  lineHeight: 1.2,
                  letterSpacing: '-0.015em',
                  maxWidth: '100%',
                  overflowWrap: 'anywhere',
                }}
              >
                {headline}
              </div>

              {subheadline && (
                <div
                  style={{
                    padding: '10px 26px',
                    borderRadius: 16,
                    background: tokens.vaultWellBg,
                    border: `1px solid ${tokens.vaultWellBorder}`,
                    fontSize: 32,
                    fontWeight: 800,
                    lineHeight: 1.3,
                    color: tokens.accent,
                    maxWidth: '100%',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {subheadline}
                </div>
              )}
            </TitaniumVault>
          </div>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

ShowcaseWallShot.displayName = 'ShowcaseWallShot';
