import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface GlyphCutShotProps extends BaseArchetypeProps {
  /** 超大单字或双字开窗主体（如 "破" / "卷" / "变"） */
  readonly glyph: string;
  /** 右侧/下方主标语 */
  readonly caption: string;
  /** 英文小标 */
  readonly kicker?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 26：超大汉字字形开窗（GlyphCutShot）
 * 复刻 motionlib/cutdesk.js glyphcut：巨型字形内部动态渐变光流 + 右侧观点卡片
 */
export const GlyphCutShot: React.FC<GlyphCutShotProps> = (props) => {
  const { shotId, theme, glyph, caption, kicker = 'EVENT · FOCUS' } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const p = interpolate(frame, [0, 18], [0, 1], CLAMP_OUT);
  const shift = (frame * 3) % 400;

  return (
    <ArchetypeStage {...props} component="GlyphCutShot" contractProps={props} hideHeader>
      <ShotFrame shotId={shotId} layout="split-2col" columns="0.95fr 1.05fr" top={130} bottom={180} padX={96} gap={36}>
        {/* 左栏：巨型汉字 SVG 镂空开窗 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: p }}>
          <svg viewBox="0 0 640 580" width="100%" height="100%" style={{ display: 'block' }}>
            <defs>
              <linearGradient id={`glyphFlow-${shotId}`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor={tokens.accent} />
                <stop offset="50%" stopColor={tokens.warn} />
                <stop offset="100%" stopColor={tokens.info} />
              </linearGradient>
              <pattern
                id={`glyphStripe-${shotId}`}
                width="40"
                height="40"
                patternUnits="userSpaceOnUse"
                patternTransform={`translate(${shift}, 0) rotate(35)`}
              >
                <rect width="40" height="40" fill={`url(#glyphFlow-${shotId})`} />
                <rect width="14" height="40" fill={tokens.maskWhite} fillOpacity="0.22" />
              </pattern>
            </defs>
            <text
              x="320"
              y="450"
              textAnchor="middle"
              fontSize={glyph.length > 1 ? '320' : '460'}
              fontWeight="900"
              fill={`url(#glyphStripe-${shotId})`}
              stroke={tokens.maskWhite}
              strokeOpacity="0.28"
              strokeWidth="4"
              fontFamily={tokens.fontFamily}
            >
              {glyph.slice(0, 2)}
            </text>
          </svg>
        </div>

        {/* 右栏：编辑部观点白卡 */}
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <div
            style={{
              width: '100%',
              borderRadius: 24,
              background: tokens.preferLightSurface ? tokens.paperBg : tokens.surfaceAltBg,
              border: `3px solid ${tokens.accent}`,
              boxShadow: tokens.shadowLg,
              padding: '44px 48px',
              display: 'flex',
              flexDirection: 'column',
              gap: 20,
              opacity: p,
              transform: `translateY(${((1 - p) * 24).toFixed(2)}px)`,
            }}
          >
            <div style={{ fontSize: 28, fontWeight: 900, color: tokens.info, fontFamily: tokens.monoFamily }}>
              {kicker}
            </div>
            <div
              style={{
                fontSize: 54,
                fontWeight: 900,
                lineHeight: 1.28,
                color: tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary,
              }}
            >
              {caption}
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

GlyphCutShot.displayName = 'GlyphCutShot';
