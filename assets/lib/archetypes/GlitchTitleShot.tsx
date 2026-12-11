import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface GlitchTitleShotProps extends BaseArchetypeProps {
  /** 信号频道眉题（如 ">> SIGNAL · CH-01"） */
  readonly signalKicker?: string;
  /** 超大故障主标题（建议 <= 8 字） */
  readonly headline: string;
  /** 副标题说明 */
  readonly subheadline: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 27：青/洋红像散故障标题（GlitchTitleShot）
 * 复刻 motionlib/odfx.js glitch：前 18 帧阻尼像散错位，随后干脆定格读屏
 */
export const GlitchTitleShot: React.FC<GlitchTitleShotProps> = (props) => {
  const { shotId, theme, signalKicker = '>> SIGNAL · ALERT', headline, subheadline } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const p = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  // 阻尼归零：前 18 帧有青/洋红像散错位，之后完全静止定格
  const decay = frame < 18 ? Math.max(0, 1 - frame / 18) : 0;
  const shiftX = Math.sin(frame * 2.9) * 10 * decay;

  return (
    <ArchetypeStage {...props} component="GlitchTitleShot" contractProps={props} hideHeader>
      <ShotFrame shotId={shotId} layout="single" top={140} bottom={180} padX={110}>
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
            opacity: p,
          }}
        >
          <div
            style={{
              padding: '8px 22px',
              borderRadius: 8,
              background: tokens.dangerSoft,
              border: `1.5px solid ${tokens.danger}`,
              color: tokens.danger,
              fontSize: 28,
              fontWeight: 900,
              fontFamily: tokens.monoFamily,
              letterSpacing: '0.08em',
            }}
          >
            {signalKicker}
          </div>

          <div style={{ position: 'relative', padding: '10px 24px' }}>
            {decay > 0.02 && (
              <>
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: '10px 24px',
                    fontSize: 132,
                    fontWeight: 900,
                    lineHeight: 1.12,
                    color: tokens.glitchCyan,
                    opacity: 0.72 * decay,
                    transform: `translateX(${(-shiftX).toFixed(2)}px)`,
                  }}
                >
                  {headline}
                </div>
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: '10px 24px',
                    fontSize: 132,
                    fontWeight: 900,
                    lineHeight: 1.12,
                    color: tokens.glitchRed,
                    opacity: 0.72 * decay,
                    transform: `translateX(${shiftX.toFixed(2)}px)`,
                  }}
                >
                  {headline}
                </div>
              </>
            )}
            <div
              style={{
                position: 'relative',
                fontSize: 132,
                fontWeight: 900,
                lineHeight: 1.12,
                color: tokens.textPrimary,
                letterSpacing: '-0.02em',
              }}
            >
              {headline}
            </div>
          </div>

          <div style={{ fontSize: 40, fontWeight: 700, color: tokens.accent }}>
            {subheadline}
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

GlitchTitleShot.displayName = 'GlitchTitleShot';
