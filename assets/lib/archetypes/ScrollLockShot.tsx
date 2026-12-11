import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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
 * 受控叙事母版：台账高速滚屏刹停锁定（ScrollLockShot）
 * 融合 BrakeReticleLock / ChangelogScrollBrake：
 * 5 槽居中视窗呈现编辑部纸面台账，指数减速向上滚屏并于 brakeFrame 干净刹停，将 rows[targetIndex] 锁定在明黄高亮条内。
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

  // 指数减速曲线：u in [0, 1]，在 brakeFrame 精准归零速度并定格在 safeTarget
  const u = Math.max(0, Math.min(1, frame / Math.max(1, brakeFrame)));
  const decayK = 5.2;
  const expNorm = 1 - Math.exp(-decayK);
  const scrollProgress = u >= 1 ? 1 : (1 - Math.exp(-decayK * u)) / expNorm;
  const velocity = u >= 1 ? 0 : (decayK * Math.exp(-decayK * u)) / expNorm;

  const totalTravelRows = Math.max(rowCount * 2, 12);
  const currentVirtual = safeTarget - totalTravelRows + scrollProgress * totalTravelRows;
  const centerIndex = Math.round(currentVirtual);
  const fracOffset = currentVirtual - centerIndex;

  // 动感轻微虚化：刹停帧起严格为 0
  const blurPx = u >= 1 ? 0 : Math.min(3.0, velocity * 0.55);
  const isBraked = frame >= brakeFrame;
  const lockP = interpolate(frame, [brakeFrame, brakeFrame + 10], [0, 1], CLAMP_OUT);
  const badgeP = interpolate(frame, [brakeFrame + 2, brakeFrame + 12], [0, 1], CLAMP_OUT);

  // 装饰刹停准星微收敛（仅作用于 aria-hidden 装饰 SVG，12 帧后归零无抖动）
  const brakeAge = Math.max(0, frame - brakeFrame);
  const tickSettlePx =
    brakeAge > 0 && brakeAge < 12
      ? (1 - brakeAge / 12) * 10
      : isBraked
        ? 0
        : 12;

  return (
    <ArchetypeStage {...props} component="ScrollLockShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={120}>
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: 20,
            background: tokens.paperBg,
            border: `1.5px solid ${tokens.surfaceBorder}`,
            boxShadow: tokens.shadowLg,
            display: 'flex',
            flexDirection: 'column',
            boxSizing: 'border-box',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 14).toFixed(2)}px)`,
          }}
        >
          {/* 台账页眉栏 */}
          <div
            style={{
              height: 62,
              background: tokens.windowBarBg,
              borderBottom: `1.5px solid ${tokens.surfaceBorder}`,
              borderTopLeftRadius: 19,
              borderTopRightRadius: 19,
              padding: '0 30px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 20,
              flexShrink: 0,
            }}
          >
            <div
              style={{
                fontSize: 28,
                fontWeight: 900,
                color: tokens.paperInk,
                whiteSpace: 'nowrap',
              }}
            >
              {listTitle}
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 16,
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  fontSize: 26,
                  fontWeight: 700,
                  color: tokens.paperInkMuted,
                  fontFamily: tokens.monoFamily,
                  whiteSpace: 'nowrap',
                }}
              >
                {`${String(((centerIndex % rowCount) + rowCount) % rowCount + 1).padStart(2, '0')} / ${String(rowCount).padStart(2, '0')}`}
              </div>
              <div
                style={{
                  padding: '4px 14px',
                  borderRadius: 999,
                  background: isBraked
                    ? tokens.accent
                    : `color-mix(in srgb, ${tokens.paperInk} 10%, transparent)`,
                  color: isBraked ? tokens.accentInk : tokens.paperInk,
                  fontSize: 26,
                  fontWeight: 900,
                  fontFamily: tokens.monoFamily,
                  whiteSpace: 'nowrap',
                }}
              >
                {isBraked ? 'LOCKED' : 'SCROLL'}
              </div>
            </div>
          </div>

          {/* 5 槽居中台账视窗：不依赖 overflow:hidden 裁字 */}
          <div
            style={{
              position: 'relative',
              flex: 1,
              minHeight: 0,
              padding: '20px 44px',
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
                      ? 0.56
                      : 0.72
                    : isBraked
                      ? 0.28
                      : 0.42;

              // 轻微纵向顺滑位移（控制在 ±9px 内，绝不撞出安全边界）
              const nudgeY = -fracOffset * 18;

              return (
                <div
                  key={`slot-${slotOffset}`}
                  style={{
                    position: 'relative',
                    minHeight: 0,
                    borderRadius: 14,
                    background: isCenter
                      ? isBraked
                        ? `color-mix(in srgb, ${tokens.accent} ${(lockP * 22).toFixed(1)}%, ${tokens.paperBg})`
                        : `color-mix(in srgb, ${tokens.accent} 10%, ${tokens.surfaceAltBg})`
                      : tokens.surfaceAltBg,
                    border: isCenter
                      ? `3px solid ${isBraked ? tokens.accent : `color-mix(in srgb, ${tokens.accent} 45%, ${tokens.surfaceBorder})`}`
                      : `1px solid ${tokens.surfaceBorder}`,
                    boxShadow: isCenter && isBraked ? tokens.shadowMd : 'none',
                    padding: '0 26px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 22,
                    boxSizing: 'border-box',
                    opacity: baseOpacity,
                    transform: `translateY(${nudgeY.toFixed(2)}px)`,
                    filter: blurPx > 0.08 ? `blur(${blurPx.toFixed(2)}px)` : 'none',
                  }}
                >
                  {/* 左侧序号/代码 + 主文案 */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 22,
                      flex: 1,
                      minWidth: 0,
                    }}
                  >
                    <div
                      style={{
                        minWidth: 124,
                        padding: '5px 14px',
                        borderRadius: 8,
                        background:
                          isCenter && isBraked
                            ? tokens.accent
                            : `color-mix(in srgb, ${tokens.paperInk} 8%, transparent)`,
                        color: isCenter && isBraked ? tokens.accentInk : tokens.paperInk,
                        fontSize: 26,
                        fontWeight: 900,
                        fontFamily: tokens.monoFamily,
                        textAlign: 'center',
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                      }}
                    >
                      {row?.code ?? ''}
                    </div>

                    <div
                      style={{
                        fontSize: isCenter ? 30 : 28,
                        fontWeight: isCenter ? 800 : 600,
                        lineHeight: 1.25,
                        color: tokens.paperInk,
                        minWidth: 0,
                      }}
                    >
                      {row?.text ?? ''}
                    </div>
                  </div>

                  {/* 右侧元信息与刹停锁定标签 */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 16,
                      flexShrink: 0,
                    }}
                  >
                    {row?.meta && (
                      <div
                        style={{
                          fontSize: 26,
                          fontWeight: 700,
                          color: tokens.paperInkMuted,
                          fontFamily: tokens.monoFamily,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {row.meta}
                      </div>
                    )}

                    {isCenter && (
                      <div
                        style={{
                          padding: '6px 18px',
                          borderRadius: 10,
                          background: tokens.accent,
                          color: tokens.accentInk,
                          fontSize: 26,
                          fontWeight: 900,
                          fontFamily: tokens.monoFamily,
                          whiteSpace: 'nowrap',
                          opacity: badgeP,
                          transform: `translateX(${((1 - badgeP) * 14).toFixed(2)}px)`,
                        }}
                      >
                        {badgeText}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* 左右居中刹停准星三角标（纯装饰，aria-hidden） */}
            <svg
              aria-hidden="true"
              viewBox="0 0 24 36"
              width="20"
              height="30"
              style={{
                position: 'absolute',
                left: Math.round(14 - tickSettlePx * 0.5),
                top: '50%',
                marginTop: -15,
                overflow: 'visible',
                pointerEvents: 'none',
              }}
            >
              <polygon
                points="2,4 22,18 2,32"
                fill={isBraked ? tokens.accent : tokens.paperInkMuted}
              />
            </svg>
            <svg
              aria-hidden="true"
              viewBox="0 0 24 36"
              width="20"
              height="30"
              style={{
                position: 'absolute',
                right: Math.round(14 - tickSettlePx * 0.5),
                top: '50%',
                marginTop: -15,
                overflow: 'visible',
                pointerEvents: 'none',
              }}
            >
              <polygon
                points="22,4 2,18 22,32"
                fill={isBraked ? tokens.accent : tokens.paperInkMuted}
              />
            </svg>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

ScrollLockShot.displayName = 'ScrollLockShot';
