import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { resolveTopicsOutputRoot } from "../../tools/shared/cache-paths.mjs";
import { isJunkFile, readdirClean } from "../../tools/shared/fs-clean.mjs";

const safeRealpath = (p) => {
  try { return realpathSync(p); }
  catch { return resolve(p); }
};

const TOPIC_ID = /^\d{3,}EV-\d{4}[-:]\d{2}[-:]\d{2}-\d{2,}$/;
export const topicsRoot = (wb) => resolveTopicsOutputRoot(wb);

// 轻量 mtime + 目录项签名感知内存缓存：避免工作台高频轮询重复扫盘或漏看新建选题
const topicMetaCache = new Map(); // dir -> { mtimeMs, size, topic }
const topicListCache = new Map(); // root -> { dirMtimeMs, sig, entries: string[] }

export function invalidateTopicsCache(wb) {
  if (!wb) {
    topicMetaCache.clear();
    topicListCache.clear();
    return;
  }
  const root = topicsRoot(wb);
  topicListCache.delete(root);
  for (const key of topicMetaCache.keys()) {
    if (key.startsWith(root)) topicMetaCache.delete(key);
  }
}

export function readJson(file) {
  try { return JSON.parse(readFileSync(file, "utf8")); }
  catch { return null; }
}

export function writeJson(file, value) {
  const temp = file + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(temp, JSON.stringify(value, null, 2) + "\n", { flag: "wx" });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

export function getTopic(wb, id) {
  if (typeof id !== "string" || !TOPIC_ID.test(id)) return null;
  const dir = join(topicsRoot(wb), id);
  try {
    const metaPath = join(dir, "选题.json");
    const st = statSync(metaPath);
    if (!st.isFile()) return null;
    const cached = topicMetaCache.get(dir);
    if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
      return cached.topic;
    }
    const meta = readJson(metaPath);
    if (!meta || typeof meta !== "object" || typeof meta.title !== "string" || !meta.title.trim()) {
      topicMetaCache.delete(dir);
      return null;
    }
    const topic = { id, dir, title: meta.title };
    topicMetaCache.set(dir, { mtimeMs: st.mtimeMs, size: st.size, topic });
    return topic;
  } catch {
    topicMetaCache.delete(dir);
    return null;
  }
}

export function listTopics(wb) {
  const root = topicsRoot(wb);
  if (!existsSync(root)) return [];
  /** @type {string[]} */
  let entries = [];
  try {
    const rootSt = statSync(root);
    const current = readdirClean(root)
      .filter((id) => !isJunkFile(id) && TOPIC_ID.test(id))
      .sort();
    const sig = current.join("\0");
    const cached = topicListCache.get(root);
    if (cached && cached.dirMtimeMs === rootSt.mtimeMs && cached.sig === sig) {
      entries = cached.entries;
    } else {
      entries = current;
      topicListCache.set(root, { dirMtimeMs: rootSt.mtimeMs, sig, entries });
    }
  } catch {
    return [];
  }
  return entries.map((id) => getTopic(wb, id)).filter(Boolean);
}

export function topicContaining(wb, file) {
  const rootReal = safeRealpath(topicsRoot(wb));
  const fileReal = safeRealpath(file);
  const rel = relative(rootReal, fileReal);
  if (!rel || rel === ".." || rel.startsWith(".." + sep)) return null;
  const id = rel.split(sep)[0];
  return getTopic(wb, id);
}

export function createTopic(wb, title, when = new Date()) {
  const name = typeof title === "string" ? title.trim() : "";
  if (!name || name.length > 120) throw new Error("请输入 1 至 120 字的选题名称");
  const root = topicsRoot(wb);
  mkdirSync(root, { recursive: true });
  const dateDash = [when.getFullYear(), when.getMonth() + 1, when.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  while (true) {
    const ids = readdirClean(root).filter((id) => !isJunkFile(id) && TOPIC_ID.test(id) && Boolean(getTopic(wb, id)));
    const serial = Math.max(0, ...ids.map((id) => Number(id.split("EV-")[0]))) + 1;
    const daily = Math.max(0, ...ids.filter((id) => id.split("EV-")[1].replace(/:/g, "-").startsWith(dateDash + "-"))
      .map((id) => Number(id.split("-").slice(-1)[0]))) + 1;
    const id = `${String(serial).padStart(3, "0")}EV-${dateDash}-${String(daily).padStart(2, "0")}`;
    const dir = join(root, id);
    try { mkdirSync(dir); }
    catch (error) { if (error.code === "EEXIST") continue; throw error; }
    try {
      for (const folder of ["文案", "工程", "素材", "成片", "交付包"]) mkdirSync(join(dir, folder));
      writeJson(join(dir, "选题.json"), { id, title: name, createdAt: when.toISOString() });
    } catch (error) {
      rmSync(dir, { recursive: true, force: true });
      throw error;
    }
    invalidateTopicsCache(wb);
    return { id, dir, title: name };
  }
}

