import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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

/**
 * 受控叙事母版 32：总览行一镜长出详情卡（GrowZoomShot）
 * 复刻 motionlib/demos.js grow：上方总览条目高亮 → 下方详情卡平滑展开
 */
export const GrowZoomShot: React.FC<GrowZoomShotProps> = (props) => {
  const { shotId, theme, summaryRows, detailCard } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const expandStart = detailCard.expandFrame ?? 22;
  const expandP = interpolate(frame, [expandStart, expandStart + 18], [0, 1], CLAMP_OUT);

  return (
    <ArchetypeStage {...props} component="GrowZoomShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={110}>
        <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', gap: 22 }}>
          {/* 上方总览条 */}
          <div
            style={{
              borderRadius: 20,
              background: tokens.darkPanelBg,
              border: `1.5px solid ${tokens.darkPanelBorder}`,
              padding: '18px 28px',
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 16,
              flexShrink: 0,
            }}
          >
            {summaryRows.map((row, idx) => (
              <div
                key={`gr-${idx}`}
                style={{
                  borderRadius: 12,
                  padding: '14px 18px',
                  background: idx === 1 ? tokens.accent : tokens.darkPanelAltBg,
                  color: idx === 1 ? tokens.accentInk : tokens.darkPanelMuted,
                  fontSize: 28,
                  fontWeight: 900,
                  textAlign: 'center',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {row}
              </div>
            ))}
          </div>

          {/* 下方长出的详情白卡 */}
          <div
            style={{
              flex: 1,
              borderRadius: 24,
              background: tokens.paperBg,
              border: `3.5px solid ${tokens.accent}`,
              boxShadow: tokens.shadowLg,
              padding: '40px 52px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              gap: 20,
              opacity: expandP,
              transform: `translateY(${((1 - expandP) * -28).toFixed(2)}px)`,
              overflow: 'hidden',
            }}
          >
            <div style={{ fontSize: 26, fontWeight: 900, color: tokens.info, fontFamily: tokens.monoFamily }}>
              {detailCard.tag}
            </div>
            <div style={{ fontSize: 48, fontWeight: 900, color: tokens.paperInk, lineHeight: 1.25 }}>
              {detailCard.heading}
            </div>
            <div style={{ fontSize: 32, fontWeight: 700, color: tokens.paperInkMuted, lineHeight: 1.45 }}>
              {detailCard.body}
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

GrowZoomShot.displayName = 'GrowZoomShot';
