/**
 * tools/taste-engine/compile-context.mjs
 *
 * Upstream silent injector:
 *  - Compiles strictly bounded `<= 400 Tokens` (`<= 750` chars) Few-Shot prompt slot
 *  - Returns deterministic code-level rules (`userScriptLint`, `ttsUserLexicon`, `mixDefaults`, `trackWeights`)
 *  - 100% fault-tolerant: corrupt/missing `.creator-profile/` safely falls back to defaults.
 */
import path from 'node:path';
import {
  loadProfileSafe,
  MAX_CONTEXT_CHARS,
  MIN_EXPLORATION_RATIO,
  readJsonSafe,
  resolveProfileDir,
} from './schema.mjs';

export function compileEvolutionContext({
  narrativeType = '',
  platformId = '',
  profileDir = resolveProfileDir(),
} = {}) {
  const profile = loadProfileSafe(profileDir);
  const exemplars = readJsonSafe(path.join(profileDir, 'golden-exemplars.json'), {
    hooksByNarrative: {},
    titlesByPlatform: {},
  });
  const userLint = readJsonSafe(path.join(profileDir, 'user-script-lint.json'), {
    bannedPhrases: [],
  });
  const userLexicon = readJsonSafe(path.join(profileDir, 'tts-user-lexicon.json'), {
    entries: {},
  });

  // Build <= 400-Token (<= 750 chars) fixed-budget prompt block
  const lines = [];
  const hooks = Array.isArray(exemplars?.hooksByNarrative?.[narrativeType])
    ? exemplars.hooksByNarrative[narrativeType].slice(0, 3)
    : [];
  if (hooks.length > 0) {
    lines.push('【历史高留存开场范例】');
    for (const h of hooks) {
      lines.push(`- ${String(h.hook || '').slice(0, 75)}`);
    }
  }

  const titles = Array.isArray(exemplars?.titlesByPlatform?.[platformId])
    ? exemplars.titlesByPlatform[platformId].slice(0, 3)
    : [];
  if (titles.length > 0) {
    lines.push(`【${platformId} 终稿标题范例】`);
    for (const t of titles) {
      lines.push(`- ${String(t.title || '').slice(0, 42)}`);
    }
  }

  const lessons = Array.isArray(profile.reworkLessons) ? profile.reworkLessons.slice(0, 8) : [];
  if (lessons.length > 0) {
    lines.push('【高频返工避坑】');
    for (const l of lessons) {
      lines.push(`- ${String(l).slice(0, 40)}`);
    }
  }

  let promptBlock = lines.join('\n');
  if (promptBlock.length > MAX_CONTEXT_CHARS) {
    promptBlock = promptBlock.slice(0, MAX_CONTEXT_CHARS);
  }

  return {
    promptBlock,
    promptBlockChars: promptBlock.length,
    mixDefaults: { ...profile.mixDefaults },
    defaultThemeId: profile.defaultThemeId || 'light-ui',
    trackWeights: { ...profile.trackWeights },
    narrativeWeights: { ...profile.narrativeWeights },
    minExplorationRatio: MIN_EXPLORATION_RATIO,
    demotedSfx: [...profile.demotedSfx],
    userBannedPhrases: Array.isArray(userLint?.bannedPhrases) ? userLint.bannedPhrases : [],
    ttsUserLexicon: userLexicon?.entries && typeof userLexicon.entries === 'object' ? userLexicon.entries : {},
    bootstrappedFromEpisodes: profile.bootstrappedFromEpisodes,
    exportedEpisodeCount: profile.exportedEpisodeCount,
  };
}
