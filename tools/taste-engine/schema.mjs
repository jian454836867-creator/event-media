/**
 * tools/taste-engine/schema.mjs
 *
 * SSOT schema, hard safety bounds (clamped to investigation-rules.mjs & AGENTS.md),
 * EWMA math, half-life decay, and safe atomic persistence for `.creator-profile/`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileAtomic } from '../shared/fs-clean.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '../..');

export const PROFILE_SCHEMA_VERSION = 1;
export const EWMA_ALPHA = 0.30;
export const CONSENSUS_MIN_EPISODES = 3;
export const CONSENSUS_WINDOW_EPISODES = 5;
export const SLIDING_WINDOW_EPISODES = 12;
export const HALF_LIFE_EPISODES = 8;
export const MIN_EXPLORATION_RATIO = 0.15;
export const MAX_CONTEXT_CHARS = 750; // <= 400 Tokens hard cap

/**
 * Physical safety corridors — evolution may converge within these bounds,
 * NEVER violate AGENTS.md / investigation-rules.mjs hard minimums.
 */
export const CREATOR_PROFILE_BOUNDS = Object.freeze({
  bgmVolume: Object.freeze({ min: 0.06, max: 0.22, default: 0.12 }),
  duckFloor: Object.freeze({ min: 0.18, max: 0.55, default: 0.35 }),
  sfxVolume: Object.freeze({ min: 0.08, max: 0.24, default: 0.14 }),
  speedPct: Object.freeze({ min: 95, max: 115, default: 103 }),
  outroHoldSec: Object.freeze({ min: 1.5, max: 4.0, default: 2.0 }),
  extraReadFrames: Object.freeze({ min: 0, max: 30, default: 0 }),
  sfxPerMin: Object.freeze({ min: 1.0, max: 6.0, default: 3.0 }),
});

export function resolveProfileDir(overrideDir) {
  if (overrideDir) return path.resolve(overrideDir);
  if (process.env.EVENT_MEDIA_PROFILE_DIR) return path.resolve(process.env.EVENT_MEDIA_PROFILE_DIR);
  return path.join(REPO_ROOT, '.creator-profile');
}

export function clamp(val, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export function ewmaStep(prev, sample, bounds, alpha = EWMA_ALPHA) {
  const safePrev = clamp(prev ?? bounds.default, bounds.min, bounds.max);
  const safeSample = Number(sample);
  if (!Number.isFinite(safeSample)) return safePrev;
  const blended = (1 - alpha) * safePrev + alpha * safeSample;
  return Number(clamp(blended, bounds.min, bounds.max).toFixed(4));
}

export function decayWeight(ageEpisodes, halfLife = HALF_LIFE_EPISODES) {
  const age = Math.max(0, Number(ageEpisodes) || 0);
  return Math.pow(0.5, age / Math.max(1, halfLife));
}

export function createDefaultProfile() {
  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    bootstrappedFromEpisodes: 0,
    exportedEpisodeCount: 0,
    defaultThemeId: 'light-ui',
    mixDefaults: {
      bgmVolume: CREATOR_PROFILE_BOUNDS.bgmVolume.default,
      duckFloor: CREATOR_PROFILE_BOUNDS.duckFloor.default,
      sfxVolume: CREATOR_PROFILE_BOUNDS.sfxVolume.default,
      speedPct: CREATOR_PROFILE_BOUNDS.speedPct.default,
      outroHoldSec: CREATOR_PROFILE_BOUNDS.outroHoldSec.default,
      extraReadFrames: CREATOR_PROFILE_BOUNDS.extraReadFrames.default,
      sfxPerMin: CREATOR_PROFILE_BOUNDS.sfxPerMin.default,
    },
    trackWeights: {},
    narrativeWeights: {},
    archetypeStats: {},
    demotedSfx: [],
    coverMoodWeights: {},
    reworkLessons: [],
    // Sliding window of recent exported episode IDs (max 12)
    recentExportedIds: [],
    // Observation ledger for N>=3 consensus gate (key -> array of distinct episodeIds)
    observations: {
      deletedPhrases: {},
      deletedSfx: {},
    },
  };
}

export function sanitizeProfile(raw) {
  const base = createDefaultProfile();
  if (!raw || typeof raw !== 'object') return base;
  const mix = raw.mixDefaults && typeof raw.mixDefaults === 'object' ? raw.mixDefaults : {};
  const clampedMix = {};
  for (const [key, b] of Object.entries(CREATOR_PROFILE_BOUNDS)) {
    clampedMix[key] = clamp(mix[key] ?? b.default, b.min, b.max);
  }
  return {
    ...base,
    ...raw,
    schemaVersion: PROFILE_SCHEMA_VERSION,
    mixDefaults: clampedMix,
    trackWeights: raw.trackWeights && typeof raw.trackWeights === 'object' ? raw.trackWeights : {},
    narrativeWeights: raw.narrativeWeights && typeof raw.narrativeWeights === 'object' ? raw.narrativeWeights : {},
    archetypeStats: raw.archetypeStats && typeof raw.archetypeStats === 'object' ? raw.archetypeStats : {},
    demotedSfx: Array.isArray(raw.demotedSfx) ? raw.demotedSfx : [],
    coverMoodWeights: raw.coverMoodWeights && typeof raw.coverMoodWeights === 'object' ? raw.coverMoodWeights : {},
    reworkLessons: Array.isArray(raw.reworkLessons) ? raw.reworkLessons.slice(0, 8) : [],
    recentExportedIds: Array.isArray(raw.recentExportedIds)
      ? raw.recentExportedIds.slice(-SLIDING_WINDOW_EPISODES)
      : [],
    observations: {
      deletedPhrases:
        raw.observations?.deletedPhrases && typeof raw.observations.deletedPhrases === 'object'
          ? raw.observations.deletedPhrases
          : {},
      deletedSfx:
        raw.observations?.deletedSfx && typeof raw.observations.deletedSfx === 'object'
          ? raw.observations.deletedSfx
          : {},
    },
  };
}

export function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

export function loadProfileSafe(profileDir = resolveProfileDir()) {
  const raw = readJsonSafe(path.join(profileDir, 'profile.json'), null);
  return sanitizeProfile(raw);
}

export function saveProfileAtomic(profileDir, profile) {
  fs.mkdirSync(profileDir, { recursive: true });
  const clean = sanitizeProfile(profile);
  clean.updatedAt = new Date().toISOString();
  writeFileAtomic(path.join(profileDir, 'profile.json'), JSON.stringify(clean, null, 2) + '\n');
  return clean;
}

export function appendEvolutionJournal(profileDir, entry) {
  try {
    fs.mkdirSync(profileDir, { recursive: true });
    const line = JSON.stringify({ ts: new Date().toISOString(), ...entry }) + '\n';
    fs.appendFileSync(path.join(profileDir, 'evolution-journal.jsonl'), line, 'utf8');
  } catch {
    // Silent resilience: journal write failure must never throw
  }
}
