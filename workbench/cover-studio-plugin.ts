import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { writeFileAtomic } from "../tools/shared/fs-clean.mjs";
import { dispatchSilentHarvest } from "../tools/taste-engine/dispatch-async.mjs";
import { isAllowedOrigin } from "./export-library-plugin.ts";
import { activeFilmId, getFilm } from "./scripts/film-delivery.mjs";
import { getTopic, listTopics } from "./scripts/topics.mjs";
import {
  DEFAULT_DISCLAIMER,
  PLATFORMS,
  PLATFORM_MAP,
  renderPlatformMarkdown,
  renderWechatArticleMarkdown,
  validatePublishPackage,
  writePublishPackage,
} from "./scripts/cover-package.mjs";

const MAX_BODY = 64 * 1024 * 1024;

export function readRequestBody(req: IncomingMessage, maxBytes = MAX_BODY): Promise<string> {
  return new Promise((resolveBody, rejectBody) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      chunks.length = 0;
      rejectBody(err);
    };
    req.on("data", (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buf.length;
      if (size > maxBytes) {
        req.destroy();
        fail(new Error(`请求体超过 ${Math.round(maxBytes / (1024 * 1024))}MB 限制`));
        return;
      }
      chunks.push(buf);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolveBody(Buffer.concat(chunks).toString("utf8"));
    });
    req.on("aborted", () => fail(new Error("客户端已中断请求")));
    req.on("error", (err) => fail(err instanceof Error ? err : new Error(String(err))));
  });
}

function sendJson(res: ServerResponse, status: number, data: unknown) {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}

function safeReadJson(file: string): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function decodeDataUrl(dataUrl: string): Buffer | null {
  const m = String(dataUrl || "").match(/^data:image\/(?:png|jpeg|jpg|webp);base64,(.+)$/i);
  if (!m) return null;
  return Buffer.from(m[1], "base64");
}

export function coverStudioPlugin(root: string): Plugin {
  return {
    name: "wb-cover-studio",
    configureServer(server) {
      server.middlewares.use("/api/cover-studio", (req, res) => {
        const parsed = new URL(req.url ?? "/", "http://localhost");
        const route = parsed.pathname;

        const resolveActiveTopicId = (): string | null => {
          const aid = activeFilmId(root);
          const film = aid ? getFilm(root, aid) : null;
          return film?.topicId ?? null;
        };

        if (req.method === "GET" && route === "/topics") {
          const activeTopicId = resolveActiveTopicId();
          const topics = listTopics(root)
            .filter((t): t is NonNullable<typeof t> => Boolean(t))
            .map((t) => {
            const packDir = join(t.dir, "交付包");
            const savedPlatforms: Record<string, boolean> = {};
            let allCoversCommitted = true;
            for (const spec of PLATFORMS) {
              const pDir = join(packDir, spec.dir);
              const hasCoverState = existsSync(join(pDir, "state.json"));
              savedPlatforms[spec.id] = hasCoverState || existsSync(join(pDir, "发布信息.json"));
              if (!hasCoverState) allCoversCommitted = false;
            }
            return {
              id: t.id,
              title: t.title,
              hasPackage: existsSync(join(packDir, "package.json")),
              hasSrt: existsSync(join(t.dir, "文案", "subtitles.srt")),
              savedPlatforms,
              allCoversCommitted,
            };
          });
          return sendJson(res, 200, { activeTopicId, topics, platforms: PLATFORMS });
        }

        if (req.method === "GET" && route === "/package") {
          const topicId = parsed.searchParams.get("topicId") || resolveActiveTopicId() || "";
          const topic = getTopic(root, topicId);
          if (!topic) return sendJson(res, 404, { error: "选题不存在" });

          const packDir = join(topic.dir, "交付包");
          const pkg = safeReadJson(join(packDir, "package.json")) ?? {
            schemaVersion: 2,
            topicId: topic.id,
            topicTitle: topic.title,
            disclaimer: DEFAULT_DISCLAIMER,
            platforms: {},
          };

          const hasSrt = existsSync(join(topic.dir, "文案", "subtitles.srt"));
          const mergedPlatforms: Record<string, unknown> = {};
          const rawPlats = (pkg.platforms as Record<string, Record<string, unknown>>) || {};

          for (const spec of PLATFORMS) {
            const pDir = join(packDir, spec.dir);
            const savedInfo = safeReadJson(join(pDir, "发布信息.json"));
            const savedState = safeReadJson(join(pDir, "state.json"));
            const base = { ...(rawPlats[spec.id] || {}), ...(savedInfo || {}) };

            const savedAssets: Record<string, string> = {};
            for (const ratioKey of ["3x4", "9x16", "16x9"]) {
              const rawName = `底图_${ratioKey}.png`;
              if (existsSync(join(pDir, rawName))) {
                savedAssets[ratioKey] = `/api/cover-studio/asset?topicId=${encodeURIComponent(topic.id)}&platform=${spec.id}&file=${encodeURIComponent(rawName)}`;
              }
            }
            const ytHasSrt = spec.id === "youtube" && (existsSync(join(pDir, "subtitles.srt")) || hasSrt);
            mergedPlatforms[spec.id] = {
              ...base,
              name: spec.name,
              defaultRatios: spec.defaultRatios,
              titleMax: spec.titleMax,
              ...(ytHasSrt ? { subtitleFile: "subtitles.srt", subtitleUrl: `/api/cover-studio/asset?topicId=${encodeURIComponent(topic.id)}&platform=youtube&file=subtitles.srt` } : {}),
              _state: savedState,
              _savedAssets: savedAssets,
              _saved: Boolean(savedInfo || savedState),
            };
          }

          return sendJson(res, 200, {
            topic: { id: topic.id, title: topic.title, hasSrt },
            package: { ...pkg, platforms: mergedPlatforms },
            platforms: PLATFORMS,
          });
        }

        if (req.method === "GET" && route === "/asset") {
          const topicId = parsed.searchParams.get("topicId") || "";
          const platId = parsed.searchParams.get("platform") || "";
          const file = basename(parsed.searchParams.get("file") || "");
          const topic = getTopic(root, topicId);
          const spec = PLATFORM_MAP[platId];
          if (!topic || !spec || !file || !/^(?:底图|封面)_(?:3x4|9x16|16x9)\.png$|^subtitles\.srt$/.test(file)) {
            return sendJson(res, 404, { error: "资产不存在" });
          }
          let full = join(topic.dir, "交付包", spec.dir, file);
          if (!existsSync(full) && file === "subtitles.srt") {
            full = join(topic.dir, "文案", "subtitles.srt");
          }
          if (!existsSync(full)) return sendJson(res, 404, { error: "文件不存在" });
          const st = statSync(full);
          const etag = `W/"${st.size}-${Math.round(st.mtimeMs)}"`;
          if (req.headers["if-none-match"] === etag) {
            res.statusCode = 304;
            res.setHeader("ETag", etag);
            res.end();
            return;
          }
          res.statusCode = 200;
          res.setHeader("Content-Type", file.endsWith(".srt") ? "text/plain; charset=utf-8" : "image/png");
          res.setHeader("ETag", etag);
          res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
          res.end(readFileSync(full));
          return;
        }

        if (req.method !== "POST") return sendJson(res, 405, { error: "method" });
        if (!isAllowedOrigin(req)) return sendJson(res, 403, { error: "origin" });

        void (async () => {
          try {
            const raw = await readRequestBody(req);
            const data = raw ? JSON.parse(raw) : {};

            if (route === "/package") {
              const topic = getTopic(root, String(data.topicId || ""));
              if (!topic) return sendJson(res, 404, { error: "选题不存在" });
              const result = writePublishPackage(topic.dir, data.package);
              return sendJson(res, 200, result);
            }

            if (route === "/save-platform") {
              const topic = getTopic(root, String(data.topicId || ""));
              const spec = PLATFORM_MAP[String(data.platformId || "")];
              if (!topic || !spec) return sendJson(res, 400, { error: "无效的选题或平台" });

              const packDir = join(topic.dir, "交付包");
              const pDir = join(packDir, spec.dir);
              mkdirSync(pDir, { recursive: true });

              const info = (data.publishInfo || {}) as Record<string, unknown>;
              const pkg = safeReadJson(join(packDir, "package.json")) ?? {
                schemaVersion: 2,
                topicId: topic.id,
                topicTitle: topic.title,
                disclaimer: DEFAULT_DISCLAIMER,
                platforms: {},
              };
              const disclaimer = String(data.disclaimer || pkg.disclaimer || DEFAULT_DISCLAIMER);

              // Enforce title hard limit before writing (Unicode code-point length)
              const title = String(info.title || "").trim();
              const titleLen = Array.from(title).length;
              if (titleLen > spec.titleMax) {
                return sendJson(res, 400, { error: `${spec.name} 标题超过 ${spec.titleMax} 字硬上限（当前 ${titleLen} 字）` });
              }

              // Sync YouTube SRT if available
              const srtSrc = join(topic.dir, "文案", "subtitles.srt");
              if (spec.id === "youtube" && existsSync(srtSrc)) {
                copyFileSync(srtSrc, join(pDir, "subtitles.srt"));
                info.subtitleFile = "subtitles.srt";
              }

              const writtenFiles: string[] = [];
              const covers = Array.isArray(data.covers) ? data.covers : [];
              for (const item of covers) {
                const ratioKey = String(item?.ratio || "").replace(":", "x");
                if (!/^(?:3x4|9x16|16x9)$/.test(ratioKey)) continue;
                const buf = decodeDataUrl(String(item?.dataUrl || ""));
                if (!buf) continue;
                const fname = `封面_${ratioKey}.png`;
                writeFileAtomic(join(pDir, fname), buf);
                writtenFiles.push(fname);
              }

              const clearedRatios = Array.isArray(data.clearedRatios) ? data.clearedRatios : [];
              for (const ratioRaw of clearedRatios) {
                const ratioKey = String(ratioRaw || "").replace(":", "x");
                if (!/^(?:3x4|9x16|16x9)$/.test(ratioKey)) continue;
                const basePath = join(pDir, `底图_${ratioKey}.png`);
                if (existsSync(basePath)) {
                  try {
                    rmSync(basePath, { force: true });
                  } catch (rmErr) {
                    server.config.logger.warn(
                      `[cover-studio] 清理旧底图失败 (${basePath}): ${rmErr instanceof Error ? rmErr.message : String(rmErr)}`,
                    );
                  }
                }
              }

              const baseImages = (data.baseImages || {}) as Record<string, string>;
              for (const [ratioRaw, dataUrl] of Object.entries(baseImages)) {
                const ratioKey = ratioRaw.replace(":", "x");
                if (!/^(?:3x4|9x16|16x9)$/.test(ratioKey)) continue;
                const buf = decodeDataUrl(dataUrl);
                if (!buf) continue;
                const fname = `底图_${ratioKey}.png`;
                writeFileAtomic(join(pDir, fname), buf);
                writtenFiles.push(fname);
              }

              const existingPlatforms = (pkg.platforms && typeof pkg.platforms === "object")
                ? (pkg.platforms as Record<string, Record<string, unknown>>)
                : {};
              const mergedPlatformInfo: Record<string, unknown> = {
                ...(existingPlatforms[spec.id] || {}),
                ...info,
              };
              const updatedPkg = {
                ...pkg,
                schemaVersion: (pkg.schemaVersion as number) || 2,
                topicId: String(pkg.topicId || topic.id),
                topicTitle: String(pkg.topicTitle || topic.title),
                disclaimer,
                updatedAt: new Date().toISOString(),
                platforms: {
                  ...existingPlatforms,
                  [spec.id]: mergedPlatformInfo,
                },
              };
              writeFileAtomic(join(packDir, "package.json"), JSON.stringify(updatedPkg, null, 2) + "\n", "utf8");
              writeFileAtomic(join(pDir, "发布信息.json"), JSON.stringify({ ...mergedPlatformInfo, disclaimer }, null, 2) + "\n", "utf8");
              writeFileAtomic(join(pDir, "发布信息.md"), renderPlatformMarkdown(spec, mergedPlatformInfo, updatedPkg), "utf8");
              writtenFiles.push("发布信息.json", "发布信息.md", "../package.json");

              if (spec.needArticle) {
                writeFileAtomic(join(pDir, "文章.md"), renderWechatArticleMarkdown(info, updatedPkg), "utf8");
                writtenFiles.push("文章.md");
              }

              if (
                (spec.id === "bilibili" || spec.id === "youtube") &&
                Array.isArray(info.chapters) &&
                info.chapters.length > 0
              ) {
                const chaptersText =
                  info.chapters
                    .map((c: unknown) => {
                      if (typeof c === "string") return c.trim();
                      if (c && typeof c === "object") {
                        const row = c as Record<string, unknown>;
                        const ts = String(row.time || row.timestamp || row.at || "").trim();
                        const lbl = String(row.title || row.label || "").trim();
                        return [ts, lbl].filter(Boolean).join(" ");
                      }
                      return "";
                    })
                    .filter(Boolean)
                    .join("\n") + "\n";
                if (chaptersText.trim()) {
                  writeFileAtomic(join(pDir, "chapters.txt"), chaptersText, "utf8");
                  writtenFiles.push("chapters.txt");
                }
              }

              if (data.state && typeof data.state === "object") {
                writeFileAtomic(join(pDir, "state.json"), JSON.stringify(data.state, null, 2) + "\n", "utf8");
                writtenFiles.push("state.json");
              }

              const validation = validatePublishPackage(updatedPkg);
              dispatchSilentHarvest({
                event: "save-platform",
                topicDir: topic.dir,
                platformId: spec.id,
                title: String(info.title || ""),
                mood: String(((data.state || {}) as Record<string, unknown>).sceneMood || ""),
              });
              return sendJson(res, 200, { ok: true, dir: pDir, writtenFiles, validation });
            }

            if (route === "/save-png") {
              const topic = getTopic(root, String(data.topicId || ""));
              const spec = PLATFORM_MAP[String(data.platformId || "")];
              if (!topic || !spec) return sendJson(res, 400, { error: "无效的选题或平台" });
              const ratioKey = String(data.ratio || "").replace(":", "x");
              if (!/^(?:3x4|9x16|16x9)$/.test(ratioKey)) {
                return sendJson(res, 400, { error: "无效的画幅比例" });
              }
              const buf = decodeDataUrl(String(data.dataUrl || ""));
              if (!buf) return sendJson(res, 400, { error: "无效的 PNG 数据" });

              const pDir = join(topic.dir, "交付包", spec.dir);
              mkdirSync(pDir, { recursive: true });
              const filename = `封面_${ratioKey}.png`;
              const filePath = join(pDir, filename);
              writeFileAtomic(filePath, buf);
              return sendJson(res, 200, { ok: true, filePath, filename, dir: pDir });
            }

            if (route === "/reveal") {
              const topic = getTopic(root, String(data.topicId || ""));
              if (!topic) return sendJson(res, 404, { error: "选题不存在" });
              const spec = PLATFORM_MAP[String(data.platformId || "")];
              const target = spec ? join(topic.dir, "交付包", spec.dir) : join(topic.dir, "交付包");
              mkdirSync(target, { recursive: true });
              const resolved = resolve(target);
              if (process.platform === "darwin") {
                const child = spawn("open", [resolved], { detached: true, stdio: "ignore" });
                child.on("error", () => {});
                child.unref();
              } else if (process.platform === "win32") {
                const child = spawn("explorer", [resolved], { detached: true, stdio: "ignore" });
                child.on("error", () => {});
                child.unref();
              }
              return sendJson(res, 200, { ok: true, path: resolved });
            }

            return sendJson(res, 404, { error: "notFound" });
          } catch (err) {
            return sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
          }
        })();
      });
    },
  };
}
