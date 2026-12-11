import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface ChatWallShotProps extends BaseArchetypeProps {
  /** 背景滚动反馈条（建议 4-6 条） */
  readonly messages: readonly { readonly sender: string; readonly text: string }[];
  /** 拉到前景置顶的精选反馈卡 */
  readonly featured: {
    readonly tag: string;
    readonly sender: string;
    readonly text: string;
    readonly revealFrame?: number;
  };
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 25：反馈聊天墙 + 胶带置顶卡（ChatWallShot）
 * 复刻 motionlib/wall.js chatwall
 */
export const ChatWallShot: React.FC<ChatWallShotProps> = (props) => {
  const { shotId, theme, messages, featured } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const driftY = (frame * 1.1) % 140;
  const featStart = featured.revealFrame ?? 16;
  const featP = interpolate(frame, [featStart, featStart + 14], [0, 1], CLAMP_OUT);

  return (
    <ArchetypeStage {...props} component="ChatWallShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            borderRadius: 24,
            background: tokens.darkPanelBg,
            border: `1.5px solid ${tokens.darkPanelBorder}`,
            overflow: 'hidden',
          }}
        >
          {/* 三列上下交替滚动聊天气泡 */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 24,
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 20,
              opacity: 0.36,
            }}
          >
            {[0, 1, 2].map((colIdx) => (
              <div
                key={`c-${colIdx}`}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                  transform: `translateY(${(colIdx % 2 === 0 ? -driftY * 0.25 : driftY * 0.25 - 16).toFixed(1)}px)`,
                }}
              >
                {messages.slice(0, 3).map((m, idx) => (
                  <div
                    key={`m-${colIdx}-${idx}`}
                    style={{
                      borderRadius: 16,
                      background: tokens.paperBg,
                      padding: '18px 22px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ fontSize: 26, fontWeight: 800, color: tokens.paperInkMuted }}>{m.sender}</div>
                    <div style={{ fontSize: 28, fontWeight: 700, color: tokens.paperInk, lineHeight: 1.35 }}>{m.text}</div>
                  </div>
                ))}
              </div>
            ))}
          </div>

          {/* 居中胶带置顶精选反馈 */}
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div
              style={{
                position: 'relative',
                width: '68%',
                borderRadius: 22,
                background: tokens.paperBg,
                border: `3.5px solid ${tokens.accent}`,
                boxShadow: tokens.shadowLg,
                padding: '40px 50px',
                display: 'flex',
                flexDirection: 'column',
                gap: 18,
                opacity: featP,
                transform: `translateY(${((1 - featP) * 24).toFixed(2)}px)`,
              }}
            >
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: 0,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  width: 140,
                  height: 18,
                  background: `color-mix(in srgb, ${tokens.accent} 55%, transparent)`,
                }}
              />
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 28, fontWeight: 900, color: tokens.info }}>{featured.sender}</span>
                <span
                  style={{
                    padding: '6px 16px',
                    borderRadius: 999,
                    background: tokens.accentSoft,
                    color: tokens.paperInk,
                    fontSize: 26,
                    fontWeight: 800,
                  }}
                >
                  {featured.tag}
                </span>
              </div>
              <div style={{ fontSize: 40, fontWeight: 900, color: tokens.paperInk, lineHeight: 1.38 }}>
                {featured.text}
              </div>
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

ChatWallShot.displayName = 'ChatWallShot';
