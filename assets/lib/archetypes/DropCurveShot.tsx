import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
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

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

const estimateTextWidth = (text: string, fontSize: number): number => {
  let width = 0;
  for (const ch of text) {
    width += ch.charCodeAt(0) > 127 ? fontSize * 1.02 : fontSize * 0.62;
  }
  return Math.ceil(width);
};

/**
 * 受控叙事母版 1：趋势衰减曲线 + 归因区间框（DropCurveShot · Optical Bento 3.0）
 * 顶部黑钛遥测暗舱 + 下方光学点阵白纸主曲线画布 + 双环光学锚点与辉光迹线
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
  const uid = shotId.replace(/[^a-zA-Z0-9_-]/g, '') || 'drop';

  const cardP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const drawP = interpolate(frame, [drawStartFrame, drawStartFrame + 36], [0, 1], CLAMP_OUT);

  // SVG 坐标系（与下方 PaperChamber 近似 1:1 比例，杜绝字号缩水与贴边裁切）
  const W = 1620;
  const H = 456;
  const padL = 112;
  const padR = 64;
  const padT = 68;
  const padB = 56;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const toX = (xv: number) => padL + (Math.max(0, Math.min(span, xv)) / Math.max(1e-6, span)) * plotW;
  const toY = (yv: number) => padT + (1 - Math.max(0, Math.min(100, yv)) / 100) * plotH;

  const sortedPts = [...points].sort((a, b) => a.x - b.x);
  const hasStartAnchor = sortedPts.length > 0 && sortedPts[0].x <= 0.001;
  const hasEndAnchor = sortedPts.length > 0 && sortedPts[sortedPts.length - 1].x >= span - 0.001;
  const curveAnchors: Array<{ x: number; y: number }> = [
    ...(hasStartAnchor ? [] : [{ x: 0, y: 100 }]),
    ...sortedPts.map((pt) => ({ x: pt.x, y: pt.y })),
    ...(hasEndAnchor
      ? []
      : [
          {
            x: span,
            y: Math.max(8, (sortedPts[sortedPts.length - 1]?.y ?? 25) * 0.55),
          },
        ]),
  ];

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

  const isCardLight = tokens.preferLightSurface;
  const cardInk = isCardLight ? tokens.paperInk : tokens.textPrimary;
  const cardMuted = isCardLight ? tokens.paperInkMuted : tokens.textMuted;
  const primaryHot = sortedPts.find((p) => p.hot) ?? sortedPts[0];
  const hasAlert = Boolean(blameZone || sortedPts.some((p) => p.hot));

  return (
    <ArchetypeStage {...props} component="DropCurveShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          padding={10}
          gap={12}
          style={{
            flexDirection: 'column',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 顶部黑钛遥测暗舱 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={hasAlert ? tokens.danger : tokens.accent}
            topBeamGlow={hasAlert ? tokens.dangerGlow : tokens.accentGlow}
            glowColor={hasAlert ? tokens.dangerSoft : tokens.accentSoft}
            style={{
              flexShrink: 0,
              padding: '16px 26px',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 20,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: 1 }}>
              <span
                aria-hidden="true"
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: hasAlert ? tokens.dangerSoft : tokens.accentSoft,
                  border: `1px solid ${colorMix(hasAlert ? tokens.danger : tokens.accent, 45)}`,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <VectorIcon
                  name={hasAlert ? 'down' : 'target'}
                  color={hasAlert ? tokens.danger : tokens.accent}
                  size={22}
                />
              </span>
              <div
                style={{
                  fontSize: 30,
                  fontWeight: 900,
                  color: tokens.darkPanelText,
                  lineHeight: 1.25,
                  minWidth: 0,
                }}
              >
                {chartTitle ?? props.header.title}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', minWidth: 0 }}>
              {note && (
                <div
                  style={{
                    fontSize: 26,
                    fontWeight: 600,
                    color: tokens.darkPanelMuted,
                    lineHeight: 1.25,
                  }}
                >
                  {note}
                </div>
              )}
              {primaryHot && (
                <div
                  aria-hidden="true"
                  style={{
                    padding: '6px 14px',
                    borderRadius: 999,
                    background: tokens.vaultWellBg,
                    border: `1px solid ${tokens.vaultWellBorder}`,
                    fontFamily: tokens.monoFamily,
                    fontSize: 22,
                    fontWeight: 800,
                    color: hasAlert ? tokens.danger : tokens.accent,
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  {`${primaryHot.x}${xUnit} · ${primaryHot.y}${yUnit}`}
                </div>
              )}
            </div>
          </TitaniumVault>

          {/* 下方光学点阵白纸主曲线舱 */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              flex: 1,
              padding: '14px 22px 10px',
              justifyContent: 'center',
            }}
          >
            <div style={{ flex: 1, minHeight: 0, width: '100%', display: 'flex', alignItems: 'center' }}>
              <svg
                viewBox={`0 0 ${W} ${H}`}
                width="100%"
                height="100%"
                preserveAspectRatio="xMidYMid meet"
                style={{ overflow: 'visible' }}
              >
                <defs>
                  <linearGradient id={`dropGrad-${uid}`} x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor={tokens.danger} />
                    <stop offset="22%" stopColor={tokens.danger} />
                    <stop offset="40%" stopColor={tokens.accent} />
                    <stop offset="100%" stopColor={tokens.accent} />
                  </linearGradient>
                  <linearGradient id={`dropFill-${uid}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={tokens.danger} stopOpacity="0.22" />
                    <stop offset="62%" stopColor={tokens.accent} stopOpacity="0.08" />
                    <stop offset="100%" stopColor={tokens.accent} stopOpacity="0" />
                  </linearGradient>
                  <clipPath id={`dropClip-${uid}`}>
                    <rect x={padL - 8} y={0} width={(plotW + 24) * drawP} height={H} />
                  </clipPath>
                </defs>

                {/* 满量程内凹绘图槽 */}
                <rect
                  x={padL}
                  y={padT}
                  width={plotW}
                  height={plotH}
                  rx={14}
                  fill={tokens.recessedWellBg}
                  stroke={tokens.surfaceBorder}
                  strokeWidth="1"
                />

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
                        stroke={v === 0 ? tokens.chartAxis : tokens.chartGrid}
                        strokeWidth={v === 0 ? '1.8' : '1.2'}
                      />
                      <text
                        data-hf-role="axis-tick"
                        x={padL - 16}
                        y={yy + 8}
                        textAnchor="end"
                        fill={cardMuted}
                        fontSize="24"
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
                      data-hf-role="axis-tick"
                      x={xx}
                      y={H - 12}
                      textAnchor="middle"
                      fill={cardMuted}
                      fontSize="24"
                      fontWeight="700"
                      fontFamily={tokens.monoFamily}
                    >
                      {`${val}${xUnit}`}
                    </text>
                  );
                })}

                {/* 开头归因区间光学高亮带 */}
                {blameZone && blameP > 0.01 && (
                  <g opacity={blameP}>
                    <rect
                      x={toX(blameZone.x0)}
                      y={padT}
                      width={Math.max(12, toX(blameZone.x1) - toX(blameZone.x0))}
                      height={plotH}
                      fill={tokens.dangerSoft}
                    />
                    <line
                      x1={toX(blameZone.x0)}
                      y1={padT}
                      x2={toX(blameZone.x0)}
                      y2={padT + plotH}
                      stroke={tokens.danger}
                      strokeWidth="1.5"
                      strokeDasharray="6 6"
                    />
                    <line
                      x1={toX(blameZone.x1)}
                      y1={padT}
                      x2={toX(blameZone.x1)}
                      y2={padT + plotH}
                      stroke={tokens.danger}
                      strokeWidth="1.5"
                      strokeDasharray="6 6"
                    />
                    <rect
                      x={toX(blameZone.x0)}
                      y={padT}
                      width={Math.max(12, toX(blameZone.x1) - toX(blameZone.x0))}
                      height="4"
                      rx="2"
                      fill={tokens.danger}
                    />
                    {(() => {
                      const fontSz = blameZone.label.length > 18 ? 26 : 28;
                      const rawW = estimateTextWidth(blameZone.label, fontSz) + 44;
                      const blamePillW = Math.max(240, Math.min(plotW - 24, rawW));
                      const blamePillX = Math.min(
                        W - padR - blamePillW - 8,
                        Math.max(padL + 8, toX(blameZone.x1) + 16),
                      );
                      const blamePillY = 8;
                      return (
                        <g transform={`translate(${blamePillX.toFixed(1)}, ${blamePillY})`}>
                          <rect
                            x="0"
                            y="0"
                            width={blamePillW}
                            height="48"
                            rx="24"
                            fill={tokens.danger}
                          />
                          <text
                            x={blamePillW / 2}
                            y="33"
                            textAnchor="middle"
                            fill={tokens.maskWhite}
                            fontSize={fontSz}
                            fontWeight="800"
                            fontFamily={tokens.fontFamily}
                          >
                            {blameZone.label}
                          </text>
                        </g>
                      );
                    })()}
                  </g>
                )}

                {/* 曲线面积、柔光底层与主线条 */}
                <g clipPath={`url(#dropClip-${uid})`}>
                  <path d={areaD} fill={`url(#dropFill-${uid})`} />
                  <path
                    d={curveD}
                    fill="none"
                    stroke={`url(#dropGrad-${uid})`}
                    strokeWidth="13"
                    strokeOpacity="0.22"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d={curveD}
                    fill="none"
                    stroke={`url(#dropGrad-${uid})`}
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>

                {/* 均值/阈值光学虚线 */}
                {avgLine && avgP > 0.01 && (
                  <g opacity={avgP}>
                    <line
                      x1={toX(avgLine.x)}
                      y1={padT + 46}
                      x2={toX(avgLine.x)}
                      y2={padT + plotH}
                      stroke={cardInk}
                      strokeOpacity="0.48"
                      strokeWidth="2"
                      strokeDasharray="7 7"
                    />
                    {(() => {
                      const fontSz = avgLine.label.length > 18 ? 26 : 28;
                      const pillW = Math.max(220, Math.min(plotW - 32, estimateTextWidth(avgLine.label, fontSz) + 44));
                      const pillX = Math.min(
                        W - padR - pillW - 8,
                        Math.max(padL + 8, toX(avgLine.x) - pillW / 2),
                      );
                      return (
                        <g>
                          <rect
                            x={pillX}
                            y={padT + 8}
                            width={pillW}
                            height="46"
                            rx="23"
                            fill={tokens.darkPanelBg}
                            stroke={tokens.vaultBorder}
                            strokeWidth="1.2"
                          />
                          <text
                            x={pillX + pillW / 2}
                            y={padT + 40}
                            textAnchor="middle"
                            fill={tokens.darkPanelText}
                            fontSize={fontSz}
                            fontWeight="800"
                            fontFamily={tokens.fontFamily}
                          >
                            {avgLine.label}
                          </text>
                        </g>
                      );
                    })()}
                  </g>
                )}

                {/* 关键数据双环光学锚点与胶囊标签 */}
                {sortedPts.map((pt, idx) => {
                  const ptP = interpolate(frame, [pt.revealFrame, pt.revealFrame + 12], [0, 1], CLAMP_OUT);
                  if (ptP <= 0.01) return null;
                  const px = toX(pt.x);
                  const py = toY(pt.y);
                  const fontSz = pt.label.length > 18 ? 26 : 28;
                  const pillW = Math.max(220, Math.min(plotW - 40, estimateTextWidth(pt.label, fontSz) + 44));
                  const pillBg = pt.hot ? tokens.danger : tokens.accent;
                  const pillHalo = pt.hot ? tokens.dangerSoft : tokens.accentSoft;
                  const pillInk = pt.hot ? tokens.maskWhite : tokens.accentInk;
                  const placeLeft = px + 22 + pillW > W - padR - 8;
                  const rawX = placeLeft ? px - pillW - 22 : px + 22;
                  const pillX = Math.min(W - padR - pillW - 8, Math.max(padL + 8, rawX));
                  const pillY =
                    idx % 2 === 0
                      ? Math.max(padT + 14, py - 56)
                      : Math.min(padT + plotH - 54, py + 12);
                  return (
                    <g key={`pt-${idx}`} opacity={ptP}>
                      <circle cx={px} cy={py} r="19" fill={pillHalo} />
                      <circle cx={px} cy={py} r="9" fill={pillBg} stroke={tokens.maskWhite} strokeWidth="2.5" />
                      <rect x={pillX} y={pillY} width={pillW} height="48" rx="24" fill={pillBg} />
                      <text
                        x={pillX + pillW / 2}
                        y={pillY + 33}
                        textAnchor="middle"
                        fill={pillInk}
                        fontSize={fontSz}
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
          </PaperChamber>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

DropCurveShot.displayName = 'DropCurveShot';
