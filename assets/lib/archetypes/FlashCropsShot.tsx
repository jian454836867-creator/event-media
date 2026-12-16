import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault, VectorIcon } from './bento';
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
    widthPct: '80%',
    padding: '28px 38px',
    textSize: 40,
    zoomTag: '1.0×',
    frameCode: 'WIDE · 1.0×',
  },
  {
    widthPct: '90%',
    padding: '32px 44px',
    textSize: 48,
    zoomTag: '2.0×',
    frameCode: 'MID · 2.0×',
  },
  {
    widthPct: '100%',
    padding: '34px 48px',
    textSize: 54,
    zoomTag: '4.0×',
    frameCode: 'MACRO · 4.0×',
  },
] as const;

/**
 * 受控叙事母版：三段递进特写硬切（FlashCropsShot · Optical Bento 3.0）
 * 三级递进 Bento 取景舱：前两级 PaperChamber 蓄力退景 → 第三级核心真相采用 TitaniumVault（配光学取景角标与 4.0× 放大标）强势撞击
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
  const isFinalVault = stageIndex === 2;

  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  const introP = interpolate(frame, [0, 10], [0, 1], CLAMP_OUT);

  const stageStartFrame = stageIndex === 0 ? 0 : stageIndex === 1 ? cut1 : cut2;
  const localFrame = Math.max(0, frame - stageStartFrame);
  const punchScale =
    stageIndex === 0
      ? 1
      : interpolate(localFrame, [0, 5], [1.05, 1], CLAMP_OUT);

  const flash1 =
    frame >= cut1 && frame < cut1 + 3
      ? interpolate(frame - cut1, [0, 3], [0.65, 0], CLAMP_LINEAR)
      : 0;
  const flash2 =
    frame >= cut2 && frame < cut2 + 3
      ? interpolate(frame - cut2, [0, 3], [0.65, 0], CLAMP_LINEAR)
      : 0;
  const flashOpacity = variant === 'flash' ? Math.max(flash1, flash2) : 0;

  const adaptiveTextSize =
    currentStage.text.length > 42
      ? Math.min(stageVisual.textSize, 42)
      : stageVisual.textSize;

  const stepLabel = `0${stageIndex + 1} / 03`;

  const renderInterior = (isVault: boolean) => {
    const bracketColor = isVault
      ? tokens.accent
      : stageIndex === 1
        ? tokens.info
        : tokens.surfaceBorder;

    return (
      <>
        {/* 精密四角光学取景框 */}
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
          <g
            fill="none"
            stroke={bracketColor}
            strokeWidth={isVault ? '2.4' : '1.6'}
            vectorEffect="non-scaling-stroke"
            strokeLinecap="round"
          >
            <path d="M 0 11 L 0 0 L 8 0" />
            <path d="M 92 0 L 100 0 L 100 11" />
            <path d="M 0 89 L 0 100 L 8 100" />
            <path d="M 92 100 L 100 100 L 100 89" />
          </g>
        </svg>

        {/* 顶部景别胶囊与倍率角标 */}
        <div
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 14,
            minWidth: 0,
          }}
        >
          <BentoPill
            tokens={tokens}
            text={currentStage.badge}
            bg={isVault ? tokens.accent : stageIndex === 1 ? tokens.info : tokens.darkPanelBg}
            fg={isVault ? tokens.accentInk : tokens.darkPanelText}
            icon={isVault ? 'target' : 'search'}
            style={{ whiteSpace: 'normal', flexShrink: 1 }}
          />

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
            <span
              style={{
                padding: '6px 16px',
                borderRadius: 999,
                background: isVault ? tokens.vaultWellBg : tokens.recessedWellBg,
                border: `1px solid ${isVault ? tokens.accent : tokens.surfaceBorder}`,
                color: isVault ? tokens.accent : paperInk,
                fontSize: 26,
                fontWeight: 900,
                fontFamily: tokens.monoFamily,
                lineHeight: 1.15,
              }}
            >
              {stageVisual.zoomTag}
            </span>
            <span
              style={{
                fontSize: 26,
                fontWeight: 800,
                color: isVault ? tokens.darkPanelMuted : paperMuted,
                fontFamily: tokens.monoFamily,
                lineHeight: 1.15,
              }}
            >
              {stepLabel}
            </span>
          </div>
        </div>

        {/* 核心递进特写文案 */}
        <div
          style={{
            position: 'relative',
            flex: 1,
            minHeight: 0,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            fontSize: adaptiveTextSize,
            fontWeight: 900,
            color: isVault ? tokens.darkPanelText : paperInk,
            lineHeight: 1.24,
            letterSpacing: '-0.015em',
            overflowWrap: 'anywhere',
          }}
        >
          {currentStage.text}
        </div>

        {/* 底部三级光学焦距标尺 */}
        <div
          aria-hidden="true"
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          {[0, 1, 2].map((idx) => {
            const active = idx === stageIndex;
            return (
              <div
                key={`crop-bar-${idx}`}
                style={{
                  flex: active ? 2.2 : 1,
                  height: 7,
                  borderRadius: 999,
                  background: active
                    ? isVault
                      ? tokens.accent
                      : tokens.info
                    : isVault
                      ? tokens.vaultWellBg
                      : tokens.recessedWellBg,
                  boxShadow: active && isVault ? `0 0 12px ${tokens.accentGlow}` : undefined,
                }}
              />
            );
          })}
        </div>
      </>
    );
  };

  return (
    <ArchetypeStage {...props} component="FlashCropsShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={76}>
        <BentoChassis
          tokens={tokens}
          padding={14}
          gap={12}
          style={{
            position: 'relative',
            flexDirection: 'column',
            opacity: introP,
          }}
        >
          {/* 顶部光学倍率遥测导栏 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
              padding: '8px 18px',
              borderRadius: 18,
              background: tokens.darkPanelBg,
              border: `1px solid ${tokens.darkPanelBorder}`,
              flexShrink: 0,
              minWidth: 0,
            }}
          >
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                minWidth: 0,
                flexShrink: 1,
              }}
            >
              <VectorIcon
                name="target"
                color={isFinalVault ? tokens.accent : tokens.info}
                size={23}
              />
              <span
                style={{
                  fontSize: 26,
                  fontWeight: 800,
                  color: tokens.darkPanelText,
                  fontFamily: tokens.monoFamily,
                  lineHeight: 1.18,
                  minWidth: 0,
                  overflowWrap: 'anywhere',
                }}
              >
                {kicker ?? stageVisual.frameCode}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              {STAGE_STYLES.map((st, idx) => {
                const active = idx === stageIndex;
                return (
                  <span
                    key={`zoom-pill-${st.zoomTag}`}
                    style={{
                      padding: '4px 12px',
                      borderRadius: 999,
                      background: active
                        ? idx === 2
                          ? tokens.accent
                          : tokens.info
                        : tokens.vaultWellBg,
                      color: active
                        ? idx === 2
                          ? tokens.accentInk
                          : tokens.darkPanelText
                        : tokens.darkPanelMuted,
                      fontSize: 26,
                      fontWeight: 900,
                      fontFamily: tokens.monoFamily,
                      lineHeight: 1.15,
                    }}
                  >
                    {st.zoomTag}
                  </span>
                );
              })}
            </div>
          </div>

          {/* 主取景舞台（第三级带 PaperChamber 叠层景深背衬） */}
          <div
            style={{
              position: 'relative',
              flex: 1,
              minHeight: 0,
              minWidth: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              paddingTop: isFinalVault ? 14 : 0,
            }}
          >
            {/* 前两级退景 PaperChamber 叠层卡檐（在终极 4.0× 撞击态呈现立体景深层次） */}
            {isFinalVault && (
              <>
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    top: 0,
                    width: '88%',
                    height: 36,
                    borderRadius: 20,
                    background: tokens.paperGradient,
                    border: `1px solid ${tokens.surfaceBorder}`,
                    opacity: 0.42,
                    pointerEvents: 'none',
                  }}
                />
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    top: 7,
                    width: '94%',
                    height: 36,
                    borderRadius: 20,
                    background: tokens.paperGradient,
                    border: `1px solid ${tokens.surfaceBorder}`,
                    opacity: 0.68,
                    pointerEvents: 'none',
                  }}
                />
              </>
            )}

            {isFinalVault ? (
              <TitaniumVault
                tokens={tokens}
                topBeamColor={tokens.accent}
                topBeamGlow={tokens.accentGlow}
                glowColor={tokens.accentSoft}
                borderColor={tokens.accent}
                watermark="4.0×"
                borderRadius={24}
                style={{
                  width: stageVisual.widthPct,
                  height: '100%',
                  padding: stageVisual.padding,
                  justifyContent: 'space-between',
                  gap: 18,
                  transform: `scale(${punchScale.toFixed(4)})`,
                  transformOrigin: 'center center',
                }}
              >
                {renderInterior(true)}
              </TitaniumVault>
            ) : (
              <PaperChamber
                tokens={tokens}
                dots
                borderColor={stageIndex === 1 ? tokens.info : tokens.surfaceBorder}
                borderRadius={24}
                style={{
                  width: stageVisual.widthPct,
                  height: stageIndex === 1 ? '94%' : '86%',
                  padding: stageVisual.padding,
                  justifyContent: 'space-between',
                  gap: 18,
                  transform: `translateY(${((1 - introP) * 16).toFixed(2)}px) scale(${punchScale.toFixed(4)})`,
                  transformOrigin: 'center center',
                }}
              >
                {renderInterior(false)}
              </PaperChamber>
            )}
          </div>

          {/* flash 模式 3 帧快门白闪层 */}
          {flashOpacity > 0.005 && (
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius: 28,
                background: tokens.maskWhite,
                opacity: flashOpacity,
                pointerEvents: 'none',
                zIndex: 10,
              }}
            />
          )}
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

FlashCropsShot.displayName = 'FlashCropsShot';
