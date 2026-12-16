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
    const resV2 = checkScriptListenability({
      schema_version: 2,
      ...(tc.durationTier ? { durationTier: tc.durationTier } : {}),
      segments: tc.segments,
    });
    if (tc.expect_block_codes.length === 0) {
      assert.equal(resV2.ok, true, `${tc.name} (v2) should pass, got: ${resV2.blockers.join(' | ')}`);
      assert.ok(
        !resV2.blockers.some((b) => b.includes('LS10_TRANSLATIONESE')),
        `${tc.name} (v2) must not trigger LS10_TRANSLATIONESE`,
      );
      for (const wCode of tc.expect_warn_codes || []) {
        assert.ok(
          resV2.warnings.some((w) => w.includes(wCode)),
          `${tc.name} (v2) expected warning ${wCode}, got: ${resV2.warnings.join(' | ')}`,
        );
      }
      continue;
    }
    assert.equal(resV2.ok, false, `${tc.name} (v2) should fail`);
    for (const code of tc.expect_block_codes) {
      assert.ok(
        resV2.blockers.some((b) => b.includes(code)),
        `${tc.name} (v2) expected blocker ${code}, got: ${resV2.blockers.join(' | ')}`,
      );
    }

    const resV1 = checkScriptListenability({
      ...(tc.durationTier ? { durationTier: tc.durationTier } : {}),
      segments: tc.segments,
    });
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
  const shortTail = '，产线全被锁死，晶圆只接算力大单，普通买家排不上队，价格自然一路往上蹿。';
  const longTail = '，单颗存储芯片合约价，一季度涨了四十二块，加上封测和贴片开销，整机厂每出一台机器，就得多掏一百八十块，折合下来整机毛利，直接被砍掉近一半，渠道商也不敢压货，这部分差价慢慢，就落进了零售标价里。';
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

  // Also verify validateAssetCoverage with 3x 11s short parent + 17x 21s long parent under shotMixContract
  const covSegments = [];
  let longIdx = 0;
  for (let i = 0; i < 20; i++) {
    const pid = `S${String(i + 1).padStart(2, '0')}`;
    if (shortIndices.has(i)) {
      if (i === 0) {
        covSegments.push({
          id: `${pid}-A`,
          parentId: pid,
          shotRole: 'evidence_video',
          visualType: 'real_footage',
          durationSec: 2.0,
          assetPath: `raw/${pid}-a.mp4`,
          sourceNote: 'fixture opening hook footage',
        });
        covSegments.push({
          id: `${pid}-B`,
          parentId: pid,
          shotRole: 'evidence_video',
          visualType: 'real_footage',
          durationSec: 9.0,
          assetPath: `raw/${pid}-b.mp4`,
          sourceNote: 'fixture opening follow-up footage',
        });
      } else {
        covSegments.push({
          id: pid,
          parentId: pid,
          shotRole: 'evidence_video',
          visualType: 'real_footage',
          durationSec: 11.0,
          assetPath: `raw/${pid}.mp4`,
          sourceNote: 'fixture official footage',
        });
      }
    } else {
      const bucket = longIdx % 3;
      longIdx += 1;
      if (bucket === 0) {
        covSegments.push({
          id: `${pid}-A`,
          parentId: pid,
          shotRole: 'evidence_video',
          visualType: 'real_footage',
          durationSec: 12.5,
          assetPath: `raw/${pid}-a.mp4`,
          sourceNote: 'fixture official footage',
        });
        covSegments.push({
          id: `${pid}-B`,
          parentId: pid,
          shotRole: 'evidence_doc',
          visualType: 'evidence_doc',
          durationSec: 8.5,
          source: 'manifest-doc',
        });
      } else if (bucket === 1) {
        covSegments.push({
          id: `${pid}-A`,
          parentId: pid,
          shotRole: 'evidence_video',
          visualType: 'real_footage',
          durationSec: 13.0,
          assetPath: `raw/${pid}-a.mp4`,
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
      } else {
        covSegments.push({
          id: `${pid}-A`,
          parentId: pid,
          shotRole: 'evidence_video',
          visualType: 'real_footage',
          durationSec: 13.8,
          assetPath: `raw/${pid}-a.mp4`,
          sourceNote: 'fixture official footage',
        });
        covSegments.push({
          id: `${pid}-B`,
          parentId: pid,
          shotRole: 'mechanism_canvas',
          visualType: 'motion_graphic',
          durationSec: 7.2,
          source: 'canvas',
        });
      }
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

function buildSynthetic013EvOriginalV1() {
  // 自包含的 013EV v1 历史回归夹具（消除对 gitignore 目录 项目输出/013EV-2026-12-10-01 的磁盘依赖）：
  // 复现 8 个问号、段长全在 97–115 净字（cv < 0.12 且最短 >= 97）、集邦重复 6 次、11 万亿韩元未折算人民币、直译词与收尾祈使铁律。
  const pad = '，上游排产周期锁得非常紧，渠道备货压力也跟着翻倍';
  const segTexts = [
    `就在下周，12 月 19 号，大疆又要全线涨价了${pad}，上次口袋相机涨到 4,099 元，才刚过去不到三周，同时谷歌提前端出安卓 18 测试版，专门抢救小内存手机，年底的消费电子，为什么一边涨价，一边死抠内存？`,
    `这波涨价潮从哪冒出来的？集邦咨询最新季度统计${pad}，把上游底牌彻底掀开了，一季度通用内存合约价，单季几乎翻了一倍，二季度接着又涨超五成，下游整机厂连缓冲期都没有，只能被动跟着上游报价，一路往上调价。`,
    `手机账本里的压力有多夸张？集邦咨询拆机报告显示${pad}，主流存储组合合约价，同比翻了整整两倍，存储占整机物料比例，从一成多冲上四成，线下渠道商现在进货，为什么全都提心吊胆，根本不敢多压库存？`,
    `相机和电脑能躲过这一劫吗？拍超高清视频非常吃闪存${pad}，大疆短短三周之内，连续调整两轮零售价，影石新款旗舰相机，也跟着上调三百块钱，苹果年中把高配存储加价两成五，普通买家预算怎么花才不吃亏？`,
    `整机厂是不是趁年底割韭菜？翻开小米最新三季报${pad}，算笔细账就全明白了，手机均价虽然拉高四百多块，冲上 1,486 元历史新高，可每卖一台手机，硬件成本暴涨到 1,348 块，毛利率反而掉了一截。`,
    `放到全国手机大盘看，又是什么拧巴局面？集邦咨询行业追踪显示${pad}，三季度国内手机出货，缩水了整整一成五，集邦咨询同时下调明年预期，上游原厂干脆停产超大内存版，主流机型被迫退守中档配置。`,
    `自带晶圆厂的国际巨头，日子同样不好过${pad}，集邦咨询供应链账本披露，三星手机部门三季度，外购芯片花了 11 万亿韩元，自家半导体卖内存给自家手机，照样按市场高价结算，整机利润全流进上游口袋。`,
    `材料学期刊的优化模型直接证实，线性算法会严重高估封装产能${pad}，集邦咨询测算上游晶圆，早被算力长单锁死到后年。所以大家年底买数码产品，请务必记住这三条铁律，买前一看运行内存，二看闪存容量，三看首发溢价。`,
  ];
  return {
    topic_id: '013EV-2026-12-10-01',
    durationTier: 'T3',
    segments: segTexts.map((t, i) => ({
      id: `S${String(i + 1).padStart(2, '0')}`,
      display_text: t,
      tts_text: t,
    })),
  };
}

test('013EV read-only regression: v1 warns LS08-LS11, v2 wrapper blocks LS08-LS11, and revised fixture passes all gates', () => {
  const repoRoot = path.resolve(HERE, '../../..');
  const origPath = path.join(repoRoot, '项目输出', '013EV-2026-12-10-01', '文案', 'script.json');
  const revisedPath = path.join(repoRoot, 'tests', 'fixtures', '013EV-revised.script.json');

  const orig = fs.existsSync(origPath)
    ? JSON.parse(fs.readFileSync(origPath, 'utf8'))
    : buildSynthetic013EvOriginalV1();
  const origV1 = checkScriptListenability(orig);
  assert.equal(origV1.ok, true, 'read-only v1 013EV must not hard-block');
  assert.equal(origV1.metrics.questionCount, 8);
  assert.ok(origV1.metrics.pacingCv < 0.12, `expected pacingCv < 0.12, got ${origV1.metrics.pacingCv}`);
  assert.ok(origV1.metrics.minSegNetChars >= 96, `expected minSegNetChars >= 96, got ${origV1.metrics.minSegNetChars}`);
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
  for (const code of ['LS10_TRANSLATIONESE', 'LS11_FOREIGN_CURRENCY_UNANCHORED', 'LS13_IMPERATIVE_CHECKLIST_ENDING']) {
    assert.ok(origV2.blockers.some((b) => b.includes(code)), `expected v2 013EV blocker ${code}`);
  }
  for (const wCode of ['LS16_TIER_QUESTION_QUOTA', 'LS09_PACING_VARIANCE', 'LS10_INSTITUTION_REPEAT']) {
    assert.ok(origV2.warnings.some((w) => w.includes(wCode)), `expected v2 013EV warning ${wCode}`);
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
  const v1TopicDirs = fs.existsSync(outputDir)
    ? fs.readdirSync(outputDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
        .filter((d) => {
          const sp = path.join(outputDir, d.name, '文案', 'script.json');
          if (!fs.existsSync(sp)) return true;
          try {
            const doc = JSON.parse(fs.readFileSync(sp, 'utf8'));
            return Number(doc?.schema_version || 1) < 2;
          } catch {
            return true;
          }
        })
        .map((d) => d.name)
        .sort()
    : [];
  for (const dirName of v1TopicDirs) {
    assert.ok(legacySet.has(dirName), `项目输出/${dirName} must be listed in legacy_v1_topic_ids`);
  }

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

