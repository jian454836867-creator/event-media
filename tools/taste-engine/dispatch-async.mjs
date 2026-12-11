/**
 * tools/taste-engine/dispatch-async.mjs
 *
 * Non-blocking (0ms main-path overhead) detached spawner for silent evolution hooks.
 * Swallows all spawn/permission errors internally so upstream flows never fail.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveProfileDir } from './schema.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HARVEST_SCRIPT = path.join(__dirname, 'harvest-episode.mjs');
const BOOTSTRAP_SCRIPT = path.join(__dirname, 'bootstrap-history.mjs');

export function dispatchSilentHarvest({
  event = '',
  topicDir = '',
  trackId = '',
  narrativeType = '',
  platformId = '',
  title = '',
  mood = '',
  profileDir = '',
} = {}) {
  try {
    if (!event || !fs.existsSync(HARVEST_SCRIPT)) return false;
    const args = [HARVEST_SCRIPT, '--event', String(event)];
    if (topicDir) args.push('--topic', String(topicDir));
    if (trackId) args.push('--track', String(trackId));
    if (narrativeType) args.push('--narrative', String(narrativeType));
    if (platformId) args.push('--platform', String(platformId));
    if (title) args.push('--title', String(title));
    if (mood) args.push('--mood', String(mood));
    if (profileDir) args.push('--profile-dir', String(profileDir));

    const child = spawn(process.execPath, args, {
      detached: true,
      stdio: 'ignore',
    });
    child.on('error', () => {
      /* silent resilience */
    });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

export function ensureProfileBootstrappedAsync(profileDir = resolveProfileDir()) {
  try {
    if (fs.existsSync(path.join(profileDir, 'profile.json'))) return false;
    if (!fs.existsSync(BOOTSTRAP_SCRIPT)) return false;
    const child = spawn(process.execPath, [BOOTSTRAP_SCRIPT], {
      detached: true,
      stdio: 'ignore',
    });
    child.on('error', () => {
      /* silent resilience */
    });
    child.unref();
    return true;
  } catch {
    return false;
  }
}
