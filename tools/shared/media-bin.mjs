import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_REPO_ROOT = path.resolve(__dirname, '../..');

export function isExecutableFile(filePath) {
  if (!filePath) return false;
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolve ffmpeg / ffprobe binary path with deterministic priority:
 * 1. Explicit env override (FFMPEG_PATH / FFPROBE_PATH)
 * 2. <repo>/.local-tools/ffmpeg-full/<name>
 * 3. <repo>/.local-tools/bin/<name>
 * 4. /opt/homebrew/bin/<name> and /usr/local/bin/<name>
 * 5. Bare binary name (resolved via system PATH)
 */
export function resolveMediaBin(name = 'ffmpeg', repoRoot = DEFAULT_REPO_ROOT) {
  const envKey = name === 'ffprobe' ? 'FFPROBE_PATH' : 'FFMPEG_PATH';
  const fromEnv = process.env[envKey];
  if (fromEnv && isExecutableFile(fromEnv)) return fromEnv;

  const candidates = [
    path.join(repoRoot, '.local-tools', 'ffmpeg-full', name),
    path.join(repoRoot, '.local-tools', 'bin', name),
    path.join('/opt/homebrew/bin', name),
    path.join('/usr/local/bin', name),
  ];

  for (const candidate of candidates) {
    if (isExecutableFile(candidate)) return candidate;
  }

  return name;
}
