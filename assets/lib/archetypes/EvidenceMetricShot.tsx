import React from 'react';
import { Easing, Img, interpolate, useCurrentFrame } from 'remotion';
import { resolveAssetSrc } from '../helpers/resolveAssetSrc';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface EvidenceLedgerRow {
  readonly label: string;
  readonly value: string;
  readonly highlight?: boolean;
}

export interface EvidenceMetricShotProps extends BaseArchetypeProps {
  /** 可选左栏真实原件截图路径（相对 public/，如 "evidence/F02.png"）；传入即自动加载真实原件 */
  readonly imageSrc?: string;
  /** 可选左栏结构化凭证条目（2–4 行）；未传 imageSrc 时自动回退由当前指标 Props 生成真实数据凭证表 */
  readonly docRows?: readonly EvidenceLedgerRow[];
  /** 平台名称（如 "GitHub" / "证监会公告" / "公开财报"） */
  readonly platform: string;
  /** 目标大数字 */
  readonly value: number;
  readonly decimals?: number;
  readonly unit?: string;
  readonly caption: string;
  readonly deltaBadge?: string;
  readonly sourceFootnote: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 29：Optical Bento 3.0 原件凭证视窗 × 巨数冲击金库舱（EvidenceMetricShot）
 * - 传入 imageSrc 时：左栏自动加载真实原件截图
 * - 未传 imageSrc 时：左栏自动调用 docRows 或当前镜头的真实业务指标生成核验凭证账本页（零空灰框骨架）
 */
export const EvidenceMetricShot: React.FC<EvidenceMetricShotProps> = (props) => {
  const {
    shotId,
    theme,
    imageSrc,
    docRows,
    platform,
    value,
    decimals = 1,
    unit = '',
    caption,
    deltaBadge,
    sourceFootnote,
  } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const p = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const numP = interpolate(frame, [8, 36], [0, 1], CLAMP_OUT);
  const shown =
    decimals > 0 ? (value * numP).toFixed(decimals) : Math.round(value * numP).toLocaleString('en-US');

  const heroFontSize = shown.length > 9 ? 74 : shown.length > 7 ? 88 : 102;
  const captionSize = caption.length > 28 ? 28 : 32;
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textMuted;

  const autoRows: readonly EvidenceLedgerRow[] =
    docRows && docRows.length > 0
      ? docRows.slice(0, 4)
      : [
          { label: '披露信源', value: platform },
          { label: '核心实测值', value: `${shown}${unit ? ` ${unit}` : ''}`, highlight: true },
          ...(deltaBadge ? [{ label: '变动幅度', value: deltaBadge }] : []),
          { label: '核验指标', value: caption },
        ];

  return (
    <ArchetypeStage {...props} component="EvidenceMetricShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          style={{
            width: '90%',
            maxWidth: 1420,
            height: imageSrc ? 460 : 'auto',
            maxHeight: '100%',
            alignItems: 'stretch',
            opacity: p,
            transform: `translateY(${((1 - p) * 14).toFixed(2)}px)`,
          }}
        >
          {/* 左舱：PaperChamber 原件截图或自动数据凭证账本 */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              flex: '1.08 1 0%',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div
              style={{
                padding: '12px 22px',
                background: tokens.recessedWellBg,
                borderBottom: `1px solid ${tokens.surfaceBorder}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexShrink: 0,
              }}
            >
              <BentoPill
                tokens={tokens}
                icon="doc"
                text={platform}
                bg={tokens.surfaceBg}
                fg={paperInk}
                borderColor={tokens.surfaceBorder}
                style={{ whiteSpace: 'normal', flexShrink: 1 }}
              />
              <div aria-hidden="true" style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                <span style={{ width: 10, height: 10, borderRadius: 999, background: tokens.accent }} />
              </div>
            </div>

            <div
              style={{
                position: 'relative',
                flex: 1,
                minHeight: 0,
                margin: 14,
                borderRadius: 16,
                background: tokens.recessedWellBg,
                boxShadow: tokens.recessedWellShadow,
                border: `1px solid ${tokens.surfaceBorder}`,
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              {imageSrc ? (
                <Img
                  src={resolveAssetSrc(imageSrc)}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              ) : (
                <div
                  style={{
                    minHeight: 0,
                    padding: '16px 20px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    gap: 10,
                    boxSizing: 'border-box',
                  }}
                >
                  {autoRows.map((row, idx) => (
                    <div
                      key={`ev-row-${idx}`}
                      style={{
                        padding: '12px 18px',
                        borderRadius: 13,
                        background: row.highlight ? tokens.skeletonHighlight : tokens.surfaceBg,
                        border: `${row.highlight ? '2px' : '1px'} solid ${
                          row.highlight ? tokens.accent : tokens.surfaceBorder
                        }`,
                        boxShadow: row.highlight ? `0 0 20px ${tokens.accentSoft}` : undefined,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 16,
                        minWidth: 0,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 26,
                          fontWeight: 700,
                          lineHeight: 1.25,
                          color: row.highlight ? tokens.paperInk : paperMuted,
                          flexShrink: 0,
                        }}
                      >
                        {row.label}
                      </span>
                      <span
                        style={{
                          fontSize: row.highlight ? 30 : 26,
                          fontWeight: row.highlight ? 900 : 800,
                          lineHeight: 1.25,
                          color: row.highlight ? tokens.paperInk : paperInk,
                          fontFamily: row.highlight ? tokens.monoFamily : tokens.fontFamily,
                          fontVariantNumeric: 'tabular-nums',
                          textAlign: 'right',
                          minWidth: 0,
                          wordBreak: 'break-word',
                        }}
                      >
                        {row.value}
                      </span>
                    </div>
                  ))}

                  {/* 底部核验进度标尺（纯装饰条，零假数字） */}
                  <div
                    aria-hidden="true"
                    style={{
                      height: 10,
                      borderRadius: 999,
                      background: tokens.surfaceBorder,
                      overflow: 'hidden',
                      flexShrink: 0,
                    }}
                  >
                    <div
                      style={{
                        width: `${(25 + 75 * numP).toFixed(1)}%`,
                        height: '100%',
                        borderRadius: 999,
                        background: tokens.accent,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          </PaperChamber>

          {/* 右舱：TitaniumVault 巨数冲击金库舱 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            borderColor={tokens.accent}
            watermark={unit || 'DATA'}
            style={{
              flex: '0.92 1 0%',
              padding: '26px 32px',
              justifyContent: 'center',
              gap: 22,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <BentoPill
                tokens={tokens}
                text={platform}
                bg={tokens.accent}
                fg={tokens.accentInk}
                icon="bank"
                style={{ whiteSpace: 'normal', flexShrink: 1 }}
              />
              {deltaBadge && (
                <BentoPill
                  tokens={tokens}
                  text={deltaBadge}
                  bg={tokens.positiveSoft}
                  fg={tokens.positive}
                  borderColor={tokens.positive}
                  icon="up"
                  mono
                  style={{ whiteSpace: 'normal', flexShrink: 1 }}
                />
              )}
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                minWidth: 0,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: heroFontSize,
                    fontWeight: 900,
                    lineHeight: 1.04,
                    fontFamily: tokens.latinFamily,
                    fontVariantNumeric: 'tabular-nums',
                    backgroundImage: tokens.heroNumGradient,
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    color: tokens.darkPanelText,
                  }}
                >
                  {shown}
                </span>
                {unit && (
                  <span
                    style={{
                      fontSize: 40,
                      fontWeight: 900,
                      lineHeight: 1.1,
                      color: tokens.accent,
                    }}
                  >
                    {unit}
                  </span>
                )}
              </div>

              <div
                style={{
                  fontSize: captionSize,
                  fontWeight: 800,
                  lineHeight: 1.34,
                  color: tokens.textSecondary,
                  wordBreak: 'break-word',
                }}
              >
                {caption}
              </div>
            </div>

            <div
              style={{
                padding: '14px 18px',
                borderRadius: 14,
                background: tokens.vaultWellBg,
                border: `1px solid ${tokens.vaultWellBorder}`,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                minWidth: 0,
              }}
            >
              <VectorIcon name="shield" color={tokens.accent} size={22} />
              <span
                style={{
                  fontSize: 26,
                  fontWeight: 700,
                  lineHeight: 1.32,
                  color: tokens.darkPanelMuted,
                  fontFamily: tokens.monoFamily,
                  minWidth: 0,
                  wordBreak: 'break-word',
                }}
              >
                {sourceFootnote}
              </span>
            </div>
          </TitaniumVault>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

EvidenceMetricShot.displayName = 'EvidenceMetricShot';
