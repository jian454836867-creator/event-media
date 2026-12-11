import React, { useRef } from "react";
import type { PropField } from "../cards/types";
import { cardFps, inOffsetFps, sourceLength } from "../cards/types";
import { CARDS } from "../cards/registry";
import { findClip, isCaptionClip, useStore } from "../store";
import { MANIFEST } from '../cards/projectCards';
import { themedProps } from '../theme';
import { cardName, tx, useT, useTx } from "../i18n";

/** 单个属性控件：按 schema 字段类型渲染 */
const PropControl: React.FC<{
  field: PropField;
  value: unknown;
  onChange: (v: unknown) => void;
  onBegin: () => void;
}> = ({ field, value, onChange, onBegin }) => {
  switch (field.type) {
    case "text":
      return (
        <input
          type="text"
          value={String(value ?? "")}
          onFocus={onBegin}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "textarea":
      return (
        <textarea
          rows={3}
          value={String(value ?? "")}
          onFocus={onBegin}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "number":
      return (
        <span className="ctl-row">
          <input
            type="number"
            value={Number(value ?? 0)}
            min={field.min}
            max={field.max}
            step={field.step ?? 1}
            onFocus={onBegin}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (Number.isFinite(val)) onChange(val);
            }}
          />
          {field.unit && <span className="unit">{field.unit}</span>}
        </span>
      );
    case "slider":
      return (
        <span className="ctl-row">
          <input
            type="range"
            value={Number(value ?? field.default)}
            min={field.min}
            max={field.max}
            step={field.step}
            onPointerDown={onBegin}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (Number.isFinite(val)) onChange(val);
            }}
          />
          <span className="slider-val">
            {Number(value ?? field.default)}
            {field.unit ?? ""}
          </span>
        </span>
      );
    case "color": {
      const rawColor = String(value ?? field.default ?? "#1e40af");
      const pickerVal = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : "#1e40af";
      return (
        <span className="ctl-row">
          <input
            type="color"
            value={pickerVal}
            onFocus={onBegin}
            onChange={(e) => onChange(e.target.value)}
          />
          <input
            type="text"
            className="color-text"
            value={rawColor}
            onFocus={onBegin}
            onChange={(e) => onChange(e.target.value)}
          />
        </span>
      );
    }
    case "select":
      return (
        <select
          value={String(value ?? field.default)}
          onFocus={onBegin}
          onChange={(e) => onChange(e.target.value)}
        >
          {field.options.map((o) => (
            <option key={o.value} value={o.value}>
              {tx(o.label)}
            </option>
          ))}
        </select>
      );
    case "boolean":
      return (
        <input
          type="checkbox"
          checked={Boolean(value ?? field.default)}
          onChange={(e) => {
            onBegin();
            onChange(e.target.checked);
          }}
        />
      );
  }
};

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="prop-row">
    <span className="prop-label">{label}</span>
    <span className="prop-ctl">{children}</span>
  </label>
);

export const Inspector: React.FC = () => {
  const t = useT();
  const tx = useTx();
  const project = useStore((s) => s.project);
  const selectedClipId = useStore((s) => s.selectedClipId);
  const updateClip = useStore((s) => s.updateClip);
  const updateClipProps = useStore((s) => s.updateClipProps);
  const removeClip = useStore((s) => s.removeClip);
  const commit = useStore((s) => s.commit);
  const linkCaptions = useStore((s) => s.linkCaptions);
  const setLinkCaptions = useStore((s) => s.setLinkCaptions);

  const hit = selectedClipId ? findClip(project, selectedClipId) : null;
  // 连续编辑合并为一步撤销：间隔 >800ms 才压新快照
  const lastBeginRef = useRef(0);

  if (!hit) {
    return (
      <div className="inspector">
        <div className="panel-title">{t("insp.title")}</div>
        <div className="inspector-empty dim">
          {t("insp.empty1")}
          <br />
          {t("insp.empty2")}
          <br />
          {t("insp.empty3")}
          <br />
          <br />
          {t("insp.shortcuts1")}
          <br />
          {t("insp.shortcuts2")}
        </div>
      </div>
    );
  }

  const { track, clip } = hit;
  const card = CARDS[clip.cardId];
  const fps = project.fps;
  // 卡片编排帧率 ≠ 工程帧率（只有逐帧编排的卡需要提示；媒体卡按墙钟走无此问题）
  const srcFps = card ? cardFps(card) : fps;
  const fpsMismatch = !!card && card.timing !== "realtime" && srcFps !== fps;
  // 裁入点按源帧计（见 inOffsetFps），秒数换算不能一律用工程 fps
  const inFps = inOffsetFps(card, fps);
  // 每次编辑手势开始压一次撤销快照；短时间内的连续输入合并为一步
  const begin = () => {
    const now = Date.now();
    if (now - lastBeginRef.current > 800) commit();
    lastBeginRef.current = now;
  };

  return (
    <div className="inspector">
      <div className="panel-title">
        {card ? cardName(card) : clip.cardId}
        <span className="dim" style={{ marginLeft: 8, fontWeight: 400 }}>
          {tx(track.name)}
        </span>
      </div>

      <div className="inspector-scroll">
        {isCaptionClip(track, clip) && (
          <section style={{ padding: "8px 10px", borderRadius: 8, background: "rgba(37, 244, 238, 0.08)", border: "1px solid rgba(37, 244, 238, 0.25)", marginBottom: 10 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 12, fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={linkCaptions}
                onChange={(e) => setLinkCaptions(e.target.checked)}
              />
              统一联动全部字幕位置与样式
            </label>
            <div className="dim" style={{ fontSize: 11, marginTop: 4, lineHeight: 1.4 }}>
              开启后，调整底距 / X / Y / 字号 / 字色 / 缩放时全片字幕同步移动（改文案仍只改当前句）。
            </div>
          </section>
        )}
        {card && card.schema.length > 0 && (
          <section>
            <div className="sec-title">{t("insp.contentStyle")}</div>
            {(track.kind === "voiceover" || clip.audioRole === "voiceover") && (
              <div className="dim" style={{ fontSize: 11, marginBottom: 8, lineHeight: 1.4 }}>
                已开启全片旁白音量联动：调节当前片段音量会同步更新所有旁白片段。
              </div>
            )}
            {(track.kind === "bgm" || clip.audioRole === "bgm") && (
              <div className="dim" style={{ fontSize: 11, marginBottom: 8, lineHeight: 1.4 }}>
                已开启同轨 BGM 默认联动：调节音量、闪避强度或淡入淡出会同步更新当前轨道的全部片段。
              </div>
            )}
            {track.kind === "sfx" && (
              <div className="dim" style={{ fontSize: 11, marginBottom: 8, lineHeight: 1.4 }}>
                已开启同轨音效默认联动：调节音量会同步更新当前轨道的全部片段。
              </div>
            )}
            {card.schema.map((field) => (
              <Row key={field.key} label={tx(field.label)}>
                <PropControl
                  field={field}
                  value={themedProps(MANIFEST, card, project.themeId, clip.props, project.themeColors, project.archetypeTheme)[field.key] ?? field.default}
                  onChange={(v) => updateClipProps(clip.id, { [field.key]: v })}
                  onBegin={begin}
                />
              </Row>
            ))}
            {(track.kind === "bgm" || clip.audioRole === "bgm") && (() => {
              const duckFloor = typeof clip.props.duckFloor === "number" ? clip.props.duckFloor : 0.45;
              const strength = Math.max(0, Math.min(90, Math.round((1 - duckFloor) * 100)));
              const fadeInSec =
                typeof clip.props.fadeInSec === "number" && Number.isFinite(clip.props.fadeInSec)
                  ? Math.max(0, Math.min(5, clip.props.fadeInSec))
                  : 0.8;
              const fadeOutSec =
                typeof clip.props.fadeOutSec === "number" && Number.isFinite(clip.props.fadeOutSec)
                  ? Math.max(0, Math.min(5, clip.props.fadeOutSec))
                  : 0.8;
              return (
                <>
                  <Row label="人声闪避强度">
                    <span className="ctl-row">
                      <input
                        type="range"
                        min={0}
                        max={90}
                        step={5}
                        value={strength}
                        onPointerDown={begin}
                        onChange={(e) => {
                          const pct = Number(e.target.value);
                          updateClipProps(clip.id, { duckFloor: Number((1 - pct / 100).toFixed(2)) });
                        }}
                      />
                      <span className="ctl-val" style={{ minWidth: 52 }}>
                        {strength === 0 ? "关闭" : `${strength}%`}
                      </span>
                    </span>
                  </Row>
                  <Row label="淡入时长">
                    <span className="ctl-row">
                      <input
                        type="range"
                        min={0}
                        max={5}
                        step={0.1}
                        value={fadeInSec}
                        onPointerDown={begin}
                        onChange={(e) => {
                          updateClipProps(clip.id, { fadeInSec: Number(Number(e.target.value).toFixed(1)) });
                        }}
                      />
                      <span className="ctl-val" style={{ minWidth: 52 }}>
                        {fadeInSec === 0 ? "关闭" : `${fadeInSec.toFixed(1)}s`}
                      </span>
                    </span>
                  </Row>
                  <Row label="淡出时长">
                    <span className="ctl-row">
                      <input
                        type="range"
                        min={0}
                        max={5}
                        step={0.1}
                        value={fadeOutSec}
                        onPointerDown={begin}
                        onChange={(e) => {
                          updateClipProps(clip.id, { fadeOutSec: Number(Number(e.target.value).toFixed(1)) });
                        }}
                      />
                      <span className="ctl-val" style={{ minWidth: 52 }}>
                        {fadeOutSec === 0 ? "关闭" : `${fadeOutSec.toFixed(1)}s`}
                      </span>
                    </span>
                  </Row>
                </>
              );
            })()}
          </section>
        )}

        <section>
          <div className="sec-title">{t("insp.timing")}</div>
          <Row label={t("insp.start")}>
            <span className="ctl-row">
              <input
                type="number"
                value={Number((clip.start / fps).toFixed(2))}
                min={0}
                step={0.1}
                onFocus={begin}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) updateClip(clip.id, { start: Math.max(0, Math.round(val * fps)) });
                }}
              />
              <span className="unit">s</span>
            </span>
          </Row>
          <Row label={t("insp.duration")}>
            <span className="ctl-row">
              <input
                type="number"
                value={Number((clip.duration / fps).toFixed(2))}
                min={2 / fps}
                step={0.1}
                onFocus={begin}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) {
                    updateClip(clip.id, {
                      duration: Math.max(2, Math.round(val * fps)),
                    });
                  }
                }}
              />
              <span className="unit">s</span>
            </span>
          </Row>
          <Row label={t("insp.speed")}>
            <span className="ctl-row">
              <input
                type="range"
                min={0.25}
                max={4}
                step={0.05}
                value={clip.speed}
                onPointerDown={begin}
                onChange={(e) => updateClip(clip.id, { speed: Number(e.target.value) })}
              />
              <span className="slider-val">{clip.speed}×</span>
            </span>
          </Row>
          <Row label="">
            <span className="ctl-row preset-row">
              {[0.5, 1, 1.5, 2].map((v) => (
                <button
                  key={v}
                  className={`mini preset${clip.speed === v ? " on" : ""}`}
                  onClick={() => {
                    begin();
                    updateClip(clip.id, { speed: v });
                  }}
                >
                  {v}×
                </button>
              ))}
            </span>
          </Row>
          <Row label={t("insp.inPoint")}>
            <span className="ctl-row">
              <input
                type="number"
                value={Number((clip.inOffset / inFps).toFixed(2))}
                min={card?.kind === "video" || card?.kind === "audio" ? 0 : undefined}
                step={0.1}
                onFocus={begin}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) {
                    const isNativeMedia = card?.kind === "video" || card?.kind === "audio";
                    const nextOffset = Math.round(val * inFps);
                    updateClip(clip.id, {
                      inOffset: isNativeMedia ? Math.max(0, nextOffset) : nextOffset,
                    });
                  }
                }}
              />
              <span className="unit">s</span>
            </span>
          </Row>
          {card && (
            <Row label="">
              <button
                className="mini"
                title={t("insp.restore.title")}
                onClick={() => {
                  begin();
                  const baseSourceFrames =
                    clip.sourceDuration !== undefined
                      ? Math.round((clip.sourceDuration * fps) / cardFps(card))
                      : sourceLength(card, fps);
                  updateClip(clip.id, {
                    duration: Math.max(
                      2,
                      Math.round((baseSourceFrames - clip.inOffset) / clip.speed),
                    ),
                  });
                }}
              >
                {t("insp.restore")}
              </button>
            </Row>
          )}
          {fpsMismatch && (
            <div className="dim" style={{ fontSize: 11, lineHeight: 1.5, padding: "4px 0 2px" }}>
              {t("insp.fpsMismatch", { src: srcFps, fps, ratio: (srcFps / fps).toFixed(2), inv: (fps / srcFps).toFixed(2) })}
            </div>
          )}
        </section>

        {card?.kind !== "audio" && (
        <section>
          <div className="sec-title">{t("insp.layer")}</div>
          <Row label={t("insp.opacity")}>
            <span className="ctl-row">
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={clip.opacity}
                onPointerDown={begin}
                onChange={(e) => updateClip(clip.id, { opacity: Number(e.target.value) })}
              />
              <span className="slider-val">{Math.round(clip.opacity * 100)}%</span>
            </span>
          </Row>
          <Row label={t("insp.scale")}>
            <span className="ctl-row">
              <input
                type="range"
                min={0.2}
                max={3}
                step={0.01}
                value={clip.scale}
                onPointerDown={begin}
                onChange={(e) => updateClip(clip.id, { scale: Number(e.target.value) })}
              />
              <span className="slider-val">{clip.scale.toFixed(2)}</span>
            </span>
          </Row>
          <Row label={t("insp.x")}>
            <span className="ctl-row">
              <input
                type="number"
                value={clip.x}
                step={2}
                onFocus={begin}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) updateClip(clip.id, { x: val });
                }}
              />
              <span className="unit">px</span>
            </span>
          </Row>
          <Row label={t("insp.y")}>
            <span className="ctl-row">
              <input
                type="number"
                value={clip.y}
                step={2}
                onFocus={begin}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) updateClip(clip.id, { y: val });
                }}
              />
              <span className="unit">px</span>
            </span>
          </Row>
        </section>
        )}

        <section>
          <button className="btn danger" onClick={() => removeClip(clip.id)}>
            {t("insp.deleteClip")}
          </button>
        </section>
      </div>
    </div>
  );
};
