import React from "react";
import { inOffsetFps } from "../cards/types";
import type { ClipData, SubShotRole, TrackData } from "../types";
import { CARDS } from "../cards/registry";
import { useStore } from "../store";
import { cardName, tx } from "../i18n";
import {
  canPlaceClip,
  locksOverlap,
  longestOtherTrackEnd,
  snapToLane,
  snapTrimDelta,
  trackForTiming,
} from "../track-policy";

const SUB_SHOT_ROLE_META: Record<SubShotRole, { label: string; color: string; minSec: number }> = {
  evidence_video: { label: "证据视频", color: "#10b981", minSec: 3.5 },
  bridge_data: { label: "过桥数据", color: "#3b82f6", minSec: 5.5 },
  evidence_doc: { label: "原件取证", color: "#f59e0b", minSec: 8.0 },
  mechanism_canvas: { label: "机制画布", color: "#8b5cf6", minSec: 6.0 },
};

const SNAP_PX = 6;
const TRIM_SNAP_PX = 8;

/** 吸附候选：其他 clip 的首尾 + 播放头（帧） */
const collectSnaps = (excludeClipId: string): number[] => {
  const s = useStore.getState();
  const out: number[] = [s.playhead, 0];
  for (const t of s.project.tracks)
    for (const c of t.clips) {
      if (c.id === excludeClipId) continue;
      out.push(c.start, c.start + c.duration);
    }
  return out;
};

const watchPointer = (
  pointerId: number, onMove: (ev: PointerEvent) => void, onEnd: (apply: boolean) => void,
) => {
  const move = (ev: PointerEvent) => {
    if (ev.pointerId === pointerId) onMove(ev);
  };
  const end = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    onEnd(ev.type === "pointerup");
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
};

export const ClipView: React.FC<{
  clip: ClipData;
  track: TrackData;
  trackIdAt: (clientY: number) => string | null;
  laneOffset: (source: string, target: string) => number;
  onPlacement: (id: string | null, allowed: boolean) => void;
}> = ({ clip, track, trackIdAt, laneOffset, onPlacement }) => {
  const ppf = useStore((s) => s.pxPerFrame);
  const selected = useStore((s) => s.selectedClipId === clip.id);
  const select = useStore((s) => s.select);
  const commit = useStore((s) => s.commit);
  const updateClip = useStore((s) => s.updateClip);
  const rollSubShotBoundary = useStore((s) => s.rollSubShotBoundary);
  const moveClipToTrack = useStore((s) => s.moveClipToTrack);
  const [draft, setDraft] = React.useState<{ start: number; duration: number; offset: number } | null>(null);

  const card = CARDS[clip.cardId];

  const applySnap = (target: TrackData, start: number): number => {
    const tol = SNAP_PX / ppf;
    if (target.kind === "sfx") return start;
    if (locksOverlap(target)) return snapToLane(target, { ...clip, start }, tol);
    for (const snap of collectSnaps(clip.id)) {
      if (Math.abs(start - snap) < tol) return Math.round(snap);
      if (Math.abs(start + clip.duration - snap) < tol) return Math.max(0, Math.round(snap - clip.duration));
    }
    return start;
  };

  const onBodyDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    select(clip.id);
    const { clientX, clientY } = e;
    let dragging = false;
    let next: { trackId: string; start: number } | null = null;
    watchPointer(e.pointerId, (ev) => {
      if (!dragging && Math.hypot(ev.clientX - clientX, ev.clientY - clientY) < 3) return;
      dragging = true;
      const { tracks } = useStore.getState().project;
      const target = tracks.find((lane) => lane.id === (trackIdAt(ev.clientY) ?? track.id));
      if (!target) return;
      const frame = Math.max(0, Math.round(clip.start + (ev.clientX - clientX) / ppf));
      const start = applySnap(target, frame);
      const placement = canPlaceClip(target, clip)
        ? trackForTiming(tracks, target, { ...clip, start }) : null;
      const destination = placement && placement !== "new-sfx" ? placement : target;
      next = placement ? { trackId: target.id, start } : null;
      onPlacement(destination.id, Boolean(placement));
      setDraft(placement ? { start, duration: clip.duration, offset: laneOffset(track.id, destination.id) } : null);
    }, (apply) => {
      if (!dragging) return;
      onPlacement(null, false);
      setDraft(null);
      if (apply && next) moveClipToTrack(clip.id, next.trackId, next.start);
    });
  };

  const onTrimDown = (side: "left" | "right") => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    select(clip.id);
    const startX = e.clientX;
    const end = clip.start + clip.duration;
    // 检测同母分镜相邻兄弟子镜：默认启用共享边界联动拖拽（Rolling Edit），按住 Alt 可回退单边裁切
    const rollSibling =
      !e.altKey && clip.parentId
        ? track.clips.find(
            (other) =>
              other.id !== clip.id &&
              other.parentId === clip.parentId &&
              (side === "right" ? other.start === end : other.start + other.duration === clip.start),
          ) ?? null
        : null;

    const isNativeMedia = card?.kind === "video" || card?.kind === "audio";
    const allowNegativeRollOffset = Boolean(rollSibling && !isNativeMedia);
    let minLeft = allowNegativeRollOffset
      ? -clip.start
      : Math.max(-clip.start, Math.ceil(-clip.inOffset / clip.speed));
    let maxRight = Infinity;
    if (rollSibling) {
      const minDur = 2;
      if (side === "right") {
        maxRight = Math.max(0, rollSibling.duration - minDur);
      } else {
        const siblingMinMove = -(rollSibling.duration - minDur);
        minLeft = Math.max(minLeft, siblingMinMove);
      }
    } else if (locksOverlap(track)) {
      for (const other of track.clips) {
        if (other.id === clip.id) continue;
        const otherEnd = other.start + other.duration;
        if (otherEnd <= clip.start) minLeft = Math.max(minLeft, otherEnd - clip.start);
        else if (other.start >= end) maxRight = Math.min(maxRight, other.start - end);
        else {
          minLeft = Math.max(minLeft, 0);
          maxRight = Math.min(maxRight, 0);
        }
      }
    }
    const otherTracksLongestEnd = rollSibling
      ? 0
      : longestOtherTrackEnd(useStore.getState().project.tracks, track.id);
    let next: Pick<ClipData, "start" | "duration" | "inOffset"> | null = null;
    let rollDelta = 0;
    watchPointer(e.pointerId, (ev) => {
      const rawDf = Math.round((ev.clientX - startX) / ppf);
      const minDur = Math.min(2, clip.duration);
      const delta = snapTrimDelta({
        side,
        clipStart: clip.start,
        clipDuration: clip.duration,
        rawDelta: rawDf,
        minLeft,
        maxRight,
        minDur,
        targetFrame: otherTracksLongestEnd,
        tolerance: TRIM_SNAP_PX / ppf,
      });
      rollDelta = delta;
      next = side === "left"
        ? {
            start: clip.start + delta,
            duration: clip.duration - delta,
            inOffset: allowNegativeRollOffset
              ? clip.inOffset + delta * clip.speed
              : Math.max(0, clip.inOffset + delta * clip.speed),
          }
        : { start: clip.start, duration: clip.duration + delta, inOffset: clip.inOffset };
      setDraft({ ...next, offset: 0 });
    }, (apply) => {
      setDraft(null);
      if (apply && next && (next.start !== clip.start || next.duration !== clip.duration)) {
        if (rollSibling && rollDelta !== 0) {
          if (side === "right") rollSubShotBoundary(clip.id, rollSibling.id, rollDelta);
          else rollSubShotBoundary(rollSibling.id, clip.id, rollDelta);
        } else {
          commit();
          updateClip(clip.id, next);
        }
      }
    });
  };

  const fps = useStore((s) => s.project.fps);
  const roleMeta = clip.shotRole ? SUB_SHOT_ROLE_META[clip.shotRole] : null;
  const accent = roleMeta?.color ?? card?.accent ?? "#666";
  const durFrames = draft?.duration ?? clip.duration;
  const durSecNum = durFrames / fps;
  const durSec = durSecNum.toFixed(1);
  const isS01 = String(clip.parentId || clip.label || "").toUpperCase().startsWith("S01");
  const underRoleMin = Boolean(roleMeta && !isS01 && durSecNum < roleMeta.minSec - 0.05);

  return (
    <div
      className={`clip${selected ? " selected" : ""}${draft ? " clip-draft" : ""}`}
      title={
        clip.parentId || roleMeta
          ? `${clip.label ?? clip.cardId}${clip.parentId ? ` · 母分镜 ${clip.parentId}` : ""}${roleMeta ? ` · ${roleMeta.label}（护栏 ≥${roleMeta.minSec}s）` : ""} · 拖动相邻子镜交界可联动调切点`
          : undefined
      }
      style={{
        left: (draft?.start ?? clip.start) * ppf,
        width: Math.max(8, durFrames * ppf),
        transform: draft?.offset ? `translateY(${draft.offset}px)` : undefined,
        borderLeftColor: accent,
      }}
      onPointerDown={onBodyDown}
    >
      <div className="clip-label">
        <span className="clip-name">{clip.label ? tx(clip.label) : card ? cardName(card) : clip.cardId}</span>
        <span className="clip-meta">
          {clip.parentId && <em className="badge">{clip.parentId}</em>}
          {roleMeta && <em className="badge" style={{ background: roleMeta.color, color: "#fff" }}>{roleMeta.label}</em>}
          <span style={underRoleMin ? { color: "#f59e0b", fontWeight: 700 } : undefined}>{durSec}s</span>
          {clip.speed !== 1 && <em className="badge">{clip.speed}×</em>}
          {clip.inOffset !== 0 && <em className="badge">✂{(clip.inOffset / inOffsetFps(card, fps)).toFixed(1)}s</em>}
          {clip.opacity < 1 && <em className="badge">{Math.round(clip.opacity * 100)}%</em>}
        </span>
      </div>
      <div className="trim trim-l" onPointerDown={onTrimDown("left")} />
      <div className="trim trim-r" onPointerDown={onTrimDown("right")} />
    </div>
  );
};
