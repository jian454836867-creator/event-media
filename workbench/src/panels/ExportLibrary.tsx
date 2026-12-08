import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { manifestKey } from "../cards/manifest";
import { MANIFEST } from "../cards/projectCards";
import type { ExportError } from "../export-errors";
import { useLocale, useT } from "../i18n";
import { PROJ_LIBRARY_ID } from "../projMeta";
import { useStore } from "../store";

type Final = { topicId: string; title: string; savedAt: string };
type Job = {
  id: string;
  topicId: string;
  title: string;
  status: "queued" | "running" | "done" | "error";
  progress: number;
  lastLine?: string;
  output?: string;
  outputPath?: string;
  qa?: {
    ok: boolean;
    blockers?: string[];
    warnings?: string[];
    contactSheet?: string;
  };
  error?: ExportError;
};
type Library = { saved: Final[]; batch: { running: boolean; jobs: Job[] } | null };

async function post(route: string, data: object) {
  const response = await fetch(`/api/export-library/${route}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

export function ExportLibrary() {
  const t = useT();
  const locale = useLocale((s) => s.locale);
  const expectedSource = useMemo(() => (MANIFEST ? manifestKey(MANIFEST) : null), []);
  const project = useStore((s) => s.project);
  const hasVisibleClips = project.tracks.some((track) => !track.hidden && track.clips.length > 0);
  const sourceMatches = !expectedSource || project.source === expectedSource;
  const canSave = Boolean(PROJ_LIBRARY_ID && project.source && sourceMatches && hasVisibleClips);
  const canDirectRender = Boolean(hasVisibleClips);
  const canArchiveDirect = Boolean(!PROJ_LIBRARY_ID && MANIFEST);

  const dialog = useRef<HTMLDialogElement>(null);
  const [visible, setVisible] = useState(false);
  const [library, setLibrary] = useState<Library>({ saved: [], batch: null });
  const [selected, setSelected] = useState<string[]>([]);
  const [includeNoBgm, setIncludeNoBgm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [topicTitle, setTopicTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [lastSavedSig, setLastSavedSig] = useState<string | null>(null);

  const currentSig = useMemo(() => JSON.stringify(project), [project]);
  const isDirtySinceSave = Boolean(lastSavedSig && lastSavedSig !== currentSig);

  const refresh = useCallback(async () => {
    const response = await fetch("/api/export-library", { cache: "no-store" });
    if (!response.ok) throw new Error();
    setLibrary(await response.json());
  }, []);

  const running = Boolean(library.batch?.running);
  useEffect(() => {
    if (!visible && !running) return;
    const read = () => void refresh().catch(() => setError(t("exportLibrary.unavailable")));
    read();
    const timer = window.setInterval(read, running ? 750 : 4000);
    return () => window.clearInterval(timer);
  }, [visible, running, refresh, t]);

  const action = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try { await fn(); }
    catch (failure) { setError(failure instanceof Error && failure.message ? failure.message : t("exportLibrary.unavailable")); }
    finally { setBusy(false); }
  };

  const open = () => {
    dialog.current?.showModal();
    setVisible(true);
  };
  const save = async () => {
    const current = useStore.getState().project;
    await post("save", { filmId: PROJ_LIBRARY_ID, project: current, expectedSource });
    setLastSavedSig(JSON.stringify(current));
    setNotice(t("exportLibrary.saved"));
    if (visible) await refresh();
  };
  const queue = async () => {
    const ids = selected.filter((id) => library.saved.some((item) => item.topicId === id));
    const { batch } = await post("batch", { ids, includeNoBgm });
    setLibrary((previous) => ({ ...previous, batch }));
    setSelected([]);
  };
  const renderDirect = async () => {
    const current = useStore.getState().project;
    const { batch } = await post("render-direct", { project: current, noBgm: includeNoBgm });
    setLibrary((previous) => ({ ...previous, batch }));
    if (!visible) open();
  };
  const archiveCurrent = async () => {
    const title = useStore.getState().project.name || MANIFEST?.name || "未命名选题";
    await post("archive-current", { title });
    setNotice("已归档至选题成片库，正在刷新工作台…");
    window.setTimeout(() => window.location.reload(), 600);
  };
  const cancelBatch = async () => {
    const { batch } = await post("cancel", {});
    setLibrary((previous) => ({ ...previous, batch }));
  };
  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    await action(async () => {
      const topic = await post("topics", { title: topicTitle });
      setNotice(`${t("exportLibrary.created", { id: topic.id })}（目录：项目输出/${topic.id}/文案|素材|工程|成片）`);
      setTopicTitle("");
      setCreating(false);
    });
  };

  const saveDisabledHint = !PROJ_LIBRARY_ID
    ? t("exportLibrary.saveHint")
    : !sourceMatches
      ? "当前时间轴来自其他选题 JSON，禁止覆盖已激活成片的定稿"
      : t("exportLibrary.saveHint");

  const formatJobError = (job: Job) => {
    if (!job.error) return "";
    const translated = t(`export.${job.error.code}`);
    const detail = job.error.details || job.lastLine;
    return detail ? `${translated}：${detail}` : translated;
  };

  const selectedCount = selected.filter((id) => library.saved.some((item) => item.topicId === id)).length;
  const formatDate = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" });
  return (
    <>
      <button className="btn" disabled={!canSave || busy} title={canSave ? undefined : saveDisabledHint} onClick={() => void action(save)}>
        {isDirtySinceSave ? `${t("exportLibrary.save")} *` : t("exportLibrary.save")}
      </button>
      {!PROJ_LIBRARY_ID && (
        <button className="btn" disabled={!canDirectRender || running || busy} onClick={() => void action(renderDirect)}>
          直接渲染
        </button>
      )}
      <button className="btn primary" onClick={open}>
        {t(running ? "exportLibrary.rendering" : "exportLibrary.title")}
      </button>
      {!visible && (notice || error || isDirtySinceSave) && (
        <span className={error ? "export-error" : "dim"} role="status">
          {error || (isDirtySinceSave ? "时间轴已修改，请重新保存定稿" : notice)}
        </span>
      )}
      <dialog ref={dialog} className="export-library" aria-labelledby="export-library-title" onClose={() => setVisible(false)}>
        <header className="export-library-header">
          <h2 id="export-library-title">{t("exportLibrary.title")}</h2>
          <button className="btn" onClick={() => dialog.current?.close()}>{t("exportLibrary.close")}</button>
        </header>
        <div className="export-library-tools">
          <button className="btn" onClick={() => setCreating(!creating)}>{t("exportLibrary.newTopic")}</button>
          <button className="btn" disabled={!canSave || busy} title={canSave ? undefined : saveDisabledHint} onClick={() => void action(save)}>
            {isDirtySinceSave ? `${t("exportLibrary.save")} *` : t("exportLibrary.save")}
          </button>
          {canArchiveDirect && (
            <button className="btn" disabled={running || busy} onClick={() => void action(archiveCurrent)}>
              归档当前工程至选题
            </button>
          )}
          {!PROJ_LIBRARY_ID && (
            <button className="btn" disabled={!canDirectRender || running || busy} onClick={() => void action(renderDirect)}>
              直接渲染当前时间轴
            </button>
          )}
          {running && (
            <button className="btn" disabled={busy} onClick={() => void action(cancelBatch)}>
              取消渲染
            </button>
          )}
        </div>
        {creating && (
          <form className="export-library-tools" onSubmit={(event) => void create(event)}>
            <input aria-label={t("exportLibrary.topicName")} placeholder={t("exportLibrary.topicName")}
              value={topicTitle} onChange={(event) => setTopicTitle(event.target.value)} maxLength={120} required />
            <button className="btn" disabled={busy || !topicTitle.trim()}>{t("exportLibrary.create")}</button>
          </form>
        )}
        {(notice || error || isDirtySinceSave) && (
          <p className={error ? "export-error" : "dim"} role="status">
            {error || (isDirtySinceSave ? "当前时间轴较上次定稿有未保存修改，渲染前请先点击「保存定稿」" : notice)}
          </p>
        )}
        {library.saved.length === 0 ? <p className="dim">{t("exportLibrary.empty")}</p> : (
          <>
            <p className="dim">{t("exportLibrary.order")}</p>
            <ul className="export-library-list">
              {library.saved.map((item) => {
                const position = selected.indexOf(item.topicId);
                return (
                  <li key={item.topicId}>
                    <label className="export-library-row">
                      <input type="checkbox" checked={position >= 0} disabled={running || busy}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setSelected((items) => checked ? [...items, item.topicId] : items.filter((id) => id !== item.topicId));
                        }} />
                      {position >= 0 && <span className="export-order">{position + 1}</span>}
                      <span className="export-library-name">
                        <strong>{item.title}</strong>
                        <span className="dim">{item.topicId} · {formatDate.format(new Date(item.savedAt))}</span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="export-library-tools">
              <label className="export-library-row">
                <input type="checkbox" checked={includeNoBgm} disabled={running || busy} onChange={(e) => setIncludeNoBgm(e.target.checked)} />
                <span className="dim">同时导出无 BGM 版（终检 A8）</span>
              </label>
              <button className="btn primary" disabled={running || busy || !selectedCount} onClick={() => void action(queue)}>
                {t("exportLibrary.run", { count: selectedCount })}
              </button>
            </div>
          </>
        )}
        {library.batch && (
          <ol className="export-library-list export-jobs">
            {library.batch.jobs.map((job, index) => (
              <li key={job.id}>
                <div className="export-library-row">
                  <span className="export-order">{index + 1}</span>
                  <span className="export-library-name">
                    <strong>{job.title}</strong>
                    <span className="dim">{t(`exportLibrary.job.${job.status}`, { percent: Math.round(job.progress * 100) })}</span>
                  </span>
                  {job.status === "done" && job.output && <button className="btn" onClick={() => void action(async () => { await post("reveal", { id: job.id }); })}>
                    {t("exportLibrary.reveal")}
                  </button>}
                </div>
                {job.output && <p className="dim export-output">{job.topicId === "直出成片" ? `项目输出/直出成片/${job.output}` : `项目输出/${job.topicId}/成片/${job.output}`}</p>}
                {job.qa && (
                  <p className={job.qa.ok ? "dim export-output" : "export-error export-output"}>
                    {job.qa.ok
                      ? `✓ 渲染后机检通过${job.qa.warnings?.length ? `（提示：${job.qa.warnings.join("；")}）` : ""}`
                      : `⚠ 渲染后机检告警：${(job.qa.blockers || []).concat(job.qa.warnings || []).join("；")}`}
                  </p>
                )}
                {job.error && (
                  <div className="export-error export-output">
                    <p>{formatJobError(job)}</p>
                    {Array.isArray(job.error.logTail) && job.error.logTail.length > 0 && (
                      <pre style={{ fontSize: 11, whiteSpace: "pre-wrap", marginTop: 4 }}>{job.error.logTail.join("\n")}</pre>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </dialog>
    </>
  );
}
