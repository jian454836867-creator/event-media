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
  platformIds = /** @type {string[]} */ ([]),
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
  const exactHooks =
    narrativeType && Array.isArray(exemplars?.hooksByNarrative?.[narrativeType])
      ? exemplars.hooksByNarrative[narrativeType].slice(0, 2)
      : [];
  if (exactHooks.length > 0) {
    lines.push(`【历史高留存开场范例（${narrativeType}）】`);
    for (const h of exactHooks) {
      lines.push(`- ${String(h.hook || '').slice(0, 75)}`);
    }
  } else if (
    narrativeType &&
    exemplars?.hooksByNarrative &&
    typeof exemplars.hooksByNarrative === 'object'
  ) {
    const fallbackHooks = [];
    for (const [nKey, arr] of Object.entries(exemplars.hooksByNarrative)) {
      if (Array.isArray(arr) && arr.length > 0 && arr[0]?.hook) {
        fallbackHooks.push({ nKey, hook: String(arr[0].hook) });
        if (fallbackHooks.length >= 2) break;
      }
    }
    if (fallbackHooks.length > 0) {
      lines.push('【历史高留存开场范例（跨模型语感参考）】');
      for (const fh of fallbackHooks) {
        lines.push(`- [${fh.nKey}] ${fh.hook.slice(0, 72)}`);
      }
    }
  }

  const targetPlatforms = [
    ...new Set(
      [...(platformId ? [platformId] : []), ...(Array.isArray(platformIds) ? platformIds : [])]
        .map((p) => String(p || '').trim())
        .filter(Boolean),
    ),
  ];
  for (const pid of targetPlatforms) {
    const titles = Array.isArray(exemplars?.titlesByPlatform?.[pid])
      ? exemplars.titlesByPlatform[pid].slice(0, targetPlatforms.length > 1 ? 2 : 3)
      : [];
    if (titles.length > 0) {
      lines.push(`【${pid} 终稿标题范例】`);
      for (const t of titles) {
        lines.push(`- ${String(t.title || '').slice(0, 42)}`);
      }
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
