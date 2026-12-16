import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface PhoneCastShotProps extends BaseArchetypeProps {
  /** 手机顶部 App/页面名 */
  readonly appName: string;
  /** 手机屏幕内展示的核心条目（3 条） */
  readonly screenLines: readonly [string, string, string];
  /** 从手机弹出的右侧重点卡 */
  readonly popCard: {
    readonly badge: string;
    readonly title: string;
    readonly detail: string;
    readonly revealFrame?: number;
  };
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 31：Optical Bento 3.0 阳极黑钛灵动岛机身视窗 × 弹出深度拆解主舱（PhoneCastShot）
 */
export const PhoneCastShot: React.FC<PhoneCastShotProps> = (props) => {
  const { shotId, theme, appName, screenLines, popCard } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const phoneP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const popStart = popCard.revealFrame ?? 20;
  const popP = interpolate(frame, [popStart, popStart + 16], [0, 1], CLAMP_OUT);

  const popTitleSize = popCard.title.length > 24 ? 36 : 44;
  const popDetailSize = popCard.detail.length > 64 ? 27 : 31;
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  return (
    <ArchetypeStage {...props} component="PhoneCastShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={84}>
        <BentoChassis
          tokens={tokens}
          style={{
            width: '88%',
            maxWidth: 1360,
            height: 'auto',
            maxHeight: '100%',
            alignItems: 'stretch',
          }}
        >
          {/* 左舱：阳极黑钛灵动岛机身视窗 */}
          <TitaniumVault
            tokens={tokens}
            glowColor={tokens.infoSoft}
            borderColor={tokens.vaultWellBorder}
            borderRadius={34}
            style={{
              flex: '0.72 1 0%',
              padding: 12,
              opacity: phoneP,
              transform: `translateY(${((1 - phoneP) * 16).toFixed(2)}px)`,
            }}
          >
            <div
              style={{
                flex: 1,
                minHeight: 0,
                borderRadius: 24,
                background: tokens.darkPanelBg,
                border: `1px solid ${tokens.vaultWellBorder}`,
                padding: '16px 18px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 14,
                boxSizing: 'border-box',
              }}
            >
              {/* 灵动岛药丸槽 */}
              <div
                aria-hidden="true"
                style={{
                  width: 112,
                  height: 22,
                  borderRadius: 999,
                  background: tokens.canvasBg,
                  border: `1px solid ${tokens.vaultWellBorder}`,
                  alignSelf: 'center',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  padding: '0 8px',
                  boxSizing: 'border-box',
                  flexShrink: 0,
                }}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: tokens.info,
                    opacity: 0.7,
                  }}
                />
              </div>

              <div
                style={{
                  fontSize: 27,
                  fontWeight: 900,
                  lineHeight: 1.25,
                  color: tokens.accent,
                  textAlign: 'center',
                  wordBreak: 'break-word',
                  flexShrink: 0,
                }}
              >
                {appName}
              </div>

              <div
                style={{
                  minHeight: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  gap: 10,
                }}
              >
                {screenLines.map((line, idx) => {
                  const isCastRow = idx === 1;
                  return (
                    <div
                      key={`pl-${idx}`}
                      style={{
                        borderRadius: 15,
                        background: isCastRow ? tokens.accentSoft : tokens.vaultWellBg,
                        border: isCastRow
                          ? `2px solid ${tokens.accent}`
                          : `1px solid ${tokens.vaultWellBorder}`,
                        boxShadow: isCastRow ? `0 0 18px ${tokens.accentSoft}` : 'none',
                        padding: '12px 16px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        minWidth: 0,
                      }}
                    >
                      <span
                        style={{
                          fontSize: line.length > 26 ? 26 : 28,
                          fontWeight: isCastRow ? 800 : 700,
                          color: tokens.darkPanelText,
                          lineHeight: 1.3,
                          minWidth: 0,
                          wordBreak: 'break-word',
                        }}
                      >
                        {line}
                      </span>
                      {isCastRow && <VectorIcon name="arrowRight" color={tokens.accent} size={22} />}
                    </div>
                  );
                })}
              </div>

              <div
                aria-hidden="true"
                style={{
                  width: 96,
                  height: 5,
                  borderRadius: 999,
                  background: tokens.vaultWellBorder,
                  alignSelf: 'center',
                  flexShrink: 0,
                }}
              />
            </div>
          </TitaniumVault>

          {/* 右舱：PaperChamber 弹出深度拆解主舱 */}
          <PaperChamber
            tokens={tokens}
            dots
            borderColor={tokens.accent}
            style={{
              flex: '1.28 1 0%',
              padding: '32px 38px',
              justifyContent: 'center',
              gap: 20,
              opacity: popP,
              transform: `translateX(${((1 - popP) * -28).toFixed(2)}px)`,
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
              <BentoPill
                tokens={tokens}
                text={popCard.badge}
                bg={tokens.accent}
                fg={tokens.accentInk}
                icon="bolt"
                mono
                style={{ whiteSpace: 'normal', flexShrink: 1 }}
              />
              <div aria-hidden="true" style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                <span style={{ width: 10, height: 10, borderRadius: 999, background: tokens.info }} />
                <span style={{ width: 28, height: 6, borderRadius: 999, background: tokens.accent }} />
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 18,
                justifyContent: 'center',
                minWidth: 0,
              }}
            >
              <div
                style={{
                  fontSize: popTitleSize,
                  fontWeight: 900,
                  color: paperInk,
                  lineHeight: 1.28,
                  wordBreak: 'break-word',
                }}
              >
                {popCard.title}
              </div>

              <div
                style={{
                  padding: '22px 26px',
                  borderRadius: '0 16px 16px 0',
                  borderLeft: `5px solid ${tokens.accent}`,
                  background: tokens.recessedWellBg,
                  boxShadow: tokens.recessedWellShadow,
                  fontSize: popDetailSize,
                  fontWeight: 700,
                  color: paperMuted,
                  lineHeight: 1.42,
                  wordBreak: 'break-word',
                }}
              >
                {popCard.detail}
              </div>
            </div>
          </PaperChamber>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

PhoneCastShot.displayName = 'PhoneCastShot';
