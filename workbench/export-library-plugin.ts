import { spawn, spawnSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import type { IncomingMessage } from "node:http";
import type { Plugin } from "vite";
import { buildSrtFromCaptions } from "../tools/narration/prepare.mjs";
import { evaluateArchiveGate } from "../tools/qa/archive-gate.mjs";
import { writeFileAtomic } from "../tools/shared/fs-clean.mjs";
import { activeFilmId, archiveFilm, linkFilmProject, markFilmFinalized, resolveProjectRoot, unmarkFilmFinalized } from "./scripts/film-delivery.mjs";
import { createRenderQueue, deleteSavedFinal, listArchivedFinals, listFinals, readExportHistory, readSavedFinalByTopic, saveFinal } from "./scripts/render-queue.mjs";
import { createTopic, getTopic, topicsRoot } from "./scripts/topics.mjs";
import type { ProjectRuntime } from "./film-library-plugin.ts";

const queues = (globalThis as typeof globalThis & {
  shotcraftRenderQueues?: Map<string, ReturnType<typeof createRenderQueue>>;
}).shotcraftRenderQueues ??= new Map();

const MAX_BODY_BYTES = 32 * 1024 * 1024;

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function isLoopbackHostHeader(rawHost: string): boolean {
  try {
    const parsed = new URL(`http://${rawHost}`);
    return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function isAllowedOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (!origin || typeof origin !== "string" || !host || typeof host !== "string") return false;
  const trimmedHost = host.trim();
  if (!isLoopbackHostHeader(trimmedHost)) return false;
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }
  if (parsedOrigin.protocol !== "http:" && parsedOrigin.protocol !== "https:") return false;
  if (!LOOPBACK_HOSTS.has(parsedOrigin.hostname.toLowerCase())) return false;
  return parsedOrigin.host.toLowerCase() === trimmedHost.toLowerCase();
}

function revealInFileManager(filePath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let cmd: string;
    let args: string[];
    if (process.platform === "darwin") {
      cmd = "open";
      args = ["-R", filePath];
    } else if (process.platform === "win32") {
      cmd = "explorer.exe";
      args = [`/select,${filePath}`];
    } else {
      cmd = "xdg-open";
      args = [dirname(filePath)];
    }
    const child = spawn(cmd, args, { stdio: "ignore", detached: true });
    let settled = false;
    child.once("error", (err) => {
      if (!settled) { settled = true; reject(err); }
    });
    child.once("spawn", () => {
      child.unref();
      if (!settled) { settled = true; resolve(); }
    });
  });
}

export function exportLibraryPlugin(root: string, runtime: ProjectRuntime): Plugin {
  const existingQueue = queues.get(root);
  let queue: ReturnType<typeof createRenderQueue>;
  if (existingQueue?.isRunning()) {
    queue = existingQueue;
  } else {
    existingQueue?.dispose?.();
    queue = createRenderQueue(root);
  }
  queues.set(root, queue);
  runtime.rendering = queue.isRunning;
  return {
    name: "wb-export-library",
    configureServer(server) {
      server.middlewares.use("/api/export-library", (req, res) => {
        const send = (status: number, data: unknown) => {
          if (res.writableEnded) return;
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          res.end(JSON.stringify(data));
        };
        const route = (req.url ?? "/").split("?")[0];
        if (req.method === "GET" && (route === "/" || route === "")) {
          return send(200, {
            saved: listFinals(root),
            archived: listArchivedFinals(root),
            batch: queue.status(),
            history: readExportHistory(root),
          });
        }
        if (req.method !== "POST" || !isAllowedOrigin(req)) {
          return send(403, { error: "请求来源不受支持" });
        }
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        let oversized = false;
        req.on("data", (chunk: Buffer | string) => {
          if (oversized) return;
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          totalBytes += buf.length;
          if (totalBytes > MAX_BODY_BYTES) {
            oversized = true;
            chunks.length = 0;
            send(413, { error: "定稿文件超过大小限制" });
            req.destroy();
            return;
          }
          chunks.push(buf);
        });
        req.on("end", () => {
          if (oversized || res.writableEnded) return;
          const raw = chunks.length ? Buffer.concat(chunks).toString("utf8") : "";
          const activeId = activeFilmId(root);
          void (async () => {
            try {
              const data = raw ? JSON.parse(raw) : {};
              if (route === "/topics") return send(201, createTopic(root, data.title));
              if (route === "/save") {
                if (runtime.switching) return send(409, { error: "请等待选题切换完成" });
                const snapshot = saveFinal(root, activeId, data.filmId, data.project, data.expectedSource);
                // Sync updated subtitles.srt to 文案/ and 交付包/YouTube/ so external SRT never drifts from saved draft.
                try {
                  const tracks = Array.isArray(data.project?.tracks) ? data.project.tracks : [];
                  const capCues = tracks
                    .filter((t: { hidden?: boolean; kind?: string }) => !t.hidden)
                    .flatMap((t: { kind?: string; clips?: Array<{ cardId?: string; start?: number; duration?: number; props?: { text?: string } }> }) =>
                      (t.clips ?? [])
                        .filter((c) => t.kind === "caption" || String(c.cardId || "").startsWith("proj:caption:") || c.cardId === "inkpress-caption")
                        .map((c) => ({ from: Number(c.start || 0), duration: Number(c.duration || 1), text: String(c.props?.text || "") })),
                    )
                    .filter((c: { text: string }) => c.text.trim())
                    .sort((a: { from: number }, b: { from: number }) => a.from - b.from);
                  if (capCues.length > 0 && snapshot.topicId) {
                    const srt = buildSrtFromCaptions(capCues, Number(data.project?.fps || 30));
                    const topicDir = join(topicsRoot(root), snapshot.topicId);
                    const copyDir = join(topicDir, "文案");
                    if (existsSync(copyDir)) writeFileAtomic(join(copyDir, "subtitles.srt"), srt, "utf8");
                    const ytDir = join(topicDir, "交付包", "YouTube");
                    if (existsSync(ytDir)) writeFileAtomic(join(ytDir, "subtitles.srt"), srt, "utf8");
                  }
                } catch (srtErr) {
                  server.config.logger.warn(
                    `[export-library] 同步 subtitles.srt 失败 (topic=${snapshot.topicId}): ${srtErr instanceof Error ? srtErr.message : String(srtErr)}`,
                  );
                }
                if (typeof data.filmId === "string" && data.filmId) {
                  try { markFilmFinalized(root, data.filmId); } catch { /* non-fatal */ }
                }
                return send(200, { alreadySaved: false, topicId: snapshot.topicId, savedAt: snapshot.savedAt });
              }
              if (route === "/batch") {
                if (runtime.switching || queue.isRunning()) return send(409, { error: "工程正在切换或已有渲染任务" });
                return send(202, {
                  batch: queue.start(data.ids, {
                    dual: true,
                    includeNoBgm: Boolean(data.includeNoBgm),
                  }),
                });
              }
              if (route === "/reopen") {
                if (runtime.switching || queue.isRunning()) return send(409, { error: "工程正在切换或已有渲染任务" });
                const topicId = typeof data.topicId === "string" ? data.topicId : "";
                const found = readSavedFinalByTopic(root, topicId);
                if (!found) return send(404, { error: "找不到该选题的定稿文件" });
                const needSwitch = activeId !== found.film.id;
                if (needSwitch) {
                  const writeIndex = () => {
                    const idx = spawnSync(process.execPath, [join(root, "scripts", "gen-index.mjs"), "--project-only"], { cwd: root, encoding: "utf8" });
                    if (idx.status !== 0) throw new Error(idx.error?.message || idx.stderr || "索引生成失败");
                  };
                  let previousSrc: string | undefined;
                  try { previousSrc = realpathSync(join(root, "proj")); } catch { /* unlinked */ }
                  runtime.switching = true;
                  try {
                    linkFilmProject(root, found.film.srcDir);
                    writeIndex();
                  } catch (err) {
                    if (previousSrc) {
                      try { linkFilmProject(root, previousSrc); writeIndex(); }
                      catch (restoreErr) { server.config.logger.error(String(restoreErr)); }
                    }
                    runtime.switching = false;
                    throw err;
                  }
                  try { unmarkFilmFinalized(root, found.film.id); } catch { /* non-fatal */ }
                  send(202, { topicId, filmId: found.film.id, project: found.saved.project, switching: true });
                  setTimeout(() => {
                    server.restart().catch((err) => server.config.logger.error(String(err)))
                      .finally(() => { runtime.switching = false; });
                  }, 75);
                  return;
                }
                try { unmarkFilmFinalized(root, found.film.id); } catch { /* non-fatal */ }
                return send(200, { topicId, filmId: found.film.id, project: found.saved.project, switching: false });
              }
              if (route === "/delete-final") {
                if (runtime.switching || queue.isRunning()) return send(409, { error: "工程正在切换或已有渲染任务" });
                const topicId = typeof data.topicId === "string" ? data.topicId.trim() : "";
                if (!topicId) return send(400, { error: "缺少 topicId" });
                const removed = deleteSavedFinal(root, topicId);
                if (!removed) return send(404, { error: "找不到该选题的定稿记录" });
                return send(200, {
                  deleted: true,
                  topicId,
                  saved: listFinals(root),
                  archived: listArchivedFinals(root),
                });
              }
              if (route === "/render-direct") {
                if (runtime.switching || queue.isRunning()) return send(409, { error: "工程正在切换或已有渲染任务" });
                return send(202, {
                  batch: queue.startDirect(data.project, {
                    noBgm: Boolean(data.noBgm),
                    scale: data.scale === 2 ? 2 : 1,
                  }),
                });
              }
              if (route === "/archive-current") {
                if (runtime.switching || queue.isRunning()) return send(409, { error: "工程正在切换或已有渲染任务" });
                let srcDir: string;
                try { srcDir = realpathSync(join(root, "proj")); }
                catch { return send(400, { error: "当前未链接外部成片工程，请先用 open.mjs 链接工程或使用直接渲染" }); }
                const projectDir = resolveProjectRoot(srcDir);
                let archiveOpts: { gateOverridden?: boolean; overrideReason?: string; gateError?: string | null } = {};
                if (data.forceArchive === true) {
                  const reason = typeof data.reason === "string" ? data.reason.trim() : "";
                  if (Array.from(reason).length < 6) {
                    return send(400, { error: "强制归档必须提供不少于 6 个字的理由（reason）" });
                  }
                  const gate = evaluateArchiveGate(projectDir, srcDir, { mode: "deliver" });
                  archiveOpts = {
                    gateOverridden: true,
                    overrideReason: reason,
                    gateError: gate.ok ? null : (gate.error ?? null),
                  };
                } else {
                  const gate = evaluateArchiveGate(projectDir, srcDir, { mode: "deliver" });
                  if (!gate.ok) {
                    return send(409, { error: gate.error || "归档前置 QA 门禁未通过" });
                  }
                }
                const entry = archiveFilm(root, projectDir, srcDir, typeof data.title === "string" ? data.title : undefined, archiveOpts);
                const writeIndex = () => {
                  const idx = spawnSync(process.execPath, [join(root, "scripts", "gen-index.mjs"), "--project-only"], { cwd: root, encoding: "utf8" });
                  if (idx.status !== 0) throw new Error(idx.error?.message || idx.stderr || "索引生成失败");
                };
                runtime.switching = true;
                try {
                  linkFilmProject(root, join(topicsRoot(root), entry.topicId ?? "", "交付", entry.id, "project", entry.sourceDir));
                  writeIndex();
                } catch (err) {
                  try { linkFilmProject(root, srcDir); writeIndex(); }
                  catch (restoreErr) { server.config.logger.error(String(restoreErr)); }
                  runtime.switching = false;
                  throw err;
                }
                send(202, { filmId: entry.id, title: entry.title });
                setTimeout(() => {
                  server.restart().catch((err) => server.config.logger.error(String(err)))
                    .finally(() => { runtime.switching = false; });
                }, 75);
                return;
              }
              if (route === "/cancel") {
                return send(200, { cancelled: queue.cancel(), batch: queue.status() });
              }
              if (route === "/reveal") {
                const job = queue.status()?.jobs.find((item: { id: string; status: string }) => item.id === data.id && item.status === "done");
                let filePath: string | null = null;
                if (job?.outputPath && typeof job.outputPath === "string") {
                  filePath = job.outputPath;
                } else if (job?.output) {
                  const topic = getTopic(root, job.topicId);
                  if (topic) filePath = join(topic.dir, "成片", job.output);
                } else if (typeof data.topicId === "string" && data.topicId) {
                  const topic = getTopic(root, data.topicId);
                  if (topic) filePath = join(topic.dir, "成片");
                  else if (data.topicId === "直出成片") filePath = join(topicsRoot(root), "直出成片");
                }
                if (!filePath || !existsSync(filePath)) return send(404, { error: "找不到成片文件" });
                try {
                  await revealInFileManager(filePath);
                  return send(200, { ok: true });
                } catch (err) {
                  server.config.logger.error(String(err));
                  return send(500, { error: `无法在文件管理器中打开：${err instanceof Error ? err.message : String(err)}` });
                }
              }
              return send(404, { error: "找不到接口" });
            } catch (error) {
              return send(400, { error: error instanceof Error ? error.message : String(error) });
            }
          })();
        });
      });
    },
  };
}
