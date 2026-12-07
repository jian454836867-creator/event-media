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

export const dragTrackKind = (transfer: DataTransfer) =>
  TRACK_KINDS.find((kind) => transfer.types.includes(KIND_MIME + kind));

export const dragClipDuration = (transfer: DataTransfer): number => {
  const type = transfer.types.find((type) => type.startsWith(DURATION_MIME));
  return type ? Number(type.slice(DURATION_MIME.length)) : 0;
};

export type DragPayload = {
  cardId: string;
  props?: Record<string, unknown>;
  label?: string;
  duration?: number;
  audioRole?: ClipData["audioRole"];
};

export const setDragPayload = (e: React.DragEvent, payload: DragPayload) => {
  const kind = clipTrackKind({ ...payload, props: payload.props ?? {} });
  if (kind) e.dataTransfer.setData(KIND_MIME + kind, kind);
  const card = CARDS[payload.cardId];
  if (card) {
    const { duration } = clipDefaultsFor(card, useStore.getState().project.fps, payload.duration);
    e.dataTransfer.setData(DURATION_MIME + duration, String(duration));
  }
  e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
  // Safari / macOS WebKit requires a standard MIME type such as text/plain to initiate HTML5 drag
  e.dataTransfer.setData("text/plain", payload.label || payload.cardId);
  e.dataTransfer.effectAllowed = "copy";
};

export const readDragPayload = (e: React.DragEvent): DragPayload | null => {
  const raw = e.dataTransfer.getData(DRAG_MIME);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as DragPayload;
  } catch {
    return null;
  }
};
