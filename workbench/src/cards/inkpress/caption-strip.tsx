import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { ARCHETYPE_THEME_PRESETS } from "@lib/themeTokens";
import type { CardDef } from "../types";

const LIGHT_UI = ARCHETYPE_THEME_PRESETS["light-ui"];

// 解说字幕条 · Ink Press —— 参数化版（源出 template/src/aifl/Caption.tsx）
// 屏幕空间等宽小字 + 琥珀方点，8f 上浮入场、尾 8f 淡出（FIXED）。开放文案 / 底距 / 字号 / 颜色。

const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

interface Props {
  text?: string;
  bottom?: number;
  fontSize?: number;
  color?: string;
  accent?: string;
  uppercase?: boolean;
  duration?: number;
}

const CaptionStrip: React.FC<Props> = ({
  text = "SEARCH · FILTER · OPEN",
  bottom = 72,
  fontSize = 22,
  color = "#615c54",
  accent = "#b5651d",
  uppercase = true,
  duration = 60,
}) => {
  const frame = useCurrentFrame();
  const safeDur = Math.max(1, duration);
  const fade = Math.min(8, safeDur / 2);
  const inT = interpolate(frame, [0, fade], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const outT = interpolate(frame, [safeDur - fade, safeDur], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom,
          display: "flex",
          justifyContent: "center",
          alignItems: "baseline",
          gap: 14,
          fontFamily: MONO,
          fontSize,
          letterSpacing: "0.14em",
          textTransform: uppercase ? "uppercase" : "none",
          color,
          opacity: inT * outT,
          transform: `translateY(${(1 - inT) * 8}px)`,
        }}
      >
        <span style={{ width: 6, height: 6, background: accent, display: "inline-block" }} />
        <span>{text}</span>
      </div>
    </AbsoluteFill>
  );
};

export const captionStripCard: CardDef = {
  id: "inkpress-caption",
  name: "解说字幕条",
  category: "工作台基础",
  trackKind: "caption",
  durationInFrames: 60,
  accent: LIGHT_UI.positive,
  durationProp: "duration",
  component: CaptionStrip as React.ComponentType<Record<string, unknown>>,
  summary: "底部通栏等宽解说条，明黄方点引导；透明底，叠在任何镜头上",
  schema: [
    { type: "text", key: "text", label: "文案", default: "SEARCH · FILTER · OPEN" },
    { type: "slider", key: "bottom", label: "底距", default: 72, min: 20, max: 400, step: 2, unit: "px" },
    { type: "slider", key: "fontSize", label: "字号", default: 22, min: 14, max: 72, step: 1, unit: "px" },
    { type: "color", key: "color", label: "文字色", default: LIGHT_UI.paperInkMuted },
    { type: "color", key: "accent", label: "方点色", default: LIGHT_UI.accent },
    { type: "boolean", key: "uppercase", label: "全大写", default: true },
  ],
};
