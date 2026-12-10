import React from "react";
import { AbsoluteFill, Audio, Easing, Img, OffthreadVideo, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { CardDef, PropField } from "./types";

// —— 媒体卡：视频 / 图片 / 音频文件直接上轨（成片工程 public/ 与仓库音效库都走它们）——
// 视频/音频卡 kind:"video"/"audio"：裁入=trimBefore、变速=playbackRate（不能包 Freeze，会掐死原生播放）

const ENTER_EFFECT_OPTIONS = [
  { value: "none", label: "无" },
  { value: "fade", label: "淡入" },
  { value: "zoomIn", label: "放大淡入" },
  { value: "zoomOut", label: "缩小落位" },
  { value: "slideUp", label: "上滑入场" },
  { value: "slideDown", label: "下滑入场" },
  { value: "slideLeft", label: "左滑入场" },
  { value: "slideRight", label: "右滑入场" },
  { value: "blurIn", label: "模糊聚焦" },
];

const EXIT_EFFECT_OPTIONS = [
  { value: "none", label: "无" },
  { value: "fade", label: "淡出" },
  { value: "zoomOut", label: "缩小淡出" },
  { value: "zoomIn", label: "放大淡出" },
  { value: "slideDown", label: "下滑出场" },
  { value: "slideUp", label: "上滑出场" },
  { value: "slideLeft", label: "左滑出场" },
  { value: "slideRight", label: "右滑出场" },
  { value: "blurOut", label: "模糊淡出" },
];

const SHARED_MEDIA_EFFECT_SCHEMA: PropField[] = [
  {
    type: "select", key: "bg", label: "背景底色", default: "transparent",
    options: [
      { value: "transparent", label: "透明（画中画叠加）" },
      { value: "#000000", label: "纯黑" },
    ],
  },
  { type: "slider", key: "vignette", label: "四周黑化", default: 0, min: 0, max: 100, step: 1, unit: "%" },
  { type: "select", key: "enterEffect", label: "入场效果", default: "fade", options: ENTER_EFFECT_OPTIONS },
  { type: "slider", key: "enterFrames", label: "入场时长", default: 12, min: 0, max: 60, step: 1, unit: "f" },
  { type: "select", key: "exitEffect", label: "出场效果", default: "fade", options: EXIT_EFFECT_OPTIONS },
  { type: "slider", key: "exitFrames", label: "出场时长", default: 12, min: 0, max: 60, step: 1, unit: "f" },
];

function computeTransitionStyle(opts: {
  frame: number;
  totalFrames: number;
  enterEffect: string;
  enterFrames: number;
  exitEffect: string;
  exitFrames: number;
  motion?: string;
}): React.CSSProperties {
  const { frame, totalFrames, enterEffect, exitEffect, motion = "none" } = opts;
  const total = Math.max(1, totalFrames);
  let enterDur = enterEffect !== "none" ? Math.max(0, Math.round(opts.enterFrames)) : 0;
  let exitDur = exitEffect !== "none" ? Math.max(0, Math.round(opts.exitFrames)) : 0;
  if (enterDur + exitDur > total) {
    const ratio = total / (enterDur + exitDur);
    enterDur = Math.floor(enterDur * ratio);
    exitDur = Math.floor(exitDur * ratio);
  }

  let opacity = 1;
  let tx = 0;
  let ty = 0;
  let scale = 1;
  let blur = 0;

  // 入场动画 (t: 0 → 1)
  if (enterDur > 0 && frame < enterDur) {
    const raw = Math.min(1, Math.max(0, frame / enterDur));
    const t = Easing.out(Easing.cubic)(raw);
    const inv = 1 - t;
    switch (enterEffect) {
      case "fade":
        opacity *= t;
        break;
      case "zoomIn":
        opacity *= t;
        scale *= 0.86 + 0.14 * t;
        break;
      case "zoomOut":
        opacity *= t;
        scale *= 1.14 - 0.14 * t;
        break;
      case "slideUp":
        opacity *= Math.min(1, raw * 1.4);
        ty += inv * 90;
        break;
      case "slideDown":
        opacity *= Math.min(1, raw * 1.4);
        ty -= inv * 90;
        break;
      case "slideLeft":
        opacity *= Math.min(1, raw * 1.4);
        tx += inv * 120;
        break;
      case "slideRight":
        opacity *= Math.min(1, raw * 1.4);
        tx -= inv * 120;
        break;
      case "blurIn":
        opacity *= t;
        blur += inv * 18;
        scale *= 1.04 - 0.04 * t;
        break;
    }
  }

  // 出场动画 (u: 0 → 1, 接近结尾)
  const exitStart = total - exitDur;
  if (exitDur > 0 && frame >= exitStart) {
    const raw = Math.min(1, Math.max(0, (frame - exitStart) / exitDur));
    const u = Easing.in(Easing.cubic)(raw);
    const remain = 1 - u;
    switch (exitEffect) {
      case "fade":
        opacity *= remain;
        break;
      case "zoomOut":
        opacity *= remain;
        scale *= 1 - 0.14 * u;
        break;
      case "zoomIn":
        opacity *= remain;
        scale *= 1 + 0.14 * u;
        break;
      case "slideDown":
        opacity *= remain;
        ty += u * 90;
        break;
      case "slideUp":
        opacity *= remain;
        ty -= u * 90;
        break;
      case "slideLeft":
        opacity *= remain;
        tx -= u * 120;
        break;
      case "slideRight":
        opacity *= remain;
        tx += u * 120;
        break;
      case "blurOut":
        opacity *= remain;
        blur += u * 18;
        break;
    }
  }

  // 图片静态微动 (Ken Burns)
  if (motion !== "none") {
    const p = Math.min(1, Math.max(0, frame / Math.max(1, total - 1)));
    switch (motion) {
      case "zoomIn":
        scale *= 1 + 0.08 * p;
        break;
      case "zoomOut":
        scale *= 1.08 - 0.08 * p;
        break;
      case "panLeft":
        scale *= 1.08;
        tx += (0.5 - p) * 70;
        break;
      case "panRight":
        scale *= 1.08;
        tx += (p - 0.5) * 70;
        break;
    }
  }

  const style: React.CSSProperties = {
    opacity,
    transform: `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${scale.toFixed(4)})`,
  };
  if (blur > 0.05) style.filter = `blur(${blur.toFixed(2)}px)`;
  return style;
}

/** 四周向中心黑化（眼睛形状渐收，拉到 100% 时仅保留正中一个圆） */
const VignetteOverlay: React.FC<{ strength?: number }> = ({ strength = 0 }) => {
  const v = Math.min(100, Math.max(0, Number(strength) || 0));
  if (v <= 0) return null;
  const t = v / 100;
  // 16:9 画布下：中段呈横向眼睛形（rx 宽、ry 收窄），100% 时 rx=18%(346px)、ry=32%(346px) 收成正中一圆
  const rx = 106 - 88 * t;
  const ry = 96 - 144 * t + 80 * t * t;
  const edgeAlpha = Math.min(1, t / 0.12);
  const midAlpha = edgeAlpha * 0.78;
  const clearStop = (38 - 10 * t).toFixed(1);
  const midStop = (72 - 8 * t).toFixed(1);
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        background: `radial-gradient(ellipse ${rx.toFixed(1)}% ${ry.toFixed(1)}% at 50% 50%, rgba(0,0,0,0) 0%, rgba(0,0,0,0) ${clearStop}%, rgba(0,0,0,${midAlpha.toFixed(3)}) ${midStop}%, rgba(0,0,0,${edgeAlpha.toFixed(3)}) 100%)`,
      }}
    />
  );
};

const VideoClip: React.FC<{
  file?: string;
  fit?: string;
  bg?: string;
  vignette?: number;
  enterEffect?: string;
  enterFrames?: number;
  exitEffect?: string;
  exitFrames?: number;
  muted?: boolean;
  volume?: number;
  inOffset?: number;
  speed?: number;
  clipDuration?: number;
}> = ({
  file = "",
  fit = "contain",
  bg = "transparent",
  vignette = 0,
  enterEffect = "fade",
  enterFrames = 12,
  exitEffect = "fade",
  exitFrames = 12,
  muted = false,
  volume = 1,
  inOffset = 0,
  speed = 1,
  clipDuration,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  if (!file) return null;
  const totalFrames = clipDuration ?? durationInFrames;
  const animStyle = computeTransitionStyle({
    frame,
    totalFrames,
    enterEffect,
    enterFrames,
    exitEffect,
    exitFrames,
  });
  return (
    <AbsoluteFill
      style={{
        background: bg,
        overflow: "hidden",
        ...animStyle,
      }}
    >
      <OffthreadVideo
        src={staticFile(file)}
        trimBefore={Math.round(inOffset)}
        playbackRate={speed}
        muted={muted}
        volume={volume}
        pauseWhenBuffering={false}
        style={{ width: "100%", height: "100%", objectFit: fit as React.CSSProperties["objectFit"] }}
      />
      <VignetteOverlay strength={vignette} />
    </AbsoluteFill>
  );
};

export const videoClipCard: CardDef = {
  id: "video-clip",
  name: "视频素材",
  category: "素材",
  kind: "video",
  timing: "realtime",
  durationInFrames: 150,
  durationProp: "clipDuration",
  accent: "#30d158",
  component: VideoClip as React.ComponentType<Record<string, unknown>>,
  schema: [
    { type: "text", key: "file", label: "文件（public/ 下）", default: "" },
    {
      type: "select", key: "fit", label: "适配", default: "contain",
      options: [
        { value: "contain", label: "完整显示" },
        { value: "cover", label: "铺满裁切" },
      ],
    },
    ...SHARED_MEDIA_EFFECT_SCHEMA,
    { type: "boolean", key: "muted", label: "静音", default: false },
    { type: "slider", key: "volume", label: "音量", default: 1, min: 0, max: 2, step: 0.02 },
  ],
};

function computeImageMotionStyle(frame: number, totalFrames: number, motion: string): React.CSSProperties | undefined {
  if (!motion || motion === "none") return undefined;
  const p = Math.min(1, Math.max(0, frame / Math.max(1, totalFrames - 1)));
  let scale = 1;
  let tx = 0;
  switch (motion) {
    case "zoomIn":
      scale = 1 + 0.08 * p;
      break;
    case "zoomOut":
      scale = 1.08 - 0.08 * p;
      break;
    case "panLeft":
      scale = 1.08;
      tx = (0.5 - p) * 70;
      break;
    case "panRight":
      scale = 1.08;
      tx = (p - 0.5) * 70;
      break;
    default:
      return undefined;
  }
  return { transform: `translate(${tx.toFixed(2)}px, 0px) scale(${scale.toFixed(4)})` };
}

const ImageClip: React.FC<{
  file?: string;
  fit?: string;
  bg?: string;
  vignette?: number;
  motion?: string;
  enterEffect?: string;
  enterFrames?: number;
  exitEffect?: string;
  exitFrames?: number;
  clipDuration?: number;
}> = ({
  file = "",
  fit = "contain",
  bg = "transparent",
  vignette = 0,
  motion = "none",
  enterEffect = "fade",
  enterFrames = 12,
  exitEffect = "fade",
  exitFrames = 12,
  clipDuration,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  if (!file) return null;
  const totalFrames = clipDuration ?? durationInFrames;
  const animStyle = computeTransitionStyle({
    frame,
    totalFrames,
    enterEffect,
    enterFrames,
    exitEffect,
    exitFrames,
  });
  const motionStyle = computeImageMotionStyle(frame, totalFrames, motion);
  return (
    <AbsoluteFill
      style={{
        background: bg,
        overflow: "hidden",
        ...animStyle,
      }}
    >
      <Img
        src={staticFile(file)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: fit as React.CSSProperties["objectFit"],
          ...motionStyle,
        }}
      />
      <VignetteOverlay strength={vignette} />
    </AbsoluteFill>
  );
};

export const imageClipCard: CardDef = {
  id: "image-clip",
  name: "图片素材",
  category: "素材",
  timing: "realtime",
  durationInFrames: 90,
  durationProp: "clipDuration",
  accent: "#64d2ff",
  component: ImageClip as React.ComponentType<Record<string, unknown>>,
  schema: [
    { type: "text", key: "file", label: "文件（public/ 下）", default: "" },
    {
      type: "select", key: "fit", label: "适配", default: "contain",
      options: [
        { value: "contain", label: "完整显示" },
        { value: "cover", label: "铺满裁切" },
      ],
    },
    {
      type: "select", key: "motion", label: "画面微动", default: "none",
      options: [
        { value: "none", label: "静止" },
        { value: "zoomIn", label: "缓慢推进" },
        { value: "zoomOut", label: "缓慢拉远" },
        { value: "panLeft", label: "缓慢左移" },
        { value: "panRight", label: "缓慢右移" },
      ],
    },
    ...SHARED_MEDIA_EFFECT_SCHEMA,
  ],
};

/** 音频卡（BGM / 音效通用）：裁入=trimBefore、变速=playbackRate、BGM 自动循环 loop，裁剪变速不哑音 */
const AudioClip: React.FC<{ file?: string; volume?: number | ((frame: number) => number); inOffset?: number; speed?: number; loop?: boolean }> =
  ({ file = "", volume = 1, inOffset = 0, speed = 1, loop = false }) => {
    if (!file) return null;
    const trim = Math.round(inOffset);
    return (
      <Audio
        src={staticFile(file)}
        volume={volume}
        {...(loop ? { loop: true } : {})}
        {...(trim > 0 ? { trimBefore: trim } : {})}
        playbackRate={speed}
        pauseWhenBuffering={false}
        acceptableTimeShiftInSeconds={1.5}
      />
    );
  };

export const audioClipCard: CardDef = {
  id: "audio-clip",
  name: "音频",
  category: "音频",
  kind: "audio",
  timing: "realtime",
  durationInFrames: 90,
  accent: "#ff9f0a",
  component: AudioClip as React.ComponentType<Record<string, unknown>>,
  schema: [
    { type: "text", key: "file", label: "文件（public/ 下）", default: "" },
    { type: "slider", key: "volume", label: "音量", default: 1, min: 0, max: 2, step: 0.02 },
  ],
};
