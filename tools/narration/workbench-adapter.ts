import type { ComponentType } from "react";

type Window = { id: string; from: number; duration: number };
type VoiceCue = { from: number; duration: number; src: string; volume: number; label: string; voiceLevels: number[] };
export type NarrationPlan = {
  fps: number;
  total: number;
  voiceId?: string;
  speedPct?: number;
  shots: Window[];
  voiceover: VoiceCue[];
  captions: (Window & { text: string })[];
  estimated?: string[];
};

export type CaptionPropField =
  | { type: "text"; key: string; label: string; default: string }
  | { type: "number"; key: string; label: string; default: number; min?: number; max?: number; step?: number }
  | { type: "color"; key: string; label: string; default: string };

export const CAPTION_SCHEMA: CaptionPropField[] = [
  { type: "text", key: "text", label: "字幕文案", default: "" },
  { type: "number", key: "size", label: "字号", default: 56, min: 20, max: 72, step: 2 },
  { type: "color", key: "color", label: "字色", default: "#ffffff" },
  { type: "number", key: "bottom", label: "底距", default: 120, min: 24, max: 320, step: 4 },
];

/** Pure BGM ducking multiplier (0..1) at `frame` for native Remotion renders. */
export function computeNarrationDuckGain(plan: Pick<NarrationPlan, "voiceover">, frame: number, floor = 0.25): number {
  let maxLevel = 0;
  for (const cue of plan.voiceover ?? []) {
    if (frame < cue.from || frame >= cue.from + cue.duration) continue;
    const local = frame - cue.from;
    const level = Array.isArray(cue.voiceLevels) && cue.voiceLevels.length > 0
      ? (cue.voiceLevels[Math.min(cue.voiceLevels.length - 1, Math.max(0, local))] ?? 0)
      : 0.35;
    if (level > maxLevel) maxLevel = level;
  }
  const normalized = Math.max(0, Math.min(1, maxLevel / 0.35));
  return 1 - (1 - floor) * normalized;
}

export type RemotionNarrationRuntime = {
  createElement: (type: unknown, props: Record<string, unknown> | null, ...children: unknown[]) => unknown;
  Fragment: unknown;
  Sequence: ComponentType<{ from: number; durationInFrames: number; children?: unknown }>;
  Audio: ComponentType<{ src: string; volume?: number }>;
  staticFile: (path: string) => string;
};

/** Wrap a native Remotion composition with voiceover + captions from a NarrationPlan (D-04). */
export function createNarratedComposition<P extends Record<string, unknown>>(
  Base: ComponentType<P>,
  plan: NarrationPlan,
  captionComponent: ComponentType<{ text?: string; duration?: number; size?: number; color?: string; bottom?: number }>,
  rt: RemotionNarrationRuntime,
): ComponentType<P> {
  return function NarratedComposition(props: P) {
    const children: unknown[] = [rt.createElement(Base, props as Record<string, unknown>)];
    for (let i = 0; i < plan.captions.length; i++) {
      const cue = plan.captions[i];
      children.push(
        rt.createElement(
          rt.Sequence,
          { key: `nar-cap-${cue.id ?? i}`, from: cue.from, durationInFrames: cue.duration },
          rt.createElement(captionComponent, { text: cue.text, duration: cue.duration }),
        ),
      );
    }
    for (let i = 0; i < plan.voiceover.length; i++) {
      const cue = plan.voiceover[i];
      children.push(
        rt.createElement(
          rt.Sequence,
          { key: `nar-vo-${i}`, from: cue.from, durationInFrames: cue.duration },
          rt.createElement(rt.Audio, { src: rt.staticFile(cue.src), volume: cue.volume }),
        ),
      );
    }
    return rt.createElement(rt.Fragment, null, ...children) as never;
  };
}

/** Add generated tracks to a film whose shots were built from the narration plan. */
export function withNarration<
  Film extends {
    fps: number;
    total: number;
    shots: readonly Window[];
    voiceover?: readonly unknown[];
    order?: ("transitions" | "captions" | "overlays")[];
    original?: ComponentType<Record<string, unknown>>;
    revision?: string;
  },
>(
  film: Film,
  plan: NarrationPlan,
  captionComponent: ComponentType<{ text?: string; duration?: number; size?: number; color?: string; bottom?: number }>,
) {
  if (film.voiceover?.length) throw new Error("工程已有旁白轨，请只保留一份旁白来源");
  const shotsMatch = film.shots.length === plan.shots.length && film.shots.every((shot, index) => {
    const locked = plan.shots[index];
    return shot.id === locked.id && shot.from === locked.from && shot.duration === locked.duration;
  });
  if (film.fps !== plan.fps || film.total !== plan.total || !shotsMatch) {
    throw new Error("镜头 ID、起止帧、总帧数及帧率须与 narration.generated.json 一致");
  }
  const order = film.order?.slice();
  if (order && !order.includes("captions")) order.splice(order.indexOf("transitions") + 1, 0, "captions");

  // Preserve `original` and attach `narrationPlan` so `npm run parity` wraps `original`
  // with the same narration captions/voiceover, and attach `cardId: "caption"` plus
  // PropField[] `schema` so `withThemes(withNarration(...))` and the Inspector work.
  return {
    ...film,
    order,
    narrationPlan: plan,
    voiceover: plan.voiceover,
    captions: plan.captions.map(({ text, ...cue }) => ({
      ...cue,
      cardId: "caption",
      label: text,
      component: captionComponent,
      props: { text, duration: cue.duration },
      schema: CAPTION_SCHEMA,
      durationProp: "duration",
    })),
  };
}
