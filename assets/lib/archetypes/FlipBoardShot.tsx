import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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
 * 新受控叙事母版 4：机场出发牌翻牌屏表格（FlipBoardShot）
 * 复刻 motionlib/board.js，使用 CSS Grid 弹性列宽，彻底杜绝长文本压列穿帮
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

  return (
    <ArchetypeStage {...props} component="FlipBoardShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: 24,
            background: tokens.darkPanelBg,
            border: `1.5px solid ${tokens.darkPanelBorder}`,
            boxShadow: tokens.shadowLg,
            padding: '28px 38px',
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
            boxSizing: 'border-box',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 18).toFixed(2)}px)`,
            overflow: 'hidden',
          }}
        >
          {/* 翻牌屏顶栏 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexShrink: 0 }}>
            <div
              aria-hidden="true"
              style={{
                width: 46,
                height: 46,
                borderRadius: 12,
                background: tokens.accent,
                color: tokens.accentInk,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 26,
                fontWeight: 900,
                flexShrink: 0,
              }}
            >
              ✈
            </div>
            <div style={{ fontSize: 34, fontWeight: 900, color: tokens.darkPanelText, letterSpacing: '0.02em' }}>
              {boardTitle}
            </div>
          </div>

          {/* 列表头 */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1.35fr 0.95fr 1.25fr 0.85fr',
              gap: 18,
              paddingBottom: 10,
              borderBottom: `1px solid ${tokens.darkPanelBorder}`,
              flexShrink: 0,
            }}
          >
            {columnLabels.map((lbl, idx) => (
              <div key={`h-${idx}`} style={{ fontSize: 26, fontWeight: 700, color: tokens.darkPanelMuted }}>
                {lbl}
              </div>
            ))}
          </div>

          {/* 翻牌行 */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-evenly', gap: 12, minHeight: 0 }}>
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
              const statusBg =
                row.statusTone === 'positive'
                  ? tokens.positiveSoft
                  : row.statusTone === 'danger'
                    ? tokens.dangerSoft
                    : tokens.accentSoft;

              return (
                <div
                  key={`r-${rIdx}`}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1.35fr 0.95fr 1.25fr 0.85fr',
                    gap: 18,
                    alignItems: 'center',
                    opacity: interpolate(rp, [0, 0.25], [0, 1], CLAMP_OUT),
                  }}
                >
                  {/* 翻牌格：主体 */}
                  <div
                    style={{
                      background: `linear-gradient(180deg, ${tokens.darkPanelAltBg} 0%, ${tokens.darkPanelBg} 49%, ${tokens.canvasBg} 51%, ${tokens.darkPanelAltBg} 100%)`,
                      border: `1px solid ${tokens.darkPanelBorder}`,
                      borderRadius: 10,
                      padding: '14px 18px',
                      fontSize: 30,
                      fontWeight: 900,
                      letterSpacing: '0.06em',
                      color: tokens.darkPanelText,
                      fontFamily: tokens.monoFamily,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {entityStr}
                  </div>

                  {/* 领域 */}
                  <div
                    style={{
                      background: tokens.darkPanelAltBg,
                      border: `1px solid ${tokens.darkPanelBorder}`,
                      borderRadius: 10,
                      padding: '14px 16px',
                      fontSize: 28,
                      fontWeight: 700,
                      color: tokens.darkPanelMuted,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {row.category}
                  </div>

                  {/* 翻牌格：关键信号 */}
                  <div
                    style={{
                      background: `linear-gradient(180deg, ${tokens.darkPanelAltBg} 0%, ${tokens.darkPanelBg} 49%, ${tokens.canvasBg} 51%, ${tokens.darkPanelAltBg} 100%)`,
                      border: `1px solid ${tokens.darkPanelBorder}`,
                      borderRadius: 10,
                      padding: '14px 18px',
                      fontSize: 30,
                      fontWeight: 900,
                      letterSpacing: '0.04em',
                      color: tokens.accent,
                      fontFamily: tokens.monoFamily,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {signalStr}
                  </div>

                  {/* 状态胶囊 */}
                  <div
                    style={{
                      background: statusBg,
                      border: `1.5px solid ${statusColor}`,
                      borderRadius: 10,
                      padding: '14px 16px',
                      fontSize: 26,
                      fontWeight: 800,
                      color: statusColor,
                      textAlign: 'center',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {row.status}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

FlipBoardShot.displayName = 'FlipBoardShot';
