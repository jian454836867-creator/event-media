import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface ScrollLockRowSpec {
  /** 行号/版本/代码标签（如 "v4.2"、"2025.03"、"NO.041"） */
  readonly code: string;
  /** 条目主文案 */
  readonly text: string;
  /** 可选右侧元信息（如日期/来源/数值） */
  readonly meta?: string;
}

export interface ScrollLockShotProps extends BaseArchetypeProps {
  /** 台账/变更日志窗口标题（如 "公开变更日志 · 关键记录"） */
  readonly listTitle: string;
  /** 台账行列表（建议 5–8 行） */
  readonly rows: readonly ScrollLockRowSpec[];
  /** 最终居中刹停锁定的行索引（0-based） */
  readonly targetIndex: number;
  /** 锁定后展示在目标行右侧的强调标签文案（如 "关键转折"、"异常条目"） */
  readonly badgeText: string;
  /** 刹停锁定触发帧（默认 Math.min(Math.round(duration * 0.40), duration - 105)） */
  readonly brakeFrame?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const VISIBLE_OFFSETS = [-2, -1, 0, 1, 2] as const;

/**
 * 受控叙事母版：Optical Bento 3.0 台账高速滚屏刹停锁定（ScrollLockShot）
 * 非焦点台账行在 PaperChamber 中柔和退景，刹停目标行以 TitaniumVault 立体拔高锁定。
 */
export const ScrollLockShot: React.FC<ScrollLockShotProps> = (props) => {
  const {
    shotId,
    duration,
    theme,
    listTitle,
    rows,
    targetIndex,
    badgeText,
  } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const rowCount = Math.max(1, rows.length);
  const safeTarget = Math.max(0, Math.min(rowCount - 1, targetIndex));

  const defaultBrakeFrame = Math.max(
    20,
    Math.min(Math.round(duration * 0.40), duration - 105),
  );
  const brakeFrame = props.brakeFrame ?? defaultBrakeFrame;

  const cardP = interpolate(frame, [0, 10], [0, 1], CLAMP_OUT);

  const u = Math.max(0, Math.min(1, frame / Math.max(1, brakeFrame)));
  const decayK = 5.2;
  const expNorm = 1 - Math.exp(-decayK);
  const scrollProgress = u >= 1 ? 1 : (1 - Math.exp(-decayK * u)) / expNorm;
  const velocity = u >= 1 ? 0 : (decayK * Math.exp(-decayK * u)) / expNorm;

  const totalTravelRows = Math.max(rowCount * 2, 12);
  const currentVirtual = safeTarget - totalTravelRows + scrollProgress * totalTravelRows;
  const centerIndex = Math.round(currentVirtual);
  const fracOffset = currentVirtual - centerIndex;

  const blurPx = u >= 1 ? 0 : Math.min(3.0, velocity * 0.55);
  const isBraked = frame >= brakeFrame;
  const badgeP = interpolate(frame, [brakeFrame + 2, brakeFrame + 12], [0, 1], CLAMP_OUT);

  const brakeAge = Math.max(0, frame - brakeFrame);
  const tickSettlePx =
    brakeAge > 0 && brakeAge < 12
      ? (1 - brakeAge / 12) * 10
      : isBraked
        ? 0
        : 12;

  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  return (
    <ArchetypeStage {...props} component="ScrollLockShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={80}>
        <BentoChassis
          tokens={tokens}
          style={{
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 14).toFixed(2)}px)`,
          }}
        >
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* 台账页眉栏 */}
            <div
              style={{
                minHeight: 60,
                padding: '10px 28px',
                background: tokens.recessedWellBg,
                borderBottom: `1px solid ${tokens.surfaceBorder}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 20,
                flexShrink: 0,
                boxSizing: 'border-box',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <VectorIcon name="layers" color={tokens.info} size={25} />
                <span
                  style={{
                    fontSize: 28,
                    fontWeight: 900,
                    lineHeight: 1.25,
                    color: paperInk,
                    minWidth: 0,
                    wordBreak: 'break-word',
                  }}
                >
                  {listTitle}
                </span>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  flexShrink: 0,
                }}
              >
                <span
                  style={{
                    fontSize: 26,
                    fontWeight: 700,
                    color: paperMuted,
                    fontFamily: tokens.monoFamily,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {`${String(((centerIndex % rowCount) + rowCount) % rowCount + 1).padStart(2, '0')} / ${String(rowCount).padStart(2, '0')}`}
                </span>
                <BentoPill
                  tokens={tokens}
                  text={isBraked ? 'LOCKED' : 'SCROLL'}
                  bg={isBraked ? tokens.accent : tokens.surfaceBg}
                  fg={isBraked ? tokens.accentInk : paperInk}
                  borderColor={isBraked ? tokens.accent : tokens.surfaceBorder}
                  ledColor={isBraked ? tokens.accentInk : tokens.info}
                  mono
                />
              </div>
            </div>

            {/* 5 槽居中台账视窗 */}
            <div
              style={{
                position: 'relative',
                flex: 1,
                minHeight: 0,
                padding: '14px 40px',
                boxSizing: 'border-box',
                display: 'grid',
                gridTemplateRows: 'repeat(5, minmax(0, 1fr))',
                gap: 10,
              }}
            >
              {VISIBLE_OFFSETS.map((slotOffset) => {
                const rowIdx = ((centerIndex + slotOffset) % rowCount + rowCount) % rowCount;
                const row = rows[rowIdx];
                const isCenter = slotOffset === 0;
                const absOffset = Math.abs(slotOffset);

                const baseOpacity =
                  absOffset === 0
                    ? 1
                    : absOffset === 1
                      ? isBraked
                        ? 0.52
                        : 0.72
                      : isBraked
                        ? 0.28
                        : 0.42;

                const nudgeY = -fracOffset * 18;
                const rowText = row?.text ?? '';
                const textFontSize = rowText.length > 40 ? 26 : isCenter ? 29 : 27;

                if (isCenter && isBraked) {
                  return (
                    <TitaniumVault
                      key={`slot-${slotOffset}`}
                      tokens={tokens}
                      topBeamColor={tokens.accent}
                      topBeamGlow={tokens.accentGlow}
                      glowColor={tokens.accentSoft}
                      borderColor={tokens.accent}
                      borderRadius={16}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 24px',
                        gap: 20,
                        transform: `translateY(${nudgeY.toFixed(2)}px)`,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 18,
                          flex: 1,
                          minWidth: 0,
                        }}
                      >
                        <div
                          style={{
                            minWidth: 112,
                            padding: '5px 14px',
                            borderRadius: 9,
                            background: tokens.accent,
                            color: tokens.accentInk,
                            fontSize: 26,
                            fontWeight: 900,
                            lineHeight: 1.2,
                            fontFamily: tokens.monoFamily,
                            textAlign: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {row?.code ?? ''}
                        </div>

                        <div
                          style={{
                            fontSize: textFontSize,
                            fontWeight: 800,
                            lineHeight: 1.26,
                            color: tokens.darkPanelText,
                            minWidth: 0,
                            wordBreak: 'break-word',
                          }}
                        >
                          {rowText}
                        </div>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 14,
                          flexShrink: 0,
                        }}
                      >
                        {row?.meta && (
                          <div
                            style={{
                              fontSize: 26,
                              fontWeight: 700,
                              color: tokens.darkPanelMuted,
                              fontFamily: tokens.monoFamily,
                            }}
                          >
                            {row.meta}
                          </div>
                        )}

                        <BentoPill
                          tokens={tokens}
                          text={badgeText}
                          bg={tokens.accentSoft}
                          fg={tokens.accent}
                          borderColor={tokens.accent}
                          ledColor={tokens.accent}
                          ledGlow={tokens.accentGlow}
                          mono
                          style={{
                            opacity: badgeP,
                            transform: `translateX(${((1 - badgeP) * 14).toFixed(2)}px)`,
                            whiteSpace: 'normal',
                            maxWidth: 280,
                          }}
                        />
                      </div>
                    </TitaniumVault>
                  );
                }

                return (
                  <div
                    key={`slot-${slotOffset}`}
                    style={{
                      position: 'relative',
                      minHeight: 0,
                      minWidth: 0,
                      borderRadius: 14,
                      background: isCenter ? tokens.surfaceBg : tokens.recessedWellBg,
                      boxShadow: isCenter ? tokens.shadowSm : tokens.recessedWellShadow,
                      border: isCenter
                        ? `2px solid ${tokens.accent}`
                        : `1px solid ${tokens.surfaceBorder}`,
                      padding: '8px 24px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 20,
                      boxSizing: 'border-box',
                      opacity: baseOpacity,
                      transform: `translateY(${nudgeY.toFixed(2)}px)`,
                      filter: blurPx > 0.08 ? `blur(${blurPx.toFixed(2)}px)` : 'none',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 18,
                        flex: 1,
                        minWidth: 0,
                      }}
                    >
                      <div
                        style={{
                          minWidth: 112,
                          padding: '5px 14px',
                          borderRadius: 9,
                          background: tokens.surfaceBg,
                          border: `1px solid ${tokens.surfaceBorder}`,
                          color: paperInk,
                          fontSize: 26,
                          fontWeight: 900,
                          lineHeight: 1.2,
                          fontFamily: tokens.monoFamily,
                          textAlign: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {row?.code ?? ''}
                      </div>

                      <div
                        style={{
                          fontSize: textFontSize,
                          fontWeight: isCenter ? 800 : 600,
                          lineHeight: 1.26,
                          color: paperInk,
                          minWidth: 0,
                          wordBreak: 'break-word',
                        }}
                      >
                        {rowText}
                      </div>
                    </div>

                    {row?.meta && (
                      <div
                        style={{
                          fontSize: 26,
                          fontWeight: 700,
                          color: paperMuted,
                          fontFamily: tokens.monoFamily,
                          flexShrink: 0,
                        }}
                      >
                        {row.meta}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* 左右居中刹停准星三角标 */}
              <svg
                aria-hidden="true"
                viewBox="0 0 24 36"
                width="20"
                height="30"
                style={{
                  position: 'absolute',
                  left: Math.round(12 - tickSettlePx * 0.5),
                  top: '50%',
                  marginTop: -15,
                  overflow: 'visible',
                  pointerEvents: 'none',
                }}
              >
                <polygon
                  points="2,4 22,18 2,32"
                  fill={isBraked ? tokens.accent : paperMuted}
                />
              </svg>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 36"
                width="20"
                height="30"
                style={{
                  position: 'absolute',
                  right: Math.round(12 - tickSettlePx * 0.5),
                  top: '50%',
                  marginTop: -15,
                  overflow: 'visible',
                  pointerEvents: 'none',
                }}
              >
                <polygon
                  points="22,4 2,18 22,32"
                  fill={isBraked ? tokens.accent : paperMuted}
                />
              </svg>
            </div>
          </PaperChamber>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

ScrollLockShot.displayName = 'ScrollLockShot';
