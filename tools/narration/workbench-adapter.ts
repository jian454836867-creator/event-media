import type { ComponentType } from "react";

export type SubShotRole = "evidence_video" | "bridge_data" | "evidence_doc" | "mechanism_canvas";
export type Window = {
  id: string;
  parentId?: string;
  shotRole?: SubShotRole;
  actId?: string;
  chapterTitle?: string;
  from: number;
  duration: number;
};
export type ChapterMarker = { id: string; title: string; from: number; time: string };
type VoiceCue = { from: number; duration: number; src: string; volume: number; label: string; voiceLevels: number[] };
export type NarrationPlan = {
  fps: number;
  total: number;
  outroHoldSec?: number;
  voiceId?: string;
  speedPct?: number;
  shots: Window[];
  chapters?: ChapterMarker[];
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
  { type: "number", key: "size", label: "字号", default: 46, min: 20, max: 72, step: 2 },
  { type: "color", key: "color", label: "字色", default: "#ffffff" },
  { type: "number", key: "bottom", label: "底距", default: 24, min: 24, max: 320, step: 4 },
];

const duckCurves = new WeakMap<Pick<NarrationPlan, "voiceover"> & { fps?: number }, Map<number, Float32Array>>();

/**
 * Pure BGM ducking multiplier (0..1) at `frame` for native Remotion renders.
 * Matches workbench/src/preview/ducking.ts sidechain envelope
 * (floor = 0.45, threshold = 0.02, ratio = 3.5, attack = 60ms, release = 650ms).
 */
export function computeNarrationDuckGain(
  plan: Pick<NarrationPlan, "voiceover"> & { fps?: number },
  frame: number,
  floor = 0.45,
): number {
  const clampedFloor = Math.min(1, Math.max(0.05, Math.round(floor * 100) / 100));
  if (clampedFloor >= 0.99) return 1;
  const voice = plan.voiceover ?? [];
  if (voice.length === 0) return 1;

  let byFloor = duckCurves.get(plan);
  if (!byFloor) {
    byFloor = new Map();
    duckCurves.set(plan, byFloor);
  }
  let curve = byFloor.get(clampedFloor);
  if (!curve) {
    const fps = Number.isFinite(plan.fps) && (plan.fps as number) > 0 ? (plan.fps as number) : 30;
    const tailFrames = Math.ceil(fps * 4);
    const end = Math.max(...voice.map((cue) => cue.from + cue.duration)) + tailFrames;
    const peaks = new Float32Array(end);
    for (const cue of voice) {
      const levels = Array.isArray(cue.voiceLevels) && cue.voiceLevels.length > 0 ? cue.voiceLevels : null;
      const volume = typeof cue.volume === "number" ? cue.volume : 1;
      for (let f = 0; f < cue.duration; f++) {
        const sampleLevel = levels ? (levels[f] ?? 0) : 0.35;
        peaks[cue.from + f] += sampleLevel * volume;
      }
    }
    const attack = 1 - Math.exp(-1 / (fps * 0.06));
    const release = 1 - Math.exp(-1 / (fps * 0.65));
    let gain = 1;
    for (let f = 0; f < peaks.length; f++) {
      const level = peaks[f];
      const target = level > 0.02 ? Math.max(clampedFloor, Math.pow(0.02 / level, 1 - 1 / 3.5)) : 1;
      gain += (target - gain) * (target < gain ? attack : release);
      peaks[f] = gain;
    }
    curve = peaks;
    byFloor.set(clampedFloor, curve);
  }
  const idx = Math.floor(frame);
  return idx >= 0 && idx < curve.length ? curve[idx] : 1;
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

function belongsToParentShot(shot: Window, parentId: string, isSingle: boolean): boolean {
  if (shot.parentId !== undefined) return shot.parentId === parentId;
  if (isSingle && shot.id === parentId) return true;
  return shot.id.startsWith(`${parentId}-`) || shot.id.startsWith(`${parentId}_`);
}

/**
 * Validate 1:1 or 1:N ordered sub-shot partition against locked parent narration segments:
 * - Each parent segment `P` in `planShots` must be covered by 1 or more consecutive sub-shots in `filmShots`
 *   whose half-open intervals `[from, from + duration)` seamlessly partition `[P.from, P.from + P.duration)`
 *   with zero gaps, zero overlaps, and globally unique shot IDs.
 */
export function validateShotPartition(
  filmShots: readonly Window[],
  planShots: readonly Window[],
): { ok: boolean; reason?: string } {
  if (!Array.isArray(filmShots) || !Array.isArray(planShots)) {
    return { ok: false, reason: "缺少有效的 shots 数组" };
  }
  if (planShots.length === 0) {
    return filmShots.length === 0 ? { ok: true } : { ok: false, reason: "旁白计划为空但镜头轨非空" };
  }
  const seenIds = new Set<string>();
  for (const s of filmShots) {
    if (!s || typeof s.id !== "string" || !s.id.trim()) {
      return { ok: false, reason: "存在空镜头 ID" };
    }
    if (seenIds.has(s.id)) {
      return { ok: false, reason: `存在重复镜头/子分镜 ID：${s.id}` };
    }
    seenIds.add(s.id);
    if (!Number.isInteger(s.from) || s.from < 0 || !Number.isInteger(s.duration) || s.duration < 1) {
      return { ok: false, reason: `镜头 ${s.id} 的 from(${s.from}) / duration(${s.duration}) 必须为正整数帧` };
    }
  }

  let cursor = 0;
  for (const locked of planShots) {
    const pStart = locked.from;
    const pEnd = locked.from + locked.duration;
    if (cursor >= filmShots.length) {
      return { ok: false, reason: `母分镜 ${locked.id} [${pStart}, ${pEnd}) 缺少对应镜头` };
    }
    if (filmShots[cursor].from !== pStart) {
      return {
        ok: false,
        reason: `镜头 ${filmShots[cursor].id} 起帧 (${filmShots[cursor].from}) 与母分镜 ${locked.id} 起帧 (${pStart}) 不一致`,
      };
    }

    const group: Window[] = [];
    let endCursor = pStart;
    while (cursor < filmShots.length && endCursor < pEnd) {
      const sub = filmShots[cursor];
      if (sub.from !== endCursor) {
        return {
          ok: false,
          reason: `母分镜 ${locked.id} 内子分镜 ${sub.id} 起帧 (${sub.from}) 与前序末帧 (${endCursor}) 存在缝隙或重叠`,
        };
      }
      endCursor = sub.from + sub.duration;
      if (endCursor > pEnd) {
        return {
          ok: false,
          reason: `子分镜 ${sub.id} 末帧 (${endCursor}) 越过母分镜 ${locked.id} 末帧 (${pEnd})`,
        };
      }
      group.push(sub);
      cursor += 1;
    }

    if (endCursor !== pEnd || group.length === 0) {
      return {
        ok: false,
        reason: `母分镜 ${locked.id} [${pStart}, ${pEnd}) 未被子分镜完整覆盖（实测停在 ${endCursor}）`,
      };
    }

    const isSingle = group.length === 1;
    for (const sub of group) {
      if (!belongsToParentShot(sub, locked.id, isSingle)) {
        return {
          ok: false,
          reason: isSingle
            ? `镜头 ${sub.id} 的 ID 须等于母分镜 ${locked.id} 或带 ${locked.id}- 前缀 / parentId`
            : `多子镜拆分时 ${sub.id} 须以 ${locked.id}- 命名或声明 parentId="${locked.id}"`,
        };
      }
    }
  }

  if (cursor !== filmShots.length) {
    return {
      ok: false,
      reason: `存在超出旁白计划尾部的多余镜头：${filmShots.slice(cursor).map((s) => s.id).join(", ")}`,
    };
  }
  return { ok: true };
}

/** Add generated tracks to a film whose shots (1:1 or 1:N sub-shots) were built from the narration plan. */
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
  const partition = validateShotPartition(film.shots, plan.shots);
  if (film.fps !== plan.fps || film.total !== plan.total || !partition.ok) {
    const detail =
      film.fps !== plan.fps
        ? `fps 不一致 (${film.fps} vs ${plan.fps})`
        : film.total !== plan.total
          ? `total 总帧数不一致 (${film.total} vs ${plan.total})`
          : partition.reason;
    throw new Error(`镜头 ID、起止帧、总帧数及帧率须与 narration.generated.json 一致（${detail}）`);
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
