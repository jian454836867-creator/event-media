import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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
 * 受控叙事母版 28：35mm 胶片漏光情绪卡（FilmLeakShot）
 * 复刻 motionlib/odfx.js leak：暖橙漏光光晕 + 齿孔胶片条 + 衬线情绪句
 */
export const FilmLeakShot: React.FC<FilmLeakShotProps> = (props) => {
  const { shotId, theme, reelLabel, headline, subheadline } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const p = interpolate(frame, [0, 16], [0, 1], CLAMP_OUT);
  const leakShift = interpolate(frame, [0, 60], [-80, 120], CLAMP_OUT);

  return (
    <ArchetypeStage {...props} component="FilmLeakShot" contractProps={props} hideHeader>
      <ShotFrame shotId={shotId} layout="single" top={130} bottom={180} padX={96}>
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            borderRadius: 24,
            background: tokens.darkPanelBg,
            border: `2px solid ${tokens.leakWarm}`,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '28px 64px',
            boxSizing: 'border-box',
            opacity: p,
          }}
        >
          {/* 暖橙漏光层 */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              background: `radial-gradient(ellipse 52% 85% at calc(18% + ${leakShift}px) 46%, ${tokens.leakWarm} 0%, ${tokens.leakGlow} 45%, transparent 72%)`,
              pointerEvents: 'none',
            }}
          />

          {/* 顶部齿孔条 */}
          <div aria-hidden="true" style={{ display: 'flex', justifyContent: 'space-between', opacity: 0.32 }}>
            {Array.from({ length: 14 }, (_, i) => (
              <span key={`t-${i}`} style={{ width: 28, height: 14, borderRadius: 3, background: tokens.darkPanelText }} />
            ))}
          </div>

          {/* 居中正文 */}
          <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 22 }}>
            <div style={{ fontSize: 28, fontWeight: 800, color: tokens.warn, fontFamily: tokens.monoFamily, letterSpacing: '0.1em' }}>
              {reelLabel}
            </div>
            <div style={{ fontSize: 78, fontWeight: 900, color: tokens.darkPanelText, lineHeight: 1.2 }}>
              {headline}
            </div>
            <div style={{ fontSize: 38, fontStyle: 'italic', fontFamily: tokens.serifFamily, color: tokens.darkPanelMuted }}>
              {subheadline}
            </div>
          </div>

          {/* 底部齿孔条 */}
          <div aria-hidden="true" style={{ display: 'flex', justifyContent: 'space-between', opacity: 0.32 }}>
            {Array.from({ length: 14 }, (_, i) => (
              <span key={`b-${i}`} style={{ width: 28, height: 14, borderRadius: 3, background: tokens.darkPanelText }} />
            ))}
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

FilmLeakShot.displayName = 'FilmLeakShot';
