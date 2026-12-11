import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface SlideWallShotProps extends BaseArchetypeProps {
  /** 滑动墙背景案例短标（建议 6-8 条） */
  readonly wallItems: readonly { readonly title: string; readonly metric: string }[];
  /** 拉到前景放大的焦点案例 */
  readonly spotlight: {
    readonly tag: string;
    readonly title: string;
    readonly metric: string;
    readonly revealFrame?: number;
  };
  /** REC 取景角标文案（默认 "REC · NOW PLAYING"） */
  readonly recLabel?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 24：满屏滑动素材墙 + 焦点放大 + REC 取景框（SlideWallShot）
 * 复刻 motionlib/wall.js slidewall
 */
export const SlideWallShot: React.FC<SlideWallShotProps> = (props) => {
  const { shotId, theme, wallItems, spotlight, recLabel = 'REC · NOW PLAYING' } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const drift = (frame * 1.6) % 240;
  const spotStart = spotlight.revealFrame ?? 16;
  const spotP = interpolate(frame, [spotStart, spotStart + 16], [0, 1], CLAMP_OUT);

  return (
    <ArchetypeStage {...props} component="SlideWallShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            borderRadius: 24,
            background: tokens.darkPanelBg,
            border: `1.5px solid ${tokens.darkPanelBorder}`,
          }}
        >
          {/* 两排左右交替滑动卡（独立装饰裁剪层） */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: 24,
              overflow: 'hidden',
              padding: 24,
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 20,
              opacity: 0.34,
            }}
          >
            {[0, 1].map((rowIdx) => (
              <div
                key={`row-${rowIdx}`}
                style={{
                  display: 'flex',
                  gap: 20,
                  transform: `translateX(${(rowIdx === 0 ? -drift : drift - 180).toFixed(1)}px)`,
                }}
              >
                {wallItems.slice(0, 6).map((item, idx) => (
                  <div
                    key={`w-${rowIdx}-${idx}`}
                    style={{
                      minWidth: 360,
                      borderRadius: 16,
                      background: tokens.paperBg,
                      padding: '22px 26px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ fontSize: 28, fontWeight: 900, color: tokens.paperInk }}>{item.title}</div>
                    <div style={{ fontSize: 26, fontWeight: 800, color: tokens.info, fontFamily: tokens.monoFamily }}>
                      {item.metric}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>

          {/* 焦点拉前放大卡 */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                width: '66%',
                borderRadius: 24,
                background: tokens.paperBg,
                border: `4px solid ${tokens.accent}`,
                boxShadow: tokens.shadowLg,
                padding: '38px 48px',
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
                opacity: spotP,
                transform: `translateY(${((1 - spotP) * 24).toFixed(2)}px)`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span
                  style={{
                    padding: '6px 18px',
                    borderRadius: 999,
                    background: tokens.accent,
                    color: tokens.accentInk,
                    fontSize: 26,
                    fontWeight: 900,
                  }}
                >
                  {spotlight.tag}
                </span>
                <span
                  style={{
                    fontSize: 26,
                    fontWeight: 800,
                    color: tokens.danger,
                    fontFamily: tokens.monoFamily,
                  }}
                >
                  {`● ${recLabel}`}
                </span>
              </div>
              <div style={{ fontSize: 44, fontWeight: 900, color: tokens.paperInk, lineHeight: 1.25 }}>
                {spotlight.title}
              </div>
              <div style={{ fontSize: 38, fontWeight: 900, color: tokens.info, fontFamily: tokens.monoFamily }}>
                {spotlight.metric}
              </div>
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

SlideWallShot.displayName = 'SlideWallShot';
