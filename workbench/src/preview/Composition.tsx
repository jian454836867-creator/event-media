import React from "react";
import { buildDuckingGain } from "./ducking";
import { AbsoluteFill, Freeze, Sequence, useCurrentFrame } from "remotion";
import type { ProjectData } from "../types";
import { CARDS } from "../cards/registry";
import { MANIFEST } from '../cards/projectCards';
import { themedProps, themedBackground } from '../theme';

const CARD_DURATION_CTX_KEY = Symbol.for("shotcraft.cardDurationContext");
const gCtx = globalThis as Record<symbol, React.Context<number | null> | undefined>;
const CardDurationContext: React.Context<number | null> =
  gCtx[CARD_DURATION_CTX_KEY] ?? (gCtx[CARD_DURATION_CTX_KEY] = React.createContext<number | null>(null));

/** 时间重映射：clip 本地帧 → 卡片源帧（inOffset + f × speed）。
 *  同时注入原始卡片基准时长 Context，使依赖 useT() 的动效在分割/裁入/60fps 下分母保持稳定。 */
export const TimeRemap: React.FC<{
  inOffset: number;
  speed: number;
  baseDuration: number;
  children: React.ReactNode;
}> = ({ inOffset, speed, baseDuration, children }) => {
  const frame = useCurrentFrame();
  const wrapped = <CardDurationContext.Provider value={baseDuration}>{children}</CardDurationContext.Provider>;
  if (speed === 1 && inOffset === 0) return wrapped;
  return <Freeze frame={Math.max(0, inOffset + frame * speed)}>{wrapped}</Freeze>;
};

export const MainComposition: React.FC<{ project: ProjectData }> = ({ project }) => {
  // UI 中 tracks[0] 是最上层轨 → 最后渲染（覆盖在上）
  const ordered = [...project.tracks].reverse();
  return (
    <AbsoluteFill
      style={{
        background: themedBackground(project, MANIFEST) ?? "#0e0e10",
        color: "#000000",
        fontSize: 16,
        lineHeight: "normal",
        boxSizing: "content-box",
      }}
    >
      {ordered.map(
        (track) =>
          !track.hidden &&
          track.clips.map((clip) => {
            const card = CARDS[clip.cardId];
            if (!card) return null;
            const Comp = card.component;
            const duration = Math.max(1, Math.round(clip.duration));
            const props: Record<string, unknown> = themedProps(MANIFEST, card, project.themeId, clip.props, project.themeColors);
            // 成片组件按 `duration`/`dur` 算出场淡出：注入 clip 的源时长，拉长/裁短后淡出跟着挪
            if (card.durationProp)
              props[card.durationProp] = Math.max(1, Math.round(Math.max(0, clip.inOffset + duration * clip.speed)));
            // 音频卡：裁入/变速交给卡内 <Audio trimBefore playbackRate>，
            // 不能包 Freeze（会掐死原生播放），也无需图层包裹
            if (card.kind === "audio") {
              if (clip.audioRole === "bgm") {
                const volume = typeof props.volume === "number" ? props.volume : 1;
                const duckFloor = typeof props.duckFloor === "number" ? props.duckFloor : 0.45;
                const duckGain = buildDuckingGain(project, duckFloor);
                props.volume = (frame: number) => volume * duckGain(clip.start + frame);
                props.loop = true;
              }
              return (
                <Sequence
                  key={clip.id}
                  from={clip.start}
                  durationInFrames={duration}
                  premountFor={Math.min(Math.max(0, clip.start), Math.round(project.fps * 1.5))}
                >
                  <Comp {...props} inOffset={clip.inOffset} speed={clip.speed} />
                </Sequence>
              );
            }
            return (
              <Sequence
                key={clip.id}
                from={clip.start}
                durationInFrames={duration}
                premountFor={Math.min(Math.max(0, clip.start), Math.round(project.fps * 1.0))}
              >
                <AbsoluteFill
                  style={{
                    opacity: clip.opacity,
                    transform: `translate(${clip.x}px, ${clip.y}px) scale(${clip.scale})`,
                  }}
                >
                  {card.kind === "video" ? (
                    // 视频卡：同音频卡走原生播放通道，保留图层包裹
                    <Comp {...props} inOffset={clip.inOffset} speed={clip.speed} clipDuration={duration} />
                  ) : (
                    <TimeRemap inOffset={clip.inOffset} speed={clip.speed} baseDuration={clip.sourceDuration ?? card.durationInFrames}>
                      <Comp {...props} />
                    </TimeRemap>
                  )}
                </AbsoluteFill>
              </Sequence>
            );
          }),
      )}
    </AbsoluteFill>
  );
};
