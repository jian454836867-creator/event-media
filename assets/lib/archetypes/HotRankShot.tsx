import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface HotRankRowSpec {
  readonly rank: number;
  readonly title: string;
  readonly value: number;
}

export interface HotRankShotProps extends BaseArchetypeProps {
  /** 热度数值单位（如 "万热度" / "亿元"） */
  readonly unit: string;
  /** 榜单条目（建议 4-5 条） */
  readonly rows: readonly HotRankRowSpec[];
  /** 被选中聚焦的行索引（0-based） */
  readonly focusIndex: number;
  /** 选中聚焦触发帧（默认 32） */
  readonly focusFrame?: number;
  /** 卡片底部来源脚注 */
  readonly footnote?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 新受控叙事母版 8：热榜/议题清单选中聚焦（HotRankShot）
 * 复刻 motionlib/zhangfei_apec.js zfhot：条目逐行滑入 → 选中一行高亮聚焦、其余压暗、数值滚升
 */
export const HotRankShot: React.FC<HotRankShotProps> = (props) => {
  const { shotId, theme, unit, rows, focusIndex, focusFrame = 32, footnote } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const focusP = interpolate(frame, [focusFrame, focusFrame + 16], [0, 1], CLAMP_OUT);

  const isPaperCard = tokens.preferLightSurface;
  const cardBg = isPaperCard ? tokens.paperBg : tokens.surfaceBg;
  const ink = isPaperCard ? tokens.paperInk : tokens.textPrimary;
  const muted = isPaperCard ? tokens.paperInkMuted : tokens.textMuted;

  return (
    <ArchetypeStage {...props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={96}>
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: 24,
            background: cardBg,
            border: `1.5px solid ${tokens.surfaceBorder}`,
            boxShadow: '0 24px 64px rgba(0,0,0,0.44)',
            padding: '28px 40px 24px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 14,
            boxSizing: 'border-box',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 18).toFixed(2)}px)`,
            overflow: 'hidden',
          }}
        >
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-evenly', gap: 14, minHeight: 0 }}>
            {rows.map((row, idx) => {
              const rowStart = 6 + idx * 5;
              const rp = interpolate(frame, [rowStart, rowStart + 12], [0, 1], CLAMP_OUT);
              const isFocused = idx === focusIndex;
              const dimFactor = isFocused ? 1 : interpolate(focusP, [0, 1], [1, 0.36]);
              const shownVal = isFocused
                ? Math.round(interpolate(focusP, [0, 1], [row.value * 0.45, row.value], CLAMP_OUT))
                : row.value;

              return (
                <div
                  key={`hot-${idx}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 24,
                    padding: '18px 26px',
                    borderRadius: 16,
                    background:
                      isFocused && focusP > 0.1
                        ? tokens.accentSoft
                        : isPaperCard
                          ? 'rgba(15,23,42,0.03)'
                          : 'rgba(255,255,255,0.04)',
                    border:
                      isFocused && focusP > 0.1
                        ? `2.5px solid ${tokens.accent}`
                        : `1.5px solid ${isPaperCard ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.08)'}`,
                    opacity: rp * dimFactor,
                    transform: `translateX(${((1 - rp) * -22).toFixed(2)}px)`,
                    overflow: 'hidden',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 22, minWidth: 0 }}>
                    <div
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 12,
                        background: isFocused ? tokens.accent : isPaperCard ? '#E2E8F0' : 'rgba(255,255,255,0.10)',
                        color: isFocused ? tokens.accentInk : ink,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 28,
                        fontWeight: 900,
                        fontFamily: tokens.monoFamily,
                        flexShrink: 0,
                      }}
                    >
                      {String(row.rank).padStart(2, '0')}
                    </div>
                    <div
                      style={{
                        fontSize: 34,
                        fontWeight: isFocused ? 900 : 700,
                        color: ink,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {row.title}
                    </div>
                  </div>
                  <div
                    style={{
                      fontSize: isFocused ? 38 : 30,
                      fontWeight: 900,
                      color: isFocused ? tokens.accent : muted,
                      fontFamily: tokens.monoFamily,
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    {`${shownVal.toLocaleString('en-US')} ${unit}`}
                  </div>
                </div>
              );
            })}
          </div>

          {footnote && (
            <div
              style={{
                fontSize: 26,
                fontWeight: 600,
                color: muted,
                fontFamily: tokens.monoFamily,
                textAlign: 'right',
                flexShrink: 0,
              }}
            >
              {footnote}
            </div>
          )}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

HotRankShot.displayName = 'HotRankShot';
