import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface LuggageTagItemSpec {
  readonly code: string;
  readonly title: string;
  readonly detail: string;
  readonly revealFrame: number;
}

export interface LuggageTagShotProps extends BaseArchetypeProps {
  /** 3 枚并列垂挂吊牌 */
  readonly tags: readonly [LuggageTagItemSpec, LuggageTagItemSpec, LuggageTagItemSpec];
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 39：挂绳吊牌标签卡（LuggageTagShot）
 * 复刻 motionlib/xuge.js luggage：三枚挂绳行李牌依次落下阻尼摆动归零定格
 */
export const LuggageTagShot: React.FC<LuggageTagShotProps> = (props) => {
  const { shotId, theme, tags } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  return (
    <ArchetypeStage {...props} component="LuggageTagShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="grid-3card" top={168} bottom={180} padX={96} gap={32}>
        {tags.map((tag, idx) => {
          const t = Math.max(0, frame - tag.revealFrame);
          const p = interpolate(frame, [tag.revealFrame, tag.revealFrame + 14], [0, 1], CLAMP_OUT);
          // 阻尼归零摆动（18 帧内完全静止）
          const swingDecay = t < 18 ? Math.max(0, 1 - t / 18) : 0;
          const rotDeg = Math.sin(t * 0.55 + idx) * 3.5 * swingDecay;

          return (
            <div
              key={`lt-${idx}`}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                opacity: p,
                transformOrigin: 'top center',
                transform: `translateY(${((1 - p) * -36).toFixed(2)}px) rotate(${rotDeg.toFixed(2)}deg)`,
              }}
            >
              {/* 挂绳 */}
              <div aria-hidden="true" style={{ width: 6, height: 42, background: tokens.accent, borderRadius: 3 }} />
              {/* 吊牌主体 */}
              <div
                style={{
                  width: '100%',
                  flex: 1,
                  borderRadius: 24,
                  background: tokens.paperBg,
                  border: `2.5px solid ${idx === 1 ? tokens.accent : tokens.surfaceBorder}`,
                  boxShadow: tokens.shadowLg,
                  padding: '32px 30px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 18,
                  boxSizing: 'border-box',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 28, fontWeight: 900, color: tokens.info, fontFamily: tokens.monoFamily }}>
                    {tag.code}
                  </span>
                  <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: '50%', background: tokens.canvasBg }} />
                </div>
                <div style={{ fontSize: 40, fontWeight: 900, color: tokens.paperInk, lineHeight: 1.25 }}>
                  {tag.title}
                </div>
                <div style={{ fontSize: 28, fontWeight: 700, color: tokens.paperInkMuted, lineHeight: 1.4 }}>
                  {tag.detail}
                </div>
              </div>
            </div>
          );
        })}
      </ShotFrame>
    </ArchetypeStage>
  );
};

LuggageTagShot.displayName = 'LuggageTagShot';
