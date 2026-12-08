import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { runPostRenderQa } from "../../tools/qa/post-render-qa.mjs";
import { mediaToolEnv, validateNarrationProject } from "../../tools/narration/audio-assets.mjs";
import { getFilm, resolveProjectPublicDir } from "./film-delivery.mjs";
import { listTopics, readJson, topicsRoot, writeJson } from "./topics.mjs";

const savedFile = (topic) => join(topic.dir, "定稿.json");
const historyFile = (wb) => join(wb, ".export-history.json");
const DEFAULT_RENDER_TIMEOUT_MS = 15 * 60 * 1000;

function scanExportedTopicsFallback(wb) {
  const out = [];
  for (const topic of listTopics(wb)) {
    const saved = readJson(savedFile(topic));
    if (!saved?.exportedAt) continue;
    const outDir = join(topic.dir, "成片");
    if (!existsSync(outDir)) continue;
    const mp4s = readdirSync(outDir)
      .filter((f) => f.endsWith(".mp4") && !f.startsWith("._"))
      .sort();
    if (!mp4s.length) continue;
    const jobs = mp4s.map((file) => {
      const qa = readJson(join(outDir, file.replace(/\.mp4$/, ".qa.json")));
      const is4k = /_4K_/i.test(file);
      const is60 = /_60fps/i.test(file);
      const isNoBgm = /_无BGM/i.test(file);
      const tag = `${is4k ? "4K" : "1080P"} ${is60 ? "60fps" : "30fps"}${isNoBgm ? " 无BGM" : ""}`;
      return {
        id: `${topic.id}:${file}`,
        topicId: topic.id,
        title: `${topic.title} [${tag}]`,
        status: "done",
        progress: 1,
        output: file,
        outputPath: join(outDir, file),
        ...(qa ? { qa: { ok: Boolean(qa.ok), warnings: qa.warnings || [], blockers: qa.blockers || [] } } : {}),
      };
    });
    out.push({ topicId: topic.id, title: topic.title, exportedAt: saved.exportedAt, jobs });
  }
  return out.sort((a, b) => String(b.exportedAt).localeCompare(String(a.exportedAt))).slice(0, 3);
}

export function readExportHistory(wb) {
  const raw = readJson(historyFile(wb));
  const list = Array.isArray(raw) ? raw.slice(0, 3) : [];
  if (list.length > 0) return list;
  return scanExportedTopicsFallback(wb);
}

function recordExportHistory(wb, record) {
  const prev = readExportHistory(wb).filter((item) => item?.topicId !== record.topicId);
  writeJson(historyFile(wb), [record, ...prev].slice(0, 3));
}

function isValidProjectShape(project) {
  return Boolean(
    project
    && Array.isArray(project.tracks)
    && project.tracks.every((track) => Array.isArray(track?.clips))
    && project.tracks.some((track) => !track.hidden && track.clips.length)
    && [project.fps, project.width, project.height].every((n) => Number.isFinite(n) && n > 0),
  );
}

function stripBgmTracks(project) {
  return {
    ...project,
    tracks: (project.tracks ?? []).map((track) => {
      if (track.kind === "bgm") return { ...track, hidden: true };
      const clips = (track.clips ?? []).filter((clip) => clip.audioRole !== "bgm");
      return { ...track, clips };
    }),
  };
}

export function saveFinal(wb, activeId, filmId, project, expectedSource) {
  const film = filmId && activeId === filmId ? getFilm(wb, filmId) : null;
  const topic = film && listTopics(wb).find(({ id }) => id === film.topicId);
  if (!topic || !project?.source || !isValidProjectShape(project)) {
    throw new Error("请先从成片库导入该选题，再保存定稿");
  }
  if (typeof expectedSource === "string" && expectedSource && project.source !== expectedSource) {
    throw new Error("当前时间轴来源与已激活成片不一致，已拦截跨选题覆写");
  }
  const snapshot = { topicId: topic.id, filmId, savedAt: new Date().toISOString(), project };
  writeJson(savedFile(topic), snapshot);
  return snapshot;
}

const REALTIME_CARD_IDS = new Set(["audio-clip", "video-clip", "image-clip"]);

function convertProjectFps(project, targetFps) {
  if (!targetFps || project.fps === targetFps) return project;
  const ratio = targetFps / project.fps;
  return {
    ...project,
    fps: targetFps,
    tracks: (project.tracks ?? []).map((track) => ({
      ...track,
      clips: (track.clips ?? []).map((c) => {
        const realtime = REALTIME_CARD_IDS.has(c.cardId);
        const next = {
          ...c,
          start: Math.max(0, Math.round(c.start * ratio)),
          duration: Math.max(2, Math.round(c.duration * ratio)),
        };
        if (realtime) {
          next.inOffset = Math.max(0, Math.round((c.inOffset || 0) * ratio));
          if (Array.isArray(c.voiceLevels) && c.voiceLevels.length) {
            if (ratio === 2) {
              next.voiceLevels = c.voiceLevels.flatMap((v) => [v, v]);
            } else if (ratio === 0.5) {
              const half = [];
              for (let i = 0; i < c.voiceLevels.length; i += 2) {
                half.push(Math.max(c.voiceLevels[i] ?? 0, c.voiceLevels[i + 1] ?? 0));
              }
              next.voiceLevels = half;
            } else {
              next.voiceLevels = Array.from({ length: Math.max(1, Math.round(c.voiceLevels.length * ratio)) }, (_, i) =>
                c.voiceLevels[Math.min(c.voiceLevels.length - 1, Math.floor(i / ratio))],
              );
            }
          }
        } else {
          next.speed = Number((((c.speed ?? 1) / ratio)).toFixed(6));
        }
        return next;
      }),
    })),
  };
}

function readFinal(wb, topic) {
  const saved = readJson(savedFile(topic));
  if (!saved || saved.topicId !== topic.id || typeof saved.savedAt !== "string") return null;
  if (saved.exportedAt) return null;
  const film = getFilm(wb, saved.filmId);
  if (film?.topicId !== topic.id || !saved.project?.tracks) return null;
  return { saved, film, topic };
}

function markTopicExported(topicDir, expectedSavedAt) {
  if (!topicDir) return;
  const file = join(topicDir, "定稿.json");
  const saved = readJson(file);
  if (!saved || (expectedSavedAt && saved.savedAt !== expectedSavedAt)) return;
  writeJson(file, { ...saved, exportedAt: new Date().toISOString() });
}

export function listFinals(wb) {
  return listTopics(wb).flatMap((topic) => {
    const final = readFinal(wb, topic);
    return final ? [{ topicId: topic.id, title: final.film.title, savedAt: final.saved.savedAt }] : [];
  }).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

function renderAssets(wb, source, publicDir) {
  mkdirSync(publicDir, { recursive: true });
  const projectPublic = source ? resolveProjectPublicDir(source) : null;
  const copy = (from, name) => {
    const target = join(publicDir, name);
    if (existsSync(from) && !existsSync(target)) {
      mkdirSync(dirname(target), { recursive: true });
      cpSync(from, target, { recursive: true, dereference: true });
    }
  };
  if (projectPublic && existsSync(projectPublic)) {
    cpSync(projectPublic, publicDir, { recursive: true, dereference: true });
  }
  copy(join(wb, "..", "assets/audio/bgm"), "bgmlib");
  copy(join(wb, "..", "demos/_legacy/_textures"), "legacy-textures");
  if (!existsSync(join(publicDir, "textures", "live"))) {
    copy(join(wb, "..", "demos/_textures"), "textures/live");
  }
}

function runRemotion(wb, srcDir, temporary, publicDir, propsFile, job, launch, state, timeoutMs, scale = 1) {
  return new Promise((resolve) => {
    const tail = [];
    let settled = false;
    let timer = null;
    const finish = (err) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      state.activeChild = null;
      resolve(err);
    };
    const onChunk = (chunk) => {
      const lines = String(chunk).replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").split(/[\r\n]+/).map((line) => line.trim()).filter(Boolean);
      for (const line of lines) {
        tail.push(line);
        if (tail.length > 30) tail.shift();
        job.lastLine = line;
        const matches = [...line.matchAll(/Rendered\s+(\d+)\/(\d+)/g)];
        const last = matches[matches.length - 1];
        if (last && Number(last[2])) job.progress = Math.min(1, Number(last[1]) / Number(last[2]));
      }
    };
    try {
      const env = { ...mediaToolEnv(process.env) };
      if (srcDir) env.SHOTCRAFT_RENDER_SOURCE_DIR = srcDir;
      const cliArgs = [
        join(wb, "node_modules", "@remotion", "cli", "remotion-cli.js"),
        "render", "src/remotion/index.ts", "Main", temporary, `--props=${propsFile}`, `--public-dir=${publicDir}`,
      ];
      if (scale === 2) {
        cliArgs.push("--scale=2", "--concurrency=2");
      }
      const child = launch(process.execPath, cliArgs, { cwd: wb, env });
      state.activeChild = child;
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          try { child.kill("SIGTERM"); } catch { /* ignore */ }
          finish({
            code: "renderFailed",
            details: `渲染超时（超过 ${Math.round(timeoutMs / 1000)}s），已自动终止`,
            ...(tail.length ? { logTail: [...tail] } : {}),
          });
        }, timeoutMs);
        timer.unref?.();
      }
      child.stdout?.on("data", onChunk);
      child.stderr?.on("data", onChunk);
      child.once("error", (error) => finish({ code: "spawnFailed", details: error.message, ...(tail.length ? { logTail: [...tail] } : {}) }));
      child.once("close", (code, signal) => {
        if (state.cancelled) {
          return finish({ code: "renderFailed", details: "已手动取消" });
        }
        if (code === 0) return finish(null);
        const detail = tail.find((line) => line.includes("Error")) || job.lastLine
          || (signal ? `Remotion terminated by ${signal}` : `Remotion exited with code ${code}`);
        return finish({ code: "renderFailed", details: detail, ...(tail.length ? { logTail: [...tail] } : {}) });
      });
    } catch (error) {
      finish({ code: "spawnFailed", details: error.message, logTail: [...tail] });
    }
  });
}

function sanitizeFilenamePart(text, maxLen = 40) {
  return String(text || "")
    .replace(/[\\/:*?"<>|\r\n]+/g, "")
    .replace(/\s+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLen);
}

function buildReadableFilename(outputDir, { prefix, baseTitle, scale, fps, noBgm }) {
  const safePrefix = sanitizeFilenamePart(prefix, 32);
  const safeTitle = sanitizeFilenamePart(baseTitle, 40);
  const resLabel = scale === 2 ? "4K" : "1080P";
  const fpsLabel = `${Math.round(Number(fps) || 30)}fps`;
  const parts = [];
  if (safePrefix) parts.push(safePrefix);
  if (safeTitle && safeTitle !== safePrefix) parts.push(safeTitle);
  parts.push(resLabel, fpsLabel);
  if (noBgm) parts.push("无BGM");
  const stem = parts.join("_") || "output";
  let candidate = `${stem}.mp4`;
  let v = 2;
  while (existsSync(join(outputDir, candidate))) {
    candidate = `${stem}_v${v}.mp4`;
    v += 1;
  }
  return candidate;
}

async function renderJob(wb, target, job, launch, state, timeoutMs) {
  const { srcDir, project, outputDir, prefix, baseTitle, workRoot, noBgm, scale = 1, targetFps } = target;
  let workDir;
  try {
    mkdirSync(workRoot, { recursive: true });
    workDir = mkdtempSync(join(workRoot, ".render-"));
    state.activeWorkDir = workDir;
    const publicDir = join(workDir, "public");
    try {
      renderAssets(wb, srcDir, publicDir);
    } catch (error) {
      return { code: "syncFailed", details: error.message };
    }
    const fpsAdjusted = convertProjectFps(project, targetFps);
    const effectiveProject = noBgm ? stripBgmTracks(fpsAdjusted) : fpsAdjusted;
    try {
      validateNarrationProject(effectiveProject, publicDir);
    } catch (error) {
      return { code: "invalidProject", details: error.message };
    }
    const propsFile = join(workDir, "props.json");
    writeFileSync(propsFile, JSON.stringify({ project: effectiveProject, renderExact: true }));
    const temporary = join(workDir, "render.mp4");
    const error = await runRemotion(wb, srcDir, temporary, publicDir, propsFile, job, launch, state, timeoutMs, scale);
    if (error) return error;
    mkdirSync(outputDir, { recursive: true });
    const filename = buildReadableFilename(outputDir, {
      prefix,
      baseTitle,
      scale,
      fps: effectiveProject?.fps,
      noBgm,
    });
    const finalPath = join(outputDir, filename);
    renameSync(temporary, finalPath);
    job.output = filename;
    job.outputPath = finalPath;
    try {
      const qa = runPostRenderQa(finalPath);
      job.qa = {
        ok: qa.ok,
        blackSegments: qa.blackSegments.length,
        longSilences: qa.longSilences.length,
        maxVolumeDb: qa.maxVolumeDb,
        warnings: qa.warnings,
      };
    } catch { /* non-fatal post-render QA */ }
    return null;
  } catch (error) {
    return { code: "renderFailed", details: error.message };
  } finally {
    if (workDir) rmSync(workDir, { recursive: true, force: true });
    if (state.activeWorkDir === workDir) state.activeWorkDir = null;
  }
}

export function createRenderQueue(wb, launch = spawn, options = {}) {
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_RENDER_TIMEOUT_MS;
  let batch = null;
  const state = { activeChild: null, activeWorkDir: null, cancelled: false };
  const isRunning = () => Boolean(batch?.running);

  const cleanup = () => {
    state.cancelled = true;
    if (state.activeChild) {
      try { state.activeChild.kill("SIGTERM"); } catch { /* ignore */ }
      state.activeChild = null;
    }
    if (state.activeWorkDir) {
      try { rmSync(state.activeWorkDir, { recursive: true, force: true }); } catch { /* ignore */ }
      state.activeWorkDir = null;
    }
  };
  if (!options.skipProcessHooks) {
    process.once("SIGINT", cleanup);
    process.once("SIGTERM", cleanup);
    process.once("exit", cleanup);
  }

  const runBatch = (targets) => {
    state.cancelled = false;
    const runningBatch = {
      running: true,
      jobs: targets.map((item) => ({
        id: randomUUID(),
        topicId: item.topicId,
        title: item.title,
        savedAt: item.savedAt,
        status: "queued",
        progress: 0,
      })),
    };
    batch = runningBatch;
    const topicProgress = new Map();
    for (const [idx, target] of targets.entries()) {
      const key = target.topicId || `direct-${idx}`;
      const entry = topicProgress.get(key) ?? {
        remaining: 0,
        failed: false,
        topicId: target.topicId,
        baseTitle: target.baseTitle || target.title,
        topicDir: target.topicDir,
        savedAt: target.savedAt,
        jobs: [],
      };
      entry.remaining += 1;
      entry.jobs.push(runningBatch.jobs[idx]);
      topicProgress.set(key, entry);
    }
    void (async () => {
      try {
        for (const [index, target] of targets.entries()) {
          const job = runningBatch.jobs[index];
          const key = target.topicId || `direct-${index}`;
          if (state.cancelled) {
            job.status = "error";
            job.error = { code: "renderFailed", details: "已手动取消" };
            const tp = topicProgress.get(key);
            if (tp) { tp.failed = true; tp.remaining -= 1; }
            continue;
          }
          job.status = "running";
          const error = await renderJob(wb, target, job, launch, state, timeoutMs)
            .catch((err) => ({ code: "renderFailed", details: err.message }));
          job.status = error ? "error" : "done";
          if (error) job.error = error;
          else job.progress = 1;
          const tp = topicProgress.get(key);
          if (tp) {
            if (error) tp.failed = true;
            tp.remaining -= 1;
            if (tp.remaining === 0) {
              if (!tp.failed && target.autoRemoveOnSuccess && tp.topicDir) {
                try { markTopicExported(tp.topicDir, tp.savedAt); } catch { /* non-fatal */ }
              }
              if (tp.jobs.some((j) => j.status === "done")) {
                try {
                  recordExportHistory(wb, {
                    topicId: tp.topicId,
                    title: tp.baseTitle,
                    exportedAt: new Date().toISOString(),
                    jobs: tp.jobs.map((j) => ({
                      id: j.id,
                      topicId: j.topicId,
                      title: j.title,
                      status: j.status,
                      progress: j.progress,
                      output: j.output,
                      outputPath: j.outputPath,
                      qa: j.qa,
                      error: j.error,
                    })),
                  });
                } catch { /* non-fatal */ }
              }
            }
          }
        }
      } finally {
        runningBatch.running = false;
      }
    })();
    return runningBatch;
  };

  return {
    isRunning,
    status: () => batch,
    cancel() {
      if (!isRunning()) return false;
      state.cancelled = true;
      if (state.activeChild) {
        try { state.activeChild.kill("SIGTERM"); } catch { /* ignore */ }
      }
      return true;
    },
    start(ids, opts = {}) {
      if (isRunning()) throw new Error("渲染队列正在运行");
      if (!Array.isArray(ids) || !ids.length || ids.length > 200 || new Set(ids).size !== ids.length) {
        throw new Error("请选择至少一个不同的已保存选题");
      }
      const topics = new Map(listTopics(wb).map((topic) => [topic.id, topic]));
      const finals = ids.map((id) => {
        const topic = topics.get(id);
        const final = topic && readFinal(wb, topic);
        if (!final) throw new Error(`选题没有可用定稿：${id}`);
        return final;
      });
      const triple = Boolean(opts?.triple);
      const includeNoBgm = Boolean(opts?.includeNoBgm);
      const scale = opts?.scale === 2 ? 2 : 1;
      const resTag = scale === 2 ? " [4K]" : "";
      const targets = finals.flatMap(({ film, topic, saved }) => {
        const common = {
          topicId: topic.id,
          topicDir: topic.dir,
          savedAt: saved.savedAt,
          srcDir: film.srcDir,
          project: saved.project,
          outputDir: join(topic.dir, "成片"),
          workRoot: topic.dir,
          prefix: topic.id.replace(/:/g, "-"),
          baseTitle: topic.title || film.title,
          autoRemoveOnSuccess: triple || Boolean(opts?.autoRemoveOnSuccess),
        };
        if (triple) {
          return [
            { ...common, title: `${film.title} [1080P 30fps]`, scale: 1, targetFps: 30, noBgm: false },
            { ...common, title: `${film.title} [4K 60fps]`, scale: 2, targetFps: 60, noBgm: false },
            { ...common, title: `${film.title} [4K 60fps 无BGM]`, scale: 2, targetFps: 60, noBgm: true },
          ];
        }
        const base = { ...common, title: `${film.title}${resTag}`, noBgm: false, scale };
        if (!includeNoBgm) return [base];
        return [base, { ...base, title: `${film.title}${resTag}（无BGM）`, noBgm: true }];
      });
      return runBatch(targets);
    },
    startDirect(project, opts = {}) {
      if (isRunning()) throw new Error("渲染队列正在运行");
      if (!isValidProjectShape(project)) throw new Error("当前时间轴为空或格式无效，无法直接渲染");
      let srcDir = null;
      try { srcDir = realpathSync(join(wb, "proj")); } catch { srcDir = null; }
      const safeName = sanitizeFilenamePart(project.name || "直出成片", 40) || "直出成片";
      const directRoot = join(topicsRoot(wb), "直出成片");
      const nowIso = new Date().toISOString();
      const scale = opts?.scale === 2 ? 2 : 1;
      const base = {
        topicId: "直出成片",
        title: `${project.name || "当前时间轴"}${scale === 2 ? " [4K]" : ""}`,
        savedAt: nowIso,
        srcDir,
        project,
        outputDir: directRoot,
        workRoot: directRoot,
        prefix: "",
        baseTitle: safeName,
        noBgm: Boolean(opts?.noBgm),
        scale,
      };
      return runBatch([base]);
    },
  };
}
