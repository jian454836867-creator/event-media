import React, { useEffect, useState } from "react";
import { useLocale, useT } from "../i18n";
import { PROJ_LIBRARY_ID } from "../projMeta";
import { importProject } from "../store";

type Film = { id: string; title: string; deliveredAt: string };
type LibraryState = { activeId: string | null; switching: boolean; films: Film[] };
const PENDING_KEY = "shotcraft-pending-film";

async function readLibrary(): Promise<LibraryState> {
  const response = await fetch("/api/films", { cache: "no-store" });
  if (!response.ok) throw new Error("Film library unavailable");
  return response.json();
}

export const FilmLibrary: React.FC = () => {
  const t = useT();
  const locale = useLocale((s) => s.locale);
  const [pending, setPending] = useState(() => sessionStorage.getItem(PENDING_KEY));
  const [expanded, setExpanded] = useState(Boolean(pending));
  const [films, setFilms] = useState<Film[]>([]);
  const [activeId, setActiveId] = useState<string | null>(PROJ_LIBRARY_ID || null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<"unavailable" | "busy" | "openFailed" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const data = await readLibrary();
        if (!cancelled) {
          setFilms(data.films);
          setActiveId(data.activeId);
          setError((previous) => previous === "unavailable" ? null : previous);
        }
      } catch {
        if (!cancelled && !sessionStorage.getItem(PENDING_KEY)) setError("unavailable");
      }
    };
    const initTimer = window.setTimeout(() => void refresh(), 250);
    return () => {
      cancelled = true;
      window.clearTimeout(initTimer);
    };
  }, []);

  useEffect(() => {
    if (!expanded) return;
    let cancelled = false;
    const refresh = async () => {
      try {
        const data = await readLibrary();
        if (!cancelled) {
          setFilms(data.films);
          setActiveId(data.activeId);
          setError((previous) => previous === "unavailable" ? null : previous);
        }
      } catch {
        if (!cancelled && !sessionStorage.getItem(PENDING_KEY)) setError("unavailable");
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [expanded]);

  useEffect(() => {
    if (!pending) return;
    let disposed = false;
    const check = async () => {
      try {
        const state = await readLibrary();
        if (!disposed && !state.switching && state.activeId === pending) {
          sessionStorage.removeItem(PENDING_KEY);
          window.location.assign(`/?import=project&film=${pending}`);
        }
      } catch { /* Vite briefly disconnects when the project changes. */ }
    };
    const timeout = window.setTimeout(() => {
      sessionStorage.removeItem(PENDING_KEY);
      setPending(null);
      setError("openFailed");
    }, 20000);
    const timer = window.setInterval(check, 500);
    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      window.clearInterval(timer);
    };
  }, [pending]);

  const openFilm = async (film: Film) => {
    if (pending) return;
    setError(null);
    if (film.id === PROJ_LIBRARY_ID) {
      importProject();
      setExpanded(false);
      return;
    }
    sessionStorage.setItem(PENDING_KEY, film.id);
    setPending(film.id);
    try {
      const result = await fetch(`/api/films/${film.id}/open`, { method: "POST" });
      if (result.ok) return;
      setError(result.status === 409 ? "busy" : "openFailed");
    } catch {
      // Check once after a brief delay: if Vite didn't restart (real network failure), clear pending immediately.
      await new Promise((r) => window.setTimeout(r, 800));
      try {
        const probe = await fetch("/api/films", { cache: "no-store" });
        if (probe.ok) {
          const data = await probe.json();
          if (data.activeId === film.id) return;
        }
      } catch {
        // Server still restarting; let the polling effect handle reconnection.
        return;
      }
      setError("openFailed");
    }
    sessionStorage.removeItem(PENDING_KEY);
    setPending(null);
  };

  const deleteFilmItem = async (film: Film) => {
    if (pending || deletingId) return;
    setNotice(null);
    if (film.id === activeId || film.id === PROJ_LIBRARY_ID) {
      setNotice("当前正在编辑的版本不可删除，请先切换到其他版本再删。");
      return;
    }
    if (!window.confirm(`确定删除成片归档「${film.title}」吗？此操作会清理该次交付备份，不可恢复。`)) return;
    setDeletingId(film.id);
    try {
      const res = await fetch(`/api/films/${film.id}`, { method: "DELETE" });
      if (res.ok) {
        const data = await res.json();
        setFilms(data.films ?? films.filter((f) => f.id !== film.id));
        setActiveId(data.activeId ?? activeId);
      } else {
        const err = await res.json().catch(() => ({}));
        setNotice(err.error === "active" ? "当前正在编辑的版本不可删除。" : "删除失败，请稍后重试。");
      }
    } catch {
      setNotice("删除失败，请检查工作台服务是否在线。");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <>
      <button
        className="btn wide film-import"
        data-state={films.length ? "ready" : "waiting"}
        aria-expanded={expanded}
        aria-controls="film-library"
        onClick={() => setExpanded(!expanded)}
      >
        <span className="film-import-light" aria-hidden="true" />
        {t("lib.films")}
      </button>
      {expanded && (
        <section id="film-library" className="film-library" aria-label={t("lib.films")}>
          {error && <p role="status">{t(`lib.films.${error}`)}</p>}
          {notice && <p role="status">{notice}</p>}
          {pending && <p role="status">{t("lib.films.opening")}</p>}
          {!films.length && !error && <p>{t("lib.films.empty")}</p>}
          {films.map((film) => {
            const isActive = film.id === activeId || film.id === PROJ_LIBRARY_ID;
            return (
              <article key={film.id} className="film-library-item">
                <div className="film-library-title">
                  {film.title}
                  {isActive && <span className="dim" style={{ marginLeft: 6, fontSize: 11 }}>（当前）</span>}
                </div>
                <time dateTime={film.deliveredAt}>
                  {new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" }).format(new Date(film.deliveredAt))}
                </time>
                <div className="film-library-actions">
                  <button className="btn" disabled={Boolean(pending) || Boolean(deletingId)} onClick={() => void openFilm(film)}>
                    {t("lib.films.open")}
                  </button>
                  <a className="btn" href={`/api/films/${film.id}/download`} download>{t("lib.films.download")}</a>
                  <button
                    className="btn danger"
                    disabled={Boolean(pending) || Boolean(deletingId) || isActive}
                    title={isActive ? "当前正在编辑的版本不可删除" : "删除该条归档"}
                    onClick={() => void deleteFilmItem(film)}
                  >
                    {deletingId === film.id ? "删除中…" : "删除"}
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </>
  );
};
