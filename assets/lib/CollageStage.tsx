import React from 'react';
import { AbsoluteFill, Img, OffthreadVideo, Sequence, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { ChannelBadge } from './ChannelBadge';
import { mediaPremountFrames } from './helpers/mediaPremount';
import { resolveAssetSrc } from './helpers/resolveAssetSrc';

export type CollageStageProps = {
  /** 明暗交替主题：dark=深灰黑调査底，paper=暖纸白对照底 */
  theme?: 'dark' | 'paper';
  /** L1 可选实拍底图或视频（自动模糊压暗处理） */
  backdropSrc?: string;
  backdropType?: 'image' | 'video';
  /** 视频背景原始时长（帧）；传入后自动启用交叉淡入循环，防止长镜头冻帧 */
  backdropDurationInFrames?: number;
  /** 视频背景循环交叉淡入帧数（默认 12） */
  backdropCrossfadeFrames?: number;
  /** 当前镜头总帧数（默认取 Composition durationInFrames） */
  durationInFrames?: number;
  /** 背景模糊半径（px，默认 18） */
  backdropBlur?: number;
  /** 背景压暗/柔化不透明度（0–1，默认 dark=0.28 / paper=0.14） */
  backdropOpacity?: number;
  /** 是否显示极淡透视网格（默认 true） */
  showGrid?: boolean;
  /** L4 右上角静默品牌印章（如频道名） */
  brandStamp?: string;
  /** 是否开启极轻胶片暗角纹理（默认 true） */
  showTexture?: boolean;
  children: React.ReactNode;
};

const BackdropLoopLayer: React.FC<{
  src: string;
  fadeIn: number;
  fadeOut: number;
  step: number;
}> = ({ src, fadeIn, fadeOut, step }) => {
  const frame = useCurrentFrame();
  let opacity = 1;
  if (fadeIn > 0 && frame < fadeIn) {
    opacity = interpolate(frame, [0, fadeIn], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  } else if (fadeOut > 0 && frame > step) {
    opacity = interpolate(frame, [step, step + fadeOut], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  } else if (fadeOut <= 0 && frame >= step) {
    opacity = 0;
  }

  return (
    <OffthreadVideo
      src={src}
      muted
      pauseWhenBuffering={false}
      style={{ width: '100%', height: '100%', objectFit: 'cover', position: 'absolute', inset: 0, opacity }}
    />
  );
};

/**
 * 四层画面空间结构容器（负责 L1 背景层 + L4 纹理与品牌印章层）：
 * - L1：虚化底图/实拍 + 极淡透视网格 + 章节明暗交替（dark / paper）
 * - L2/L3：由 children 承载（CutoutHero / TornPaperCard / EvidenceShot）
 * - L4：极轻胶片暗角 + 右上角统一 ChannelBadge（zIndex: 70，避开左下 SourceCredit 与底部 46px 字幕）
 */
export const CollageStage: React.FC<CollageStageProps> = ({
  theme = 'dark',
  backdropSrc,
  backdropType = 'image',
  backdropDurationInFrames,
  backdropCrossfadeFrames = 12,
  durationInFrames,
  backdropBlur = 18,
  backdropOpacity,
  showGrid = true,
  brandStamp = '事件',
  showTexture = true,
  children,
}) => {
  const { durationInFrames: compDuration, fps } = useVideoConfig();
  const premountFor = mediaPremountFrames(fps);
  const isPaper = theme === 'paper';
  const baseBg = isPaper ? '#F4F1EA' : '#121418';
  const resolvedOpacity = backdropOpacity ?? (isPaper ? 0.14 : 0.28);
  const gridColor = isPaper ? 'rgba(20, 24, 31, 0.055)' : 'rgba(255, 255, 255, 0.045)';
  const resolvedBackdropSrc = backdropSrc ? resolveAssetSrc(backdropSrc) : '';

  const shotFrames = durationInFrames ?? compDuration;
  const xfade = Math.max(0, Math.round(backdropCrossfadeFrames));
  const step =
    backdropDurationInFrames && backdropDurationInFrames > xfade
      ? backdropDurationInFrames - xfade
      : 0;
  const canLoopVideo =
    backdropType === 'video' &&
    !!backdropDurationInFrames &&
    step > 0 &&
    step >= xfade;

  return (
    <AbsoluteFill style={{ backgroundColor: baseBg, overflow: 'hidden' }}>
      {/* L1: 模糊压暗背景层 */}
      {resolvedBackdropSrc && (
        <AbsoluteFill
          style={{
            opacity: resolvedOpacity,
            filter: `blur(${backdropBlur}px) saturate(${isPaper ? 0.55 : 0.72})`,
            transform: 'scale(1.08)',
          }}
        >
          {backdropType === 'video' ? (
            canLoopVideo ? (
              Array.from({ length: Math.max(1, Math.ceil(shotFrames / step)) }, (_, i) => (
                <Sequence key={i} from={i * step} durationInFrames={backdropDurationInFrames} premountFor={premountFor}>
                  <BackdropLoopLayer
                    src={resolvedBackdropSrc}
                    fadeIn={i === 0 ? 0 : xfade}
                    fadeOut={xfade}
                    step={step}
                  />
                </Sequence>
              ))
            ) : (
              <OffthreadVideo
                src={resolvedBackdropSrc}
                muted
                pauseWhenBuffering={false}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            )
          ) : (
            <Img
              src={resolvedBackdropSrc}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          )}
        </AbsoluteFill>
      )}

      {/* L1: 极淡透视辅助网格 */}
      {showGrid && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            backgroundImage: `linear-gradient(${gridColor} 1px, transparent 1px), linear-gradient(90deg, ${gridColor} 1px, transparent 1px)`,
            backgroundSize: '64px 64px',
            maskImage: 'radial-gradient(ellipse 85% 80% at 50% 50%, black 45%, transparent 100%)',
            WebkitMaskImage: 'radial-gradient(ellipse 85% 80% at 50% 50%, black 45%, transparent 100%)',
          }}
        />
      )}

      {/* L2 + L3: 实体抠图主体、手撕纸卡片与数据层 */}
      <AbsoluteFill>{children}</AbsoluteFill>

      {/* L4: 极轻暗角纹理（不干扰阅读） */}
      {showTexture && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            zIndex: 50,
            background: isPaper
              ? 'radial-gradient(ellipse 92% 88% at 50% 50%, transparent 62%, rgba(20, 18, 14, 0.14) 100%)'
              : 'radial-gradient(ellipse 90% 86% at 50% 50%, transparent 56%, rgba(0, 0, 0, 0.42) 100%)',
          }}
        />
      )}

      {/* L4: 右上角统一频道角标（zIndex: 70，始终高于 EvidenceShot） */}
      {brandStamp && brandStamp.trim() && <ChannelBadge name={brandStamp} theme={theme} />}
    </AbsoluteFill>
  );
};

CollageStage.displayName = 'CollageStage';
