import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import { InkStamp, MarkerStroke } from './primitives';
import type { BaseArchetypeProps } from './types';

export interface CognitionSideSpec {
  readonly kicker: string;
  readonly statement: string;
  /** 可选需要用马克笔高亮的关键词（须为 statement 的子串） */
  readonly highlightWord?: string;
}

export interface CognitionFlipShotProps extends BaseArchetypeProps {
  /** 正面（旧认知 / 误区，如「你以为」） */
  readonly front: CognitionSideSpec;
  /** 背面（真相 / 底层逻辑，如「其实」） */
  readonly back: CognitionSideSpec;
  /** 开始翻面的帧号（默认 38） */
  readonly flipStartFrame?: number;
  /** 翻面持续帧数（默认 18，避开 90° 侧立死点） */
  readonly flipDurationFrames?: number;
  /** 可选翻面后盖在右下角的墨迹印章 */
  readonly stamp?: {
    readonly text: string;
    readonly subtext?: string;
    readonly revealFrame: number;
  };
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const colorMix = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

function renderWithHighlight(
  text: string,
  word: string | undefined,
  startFrame: number,
  color: string,
  inkColor: string,
) {
  if (!word) return text;
  const idx = text.indexOf(word);
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <MarkerStroke
        kind="highlight"
        startFrame={startFrame}
        color={color}
        textColorWhenHighlighted={inkColor}
      >
        {word}
      </MarkerStroke>
      {text.slice(idx + word.length)}
    </>
  );
}

/**
 * 受控叙事母版 6：认知翻转卡（CognitionFlipShot · Optical Bento 3.0）
 * 左侧翻转相位标尺舱 + 右侧 3D 双面翻转舱（正面 PaperChamber 旧认知纸舱 → 背面 TitaniumVault 黑钛底层真相暗舱）
 * 严格遵守 CSS 3D 红线：preserve-3d 容器及祖先不挂 filter / backdrop-filter / 半透明 opacity
 */
export const CognitionFlipShot: React.FC<CognitionFlipShotProps> = (props) => {
  const {
    shotId,
    theme,
    front,
    back,
    flipStartFrame = 38,
    flipDurationFrames = 18,
    stamp,
  } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const flipP = interpolate(
    frame,
    [flipStartFrame, flipStartFrame + Math.max(8, flipDurationFrames)],
    [0, 1],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: Easing.inOut(Easing.cubic),
    },
  );
  const rotateY = flipP * 180;
  const entryY = interpolate(frame, [0, 14], [20, 0], CLAMP_OUT);
  const isFlipped = flipP >= 0.5;

  const isLight = tokens.preferLightSurface;
  const paperInk = isLight ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = isLight ? tokens.paperInkMuted : tokens.textMuted;

  const frontSize =
    front.statement.length > 44
      ? 36
      : front.statement.length > 26
        ? 44
        : front.statement.length > 15
          ? 54
          : 60;
  const backSize =
    back.statement.length > 44
      ? 36
      : back.statement.length > 26
        ? 44
        : back.statement.length > 15
          ? 54
          : 60;

  const faceWrapper: React.CSSProperties = {
    position: 'absolute',
    inset: 0,
    backfaceVisibility: 'hidden',
    WebkitBackfaceVisibility: 'hidden',
  };

  return (
    <ArchetypeStage {...props} component="CognitionFlipShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={88}>
        <BentoChassis
          tokens={tokens}
          padding={12}
          gap={14}
          style={{
            width: '88%',
            maxWidth: 1340,
            height: 410,
            backdropFilter: 'none',
            WebkitBackdropFilter: 'none',
            transform: `translateY(${entryY.toFixed(2)}px)`,
          }}
        >
          {/* 左舱：翻转相位指示轨（不翻转，提供非对称 Bento 锚定感） */}
          <PaperChamber
            tokens={tokens}
            borderColor={isFlipped ? colorMix(tokens.accent, 48) : undefined}
            style={{
              width: 172,
              flexShrink: 0,
              padding: '24px 18px',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
            }}
          >
            <div
              style={{
                width: 50,
                height: 50,
                borderRadius: 15,
                background: isFlipped ? tokens.accent : tokens.recessedWellBg,
                boxShadow: isFlipped
                  ? `0 0 18px ${tokens.accentGlow}`
                  : tokens.recessedWellShadow,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <VectorIcon
                name={isFlipped ? 'bolt' : 'search'}
                color={isFlipped ? tokens.accentInk : paperMuted}
                size={27}
              />
            </div>

            {/* 满量程内凹翻转进度条 */}
            <div
              aria-hidden="true"
              style={{
                flex: 1,
                width: 16,
                borderRadius: 999,
                background: tokens.recessedWellBg,
                boxShadow: tokens.recessedWellShadow,
                border: `1px solid ${tokens.surfaceBorder}`,
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-start',
              }}
            >
              <div
                style={{
                  width: '100%',
                  height: `${(25 + flipP * 75).toFixed(1)}%`,
                  borderRadius: 999,
                  background: isFlipped
                    ? `linear-gradient(180deg, ${tokens.info} 0%, ${tokens.accent} 100%)`
                    : colorMix(paperInk, 30),
                  boxShadow: isFlipped ? `0 0 12px ${tokens.accentGlow}` : 'none',
                }}
              />
            </div>

            <div
              style={{
                padding: '7px 16px',
                borderRadius: 999,
                background: isFlipped ? tokens.darkPanelBg : tokens.recessedWellBg,
                color: isFlipped ? tokens.accent : paperMuted,
                fontFamily: tokens.monoFamily,
                fontSize: 28,
                fontWeight: 900,
              }}
            >
              {isFlipped ? '02/02' : '01/02'}
            </div>
          </PaperChamber>

          {/* 右舱：3D 翻转舞台（preserve-3d 严禁挂 filter 或 opacity） */}
          <div
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              perspective: 1600,
            }}
          >
            <div
              style={{
                position: 'relative',
                width: '100%',
                height: '100%',
                transformStyle: 'preserve-3d',
                transform: `rotateY(${rotateY.toFixed(2)}deg)`,
              }}
            >
              {/* 正面：PaperChamber 旧认知 / 表面误区 */}
              <div style={faceWrapper}>
                <PaperChamber
                  tokens={tokens}
                  dots
                  style={{
                    width: '100%',
                    height: '100%',
                    padding: '32px 46px',
                    justifyContent: 'center',
                    gap: 22,
                  }}
                >
                  <div
                    style={{
                      alignSelf: 'flex-start',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 11,
                      padding: '10px 26px',
                      borderRadius: 999,
                      background: tokens.recessedWellBg,
                      boxShadow: tokens.recessedWellShadow,
                      border: `1px solid ${tokens.surfaceBorder}`,
                      color: paperMuted,
                      fontSize: 32,
                      fontWeight: 800,
                      letterSpacing: '0.04em',
                      maxWidth: '100%',
                    }}
                  >
                    <VectorIcon name="cross" color={tokens.danger} size={26} />
                    <span style={{ minWidth: 0 }}>{front.kicker}</span>
                  </div>

                  <div
                    style={{
                      fontSize: frontSize,
                      fontWeight: 900,
                      lineHeight: 1.35,
                      color: paperInk,
                      textWrap: 'balance',
                      minWidth: 0,
                    }}
                  >
                    {renderWithHighlight(
                      front.statement,
                      front.highlightWord,
                      12,
                      tokens.dangerSoft,
                      tokens.danger,
                    )}
                  </div>
                </PaperChamber>
              </div>

              {/* 背面：TitaniumVault 阳极黑钛底层真相暗舱 */}
              <div
                style={{
                  ...faceWrapper,
                  transform: 'rotateY(180deg)',
                }}
              >
                <TitaniumVault
                  tokens={tokens}
                  topBeamColor={tokens.accent}
                  topBeamGlow={tokens.accentGlow}
                  glowColor={tokens.accentSoft}
                  borderColor={colorMix(tokens.accent, 52)}
                  watermark="02"
                  style={{
                    width: '100%',
                    height: '100%',
                    padding: '32px 46px',
                    justifyContent: 'center',
                    gap: 22,
                  }}
                >
                  <div
                    style={{
                      alignSelf: 'flex-start',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 11,
                      padding: '10px 26px',
                      borderRadius: 999,
                      background: tokens.accent,
                      color: tokens.accentInk,
                      boxShadow: `0 0 22px ${tokens.accentGlow}`,
                      fontSize: 32,
                      fontWeight: 900,
                      letterSpacing: '0.04em',
                      maxWidth: '100%',
                    }}
                  >
                    <VectorIcon name="check" color={tokens.accentInk} size={26} />
                    <span style={{ minWidth: 0 }}>{back.kicker}</span>
                  </div>

                  <div
                    style={{
                      fontSize: backSize,
                      fontWeight: 900,
                      lineHeight: 1.35,
                      color: tokens.darkPanelText,
                      paddingRight: stamp ? 180 : 0,
                      textWrap: 'balance',
                      minWidth: 0,
                    }}
                  >
                    {renderWithHighlight(
                      back.statement,
                      back.highlightWord,
                      flipStartFrame + flipDurationFrames + 4,
                      tokens.accent,
                      tokens.accentInk,
                    )}
                  </div>

                  {stamp && (
                    <div style={{ position: 'absolute', right: 34, bottom: 22 }}>
                      <InkStamp
                        text={stamp.text}
                        subtext={stamp.subtext ?? 'INSIGHT'}
                        startFrame={stamp.revealFrame}
                        color={tokens.accent}
                        size={152}
                        rotateDeg={-10}
                      />
                    </div>
                  )}
                </TitaniumVault>
              </div>
            </div>
          </div>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

CognitionFlipShot.displayName = 'CognitionFlipShot';
