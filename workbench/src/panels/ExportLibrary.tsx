import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { manifestKey } from "../cards/manifest";
import { MANIFEST } from "../cards/projectCards";
import type { ExportError } from "../export-errors";
import { useLocale, useT } from "../i18n";
import { PROJ_LIBRARY_ID } from "../projMeta";
import { storageKeyForFilm, useStore } from "../store";
import { ConflictLensModal } from "./ConflictLensModal";

type Final = { topicId: string; title: string; savedAt: string; filmId?: string };
type ArchivedFinal = Final & { exportedAt?: string | null };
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
    decodeErrors?: string[];
    blockers?: string[];
    warnings?: string[];
    contactSheet?: string;
  };
  error?: ExportError;
};
type ExportRecord = {
  topicId: string;
  title: string;
  exportedAt?: string;
  jobs: Job[];
};
type Library = {
  saved: Final[];
  archived?: ArchivedFinal[];
  batch: { running: boolean; jobs: Job[] } | null;
  history?: ExportRecord[];
};

function stripVariantSuffix(title: string): string {
  return title.replace(/\s*\[[^\]]+\]\s*$/, "").trim() || title;
}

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
  const lockedFilmId = useStore((s) => s.lockedFilmId);
  const clearLockedProject = useStore((s) => s.clearLockedProject);
  const hasVisibleClips = project.tracks.some((track) => !track.hidden && track.clips.length > 0);
  const sourceMatches = !expectedSource || project.source === expectedSource;
  const canSave = Boolean(lockedFilmId && PROJ_LIBRARY_ID && project.source && sourceMatches && hasVisibleClips);
  const canDirectRender = Boolean(hasVisibleClips);

  const dialog = useRef<HTMLDialogElement>(null);
  const [visible, setVisible] = useState(false);
  const [library, setLibrary] = useState<Library>({ saved: [], archived: [], batch: null });
  const [selected, setSelected] = useState<string[]>([]);
  const [includeNoBgm, setIncludeNoBgm] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [lastSavedFilmId, setLastSavedFilmId] = useState<string | null>(null);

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
    if (!lockedFilmId) {
      if (lastSavedFilmId) {
        setNotice("已保存");
        return;
      }
      setNotice("请先从成片库导入正片锁定选题");
      return;
    }
    const current = useStore.getState().project;
    const res = await post("save", { filmId: PROJ_LIBRARY_ID, project: current, expectedSource });
    setLastSavedFilmId(PROJ_LIBRARY_ID || lockedFilmId);
    clearLockedProject();
    window.dispatchEvent(new Event("wb-films-changed"));
    setNotice(res.alreadySaved ? "已保存" : "已保存定稿并加入导出库");
    await refresh();
  };
  const queue = async () => {
    const ids = selected.filter((id) => library.saved.some((item) => item.topicId === id));
    const { batch } = await post("batch", { ids, includeNoBgm });
    setLibrary((previous) => ({ ...previous, batch }));
    setSelected([]);
  };
  const reopenForRework = async (topicId: string) => {
    const res = await post("reopen", { topicId });
    window.dispatchEvent(new Event("wb-films-changed"));
    if (res?.switching) {
      if (res?.project && res?.filmId) {
        try {
          localStorage.setItem(storageKeyForFilm(res.filmId), JSON.stringify(res.project));
        } catch {
          // ignore storage quota errors; reload will still switch project
        }
      }
      if (res.filmId) useStore.getState().setLockedFilmId(res.filmId);
      setNotice("正在切换到该选题工程并重载工作台…");
      window.setTimeout(() => window.location.reload(), 900);
    } else {
      if (res?.project) {
        useStore.getState().setProject(res.project);
        if (res.filmId) useStore.getState().setLockedFilmId(res.filmId);
      }
      setNotice("已将定稿载入时间轴，可修改后重新保存定稿");
      dialog.current?.close();
    }
  };
  const deleteArchivedFinal = async (topicId: string, title: string) => {
    if (!window.confirm(`确定从「已定稿 / 已导出」列表中删除「${title}」的定稿记录吗？\n（仅移除定稿记录，不会删除已导出的成片 MP4 与原选题文件）`)) {
      return;
    }
    const res = await post("delete-final", { topicId });
    setLibrary((previous) => ({
      ...previous,
      saved: Array.isArray(res?.saved) ? res.saved : previous.saved,
      archived: Array.isArray(res?.archived) ? res.archived : previous.archived,
    }));
    setSelected((prev) => prev.filter((id) => id !== topicId));
    setNotice(`已删除「${title}」的定稿记录`);
  };
  const renderDirect = async () => {
    const current = useStore.getState().project;
    const { batch } = await post("render-direct", { project: current });
    setLibrary((previous) => ({ ...previous, batch }));
    if (!visible) open();
  };
  const cancelBatch = async () => {
    const { batch } = await post("cancel", {});
    setLibrary((previous) => ({ ...previous, batch }));
  };

  const canClickSave = canSave;
  const saveDisabledHint = !lockedFilmId
    ? "请先在成片库导入正片以锁定当前选题"
    : !sourceMatches
      ? "当前时间轴来自其他选题 JSON，禁止覆盖已激活成片的定稿"
      : t("exportLibrary.saveHint");

  const formatJobError = (job: Job) => {
    if (!job.error) return "";
    const translated = t(`export.${job.error.code}`);
    const detail = job.error.details || job.lastLine;
    return detail ? `${translated}：${detail}` : translated;
  };

  const activeTopicIds = useMemo(() => {
    const ids = new Set<string>();
    if (library.batch?.running) {
      for (const job of library.batch.jobs ?? []) {
        if (job.topicId && (job.status === "queued" || job.status === "running")) {
          ids.add(job.topicId);
        }
      }
    }
    return ids;
  }, [library.batch]);

  const pendingSaved = useMemo(
    () => library.saved.filter((item) => !activeTopicIds.has(item.topicId)),
    [library.saved, activeTopicIds],
  );

  const selectedCount = selected.filter((id) => pendingSaved.some((item) => item.topicId === id)).length;
  const formatDate = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" });

  // 按选题合并导出记录，且最多只展示最近 3 期
  const recentRecords = useMemo<ExportRecord[]>(() => {
    const merged: ExportRecord[] = [];
    const seen = new Set<string>();
    if (library.batch?.jobs?.length) {
      const byTopic = new Map<string, ExportRecord>();
      for (const job of library.batch.jobs) {
        const key = job.topicId || job.id;
        let rec = byTopic.get(key);
        if (!rec) {
          rec = { topicId: job.topicId, title: stripVariantSuffix(job.title), jobs: [] };
          byTopic.set(key, rec);
        }
        rec.jobs.push(job);
      }
      for (const rec of byTopic.values()) {
        seen.add(rec.topicId);
        merged.push(rec);
      }
    }
    for (const h of library.history ?? []) {
      if (!seen.has(h.topicId)) {
        seen.add(h.topicId);
        merged.push(h);
      }
    }
    return merged.slice(0, 3);
  }, [library.batch, library.history]);
  return (
    <>
      <ConflictLensModal />
      <button
        className="btn"
        disabled={!canClickSave || busy}
        title={canClickSave ? undefined : saveDisabledHint}
        onClick={() => void action(save)}
      >
        {t("exportLibrary.save")}
      </button>
      {!PROJ_LIBRARY_ID && (
        <button className="btn" disabled={!canDirectRender || running || busy} onClick={() => void action(renderDirect)}>
          直接渲染
        </button>
      )}
      <button className="btn primary" onClick={open}>
        {t(running ? "exportLibrary.rendering" : "exportLibrary.title")}
      </button>
      {!visible && (notice || error) && (
        <span className={error ? "export-error" : "dim"} role="status">
          {error || notice}
        </span>
      )}
      <dialog ref={dialog} className="export-library" aria-labelledby="export-library-title" onClose={() => setVisible(false)}>
        <header className="export-library-header">
          <h2 id="export-library-title">{t("exportLibrary.title")}</h2>
          <button className="btn" onClick={() => dialog.current?.close()}>{t("exportLibrary.close")}</button>
        </header>
        <div className="export-library-tools">
          {running && (
            <button className="btn" disabled={busy} onClick={() => void action(cancelBatch)}>
              取消渲染
            </button>
          )}
        </div>
        {(notice || error) && (
          <p className={error ? "export-error" : "dim"} role="status">
            {error || notice}
          </p>
        )}
        {pendingSaved.length === 0 ? (!running && <p className="dim">{t("exportLibrary.empty")}</p>) : (
          <>
            <p className="dim">{t("exportLibrary.order")}</p>
            <ul className="export-library-list">
              {pendingSaved.map((item) => {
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
            <div className="export-library-tools" style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={includeNoBgm}
                  disabled={running || busy}
                  onChange={(e) => setIncludeNoBgm(e.target.checked)}
                />
                同时导出无 BGM 版
              </label>
              <button className="btn primary" disabled={running || busy || !selectedCount} onClick={() => void action(queue)}>
                {t("exportLibrary.run", { count: selectedCount })}
              </button>
            </div>
          </>
        )}
        {(library.archived?.length ?? 0) > 0 && (
          <div style={{ marginTop: 12, borderTop: "1px solid var(--border, #2a2a30)", paddingTop: 10 }}>
            <button
              type="button"
              className="btn"
              style={{ fontSize: 12 }}
              onClick={() => setShowArchived((v) => !v)}
            >
              {showArchived ? "▾" : "▸"} 已定稿 / 已导出（{library.archived?.length ?? 0}，可载入返工）
            </button>
            {showArchived && (
              <ul className="export-library-list" style={{ marginTop: 8 }}>
                {(library.archived ?? []).map((item) => (
                  <li key={`arch-${item.topicId}`}>
                    <div className="export-library-row">
                      <span className="export-library-name">
                        <strong>{item.title}</strong>
                        <span className="dim">
                          {item.topicId} · {item.exportedAt ? `已导出 ${formatDate.format(new Date(item.exportedAt))}` : `已定稿 ${formatDate.format(new Date(item.savedAt))}`}
                        </span>
                      </span>
                      <span style={{ display: "inline-flex", gap: 6, flexShrink: 0 }}>
                        <button
                          className="btn"
                          disabled={running || busy}
                          onClick={() => void action(() => reopenForRework(item.topicId))}
                        >
                          载入时间轴返工
                        </button>
                        <button
                          className="btn"
                          style={{ color: "#f87171", borderColor: "rgba(248, 113, 113, 0.35)" }}
                          disabled={running || busy}
                          title="仅从定稿列表移除记录，不删除已导出成片与原选题工程"
                          onClick={() => void action(() => deleteArchivedFinal(item.topicId, item.title))}
                        >
                          删除
                        </button>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {recentRecords.length > 0 && (
          <>
            <p className="dim" style={{ margin: "12px 0 6px" }}>最近导出（仅显示最近 3 期）</p>
            <ol className="export-library-list export-jobs">
              {recentRecords.map((rec, index) => {
                const total = rec.jobs.length;
                const doneCount = rec.jobs.filter((j) => j.status === "done").length;
                const errJob = rec.jobs.find((j) => j.status === "error");
                const runJob = rec.jobs.find((j) => j.status === "running");
                const qaWarnings = rec.jobs.flatMap((j) => {
                  if (!j.qa || j.qa.ok) return [];
                  const items = [
                    ...(j.qa.blockers || []),
                    ...(j.qa.decodeErrors || []).map((e) => `解码错误：${e}`),
                    ...(j.qa.warnings || []),
                  ];
                  return items.length ? items : ["机检未通过（请检查成片文件）"];
                });
                const allQaOk = doneCount === total && total > 0 && rec.jobs.every((j) => !j.qa || j.qa.ok);
                const hasQaFail = doneCount === total && total > 0 && !allQaOk;
                const statusText = runJob
                  ? `渲染中 ${doneCount}/${total}（${Math.round(runJob.progress * 100)}%）`
                  : errJob
                    ? `未完成（${doneCount}/${total}）`
                    : hasQaFail
                      ? `已导出但机检异常 ${total}/${total}`
                      : doneCount === total && total > 0
                        ? `已导出 ${total}/${total}`
                        : `排队中 ${doneCount}/${total}`;
                const pillState = runJob
                  ? {
                      text: `渲染中 ${doneCount}/${total} · ${Math.round(runJob.progress * 100)}%`,
                      dot: "#38bdf8",
                      color: "#93c5fd",
                      bg: "rgba(56, 189, 248, 0.14)",
                      border: "rgba(56, 189, 248, 0.38)",
                    }
                  : errJob
                    ? {
                        text: errJob.error?.details === "已手动取消" ? "已取消" : "渲染失败",
                        dot: "#ef4444",
                        color: "#fca5a5",
                        bg: "rgba(239, 68, 68, 0.14)",
                        border: "rgba(239, 68, 68, 0.38)",
                      }
                    : qaWarnings.length > 0 || hasQaFail
                      ? {
                          text: `机检告警 (${Math.max(1, qaWarnings.length)})`,
                          dot: "#f59e0b",
                          color: "#fcd34d",
                          bg: "rgba(245, 158, 11, 0.14)",
                          border: "rgba(245, 158, 11, 0.42)",
                        }
                      : allQaOk
                        ? {
                            text: `${total} 版机检通过`,
                            dot: "#22c55e",
                            color: "#86efac",
                            bg: "rgba(34, 197, 94, 0.14)",
                            border: "rgba(34, 197, 94, 0.38)",
                          }
                        : {
                            text: "排队中",
                            dot: "#94a3b8",
                            color: "#cbd5e1",
                            bg: "rgba(148, 163, 184, 0.12)",
                            border: "rgba(148, 163, 184, 0.3)",
                          };
                const revealId = rec.jobs.find((j) => j.status === "done" && j.output)?.id;
                return (
                  <li key={`${rec.topicId}-${index}`}>
                    <div className="export-library-row">
                      <span className="export-order">{index + 1}</span>
                      <span className="export-library-name">
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <strong>{rec.title}</strong>
                          <span
                            title="状态由渲染队列（render-queue.mjs）与渲染后机检（post-render-qa.mjs）实时同步"
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 5,
                              fontSize: 11,
                              fontWeight: 500,
                              padding: "2px 8px",
                              borderRadius: 999,
                              background: pillState.bg,
                              border: `1px solid ${pillState.border}`,
                              color: pillState.color,
                              whiteSpace: "nowrap",
                            }}
                          >
                            <span
                              aria-hidden="true"
                              style={{
                                width: 6,
                                height: 6,
                                borderRadius: "50%",
                                background: pillState.dot,
                                boxShadow: `0 0 6px ${pillState.dot}`,
                              }}
                            />
                            {pillState.text}
                          </span>
                        </span>
                        <span className="dim">
                          {rec.topicId} · {statusText}
                          {rec.exportedAt ? ` · ${formatDate.format(new Date(rec.exportedAt))}` : ""}
                        </span>
                      </span>
                      {doneCount > 0 && (
                        <button
                          className="btn"
                          onClick={() =>
                            void action(async () => {
                              await post("reveal", revealId ? { id: revealId, topicId: rec.topicId } : { topicId: rec.topicId });
                            })
                          }
                        >
                          打开目录
                        </button>
                      )}
                    </div>
                    {qaWarnings.length > 0 && (
                      <p className="export-error export-output" style={{ marginTop: 4 }}>
                        ⚠ 机检告警：{qaWarnings.join("；")}
                      </p>
                    )}
                    {errJob && (
                      <div className="export-error export-output" style={{ marginTop: 4 }}>
                        <p>{formatJobError(errJob)}</p>
                        {Array.isArray(errJob.error?.logTail) && errJob.error.logTail.length > 0 && (
                          <pre style={{ fontSize: 11, whiteSpace: "pre-wrap", marginTop: 4 }}>{errJob.error.logTail.join("\n")}</pre>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </dialog>
    </>
  );
}
