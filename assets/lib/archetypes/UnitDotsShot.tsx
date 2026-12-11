import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import type { ArchetypeThemeTokens } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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

function resolveTone(
  tokens: ArchetypeThemeTokens,
  tone: UnitDotsTone,
): { main: string; soft: string; inkOnMain: string } {
  switch (tone) {
    case 'danger':
      return { main: tokens.danger, soft: tokens.dangerSoft, inkOnMain: tokens.textPrimary };
    case 'positive':
      return { main: tokens.positive, soft: tokens.positiveSoft, inkOnMain: tokens.textPrimary };
    case 'info':
      return { main: tokens.info, soft: tokens.infoSoft, inkOnMain: tokens.textPrimary };
    case 'accent':
    default:
      return { main: tokens.accent, soft: tokens.accentSoft, inkOnMain: tokens.accentInk };
  }
}

/** 纯确定性整数哈希 [0, 1)，零随机性 */
function hash01(index: number, salt: number): number {
  let x = Math.imul(index + 1, 374761393) ^ Math.imul(salt + 1, 668265263);
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  x = x ^ (x >>> 16);
  return (x >>> 0) / 4294967296;
}

/** 生成 0..n-1 的确定性乱序置换，使初始高亮散点均匀散布在矩阵各处 */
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
 * 受控叙事母版：单位点阵聚拢（UnitDotsShot）
 * 左栏 10×10 样本点阵由确定性散点平滑聚拢至左上区块；右栏展示大数字、分组图例胶囊与结论说明。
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
  const highlightStroke = `color-mix(in srgb, ${tonePalette.main} 76%, ${ink})`;

  const perm = buildScatterPermutation(safeTotal);

  // SVG 矩阵坐标系（留足边距，overflow: visible）
  const SVG_W = 580;
  const SVG_H = 540;
  const PAD_X = 36;
  const PAD_Y = 26;
  const stepX = cols > 1 ? (SVG_W - PAD_X * 2) / (cols - 1) : 0;
  const stepY = rows > 1 ? (SVG_H - PAD_Y * 2) / (rows - 1) : 0;
  const dotRadius = Math.max(11, Math.min(18, Math.min(stepX, stepY) * 0.36));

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

  const bigNumFontSize = bigNumber.length <= 4 ? 136 : bigNumber.length <= 7 ? 104 : 80;
  const bigNumColor = tone === 'accent' && isLightCard ? ink : tonePalette.main;

  return (
    <ArchetypeStage {...props} component="UnitDotsShot" contractProps={props}>
      <ShotFrame
        shotId={shotId}
        layout="split-2col"
        columns="1.06fr 0.94fr"
        top={168}
        bottom={180}
        padX={88}
        gap={34}
      >
        {/* 左栏：10×10 编辑部点阵白卡 */}
        <div
          style={{
            height: '100%',
            borderRadius: 26,
            background: tokens.surfaceBg,
            border: `2px solid ${tokens.surfaceBorder}`,
            boxShadow: tokens.shadowLg,
            padding: '28px 34px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxSizing: 'border-box',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingBottom: 12,
              borderBottom: `1.5px solid ${tokens.surfaceBorder}`,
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
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: 999,
                  background: tonePalette.main,
                  border: `1.5px solid ${highlightStroke}`,
                  flexShrink: 0,
                }}
              />
              <span>{`${cols} × ${rows} 单位矩阵`}</span>
            </div>
            <div
              style={{
                fontFamily: tokens.monoFamily,
                fontSize: 28,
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
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 0,
              paddingTop: 12,
            }}
          >
            <svg
              viewBox={`0 0 ${SVG_W} ${SVG_H}`}
              style={{
                width: '100%',
                height: '100%',
                maxHeight: 540,
                overflow: 'visible',
              }}
            >
              {/* 底层微弱网格基准点位 */}
              {Array.from({ length: safeTotal }, (_, slot) => {
                const [gx, gy] = slotCoord(slot);
                return (
                  <circle
                    key={`g-${slot}`}
                    cx={gx}
                    cy={gy}
                    r={3.2}
                    fill={tokens.chartGrid}
                  />
                );
              })}

              {/* 聚拢完成后的其余点先绘，高亮主角点后绘置顶 */}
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
                    <ellipse
                      cx={0}
                      cy={0}
                      rx={rx}
                      ry={ry}
                      fill={isHighlight ? tonePalette.main : restDotFill}
                      stroke={isHighlight ? highlightStroke : 'transparent'}
                      strokeWidth={isHighlight ? 2 : 0}
                    />
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* 右栏：大数字 + 分组图例胶囊 + 结论说明 */}
        <div
          style={{
            height: '100%',
            borderRadius: 26,
            background: tokens.surfaceBg,
            border: `2px solid ${tokens.surfaceBorder}`,
            boxShadow: tokens.shadowLg,
            padding: '42px 46px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 28,
            boxSizing: 'border-box',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 巨型核心数字 */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              transform: `scale(${(0.95 + 0.05 * settlePopP).toFixed(4)})`,
              transformOrigin: 'left center',
            }}
          >
            <div
              style={{
                width: 84,
                height: 8,
                borderRadius: 999,
                background: tonePalette.main,
              }}
            />
            <div
              style={{
                fontSize: bigNumFontSize,
                fontWeight: 900,
                lineHeight: 1.04,
                letterSpacing: '-0.03em',
                color: bigNumColor,
                fontFamily: tokens.latinFamily,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {bigNumber}
            </div>
          </div>

          {/* 高亮 vs 其余 图例胶囊 */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                padding: '16px 22px',
                borderRadius: 16,
                background: tonePalette.soft,
                border: `2px solid color-mix(in srgb, ${tonePalette.main} 48%, transparent)`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                <span
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 999,
                    background: tonePalette.main,
                    border: `2px solid ${highlightStroke}`,
                    flexShrink: 0,
                  }}
                />
                <span
                  style={{
                    fontSize: 32,
                    fontWeight: 800,
                    color: ink,
                    lineHeight: 1.25,
                  }}
                >
                  {highlightLabel}
                </span>
              </div>
              <span
                style={{
                  fontFamily: tokens.monoFamily,
                  fontSize: 30,
                  fontWeight: 900,
                  color: ink,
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
                gap: 16,
                padding: '16px 22px',
                borderRadius: 16,
                background: tokens.surfaceAltBg,
                border: `1.5px solid ${tokens.surfaceBorder}`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                <span
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 999,
                    background: restDotFill,
                    flexShrink: 0,
                  }}
                />
                <span
                  style={{
                    fontSize: 30,
                    fontWeight: 700,
                    color: muted,
                    lineHeight: 1.25,
                  }}
                >
                  {restLabel}
                </span>
              </div>
              <span
                style={{
                  fontFamily: tokens.monoFamily,
                  fontSize: 28,
                  fontWeight: 800,
                  color: muted,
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
              paddingTop: 18,
              borderTop: `1.5px solid ${tokens.surfaceBorder}`,
              fontSize: 34,
              fontWeight: 700,
              lineHeight: 1.4,
              color: ink,
            }}
          >
            {caption}
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

UnitDotsShot.displayName = 'UnitDotsShot';
