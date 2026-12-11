import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface EditorialListItemSpec {
  readonly title: string;
  readonly detail: string;
  readonly revealFrame: number;
}

export interface EditorialListShotProps extends BaseArchetypeProps {
  /** 列表顶部标签胶囊（如 "STEP 1–3 · 核心拆解"） */
  readonly listTag?: string;
  /** 列表条目（建议 3-4 条） */
  readonly items: readonly EditorialListItemSpec[];
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 14：编辑部浅色白卡列表 + 明黄当前项高亮（EditorialListShot）
 * 融合 motionlib list + tags + steps：逐条弹出，当前讲到的条目明黄边框高亮，已讲完条目绿色打勾
 */
export const EditorialListShot: React.FC<EditorialListShotProps> = (props) => {
  const { shotId, theme, listTag, items } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  let activeIdx = 0;
  items.forEach((it, idx) => {
    if (frame >= it.revealFrame) activeIdx = idx;
  });

  const isLightCard = tokens.preferLightSurface;

  return (
    <ArchetypeStage {...props} component="EditorialListShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={140}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 20,
          }}
        >
          {/* 顶部进度步骤胶囊 */}
          {listTag && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
              <div
                style={{
                  padding: '8px 22px',
                  borderRadius: 999,
                  background: tokens.accent,
                  color: tokens.accentInk,
                  fontSize: 28,
                  fontWeight: 900,
                  fontFamily: tokens.monoFamily,
                }}
              >
                {listTag}
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: tokens.textSecondary, fontFamily: tokens.monoFamily }}>
                {`STEP ${activeIdx + 1} / ${items.length}`}
              </div>
            </div>
          )}

          {/* 白卡列表 */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-evenly', gap: 18, minHeight: 0 }}>
            {items.map((item, idx) => {
              const p = interpolate(frame, [item.revealFrame, item.revealFrame + 14], [0, 1], CLAMP_OUT);
              const isActive = idx === activeIdx;
              const isDone = idx < activeIdx;

              return (
                <div
                  key={`item-${idx}`}
                  style={{
                    flex: 1,
                    minHeight: 0,
                    borderRadius: 20,
                    background: isLightCard ? tokens.surfaceBg : tokens.surfaceAltBg,
                    border: isActive
                      ? `4px solid ${tokens.accent}`
                      : `1.5px solid ${tokens.surfaceBorder}`,
                    boxShadow: isActive ? tokens.shadowLg : tokens.shadowSm,
                    padding: '20px 34px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 28,
                    opacity: p * (isDone ? 0.78 : 1),
                    transform: `translateY(${((1 - p) * 18).toFixed(2)}px)`,
                    overflow: 'hidden',
                  }}
                >
                  {/* 序号 / 打勾圆标 */}
                  <div
                    style={{
                      width: 58,
                      height: 58,
                      borderRadius: 16,
                      background: isDone
                        ? tokens.positive
                        : isActive
                          ? tokens.accent
                          : isLightCard
                            ? tokens.windowBarBg
                            : tokens.darkPanelBorder,
                      color: isDone
                        ? tokens.maskWhite
                        : isActive
                          ? tokens.accentInk
                          : isLightCard
                            ? tokens.paperInk
                            : tokens.textPrimary,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 30,
                      fontWeight: 900,
                      fontFamily: tokens.monoFamily,
                      flexShrink: 0,
                    }}
                  >
                    {isDone ? '✓' : String(idx + 1).padStart(2, '0')}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 36,
                        fontWeight: 900,
                        color: isLightCard ? tokens.paperInk : tokens.textPrimary,
                        lineHeight: 1.25,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.title}
                    </div>
                    <div
                      style={{
                        fontSize: 28,
                        fontWeight: 600,
                        color: isLightCard ? tokens.paperInkMuted : tokens.textSecondary,
                        lineHeight: 1.3,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.detail}
                    </div>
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

EditorialListShot.displayName = 'EditorialListShot';
