import React from 'react';
import { Easing, Img, OffthreadVideo, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import shijianLogoOutroHold from '../brand/shijian-logo-outro-hold.png';
import shijianLogoOutroVideo from '../brand/shijian-logo-outro.mp4';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface BrandSignOutroShotProps extends BaseArchetypeProps {
  /** 频道主品牌名（默认 "事件"） */
  readonly brandName?: string;
  /** 频道标语 */
  readonly tagline: string;
  /** 底部元数据（默认 "SHIJIAN · DEEP INVESTIGATION · 2026"） */
  readonly meta?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const LOGO_VIDEO_DURATION_SEC = 2.93;

/**
 * 受控叙事母版 41：「事件」品牌片尾签名（BrandSignOutroShot）
 * 「事件」专属片尾 Logo 动画拼合定格 + 品牌名与标语落定（无缝融底、超长片尾自动切换静帧定格）
 */
export const BrandSignOutroShot: React.FC<BrandSignOutroShotProps> = (props) => {
  const {
    shotId,
    theme,
    brandName = '事件',
    tagline,
    meta = 'SHIJIAN · DEEP INVESTIGATION · 2026',
  } = props;
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const tokens = resolveArchetypeTheme(theme);

  const textP = interpolate(frame, [14, 28], [0, 1], CLAMP_OUT);
  const logoVideoEndFrame = Math.max(1, Math.floor(LOGO_VIDEO_DURATION_SEC * fps));
  const useStaticHold = frame >= logoVideoEndFrame;
  const edgeFeatherMask = `radial-gradient(circle, ${tokens.maskWhite} 64%, transparent 99%)`;

  return (
    <ArchetypeStage {...props} component="BrandSignOutroShot" contractProps={props} hideHeader>
      <ShotFrame shotId={shotId} layout="single" top={130} bottom={180} padX={110}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 28,
            textAlign: 'center',
          }}
        >
          {/* 「事件」品牌片尾 Logo 动画（前 2.93s 播放拼合动画，随后切换像素对齐透明静帧定格） */}
          <div
            aria-hidden="true"
            style={{
              width: 240,
              height: 240,
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative',
            }}
          >
            {useStaticHold ? (
              <Img
                src={shijianLogoOutroHold}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
            ) : (
              <OffthreadVideo
                src={shijianLogoOutroVideo}
                muted
                volume={0}
                pauseWhenBuffering={false}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  display: 'block',
                  mixBlendMode: 'lighten',
                  maskImage: edgeFeatherMask,
                  WebkitMaskImage: edgeFeatherMask,
                }}
              />
            )}
          </div>

          <div
            style={{
              fontSize: 78,
              fontWeight: 900,
              color: tokens.textPrimary,
              letterSpacing: '0.06em',
              opacity: textP,
              transform: `translateY(${((1 - textP) * 16).toFixed(2)}px)`,
            }}
          >
            {brandName}
          </div>

          <div
            style={{
              fontSize: 38,
              fontWeight: 800,
              color: tokens.accent,
              opacity: textP,
            }}
          >
            {tagline}
          </div>

          <div
            aria-hidden="true"
            style={{
              width: 240,
              height: 2,
              borderRadius: 2,
              background: tokens.accent,
              boxShadow: `0 0 16px ${tokens.accentGlow}`,
              opacity: textP,
            }}
          />

          <div
            style={{
              fontSize: 26,
              fontWeight: 700,
              color: tokens.textMuted,
              fontFamily: tokens.monoFamily,
              letterSpacing: '0.12em',
              opacity: textP,
            }}
          >
            {meta}
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

BrandSignOutroShot.displayName = 'BrandSignOutroShot';
