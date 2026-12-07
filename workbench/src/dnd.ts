import type React from "react";
import type { ClipData } from "./types";
import { CARDS } from "./cards/registry";
import { clipDefaultsFor } from "./cards/types";
import { useStore } from "./store";
import { clipTrackKind, TRACK_KINDS } from "./track-policy";

/** 素材库 → 时间轨 的拖拽负载协议 */
export const DRAG_MIME = "application/x-wb-item";
const KIND_MIME = "application/x-wb-kind-";
const DURATION_MIME = "application/x-wb-duration-";

export type DragPayload = {
  cardId: string;
  props?: Record<string, unknown>;
  label?: string;
  duration?: number;
  audioRole?: ClipData["audioRole"];
};

/** 内存态回退：部分浏览器（如 macOS Safari/WebKit）在 dragover 期间会隐藏自定义 MIME，
 *  导致 dataTransfer.types 读不到 kind/duration 从而全轨标红。 */
let activeDrag: { kind: ReturnType<typeof clipTrackKind>; duration: number; payload: DragPayload } | null = null;

export const hasWorkbenchDrag = (transfer: DataTransfer): boolean =>
  Boolean(activeDrag) || transfer.types.includes(DRAG_MIME);

export const dragTrackKind = (transfer: DataTransfer) =>
  TRACK_KINDS.find((kind) => transfer.types.includes(KIND_MIME + kind)) ?? activeDrag?.kind;

export const dragClipDuration = (transfer: DataTransfer): number => {
  const type = transfer.types.find((type) => type.startsWith(DURATION_MIME));
  if (type) return Number(type.slice(DURATION_MIME.length));
  return activeDrag?.duration ?? 0;
};

export const clearDragPayload = () => {
  activeDrag = null;
};

export const setDragPayload = (e: React.DragEvent, payload: DragPayload) => {
  const kind = clipTrackKind({ ...payload, props: payload.props ?? {} });
  if (kind) e.dataTransfer.setData(KIND_MIME + kind, kind);
  const card = CARDS[payload.cardId];
  let duration = 0;
  if (card) {
    duration = clipDefaultsFor(card, useStore.getState().project.fps, payload.duration).duration;
    e.dataTransfer.setData(DURATION_MIME + duration, String(duration));
  }
  activeDrag = { kind, duration, payload };
  e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
  // Safari / macOS WebKit requires a standard MIME type such as text/plain to initiate HTML5 drag
  const textLabel = payload.label || card?.name || payload.cardId;
  e.dataTransfer.setData("text/plain", textLabel);
  e.dataTransfer.effectAllowed = "copy";
  // Render a lightweight single-card pill as the drag image so Chromium/WebKit never snapshots the whole sidebar panel
  if (typeof document !== "undefined" && e.dataTransfer.setDragImage) {
    const ghost = document.createElement("div");
    ghost.textContent = textLabel;
    Object.assign(ghost.style, {
      position: "fixed",
      top: "-9999px",
      left: "-9999px",
      padding: "6px 12px",
      borderRadius: "8px",
      background: "#1c1c22",
      color: "#f5f5f7",
      border: "1px solid rgba(255,255,255,0.22)",
      fontSize: "12px",
      fontWeight: "600",
      whiteSpace: "nowrap",
      pointerEvents: "none",
      boxShadow: "0 6px 20px rgba(0,0,0,0.45)",
      zIndex: "99999",
    });
    document.body.appendChild(ghost);
    e.dataTransfer.setDragImage(ghost, 16, 16);
    requestAnimationFrame(() => ghost.remove());
  }
};

export const readDragPayload = (e: React.DragEvent): DragPayload | null => {
  const raw = e.dataTransfer.getData(DRAG_MIME);
  const fallback = activeDrag?.payload ?? null;
  activeDrag = null;
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as DragPayload;
  } catch {
    return fallback;
  }
};
