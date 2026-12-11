import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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
 * 新受控叙事母版 6：认知翻转卡（CognitionFlipShot）
 * 复刻 motionlib/renzhi.js rzflip：灰色「你以为」→ 3D 翻面成金边「其实」+ 墨迹角章
 * 严格遵守 CSS 3D 红线：preserve-3d 容器不挂 filter 或半透明 opacity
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
  const entryY = interpolate(frame, [0, 14], [24, 0], CLAMP_OUT);

  const faceBase: React.CSSProperties = {
    position: 'absolute',
    inset: 0,
    borderRadius: 28,
    padding: '54px 68px',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    gap: 28,
    boxSizing: 'border-box',
    backfaceVisibility: 'hidden',
    WebkitBackfaceVisibility: 'hidden',
    overflow: 'hidden',
  };

  return (
    <ArchetypeStage {...props} component="CognitionFlipShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={160}>
        <div
          style={{
            width: '100%',
            height: '86%',
            perspective: 1600,
            transform: `translateY(${entryY.toFixed(2)}px)`,
          }}
        >
          {/* preserve-3d 容器严禁挂 filter 或 opacity */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: '100%',
              transformStyle: 'preserve-3d',
              transform: `rotateY(${rotateY.toFixed(2)}deg)`,
            }}
          >
            {/* 正面：你以为 */}
            <div
              style={{
                ...faceBase,
                background: tokens.darkPanelAltBg,
                border: `2px solid ${tokens.darkPanelBorder}`,
                boxShadow: tokens.shadowLg,
              }}
            >
              <div
                style={{
                  alignSelf: 'flex-start',
                  padding: '8px 22px',
                  borderRadius: 999,
                  background: `color-mix(in srgb, ${tokens.darkPanelText} 10%, transparent)`,
                  color: tokens.darkPanelMuted,
                  fontSize: 30,
                  fontWeight: 800,
                  letterSpacing: '0.06em',
                }}
              >
                {front.kicker}
              </div>
              <div
                style={{
                  fontSize: 56,
                  fontWeight: 900,
                  lineHeight: 1.32,
                  color: tokens.darkPanelText,
                }}
              >
                {front.statement}
              </div>
            </div>

            {/* 背面：其实 */}
            <div
              style={{
                ...faceBase,
                background: tokens.preferLightSurface ? tokens.paperBg : tokens.surfaceAltBg,
                border: `3px solid ${tokens.accent}`,
                boxShadow: tokens.shadowLg,
                transform: 'rotateY(180deg)',
              }}
            >
              <div
                style={{
                  alignSelf: 'flex-start',
                  padding: '8px 24px',
                  borderRadius: 999,
                  background: tokens.accent,
                  color: tokens.accentInk,
                  fontSize: 30,
                  fontWeight: 900,
                  letterSpacing: '0.06em',
                }}
              >
                {back.kicker}
              </div>
              <div
                style={{
                  fontSize: 56,
                  fontWeight: 900,
                  lineHeight: 1.32,
                  color: tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary,
                  paddingRight: stamp ? 180 : 0,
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
                <div style={{ position: 'absolute', right: 44, bottom: 28 }}>
                  <InkStamp
                    text={stamp.text}
                    subtext={stamp.subtext ?? 'INSIGHT'}
                    startFrame={stamp.revealFrame}
                    color={tokens.accent}
                    size={172}
                    rotateDeg={-10}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

CognitionFlipShot.displayName = 'CognitionFlipShot';
