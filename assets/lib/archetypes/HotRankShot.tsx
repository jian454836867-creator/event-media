import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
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

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

/**
 * 受控叙事母版 8：热榜/议题清单选中聚焦（HotRankShot · Optical Bento 3.0）
 * 选中聚焦行独立立为 TitaniumVault 黑钛焦点暗舱（配满量程发光热力轨），其余条目为 PaperChamber 对照舱
 */
export const HotRankShot: React.FC<HotRankShotProps> = (props) => {
  const { shotId, theme, unit, rows, focusIndex, focusFrame = 32, footnote } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const focusP = interpolate(frame, [focusFrame, focusFrame + 16], [0, 1], CLAMP_OUT);

  const isPaperCard = tokens.preferLightSurface;
  const ink = isPaperCard ? tokens.paperInk : tokens.textPrimary;
  const muted = isPaperCard ? tokens.paperInkMuted : tokens.textMuted;

  const maxVal = Math.max(1, ...rows.map((r) => Math.max(0, r.value)));
  const dense = rows.length >= 5;
  const rowPad = dense ? '10px 22px' : '14px 26px';

  return (
    <ArchetypeStage {...props} component="HotRankShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={84}>
        <BentoChassis
          tokens={tokens}
          padding={10}
          gap={9}
          style={{
            width: '88%',
            maxWidth: 1380,
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          <div
            style={{
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: dense ? 8 : 10,
            }}
          >
            {rows.map((row, idx) => {
              const rowStart = 6 + idx * 5;
              const rp = interpolate(frame, [rowStart, rowStart + 12], [0, 1], CLAMP_OUT);
              const isFocused = idx === focusIndex;
              const dimFactor = isFocused ? 1 : interpolate(focusP, [0, 1], [1, 0.44]);
              const shownVal = isFocused
                ? Math.round(interpolate(focusP, [0, 1], [row.value * 0.45, row.value], CLAMP_OUT))
                : row.value;
              const barRatio = Math.max(0.06, Math.min(1, Math.max(0, shownVal) / maxVal)) * rp;

              const titleSize = row.title.length > 22 ? 26 : dense ? 29 : 32;
              const valStr = `${shownVal.toLocaleString('en-US')} ${unit}`;
              const valSize = valStr.length > 16 ? 26 : isFocused ? 34 : 29;

              if (isFocused) {
                return (
                  <TitaniumVault
                    key={`hot-${idx}`}
                    tokens={tokens}
                    topBeamColor={tokens.accent}
                    topBeamGlow={tokens.accentGlow}
                    glowColor={tokens.accentSoft}
                    borderColor={focusP > 0.1 ? colorMix(tokens.accent, 54) : undefined}
                    borderRadius={18}
                    style={{
                      padding: rowPad,
                      justifyContent: 'center',
                      opacity: rp,
                      transform: `translateX(${((1 - rp) * -20).toFixed(2)}px)`,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 20,
                        minWidth: 0,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 18, flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            width: dense ? 44 : 50,
                            height: dense ? 44 : 50,
                            borderRadius: 12,
                            background: tokens.accent,
                            color: tokens.accentInk,
                            boxShadow: `0 0 18px ${tokens.accentGlow}`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 26,
                            fontWeight: 900,
                            fontFamily: tokens.monoFamily,
                            flexShrink: 0,
                          }}
                        >
                          {String(row.rank).padStart(2, '0')}
                        </div>

                        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 7 }}>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 10,
                              minWidth: 0,
                            }}
                          >
                            <VectorIcon name="bolt" color={tokens.accent} size={22} />
                            <div
                              style={{
                                fontSize: titleSize,
                                fontWeight: 900,
                                color: tokens.darkPanelText,
                                lineHeight: 1.2,
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                minWidth: 0,
                              }}
                            >
                              {row.title}
                            </div>
                          </div>

                          {/* 满量程黑钛内凹热力条 */}
                          <div
                            aria-hidden="true"
                            style={{
                              width: '100%',
                              height: 8,
                              borderRadius: 999,
                              background: tokens.vaultWellBg,
                              border: `1px solid ${tokens.vaultWellBorder}`,
                              overflow: 'hidden',
                            }}
                          >
                            <div
                              style={{
                                width: `${(barRatio * 100).toFixed(1)}%`,
                                height: '100%',
                                borderRadius: 999,
                                background: `linear-gradient(90deg, ${tokens.info} 0%, ${tokens.accent} 100%)`,
                                boxShadow: `0 0 14px ${tokens.accentGlow}`,
                              }}
                            />
                          </div>
                        </div>
                      </div>

                      <div
                        style={{
                          padding: '6px 16px',
                          borderRadius: 12,
                          background: tokens.vaultWellBg,
                          border: `1px solid ${colorMix(tokens.accent, 40)}`,
                          fontSize: valSize,
                          fontWeight: 900,
                          color: tokens.accent,
                          fontFamily: tokens.monoFamily,
                          fontVariantNumeric: 'tabular-nums',
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}
                      >
                        {valStr}
                      </div>
                    </div>
                  </TitaniumVault>
                );
              }

              return (
                <PaperChamber
                  key={`hot-${idx}`}
                  tokens={tokens}
                  borderRadius={18}
                  style={{
                    padding: rowPad,
                    justifyContent: 'center',
                    opacity: rp * dimFactor,
                    transform: `translateX(${((1 - rp) * -20).toFixed(2)}px)`,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 20,
                      minWidth: 0,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 18, flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          width: dense ? 42 : 46,
                          height: dense ? 42 : 46,
                          borderRadius: 12,
                          background: tokens.recessedWellBg,
                          boxShadow: tokens.recessedWellShadow,
                          color: ink,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 26,
                          fontWeight: 800,
                          fontFamily: tokens.monoFamily,
                          flexShrink: 0,
                        }}
                      >
                        {String(row.rank).padStart(2, '0')}
                      </div>

                      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div
                          style={{
                            fontSize: titleSize,
                            fontWeight: 700,
                            color: ink,
                            lineHeight: 1.2,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            minWidth: 0,
                          }}
                        >
                          {row.title}
                        </div>

                        {/* 满量程内凹底轨 */}
                        <div
                          aria-hidden="true"
                          style={{
                            width: '100%',
                            height: 7,
                            borderRadius: 999,
                            background: tokens.recessedWellBg,
                            boxShadow: tokens.recessedWellShadow,
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              width: `${(barRatio * 100).toFixed(1)}%`,
                              height: '100%',
                              borderRadius: 999,
                              background: colorMix(ink, 28),
                            }}
                          />
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        fontSize: valSize,
                        fontWeight: 800,
                        color: muted,
                        fontFamily: tokens.monoFamily,
                        fontVariantNumeric: 'tabular-nums',
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                      }}
                    >
                      {valStr}
                    </div>
                  </div>
                </PaperChamber>
              );
            })}
          </div>

          {footnote && (
            <div
              style={{
                padding: '4px 16px 2px',
                fontSize: 26,
                fontWeight: 600,
                color: tokens.textSecondary,
                fontFamily: tokens.monoFamily,
                textAlign: 'right',
                flexShrink: 0,
                minWidth: 0,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {footnote}
            </div>
          )}
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

HotRankShot.displayName = 'HotRankShot';
