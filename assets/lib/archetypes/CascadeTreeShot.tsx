import React, { useId } from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface CascadeTreeRootSpec {
  readonly title: string;
  readonly tag?: string;
}

export interface CascadeTreeBranchSpec {
  readonly title: string;
  readonly ratio?: string;
  readonly leaves: readonly string[];
  readonly revealFrame?: number;
}

export interface CascadeTreeShotProps extends BaseArchetypeProps {
  /** 顶层根节点（控股母体 / 核心主体） */
  readonly root: CascadeTreeRootSpec;
  /** 中层分支节点（2–3 个分支，每个分支含 1–2 个叶子节点） */
  readonly branches: readonly CascadeTreeBranchSpec[];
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

interface ElbowGeom {
  readonly d: string;
  readonly len: number;
  readonly at: (u: number) => Pt;
}

const buildElbowGeom = (x1: number, y1: number, x2: number, y2: number, radius = 18): ElbowGeom => {
  const dx = x2 - x1;
  const dy = Math.max(2, y2 - y1);
  if (Math.abs(dx) < 2) {
    return {
      d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`,
      len: dy,
      at: (u: number) => ({ x: x1, y: y1 + Math.max(0, Math.min(dy, u)) }),
    };
  }
  const my = y1 + dy * 0.48;
  const dir = Math.sign(dx);
  const absDx = Math.abs(dx);
  const r = Math.max(2, Math.min(radius, absDx / 2, (my - y1) * 0.85, (y2 - my) * 0.85));
  const sweep1 = dir > 0 ? 0 : 1;
  const sweep2 = dir > 0 ? 1 : 0;
  const d = [
    `M ${x1.toFixed(1)} ${y1.toFixed(1)}`,
    `L ${x1.toFixed(1)} ${(my - r).toFixed(1)}`,
    `A ${r.toFixed(1)} ${r.toFixed(1)} 0 0 ${sweep1} ${(x1 + dir * r).toFixed(1)} ${my.toFixed(1)}`,
    `L ${(x2 - dir * r).toFixed(1)} ${my.toFixed(1)}`,
    `A ${r.toFixed(1)} ${r.toFixed(1)} 0 0 ${sweep2} ${x2.toFixed(1)} ${(my + r).toFixed(1)}`,
    `L ${x2.toFixed(1)} ${y2.toFixed(1)}`,
  ].join(' ');

  const s1 = Math.max(0, my - r - y1);
  const arc = (Math.PI * r) / 2;
  const horiz = Math.max(0, absDx - 2 * r);
  const s3 = Math.max(0, y2 - my - r);
  const len = Math.max(1, s1 + arc + horiz + arc + s3);

  const at = (uRaw: number): Pt => {
    let u = Math.max(0, Math.min(len, uRaw));
    if (u <= s1) return { x: x1, y: y1 + u };
    u -= s1;
    if (u <= arc) {
      const th = u / r;
      return { x: x1 + dir * r * (1 - Math.cos(th)), y: my - r + r * Math.sin(th) };
    }
    u -= arc;
    if (u <= horiz) return { x: x1 + dir * (r + u), y: my };
    u -= horiz;
    if (u <= arc) {
      const th = u / r;
      return { x: x2 - dir * r + dir * r * Math.sin(th), y: my + r - r * Math.cos(th) };
    }
    u -= arc;
    return { x: x2, y: my + r + Math.min(u, s3) };
  };

  return { d, len, at };
};

/**
 * 受控叙事母版：股权穿透 / 组织级联树状图（CascadeTreeShot · Optical Bento 3.0）
 * 光学点阵图谱主舱 + 顶层 TitaniumVault 黑钛控股母体暗舱 + 正交激光折线与双环端口 + 底部黑钛结论舱
 */
export const CascadeTreeShot: React.FC<CascadeTreeShotProps> = (props) => {
  const { shotId, theme, root, branches, takeaway } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');

  const isLightCard = tokens.preferLightSurface;
  const ink = isLightCard ? tokens.paperInk : tokens.textPrimary;
  const safeBranches = branches.slice(0, 3);
  const branchCount = Math.max(1, safeBranches.length);

  // 严格落在 ShotFrame (1776×732) 内 BentoChassis 分舱后的安全几何区内
  const W = 1660;
  const H = takeaway ? 566 : 646;

  const rootW = 720;
  const rootH = 108;
  const rootX = W / 2;
  const rootTop = 6;
  const rootBottom = rootTop + rootH;

  const branchTop = takeaway ? 186 : 210;
  const branchH = takeaway ? 128 : 138;
  const branchBottom = branchTop + branchH;
  const branchGap = 28;
  const branchColW = (W - branchGap * (branchCount - 1)) / branchCount;
  const branchCardW = Math.min(branchCount === 2 ? 660 : 510, branchColW - 12);

  const leafTop = takeaway ? 396 : 444;
  const leafH = takeaway ? 148 : 164;
  const leafGap = 14;

  const branchLayouts = safeBranches.map((branch, bIdx) => {
    const colLeft = bIdx * (branchColW + branchGap);
    const cx = colLeft + branchColW / 2;
    const reveal = branch.revealFrame ?? 22 + bIdx * 12;
    const safeLeaves = branch.leaves.slice(0, 2);
    const leafCount = safeLeaves.length;
    const maxLeafW =
      leafCount > 1
        ? (branchColW - leafGap) / 2
        : Math.min(branchCardW, branchColW - 20);
    const leafW = Math.max(220, Math.min(372, maxLeafW));

    const leafLayouts = safeLeaves.map((label, lIdx) => {
      const lx =
        leafCount === 1
          ? cx
          : cx + (lIdx === 0 ? -(leafW / 2 + leafGap / 2) : leafW / 2 + leafGap / 2);
      const leafReveal = reveal + 18 + lIdx * 7;
      return {
        label,
        cx: lx,
        width: leafW,
        reveal: leafReveal,
        edge: buildElbowGeom(cx, branchBottom + 6, lx, leafTop - 6, 16),
      };
    });

    return {
      branch,
      cx,
      width: branchCardW,
      reveal,
      edge: buildElbowGeom(rootX, rootBottom + 6, cx, branchTop - 6, 20),
      leaves: leafLayouts,
    };
  });

  const lastLeafReveal = branchLayouts.reduce((acc, b) => {
    const maxL = b.leaves.reduce((m, l) => Math.max(m, l.reveal), b.reveal);
    return Math.max(acc, maxL);
  }, 36);

  const cardIn = interpolate(frame, [0, 10], [0, 1], CLAMP_OUT);
  const rootIn = interpolate(frame, [4, 16], [0, 1], CLAMP_OUT);
  const takeawayIn = interpolate(frame, [lastLeafReveal + 8, lastLeafReveal + 20], [0, 1], CLAMP_OUT);

  const firstBranchEdgeStart =
    branchLayouts.length > 0
      ? Math.min(...branchLayouts.map((b) => b.reveal - 12))
      : 10;
  const rootPortScale = interpolate(
    frame,
    [Math.max(4, firstBranchEdgeStart - 4), Math.max(10, firstBranchEdgeStart + 4)],
    [0, 1],
    CLAMP_OUT,
  );

  const rootTitleLen = root.title.length + (root.tag?.length ?? 0);
  const rootFont = rootTitleLen > 24 ? 27 : 32;

  return (
    <ArchetypeStage {...props} component="CascadeTreeShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          padding={10}
          gap={10}
          style={{
            flexDirection: 'column',
            opacity: cardIn,
          }}
        >
          {/* 级联穿透主画布：光学点阵纸舱 */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              flex: 1,
              padding: '12px 22px',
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
              {/* 正交圆角折线与双环端口 SVG 层 */}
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
                  <radialGradient id={`ct-head-${uid}`}>
                    <stop offset="0%" stopColor={tokens.maskWhite} stopOpacity="1" />
                    <stop offset="45%" stopColor={tokens.accent} stopOpacity="0.9" />
                    <stop offset="100%" stopColor={tokens.accent} stopOpacity="0" />
                  </radialGradient>
                </defs>

                {branchLayouts.map((b, bIdx) => {
                  const start = Math.max(6, b.reveal - 12);
                  const grow = interpolate(frame, [start, start + 14], [0, 1], CLAMP_OUT);
                  if (grow <= 0) return null;
                  const tip = b.edge.at(grow * b.edge.len);
                  const headOp = 1 - interpolate(frame, [start + 12, start + 18], [0, 1], CLAMP_LINEAR);
                  const portIn = interpolate(frame, [start + 10, start + 16], [0, 1], CLAMP_OUT);
                  return (
                    <g key={`rb-edge-${bIdx}`}>
                      <path
                        d={b.edge.d}
                        fill="none"
                        stroke={tokens.accent}
                        strokeOpacity={0.22}
                        strokeWidth={10}
                        strokeLinecap="round"
                        strokeDasharray={`${b.edge.len} ${b.edge.len}`}
                        strokeDashoffset={(b.edge.len * (1 - grow)).toFixed(1)}
                      />
                      <path
                        d={b.edge.d}
                        fill="none"
                        stroke={tokens.accent}
                        strokeWidth={3.2}
                        strokeLinecap="round"
                        strokeDasharray={`${b.edge.len} ${b.edge.len}`}
                        strokeDashoffset={(b.edge.len * (1 - grow)).toFixed(1)}
                      />
                      {headOp > 0.01 && (
                        <circle cx={tip.x} cy={tip.y} r={14} fill={`url(#ct-head-${uid})`} opacity={headOp} />
                      )}
                      <circle cx={b.cx} cy={branchTop - 6} r={10 * portIn} fill={tokens.accentSoft} />
                      <circle
                        cx={b.cx}
                        cy={branchTop - 6}
                        r={5.5 * portIn}
                        fill={tokens.accent}
                        stroke={tokens.maskWhite}
                        strokeWidth={2}
                      />
                    </g>
                  );
                })}

                {rootPortScale > 0 && (
                  <g>
                    <circle cx={rootX} cy={rootBottom + 6} r={11 * rootPortScale} fill={tokens.accentSoft} />
                    <circle
                      cx={rootX}
                      cy={rootBottom + 6}
                      r={6 * rootPortScale}
                      fill={tokens.accent}
                      stroke={tokens.maskWhite}
                      strokeWidth={2}
                    />
                  </g>
                )}

                {branchLayouts.map((b, bIdx) => {
                  if (b.leaves.length === 0) return null;
                  const firstLeafEdge = Math.min(...b.leaves.map((l) => l.reveal - 10));
                  const bPort = interpolate(frame, [firstLeafEdge - 3, firstLeafEdge + 4], [0, 1], CLAMP_OUT);
                  return (
                    <g key={`bl-group-${bIdx}`}>
                      {bPort > 0 && (
                        <g>
                          <circle cx={b.cx} cy={branchBottom + 6} r={9 * bPort} fill={tokens.infoSoft} />
                          <circle
                            cx={b.cx}
                            cy={branchBottom + 6}
                            r={5 * bPort}
                            fill={tokens.info}
                            stroke={tokens.maskWhite}
                            strokeWidth={2}
                          />
                        </g>
                      )}
                      {b.leaves.map((leaf, lIdx) => {
                        const start = Math.max(10, leaf.reveal - 10);
                        const grow = interpolate(frame, [start, start + 12], [0, 1], CLAMP_OUT);
                        if (grow <= 0) return null;
                        const tip = leaf.edge.at(grow * leaf.edge.len);
                        const headOp = 1 - interpolate(frame, [start + 10, start + 16], [0, 1], CLAMP_LINEAR);
                        const portIn = interpolate(frame, [start + 8, start + 14], [0, 1], CLAMP_OUT);
                        return (
                          <g key={`bl-edge-${bIdx}-${lIdx}`}>
                            <path
                              d={leaf.edge.d}
                              fill="none"
                              stroke={tokens.info}
                              strokeOpacity={0.18}
                              strokeWidth={8}
                              strokeLinecap="round"
                              strokeDasharray={`${leaf.edge.len} ${leaf.edge.len}`}
                              strokeDashoffset={(leaf.edge.len * (1 - grow)).toFixed(1)}
                            />
                            <path
                              d={leaf.edge.d}
                              fill="none"
                              stroke={tokens.info}
                              strokeWidth={2.8}
                              strokeLinecap="round"
                              strokeDasharray={`${leaf.edge.len} ${leaf.edge.len}`}
                              strokeDashoffset={(leaf.edge.len * (1 - grow)).toFixed(1)}
                            />
                            {headOp > 0.01 && (
                              <circle cx={tip.x} cy={tip.y} r={12} fill={`url(#ct-head-${uid})`} opacity={headOp} />
                            )}
                            <circle cx={leaf.cx} cy={leafTop - 6} r={8.5 * portIn} fill={tokens.infoSoft} />
                            <circle
                              cx={leaf.cx}
                              cy={leafTop - 6}
                              r={4.8 * portIn}
                              fill={tokens.info}
                              stroke={tokens.maskWhite}
                              strokeWidth={2}
                            />
                          </g>
                        );
                      })}
                    </g>
                  );
                })}
              </svg>

              {/* 顶层控股根节点：TitaniumVault 黑钛核心金库 */}
              <TitaniumVault
                tokens={tokens}
                topBeamColor={tokens.accent}
                topBeamGlow={tokens.accentGlow}
                glowColor={tokens.accentSoft}
                borderColor={colorMix(tokens.accent, 52)}
                borderRadius={18}
                style={{
                  position: 'absolute',
                  left: rootX - rootW / 2,
                  top: rootTop,
                  width: rootW,
                  height: rootH,
                  padding: '10px 26px',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 14,
                  opacity: rootIn,
                  transform: `translateY(${((1 - rootIn) * -12).toFixed(2)}px) scale(${(0.94 + 0.06 * rootIn).toFixed(4)})`,
                }}
              >
                {root.tag && (
                  <span
                    style={{
                      flexShrink: 0,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '5px 16px',
                      borderRadius: 999,
                      background: tokens.accent,
                      color: tokens.accentInk,
                      boxShadow: `0 0 14px ${tokens.accentGlow}`,
                      fontSize: 26,
                      fontWeight: 900,
                      fontFamily: tokens.monoFamily,
                      lineHeight: 1.1,
                      maxWidth: '42%',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    <VectorIcon name="bank" color={tokens.accentInk} size={20} />
                    <span>{root.tag}</span>
                  </span>
                )}
                <span
                  style={{
                    fontSize: rootFont,
                    fontWeight: 900,
                    color: tokens.darkPanelText,
                    lineHeight: 1.2,
                    textAlign: 'center',
                    minWidth: 0,
                  }}
                >
                  {root.title}
                </span>
              </TitaniumVault>

              {/* 中层分支节点：带顶刃光学表面卡 */}
              {branchLayouts.map((b, bIdx) => {
                const pop = interpolate(frame, [b.reveal, b.reveal + 14], [0, 1], CLAMP_OUT);
                const bFont = b.branch.title.length > 16 ? 26 : 29;
                return (
                  <div
                    key={`branch-${bIdx}`}
                    style={{
                      position: 'absolute',
                      left: b.cx - b.width / 2,
                      top: branchTop,
                      width: b.width,
                      height: branchH,
                      borderRadius: 18,
                      background: tokens.paperGradient,
                      border: `1.5px solid ${colorMix(tokens.accent, 52)}`,
                      boxShadow: tokens.paperShadow,
                      padding: '12px 20px',
                      boxSizing: 'border-box',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      opacity: pop,
                      transform: `translateY(${((1 - pop) * -12).toFixed(2)}px) scale(${(0.92 + 0.08 * pop).toFixed(4)})`,
                      transformOrigin: '50% 0%',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      aria-hidden="true"
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 24,
                        right: 24,
                        height: 3,
                        borderRadius: 2,
                        background: tokens.accent,
                      }}
                    />
                    {b.branch.ratio && (
                      <span
                        style={{
                          padding: '3px 14px',
                          borderRadius: 999,
                          background: tokens.accentSoft,
                          border: `1px solid ${colorMix(tokens.accent, 50)}`,
                          color: isLightCard ? tokens.paperInk : tokens.accent,
                          fontSize: 26,
                          fontWeight: 900,
                          fontFamily: tokens.monoFamily,
                          lineHeight: 1.15,
                          maxWidth: '94%',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {b.branch.ratio}
                      </span>
                    )}
                    <div
                      style={{
                        fontSize: bFont,
                        fontWeight: 900,
                        color: ink,
                        lineHeight: 1.2,
                        textAlign: 'center',
                        maxWidth: '100%',
                      }}
                    >
                      {b.branch.title}
                    </div>
                  </div>
                );
              })}

              {/* 底层叶子节点：内凹终端槽 */}
              {branchLayouts.map((b, bIdx) =>
                b.leaves.map((leaf, lIdx) => {
                  const pop = interpolate(frame, [leaf.reveal, leaf.reveal + 12], [0, 1], CLAMP_OUT);
                  return (
                    <div
                      key={`leaf-${bIdx}-${lIdx}`}
                      style={{
                        position: 'absolute',
                        left: leaf.cx - leaf.width / 2,
                        top: leafTop,
                        width: leaf.width,
                        height: leafH,
                        borderRadius: 16,
                        background: tokens.recessedWellBg,
                        boxShadow: tokens.recessedWellShadow,
                        border: `1.5px solid ${colorMix(tokens.info, 48)}`,
                        padding: '10px 14px',
                        boxSizing: 'border-box',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        opacity: pop,
                        transform: `translateY(${((1 - pop) * -10).toFixed(2)}px) scale(${(0.92 + 0.08 * pop).toFixed(4)})`,
                        transformOrigin: '50% 0%',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          fontSize: 26,
                          fontWeight: 800,
                          color: ink,
                          lineHeight: 1.22,
                          textAlign: 'center',
                          maxWidth: '100%',
                        }}
                      >
                        {leaf.label}
                      </div>
                    </div>
                  );
                }),
              )}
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
              <VectorIcon name="shield" color={tokens.accent} size={23} />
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

CascadeTreeShot.displayName = 'CascadeTreeShot';
