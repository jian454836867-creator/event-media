import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault, VectorIcon } from './bento';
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
 * 受控叙事母版 14：编辑部步进拆解列表（EditorialListShot · Optical Bento 3.0）
 * 已揭示前序步骤采用 PaperChamber（配勾选图标），最新激活焦点步骤采用 TitaniumVault 左色脊高光突出
 */
export const EditorialListShot: React.FC<EditorialListShotProps> = (props) => {
  const { shotId, theme, listTag, items } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  let activeIdx = 0;
  items.forEach((it, idx) => {
    if (frame >= it.revealFrame) activeIdx = idx;
  });

  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;
  const isDense = items.length >= 4;

  return (
    <ArchetypeStage {...props} component="EditorialListShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={84}>
        <BentoChassis
          tokens={tokens}
          padding={12}
          gap={10}
          style={{
            width: '88%',
            maxWidth: 1360,
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
          }}
        >
          {/* 顶部进度步骤遥测栏 */}
          {listTag && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                padding: '6px 14px',
                borderRadius: 16,
                background: tokens.darkPanelBg,
                border: `1px solid ${tokens.darkPanelBorder}`,
                flexShrink: 0,
                minWidth: 0,
              }}
            >
              <BentoPill
                tokens={tokens}
                text={listTag}
                bg={tokens.accent}
                fg={tokens.accentInk}
                mono
                style={{ whiteSpace: 'normal', flexShrink: 1 }}
              />
              <div
                style={{
                  fontSize: 26,
                  fontWeight: 800,
                  color: tokens.darkPanelMuted,
                  fontFamily: tokens.monoFamily,
                  lineHeight: 1.15,
                  flexShrink: 0,
                }}
              >
                {`STEP ${activeIdx + 1} / ${items.length}`}
              </div>
            </div>
          )}

          {/* 步进 Bento 列表分舱 */}
          <div
            style={{
              minHeight: 0,
              minWidth: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: items.length >= 5 ? 8 : 10,
            }}
          >
            {items.map((item, idx) => {
              const p = interpolate(frame, [item.revealFrame, item.revealFrame + 14], [0, 1], CLAMP_OUT);
              const isActive = idx === activeIdx;
              const isDone = idx < activeIdx;
              const stepCode = String(idx + 1).padStart(2, '0');
              const rowPad = items.length >= 5 ? '10px 22px' : isDense ? '13px 24px' : '18px 28px';
              const titleSize = isDense ? 29 : 33;

              if (isActive) {
                return (
                  <TitaniumVault
                    key={`item-${idx}`}
                    tokens={tokens}
                    topBeamColor={tokens.accent}
                    topBeamGlow={tokens.accentGlow}
                    glowColor={tokens.accentSoft}
                    borderColor={tokens.accent}
                    watermark={stepCode}
                    borderRadius={20}
                    style={{
                      padding: rowPad,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 22,
                      opacity: p,
                      transform: `translateY(${((1 - p) * 16).toFixed(2)}px)`,
                    }}
                  >
                    {/* 左侧高光色脊 */}
                    <div
                      aria-hidden="true"
                      style={{
                        position: 'absolute',
                        left: 0,
                        top: 14,
                        bottom: 14,
                        width: 6,
                        borderTopRightRadius: 6,
                        borderBottomRightRadius: 6,
                        background: tokens.accent,
                        boxShadow: `0 0 14px ${tokens.accentGlow}`,
                      }}
                    />

                    <div
                      style={{
                        width: 52,
                        height: 52,
                        borderRadius: 15,
                        background: tokens.accent,
                        color: tokens.accentInk,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 28,
                        fontWeight: 900,
                        fontFamily: tokens.monoFamily,
                        flexShrink: 0,
                        boxShadow: `0 0 16px ${tokens.accentSoft}`,
                      }}
                    >
                      {stepCode}
                    </div>

                    <div
                      style={{
                        flex: 1,
                        minWidth: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      <div
                        style={{
                          fontSize: titleSize,
                          fontWeight: 900,
                          color: tokens.darkPanelText,
                          lineHeight: 1.22,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {item.title}
                      </div>
                      <div
                        style={{
                          fontSize: 26,
                          fontWeight: 600,
                          color: tokens.textSecondary,
                          lineHeight: 1.28,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {item.detail}
                      </div>
                    </div>
                  </TitaniumVault>
                );
              }

              return (
                <PaperChamber
                  key={`item-${idx}`}
                  tokens={tokens}
                  dots
                  borderRadius={20}
                  style={{
                    padding: rowPad,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 22,
                    opacity: p * (isDone ? 0.9 : 0.72),
                    transform: `translateY(${((1 - p) * 16).toFixed(2)}px)`,
                  }}
                >
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 15,
                      background: isDone ? tokens.positive : tokens.recessedWellBg,
                      color: isDone ? tokens.maskWhite : paperInk,
                      boxShadow: isDone ? `0 0 14px ${tokens.positiveSoft}` : undefined,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 27,
                      fontWeight: 900,
                      fontFamily: tokens.monoFamily,
                      flexShrink: 0,
                    }}
                  >
                    {isDone ? (
                      <VectorIcon name="check" color={tokens.maskWhite} size={26} />
                    ) : (
                      stepCode
                    )}
                  </div>

                  <div
                    style={{
                      flex: 1,
                      minWidth: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div
                      style={{
                        fontSize: titleSize,
                        fontWeight: 900,
                        color: paperInk,
                        lineHeight: 1.22,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {item.title}
                    </div>
                    <div
                      style={{
                        fontSize: 26,
                        fontWeight: 600,
                        color: paperMuted,
                        lineHeight: 1.28,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {item.detail}
                    </div>
                  </div>
                </PaperChamber>
              );
            })}
          </div>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

EditorialListShot.displayName = 'EditorialListShot';
