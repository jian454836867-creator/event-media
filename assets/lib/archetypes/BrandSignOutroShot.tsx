import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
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

/**
 * 受控叙事母版 41：「事件」品牌拼装片尾签名（BrandSignOutroShot）
 * 复刻 motionlib/odfx.js sign：四象限品牌徽章从四向拼装 + 标语落定（彻底去原作者化）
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
  const tokens = resolveArchetypeTheme(theme);

  const assembleP = interpolate(frame, [0, 18], [0, 1], CLAMP_OUT);
  const textP = interpolate(frame, [14, 28], [0, 1], CLAMP_OUT);
  const spread = (1 - assembleP) * 44;

  return (
    <ArchetypeStage {...props} hideHeader>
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
          {/* 四块拼装品牌标识 */}
          <svg aria-hidden="true" viewBox="0 0 180 180" width="150" height="150" style={{ display: 'block' }}>
            <rect x={24 - spread} y={24 - spread} width="58" height="58" rx="12" fill={tokens.accent} />
            <rect x={98 + spread} y={24 - spread} width="58" height="58" rx="12" fill="#FFFFFF" fillOpacity="0.92" />
            <rect x={24 - spread} y={98 + spread} width="58" height="58" rx="12" fill="#FFFFFF" fillOpacity="0.92" />
            <rect x={98 + spread} y={98 + spread} width="58" height="58" rx="12" fill={tokens.info} />
          </svg>

          <div
            style={{
              fontSize: 78,
              fontWeight: 900,
              color: '#FFFFFF',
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
              fontWeight: 700,
              color: tokens.accent,
              opacity: textP,
            }}
          >
            {tagline}
          </div>

          <div
            style={{
              fontSize: 26,
              fontWeight: 700,
              color: tokens.textMuted,
              fontFamily: tokens.monoFamily,
              letterSpacing: '0.1em',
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
