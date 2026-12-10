import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * Returns true for macOS AppleDouble / Finder / Explorer metadata junk files.
 */
export function isJunkFile(name) {
  const base = path.basename(String(name ?? ''));
  return (
    base.startsWith('._') ||
    base === '.DS_Store' ||
    base === 'Thumbs.db' ||
    base === 'desktop.ini'
  );
}

/**
 * Wrapper around fs.readdirSync that filters out macOS AppleDouble (`._*`)
 * and OS metadata files. Supports `{ withFileTypes: true }`.
 */
export function readdirClean(dir, options) {
  const entries = fs.readdirSync(dir, options);
  return entries.filter((entry) => {
    const name = typeof entry === 'string' ? entry : entry.name;
    return !isJunkFile(name);
  });
}

/**
 * Recursively deletes OS metadata junk files (`._*`, `.DS_Store`, `Thumbs.db`, `desktop.ini`)
 * inside `rootDir` without crossing symlinks or descending into `node_modules` / `.git`.
 */
export function purgeJunkFiles(rootDir) {
  const removedPaths = [];
  if (!rootDir || !fs.existsSync(rootDir)) {
    return { removedCount: 0, removedPaths };
  }

  const walk = (current) => {
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      const full = path.join(current, ent.name);
      if (isJunkFile(ent.name)) {
        try {
          if (!ent.isDirectory()) {
            fs.rmSync(full, { force: true });
            removedPaths.push(full);
          }
        } catch {
          // Ignore transient race/permission errors during cleanup
        }
        continue;
      }
      if (ent.isSymbolicLink()) continue;
      if (ent.isDirectory()) {
        if (ent.name === 'node_modules' || ent.name === '.git') continue;
        walk(full);
      }
    }
  };

  walk(path.resolve(rootDir));
  return { removedCount: removedPaths.length, removedPaths };
}

/**
 * Atomically writes a file by writing to a unique sibling temp file and renaming.
 * Optionally sets file permissions (e.g. `{ mode: 0o600 }`).
 */
export function writeFileAtomic(filePath, data, options = {}) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const encoding = typeof options === 'string' ? options : options.encoding;
  const mode = typeof options === 'object' && options !== null ? options.mode : undefined;
  const tmpName = `.${path.basename(filePath)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  try {
    const writeOpts = {};
    if (encoding) writeOpts.encoding = encoding;
    if (mode !== undefined) writeOpts.mode = mode;
    fs.writeFileSync(tmpPath, data, writeOpts);
    if (mode !== undefined) {
      try {
        fs.chmodSync(tmpPath, mode);
      } catch {
        // Ignore chmod errors on unsupported filesystems
      }
    }
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      fs.rmSync(tmpPath, { force: true });
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}
