import React from 'react';
import { Easing, Img, interpolate, useCurrentFrame } from 'remotion';
import { resolveAssetSrc } from '../helpers/resolveAssetSrc';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface FocusCalloutShotProps extends BaseArchetypeProps {
  /** 窗口顶栏标题（如 "公开财报 · 第 14 页"） */
  readonly windowTitle: string;
  /** 可选截图资源路径（相对 public/）；若不传则展示高质感结构化文档骨架 */
  readonly imageSrc?: string;
  /** 截图内黄框相对坐标（百分比 0..100） */
  readonly focusBox?: {
    readonly xPct: number;
    readonly yPct: number;
    readonly wPct: number;
    readonly hPct: number;
    readonly revealFrame?: number;
  };
  /** 右侧说明卡内容 */
  readonly callout: {
    readonly iconText?: string;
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
 * 受控叙事母版 13：编辑部浅色窗口 + 黄框标注 + 说明卡（FocusCalloutShot）
 * 复刻 motionlib/focus.js + card.js（编辑部浅色 UI 标志性双栏架构，绝不压图、绝不溢出）
 */
export const FocusCalloutShot: React.FC<FocusCalloutShotProps> = (props) => {
  const { shotId, theme, windowTitle, imageSrc, focusBox, callout } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const winP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const boxStart = focusBox?.revealFrame ?? 16;
  const boxP = interpolate(frame, [boxStart, boxStart + 14], [0, 1], CLAMP_OUT);
  const cardStart = callout.revealFrame ?? 22;
  const cardP = interpolate(frame, [cardStart, cardStart + 14], [0, 1], CLAMP_OUT);

  return (
    <ArchetypeStage {...props} component="FocusCalloutShot" contractProps={props}>
      <ShotFrame
        shotId={shotId}
        layout="split-2col"
        columns="1.35fr 0.85fr"
        top={168}
        bottom={180}
        padX={76}
        gap={32}
      >
        {/* 左栏：编辑部浅色 macOS 窗口 */}
        <div
          style={{
            borderRadius: 20,
            background: tokens.paperBg,
            border: `1.5px solid ${tokens.surfaceBorder}`,
            boxShadow: tokens.shadowLg,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            opacity: winP,
            transform: `translateY(${((1 - winP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* macOS 浅灰标题栏 */}
          <div
            style={{
              height: 54,
              background: tokens.windowBarBg,
              borderBottom: `1px solid ${tokens.surfaceBorder}`,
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
            <div
              style={{
                fontSize: 26,
                fontWeight: 700,
                color: tokens.windowBarInk,
                fontFamily: tokens.monoFamily,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {windowTitle}
            </div>
            <div style={{ width: 52 }} />
          </div>

          {/* 窗口主体 + 黄框标注 */}
          <div style={{ position: 'relative', flex: 1, minHeight: 0, background: tokens.surfaceAltBg, overflow: 'hidden' }}>
            {imageSrc ? (
              <Img
                src={resolveAssetSrc(imageSrc)}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            ) : (
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 32,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 20,
                }}
              >
                <div style={{ height: 34, width: '48%', borderRadius: 8, background: tokens.skeletonLine }} />
                <div style={{ height: 22, width: '90%', borderRadius: 6, background: tokens.skeletonSoft }} />
                <div style={{ height: 22, width: '82%', borderRadius: 6, background: tokens.skeletonSoft }} />
                <div style={{ height: 130, width: '100%', borderRadius: 12, background: tokens.paperBg, border: `1px solid ${tokens.skeletonSoft}` }} />
                <div style={{ height: 22, width: '74%', borderRadius: 6, background: tokens.skeletonSoft }} />
                <div style={{ height: 22, width: '66%', borderRadius: 6, background: tokens.skeletonSoft }} />
              </div>
            )}

            {focusBox && (
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: `${focusBox.xPct}%`,
                  top: `${focusBox.yPct}%`,
                  width: `${focusBox.wPct}%`,
                  height: `${focusBox.hPct}%`,
                  border: `5px solid ${tokens.accent}`,
                  borderRadius: 10,
                  boxShadow: `0 0 0 9999px ${tokens.scrimSoft}`,
                  opacity: boxP,
                  pointerEvents: 'none',
                }}
              />
            )}
          </div>
        </div>

        {/* 右栏：深色对比说明卡 */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              borderRadius: 22,
              background: tokens.darkPanelAltBg,
              border: `2px solid ${tokens.accent}`,
              boxShadow: tokens.shadowLg,
              padding: '38px 36px',
              display: 'flex',
              flexDirection: 'column',
              gap: 22,
              opacity: cardP,
              transform: `translateX(${((1 - cardP) * 24).toFixed(2)}px)`,
              overflow: 'hidden',
            }}
          >
            {callout.iconText && (
              <div
                style={{
                  width: 58,
                  height: 58,
                  borderRadius: 14,
                  background: tokens.accent,
                  color: tokens.accentInk,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 32,
                  fontWeight: 900,
                }}
              >
                {callout.iconText}
              </div>
            )}
            <div style={{ fontSize: 40, fontWeight: 900, lineHeight: 1.28, color: tokens.darkPanelText }}>
              {callout.title}
            </div>
            <div style={{ fontSize: 30, fontWeight: 600, lineHeight: 1.45, color: tokens.darkPanelMuted }}>
              {callout.detail}
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

FocusCalloutShot.displayName = 'FocusCalloutShot';
