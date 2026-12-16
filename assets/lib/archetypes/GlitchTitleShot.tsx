import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, TitaniumVault } from './bento';
import type { BaseArchetypeProps } from './types';

export interface GlitchTitleShotProps extends BaseArchetypeProps {
  /** 信号频道眉题（如 ">> SIGNAL · CH-01"） */
  readonly signalKicker?: string;
  /** 超大故障主标题（建议 <= 8 字） */
  readonly headline: string;
  /** 副标题说明 */
  readonly subheadline: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 27：青/洋红像散故障标题（GlitchTitleShot · Optical Bento 3.0）
 * BentoChassis + 深黑钛宽银幕暗舱 + 精密水平扫描细线 + 锐利青红光学微像散主标题与信号遥测眉栏
 */
export const GlitchTitleShot: React.FC<GlitchTitleShotProps> = (props) => {
  const { shotId, theme, signalKicker = '>> SIGNAL · ALERT', headline, subheadline } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const p = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const decay = frame < 18 ? Math.max(0, 1 - frame / 18) : 0;
  const shiftX = Math.sin(frame * 2.9) * 9 * decay;

  const headlineSize = headline.length > 16 ? 68 : headline.length > 9 ? 90 : 116;

  return (
    <ArchetypeStage {...props} component="GlitchTitleShot" contractProps={props} hideHeader>
      <ShotFrame shotId={shotId} layout="single" top={132} bottom={180} padX={84}>
        <BentoChassis
          tokens={tokens}
          padding={14}
          style={{
            width: '86%',
            maxWidth: 1260,
            height: 'auto',
            maxHeight: '100%',
            opacity: p,
          }}
        >
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.glitchRed}
            topBeamGlow={tokens.dangerGlow}
            glowColor={tokens.dangerSoft}
            borderColor={`color-mix(in srgb, ${tokens.glitchCyan} 34%, ${tokens.vaultBorder})`}
            borderRadius={24}
            style={{
              width: '100%',
              padding: '32px 52px',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              gap: 26,
            }}
          >
            {/* 精密水平光学扫描细线层 */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                backgroundImage: `repeating-linear-gradient(180deg, transparent 0px, transparent 5px, ${tokens.gridLine} 5px, ${tokens.gridLine} 6px)`,
                pointerEvents: 'none',
                opacity: 0.72,
              }}
            />

            {/* 青红双色微像散激光边线装饰 */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: 36,
                bottom: 0,
                width: 180,
                height: 2,
                background: tokens.glitchCyan,
                boxShadow: `0 0 14px ${tokens.infoGlow}`,
                pointerEvents: 'none',
              }}
            />

            {/* 顶部信号遥测眉栏 */}
            <div
              style={{
                position: 'relative',
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                paddingBottom: 14,
                borderBottom: `1px solid ${tokens.vaultWellBorder}`,
                minWidth: 0,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  fontFamily: tokens.monoFamily,
                  fontSize: 20,
                  fontWeight: 700,
                  color: tokens.glitchCyan,
                  letterSpacing: '0.1em',
                }}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    background: tokens.glitchCyan,
                  }}
                />
                OPTICAL TELEMETRY
              </span>

              <BentoPill
                tokens={tokens}
                text={signalKicker}
                bg={tokens.dangerSoft}
                fg={tokens.danger}
                borderColor={tokens.danger}
                ledColor={tokens.danger}
                ledGlow={tokens.dangerGlow}
                mono
                style={{ whiteSpace: 'normal', flexShrink: 1 }}
              />

              <span
                aria-hidden="true"
                style={{
                  fontFamily: tokens.monoFamily,
                  fontSize: 20,
                  fontWeight: 700,
                  color: tokens.darkPanelMuted,
                  letterSpacing: '0.08em',
                }}
              >
                SYNC // LOCKED
              </span>
            </div>

            {/* 中央锐利青红光学微像散主标题 */}
            <div
              style={{
                position: 'relative',
                maxWidth: '100%',
                minWidth: 0,
                padding: '8px 20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {decay > 0.02 && (
                <>
                  <div
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      inset: '8px 20px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: headlineSize,
                      fontWeight: 900,
                      lineHeight: 1.14,
                      color: tokens.glitchCyan,
                      opacity: 0.76 * decay,
                      transform: `translateX(${(-shiftX).toFixed(2)}px)`,
                      letterSpacing: '-0.02em',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {headline}
                  </div>
                  <div
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      inset: '8px 20px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: headlineSize,
                      fontWeight: 900,
                      lineHeight: 1.14,
                      color: tokens.glitchRed,
                      opacity: 0.76 * decay,
                      transform: `translateX(${shiftX.toFixed(2)}px)`,
                      letterSpacing: '-0.02em',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {headline}
                  </div>
                </>
              )}
              <div
                style={{
                  position: 'relative',
                  fontSize: headlineSize,
                  fontWeight: 900,
                  lineHeight: 1.14,
                  color: tokens.darkPanelText,
                  letterSpacing: '-0.02em',
                  maxWidth: '100%',
                  overflowWrap: 'anywhere',
                }}
              >
                {headline}
              </div>
            </div>

            {/* 底部内凹副标题读数槽 */}
            <div
              style={{
                position: 'relative',
                maxWidth: '100%',
                minWidth: 0,
                padding: '14px 30px',
                borderRadius: 18,
                background: tokens.vaultWellBg,
                border: `1px solid ${tokens.vaultWellBorder}`,
                fontSize: 34,
                fontWeight: 800,
                lineHeight: 1.3,
                color: tokens.accent,
                overflowWrap: 'anywhere',
              }}
            >
              {subheadline}
            </div>
          </TitaniumVault>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

GlitchTitleShot.displayName = 'GlitchTitleShot';
