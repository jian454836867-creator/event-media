import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface BoardingPassShotProps extends BaseArchetypeProps {
  /** 起点标签（如 "旧格局 · 国内市场"） */
  readonly fromLabel: string;
  /** 终点标签（如 "新战场 · 全球出海"） */
  readonly toLabel: string;
  /** 登机牌主标题 */
  readonly passTitle: string;
  /** 副标说明 */
  readonly passSubtitle: string;
  /** 右侧存根航班号与登机口 */
  readonly flightCode: string;
  readonly gate: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 38：登机牌迁移卡（BoardingPassShot）
 * 复刻 motionlib/xuge.js pass：FROM → TO 迁移主题 + 打孔虚线 + 右侧条码存根
 */
export const BoardingPassShot: React.FC<BoardingPassShotProps> = (props) => {
  const { shotId, theme, fromLabel, toLabel, passTitle, passSubtitle, flightCode, gate } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const p = interpolate(frame, [0, 16], [0, 1], CLAMP_OUT);

  return (
    <ArchetypeStage {...props} component="BoardingPassShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={110}>
        <div
          style={{
            width: '100%',
            height: '82%',
            borderRadius: 26,
            background: tokens.paperBg,
            boxShadow: tokens.shadowLg,
            display: 'grid',
            gridTemplateColumns: '1.65fr 0.65fr',
            overflow: 'hidden',
            opacity: p,
            transform: `translateY(${((1 - p) * 22).toFixed(2)}px)`,
          }}
        >
          {/* 主票面 */}
          <div
            style={{
              padding: '42px 52px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              borderRight: `3px dashed color-mix(in srgb, ${tokens.paperInk} 18%, transparent)`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
              <span
                style={{
                  padding: '8px 20px',
                  borderRadius: 12,
                  background: `color-mix(in srgb, ${tokens.paperInk} 8%, ${tokens.paperBg})`,
                  color: tokens.paperInk,
                  fontSize: 28,
                  fontWeight: 900,
                }}
              >
                {fromLabel}
              </span>
              <span style={{ fontSize: 36, fontWeight: 900, color: tokens.info }}>→</span>
              <span
                style={{
                  padding: '8px 20px',
                  borderRadius: 12,
                  background: tokens.accent,
                  color: tokens.accentInk,
                  fontSize: 28,
                  fontWeight: 900,
                }}
              >
                {toLabel}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 56, fontWeight: 900, color: tokens.paperInk, lineHeight: 1.2 }}>
                {passTitle}
              </div>
              <div style={{ fontSize: 30, fontWeight: 700, color: tokens.paperInkMuted }}>
                {passSubtitle}
              </div>
            </div>

            <div style={{ fontSize: 26, fontWeight: 800, color: tokens.info, fontFamily: tokens.monoFamily }}>
              BOARDING PASS · 事件 SHIJIAN
            </div>
          </div>

          {/* 右侧条码存根 */}
          <div
            style={{
              background: `color-mix(in srgb, ${tokens.paperInk} 4%, ${tokens.paperBg})`,
              padding: '42px 34px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div>
                <div style={{ fontSize: 26, fontWeight: 700, color: tokens.paperInkMuted, fontFamily: tokens.monoFamily }}>FLIGHT</div>
                <div style={{ fontSize: 40, fontWeight: 900, color: tokens.paperInk, fontFamily: tokens.monoFamily }}>{flightCode}</div>
              </div>
              <div>
                <div style={{ fontSize: 26, fontWeight: 700, color: tokens.paperInkMuted, fontFamily: tokens.monoFamily }}>GATE</div>
                <div style={{ fontSize: 40, fontWeight: 900, color: tokens.info, fontFamily: tokens.monoFamily }}>{gate}</div>
              </div>
            </div>

            {/* 矢量条码 */}
            <svg aria-hidden="true" viewBox="0 0 240 60" width="100%" height="60" style={{ display: 'block' }}>
              {[4, 14, 20, 32, 42, 50, 66, 74, 88, 98, 108, 120, 134, 144, 156, 170, 180, 194, 206, 218, 228].map(
                (x, i) => (
                  <rect key={`bc-${x}`} x={x} y="4" width={i % 3 === 0 ? 6 : 3} height="52" fill={tokens.paperInk} />
                ),
              )}
            </svg>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

BoardingPassShot.displayName = 'BoardingPassShot';
