import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface FlowNodeSpec {
  readonly title: string;
  readonly subtitle: string;
  readonly badge: string;
  readonly revealFrame: number;
}

export interface FlowNodesShotProps extends BaseArchetypeProps {
  /** 3 步流程节点（左 → 中 → 右） */
  readonly nodes: readonly [FlowNodeSpec, FlowNodeSpec, FlowNodeSpec];
  /** 两段连线上的动作标签 */
  readonly linkLabels: readonly [string, string];
  /** 底部总结药丸（可选） */
  readonly takeawayPill?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 16：三节点流程图 + 流动虚线弧（FlowNodesShot）
 * 融合 motionlib flow + stickies：编辑部浅色窗口节点 + 虚线箭头连接 + 底部结论药丸
 */
export const FlowNodesShot: React.FC<FlowNodesShotProps> = (props) => {
  const { shotId, theme, nodes, linkLabels, takeawayPill } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const isLightCard = tokens.preferLightSurface;
  const dashOffset = -(frame * 1.4);

  return (
    <ArchetypeStage {...props} component="FlowNodesShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 34,
          }}
        >
          {/* 三节点 + 虚线连接行 */}
          <div
            style={{
              width: '100%',
              display: 'grid',
              gridTemplateColumns: '1fr 150px 1fr 150px 1fr',
              alignItems: 'center',
              gap: 12,
            }}
          >
            {nodes.map((node, idx) => {
              const p = interpolate(frame, [node.revealFrame, node.revealFrame + 14], [0, 1], CLAMP_OUT);
              const linkP =
                idx < 2
                  ? interpolate(frame, [node.revealFrame + 10, node.revealFrame + 22], [0, 1], CLAMP_OUT)
                  : 0;
              return (
                <React.Fragment key={`fn-${idx}`}>
                  <div
                    style={{
                      borderRadius: 22,
                      background: isLightCard ? tokens.surfaceBg : tokens.surfaceAltBg,
                      border:
                        idx === 2
                          ? `3px solid ${tokens.accent}`
                          : `1.5px solid ${tokens.surfaceBorder}`,
                      boxShadow: tokens.shadowLg,
                      padding: '32px 28px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 16,
                      opacity: p,
                      transform: `translateY(${((1 - p) * 20).toFixed(2)}px)`,
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        alignSelf: 'flex-start',
                        padding: '6px 18px',
                        borderRadius: 999,
                        background: idx === 2 ? tokens.accent : tokens.accentSoft,
                        color: idx === 2 ? tokens.accentInk : isLightCard ? tokens.paperInk : tokens.accent,
                        fontSize: 26,
                        fontWeight: 900,
                        fontFamily: tokens.monoFamily,
                      }}
                    >
                      {node.badge}
                    </div>
                    <div
                      style={{
                        fontSize: 38,
                        fontWeight: 900,
                        color: isLightCard ? tokens.paperInk : tokens.textPrimary,
                        lineHeight: 1.25,
                      }}
                    >
                      {node.title}
                    </div>
                    <div
                      style={{
                        fontSize: 28,
                        fontWeight: 600,
                        color: isLightCard ? tokens.paperInkMuted : tokens.textSecondary,
                        lineHeight: 1.4,
                      }}
                    >
                      {node.subtitle}
                    </div>
                  </div>

                  {idx < 2 && (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 10,
                        opacity: linkP,
                      }}
                    >
                      <div
                        style={{
                          padding: '6px 16px',
                          borderRadius: 999,
                          background: tokens.darkPanelAltBg,
                          border: `1.5px solid ${tokens.accent}`,
                          color: tokens.accent,
                          fontSize: 26,
                          fontWeight: 800,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {linkLabels[idx]}
                      </div>
                      <svg aria-hidden="true" viewBox="0 0 140 36" width="140" height="36">
                        <line
                          x1="8"
                          y1="18"
                          x2="118"
                          y2="18"
                          stroke={tokens.accent}
                          strokeWidth="4"
                          strokeDasharray="10 8"
                          strokeDashoffset={dashOffset.toFixed(1)}
                        />
                        <polygon points="116,8 136,18 116,28" fill={tokens.accent} />
                      </svg>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {takeawayPill && (
            <div
              style={{
                padding: '14px 36px',
                borderRadius: 999,
                background: tokens.accent,
                color: tokens.accentInk,
                fontSize: 32,
                fontWeight: 900,
                boxShadow: tokens.shadowMd,
              }}
            >
              {takeawayPill}
            </div>
          )}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

FlowNodesShot.displayName = 'FlowNodesShot';
