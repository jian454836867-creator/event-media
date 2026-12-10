import type { ClipData, ProjectData, TrackData } from "./types";
import { uid } from "./types";
import type { ManifestAudio, WorkbenchManifest } from "./cards/manifest";
import { manifestKey } from "./cards/manifest";
import { MANIFEST, cardIdOfUnit, unitsOf } from "./cards/projectCards";
import { inheritedProps } from './theme';
import { t } from "./i18n";

const LOCKED_OVERLAP_KINDS = new Set(["shot", "caption"]);

/** Strict runtime validation for imported JSON or localStorage snapshots to prevent NaN/blank-screen loops. */
export function validateProjectData(raw: unknown): ProjectData {
  if (!raw || typeof raw !== "object") throw new Error("工程数据必须为 JSON 对象");
  const p = raw as Partial<ProjectData>;
  if (!Number.isFinite(p.fps) || (p.fps as number) <= 0 || (p.fps as number) > 240) {
    throw new Error("无效的工程帧率（fps 必须为 1–240 的有限正数）");
  }
  if (!Number.isFinite(p.width) || (p.width as number) <= 0 || !Number.isFinite(p.height) || (p.height as number) <= 0) {
    throw new Error("无效的画布分辨率（width/height 必须为正数）");
  }
  if (!Array.isArray(p.tracks)) throw new Error("工程缺少有效的 tracks 数组");
  for (const track of p.tracks) {
    if (!track || typeof track !== "object" || typeof track.id !== "string" || !Array.isArray(track.clips)) {
      throw new Error("存在格式损坏的轨道数据");
    }
    for (const clip of track.clips) {
      if (
        !clip || typeof clip !== "object" || typeof clip.id !== "string" || typeof clip.cardId !== "string"
        || !Number.isFinite(clip.start) || clip.start < 0
        || !Number.isFinite(clip.duration) || clip.duration <= 0
        || !Number.isFinite(clip.speed) || clip.speed <= 0
      ) {
        throw new Error(`存在格式损坏的片段数据：${String((clip as { id?: unknown })?.id ?? "unknown")}`);
      }
    }
    if (track.kind && LOCKED_OVERLAP_KINDS.has(track.kind)) {
      const sorted = [...track.clips].sort((a, b) => a.start - b.start);
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i].start < sorted[i - 1].start + sorted[i - 1].duration) {
          throw new Error(`轨道「${track.name || track.id}」存在非法重叠片段`);
        }
      }
    }
  }
  return p as ProjectData;
}

const baseClip = (): Omit<ClipData, "id" | "cardId" | "start" | "duration"> => ({
  inOffset: 0, speed: 1, opacity: 1, scale: 1, x: 0, y: 0, props: {},
});

/** 音效使用次数（素材库「本片音效」列的 ×N） */
export const sfxUsage = (m: WorkbenchManifest | null): Map<string, number> => {
  const out = new Map<string, number>();
  for (const s of m?.sfx ?? []) out.set(s.src, (out.get(s.src) ?? 0) + 1);
  return out;
};

const shortName = (src: string) => src.split("/").pop()!.replace(/\.[^.]+$/, "");

/** 音频 cue → clip，贪心装箱进若干互不重叠的轨（同轨不重叠，便于单独挪动） */
const packAudio = (cues: ManifestAudio[], trackName: string, defaultDuration: number, total: number, audioRole?: ClipData["audioRole"]): TrackData[] => {
  const lanes: { end: number; clips: ClipData[] }[] = [];
  for (const c of [...cues].sort((a, b) => a.from - b.from)) {
    const start = Math.max(0, Math.round(c.from));
    // 原片里 <Sequence> 超出合成尾部的部分被合成时长截掉；导出按最晚 clip 结束算时长，所以这里也截到 total
    const duration = Math.max(audioRole === "voiceover" ? 1 : 2, Math.min(Math.round(c.duration ?? defaultDuration), total - start));
    let lane = lanes.find((l) => l.end <= start);
    if (!lane) {
      lane = { end: 0, clips: [] };
      lanes.push(lane);
    }
    lane.clips.push({
      ...baseClip(),
      id: uid("clip"),
      cardId: "audio-clip",
      ...(audioRole ? { audioRole } : {}),
      ...(c.voiceLevels ? { voiceLevels: c.voiceLevels } : {}),
      start,
      duration,
      props: { file: c.src, volume: c.volume },
      label: c.label ?? shortName(c.src),
    });
    lane.end = start + duration;
  }
  return lanes.map((lane, i) => ({
    id: uid("track"),
    kind: audioRole ?? "sfx",
    name: lanes.length > 1 ? `${trackName} ${i + 1}` : trackName,
    clips: lane.clips,
  }));
};

/** 把成片按清单拆成独立单元：字幕 / 转场 / 叠加层 / 镜头 / 旁白 / 音乐 / 音效。
 *  每个单元的 start/duration 与 Main.tsx 里的 <Sequence> 逐帧一致，导入后先不改任何东西
 *  渲出来就是原片。 */
export const buildProjectFromManifest = (m: WorkbenchManifest = MANIFEST!): ProjectData => {
  const unitTrack = (kind: "shot" | "transition" | "caption" | "overlay", name: string): TrackData | null => {
    const units = unitsOf(m, kind);
    if (!units.length) return null;
    return {
      id: uid("track"),
      name,
      kind,
      clips: units.map((u) => ({
        ...baseClip(),
        id: uid("clip"),
        cardId: cardIdOfUnit(u),
        ...(u.parentId ? { parentId: u.parentId } : {}),
        ...(u.shotRole ? { shotRole: u.shotRole } : {}),
        ...(u.actId ? { actId: u.actId } : {}),
        start: Math.max(0, Math.round(u.from)),
        duration: Math.max(2, Math.min(Math.round(u.duration), m.total - Math.max(0, Math.round(u.from)))),
        sourceDuration: Math.max(2, Math.round(u.duration)),
        props:
          kind === "caption"
            ? { size: 46, bottom: 24, ...inheritedProps(m, u.themeKey, u.props) }
            : inheritedProps(m, u.themeKey, u.props),
        label: u.label ?? u.id,
      })),
    };
  };

  const order = m.order ?? ["transitions", "captions", "overlays"];
  const NAMES = { transitions: t("track.transitions"), captions: t("track.captions"), overlays: t("track.overlays") } as const;
  const upper = order
    .map((k) => unitTrack(k.slice(0, -1) as "transition" | "caption" | "overlay", NAMES[k]))
    .filter((t): t is TrackData => !!t);

  const shotTrack = unitTrack("shot", t("track.shots"));
  const tracks: TrackData[] = [
    // tracks[0] 为最上层，对应原片 z 序：转场 > 字幕 > 叠加层 > 镜头（缺省序，清单 order 可改）
    ...upper,
    ...(shotTrack ? [shotTrack] : []),
    ...(m.voiceover?.length ? packAudio(m.voiceover.filter((cue) => cue.from < m.total), t("track.voiceover"), 1, m.total, "voiceover") : []),
    ...(m.bgm?.length ? packAudio(m.bgm, t("track.music"), m.total, m.total, "bgm") : []),
    ...(m.sfx?.length ? packAudio(m.sfx, t("track.sfx"), 90, m.total) : []),
  ];

  return {
    ...(m.themes ? {themeId: m.defaultTheme ?? m.themes[0]?.id} : {}),
    name: m.name || (m as { title?: string }).title || "未命名成片",
    fps: Number.isFinite(m.fps) && m.fps > 0 ? m.fps : 30,
    width: Number.isFinite(m.width) && m.width > 0 ? m.width : 1920,
    height: Number.isFinite(m.height) && m.height > 0 ? m.height : 1080,
    background: m.background || "#0A0C10",
    source: manifestKey(m),
    tracks,
  };
};
