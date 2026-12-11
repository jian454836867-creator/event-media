import React, { useEffect, useState } from "react";
import { useLocale, useT } from "../i18n";
import { PROJ_LIBRARY_ID } from "../projMeta";
import { importProject, useStore } from "../store";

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
  const lockedFilmId = useStore((s) => s.lockedFilmId);
  const [pending, setPending] = useState(() => sessionStorage.getItem(PENDING_KEY));
  const [expanded, setExpanded] = useState(Boolean(pending));
  const [films, setFilms] = useState<Film[]>([]);
  const [error, setError] = useState<"unavailable" | "busy" | "openFailed" | null>(null);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const data = await readLibrary();
        if (!cancelled) {
          setFilms(data.films);
          setError((previous) => previous === "unavailable" ? null : previous);
        }
      } catch {
        if (!cancelled && !sessionStorage.getItem(PENDING_KEY)) setError("unavailable");
      }
    };
    const initTimer = window.setTimeout(() => void refresh(), 250);
    const onChanged = () => void refresh();
    window.addEventListener("wb-films-changed", onChanged);
    return () => {
      cancelled = true;
      window.clearTimeout(initTimer);
      window.removeEventListener("wb-films-changed", onChanged);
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
          {pending && <p role="status">{t("lib.films.opening")}</p>}
          {!films.length && !error && <p>{t("lib.films.empty")}</p>}
          {films.map((film) => {
            const isLocked = film.id === lockedFilmId;
            return (
              <article key={film.id} className="film-library-item">
                <div className="film-library-title">
                  {film.title}
                </div>
                <time dateTime={film.deliveredAt}>
                  {new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" }).format(new Date(film.deliveredAt))}
                </time>
                <div className="film-library-actions">
                  <button className="btn" disabled={Boolean(pending)} onClick={() => void openFilm(film)}>
                    {t("lib.films.open")}
                  </button>
                  <a className="btn" href={`/api/films/${film.id}/download`} download>{t("lib.films.download")}</a>
                  {!isLocked && (
                    <button
                      className="btn danger"
                      disabled={Boolean(pending)}
                      onClick={async () => {
                        if (!window.confirm(`确定从成片库删除「${film.title}」？此操作不可撤销。`)) return;
                        try {
                          const r = await fetch(`/api/films/${encodeURIComponent(film.id)}`, { method: "DELETE" });
                          if (r.ok) {
                            setFilms((prev) => prev.filter((f) => f.id !== film.id));
                          }
                        } catch {
                          setError("unavailable");
                        }
                      }}
                    >
                      删除
                    </button>
                  )}
                  {isLocked && (
                    <span
                      style={{
                        marginLeft: 4,
                        padding: "2px 8px",
                        borderRadius: 6,
                        fontSize: 12,
                        fontWeight: 600,
                        background: "rgba(245, 158, 11, 0.18)",
                        color: "#fbbf24",
                        border: "1px solid rgba(245, 158, 11, 0.45)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      锁定
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}
    </>
  );
};
