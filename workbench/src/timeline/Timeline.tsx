import React, { useEffect, useRef, useState } from "react";
import { projectDuration, useStore } from "../store";
import { Ruler } from "./Ruler";
import { ClipView } from "./ClipView";
import { dragClipDuration, dragTrackKind, hasWorkbenchDrag, readDragPayload } from "../dnd";
import { useT, useTx } from "../i18n";
import { CARDS } from "../cards/registry";
import { clipDefaultsFor } from "../cards/types";
import { snapToLane, trackForTiming, TRACK_KINDS, TRACK_LABELS } from "../track-policy";

const HEADER_W = 140;

/** 播放头竖线：纯 GPU translate3d 位移，避免每帧修改 left 触发回流 */
const PlayheadLine: React.FC = () => {
  const playhead = useStore((s) => s.playhead);
  const ppf = useStore((s) => s.pxPerFrame);
  return (
    <div
      className="playhead"
      style={{
        left: 0,
        transform: `translate3d(${HEADER_W + playhead * ppf}px, 0, 0)`,
        willChange: "transform",
      }}
    >
      <div className="playhead-cap" />
    </div>
  );
};

export const Timeline: React.FC = () => {
  const t = useT();
  const tx = useTx();
  const project = useStore((s) => s.project);
  const ppf = useStore((s) => s.pxPerFrame);
  const selectedClipId = useStore((s) => s.selectedClipId);
  const setZoom = useStore((s) => s.setZoom);
  const select = useStore((s) => s.select);
  const addTrack = useStore((s) => s.addTrack);
  const removeTrack = useStore((s) => s.removeTrack);
  const toggleTrackHidden = useStore((s) => s.toggleTrackHidden);
  const moveTrack = useStore((s) => s.moveTrack);
  const splitClip = useStore((s) => s.splitClip);
  const duplicateClip = useStore((s) => s.duplicateClip);
  const removeClip = useStore((s) => s.removeClip);
  const addClip = useStore((s) => s.addClip);

  const [dropLane, setDropLane] = useState<{ id: string; allowed: boolean } | null>(null);
  const [scrollerW, setScrollerW] = useState(1200);
  const scrollerWRef = useRef(1200);
  const duration = projectDuration(project);
  const laneRefs = useRef(new Map<string, HTMLDivElement>());
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const sync = () => {
      const w = el.clientWidth || 1200;
      scrollerWRef.current = w;
      setScrollerW(w);
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // FCP 式边缘翻页跟随：播放期复用 ResizeObserver 缓存宽度，仅播放头越过视口右侧 88% 或左侧 0% 时一次性翻页，消除每帧 Layout Thrashing
  useEffect(() => {
    return useStore.subscribe((state, prev) => {
      if (!state.playing || state.playhead === prev.playhead) return;
      const scroller = scrollerRef.current;
      if (!scroller) return;
      const viewW = Math.max(100, scrollerWRef.current - HEADER_W);
      const x = state.playhead * state.pxPerFrame;
      const curScroll = scroller.scrollLeft;
      const relX = x - curScroll;
      if (relX > viewW * 0.88 || relX < 0) {
        scroller.scrollLeft = Math.max(0, x - viewW * 0.15);
      }
    });
  }, []);

  const MAX_PPF = 8;
  const fitPpf = Math.max(0.01, Math.min(0.3, (scrollerW - HEADER_W - 32) / Math.max(1, duration)));
  const contentW = Math.ceil(duration * ppf) + (ppf <= fitPpf * 1.02 ? 24 : 240);
  const ppfToSlider = (v: number) => {
    const clamped = Math.max(fitPpf, Math.min(MAX_PPF, v));
    const ratio = Math.log(clamped / fitPpf) / Math.log(MAX_PPF / fitPpf);
    return Math.round(Math.max(0, Math.min(100, ratio * 100)) * 2) / 2;
  };
  const sliderToPpf = (pct: number) => {
    if (pct <= 0) return fitPpf;
    return fitPpf * Math.pow(MAX_PPF / fitPpf, pct / 100);
  };
  const laneOffset = (source: string, target: string) =>
    (laneRefs.current.get(target)?.offsetTop ?? 0) - (laneRefs.current.get(source)?.offsetTop ?? 0);

  const trackIdAt = (clientY: number): string | null => {
    for (const [id, el] of laneRefs.current) {
      const r = el.getBoundingClientRect();
      if (clientY >= r.top && clientY <= r.bottom) return id;
    }
    return null;
  };

  const fit = () => {
    setZoom(fitPpf);
    if (scrollerRef.current) scrollerRef.current.scrollLeft = 0;
  };

  const showDropLane = (id: string, allowed: boolean) => {
    setDropLane((prev) => prev?.id === id && prev.allowed === allowed ? prev : { id, allowed });
  };

  // —— 轨道拖拽排序：按住轨道头上下拖，蓝线标出插入位，松手落位（一步撤销）——
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  /** 拖动中：被拖轨道 id + 目标插入位（原数组下标，0..tracks.length） */
  const [trackDrag, setTrackDrag] = useState<{ id: string; to: number } | null>(null);

  const onTrackHeadDown = (trackId: string) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return; // 👁 / ✕ 照常点击
    e.preventDefault();
    const startY = e.clientY;
    const from = useStore.getState().project.tracks.findIndex((t) => t.id === trackId);
    if (from < 0) return;
    let to = from;
    let dragging = false;
    const onMove = (ev: PointerEvent) => {
      if (!dragging) {
        if (Math.abs(ev.clientY - startY) < 4) return; // 抖动阈值：点一下不算拖
        dragging = true;
        setTrackDrag({ id: trackId, to });
      }
      // 插入位 = 中线在指针上方的轨道数
      let idx = 0;
      for (const t of useStore.getState().project.tracks) {
        const el = rowRefs.current.get(t.id);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (ev.clientY > r.top + r.height / 2) idx++;
      }
      // 指针贴近时间轨上下边时自动滚动，轨道多时能拖到看不见的位置
      const sc = scrollerRef.current;
      if (sc) {
        const r = sc.getBoundingClientRect();
        if (ev.clientY < r.top + 40) sc.scrollTop -= 10;
        else if (ev.clientY > r.bottom - 30) sc.scrollTop += 10;
      }
      if (idx !== to) {
        to = idx;
        setTrackDrag({ id: trackId, to: idx });
      }
    };
    const cleanup = (apply: boolean) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      setTrackDrag(null);
      if (apply && dragging) moveTrack(trackId, to); // 原位落下时 store 内部忽略
    };
    const onUp = () => cleanup(true);
    const onCancel = () => cleanup(false);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp, { once: true });
    window.addEventListener("pointercancel", onCancel, { once: true });
  };

  /** 插入线在 tl-content 内的 top；落回原位时不画 */
  const dropLineTop = (): number | null => {
    if (!trackDrag) return null;
    const tracks = project.tracks;
    const from = tracks.findIndex((t) => t.id === trackDrag.id);
    if (trackDrag.to === from || trackDrag.to === from + 1) return null;
    if (trackDrag.to < tracks.length) {
      const el = rowRefs.current.get(tracks[trackDrag.to].id);
      return el ? el.offsetTop : null;
    }
    const last = tracks.length ? rowRefs.current.get(tracks[tracks.length - 1].id) : null;
    return last ? last.offsetTop + last.offsetHeight : null;
  };
  const dropTop = dropLineTop();

  return (
    <div className={`timeline${trackDrag ? " track-dragging" : ""}`}>
      <div className="tl-toolbar">
        <button
          className="btn"
          disabled={!selectedClipId}
          title={t("tl.split.title")}
          onClick={() =>
            selectedClipId && splitClip(selectedClipId, useStore.getState().playhead)
          }
        >
          {t("tl.split")}
        </button>
        <button
          className="btn"
          disabled={!selectedClipId}
          title={t("tl.dup.title")}
          onClick={() => selectedClipId && duplicateClip(selectedClipId)}
        >
          {t("tl.dup")}
        </button>
        <button
          className="btn"
          disabled={!selectedClipId}
          title={t("tl.del.title")}
          onClick={() => selectedClipId && removeClip(selectedClipId)}
        >
          {t("tl.del")}
        </button>
        <span className="tl-sep" />
        <select className="btn" value="" onChange={(e) => {
          const kind = TRACK_KINDS.find((item) => item === e.target.value);
          if (kind) addTrack(kind);
        }} title={t("tl.addTrack.title")} aria-label={t("tl.addTrack.title")}>
          <option value="" disabled>{t("tl.addTrack")}</option>
          {TRACK_KINDS.map((kind) => <option key={kind} value={kind}>{t(TRACK_LABELS[kind])}</option>)}
        </select>
        <span style={{ marginLeft: "auto" }} />
        <button className="btn" onClick={fit} title={t("tl.fit.title")}>
          {t("tl.fit")}
        </button>
        <span className="dim">{t("tl.zoom")}</span>
        <input
          type="range"
          min={0}
          max={100}
          step={0.5}
          value={ppfToSlider(ppf)}
          onChange={(e) => {
            const pct = Number(e.target.value);
            const nextPpf = sliderToPpf(pct);
            const scroller = scrollerRef.current;
            const playhead = useStore.getState().playhead;
            const oldPpf = ppf;
            setZoom(nextPpf);
            if (!scroller) return;
            if (pct <= 0) {
              scroller.scrollLeft = 0;
              return;
            }
            const viewW = Math.max(100, scroller.clientWidth - HEADER_W);
            const oldRelX = playhead * oldPpf - scroller.scrollLeft;
            const minX = viewW * 0.15;
            const maxX = viewW * 0.85;
            const targetRelX =
              oldRelX >= minX && oldRelX <= maxX ? oldRelX : viewW * 0.5;
            const nextScrollLeft = Math.max(0, playhead * nextPpf - targetRelX);
            requestAnimationFrame(() => {
              if (scrollerRef.current) scrollerRef.current.scrollLeft = nextScrollLeft;
            });
          }}
          title="拉到最左显示全片所有素材，往右逐帧放大（播放头自动保持在中间 70% 视野内）"
          style={{ width: 120 }}
        />
      </div>

      <div className="tl-scroller" ref={scrollerRef}>
        <div className="tl-content" style={{ width: contentW + HEADER_W }}>
          <div className="tl-ruler-row">
            <div className="tl-corner" style={{ width: HEADER_W }} />
            <Ruler durationFrames={duration} contentW={contentW} />
          </div>

          {project.tracks.map((track) => (
            <div
              className={`tl-row${trackDrag?.id === track.id ? " dragging" : ""}`}
              key={track.id}
              ref={(el) => {
                if (el) rowRefs.current.set(track.id, el);
                else rowRefs.current.delete(track.id);
              }}
            >
              <div
                className="tl-track-head"
                style={{ width: HEADER_W }}
                title={t("tl.reorder.title")}
                onPointerDown={onTrackHeadDown(track.id)}
              >
                <span className="track-grip" aria-hidden>
                  ⋮⋮
                </span>
                <span className="track-name" title={tx(track.name)}>
                  {tx(track.name)}
                </span>
                <span className="track-actions">
                  <button
                    className="mini"
                    title={track.hidden ? t("tl.showTrack") : t("tl.hideTrack")}
                    onClick={() => toggleTrackHidden(track.id)}
                  >
                    {track.hidden ? "🚫" : "👁"}
                  </button>
                  <button
                    className="mini"
                    title={t("tl.deleteTrack")}
                    onClick={() => {
                      if (
                        track.clips.length === 0 ||
                        window.confirm(t("tl.deleteTrack.confirm", { name: tx(track.name), n: track.clips.length }))
                      )
                        removeTrack(track.id);
                    }}
                  >
                    ✕
                  </button>
                </span>
              </div>
              <div
                className={`tl-lane${track.hidden ? " hidden-track" : ""}${dropLane?.id === track.id ? (dropLane.allowed ? " drop-ready" : " drop-blocked") : ""}`}
                data-track-kind={track.kind}
                ref={(el) => {
                  if (el) laneRefs.current.set(track.id, el);
                  else laneRefs.current.delete(track.id);
                }}
                style={{ width: contentW }}
                onPointerDown={() => select(null)}
                onDragOver={(e) => {
                  if (hasWorkbenchDrag(e.dataTransfer)) {
                    e.preventDefault();
                    const kind = dragTrackKind(e.dataTransfer);
                    const duration = dragClipDuration(e.dataTransfer);
                    const start = snapToLane(track, {
                      start: Math.max(0, Math.round((e.clientX - e.currentTarget.getBoundingClientRect().left) / ppf)),
                      duration,
                    }, 6 / ppf);
                    const direct = kind && kind === track.kind && duration > 0
                      ? trackForTiming(project.tracks, track, { start, duration }) : null;
                    // 镜头/字幕轨排满时允许自动追加到该轨末尾，避免整条匹配轨道标红放不进去
                    const canAppendTail = !direct && Boolean(kind && kind === track.kind && duration > 0);
                    const placement = direct ?? (canAppendTail ? track : null);
                    const allowed = Boolean(placement);
                    e.dataTransfer.dropEffect = allowed ? "copy" : "none";
                    showDropLane(placement && placement !== "new-sfx" ? placement.id : track.id, allowed);
                  }
                }}
                onDragLeave={(e) => {
                  if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
                  setDropLane(null);
                }}
                onDrop={(e) => {
                  setDropLane(null);
                  const payload = readDragPayload(e);
                  if (!payload) return;
                  e.preventDefault();
                  const card = CARDS[payload.cardId];
                  if (!card) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const { duration } = clipDefaultsFor(card, project.fps, payload.duration);
                  let frame = snapToLane(track, {
                    start: Math.max(0, Math.round((e.clientX - rect.left) / ppf)), duration,
                  }, 6 / ppf);
                  if (!trackForTiming(project.tracks, track, { start: frame, duration })) {
                    frame = track.clips.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
                  }
                  addClip(payload.cardId, track.id, frame, {
                    props: payload.props,
                    label: payload.label,
                    duration: payload.duration,
                    audioRole: payload.audioRole,
                  });
                }}
              >
                {track.clips.map((clip) => (
                  <ClipView key={clip.id} clip={clip} track={track} trackIdAt={trackIdAt}
                    laneOffset={laneOffset} onPlacement={(id, allowed) => id ? showDropLane(id, allowed) : setDropLane(null)} />
                ))}
              </div>
            </div>
          ))}

          {dropTop !== null && <div className="track-drop-line" style={{ top: dropTop - 1 }} />}
          <PlayheadLine />
        </div>
      </div>
    </div>
  );
};
