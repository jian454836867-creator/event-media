import React, { useEffect, useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import { PreviewComposition, TimeRemap } from "./Composition";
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
  const archetypeTheme = useStore(s => s.project.archetypeTheme);
  const itemPlayerRef = useRef<PlayerRef>(null);
  const t = useT();
  const isCardVisual = item.kind === "card" && CARDS[item.cardId]?.kind !== "audio";

  // 同步素材库预览 Player 播放态至全局标志，避免 ShotFrame 播放期逐帧测量回流与红框闪现
  useEffect(() => {
    if (!isCardVisual) return;
    const win = window as Window & { __WB_PREVIEW_PLAYING__?: boolean };
    win.__WB_PREVIEW_PLAYING__ = true;
    const p = itemPlayerRef.current;
    const onPlay = () => { win.__WB_PREVIEW_PLAYING__ = true; };
    const onPause = () => { win.__WB_PREVIEW_PLAYING__ = false; };
    p?.addEventListener("play", onPlay);
    p?.addEventListener("pause", onPause);
    return () => {
      p?.removeEventListener("play", onPlay);
      p?.removeEventListener("pause", onPause);
      win.__WB_PREVIEW_PLAYING__ = useStore.getState().playing;
    };
  }, [isCardVisual, item.kind === "card" ? item.cardId : "", themeId, archetypeTheme]);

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
      const cardProps = themedProps(MANIFEST, card, themeId, {}, themeColors, archetypeTheme);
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
          ref={itemPlayerRef}
          key={`${card.id}:${themeId ?? "default"}:${archetypeTheme ?? "light-ui"}`}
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

type PreviewQuality = "smooth" | "fast" | "full";
const PREVIEW_QUALITY_KEY = "wb-preview-quality";

/** 走带控制：唯一订阅 playhead 的预览端组件——播放中每帧只重渲染它，
 *  不能让 frameupdate 波及包含 <Player> 的父组件。 */
const Transport: React.FC<{
  duration: number;
  contentEnd: number;
  fps: number;
  loop: boolean;
  setLoop: (b: boolean) => void;
  quality: PreviewQuality;
  setQuality: (q: PreviewQuality) => void;
  sizeLabel: string;
  muted: boolean;
  setMuted: (b: boolean) => void;
}> = ({ duration, contentEnd, fps, loop, setLoop, quality, setQuality, sizeLabel, muted, setMuted }) => {
  const playhead = useStore((s) => s.playhead);
  const playing = useStore((s) => s.playing);
  const setPlayhead = useStore((s) => s.setPlayhead);
  const setPlaying = useStore((s) => s.setPlaying);

  useEffect(() => {
    const p = playerRef.current;
    if (!p) return;
    const win = window as Window & { __WB_PREVIEW_PLAYING__?: boolean };
    const lastPlayableFrame = contentEnd > 0 ? contentEnd - 1 : Math.max(0, duration - 1);
    const onFrame = (e: { detail: { frame: number } }) => {
      const frame = e.detail.frame;
      if (!loop && contentEnd > 0 && p.isPlaying() && frame >= lastPlayableFrame) {
        win.__WB_PREVIEW_PLAYING__ = false;
        p.pause();
        if (frame !== lastPlayableFrame) p.seekTo(lastPlayableFrame);
        setPlayhead(lastPlayableFrame);
        setPlaying(false);
        return;
      }
      setPlayhead(frame);
    };
    const onPlay = () => {
      win.__WB_PREVIEW_PLAYING__ = true;
      if (!loop && contentEnd > 0 && p.getCurrentFrame() >= lastPlayableFrame) {
        p.seekTo(0);
        setPlayhead(0);
      }
      setPlaying(true);
    };
    const onPause = () => {
      win.__WB_PREVIEW_PLAYING__ = false;
      setPlaying(false);
    };
    const onEnded = () => {
      win.__WB_PREVIEW_PLAYING__ = false;
      setPlaying(false);
    };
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

  // 静音只切换合成内 MediaVolumeContext（见 PreviewComposition），严禁调用 Player.mute()
  const toggleMute = () => setMuted(!muted);

  return (
    <div className="transport">
      <button className="btn" title={t("prev.toStart")} onClick={() => seekTo(0)}>
        ⏮
      </button>
      <button className="btn btn-play" title={t("prev.playPause")} onClick={togglePlay}>
        {playing ? "⏸" : "▶"}
      </button>
      <button
        className="btn"
        title={muted ? "取消静音" : "静音"}
        aria-pressed={muted}
        onClick={toggleMute}
      >
        {muted ? "🔇" : "🔊"}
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
          value={quality}
          aria-label="预览画质"
          title="仅降低实时预览画质以保证画面与旁白丝滑，不影响最终 1080P/4K 导出质量"
          onChange={(e) => setQuality(e.target.value as PreviewQuality)}
        >
          <option value="smooth">预览: 流畅</option>
          <option value="fast">预览: 极速</option>
          <option value="full">预览: 原画</option>
        </select>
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
  const lockedFilmId = useStore((s) => s.lockedFilmId);
  const previewItem = useStore((s) => s.previewItem);
  const setPreview = useStore((s) => s.setPreview);
  const [loop, setLoop] = useState(false);
  const [muted, setMuted] = useState(false);
  const [quality, setQualityState] = useState<PreviewQuality>(() => {
    try {
      const saved = localStorage.getItem(PREVIEW_QUALITY_KEY);
      if (saved === "smooth" || saved === "fast" || saved === "full") return saved;
    } catch { /* ignore */ }
    return "smooth";
  });
  const setQuality = (q: PreviewQuality) => {
    setQualityState(q);
    try { localStorage.setItem(PREVIEW_QUALITY_KEY, q); } catch { /* ignore */ }
  };

  // 实时同步预览画质与播放态至全局标志（不订阅 playing 以避免播放启停触发 PreviewPanel / <Player> 重渲染）
  useEffect(() => {
    const win = window as Window & {
      __WB_PREVIEW_QUALITY__?: PreviewQuality;
      __WB_PREVIEW_PLAYING__?: boolean;
    };
    win.__WB_PREVIEW_QUALITY__ = quality;
  }, [quality]);

  useEffect(() => {
    const win = window as Window & { __WB_PREVIEW_PLAYING__?: boolean };
    if (!previewItem) {
      win.__WB_PREVIEW_PLAYING__ = useStore.getState().playing;
    }
    return useStore.subscribe((state, prev) => {
      if (state.playing !== prev.playing && !state.previewItem) {
        win.__WB_PREVIEW_PLAYING__ = state.playing;
      }
    });
  }, [previewItem]);

  // 首帧挂载前先写入当前画质，避免首个渲染周期漏走代理
  if (typeof window !== "undefined") {
    const win = window as Window & {
      __WB_PREVIEW_QUALITY__?: PreviewQuality;
      __WB_PREVIEW_PLAYING__?: boolean;
    };
    win.__WB_PREVIEW_QUALITY__ = quality;
    if (!previewItem) win.__WB_PREVIEW_PLAYING__ = useStore.getState().playing;
  }

  const contentEnd = projectEndFrame(project);
  const duration = projectDuration(project);
  const inputProps = useMemo(() => ({ project, muted }), [project, muted]);

  useEffect(() => {
    if (previewItem) playerRef.current?.pause();
  }, [previewItem]);

  if (!lockedFilmId && !previewItem && project.tracks.length === 0) {
    return (
      <div className="preview-panel">
        <div
          className="preview-stage"
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            color: "var(--dim, #8b95ad)",
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 600, color: "#cbd5e1" }}>等待选题加载</div>
          <div style={{ fontSize: 12 }}>请在左侧「成片库」选择选题并点击「导入正片」</div>
        </div>
      </div>
    );
  }

  // 移除外层缩小再 CSS 放大的假代理模糊壳：保持 100% 锐利矢量文字 + 底层代理流与 GPU 合成减负
  const stageClass = `preview-stage preview-q-${quality}`;
  const playerBoxStyle: React.CSSProperties = { width: "100%", height: "100%" };

  return (
    <div className="preview-panel">
      {previewItem && <ItemPreview item={previewItem} onClose={() => setPreview(null)} />}
      <div className={stageClass} style={previewItem ? { display: "none" } : undefined}>
        <Player
          ref={playerRef}
          component={PreviewComposition}
          inputProps={inputProps}
          durationInFrames={duration}
          compositionWidth={project.width}
          compositionHeight={project.height}
          fps={project.fps}
          loop={loop}
          controls={false}
          clickToPlay
          spaceKeyToPlayOrPause={false}
          initialVolume={1}
          numberOfSharedAudioTags={12}
          style={playerBoxStyle}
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
          quality={quality}
          setQuality={setQuality}
          sizeLabel={`${project.width}×${project.height}`}
          muted={muted}
          setMuted={setMuted}
        />
      )}
    </div>
  );
};
