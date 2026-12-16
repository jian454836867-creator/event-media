import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import type { ArchetypeThemeTokens } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault } from './bento';
import type { BaseArchetypeProps } from './types';

export type UnitDotsTone = 'accent' | 'danger' | 'positive' | 'info';

export interface UnitDotsShotProps extends BaseArchetypeProps {
  /** 总点数（默认 100，按 10×10 网格排布） */
  readonly totalDots?: number;
  /** 高亮/归队的目标点数（1..100） */
  readonly highlightCount: number;
  /** 高亮组图例标签 */
  readonly highlightLabel: string;
  /** 其余组图例标签 */
  readonly restLabel: string;
  /** 右侧主大数字（如 "17%" 或 "17 / 100"） */
  readonly bigNumber: string;
  /** 右侧核心解说文案 */
  readonly caption: string;
  /** 散点开始向左上聚拢的帧号（默认 Math.min(Math.round(duration * 0.35), duration - 105)） */
  readonly regroupFrame?: number;
  /** 高亮语义色调（默认 'accent'） */
  readonly tone?: UnitDotsTone;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

function resolveTone(
  tokens: ArchetypeThemeTokens,
  tone: UnitDotsTone,
): { main: string; soft: string; glow: string } {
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
}

function hash01(index: number, salt: number): number {
  let x = Math.imul(index + 1, 374761393) ^ Math.imul(salt + 1, 668265263);
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  x = x ^ (x >>> 16);
  return (x >>> 0) / 4294967296;
}

function buildScatterPermutation(n: number): number[] {
  const arr = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(hash01(i, 19) * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function cubicOut(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

/**
 * 受控叙事母版：单位点阵聚拢（UnitDotsShot · Optical Bento 3.0）
 * 左舱 PaperChamber 承载内凹 10×10 单位矩阵聚拢 × 右舱 TitaniumVault 黑钛大数字金库与占比图例
 */
export const UnitDotsShot: React.FC<UnitDotsShotProps> = (props) => {
  const {
    shotId,
    duration,
    theme,
    totalDots = 100,
    highlightCount,
    highlightLabel,
    restLabel,
    bigNumber,
    caption,
    regroupFrame,
    tone = 'accent',
  } = props;

  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);
  const tonePalette = resolveTone(tokens, tone);

  const safeTotal = Math.max(1, Math.min(100, Math.round(totalDots)));
  const safeHighlight = Math.max(1, Math.min(safeTotal, Math.round(highlightCount)));
  const restCount = Math.max(0, safeTotal - safeHighlight);

  const cols = Math.ceil(Math.sqrt(safeTotal));
  const rows = Math.ceil(safeTotal / cols);

  const defaultRegroup = Math.min(Math.round(duration * 0.35), duration - 105);
  const activeRegroupFrame = Math.max(12, regroupFrame ?? defaultRegroup);
  const MIGRATE_DUR = 26;
  const MAX_STAGGER = 14;
  const settleFrame = activeRegroupFrame + MIGRATE_DUR + MAX_STAGGER;

  const cardP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const settlePopP = interpolate(frame, [settleFrame - 12, settleFrame + 4], [0, 1], CLAMP_OUT);

  const isLightCard = tokens.preferLightSurface;
  const ink = isLightCard ? tokens.paperInk : tokens.textPrimary;
  const muted = isLightCard ? tokens.paperInkMuted : tokens.textMuted;
  const restDotFill = isLightCard ? tokens.skeletonLine : tokens.darkPanelBorder;
  const highlightStroke = `color-mix(in srgb, ${tonePalette.main} 78%, ${tokens.maskWhite})`;

  const perm = buildScatterPermutation(safeTotal);

  const SVG_W = 540;
  const SVG_H = 490;
  const PAD_X = 34;
  const PAD_Y = 26;
  const stepX = cols > 1 ? (SVG_W - PAD_X * 2) / (cols - 1) : 0;
  const stepY = rows > 1 ? (SVG_H - PAD_Y * 2) / (rows - 1) : 0;
  const dotRadius = Math.max(10.5, Math.min(17, Math.min(stepX, stepY) * 0.35));

  const slotCoord = (slot: number): [number, number] => {
    const c = slot % cols;
    const r = Math.floor(slot / cols);
    return [PAD_X + c * stepX, PAD_Y + r * stepY];
  };

  const dotPosAt = (idx: number, f: number): [number, number] => {
    const startPos = slotCoord(perm[idx]);
    const endPos = slotCoord(idx);
    const stagger = hash01(idx, 7) * MAX_STAGGER;
    const u = cubicOut((f - (activeRegroupFrame + stagger)) / MIGRATE_DUR);
    return [
      startPos[0] + (endPos[0] - startPos[0]) * u,
      startPos[1] + (endPos[1] - startPos[1]) * u,
    ];
  };

  const bigNumFontSize =
    bigNumber.length <= 4 ? 112 : bigNumber.length <= 8 ? 84 : bigNumber.length <= 13 ? 64 : 50;
  const captionSize = caption.length > 26 ? 27 : 31;
  const ratioPct = (safeHighlight / safeTotal) * 100;

  return (
    <ArchetypeStage {...props} component="UnitDotsShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={80}>
        <BentoChassis
          tokens={tokens}
          padding={10}
          gap={12}
          style={{
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 左舱：光学白纸 10×10 样本矩阵 */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              flex: 1.04,
              padding: '20px 26px',
              justifyContent: 'space-between',
              gap: 14,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                paddingBottom: 10,
                borderBottom: `1px solid ${tokens.surfaceBorder}`,
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  fontSize: 28,
                  fontWeight: 800,
                  color: ink,
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: 999,
                    background: tonePalette.main,
                    boxShadow: `0 0 12px ${tonePalette.glow}`,
                    flexShrink: 0,
                  }}
                />
                <span>{`${cols} × ${rows} 单位矩阵`}</span>
              </div>
              <div
                style={{
                  fontFamily: tokens.monoFamily,
                  fontSize: 27,
                  fontWeight: 800,
                  color: muted,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {`${safeHighlight} / ${safeTotal}`}
              </div>
            </div>

            <div
              style={{
                flex: 1,
                minHeight: 0,
                borderRadius: 18,
                background: tokens.recessedWellBg,
                boxShadow: tokens.recessedWellShadow,
                padding: '12px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <svg
                viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                style={{
                  width: '100%',
                  height: '100%',
                  maxHeight: 490,
                  overflow: 'visible',
                }}
              >
                {Array.from({ length: safeTotal }, (_, slot) => {
                  const [gx, gy] = slotCoord(slot);
                  return <circle key={`g-${slot}`} cx={gx} cy={gy} r={3} fill={tokens.chartGrid} />;
                })}

                {Array.from({ length: safeTotal }, (_, k) => {
                  const idx = safeTotal - 1 - k;
                  const isHighlight = idx < safeHighlight;
                  const [cx, cy] = dotPosAt(idx, frame);
                  const [px, py] = dotPosAt(idx, Math.max(0, frame - 1));
                  const vx = cx - px;
                  const vy = cy - py;
                  const speed = Math.hypot(vx, vy);
                  const stretch = Math.min(speed * 0.28, dotRadius * 0.85);
                  const angleDeg = speed > 0.35 ? (Math.atan2(vy, vx) * 180) / Math.PI : 0;

                  const popDelay = hash01(idx, 31) * 10;
                  const pop = cubicOut((frame - popDelay) / 10);
                  const r = dotRadius * pop;
                  if (r < 0.5) return null;

                  const rx = r + stretch * 0.55;
                  const ry = Math.max(r * 0.82, r - stretch * 0.14);

                  return (
                    <g
                      key={`d-${idx}`}
                      transform={`translate(${cx.toFixed(2)}, ${cy.toFixed(2)}) rotate(${angleDeg.toFixed(2)})`}
                    >
                      {isHighlight && (
                        <ellipse cx={0} cy={0} rx={rx + 3.2} ry={ry + 3.2} fill={tonePalette.soft} />
                      )}
                      <ellipse
                        cx={0}
                        cy={0}
                        rx={rx}
                        ry={ry}
                        fill={isHighlight ? tonePalette.main : restDotFill}
                        stroke={isHighlight ? highlightStroke : 'transparent'}
                        strokeWidth={isHighlight ? 1.6 : 0}
                      />
                    </g>
                  );
                })}
              </svg>
            </div>
          </PaperChamber>

          {/* 右舱：黑钛焦点大数字金库与分组图例 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tonePalette.main}
            topBeamGlow={tonePalette.glow}
            glowColor={tonePalette.soft}
            watermark={String(safeHighlight)}
            style={{
              flex: 0.96,
              padding: '24px 32px',
              justifyContent: 'space-between',
              gap: 16,
            }}
          >
            {/* 巨型核心数字 + 满量程占比进度条 */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                transform: `scale(${(0.96 + 0.04 * settlePopP).toFixed(4)})`,
                transformOrigin: 'left center',
                minWidth: 0,
              }}
            >
              <div
                style={{
                  fontSize: bigNumFontSize,
                  fontWeight: 900,
                  lineHeight: 1.04,
                  letterSpacing: '-0.03em',
                  color: tone === 'accent' ? tokens.accent : tonePalette.main,
                  fontFamily: tokens.latinFamily,
                  fontVariantNumeric: 'tabular-nums',
                  overflowWrap: 'anywhere',
                }}
              >
                {bigNumber}
              </div>

              <div
                aria-hidden="true"
                style={{
                  width: '100%',
                  height: 11,
                  borderRadius: 999,
                  background: tokens.vaultWellBg,
                  border: `1px solid ${tokens.vaultWellBorder}`,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${Math.max(4, ratioPct).toFixed(1)}%`,
                    height: '100%',
                    borderRadius: 999,
                    background: tonePalette.main,
                    boxShadow: `0 0 16px ${tonePalette.glow}`,
                  }}
                />
              </div>
            </div>

            {/* 高亮组 vs 其余组 黑钛内凹图例槽 */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 14,
                  padding: '12px 18px',
                  borderRadius: 14,
                  background: tonePalette.soft,
                  border: `1px solid ${colorMix(tonePalette.main, 52)}`,
                  minWidth: 0,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: 999,
                      background: tonePalette.main,
                      boxShadow: `0 0 10px ${tonePalette.glow}`,
                      flexShrink: 0,
                    }}
                  />
                  <span
                    style={{
                      fontSize: 28,
                      fontWeight: 800,
                      color: tokens.darkPanelText,
                      lineHeight: 1.25,
                      minWidth: 0,
                    }}
                  >
                    {highlightLabel}
                  </span>
                </div>
                <span
                  style={{
                    fontFamily: tokens.monoFamily,
                    fontSize: 28,
                    fontWeight: 900,
                    color: tonePalette.main,
                    fontVariantNumeric: 'tabular-nums',
                    flexShrink: 0,
                  }}
                >
                  {safeHighlight}
                </span>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 14,
                  padding: '12px 18px',
                  borderRadius: 14,
                  background: tokens.vaultWellBg,
                  border: `1px solid ${tokens.vaultWellBorder}`,
                  minWidth: 0,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: 999,
                      background: tokens.darkPanelMuted,
                      opacity: 0.45,
                      flexShrink: 0,
                    }}
                  />
                  <span
                    style={{
                      fontSize: 27,
                      fontWeight: 700,
                      color: tokens.darkPanelMuted,
                      lineHeight: 1.25,
                      minWidth: 0,
                    }}
                  >
                    {restLabel}
                  </span>
                </div>
                <span
                  style={{
                    fontFamily: tokens.monoFamily,
                    fontSize: 27,
                    fontWeight: 800,
                    color: tokens.darkPanelMuted,
                    fontVariantNumeric: 'tabular-nums',
                    flexShrink: 0,
                  }}
                >
                  {restCount}
                </span>
              </div>
            </div>

            {/* 结论解说 */}
            <div
              style={{
                paddingTop: 14,
                borderTop: `1px solid ${tokens.vaultBorder}`,
                fontSize: captionSize,
                fontWeight: 700,
                lineHeight: 1.35,
                color: tokens.darkPanelText,
                minWidth: 0,
              }}
            >
              {caption}
            </div>
          </TitaniumVault>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

UnitDotsShot.displayName = 'UnitDotsShot';
