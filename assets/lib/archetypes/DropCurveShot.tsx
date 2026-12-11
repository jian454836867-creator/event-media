import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface DropCurvePoint {
  /** 横轴位置（0..span） */
  readonly x: number;
  /** 纵轴百分比值（0..100） */
  readonly y: number;
  /** 标签文案（如 "2 秒跳出 39.01%"） */
  readonly label: string;
  /** 是否用警报红强调 */
  readonly hot?: boolean;
  /** 揭示帧 */
  readonly revealFrame: number;
}

export interface DropCurveShotProps extends BaseArchetypeProps {
  /** 卡片左上角小标题（可选，若无则用 header.title） */
  readonly chartTitle?: string;
  /** 卡片右上角口径说明（如 "曲线为示意形态，标出节点为真实数据"） */
  readonly note?: string;
  /** 横轴最大刻度（默认 20） */
  readonly span?: number;
  /** 横轴单位（默认 "s"） */
  readonly xUnit?: string;
  /** 纵轴单位（默认 "%"） */
  readonly yUnit?: string;
  /** 曲线开始绘制帧（默认 8） */
  readonly drawStartFrame?: number;
  /** 关键数据节点（建议 2-3 个） */
  readonly points: readonly DropCurvePoint[];
  /** 可选均值/阈值竖线 */
  readonly avgLine?: {
    readonly x: number;
    readonly label: string;
    readonly revealFrame: number;
  };
  /** 可选开头归因高亮区间（红色半透明带 + 倾斜红标签） */
  readonly blameZone?: {
    readonly x0: number;
    readonly x1: number;
    readonly label: string;
    readonly revealFrame: number;
  };
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 新受控叙事母版 1：趋势衰减曲线 + 归因区间框（DropCurveShot）
 * 复刻 motionlib/fangfa.js dropcurve，适配 1080p 安全区与 DOM 几何门禁
 */
export const DropCurveShot: React.FC<DropCurveShotProps> = (props) => {
  const {
    shotId,
    theme,
    chartTitle,
    note,
    span = 20,
    xUnit = 's',
    yUnit = '%',
    drawStartFrame = 8,
    points,
    avgLine,
    blameZone,
  } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const drawP = interpolate(frame, [drawStartFrame, drawStartFrame + 36], [0, 1], CLAMP_OUT);

  // SVG 坐标系（宽裕内边距，绝不贴边裁切）
  const W = 1360;
  const H = 560;
  const padL = 96;
  const padR = 64;
  const padT = 82;
  const padB = 72;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const toX = (xv: number) => padL + (Math.max(0, Math.min(span, xv)) / span) * plotW;
  const toY = (yv: number) => padT + (1 - Math.max(0, Math.min(100, yv)) / 100) * plotH;

  const sortedPts = [...points].sort((a, b) => a.x - b.x);
  const curveAnchors: Array<{ x: number; y: number }> = [
    { x: 0, y: 100 },
    ...sortedPts.map((pt) => ({ x: pt.x, y: pt.y })),
    {
      x: span,
      y: Math.max(8, (sortedPts[sortedPts.length - 1]?.y ?? 25) * 0.55),
    },
  ];

  // 平滑三次贝塞尔路径
  const pathSegments: string[] = [];
  curveAnchors.forEach((pt, idx) => {
    const px = toX(pt.x);
    const py = toY(pt.y);
    if (idx === 0) {
      pathSegments.push(`M ${px.toFixed(1)} ${py.toFixed(1)}`);
    } else {
      const prev = curveAnchors[idx - 1];
      const p0x = toX(prev.x);
      const p0y = toY(prev.y);
      const midX = (p0x + px) / 2;
      pathSegments.push(
        `C ${midX.toFixed(1)} ${p0y.toFixed(1)}, ${midX.toFixed(1)} ${py.toFixed(1)}, ${px.toFixed(1)} ${py.toFixed(1)}`,
      );
    }
  });
  const curveD = pathSegments.join(' ');
  const areaD = `${curveD} L ${toX(span).toFixed(1)} ${toY(0).toFixed(1)} L ${toX(0).toFixed(1)} ${toY(0).toFixed(1)} Z`;

  const blameP = blameZone
    ? interpolate(frame, [blameZone.revealFrame, blameZone.revealFrame + 14], [0, 1], CLAMP_OUT)
    : 0;
  const avgP = avgLine
    ? interpolate(frame, [avgLine.revealFrame, avgLine.revealFrame + 14], [0, 1], CLAMP_OUT)
    : 0;

  const cardBg = tokens.surfaceBg;
  const isCardLight = tokens.preferLightSurface;
  const cardInk = isCardLight ? tokens.paperInk : tokens.textPrimary;
  const cardMuted = isCardLight ? tokens.paperInkMuted : tokens.textMuted;

  return (
    <ArchetypeStage {...props} component="DropCurveShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: 24,
            background: cardBg,
            border: `1.5px solid ${tokens.surfaceBorder}`,
            boxShadow: tokens.shadowLg,
            padding: '24px 36px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            boxSizing: 'border-box',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 18).toFixed(2)}px)`,
            overflow: 'hidden',
          }}
        >
          {/* 卡片顶栏 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 24,
              flexShrink: 0,
              paddingBottom: 4,
            }}
          >
            <div
              style={{
                fontSize: 30,
                fontWeight: 800,
                color: cardInk,
                lineHeight: 1.35,
                whiteSpace: 'nowrap',
              }}
            >
              {chartTitle ?? props.header.title}
            </div>
            {note && (
              <div
                style={{
                  fontSize: 26,
                  fontWeight: 500,
                  color: cardMuted,
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {note}
              </div>
            )}
          </div>

          {/* 曲线主画布 */}
          <div style={{ flex: 1, minHeight: 0, width: '100%', display: 'flex', alignItems: 'center' }}>
            <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" preserveAspectRatio="xMidYMid meet">
              <defs>
                <linearGradient id={`dropGrad-${shotId}`} x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor={tokens.danger} />
                  <stop offset="18%" stopColor={tokens.danger} />
                  <stop offset="32%" stopColor={tokens.accent} />
                  <stop offset="100%" stopColor={tokens.accent} />
                </linearGradient>
                <linearGradient id={`dropFill-${shotId}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={tokens.danger} stopOpacity="0.24" />
                  <stop offset="65%" stopColor={tokens.accent} stopOpacity="0.08" />
                  <stop offset="100%" stopColor={tokens.accent} stopOpacity="0" />
                </linearGradient>
                <clipPath id={`dropClip-${shotId}`}>
                  <rect
                    x={padL - 8}
                    y={0}
                    width={(plotW + 24) * drawP}
                    height={H}
                  />
                </clipPath>
              </defs>

              {/* 水平网格与 Y 轴刻度 */}
              {[0, 25, 50, 75, 100].map((v) => {
                const yy = toY(v);
                return (
                  <g key={`y-${v}`}>
                    <line
                      x1={padL}
                      y1={yy}
                      x2={W - padR}
                      y2={yy}
                      stroke={tokens.chartGrid}
                      strokeWidth="1.4"
                    />
                    <text
                      x={padL - 14}
                      y={yy + 9}
                      textAnchor="end"
                      fill={cardMuted}
                      fontSize="28"
                      fontWeight="700"
                      fontFamily={tokens.monoFamily}
                    >
                      {`${v}${yUnit}`}
                    </text>
                  </g>
                );
              })}

              {/* X 轴刻度 */}
              {[0, 0.25, 0.5, 0.75, 1].map((r) => {
                const val = Math.round(span * r);
                const xx = toX(val);
                return (
                  <text
                    key={`x-${val}`}
                    x={xx}
                    y={H - 18}
                    textAnchor="middle"
                    fill={cardMuted}
                    fontSize="28"
                    fontWeight="700"
                    fontFamily={tokens.monoFamily}
                  >
                    {`${val}${xUnit}`}
                  </text>
                );
              })}

              {/* 开头归因区间高亮带 */}
              {blameZone && blameP > 0.01 && (
                <g opacity={blameP}>
                  <rect
                    x={toX(blameZone.x0)}
                    y={padT}
                    width={Math.max(12, toX(blameZone.x1) - toX(blameZone.x0))}
                    height={plotH}
                    fill={tokens.danger}
                    fillOpacity="0.18"
                  />
                  {/* 顶部红色方括号 */}
                  <path
                    d={`M ${toX(blameZone.x0)} ${padT - 8} L ${toX(blameZone.x0)} ${padT - 20} L ${toX(blameZone.x1)} ${padT - 20} L ${toX(blameZone.x1)} ${padT - 8}`}
                    fill="none"
                    stroke={tokens.danger}
                    strokeWidth="3"
                  />
                  {/* 红色倾斜归因胶囊 */}
                  <g transform={`translate(${toX(blameZone.x1) + 18}, ${padT - 52}) rotate(-2)`}>
                    <rect
                      x="0"
                      y="0"
                      width={Math.max(300, blameZone.label.length * 30 + 44)}
                      height="56"
                      rx="12"
                      fill={tokens.danger}
                    />
                    <text
                      x="22"
                      y="38"
                      fill={tokens.maskWhite}
                      fontSize="28"
                      fontWeight="800"
                      fontFamily={tokens.fontFamily}
                    >
                      {blameZone.label}
                    </text>
                  </g>
                </g>
              )}

              {/* 曲线面积与主线条 */}
              <g clipPath={`url(#dropClip-${shotId})`}>
                <path d={areaD} fill={`url(#dropFill-${shotId})`} />
                <path
                  d={curveD}
                  fill="none"
                  stroke={`url(#dropGrad-${shotId})`}
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>

              {/* 均值/阈值虚线 */}
              {avgLine && avgP > 0.01 && (
                <g opacity={avgP}>
                  <line
                    x1={toX(avgLine.x)}
                    y1={padT + 38}
                    x2={toX(avgLine.x)}
                    y2={padT + plotH}
                    stroke={isCardLight ? tokens.paperInkMuted : tokens.textSecondary}
                    strokeWidth="2.5"
                    strokeDasharray="8 8"
                  />
                  <rect
                    x={Math.min(W - padR - 320, Math.max(padL, toX(avgLine.x) - 260))}
                    y={padT + 10}
                    width="312"
                    height="54"
                    rx="27"
                    fill={isCardLight ? tokens.surfaceAltBg : tokens.paperBg}
                  />
                  <text
                    x={Math.min(W - padR - 320, Math.max(padL, toX(avgLine.x) - 260)) + 156}
                    y={padT + 46}
                    textAnchor="middle"
                    fill={tokens.paperInk}
                    fontSize="28"
                    fontWeight="800"
                    fontFamily={tokens.fontFamily}
                  >
                    {avgLine.label}
                  </text>
                </g>
              )}

              {/* 关键数据节点与药丸标签 */}
              {sortedPts.map((pt, idx) => {
                const ptP = interpolate(frame, [pt.revealFrame, pt.revealFrame + 12], [0, 1], CLAMP_OUT);
                if (ptP <= 0.01) return null;
                const px = toX(pt.x);
                const py = toY(pt.y);
                const pillW = Math.max(260, pt.label.length * 28 + 48);
                const pillBg = pt.hot ? tokens.danger : tokens.accent;
                const pillInk = pt.hot ? tokens.maskWhite : tokens.accentInk;
                const pillX = Math.min(W - padR - pillW, px + 24);
                const pillY = idx % 2 === 0 ? Math.max(padT + 18, py - 62) : Math.min(padT + plotH - 60, py + 14);
                return (
                  <g key={`pt-${idx}`} opacity={ptP}>
                    <circle cx={px} cy={py} r="13" fill={pillBg} stroke={tokens.maskWhite} strokeWidth="4" />
                    <rect x={pillX} y={pillY} width={pillW} height="54" rx="27" fill={pillBg} />
                    <text
                      x={pillX + pillW / 2}
                      y={pillY + 37}
                      textAnchor="middle"
                      fill={pillInk}
                      fontSize="28"
                      fontWeight="800"
                      fontFamily={tokens.fontFamily}
                    >
                      {pt.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

DropCurveShot.displayName = 'DropCurveShot';
