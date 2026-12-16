import React from 'react';
import { AbsoluteFill, OffthreadVideo, Sequence, interpolate, useCurrentFrame, useRemotionEnvironment, useVideoConfig } from 'remotion';
import { mediaPremountFrames } from './helpers/mediaPremount';
import { isWorkbenchLivePlaying, isWorkbenchReducedPreview, resolveAssetSrc } from './helpers/resolveAssetSrc';
import { computeLoopSchedule } from './helpers/subshotMetrics';

export interface LoopingBgVideoProps {
  /** 工程 public/ 下的低干扰过桥环境视频路径，例如 "broll/factory_arm.mp4" */
  src: string;
  /** 原始视频素材本身的总帧数（例如 5s @ 30fps 传 150），用于按 playable = clipDurationInFrames - startFrom 精确交叉续播 */
  clipDurationInFrames: number;
  /** 原片头部裁切帧数（默认 0） */
  startFrom?: number;
  /** 循环交叉淡化重叠帧数（默认 12f，彻底消除跳切与提前撞 EOF） */
  crossfadeInFrames?: number;
  /** 当前子分镜持续总帧数（默认取外层 Composition durationInFrames） */
  durationInFrames?: number;
  /** 环境压暗遮罩不透明度 0..0.92（默认 0.58，保证前景数据拆解卡高对比可读） */
  darkenOpacity?: number;
  /** 可选轻柔虚化半径（px，默认 0；复杂纹理背景可设 2–6） */
  blurPx?: number;
  /** 饱和度抑制（默认 0.85） */
  saturate?: number;
  /** 前景数据拆解层（可选；也可将 LoopingBgVideo 单独作为背景层放置） */
  children?: React.ReactNode;
}

const BgLoopPass: React.FC<{
  src: string;
  startFrom: number;
  fadeIn: number;
  fadeOut: number;
  step: number;
  filterStyle?: string;
}> = ({ src, startFrom, fadeIn, fadeOut, step, filterStyle }) => {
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
      muted
      startFrom={startFrom}
      pauseWhenBuffering={false}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        opacity,
        filter: filterStyle,
      }}
    />
  );
};

/**
 * 全屏低干扰过桥视频循环衬底组件（专供 shotRole = "bridge_data"）：
 * - 统一按 `playableFrames = clipDurationInFrames - startFrom` 计算真实可播窗口与交叉淡化起点，
 *   根治手写 LoopingVideo 忽略 startFrom 导致提前 12f 撞 EOF 冻帧的通病
 * - 内置压暗遮罩，专供前景算账卡、指标暴涨对比卡稳稳落位
 */
export const LoopingBgVideo: React.FC<LoopingBgVideoProps> = ({
  src,
  clipDurationInFrames,
  startFrom = 0,
  crossfadeInFrames = 12,
  durationInFrames,
  darkenOpacity = 0.58,
  blurPx = 0,
  saturate = 0.85,
  children,
}) => {
  const { durationInFrames: compDuration, fps } = useVideoConfig();
  const { isRendering } = useRemotionEnvironment();
  const premountFor = mediaPremountFrames(fps);
  const resolvedSrc = resolveAssetSrc(src);
  if (!resolvedSrc) return null;

  const targetFrames = Math.max(1, durationInFrames ?? compDuration);
  const schedule = computeLoopSchedule({
    clipDurationInFrames,
    startFrom,
    crossfadeInFrames,
    targetDurationInFrames: targetFrames,
  });

  // 工作台实时播放或流畅/极速预览档跳过全屏视频 CSS filter 与边缘补偿缩放（消除逐帧软件滤镜与拖拽进度条纹理重分配卡顿），
  // 工作台「原画」静态停帧检查与 Remotion 正式导出（isRendering=true）100% 保留原滤镜。
  const skipPreviewVideoFilter =
    isWorkbenchLivePlaying(isRendering) || isWorkbenchReducedPreview(isRendering);

  const filters: string[] = [];
  if (!skipPreviewVideoFilter) {
    if (blurPx > 0) filters.push(`blur(${blurPx}px)`);
    if (saturate !== 1) filters.push(`saturate(${saturate})`);
  }
  const filterStyle = filters.length > 0 ? filters.join(' ') : undefined;
  const applyBlurScale = !skipPreviewVideoFilter && blurPx > 0;
  const safeDarken = Math.max(0, Math.min(0.92, darkenOpacity));

  return (
    <AbsoluteFill style={{ backgroundColor: '#0A0C10', overflow: 'hidden' }}>
      <AbsoluteFill style={applyBlurScale ? { transform: 'scale(1.04)' } : undefined}>
        {schedule.canLoop ? (
          schedule.passes.map((pass) => (
            <Sequence key={pass.index} from={pass.from} durationInFrames={pass.durationInFrames} premountFor={premountFor}>
              <BgLoopPass
                src={resolvedSrc}
                startFrom={startFrom}
                fadeIn={pass.fadeIn}
                fadeOut={pass.fadeOut}
                step={pass.step}
                filterStyle={filterStyle}
              />
            </Sequence>
          ))
        ) : (
          <OffthreadVideo
            src={resolvedSrc}
            muted
            startFrom={startFrom}
            pauseWhenBuffering={false}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              filter: filterStyle,
            }}
          />
        )}
      </AbsoluteFill>

      {safeDarken > 0 && (
        <AbsoluteFill
          style={{
            backgroundColor: `rgba(8, 10, 15, ${safeDarken.toFixed(3)})`,
            pointerEvents: 'none',
          }}
        />
      )}

      {children}
    </AbsoluteFill>
  );
};

LoopingBgVideo.displayName = 'LoopingBgVideo';
