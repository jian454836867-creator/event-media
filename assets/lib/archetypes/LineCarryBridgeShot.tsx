import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface LineCarryBridgeShotProps extends BaseArchetypeProps {
  /** 起点章节/阶段标签（如 "01 · 表面症状"） */
  readonly fromLabel: string;
  /** 终点章节/阶段标签（如 "02 · 底层机制"） */
  readonly toLabel: string;
  /** 下一章主标题 */
  readonly headline: string;
  /** 下一章副标题或导语 */
  readonly subheadline: string;
  /** 顶部连线推进起始帧（默认 20） */
  readonly carryFrame?: number;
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
 * 受控叙事母版：时间轴延展折框换幕（LineCarryBridgeShot · Optical Bento 3.0）
 * 顶部 TitaniumVault 双层发光光学推进导轨（fromLabel ──► toLabel）+ 下方激光折框描边包覆的 PaperChamber 章节主舱
 */
export const LineCarryBridgeShot: React.FC<LineCarryBridgeShotProps> = (props) => {
  const {
    shotId,
    theme,
    fromLabel,
    toLabel,
    headline,
    subheadline,
    carryFrame = 20,
  } = props;

  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  const headerP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const lineP = interpolate(frame, [carryFrame, carryFrame + 16], [0, 1], CLAMP_IN_OUT);
  const arriveP = interpolate(frame, [carryFrame + 12, carryFrame + 22], [0, 1], CLAMP_OUT);
  const foldP = interpolate(frame, [carryFrame + 14, carryFrame + 34], [0, 1], CLAMP_OUT);
  const cardP = interpolate(frame, [carryFrame + 18, carryFrame + 32], [0, 1], CLAMP_OUT);

  const perimeter = 2 * (1352 + 452);
  const strokeDashoffset = perimeter * (1 - foldP);
  const headlineSize = headline.length > 24 ? 44 : 56;
  const arrived = arriveP > 0.4;

  return (
    <ArchetypeStage {...props} hideHeader component="LineCarryBridgeShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={116} bottom={180} padX={80}>
        <BentoChassis
          tokens={tokens}
          padding={14}
          gap={14}
          style={{
            width: '88%',
            maxWidth: 1340,
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
            opacity: headerP,
          }}
        >
          {/* 顶部 TitaniumVault 双层发光光学导轨 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            borderRadius={22}
            style={{
              padding: '18px 26px',
              flexShrink: 0,
              transform: `translateY(${((1 - headerP) * 12).toFixed(2)}px)`,
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr) 240px minmax(0, 1fr)',
                alignItems: 'center',
                gap: 18,
                minWidth: 0,
              }}
            >
              {/* 起点舱 */}
              <div
                style={{
                  padding: '10px 18px',
                  borderRadius: 14,
                  background: tokens.vaultWellBg,
                  border: `1px solid ${tokens.vaultWellBorder}`,
                  color: tokens.textSecondary,
                  fontSize: 26,
                  fontWeight: 800,
                  fontFamily: tokens.monoFamily,
                  lineHeight: 1.2,
                  textAlign: 'center',
                  minWidth: 0,
                  overflowWrap: 'anywhere',
                }}
              >
                {fromLabel}
              </div>

              {/* 双层发光光学导轨与游标 */}
              <div
                aria-hidden="true"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', opacity: 0.45 }}>
                  {Array.from({ length: 13 }, (_, i) => (
                    <span
                      key={`rail-tick-${i}`}
                      style={{
                        width: 1.5,
                        height: i % 3 === 0 ? 8 : 4,
                        background: tokens.registrationTick,
                      }}
                    />
                  ))}
                </div>
                <div
                  style={{
                    position: 'relative',
                    height: 8,
                    borderRadius: 999,
                    background: tokens.vaultWellBg,
                    border: `1px solid ${tokens.vaultWellBorder}`,
                  }}
                >
                  <div
                    style={{
                      width: `${(lineP * 100).toFixed(2)}%`,
                      height: '100%',
                      borderRadius: 999,
                      background: `linear-gradient(90deg, ${tokens.info}, ${tokens.accent})`,
                      boxShadow: `0 0 14px ${tokens.accentGlow}`,
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      top: '50%',
                      left: `${(lineP * 100).toFixed(2)}%`,
                      transform: 'translate(-50%, -50%)',
                      width: 16,
                      height: 16,
                      borderRadius: 999,
                      background: tokens.accent,
                      border: `3px solid ${tokens.darkPanelBg}`,
                      boxShadow: `0 0 14px ${tokens.accentGlow}`,
                      opacity: lineP > 0.02 ? 1 : 0,
                    }}
                  />
                </div>
              </div>

              {/* 终点激活舱 */}
              <div
                style={{
                  padding: '10px 18px',
                  borderRadius: 14,
                  background: arrived ? tokens.accent : tokens.vaultWellBg,
                  border: `1px solid ${arrived ? tokens.accent : tokens.vaultWellBorder}`,
                  boxShadow: arrived ? `0 0 18px ${tokens.accentSoft}` : undefined,
                  color: arrived ? tokens.accentInk : tokens.darkPanelMuted,
                  fontSize: 26,
                  fontWeight: 900,
                  fontFamily: tokens.monoFamily,
                  lineHeight: 1.2,
                  textAlign: 'center',
                  minWidth: 0,
                  overflowWrap: 'anywhere',
                }}
              >
                {toLabel}
              </div>
            </div>
          </TitaniumVault>

          {/* 下方 PaperChamber 点阵章节主舱 + 沿周折转激光外框 */}
          <PaperChamber
            tokens={tokens}
            dots
            borderRadius={24}
            style={{
              padding: '34px 48px',
              justifyContent: 'center',
              gap: 18,
              opacity: interpolate(foldP, [0, 0.25], [0.22, 1], CLAMP_OUT),
            }}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 1360 460"
              preserveAspectRatio="none"
              style={{
                position: 'absolute',
                inset: 6,
                width: 'calc(100% - 12px)',
                height: 'calc(100% - 12px)',
                pointerEvents: 'none',
                overflow: 'visible',
              }}
            >
              <rect
                x="4"
                y="4"
                width="1352"
                height="452"
                rx="20"
                ry="20"
                fill="none"
                stroke={tokens.accent}
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={perimeter}
                strokeDashoffset={strokeDashoffset}
              />
            </svg>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                minWidth: 0,
                opacity: cardP,
                transform: `translateY(${((1 - cardP) * 14).toFixed(2)}px)`,
              }}
            >
              <VectorIcon name="arrowRight" color={tokens.accent} size={26} />
              <span
                style={{
                  fontSize: 27,
                  fontWeight: 900,
                  color: tokens.info,
                  fontFamily: tokens.monoFamily,
                  lineHeight: 1.2,
                  minWidth: 0,
                  overflowWrap: 'anywhere',
                }}
              >
                {toLabel}
              </span>
            </div>

            <div
              style={{
                fontSize: headlineSize,
                fontWeight: 900,
                lineHeight: 1.22,
                color: paperInk,
                letterSpacing: '-0.02em',
                opacity: cardP,
                transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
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
                opacity: cardP,
                transform: `translateY(${((1 - cardP) * 18).toFixed(2)}px)`,
                minWidth: 0,
                overflowWrap: 'anywhere',
              }}
            >
              {subheadline}
            </div>
          </PaperChamber>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

LineCarryBridgeShot.displayName = 'LineCarryBridgeShot';
