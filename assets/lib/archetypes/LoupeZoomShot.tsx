import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface LoupeZoomShotProps extends BaseArchetypeProps {
  /** 窗口标题 */
  readonly windowTitle: string;
  /** 放大镜聚焦的站点文案（2 个站点依次移动） */
  readonly stops: readonly [
    { readonly title: string; readonly detail: string; readonly xPct: number; readonly yPct: number },
    { readonly title: string; readonly detail: string; readonly xPct: number; readonly yPct: number },
  ];
  /** 切换到第 2 站的帧号（默认 48） */
  readonly switchFrame?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 30：放大镜双站巡检（LoupeZoomShot）
 * 复刻 motionlib/xuge.js loupe：编辑部文档窗口上放大镜滑移定位 + 右侧实时说明卡
 */
export const LoupeZoomShot: React.FC<LoupeZoomShotProps> = (props) => {
  const { shotId, theme, windowTitle, stops, switchFrame = 48 } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const moveP = interpolate(frame, [switchFrame, switchFrame + 16], [0, 1], CLAMP_OUT);
  const curStop = moveP < 0.5 ? stops[0] : stops[1];
  const lx = interpolate(moveP, [0, 1], [stops[0].xPct, stops[1].xPct]);
  const ly = interpolate(moveP, [0, 1], [stops[0].yPct, stops[1].yPct]);

  return (
    <ArchetypeStage {...props} component="LoupeZoomShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="split-2col" columns="1.25fr 0.75fr" top={168} bottom={180} padX={76} gap={32}>
        {/* 左栏：浅色窗口 + 放大镜环 */}
        <div
          style={{
            borderRadius: 22,
            background: tokens.paperBg,
            border: `1.5px solid ${tokens.surfaceBorder}`,
            boxShadow: tokens.shadowLg,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              height: 52,
              background: tokens.windowBarBg,
              padding: '0 22px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexShrink: 0,
            }}
          >
            <div aria-hidden="true" style={{ display: 'flex', gap: 10 }}>
              <span style={{ width: 14, height: 14, borderRadius: '50%', background: tokens.dotRed }} />
              <span style={{ width: 14, height: 14, borderRadius: '50%', background: tokens.dotYellow }} />
              <span style={{ width: 14, height: 14, borderRadius: '50%', background: tokens.dotGreen }} />
            </div>
            <div style={{ fontSize: 26, fontWeight: 700, color: tokens.windowBarInk, fontFamily: tokens.monoFamily }}>
              {windowTitle}
            </div>
            <div style={{ width: 48 }} />
          </div>

          <div style={{ position: 'relative', flex: 1, background: `color-mix(in srgb, ${tokens.paperInk} 5%, ${tokens.paperBg})`, overflow: 'hidden' }}>
            <div aria-hidden="true" style={{ padding: 34, display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div style={{ height: 32, width: '58%', borderRadius: 8, background: `color-mix(in srgb, ${tokens.paperInk} 22%, transparent)` }} />
              <div style={{ height: 22, width: '92%', borderRadius: 6, background: `color-mix(in srgb, ${tokens.paperInk} 12%, transparent)` }} />
              <div style={{ height: 120, width: '100%', borderRadius: 12, background: tokens.paperBg, border: `1px solid color-mix(in srgb, ${tokens.paperInk} 20%, transparent)` }} />
              <div style={{ height: 22, width: '80%', borderRadius: 6, background: `color-mix(in srgb, ${tokens.paperInk} 12%, transparent)` }} />
              <div style={{ height: 110, width: '100%', borderRadius: 12, background: tokens.paperBg, border: `1px solid color-mix(in srgb, ${tokens.paperInk} 20%, transparent)` }} />
            </div>

            {/* 移动放大镜环 */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: `${lx}%`,
                top: `${ly}%`,
                width: 176,
                height: 176,
                transform: 'translate(-50%, -50%)',
                borderRadius: '50%',
                border: `7px solid ${tokens.accent}`,
                background: tokens.accentSoft,
                boxShadow: tokens.shadowMd,
              }}
            />
          </div>
        </div>

        {/* 右栏：站点放大镜解读卡 */}
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 22 }}>
          <div
            style={{
              borderRadius: 22,
              background: tokens.darkPanelAltBg,
              border: `2.5px solid ${tokens.accent}`,
              padding: '38px 36px',
              display: 'flex',
              flexDirection: 'column',
              gap: 18,
            }}
          >
            <div style={{ fontSize: 26, fontWeight: 900, color: tokens.accent, fontFamily: tokens.monoFamily }}>
              {moveP < 0.5 ? 'LOUPE · 01 / 02' : 'LOUPE · 02 / 02'}
            </div>
            <div style={{ fontSize: 40, fontWeight: 900, color: tokens.darkPanelText, lineHeight: 1.25 }}>
              {curStop.title}
            </div>
            <div style={{ fontSize: 30, fontWeight: 600, color: tokens.darkPanelMuted, lineHeight: 1.45 }}>
              {curStop.detail}
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

LoupeZoomShot.displayName = 'LoupeZoomShot';
