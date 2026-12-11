#!/usr/bin/env node
/**
 * tools/taste-engine/bootstrap-history.mjs
 *
 * Idempotent, 100% read-only Day-1 cold-start scanner over `项目输出/001EV..013EV+`.
 * Never modifies any historical episode directory.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readdirClean } from '../shared/fs-clean.mjs';
import { harvestExportEvent, harvestPromoteEvent } from './harvest-episode.mjs';
import { loadProfileSafe, readJsonSafe, REPO_ROOT, resolveProfileDir, saveProfileAtomic } from './schema.mjs';

export function bootstrapHistoryProfile({
  topicsRoot = path.join(REPO_ROOT, '项目输出'),
  profileDir = resolveProfileDir(),
  force = false,
} = {}) {
  const existing = loadProfileSafe(profileDir);
  if (!force && existing.bootstrappedFromEpisodes > 0) {
    return { ok: true, skipped: true, bootstrappedFromEpisodes: existing.bootstrappedFromEpisodes };
  }
  if (!fs.existsSync(topicsRoot)) {
    return { ok: true, skipped: false, bootstrappedFromEpisodes: 0 };
  }

  const dirs = readdirClean(topicsRoot)
    .filter((name) => /^\d{3}EV-/.test(name))
    .sort();

  const seenTitles = new Set();
  let scannedCount = 0;

  for (const name of dirs) {
    const topicDir = path.join(topicsRoot, name);
    if (!fs.statSync(topicDir).isDirectory()) continue;
    const meta = readJsonSafe(path.join(topicDir, '选题.json'), null);
    if (!meta) continue;

    // Deduplicate repeated test/clone topics with identical titles
    const titleKey = String(meta.title || '').trim();
    const hasFinal = fs.existsSync(path.join(topicDir, '定稿.json'));
    if (titleKey && seenTitles.has(titleKey) && !hasFinal) continue;
    if (titleKey) seenTitles.add(titleKey);

    harvestPromoteEvent({
      topicDir,
      trackId: meta.trackId,
      narrativeType: meta.narrativeType,
      profileDir,
    });

    if (hasFinal || fs.existsSync(path.join(topicDir, '文案', 'pronunciation.json'))) {
      harvestExportEvent({ topicDir, profileDir });
    }
    scannedCount += 1;
  }

  const profile = loadProfileSafe(profileDir);
  profile.bootstrappedFromEpisodes = scannedCount;
  saveProfileAtomic(profileDir, profile);

  return {
    ok: true,
    skipped: false,
    bootstrappedFromEpisodes: scannedCount,
    profileDir,
  };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const force = process.argv.includes('--force');
  const res = bootstrapHistoryProfile({ force });
  console.log(JSON.stringify(res, null, 2));
}
