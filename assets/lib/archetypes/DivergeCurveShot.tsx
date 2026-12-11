import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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

/**
 * 新受控叙事母版 2：窗口期与红绿分叉走势图（DivergeCurveShot）
 * 复刻 motionlib/zhangfei2.js zfcurve，修正原版气泡撞字，采用清晰左右分区布局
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

  const cardP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const baseDrawP = interpolate(frame, [drawStartFrame, drawStartFrame + 24], [0, 1], CLAMP_OUT);
  const upP = interpolate(frame, [upperBranch.revealFrame, upperBranch.revealFrame + 20], [0, 1], CLAMP_OUT);
  const downP = interpolate(frame, [lowerBranch.revealFrame, lowerBranch.revealFrame + 20], [0, 1], CLAMP_OUT);

  const isPaperCard = tokens.preferLightSurface;
  const cardBg = isPaperCard ? tokens.paperBg : tokens.surfaceBg;
  const ink = isPaperCard ? tokens.paperInk : tokens.textPrimary;
  const muted = isPaperCard ? tokens.paperInkMuted : tokens.textMuted;

  // SVG 坐标系（宽 1400 × 高 580，左右留白充足）
  const W = 1400;
  const H = 580;
  const axL = 90;
  const axR = 1320;
  const axT = 86;
  const axB = 510;

  // 分叉点
  const forkX = 690;
  const forkY = 260;

  const baseD = `M ${axL} ${axB - 28} C 260 ${axB - 32}, 360 152, 540 152 C 618 152, 654 206, ${forkX} ${forkY}`;
  const upD = `M ${forkX} ${forkY} C 790 228, 880 250, 990 198 C 1100 148, 1185 162, 1270 132`;
  const downD = `M ${forkX} ${forkY} C 755 348, 815 442, 895 ${axB} L 1270 ${axB}`;

  return (
    <ArchetypeStage {...props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: 24,
            background: cardBg,
            border: `1.5px solid ${tokens.surfaceBorder}`,
            boxShadow: '0 24px 64px rgba(0,0,0,0.42)',
            padding: '24px 36px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxSizing: 'border-box',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 18).toFixed(2)}px)`,
            overflow: 'hidden',
          }}
        >
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" preserveAspectRatio="xMidYMid meet">
            <defs>
              <linearGradient id={`winBand-${shotId}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={tokens.accent} stopOpacity="0.22" />
                <stop offset="100%" stopColor={tokens.accent} stopOpacity="0.06" />
              </linearGradient>
              <clipPath id={`baseClip-${shotId}`}>
                <rect x={axL - 10} y={0} width={(forkX - axL + 16) * baseDrawP} height={H} />
              </clipPath>
              <clipPath id={`upClip-${shotId}`}>
                <rect x={forkX} y={0} width={(axR - forkX) * upP} height={H} />
              </clipPath>
              <clipPath id={`downClip-${shotId}`}>
                <rect x={forkX} y={0} width={(axR - forkX) * downP} height={H} />
              </clipPath>
            </defs>

            {/* 窗口期色带 */}
            <rect
              x={270}
              y={axT}
              width={420}
              height={axB - axT}
              fill={`url(#winBand-${shotId})`}
            />
            <line
              x1={270}
              y1={axT}
              x2={270}
              y2={axB}
              stroke={tokens.accent}
              strokeWidth="2.5"
              strokeDasharray="8 8"
              opacity="0.7"
            />
            <line
              x1={690}
              y1={axT}
              x2={690}
              y2={axB}
              stroke={tokens.accent}
              strokeWidth="2.5"
              strokeDasharray="8 8"
              opacity="0.7"
            />
            <text
              x={480}
              y={axT - 20}
              textAnchor="middle"
              fill={tokens.accent}
              fontSize="28"
              fontWeight="800"
              fontFamily={tokens.fontFamily}
            >
              {windowLabel}
            </text>

            {/* 坐标轴 */}
            <line x1={axL} y1={axT} x2={axL} y2={axB} stroke={muted} strokeWidth="2.4" opacity="0.55" />
            <line x1={axL} y1={axB} x2={axR} y2={axB} stroke={muted} strokeWidth="2.4" opacity="0.55" />
            <text x={axL + 14} y={axT + 26} fill={muted} fontSize="28" fontWeight="700" fontFamily={tokens.fontFamily}>
              {yAxisLabel}
            </text>
            <text
              x={axR - 8}
              y={axB + 42}
              textAnchor="end"
              fill={muted}
              fontSize="28"
              fontWeight="700"
              fontFamily={tokens.fontFamily}
            >
              {xAxisLabel}
            </text>

            {/* 基础红利曲线 */}
            <g clipPath={`url(#baseClip-${shotId})`}>
              <path d={baseD} fill="none" stroke={ink} strokeWidth="6" strokeLinecap="round" />
            </g>

            {/* 绿色上行分支 */}
            <g clipPath={`url(#upClip-${shotId})`}>
              <path d={upD} fill="none" stroke={tokens.positive} strokeWidth="6" strokeLinecap="round" />
              <circle cx={1270} cy={132} r="11" fill={tokens.positive} />
            </g>
            {upP > 0.35 && (
              <g opacity={interpolate(upP, [0.35, 0.85], [0, 1], CLAMP_OUT)}>
                <rect
                  x={890}
                  y={36}
                  width={380}
                  height={98}
                  rx={16}
                  fill={isPaperCard ? '#ECFDF5' : 'rgba(34,197,94,0.16)'}
                  stroke={tokens.positive}
                  strokeWidth="2.5"
                />
                <circle cx={926} cy={72} r="13" fill={tokens.positive} />
                <path d="M 920 72 L 925 77 L 934 66" fill="none" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
                <text x={952} y={80} fill={tokens.positive} fontSize="30" fontWeight="800" fontFamily={tokens.fontFamily}>
                  {upperBranch.label}
                </text>
                <text x={952} y={118} fill={muted} fontSize="28" fontWeight="600" fontFamily={tokens.fontFamily}>
                  {upperBranch.sublabel}
                </text>
              </g>
            )}

            {/* 红色下行分支 */}
            <g clipPath={`url(#downClip-${shotId})`}>
              <path d={downD} fill="none" stroke={tokens.danger} strokeWidth="6" strokeLinecap="round" />
              <circle cx={1270} cy={axB} r="11" fill={tokens.danger} />
            </g>
            {downP > 0.35 && (
              <g opacity={interpolate(downP, [0.35, 0.85], [0, 1], CLAMP_OUT)}>
                <rect
                  x={890}
                  y={364}
                  width={380}
                  height={98}
                  rx={16}
                  fill={isPaperCard ? '#FEF2F2' : 'rgba(239,68,68,0.16)'}
                  stroke={tokens.danger}
                  strokeWidth="2.5"
                />
                <circle cx={926} cy={400} r="13" fill={tokens.danger} />
                <path d="M 920 394 L 932 406 M 932 394 L 920 406" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" />
                <text x={952} y={408} fill={tokens.danger} fontSize="30" fontWeight="800" fontFamily={tokens.fontFamily}>
                  {lowerBranch.label}
                </text>
                <text x={952} y={446} fill={muted} fontSize="28" fontWeight="600" fontFamily={tokens.fontFamily}>
                  {lowerBranch.sublabel}
                </text>
              </g>
            )}
          </svg>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

DivergeCurveShot.displayName = 'DivergeCurveShot';
