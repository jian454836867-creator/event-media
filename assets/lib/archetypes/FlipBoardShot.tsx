import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface FlipBoardRowSpec {
  readonly entity: string;
  readonly category: string;
  readonly signal: string;
  readonly status: string;
  readonly statusTone?: 'accent' | 'positive' | 'danger';
  readonly revealFrame: number;
}

export interface FlipBoardShotProps extends BaseArchetypeProps {
  /** 面板顶部标题（如 "重点观察清单"） */
  readonly boardTitle: string;
  /** 四列表头文案 */
  readonly columnLabels?: readonly [string, string, string, string];
  /** 数据行（建议 3-4 行） */
  readonly rows: readonly FlipBoardRowSpec[];
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const SCRAMBLE_POOL = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

function renderFlapText(target: string, progress: number, seed: number): string {
  if (progress >= 0.96) return target;
  const chars = [...target];
  return chars
    .map((ch, idx) => {
      if (ch === ' ') return ' ';
      const charDone = (idx + 1) / Math.max(1, chars.length);
      if (progress >= charDone) return ch;
      if (/[\u4e00-\u9fa5]/.test(ch)) {
        return progress > charDone * 0.5 ? ch : '·';
      }
      const code = Math.abs(Math.floor(progress * 28) + idx * 7 + seed * 13) % SCRAMBLE_POOL.length;
      return SCRAMBLE_POOL[code];
    })
    .join('');
}

/**
 * 受控叙事母版 4：机械翻牌遥测屏表格（FlipBoardShot · Optical Bento 3.0）
 * 顶部光学白纸台头舱 × 主体阳极黑钛翻牌暗舱，矢量几何指示图标替代 Emoji
 */
export const FlipBoardShot: React.FC<FlipBoardShotProps> = (props) => {
  const {
    shotId,
    theme,
    boardTitle,
    columnLabels = ['主体', '领域', '关键信号', '状态'],
    rows,
  } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const isLight = tokens.preferLightSurface;
  const headerInk = isLight ? tokens.paperInk : tokens.textPrimary;

  const veryDense = rows.length >= 5;
  const dense = rows.length >= 4;
  const cellPad = veryDense ? '8px 12px' : dense ? '11px 16px' : '14px 18px';
  const gridCols = 'minmax(0, 1.32fr) minmax(0, 0.92fr) minmax(0, 1.28fr) minmax(0, 0.88fr)';

  return (
    <ArchetypeStage {...props} component="FlipBoardShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          padding={10}
          gap={10}
          style={{
            width: '92%',
            maxWidth: 1520,
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 顶栏光学纸舱：面板主标题与几何状态灯组 */}
          <PaperChamber
            tokens={tokens}
            style={{
              flexShrink: 0,
              padding: '14px 26px',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 20,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
              <div
                aria-hidden="true"
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 12,
                  background: tokens.accent,
                  color: tokens.accentInk,
                  boxShadow: `0 0 16px ${tokens.accentGlow}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <VectorIcon name="target" color={tokens.accentInk} size={23} />
              </div>
              <div
                style={{
                  fontSize: 32,
                  fontWeight: 900,
                  color: headerInk,
                  letterSpacing: '0.01em',
                  lineHeight: 1.2,
                  minWidth: 0,
                }}
              >
                {boardTitle}
              </div>
            </div>

            <div aria-hidden="true" style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              <span style={{ width: 10, height: 10, borderRadius: 999, background: tokens.positive }} />
              <span style={{ width: 10, height: 10, borderRadius: 999, background: tokens.accent }} />
              <span style={{ width: 10, height: 10, borderRadius: 999, background: tokens.danger }} />
            </div>
          </PaperChamber>

          {/* 主体阳极黑钛翻牌暗舱 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            style={{
              padding: veryDense ? '14px 24px' : '18px 26px',
              gap: veryDense ? 10 : 12,
            }}
          >
            {/* 四列表头 */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: gridCols,
                gap: 16,
                padding: '0 8px 10px',
                borderBottom: `1px solid ${tokens.vaultBorder}`,
                flexShrink: 0,
              }}
            >
              {columnLabels.map((lbl, idx) => (
                <div
                  key={`h-${idx}`}
                  style={{
                    fontSize: 26,
                    fontWeight: 800,
                    color: tokens.darkPanelMuted,
                    textAlign: idx === 3 ? 'center' : 'left',
                    minWidth: 0,
                  }}
                >
                  {lbl}
                </div>
              ))}
            </div>

            {/* 机械翻牌行 */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: veryDense ? 8 : 10,
                minHeight: 0,
              }}
            >
              {rows.map((row, rIdx) => {
                const rp = interpolate(frame, [row.revealFrame, row.revealFrame + 18], [0, 1], CLAMP_OUT);
                const entityStr = renderFlapText(row.entity, rp, rIdx + 1);
                const signalStr = renderFlapText(row.signal, rp, rIdx + 11);
                const statusColor =
                  row.statusTone === 'positive'
                    ? tokens.positive
                    : row.statusTone === 'danger'
                      ? tokens.danger
                      : tokens.accent;
                const statusGlow =
                  row.statusTone === 'positive'
                    ? tokens.positiveGlow
                    : row.statusTone === 'danger'
                      ? tokens.dangerGlow
                      : tokens.accentGlow;
                const statusBg =
                  row.statusTone === 'positive'
                    ? tokens.positiveSoft
                    : row.statusTone === 'danger'
                      ? tokens.dangerSoft
                      : tokens.accentSoft;

                const flapBg = `linear-gradient(180deg, ${tokens.darkPanelAltBg} 0%, ${tokens.darkPanelBg} 49%, ${tokens.canvasBg} 51%, ${tokens.darkPanelAltBg} 100%)`;

                return (
                  <div
                    key={`r-${rIdx}`}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: gridCols,
                      gap: veryDense ? 12 : 16,
                      alignItems: 'stretch',
                      padding: veryDense ? '6px' : '8px',
                      borderRadius: 14,
                      background: tokens.vaultWellBg,
                      border: `1px solid ${tokens.vaultWellBorder}`,
                      opacity: interpolate(rp, [0, 0.25], [0, 1], CLAMP_OUT),
                      minWidth: 0,
                    }}
                  >
                    {/* 翻牌格：主体 */}
                    <div
                      style={{
                        background: flapBg,
                        border: `1px solid ${tokens.vaultBorder}`,
                        borderRadius: 10,
                        padding: cellPad,
                        fontSize: row.entity.length > 13 ? 26 : 29,
                        fontWeight: 900,
                        lineHeight: 1.22,
                        letterSpacing: '0.02em',
                        color: tokens.darkPanelText,
                        fontFamily: tokens.monoFamily,
                        display: 'flex',
                        alignItems: 'center',
                        overflowWrap: 'anywhere',
                        minWidth: 0,
                      }}
                    >
                      {entityStr}
                    </div>

                    {/* 领域 */}
                    <div
                      style={{
                        background: tokens.darkPanelBg,
                        border: `1px solid ${tokens.vaultWellBorder}`,
                        borderRadius: 10,
                        padding: cellPad,
                        fontSize: row.category.length > 11 ? 26 : 27,
                        fontWeight: 700,
                        lineHeight: 1.22,
                        color: tokens.darkPanelMuted,
                        display: 'flex',
                        alignItems: 'center',
                        overflowWrap: 'anywhere',
                        minWidth: 0,
                      }}
                    >
                      {row.category}
                    </div>

                    {/* 翻牌格：关键信号 */}
                    <div
                      style={{
                        background: flapBg,
                        border: `1px solid ${tokens.vaultBorder}`,
                        borderRadius: 10,
                        padding: cellPad,
                        fontSize: row.signal.length > 12 ? 26 : 29,
                        fontWeight: 900,
                        lineHeight: 1.22,
                        letterSpacing: '0.01em',
                        color: tokens.accent,
                        fontFamily: tokens.monoFamily,
                        display: 'flex',
                        alignItems: 'center',
                        overflowWrap: 'anywhere',
                        minWidth: 0,
                      }}
                    >
                      {signalStr}
                    </div>

                    {/* 状态光学胶囊 */}
                    <div
                      style={{
                        background: statusBg,
                        border: `1px solid ${colorMix(statusColor, 55)}`,
                        borderRadius: 10,
                        padding: cellPad,
                        fontSize: 26,
                        fontWeight: 800,
                        lineHeight: 1.22,
                        color: statusColor,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        minWidth: 0,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 999,
                          background: statusColor,
                          boxShadow: `0 0 10px ${statusGlow}`,
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          overflowWrap: 'anywhere',
                          textAlign: 'center',
                          minWidth: 0,
                        }}
                      >
                        {row.status}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </TitaniumVault>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

FlipBoardShot.displayName = 'FlipBoardShot';
