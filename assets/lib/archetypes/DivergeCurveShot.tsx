import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface DivergeBranchSpec {
  readonly label: string;
  readonly sublabel: string;
  readonly revealFrame: number;
}

export interface DivergeCurveShotProps extends BaseArchetypeProps {
  /** 窗口期标签（如 "红利窗口期"） */
  readonly windowLabel: string;
  /** Y 轴名称（默认 "收益"） */
  readonly yAxisLabel?: string;
  /** X 轴名称（默认 "时间 →"） */
  readonly xAxisLabel?: string;
  /** 上行胜出分支（绿色） */
  readonly upperBranch: DivergeBranchSpec;
  /** 下行滑坡分支（红色） */
  readonly lowerBranch: DivergeBranchSpec;
  /** 曲线开始绘制帧（默认 8） */
  readonly drawStartFrame?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

/**
 * 受控叙事母版 2：窗口期与红绿分叉走势图（DivergeCurveShot · Optical Bento 3.0）
 * 左侧光学点阵走势画布 × 右侧黑钛上行胜出暗舱 + 下行滑坡对照副舱，彻底根治长文案撞线
 */
export const DivergeCurveShot: React.FC<DivergeCurveShotProps> = (props) => {
  const {
    shotId,
    theme,
    windowLabel,
    yAxisLabel = '红利',
    xAxisLabel = '时间 →',
    upperBranch,
    lowerBranch,
    drawStartFrame = 8,
  } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);
  const uid = shotId.replace(/[^a-zA-Z0-9_-]/g, '') || 'diverge';

  const cardP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const baseDrawP = interpolate(frame, [drawStartFrame, drawStartFrame + 24], [0, 1], CLAMP_OUT);
  const upP = interpolate(frame, [upperBranch.revealFrame, upperBranch.revealFrame + 20], [0, 1], CLAMP_OUT);
  const downP = interpolate(frame, [lowerBranch.revealFrame, lowerBranch.revealFrame + 20], [0, 1], CLAMP_OUT);

  const isPaperCard = tokens.preferLightSurface;
  const ink = isPaperCard ? tokens.paperInk : tokens.textPrimary;
  const muted = isPaperCard ? tokens.paperInkMuted : tokens.textMuted;

  // 左侧走势画布 SVG 坐标（匹配左舱实际像素尺寸 ~980×560，字号不缩水）
  const W = 960;
  const H = 510;
  const axL = 56;
  const axR = 916;
  const axT = 46;
  const axB = 446;

  const winX0 = 200;
  const forkX = 510;
  const forkY = 236;
  const endX = 884;
  const upEndY = 104;
  const downEndY = axB - 6;

  const baseD = `M ${axL} ${axB - 24} C 185 ${axB - 28}, 268 134, 396 134 C 458 134, 484 188, ${forkX} ${forkY}`;
  const upD = `M ${forkX} ${forkY} C 594 206, 668 222, 742 168 C 804 124, 844 130, ${endX} ${upEndY}`;
  const downD = `M ${forkX} ${forkY} C 566 322, 622 406, 692 ${downEndY} L ${endX} ${downEndY}`;

  const upCardAlpha = interpolate(upP, [0.1, 0.75], [0.22, 1], CLAMP_OUT);
  const downCardAlpha = interpolate(downP, [0.1, 0.75], [0.22, 1], CLAMP_OUT);

  const upLabelSize = upperBranch.label.length > 14 ? 28 : 32;
  const downLabelSize = lowerBranch.label.length > 14 ? 28 : 32;

  return (
    <ArchetypeStage {...props} component="DivergeCurveShot" contractProps={props}>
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
          {/* 左舱：光学点阵分叉曲线画布 */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              flex: 1.42,
              padding: '18px 24px 14px',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            {/* 窗口期胶囊顶标 */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexShrink: 0 }}>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '6px 18px',
                  borderRadius: 999,
                  background: tokens.accentSoft,
                  border: `1px solid ${colorMix(tokens.accent, 50)}`,
                  color: isPaperCard ? tokens.paperInk : tokens.accent,
                  fontSize: 26,
                  fontWeight: 800,
                  lineHeight: 1.2,
                  minWidth: 0,
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 9,
                    height: 9,
                    borderRadius: 999,
                    background: tokens.accent,
                    boxShadow: `0 0 10px ${tokens.accentGlow}`,
                    flexShrink: 0,
                  }}
                />
                <VectorIcon name="clock" color={tokens.accent} size={22} />
                <span style={{ minWidth: 0 }}>{windowLabel}</span>
              </div>
            </div>

            <div style={{ flex: 1, minHeight: 0, width: '100%', display: 'flex', alignItems: 'center' }}>
              <svg
                viewBox={`0 0 ${W} ${H}`}
                width="100%"
                height="100%"
                preserveAspectRatio="xMidYMid meet"
                style={{ overflow: 'visible' }}
              >
                <defs>
                  <linearGradient id={`winBand-${uid}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={tokens.accent} stopOpacity="0.22" />
                    <stop offset="100%" stopColor={tokens.accent} stopOpacity="0.04" />
                  </linearGradient>
                  <clipPath id={`baseClip-${uid}`}>
                    <rect x={axL - 10} y={0} width={(forkX - axL + 16) * baseDrawP} height={H} />
                  </clipPath>
                  <clipPath id={`upClip-${uid}`}>
                    <rect x={forkX - 4} y={0} width={(axR - forkX + 24) * upP} height={H} />
                  </clipPath>
                  <clipPath id={`downClip-${uid}`}>
                    <rect x={forkX - 4} y={0} width={(axR - forkX + 24) * downP} height={H} />
                  </clipPath>
                </defs>

                {/* 满量程内凹绘图槽 */}
                <rect
                  x={axL}
                  y={axT}
                  width={axR - axL}
                  height={axB - axT}
                  rx={16}
                  fill={tokens.recessedWellBg}
                  stroke={tokens.surfaceBorder}
                  strokeWidth="1"
                />

                {/* 窗口期高亮色带 */}
                <rect x={winX0} y={axT} width={forkX - winX0} height={axB - axT} fill={`url(#winBand-${uid})`} />
                <rect x={winX0} y={axT} width={forkX - winX0} height={4} rx={2} fill={tokens.accent} />
                <line
                  x1={winX0}
                  y1={axT}
                  x2={winX0}
                  y2={axB}
                  stroke={tokens.accent}
                  strokeWidth="1.6"
                  strokeDasharray="7 7"
                  opacity="0.75"
                />
                <line
                  x1={forkX}
                  y1={axT}
                  x2={forkX}
                  y2={axB}
                  stroke={tokens.accent}
                  strokeWidth="1.8"
                  strokeDasharray="7 7"
                  opacity="0.85"
                />

                {/* 水平参考细网格 */}
                {[0.25, 0.5, 0.75].map((r, i) => {
                  const gy = axT + (axB - axT) * r;
                  return (
                    <line
                      key={`grid-${i}`}
                      x1={axL}
                      y1={gy}
                      x2={axR}
                      y2={gy}
                      stroke={tokens.chartGrid}
                      strokeWidth="1.2"
                    />
                  );
                })}

                {/* 坐标轴与轴名 */}
                <line x1={axL} y1={axT} x2={axL} y2={axB} stroke={tokens.chartAxis} strokeWidth="2" />
                <line x1={axL} y1={axB} x2={axR} y2={axB} stroke={tokens.chartAxis} strokeWidth="2" />
                <text
                  x={axL + 16}
                  y={axT + 34}
                  fill={muted}
                  fontSize="28"
                  fontWeight="800"
                  fontFamily={tokens.fontFamily}
                >
                  {yAxisLabel}
                </text>
                <text
                  x={axR - 10}
                  y={axB + 42}
                  textAnchor="end"
                  fill={muted}
                  fontSize="28"
                  fontWeight="800"
                  fontFamily={tokens.fontFamily}
                >
                  {xAxisLabel}
                </text>

                {/* 基础窗口期曲线 */}
                <g clipPath={`url(#baseClip-${uid})`}>
                  <path d={baseD} fill="none" stroke={ink} strokeWidth="5.5" strokeLinecap="round" />
                </g>

                {/* 绿色上行胜出分支（带柔光与双环锚点） */}
                <g clipPath={`url(#upClip-${uid})`}>
                  <path
                    d={upD}
                    fill="none"
                    stroke={tokens.positive}
                    strokeWidth="13"
                    strokeOpacity="0.24"
                    strokeLinecap="round"
                  />
                  <path d={upD} fill="none" stroke={tokens.positive} strokeWidth="5.5" strokeLinecap="round" />
                  <circle cx={endX} cy={upEndY} r="18" fill={tokens.positiveSoft} />
                  <circle
                    cx={endX}
                    cy={upEndY}
                    r="8.5"
                    fill={tokens.positive}
                    stroke={tokens.maskWhite}
                    strokeWidth="2.5"
                  />
                </g>

                {/* 红色下行滑坡分支（带柔光与双环锚点） */}
                <g clipPath={`url(#downClip-${uid})`}>
                  <path
                    d={downD}
                    fill="none"
                    stroke={tokens.danger}
                    strokeWidth="13"
                    strokeOpacity="0.22"
                    strokeLinecap="round"
                  />
                  <path d={downD} fill="none" stroke={tokens.danger} strokeWidth="5.5" strokeLinecap="round" />
                  <circle cx={endX} cy={downEndY} r="18" fill={tokens.dangerSoft} />
                  <circle
                    cx={endX}
                    cy={downEndY}
                    r="8.5"
                    fill={tokens.danger}
                    stroke={tokens.maskWhite}
                    strokeWidth="2.5"
                  />
                </g>

                {/* 分叉枢纽双环光学锚点 */}
                {baseDrawP > 0.92 && (
                  <g>
                    <circle cx={forkX} cy={forkY} r="18" fill={tokens.accentSoft} />
                    <circle
                      cx={forkX}
                      cy={forkY}
                      r="8.5"
                      fill={tokens.accent}
                      stroke={tokens.maskWhite}
                      strokeWidth="2.5"
                    />
                  </g>
                )}
              </svg>
            </div>
          </PaperChamber>

          {/* 右列：上行胜出黑钛暗舱 × 下行滑坡对照纸舱 */}
          <div
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            {/* 上行胜出分支：黑钛焦点暗舱 */}
            <TitaniumVault
              tokens={tokens}
              topBeamColor={tokens.positive}
              topBeamGlow={tokens.positiveGlow}
              glowColor={tokens.positiveSoft}
              borderColor={upP > 0.25 ? colorMix(tokens.positive, 52) : undefined}
              watermark="UP"
              style={{
                flex: 1,
                padding: '20px 26px',
                justifyContent: 'center',
                gap: 14,
                opacity: upCardAlpha,
                transform: `translateX(${((1 - upP) * 14).toFixed(2)}px)`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <span
                  aria-hidden="true"
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: tokens.positiveSoft,
                    border: `1px solid ${colorMix(tokens.positive, 48)}`,
                    boxShadow: `0 0 16px ${tokens.positiveGlow}`,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <VectorIcon name="up" color={tokens.positive} size={24} />
                </span>
                <div
                  style={{
                    fontSize: upLabelSize,
                    fontWeight: 900,
                    color: tokens.positive,
                    lineHeight: 1.25,
                    minWidth: 0,
                  }}
                >
                  {upperBranch.label}
                </div>
              </div>

              <div
                style={{
                  padding: '14px 18px',
                  borderRadius: 14,
                  background: tokens.vaultWellBg,
                  border: `1px solid ${tokens.vaultWellBorder}`,
                  fontSize: 28,
                  fontWeight: 600,
                  color: tokens.darkPanelText,
                  lineHeight: 1.35,
                  minWidth: 0,
                }}
              >
                {upperBranch.sublabel}
              </div>
            </TitaniumVault>

            {/* 下行滑坡分支：光学对照副舱 */}
            <PaperChamber
              tokens={tokens}
              borderColor={downP > 0.25 ? colorMix(tokens.danger, 48) : undefined}
              style={{
                flex: 1,
                padding: '20px 26px',
                justifyContent: 'center',
                gap: 14,
                opacity: downCardAlpha,
                transform: `translateX(${((1 - downP) * 14).toFixed(2)}px)`,
              }}
            >
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 28,
                  right: 28,
                  height: 3,
                  borderRadius: 2,
                  background: tokens.danger,
                  boxShadow: `0 0 14px ${tokens.dangerGlow}`,
                }}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <span
                  aria-hidden="true"
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: tokens.dangerSoft,
                    border: `1px solid ${colorMix(tokens.danger, 45)}`,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <VectorIcon name="down" color={tokens.danger} size={24} />
                </span>
                <div
                  style={{
                    fontSize: downLabelSize,
                    fontWeight: 900,
                    color: tokens.danger,
                    lineHeight: 1.25,
                    minWidth: 0,
                  }}
                >
                  {lowerBranch.label}
                </div>
              </div>

              <div
                style={{
                  padding: '14px 18px',
                  borderRadius: 14,
                  background: tokens.recessedWellBg,
                  boxShadow: tokens.recessedWellShadow,
                  fontSize: 28,
                  fontWeight: 600,
                  color: ink,
                  lineHeight: 1.35,
                  minWidth: 0,
                }}
              >
                {lowerBranch.sublabel}
              </div>
            </PaperChamber>
          </div>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

DivergeCurveShot.displayName = 'DivergeCurveShot';
