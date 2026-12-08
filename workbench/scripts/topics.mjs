import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

const TOPIC_ID = /^\d{3,}EV-\d{4}[-:]\d{2}[-:]\d{2}-\d{2,}$/;
export const topicsRoot = (wb) => resolve(wb, "..", "项目输出");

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
    if (!lstatSync(dir).isDirectory()) return null;
    const meta = readJson(join(dir, "选题.json"));
    if (!meta || typeof meta !== "object" || typeof meta.title !== "string" || !meta.title.trim()) return null;
    return { id, dir, title: meta.title };
  } catch { return null; }
}

export function listTopics(wb) {
  const root = topicsRoot(wb);
  if (!existsSync(root)) return [];
  return readdirSync(root).map((id) => getTopic(wb, id)).filter(Boolean);
}

export function topicContaining(wb, file) {
  const id = relative(topicsRoot(wb), resolve(file)).split(sep)[0];
  return getTopic(wb, id);
}

export function createTopic(wb, title, when = new Date()) {
  const name = typeof title === "string" ? title.trim() : "";
  if (!name || name.length > 120) throw new Error("请输入 1 至 120 字的选题名称");
  const root = topicsRoot(wb);
  mkdirSync(root, { recursive: true });
  const dateDash = [when.getFullYear(), when.getMonth() + 1, when.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  while (true) {
    const ids = readdirSync(root).filter((id) => TOPIC_ID.test(id) && Boolean(getTopic(wb, id)));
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
    return { id, dir, title: name };
  }
}

