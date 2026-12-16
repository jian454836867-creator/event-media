import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault } from './bento';
import type { BaseArchetypeProps } from './types';

export interface IrisMatchBridgeShotProps extends BaseArchetypeProps {
  /** 中心圆形徽章核心数字或短标识（如 "02" / "38%"） */
  readonly ringMetric: string;
  /** 展开后的章节标签（如 "CHAPTER 02 · 机制拆解"） */
  readonly chapterTag: string;
  /** 展开后的主标题 */
  readonly headline: string;
  /** 展开后的副标题或导语 */
  readonly subheadline: string;
  /** 圆环展开为宽幅展示卡的起始帧（默认 24） */
  readonly expandFrame?: number;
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

const DEGREE_TICKS = Array.from({ length: 24 }, (_, i) => i * 15);

/**
 * 受控叙事母版：圆形虹膜匹配展开换幕（IrisMatchBridgeShot · Optical Bento 3.0）
 * 中心精密刻度光圈亮相 → 至 expandFrame 展开为 BentoChassis（左 TitaniumVault 刻度光圈舱 × 右 PaperChamber 点阵章节主舱）
 */
export const IrisMatchBridgeShot: React.FC<IrisMatchBridgeShotProps> = (props) => {
  const {
    shotId,
    theme,
    ringMetric,
    chapterTag,
    headline,
    subheadline,
    expandFrame = 24,
  } = props;

  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  const ringDrawP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const expandP = interpolate(frame, [expandFrame, expandFrame + 24], [0, 1], CLAMP_IN_OUT);
  const contentP = interpolate(frame, [expandFrame + 10, expandFrame + 26], [0, 1], CLAMP_OUT);

  const isExpanded = expandP > 0.36;
  const soloOpacity = interpolate(expandP, [0, 0.38], [1, 0], CLAMP_OUT) * ringDrawP;

  const rSolo = 132;
  const circumSolo = 2 * Math.PI * rSolo;
  const dashOffsetSolo = circumSolo * (1 - ringDrawP);

  const rPod = 92;
  const circumPod = 2 * Math.PI * rPod;
  const dashOffsetPod = circumPod * (1 - contentP);

  const headlineSize = headline.length > 24 ? 44 : 54;
  const podMetricSize = ringMetric.length > 6 ? 34 : 50;

  return (
    <ArchetypeStage {...props} hideHeader component="IrisMatchBridgeShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={120} bottom={180} padX={80}>
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            minWidth: 0,
            minHeight: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {/* 阶段一：独立居中 TitaniumVault 精密刻度光圈徽章 */}
          {soloOpacity > 0.01 && (
            <TitaniumVault
              tokens={tokens}
              glowColor={tokens.accentSoft}
              borderColor={tokens.accent}
              borderRadius={180}
              style={{
                position: 'absolute',
                width: 340,
                height: 340,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: soloOpacity,
                zIndex: 4,
              }}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 340 340"
                width="340"
                height="340"
                style={{
                  position: 'absolute',
                  inset: 0,
                  overflow: 'visible',
                }}
              >
                {DEGREE_TICKS.map((deg) => {
                  const rad = (deg * Math.PI) / 180;
                  const r1 = deg % 45 === 0 ? 148 : 153;
                  const r2 = 160;
                  return (
                    <line
                      key={`solo-tick-${deg}`}
                      x1={170 + Math.cos(rad) * r1}
                      y1={170 + Math.sin(rad) * r1}
                      x2={170 + Math.cos(rad) * r2}
                      y2={170 + Math.sin(rad) * r2}
                      stroke={deg % 45 === 0 ? tokens.accent : tokens.registrationTick}
                      strokeWidth={deg % 45 === 0 ? 2.5 : 1.5}
                    />
                  );
                })}
                <circle
                  cx="170"
                  cy="170"
                  r={rSolo}
                  fill="none"
                  stroke={tokens.vaultWellBorder}
                  strokeWidth="5"
                />
                <circle
                  cx="170"
                  cy="170"
                  r={rSolo}
                  fill="none"
                  stroke={tokens.accent}
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={circumSolo}
                  strokeDashoffset={dashOffsetSolo}
                  transform="rotate(-90 170 170)"
                />
              </svg>
              <div
                style={{
                  fontSize: ringMetric.length > 5 ? 44 : 68,
                  fontWeight: 900,
                  color: tokens.darkPanelText,
                  fontFamily: tokens.monoFamily,
                  lineHeight: 1.1,
                  textAlign: 'center',
                  padding: '0 24px',
                  maxWidth: '100%',
                  overflowWrap: 'anywhere',
                }}
              >
                {ringMetric}
              </div>
            </TitaniumVault>
          )}

          {/* 阶段二：展开后的 BentoChassis（左 TitaniumVault 刻度光圈舱 × 右 PaperChamber 章节主舱） */}
          {isExpanded && (
            <BentoChassis
              tokens={tokens}
              padding={14}
              gap={16}
              style={{
                width: `${interpolate(expandP, [0.36, 1], [62, 88], CLAMP_OUT).toFixed(1)}%`,
                maxWidth: 1340,
                height: 390,
                maxHeight: '100%',
                opacity: interpolate(expandP, [0.36, 0.72], [0, 1], CLAMP_OUT),
              }}
            >
              {/* 左舱：TitaniumVault 精密刻度光圈舱 */}
              <TitaniumVault
                tokens={tokens}
                topBeamColor={tokens.accent}
                topBeamGlow={tokens.accentGlow}
                glowColor={tokens.accentSoft}
                borderColor={`color-mix(in srgb, ${tokens.accent} 52%, ${tokens.vaultBorder})`}
                borderRadius={24}
                style={{
                  flex: '0 0 32%',
                  padding: '24px 24px',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <div
                  style={{
                    position: 'relative',
                    width: 236,
                    height: 236,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 236 236"
                    width="236"
                    height="236"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      overflow: 'visible',
                    }}
                  >
                    {DEGREE_TICKS.map((deg) => {
                      const rad = (deg * Math.PI) / 180;
                      const r1 = deg % 45 === 0 ? 104 : 108;
                      const r2 = 114;
                      return (
                        <line
                          key={`pod-tick-${deg}`}
                          x1={118 + Math.cos(rad) * r1}
                          y1={118 + Math.sin(rad) * r1}
                          x2={118 + Math.cos(rad) * r2}
                          y2={118 + Math.sin(rad) * r2}
                          stroke={deg % 45 === 0 ? tokens.accent : tokens.vaultWellBorder}
                          strokeWidth={deg % 45 === 0 ? 2.4 : 1.4}
                        />
                      );
                    })}
                    <circle
                      cx="118"
                      cy="118"
                      r={rPod}
                      fill={tokens.vaultWellBg}
                      stroke={tokens.vaultWellBorder}
                      strokeWidth="3"
                    />
                    <circle
                      cx="118"
                      cy="118"
                      r={rPod}
                      fill="none"
                      stroke={tokens.accent}
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={circumPod}
                      strokeDashoffset={dashOffsetPod}
                      transform="rotate(-90 118 118)"
                    />
                  </svg>
                  <div
                    style={{
                      fontSize: podMetricSize,
                      fontWeight: 900,
                      color: tokens.accent,
                      fontFamily: tokens.monoFamily,
                      lineHeight: 1.12,
                      textAlign: 'center',
                      maxWidth: 164,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {ringMetric}
                  </div>
                </div>
              </TitaniumVault>

              {/* 右舱：PaperChamber 点阵章节导语主舱 */}
              <PaperChamber
                tokens={tokens}
                dots
                borderColor={`color-mix(in srgb, ${tokens.accent} 52%, ${tokens.surfaceBorder})`}
                borderRadius={24}
                style={{
                  flex: '1 1 68%',
                  padding: '34px 46px',
                  justifyContent: 'center',
                  gap: 18,
                  opacity: contentP,
                  transform: `translateY(${((1 - contentP) * 16).toFixed(2)}px)`,
                }}
              >
                <BentoPill
                  tokens={tokens}
                  text={chapterTag}
                  bg={tokens.accent}
                  fg={tokens.accentInk}
                  icon="target"
                  mono
                  style={{ alignSelf: 'flex-start', whiteSpace: 'normal', flexShrink: 1 }}
                />

                <div
                  style={{
                    fontSize: headlineSize,
                    fontWeight: 900,
                    lineHeight: 1.22,
                    color: paperInk,
                    letterSpacing: '-0.02em',
                    minWidth: 0,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {headline}
                </div>

                <div
                  style={{
                    fontSize: 31,
                    fontWeight: 700,
                    lineHeight: 1.38,
                    color: paperMuted,
                    minWidth: 0,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {subheadline}
                </div>
              </PaperChamber>
            </BentoChassis>
          )}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

IrisMatchBridgeShot.displayName = 'IrisMatchBridgeShot';
