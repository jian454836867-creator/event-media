import React, { useMemo } from 'react';
import { AbsoluteFill, Easing, interpolate, OffthreadVideo, Sequence, useCurrentFrame, useRemotionEnvironment, useVideoConfig } from 'remotion';
import { ChannelBadge } from './ChannelBadge';
import { mediaPremountFrames } from './helpers/mediaPremount';
import { isWorkbenchLivePlaying, isWorkbenchReducedPreview, resolveAssetSrc } from './helpers/resolveAssetSrc';

export type CinematicHookClip = {
  /** 真实实拍 / 可商用素材库 / 大模型生成视频路径（staticFile(...)） */
  src: string;
  /** 该镜头持续帧数（建议 45–75f，即 1.5–2.5s 动作快切） */
  durationInFrames: number;
  /** 视频起点偏置（帧，默认 0） */
  startFrom?: number;
  /** 是否保留极低音量真实环境底噪（默认 0 静音；建议 0.08–0.14） */
  volume?: number;
};

export type CinematicHookProps = {
  /** 1–4 段真实视频硬切序列（前 5 秒动作 + 冲突） */
  clips: CinematicHookClip[];
  /** 电影级调色预设：noir=冷峻纪录片，warm_doc=暖调商业调查，clean=原色微压暗 */
  grade?: 'noir' | 'warm_doc' | 'clean';
  /** 是否开启 2.35:1 宽银幕电影遮幅（默认 false，避免横切底部 46px 字幕） */
  letterbox?: boolean;
  /** 遮幅平滑拉开成 16:9 的起始帧（不传则保持微遮幅） */
  letterboxOpenAt?: number;
  /** 叠层反差大字触发帧（由 cue() 提供） */
  headlineAt?: number;
  /** 反差大字压暗底片帧（默认等于 headlineAt） */
  dimAt?: number;
  /** 顶部极简眉标（禁止写 CHAPTER/PROLOGUE，只写具体时间/地点/事实标签，如「2026 · 一线职场实测」） */
  kicker?: string;
  /** 核心反差大字（如「91% 说减负 · 58% 想辞职」） */
  headline?: string;
  /** 单个醒目数字或冲突词（独立信号色放大） */
  highlightStat?: string;
  accentColor?: string;
  /** 右上角频道角标（默认「事件」） */
  channelBadge?: string;
  /** 若该开场镜头使用大模型生成视频，设为 true 自动挂克制合规标 */
  isAiVideo?: boolean;
};

const CLAMP = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const CLAMP_OUT_CUBIC = { ...CLAMP, easing: Easing.out(Easing.cubic) } as const;

const GRADE_FILTERS: Record<NonNullable<CinematicHookProps['grade']>, string> = {
  noir: 'contrast(1.14) saturate(0.74) brightness(0.78)',
  warm_doc: 'contrast(1.10) saturate(0.84) sepia(0.10) brightness(0.80)',
  clean: 'contrast(1.06) saturate(0.92) brightness(0.84)',
};

const HookClipLayer: React.FC<{ clip: CinematicHookClip; filter?: string }> = ({ clip, filter }) => {
  const localFrame = useCurrentFrame();
  const scale = interpolate(localFrame, [0, Math.max(1, clip.durationInFrames)], [1.0, 1.045], CLAMP);

  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: '#0A0C10' }}>
      <OffthreadVideo
        src={resolveAssetSrc(clip.src)}
        startFrom={clip.startFrom ?? 0}
        muted={!clip.volume || clip.volume <= 0}
        volume={clip.volume ?? 0}
        pauseWhenBuffering={false}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          filter,
          transform: `scale(${scale.toFixed(4)})`,
        }}
      />
    </AbsoluteFill>
  );
};

/**
 * 电影级真实视频开场组件（专治开场 PPT 感）：
 * - 多段真实动作视频 1.5–2.5s 硬切 + 内置电影调色 + 极轻微推镜 + 暗角
 * - 可选 2.35:1 宽银幕上下遮幅（支持平滑拉开入正片）
 * - cue() 精准触发 15f 极速入场反差大字，动完立刻静止，严格避让底部 176px 字幕与角标安全区
 */
export const CinematicHook: React.FC<CinematicHookProps> = ({
  clips,
  grade = 'noir',
  letterbox = false,
  letterboxOpenAt,
  headlineAt,
  dimAt,
  kicker,
  headline,
  highlightStat,
  accentColor = '#F59E0B',
  channelBadge = '事件',
  isAiVideo = false,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { isRendering } = useRemotionEnvironment();
  const premountFor = mediaPremountFrames(fps);
  const skipPreviewVideoFilter =
    isWorkbenchLivePlaying(isRendering) || isWorkbenchReducedPreview(isRendering);
  const filter = skipPreviewVideoFilter ? undefined : GRADE_FILTERS[grade];

  const scheduled = useMemo(() => {
    let cursor = 0;
    return clips.map((clip, idx) => {
      const from = cursor;
      cursor += Math.max(1, Math.round(clip.durationInFrames));
      return { clip, from, idx };
    });
  }, [clips]);

  const resolvedDimAt = dimAt ?? headlineAt;
  const dimExtra =
    resolvedDimAt !== undefined
      ? interpolate(frame, [resolvedDimAt, resolvedDimAt + 14], [0, 0.42], CLAMP_OUT_CUBIC)
      : 0;

  const headlineP =
    headlineAt !== undefined
      ? interpolate(frame, [headlineAt, headlineAt + 15], [0, 1], CLAMP_OUT_CUBIC)
      : 0;

  const barHeight = !letterbox
    ? 0
    : letterboxOpenAt !== undefined
      ? interpolate(frame, [letterboxOpenAt, letterboxOpenAt + 18], [68, 0], CLAMP_OUT_CUBIC)
      : 68;

  return (
    <AbsoluteFill style={{ backgroundColor: '#0A0C10', overflow: 'hidden' }}>
      {/* 真实视频多镜硬切序列 */}
      {scheduled.map(({ clip, from, idx }) => (
        <Sequence key={idx} from={from} durationInFrames={Math.max(1, Math.round(clip.durationInFrames))} premountFor={premountFor}>
          <HookClipLayer clip={clip} filter={filter} />
        </Sequence>
      ))}

      {/* 胶片暗角 + 字幕安全区底部渐暗 + 标题出现时瞬时压暗 */}
      <AbsoluteFill
        style={{
          pointerEvents: 'none',
          background: `radial-gradient(ellipse 88% 82% at 50% 48%, rgba(8,10,14,${dimExtra.toFixed(3)}) 38%, rgba(6,8,12,${Math.min(0.84, 0.56 + dimExtra).toFixed(3)}) 100%)`,
        }}
      />

      {/* 反差大字叠层（严格避开底部 176px 字幕/出处安全区） */}
      {headlineAt !== undefined && headlineP > 0.005 && (headline || highlightStat) && (
        <AbsoluteFill
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 140px 176px',
            textAlign: 'center',
            opacity: headlineP,
            transform: `translateY(${((1 - headlineP) * 22).toFixed(2)}px)`,
            fontFamily: '"PingFang SC", "Hiragino Sans GB", -apple-system, sans-serif',
            pointerEvents: 'none',
          }}
        >
          {kicker && (
            <div
              style={{
                fontSize: 26,
                fontWeight: 600,
                letterSpacing: '0.14em',
                color: 'rgba(226, 232, 240, 0.78)',
                marginBottom: 18,
                padding: '6px 16px',
                borderRadius: 999,
                background: 'rgba(15, 23, 42, 0.52)',
                border: '1px solid rgba(255, 255, 255, 0.14)',
              }}
            >
              {kicker}
            </div>
          )}

          {highlightStat && (
            <div
              style={{
                fontSize: 108,
                fontWeight: 900,
                lineHeight: 1.05,
                letterSpacing: '-0.02em',
                color: accentColor,
                textShadow: '0 10px 36px rgba(0, 0, 0, 0.65)',
                marginBottom: headline ? 14 : 0,
              }}
            >
              {highlightStat}
            </div>
          )}

          {headline && (
            <div
              style={{
                fontSize: 64,
                fontWeight: 800,
                lineHeight: 1.24,
                color: '#F8FAFC',
                textShadow: '0 8px 28px rgba(0, 0, 0, 0.68)',
                maxWidth: 1420,
              }}
            >
              {headline}
            </div>
          )}
        </AbsoluteFill>
      )}

      {/* 2.35:1 宽银幕上下微遮幅 */}
      {barHeight > 0.5 && (
        <>
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: barHeight,
              backgroundColor: '#050608',
              pointerEvents: 'none',
              zIndex: 45,
            }}
          />
          <div
            style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              height: barHeight,
              backgroundColor: '#050608',
              pointerEvents: 'none',
              zIndex: 45,
            }}
          />
        </>
      )}

      {/* 右上角统一频道常驻角标 */}
      {channelBadge && <ChannelBadge name={channelBadge} />}

      {/* AI 生成视频合规提示（停靠左上安全区，与默认 bottom-left SourceCredit 天然错开） */}
      {isAiVideo && (
        <div
          style={{
            position: 'absolute',
            left: 76,
            top: 48,
            zIndex: 55,
            padding: '5px 12px',
            borderRadius: 6,
            background: 'rgba(11, 13, 18, 0.72)',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            color: 'rgba(226, 232, 240, 0.88)',
            fontFamily: '"PingFang SC", "Hiragino Sans GB", -apple-system, sans-serif',
            fontSize: 17,
            fontWeight: 500,
            pointerEvents: 'none',
          }}
        >
          AI 生成画面示意，非真实新闻现场
        </div>
      )}
    </AbsoluteFill>
  );
};

CinematicHook.displayName = 'CinematicHook';
