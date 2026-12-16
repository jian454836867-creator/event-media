import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface PushStackBridgeShotProps extends BaseArchetypeProps {
  /** 上一章标签（如 "CH 01 · 现象"） */
  readonly prevTag: string;
  /** 上一章标题 */
  readonly prevTitle: string;
  /** 下一章标签（如 "CH 02 · 机制"） */
  readonly nextTag: string;
  /** 下一章主标题 */
  readonly nextTitle: string;
  /** 下一章副标题或导语 */
  readonly nextSubtitle: string;
  /** 下一章主卡自底部推入的起始帧（默认 26） */
  readonly pushFrame?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const CLAMP_IN_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.inOut(Easing.cubic),
} as const;

/**
 * 受控叙事母版：章节底部推入换幕（PushStackBridgeShot · Optical Bento 3.0）
 * BentoChassis + 双侧发光光学推进导轨：上一章 PaperChamber 被自底上推的 TitaniumVault 顶至顶部退景归档位，新章节金库主舱居中锁位
 */
export const PushStackBridgeShot: React.FC<PushStackBridgeShotProps> = (props) => {
  const {
    shotId,
    theme,
    prevTag,
    prevTitle,
    nextTag,
    nextTitle,
    nextSubtitle,
    pushFrame = 26,
  } = props;

  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  const introP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const pushP = interpolate(frame, [pushFrame, pushFrame + 22], [0, 1], CLAMP_IN_OUT);
  const subP = interpolate(frame, [pushFrame + 10, pushFrame + 24], [0, 1], CLAMP_OUT);

  const prevOffsetY = (1 - pushP) * 96 + (1 - introP) * 16;
  const prevTitleSize = interpolate(pushP, [0, 1], [44, 28]);
  const prevDim = interpolate(pushP, [0, 1], [1, 0.78]);

  const nextOpacity = interpolate(pushP, [0.05, 0.48], [0, 1], CLAMP_OUT);
  const nextTranslateY = (1 - pushP) * 140;
  const nextTitleSize = nextTitle.length > 24 ? 46 : 56;

  return (
    <ArchetypeStage {...props} hideHeader component="PushStackBridgeShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={120} bottom={180} padX={80}>
        <BentoChassis
          tokens={tokens}
          padding={14}
          gap={14}
          style={{
            position: 'relative',
            width: '88%',
            maxWidth: 1340,
            height: 'auto',
            minHeight: 380,
            maxHeight: '100%',
            overflow: pushP < 0.99 ? 'hidden' : 'visible',
            opacity: introP,
          }}
        >
          {/* 左侧双层发光光学推进导轨 */}
          <div
            aria-hidden="true"
            style={{
              position: 'relative',
              width: 18,
              flexShrink: 0,
              borderRadius: 999,
              background: tokens.darkPanelBg,
              border: `1px solid ${tokens.darkPanelBorder}`,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'flex-end',
              padding: 3,
              boxSizing: 'border-box',
            }}
          >
            <div
              style={{
                width: '100%',
                height: `${(18 + pushP * 82).toFixed(1)}%`,
                borderRadius: 999,
                background: `linear-gradient(180deg, ${tokens.accent} 0%, ${tokens.info} 100%)`,
                boxShadow: `0 0 14px ${tokens.accentGlow}`,
              }}
            />
          </div>

          {/* 中央叠推双舱区 */}
          <div
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            {/* 上一章 PaperChamber（开场居中，随后被向上推入顶部退景归档槽） */}
            <PaperChamber
              tokens={tokens}
              dots
              borderRadius={20}
              style={{
                padding: pushP > 0.6 ? '14px 26px' : '24px 32px',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 18,
                flexShrink: 0,
                opacity: prevDim,
                transform: `translateY(${prevOffsetY.toFixed(2)}px)`,
                zIndex: 1,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 16,
                  minWidth: 0,
                  flex: 1,
                }}
              >
                <span
                  style={{
                    padding: '6px 16px',
                    borderRadius: 999,
                    background: tokens.recessedWellBg,
                    border: `1px solid ${tokens.surfaceBorder}`,
                    color: paperMuted,
                    fontSize: 26,
                    fontWeight: 800,
                    fontFamily: tokens.monoFamily,
                    lineHeight: 1.15,
                    flexShrink: 0,
                  }}
                >
                  {prevTag}
                </span>
                <div
                  style={{
                    fontSize: Number(prevTitleSize.toFixed(1)),
                    fontWeight: 900,
                    lineHeight: 1.22,
                    color: paperInk,
                    minWidth: 0,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {prevTitle}
                </div>
              </div>
              <VectorIcon name="up" color={paperMuted} size={24} />
            </PaperChamber>

            {/* 下一章 TitaniumVault 主舱（自底部强势上推接管舞台） */}
            {nextOpacity > 0.01 && (
              <TitaniumVault
                tokens={tokens}
                topBeamColor={tokens.accent}
                topBeamGlow={tokens.accentGlow}
                glowColor={tokens.accentSoft}
                borderColor={tokens.accent}
                watermark="NEXT"
                borderRadius={24}
                style={{
                  padding: '28px 42px',
                  justifyContent: 'center',
                  gap: 18,
                  opacity: nextOpacity,
                  transform: `translateY(${nextTranslateY.toFixed(2)}px)`,
                  zIndex: 2,
                }}
              >
                {/* 左侧强调激光竖脊 */}
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 28,
                    bottom: 28,
                    width: 6,
                    borderTopRightRadius: 6,
                    borderBottomRightRadius: 6,
                    background: tokens.accent,
                    boxShadow: `0 0 16px ${tokens.accentGlow}`,
                  }}
                />

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 16,
                    minWidth: 0,
                  }}
                >
                  <BentoPill
                    tokens={tokens}
                    text={nextTag}
                    bg={tokens.accent}
                    fg={tokens.accentInk}
                    icon="bolt"
                    mono
                    style={{ whiteSpace: 'normal', flexShrink: 1 }}
                  />
                  <div
                    aria-hidden="true"
                    style={{
                      width: `${(48 + pushP * 110).toFixed(1)}px`,
                      height: 4,
                      borderRadius: 999,
                      background: `linear-gradient(90deg, ${tokens.accent}, transparent)`,
                      flexShrink: 0,
                    }}
                  />
                </div>

                <div
                  style={{
                    fontSize: nextTitleSize,
                    fontWeight: 900,
                    lineHeight: 1.2,
                    color: tokens.darkPanelText,
                    letterSpacing: '-0.02em',
                    minWidth: 0,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {nextTitle}
                </div>

                <div
                  aria-hidden="true"
                  style={{
                    width: '100%',
                    height: 1,
                    background: tokens.vaultWellBorder,
                  }}
                />

                <div
                  style={{
                    fontSize: 31,
                    fontWeight: 700,
                    lineHeight: 1.38,
                    color: tokens.textSecondary,
                    opacity: subP,
                    transform: `translateY(${((1 - subP) * 12).toFixed(2)}px)`,
                    minWidth: 0,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {nextSubtitle}
                </div>
              </TitaniumVault>
            )}
          </div>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

PushStackBridgeShot.displayName = 'PushStackBridgeShot';
