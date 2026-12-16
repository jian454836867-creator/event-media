import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface GrowZoomShotProps extends BaseArchetypeProps {
  /** 顶部总览列表项（3 行，中间高亮项长出详情卡） */
  readonly summaryRows: readonly [string, string, string];
  /** 从高亮行“长出来”的详情卡 */
  readonly detailCard: {
    readonly tag: string;
    readonly heading: string;
    readonly body: string;
    readonly expandFrame?: number;
  };
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

/**
 * 受控叙事母版 32：总览行一镜长出详情卡（GrowZoomShot · Optical Bento 3.0）
 * 上方 PaperChamber 总览导航舱（选中中枢项黑钛高亮锁定）→ 下方展开 TitaniumVault 黑钛焦点详情抽屉
 */
export const GrowZoomShot: React.FC<GrowZoomShotProps> = (props) => {
  const { shotId, theme, summaryRows, detailCard } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const expandStart = detailCard.expandFrame ?? 22;
  const expandP = interpolate(frame, [expandStart, expandStart + 18], [0, 1], CLAMP_OUT);

  const isLight = tokens.preferLightSurface;
  const muted = isLight ? tokens.paperInkMuted : tokens.textMuted;

  const headingFont =
    detailCard.heading.length > 28 ? 34 : detailCard.heading.length > 18 ? 40 : 46;
  const bodyFont = detailCard.body.length > 60 ? 27 : 31;

  return (
    <ArchetypeStage {...props} component="GrowZoomShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={96}>
        <BentoChassis
          tokens={tokens}
          padding={10}
          gap={12}
          style={{
            width: '90%',
            maxWidth: 1380,
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 上舱：光学白纸三栏总览导航条 */}
          <PaperChamber
            tokens={tokens}
            borderRadius={20}
            style={{
              flexShrink: 0,
              padding: '14px 20px',
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 14,
                alignItems: 'stretch',
              }}
            >
              {summaryRows.map((row, idx) => {
                const isCenter = idx === 1;
                if (isCenter) {
                  return (
                    <div
                      key={`gr-${idx}`}
                      style={{
                        borderRadius: 14,
                        padding: '14px 18px',
                        background: tokens.darkPanelBg,
                        border: `1.5px solid ${tokens.accent}`,
                        boxShadow: `0 0 20px ${tokens.accentSoft}`,
                        color: tokens.accent,
                        fontSize: row.length > 10 ? 26 : 28,
                        fontWeight: 900,
                        lineHeight: 1.24,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 10,
                        textAlign: 'center',
                        minWidth: 0,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 9,
                          height: 9,
                          borderRadius: 999,
                          background: tokens.accent,
                          boxShadow: `0 0 10px ${tokens.accentGlow}`,
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          overflowWrap: 'anywhere',
                          minWidth: 0,
                        }}
                      >
                        {row}
                      </span>
                      <VectorIcon name="down" color={tokens.accent} size={20} />
                    </div>
                  );
                }

                return (
                  <div
                    key={`gr-${idx}`}
                    style={{
                      borderRadius: 14,
                      padding: '14px 18px',
                      background: tokens.recessedWellBg,
                      boxShadow: tokens.recessedWellShadow,
                      border: `1px solid ${tokens.surfaceBorder}`,
                      color: muted,
                      fontSize: row.length > 10 ? 26 : 28,
                      fontWeight: 700,
                      lineHeight: 1.24,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      textAlign: 'center',
                      opacity: interpolate(expandP, [0, 1], [0.95, 0.6]),
                      minWidth: 0,
                    }}
                  >
                    <span
                      style={{
                        overflowWrap: 'anywhere',
                        minWidth: 0,
                      }}
                    >
                      {row}
                    </span>
                  </div>
                );
              })}
            </div>
          </PaperChamber>

          {/* 下舱：展开的阳极黑钛焦点详情抽屉 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            borderColor={colorMix(tokens.accent, 52)}
            watermark="02"
            style={{
              padding: '28px 42px',
              justifyContent: 'center',
              gap: 18,
              opacity: expandP,
              transform: `translateY(${((1 - expandP) * -22).toFixed(2)}px)`,
            }}
          >
            <div
              style={{
                alignSelf: 'flex-start',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                padding: '6px 18px',
                borderRadius: 999,
                background: tokens.accent,
                color: tokens.accentInk,
                boxShadow: `0 0 18px ${tokens.accentGlow}`,
                fontSize: 26,
                fontWeight: 900,
                fontFamily: tokens.monoFamily,
                maxWidth: '100%',
              }}
            >
              <VectorIcon name="target" color={tokens.accentInk} size={21} />
              <span style={{ minWidth: 0 }}>{detailCard.tag}</span>
            </div>

            <div
              style={{
                fontSize: headingFont,
                fontWeight: 900,
                color: tokens.darkPanelText,
                lineHeight: 1.25,
                minWidth: 0,
              }}
            >
              {detailCard.heading}
            </div>

            <div
              style={{
                padding: '18px 24px',
                borderRadius: 16,
                background: tokens.vaultWellBg,
                border: `1px solid ${tokens.vaultWellBorder}`,
                fontSize: bodyFont,
                fontWeight: 600,
                color: tokens.darkPanelMuted,
                lineHeight: 1.42,
                minWidth: 0,
              }}
            >
              {detailCard.body}
            </div>
          </TitaniumVault>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

GrowZoomShot.displayName = 'GrowZoomShot';
