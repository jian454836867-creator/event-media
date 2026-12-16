/**
 * tools/shared/provenance-kernel.mjs
 *
 * Unified Provenance & Receipt Kernel (SSOT).
 * Serves both:
 *  1. Tamper-proof SHA-256 upstream invalidation across all pipeline & QA stages
 *  2. Immutable v0 baseline snapshots for the silent self-evolution engine (tools/taste-engine/)
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isJunkFile, readdirClean, writeFileAtomic } from './fs-clean.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');

export const RECEIPT_SCHEMA_VERSION = 1;

export const VALID_STAGE_IDS = new Set([
  'research',
  'narration',
  'cues',
  'shots_compile',
  'verify_episode',
  'pre_deliver_qa',
  'deliver_prep',
  'final_review',
  'deliver',
  'export',
]);

const DEFAULT_SRC_EXTS = new Set(['.ts', '.tsx', '.js', '.mjs', '.json', '.css']);

function canonicalizeValue(val) {
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map(canonicalizeValue);
  const out = {};
  for (const k of Object.keys(val).sort()) {
    if (val[k] !== undefined) out[k] = canonicalizeValue(val[k]);
  }
  return out;
}

export function sha256Buffer(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

export function sha256Json(value) {
  return sha256Buffer(Buffer.from(JSON.stringify(canonicalizeValue(value)), 'utf8'));
}

export function sha256File(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return '';
  const st = fs.statSync(filePath);
  if (!st.isFile()) return '';
  return sha256Buffer(fs.readFileSync(filePath));
}

/**
 * Deterministic SHA-256 over all matching source files in a directory tree.
 * Ignores node_modules, .cache, out, dist, and macOS junk files.
 */
export function computeTreeHash(rootDir, options = {}) {
  if (!rootDir || !fs.existsSync(rootDir)) return '';
  const exts = options.exts instanceof Set ? options.exts : DEFAULT_SRC_EXTS;
  const ignoreDirs = new Set(options.ignoreDirs || ['node_modules', '.cache', 'out', 'dist', 'build']);
  const relFiles = [];

  const walk = (dir, relBase) => {
    for (const name of readdirClean(dir)) {
      if (isJunkFile(name)) continue;
      const full = path.join(dir, name);
      const rel = relBase ? `${relBase}/${name}` : name;
      const st = fs.statSync(full);
      if (st.isDirectory()) {
        if (ignoreDirs.has(name)) continue;
        walk(full, rel);
      } else if (st.isFile()) {
        const ext = path.extname(name).toLowerCase();
        if (exts.size === 0 || exts.has(ext)) {
          relFiles.push({ rel, full });
        }
      }
    }
  };

  walk(rootDir, '');
  relFiles.sort((a, b) => a.rel.localeCompare(b.rel));

  const hash = createHash('sha256');
  for (const { rel, full } of relFiles) {
    hash.update(rel);
    hash.update('\0');
    hash.update(fs.readFileSync(full));
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 24);
}

/**
 * Fast deterministic content fingerprint for large media directories (工程/public/**).
 * Hashes relative path + byte size + first 64KB + last 64KB of each file, so 500MB videos
 * hash in milliseconds while catching any media replacement or re-encode.
 */
export function computePublicMediaFingerprint(publicDir) {
  if (!publicDir || !fs.existsSync(publicDir)) return '';
  const relFiles = [];

  const walk = (dir, relBase) => {
    for (const name of readdirClean(dir)) {
      if (isJunkFile(name)) continue;
      const full = path.join(dir, name);
      const rel = relBase ? `${relBase}/${name}` : name;
      const st = fs.statSync(full);
      if (st.isDirectory()) {
        if (name === '.cache') continue;
        walk(full, rel);
      } else if (st.isFile()) {
        relFiles.push({ rel, full });
      }
    }
  };

  walk(publicDir, '');
  relFiles.sort((a, b) => a.rel.localeCompare(b.rel));

  const SAMPLE_BYTES = 65536;
  const hash = createHash('sha256');
  for (const { rel, full } of relFiles) {
    const st = fs.statSync(full);
    hash.update(`${rel}:${st.size}:`);
    const fd = fs.openSync(full, 'r');
    try {
      const headLen = Math.min(SAMPLE_BYTES, st.size);
      if (headLen > 0) {
        const headBuf = Buffer.allocUnsafe(headLen);
        fs.readSync(fd, headBuf, 0, headLen, 0);
        hash.update(headBuf);
      }
      if (st.size > SAMPLE_BYTES) {
        const tailLen = Math.min(SAMPLE_BYTES, st.size - SAMPLE_BYTES);
        const tailBuf = Buffer.allocUnsafe(tailLen);
        fs.readSync(fd, tailBuf, 0, tailLen, st.size - tailLen);
        hash.update(tailBuf);
      }
    } finally {
      fs.closeSync(fd);
    }
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 24);
}

const AUDIO_ONLY_PUBLIC_DIRS = new Set(['audio', 'narration', 'sfx', 'bgm']);

/**
 * Deterministic fingerprint over visual assets only under 工程/public/**.
 * Excludes audio/narration/sfx/bgm so audio-manifest or SFX tweaks do not invalidate Chromium still receipts.
 */
export function computeVisualPublicFingerprint(publicDir) {
  if (!publicDir || !fs.existsSync(publicDir)) return '';
  const relFiles = [];

  const walk = (dir, relBase) => {
    for (const name of readdirClean(dir)) {
      if (isJunkFile(name)) continue;
      const full = path.join(dir, name);
      const rel = relBase ? `${relBase}/${name}` : name;
      const st = fs.statSync(full);
      if (st.isDirectory()) {
        if (name === '.cache') continue;
        if (!relBase && AUDIO_ONLY_PUBLIC_DIRS.has(name.toLowerCase())) continue;
        walk(full, rel);
      } else if (st.isFile()) {
        relFiles.push({ rel, full });
      }
    }
  };

  walk(publicDir, '');
  relFiles.sort((a, b) => a.rel.localeCompare(b.rel));

  const SAMPLE_BYTES = 65536;
  const hash = createHash('sha256');
  for (const { rel, full } of relFiles) {
    const st = fs.statSync(full);
    hash.update(`${rel}:${st.size}:`);
    const fd = fs.openSync(full, 'r');
    try {
      const headLen = Math.min(SAMPLE_BYTES, st.size);
      if (headLen > 0) {
        const headBuf = Buffer.allocUnsafe(headLen);
        fs.readSync(fd, headBuf, 0, headLen, 0);
        hash.update(headBuf);
      }
      if (st.size > SAMPLE_BYTES) {
        const tailLen = Math.min(SAMPLE_BYTES, st.size - SAMPLE_BYTES);
        const tailBuf = Buffer.allocUnsafe(tailLen);
        fs.readSync(fd, tailBuf, 0, tailLen, st.size - tailLen);
        hash.update(tailBuf);
      }
    } finally {
      fs.closeSync(fd);
    }
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 24);
}

export const TOPIC_META_FILES = [
  '文案/script.json',
  '文案/vernacular-ledger.json',
  '文案/pronunciation.json',
  '文案/research-dossier.json',
  '文案/locked-evidence.json',
  '素材/asset-coverage.json',
  '文案/shots-plan.json',
  '文案/review/audio_qa_report.json',
  '素材/evidence/manifest.json',
  '交付包/package.json',
];

/**
 * Deterministic fingerprint over all key metadata, evidence, script & publish package files.
 */
export function computeTopicMetaFingerprint(topicDir) {
  if (!topicDir || !fs.existsSync(topicDir)) return '';
  const hash = createHash('sha256');
  for (const rel of TOPIC_META_FILES) {
    const full = path.join(topicDir, rel);
    const fh = sha256File(full);
    hash.update(`${rel}=${fh}\n`);
  }
  return hash.digest('hex').slice(0, 24);
}

/**
 * Per-file digest map over TOPIC_META_FILES for human-readable invalidation diagnostics.
 * Missing files are recorded as null.
 */
export function computeTopicMetaFileDigests(topicDir) {
  const digests = {};
  for (const rel of TOPIC_META_FILES) {
    const full = topicDir ? path.join(topicDir, rel) : '';
    const fh = full ? sha256File(full) : '';
    digests[rel] = fh ? fh.slice(0, 12) : null;
  }
  return digests;
}

/**
 * Fingerprint specification version over TOPIC_META_FILES list order and schema.
 */
export function computeFingerprintSpecVersion() {
  return sha256Buffer(Buffer.from(`${TOPIC_META_FILES.join('|')}:v2`, 'utf8')).slice(0, 12);
}

/**
 * Returns the relative paths in TOPIC_META_FILES whose digest changed between recorded and current maps.
 */
export function diffTopicMetaFileDigests(recordedMetaFiles, currentMetaFiles) {
  if (!recordedMetaFiles || typeof recordedMetaFiles !== 'object') return [];
  const cur = currentMetaFiles && typeof currentMetaFiles === 'object' ? currentMetaFiles : {};
  const keys = new Set([...TOPIC_META_FILES, ...Object.keys(recordedMetaFiles), ...Object.keys(cur)]);
  const changed = [];
  for (const rel of keys) {
    const prevVal = recordedMetaFiles[rel] ?? null;
    const nextVal = cur[rel] ?? null;
    if (prevVal !== nextVal) changed.push(rel);
  }
  return changed;
}

let cachedRuleVersion = null;
export function computeRuleEngineVersion(repoRoot = REPO_ROOT) {
  if (repoRoot === REPO_ROOT && cachedRuleVersion) return cachedRuleVersion;
  const hash = createHash('sha256');
  for (const rel of [
    'tools/shared/script-lint-rules.json',
    'assets/lib/catalog/catalog.ts',
  ]) {
    const full = path.join(repoRoot, rel);
    hash.update(`${rel}=${sha256File(full)}\n`);
  }
  const ver = hash.digest('hex').slice(0, 12);
  if (repoRoot === REPO_ROOT) cachedRuleVersion = ver;
  return ver;
}

export function buildStageReceipt({
  stageId,
  topicId,
  inputs = {},
  outputs = {},
  v0Pointer = '',
  metrics = {},
  ok = true,
  toolVersion = computeRuleEngineVersion(),
  fingerprintVersion = computeFingerprintSpecVersion(),
}) {
  if (!VALID_STAGE_IDS.has(stageId)) {
    throw new Error(`Invalid StageReceipt stageId: ${stageId}`);
  }
  return {
    schemaVersion: RECEIPT_SCHEMA_VERSION,
    stageId,
    topicId: String(topicId || ''),
    generatedAt: new Date().toISOString(),
    toolVersion: String(toolVersion || ''),
    fingerprintVersion: String(fingerprintVersion || ''),
    inputs: { ...inputs },
    outputs: { ...outputs },
    ...(v0Pointer ? { v0Pointer: String(v0Pointer) } : {}),
    metrics: { ...metrics },
    ok: Boolean(ok),
  };
}

export function getProvenanceDir(topicDir) {
  return path.join(topicDir, '文案', 'provenance');
}

export function getReceiptsPath(topicDir) {
  return path.join(getProvenanceDir(topicDir), 'receipts.json');
}

export function readStageReceipts(topicDir) {
  const file = getReceiptsPath(topicDir);
  if (!fs.existsSync(file)) {
    return { schemaVersion: RECEIPT_SCHEMA_VERSION, stages: {}, history: [] };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      schemaVersion: RECEIPT_SCHEMA_VERSION,
      stages: raw?.stages && typeof raw.stages === 'object' ? raw.stages : {},
      history: Array.isArray(raw?.history) ? raw.history : [],
    };
  } catch {
    return { schemaVersion: RECEIPT_SCHEMA_VERSION, stages: {}, history: [] };
  }
}

export function writeStageReceipt(topicDir, receipt) {
  const ledger = readStageReceipts(topicDir);
  ledger.stages[receipt.stageId] = receipt;
  ledger.history.push({
    stageId: receipt.stageId,
    generatedAt: receipt.generatedAt,
    ok: receipt.ok,
    receiptHash: sha256Json(receipt).slice(0, 16),
  });
  if (ledger.history.length > 64) {
    ledger.history = ledger.history.slice(-64);
  }
  const file = getReceiptsPath(topicDir);
  writeFileAtomic(file, JSON.stringify(ledger, null, 2) + '\n');
  return {
    path: file,
    receiptHash: sha256Json(receipt).slice(0, 16),
    receipt,
  };
}

/**
 * Verifies that every expected upstream input hash in `currentInputs`
 * matches the recorded `receipt.inputs`.
 */
export function verifyReceiptInputs(receipt, currentInputs = {}) {
  const mismatches = [];
  if (!receipt || typeof receipt !== 'object' || !receipt.inputs) {
    return {
      fresh: false,
      mismatches: [{ key: 'receipt', expected: 'present', actual: 'missing' }],
    };
  }
  for (const [key, actual] of Object.entries(currentInputs)) {
    if (!actual) continue;
    const expected = receipt.inputs[key] || '';
    if (expected !== actual) {
      mismatches.push({ key, expected: expected || '(missing)', actual });
    }
  }
  return {
    fresh: mismatches.length === 0,
    mismatches,
  };
}

/**
 * Write-once immutable v0 baseline snapshot for silent self-evolution diffing.
 * Never overwrites an existing v0 snapshot.
 */
export function freezeV0Snapshot(topicDir, snapshotName, payload) {
  const safeName = String(snapshotName || 'baseline').replace(/[^a-zA-Z0-9._-]+/g, '_');
  const filePath = path.join(getProvenanceDir(topicDir), `v0-${safeName}.json`);
  if (fs.existsSync(filePath)) {
    return { created: false, path: filePath, sha256: sha256File(filePath).slice(0, 16) };
  }
  const envelope = {
    schemaVersion: RECEIPT_SCHEMA_VERSION,
    snapshotName: safeName,
    frozenAt: new Date().toISOString(),
    payload,
  };
  writeFileAtomic(filePath, JSON.stringify(envelope, null, 2) + '\n');
  return { created: true, path: filePath, sha256: sha256File(filePath).slice(0, 16) };
}
