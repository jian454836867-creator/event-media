import { create } from "zustand";
import type { ClipData, ProjectData, TrackData, TrackKind } from "./types";
import { uid } from "./types";
import { CARDS } from "./cards/registry";
import { clipDefaultsFor } from "./cards/types";
import { demoProject } from "./demoProject";
import { MANIFEST } from "./cards/projectCards";
import type { WorkbenchManifest } from "./cards/manifest";
import { manifestKey } from "./cards/manifest";
import { buildProjectFromManifest, validateProjectData } from "./projectImport";
import { upgradeLegacyTheme } from './theme';
import { t } from "./i18n";
import { canPlaceClip, locksOverlap, restoreTrackKinds, trackForTiming, TRACK_KINDS, TRACK_LABELS } from "./track-policy";
import { playerRef, seekTo } from "./playerRef";
import { PROJ_LIBRARY_ID } from "./projMeta";

export { projectDuration } from "./types";

export const storageKeyForFilm = (filmId?: string | null) =>
  "shotcraft-workbench-project-v1" + (filmId ? `:${filmId}` : "");
const STORAGE_KEY = storageKeyForFilm(PROJ_LIBRARY_ID);
const LOCKED_FILM_KEY = "shotcraft-workbench-locked-film-v1";

export const createEmptyProject = (): ProjectData => ({
  name: "未加载选题",
  fps: 30,
  width: 1920,
  height: 1080,
  tracks: [],
});

let initialStorageWarning = "";
export const getInitialStorageWarning = () => initialStorageWarning;
const loadSaved = (): ProjectData | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return validateProjectData(JSON.parse(raw));
    }
  } catch (err) {
    initialStorageWarning = `本地缓存存档损坏，已回退默认工程（${err instanceof Error ? err.message : "格式无效"}）`;
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  }
  return null;
};

/** 若本地存档属于当前激活成片清单，自动对齐重合成后哈希变更的 narration/*.wav 路径，防止旧缓存指向已清理的 404 配音文件导致旁白无声 */
const healStaleVoiceoverPaths = (project: ProjectData, manifest: WorkbenchManifest | null): ProjectData => {
  if (!manifest?.voiceover?.length) return project;
  const cueByLabel = new Map<string, string>();
  for (const cue of manifest.voiceover) {
    if (cue.label && cue.src) cueByLabel.set(cue.label, cue.src);
  }
  if (cueByLabel.size === 0) return project;
  let changed = false;
  const nextTracks = project.tracks.map((track) => {
    if (track.kind !== "voiceover") return track;
    let trackChanged = false;
    const nextClips = track.clips.map((clip) => {
      const curFile = typeof clip.props?.file === "string" ? clip.props.file : "";
      const expectedSrc = clip.label ? cueByLabel.get(clip.label) : undefined;
      if (expectedSrc && curFile.startsWith("narration/") && curFile !== expectedSrc) {
        trackChanged = true;
        changed = true;
        return { ...clip, props: { ...clip.props, file: expectedSrc } };
      }
      return clip;
    });
    return trackChanged ? { ...track, clips: nextClips } : track;
  });
  return changed ? { ...project, tracks: nextTracks } : project;
};

/** 初始工程：
 *  - URL 带 `?import=project`（scripts/open.mjs 交付后打开时加）且已链接成片：
 *    存档不是这一版成片（清单内容哈希不同，见 manifestKey）就按清单重新导入，
 *    旧存档压进撤销栈（⌘Z 可找回改动）；是这一版的保留用户改动
 *  - 否则读存档；没有存档时用演示工程 */
const loadInitial = (): { project: ProjectData; past: ProjectData[]; imported: boolean; lockedFilmId: string | null } => {
  const raw = loadSaved();
  const saved = raw ? healStaleVoiceoverPaths(restoreTrackKinds(upgradeLegacyTheme(raw, MANIFEST, CARDS)), MANIFEST) : null;
  const params = new URLSearchParams(window.location.search);
  const film = params.get("film");
  if (params.get("import") === "project" && MANIFEST && (!film || film === PROJ_LIBRARY_ID)) {
    window.history.replaceState(null, "", window.location.pathname);
    const lockId = PROJ_LIBRARY_ID || "local";
    try { localStorage.setItem(LOCKED_FILM_KEY, lockId); } catch { /* ignore */ }
    if (saved?.source !== manifestKey(MANIFEST))
      return { project: buildProjectFromManifest(MANIFEST), past: saved ? [saved] : [], imported: true, lockedFilmId: lockId };
    return { project: saved, past: [], imported: false, lockedFilmId: lockId };
  }
  let storedLock: string | null = null;
  try { storedLock = localStorage.getItem(LOCKED_FILM_KEY); } catch { /* ignore */ }
  if (storedLock && PROJ_LIBRARY_ID && storedLock === PROJ_LIBRARY_ID && saved) {
    return { project: saved, past: [], imported: false, lockedFilmId: storedLock };
  }
  if (saved) {
    return { project: saved, past: [], imported: false, lockedFilmId: null };
  }
  if (!PROJ_LIBRARY_ID) {
    return { project: demoProject(), past: [], imported: false, lockedFilmId: null };
  }
  return { project: createEmptyProject(), past: [], imported: false, lockedFilmId: null };
};
const initial = loadInitial();

const clone = <T,>(v: T): T =>
  typeof structuredClone === "function" ? structuredClone(v) : JSON.parse(JSON.stringify(v));

export const findClip = (
  project: ProjectData,
  clipId: string,
): { track: TrackData; clip: ClipData } | null => {
  for (const track of project.tracks) {
    const clip = track.clips.find((c) => c.id === clipId);
    if (clip) return { track, clip };
  }
  return null;
};

/** 素材库点击预览：卡片走 Player 实时预览，文件走原生 video/img/audio */
export type PreviewItem =
  | { kind: "card"; cardId: string }
  | { kind: "video" | "image" | "audio"; file: string; label: string }
  | null;

export const isCaptionClip = (track: TrackData, clip: ClipData): boolean =>
  track.kind === "caption" || clip.cardId.startsWith("proj:caption:") || clip.cardId === "inkpress-caption";

interface WorkbenchState {
  project: ProjectData;
  lockedFilmId: string | null;
  selectedClipId: string | null;
  playhead: number;
  playing: boolean;
  pxPerFrame: number;
  previewItem: PreviewItem;
  /** 字幕联动：开启时调整任意一条字幕的位置/缩放/样式，全片所有字幕同步联动 */
  linkCaptions: boolean;
  past: ProjectData[];
  future: ProjectData[];

  /** 一次编辑手势开始前调用：压入撤销快照 */
  commit: () => void;
  undo: () => void;
  redo: () => void;

  setProject: (p: ProjectData) => void;
  setLockedFilmId: (id: string | null) => void;
  clearLockedProject: () => void;
  setFps: (fps: 30 | 60) => void;
  setLinkCaptions: (b: boolean) => void;
  /** Live palette edit; the caller commits once at the start of a gesture. */
  setThemeColors: (colors: ProjectData["themeColors"]) => void;
  select: (id: string | null) => void;
  setPlayhead: (f: number) => void;
  setPlaying: (b: boolean) => void;
  setZoom: (pxPerFrame: number) => void;
  setPreview: (p: PreviewItem) => void;

  addTrack: (kind: TrackKind) => void;
  removeTrack: (trackId: string) => void;
  toggleTrackHidden: (trackId: string) => void;
  /** 拖拽排序：把轨道移到插入位 toIndex（按原数组下标：0 = 最上层，tracks.length = 最下层） */
  moveTrack: (trackId: string, toIndex: number) => void;

  addClip: (
    cardId: string,
    trackId?: string,
    at?: number,
    extra?: { props?: Record<string, unknown>; label?: string; duration?: number; audioRole?: ClipData["audioRole"] },
  ) => void;
  updateClip: (clipId: string, patch: Partial<ClipData>) => void;
  /** 同母分镜相邻子镜共享边界联动滑移（Rolling Edit），保持母分镜总时长不变且零缝隙零重叠 */
  rollSubShotBoundary: (leftClipId: string, rightClipId: string, deltaFrames: number) => boolean;
  updateClipProps: (clipId: string, propPatch: Record<string, unknown>) => void;
  removeClip: (clipId: string) => void;
  splitClip: (clipId: string, atFrame: number) => void;
  duplicateClip: (clipId: string) => void;
  moveClipToTrack: (clipId: string, trackId: string, start?: number) => boolean;
}

const mutateProject = (
  project: ProjectData,
  fn: (draft: ProjectData) => void,
): ProjectData => {
  const draft = clone(project);
  fn(draft);
  return draft;
};

const emptyTrack = (tracks: TrackData[], kind: TrackKind): TrackData => {
  const label = t(TRACK_LABELS[kind]);
  let name = label;
  for (let i = 2; tracks.some((track) => track.name === name); i++) name = `${label} ${i}`;
  return { id: uid("track"), name, kind, clips: [] };
};

const placementLane = (
  draft: ProjectData, target: TrackData, placement: TrackData | "new-sfx",
): TrackData => {
  if (placement !== "new-sfx") return draft.tracks.find((track) => track.id === placement.id)!;
  const track = { ...emptyTrack(draft.tracks, "sfx"), hidden: target.hidden };
  const index = draft.tracks.findIndex((lane) => lane.id === target.id);
  draft.tracks.splice(index + 1, 0, track);
  return track;
};

export const useStore = create<WorkbenchState>((set, get) => ({
  project: initial.project,
  lockedFilmId: initial.lockedFilmId,
  selectedClipId: null,
  playhead: 0,
  playing: false,
  pxPerFrame: 2,
  previewItem: null,
  linkCaptions: true,
  past: initial.past,
  future: [],

  commit: () =>
    set((s) => ({ past: [...s.past.slice(-49), clone(s.project)], future: [] })),

  undo: () =>
    set((s) => {
      if (!s.past.length) return s;
      const prev = s.past[s.past.length - 1];
      return {
        project: prev,
        past: s.past.slice(0, -1),
        future: [clone(s.project), ...s.future.slice(0, 49)],
        selectedClipId: null,
      };
    }),

  redo: () =>
    set((s) => {
      if (!s.future.length) return s;
      const next = s.future[0];
      return {
        project: next,
        past: [...s.past.slice(-49), clone(s.project)],
        future: s.future.slice(1),
        selectedClipId: null,
      };
    }),

  setProject: (p) => {
    get().commit();
    set({ project: restoreTrackKinds(upgradeLegacyTheme(p, MANIFEST, CARDS)), selectedClipId: null });
  },
  setLockedFilmId: (id) => {
    try {
      if (id) localStorage.setItem(LOCKED_FILM_KEY, id);
      else localStorage.removeItem(LOCKED_FILM_KEY);
    } catch { /* ignore */ }
    set({ lockedFilmId: id });
  },
  clearLockedProject: () => {
    playerRef.current?.pause();
    seekTo(0);
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(LOCKED_FILM_KEY);
    } catch { /* ignore */ }
    set({
      project: createEmptyProject(),
      lockedFilmId: null,
      selectedClipId: null,
      previewItem: null,
      playhead: 0,
      playing: false,
      past: [],
      future: [],
    });
  },
  setFps: (nextFps) => {
    const { project, playhead } = get();
    if (project.fps === nextFps || (nextFps !== 30 && nextFps !== 60)) return;
    const ratio = nextFps / project.fps;
    playerRef.current?.pause();
    get().commit();
    const nextPlayhead = Math.max(0, Math.round(playhead * ratio));
    set((s) => ({
      playing: false,
      playhead: nextPlayhead,
      project: mutateProject(s.project, (d) => {
        d.fps = nextFps;
        for (const t of d.tracks) {
          for (const c of t.clips) {
            const card = CARDS[c.cardId];
            const realtime = card?.timing === "realtime";
            c.start = Math.max(0, Math.round(c.start * ratio));
            c.duration = Math.max(2, Math.round(c.duration * ratio));
            if (realtime) {
              c.inOffset = Math.max(0, Math.round(c.inOffset * ratio));
              if (c.voiceLevels?.length) {
                if (ratio === 2) {
                  c.voiceLevels = c.voiceLevels.flatMap((v) => [v, v]);
                } else if (ratio === 0.5) {
                  const half: number[] = [];
                  for (let i = 0; i < c.voiceLevels.length; i += 2) {
                    half.push(Math.max(c.voiceLevels[i] ?? 0, c.voiceLevels[i + 1] ?? 0));
                  }
                  c.voiceLevels = half;
                } else {
                  c.voiceLevels = Array.from({ length: Math.max(1, Math.round(c.voiceLevels.length * ratio)) }, (_, i) =>
                    c.voiceLevels![Math.min(c.voiceLevels!.length - 1, Math.floor(i / ratio))],
                  );
                }
              }
            } else {
              c.speed = Number((c.speed / ratio).toFixed(6));
            }
          }
        }
      }),
    }));
    setTimeout(() => seekTo(nextPlayhead), 0);
  },
  setThemeColors: (themeColors) =>
    set((s) => ({ project: { ...s.project, themeColors }, previewItem: null })),
  setLinkCaptions: (linkCaptions) => set({ linkCaptions }),
  select: (id) => set({ selectedClipId: id }),
  setPlayhead: (f) => set({ playhead: Math.max(0, Math.round(f)) }),
  setPlaying: (b) => set({ playing: b }),
  setZoom: (pxPerFrame) =>
    set({ pxPerFrame: Math.min(10, Math.max(0.01, pxPerFrame)) }),
  setPreview: (p) => set({ previewItem: p }),

  addTrack: (kind) => {
    if (!TRACK_KINDS.includes(kind)) return;
    get().commit();
    set((s) => ({
      project: mutateProject(s.project, (d) => {
        d.tracks.unshift(emptyTrack(d.tracks, kind));
      }),
    }));
  },

  removeTrack: (trackId) => {
    get().commit();
    set((s) => ({
      project: mutateProject(s.project, (d) => {
        d.tracks = d.tracks.filter((t) => t.id !== trackId);
      }),
      selectedClipId: null,
    }));
  },

  toggleTrackHidden: (trackId) => {
    get().commit();
    set((s) => ({
      project: mutateProject(s.project, (d) => {
        const t = d.tracks.find((t) => t.id === trackId);
        if (t) t.hidden = !t.hidden;
      }),
    }));
  },

  moveTrack: (trackId, toIndex) => {
    const tracks = get().project.tracks;
    const from = tracks.findIndex((t) => t.id === trackId);
    const to = Math.max(0, Math.min(tracks.length, Math.round(toIndex)));
    // 插到自己前面或紧跟自己后面 = 原位，不记撤销
    if (from < 0 || to === from || to === from + 1) return;
    get().commit();
    set((s) => ({
      project: mutateProject(s.project, (d) => {
        const [t] = d.tracks.splice(from, 1);
        d.tracks.splice(to > from ? to - 1 : to, 0, t);
      }),
    }));
  },

  addClip: (cardId, trackId, at, extra) => {
    const card = CARDS[cardId];
    if (!card) return;
    const { project, playhead } = get();
    const input = { cardId, props: extra?.props ?? {}, audioRole: extra?.audioRole };
    const { duration, speed } = clipDefaultsFor(card, project.fps, extra?.duration);
    const start = Math.max(0, Math.round(at ?? playhead));
    const target = trackId
      ? project.tracks.find((track) => track.id === trackId)
      : project.tracks.find((track) => canPlaceClip(track, input) && trackForTiming(project.tracks, track, { start, duration }));
    if (!target || !canPlaceClip(target, input)) return;
    const placement = trackForTiming(project.tracks, target, { start, duration });
    if (!placement) return;
    get().commit();
    const clip: ClipData = {
      id: uid("clip"), cardId, props: input.props, start, duration, inOffset: 0, speed,
      ...(input.audioRole ? { audioRole: input.audioRole } : {}),
      opacity: 1, scale: 1, x: 0, y: 0, label: extra?.label,
    };
    set({
      project: mutateProject(project, (draft) => placementLane(draft, target, placement).clips.push(clip)),
      selectedClipId: clip.id,
    });
  },

  updateClip: (clipId, patch) => {
    const { project } = get();
    const hit = findClip(project, clipId);
    if (!hit) return;
    const { track, clip } = hit;
    const safePatch: Partial<ClipData> = { ...patch };
    for (const k of ["x", "y", "scale", "opacity", "speed", "inOffset"] as const) {
      if (safePatch[k] !== undefined && !Number.isFinite(safePatch[k])) delete safePatch[k];
    }
    if (Object.keys(safePatch).length === 0) return;
    const next = { ...clip, ...safePatch };
    if ((safePatch.cardId !== undefined || safePatch.audioRole !== undefined || safePatch.props !== undefined)
      && !canPlaceClip(track, next)) return;
    const timingChanged = next.start !== clip.start || next.duration !== clip.duration;
    if (timingChanged && (!Number.isFinite(next.start) || next.start < 0
      || !Number.isFinite(next.duration) || next.duration <= 0)) return;
    // An older clip that already overlaps can still be shortened without adding any overlap.
    const reducesOldRange = locksOverlap(track) && next.start >= clip.start
      && next.start + next.duration <= clip.start + clip.duration;
    const placement = timingChanged && !reducesOldRange ? trackForTiming(project.tracks, track, next) : track;
    if (!placement) return;
    const shouldLink = get().linkCaptions && isCaptionClip(track, clip);
    const linkedPatch: Partial<ClipData> = {};
    if (shouldLink) {
      if (safePatch.x !== undefined) linkedPatch.x = safePatch.x;
      if (safePatch.y !== undefined) linkedPatch.y = safePatch.y;
      if (safePatch.scale !== undefined) linkedPatch.scale = safePatch.scale;
      if (safePatch.opacity !== undefined) linkedPatch.opacity = safePatch.opacity;
    }
    const hasLinked = Object.keys(linkedPatch).length > 0;
    set({ project: mutateProject(project, (draft) => {
      const source = findClip(draft, clipId)!;
      Object.assign(source.clip, safePatch);
      if (placement !== track) {
        source.track.clips = source.track.clips.filter((item) => item.id !== clipId);
        placementLane(draft, track, placement).clips.push(source.clip);
      }
      if (hasLinked) {
        for (const t of draft.tracks) {
          for (const c of t.clips) {
            if (c.id !== clipId && isCaptionClip(t, c)) {
              Object.assign(c, linkedPatch);
            }
          }
        }
      }
    }) });
  },

  rollSubShotBoundary: (leftClipId, rightClipId, deltaFrames) => {
    const df = Math.round(deltaFrames);
    if (!Number.isFinite(df) || df === 0) return false;
    const { project, past } = get();
    const leftHit = findClip(project, leftClipId);
    const rightHit = findClip(project, rightClipId);
    if (!leftHit || !rightHit || leftHit.track.id !== rightHit.track.id) return false;
    const left = leftHit.clip;
    const right = rightHit.clip;
    if (!left.parentId || left.parentId !== right.parentId) return false;
    if (left.start + left.duration !== right.start) return false;
    const rightCard = CARDS[right.cardId];
    const isNativeMedia = rightCard?.kind === "video" || rightCard?.kind === "audio";
    const minDur = 2;
    const nextLeftDur = left.duration + df;
    const nextRightDur = right.duration - df;
    const nextRightStart = right.start + df;
    const nextRightInOffset = right.inOffset + df * right.speed;
    if (
      nextLeftDur < minDur ||
      nextRightDur < minDur ||
      nextRightStart < 0 ||
      (isNativeMedia && nextRightInOffset < 0)
    ) {
      return false;
    }
    set({
      past: [...past.slice(-49), clone(project)],
      future: [],
      project: mutateProject(project, (draft) => {
        const l = findClip(draft, leftClipId);
        const r = findClip(draft, rightClipId);
        if (!l || !r) return;
        l.clip.duration = nextLeftDur;
        r.clip.start = nextRightStart;
        r.clip.duration = nextRightDur;
        r.clip.inOffset = isNativeMedia ? Math.max(0, nextRightInOffset) : nextRightInOffset;
      }),
    });
    return true;
  },

  updateClipProps: (clipId, propPatch) =>
    set((s) => ({
      project: mutateProject(s.project, (d) => {
        const hit = findClip(d, clipId);
        if (!hit) return;
        const props = { ...hit.clip.props, ...propPatch };
        if (propPatch.file === undefined || canPlaceClip(hit.track, { ...hit.clip, props })) hit.clip.props = props;
        if (propPatch.volume !== undefined && (hit.track.kind === "voiceover" || hit.clip.audioRole === "voiceover")) {
          for (const t of d.tracks) {
            for (const c of t.clips) {
              if (c.id !== clipId && (t.kind === "voiceover" || c.audioRole === "voiceover")) {
                c.props = { ...c.props, volume: propPatch.volume };
              }
            }
          }
        }
        // BGM / 音效同轨默认联动：不管有几条轨，同一轨道内的所有片段同步音量（BGM 含闪避强度与淡入淡出）
        if (hit.track.kind === "bgm" || hit.clip.audioRole === "bgm") {
          const bgmPatch: Record<string, unknown> = {};
          if (propPatch.volume !== undefined) bgmPatch.volume = propPatch.volume;
          if (propPatch.duckFloor !== undefined) bgmPatch.duckFloor = propPatch.duckFloor;
          if (propPatch.fadeInSec !== undefined) bgmPatch.fadeInSec = propPatch.fadeInSec;
          if (propPatch.fadeOutSec !== undefined) bgmPatch.fadeOutSec = propPatch.fadeOutSec;
          if (Object.keys(bgmPatch).length > 0) {
            for (const c of hit.track.clips) {
              if (c.id !== clipId) {
                c.props = { ...c.props, ...bgmPatch };
              }
            }
          }
        } else if (hit.track.kind === "sfx") {
          if (propPatch.volume !== undefined) {
            for (const c of hit.track.clips) {
              if (c.id !== clipId) {
                c.props = { ...c.props, volume: propPatch.volume };
              }
            }
          }
        }
        if (s.linkCaptions && isCaptionClip(hit.track, hit.clip)) {
          const sharedPatch: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(propPatch)) {
            if (k !== "text" && k !== "duration" && k !== "file") sharedPatch[k] = v;
          }
          if (Object.keys(sharedPatch).length > 0) {
            for (const t of d.tracks) {
              for (const c of t.clips) {
                if (c.id !== clipId && isCaptionClip(t, c)) {
                  c.props = { ...c.props, ...sharedPatch };
                }
              }
            }
          }
        }
      }),
    })),

  removeClip: (clipId) => {
    get().commit();
    set((s) => ({
      project: mutateProject(s.project, (d) => {
        for (const t of d.tracks) t.clips = t.clips.filter((c) => c.id !== clipId);
      }),
      selectedClipId:
        s.selectedClipId === clipId ? null : s.selectedClipId,
    }));
  },

  splitClip: (clipId, atFrame) => {
    const hit = findClip(get().project, clipId);
    if (!hit) return;
    const { clip } = hit;
    const local = Math.round(atFrame - clip.start);
    if (local <= 0 || local >= clip.duration) return;
    get().commit();
    const rightId = uid("clip");
    set((s) => ({
      project: mutateProject(s.project, (d) => {
        const h = findClip(d, clipId);
        if (!h) return;
        const left = h.clip;
        const right: ClipData = {
          ...clone(left),
          id: rightId,
          start: left.start + local,
          duration: left.duration - local,
          inOffset: left.cardId === "image-clip" ? 0 : left.inOffset + local * left.speed,
        };
        left.duration = local;
        h.track.clips.push(right);
      }),
      selectedClipId: rightId,
    }));
  },

  duplicateClip: (clipId) => {
    const { project } = get();
    const hit = findClip(project, clipId);
    if (!hit) return;
    const { clip, track } = hit;
    const start = clip.start + clip.duration;
    const placement = trackForTiming(project.tracks, track, { start, duration: clip.duration });
    if (!placement) return;
    get().commit();
    const copy = { ...clone(clip), id: uid("clip"), start };
    set({
      project: mutateProject(project, (draft) => placementLane(draft, track, placement).clips.push(copy)),
      selectedClipId: copy.id,
    });
  },

  moveClipToTrack: (clipId, trackId, start) => {
    const { project } = get();
    const hit = findClip(project, clipId);
    const target = project.tracks.find((track) => track.id === trackId);
    if (!hit || !target || !canPlaceClip(target, hit.clip)) return false;
    const nextStart = start === undefined ? hit.clip.start : Math.max(0, Math.round(start));
    if (!Number.isFinite(nextStart)) return false;
    if (hit.track === target && hit.clip.start === nextStart) return true;
    const placement = trackForTiming(project.tracks, target, { ...hit.clip, start: nextStart });
    if (!placement) return false;
    if (hit.track === placement && hit.clip.start === nextStart) return true;
    get().commit();
    set({ project: mutateProject(project, (draft) => {
      const source = findClip(draft, clipId)!;
      source.clip.start = nextStart;
      if (placement !== hit.track) {
        source.track.clips = source.track.clips.filter((clip) => clip.id !== clipId);
        placementLane(draft, target, placement).clips.push(source.clip);
      }
    }) });
    return true;
  },
}));

// —— 自动保存：每次改动 800ms 防抖落 localStorage；关页/切后台时立即落盘 ——
let saveTimer: ReturnType<typeof setTimeout> | undefined;
const flushSave = () => {
  clearTimeout(saveTimer);
  const { lockedFilmId, project } = useStore.getState();
  if (!lockedFilmId && project.tracks.length === 0) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
  } catch (err) {
    console.warn("[workbench] localStorage 自动保存失败（可能已满或处于隐私模式）:", err);
  }
};
useStore.subscribe((s, prev) => {
  if (s.project === prev.project) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 800);
});
window.addEventListener("beforeunload", flushSave);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") flushSave();
});
// 按清单重新导入的工程立即落盘：否则不改任何东西就刷新会退回旧存档
if (initial.imported) flushSave();

export const resetProject = () => {
  useStore.getState().setProject(demoProject());
};

/** 用成片清单替换时间轴，旧工程保留为一个撤销步骤。 */
export const importProject = () => {
  if (!MANIFEST) return;
  const project = buildProjectFromManifest(MANIFEST);
  const lockId = PROJ_LIBRARY_ID || "local";
  try { localStorage.setItem(LOCKED_FILM_KEY, lockId); } catch { /* ignore */ }
  playerRef.current?.pause();
  seekTo(0);
  useStore.setState((state) => ({
    project,
    lockedFilmId: lockId,
    past: [...state.past.slice(-49), clone(state.project)],
    future: [],
    selectedClipId: null,
    previewItem: null,
    playhead: 0,
    playing: false,
  }));
  flushSave();
};
