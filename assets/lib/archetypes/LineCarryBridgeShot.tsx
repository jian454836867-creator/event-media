import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface LineCarryBridgeShotProps extends BaseArchetypeProps {
  /** 起点章节/阶段标签（如 "01 · 表面症状"） */
  readonly fromLabel: string;
  /** 终点章节/阶段标签（如 "02 · 底层机制"） */
  readonly toLabel: string;
  /** 下一章主标题 */
  readonly headline: string;
  /** 下一章副标题或导语 */
  readonly subheadline: string;
  /** 顶部连线推进起始帧（默认 20） */
  readonly carryFrame?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const CLAMP_IN_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.inOut(Easing.cubic),
} as const;

/**
 * 受控叙事母版：时间轴延展折框换幕（LineCarryBridgeShot）
 * 顶部进度强调线由 fromLabel 延伸至 toLabel → SVG 描边顺势折转包覆下一章编辑部白卡四边
 */
export const LineCarryBridgeShot: React.FC<LineCarryBridgeShotProps> = (props) => {
  const {
    shotId,
    theme,
    fromLabel,
    toLabel,
    headline,
    subheadline,
    carryFrame = 20,
  } = props;

  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardBg = tokens.preferLightSurface ? tokens.paperBg : tokens.surfaceAltBg;
  const cardInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const cardMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  const headerP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const lineP = interpolate(frame, [carryFrame, carryFrame + 16], [0, 1], CLAMP_IN_OUT);
  const arriveP = interpolate(frame, [carryFrame + 12, carryFrame + 22], [0, 1], CLAMP_OUT);
  const foldP = interpolate(frame, [carryFrame + 14, carryFrame + 34], [0, 1], CLAMP_OUT);
  const cardP = interpolate(frame, [carryFrame + 18, carryFrame + 32], [0, 1], CLAMP_OUT);

  // SVG 边框周长近似值（1360 x 460 圆角矩形）
  const perimeter = 2 * (1352 + 452);
  const strokeDashoffset = perimeter * (1 - foldP);

  return (
    <ArchetypeStage {...props} hideHeader component="LineCarryBridgeShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={116} bottom={180} padX={110}>
        <div
          style={{
            width: '100%',
            maxWidth: 1360,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'stretch',
            gap: 32,
          }}
        >
          {/* 顶部时间轴延展导轨：fromLabel ──► toLabel */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 24,
              opacity: headerP,
              transform: `translateY(${((1 - headerP) * 14).toFixed(2)}px)`,
            }}
          >
            <div
              style={{
                padding: '12px 26px',
                borderRadius: 14,
                background: tokens.darkPanelBg,
                border: `2px solid ${tokens.darkPanelBorder}`,
                color: tokens.darkPanelText,
                fontSize: 28,
                fontWeight: 800,
                fontFamily: tokens.monoFamily,
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              {fromLabel}
            </div>

            {/* 水平进度强调线 */}
            <div
              aria-hidden="true"
              style={{
                position: 'relative',
                flex: 1,
                height: 8,
                borderRadius: 4,
                background: tokens.darkPanelBorder,
              }}
            >
              <div
                style={{
                  width: `${(lineP * 100).toFixed(2)}%`,
                  height: '100%',
                  borderRadius: 4,
                  background: tokens.accent,
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  top: -5,
                  left: `calc(${(lineP * 100).toFixed(2)}% - 9px)`,
                  width: 18,
                  height: 18,
                  borderRadius: 999,
                  background: tokens.accent,
                  border: `3px solid ${tokens.canvasBg}`,
                  opacity: lineP > 0.02 ? 1 : 0,
                }}
              />
            </div>

            <div
              style={{
                padding: '12px 26px',
                borderRadius: 14,
                background: arriveP > 0.4 ? tokens.accent : tokens.darkPanelBg,
                border: `2px solid ${arriveP > 0.4 ? tokens.accent : tokens.darkPanelBorder}`,
                color: arriveP > 0.4 ? tokens.accentInk : tokens.darkPanelMuted,
                fontSize: 28,
                fontWeight: 900,
                fontFamily: tokens.monoFamily,
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              {toLabel}
            </div>
          </div>

          {/* 下一章编辑部白卡 + SVG 折线描边外框 */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              minHeight: 460,
              borderRadius: 26,
              background: cardBg,
              boxShadow: tokens.shadowLg,
              padding: '56px 64px',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              gap: 24,
              opacity: interpolate(foldP, [0, 0.25], [0.18, 1], CLAMP_OUT),
            }}
          >
            {/* 沿四周折转闭合的 SVG 强调描边 */}
            <svg
              aria-hidden="true"
              viewBox="0 0 1360 460"
              preserveAspectRatio="none"
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                pointerEvents: 'none',
                overflow: 'visible',
              }}
            >
              <rect
                x="4"
                y="4"
                width="1352"
                height="452"
                rx="24"
                ry="24"
                fill="none"
                stroke={tokens.surfaceBorder}
                strokeWidth="3"
              />
              <rect
                x="4"
                y="4"
                width="1352"
                height="452"
                rx="24"
                ry="24"
                fill="none"
                stroke={tokens.accent}
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={perimeter}
                strokeDashoffset={strokeDashoffset}
              />
            </svg>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 16,
                opacity: cardP,
                transform: `translateY(${((1 - cardP) * 14).toFixed(2)}px)`,
              }}
            >
              <div
                aria-hidden="true"
                style={{
                  width: 48,
                  height: 6,
                  borderRadius: 3,
                  background: tokens.accent,
                }}
              />
              <span
                style={{
                  fontSize: 28,
                  fontWeight: 900,
                  color: tokens.info,
                  fontFamily: tokens.monoFamily,
                  letterSpacing: '0.06em',
                }}
              >
                {toLabel}
              </span>
            </div>

            <div
              style={{
                fontSize: 60,
                fontWeight: 900,
                lineHeight: 1.22,
                color: cardInk,
                letterSpacing: '-0.02em',
                opacity: cardP,
                transform: `translateY(${((1 - cardP) * 18).toFixed(2)}px)`,
              }}
            >
              {headline}
            </div>

            <div
              style={{
                fontSize: 34,
                fontWeight: 600,
                lineHeight: 1.45,
                color: cardMuted,
                opacity: cardP,
                transform: `translateY(${((1 - cardP) * 20).toFixed(2)}px)`,
              }}
            >
              {subheadline}
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

LineCarryBridgeShot.displayName = 'LineCarryBridgeShot';
