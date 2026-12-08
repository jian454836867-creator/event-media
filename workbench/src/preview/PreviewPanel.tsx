import React, { useEffect, useMemo, useState } from "react";
import { prefetch, staticFile } from "remotion";
import { Player } from "@remotion/player";
import { MainComposition, TimeRemap } from "./Composition";
import { playerRef, seekTo, togglePlay } from "../playerRef";
import { projectDuration, useStore } from "../store";
import { projectEndFrame } from "../types";
import type { PreviewItem } from "../store";
import { fmtFrames } from "../time";
import { CARDS } from "../cards/registry";
import { cardFps, cardSize } from "../cards/types";
import { MANIFEST } from '../cards/projectCards';
import { themedProps } from '../theme';
import { cardName, t, useLocale, useT } from "../i18n";

/** 素材库点击预览：占据画面区，循环播放；主工程 Player 保持挂载（display:none） */
const ItemPreview: React.FC<{ item: NonNullable<PreviewItem>; onClose: () => void }> = ({
  item,
  onClose,
}) => {
  const themeId = useStore(s => s.project.themeId);
  const themeColors = useStore(s => s.project.themeColors);
  const t = useT();
  let body: React.ReactNode = null;
  let title = "";
  if (item.kind === "card") {
    const card = CARDS[item.cardId];
    title = card ? cardName(card) : item.cardId;
    if (card && card.kind !== "audio") {
      const { width, height } = cardSize(card);
      const srcFps = cardFps(card);
      const previewFps = Math.max(60, srcFps);
      const ratio = previewFps / srcFps;
      const cardProps = themedProps(MANIFEST, card, themeId, {}, themeColors);
      const Comp = card.component;
      const Wrapped: React.FC = () =>
        card.kind === "video" ? (
          <Comp {...cardProps} inOffset={0} speed={1} />
        ) : (
          <TimeRemap inOffset={0} speed={1 / ratio} baseDuration={card.durationInFrames}>
            <Comp {...cardProps} />
          </TimeRemap>
        );
      body = (
        <Player
          key={`${card.id}:${themeId ?? "default"}`}
          component={Wrapped}
          durationInFrames={Math.max(2, Math.round(card.durationInFrames * ratio))}
          compositionWidth={width}
          compositionHeight={height}
          fps={previewFps}
          autoPlay
          loop
          controls={false}
          clickToPlay
          numberOfSharedAudioTags={8}
          style={{ width: "100%", height: "100%" }}
          acknowledgeRemotionLicense
        />
      );
    } else {
      body = <div className="preview-audio">{t("prev.audioCard")}</div>;
    }
  } else {
    title = item.label;
    if (item.kind === "video")
      body = <video className="preview-media" src={`/${item.file}`} controls autoPlay loop />;
    else if (item.kind === "image")
      body = <img className="preview-media" src={`/${item.file}`} />;
    else
      body = (
        <div className="preview-audio">
          🔊 {item.label}
          <audio src={`/${item.file}`} controls autoPlay />
        </div>
      );
  }
  return (
    <>
      <div className="preview-stage">{body}</div>
      <div className="transport">
        <span className="preview-tag">{t("prev.tag")}</span>
        <b>{title}</b>
        <span className="dim">{t("prev.dragHint")}</span>
        <button className="btn" style={{ marginLeft: "auto" }} onClick={onClose}>
          {t("prev.back")}
        </button>
      </div>
    </>
  );
};

/** 走带控制：唯一订阅 playhead 的预览端组件——播放中每帧只重渲染它，
 *  不能让 frameupdate 波及包含 <Player> 的父组件。 */
const Transport: React.FC<{
  duration: number;
  contentEnd: number;
  fps: number;
  loop: boolean;
  setLoop: (b: boolean) => void;
  sizeLabel: string;
}> = ({ duration, contentEnd, fps, loop, setLoop, sizeLabel }) => {
  const playhead = useStore((s) => s.playhead);
  const playing = useStore((s) => s.playing);
  const setPlayhead = useStore((s) => s.setPlayhead);
  const setPlaying = useStore((s) => s.setPlaying);

  useEffect(() => {
    const p = playerRef.current;
    if (!p) return;
    const lastPlayableFrame = contentEnd > 0 ? contentEnd - 1 : Math.max(0, duration - 1);
    const onFrame = (e: { detail: { frame: number } }) => {
      const frame = e.detail.frame;
      if (!loop && contentEnd > 0 && p.isPlaying() && frame >= lastPlayableFrame) {
        p.pause();
        if (frame !== lastPlayableFrame) p.seekTo(lastPlayableFrame);
        setPlayhead(lastPlayableFrame);
        setPlaying(false);
        return;
      }
      setPlayhead(frame);
    };
    const onPlay = () => {
      if (!loop && contentEnd > 0 && p.getCurrentFrame() >= lastPlayableFrame) {
        p.seekTo(0);
        setPlayhead(0);
      }
      setPlaying(true);
    };
    const onPause = () => setPlaying(false);
    const onEnded = () => setPlaying(false);
    p.addEventListener("frameupdate", onFrame);
    p.addEventListener("play", onPlay);
    p.addEventListener("pause", onPause);
    p.addEventListener("ended", onEnded);
    return () => {
      p.removeEventListener("frameupdate", onFrame);
      p.removeEventListener("play", onPlay);
      p.removeEventListener("pause", onPause);
      p.removeEventListener("ended", onEnded);
    };
  }, [contentEnd, duration, loop, setPlayhead, setPlaying]);

  return (
    <div className="transport">
      <button className="btn" title={t("prev.toStart")} onClick={() => seekTo(0)}>
        ⏮
      </button>
      <button className="btn btn-play" title={t("prev.playPause")} onClick={togglePlay}>
        {playing ? "⏸" : "▶"}
      </button>
      <span className="timecode">
        {fmtFrames(playhead, fps)} <span className="dim">/ {fmtFrames(duration, fps)}</span>
      </span>
      <label className="loop-toggle">
        <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} />
        {t("prev.loop")}
      </label>
      <span className="dim" style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 8 }}>
        <span>{sizeLabel}</span>
        <select
          className="btn"
          style={{ padding: "2px 6px", fontSize: 12 }}
          value={fps === 60 ? 60 : 30}
          aria-label="FPS"
          title="切换时间轴与导出帧率（自动无损换算全部片段时序与变速）"
          onChange={(e) => useStore.getState().setFps(Number(e.target.value) as 30 | 60)}
        >
          <option value={30}>30fps</option>
          <option value={60}>60fps</option>
        </select>
      </span>
    </div>
  );
};

export const PreviewPanel: React.FC = () => {
  useLocale((s) => s.locale); // 语言切换时连带走带条一起重渲染
  const project = useStore((s) => s.project);
  const previewItem = useStore((s) => s.previewItem);
  const setPreview = useStore((s) => s.setPreview);
  const [loop, setLoop] = useState(false);

  const contentEnd = projectEndFrame(project);
  const duration = projectDuration(project);
  const inputProps = useMemo(() => ({ project }), [project]);

  const { audioFilesKey, sharedAudioTags } = useMemo(() => {
    const files = new Set<string>();
    const events: [number, number][] = [];
    const pad = Math.round(project.fps * 0.5);
    for (const track of project.tracks) {
      if (track.hidden) continue;
      for (const clip of track.clips) {
        if (clip.cardId !== "audio-clip") continue;
        events.push([Math.max(0, clip.start - pad), 1], [clip.start + clip.duration, -1]);
        const f = clip.props?.file;
        if (typeof f !== "string" || !f) continue;
        // 大体积长 BGM 从第 0 帧起直接走 HTTP 206 流式播放，不占首屏整文件 Blob 预取带宽与内存
        const lower = f.toLowerCase();
        const isBgm = clip.audioRole === "bgm" || lower.startsWith("bgmlib/") || lower.includes("bgm");
        if (!isBgm) files.add(f);
      }
    }
    events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let cur = 0;
    let peak = 0;
    for (const [, delta] of events) {
      cur += delta;
      if (cur > peak) peak = cur;
    }
    return {
      audioFilesKey: [...files].sort().join("\n"),
      sharedAudioTags: Math.min(32, Math.max(8, peak * 2 + 4)),
    };
  }, [project.tracks, project.fps]);

  // 首屏渲染稳定后再在空闲期低并发（2 路）预热旁白与短音效，既保障中后段零丢音，又不抢首屏带宽与磁盘 IO
  useEffect(() => {
    if (!audioFilesKey) return;
    let cancelled = false;
    const handles: ReturnType<typeof prefetch>[] = [];
    let idleId: number | undefined;
    const ric = (window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    }).requestIdleCallback;
    const cic = (window as Window & {
      cancelIdleCallback?: (id: number) => void;
    }).cancelIdleCallback;

    const startQueue = () => {
      if (cancelled) return;
      const queue = audioFilesKey.split("\n");
      let idx = 0;
      const worker = async () => {
        while (!cancelled && idx < queue.length) {
          const file = queue[idx++];
          const h = prefetch(staticFile(file), { method: "blob-url" });
          handles.push(h);
          try {
            await h.waitUntilDone();
          } catch {
            // 单个音频预热失败不阻断后续文件，播放时自动回退原生流式加载
          }
        }
      };
      void Promise.all([worker(), worker()]);
    };

    const timer = window.setTimeout(() => {
      if (ric) idleId = ric(startQueue, { timeout: 1500 });
      else startQueue();
    }, 1500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (idleId !== undefined && cic) cic(idleId);
      for (const h of handles) h.free();
    };
  }, [audioFilesKey]);

  useEffect(() => {
    if (previewItem) playerRef.current?.pause();
  }, [previewItem]);

  return (
    <div className="preview-panel">
      {previewItem && <ItemPreview item={previewItem} onClose={() => setPreview(null)} />}
      <div className="preview-stage" style={previewItem ? { display: "none" } : undefined}>
        <Player
          ref={playerRef}
          component={MainComposition}
          inputProps={inputProps}
          durationInFrames={duration}
          compositionWidth={project.width}
          compositionHeight={project.height}
          fps={project.fps}
          loop={loop}
          controls={false}
          clickToPlay
          numberOfSharedAudioTags={sharedAudioTags}
          style={{ width: "100%", height: "100%" }}
          acknowledgeRemotionLicense
        />
      </div>
      {!previewItem && (
        <Transport
          duration={duration}
          contentEnd={contentEnd}
          fps={project.fps}
          loop={loop}
          setLoop={setLoop}
          sizeLabel={`${project.width}×${project.height}`}
        />
      )}
    </div>
  );
};
