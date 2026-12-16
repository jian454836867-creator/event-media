import React from "react";
import { Audio, Composition, Sequence, staticFile } from "remotion";
import { CARD_LIST } from "../cards/registry";
import { cardFps, cardSize, defaultsOf } from "../cards/types";
import { zodFromCard } from "./zodFromCard";
import { MainComposition, TimeRemap } from "../preview/Composition";
import { demoProject } from "../demoProject";
import { projectDuration, projectEndFrame } from "../types";
import type { ProjectData } from "../types";
import { MANIFEST, ORIGINAL } from "../cards/projectCards";
import { buildProjectFromManifest } from "../projectImport";

type MainProps = { project: ProjectData; renderExact?: boolean };
const Main = MainComposition as React.ComponentType<MainProps>;

/** Remotion Studio / CLI 入口：
 *  - Main：整条时间轴合成（吃工作台导出的工程 JSON——右侧 Props 面板可直接贴 JSON）
 *  - ProjImported：已链接成片按清单刚导入、未做任何改动的工程（= Main + 导入结果）
 *  - ProjOriginal：成片工程自己的原合成（清单 `original`）
 *    两者逐帧应一致，scripts/parity.mjs 用它们做对照
 *  - 每张卡各注册一个合成，Zod schema 由工作台 schema 自动转换，Studio Inspector 自动生成调参表单 */
export const RemotionRoot: React.FC = () => {
  const demo = demoProject();
  return (
    <>
      <Composition
        id="Main"
        component={Main}
        durationInFrames={projectDuration(demo)}
        fps={demo.fps}
        width={demo.width}
        height={demo.height}
        defaultProps={{ project: demo, renderExact: false }}
        calculateMetadata={({ props }) => ({
          // 导出成片（renderExact）用内容精确时长；Studio 预览留 1s 余量
          durationInFrames: props.renderExact
            ? Math.max(2, projectEndFrame(props.project))
            : projectDuration(props.project),
          fps: props.project.fps,
          width: props.project.width,
          height: props.project.height,
        })}
      />
      {MANIFEST && (() => {
        const importedProject = buildProjectFromManifest(MANIFEST);
        return (
          <Composition
            id="ProjImported"
            component={Main}
            durationInFrames={Math.max(2, MANIFEST.total)}
            fps={importedProject.fps}
            width={importedProject.width}
            height={importedProject.height}
            defaultProps={{ project: importedProject, renderExact: true }}
          />
        );
      })()}
      {MANIFEST && ORIGINAL && (() => {
        const manifest = MANIFEST;
        const origFps = Number.isFinite(manifest.fps) && manifest.fps > 0 ? manifest.fps : 30;
        const origWidth = Number.isFinite(manifest.width) && manifest.width > 0 ? manifest.width : 1920;
        const origHeight = Number.isFinite(manifest.height) && manifest.height > 0 ? manifest.height : 1080;
        const Orig = ORIGINAL;
        const Comp: React.ComponentType<Record<string, unknown>> = manifest.narrationPlan
          ? () => (
            <>
              <Orig />
              {(manifest.captions ?? []).map((cue, idx) => {
                const Cap = cue.component;
                return (
                  <Sequence key={`orig-cap-${cue.id ?? idx}`} from={cue.from} durationInFrames={cue.duration}>
                    <Cap {...(cue.props ?? {})} />
                  </Sequence>
                );
              })}
              {(manifest.voiceover ?? []).map((cue, idx) => (
                <Sequence key={`orig-vo-${idx}`} from={cue.from} durationInFrames={cue.duration ?? 90}>
                  <Audio src={staticFile(cue.src)} volume={cue.volume} />
                </Sequence>
              ))}
            </>
          )
          : Orig;
        return (
          <Composition
            id="ProjOriginal"
            component={Comp}
            durationInFrames={Math.max(2, manifest.total)}
            fps={origFps}
            width={origWidth}
            height={origHeight}
          />
        );
      })()}
      {CARD_LIST.filter((c) => c.kind !== "audio").map((card) => {
        const { width, height } = cardSize(card);
        const srcFps = cardFps(card);
        const targetFps = Math.max(60, srcFps);
        const ratio = targetFps / srcFps;
        const Comp = card.component as React.ComponentType<Record<string, unknown>>;
        const Wrapped: React.FC<Record<string, unknown>> = (props) =>
          card.kind === "video" ? (
            <Comp {...props} />
          ) : (
            <TimeRemap inOffset={0} speed={1 / ratio} baseDuration={card.durationInFrames}>
              <Comp {...props} />
            </TimeRemap>
          );
        return (
          <Composition
            key={card.id}
            id={card.id.replace(/[^a-zA-Z0-9-]/g, "-")}
            // 动态注册：schema/defaultProps 无法静态对齐类型，交给运行时（zod 会校验）
            component={Wrapped}
            durationInFrames={Math.max(2, Math.round(card.durationInFrames * ratio))}
            fps={targetFps}
            width={width}
            height={height}
            schema={zodFromCard(card) as never}
            defaultProps={defaultsOf(card) as never}
          />
        );
      })}
    </>
  );
};
