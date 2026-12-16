import React from 'react';
import { AbsoluteFill, OffthreadVideo, Sequence, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { mediaPremountFrames } from './helpers/mediaPremount';
import { resolveAssetSrc } from './helpers/resolveAssetSrc';

export type VerticalEmbedProps = {
  /** 竖屏原始实拍视频路径 */
  src: string;
  /** 裁除顶部黑边/平台 UI 条比例（百分比，默认 8） */
  cropTopPct?: number;
  /** 裁除底部黑边/平台 UI 条比例（百分比，默认 10） */
  cropBottomPct?: number;
  /** 居中竖屏窗口宽度（px，1920 宽画布下默认 540） */
  frameWidth?: number;
  /** 竖屏圆角（px，默认 16） */
  borderRadius?: number;
  /** 是否静音（默认 true，由主旁白主导） */
  muted?: boolean;
  /** 开启原声时的音量（0–1，默认 1） */
  volume?: number;
  /** 原片起始偏置（帧，默认 0） */
  startFrom?: number;
  /** 原片可播总帧数；传入后自动启用交叉淡入循环播放，防止超长镜头冻帧 */
  loopDurationInFrames?: number;
  /** 循环交叉淡入帧数（默认 10） */
  loopCrossfadeInFrames?: number;
  /** 所在镜头总帧数（默认取 Composition durationInFrames） */
  durationInFrames?: number;
  /** 背景模式：默认 gradient（避免双路重复解码同一条视频）；需要同源模糊背景时可切 video */
  backdropMode?: 'gradient' | 'video';
};

const VerticalLoopVideo: React.FC<{
  src: string;
  muted: boolean;
  baseVolume: number;
  startFrom: number;
  fadeIn: number;
  fadeOut: number;
  step: number;
  videoStyle: React.CSSProperties;
}> = ({ src, muted, baseVolume, startFrom, fadeIn, fadeOut, step, videoStyle }) => {
  const frame = useCurrentFrame();
  let envelope = 1;
  if (fadeIn > 0 && frame < fadeIn) {
    envelope = interpolate(frame, [0, fadeIn], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  } else if (fadeOut > 0 && frame > step) {
    envelope = interpolate(frame, [step, step + fadeOut], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  } else if (fadeOut <= 0 && frame >= step) {
    envelope = 0;
  }
  const opacity = Math.max(0, Math.min(1, envelope));
  return (
    <OffthreadVideo
      src={src}
      muted={muted}
      volume={muted ? 0 : baseVolume * opacity}
      startFrom={startFrom}
      pauseWhenBuffering={false}
      style={{ ...videoStyle, opacity }}
    />
  );
};

/**
 * 竖屏原片居中内嵌组件：
 * - 仅上下裁除竖屏原片顶底黑边或平台 UI 条（不左右硬裁），居中呈现
 * - 底部安全区锁定 paddingBottom >= 176px（不压 bottom: 114 SourceCredit 与 bottom: 24 字幕）
 * - 默认使用深色径向渐变铺底避免双路重复解码，支持 loopDurationInFrames 交叉淡入防冻帧
 */
export const VerticalEmbed: React.FC<VerticalEmbedProps> = ({
  src,
  cropTopPct = 8,
  cropBottomPct = 10,
  frameWidth = 540,
  borderRadius = 16,
  muted = true,
  volume = 1,
  startFrom = 0,
  loopDurationInFrames,
  loopCrossfadeInFrames = 10,
  durationInFrames,
  backdropMode = 'gradient',
}) => {
  const { durationInFrames: compDuration, fps } = useVideoConfig();
  const premountFor = mediaPremountFrames(fps);
  const resolvedSrc = resolveAssetSrc(src);
  if (!resolvedSrc) return null;

  const safeTop = Math.max(0, Math.min(35, cropTopPct));
  const safeBottom = Math.max(0, Math.min(35, cropBottomPct));
  // 仅在垂直方向拉伸容器并负偏移，配合外层 overflow: hidden 实现纯上下裁切，左右 0 裁切
  const visibleHeightPct = Math.max(30, 100 - safeTop - safeBottom);
  const heightPct = (100 / visibleHeightPct) * 100;
  const topOffsetPct = -(safeTop / visibleHeightPct) * 100;

  const xfade = Math.max(0, Math.round(loopCrossfadeInFrames));
  const playable = loopDurationInFrames ? Math.max(0, loopDurationInFrames - startFrom) : 0;
  const step = playable > xfade ? playable - xfade : 0;
  const canLoop = !!loopDurationInFrames && step > 0 && step >= xfade;
  const shotFrames = durationInFrames ?? compDuration;

  const safeVolume = Math.max(0, Math.min(1, volume));
  const passCount = canLoop ? Math.max(1, Math.ceil(shotFrames / step)) : 0;
  const backdropVideoStyle: React.CSSProperties = {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  };

  const mainVideoStyle: React.CSSProperties = {
    position: 'absolute',
    left: 0,
    top: `${topOffsetPct.toFixed(2)}%`,
    width: '100%',
    height: `${heightPct.toFixed(2)}%`,
    objectFit: 'cover',
  };

  return (
    <AbsoluteFill
      style={{
        backgroundColor: '#0E1014',
        backgroundImage:
          backdropMode === 'gradient'
            ? 'radial-gradient(ellipse 72% 80% at 50% 44%, rgba(36, 44, 58, 0.72) 0%, rgba(14, 16, 20, 0.96) 70%, #090B0E 100%)'
            : undefined,
        overflow: 'hidden',
      }}
    >
      {/* 可选同源模糊压暗打底（默认关闭以避免双路重复解码；开启循环时同步交叉淡化防冻帧） */}
      {backdropMode === 'video' && (
        <AbsoluteFill
          style={{
            filter: 'blur(34px) brightness(0.36) saturate(0.75)',
            transform: 'scale(1.18)',
          }}
        >
          {canLoop ? (
            Array.from({ length: passCount }, (_, i) => (
              <Sequence key={`bg-${i}`} from={i * step} durationInFrames={Math.max(1, playable)} premountFor={premountFor}>
                <VerticalLoopVideo
                  src={resolvedSrc}
                  muted
                  baseVolume={0}
                  startFrom={startFrom}
                  fadeIn={i === 0 ? 0 : xfade}
                  fadeOut={xfade}
                  step={step}
                  videoStyle={backdropVideoStyle}
                />
              </Sequence>
            ))
          ) : (
            <OffthreadVideo
              src={resolvedSrc}
              muted
              startFrom={startFrom}
              pauseWhenBuffering={false}
              style={backdropVideoStyle}
            />
          )}
        </AbsoluteFill>
      )}

      {/* 居中去顶底条竖屏主体（底部锁定 176px 安全区，不压 SourceCredit 与字幕） */}
      <AbsoluteFill
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          paddingTop: 48,
          paddingBottom: 176,
        }}
      >
        <div
          style={{
            width: frameWidth,
            height: '100%',
            borderRadius,
            overflow: 'hidden',
            boxShadow: '0 24px 64px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.14)',
            backgroundColor: '#000',
            position: 'relative',
          }}
        >
          {canLoop ? (
            Array.from({ length: passCount }, (_, i) => (
              <Sequence key={i} from={i * step} durationInFrames={Math.max(1, playable)} premountFor={premountFor}>
                <VerticalLoopVideo
                  src={resolvedSrc}
                  muted={muted}
                  baseVolume={safeVolume}
                  startFrom={startFrom}
                  fadeIn={i === 0 ? 0 : xfade}
                  fadeOut={xfade}
                  step={step}
                  videoStyle={mainVideoStyle}
                />
              </Sequence>
            ))
          ) : (
            <OffthreadVideo
              src={resolvedSrc}
              muted={muted}
              volume={muted ? 0 : safeVolume}
              startFrom={startFrom}
              pauseWhenBuffering={false}
              style={mainVideoStyle}
            />
          )}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

VerticalEmbed.displayName = 'VerticalEmbed';
