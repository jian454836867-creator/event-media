import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import { MarkerStroke } from './primitives';
import type { BaseArchetypeProps } from './types';

export interface VoiceprintShotProps extends BaseArchetypeProps {
  /** 发言人姓名或录音来源标识 */
  readonly speaker: string;
  /** 发言人身份或职务标签（可选） */
  readonly roleLabel?: string;
  /** 录音转写正文 */
  readonly transcript: string;
  /** 需要马克笔高亮的关键词（须为 transcript 子串） */
  readonly highlightWord?: string;
  /** 音频时间戳标注（如 "00:14"） */
  readonly timestamp?: string;
  /** 声纹柱数量（默认 40） */
  readonly barsCount?: number;
  /** 声纹从动态活跃平滑阻尼至稳定包络的定格帧（默认 Math.min(Math.round(duration * 0.45), duration - 90)） */
  readonly settleFrame?: number;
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

function deterministicHash01(seed: number): number {
  let x = (Math.floor(seed) * 0x45d9f3b) | 0;
  x = ((x >>> 16) ^ x) * 0x45d9f3b;
  x = ((x >>> 16) ^ x) >>> 0;
  return x / 4294967295;
}

function smoothNoise(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = deterministicHash01(i * 7919 + 17);
  const b = deterministicHash01((i + 1) * 7919 + 17);
  const s = f * f * (3 - 2 * f);
  return a + (b - a) * s;
}

/**
 * 受控叙事母版：Optical Bento 3.0 黑钛声学监听暗舱 + 镜像渐变声纹频谱 + 高反差证言字幕舱（VoiceprintShot）
 */
export const VoiceprintShot: React.FC<VoiceprintShotProps> = (props) => {
  const {
    shotId,
    duration,
    theme,
    speaker,
    roleLabel,
    transcript,
    highlightWord,
    timestamp,
    barsCount = 40,
    settleFrame,
  } = props;

  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const defaultSettle = Math.min(Math.round(duration * 0.45), duration - 90);
  const resolvedSettle = Math.max(18, settleFrame ?? defaultSettle);
  const count = Math.max(12, Math.min(80, Math.round(barsCount)));

  const capsuleP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const cardP = interpolate(frame, [6, 20], [0, 1], CLAMP_OUT);

  const activity = 1 - interpolate(frame, [resolvedSettle - 14, resolvedSettle], [0, 1], CLAMP_OUT);
  const effectiveFrame = Math.min(frame, resolvedSettle);

  const svgWidth = 1200;
  const svgHeight = 112;
  const midY = svgHeight / 2;
  const maxHalfH = 48;
  const minHalfH = 5;
  const stepX = svgWidth / count;
  const barW = Math.max(6, Math.min(16, stepX * 0.56));

  const bars = Array.from({ length: count }, (_, i) => {
    const ratio = count > 1 ? i / (count - 1) : 0.5;
    const arch = Math.pow(Math.sin(ratio * Math.PI), 0.72);
    const steadyProfile = 0.28 + 0.72 * smoothNoise(i * 0.62 + 11.3);
    const scrollPhase = effectiveFrame * 0.38 - i * 0.48;
    const liveWave =
      0.32 +
      0.42 * smoothNoise(scrollPhase * 0.85 + 41.7) +
      0.26 * (0.5 + 0.5 * Math.sin(scrollPhase * 1.15 + i * 0.35));

    const amp = (steadyProfile * (1 - activity) + liveWave * activity) * (0.35 + 0.65 * arch);
    const halfH = Math.max(minHalfH, Math.min(maxHalfH, minHalfH + amp * (maxHalfH - minHalfH)));
    const x = i * stepX + (stepX - barW) / 2;
    const isPeak = halfH > maxHalfH * 0.56;
    return { x, halfH, isPeak };
  });

  const markStart = Math.max(
    14,
    Math.min(resolvedSettle - 6, Math.max(14, duration - 60)),
  );

  const renderTranscript = () => {
    if (!highlightWord) {
      return transcript;
    }
    const idx = transcript.indexOf(highlightWord);
    if (idx < 0) {
      return transcript;
    }
    const before = transcript.slice(0, idx);
    const after = transcript.slice(idx + highlightWord.length);
    return (
      <>
        {before}
        <MarkerStroke
          kind="highlight"
          startFrame={markStart}
          durationFrames={14}
          color={tokens.accent}
          textColorWhenHighlighted={tokens.accentInk}
        >
          {highlightWord}
        </MarkerStroke>
        {after}
      </>
    );
  };

  const transcriptFontSize =
    transcript.length > 88 ? 30 : transcript.length > 64 ? 34 : transcript.length > 42 ? 38 : 42;
  const liveDotOpacity = activity > 0.01 ? 0.55 + 0.45 * Math.sin(effectiveFrame * 0.35) * activity : 1;
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const gradUpperId = `vp-up-${shotId}`;
  const gradLowerId = `vp-lo-${shotId}`;

  return (
    <ArchetypeStage {...props} component="VoiceprintShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={80}>
        <BentoChassis
          tokens={tokens}
          style={{
            width: '88%',
            maxWidth: transcript.length <= 28 ? 1240 : 1380,
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
          }}
        >
          {/* 上舱：黑钛声学监听暗舱 + 镜像渐变声纹频谱 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            watermark="REC"
            style={{
              padding: '20px 32px',
              justifyContent: 'center',
              gap: 14,
              opacity: capsuleP,
              transform: `translateY(${((1 - capsuleP) * 14).toFixed(2)}px)`,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flexWrap: 'wrap' }}>
                <span
                  aria-hidden="true"
                  style={{
                    width: 13,
                    height: 13,
                    borderRadius: 999,
                    background: tokens.accent,
                    boxShadow: `0 0 12px ${tokens.accentGlow}`,
                    opacity: interpolate(liveDotOpacity, [0, 1], [0.4, 1], CLAMP_LINEAR),
                    flexShrink: 0,
                  }}
                />
                <VectorIcon name="mic" color={tokens.accent} size={26} />
                <span
                  style={{
                    fontSize: 31,
                    fontWeight: 900,
                    color: tokens.darkPanelText,
                    lineHeight: 1.2,
                    wordBreak: 'break-word',
                  }}
                >
                  {speaker}
                </span>
                {roleLabel && (
                  <BentoPill
                    tokens={tokens}
                    text={roleLabel}
                    bg={tokens.vaultWellBg}
                    fg={tokens.textSecondary}
                    borderColor={tokens.vaultWellBorder}
                    style={{ whiteSpace: 'normal', flexShrink: 1 }}
                  />
                )}
              </div>

              {timestamp && (
                <BentoPill
                  tokens={tokens}
                  icon="clock"
                  text={timestamp}
                  bg={tokens.accentSoft}
                  fg={tokens.accent}
                  borderColor={tokens.accent}
                  mono
                />
              )}
            </div>

            {/* 镜像渐变声纹暗槽 */}
            <div
              style={{
                height: 104,
                borderRadius: 16,
                background: tokens.darkPanelBg,
                border: `1px solid ${tokens.vaultWellBorder}`,
                padding: '10px 22px',
                display: 'flex',
                alignItems: 'center',
                boxSizing: 'border-box',
              }}
            >
              <svg
                aria-hidden="true"
                viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                width="100%"
                height="100%"
                preserveAspectRatio="none"
                style={{ display: 'block', overflow: 'visible' }}
              >
                <defs>
                  <linearGradient id={gradUpperId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={tokens.accent} />
                    <stop offset="100%" stopColor={tokens.info} />
                  </linearGradient>
                  <linearGradient id={gradLowerId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={tokens.info} stopOpacity={0.72} />
                    <stop offset="100%" stopColor={tokens.accent} stopOpacity={0.28} />
                  </linearGradient>
                </defs>

                <line
                  x1={0}
                  y1={midY}
                  x2={svgWidth}
                  y2={midY}
                  stroke={tokens.vaultWellBorder}
                  strokeWidth={2}
                />

                {bars.map((bar, i) => (
                  <g key={`vp-bar-${i}`}>
                    <rect
                      x={bar.x.toFixed(2)}
                      y={(midY - bar.halfH - 1).toFixed(2)}
                      width={barW.toFixed(2)}
                      height={bar.halfH.toFixed(2)}
                      rx={(barW / 2).toFixed(2)}
                      fill={bar.isPeak ? `url(#${gradUpperId})` : tokens.darkPanelMuted}
                      opacity={bar.isPeak ? 1 : 0.62}
                    />
                    <rect
                      x={bar.x.toFixed(2)}
                      y={(midY + 1).toFixed(2)}
                      width={barW.toFixed(2)}
                      height={(bar.halfH * 0.78).toFixed(2)}
                      rx={(barW / 2).toFixed(2)}
                      fill={`url(#${gradLowerId})`}
                      opacity={bar.isPeak ? 0.92 : 0.45}
                    />
                  </g>
                ))}
              </svg>
            </div>
          </TitaniumVault>

          {/* 下舱：高反差证言字幕 PaperChamber */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              padding: '26px 36px',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 24,
              opacity: cardP,
              transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
            }}
          >
            <div
              aria-hidden="true"
              style={{
                width: 8,
                alignSelf: 'stretch',
                borderRadius: 999,
                background: tokens.accent,
                boxShadow: `0 0 14px ${tokens.accentGlow}`,
                flexShrink: 0,
              }}
            />
            <div
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: transcriptFontSize,
                fontWeight: 800,
                lineHeight: 1.4,
                color: paperInk,
                letterSpacing: '-0.01em',
                wordBreak: 'break-word',
                textWrap: 'pretty',
              }}
            >
              {renderTranscript()}
            </div>
          </PaperChamber>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

VoiceprintShot.displayName = 'VoiceprintShot';
