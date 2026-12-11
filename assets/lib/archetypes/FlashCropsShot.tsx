import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface FlashCropStage {
  /** 当前景别阶段标签（如 "远景" / "中景" / "特写"） */
  readonly badge: string;
  /** 当前景别核心文案 */
  readonly text: string;
}

export interface FlashCropsShotProps extends BaseArchetypeProps {
  /** 切换模式：flash（快门闪光硬切）| jump（取景步进硬切），默认 'flash' */
  readonly variant?: 'flash' | 'jump';
  /** 严格 3 段递进特写：远景 → 中景 → 近景 */
  readonly stages: readonly [FlashCropStage, FlashCropStage, FlashCropStage];
  /** 第 1→2 段、第 2→3 段硬切帧号（默认 [22, 46]） */
  readonly cutFrames?: readonly [number, number];
  /** 可选顶部取景眉标 */
  readonly kicker?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const CLAMP_LINEAR = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
} as const;

const STAGE_STYLES = [
  {
    widthPct: '74%',
    padding: '38px 48px',
    textSize: 42,
    badgeSize: 26,
    borderWidth: 2,
    frameCode: 'WIDE · 1.0x',
  },
  {
    widthPct: '85%',
    padding: '44px 54px',
    textSize: 52,
    badgeSize: 28,
    borderWidth: 3,
    frameCode: 'MID · 1.5x',
  },
  {
    widthPct: '96%',
    padding: '50px 60px',
    textSize: 62,
    badgeSize: 30,
    borderWidth: 4,
    frameCode: 'CLOSE · 2.4x',
  },
] as const;

/**
 * 受控叙事母版：三段递进特写硬切（FlashCropsShot）
 * 融合快门闪光硬切（flash）与取景步进硬切（jump），通过字号与画幅递进放大焦点
 */
export const FlashCropsShot: React.FC<FlashCropsShotProps> = (props) => {
  const {
    shotId,
    theme,
    variant = 'flash',
    stages,
    cutFrames = [22, 46],
    kicker,
  } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const [cut1, cut2] = cutFrames;
  const stageIndex: 0 | 1 | 2 = frame < cut1 ? 0 : frame < cut2 ? 1 : 2;
  const currentStage = stages[stageIndex];
  const stageVisual = STAGE_STYLES[stageIndex];

  const isPaperCard = tokens.preferLightSurface;
  const cardBg = isPaperCard ? tokens.paperBg : tokens.surfaceBg;
  const ink = isPaperCard ? tokens.paperInk : tokens.textPrimary;
  const muted = isPaperCard ? tokens.paperInkMuted : tokens.textMuted;

  // 首段入场动效（阻尼归零，零抖动）
  const introP = interpolate(frame, [0, 10], [0, 1], CLAMP_OUT);

  // 每次硬切后的微幅定格冲击（严格 <= 1.06，满足 DOM 缩放 <= 1.12 门禁）
  const stageStartFrame = stageIndex === 0 ? 0 : stageIndex === 1 ? cut1 : cut2;
  const localFrame = Math.max(0, frame - stageStartFrame);
  const punchScale =
    stageIndex === 0
      ? 1
      : interpolate(localFrame, [0, 5], [1.06, 1], CLAMP_OUT);

  // flash 模式：每次硬切触发 3 帧快门白闪（0.65 -> 0）
  const flash1 =
    frame >= cut1 && frame < cut1 + 3
      ? interpolate(frame - cut1, [0, 3], [0.65, 0], CLAMP_LINEAR)
      : 0;
  const flash2 =
    frame >= cut2 && frame < cut2 + 3
      ? interpolate(frame - cut2, [0, 3], [0.65, 0], CLAMP_LINEAR)
      : 0;
  const flashOpacity = variant === 'flash' ? Math.max(flash1, flash2) : 0;

  const borderColor =
    stageIndex === 2
      ? tokens.accent
      : stageIndex === 1
        ? tokens.info
        : tokens.surfaceBorder;

  const badgeBg =
    stageIndex === 2
      ? tokens.accent
      : stageIndex === 1
        ? tokens.info
        : tokens.darkPanelBg;

  const badgeColor =
    stageIndex === 2
      ? tokens.accentInk
      : stageIndex === 1
        ? tokens.maskWhite
        : tokens.darkPanelText;

  const stepLabel = `0${stageIndex + 1} / 03`;

  return (
    <ArchetypeStage {...props} component="FlashCropsShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {/* 取景器顶栏状态条 */}
          <div
            style={{
              width: stageVisual.widthPct,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 18,
              opacity: introP,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 14,
              }}
            >
              <span
                style={{
                  display: 'inline-block',
                  width: 14,
                  height: 14,
                  borderRadius: 999,
                  background: stageIndex === 2 ? tokens.danger : tokens.accent,
                }}
              />
              <span
                style={{
                  fontSize: 26,
                  fontWeight: 800,
                  color: tokens.textPrimary,
                  fontFamily: tokens.monoFamily,
                  letterSpacing: 1,
                }}
              >
                {kicker ?? stageVisual.frameCode}
              </span>
            </div>

            {variant === 'jump' ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 16,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {[0, 1, 2].map((idx) => (
                    <div
                      key={`step-seg-${idx}`}
                      style={{
                        width: idx === stageIndex ? 44 : 20,
                        height: 8,
                        borderRadius: 999,
                        background:
                          idx <= stageIndex
                            ? tokens.accent
                            : tokens.darkPanelBorder,
                      }}
                    />
                  ))}
                </div>
                <span
                  style={{
                    fontSize: 28,
                    fontWeight: 900,
                    color: tokens.accent,
                    fontFamily: tokens.monoFamily,
                  }}
                >
                  {stepLabel}
                </span>
              </div>
            ) : (
              <span
                style={{
                  fontSize: 26,
                  fontWeight: 800,
                  color: tokens.textSecondary,
                  fontFamily: tokens.monoFamily,
                }}
              >
                {`${stageVisual.frameCode} · ${stepLabel}`}
              </span>
            )}
          </div>

          {/* 三段递进主卡片 */}
          <div
            style={{
              position: 'relative',
              width: stageVisual.widthPct,
              borderRadius: 24,
              background: cardBg,
              border: `${stageVisual.borderWidth}px solid ${borderColor}`,
              boxShadow: tokens.shadowLg,
              padding: stageVisual.padding,
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              gap: 24,
              opacity: introP,
              transform: `translateY(${((1 - introP) * 18).toFixed(2)}px) scale(${punchScale.toFixed(4)})`,
            }}
          >
            {/* 四角取景框标线（SVG overflow: visible） */}
            <svg
              aria-hidden="true"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              style={{
                position: 'absolute',
                inset: 14,
                width: 'calc(100% - 28px)',
                height: 'calc(100% - 28px)',
                pointerEvents: 'none',
                overflow: 'visible',
              }}
            >
              <path
                d="M 0 10 L 0 0 L 10 0"
                fill="none"
                stroke={borderColor}
                strokeWidth="1.2"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d="M 90 0 L 100 0 L 100 10"
                fill="none"
                stroke={borderColor}
                strokeWidth="1.2"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d="M 0 90 L 0 100 L 10 100"
                fill="none"
                stroke={borderColor}
                strokeWidth="1.2"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d="M 90 100 L 100 100 L 100 90"
                fill="none"
                stroke={borderColor}
                strokeWidth="1.2"
                vectorEffect="non-scaling-stroke"
              />
            </svg>

            {/* 阶段徽标行 */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
              }}
            >
              <span
                style={{
                  display: 'inline-block',
                  padding: '8px 22px',
                  borderRadius: 999,
                  background: badgeBg,
                  color: badgeColor,
                  fontSize: stageVisual.badgeSize,
                  fontWeight: 900,
                  lineHeight: 1.2,
                }}
              >
                {currentStage.badge}
              </span>
              <span
                style={{
                  fontSize: 26,
                  fontWeight: 800,
                  color: muted,
                  fontFamily: tokens.monoFamily,
                }}
              >
                {`CROP ${stepLabel}`}
              </span>
            </div>

            {/* 递进特写主文案 */}
            <div
              style={{
                fontSize: stageVisual.textSize,
                fontWeight: 900,
                color: ink,
                lineHeight: 1.25,
                letterSpacing: -0.5,
              }}
            >
              {currentStage.text}
            </div>

            {/* 底部焦距进度条 */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                paddingTop: 6,
              }}
            >
              {[0, 1, 2].map((idx) => (
                <div
                  key={`crop-bar-${idx}`}
                  style={{
                    flex: idx === stageIndex ? 2 : 1,
                    height: 8,
                    borderRadius: 999,
                    background:
                      idx === stageIndex
                        ? stageIndex === 2
                          ? tokens.accent
                          : tokens.info
                        : tokens.chartGrid,
                  }}
                />
              ))}
            </div>
          </div>

          {/* flash 模式 3 帧快门白闪层 */}
          {flashOpacity > 0.005 && (
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius: 24,
                background: tokens.maskWhite,
                opacity: flashOpacity,
                pointerEvents: 'none',
              }}
            />
          )}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

FlashCropsShot.displayName = 'FlashCropsShot';
