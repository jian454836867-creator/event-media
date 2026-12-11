import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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

/**
 * 新受控叙事母版 3：多年代/多主体矩阵对照表（MatrixGridShot）
 * 复刻 motionlib/zhangfei2.js zfgrid，逐行填入 + 目标列金色强调
 */
export const MatrixGridShot: React.FC<MatrixGridShotProps> = (props) => {
  const { shotId, theme, columns, rows } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const isPaperCard = tokens.preferLightSurface;
  const cardBg = isPaperCard ? tokens.paperBg : tokens.surfaceBg;
  const ink = isPaperCard ? tokens.paperInk : tokens.textPrimary;
  const muted = isPaperCard ? tokens.paperInkMuted : tokens.textMuted;
  const lineCol = isPaperCard ? 'rgba(15, 23, 42, 0.10)' : 'rgba(255, 255, 255, 0.10)';

  const gridTemplate = `240px repeat(${Math.max(1, columns.length)}, minmax(0, 1fr))`;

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
            padding: '26px 36px',
            display: 'flex',
            flexDirection: 'column',
            boxSizing: 'border-box',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 18).toFixed(2)}px)`,
            overflow: 'hidden',
          }}
        >
          {/* 表头 */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: gridTemplate,
              gap: 16,
              paddingBottom: 18,
              borderBottom: `2px solid ${lineCol}`,
              alignItems: 'center',
              flexShrink: 0,
            }}
          >
            <div style={{ fontSize: 28, fontWeight: 700, color: muted }}>维度</div>
            {columns.map((col, cIdx) => (
              <div
                key={`col-${cIdx}`}
                style={{
                  textAlign: 'center',
                  padding: '12px 14px',
                  borderRadius: 14,
                  background: col.highlighted ? tokens.accentSoft : 'transparent',
                  border: col.highlighted ? `1.5px solid ${tokens.accent}` : '1.5px solid transparent',
                }}
              >
                <div
                  style={{
                    fontSize: 40,
                    fontWeight: 900,
                    color: col.highlighted ? tokens.accent : ink,
                    lineHeight: 1.15,
                  }}
                >
                  {col.heading}
                </div>
                {col.subheading && (
                  <div style={{ fontSize: 26, fontWeight: 600, color: muted, marginTop: 4 }}>
                    {col.subheading}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* 逐行数据 */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-evenly', minHeight: 0 }}>
            {rows.map((row, rIdx) => {
              const rp = interpolate(frame, [row.revealFrame, row.revealFrame + 14], [0, 1], CLAMP_OUT);
              return (
                <div
                  key={`row-${rIdx}`}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: gridTemplate,
                    gap: 16,
                    alignItems: 'center',
                    padding: '14px 0',
                    borderBottom: rIdx < rows.length - 1 ? `1px solid ${lineCol}` : 'none',
                    opacity: rp,
                    transform: `translateY(${((1 - rp) * 14).toFixed(2)}px)`,
                  }}
                >
                  <div
                    style={{
                      fontSize: 30,
                      fontWeight: 800,
                      color: ink,
                      paddingLeft: 12,
                      borderLeft: `4px solid ${tokens.accent}`,
                    }}
                  >
                    {row.label}
                  </div>
                  {columns.map((col, cIdx) => {
                    const val = row.cells[cIdx] ?? '—';
                    return (
                      <div
                        key={`cell-${rIdx}-${cIdx}`}
                        style={{
                          textAlign: 'center',
                          padding: '12px 16px',
                          borderRadius: 12,
                          background: col.highlighted ? tokens.accentSoft : 'transparent',
                          fontSize: 30,
                          fontWeight: col.highlighted ? 800 : 600,
                          color: col.highlighted ? (isPaperCard ? tokens.paperInk : tokens.accent) : ink,
                          borderBottom: col.highlighted ? `3px solid ${tokens.accent}` : '3px solid transparent',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {val}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

MatrixGridShot.displayName = 'MatrixGridShot';
