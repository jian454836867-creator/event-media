import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface InspectorPanelShotProps extends BaseArchetypeProps {
  /** 左侧受控对象标题 */
  readonly targetTitle: string;
  /** 左侧受控指标说明 */
  readonly targetMetric: string;
  /** 右侧参数项（3 条滑杆参数） */
  readonly params: readonly [
    { readonly label: string; readonly fromPct: number; readonly toPct: number; readonly valueLabel: string },
    { readonly label: string; readonly fromPct: number; readonly toPct: number; readonly valueLabel: string },
    { readonly label: string; readonly fromPct: number; readonly toPct: number; readonly valueLabel: string },
  ];
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 34：参数面板实时联动（InspectorPanelShot）
 * 复刻 motionlib/inspector.js：右侧属性滑杆拖动 → 左侧核心对象卡片实时响应
 */
export const InspectorPanelShot: React.FC<InspectorPanelShotProps> = (props) => {
  const { shotId, theme, targetTitle, targetMetric, params } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const dragP = interpolate(frame, [12, 42], [0, 1], CLAMP_OUT);

  return (
    <ArchetypeStage {...props} component="InspectorPanelShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="split-2col" columns="1.05fr 0.95fr" top={168} bottom={180} padX={76} gap={32}>
        {/* 左栏：受控主体卡 */}
        <div
          style={{
            borderRadius: 24,
            background: tokens.paperBg,
            border: `4px solid ${tokens.accent}`,
            boxShadow: tokens.shadowLg,
            padding: '44px 44px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 20,
          }}
        >
          <div style={{ fontSize: 26, fontWeight: 900, color: tokens.info, fontFamily: tokens.monoFamily }}>
            LIVE PREVIEW
          </div>
          <div style={{ fontSize: 56, fontWeight: 900, color: tokens.paperInk, lineHeight: 1.2 }}>
            {targetTitle}
          </div>
          <div style={{ fontSize: 34, fontWeight: 800, color: tokens.positive }}>
            {targetMetric}
          </div>
        </div>

        {/* 右栏：浅色编辑部属性栏 */}
        <div
          style={{
            borderRadius: 24,
            background: tokens.paperBg,
            border: `1.5px solid ${tokens.surfaceBorder}`,
            boxShadow: tokens.shadowLg,
            padding: '34px 38px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-evenly',
            gap: 22,
          }}
        >
          <div style={{ fontSize: 28, fontWeight: 900, color: tokens.paperInkMuted, fontFamily: tokens.monoFamily }}>
            INSPECTOR · 参数调节
          </div>
          {params.map((pm, idx) => {
            const pct = interpolate(dragP, [0, 1], [pm.fromPct, pm.toPct]);
            return (
              <div key={`pm-${idx}`} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 30, fontWeight: 800, color: tokens.paperInk }}>{pm.label}</span>
                  <span style={{ fontSize: 28, fontWeight: 900, color: tokens.info, fontFamily: tokens.monoFamily }}>
                    {pm.valueLabel}
                  </span>
                </div>
                <div
                  aria-hidden="true"
                  style={{
                    position: 'relative',
                    height: 14,
                    borderRadius: 999,
                    background: `color-mix(in srgb, ${tokens.paperInk} 14%, transparent)`,
                  }}
                >
                  <div
                    style={{
                      width: `${Math.max(8, Math.min(100, pct)).toFixed(1)}%`,
                      height: '100%',
                      borderRadius: 999,
                      background: tokens.accent,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

InspectorPanelShot.displayName = 'InspectorPanelShot';
