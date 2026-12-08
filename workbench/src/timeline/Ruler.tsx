import React, { useRef } from "react";
import { seekTo } from "../playerRef";
import { useStore } from "../store";

/** 时间标尺：刻度 + 点击/拖拽 scrub */
export const Ruler: React.FC<{ durationFrames: number; contentW: number }> = ({
  durationFrames,
  contentW,
}) => {
  const ppf = useStore((s) => s.pxPerFrame);
  const setPlayhead = useStore((s) => s.setPlayhead);
  const fps = useStore((s) => s.project.fps);
  const ref = useRef<HTMLDivElement>(null);

  // 主刻度间隔（秒）：保证标签间距 ≥ 64px
  const pxPerSec = ppf * fps;
  const steps = [0.5, 1, 2, 5, 10, 30, 60, 120, 300];
  const stepSec = steps.find((s) => s * pxPerSec >= 64) ?? 300;

  const totalSec = durationFrames / fps;
  const ticks: { sec: number; major: boolean }[] = [];
  for (let s = 0; s <= totalSec + stepSec; s += stepSec / 2) {
    ticks.push({ sec: s, major: Math.round((s / stepSec) * 2) % 2 === 0 });
  }

  const scrub = (clientX: number) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const maxFrame = Math.max(0, durationFrames - 1);
    const frame = Math.min(maxFrame, Math.max(0, Math.round((clientX - rect.left) / ppf)));
    seekTo(frame);
    setPlayhead(frame);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    scrub(e.clientX);
    const onMove = (ev: PointerEvent) => scrub(ev.clientX);
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", cleanup);
      window.removeEventListener("pointercancel", cleanup);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", cleanup, { once: true });
    window.addEventListener("pointercancel", cleanup, { once: true });
  };

  const fmt = (sec: number) => {
    if (stepSec < 1) return `${sec.toFixed(1)}s`;
    const total = Math.round(sec);
    if (total >= 60) {
      const m = Math.floor(total / 60);
      const s = total % 60;
      return `${m}:${String(s).padStart(2, "0")}`;
    }
    return `${total}s`;
  };

  return (
    <div className="ruler" ref={ref} style={{ width: contentW }} onPointerDown={onPointerDown}>
      {ticks.map(({ sec, major }, i) => (
        <div
          key={i}
          className={major ? "tick major" : "tick"}
          style={{ left: sec * pxPerSec }}
        >
          {major && <span className="tick-label">{fmt(sec)}</span>}
        </div>
      ))}
    </div>
  );
};
