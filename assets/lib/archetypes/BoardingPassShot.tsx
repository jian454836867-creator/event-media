import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface BoardingPassShotProps extends BaseArchetypeProps {
  /** 起点标签（如 "旧格局 · 国内市场"） */
  readonly fromLabel: string;
  /** 终点标签（如 "新战场 · 全球出海"） */
  readonly toLabel: string;
  /** 登机牌主标题 */
  readonly passTitle: string;
  /** 副标说明 */
  readonly passSubtitle: string;
  /** 右侧存根航班号与登机口 */
  readonly flightCode: string;
  readonly gate: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 38：登机牌迁移卡（BoardingPassShot · Optical Bento 3.0）
 * 双色拟真登机牌 Bento：左 PaperChamber 航线主票面 + 齿孔撕口虚线 × 右 TitaniumVault 登机口副券与条码纹
 */
export const BoardingPassShot: React.FC<BoardingPassShotProps> = (props) => {
  const { shotId, theme, fromLabel, toLabel, passTitle, passSubtitle, flightCode, gate } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const p = interpolate(frame, [0, 16], [0, 1], CLAMP_OUT);
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;
  const titleSize = passTitle.length > 22 ? 42 : 52;

  return (
    <ArchetypeStage {...props} component="BoardingPassShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={80}>
        <BentoChassis
          tokens={tokens}
          padding={14}
          gap={0}
          style={{
            width: '88%',
            maxWidth: 1340,
            height: 'auto',
            maxHeight: '100%',
            opacity: p,
            transform: `translateY(${((1 - p) * 20).toFixed(2)}px)`,
            alignItems: 'stretch',
          }}
        >
          {/* 左舱：PaperChamber 航线主票面 */}
          <PaperChamber
            tokens={tokens}
            dots
            borderRadius={22}
            style={{
              flex: '1 1 68%',
              padding: '28px 38px',
              justifyContent: 'center',
              gap: 22,
            }}
          >
            {/* 航线始发 → 目的胶囊条 */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 14,
                minWidth: 0,
              }}
            >
              <span
                style={{
                  padding: '8px 18px',
                  borderRadius: 12,
                  background: tokens.recessedWellBg,
                  border: `1px solid ${tokens.surfaceBorder}`,
                  color: paperInk,
                  fontSize: 26,
                  fontWeight: 900,
                  lineHeight: 1.2,
                  minWidth: 0,
                  overflowWrap: 'anywhere',
                }}
              >
                {fromLabel}
              </span>

              <span
                aria-hidden="true"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  color: tokens.info,
                  flexShrink: 0,
                }}
              >
                <span
                  style={{
                    width: 28,
                    height: 2,
                    background: tokens.info,
                  }}
                />
                <VectorIcon name="arrowRight" color={tokens.info} size={26} />
              </span>

              <span
                style={{
                  padding: '8px 18px',
                  borderRadius: 12,
                  background: tokens.accent,
                  color: tokens.accentInk,
                  fontSize: 26,
                  fontWeight: 900,
                  lineHeight: 1.2,
                  minWidth: 0,
                  overflowWrap: 'anywhere',
                }}
              >
                {toLabel}
              </span>
            </div>

            {/* 票面核心标题与副标 */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                minWidth: 0,
              }}
            >
              <div
                style={{
                  fontSize: titleSize,
                  fontWeight: 900,
                  color: paperInk,
                  lineHeight: 1.2,
                  letterSpacing: '-0.015em',
                  overflowWrap: 'anywhere',
                }}
              >
                {passTitle}
              </div>
              <div
                style={{
                  fontSize: 29,
                  fontWeight: 700,
                  color: paperMuted,
                  lineHeight: 1.34,
                  overflowWrap: 'anywhere',
                }}
              >
                {passSubtitle}
              </div>
            </div>

            {/* 底部航司票据印记 */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingTop: 12,
                borderTop: `1px solid ${tokens.surfaceBorder}`,
                fontSize: 26,
                fontWeight: 800,
                color: tokens.info,
                fontFamily: tokens.monoFamily,
                lineHeight: 1.15,
              }}
            >
              <span>BOARDING PASS · 事件 SHIJIAN</span>
              <span
                aria-hidden="true"
                style={{
                  width: 36,
                  height: 6,
                  borderRadius: 999,
                  background: tokens.accent,
                }}
              />
            </div>
          </PaperChamber>

          {/* 拟真齿孔撕口虚线分隔槽 */}
          <div
            aria-hidden="true"
            style={{
              position: 'relative',
              width: 22,
              flexShrink: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '6px 0',
            }}
          >
            <span
              style={{
                width: 18,
                height: 18,
                borderRadius: 999,
                background: tokens.canvasBg,
                border: `1px solid ${tokens.chassisBorder}`,
              }}
            />
            <div
              style={{
                flex: 1,
                width: 0,
                margin: '6px 0',
                borderLeft: `2.5px dashed ${tokens.registrationTick}`,
              }}
            />
            <span
              style={{
                width: 18,
                height: 18,
                borderRadius: 999,
                background: tokens.canvasBg,
                border: `1px solid ${tokens.chassisBorder}`,
              }}
            />
          </div>

          {/* 右舱：TitaniumVault 登机口副券与条码纹 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            borderRadius={22}
            style={{
              flex: '0 0 30%',
              padding: '26px 26px',
              justifyContent: 'center',
              gap: 16,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
              <div
                style={{
                  padding: '12px 16px',
                  borderRadius: 14,
                  background: tokens.vaultWellBg,
                  border: `1px solid ${tokens.vaultWellBorder}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    fontSize: 26,
                    fontWeight: 700,
                    color: tokens.darkPanelMuted,
                    fontFamily: tokens.monoFamily,
                    lineHeight: 1.15,
                  }}
                >
                  FLIGHT
                </div>
                <div
                  style={{
                    fontSize: 34,
                    fontWeight: 900,
                    color: tokens.darkPanelText,
                    fontFamily: tokens.monoFamily,
                    lineHeight: 1.18,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {flightCode}
                </div>
              </div>

              <div
                style={{
                  padding: '12px 16px',
                  borderRadius: 14,
                  background: tokens.vaultWellBg,
                  border: `1px solid ${tokens.vaultWellBorder}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    fontSize: 26,
                    fontWeight: 700,
                    color: tokens.darkPanelMuted,
                    fontFamily: tokens.monoFamily,
                    lineHeight: 1.15,
                  }}
                >
                  GATE
                </div>
                <div
                  style={{
                    fontSize: 34,
                    fontWeight: 900,
                    color: tokens.accent,
                    fontFamily: tokens.monoFamily,
                    lineHeight: 1.18,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {gate}
                </div>
              </div>
            </div>

            {/* 精密光学条码纹 */}
            <div
              aria-hidden="true"
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                background: tokens.vaultWellBg,
                border: `1px solid ${tokens.vaultWellBorder}`,
              }}
            >
              <svg
                viewBox="0 0 240 52"
                width="100%"
                height="48"
                style={{ display: 'block', overflow: 'visible' }}
              >
                {[4, 14, 20, 32, 42, 50, 66, 74, 88, 98, 108, 120, 134, 144, 156, 170, 180, 194, 206, 218, 228].map(
                  (x, i) => (
                    <rect
                      key={`bc-${x}`}
                      x={x}
                      y="2"
                      width={i % 3 === 0 ? 6 : 3}
                      height="48"
                      rx="1"
                      fill={i % 5 === 0 ? tokens.accent : tokens.darkPanelText}
                      opacity={i % 5 === 0 ? 0.95 : 0.78}
                    />
                  ),
                )}
              </svg>
            </div>
          </TitaniumVault>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

BoardingPassShot.displayName = 'BoardingPassShot';
