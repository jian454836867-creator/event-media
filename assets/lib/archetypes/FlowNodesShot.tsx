import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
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

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

/**
 * 受控叙事母版 16：三节点流程图 + 流动激光桥（FlowNodesShot · Optical Bento 3.0）
 * 前置步骤为 PaperChamber 光学纸舱 → 终局胜负节点立为 TitaniumVault 黑钛焦点暗舱 + 底部光学结论条
 */
export const FlowNodesShot: React.FC<FlowNodesShotProps> = (props) => {
  const { shotId, theme, nodes, linkLabels, takeawayPill } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const isLightCard = tokens.preferLightSurface;
  const ink = isLightCard ? tokens.paperInk : tokens.textPrimary;
  const dashOffset = -(frame * 1.4);

  const lastNodeReveal = Math.max(...nodes.map((n) => n.revealFrame));
  const takeawayP = interpolate(
    frame,
    [lastNodeReveal + 10, lastNodeReveal + 22],
    [0, 1],
    CLAMP_OUT,
  );

  return (
    <ArchetypeStage {...props} component="FlowNodesShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={64}>
        <BentoChassis
          tokens={tokens}
          padding={14}
          gap={14}
          style={{
            width: '92%',
            maxWidth: 1460,
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 三节点 + 激光过桥行 */}
          <div
            style={{
              minHeight: takeawayPill ? 320 : 340,
              width: '100%',
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) 164px minmax(0, 1fr) 164px minmax(0, 1fr)',
              alignItems: 'stretch',
              gap: 12,
            }}
          >
            {nodes.map((node, idx) => {
              const p = interpolate(
                frame,
                [node.revealFrame, node.revealFrame + 14],
                [0, 1],
                CLAMP_OUT,
              );
              const linkP =
                idx < 2
                  ? interpolate(
                      frame,
                      [node.revealFrame + 10, node.revealFrame + 22],
                      [0, 1],
                      CLAMP_OUT,
                    )
                  : 0;
              const isFinal = idx === 2;
              const titleFont = node.title.length > 12 ? 34 : node.title.length > 8 ? 38 : 44;
              const subFont = node.subtitle.length > 18 ? 30 : 33;

              return (
                <React.Fragment key={`fn-${idx}`}>
                  {isFinal ? (
                    <TitaniumVault
                      tokens={tokens}
                      topBeamColor={tokens.accent}
                      topBeamGlow={tokens.accentGlow}
                      glowColor={tokens.accentSoft}
                      borderColor={colorMix(tokens.accent, 52)}
                      watermark="03"
                      style={{
                        padding: '30px 26px',
                        justifyContent: 'center',
                        gap: 20,
                        opacity: p,
                        transform: `translateY(${((1 - p) * 18).toFixed(2)}px)`,
                      }}
                    >
                      <div
                        style={{
                          alignSelf: 'flex-start',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 9,
                          padding: '8px 18px',
                          borderRadius: 999,
                          background: tokens.accent,
                          color: tokens.accentInk,
                          boxShadow: `0 0 18px ${tokens.accentGlow}`,
                          fontSize: 28,
                          fontWeight: 900,
                          fontFamily: tokens.monoFamily,
                          maxWidth: '100%',
                        }}
                      >
                        <VectorIcon name="target" color={tokens.accentInk} size={22} />
                        <span style={{ minWidth: 0 }}>{node.badge}</span>
                      </div>

                      <div
                        style={{
                          fontSize: titleFont,
                          fontWeight: 900,
                          color: tokens.darkPanelText,
                          lineHeight: 1.24,
                          minWidth: 0,
                        }}
                      >
                        {node.title}
                      </div>

                      <div
                        style={{
                          padding: '16px 18px',
                          borderRadius: 15,
                          background: tokens.vaultWellBg,
                          border: `1px solid ${tokens.vaultWellBorder}`,
                          fontSize: subFont,
                          fontWeight: 700,
                          color: colorMix(tokens.darkPanelText, 90),
                          lineHeight: 1.38,
                          textWrap: 'balance',
                          minWidth: 0,
                        }}
                      >
                        {node.subtitle}
                      </div>
                    </TitaniumVault>
                  ) : (
                    <PaperChamber
                      tokens={tokens}
                      dots={idx === 0}
                      style={{
                        padding: '30px 26px',
                        justifyContent: 'center',
                        gap: 20,
                        opacity: p,
                        transform: `translateY(${((1 - p) * 18).toFixed(2)}px)`,
                      }}
                    >
                      <div
                        style={{
                          alignSelf: 'flex-start',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 9,
                          padding: '8px 18px',
                          borderRadius: 999,
                          background: tokens.accentSoft,
                          border: `1px solid ${colorMix(tokens.accent, 45)}`,
                          color: isLightCard ? tokens.paperInk : tokens.accent,
                          fontSize: 28,
                          fontWeight: 900,
                          fontFamily: tokens.monoFamily,
                          maxWidth: '100%',
                        }}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            width: 9,
                            height: 9,
                            borderRadius: 999,
                            background: tokens.accent,
                            flexShrink: 0,
                          }}
                        />
                        <span style={{ minWidth: 0 }}>{node.badge}</span>
                      </div>

                      <div
                        style={{
                          fontSize: titleFont,
                          fontWeight: 900,
                          color: ink,
                          lineHeight: 1.24,
                          minWidth: 0,
                        }}
                      >
                        {node.title}
                      </div>

                      <div
                        style={{
                          padding: '16px 18px',
                          borderRadius: 15,
                          background: tokens.recessedWellBg,
                          boxShadow: tokens.recessedWellShadow,
                          fontSize: subFont,
                          fontWeight: 700,
                          color: colorMix(ink, 86),
                          lineHeight: 1.38,
                          textWrap: 'balance',
                          minWidth: 0,
                        }}
                      >
                        {node.subtitle}
                      </div>
                    </PaperChamber>
                  )}

                  {idx < 2 && (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 12,
                        opacity: linkP,
                        minWidth: 0,
                      }}
                    >
                      <div
                        style={{
                          padding: '8px 16px',
                          borderRadius: 15,
                          background: tokens.darkPanelBg,
                          border: `1px solid ${colorMix(tokens.accent, 52)}`,
                          boxShadow: `0 0 14px ${tokens.accentSoft}`,
                          color: tokens.accent,
                          fontSize: 29,
                          fontWeight: 900,
                          lineHeight: 1.2,
                          textAlign: 'center',
                          maxWidth: '100%',
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {linkLabels[idx]}
                      </div>
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 144 34"
                        width="144"
                        height="34"
                        style={{ overflow: 'visible' }}
                      >
                        <circle cx="9" cy="17" r="9" fill={tokens.accentSoft} />
                        <circle cx="9" cy="17" r="4.5" fill={tokens.accent} />
                        <line
                          x1="15"
                          y1="17"
                          x2="118"
                          y2="17"
                          stroke={tokens.accent}
                          strokeWidth="3.6"
                          strokeDasharray="9 7"
                          strokeDashoffset={dashOffset.toFixed(1)}
                        />
                        <polygon points="116,8 136,17 116,26" fill={tokens.accent} />
                      </svg>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {takeawayPill && (
            <TitaniumVault
              tokens={tokens}
              borderColor={colorMix(tokens.accent, 48)}
              borderRadius={18}
              style={{
                flexShrink: 0,
                padding: '15px 30px',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 14,
                opacity: takeawayP,
                transform: `translateY(${((1 - takeawayP) * 10).toFixed(2)}px)`,
              }}
            >
              <VectorIcon name="bolt" color={tokens.accent} size={27} />
              <span
                style={{
                  fontSize: takeawayPill.length > 24 ? 32 : 35,
                  fontWeight: 900,
                  color: tokens.darkPanelText,
                  lineHeight: 1.25,
                  textAlign: 'center',
                  minWidth: 0,
                }}
              >
                {takeawayPill}
              </span>
            </TitaniumVault>
          )}
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

FlowNodesShot.displayName = 'FlowNodesShot';
