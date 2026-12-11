import { CARDS } from "./cards/registry";
import { MANIFEST } from "./cards/projectCards";
import { t, type StringKey } from "./i18n";
import { uid, type ClipData, type ProjectData, type TrackData, type TrackKind } from "./types";

export const TRACK_LABELS = {
  transition: "track.transitions",
  caption: "track.captions",
  overlay: "track.overlays",
  shot: "track.shots",
  voiceover: "track.voiceover",
  bgm: "track.music",
  sfx: "track.sfx",
  background: "track.background",
} as const satisfies Record<TrackKind, StringKey>;

export const TRACK_KINDS = Object.keys(TRACK_LABELS) as TrackKind[];

export function clipTrackKind(clip: Pick<ClipData, "cardId" | "audioRole" | "props">): TrackKind | undefined {
  const card = CARDS[clip.cardId];
  if (!card) return undefined;
  if (card.kind === "audio") {
    const file = clip.props?.file;
    if (typeof file === "string" && file.trim()) {
      if (/^(?:narration|doubao-voiceovers)\//.test(file) || MANIFEST?.voiceover?.some((cue) => cue.src === file)) {
        return "voiceover";
      }
      if (file.startsWith("bgmlib/") || MANIFEST?.bgm?.some((cue) => cue.src === file)) return "bgm";
      if (/^(?:audio|sfx)\//.test(file) || MANIFEST?.sfx?.some((cue) => cue.src === file)) return "sfx";
    }
    if (clip.audioRole === "bgm" || clip.audioRole === "voiceover") return clip.audioRole;
    return "sfx";
  }
  return card.trackKind ?? "shot";
}

export function canPlaceClip(track: TrackData, clip: Parameters<typeof clipTrackKind>[0]): boolean {
  return track.kind !== undefined && clipTrackKind(clip) === track.kind;
}

type ClipTiming = Pick<ClipData, "start" | "duration"> & { id?: string };

export const locksOverlap = (track: TrackData) => track.kind === "shot" || track.kind === "caption";

const overlaps = (track: TrackData, clip: ClipTiming) => track.clips.some((other) =>
  other.id !== clip.id && clip.start < other.start + other.duration && other.start < clip.start + clip.duration,
);

/** An occupied SFX lane can spill into a lane with the same playback state. */
export function trackForTiming(
  tracks: TrackData[], target: TrackData, clip: ClipTiming,
): TrackData | "new-sfx" | null {
  if (locksOverlap(target)) return overlaps(target, clip) ? null : target;
  if (target.kind !== "sfx" || !overlaps(target, clip)) return target;
  return tracks.find((track) => track.kind === "sfx" && Boolean(track.hidden) === Boolean(target.hidden)
    && track.id !== target.id && !overlaps(track, clip))
    ?? "new-sfx";
}

/** Snap either edge to the closest free edge on the destination lane. */
export function snapToLane(track: TrackData, clip: ClipTiming, tolerance: number): number {
  if (!locksOverlap(track)) return clip.start;
  let best = clip.start;
  let distance = tolerance;
  for (const other of track.clips) {
    if (other.id === clip.id) continue;
    for (const start of [other.start + other.duration, other.start - clip.duration]) {
      const delta = Math.abs(start - clip.start);
      if (start >= 0 && delta < distance && !overlaps(track, { ...clip, start })) {
        best = start;
        distance = delta;
      }
    }
  }
  return best;
}

/** 计算除当前轨外所有可见轨道的最晚结束帧（用于裁剪时长时的磁吸目标）。 */
export function longestOtherTrackEnd(tracks: TrackData[], excludeTrackId: string): number {
  let maxEnd = 0;
  for (const track of tracks) {
    if (track.id === excludeTrackId || track.hidden) continue;
    for (const clip of track.clips) {
      maxEnd = Math.max(maxEnd, clip.start + clip.duration);
    }
  }
  return maxEnd;
}

/** 裁剪片段左右边缘时计算位移量：在容差内优先吸附目标帧，再受限于最小长度与相邻边界。 */
export function snapTrimDelta(params: {
  side: "left" | "right";
  clipStart: number;
  clipDuration: number;
  rawDelta: number;
  minLeft: number;
  maxRight: number;
  minDur: number;
  targetFrame: number;
  tolerance: number;
}): number {
  const { side, clipStart, clipDuration, rawDelta, minLeft, maxRight, minDur, targetFrame, tolerance } = params;
  let df = rawDelta;
  if (targetFrame > 0 && tolerance > 0) {
    if (side === "right") {
      const rawEnd = clipStart + clipDuration + rawDelta;
      if (Math.abs(rawEnd - targetFrame) <= tolerance) {
        df = targetFrame - (clipStart + clipDuration);
      }
    } else {
      const rawStart = clipStart + rawDelta;
      if (Math.abs(rawStart - targetFrame) <= tolerance) {
        df = targetFrame - clipStart;
      }
    }
  }
  return side === "left"
    ? Math.min(Math.max(df, minLeft), Math.max(0, clipDuration - minDur))
    : Math.min(Math.max(df, minDur - clipDuration), maxRight);
}

const LEGACY_NAMES: Record<TrackKind, readonly string[]> = {
  transition: ["转场", "Transitions", "Переходы"],
  caption: ["字幕", "Captions", "Субтитры"],
  overlay: ["叠加层", "Overlays", "Слои"],
  shot: ["镜头", "Shots", "Планы"],
  voiceover: ["旁白", "豆包配音", "Narration", "Закадровый голос"],
  bgm: ["音乐", "Music", "Музыка"],
  sfx: ["音效", "SFX"],
  background: ["背景", "Background", "Фон"],
};

/** Split mixed legacy lanes into typed lanes, preserving clip data and paint order. */
export function restoreTrackKinds(project: ProjectData): ProjectData {
  let changed = false;
  const tracks = project.tracks.flatMap((track): TrackData[] => {
    const baseName = track.name.replace(/ \d+$/, "");
    const namedKind = TRACK_KINDS.find((kind) => LEGACY_NAMES[kind].includes(baseName));
    const kind = track.kind && TRACK_KINDS.includes(track.kind)
      ? track.kind
      : namedKind ?? track.clips.map(clipTrackKind).find(Boolean) ?? "shot";
    const runs: { kind: TrackKind; clips: ClipData[] }[] = [];
    for (const clip of track.clips) {
      const clipKind = clipTrackKind(clip) ?? kind;
      if (runs[runs.length - 1]?.kind !== clipKind) runs.push({ kind: clipKind, clips: [] });
      runs[runs.length - 1].clips.push(clip);
    }
    if (!runs.length || (runs.length === 1 && runs[0].kind === kind)) {
      if (track.kind === kind) return [track];
      changed = true;
      return [{ ...track, kind }];
    }

    changed = true;
    const original = runs.find((run) => run.kind === kind);
    // A flat lane paints later clips above earlier ones. New lanes paint top down.
    const split = runs.reverse().map((run) => run === original
      ? { ...track, kind, clips: run.clips }
      : { id: uid("track"), name: t(TRACK_LABELS[run.kind]), kind: run.kind, hidden: track.hidden, clips: run.clips });
    if (!original) split.push({ ...track, kind, clips: [] });
    return split;
  });
  return changed ? { ...project, tracks } : project;
}
