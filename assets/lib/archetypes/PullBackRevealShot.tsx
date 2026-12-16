import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export type PullBackRevealVariant = 'reveal' | 'isolate';

export interface PullBackContextItem {
  /** 周边背景项标签（建议 <= 12 字） */
  readonly label: string;
  /** 周边背景项数值/结论（建议 <= 14 字符） */
  readonly value: string;
}

export interface PullBackRevealShotProps extends BaseArchetypeProps {
  /** 叙事变体：reveal（先紧盯焦点再拉远露全貌）| isolate（全貌先现再压暗周边锁定焦点） */
  readonly variant?: PullBackRevealVariant;
  /** 中央焦点主数字或核心指标（建议 <= 12 字符） */
  readonly focusMetric: string;
  /** 中央焦点说明文字（建议 <= 22 字） */
  readonly focusLabel: string;
  /** 3–4 条周边背景对照卡 */
  readonly contextItems: readonly PullBackContextItem[];
  /** 拉远揭示 / 周边压暗隔离的触发帧（默认 28） */
  readonly revealFrame?: number;
  /** 底部结论药丸（可选） */
  readonly verdict?: string;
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

const CLAMP_LINEAR = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
} as const;

/**
 * 受控叙事母版：拉远全景揭示 / 周边压暗隔离（PullBackRevealShot · Optical Bento 3.0）
 * 左侧虚线隔离 PaperChamber 锁定“局部表象指标” × 右侧 TitaniumVault 全景账本暗舱揭露完整拆解明细与最终定论
 */
export const PullBackRevealShot: React.FC<PullBackRevealShotProps> = (props) => {
  const {
    shotId,
    theme,
    variant = 'reveal',
    focusMetric,
    focusLabel,
    contextItems,
    revealFrame = 28,
    verdict,
  } = props;

  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const safeReveal = Math.max(12, revealFrame);
  const entryP = interpolate(frame, [0, 10], [0, 1], CLAMP_OUT);
  const phaseP = interpolate(frame, [safeReveal, safeReveal + 18], [0, 1], CLAMP_IN_OUT);
  const verdictP = interpolate(frame, [safeReveal + 12, safeReveal + 22], [0, 1], CLAMP_OUT);

  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  const visibleItems = contextItems.slice(0, 4);

  const focusScale =
    variant === 'reveal'
      ? interpolate(phaseP, [0, 1], [1.04, 1], CLAMP_LINEAR)
      : interpolate(phaseP, [0, 1], [1, 1.04], CLAMP_LINEAR);

  const bracketOpacity =
    variant === 'isolate'
      ? interpolate(phaseP, [0.1, 0.9], [0.35, 1], CLAMP_LINEAR)
      : interpolate(phaseP, [0, 0.9], [1, 0.55], CLAMP_LINEAR);

  const verdictOpacity =
    variant === 'isolate'
      ? interpolate(frame, [safeReveal + 6, safeReveal + 18], [0.6, 1], CLAMP_OUT) * entryP
      : verdictP;

  return (
    <ArchetypeStage {...props} component="PullBackRevealShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
        <BentoChassis
          tokens={tokens}
          padding={12}
          gap={14}
          style={{ opacity: entryP }}
        >
          {/* 左舱：虚线隔离 PaperChamber 锁定局部表象指标 */}
          <PaperChamber
            tokens={tokens}
            dots
            borderColor={`color-mix(in srgb, ${tokens.accent} 54%, ${tokens.surfaceBorder})`}
            borderRadius={22}
            style={{
              flex: '0 0 38%',
              padding: '24px 26px',
              justifyContent: 'space-between',
              gap: 16,
            }}
          >
            <div
              aria-hidden="true"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '6px 14px',
                  borderRadius: 999,
                  background: tokens.recessedWellBg,
                  color: paperMuted,
                  fontSize: 22,
                  fontWeight: 800,
                  fontFamily: tokens.monoFamily,
                }}
              >
                <VectorIcon name="search" color={tokens.accent} size={20} />
                FOCUS SAMPLE
              </span>
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 999,
                  background: tokens.accent,
                  boxShadow: `0 0 10px ${tokens.accentGlow}`,
                }}
              />
            </div>

            {/* 虚线隔离取景核 */}
            <div
              style={{
                position: 'relative',
                flex: 1,
                minHeight: 0,
                minWidth: 0,
                borderRadius: 18,
                border: `2px dashed color-mix(in srgb, ${tokens.accent} 75%, ${tokens.surfaceBorder})`,
                background: tokens.recessedWellBg,
                padding: '22px 24px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 14,
                transform: `scale(${focusScale.toFixed(4)})`,
                transformOrigin: 'center center',
              }}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 400 260"
                preserveAspectRatio="none"
                style={{
                  position: 'absolute',
                  inset: -6,
                  width: 'calc(100% + 12px)',
                  height: 'calc(100% + 12px)',
                  pointerEvents: 'none',
                  overflow: 'visible',
                  opacity: bracketOpacity,
                }}
              >
                <g fill="none" stroke={tokens.accent} strokeWidth="3.5" strokeLinecap="round">
                  <path d="M 4 28 L 4 4 L 28 4" />
                  <path d="M 372 4 L 396 4 L 396 28" />
                  <path d="M 4 232 L 4 256 L 28 256" />
                  <path d="M 372 256 L 396 256 L 396 232" />
                </g>
              </svg>

              <div
                style={{
                  fontSize: 64,
                  fontWeight: 900,
                  lineHeight: 1.08,
                  letterSpacing: '-0.025em',
                  color: paperInk,
                  fontFamily: tokens.latinFamily,
                  fontVariantNumeric: 'tabular-nums',
                  textAlign: 'center',
                  maxWidth: '100%',
                  overflowWrap: 'anywhere',
                }}
              >
                {focusMetric}
              </div>

              <div
                style={{
                  fontSize: 29,
                  fontWeight: 800,
                  lineHeight: 1.3,
                  color: paperMuted,
                  textAlign: 'center',
                  maxWidth: '100%',
                  overflowWrap: 'anywhere',
                }}
              >
                {focusLabel}
              </div>
            </div>
          </PaperChamber>

          {/* 右舱：TitaniumVault 全景账本暗舱揭露拆解明细与最终定论 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            watermark="FULL"
            borderRadius={22}
            style={{
              flex: '1 1 62%',
              padding: '24px 28px',
              justifyContent: 'space-between',
              gap: 16,
            }}
          >
            <div
              aria-hidden="true"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingBottom: 10,
                borderBottom: `1px solid ${tokens.vaultWellBorder}`,
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  fontSize: 20,
                  fontWeight: 800,
                  fontFamily: tokens.monoFamily,
                  color: tokens.darkPanelMuted,
                  letterSpacing: '0.08em',
                }}
              >
                <VectorIcon name="layers" color={tokens.accent} size={20} />
                PANORAMIC LEDGER BREAKDOWN
              </span>
            </div>

            {/* 2×2 全景拆解账本矩阵 */}
            <div
              style={{
                flex: 1,
                minHeight: 0,
                minWidth: 0,
                display: 'grid',
                gridTemplateColumns: visibleItems.length <= 1 ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))',
                gap: 14,
                alignItems: 'stretch',
              }}
            >
              {visibleItems.map((item, idx) => {
                const itemRevealP = interpolate(
                  frame,
                  [safeReveal + idx * 3, safeReveal + 14 + idx * 3],
                  [0, 1],
                  CLAMP_OUT,
                );

                const itemOpacity =
                  variant === 'reveal'
                    ? itemRevealP
                    : interpolate(phaseP, [0, 1], [1, 0.44], CLAMP_LINEAR);

                const itemTranslateY =
                  variant === 'reveal'
                    ? (1 - itemRevealP) * 20
                    : phaseP * 4;

                const spanFull = visibleItems.length === 3 && idx === 2;
                const indexText = String(idx + 1).padStart(2, '0');

                return (
                  <div
                    key={`ctx-${idx}-${item.label}`}
                    style={{
                      gridColumn: spanFull ? '1 / -1' : undefined,
                      minWidth: 0,
                      minHeight: 0,
                      borderRadius: 16,
                      background: tokens.vaultWellBg,
                      border: `1px solid ${tokens.vaultWellBorder}`,
                      padding: '16px 20px',
                      boxSizing: 'border-box',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: 8,
                      opacity: itemOpacity,
                      transform: `translateY(${itemTranslateY.toFixed(2)}px)`,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 26,
                          fontWeight: 800,
                          fontFamily: tokens.monoFamily,
                          color: tokens.accent,
                          lineHeight: 1.15,
                        }}
                      >
                        {indexText}
                      </span>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 24,
                          height: 4,
                          borderRadius: 999,
                          background: tokens.accentSoft,
                        }}
                      />
                    </div>

                    <div
                      style={{
                        fontSize: 36,
                        fontWeight: 900,
                        lineHeight: 1.14,
                        color: tokens.darkPanelText,
                        fontFamily: tokens.latinFamily,
                        fontVariantNumeric: 'tabular-nums',
                        minWidth: 0,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {item.value}
                    </div>

                    <div
                      style={{
                        fontSize: 27,
                        fontWeight: 700,
                        lineHeight: 1.28,
                        color: tokens.textSecondary,
                        minWidth: 0,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {item.label}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 底部最终定论高光舱 */}
            {verdict && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  padding: '14px 22px',
                  borderRadius: 16,
                  background: tokens.accent,
                  color: tokens.accentInk,
                  boxShadow: `0 0 24px ${tokens.accentSoft}`,
                  opacity: verdictOpacity,
                  transform: `translateY(${((1 - verdictOpacity) * 14).toFixed(2)}px)`,
                  flexShrink: 0,
                  minWidth: 0,
                }}
              >
                <VectorIcon name="bolt" color={tokens.accentInk} size={26} />
                <div
                  style={{
                    fontSize: 28,
                    fontWeight: 900,
                    lineHeight: 1.28,
                    color: tokens.accentInk,
                    minWidth: 0,
                    flex: 1,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {verdict}
                </div>
              </div>
            )}
          </TitaniumVault>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

PullBackRevealShot.displayName = 'PullBackRevealShot';
