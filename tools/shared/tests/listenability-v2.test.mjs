import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkScriptListenability, validateAssetCoverage, validateVernacularLedger } from '../investigation-rules.mjs';
import { readLegacyV1TopicIds, resolveScriptSchema } from '../../doubao-tts/pronunciation-files.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VECTORS = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'listenability-vectors.json'), 'utf8'));

test('shared LS08-LS12 vectors block on v2 and downgrade to warnings on v1', () => {
  for (const tc of VECTORS.cases) {
    const resV2 = checkScriptListenability({ schema_version: 2, segments: tc.segments });
    if (tc.expect_block_codes.length === 0) {
      assert.equal(resV2.ok, true, `${tc.name} (v2) should pass, got: ${resV2.blockers.join(' | ')}`);
      assert.ok(
        !resV2.blockers.some((b) => b.includes('LS10_TRANSLATIONESE')),
        `${tc.name} (v2) must not trigger LS10_TRANSLATIONESE`,
      );
      continue;
    }
    assert.equal(resV2.ok, false, `${tc.name} (v2) should fail`);
    for (const code of tc.expect_block_codes) {
      assert.ok(
        resV2.blockers.some((b) => b.includes(code)),
        `${tc.name} (v2) expected blocker ${code}, got: ${resV2.blockers.join(' | ')}`,
      );
    }

    const resV1 = checkScriptListenability({ segments: tc.segments });
    assert.ok(
      resV1.warnings.some((w) => w.includes('legacy_schema_v1')),
      `${tc.name} (v1) should emit legacy_schema_v1 warning`,
    );
    for (const code of tc.expect_block_codes) {
      assert.ok(
        !resV1.blockers.some((b) => b.includes(code)),
        `${tc.name} (v1) must not hard-block on ${code}`,
      );
    }
  }
});

test('bimodal pacing v2 fixture (3x60 chars + 17x120 chars + complete fact_ids) passes LS01-LS12 and validateAssetCoverage', () => {
  const openers = [
    '先看第一笔账', '再拆第二层', '往下翻第三页', '接着算第四项', '换到第五条线',
    '回头看第六处', '顺着查第七笔', '停下来想一秒', '进入第八环节', '对照第九份表',
    '核验第十口径', '拉通第十一环', '比对第十二项', '拆解第十三步', '复盘第十四处',
    '一句话说透了', '回到第十六账', '算清第十七笔', '落到第十八项', '最后收个底账',
  ];
  const shortTail = '，把原本给消费机的产线彻底锁死，每片晶圆只接算力大单，普通买家连排队资格都没有，价格自然一路往上蹿。';
  const longTail = '，上游单颗存储芯片合约价在一个季度里涨了四十二块钱人民币，加上封装测试与模组贴片开销，整机厂每出一台十二加二百五十六配置就得多掏一百八十块钱，折合下来整机毛利直接被砍掉近一半，渠道商也不敢轻易压货，最后只能把这部分差价慢慢传导到零售标价里。';
  const segments = [];
  const shortIndices = new Set([0, 7, 15]);
  for (let i = 0; i < 20; i++) {
    const id = `S${String(i + 1).padStart(2, '0')}`;
    const text = openers[i] + (shortIndices.has(i) ? shortTail : longTail);
    segments.push({
      id,
      display_text: text,
      tts_text: text,
      fact_ids: [`F${String(i + 1).padStart(2, '0')}`],
    });
  }
  const res = checkScriptListenability({ schema_version: 2, segments });
  assert.equal(res.ok, true, `expected LS01-LS12 pass, got blockers: ${res.blockers.join(' | ')}`);
  assert.ok(res.metrics.pacingCv >= 0.16, `expected pacingCv >= 0.16, got ${res.metrics.pacingCv}`);

  // Also verify validateAssetCoverage with 3x 11s short parent + 17x 21s long parent
  const covSegments = [];
  for (let i = 0; i < 20; i++) {
    const pid = `S${String(i + 1).padStart(2, '0')}`;
    if (shortIndices.has(i)) {
      covSegments.push({
        id: `${pid}-A`,
        parentId: pid,
        shotRole: 'bridge_data',
        visualType: 'real_footage',
        durationSec: 11.0,
        source: 'bg-01.mp4',
        sourceNote: 'fixture official footage',
      });
    } else {
      covSegments.push({
        id: `${pid}-A`,
        parentId: pid,
        shotRole: 'evidence_video',
        visualType: 'real_footage',
        durationSec: 6.0,
        source: 'clip-01.mp4',
        sourceNote: 'fixture official footage',
      });
      covSegments.push({
        id: `${pid}-B`,
        parentId: pid,
        shotRole: 'bridge_data',
        visualType: 'stock_broll',
        durationSec: 8.0,
        source: 'bg-01.mp4',
        sourceUrl: 'https://example.com/stock/bg-01',
      });
      covSegments.push({
        id: `${pid}-C`,
        parentId: pid,
        shotRole: 'mechanism_canvas',
        visualType: 'motion_graphic',
        durationSec: 7.0,
        source: 'canvas',
      });
    }
  }
  const covRes = validateAssetCoverage({ segments: covSegments }, { profile: 'investigation' });
  assert.equal(covRes.ok, true, `bimodal asset coverage should pass: ${covRes.blockers.join(' | ')}`);
});

test('validateVernacularLedger checks dossier fact_id, translationese, and visual_only_terms leakage with spoken_allowlist', () => {
  const dossier = { facts: [{ fact_id: 'F01' }, { fact_id: 'F02' }] };
  const goodLedger = {
    schema_version: 1,
    topic_id: '014EV-test',
    production_date: '2026-12-11',
    facts: [
      {
        fact_id: 'F01',
        plain_conclusion: '单机存储成本涨了一百八十块',
        rmb_or_sensory_anchor: '约 180 元人民币',
        spoken_source_alias: { first: '集邦咨询统计', subsequent: '同一份供应链账本' },
        visual_only_terms: ['GB/T 48093.1-2026', 'zRAM', '16GB', 'AI'],
      },
    ],
  };
  const goodScript = {
    schema_version: 2,
    segments: [{ id: 'S01', display_text: 'AI 算力抢走 16GB 产能，单机贵了一百八十块。', tts_text: 'AI 算力抢走 16GB 产能，单机贵了一百八十块。', fact_ids: ['F01'] }],
  };
  const okRes = validateVernacularLedger(goodLedger, dossier, goodScript);
  assert.equal(okRes.ok, true, `expected ledger pass, got: ${okRes.blockers.join(' | ')}`);

  const badScript = {
    schema_version: 2,
    segments: [{ id: 'S01', display_text: '这里直接念出了 zRAM 和 GB/T 48093.1-2026。', tts_text: '这里直接念出了 zRAM 和 GB/T 48093.1-2026。', fact_ids: ['F01'] }],
  };
  const leakRes = validateVernacularLedger(goodLedger, dossier, badScript);
  assert.equal(leakRes.ok, false);
  assert.ok(leakRes.blockers.some((b) => b.includes('zRAM')));
  assert.ok(leakRes.blockers.some((b) => b.includes('GB/T 48093.1-2026')));

  const badFactLedger = {
    ...goodLedger,
    facts: [{ ...goodLedger.facts[0], fact_id: 'F99', plain_conclusion: '以实现降本增效为目标调整架构' }],
  };
  const badFactRes = validateVernacularLedger(badFactLedger, dossier, goodScript);
  assert.equal(badFactRes.ok, false);
  assert.ok(badFactRes.blockers.some((b) => b.includes('F99')));
  assert.ok(badFactRes.blockers.some((b) => b.includes('直译词')));
});

test('013EV read-only regression: v1 warns LS08-LS11, v2 wrapper blocks LS08-LS11, and revised fixture passes all gates', () => {
  const repoRoot = path.resolve(HERE, '../../..');
  const origPath = path.join(repoRoot, '项目输出', '013EV-2026-12-10-01', '文案', 'script.json');
  const revisedPath = path.join(repoRoot, 'tests', 'fixtures', '013EV-revised.script.json');

  const orig = JSON.parse(fs.readFileSync(origPath, 'utf8'));
  const origV1 = checkScriptListenability(orig);
  assert.equal(origV1.ok, true, 'read-only v1 013EV must not hard-block');
  assert.equal(origV1.metrics.questionSegCount, 8);
  assert.equal(origV1.metrics.pacingCv, 0.072);
  assert.equal(origV1.metrics.minSegNetChars, 97);
  assert.equal(origV1.metrics.maxInstitutionCount, 6);
  assert.equal(origV1.metrics.weakCurrencyUnanchoredCount, 1);
  assert.ok(origV1.warnings.some((w) => w.includes('legacy_schema_v1')));
  assert.ok(origV1.warnings.some((w) => w.includes('LS10_TRANSLATIONESE')), 'v1 013EV should warn LS10_TRANSLATIONESE');

  // Wrap read-only 013EV as v2 in-memory (never modify archived episode)
  const wrappedV2 = {
    ...orig,
    schema_version: 2,
    segments: orig.segments.map((s, idx) => ({ ...s, fact_ids: [`F${String(idx + 1).padStart(2, '0')}`] })),
  };
  const origV2 = checkScriptListenability(wrappedV2);
  assert.equal(origV2.ok, false);
  for (const code of ['LS08_QUESTION_RATIO', 'LS09_PACING_VARIANCE', 'LS10_INSTITUTION_REPEAT', 'LS10_TRANSLATIONESE', 'LS11_FOREIGN_CURRENCY_UNANCHORED']) {
    assert.ok(origV2.blockers.some((b) => b.includes(code)), `expected v2 013EV blocker ${code}`);
  }

  const revised = JSON.parse(fs.readFileSync(revisedPath, 'utf8'));
  const revisedRes = checkScriptListenability(revised);
  assert.equal(revisedRes.ok, true, `013EV revised fixture must pass: ${revisedRes.blockers.join(' | ')}`);
  assert.equal(revisedRes.warnings.length, 0, `013EV revised fixture should have 0 warnings: ${revisedRes.warnings.join(' | ')}`);
});

test('P0-2: legacy_v1_topic_ids whitelist matches 项目输出 and blocks missing schema_version on new topics', () => {
  const repoRoot = path.resolve(HERE, '../../..');
  const outputDir = path.join(repoRoot, '项目输出');
  const legacySet = readLegacyV1TopicIds();
  const actualTopicDirs = fs.readdirSync(outputDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .map((d) => d.name)
    .sort();
  for (const dirName of actualTopicDirs) {
    assert.ok(legacySet.has(dirName), `项目输出/${dirName} must be listed in legacy_v1_topic_ids`);
  }
  assert.deepEqual([...legacySet].sort(), actualTopicDirs, 'legacy_v1_topic_ids must match 项目输出 directories');

  // Whitelisted historical topic without schema_version -> returns 1
  assert.equal(resolveScriptSchema({ segments: [] }, '013EV-2026-12-10-01'), 1);
  // New topic with schema_version: 2 -> returns 2
  assert.equal(resolveScriptSchema({ schema_version: 2, segments: [] }, '014EV-test'), 2);
  // New topic missing schema_version -> throws
  assert.throws(
    () => resolveScriptSchema({ segments: [] }, '014EV-test'),
    /必须声明 schema_version: 2/,
  );

  // End-to-end CLI checks on temp 014EV-test without schema_version
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'p0-2-schema-gate-'));
  try {
    const topicDir = path.join(tmpRoot, '014EV-test');
    const copyDir = path.join(topicDir, '文案');
    fs.mkdirSync(copyDir, { recursive: true });
    fs.writeFileSync(
      path.join(copyDir, 'script.json'),
      JSON.stringify({
        segments: [
          {
            id: 'S01',
            display_text: '单台成本多出一百八十块人民币，这笔账很直接。',
            tts_text: '单台成本多出一百八十块人民币，这笔账很直接。',
          },
        ],
      }, null, 2),
      'utf8',
    );

    const hotwordsBin = path.join(repoRoot, 'tools', 'doubao-tts', 'hotwords.mjs');
    const scanProc = spawnSync(process.execPath, [hotwordsBin, 'scan', copyDir], { encoding: 'utf8' });
    assert.notEqual(scanProc.status, 0, 'hotwords scan must exit non-zero when schema_version is missing on new topic');
    assert.match(scanProc.stdout + scanProc.stderr, /schema_version: 2/);

    const qaBin = path.join(repoRoot, 'tools', 'qa', 'pre-deliver-qa.mjs');
    const qaProc = spawnSync(process.execPath, [qaBin, topicDir], { encoding: 'utf8' });
    assert.notEqual(qaProc.status, 0, 'pre-deliver-qa must block when schema_version is missing on new topic');
    assert.match(qaProc.stdout + qaProc.stderr, /schema_version: 2/);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('P2-2: hotwords scan warns on stderr when provenance/ is read-only without blocking scan', () => {
  const repoRoot = path.resolve(HERE, '../../..');
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'p2-2-v0-ro-'));
  const topicDir = path.join(tmpRoot, '014EV-ro-test');
  const copyDir = path.join(topicDir, '文案');
  const provDir = path.join(copyDir, 'provenance');
  try {
    fs.mkdirSync(copyDir, { recursive: true });
    fs.mkdirSync(provDir, { recursive: true });
    fs.writeFileSync(
      path.join(copyDir, 'script.json'),
      JSON.stringify({
        schema_version: 2,
        segments: [
          {
            id: 'S01',
            display_text: '单台成本多出一百八十块人民币，这笔账很直接。',
            tts_text: '单台成本多出一百八十块人民币，这笔账很直接。',
            fact_ids: ['F01'],
          },
        ],
      }, null, 2),
      'utf8',
    );
    fs.chmodSync(provDir, 0o555);

    const hotwordsBin = path.join(repoRoot, 'tools', 'doubao-tts', 'hotwords.mjs');
    const scanProc = spawnSync(process.execPath, [hotwordsBin, 'scan', copyDir], { encoding: 'utf8' });
    assert.equal(scanProc.status, 0, `hotwords scan should still succeed when v0 snapshot fails, got stderr: ${scanProc.stderr}`);
    assert.match(scanProc.stderr, /\[警告 v0-script 快照写入失败\]/);
    const out = JSON.parse(scanProc.stdout);
    assert.equal(out.ok, true);
  } finally {
    try { fs.chmodSync(provDir, 0o755); } catch {}
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

