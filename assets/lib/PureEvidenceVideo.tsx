import React from 'react';
import { AbsoluteFill, OffthreadVideo, Sequence, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { ChannelBadge } from './ChannelBadge';
import { SourceCredit } from './SourceCredit';
import { VerticalEmbed } from './VerticalEmbed';
import { mediaPremountFrames } from './helpers/mediaPremount';
import { resolveAssetSrc } from './helpers/resolveAssetSrc';
import { computeLoopSchedule } from './helpers/subshotMetrics';

export type PureEvidenceVideoProps = {
  /** 工程 public/ 下的真实查证/实拍视频路径，例如 "media/roadtest.mp4" */
  src: string;
  /** 必传出处名称（如 "央视财经调查实录" 或 "官方路测原片"） */
  source: string;
  /** 可选出处日期（如 "2026-12"） */
  date?: string;
  /** 可选信源性质标签（如 "实拍原片" | "发布会实录"） */
  tag?: string;
  /** 视频画幅：横屏默认全屏 100% 纯净展示，竖屏自动联动 VerticalEmbed 去顶底条居中内嵌 */
  orientation?: 'landscape' | 'vertical';
  /** 原片裁入起点（帧，默认 0） */
  startFrom?: number;
  /** 原片总帧数（可选；当原片略短于子分镜时长时自动启用交叉淡化续播防冻帧） */
  clipDurationInFrames?: number;
  /** 循环交叉淡化帧数（默认 10） */
  crossfadeInFrames?: number;
  /** 子分镜总帧数（默认读取所在 Sequence / Composition 的 durationInFrames） */
  duration?: number;
  /** 是否静音（默认 true，由母分镜旁白主导；如需保留现场环境原声可设 false 并配 volume） */
  muted?: boolean;
  /** 开启现场原声时的音量 0..1（默认 0.18，避免压过人声口播） */
  volume?: number;
  /** 右上角常驻频道角标文字（默认 "事件"） */
  channelName?: string;
  /** 底部字幕极轻渐变托底（默认 true，仅覆盖底部 156px 保障白字可读性，主画面 0 遮挡） */
  captionScrim?: boolean;
  /** 竖屏原片专属裁切参数（仅 orientation='vertical' 时生效） */
  verticalCropTopPct?: number;
  verticalCropBottomPct?: number;
  verticalFrameWidth?: number;
  /** 编译期物理封锁：严禁向证据视频子镜内传入任何数据卡片、荧光框或动效子元素 */
  children?: never;
};

const LandscapeLoopPass: React.FC<{
  src: string;
  muted: boolean;
  baseVolume: number;
  startFrom: number;
  fadeIn: number;
  fadeOut: number;
  step: number;
}> = ({ src, muted, baseVolume, startFrom, fadeIn, fadeOut, step }) => {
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
      volume={muted ? 0 : opacity * baseVolume}
      startFrom={startFrom}
      pauseWhenBuffering={false}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        opacity,
      }}
    />
  );
};

/**
 * 证据视频纯净展示专用底座组件（专供 shotRole = "evidence_video"）：
 * - 类型层面通过 `children?: never` 从 TypeScript 编译期物理禁止叠加任何数据卡、数字跳变、图表或遮罩
 * - 仅包含：100% 纯净原片（横屏全屏 / 竖屏自动联动 VerticalEmbed）+ 右上角静默台标 + 左下角 SourceCredit + 底部字幕极轻托底
 */
export const PureEvidenceVideo: React.FC<PureEvidenceVideoProps> = ({
  src,
  source,
  date,
  tag,
  orientation = 'landscape',
  startFrom = 0,
  clipDurationInFrames,
  crossfadeInFrames = 10,
  duration,
  muted = true,
  volume = 0.18,
  channelName = '事件',
  captionScrim = true,
  verticalCropTopPct = 8,
  verticalCropBottomPct = 10,
  verticalFrameWidth = 540,
}) => {
  const { durationInFrames: compDuration, fps } = useVideoConfig();
  const premountFor = mediaPremountFrames(fps);
  const resolvedSrc = resolveAssetSrc(src);
  if (!resolvedSrc) return null;

  const safeDur = Math.max(1, duration ?? compDuration);
  const safeVolume = Math.max(0, Math.min(1, volume));

  const schedule = computeLoopSchedule({
    clipDurationInFrames,
    startFrom,
    crossfadeInFrames,
    targetDurationInFrames: safeDur,
  });

  return (
    <AbsoluteFill style={{ backgroundColor: '#080A0E', overflow: 'hidden' }}>
      {orientation === 'vertical' ? (
        <VerticalEmbed
          src={resolvedSrc}
          cropTopPct={verticalCropTopPct}
          cropBottomPct={verticalCropBottomPct}
          frameWidth={verticalFrameWidth}
          muted={muted}
          volume={safeVolume}
          startFrom={startFrom}
          loopDurationInFrames={clipDurationInFrames}
          loopCrossfadeInFrames={crossfadeInFrames}
          durationInFrames={safeDur}
        />
      ) : schedule.canLoop ? (
        schedule.passes.map((pass) => (
          <Sequence key={pass.index} from={pass.from} durationInFrames={pass.durationInFrames} premountFor={premountFor}>
            <LandscapeLoopPass
              src={resolvedSrc}
              muted={muted}
              baseVolume={safeVolume}
              startFrom={startFrom}
              fadeIn={pass.fadeIn}
              fadeOut={pass.fadeOut}
              step={pass.step}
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
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
          }}
        />
      )}

      {/* 仅覆盖底部 156px 的极轻线性托底，保证亮底画面上 46px 白字字幕与 SourceCredit 清晰，主画面 0 污染 */}
      {captionScrim && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: 156,
            background: 'linear-gradient(180deg, rgba(6, 8, 12, 0) 0%, rgba(6, 8, 12, 0.46) 100%)',
            pointerEvents: 'none',
            zIndex: 45,
          }}
        />
      )}

      {channelName && <ChannelBadge name={channelName} />}
      {source && <SourceCredit source={source} date={date} tag={tag} placement="bottom-left" duration={safeDur} />}
    </AbsoluteFill>
  );
};

PureEvidenceVideo.displayName = 'PureEvidenceVideo';
