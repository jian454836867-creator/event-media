/**
 * tools/taste-engine/transcript-reader.mjs
 *
 * Read-only local Antigravity conversation transcript reader for Sensor B.
 * Extracts user rework instructions sent after the first `--deliver` timestamp
 * from `~/.gemini/antigravity/brain/<conversationId>/.system_generated/logs/transcript.jsonl`.
 * Silently returns `[]` if missing, unreadable, or outside local brain root.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function resolveBrainRoot(overrideRoot) {
  if (overrideRoot) return path.resolve(overrideRoot);
  if (process.env.ANTIGRAVITY_BRAIN_ROOT) return path.resolve(process.env.ANTIGRAVITY_BRAIN_ROOT);
  return path.join(os.homedir(), '.gemini', 'antigravity', 'brain');
}

function extractTextFromEntry(entry) {
  if (!entry || typeof entry !== 'object') return '';
  if (typeof entry.text === 'string') return entry.text;
  if (typeof entry.content === 'string') return entry.content;
  if (typeof entry.message === 'string') return entry.message;
  if (Array.isArray(entry.parts)) {
    return entry.parts
      .map((p) => (typeof p === 'string' ? p : typeof p?.text === 'string' ? p.text : ''))
      .filter(Boolean)
      .join(' ');
  }
  return '';
}

function isUserRole(entry) {
  const role = String(entry?.role || entry?.type || entry?.sender || '').toLowerCase();
  return role === 'user' || role === 'human' || role === 'user_request';
}

export function readSessionReworkInstructions(
  conversationId,
  { afterIsoTime = '', brainRoot = resolveBrainRoot(), maxItems = 12 } = {},
) {
  const cid = String(conversationId || '').trim();
  if (!cid || /[/\\.]/.test(cid.replace(/-/g, ''))) return [];
  const transcriptPath = path.join(brainRoot, cid, '.system_generated', 'logs', 'transcript.jsonl');
  if (!fs.existsSync(transcriptPath)) return [];

  const afterMs = afterIsoTime ? Date.parse(afterIsoTime) : 0;
  const results = [];

  try {
    const raw = fs.readFileSync(transcriptPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      if (!line.trim()) continue;
      let parsed;
      try {
        parsed = JSON.parse(line);
      } catch {
        continue;
      }
      if (!isUserRole(parsed)) continue;
      const tsStr = parsed.timestamp || parsed.ts || parsed.createdAt || '';
      const tsMs = tsStr ? Date.parse(tsStr) : 0;
      if (afterMs > 0 && tsMs > 0 && tsMs < afterMs) continue;
      const text = extractTextFromEntry(parsed).replace(/\s+/g, ' ').trim();
      if (!text || text.length < 4) continue;
      results.push({
        timestamp: tsStr || '',
        text: text.slice(0, 220),
      });
      if (results.length >= maxItems) break;
    }
  } catch {
    return [];
  }

  return results;
}
