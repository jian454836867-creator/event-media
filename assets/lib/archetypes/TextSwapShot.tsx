import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface TextSwapShotProps extends BaseArchetypeProps {
  /** 替换前的短文案 */
  readonly beforeText: string;
  /** 替换后的长文案 */
  readonly afterText: string;
  /** 切换触发帧（默认 24） */
  readonly swapFrame?: number;
  /** 底部适配说明 */
  readonly note?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 37：文案替换自适应演示（TextSwapShot）
 * 复刻 motionlib/swap.js：短词替换为长句 → 容器弹性扩宽并自动安全换行
 */
export const TextSwapShot: React.FC<TextSwapShotProps> = (props) => {
  const { shotId, theme, beforeText, afterText, swapFrame = 24, note = '自动扩宽 · 绝不压字出框' } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const p = interpolate(frame, [swapFrame, swapFrame + 18], [0, 1], CLAMP_OUT);
  const widthPct = interpolate(p, [0, 1], [46, 82]);
  const showAfter = frame >= swapFrame + 4;

  return (
    <ArchetypeStage {...props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={96}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 28,
          }}
        >
          <div
            style={{
              width: `${widthPct.toFixed(1)}%`,
              borderRadius: 24,
              background: tokens.paperBg,
              border: `4px solid ${showAfter ? tokens.accent : tokens.info}`,
              boxShadow: '0 26px 68px rgba(0,0,0,0.48)',
              padding: '48px 52px',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: 58, fontWeight: 900, color: tokens.paperInk, lineHeight: 1.3 }}>
              {showAfter ? afterText : beforeText}
            </div>
          </div>

          <div
            style={{
              padding: '10px 28px',
              borderRadius: 999,
              background: '#1E1F26',
              border: `1.5px solid ${tokens.accent}`,
              color: tokens.accent,
              fontSize: 28,
              fontWeight: 800,
            }}
          >
            {note}
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

TextSwapShot.displayName = 'TextSwapShot';
