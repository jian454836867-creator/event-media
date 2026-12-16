import React from 'react';
import { Easing, Img, interpolate, useCurrentFrame } from 'remotion';
import { resolveAssetSrc } from '../helpers/resolveAssetSrc';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface FocusCalloutShotProps extends BaseArchetypeProps {
  /** 窗口顶栏标题（如 "公开财报 · 第 14 页"） */
  readonly windowTitle: string;
  /** 可选截图资源路径（相对 public/，如 "evidence/F01.png"）；传入即自动加载真实原件截图 */
  readonly imageSrc?: string;
  /** 可选原文条款摘录（1–3 条）；未传 imageSrc 时与 callout 自动组合成真实可读的档案凭证页 */
  readonly docLines?: readonly string[];
  /** 截图内黄框相对坐标（百分比 0..100） */
  readonly focusBox?: {
    readonly xPct: number;
    readonly yPct: number;
    readonly wPct: number;
    readonly hPct: number;
    readonly revealFrame?: number;
  };
  /** 右侧说明卡内容 */
  readonly callout: {
    readonly iconText?: string;
    readonly title: string;
    readonly detail: string;
    readonly revealFrame?: number;
  };
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 13：Optical Bento 3.0 档案取证视窗 × 黑钛审计批注拆解舱（FocusCalloutShot）
 * - 传入 imageSrc 时：自动渲染真实原件截图并叠加光学聚光黄框
 * - 未传 imageSrc 时：自动调用 windowTitle / callout / docLines 生成真实可读的档案原文凭证面（零空灰框骨架）
 */
export const FocusCalloutShot: React.FC<FocusCalloutShotProps> = (props) => {
  const { shotId, theme, windowTitle, imageSrc, docLines, focusBox, callout } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const winP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const boxStart = focusBox?.revealFrame ?? 16;
  const boxP = interpolate(frame, [boxStart, boxStart + 14], [0, 1], CLAMP_OUT);
  const cardStart = callout.revealFrame ?? 22;
  const cardP = interpolate(frame, [cardStart, cardStart + 14], [0, 1], CLAMP_OUT);

  const titleSize = callout.title.length > 18 ? 32 : 38;
  const detailSize = callout.detail.length > 48 ? 27 : 29;
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textMuted;

  const leadLine = docLines?.[0] ?? `${windowTitle} · 原始披露条款与统计口径记录`;
  const trailLine = docLines?.[1] ?? `交叉核验项：${props.header?.title ?? callout.title}`;

  return (
    <ArchetypeStage {...props} component="FocusCalloutShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          style={{
            opacity: winP,
            transform: `translateY(${((1 - winP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 左舱：PaperChamber 档案取证视窗 */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              flex: '1.32 1 0%',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* 光学窗口顶栏 */}
            <div
              style={{
                minHeight: 54,
                padding: '10px 22px',
                background: tokens.recessedWellBg,
                borderBottom: `1px solid ${tokens.surfaceBorder}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
                flexShrink: 0,
                boxSizing: 'border-box',
              }}
            >
              <div aria-hidden="true" style={{ display: 'flex', alignItems: 'center', gap: 9, flexShrink: 0 }}>
                <span style={{ width: 13, height: 13, borderRadius: '50%', background: tokens.dotRed }} />
                <span style={{ width: 13, height: 13, borderRadius: '50%', background: tokens.dotYellow }} />
                <span style={{ width: 13, height: 13, borderRadius: '50%', background: tokens.dotGreen }} />
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  minWidth: 0,
                  flex: 1,
                  justifyContent: 'center',
                }}
              >
                <VectorIcon name="doc" color={paperMuted} size={22} />
                <span
                  style={{
                    fontSize: 26,
                    fontWeight: 800,
                    lineHeight: 1.22,
                    color: paperInk,
                    fontFamily: tokens.monoFamily,
                    minWidth: 0,
                    wordBreak: 'break-word',
                  }}
                >
                  {windowTitle}
                </span>
              </div>

              <div aria-hidden="true" style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                <span style={{ width: 22, height: 6, borderRadius: 999, background: tokens.accent }} />
              </div>
            </div>

            {/* 取证内凹视窗：有 imageSrc 自动渲染真图；无 imageSrc 自动渲染真实数据凭证页 */}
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
                <>
                  <Img
                    src={resolveAssetSrc(imageSrc)}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                  {focusBox && (
                    <div
                      aria-hidden="true"
                      style={{
                        position: 'absolute',
                        left: `${focusBox.xPct}%`,
                        top: `${focusBox.yPct}%`,
                        width: `${focusBox.wPct}%`,
                        height: `${focusBox.hPct}%`,
                        border: `3.5px solid ${tokens.accent}`,
                        borderRadius: 12,
                        boxShadow: `0 0 0 9999px ${tokens.scrimSoft}, 0 0 24px ${tokens.accentGlow}, inset 0 0 18px ${tokens.accentSoft}`,
                        opacity: boxP,
                        pointerEvents: 'none',
                        boxSizing: 'border-box',
                      }}
                    />
                  )}
                </>
              ) : (
                <div
                  style={{
                    flex: 1,
                    minHeight: 0,
                    padding: '18px 22px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 12,
                    boxSizing: 'border-box',
                  }}
                >
                  {/* 上下文前序条款 */}
                  <div
                    style={{
                      padding: '12px 18px',
                      borderRadius: 12,
                      background: tokens.surfaceBg,
                      border: `1px solid ${tokens.surfaceBorder}`,
                      opacity: 0.72,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      minWidth: 0,
                    }}
                  >
                    <VectorIcon name="doc" color={paperMuted} size={22} />
                    <span
                      style={{
                        fontSize: 26,
                        fontWeight: 700,
                        lineHeight: 1.3,
                        color: paperMuted,
                        minWidth: 0,
                        wordBreak: 'break-word',
                      }}
                    >
                      {leadLine}
                    </span>
                  </div>

                  {/* 黄框锁定的核心证据原文摘录舱（自动绑定 callout 数据） */}
                  <div
                    style={{
                      position: 'relative',
                      flex: 1,
                      minHeight: 0,
                      padding: '18px 22px',
                      borderRadius: 16,
                      background: tokens.skeletonHighlight,
                      border: `3px solid ${tokens.accent}`,
                      boxShadow: `0 0 28px ${tokens.accentSoft}`,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      gap: 10,
                      opacity: 0.35 + 0.65 * boxP,
                      transform: `scale(${(0.985 + 0.015 * boxP).toFixed(4)})`,
                      boxSizing: 'border-box',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <span
                        style={{
                          fontSize: 26,
                          fontWeight: 900,
                          lineHeight: 1.2,
                          color: tokens.paperInk,
                          wordBreak: 'break-word',
                        }}
                      >
                        {callout.title}
                      </span>
                      <VectorIcon name="target" color={tokens.paperInk} size={24} />
                    </div>
                    <div
                      style={{
                        fontSize: 27,
                        fontWeight: 800,
                        lineHeight: 1.35,
                        color: tokens.paperInk,
                        wordBreak: 'break-word',
                      }}
                    >
                      {docLines?.[2] ?? callout.detail}
                    </div>
                  </div>

                  {/* 上下文后序核验行 */}
                  <div
                    style={{
                      padding: '12px 18px',
                      borderRadius: 12,
                      background: tokens.surfaceBg,
                      border: `1px solid ${tokens.surfaceBorder}`,
                      opacity: 0.72,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      minWidth: 0,
                    }}
                  >
                    <VectorIcon name="shield" color={paperMuted} size={22} />
                    <span
                      style={{
                        fontSize: 26,
                        fontWeight: 700,
                        lineHeight: 1.3,
                        color: paperMuted,
                        minWidth: 0,
                        wordBreak: 'break-word',
                      }}
                    >
                      {trailLine}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </PaperChamber>

          {/* 右舱：TitaniumVault 黑钛审计批注拆解暗舱 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            borderColor={tokens.accent}
            watermark="01"
            style={{
              flex: '0.88 1 0%',
              padding: '26px 30px',
              justifyContent: 'space-between',
              gap: 16,
              opacity: cardP,
              transform: `translateX(${((1 - cardP) * 22).toFixed(2)}px)`,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
                flexWrap: 'wrap',
              }}
            >
              {callout.iconText ? (
                <div
                  style={{
                    minWidth: 52,
                    height: 52,
                    padding: '0 14px',
                    borderRadius: 15,
                    background: tokens.accent,
                    color: tokens.accentInk,
                    boxShadow: `0 0 20px ${tokens.accentGlow}`,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 28,
                    fontWeight: 900,
                    flexShrink: 0,
                  }}
                >
                  {callout.iconText}
                </div>
              ) : (
                <div
                  aria-hidden="true"
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 15,
                    background: tokens.accentSoft,
                    border: `1.5px solid ${tokens.accent}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <VectorIcon name="target" color={tokens.accent} size={28} />
                </div>
              )}

              <BentoPill
                tokens={tokens}
                text="FOCUS · AUDIT"
                bg={tokens.vaultWellBg}
                fg={tokens.accent}
                borderColor={tokens.vaultWellBorder}
                ledColor={tokens.accent}
                ledGlow={tokens.accentGlow}
                mono
              />
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
                minWidth: 0,
                minHeight: 0,
                flex: 1,
                justifyContent: 'center',
              }}
            >
              <div
                style={{
                  fontSize: titleSize,
                  fontWeight: 900,
                  lineHeight: 1.3,
                  color: tokens.darkPanelText,
                  wordBreak: 'break-word',
                }}
              >
                {callout.title}
              </div>

              <div
                style={{
                  padding: '20px 22px',
                  borderRadius: 16,
                  background: tokens.vaultWellBg,
                  border: `1px solid ${tokens.vaultWellBorder}`,
                  borderLeft: `4px solid ${tokens.accent}`,
                  fontSize: detailSize,
                  fontWeight: 600,
                  lineHeight: 1.4,
                  color: tokens.textSecondary,
                  wordBreak: 'break-word',
                }}
              >
                {callout.detail}
              </div>
            </div>
          </TitaniumVault>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

FocusCalloutShot.displayName = 'FocusCalloutShot';
