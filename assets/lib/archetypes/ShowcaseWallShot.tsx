import React from 'react';
import { Easing, Img, interpolate, useCurrentFrame } from 'remotion';
import { resolveAssetSrc } from '../helpers/resolveAssetSrc';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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
 * 受控叙事母版 23：开场多格网页/封面展示墙（ShowcaseWallShot）
 * 复刻 motionlib/showcase.js：多格作品/页面网格微倾排布 + 中心主标题卡压场
 */
export const ShowcaseWallShot: React.FC<ShowcaseWallShotProps> = (props) => {
  const { shotId, theme, tiles, headline, subheadline } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const wallP = interpolate(frame, [0, 18], [0, 1], CLAMP_OUT);
  const heroP = interpolate(frame, [12, 26], [0, 1], CLAMP_OUT);

  return (
    <ArchetypeStage {...props} hideHeader component="ShowcaseWallShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={120} bottom={180} padX={76}>
        <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', borderRadius: 24 }}>
          {/* 4×2 展示墙背景格 */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'grid',
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              gridTemplateRows: 'repeat(2, minmax(0, 1fr))',
              gap: 18,
              padding: 16,
              opacity: wallP * 0.42,
              boxSizing: 'border-box',
            }}
          >
            {tiles.slice(0, 8).map((tile, idx) => (
              <div
                key={`sw-${idx}`}
                style={{
                  borderRadius: 16,
                  background: tokens.paperBg,
                  border: `1.5px solid ${tokens.surfaceBorder}`,
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <div
                  aria-hidden="true"
                  style={{
                    height: 26,
                    background: tokens.windowBarBg,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '0 10px',
                    flexShrink: 0,
                  }}
                >
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: tokens.dotRed }} />
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: tokens.dotYellow }} />
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: tokens.dotGreen }} />
                </div>
                {tile.imageSrc ? (
                  <Img src={resolveAssetSrc(tile.imageSrc)} style={{ width: '100%', flex: 1, objectFit: 'cover' }} />
                ) : (
                  <div
                    style={{
                      flex: 1,
                      padding: 16,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      gap: 8,
                    }}
                  >
                    <div style={{ fontSize: 28, fontWeight: 900, color: tokens.paperInk }}>{tile.label}</div>
                    {tile.tag && (
                      <div style={{ fontSize: 26, fontWeight: 700, color: tokens.paperInkMuted, fontFamily: tokens.monoFamily }}>
                        {tile.tag}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* 居中压场主标题卡 */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 40,
            }}
          >
            <div
              style={{
                borderRadius: 26,
                background: `color-mix(in srgb, ${tokens.darkPanelBg} 92%, transparent)`,
                border: `3px solid ${tokens.accent}`,
                boxShadow: tokens.shadowLg,
                padding: '44px 68px',
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                gap: 18,
                opacity: heroP,
                transform: `translateY(${((1 - heroP) * 24).toFixed(2)}px)`,
              }}
            >
              <div style={{ fontSize: 72, fontWeight: 900, color: tokens.darkPanelText, lineHeight: 1.18 }}>
                {headline}
              </div>
              {subheadline && (
                <div style={{ fontSize: 34, fontWeight: 700, color: tokens.accent }}>
                  {subheadline}
                </div>
              )}
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

ShowcaseWallShot.displayName = 'ShowcaseWallShot';
