import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import type { ArchetypeThemeTokens } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault } from './bento';
import type { BaseArchetypeProps } from './types';

export type SplitPanelTone = 'accent' | 'danger' | 'positive' | 'info';

export interface SplitPanelItem {
  /** 面板顶部标签 */
  readonly tag: string;
  /** 面板主标题 */
  readonly title: string;
  /** 核心数字或结论指标 */
  readonly metric: string;
  /** 语义色调（默认 'accent'） */
  readonly tone?: SplitPanelTone;
}

export interface SplitPanelsShotProps extends BaseArchetypeProps {
  /** 分栏模式：diag3（3 列斜角顶眉竖栏）| quad4（2×2 四象限并行网格），默认 'diag3' */
  readonly variant?: 'diag3' | 'quad4';
  /** 面板数据（diag3 使用 3 项，quad4 使用 4 项） */
  readonly panels: readonly SplitPanelItem[];
  /** 面板依次入场的错峰帧数（默认 10） */
  readonly staggerFrames?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

interface ToneColors {
  readonly main: string;
  readonly soft: string;
  readonly glow: string;
  readonly onMain: string;
}

function resolveToneColors(
  tokens: ArchetypeThemeTokens,
  tone: SplitPanelTone = 'accent',
): ToneColors {
  switch (tone) {
    case 'danger':
      return {
        main: tokens.danger,
        soft: tokens.dangerSoft,
        glow: tokens.dangerGlow,
        onMain: tokens.maskWhite,
      };
    case 'positive':
      return {
        main: tokens.positive,
        soft: tokens.positiveSoft,
        glow: tokens.positiveGlow,
        onMain: tokens.maskWhite,
      };
    case 'info':
      return {
        main: tokens.info,
        soft: tokens.infoSoft,
        glow: tokens.infoGlow,
        onMain: tokens.maskWhite,
      };
    case 'accent':
    default:
      return {
        main: tokens.accent,
        soft: tokens.accentSoft,
        glow: tokens.accentGlow,
        onMain: tokens.accentInk,
      };
  }
}

/**
 * 依据 tone（尤其 danger / 焦点列）决定哪些分舱使用 TitaniumVault，确保必有黑钛 × 亮纸明暗节奏对比
 */
function pickVaultFlags(items: readonly SplitPanelItem[]): readonly boolean[] {
  const tones = items.map((p) => p.tone ?? 'accent');
  const dangerFlags = tones.map((t) => t === 'danger');
  const dangerCount = dangerFlags.filter(Boolean).length;
  if (dangerCount > 0 && dangerCount < items.length) {
    return dangerFlags;
  }
  const accentFlags = tones.map((t) => t === 'accent');
  const accentCount = accentFlags.filter(Boolean).length;
  if (accentCount > 0 && accentCount < items.length) {
    return accentFlags;
  }
  return items.map((_, idx) => idx === items.length - 1);
}

/**
 * 受控叙事母版：多格并行分栏（SplitPanelsShot · Optical Bento 3.0）
 * 三联 / 四象限 Bento 分镜舱，依据 tone（尤其 danger / 焦点列）做 TitaniumVault × PaperChamber 明暗节奏对比
 */
export const SplitPanelsShot: React.FC<SplitPanelsShotProps> = (props) => {
  const {
    shotId,
    theme,
    variant = 'diag3',
    panels,
    staggerFrames = 10,
  } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  const isQuad = variant === 'quad4';
  const items = panels.slice(0, isQuad ? 4 : 3);
  const vaultFlags = pickVaultFlags(items);

  return (
    <ArchetypeStage {...props} component="SplitPanelsShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          padding={12}
          gap={14}
          style={{
            width: '90%',
            maxWidth: 1440,
            height: 'auto',
            maxHeight: '100%',
          }}
        >
          <div
            style={{
              width: '100%',
              minWidth: 0,
              minHeight: 0,
              display: 'grid',
              gridTemplateColumns: isQuad
                ? 'repeat(2, minmax(0, 1fr))'
                : `repeat(${Math.max(1, items.length)}, minmax(0, 1fr))`,
              gridTemplateRows: isQuad ? 'repeat(2, auto)' : 'auto',
              gap: 14,
              boxSizing: 'border-box',
            }}
          >
            {items.map((panel, idx) => {
              const start = idx * staggerFrames;
              const p = interpolate(frame, [start, start + 12], [0, 1], CLAMP_OUT);
              const scale = isQuad
                ? interpolate(p, [0, 1], [0.98, 1])
                : interpolate(p, [0, 1], [1.05, 1]);
              const translateY = isQuad ? (1 - p) * 18 : (1 - p) * -22;

              const tone = panel.tone ?? 'accent';
              const toneColors = resolveToneColors(tokens, tone);
              const isVault = vaultFlags[idx] ?? false;
              const indexCode = `0${idx + 1}`;

              const cardPadding = isQuad ? '20px 24px' : '28px 26px';
              const titleSize = isQuad ? 31 : 36;
              const metricSize = isQuad ? 36 : 42;

              if (isVault) {
                return (
                  <TitaniumVault
                    key={`panel-${idx}`}
                    tokens={tokens}
                    topBeamColor={toneColors.main}
                    topBeamGlow={toneColors.glow}
                    glowColor={toneColors.soft}
                    borderColor={`color-mix(in srgb, ${toneColors.main} 56%, ${tokens.vaultBorder})`}
                    watermark={indexCode}
                    borderRadius={22}
                    style={{
                      padding: cardPadding,
                      justifyContent: 'center',
                      gap: isQuad ? 14 : 20,
                      opacity: p,
                      transform: `translateY(${translateY.toFixed(2)}px) scale(${scale.toFixed(4)})`,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        minWidth: 0,
                      }}
                    >
                      <BentoPill
                        tokens={tokens}
                        text={panel.tag}
                        bg={toneColors.main}
                        fg={toneColors.onMain}
                        style={{ whiteSpace: 'normal', flexShrink: 1 }}
                      />
                      <span
                        style={{
                          fontSize: 26,
                          fontWeight: 900,
                          color: tokens.darkPanelMuted,
                          fontFamily: tokens.monoFamily,
                          lineHeight: 1.15,
                          flexShrink: 0,
                        }}
                      >
                        {indexCode}
                      </span>
                    </div>

                    <div
                      style={{
                        fontSize: titleSize,
                        fontWeight: 900,
                        color: tokens.darkPanelText,
                        lineHeight: 1.24,
                        minWidth: 0,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {panel.title}
                    </div>

                    <div
                      style={{
                        padding: isQuad ? '10px 18px' : '14px 20px',
                        borderRadius: 16,
                        background: tokens.vaultWellBg,
                        border: `1px solid ${tokens.vaultWellBorder}`,
                        borderLeft: `6px solid ${toneColors.main}`,
                        fontSize: metricSize,
                        fontWeight: 900,
                        color: toneColors.main,
                        fontFamily: tokens.monoFamily,
                        lineHeight: 1.14,
                        minWidth: 0,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {panel.metric}
                    </div>
                  </TitaniumVault>
                );
              }

              const paperMetricColor =
                tokens.preferLightSurface && tone === 'accent'
                  ? tokens.paperInk
                  : toneColors.main;

              return (
                <PaperChamber
                  key={`panel-${idx}`}
                  tokens={tokens}
                  dots
                  borderRadius={22}
                  style={{
                    padding: cardPadding,
                    justifyContent: 'center',
                    gap: isQuad ? 14 : 20,
                    opacity: p,
                    transform: `translateY(${translateY.toFixed(2)}px) scale(${scale.toFixed(4)})`,
                  }}
                >
                  {/* 顶部语义色脊条 */}
                  <div
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 24,
                      right: 24,
                      height: 4,
                      borderBottomLeftRadius: 4,
                      borderBottomRightRadius: 4,
                      background: toneColors.main,
                    }}
                  />

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      minWidth: 0,
                    }}
                  >
                    <BentoPill
                      tokens={tokens}
                      text={panel.tag}
                      bg={toneColors.soft}
                      fg={paperMetricColor}
                      borderColor={`color-mix(in srgb, ${toneColors.main} 35%, transparent)`}
                      style={{ whiteSpace: 'normal', flexShrink: 1 }}
                    />
                    <span
                      style={{
                        fontSize: 26,
                        fontWeight: 900,
                        color: paperMuted,
                        fontFamily: tokens.monoFamily,
                        lineHeight: 1.15,
                        flexShrink: 0,
                      }}
                    >
                      {indexCode}
                    </span>
                  </div>

                  <div
                    style={{
                      fontSize: titleSize,
                      fontWeight: 900,
                      color: paperInk,
                      lineHeight: 1.24,
                      minWidth: 0,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {panel.title}
                  </div>

                  <div
                    style={{
                      padding: isQuad ? '10px 18px' : '14px 20px',
                      borderRadius: 16,
                      background: tokens.recessedWellBg,
                      borderLeft: `6px solid ${toneColors.main}`,
                      fontSize: metricSize,
                      fontWeight: 900,
                      color: paperMetricColor,
                      fontFamily: tokens.monoFamily,
                      lineHeight: 1.14,
                      minWidth: 0,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {panel.metric}
                  </div>
                </PaperChamber>
              );
            })}
          </div>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

SplitPanelsShot.displayName = 'SplitPanelsShot';
