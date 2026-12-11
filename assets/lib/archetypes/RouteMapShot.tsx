import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface RouteStopSpec {
  /** 归一化坐标（x: 0.1..0.9, y: 0.2..0.82） */
  readonly x: number;
  readonly y: number;
  readonly city: string;
  readonly tag: string;
  readonly revealFrame: number;
}

export interface RouteMapShotProps extends BaseArchetypeProps {
  /** 起点 */
  readonly origin: {
    readonly x: number;
    readonly y: number;
    readonly city: string;
  };
  /** 终点列表（建议 1-3 个） */
  readonly destinations: readonly RouteStopSpec[];
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 18：深色点阵地图 + 虚线航线（RouteMapShot）
 * 复刻 motionlib/xuge.js route：点阵地图 + 弧线航线逐段画出 + 到达脉冲与用时/份额胶囊
 */
export const RouteMapShot: React.FC<RouteMapShotProps> = (props) => {
  const { shotId, theme, origin, destinations } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);

  const W = 1360;
  const H = 620;
  const ox = origin.x * W;
  const oy = origin.y * H;

  // 确定性点阵网格（模拟大陆轮廓）
  const dots: Array<{ cx: number; cy: number; land: boolean }> = [];
  for (let y = 36; y < H - 24; y += 28) {
    for (let x = 36; x < W - 24; x += 28) {
      const land = Math.sin(x * 0.011) + Math.cos(y * 0.017 + x * 0.004) > 0.32;
      dots.push({ cx: x, cy: y, land });
    }
  }

  return (
    <ArchetypeStage {...props} component="RouteMapShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: 24,
            background: tokens.darkPanelBg,
            border: `2px solid ${tokens.darkPanelBorder}`,
            boxShadow: tokens.shadowLg,
            padding: 16,
            boxSizing: 'border-box',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 18).toFixed(2)}px)`,
            overflow: 'hidden',
          }}
        >
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width="100%"
            height="100%"
            preserveAspectRatio="xMidYMid meet"
            style={{ display: 'block' }}
          >
            {/* 点阵地图 */}
            <g aria-hidden="true">
              {dots.map((d, i) => (
                <rect
                  key={`d-${i}`}
                  x={d.cx}
                  y={d.cy}
                  width="3"
                  height="3"
                  fill={tokens.darkPanelText}
                  fillOpacity={d.land ? 0.22 : 0.05}
                />
              ))}
            </g>

            {/* 航线弧与终点 */}
            {destinations.map((dest, idx) => {
              const dx = dest.x * W;
              const dy = dest.y * H;
              const midX = (ox + dx) / 2;
              const midY = Math.min(oy, dy) - 110;
              const p = interpolate(frame, [dest.revealFrame, dest.revealFrame + 24], [0, 1], CLAMP_OUT);
              const pillW = Math.max(210, dest.tag.length * 28 + 44);
              const pillX = Math.min(W - pillW - 24, Math.max(24, dx - pillW / 2));
              const pillY = Math.min(H - 76, dy + 24);

              return (
                <g key={`rt-${idx}`} opacity={p > 0.01 ? 1 : 0}>
                  <path
                    d={`M ${ox} ${oy} Q ${midX} ${midY} ${dx} ${dy}`}
                    fill="none"
                    stroke={tokens.accent}
                    strokeWidth="4.5"
                    strokeDasharray="12 10"
                    opacity={p}
                  />
                  {p > 0.5 && (
                    <g opacity={interpolate(p, [0.5, 1], [0, 1], CLAMP_OUT)}>
                      <circle cx={dx} cy={dy} r="22" fill={tokens.accent} fillOpacity="0.22" />
                      <circle cx={dx} cy={dy} r="10" fill={tokens.accent} stroke={tokens.darkPanelText} strokeWidth="3" />
                      <text
                        x={dx}
                        y={dy - 24}
                        textAnchor="middle"
                        fill={tokens.darkPanelText}
                        fontSize="30"
                        fontWeight="900"
                        fontFamily={tokens.fontFamily}
                      >
                        {dest.city}
                      </text>
                      <rect x={pillX} y={pillY} width={pillW} height="48" rx="24" fill={tokens.accent} />
                      <text
                        x={pillX + pillW / 2}
                        y={pillY + 34}
                        textAnchor="middle"
                        fill={tokens.accentInk}
                        fontSize="28"
                        fontWeight="900"
                        fontFamily={tokens.fontFamily}
                      >
                        {dest.tag}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* 起点标识 */}
            <circle cx={ox} cy={oy} r="24" fill={tokens.info} fillOpacity="0.26" />
            <circle cx={ox} cy={oy} r="11" fill={tokens.info} stroke={tokens.darkPanelText} strokeWidth="3" />
            <text
              x={ox}
              y={oy - 28}
              textAnchor="middle"
              fill={tokens.darkPanelText}
              fontSize="30"
              fontWeight="900"
              fontFamily={tokens.fontFamily}
            >
              {origin.city}
            </text>
          </svg>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

RouteMapShot.displayName = 'RouteMapShot';
