import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import { dirname, join } from "node:path";
import { runPostRenderQa } from "../../tools/qa/post-render-qa.mjs";
import { mediaToolEnv, validateNarrationProject } from "../../tools/narration/audio-assets.mjs";
import { ensureHotDir } from "../../tools/shared/cache-paths.mjs";
import { isJunkFile, readdirClean } from "../../tools/shared/fs-clean.mjs";
import { resolveMediaBin } from "../../tools/shared/media-bin.mjs";
import { dispatchSilentHarvest } from "../../tools/taste-engine/dispatch-async.mjs";
import { getFilm, resolveProjectPublicDir } from "./film-delivery.mjs";
import { listTopics, readJson, topicsRoot, writeJson } from "./topics.mjs";

const savedFile = (topic) => join(topic.dir, "定稿.json");
const historyFile = (wb) => join(wb, ".export-history.json");
// 基于帧推进心跳的防卡死超时（默认 5 分钟无新帧推进才熔断，彻底消除 10 分钟+ T4 长片 15 分钟硬超时死锁）
const DEFAULT_STALL_TIMEOUT_MS = 5 * 60 * 1000;
const HARD_MAX_RENDER_TIMEOUT_MS = 2 * 60 * 60 * 1000;

function scanExportedTopicsFallback(wb) {
  const out = [];
  for (const topic of listTopics(wb)) {
    const saved = readJson(savedFile(topic));
    if (!saved?.exportedAt) continue;
    const outDir = join(topic.dir, "成片");
    if (!existsSync(outDir)) continue;
    const mp4s = readdirClean(outDir)
      .filter((f) => f.endsWith(".mp4") && !isJunkFile(f))
      .sort();
    if (!mp4s.length) continue;
    const jobs = mp4s.map((file) => {
      const qa = readJson(join(outDir, file.replace(/\.mp4$/, ".qa.json")));
      const is4k = /_4K_/i.test(file);
      const is60 = /_60fps/i.test(file);
      const isNoBgm = /_无BGM/i.test(file);
      const tag = `${is4k ? "4K" : "1080P"} ${is60 ? "60fps" : "30fps"}${isNoBgm ? " 无BGM" : ""}`;
      const decodeErrors = Array.isArray(qa?.decodeErrors) ? qa.decodeErrors : [];
      const blockers = Array.isArray(qa?.blockers)
        ? qa.blockers
        : decodeErrors.map((e) => `解码错误：${e}`);
      return {
        id: `${topic.id}:${file}`,
        topicId: topic.id,
        title: `${topic.title} [${tag}]`,
        status: "done",
        progress: 1,
        output: file,
        outputPath: join(outDir, file),
        ...(qa ? { qa: { ok: Boolean(qa.ok) && decodeErrors.length === 0, decodeErrors, warnings: qa.warnings || [], blockers } } : {}),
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

function readFinal(wb, topic, includeExported = false) {
  const saved = readJson(savedFile(topic));
  if (!saved || saved.topicId !== topic.id || typeof saved.savedAt !== "string") return null;
  if (!includeExported && saved.exportedAt) return null;
  const film = getFilm(wb, saved.filmId);
  if (film?.topicId !== topic.id || !saved.project?.tracks) return null;
  return { saved, film, topic };
}

export function readSavedFinalByTopic(wb, topicId) {
  const topic = listTopics(wb).find(({ id }) => id === topicId);
  if (!topic) return null;
  return readFinal(wb, topic, true);
}

/** 仅删除该选题的 定稿.json 记录（保留原选题工程与已导出的成片 MP4） */
export function deleteSavedFinal(wb, topicId) {
  const topic = listTopics(wb).find(({ id }) => id === topicId);
  if (!topic) return null;
  const file = savedFile(topic);
  if (!existsSync(file)) return null;
  rmSync(file, { force: true });
  return { topicId: topic.id, deleted: true };
}

function markTopicExported(topicDir, expectedSavedAt) {
  if (!topicDir) return;
  const nowIso = new Date().toISOString();
  const file = join(topicDir, "定稿.json");
  const saved = readJson(file);
  if (!saved || (expectedSavedAt && saved.savedAt !== expectedSavedAt)) return;
  writeJson(file, { ...saved, exportedAt: nowIso });
  const topicMetaPath = join(topicDir, "选题.json");
  const topicMeta = readJson(topicMetaPath);
  if (topicMeta && typeof topicMeta === "object") {
    writeJson(topicMetaPath, { ...topicMeta, status: "exported", exportedAt: nowIso });
  }
  dispatchSilentHarvest({ event: "export", topicDir });
}

export function listFinals(wb) {
  return listTopics(wb).flatMap((topic) => {
    const final = readFinal(wb, topic, false);
    return final ? [{ topicId: topic.id, title: final.film.title, savedAt: final.saved.savedAt, filmId: final.film.id }] : [];
  }).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export function listArchivedFinals(wb) {
  return listTopics(wb).flatMap((topic) => {
    const final = readFinal(wb, topic, true);
    if (!final) return [];
    return [{
      topicId: topic.id,
      title: final.film.title,
      savedAt: final.saved.savedAt,
      exportedAt: final.saved.exportedAt || null,
      filmId: final.film.id,
    }];
  }).sort((a, b) => String(b.exportedAt || b.savedAt).localeCompare(String(a.exportedAt || a.savedAt)));
}

function copyTreeClone(from, to) {
  const st = statSync(from);
  if (st.isDirectory()) {
    mkdirSync(to, { recursive: true });
    for (const ent of readdirClean(from)) {
      if (isJunkFile(ent)) continue;
      copyTreeClone(realpathSync(join(from, ent)), join(to, ent));
    }
  } else {
    copyFileSync(from, to, constants.COPYFILE_FICLONE);
  }
}

function projectNeedsDemoTextures(project) {
  for (const track of project?.tracks ?? []) {
    if (track.hidden) continue;
    for (const clip of track.clips ?? []) {
      const id = String(clip?.cardId || "");
      if (id.startsWith("demo:") || id.startsWith("legacy:")) return true;
    }
  }
  return false;
}

function renderAssets(wb, source, publicDir, project) {
  mkdirSync(publicDir, { recursive: true });
  const projectPublic = source ? resolveProjectPublicDir(source) : null;
  const copy = (from, name) => {
    const target = join(publicDir, name);
    if (existsSync(from) && !existsSync(target)) {
      mkdirSync(dirname(target), { recursive: true });
      copyTreeClone(from, target);
    }
  };
  if (projectPublic && existsSync(projectPublic)) {
    copyTreeClone(projectPublic, publicDir);
  }
  copy(join(wb, "..", "assets/audio/bgm"), "bgmlib");
  if (projectNeedsDemoTextures(project)) {
    copy(join(wb, "..", "demos/_legacy/_textures"), "legacy-textures");
    if (!existsSync(join(publicDir, "textures", "live"))) {
      copy(join(wb, "..", "demos/_textures"), "textures/live");
    }
  }
}

function optimalRenderConcurrency(scale) {
  const envVal = Number(process.env.SHOTCRAFT_RENDER_CONCURRENCY || 0);
  if (Number.isFinite(envVal) && envVal >= 1) return Math.floor(envVal);
  const cpus = typeof os.availableParallelism === "function" ? os.availableParallelism() : os.cpus().length;
  // M4 Max 14 核实测：4K 释放 8~10 并发、1080P 释放 10~12 并发，告别 --concurrency=2 算力闲置
  return scale === 2 ? Math.max(4, Math.min(10, Math.floor(cpus * 0.72))) : Math.max(4, Math.min(12, cpus - 2));
}

function killProcessTree(child, signal = "SIGTERM") {
  if (!child) return;
  try {
    if (process.platform !== "win32" && typeof child.pid === "number" && child.pid > 0) {
      process.kill(-child.pid, signal);
    }
  } catch { /* process group may already be gone */ }
  try { child.kill(signal); } catch { /* ignore */ }
}

function runFfmpegAsync(wb, args, env, state) {
  return new Promise((resolve) => {
    const ffmpegBin = resolveMediaBin("ffmpeg", join(wb, ".."));
    const child = spawn(ffmpegBin, args, {
      env,
      stdio: ["ignore", "pipe", "pipe"],
      ...(process.platform !== "win32" ? { detached: true } : {}),
    });
    state.activeChild = child;
    let errBuf = "";
    child.stderr?.on("data", (d) => { errBuf = (errBuf + String(d)).slice(-1200); });
    child.once("error", (err) => { state.activeChild = null; resolve({ ok: false, error: err.message }); });
    child.once("close", (code) => {
      state.activeChild = null;
      resolve({ ok: code === 0 && !state.cancelled, error: errBuf.trim() || `ffmpeg exited ${code}` });
    });
  });
}

/**
 * 第一性原理派生（D1 方案 A）：主渲染保持工程原生 30fps 4K 母片，
 * 再经硬件 VideoToolbox 2×2 面积超采样（SSAA）下变换生成 1080P 30fps（音频轨 -c:a copy 零损直通），
 * 100% 避免给 30fps 分镜套 speed=0.5 / Freeze 导致的慢放截断问题。
 */
async function derive1080pFrom4kMaster(wb, masterMp4, outputTmp, targetFps, job, state) {
  const env = mediaToolEnv(process.env);
  const fpsVal = String(Math.round(Number(targetFps) || 30));
  job.lastLine = `硬件超采样派生 1080P ${fpsVal}fps（复用 4K 原生母片）…`;
  job.progress = 0.25;
  const vf = "scale=trunc(iw/4)*2:trunc(ih/4)*2:flags=area";
  // 优先 Apple VideoToolbox 硬件编解码
  const vt = await runFfmpegAsync(wb, [
    "-y", "-v", "error", "-hwaccel", "videotoolbox", "-i", masterMp4,
    "-vf", vf, "-r", fpsVal, "-c:v", "h264_videotoolbox", "-b:v", "10M",
    "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-c:a", "copy", outputTmp,
  ], env, state);
  if (vt.ok && existsSync(outputTmp) && statSync(outputTmp).size > 4096) {
    job.progress = 0.95;
    job.lastLine = `1080P ${fpsVal}fps 硬件超采样派生完成`;
    return true;
  }
  if (state.cancelled) return false;
  // 沙盒/无硬件编码器环境回退极速 libx264（仍免去整遍 Chromium 渲染）
  const sw = await runFfmpegAsync(wb, [
    "-y", "-v", "error", "-threads", "0", "-i", masterMp4,
    "-vf", vf, "-r", fpsVal, "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
    "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-c:a", "copy", outputTmp,
  ], env, state);
  if (sw.ok && existsSync(outputTmp) && statSync(outputTmp).size > 4096) {
    job.progress = 0.95;
    job.lastLine = `1080P ${fpsVal}fps 超采样派生完成`;
    return true;
  }
  return false;
}

function runRemotion(wb, srcDir, temporary, publicDir, propsFile, job, launch, state, timeoutMs, scale = 1, explicitTimeout = false) {
  return new Promise((resolve) => {
    const tail = [];
    let settled = false;
    let stallTimer = null;
    let hardTimer = null;
    let killTimer = null;
    let forceFinishTimer = null;
    let pendingTimeoutError = null;
    const finish = (err) => {
      if (settled) return;
      settled = true;
      if (stallTimer) clearTimeout(stallTimer);
      if (hardTimer) clearTimeout(hardTimer);
      if (killTimer) clearTimeout(killTimer);
      if (forceFinishTimer) clearTimeout(forceFinishTimer);
      state.activeChild = null;
      resolve(err);
    };
    const terminateAndWait = (child, timeoutErr) => {
      if (pendingTimeoutError || settled) return;
      pendingTimeoutError = timeoutErr;
      killProcessTree(child, "SIGTERM");
      killTimer = setTimeout(() => {
        killProcessTree(child, "SIGKILL");
      }, 2000);
      killTimer.unref?.();
      forceFinishTimer = setTimeout(() => {
        finish(timeoutErr);
      }, 5000);
      forceFinishTimer.unref?.();
    };
    const armStallTimer = (child) => {
      if (stallTimer) clearTimeout(stallTimer);
      if (timeoutMs <= 0) return;
      stallTimer = setTimeout(() => {
        terminateAndWait(child, {
          code: "renderFailed",
          details: `渲染超时（超过 ${Math.round(timeoutMs / 1000)}s 无进度推进），已自动终止`,
          ...(tail.length ? { logTail: [...tail] } : {}),
        });
      }, timeoutMs);
      stallTimer.unref?.();
    };
    let activeChildRef = null;
    const onChunk = (chunk) => {
      const lines = String(chunk).replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").split(/[\r\n]+/).map((line) => line.trim()).filter(Boolean);
      for (const line of lines) {
        tail.push(line);
        if (tail.length > 30) tail.shift();
        job.lastLine = line;
        const matches = [...line.matchAll(/Rendered\s+(\d+)\/(\d+)/g)];
        const last = matches[matches.length - 1];
        if (last && Number(last[2])) {
          job.progress = Math.min(1, Number(last[1]) / Number(last[2]));
          // 只要仍在持续出帧，重置心跳超时（绝不误杀长视频）
          if (!explicitTimeout && activeChildRef) armStallTimer(activeChildRef);
        } else if (
          !explicitTimeout &&
          activeChildRef &&
          /\b(?:Encoded\s+\d+\/\d+|Stitching|Bundling|Combined|Muxing|Copying)\b/i.test(line)
        ) {
          // 编码/封装/打包阶段持续输出日志时同样刷新心跳，避免 4K 长片编码被误杀
          armStallTimer(activeChildRef);
        }
      }
    };
    try {
      const env = { ...mediaToolEnv(process.env) };
      if (srcDir) env.SHOTCRAFT_RENDER_SOURCE_DIR = srcDir;
      const concurrency = optimalRenderConcurrency(scale);
      const cliArgs = [
        join(wb, "node_modules", "@remotion", "cli", "remotion-cli.js"),
        "render", "src/remotion/index.ts", "Main", temporary,
        `--props=${propsFile}`, `--public-dir=${publicDir}`,
        `--concurrency=${concurrency}`,
        "--image-format=jpeg",
        "--jpeg-quality=94",
        "--hardware-acceleration=if-possible",
      ];
      if (scale === 2) {
        cliArgs.push("--scale=2");
      }
      const spawnOpts = {
        cwd: wb,
        env,
        ...(launch === spawn && process.platform !== "win32" ? { detached: true } : {}),
      };
      const child = launch(process.execPath, cliArgs, spawnOpts);
      activeChildRef = child;
      state.activeChild = child;
      armStallTimer(child);
      if (!explicitTimeout) {
        hardTimer = setTimeout(() => {
          terminateAndWait(child, {
            code: "renderFailed",
            details: "渲染超过最大安全时长上限，已自动终止",
            ...(tail.length ? { logTail: [...tail] } : {}),
          });
        }, HARD_MAX_RENDER_TIMEOUT_MS);
        hardTimer.unref?.();
      }
      child.stdout?.on("data", onChunk);
      child.stderr?.on("data", onChunk);
      child.once("error", (error) => finish({ code: "spawnFailed", details: error.message, ...(tail.length ? { logTail: [...tail] } : {}) }));
      child.once("close", (code, signal) => {
        if (pendingTimeoutError) {
          return finish(pendingTimeoutError);
        }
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

function moveCrossDeviceSafe(src, dst) {
  try {
    renameSync(src, dst);
  } catch (err) {
    if (err?.code !== "EXDEV") throw err;
    copyFileSync(src, dst);
    rmSync(src, { force: true });
  }
}

async function renderJob(wb, target, job, launch, state, timeoutMs, explicitTimeout, masterContext) {
  const { srcDir, project, outputDir, prefix, baseTitle, workRoot, noBgm, scale = 1, targetFps, deriveFromMaster } = target;
  let workDir;
  try {
    // 生产运行将 .render-* 临时目录建在内置 APFS 本地缓存，避免污染仓库与工程目录
    const scratchParent = launch === spawn ? ensureHotDir("render-tmp") : workRoot;
    mkdirSync(scratchParent, { recursive: true });
    workDir = mkdtempSync(join(scratchParent, ".render-"));
    state.activeWorkDir = workDir;
    const temporary = join(workDir, "render.mp4");
    const fpsAdjusted = convertProjectFps(project, targetFps);
    const effectiveProject = noBgm ? stripBgmTracks(fpsAdjusted) : fpsAdjusted;

    let derivedOk = false;
    const masterSlot = target.masterSlot || "default";
    const masterPath = masterContext?.masterPaths?.[masterSlot];
    if (
      deriveFromMaster
      && launch === spawn
      && masterPath
      && existsSync(masterPath)
      && statSync(masterPath).size > 4096
    ) {
      derivedOk = await derive1080pFrom4kMaster(wb, masterPath, temporary, effectiveProject?.fps || 30, job, state);
      if (state.cancelled) return { code: "renderFailed", details: "已手动取消" };
    }

    if (!derivedOk) {
      const publicDir = join(workDir, "public");
      try {
        renderAssets(wb, srcDir, publicDir, effectiveProject);
      } catch (error) {
        return { code: "syncFailed", details: error.message };
      }
      try {
        validateNarrationProject(effectiveProject, publicDir);
      } catch (error) {
        return { code: "invalidProject", details: error.message };
      }
      const propsFile = join(workDir, "props.json");
      writeFileSync(propsFile, JSON.stringify({ project: effectiveProject, renderExact: true }));
      const error = await runRemotion(wb, srcDir, temporary, publicDir, propsFile, job, launch, state, timeoutMs, scale, explicitTimeout);
      if (error) return error;
    }

    mkdirSync(outputDir, { recursive: true });
    const filename = buildReadableFilename(outputDir, {
      prefix,
      baseTitle,
      scale,
      fps: effectiveProject?.fps,
      noBgm,
    });
    const finalPath = join(outputDir, filename);
    moveCrossDeviceSafe(temporary, finalPath);
    job.output = filename;
    job.outputPath = finalPath;
    if (target.isMaster && masterContext) {
      masterContext.masterPaths[masterSlot] = finalPath;
    }
    if (launch === spawn) {
      try {
        const qa = await runPostRenderQa(finalPath);
        const decodeErrors = Array.isArray(qa?.decodeErrors) ? qa.decodeErrors : [];
        const blockers = Array.isArray(qa?.blockers)
          ? qa.blockers
          : decodeErrors.map((e) => `解码错误：${e}`);
        job.qa = {
          ok: Boolean(qa?.ok) && decodeErrors.length === 0,
          blackSegments: Array.isArray(qa?.blackSegments) ? qa.blackSegments.length : Number(qa?.blackSegments || 0),
          longSilences: Array.isArray(qa?.longSilences) ? qa.longSilences.length : Number(qa?.longSilences || 0),
          maxVolumeDb: qa?.maxVolumeDb ?? null,
          decodeErrors,
          blockers,
          warnings: Array.isArray(qa?.warnings) ? qa.warnings : [],
        };
      } catch { /* non-fatal post-render QA */ }
    }
    return null;
  } catch (error) {
    return { code: "renderFailed", details: error.message };
  } finally {
    if (workDir) rmSync(workDir, { recursive: true, force: true });
    if (state.activeWorkDir === workDir) state.activeWorkDir = null;
  }
}

export function createRenderQueue(wb, launch = spawn, options = {}) {
  const explicitTimeout = Number.isFinite(options.timeoutMs);
  const timeoutMs = explicitTimeout ? options.timeoutMs : DEFAULT_STALL_TIMEOUT_MS;
  let batch = null;
  const state = { activeChild: null, activeWorkDir: null, cancelled: false };
  const isRunning = () => Boolean(batch?.running);

  const cleanup = () => {
    state.cancelled = true;
    if (state.activeChild) {
      killProcessTree(state.activeChild, "SIGTERM");
      state.activeChild = null;
    }
    if (state.activeWorkDir) {
      try { rmSync(state.activeWorkDir, { recursive: true, force: true }); } catch { /* ignore */ }
      state.activeWorkDir = null;
    }
  };
  const detachProcessHooks = () => {
    process.off("SIGINT", cleanup);
    process.off("SIGTERM", cleanup);
    process.off("exit", cleanup);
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
        masterPaths: {},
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
          const tp = topicProgress.get(key);
          const error = await renderJob(wb, target, job, launch, state, timeoutMs, explicitTimeout, tp)
            .catch((err) => ({ code: "renderFailed", details: err.message }));
          job.status = error ? "error" : "done";
          if (error) job.error = error;
          else job.progress = 1;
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
    dispose: detachProcessHooks,
    status: () => batch,
    cancel() {
      if (!isRunning()) return false;
      state.cancelled = true;
      if (state.activeChild) {
        killProcessTree(state.activeChild, "SIGTERM");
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
      const dual = Boolean(opts?.dual);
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
          autoRemoveOnSuccess: dual || Boolean(opts?.autoRemoveOnSuccess),
        };
        if (dual) {
          // D1 方案 A：主渲染严格保持工程原生 30fps 4K 母片，1080P 直接由 4K 原生母片硬件超采样派生
          const nativeFps = Math.round(Number(saved.project?.fps) || 30);
          const pair = [
            { ...common, title: `${film.title} [4K ${nativeFps}fps]`, scale: 2, targetFps: nativeFps, noBgm: false, isMaster: true, masterSlot: "default" },
            { ...common, title: `${film.title} [1080P ${nativeFps}fps]`, scale: 1, targetFps: nativeFps, noBgm: false, deriveFromMaster: true, masterSlot: "default" },
          ];
          if (!includeNoBgm) return pair;
          return [
            ...pair,
            { ...common, title: `${film.title} [4K ${nativeFps}fps 无BGM]`, scale: 2, targetFps: nativeFps, noBgm: true, isMaster: true, masterSlot: "noBgm" },
            { ...common, title: `${film.title} [1080P ${nativeFps}fps 无BGM]`, scale: 1, targetFps: nativeFps, noBgm: true, deriveFromMaster: true, masterSlot: "noBgm" },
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
