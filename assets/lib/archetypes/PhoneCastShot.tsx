import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface PhoneCastShotProps extends BaseArchetypeProps {
  /** 手机顶部 App/页面名 */
  readonly appName: string;
  /** 手机屏幕内展示的核心条目（3 条） */
  readonly screenLines: readonly [string, string, string];
  /** 从手机弹出的右侧重点卡 */
  readonly popCard: {
    readonly badge: string;
    readonly title: string;
    readonly detail: string;
    readonly revealFrame?: number;
  };
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 31：手机屏幕弹出解读卡（PhoneCastShot）
 * 复刻 motionlib/xuge.js phonecast：左侧竖屏手机框 + 右侧弹出重点解读卡
 */
export const PhoneCastShot: React.FC<PhoneCastShotProps> = (props) => {
  const { shotId, theme, appName, screenLines, popCard } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const phoneP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const popStart = popCard.revealFrame ?? 20;
  const popP = interpolate(frame, [popStart, popStart + 16], [0, 1], CLAMP_OUT);

  return (
    <ArchetypeStage {...props} component="PhoneCastShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="split-2col" columns="0.72fr 1.28fr" top={168} bottom={180} padX={110} gap={44}>
        {/* 左栏：竖屏手机框 */}
        <div
          style={{
            borderRadius: 38,
            background: tokens.darkPanelBg,
            border: `6px solid ${tokens.darkPanelAltBg}`,
            boxShadow: tokens.shadowLg,
            padding: '24px 22px',
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
            opacity: phoneP,
            overflow: 'hidden',
          }}
        >
          <div aria-hidden="true" style={{ width: 96, height: 14, borderRadius: 999, background: tokens.darkPanelAltBg, alignSelf: 'center' }} />
          <div style={{ fontSize: 28, fontWeight: 900, color: tokens.accent, textAlign: 'center' }}>{appName}</div>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-evenly', gap: 14 }}>
            {screenLines.map((line, idx) => (
              <div
                key={`pl-${idx}`}
                style={{
                  borderRadius: 16,
                  background: idx === 1 ? tokens.accentSoft : `color-mix(in srgb, ${tokens.darkPanelText} 8%, transparent)`,
                  border: idx === 1 ? `2px solid ${tokens.accent}` : `1px solid ${tokens.darkPanelBorder}`,
                  padding: '18px 20px',
                  fontSize: 28,
                  fontWeight: 800,
                  color: tokens.darkPanelText,
                  lineHeight: 1.35,
                }}
              >
                {line}
              </div>
            ))}
          </div>
        </div>

        {/* 右栏：弹出重点解读卡 */}
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <div
            style={{
              width: '100%',
              borderRadius: 24,
              background: tokens.paperBg,
              border: `3.5px solid ${tokens.accent}`,
              boxShadow: tokens.shadowLg,
              padding: '44px 48px',
              display: 'flex',
              flexDirection: 'column',
              gap: 20,
              opacity: popP,
              transform: `translateX(${((1 - popP) * -40).toFixed(2)}px)`,
            }}
          >
            <div
              style={{
                alignSelf: 'flex-start',
                padding: '6px 20px',
                borderRadius: 999,
                background: tokens.accent,
                color: tokens.accentInk,
                fontSize: 26,
                fontWeight: 900,
                fontFamily: tokens.monoFamily,
              }}
            >
              {popCard.badge}
            </div>
            <div style={{ fontSize: 48, fontWeight: 900, color: tokens.paperInk, lineHeight: 1.25 }}>
              {popCard.title}
            </div>
            <div style={{ fontSize: 32, fontWeight: 700, color: tokens.paperInkMuted, lineHeight: 1.45 }}>
              {popCard.detail}
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

PhoneCastShot.displayName = 'PhoneCastShot';
