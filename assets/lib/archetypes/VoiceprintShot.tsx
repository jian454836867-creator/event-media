import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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
 * 受控叙事母版：声纹取证卡（VoiceprintShot）
 * 上方深色录音胶囊展示发言人、时间戳与确定性 SVG 声纹（活跃期脉动，定格帧后平滑阻尼为稳定包络）；
 * 下方浅色编辑部纸卡展示转写原话并支持 MarkerStroke 关键词高亮。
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

  // 入场动效
  const capsuleP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const cardP = interpolate(frame, [6, 20], [0, 1], CLAMP_OUT);

  // 活跃系数：resolvedSettle 前为 1，末尾 14 帧平滑阻尼归零，定格后完全静止无抖动
  const activity = 1 - interpolate(frame, [resolvedSettle - 14, resolvedSettle], [0, 1], CLAMP_OUT);
  // 冻结采样时钟：到达 resolvedSettle 后时钟停驻，确保零无限动画
  const effectiveFrame = Math.min(frame, resolvedSettle);

  const svgWidth = 1200;
  const svgHeight = 108;
  const midY = svgHeight / 2;
  const maxBarH = 92;
  const minBarH = 12;
  const stepX = svgWidth / count;
  const barW = Math.max(6, Math.min(18, stepX * 0.56));

  const bars = Array.from({ length: count }, (_, i) => {
    const ratio = count > 1 ? i / (count - 1) : 0.5;
    // 中部隆起的自然语音包络
    const arch = Math.pow(Math.sin(ratio * Math.PI), 0.72);
    // 静态定格时的经典声纹轮廓
    const steadyProfile = 0.28 + 0.72 * smoothNoise(i * 0.62 + 11.3);
    // 活跃期的确定性滚动音节脉动
    const scrollPhase = effectiveFrame * 0.38 - i * 0.48;
    const liveWave =
      0.32 +
      0.42 * smoothNoise(scrollPhase * 0.85 + 41.7) +
      0.26 * (0.5 + 0.5 * Math.sin(scrollPhase * 1.15 + i * 0.35));

    const amp = (steadyProfile * (1 - activity) + liveWave * activity) * (0.35 + 0.65 * arch);
    const barH = Math.max(minBarH, Math.min(maxBarH, minBarH + amp * (maxBarH - minBarH)));
    const x = i * stepX + (stepX - barW) / 2;
    const y = midY - barH / 2;
    const isPeak = barH > maxBarH * 0.56;
    return { x, y, barH, isPeak };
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

  const transcriptFontSize = transcript.length > 68 ? 34 : transcript.length > 44 ? 38 : 44;
  const liveDotOpacity = activity > 0.01 ? 0.55 + 0.45 * Math.sin(effectiveFrame * 0.35) * activity : 1;

  return (
    <ArchetypeStage {...props} component="VoiceprintShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={96}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'stretch',
            gap: 24,
          }}
        >
          {/* 顶部深色录音胶囊：发言人 + 时间戳 + 确定性 SVG 声纹 */}
          <div
            style={{
              width: '100%',
              borderRadius: 28,
              background: tokens.darkPanelBg,
              border: `2px solid ${tokens.darkPanelBorder}`,
              boxShadow: tokens.shadowLg,
              padding: '26px 40px 28px',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              gap: 20,
              opacity: capsuleP,
              transform: `translateY(${((1 - capsuleP) * 16).toFixed(2)}px)`,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 20,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 0 }}>
                <span
                  aria-hidden="true"
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: 999,
                    background: tokens.accent,
                    opacity: interpolate(liveDotOpacity, [0, 1], [0.4, 1], CLAMP_LINEAR),
                    flexShrink: 0,
                  }}
                />
                <span
                  style={{
                    fontSize: 30,
                    fontWeight: 900,
                    color: tokens.darkPanelText,
                    lineHeight: 1.2,
                  }}
                >
                  {speaker}
                </span>
                {roleLabel && (
                  <span
                    style={{
                      fontSize: 26,
                      fontWeight: 700,
                      color: tokens.darkPanelMuted,
                      background: tokens.darkPanelAltBg,
                      border: `1.5px solid ${tokens.darkPanelBorder}`,
                      borderRadius: 999,
                      padding: '4px 18px',
                      lineHeight: 1.25,
                    }}
                  >
                    {roleLabel}
                  </span>
                )}
              </div>

              {timestamp && (
                <span
                  style={{
                    fontSize: 26,
                    fontWeight: 800,
                    fontFamily: tokens.monoFamily,
                    color: tokens.accent,
                    fontVariantNumeric: 'tabular-nums',
                    flexShrink: 0,
                  }}
                >
                  {timestamp}
                </span>
              )}
            </div>

            <svg
              aria-hidden="true"
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              width="100%"
              height={svgHeight}
              preserveAspectRatio="none"
              style={{ display: 'block', overflow: 'visible' }}
            >
              <line
                x1={0}
                y1={midY}
                x2={svgWidth}
                y2={midY}
                stroke={tokens.darkPanelBorder}
                strokeWidth={2}
              />
              {bars.map((bar, i) => (
                <rect
                  key={`vp-bar-${i}`}
                  x={bar.x.toFixed(2)}
                  y={bar.y.toFixed(2)}
                  width={barW.toFixed(2)}
                  height={bar.barH.toFixed(2)}
                  rx={(barW / 2).toFixed(2)}
                  fill={
                    bar.isPeak
                      ? tokens.accent
                      : `color-mix(in srgb, ${tokens.accent} 48%, ${tokens.darkPanelMuted})`
                  }
                />
              ))}
            </svg>
          </div>

          {/* 底部浅色纸卡：录音转写正文 + 可选马克笔高亮 */}
          <div
            style={{
              width: '100%',
              borderRadius: 26,
              background: tokens.paperBg,
              color: tokens.paperInk,
              border: `2px solid color-mix(in srgb, ${tokens.paperInk} 10%, transparent)`,
              boxShadow: tokens.shadowLg,
              padding: '38px 48px',
              boxSizing: 'border-box',
              display: 'flex',
              alignItems: 'stretch',
              gap: 28,
              opacity: cardP,
              transform: `translateY(${((1 - cardP) * 18).toFixed(2)}px)`,
            }}
          >
            <div
              aria-hidden="true"
              style={{
                width: 8,
                borderRadius: 999,
                background: tokens.accent,
                flexShrink: 0,
              }}
            />
            <div
              style={{
                fontSize: transcriptFontSize,
                fontWeight: 800,
                lineHeight: 1.46,
                color: tokens.paperInk,
                letterSpacing: '-0.01em',
              }}
            >
              {renderTranscript()}
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

VoiceprintShot.displayName = 'VoiceprintShot';
