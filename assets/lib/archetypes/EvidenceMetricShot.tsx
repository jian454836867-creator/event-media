import React from 'react';
import { Easing, Img, interpolate, useCurrentFrame } from 'remotion';
import { resolveAssetSrc } from '../helpers/resolveAssetSrc';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface EvidenceMetricShotProps extends BaseArchetypeProps {
  /** 可选左栏截图路径（相对 public/）；缺省显示财报/平台数据骨架 */
  readonly imageSrc?: string;
  /** 平台名称（如 "GitHub" / "证监会公告"） */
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
 * 受控叙事母版 29：数据证据双栏简报卡（EvidenceMetricShot）
 * 复刻 motionlib/xuge.js evidence：左截图框选 + 右平台徽标/大数字滚动/增量胶囊
 */
export const EvidenceMetricShot: React.FC<EvidenceMetricShotProps> = (props) => {
  const { shotId, theme, imageSrc, platform, value, decimals = 1, unit = '', caption, deltaBadge, sourceFootnote } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const p = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const numP = interpolate(frame, [8, 36], [0, 1], CLAMP_OUT);
  const shown = decimals > 0 ? (value * numP).toFixed(decimals) : Math.round(value * numP).toLocaleString('en-US');

  return (
    <ArchetypeStage {...props} component="EvidenceMetricShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="split-2col" columns="1.15fr 0.85fr" top={168} bottom={180} padX={76} gap={32}>
        {/* 左栏：证据预览卡 */}
        <div
          style={{
            borderRadius: 22,
            background: tokens.paperBg,
            border: `2px solid ${tokens.surfaceBorder}`,
            boxShadow: tokens.shadowLg,
            overflow: 'hidden',
            position: 'relative',
            opacity: p,
          }}
        >
          {imageSrc ? (
            <Img src={resolveAssetSrc(imageSrc)} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
          ) : (
            <div aria-hidden="true" style={{ padding: 36, display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div style={{ height: 34, width: '52%', borderRadius: 8, background: tokens.skeletonLine }} />
              <div style={{ height: 22, width: '88%', borderRadius: 6, background: tokens.skeletonSoft }} />
              <div style={{ height: 150, width: '100%', borderRadius: 14, background: tokens.skeletonHighlight, border: `4px solid ${tokens.accent}` }} />
              <div style={{ height: 22, width: '76%', borderRadius: 6, background: tokens.skeletonSoft }} />
            </div>
          )}
        </div>

        {/* 右栏：数据指标卡 */}
        <div
          style={{
            borderRadius: 22,
            background: tokens.preferLightSurface ? tokens.paperBg : tokens.surfaceAltBg,
            border: `2px solid ${tokens.accent}`,
            boxShadow: tokens.shadowLg,
            padding: '38px 40px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            opacity: p,
            overflow: 'hidden',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <span
              style={{
                padding: '6px 18px',
                borderRadius: 999,
                background: tokens.accent,
                color: tokens.accentInk,
                fontSize: 28,
                fontWeight: 900,
              }}
            >
              {platform}
            </span>
            {deltaBadge && (
              <span style={{ fontSize: 28, fontWeight: 900, color: tokens.positive }}>
                {deltaBadge}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              <span
                style={{
                  fontSize: 108,
                  fontWeight: 900,
                  lineHeight: 1.05,
                  color: tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary,
                  fontFamily: tokens.latinFamily,
                }}
              >
                {shown}
              </span>
              {unit && (
                <span style={{ fontSize: 44, fontWeight: 900, color: tokens.info }}>
                  {unit}
                </span>
              )}
            </div>
            <div style={{ fontSize: 32, fontWeight: 800, color: tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary }}>
              {caption}
            </div>
          </div>

          <div
            style={{
              paddingTop: 16,
              borderTop: `1.5px solid ${tokens.surfaceBorder}`,
              fontSize: 26,
              fontWeight: 700,
              color: tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textMuted,
              fontFamily: tokens.monoFamily,
            }}
          >
            {sourceFootnote}
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

EvidenceMetricShot.displayName = 'EvidenceMetricShot';
