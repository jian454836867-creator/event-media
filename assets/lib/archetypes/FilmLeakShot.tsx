import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, TitaniumVault } from './bento';
import type { BaseArchetypeProps } from './types';

export interface FilmLeakShotProps extends BaseArchetypeProps {
  /** 胶片卷标（如 "REEL 07 · CHAPTER IV"） */
  readonly reelLabel: string;
  /** 情绪金句主标 */
  readonly headline: string;
  /** 英文斜体衬线副句 */
  readonly subheadline: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 28：35mm 胶片漏光情绪卡（FilmLeakShot · Optical Bento 3.0）
 * BentoChassis + 变形宽银幕黑钛胶片暗舱 + 多层有机暖金径向光学炫光晕染 + 高雅衬线副标
 */
export const FilmLeakShot: React.FC<FilmLeakShotProps> = (props) => {
  const { shotId, theme, reelLabel, headline, subheadline } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const p = interpolate(frame, [0, 16], [0, 1], CLAMP_OUT);
  const leakShift = interpolate(frame, [0, 60], [-70, 110], CLAMP_OUT);
  const headlineSize = headline.length > 26 ? 54 : 68;

  return (
    <ArchetypeStage {...props} component="FilmLeakShot" contractProps={props} hideHeader>
      <ShotFrame shotId={shotId} layout="single" top={130} bottom={180} padX={84}>
        <BentoChassis
          tokens={tokens}
          padding={14}
          style={{
            width: '86%',
            maxWidth: 1280,
            height: 'auto',
            maxHeight: '100%',
            opacity: p,
          }}
        >
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.warn}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.leakGlow}
            borderColor={tokens.leakWarm}
            borderRadius={24}
            style={{
              width: '100%',
              padding: '26px 54px',
              justifyContent: 'center',
              gap: 24,
            }}
          >
            {/* 多层有机暖金变形宽银幕径向炫光层 */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                background: [
                  `radial-gradient(ellipse 56% 88% at calc(16% + ${leakShift.toFixed(1)}px) 46%, ${tokens.leakWarm} 0%, ${tokens.leakGlow} 44%, transparent 74%)`,
                  `radial-gradient(ellipse 44% 64% at calc(86% - ${(leakShift * 0.45).toFixed(1)}px) 20%, ${tokens.accentSoft} 0%, transparent 68%)`,
                  `radial-gradient(circle at 50% 105%, ${tokens.leakGlow} 0%, transparent 56%)`,
                ].join(', '),
                pointerEvents: 'none',
              }}
            />

            {/* 变形宽银幕水平炫光拉丝线 */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: '52%',
                height: 2,
                background: `linear-gradient(90deg, transparent 0%, ${tokens.leakGlow} 26%, ${tokens.leakWarm} 48%, ${tokens.leakGlow} 74%, transparent 100%)`,
                opacity: 0.65,
                pointerEvents: 'none',
              }}
            />

            {/* 顶部 35mm 光学齿孔轨 */}
            <div
              aria-hidden="true"
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingBottom: 12,
                borderBottom: `1px solid ${tokens.vaultWellBorder}`,
                opacity: 0.46,
              }}
            >
              {Array.from({ length: 16 }, (_, i) => (
                <span
                  key={`t-${i}`}
                  style={{
                    width: 24,
                    height: 12,
                    borderRadius: 3,
                    background: tokens.vaultWellBg,
                    border: `1px solid ${tokens.darkPanelBorder}`,
                  }}
                />
              ))}
            </div>

            {/* 居中变形宽银幕情绪主文 */}
            <div
              style={{
                position: 'relative',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 18,
                minWidth: 0,
                minHeight: 0,
              }}
            >
              <BentoPill
                tokens={tokens}
                text={reelLabel}
                bg={tokens.warnSoft}
                fg={tokens.warn}
                borderColor={tokens.leakWarm}
                ledColor={tokens.warn}
                ledGlow={tokens.accentGlow}
                mono
                style={{ alignSelf: 'flex-start', whiteSpace: 'normal', flexShrink: 1 }}
              />

              <div
                style={{
                  fontSize: headlineSize,
                  fontWeight: 900,
                  color: tokens.darkPanelText,
                  lineHeight: 1.2,
                  letterSpacing: '-0.015em',
                  minWidth: 0,
                  overflowWrap: 'anywhere',
                }}
              >
                {headline}
              </div>

              <div
                style={{
                  fontSize: 34,
                  fontStyle: 'italic',
                  fontFamily: tokens.serifFamily,
                  color: tokens.textSecondary,
                  lineHeight: 1.32,
                  minWidth: 0,
                  overflowWrap: 'anywhere',
                }}
              >
                {subheadline}
              </div>
            </div>

            {/* 底部 35mm 光学齿孔轨 */}
            <div
              aria-hidden="true"
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingTop: 12,
                borderTop: `1px solid ${tokens.vaultWellBorder}`,
                opacity: 0.46,
              }}
            >
              {Array.from({ length: 16 }, (_, i) => (
                <span
                  key={`b-${i}`}
                  style={{
                    width: 24,
                    height: 12,
                    borderRadius: 3,
                    background: tokens.vaultWellBg,
                    border: `1px solid ${tokens.darkPanelBorder}`,
                  }}
                />
              ))}
            </div>
          </TitaniumVault>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

FilmLeakShot.displayName = 'FilmLeakShot';
