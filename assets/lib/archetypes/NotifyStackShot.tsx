import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault } from './bento';
import type { BaseArchetypeProps } from './types';

export interface NotifyItemSpec {
  readonly app: string;
  readonly icon: string;
  readonly title: string;
  readonly body: string;
  readonly revealFrame: number;
  readonly highlight?: boolean;
}

export interface NotifyStackShotProps extends BaseArchetypeProps {
  /** 推送通知列表（建议 3-4 条） */
  readonly items: readonly NotifyItemSpec[];
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 19：Optical Bento 3.0 焦点通知黑钛破界压场 × 普通通知纸舱阶梯蓄力（NotifyStackShot）
 */
export const NotifyStackShot: React.FC<NotifyStackShotProps> = (props) => {
  const { shotId, theme, items } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const dense = items.length >= 4;
  const hasAnyHighlight = items.some((it) => Boolean(it.highlight));
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  return (
    <ArchetypeStage {...props} component="NotifyStackShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={88}>
        <BentoChassis
          tokens={tokens}
          gap={items.length >= 5 ? 8 : dense ? 10 : 14}
          padding={12}
          style={{
            width: '86%',
            maxWidth: 1320,
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
            justifyContent: 'center',
          }}
        >
          {items.map((item, idx) => {
            const p = interpolate(frame, [item.revealFrame, item.revealFrame + 14], [0, 1], CLAMP_OUT);
            const isHighlight = Boolean(item.highlight);
            const titleSize = dense ? 29 : 32;
            const bodySize = dense ? 26 : 28;
            const iconBoxSize = dense ? 54 : 62;

            if (isHighlight) {
              return (
                <TitaniumVault
                  key={`nt-${idx}`}
                  tokens={tokens}
                  topBeamColor={tokens.accent}
                  topBeamGlow={tokens.accentGlow}
                  glowColor={tokens.dangerSoft}
                  borderColor={tokens.accent}
                  borderRadius={22}
                  style={{
                    flex: '0 1 auto',
                    flexDirection: 'row',
                    alignItems: 'center',
                    padding: items.length >= 5 ? '10px 24px' : dense ? '13px 26px' : '18px 30px',
                    gap: 22,
                    opacity: p,
                    transform: `translateX(${((1 - p) * 48).toFixed(2)}px)`,
                  }}
                >
                  <div
                    aria-hidden="true"
                    style={{
                      width: iconBoxSize,
                      height: iconBoxSize,
                      borderRadius: 16,
                      background: tokens.accent,
                      color: tokens.accentInk,
                      boxShadow: `0 0 22px ${tokens.accentGlow}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: dense ? 28 : 32,
                      fontWeight: 900,
                      flexShrink: 0,
                    }}
                  >
                    {item.icon}
                  </div>

                  <div
                    style={{
                      flex: 1,
                      minWidth: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 14,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div
                        style={{
                          fontSize: titleSize,
                          fontWeight: 900,
                          lineHeight: 1.24,
                          color: tokens.darkPanelText,
                          minWidth: 0,
                          wordBreak: 'break-word',
                        }}
                      >
                        {item.title}
                      </div>

                      <BentoPill
                        tokens={tokens}
                        text={item.app}
                        bg={tokens.dangerSoft}
                        fg={tokens.danger}
                        borderColor={tokens.danger}
                        ledColor={tokens.danger}
                        ledGlow={tokens.dangerGlow}
                        mono
                        style={{ whiteSpace: 'normal', flexShrink: 1 }}
                      />
                    </div>

                    <div
                      style={{
                        fontSize: bodySize,
                        fontWeight: 600,
                        lineHeight: 1.32,
                        color: tokens.textSecondary,
                        wordBreak: 'break-word',
                      }}
                    >
                      {item.body}
                    </div>
                  </div>
                </TitaniumVault>
              );
            }

            return (
              <PaperChamber
                key={`nt-${idx}`}
                tokens={tokens}
                borderRadius={20}
                style={{
                  flex: '0 1 auto',
                  flexDirection: 'row',
                  alignItems: 'center',
                  marginLeft: hasAnyHighlight ? 18 : 0,
                  marginRight: hasAnyHighlight ? 18 : 0,
                  padding: items.length >= 5 ? '10px 22px' : dense ? '13px 24px' : '18px 28px',
                  gap: 20,
                  opacity: p,
                  transform: `translateX(${((1 - p) * 48).toFixed(2)}px)`,
                }}
              >
                <div
                  aria-hidden="true"
                  style={{
                    width: iconBoxSize,
                    height: iconBoxSize,
                    borderRadius: 16,
                    background: tokens.infoSoft,
                    border: `1.5px solid ${tokens.info}`,
                    color: tokens.info,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: dense ? 28 : 32,
                    fontWeight: 900,
                    flexShrink: 0,
                  }}
                >
                  {item.icon}
                </div>

                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 14,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div
                      style={{
                        fontSize: titleSize,
                        fontWeight: 900,
                        lineHeight: 1.24,
                        color: paperInk,
                        minWidth: 0,
                        wordBreak: 'break-word',
                      }}
                    >
                      {item.title}
                    </div>

                    <BentoPill
                      tokens={tokens}
                      text={item.app}
                      bg={tokens.recessedWellBg}
                      fg={paperMuted}
                      borderColor={tokens.surfaceBorder}
                      mono
                      style={{ whiteSpace: 'normal', flexShrink: 1 }}
                    />
                  </div>

                  <div
                    style={{
                      fontSize: bodySize,
                      fontWeight: 600,
                      lineHeight: 1.32,
                      color: paperMuted,
                      wordBreak: 'break-word',
                    }}
                  >
                    {item.body}
                  </div>
                </div>
              </PaperChamber>
            );
          })}
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

NotifyStackShot.displayName = 'NotifyStackShot';
