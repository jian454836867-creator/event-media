import React from 'react';
import { Easing, Img, interpolate, useCurrentFrame } from 'remotion';
import shijianLogoMark from '../brand/shijian-logo-mark.png';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface DynamicIslandShotProps extends BaseArchetypeProps {
  /** 灵动岛主标题（默认 "关注 · 事件"） */
  readonly islandTitle: string;
  /** 副标说明（如 "用硬核证据拆解每一个大事件"） */
  readonly islandSubtitle: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 40：灵动岛品牌名片条（DynamicIslandShot）
 * 复刻 motionlib/island.js：胶囊弹性展开 + 左侧「事件」品牌徽标 + 右侧动态声波条
 */
export const DynamicIslandShot: React.FC<DynamicIslandShotProps> = (props) => {
  const { shotId, theme, islandTitle, islandSubtitle } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const p = interpolate(frame, [0, 16], [0, 1], CLAMP_OUT);
  const barHeights = [26, 48, 36, 54, 30];

  return (
    <ArchetypeStage {...props} component="DynamicIslandShot" contractProps={props} hideHeader>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={110}>
        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div
            style={{
              width: `${interpolate(p, [0, 1], [38, 76]).toFixed(1)}%`,
              borderRadius: 999,
              background: tokens.darkPanelBg,
              border: `3px solid ${tokens.accent}`,
              boxShadow: tokens.shadowLg,
              padding: '28px 42px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 28,
              opacity: p,
              overflow: 'hidden',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 24, minWidth: 0 }}>
              <div
                aria-hidden="true"
                style={{
                  width: 82,
                  height: 82,
                  borderRadius: '50%',
                  background: tokens.darkPanelAltBg,
                  border: `1.5px solid ${tokens.darkPanelBorder}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 12,
                  flexShrink: 0,
                }}
              >
                <Img
                  src={shijianLogoMark}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'contain',
                    display: 'block',
                  }}
                />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 42, fontWeight: 900, color: tokens.darkPanelText, whiteSpace: 'nowrap' }}>
                  {islandTitle}
                </div>
                <div style={{ fontSize: 28, fontWeight: 600, color: tokens.darkPanelMuted, marginTop: 4, whiteSpace: 'nowrap' }}>
                  {islandSubtitle}
                </div>
              </div>
            </div>

            {/* 声波跳动条 */}
            <div aria-hidden="true" style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              {barHeights.map((baseH, idx) => {
                const wave = 0.65 + 0.35 * Math.sin(frame * 0.25 + idx * 1.1);
                return (
                  <span
                    key={`wv-${idx}`}
                    style={{
                      width: 8,
                      height: Math.round(baseH * wave),
                      borderRadius: 4,
                      background: tokens.accent,
                    }}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

DynamicIslandShot.displayName = 'DynamicIslandShot';
