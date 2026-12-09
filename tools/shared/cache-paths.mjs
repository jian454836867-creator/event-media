/**
 * 热冷存储分层与内容寻址缓存路径契约（event-media-v3）
 *
 * 原则：
 * - 热数据（构建缓存、渲染临时目录、镜头 GOP 切片、TTS 48k 成品缓存、科研/抓证/音效金库、TS 增量缓存）
 *   优先落在内置 APFS NVMe SSD（~/.cache/event-media-v3），零 AppleDouble 膨胀、支持 clonefile 写时复制。
 * - 成品与选题资产（项目输出/）支持通过 EVENT_MEDIA_OUTPUT_ROOT 环境变量或符号链接挂载于外接大容量硬盘。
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

/** 返回热存储根路径（内置 APFS SSD 优先，受限沙盒自动降级至系统 tmpdir） */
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

/** 确保并返回热缓存下的子目录 */
export function ensureHotDir(...segments) {
  const dir = join(getHotCacheRoot(), ...segments);
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** 解析选题输出根目录：支持 EVENT_MEDIA_OUTPUT_ROOT 环境变量，默认回退至 <repo>/项目输出（支持软链外接盘） */
export function resolveTopicsOutputRoot(wbRoot) {
  const envOut = (process.env.EVENT_MEDIA_OUTPUT_ROOT || "").trim();
  if (envOut) return resolve(envOut);
  return resolve(wbRoot, "..", "项目输出");
}
