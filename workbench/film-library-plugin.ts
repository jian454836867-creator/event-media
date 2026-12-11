import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createWriteStream, existsSync, lstatSync, mkdirSync, realpathSync, renameSync, unlinkSync } from "node:fs";
import { basename, extname, join } from "node:path";
import type { Plugin } from "vite";
import { isAllowedOrigin } from "./export-library-plugin.ts";
import { resolveActiveProxyRoots, triggerPreviewProxiesBackground } from "./preview-proxy-plugin.ts";
import { activeFilmId, deleteFilm, getFilm, linkFilmProject, listFilms, resolveProjectPublicDir } from "./scripts/film-delivery.mjs";
import { linkDir } from "./scripts/link.mjs";

const MEDIA_KIND_BY_EXT: Record<string, "video" | "image" | "audio"> = {
  ".mp4": "video", ".webm": "video", ".mov": "video",
  ".png": "image", ".jpg": "image", ".jpeg": "image", ".webp": "image", ".gif": "image", ".svg": "image",
  ".wav": "audio", ".mp3": "audio", ".m4a": "audio", ".aac": "audio", ".ogg": "audio", ".flac": "audio",
};

function resolveImportDir(root: string): string {
  const pubImported = join(root, "public", "imported");
  let projSrc: string | null = null;
  try { projSrc = realpathSync(join(root, "proj")); } catch { /* unlinked */ }
  if (projSrc) {
    const projPublic = resolveProjectPublicDir(projSrc);
    const targetDir = join(projPublic, "imported");
    mkdirSync(targetDir, { recursive: true });
    mkdirSync(join(root, "public"), { recursive: true });
    let st = null;
    try { st = lstatSync(pubImported); } catch { /* not exists */ }
    if (!st) {
      linkDir(targetDir, pubImported);
      return targetDir;
    }
    if (st.isSymbolicLink()) {
      try {
        if (realpathSync(pubImported) === realpathSync(targetDir)) return targetDir;
      } catch { /* broken link */ }
      unlinkSync(pubImported);
      linkDir(targetDir, pubImported);
      return targetDir;
    }
    // Existing real directory in workbench/public/imported: save directly so gen-index & staticFile see it.
    return pubImported;
  }
  mkdirSync(pubImported, { recursive: true });
  return pubImported;
}

const MAX_MEDIA_UPLOAD_BYTES = 512 * 1024 * 1024;
const inFlightImports = new Set<string>();

function uniqueImportFilename(dir: string, rawName: string): { filename: string; kind: "video" | "image" | "audio" } | null {
  const base = basename(rawName || "").replace(/^\.+/, "");
  const ext = extname(base).toLowerCase();
  const kind = MEDIA_KIND_BY_EXT[ext];
  if (!kind) return null;
  const stem = base.slice(0, base.length - ext.length).replace(/[^a-zA-Z0-9\u4e00-\u9fff._-]/g, "_").replace(/^_+/, "") || "media";
  let candidate = `${stem}${ext}`;
  let idx = 1;
  while (existsSync(join(dir, candidate)) || inFlightImports.has(join(dir, candidate))) {
    candidate = `${stem}-${idx}${ext}`;
    idx += 1;
  }
  inFlightImports.add(join(dir, candidate));
  return { filename: candidate, kind };
}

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
        const parsedUrl = new URL(req.url ?? "/", "http://localhost");
        const route = parsedUrl.pathname;
        const activeId = activeFilmId(root);
        if (req.method === "GET" && (route === "/" || route === "")) {
          send(200, { activeId, switching: runtime.switching, films: listFilms(root) });
          return;
        }
        if (req.method === "DELETE" && route === "/import-media") {
          if (!isAllowedOrigin(req)) return send(403, { error: "origin" });
          const rawName = parsedUrl.searchParams.get("name") ?? "";
          const safeFile = basename(rawName);
          if (!safeFile || safeFile.startsWith(".") || safeFile !== rawName) {
            return send(400, { error: "invalidName" });
          }
          const targetDir = resolveImportDir(root);
          const targetPath = join(targetDir, safeFile);
          if (!existsSync(targetPath)) return send(404, { error: "notFound" });
          try {
            unlinkSync(targetPath);
            const result = spawnSync(process.execPath, [join(root, "scripts", "gen-index.mjs"), "--project-only"], { cwd: root, encoding: "utf8" });
            if (result.status !== 0) {
              server.config.logger.error(result.error?.message || result.stderr || "gen-index failed");
            }
            return send(200, { deleted: `imported/${safeFile}` });
          } catch (err) {
            server.config.logger.error(String(err));
            return send(500, { error: "deleteFailed" });
          }
        }
        if (req.method === "POST" && route === "/import-media") {
          if (!isAllowedOrigin(req)) return send(403, { error: "origin" });
          const rawName = parsedUrl.searchParams.get("name") ?? "";
          const reindex = parsedUrl.searchParams.get("reindex") !== "0";
          const targetDir = resolveImportDir(root);
          const resolved = uniqueImportFilename(targetDir, rawName);
          if (!resolved) return send(400, { error: "unsupportedType" });
          const tmpPath = join(targetDir, `.upload-${randomUUID()}`);
          const destPath = join(targetDir, resolved.filename);
          const ws = createWriteStream(tmpPath);
          let failed = false;
          let uploadedBytes = 0;
          const releaseSlot = () => { inFlightImports.delete(destPath); };
          const cleanup = () => {
            releaseSlot();
            try { unlinkSync(tmpPath); } catch { /* ignore */ }
          };
          req.on("data", (chunk: Buffer | string) => {
            if (failed) return;
            uploadedBytes += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk);
            if (uploadedBytes > MAX_MEDIA_UPLOAD_BYTES) {
              failed = true;
              req.unpipe(ws);
              ws.destroy();
              cleanup();
              send(413, { error: "fileTooLarge" });
              req.destroy();
            }
          });
          ws.on("error", (err) => {
            if (failed) return;
            failed = true;
            cleanup();
            server.config.logger.error(String(err));
            send(500, { error: "writeFailed" });
          });
          req.on("error", (err) => {
            if (failed) return;
            failed = true;
            ws.destroy();
            cleanup();
            server.config.logger.error(String(err));
            send(500, { error: "uploadFailed" });
          });
          req.on("aborted", () => {
            if (failed) return;
            failed = true;
            ws.destroy();
            cleanup();
          });
          ws.on("finish", () => {
            if (failed) return;
            try {
              renameSync(tmpPath, destPath);
              releaseSlot();
              if (reindex) {
                const result = spawnSync(process.execPath, [join(root, "scripts", "gen-index.mjs"), "--project-only"], { cwd: root, encoding: "utf8" });
                if (result.status !== 0) {
                  server.config.logger.error(result.error?.message || result.stderr || "gen-index failed");
                }
              }
              send(200, {
                item: {
                  file: `imported/${resolved.filename}`,
                  dir: "imported",
                  name: resolved.filename,
                  kind: resolved.kind,
                },
              });
            } catch (err) {
              cleanup();
              server.config.logger.error(String(err));
              send(500, { error: "finalizeFailed" });
            }
          });
          req.pipe(ws);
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
          const archive = spawn("tar", ["--exclude=._*", "--exclude=.DS_Store", "-czf", "-", "-C", film.projectDir, "."], {
            stdio: ["ignore", "pipe", "pipe"],
            env: { ...process.env, COPYFILE_DISABLE: "1" },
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
          const result = spawnSync(process.execPath, [join(root, "scripts", "gen-index.mjs"), "--project-only"], { cwd: root, encoding: "utf8" });
          if (result.status !== 0) throw new Error(result.error?.message || result.stderr || "索引生成失败");
        };
        let previousSrc: string | undefined;
        try { previousSrc = realpathSync(join(root, "proj")); } catch { /* unlinked */ }
        runtime.switching = true;
        try {
          linkFilmProject(root, film.srcDir);
          writeIndex();
          const proxyRoots = resolveActiveProxyRoots(root);
          triggerPreviewProxiesBackground(proxyRoots.publicDir, proxyRoots.projectKey);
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
