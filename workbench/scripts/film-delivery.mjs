import { createHash, randomUUID } from "node:crypto";
import {
  constants, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync,
  realpathSync, renameSync, rmSync, statSync, writeFileSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { isJunkFile, purgeJunkFiles, readdirClean } from "../../tools/shared/fs-clean.mjs";
import { linkDir } from "./link.mjs";
import { syncProjectPublic } from "./public-assets.mjs";
import { createTopic, listTopics, topicContaining, topicsRoot } from "./topics.mjs";

const legacyLibrary = (wb) => join(wb, ".film-library");
const deliveryFolder = (topic) => join(topic.dir, "交付");
export const filmManifestPath = (srcDir) =>
  ["workbench.ts", "workbench.tsx"].map((name) => join(srcDir, name)).find(existsSync);

/** Resolve the public/ directory for either <project>/src or <project>/remotion/src layouts. */
export function resolveProjectPublicDir(srcDir) {
  const parent = dirname(srcDir);
  const direct = join(parent, "public");
  if (existsSync(direct)) return direct;
  if (basename(parent) === "remotion") {
    const grand = join(dirname(parent), "public");
    if (existsSync(grand)) return grand;
  }
  return direct;
}

/** Resolve the project root for either <project>/src or <project>/remotion/src layouts. */
export function resolveProjectRoot(srcDir) {
  const parent = dirname(srcDir);
  if (basename(parent) === "remotion") return dirname(parent);
  return parent;
}

const safeRealpath = (p) => {
  try { return realpathSync(p); }
  catch { return resolve(p); }
};

const isInside = (parent, file) => {
  const rel = relative(safeRealpath(parent), safeRealpath(file));
  return rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
};

export function archiveFilm(wb, projectDir, srcDir, title, options = {}) {
  const source = realpathSync(projectDir);
  const sourceDir = relative(source, realpathSync(srcDir));
  wb = realpathSync(wb);
  const existingTopic = topicContaining(wb, source);
  const name = title?.trim() || existingTopic?.title || basename(projectDir);
  const outputRoot = safeRealpath(topicsRoot(wb));
  if (!sourceDir || !isInside(source, realpathSync(srcDir)) || isInside(source, outputRoot)
    || (existingTopic && (source === safeRealpath(existingTopic.dir) || isInside(deliveryFolder(existingTopic), source)))) {
    throw new Error("成片源码目录必须位于独立的成片工程目录中");
  }
  if (!filmManifestPath(srcDir)) throw new Error("成片交付需要 src/workbench.ts 清单");
  const topic = existingTopic ?? createTopic(wb, name);
  const library = deliveryFolder(topic);
  const id = randomUUID();
  const stage = join(library, "." + id);
  const destination = join(stage, "project");
  mkdirSync(stage, { recursive: true });
  try {
    const copyTreeFast = (srcPath, dstPath) => {
      const st = statSync(srcPath);
      if (st.isDirectory()) {
        mkdirSync(dstPath, { recursive: true });
        for (const ent of readdirClean(srcPath)) {
          if (isJunkFile(ent) || ent.startsWith(".") || ent === "node_modules" || ent === "__pycache__" || ent === "out"
            || /\.(?:pem|key|p12|pfx|tsbuildinfo)$/i.test(ent)) continue;
          const childSrc = join(srcPath, ent);
          const target = realpathSync(childSrc);
          if (!isInside(source, target)) {
            throw new Error(`归档前请将工程外的链接素材复制到工程内：${relative(source, childSrc)}`);
          }
          if (target !== childSrc && isInside(target, childSrc)) {
            throw new Error(`归档遇到循环目录链接：${relative(source, childSrc)}`);
          }
          copyTreeFast(target, join(dstPath, ent));
        }
      } else {
        // APFS 优先零拷贝写时复制克隆（clonefile），不支持时自动回退常规拷贝
        copyFileSync(srcPath, dstPath, constants.COPYFILE_FICLONE);
      }
    };
    copyTreeFast(source, destination);
    if (!filmManifestPath(join(destination, sourceDir))) throw new Error("归档后找不到成片清单");
    // Diagnose extra npm dependencies or custom tsconfig path aliases that workbench cannot resolve.
    try {
      const wbPkg = JSON.parse(readFileSync(join(wb, "package.json"), "utf8"));
      const wbDeps = new Set([...Object.keys(wbPkg.dependencies ?? {}), ...Object.keys(wbPkg.devDependencies ?? {})]);
      const projPkgPath = join(source, "package.json");
      if (existsSync(projPkgPath)) {
        const projPkg = JSON.parse(readFileSync(projPkgPath, "utf8"));
        const missing = Object.keys(projPkg.dependencies ?? {}).filter((d) => !wbDeps.has(d));
        if (missing.length) {
          console.warn(`[workbench] 警告：工程依赖了工作台未安装的包（${missing.join(", ")}），在工作台预览/渲染前请先安装或移除依赖`);
        }
      }
      const projTsPath = join(source, "tsconfig.json");
      if (existsSync(projTsPath)) {
        const tsCfg = JSON.parse(readFileSync(projTsPath, "utf8"));
        const paths = tsCfg?.compilerOptions?.paths;
        if (paths && Object.keys(paths).length > 0) {
          console.warn(`[workbench] 警告：工程 tsconfig.json 定义了自定义路径别名（${Object.keys(paths).join(", ")}），工作台仅内置 @proj/@demos/@lib 别名`);
        }
      }
    } catch { /* non-fatal diagnostic */ }
    const deliveredAt = new Date().toISOString();
    const gateOverridden = options?.gateOverridden === true;
    const overrideReason = gateOverridden ? String(options?.overrideReason || "").trim() : "";
    const entry = {
      id,
      title: name,
      sourceDir,
      deliveredAt,
      ...(gateOverridden ? { gateOverridden: true, overrideReason } : {}),
    };
    writeFileSync(join(stage, "entry.json"), JSON.stringify(entry));
    purgeJunkFiles(stage);
    const finalDir = join(library, id);
    renameSync(stage, finalDir);
    if (gateOverridden) {
      const overridePayload = {
        overriddenAt: deliveredAt,
        archiveId: id,
        topicId: topic.id,
        reason: overrideReason,
        gateError: options?.gateError ? String(options.gateError) : null,
      };
      writeFileSync(join(library, "archive-override.json"), JSON.stringify(overridePayload, null, 2) + "\n", "utf8");
    }
    purgeJunkFiles(topic.dir);
    return { ...entry, topicId: topic.id };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

const directories = (dir) => {
  try { return readdirClean(dir); }
  catch (error) { if (error.code === "ENOENT") return []; throw error; }
};

const warnedBrokenDirs = new Set();
const filmEntryCache = new Map(); // dir -> { mtimeMs, size, film }

function readFilm(dir, id, topicId) {
  if (!/^[a-f0-9-]{36}$/.test(id)) return null;
  const entryPath = join(dir, "entry.json");
  try {
    const st = statSync(entryPath);
    const cached = filmEntryCache.get(dir);
    if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size && cached.topicId === topicId) {
      return cached.film;
    }
    const entry = JSON.parse(readFileSync(entryPath, "utf8"));
    const projectDir = join(dir, "project");
    const srcDir = realpathSync(join(projectDir, entry.sourceDir));
    if (entry.id !== id || typeof entry.title !== "string" || typeof entry.deliveredAt !== "string"
      || !isInside(realpathSync(projectDir), srcDir) || !filmManifestPath(srcDir)) return null;
    const film = { ...entry, topicId, projectDir, srcDir };
    filmEntryCache.set(dir, { mtimeMs: st.mtimeMs, size: st.size, topicId, film });
    return film;
  } catch (error) {
    filmEntryCache.delete(dir);
    if (!warnedBrokenDirs.has(dir)) {
      warnedBrokenDirs.add(dir);
      console.warn(`[workbench] 跳过异常成片归档 ${dir}：${error instanceof Error ? error.message : String(error)}`);
    }
    return null;
  }
}

function scanFilms(wb) {
  const libraries = [
    ...listTopics(wb).map((topic) => [deliveryFolder(topic), topic.id]),
    [legacyLibrary(wb), null],
  ];
  return libraries.flatMap(([library, topicId]) => directories(library).flatMap((id) => {
    const entry = readFilm(join(library, id), id, topicId);
    return entry ? [entry] : [];
  })).sort((a, b) => b.deliveredAt.localeCompare(a.deliveredAt));
}

export function getFilm(wb, id) {
  if (typeof id !== "string" || !/^[a-f0-9-]{36}$/.test(id)) return null;
  for (const topic of listTopics(wb)) {
    const candidateDir = join(deliveryFolder(topic), id);
    if (!existsSync(candidateDir)) continue;
    const entry = readFilm(candidateDir, id, topic.id);
    if (entry) return entry;
  }
  const legacyDir = join(legacyLibrary(wb), id);
  if (!existsSync(legacyDir)) return null;
  return readFilm(legacyDir, id, null);
}

export function deleteFilm(wb, id) {
  const film = getFilm(wb, id);
  if (!film) return false;
  const archiveDir = dirname(film.projectDir);
  const parentName = basename(dirname(archiveDir));
  if (parentName !== "交付" && parentName !== ".film-library") {
    throw new Error("拒绝删除非交付归档目录");
  }
  rmSync(archiveDir, { recursive: true, force: true });
  return true;
}

export function markFilmFinalized(wb, id) {
  const film = getFilm(wb, id);
  if (!film) return false;
  const entryPath = join(dirname(film.projectDir), "entry.json");
  const raw = JSON.parse(readFileSync(entryPath, "utf8"));
  raw.finalizedAt = new Date().toISOString();
  writeFileSync(entryPath, JSON.stringify(raw));
  return true;
}

export function unmarkFilmFinalized(wb, id) {
  const film = getFilm(wb, id);
  if (!film) return false;
  const entryPath = join(dirname(film.projectDir), "entry.json");
  const raw = JSON.parse(readFileSync(entryPath, "utf8"));
  delete raw.finalizedAt;
  writeFileSync(entryPath, JSON.stringify(raw));
  return true;
}

export function listFilms(wb) {
  return scanFilms(wb)
    .filter((f) => !f.finalizedAt)
    .map(({ id, title, deliveredAt, topicId }) => ({ id, title, deliveredAt, topicId }));
}

export function activeFilmId(wb) {
  try {
    const srcDir = realpathSync(join(wb, "proj"));
    for (const film of scanFilms(wb)) {
      if (film.srcDir === srcDir) return film.id;
    }
    return null;
  } catch {
    return null;
  }
}

export function migrateLegacyLibrary(wb) {
  const library = legacyLibrary(wb);
  for (const id of directories(library)) {
    const entry = readFilm(join(library, id), id, null);
    if (!entry) continue;
    const topic = createTopic(wb, entry.title);
    const destination = deliveryFolder(topic);
    mkdirSync(destination);
    const wasActive = activeFilmId(wb) === id;
    renameSync(join(library, id), join(destination, id));
    if (wasActive) linkFilmProject(wb, getFilm(wb, id).srcDir);
  }
}

export function linkFilmProject(wb, srcDir, log = () => {}) {
  const link = join(wb, "proj");
  let old;
  try { old = lstatSync(link); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  if (old && !old.isSymbolicLink()) throw new Error("proj 是真实文件或目录，保留不覆盖");
  const count = syncProjectPublic(resolveProjectPublicDir(srcDir), join(wb, "public"), join(wb, ".public-copies.json"), log);
  // Create the replacement before removing the old link.
  const next = join(wb, ".proj-" + randomUUID());
  linkDir(srcDir, next);
  try {
    if (process.platform === "win32" && old) rmSync(link);
    renameSync(next, link);
  } finally {
    rmSync(next, { force: true });
  }
  log(`已链接 ${srcDir} → proj，public/ ${count} 项`);
}

export function migrateFilmDelivery(wb) {
  const receipt = join(wb, ".film-delivery.json");
  if (!existsSync(receipt)) return;
  const { manifest, hash } = JSON.parse(readFileSync(receipt, "utf8"));
  if (!existsSync(manifest)) return;
  // Only migrate the version that was previously marked as delivered.
  if (createHash("sha256").update(readFileSync(manifest)).digest("hex") !== hash) return;
  const srcDir = dirname(manifest);
  const root = dirname(srcDir);
  archiveFilm(wb, basename(root) === "remotion" ? dirname(root) : root, srcDir);
  rmSync(receipt);
}
