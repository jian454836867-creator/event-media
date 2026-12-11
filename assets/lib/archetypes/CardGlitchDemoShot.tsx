import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface CardGlitchDemoShotProps extends BaseArchetypeProps {
  /** 演示卡片文案（如 "核心论点卡"） */
  readonly cardText: string;
  /** 三项常见故障标签 */
  readonly faultLabels: readonly [string, string, string];
  /** 恢复正常的帧号（默认 52） */
  readonly restoreFrame?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 36：卡片故障点名演示（CardGlitchDemoShot）
 * 复刻 motionlib/break.js：演示变色/挤字/超框三项故障红标点名 → 到点恢复标准状态
 */
export const CardGlitchDemoShot: React.FC<CardGlitchDemoShotProps> = (props) => {
  const { shotId, theme, cardText, faultLabels, restoreFrame = 52 } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const restored = frame >= restoreFrame;
  const phase = restored ? 3 : frame < 18 ? 0 : frame < 35 ? 1 : 2;
  const p = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);

  return (
    <ArchetypeStage {...props} component="CardGlitchDemoShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={130}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 32,
            opacity: p,
          }}
        >
          {/* 主展示卡 */}
          <div
            style={{
              width: '72%',
              borderRadius: 24,
              background: restored
                ? tokens.paperBg
                : phase === 0
                  ? `color-mix(in srgb, ${tokens.danger} 14%, ${tokens.paperBg})`
                  : tokens.paperBg,
              border: `4px solid ${restored ? tokens.positive : tokens.danger}`,
              boxShadow: tokens.shadowLg,
              padding: '48px 56px',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            <div
              style={{
                alignSelf: 'center',
                padding: '6px 22px',
                borderRadius: 999,
                background: restored ? tokens.positive : tokens.danger,
                color: tokens.maskWhite,
                fontSize: 28,
                fontWeight: 900,
              }}
            >
              {restored ? '✓ 已恢复标准规范' : `✕ 故障点名：${faultLabels[Math.min(2, phase)]}`}
            </div>
            <div
              style={{
                fontSize: 64,
                fontWeight: 900,
                color: restored ? tokens.paperInk : phase === 0 ? tokens.danger : tokens.paperInk,
                letterSpacing: phase === 1 && !restored ? '-0.08em' : '0em',
              }}
            >
              {cardText}
            </div>
          </div>

          {/* 底部三项故障状态胶囊 */}
          <div style={{ display: 'flex', gap: 20 }}>
            {faultLabels.map((lbl, idx) => {
              const active = !restored && phase === idx;
              return (
                <div
                  key={`fl-${idx}`}
                  style={{
                    padding: '12px 26px',
                    borderRadius: 14,
                    background: restored ? tokens.positiveSoft : active ? tokens.danger : tokens.darkPanelAltBg,
                    border: `2px solid ${restored ? tokens.positive : active ? tokens.danger : tokens.darkPanelBorder}`,
                    color: restored ? tokens.positive : tokens.darkPanelText,
                    fontSize: 28,
                    fontWeight: 800,
                  }}
                >
                  {restored ? `✓ ${lbl}` : lbl}
                </div>
              );
            })}
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

CardGlitchDemoShot.displayName = 'CardGlitchDemoShot';
