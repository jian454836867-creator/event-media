import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault } from './bento';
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
 * 受控叙事母版 26：超大汉字字形开窗（GlyphCutShot · Optical Bento 3.0）
 * 左 TitaniumVault 雕塑级巨型汉字金库舱（带径向聚光）× 右 PaperChamber 点阵高反差破题论点主舱
 */
export const GlyphCutShot: React.FC<GlyphCutShotProps> = (props) => {
  const { shotId, theme, glyph, caption, kicker = 'EVENT · FOCUS' } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const p = interpolate(frame, [0, 18], [0, 1], CLAMP_OUT);
  const shift = (frame * 2.8) % 360;

  const displayGlyph = glyph.slice(0, 2);
  const glyphSize = displayGlyph.length > 1 ? 236 : 380;
  const captionSize = caption.length > 36 ? 40 : 48;
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;

  return (
    <ArchetypeStage {...props} component="GlyphCutShot" contractProps={props} hideHeader>
      <ShotFrame shotId={shotId} layout="single" top={130} bottom={180} padX={80}>
        <BentoChassis
          tokens={tokens}
          padding={14}
          gap={16}
          style={{
            width: '88%',
            maxWidth: 1320,
            height: 430,
            maxHeight: '100%',
            opacity: p,
          }}
        >
          {/* 左舱：TitaniumVault 雕塑级巨型汉字金库舱 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            borderColor={`color-mix(in srgb, ${tokens.accent} 42%, ${tokens.vaultBorder})`}
            borderRadius={24}
            style={{
              flex: '0 0 44%',
              padding: '20px 24px',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {/* 居中径向聚光晕 */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                background: `radial-gradient(circle at 50% 50%, ${tokens.accentSoft} 0%, transparent 66%)`,
                pointerEvents: 'none',
              }}
            />

            <svg
              viewBox="0 0 640 560"
              width="100%"
              height="100%"
              style={{ display: 'block', overflow: 'visible', position: 'relative' }}
            >
              <defs>
                <linearGradient id={`glyphFlow-${shotId}`} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor={tokens.maskWhite} />
                  <stop offset="48%" stopColor={tokens.accent} />
                  <stop offset="100%" stopColor={tokens.warn} />
                </linearGradient>
                <pattern
                  id={`glyphStripe-${shotId}`}
                  width="44"
                  height="44"
                  patternUnits="userSpaceOnUse"
                  patternTransform={`translate(${shift.toFixed(1)}, 0) rotate(32)`}
                >
                  <rect width="44" height="44" fill={`url(#glyphFlow-${shotId})`} />
                  <rect width="14" height="44" fill={tokens.maskWhite} fillOpacity="0.24" />
                </pattern>
              </defs>

              {/* 精密光学对位圆环与角标 */}
              <g aria-hidden="true" fill="none" stroke={tokens.vaultWellBorder} strokeWidth="1.8">
                <circle cx="320" cy="280" r="228" strokeDasharray="6 8" />
                <circle cx="320" cy="280" r="186" />
                <path d="M 36 68 L 36 36 L 68 36" stroke={tokens.accent} strokeWidth="2.5" />
                <path d="M 572 36 L 604 36 L 604 68" stroke={tokens.accent} strokeWidth="2.5" />
                <path d="M 36 492 L 36 524 L 68 524" stroke={tokens.accent} strokeWidth="2.5" />
                <path d="M 572 524 L 604 524 L 604 492" stroke={tokens.accent} strokeWidth="2.5" />
              </g>

              <text
                x="320"
                y="286"
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={glyphSize}
                fontWeight="900"
                fill={`url(#glyphStripe-${shotId})`}
                stroke={tokens.accent}
                strokeOpacity="0.55"
                strokeWidth="3.5"
                fontFamily={tokens.fontFamily}
              >
                {displayGlyph}
              </text>
            </svg>
          </TitaniumVault>

          {/* 右舱：PaperChamber 点阵高反差破题论点主舱 */}
          <PaperChamber
            tokens={tokens}
            dots
            borderColor={`color-mix(in srgb, ${tokens.accent} 48%, ${tokens.surfaceBorder})`}
            borderRadius={24}
            style={{
              flex: '1 1 56%',
              padding: '32px 44px',
              justifyContent: 'center',
              gap: 22,
              transform: `translateY(${((1 - p) * 20).toFixed(2)}px)`,
            }}
          >
            {/* 左侧金脊导条 */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: 0,
                top: 38,
                bottom: 38,
                width: 6,
                borderTopRightRadius: 6,
                borderBottomRightRadius: 6,
                background: tokens.accent,
                boxShadow: `0 0 14px ${tokens.accentGlow}`,
              }}
            />

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, minWidth: 0 }}>
              <BentoPill
                tokens={tokens}
                text={kicker}
                bg={tokens.infoSoft}
                fg={tokens.info}
                borderColor={tokens.info}
                icon="bolt"
                mono
                style={{ whiteSpace: 'normal', flexShrink: 1 }}
              />
              <span
                aria-hidden="true"
                style={{
                  width: 48,
                  height: 4,
                  borderRadius: 999,
                  background: tokens.accent,
                  flexShrink: 0,
                }}
              />
            </div>

            <div
              style={{
                minHeight: 0,
                minWidth: 0,
                display: 'flex',
                alignItems: 'center',
                fontSize: captionSize,
                fontWeight: 900,
                lineHeight: 1.28,
                color: paperInk,
                letterSpacing: '-0.015em',
                overflowWrap: 'anywhere',
                textWrap: 'balance',
              }}
            >
              {caption}
            </div>

            <div
              aria-hidden="true"
              style={{
                height: 2,
                width: '100%',
                background: `linear-gradient(90deg, ${tokens.accent} 0%, ${tokens.surfaceBorder} 60%, transparent 100%)`,
              }}
            />
          </PaperChamber>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

GlyphCutShot.displayName = 'GlyphCutShot';
