import type { ProjectData } from "./types";
import { uid } from "./types";
import { t } from "./i18n";

/** 初始演示工程（未接入成片时）：纸底 + 两张 demo 镜头卡顺排 + 字卡 + 解说条。
 *  同时是 Remotion Studio「Main」合成的 defaultProps 来源——保持纯函数，别引 store。 */
export const demoProject = (): ProjectData => {
  const clip = (
    cardId: string,
    start: number,
    duration: number,
    props: Record<string, unknown> = {},
    speed = 0.5,
    label?: string,
  ) => ({
    id: uid("clip"), cardId, start, duration, inOffset: 0, speed, opacity: 1, scale: 1, x: 0, y: 0, props, label,
  });
  return {
    name: t("demo.name"),
    fps: 60,
    width: 1920,
    height: 1080,
    background: "#f2eee6",
    tracks: [
      {
        id: uid("track"),
        name: t("track.captions"),
        kind: "caption",
        clips: [clip("inkpress-caption", 140, 120, { text: "HIT COUNTER · COMBO" })],
      },
      {
        id: uid("track"),
        name: t("track.shots"),
        kind: "shot",
        clips: [
          clip("inkpress-title-card", 0, 110, { text: "Every shot, *tuned* in one place." }),
          clip("arch-tally-number", 110, 352, {}, 1),
          clip("arch-drop-curve", 462, 252, {}, 1),
          clip("inkpress-title-card", 714, 110, { text: "Drag a card. *Tweak* it. Export." }),
        ],
      },
      {
        id: uid("track"),
        name: t("track.background"),
        kind: "background",
        clips: [clip("bg-paper", 0, 824, {}, 1)],
      },
    ],
  };
};
