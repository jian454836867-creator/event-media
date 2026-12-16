import React, { useId } from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { type ArchetypeThemeTokens, resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export type RelationSatelliteTone = 'accent' | 'danger' | 'positive' | 'info';

export interface RelationHubCenterSpec {
  readonly title: string;
  readonly subtitle?: string;
}

export interface RelationHubSatelliteSpec {
  readonly label: string;
  readonly tag?: string;
  readonly tone?: RelationSatelliteTone;
}

export interface RelationHubShotProps extends BaseArchetypeProps {
  /** 构图变体：hub（中心辐射星图）或 converge（左侧多源贝塞尔汇流至右侧目标） */
  readonly variant?: 'hub' | 'converge';
  /** 核心中枢节点（hub 模式居中，converge 模式位于右侧） */
  readonly center: RelationHubCenterSpec;
  /** 3–5 个卫星/来源节点 */
  readonly satellites: readonly RelationHubSatelliteSpec[];
  /** 飞线开始绘制帧（默认 16） */
  readonly connectFrame?: number;
  /** 底部总结条（可选） */
  readonly takeaway?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const CLAMP_LINEAR = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
} as const;

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

interface Pt {
  readonly x: number;
  readonly y: number;
}

interface CubicSpec {
  readonly p0: Pt;
  readonly p1: Pt;
  readonly p2: Pt;
  readonly p3: Pt;
}

const evalCubic = (c: CubicSpec, t: number): Pt => {
  const u = 1 - t;
  return {
    x: u * u * u * c.p0.x + 3 * u * u * t * c.p1.x + 3 * u * t * t * c.p2.x + t * t * t * c.p3.x,
    y: u * u * u * c.p0.y + 3 * u * u * t * c.p1.y + 3 * u * t * t * c.p2.y + t * t * t * c.p3.y,
  };
};

const sampleCubicPoints = (c: CubicSpec, progress: number, steps = 48): Pt[] => {
  const clamped = Math.max(0, Math.min(1, progress));
  const count = Math.max(2, Math.ceil(clamped * steps) + 1);
  const pts: Pt[] = [];
  for (let i = 0; i < count; i++) {
    const t = Math.min(i / steps, clamped);
    pts.push(evalCubic(c, t));
  }
  pts[pts.length - 1] = evalCubic(c, clamped);
  return pts;
};

const resolveToneColors = (tokens: ArchetypeThemeTokens, tone?: RelationSatelliteTone) => {
  switch (tone) {
    case 'danger':
      return { main: tokens.danger, soft: tokens.dangerSoft, glow: tokens.dangerGlow };
    case 'positive':
      return { main: tokens.positive, soft: tokens.positiveSoft, glow: tokens.positiveGlow };
    case 'info':
      return { main: tokens.info, soft: tokens.infoSoft, glow: tokens.infoGlow };
    case 'accent':
    default:
      return { main: tokens.accent, soft: tokens.accentSoft, glow: tokens.accentGlow };
  }
};

interface HubSlot {
  readonly cx: number;
  readonly cy: number;
  readonly side: 'left' | 'right';
}

const computeHubSlots = (count: number, W: number, H: number, padEdge: number): HubSlot[] => {
  const xL = padEdge;
  const xR = W - padEdge;
  if (count <= 1) {
    return [{ cx: xL, cy: H * 0.5, side: 'left' }];
  }
  if (count === 2) {
    return [
      { cx: xL, cy: H * 0.5, side: 'left' },
      { cx: xR, cy: H * 0.5, side: 'right' },
    ];
  }
  if (count === 3) {
    return [
      { cx: xL, cy: H * 0.24, side: 'left' },
      { cx: xL, cy: H * 0.76, side: 'left' },
      { cx: xR, cy: H * 0.5, side: 'right' },
    ];
  }
  if (count === 4) {
    return [
      { cx: xL, cy: H * 0.23, side: 'left' },
      { cx: xL, cy: H * 0.77, side: 'left' },
      { cx: xR, cy: H * 0.23, side: 'right' },
      { cx: xR, cy: H * 0.77, side: 'right' },
    ];
  }
  return [
    { cx: xL, cy: H * 0.17, side: 'left' },
    { cx: xL, cy: H * 0.5, side: 'left' },
    { cx: xL, cy: H * 0.83, side: 'left' },
    { cx: xR, cy: H * 0.28, side: 'right' },
    { cx: xR, cy: H * 0.72, side: 'right' },
  ];
};

/**
 * 受控叙事母版：关系中枢星图 / 多源贝塞尔汇流（RelationHubShot · Optical Bento 3.0）
 * 光学点阵网络画布 + 中心/右侧 TitaniumVault 黑钛中枢核心暗舱 + 光学卫星副舱与双环贝塞尔脉冲飞线
 */
export const RelationHubShot: React.FC<RelationHubShotProps> = (props) => {
  const {
    shotId,
    theme,
    variant = 'hub',
    center,
    satellites,
    connectFrame = 16,
    takeaway,
  } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');

  const isLightCard = tokens.preferLightSurface;
  const ink = isLightCard ? tokens.paperInk : tokens.textPrimary;
  const safeSats = satellites.slice(0, 5);
  const count = safeSats.length;

  const W = 1676;
  const H = takeaway ? 580 : 656;
  const lineDur = 22;

  const hubW = variant === 'hub' ? 464 : 492;
  const hubH = variant === 'hub' ? 216 : 244;
  const hubCx = variant === 'hub' ? W / 2 : W - 18 - hubW / 2;
  const hubCy = H / 2;

  const satW = variant === 'hub' ? 416 : 468;
  const satH =
    variant === 'hub'
      ? count >= 5
        ? 136
        : 144
      : count >= 5
        ? 102
        : count === 4
          ? 120
          : 136;

  const hubSlots = computeHubSlots(count, W, H, 16 + satW / 2);

  const convergeGap = count >= 5 ? 14 : count === 4 ? 20 : 28;
  const convergeTotalH = count * satH + Math.max(0, count - 1) * convergeGap;
  const convergeStartY = (H - convergeTotalH) / 2 + satH / 2;

  const items = safeSats.map((sat, idx) => {
    const tone = resolveToneColors(tokens, sat.tone);
    const start = connectFrame + idx * 4;
    const arrive = start + lineDur;

    if (variant === 'hub') {
      const slot = hubSlots[idx] ?? { cx: 16 + satW / 2, cy: H / 2, side: 'left' as const };
      const sameSideIndices = hubSlots
        .map((s, i) => (s.side === slot.side ? i : -1))
        .filter((i) => i >= 0);
      const localRank = Math.max(0, sameSideIndices.indexOf(idx));
      const sideTotal = Math.max(1, sameSideIndices.length);
      const hubPortOffsetY = (localRank - (sideTotal - 1) / 2) * 34;

      const p0: Pt = {
        x: slot.side === 'left' ? hubCx - hubW / 2 : hubCx + hubW / 2,
        y: hubCy + hubPortOffsetY,
      };
      const p3: Pt = {
        x: slot.side === 'left' ? slot.cx + satW / 2 : slot.cx - satW / 2,
        y: slot.cy,
      };
      const dx = p3.x - p0.x;
      const curve: CubicSpec = {
        p0,
        p1: { x: p0.x + dx * 0.48, y: p0.y },
        p2: { x: p0.x + dx * 0.52, y: p3.y },
        p3,
      };

      return {
        sat,
        tone,
        cx: slot.cx,
        cy: slot.cy,
        curve,
        start,
        arrive,
        cardInFrame: Math.max(4, connectFrame - 8 + idx * 3),
      };
    }

    const cx = 18 + satW / 2;
    const cy = convergeStartY + idx * (satH + convergeGap);
    const tgtPortOffsetY = (idx - (count - 1) / 2) * 26;
    const p0: Pt = { x: cx + satW / 2, y: cy };
    const p3: Pt = { x: hubCx - hubW / 2, y: hubCy + tgtPortOffsetY };
    const span = p3.x - p0.x;
    const curve: CubicSpec = {
      p0,
      p1: { x: p0.x + span * 0.46, y: p0.y },
      p2: { x: p3.x - span * 0.44, y: p3.y },
      p3,
    };

    return {
      sat,
      tone,
      cx,
      cy,
      curve,
      start,
      arrive,
      cardInFrame: 4 + idx * 4,
    };
  });

  const lastArrive = items.reduce((m, it) => Math.max(m, it.arrive), connectFrame + lineDur);
  const chassisIn = interpolate(frame, [0, 10], [0, 1], CLAMP_OUT);
  const centerIn = interpolate(frame, [4, 16], [0, 1], CLAMP_OUT);
  const impactRing = interpolate(frame, [lastArrive - 2, lastArrive + 16], [0, 1], CLAMP_OUT);
  const takeawayIn = interpolate(frame, [lastArrive + 4, lastArrive + 18], [0, 1], CLAMP_OUT);

  const hubTitleSize = center.title.length > 14 ? 30 : 35;

  return (
    <ArchetypeStage {...props} component="RelationHubShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          padding={10}
          gap={10}
          style={{
            flexDirection: 'column',
            opacity: chassisIn,
          }}
        >
          {/* 关系网络点阵主画布 */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              flex: 1,
              padding: '10px 18px',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                position: 'relative',
                width: W,
                height: H,
                flexShrink: 0,
              }}
            >
              {/* 贝塞尔飞线与双环端口 SVG 层 */}
              <svg
                aria-hidden="true"
                width={W}
                height={H}
                viewBox={`0 0 ${W} ${H}`}
                style={{
                  position: 'absolute',
                  inset: 0,
                  overflow: 'visible',
                  pointerEvents: 'none',
                }}
              >
                <defs>
                  {items.map((it, idx) => (
                    <radialGradient key={`rg-${idx}`} id={`rh-halo-${uid}-${idx}`}>
                      <stop offset="0%" stopColor={tokens.maskWhite} stopOpacity="1" />
                      <stop offset="40%" stopColor={it.tone.main} stopOpacity="0.88" />
                      <stop offset="100%" stopColor={it.tone.main} stopOpacity="0" />
                    </radialGradient>
                  ))}
                </defs>

                {items.map((it, idx) => {
                  if (frame < it.start) return null;
                  const grow = interpolate(frame, [it.start, it.arrive], [0, 1], CLAMP_OUT);
                  const pts = sampleCubicPoints(it.curve, grow, 48);
                  const poly = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
                  const head = pts[pts.length - 1];
                  const growing = frame < it.arrive;
                  const anchorIn = interpolate(frame, [it.start, it.start + 6], [0, 1], CLAMP_OUT);
                  const endPortIn = interpolate(frame, [it.arrive - 3, it.arrive + 5], [0, 1], CLAMP_OUT);

                  const pulseStart = it.arrive + 4;
                  const pulseEnd = pulseStart + 22;
                  const pulseT = interpolate(frame, [pulseStart, pulseEnd], [0, 1], CLAMP_OUT);
                  const pulseVisible = frame >= pulseStart && frame < pulseEnd;
                  const pulseFade =
                    pulseT < 0.15
                      ? pulseT / 0.15
                      : pulseT > 0.8
                        ? (1 - pulseT) / 0.2
                        : 1;
                  const pulsePt = evalCubic(it.curve, pulseT);

                  const cometPts = pts
                    .slice(Math.max(0, pts.length - 7))
                    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
                    .join(' ');

                  return (
                    <g key={`fly-${idx}`}>
                      <polyline
                        points={poly}
                        fill="none"
                        stroke={it.tone.main}
                        strokeWidth={11}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeOpacity={0.2}
                      />
                      <polyline
                        points={poly}
                        fill="none"
                        stroke={it.tone.main}
                        strokeWidth={3.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <circle cx={it.curve.p0.x} cy={it.curve.p0.y} r={9 * anchorIn} fill={it.tone.soft} />
                      <circle
                        cx={it.curve.p0.x}
                        cy={it.curve.p0.y}
                        r={5 * anchorIn}
                        fill={it.tone.main}
                        stroke={tokens.maskWhite}
                        strokeWidth={2}
                      />
                      {growing && (
                        <g>
                          <polyline
                            points={cometPts}
                            fill="none"
                            stroke={tokens.maskWhite}
                            strokeWidth={4.5}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeOpacity={0.75}
                          />
                          <circle cx={head.x} cy={head.y} r={20} fill={`url(#rh-halo-${uid}-${idx})`} />
                          <circle cx={head.x} cy={head.y} r={5} fill={tokens.maskWhite} />
                        </g>
                      )}
                      {endPortIn > 0 && (
                        <g>
                          <circle cx={it.curve.p3.x} cy={it.curve.p3.y} r={10 * endPortIn} fill={it.tone.soft} />
                          <circle
                            cx={it.curve.p3.x}
                            cy={it.curve.p3.y}
                            r={5.2 * endPortIn}
                            fill={it.tone.main}
                            stroke={tokens.maskWhite}
                            strokeWidth={2}
                          />
                        </g>
                      )}
                      {pulseVisible && pulseFade > 0.01 && (
                        <g opacity={pulseFade}>
                          <circle cx={pulsePt.x} cy={pulsePt.y} r={18} fill={`url(#rh-halo-${uid}-${idx})`} />
                          <circle cx={pulsePt.x} cy={pulsePt.y} r={4.8} fill={tokens.maskWhite} />
                        </g>
                      )}
                    </g>
                  );
                })}

                {impactRing > 0 && impactRing < 1 && (
                  <rect
                    x={hubCx - hubW / 2 - impactRing * 26}
                    y={hubCy - hubH / 2 - impactRing * 20}
                    width={hubW + impactRing * 52}
                    height={hubH + impactRing * 40}
                    rx={24 + impactRing * 8}
                    fill="none"
                    stroke={tokens.accent}
                    strokeWidth={3 * (1 - impactRing) + 1}
                    strokeOpacity={0.75 * (1 - impactRing)}
                  />
                )}
              </svg>

              {/* 卫星 / 多源光学卡片 */}
              {items.map((it, idx) => {
                const cardIn = interpolate(frame, [it.cardInFrame, it.cardInFrame + 12], [0, 1], CLAMP_OUT);
                const arrived = interpolate(frame, [it.arrive - 2, it.arrive + 8], [0, 1], CLAMP_LINEAR);
                const compactRow = variant === 'converge' && count >= 5;
                const labelFont = compactRow || it.sat.label.length > 13 ? 26 : 29;

                return (
                  <div
                    key={`sat-${idx}`}
                    style={{
                      position: 'absolute',
                      left: it.cx - satW / 2,
                      top: it.cy - satH / 2,
                      width: satW,
                      height: satH,
                      borderRadius: 18,
                      background: tokens.paperGradient,
                      border: `1.5px solid ${
                        arrived > 0.5 ? colorMix(it.tone.main, 56) : tokens.surfaceBorder
                      }`,
                      borderLeft: `4px solid ${it.tone.main}`,
                      boxShadow: tokens.paperShadow,
                      padding: compactRow ? '8px 18px' : '10px 18px',
                      boxSizing: 'border-box',
                      display: 'flex',
                      flexDirection: compactRow ? 'row' : 'column',
                      alignItems: compactRow ? 'center' : 'flex-start',
                      justifyContent: compactRow ? 'space-between' : 'center',
                      gap: compactRow ? 12 : 5,
                      opacity: cardIn,
                      transform: `translateY(${((1 - cardIn) * 12).toFixed(2)}px) scale(${(0.94 + 0.06 * cardIn).toFixed(4)})`,
                      overflow: 'hidden',
                    }}
                  >
                    {it.sat.tag && (
                      <span
                        style={{
                          flexShrink: 0,
                          padding: '3px 12px',
                          borderRadius: 999,
                          background: it.tone.soft,
                          border: `1px solid ${colorMix(it.tone.main, 50)}`,
                          color: isLightCard ? tokens.paperInk : it.tone.main,
                          fontSize: 26,
                          fontWeight: 900,
                          fontFamily: tokens.monoFamily,
                          lineHeight: 1.1,
                          maxWidth: compactRow ? '44%' : '96%',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {it.sat.tag}
                      </span>
                    )}
                    <div
                      style={{
                        fontSize: labelFont,
                        fontWeight: 900,
                        color: ink,
                        lineHeight: 1.2,
                        minWidth: 0,
                        maxWidth: '100%',
                      }}
                    >
                      {it.sat.label}
                    </div>
                  </div>
                );
              })}

              {/* 中枢 / 目标核心暗舱：TitaniumVault */}
              <TitaniumVault
                tokens={tokens}
                topBeamColor={tokens.accent}
                topBeamGlow={tokens.accentGlow}
                glowColor={tokens.accentSoft}
                borderColor={colorMix(tokens.accent, 55)}
                watermark={variant === 'hub' ? 'HUB' : 'CORE'}
                borderRadius={22}
                style={{
                  position: 'absolute',
                  left: hubCx - hubW / 2,
                  top: hubCy - hubH / 2,
                  width: hubW,
                  height: hubH,
                  padding: '20px 28px',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                  opacity: centerIn,
                  transform: `scale(${(0.92 + 0.08 * centerIn).toFixed(4)})`,
                }}
              >
                <div
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 12,
                    background: tokens.accentSoft,
                    border: `1px solid ${colorMix(tokens.accent, 50)}`,
                    boxShadow: `0 0 16px ${tokens.accentGlow}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <VectorIcon name="target" color={tokens.accent} size={23} />
                </div>
                <div
                  style={{
                    fontSize: hubTitleSize,
                    fontWeight: 900,
                    color: tokens.darkPanelText,
                    lineHeight: 1.2,
                    textAlign: 'center',
                    maxWidth: '100%',
                  }}
                >
                  {center.title}
                </div>
                {center.subtitle && (
                  <div
                    style={{
                      fontSize: 26,
                      fontWeight: 600,
                      color: tokens.darkPanelMuted,
                      lineHeight: 1.25,
                      textAlign: 'center',
                      maxWidth: '100%',
                    }}
                  >
                    {center.subtitle}
                  </div>
                )}
              </TitaniumVault>
            </div>
          </PaperChamber>

          {/* 底部黑钛结论暗舱 */}
          {takeaway && (
            <TitaniumVault
              tokens={tokens}
              borderColor={colorMix(tokens.accent, 50)}
              borderRadius={16}
              style={{
                flexShrink: 0,
                padding: '10px 28px',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 12,
                opacity: takeawayIn,
                transform: `translateY(${((1 - takeawayIn) * 10).toFixed(2)}px)`,
              }}
            >
              <VectorIcon name="bolt" color={tokens.accent} size={23} />
              <span
                style={{
                  fontSize: takeaway.length > 28 ? 26 : 28,
                  fontWeight: 800,
                  color: tokens.darkPanelText,
                  lineHeight: 1.2,
                  textAlign: 'center',
                  minWidth: 0,
                }}
              >
                {takeaway}
              </span>
            </TitaniumVault>
          )}
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

RelationHubShot.displayName = 'RelationHubShot';
