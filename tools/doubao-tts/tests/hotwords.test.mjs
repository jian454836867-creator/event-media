import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const moduleDir = fileURLToPath(new URL('..', import.meta.url));
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const write = (file, value) => writeFileSync(file, JSON.stringify(value));

function fixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'shotcraft-hotwords-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const master = path.join(root, 'master.json');
  const stats = path.join(root, 'stats.json');
  write(master, { entries: { 单于: '蝉鱼' } });
  const env = {
    ...process.env,
    EVENT_MEDIA_MASTER_PRON_PATH: master,
    EVENT_MEDIA_PRON_STATS_PATH: stats,
    PYTHONDONTWRITEBYTECODE: '1',
  };
  function episode(name) {
    const dir = path.join(root, name);
    mkdirSync(dir);
    write(path.join(dir, 'script.json'), {
      segments: [{ id: 'S01', display_text: '单于参观 API 中心。', tts_text: '单于参观 API 中心。' }],
    });
    return dir;
  }
  function run(command, dir, ok = true) {
    const proc = spawnSync(process.execPath, [path.join(moduleDir, 'hotwords.mjs'), command, dir], {
      env, encoding: 'utf8',
    });
    assert.equal(proc.status, ok ? 0 : 1, proc.stdout + proc.stderr);
    return JSON.parse(proc.stdout);
  }
  function review(dir, entries) {
    const file = path.join(dir, 'pronunciation.json');
    write(file, {
      ...read(file), audited_by: 'human',
      reviewed_segments: 1, reviewed_segment_ids: ['S01'], entries,
    });
  }
  return { master, stats, env, episode, run, review };
}

test('scans candidates, requires a review, and applies the audited lexicon in Python without changing display text', (t) => {
  const { env, episode, run, review } = fixture(t);
  const dir = episode('01');
  const draft = run('scan', dir);
  assert.ok(draft._hits.some((hit) => hit.term === '单于' && hit.shot_id === 'S01'));
  assert.ok(draft._candidates.some((hit) => hit.term === 'API' && hit.sentence_context.includes('中心')));
  assert.equal(run('check', dir, false).ok, false);
  review(dir, []);
  assert.ok(run('verify-pronunciation', dir, false).violations.some((v) => v.type === 'UNAUDITED_SUSPICIOUS_TERMS'));
  review(dir, [{ term: 'API', spoken: '诶屁艾' }, { term: '单于', spoken: '丹鱼' }]);
  assert.equal(run('verify-pronunciation', dir).conflicts_resolved[0].type, 'EXACT_CONFLICT');
  const py = spawnSync('python3', ['-c', [
    'import json, sys',
    'from pathlib import Path',
    'import tts_doubao_engine as e',
    'p = Path(sys.argv[1])',
    'approved = e.load_reviewed_episode(p, p / "script.json", p / "pronunciation.json")',
    'segment = approved["script"]["segments"][0]',
    'prep = e.prepare_tts_spoken_text(segment["tts_text"], approved["lexicon"])',
    'print(json.dumps([segment["display_text"], prep["spoken_text"]], ensure_ascii=False))',
  ].join('\n'), dir], { cwd: moduleDir, env, encoding: 'utf8' });
  assert.equal(py.status, 0, py.stderr);
  assert.deepEqual(JSON.parse(py.stdout), ['单于参观 API 中心。', '蝉鱼参观 诶屁艾 中心。']);
});

test('counts distinct episodes, records conflicting readings, and invalidates old sign-offs', (t) => {
  const { master, stats, episode, run, review } = fixture(t);
  const first = episode('01');
  const second = episode('02');
  run('scan', first);
  review(first, [{ term: 'API', spoken: '诶屁艾' }]);
  run('verify-pronunciation', first);
  run('verify-pronunciation', first);
  assert.equal(read(stats).terms.API.count, 1);
  run('scan', second);
  review(second, [{ term: 'API', spoken: '阿皮' }]);
  assert.equal(run('verify-pronunciation', second).conflicts_resolved[0].type, 'CROSS_EPISODE_READING_CONFLICT');
  assert.equal(read(master).entries.API, undefined);
  review(second, [{ term: 'API', spoken: '诶屁艾' }]);
  assert.equal(run('verify-pronunciation', second).promoted_to_system[0].term, 'API');
  assert.equal(read(master).entries.API, '诶屁艾');
  assert.equal(run('check', first, false).ok, false);

  const secondPron = path.join(second, 'pronunciation.json');
  const tampered = read(secondPron);
  tampered.entries.find((entry) => entry.term === 'API').spoken = '改音';
  write(secondPron, tampered);
  assert.equal(run('check', second, false).ok, false);

  const script = path.join(second, 'script.json');
  const changed = read(script);
  changed.segments[0].tts_text += '今天。';
  write(script, changed);
  assert.ok(run('verify-pronunciation', second, false).violations.some((v) => v.type === 'STALE_AUDIT'));
  assert.equal(run('scan', second).verified_before_tts, false);
});

test('detects digit-prefixed tech terms (3D/4K) and blocks cross-segment substring bypass', async () => {
  const { detectSuspiciousScriptTerms, verifyAndStampEpisodePronunciation } = await import('../pronunciation-guard.mjs');
  const detected = detectSuspiciousScriptTerms([{ id: 'S01', tts_text: '支持3D与4K渲染，以及行业标准。' }]);
  assert.ok(detected.includes('3D'));
  assert.ok(detected.includes('4K'));
  assert.ok(detected.includes('行业'));

  // Cross-segment bypass regression: S01 has 单于 (audited), S02 has uncovered 单 (名单)
  const dir = mkdtempSync(path.join(os.tmpdir(), 'hotwords-bypass-'));
  try {
    const script = {
      segments: [
        { id: 'S01', display_text: '单于出发。', tts_text: '单于出发。' },
        { id: 'S02', display_text: '查看名单。', tts_text: '查看名单。' },
      ],
    };
    writeFileSync(path.join(dir, 'script.json'), JSON.stringify(script));
    const { spawnSync } = await import('node:child_process');
    const scanRes = spawnSync(process.execPath, [path.resolve('tools/doubao-tts/hotwords.mjs'), 'scan', dir], { encoding: 'utf8' });
    assert.equal(scanRes.status, 0);
    const pronPath = path.join(dir, 'pronunciation.json');
    const pron = JSON.parse(readFileSync(pronPath, 'utf8'));
    pron.audited_by = 'codex';
    pron.reviewed_segments = 2;
    pron.reviewed_segment_ids = ['S01', 'S02'];
    pron.entries = [{ term: '单于', spoken: '蝉鱼', reason: '专名', shot_id: 'S01' }];
    pron.cleared_terms = [];
    writeFileSync(pronPath, JSON.stringify(pron));
    const res = verifyAndStampEpisodePronunciation(dir);
    assert.equal(res.ok, false);
    assert.ok(res.violations.some((v) => v.type === 'UNAUDITED_SUSPICIOUS_TERMS' && v.terms.includes('单')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
