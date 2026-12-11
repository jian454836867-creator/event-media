import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface EquationTileSpec {
  readonly label: string;
  readonly sublabel: string;
  readonly revealFrame: number;
}

export interface LogoEquationShotProps extends BaseArchetypeProps {
  /** 等式左侧相加要素（2 个） */
  readonly leftTerms: readonly [EquationTileSpec, EquationTileSpec];
  /** 等式右侧最终结果 */
  readonly resultTerm: EquationTileSpec;
  /** 底部核心一句总结 */
  readonly takeaway?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 21：要素等式收尾（LogoEquationShot）
 * 复刻 motionlib/wall.js logos：[要素 A] + [要素 B] = [终局结果] 卡片弹入与明黄结果发光
 */
export const LogoEquationShot: React.FC<LogoEquationShotProps> = (props) => {
  const { shotId, theme, leftTerms, resultTerm, takeaway } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const isLightCard = tokens.preferLightSurface;
  const p0 = interpolate(frame, [leftTerms[0].revealFrame, leftTerms[0].revealFrame + 14], [0, 1], CLAMP_OUT);
  const p1 = interpolate(frame, [leftTerms[1].revealFrame, leftTerms[1].revealFrame + 14], [0, 1], CLAMP_OUT);
  const pr = interpolate(frame, [resultTerm.revealFrame, resultTerm.revealFrame + 14], [0, 1], CLAMP_OUT);

  const tileStyle = (p: number, isResult: boolean): React.CSSProperties => ({
    borderRadius: 24,
    background: isResult ? tokens.accent : isLightCard ? tokens.surfaceBg : tokens.surfaceAltBg,
    border: isResult ? `3px solid ${tokens.accent}` : `1.5px solid ${tokens.surfaceBorder}`,
    boxShadow: isResult ? tokens.shadowLg : tokens.shadowMd,
    padding: '44px 32px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    textAlign: 'center',
    opacity: p,
    transform: `translateY(${((1 - p) * 24).toFixed(2)}px)`,
    overflow: 'hidden',
  });

  return (
    <ArchetypeStage {...props} component="LogoEquationShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 38 }}>
          <div
            style={{
              width: '100%',
              display: 'grid',
              gridTemplateColumns: '1fr 64px 1fr 64px 1.15fr',
              alignItems: 'center',
              gap: 14,
            }}
          >
            <div style={tileStyle(p0, false)}>
              <div style={{ fontSize: 44, fontWeight: 900, color: isLightCard ? tokens.paperInk : tokens.textPrimary }}>
                {leftTerms[0].label}
              </div>
              <div style={{ fontSize: 28, fontWeight: 700, color: isLightCard ? tokens.paperInkMuted : tokens.textSecondary }}>
                {leftTerms[0].sublabel}
              </div>
            </div>

            <div style={{ fontSize: 56, fontWeight: 900, color: tokens.accent, textAlign: 'center', opacity: p1 }}>+</div>

            <div style={tileStyle(p1, false)}>
              <div style={{ fontSize: 44, fontWeight: 900, color: isLightCard ? tokens.paperInk : tokens.textPrimary }}>
                {leftTerms[1].label}
              </div>
              <div style={{ fontSize: 28, fontWeight: 700, color: isLightCard ? tokens.paperInkMuted : tokens.textSecondary }}>
                {leftTerms[1].sublabel}
              </div>
            </div>

            <div style={{ fontSize: 56, fontWeight: 900, color: tokens.accent, textAlign: 'center', opacity: pr }}>=</div>

            <div style={tileStyle(pr, true)}>
              <div style={{ fontSize: 48, fontWeight: 900, color: tokens.accentInk }}>
                {resultTerm.label}
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: tokens.accentInk, opacity: 0.85 }}>
                {resultTerm.sublabel}
              </div>
            </div>
          </div>

          {takeaway && (
            <div
              style={{
                fontSize: 34,
                fontWeight: 800,
                color: tokens.textPrimary,
                textAlign: 'center',
                opacity: pr,
              }}
            >
              {takeaway}
            </div>
          )}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

LogoEquationShot.displayName = 'LogoEquationShot';
