import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault } from './bento';
import type { BaseArchetypeProps } from './types';

export interface MatrixColumnSpec {
  readonly heading: string;
  readonly subheading?: string;
  /** 是否高亮该列（通常为当前/最终列） */
  readonly highlighted?: boolean;
}

export interface MatrixRowSpec {
  readonly label: string;
  readonly cells: readonly string[];
  readonly revealFrame: number;
}

export interface MatrixGridShotProps extends BaseArchetypeProps {
  /** 表格列定义（建议 2-4 列） */
  readonly columns: readonly MatrixColumnSpec[];
  /** 表格行定义（建议 3-4 行） */
  readonly rows: readonly MatrixRowSpec[];
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

/**
 * 受控叙事母版 3：多年代/多主体矩阵对照表（MatrixGridShot · Optical Bento 3.0）
 * 共享行轨道分舱网格：对照列与维度列落在 PaperChamber，高亮焦点列独立立起为 TitaniumVault 黑钛金库舱
 */
export const MatrixGridShot: React.FC<MatrixGridShotProps> = (props) => {
  const { shotId, theme, columns, rows } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const isPaperCard = tokens.preferLightSurface;
  const ink = isPaperCard ? tokens.paperInk : tokens.textPrimary;
  const muted = isPaperCard ? tokens.paperInkMuted : tokens.textMuted;

  const colCount = Math.max(1, columns.length);
  const rowCount = Math.max(1, rows.length);
  const gridTemplateCols = `minmax(200px, 0.85fr) repeat(${colCount}, minmax(0, 1fr))`;
  const gridTemplateRows = `auto repeat(${rowCount}, auto)`;

  const veryDense = rowCount >= 5;
  const denseRows = rowCount >= 4;
  const cellPad = veryDense ? '7px 14px' : denseRows ? '10px 18px' : '14px 20px';
  const headPad = veryDense ? '14px 18px 12px' : '20px 20px 16px';

  return (
    <ArchetypeStage {...props} component="MatrixGridShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          padding={10}
          gap={0}
          style={{
            width: '90%',
            maxWidth: 1460,
            height: 'auto',
            maxHeight: '100%',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          <div
            style={{
              width: '100%',
              display: 'grid',
              gridTemplateColumns: gridTemplateCols,
              gridTemplateRows: gridTemplateRows,
              columnGap: 12,
              rowGap: 0,
              minWidth: 0,
              minHeight: 0,
            }}
          >
            {/* 第 0 列背景舱：维度索引纸舱 */}
            <PaperChamber
              tokens={tokens}
              dots
              style={{
                gridColumn: 1,
                gridRow: `1 / span ${rowCount + 1}`,
                zIndex: 0,
              }}
            >
              <div />
            </PaperChamber>

            {/* 各数据列背景舱：高亮列用 TitaniumVault，对照列用 PaperChamber */}
            {columns.map((col, cIdx) =>
              col.highlighted ? (
                <TitaniumVault
                  key={`bg-col-${cIdx}`}
                  tokens={tokens}
                  topBeamColor={tokens.accent}
                  topBeamGlow={tokens.accentGlow}
                  glowColor={tokens.accentSoft}
                  borderColor={colorMix(tokens.accent, 46)}
                  style={{
                    gridColumn: cIdx + 2,
                    gridRow: `1 / span ${rowCount + 1}`,
                    zIndex: 0,
                  }}
                >
                  <div />
                </TitaniumVault>
              ) : (
                <PaperChamber
                  key={`bg-col-${cIdx}`}
                  tokens={tokens}
                  style={{
                    gridColumn: cIdx + 2,
                    gridRow: `1 / span ${rowCount + 1}`,
                    zIndex: 0,
                  }}
                >
                  <div />
                </PaperChamber>
              ),
            )}

            {/* 表头行：第 0 列维度标题 */}
            <div
              style={{
                gridColumn: 1,
                gridRow: 1,
                zIndex: 2,
                padding: headPad,
                borderBottom: `1px solid ${tokens.surfaceBorder}`,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                minWidth: 0,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 999,
                  background: tokens.accent,
                  flexShrink: 0,
                }}
              />
              <span style={{ fontSize: 28, fontWeight: 800, color: muted }}>维度</span>
            </div>

            {/* 表头行：各列主副标题 */}
            {columns.map((col, cIdx) => {
              const headingSize = col.heading.length > 10 ? 28 : col.heading.length > 6 ? 32 : 36;
              return (
                <div
                  key={`head-${cIdx}`}
                  style={{
                    gridColumn: cIdx + 2,
                    gridRow: 1,
                    zIndex: 2,
                    padding: headPad,
                    borderBottom: `1px solid ${col.highlighted ? tokens.vaultBorder : tokens.surfaceBorder}`,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    gap: 4,
                    minWidth: 0,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 10,
                      maxWidth: '100%',
                    }}
                  >
                    {col.highlighted && (
                      <span
                        aria-hidden="true"
                        style={{
                          width: 9,
                          height: 9,
                          borderRadius: 999,
                          background: tokens.accent,
                          boxShadow: `0 0 12px ${tokens.accentGlow}`,
                          flexShrink: 0,
                        }}
                      />
                    )}
                    <span
                      style={{
                        fontSize: headingSize,
                        fontWeight: 900,
                        color: col.highlighted ? tokens.accent : ink,
                        lineHeight: 1.2,
                        minWidth: 0,
                      }}
                    >
                      {col.heading}
                    </span>
                  </div>
                  {col.subheading && (
                    <div
                      style={{
                        fontSize: 26,
                        fontWeight: 600,
                        color: col.highlighted ? tokens.darkPanelMuted : muted,
                        lineHeight: 1.2,
                        maxWidth: '100%',
                      }}
                    >
                      {col.subheading}
                    </div>
                  )}
                </div>
              );
            })}

            {/* 数据行单元格 */}
            {rows.map((row, rIdx) => {
              const rp = interpolate(frame, [row.revealFrame, row.revealFrame + 14], [0, 1], CLAMP_OUT);
              const isLast = rIdx === rows.length - 1;
              const labelSize = row.label.length > 10 ? 26 : 29;
              return (
                <React.Fragment key={`row-${rIdx}`}>
                  {/* 左侧维度名 */}
                  <div
                    style={{
                      gridColumn: 1,
                      gridRow: rIdx + 2,
                      zIndex: 2,
                      padding: cellPad,
                      borderBottom: isLast ? 'none' : `1px solid ${tokens.surfaceBorder}`,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      minWidth: 0,
                      minHeight: 0,
                      opacity: rp,
                      transform: `translateY(${((1 - rp) * 12).toFixed(2)}px)`,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: 4,
                        height: 28,
                        borderRadius: 2,
                        background: tokens.accent,
                        flexShrink: 0,
                      }}
                    />
                    <span
                      style={{
                        fontSize: labelSize,
                        fontWeight: 800,
                        color: ink,
                        lineHeight: 1.25,
                        minWidth: 0,
                      }}
                    >
                      {row.label}
                    </span>
                  </div>

                  {/* 各列单元格 */}
                  {columns.map((col, cIdx) => {
                    const val = row.cells[cIdx] ?? '—';
                    const cellFont = val.length > 14 ? 26 : 29;
                    return (
                      <div
                        key={`cell-${rIdx}-${cIdx}`}
                        style={{
                          gridColumn: cIdx + 2,
                          gridRow: rIdx + 2,
                          zIndex: 2,
                          padding: cellPad,
                          borderBottom: isLast
                            ? 'none'
                            : `1px solid ${col.highlighted ? tokens.vaultWellBorder : tokens.surfaceBorder}`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minWidth: 0,
                          minHeight: 0,
                          opacity: rp,
                          transform: `translateY(${((1 - rp) * 12).toFixed(2)}px)`,
                        }}
                      >
                        <div
                          style={{
                            width: '100%',
                            padding: veryDense ? '8px 12px' : denseRows ? '10px 14px' : '12px 16px',
                            borderRadius: 12,
                            background: col.highlighted ? tokens.vaultWellBg : tokens.recessedWellBg,
                            border: col.highlighted
                              ? `1px solid ${colorMix(tokens.accent, 36)}`
                              : '1px solid transparent',
                            boxShadow: col.highlighted ? 'none' : tokens.recessedWellShadow,
                            textAlign: 'center',
                            fontSize: cellFont,
                            fontWeight: col.highlighted ? 800 : 600,
                            color: col.highlighted ? tokens.darkPanelText : ink,
                            lineHeight: 1.25,
                            minWidth: 0,
                          }}
                        >
                          {val}
                        </div>
                      </div>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </div>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

MatrixGridShot.displayName = 'MatrixGridShot';
