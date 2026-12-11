import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface NotifyItemSpec {
  readonly app: string;
  readonly icon: string;
  readonly title: string;
  readonly body: string;
  readonly revealFrame: number;
  readonly highlight?: boolean;
}

export interface NotifyStackShotProps extends BaseArchetypeProps {
  /** 推送通知列表（建议 3-4 条） */
  readonly items: readonly NotifyItemSpec[];
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 19：突发推送通知横幅堆叠（NotifyStackShot）
 * 复刻 motionlib/odfx.js notify：多条通知横幅依次从右侧滑入堆叠，重点条高亮描边
 */
export const NotifyStackShot: React.FC<NotifyStackShotProps> = (props) => {
  const { shotId, theme, items } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);
  const isLightCard = tokens.preferLightSurface;

  return (
    <ArchetypeStage {...props} component="NotifyStackShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={150}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 22,
          }}
        >
          {items.map((item, idx) => {
            const p = interpolate(frame, [item.revealFrame, item.revealFrame + 14], [0, 1], CLAMP_OUT);
            return (
              <div
                key={`nt-${idx}`}
                style={{
                  borderRadius: 22,
                  background: isLightCard ? tokens.surfaceBg : tokens.surfaceAltBg,
                  border: item.highlight
                    ? `3.5px solid ${tokens.accent}`
                    : `1.5px solid ${tokens.surfaceBorder}`,
                  boxShadow: tokens.shadowMd,
                  padding: '24px 34px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 26,
                  opacity: p,
                  transform: `translateX(${((1 - p) * 56).toFixed(2)}px)`,
                  overflow: 'hidden',
                }}
              >
                <div
                  aria-hidden="true"
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: 16,
                    background: item.highlight ? tokens.accent : tokens.info,
                    color: item.highlight ? tokens.accentInk : tokens.maskWhite,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 32,
                    fontWeight: 900,
                    flexShrink: 0,
                  }}
                >
                  {item.icon}
                </div>

                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
                    <div
                      style={{
                        fontSize: 34,
                        fontWeight: 900,
                        color: isLightCard ? tokens.paperInk : tokens.textPrimary,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.title}
                    </div>
                    <div
                      style={{
                        fontSize: 26,
                        fontWeight: 800,
                        color: item.highlight ? tokens.danger : isLightCard ? tokens.paperInkMuted : tokens.textMuted,
                        fontFamily: tokens.monoFamily,
                        flexShrink: 0,
                      }}
                    >
                      {item.app}
                    </div>
                  </div>
                  <div
                    style={{
                      fontSize: 28,
                      fontWeight: 600,
                      color: isLightCard ? tokens.paperInkMuted : tokens.textSecondary,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {item.body}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

NotifyStackShot.displayName = 'NotifyStackShot';
