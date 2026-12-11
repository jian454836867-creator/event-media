import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import type { ArchetypeThemeTokens } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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
        onMain: tokens.maskWhite,
      };
    case 'positive':
      return {
        main: tokens.positive,
        soft: tokens.positiveSoft,
        onMain: tokens.maskWhite,
      };
    case 'info':
      return {
        main: tokens.info,
        soft: tokens.infoSoft,
        onMain: tokens.maskWhite,
      };
    case 'accent':
    default:
      return {
        main: tokens.accent,
        soft: tokens.accentSoft,
        onMain: tokens.accentInk,
      };
  }
}

/**
 * 受控叙事母版：多格并行分栏（SplitPanelsShot）
 * - diag3：3 列编辑部竖栏 + 斜切色块顶眉错峰砸入
 * - quad4：2×2 四象限并行场景网格错峰弹出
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

  const isPaperCard = tokens.preferLightSurface;
  const cardBg = isPaperCard ? tokens.paperBg : tokens.surfaceBg;
  const ink = isPaperCard ? tokens.paperInk : tokens.textPrimary;
  const muted = isPaperCard ? tokens.paperInkMuted : tokens.textMuted;

  if (variant === 'quad4') {
    const items = panels.slice(0, 4);

    return (
      <ArchetypeStage {...props} component="SplitPanelsShot" contractProps={props}>
        <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
          <div
            style={{
              width: '100%',
              height: '100%',
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gridTemplateRows: 'repeat(2, minmax(0, 1fr))',
              gap: 24,
              boxSizing: 'border-box',
            }}
          >
            {items.map((panel, idx) => {
              const start = idx * staggerFrames;
              const p = interpolate(frame, [start, start + 12], [0, 1], CLAMP_OUT);
              const scale = interpolate(p, [0, 1], [0.94, 1]);
              const tone = panel.tone ?? 'accent';
              const toneColors = resolveToneColors(tokens, tone);
              const metricColor =
                isPaperCard && tone === 'accent' ? tokens.paperInk : toneColors.main;

              return (
                <div
                  key={`quad-${idx}`}
                  style={{
                    borderRadius: 22,
                    background: cardBg,
                    border: `2px solid ${tokens.surfaceBorder}`,
                    boxShadow: tokens.shadowMd,
                    padding: '26px 32px',
                    boxSizing: 'border-box',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 14,
                    opacity: p,
                    transform: `translateY(${((1 - p) * 20).toFixed(2)}px) scale(${scale.toFixed(4)})`,
                  }}
                >
                  {/* 顶部色条与标签行 */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div
                      style={{
                        width: '100%',
                        height: 6,
                        borderRadius: 999,
                        background: toneColors.main,
                      }}
                    />
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}
                    >
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '6px 18px',
                          borderRadius: 999,
                          background: toneColors.main,
                          color: toneColors.onMain,
                          fontSize: 26,
                          fontWeight: 900,
                          lineHeight: 1.2,
                        }}
                      >
                        {panel.tag}
                      </span>
                      <span
                        style={{
                          fontSize: 26,
                          fontWeight: 800,
                          color: muted,
                          fontFamily: tokens.monoFamily,
                        }}
                      >
                        {`0${idx + 1}`}
                      </span>
                    </div>
                  </div>

                  {/* 标题 */}
                  <div
                    style={{
                      fontSize: 34,
                      fontWeight: 900,
                      color: ink,
                      lineHeight: 1.25,
                    }}
                  >
                    {panel.title}
                  </div>

                  {/* 核心指标 */}
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      alignSelf: 'flex-start',
                      padding: '8px 18px',
                      borderRadius: 12,
                      background: toneColors.soft,
                      borderLeft: `6px solid ${toneColors.main}`,
                      fontSize: 40,
                      fontWeight: 900,
                      color: metricColor,
                      fontFamily: tokens.monoFamily,
                      lineHeight: 1.15,
                    }}
                  >
                    {panel.metric}
                  </div>
                </div>
              );
            })}
          </div>
        </ShotFrame>
      </ArchetypeStage>
    );
  }

  // 默认 'diag3'：3 列斜角顶眉竖栏
  const items = panels.slice(0, 3);

  return (
    <ArchetypeStage {...props} component="SplitPanelsShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="grid-3card" top={168} bottom={180} padX={76} gap={28}>
        {items.map((panel, idx) => {
          const start = idx * staggerFrames;
          const p = interpolate(frame, [start, start + 12], [0, 1], CLAMP_OUT);
          const slamScale = interpolate(p, [0, 1], [1.06, 1]);
          const tone = panel.tone ?? 'accent';
          const toneColors = resolveToneColors(tokens, tone);
          const metricColor =
            isPaperCard && tone === 'accent' ? tokens.paperInk : toneColors.main;

          return (
            <div
              key={`diag-${idx}`}
              style={{
                position: 'relative',
                borderRadius: 24,
                background: cardBg,
                border: `2px solid ${tokens.surfaceBorder}`,
                boxShadow: tokens.shadowLg,
                boxSizing: 'border-box',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                opacity: p,
                transform: `translateY(${((1 - p) * -28).toFixed(2)}px) scale(${slamScale.toFixed(4)})`,
              }}
            >
              {/* 斜切顶部色块装饰层 + 顶眉文案 */}
              <div
                style={{
                  position: 'relative',
                  padding: '28px 30px 42px 30px',
                }}
              >
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    borderTopLeftRadius: 22,
                    borderTopRightRadius: 22,
                    background: toneColors.main,
                    clipPath: 'polygon(0 0, 100% 0, 100% 76%, 0 100%)',
                    pointerEvents: 'none',
                  }}
                />

                <div
                  style={{
                    position: 'relative',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <span
                    style={{
                      fontSize: 28,
                      fontWeight: 900,
                      color: toneColors.onMain,
                      lineHeight: 1.2,
                    }}
                  >
                    {panel.tag}
                  </span>
                  <span
                    style={{
                      fontSize: 26,
                      fontWeight: 900,
                      color: toneColors.onMain,
                      fontFamily: tokens.monoFamily,
                      opacity: 0.85,
                    }}
                  >
                    {`0${idx + 1}`}
                  </span>
                </div>
              </div>

              {/* 栏体主标题与核心指标 */}
              <div
                style={{
                  flex: 1,
                  padding: '24px 30px 34px 30px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 24,
                }}
              >
                <div
                  style={{
                    fontSize: 38,
                    fontWeight: 900,
                    color: ink,
                    lineHeight: 1.28,
                  }}
                >
                  {panel.title}
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 16,
                  }}
                >
                  <div
                    style={{
                      width: '100%',
                      height: 2,
                      background: tokens.chartGrid,
                    }}
                  />
                  <div
                    style={{
                      padding: '14px 20px',
                      borderRadius: 14,
                      background: toneColors.soft,
                      borderLeft: `6px solid ${toneColors.main}`,
                      fontSize: 44,
                      fontWeight: 900,
                      color: metricColor,
                      fontFamily: tokens.monoFamily,
                      lineHeight: 1.15,
                    }}
                  >
                    {panel.metric}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </ShotFrame>
    </ArchetypeStage>
  );
};

SplitPanelsShot.displayName = 'SplitPanelsShot';
