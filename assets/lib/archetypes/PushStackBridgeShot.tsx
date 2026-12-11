import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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
 * 受控叙事母版：章节底部推入换幕（PushStackBridgeShot）
 * 上一章卡稳态驻留 → 到达 pushFrame 时下一章带强调竖条的主卡自底部上推，将旧卡平滑顶出并居中锁位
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

  const cardBg = tokens.preferLightSurface ? tokens.paperBg : tokens.surfaceAltBg;
  const cardInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const cardMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  const introP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const pushP = interpolate(frame, [pushFrame, pushFrame + 22], [0, 1], CLAMP_IN_OUT);
  const subP = interpolate(frame, [pushFrame + 10, pushFrame + 24], [0, 1], CLAMP_OUT);

  const prevOpacity = introP * interpolate(pushP, [0, 0.72], [1, 0], CLAMP_OUT);
  const prevTranslateY = (1 - introP) * 28 - pushP * 260;
  const prevScale = 1 - pushP * 0.05;

  const nextOpacity = interpolate(pushP, [0.04, 0.45], [0, 1], CLAMP_OUT);
  const nextTranslateY = (1 - pushP) * 340;
  const nextScale = 0.96 + pushP * 0.04;

  const showPrev = prevOpacity > 0.01;
  const showNext = nextOpacity > 0.01;

  return (
    <ArchetypeStage {...props} hideHeader component="PushStackBridgeShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={120} bottom={180} padX={110}>
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {/* 上一章章节卡（推入开始后向上滑出并卸载） */}
          {showPrev && (
            <div
              style={{
                position: 'absolute',
                width: '100%',
                maxWidth: 1220,
                borderRadius: 24,
                background: tokens.darkPanelBg,
                border: `2px solid ${tokens.darkPanelBorder}`,
                boxShadow: tokens.shadowMd,
                padding: '48px 56px',
                display: 'flex',
                flexDirection: 'column',
                gap: 20,
                opacity: prevOpacity,
                transform: `translateY(${prevTranslateY.toFixed(2)}px) scale(${prevScale.toFixed(3)})`,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                }}
              >
                <span
                  style={{
                    padding: '8px 20px',
                    borderRadius: 999,
                    background: `color-mix(in srgb, ${tokens.darkPanelText} 12%, transparent)`,
                    color: tokens.darkPanelMuted,
                    fontSize: 28,
                    fontWeight: 800,
                    letterSpacing: '0.06em',
                    fontFamily: tokens.monoFamily,
                  }}
                >
                  {prevTag}
                </span>
              </div>
              <div
                style={{
                  fontSize: 54,
                  fontWeight: 900,
                  lineHeight: 1.25,
                  color: tokens.darkPanelText,
                  letterSpacing: '-0.02em',
                }}
              >
                {prevTitle}
              </div>
            </div>
          )}

          {/* 下一章编辑部主卡（自底部物理上推并锁位居中） */}
          {showNext && (
            <div
              style={{
                position: 'relative',
                width: '100%',
                maxWidth: 1340,
                borderRadius: 28,
                background: cardBg,
                border: `2px solid ${tokens.surfaceBorder}`,
                boxShadow: tokens.shadowLg,
                display: 'flex',
                alignItems: 'stretch',
                opacity: nextOpacity,
                transform: `translateY(${nextTranslateY.toFixed(2)}px) scale(${nextScale.toFixed(3)})`,
              }}
            >
              {/* 左侧强调竖条 */}
              <div
                aria-hidden="true"
                style={{
                  width: 16,
                  flexShrink: 0,
                  borderTopLeftRadius: 26,
                  borderBottomLeftRadius: 26,
                  background: tokens.accent,
                }}
              />

              <div
                style={{
                  flex: 1,
                  padding: '52px 60px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  gap: 24,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 16,
                  }}
                >
                  <span
                    style={{
                      padding: '10px 24px',
                      borderRadius: 999,
                      background: tokens.accent,
                      color: tokens.accentInk,
                      fontSize: 28,
                      fontWeight: 900,
                      letterSpacing: '0.06em',
                      fontFamily: tokens.monoFamily,
                    }}
                  >
                    {nextTag}
                  </span>
                  <div
                    aria-hidden="true"
                    style={{
                      width: `${(48 + pushP * 112).toFixed(1)}px`,
                      height: 6,
                      borderRadius: 3,
                      background: `linear-gradient(90deg, ${tokens.accent}, transparent)`,
                    }}
                  />
                </div>

                <div
                  style={{
                    fontSize: 64,
                    fontWeight: 900,
                    lineHeight: 1.2,
                    color: cardInk,
                    letterSpacing: '-0.02em',
                  }}
                >
                  {nextTitle}
                </div>

                <div
                  aria-hidden="true"
                  style={{
                    width: '100%',
                    height: 2,
                    background: `color-mix(in srgb, ${cardInk} 12%, transparent)`,
                  }}
                />

                <div
                  style={{
                    fontSize: 34,
                    fontWeight: 600,
                    lineHeight: 1.45,
                    color: cardMuted,
                    opacity: subP,
                    transform: `translateY(${((1 - subP) * 14).toFixed(2)}px)`,
                  }}
                >
                  {nextSubtitle}
                </div>
              </div>
            </div>
          )}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

PushStackBridgeShot.displayName = 'PushStackBridgeShot';
