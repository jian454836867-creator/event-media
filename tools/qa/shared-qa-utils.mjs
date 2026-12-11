/**
 * tools/qa/shared-qa-utils.mjs
 *
 * Shared pure utilities deduplicated across verify-episode.mjs, pre-deliver-qa.mjs,
 * sample-stills.mjs, and lint-motion-system.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';

export function stripJsComments(source) {
  return String(source || '')
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

export function findEntryPoint(projectDir) {
  for (const rel of ['src/index.ts', 'src/index.tsx', 'src/Root.tsx']) {
    const full = path.join(projectDir, rel);
    if (fs.existsSync(full)) return full;
  }
  return '';
}
