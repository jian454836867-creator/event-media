import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface SlideWallShotProps extends BaseArchetypeProps {
  /** 滑动墙背景案例短标（建议 6-8 条） */
  readonly wallItems: readonly { readonly title: string; readonly metric: string }[];
  /** 拉到前景放大的焦点案例 */
  readonly spotlight: {
    readonly tag: string;
    readonly title: string;
    readonly metric: string;
    readonly revealFrame?: number;
  };
  /** REC 取景角标文案（默认 "REC · NOW PLAYING"） */
  readonly recLabel?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 24：满屏滑动素材墙 + 焦点放大 + REC 取景框（SlideWallShot · Optical Bento 3.0）
 * 背景双向滑轨采用 PaperChamber 景深退后，前景 spotlight 采用 TitaniumVault 聚光破屏
 */
export const SlideWallShot: React.FC<SlideWallShotProps> = (props) => {
  const { shotId, theme, wallItems, spotlight, recLabel = 'REC · NOW PLAYING' } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const drift = (frame * 1.6) % 240;
  const spotStart = spotlight.revealFrame ?? 16;
  const spotP = interpolate(frame, [spotStart, spotStart + 16], [0, 1], CLAMP_OUT);
  const spotScale = interpolate(spotP, [0, 1], [0.98, 1.02], CLAMP_OUT);

  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;

  return (
    <ArchetypeStage {...props} component="SlideWallShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
        <BentoChassis
          tokens={tokens}
          padding={14}
          style={{ position: 'relative', overflow: 'hidden' }}
        >
          {/* 两排左右交替滑动 PaperChamber 轨道（独立装饰景深层） */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 14,
              borderRadius: 22,
              overflow: 'hidden',
              padding: '14px 10px',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 16,
              opacity: 0.44,
            }}
          >
            {[0, 1].map((rowIdx) => (
              <div
                key={`row-${rowIdx}`}
                style={{
                  display: 'flex',
                  gap: 18,
                  flex: 1,
                  minHeight: 0,
                  transform: `translateX(${(rowIdx === 0 ? -drift : drift - 180).toFixed(1)}px)`,
                }}
              >
                {wallItems.slice(0, 6).map((item, idx) => (
                  <PaperChamber
                    key={`w-${rowIdx}-${idx}`}
                    tokens={tokens}
                    dots
                    borderRadius={18}
                    style={{
                      minWidth: 372,
                      padding: '18px 24px',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 28,
                        fontWeight: 900,
                        lineHeight: 1.24,
                        color: paperInk,
                      }}
                    >
                      {item.title}
                    </div>
                    <div
                      style={{
                        alignSelf: 'flex-start',
                        padding: '4px 14px',
                        borderRadius: 999,
                        background: tokens.recessedWellBg,
                        fontSize: 26,
                        fontWeight: 800,
                        color: tokens.info,
                        fontFamily: tokens.monoFamily,
                      }}
                    >
                      {item.metric}
                    </div>
                  </PaperChamber>
                ))}
              </div>
            ))}
          </div>

          {/* 景深径向遮罩 */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              background: `radial-gradient(ellipse 72% 68% at 50% 50%, ${tokens.scrimStrong} 0%, ${tokens.scrimSoft} 56%, transparent 88%)`,
              pointerEvents: 'none',
              opacity: spotP,
            }}
          />

          {/* 前景 TitaniumVault 聚光焦点样本 */}
          <div
            style={{
              position: 'relative',
              zIndex: 2,
              width: '100%',
              height: '100%',
              minWidth: 0,
              minHeight: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '14px 28px',
              boxSizing: 'border-box',
            }}
          >
            <TitaniumVault
              tokens={tokens}
              topBeamColor={tokens.accent}
              topBeamGlow={tokens.accentGlow}
              glowColor={tokens.accentSoft}
              borderColor={`color-mix(in srgb, ${tokens.accent} 62%, ${tokens.vaultBorder})`}
              borderRadius={26}
              style={{
                width: '78%',
                maxWidth: 1240,
                maxHeight: '95%',
                padding: '30px 42px',
                justifyContent: 'space-between',
                gap: 18,
                opacity: spotP,
                transform: `translateY(${((1 - spotP) * 22).toFixed(2)}px) scale(${spotScale.toFixed(4)})`,
              }}
            >
              {/* 四角光学取景准星 */}
              <svg
                aria-hidden="true"
                viewBox="0 0 1000 400"
                preserveAspectRatio="none"
                style={{
                  position: 'absolute',
                  inset: 14,
                  width: 'calc(100% - 28px)',
                  height: 'calc(100% - 28px)',
                  pointerEvents: 'none',
                  overflow: 'visible',
                  opacity: 0.55,
                }}
              >
                <g fill="none" stroke={tokens.accent} strokeWidth="2.5" strokeLinecap="round">
                  <path d="M 0 24 L 0 0 L 24 0" />
                  <path d="M 976 0 L 1000 0 L 1000 24" />
                  <path d="M 0 376 L 0 400 L 24 400" />
                  <path d="M 976 400 L 1000 400 L 1000 376" />
                </g>
              </svg>

              {/* 顶部标签与 REC 遥测胶囊 */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 14,
                  minWidth: 0,
                }}
              >
                <BentoPill
                  tokens={tokens}
                  text={spotlight.tag}
                  bg={tokens.accent}
                  fg={tokens.accentInk}
                  icon="target"
                  style={{ whiteSpace: 'normal', flexShrink: 1 }}
                />
                <BentoPill
                  tokens={tokens}
                  text={recLabel}
                  bg={tokens.vaultWellBg}
                  fg={tokens.darkPanelText}
                  borderColor={tokens.vaultWellBorder}
                  ledColor={tokens.danger}
                  ledGlow={tokens.dangerGlow}
                  mono
                  style={{ whiteSpace: 'normal', flexShrink: 1 }}
                />
              </div>

              {/* 焦点样本主标题 */}
              <div
                style={{
                  fontSize: 40,
                  fontWeight: 900,
                  color: tokens.darkPanelText,
                  lineHeight: 1.24,
                  minWidth: 0,
                  overflowWrap: 'anywhere',
                }}
              >
                {spotlight.title}
              </div>

              {/* 内凹量化读数槽 */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  padding: '14px 22px',
                  borderRadius: 16,
                  background: tokens.vaultWellBg,
                  border: `1px solid ${tokens.vaultWellBorder}`,
                  minWidth: 0,
                }}
              >
                <VectorIcon name="bolt" color={tokens.accent} size={26} />
                <div
                  style={{
                    fontSize: 38,
                    fontWeight: 900,
                    color: tokens.accent,
                    fontFamily: tokens.monoFamily,
                    lineHeight: 1.18,
                    minWidth: 0,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {spotlight.metric}
                </div>
              </div>
            </TitaniumVault>
          </div>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

SlideWallShot.displayName = 'SlideWallShot';
