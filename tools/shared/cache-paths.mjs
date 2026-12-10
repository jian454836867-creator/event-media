/**
 * 内置盘本地缓存与选题目录路径契约（event-media-v3）
 *
 * 唯一口径：本仓库所有源码、依赖、本地缓存与选题输出（项目输出/）全部位于内置 APFS SSD，
 * 不再使用冷热存储分层或外置硬盘挂载机制。
 * - 本地临时/构建缓存（渲染临时目录、零依赖 TS 检查、科研/素材下载缓存）落在 ~/.cache/event-media-v3。
 * - 选题与成片输出固定位于 <repo>/项目输出。
 */
import { accessSync, constants, mkdirSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";

let cachedHotRoot = null;

function isWritableDir(dir) {
  try {
    mkdirSync(dir, { recursive: true });
    accessSync(dir, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** 返回本地缓存根路径（内置 APFS SSD 优先，受限沙盒自动降级至系统 tmpdir） */
export function getHotCacheRoot() {
  if (cachedHotRoot) return cachedHotRoot;
  const envDir = (process.env.EVENT_MEDIA_CACHE_DIR || "").trim();
  const candidates = [
    ...(envDir ? [resolve(envDir)] : []),
    join(homedir(), ".cache", "event-media-v3"),
    join(tmpdir(), "event-media-v3-cache"),
  ];
  for (const dir of candidates) {
    if (isWritableDir(dir)) {
      cachedHotRoot = dir;
      return dir;
    }
  }
  const fallback = join(tmpdir(), "event-media-v3-cache");
  mkdirSync(fallback, { recursive: true });
  cachedHotRoot = fallback;
  return fallback;
}

/** 确保并返回内置盘本地缓存下的子目录 */
export function ensureHotDir(...segments) {
  const dir = join(getHotCacheRoot(), ...segments);
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** 解析选题输出根目录：唯一口径固定为内置盘 <repo>/项目输出 */
export function resolveTopicsOutputRoot(wbRoot) {
  return resolve(wbRoot, "..", "项目输出");
}
