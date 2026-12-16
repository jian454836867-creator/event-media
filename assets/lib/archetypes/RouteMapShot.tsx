import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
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

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/**
 * 受控叙事母版 18：深色点阵地图 + 虚线航线（RouteMapShot · Optical Bento 3.0）
 * 左舱 TitaniumVault 阳极黑钛雷达点阵航线图 × 右舱 PaperChamber 光学白纸航线起降清单舱（彻底杜绝地图长标签出界与撞字）
 */
export const RouteMapShot: React.FC<RouteMapShotProps> = (props) => {
  const { shotId, theme, origin, destinations } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const isLight = tokens.preferLightSurface;
  const ink = isLight ? tokens.paperInk : tokens.textPrimary;

  const W = 1040;
  const H = 560;
  const mapX = (nx: number) => 76 + clamp(nx, 0.05, 0.95) * (W - 152);
  const mapY = (ny: number) => 76 + clamp(ny, 0.08, 0.92) * (H - 144);

  const ox = mapX(origin.x);
  const oy = mapY(origin.y);

  // 确定性点阵网格（模拟大陆轮廓）
  const dots: Array<{ cx: number; cy: number; land: boolean }> = [];
  for (let y = 32; y < H - 24; y += 26) {
    for (let x = 32; x < W - 24; x += 26) {
      const land = Math.sin(x * 0.011) + Math.cos(y * 0.017 + x * 0.004) > 0.32;
      dots.push({ cx: x, cy: y, land });
    }
  }

  const dense = destinations.length >= 4;

  return (
    <ArchetypeStage {...props} component="RouteMapShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          padding={10}
          gap={12}
          style={{
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 左舱：黑钛雷达点阵地图与光学双环航线 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.info}
            topBeamGlow={tokens.infoGlow}
            glowColor={tokens.infoSoft}
            style={{
              flex: 1.44,
              padding: '14px 18px',
              justifyContent: 'center',
            }}
          >
            <svg
              aria-hidden="true"
              viewBox={`0 0 ${W} ${H}`}
              width="100%"
              height="100%"
              preserveAspectRatio="xMidYMid meet"
              style={{ display: 'block', overflow: 'visible' }}
            >
              {/* 内凹雷达边框与经纬十字准线 */}
              <rect
                x={16}
                y={16}
                width={W - 32}
                height={H - 32}
                rx={16}
                fill={tokens.vaultWellBg}
                stroke={tokens.vaultWellBorder}
                strokeWidth="1"
              />
              <line
                x1={16}
                y1={H / 2}
                x2={W - 16}
                y2={H / 2}
                stroke={tokens.info}
                strokeOpacity="0.14"
                strokeWidth="1"
                strokeDasharray="6 8"
              />
              <line
                x1={W / 2}
                y1={16}
                x2={W / 2}
                y2={H - 16}
                stroke={tokens.info}
                strokeOpacity="0.14"
                strokeWidth="1"
                strokeDasharray="6 8"
              />

              {/* 大陆点阵 */}
              <g>
                {dots.map((d, i) => (
                  <circle
                    key={`d-${i}`}
                    cx={d.cx}
                    cy={d.cy}
                    r={d.land ? 2.1 : 1.3}
                    fill={tokens.darkPanelText}
                    fillOpacity={d.land ? 0.24 : 0.06}
                  />
                ))}
              </g>

              {/* 航线弧与到达双环信标 */}
              {destinations.map((dest, idx) => {
                const dx = mapX(dest.x);
                const dy = mapY(dest.y);
                const midX = (ox + dx) / 2;
                const midY = Math.max(36, Math.min(oy, dy) - 104);
                const p = interpolate(
                  frame,
                  [dest.revealFrame, dest.revealFrame + 24],
                  [0, 1],
                  CLAMP_OUT,
                );
                const arcD = `M ${ox.toFixed(1)} ${oy.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${dx.toFixed(1)} ${dy.toFixed(1)}`;

                return (
                  <g key={`rt-${idx}`} opacity={p > 0.01 ? 1 : 0}>
                    <path
                      d={arcD}
                      fill="none"
                      stroke={tokens.accent}
                      strokeWidth="11"
                      strokeOpacity={0.18 * p}
                      strokeLinecap="round"
                    />
                    <path
                      d={arcD}
                      fill="none"
                      stroke={tokens.accent}
                      strokeWidth="3.8"
                      strokeDasharray="11 9"
                      strokeLinecap="round"
                      opacity={p}
                    />
                    {p > 0.45 && (
                      <g opacity={interpolate(p, [0.45, 1], [0, 1], CLAMP_OUT)}>
                        <circle cx={dx} cy={dy} r="24" fill={tokens.accentSoft} />
                        <circle
                          cx={dx}
                          cy={dy}
                          r="11"
                          fill={tokens.accent}
                          stroke={tokens.darkPanelText}
                          strokeWidth="2.5"
                        />
                        <rect
                          x={dx - 24}
                          y={dy - 42}
                          width={48}
                          height={24}
                          rx={12}
                          fill={tokens.darkPanelBg}
                          stroke={tokens.accent}
                          strokeWidth="1.4"
                        />
                        <text
                          x={dx}
                          y={dy - 25}
                          textAnchor="middle"
                          fill={tokens.accent}
                          fontSize="16"
                          fontWeight="900"
                          fontFamily={tokens.monoFamily}
                        >
                          {`0${idx + 1}`}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* 起点双环光学锚点 */}
              <circle cx={ox} cy={oy} r="28" fill={tokens.infoSoft} />
              <circle
                cx={ox}
                cy={oy}
                r="12"
                fill={tokens.info}
                stroke={tokens.darkPanelText}
                strokeWidth="3"
              />
              <circle cx={ox} cy={oy} r="4.5" fill={tokens.maskWhite} />
            </svg>
          </TitaniumVault>

          {/* 右舱：光学白纸起降枢纽与航线清单 */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              flex: 0.92,
              padding: '20px 24px',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            {/* 起点始发舱槽 */}
            <div
              style={{
                padding: dense ? '12px 16px' : '16px 20px',
                borderRadius: 16,
                background: tokens.infoSoft,
                border: `1px solid ${colorMix(tokens.info, 48)}`,
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                flexShrink: 0,
                minWidth: 0,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 12,
                  background: tokens.info,
                  boxShadow: `0 0 14px ${tokens.infoGlow}`,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <VectorIcon name="target" color={tokens.maskWhite} size={22} />
              </span>
              <div
                style={{
                  fontSize: origin.city.length > 12 ? 27 : 31,
                  fontWeight: 900,
                  color: ink,
                  lineHeight: 1.22,
                  minWidth: 0,
                }}
              >
                {origin.city}
              </div>
            </div>

            {/* 目的地航线逐条清单 */}
            <div
              style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-evenly',
                gap: dense ? 8 : 12,
              }}
            >
              {destinations.map((dest, idx) => {
                const p = interpolate(
                  frame,
                  [dest.revealFrame, dest.revealFrame + 20],
                  [0, 1],
                  CLAMP_OUT,
                );
                return (
                  <div
                    key={`dest-card-${idx}`}
                    style={{
                      padding: dense ? '11px 16px' : '15px 18px',
                      borderRadius: 16,
                      background: tokens.recessedWellBg,
                      boxShadow: tokens.recessedWellShadow,
                      border: `1px solid ${colorMix(tokens.accent, 44)}`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      minWidth: 0,
                      opacity: Math.max(0.15, p),
                      transform: `translateX(${((1 - p) * 16).toFixed(2)}px)`,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        minWidth: 0,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <span
                          aria-hidden="true"
                          style={{
                            padding: '2px 10px',
                            borderRadius: 8,
                            background: tokens.darkPanelBg,
                            color: tokens.accent,
                            fontSize: 18,
                            fontWeight: 900,
                            fontFamily: tokens.monoFamily,
                            flexShrink: 0,
                          }}
                        >
                          {`0${idx + 1}`}
                        </span>
                        <VectorIcon name="arrowRight" color={tokens.accent} size={22} />
                        <span
                          style={{
                            fontSize: dest.city.length > 12 ? 26 : 29,
                            fontWeight: 900,
                            color: ink,
                            lineHeight: 1.22,
                            minWidth: 0,
                          }}
                        >
                          {dest.city}
                        </span>
                      </div>
                    </div>

                    <div
                      style={{
                        alignSelf: 'flex-start',
                        padding: '5px 16px',
                        borderRadius: 999,
                        background: tokens.accent,
                        color: tokens.accentInk,
                        boxShadow: `0 0 14px ${tokens.accentGlow}`,
                        fontSize: 26,
                        fontWeight: 900,
                        lineHeight: 1.2,
                        maxWidth: '100%',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {dest.tag}
                    </div>
                  </div>
                );
              })}
            </div>
          </PaperChamber>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

RouteMapShot.displayName = 'RouteMapShot';
