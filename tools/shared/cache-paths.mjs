/**
 * 内置盘本地缓存与选题目录路径契约（event-media-v3）
 *
 * 唯一口径：本仓库所有源码、依赖、本地缓存与选题输出（项目输出/）全部位于内置 APFS SSD，
 * 不再使用冷热存储分层或外置硬盘挂载机制。
 * - 本地临时/构建缓存（渲染临时目录、零依赖 TS 检查、科研/素材下载缓存）落在 ~/.cache/event-media-v3。
 * - 选题与成片输出固定位于 <repo>/项目输出。
 */
import { accessSync, constants, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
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

/** 规范化 projectKey，避免路径穿越 */
export function sanitizeProjectKey(rawKey) {
  const cleaned = String(rawKey || "default")
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || "default";
}

/** 返回并确保工作台实时预览代理缓存目录（~/.cache/event-media-v3/preview-proxy/<projectKey>） */
export function getPreviewProxyDir(projectKey) {
  return ensureHotDir("preview-proxy", sanitizeProjectKey(projectKey));
}

/** 清理超过 maxAgeDays 天未修改的旧预览代理目录，防止内置 SSD 膨胀 */
export function pruneStaleProxyDirs(maxAgeDays = 14) {
  const root = ensureHotDir("preview-proxy");
  const cutoffMs = Date.now() - Math.max(1, maxAgeDays) * 86400_000;
  let removed = 0;
  try {
    for (const ent of readdirSync(root, { withFileTypes: true })) {
      if (!ent.isDirectory() || ent.name.startsWith(".")) continue;
      const full = join(root, ent.name);
      try {
        if (statSync(full).mtimeMs < cutoffMs) {
          rmSync(full, { recursive: true, force: true });
          removed += 1;
        }
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
  return removed;
}
