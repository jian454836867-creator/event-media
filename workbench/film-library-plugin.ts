import { spawn, spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";
import { isAllowedOrigin } from "./export-library-plugin.ts";
import { activeFilmId, deleteFilm, getFilm, linkFilmProject, listFilms } from "./scripts/film-delivery.mjs";

export interface ProjectRuntime {
  switching: boolean;
  rendering: () => boolean;
}

export function filmLibraryPlugin(root: string, runtime: ProjectRuntime): Plugin {
  return {
    name: "wb-film-library",
    configureServer(server) {
      server.middlewares.use("/api/films", (req, res) => {
        const send = (status: number, data: unknown) => {
          if (res.writableEnded) return;
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          res.end(JSON.stringify(data));
        };
        const route = (req.url ?? "/").split("?")[0];
        const activeId = activeFilmId(root);
        if (req.method === "GET" && (route === "/" || route === "")) {
          send(200, { activeId, switching: runtime.switching, films: listFilms(root) });
          return;
        }
        const delMatch = route.match(/^\/([a-f0-9-]{36})$/);
        if (req.method === "DELETE" && delMatch) {
          if (!isAllowedOrigin(req)) return send(403, { error: "origin" });
          if (runtime.switching || runtime.rendering()) return send(409, { error: "busy" });
          const targetId = delMatch[1];
          if (activeId === targetId) return send(409, { error: "active" });
          try {
            const removed = deleteFilm(root, targetId);
            if (!removed) return send(404, { error: "filmNotFound" });
            return send(200, { deleted: targetId, activeId, films: listFilms(root) });
          } catch (error) {
            server.config.logger.error(String(error));
            return send(500, { error: "deleteFailed" });
          }
        }
        const match = route.match(/^\/([a-f0-9-]{36})\/(open|download)$/);
        const film = match && getFilm(root, match[1]);
        if (!film) return send(404, { error: "filmNotFound" });

        if (req.method === "GET" && match[2] === "download") {
          const archive = spawn("tar", ["-czf", "-", "-C", film.projectDir, "."], {
            stdio: ["ignore", "pipe", "pipe"],
          });
          let headerWritten = false;
          const filename = encodeURIComponent(film.title + ".tar.gz").replace(/['()*]/g, (char) => "%" + char.charCodeAt(0).toString(16));
          archive.stderr.on("data", (data) => server.config.logger.error(String(data)));
          archive.stdout.on("data", (chunk) => {
            if (!headerWritten) {
              headerWritten = true;
              res.setHeader("Content-Type", "application/gzip");
              res.setHeader("Content-Disposition", `attachment; filename="film-project.tar.gz"; filename*=UTF-8''${filename}`);
            }
            res.write(chunk);
          });
          archive.on("error", () => {
            if (!res.headersSent) send(500, { error: "archiveFailed" });
            else res.destroy();
          });
          archive.on("close", (code) => {
            if (res.writableEnded) return;
            if (code === 0) res.end();
            else if (!res.headersSent) send(500, { error: "archiveFailed" });
            else res.destroy();
          });
          res.on("close", () => { if (!res.writableEnded) archive.kill(); });
          return;
        }
        if (req.method !== "POST" || match[2] !== "open") return send(405, { error: "method" });
        if (!isAllowedOrigin(req)) {
          return send(403, { error: "origin" });
        }
        if (runtime.switching || runtime.rendering()) return send(409, { error: "busy" });
        if (activeId === film.id) return send(200, { activeId });

        const writeIndex = () => {
          const result = spawnSync(process.execPath, [join(root, "scripts", "gen-index.mjs")], { cwd: root, encoding: "utf8" });
          if (result.status !== 0) throw new Error(result.error?.message || result.stderr || "索引生成失败");
        };
        let previousSrc: string | undefined;
        try { previousSrc = realpathSync(join(root, "proj")); } catch { /* unlinked */ }
        runtime.switching = true;
        try {
          linkFilmProject(root, film.srcDir);
          writeIndex();
        } catch (error) {
          if (previousSrc) {
            try { linkFilmProject(root, previousSrc); writeIndex(); }
            catch (restoreError) { server.config.logger.error(String(restoreError)); }
          }
          runtime.switching = false;
          server.config.logger.error(String(error));
          return send(500, { error: "openFailed" });
        }
        send(202, { activeId: film.id });
        setTimeout(() => {
          server.restart().catch((error) => server.config.logger.error(String(error)))
            .finally(() => { runtime.switching = false; });
        }, 75);
      });
    },
  };
}
