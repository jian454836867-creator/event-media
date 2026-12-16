import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { validateEpisodeDefaultContractLock } from '../../shared/investigation-rules.mjs';
import { initEpisodeProject } from '../../../workbench/scripts/init-episode.mjs';
import {
  PLATFORMS,
  buildDefaultCoverPrompts,
  writePublishPackage,
} from '../../../workbench/scripts/cover-package.mjs';
import { evaluateArchiveGate } from '../archive-gate.mjs';
import { inspectEpisodeStatus } from '../episode-status.mjs';
import { computeSrcFingerprint } from '../hf-layout-gate.mjs';
import {
  buildStageReceipt,
  computePublicMediaFingerprint,
  computeTopicMetaFileDigests,
  computeTopicMetaFingerprint,
  computeTreeHash,
  computeVisualPublicFingerprint,
} from '../../shared/provenance-kernel.mjs';
import {
  checkSubShotDurationSync,
  runPreDeliverQa,
  scanEvidenceManifestCrossCheck,
  scanJsxOpeningTags,
  scanMissingDurationProps,
  scanNonDeterministicApis,
  scanPaperIdCrossCheck,
  scanSourceCreditOverflows,
} from '../pre-deliver-qa.mjs';

function makeTempTopic() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'emv3-audit-fix-'));
  for (const d of ['文案/review', '素材/evidence', '工程/src/shots', '工程/public', '交付包']) {
    fs.mkdirSync(path.join(tmp, d), { recursive: true });
  }
  fs.writeFileSync(path.join(tmp, '选题.json'), JSON.stringify({ id: '999EV-2026-12-09-01', title: '审核测试选题', durationTier: 'T2' }));
  fs.writeFileSync(path.join(tmp, '工程/src/index.ts'), 'export const ok = true;\n');
  fs.writeFileSync(path.join(tmp, '工程/src/workbench.ts'), 'export default {};\n');
  return tmp;
}

function buildFreshReceipts(topicDir, projectDir, srcDir, { stillsCount = 12, toolVersion } = {}) {
  const publicDir = path.join(projectDir, 'public');
  const srcTreeHash = computeTreeHash(srcDir);
  const publicMediaHash = computePublicMediaFingerprint(publicDir);
  const visualPublicHash = computeVisualPublicFingerprint(publicDir);
  const metaHash = computeTopicMetaFingerprint(topicDir);
  const metaFiles = computeTopicMetaFileDigests(topicDir);
  const qaProv = buildStageReceipt({
    stageId: 'pre_deliver_qa',
    topicId: path.basename(topicDir),
    inputs: { srcTreeHash, publicMediaHash, metaHash, metaFiles },
    ok: true,
    ...(toolVersion ? { toolVersion } : {}),
  });
  const verifyProv = buildStageReceipt({
    stageId: 'verify_episode',
    topicId: path.basename(topicDir),
    inputs: { srcTreeHash, visualPublicHash, publicMediaHash },
    ok: true,
    ...(toolVersion ? { toolVersion } : {}),
  });
  const hfLayout = {
    ok: true,
    srcFingerprint: computeSrcFingerprint(srcDir),
    blockers: [],
    warnings: [],
  };
  return { qaProv, verifyProv, hfLayout };
}

test('archive-gate: blocks --no-stills, missing provenance, missing hf-layout-report, stale toolVersion, names changed meta files, supports incremental review & status freeze', () => {
  const tmp = makeTempTopic();
  try {
    const projectDir = path.join(tmp, '工程');
    const srcDir = path.join(projectDir, 'src');
    const reviewDir = path.join(tmp, '文案', 'review');

    fs.writeFileSync(path.join(tmp, '文案', 'pronunciation.json'), JSON.stringify({ version: 1 }));
    const fresh = buildFreshReceipts(tmp, projectDir, srcDir);

    // 0) 伪造无 provenance 的 {"ok":true} 必须直接拦截
    fs.writeFileSync(path.join(reviewDir, 'pre-deliver-qa.json'), JSON.stringify({ ok: true, blockers: [] }));
    const noProvRes = evaluateArchiveGate(projectDir, srcDir);
    assert.equal(noProvRes.ok, false);
    assert.match(noProvRes.error, /缺少血缘指纹 provenance/);

    // 写入带真实 provenance 的 pre-deliver-qa，但 verify 跳过静帧 -> 拦截
    fs.writeFileSync(
      path.join(reviewDir, 'pre-deliver-qa.json'),
      JSON.stringify({ ok: true, blockers: [], provenance: fresh.qaProv }),
    );
    fs.writeFileSync(
      path.join(reviewDir, 'verify-episode.json'),
      JSON.stringify({ ok: true, blockers: [], provenance: fresh.verifyProv, checks: { stills: { skipped: true, count: 0 } } }),
    );
    fs.writeFileSync(
      path.join(reviewDir, 'final-review.json'),
      JSON.stringify({ verdict: 'PASS', round: 1, p0Count: 0, reviewedAt: new Date().toISOString() }),
    );

    // 1) --no-stills 绕过必须拦截
    const noStillsRes = evaluateArchiveGate(projectDir, srcDir);
    assert.equal(noStillsRes.ok, false);
    assert.match(noStillsRes.error, /--no-stills/);

    // 1.5) 静帧已跑但删除了 hf-layout-report.json -> 必须拦截
    fs.writeFileSync(
      path.join(reviewDir, 'verify-episode.json'),
      JSON.stringify({ ok: true, blockers: [], provenance: fresh.verifyProv, checks: { stills: { skipped: false, count: 12 } } }),
    );
    const missingHf = evaluateArchiveGate(projectDir, srcDir);
    assert.equal(missingHf.ok, false);
    assert.match(missingHf.error, /缺失 文案\/review\/hf-layout-report\.json/);

    // 补全 hf-layout-report.json
    fs.writeFileSync(path.join(reviewDir, 'hf-layout-report.json'), JSON.stringify(fresh.hfLayout));

    // 2) 缺失 final-review.json 必须拦截
    fs.rmSync(path.join(reviewDir, 'final-review.json'));
    const missingReview = evaluateArchiveGate(projectDir, srcDir);
    assert.equal(missingReview.ok, false);
    assert.match(missingReview.error, /final-review\.json/);

    // 3) final-review 含 P0 阻断项必须拦截
    fs.writeFileSync(
      path.join(reviewDir, 'final-review.json'),
      JSON.stringify({ verdict: 'PASS', round: 1, p0Count: 2, reviewedAt: new Date().toISOString() }),
    );
    const failedReview = evaluateArchiveGate(projectDir, srcDir);
    assert.equal(failedReview.ok, false);
    assert.match(failedReview.error, /p0Count=2/);

    // 4) 2 次 full + 1 次 incremental（p0Count: 0）正常放行；若 3 次 full 则拦截
    fs.writeFileSync(
      path.join(reviewDir, 'final-review.json'),
      JSON.stringify({
        verdict: 'PASS',
        round: 3,
        scope: 'full',
        reviews: [
          { round: 1, scope: 'full', p0Count: 2 },
          { round: 2, scope: 'full', p0Count: 1 },
          { round: 3, scope: 'full', p0Count: 0 },
        ],
        p0Count: 0,
        reviewedAt: new Date().toISOString(),
      }),
    );
    const overFullRounds = evaluateArchiveGate(projectDir, srcDir);
    assert.equal(overFullRounds.ok, false);
    assert.match(overFullRounds.error, /fullRounds=3 > 2/);

    fs.writeFileSync(
      path.join(reviewDir, 'final-review.json'),
      JSON.stringify({
        verdict: 'PASS',
        round: 3,
        scope: 'incremental',
        reviews: [
          { round: 1, scope: 'full', p0Count: 2 },
          { round: 2, scope: 'full', p0Count: 1 },
          { round: 3, scope: 'incremental', p0Count: 0 },
        ],
        p0Count: 0,
        reviewedAt: new Date().toISOString(),
      }),
    );
    const passed = evaluateArchiveGate(projectDir, srcDir);
    assert.equal(passed.ok, true);

    // 5) 修改单个台账文件 -> 必须精确点名变更文件名（文案/pronunciation.json），不再只裸报 metaHash
    fs.writeFileSync(path.join(tmp, '文案', 'pronunciation.json'), JSON.stringify({ version: 2 }));
    const metaChanged = evaluateArchiveGate(projectDir, srcDir);
    assert.equal(metaChanged.ok, false);
    assert.match(metaChanged.error, /变更文件：文案\/pronunciation\.json/);

    // 6) toolVersion 升级 -> 精确报出旧版本 → 新版本；且若存在历史 entry.json，mode: 'status' 冻结放行而 mode: 'deliver' 绝不短路
    const oldReceipts = buildFreshReceipts(tmp, projectDir, srcDir, { toolVersion: '60a9e94010ca' });
    fs.writeFileSync(
      path.join(reviewDir, 'pre-deliver-qa.json'),
      JSON.stringify({ ok: true, blockers: [], provenance: oldReceipts.qaProv }),
    );
    const delivSnapDir = path.join(tmp, '交付', '11111111-2222-3333-4444-555555555555');
    fs.mkdirSync(delivSnapDir, { recursive: true });
    fs.writeFileSync(
      path.join(delivSnapDir, 'entry.json'),
      JSON.stringify({ id: '11111111-2222-3333-4444-555555555555', title: '历史归档', sourceDir: 'src', deliveredAt: new Date(Date.now() + 2000).toISOString() }),
    );
    // 即使归档后封面工作室微调了 交付包/package.json，巡检态仍保持 frozen-delivery
    fs.writeFileSync(path.join(tmp, '交付包', 'package.json'), JSON.stringify({ updatedAfterArchive: true }));
    const futureTime = new Date(Date.now() + 10000);
    fs.utimesSync(path.join(tmp, '交付包', 'package.json'), futureTime, futureTime);

    const statusFrozen = evaluateArchiveGate(projectDir, srcDir, { mode: 'status' });
    assert.equal(statusFrozen.ok, true);
    assert.equal(statusFrozen.skipped, true);
    assert.equal(statusFrozen.reason, 'frozen-delivery');

    const deliverStrict = evaluateArchiveGate(projectDir, srcDir, { mode: 'deliver' });
    assert.equal(deliverStrict.ok, false);
    assert.match(deliverStrict.error, /规则引擎版本已升级（60a9e94010ca → /);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('pre-deliver-qa new static gates: missing duration, non-deterministic APIs, manifest bounds, paper IDs, and severe duration drift', () => {
  const blockers = [];
  const code = `
    // Date.now() in comment should be ignored
    const x = Date.now();
    const r = Math.random();
    const d1 = new Date();
    const d2 = new Date('2026-12-09T00:00:00Z');
    export const Shot01 = () => (
      <>
        <EvidenceShot src="evidence/F01.png" focusBox={{ x: 100, y: 100, w: 1500, h: 200 }} />
        <EvidenceShot src="evidence/F99.png" duration={240} />
        <SourceCredit source="某官方年报" />
        <SourceCredit source="某官方年报" duration={180} />
        <div>参考 arXiv:2501.99999 与 10.1234/missing.doi 与 arXiv:2405.12345</div>
      </>
    );
  `;

  const durHits = scanMissingDurationProps(code, '工程/src/shots/Shot01.tsx', blockers);
  assert.equal(durHits.length, 2);

  const nonDetHits = scanNonDeterministicApis(code, '工程/src/shots/Shot01.tsx', blockers);
  assert.equal(nonDetHits.length, 3);

  const manifest = {
    pageW: 1440,
    pageH: 900,
    items: [{ id: 'F01', file: 'F01.png', pageW: 1440, pageH: 900 }],
  };
  const manHits = scanEvidenceManifestCrossCheck(code, '工程/src/shots/Shot01.tsx', manifest, blockers);
  assert.equal(manHits.length, 2);
  assert.ok(manHits.some((h) => h.issue === 'focusBox_out_of_bounds'));
  assert.ok(manHits.some((h) => h.issue === 'missing_in_manifest'));

  const dossier = { facts: [{ id: 'F01', url: 'https://arxiv.org/abs/2405.12345', quote: 'valid paper' }] };
  const paperHits = scanPaperIdCrossCheck([{ origin: '工程/src/shots/Shot01.tsx', text: code }], dossier, blockers);
  assert.equal(paperHits.length, 2);
  assert.ok(paperHits.some((h) => h.id === '2501.99999'));
  assert.ok(paperHits.some((h) => h.id === '10.1234/missing.doi'));

  // 严重时长漂移（> 1.5s）升为 blocker，轻量漂移（0.6..1.5s）保持 warning
  const driftWarnings = [];
  const driftBlockers = [];
  checkSubShotDurationSync(
    { fps: 30, shots: [{ id: 'S01', duration: 300 }, { id: 'S02', duration: 300 }] },
    {
      segments: [
        { id: 'S01-A', parentShotId: 'S01', durationSec: 11.0 }, // diff 1.0s -> warning
        { id: 'S02-A', parentShotId: 'S02', durationSec: 12.5 }, // diff 2.5s -> blocker
      ],
    },
    driftWarnings,
    0.6,
    driftBlockers,
    1.5,
  );
  assert.equal(driftWarnings.length, 1);
  assert.equal(driftBlockers.length, 1);
});

test('pre-deliver-qa: blocks parent shot > 28s in narration.generated.json and respects --no-sheet', () => {
  const tmp = makeTempTopic();
  try {
    fs.writeFileSync(
      path.join(tmp, '工程/src/narration.generated.json'),
      JSON.stringify({
        fps: 30,
        total: 900,
        shots: [{ id: 'S01', from: 0, duration: 900 }], // 30s > 28s
        captions: [],
        estimated: [],
      }),
    );
    const qa = runPreDeliverQa(tmp, { skipClipSheet: true });
    assert.equal(qa.checks.clipSheet.skipped, true);
    assert.ok(qa.blockers.some((b) => b.includes('S01') && b.includes('28s')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('init-episode scaffold and episode-status diagnostic dashboard', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'emv3-init-ep-'));
  try {
    fs.mkdirSync(path.join(tmp, '文案'), { recursive: true });
    fs.writeFileSync(path.join(tmp, '选题.json'), JSON.stringify({ id: '998EV-2026-12-09-01', title: '脚手架测试' }));

    const initRes = initEpisodeProject(tmp);
    assert.equal(initRes.ok, true);
    assert.ok(initRes.copiedLibCount > 5);
    assert.equal(fs.existsSync(path.join(tmp, '工程/src/index.ts')), true);
    assert.equal(fs.existsSync(path.join(tmp, '工程/src/lib/PureEvidenceVideo.tsx')), true);
    assert.equal(fs.existsSync(path.join(tmp, '工程/src/lib/FlatPanel.tsx')), false);
    assert.equal(fs.existsSync(path.join(tmp, '工程/src/lib/helpers/camera.tsx')), false);
    assert.equal(fs.existsSync(path.join(tmp, '工程/src/lib/helpers/__tests__')), false);

    // 幂等性验证：不覆盖已有自定义 Root.tsx
    fs.writeFileSync(path.join(tmp, '工程/src/Root.tsx'), '// custom root\n');
    const secondRes = initEpisodeProject(tmp);
    assert.equal(secondRes.createdFiles.length, 0);
    assert.equal(fs.readFileSync(path.join(tmp, '工程/src/Root.tsx'), 'utf8'), '// custom root\n');

    // 断点状态诊断验证
    const status = inspectEpisodeStatus(tmp);
    assert.equal(status.topicId, '998EV-2026-12-09-01');
    assert.equal(status.stages.length, 7);
    assert.match(status.nextAction, /research\.mjs/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('scanJsxOpeningTags handles arrow functions (=>) and > comparisons inside JSX props without false positives', () => {
  const tsx = `
    export const Shot04 = () => (
      <>
        <EvidenceShot
          src="evidence/F01.png"
          highlights={list.filter((x) => x.at > 0 && x.score >= 2).map((x) => ({ ...x, label: \`val>\${x.at}\` }))}
          focusBox={{ x: 100, y: 200, w: 600, h: 80, cx: 400, cy: 240 }}
          source="Nature Energy 2026"
          duration={240}
        />
        <SourceCredit
          source={items.filter(x => x.rank > 1).length > 0 ? "Nature Energy 2026" : "Science 2026"}
          tag="一手论文"
          duration={180}
        />
      </>
    );
  `;
  const tags = scanJsxOpeningTags(tsx, ['EvidenceShot', 'SourceCredit']);
  assert.equal(tags.length, 2);
  assert.match(tags[0].attrs, /duration=\{240\}/);
  assert.match(tags[1].attrs, /duration=\{180\}/);

  const blockers = [];
  assert.equal(scanMissingDurationProps(tsx, 'Shot04.tsx', blockers).length, 0);
  assert.equal(scanSourceCreditOverflows(tsx, 'Shot04.tsx', blockers).length, 0);
  const manifest = { items: [{ file: 'F01.png', pageW: 1440, pageH: 2000 }] };
  assert.equal(scanEvidenceManifestCrossCheck(tsx, 'Shot04.tsx', manifest, blockers).length, 0);
  assert.equal(blockers.length, 0);

  // Truly missing duration after an arrow-function prop must still be caught
  const badTsx = `<EvidenceShot src="evidence/F01.png" highlights={list.filter(x => x.at > 0)} />`;
  const badBlockers = [];
  assert.equal(scanMissingDurationProps(badTsx, 'ShotBad.tsx', badBlockers).length, 1);
  assert.equal(badBlockers.length, 1);
});

test('scanEvidenceManifestCrossCheck supports real capture.mjs schema, catches highlights[].box OOB, and warns on empty manifest', () => {
  const realManifest = {
    items: [
      {
        fact_id: 'F01',
        fileName: 'F01.png',
        publicFile: 'evidence/F01.png',
        pageW: 1440,
        pageH: 900,
      },
    ],
  };
  const oobTsx = `
    <EvidenceShot
      src="evidence/F01.png"
      pageW={1440}
      pageH={900}
      highlights={[
        { at: 30, box: { x: 100, y: 1280, w: 400, h: 24, cx: 300, cy: 1292 } }
      ]}
      duration={240}
    />
  `;
  const blockers = [];
  const warnings = [];
  const hits = scanEvidenceManifestCrossCheck(oobTsx, 'Shot05.tsx', realManifest, blockers, warnings);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].issue, 'highlight_box_out_of_bounds');
  assert.equal(blockers.length, 1);
  assert.match(blockers[0], /highlights\[0\]\.box.*1440x900/);

  // Empty manifest must emit a warning instead of silently skipping
  const emptyWarnings = [];
  scanEvidenceManifestCrossCheck(oobTsx, 'Shot05.tsx', { items: [] }, [], emptyWarnings);
  assert.equal(emptyWarnings.length, 1);
  assert.match(emptyWarnings[0], /0 条有效原件记录/);

  // Disjoint focusBox dragging same-line highlights across 460px must block (S02-B regression)
  const tallManifest = {
    items: [{ fact_id: 'F13', fileName: 'F13.png', publicFile: 'evidence/F13.png', pageW: 1440, pageH: 1500 }],
  };
  const disjointTsx = `
    <EvidenceShot
      src="evidence/F13.png"
      focusBox={{ x: 100, y: 746, w: 697, h: 18, cx: 448, cy: 755 }}
      highlights={[
        { at: 20, box: { x: 8, y: 374, w: 200, h: 18, cx: 108, cy: 383 } },
        { at: 60, box: { x: 420, y: 374, w: 200, h: 18, cx: 520, cy: 383 } }
      ]}
      duration={240}
    />
  `;
  const disjointBlockers = [];
  const disjointHits = scanEvidenceManifestCrossCheck(disjointTsx, 'Shot02B.tsx', tallManifest, disjointBlockers, []);
  assert.equal(disjointHits.some((h) => h.issue === 'disjoint_focus_box'), true);
  assert.equal(disjointBlockers.length, 1);
  assert.match(disjointBlockers[0], /跨区脱节/);

  const alignedTsx = disjointTsx.replace('y: 746', 'y: 374');
  const alignedBlockers = [];
  assert.equal(scanEvidenceManifestCrossCheck(alignedTsx, 'Shot02B.tsx', tallManifest, alignedBlockers, []).length, 0);
  assert.equal(alignedBlockers.length, 0);
});

test('pre-deliver-qa enforces 8-platform disk files and chapter bounds against narration duration', () => {
  const tmp = makeTempTopic();
  try {
    fs.writeFileSync(
      path.join(tmp, '工程/src/narration.generated.json'),
      JSON.stringify({
        fps: 30,
        total: 1800, // 60s
        shots: [
          { id: 'S01', from: 0, duration: 900, chapterTitle: '开场实证' },
          { id: 'S02', from: 900, duration: 900, chapterTitle: '拆解复盘' },
        ],
        captions: [{ from: 0, duration: 90, text: '测试字幕' }],
        estimated: [],
      }),
    );
    fs.writeFileSync(
      path.join(tmp, '素材/asset-coverage.json'),
      JSON.stringify({
        durationTier: 'T1',
        segments: [
          { id: 'S01', durationSec: 30, visualType: 'real_footage', asset: 'media/a.mp4' },
          { id: 'S02', durationSec: 30, visualType: 'real_footage', asset: 'media/b.mp4' },
        ],
      }),
    );
    const seedPrompts = buildDefaultCoverPrompts({
      title: '审核测试选题',
      conflictSkeleton: '一手公开证据拆解测试',
    });
    const makePlat = (id, title) => ({
      title,
      altTitles: [`${title}备选`],
      caption: '测试发布正文内容用于校验交付包结构与落盘闭环。',
      description: '测试简介内容用于校验交付包结构',
      hashtags: ['科技', '测评', '真相'],
      firstComment: '欢迎在评论区讨论你的实测体验',
      coverText: {
        kicker: '深度调查测试',
        bigNum: '99%',
        line1: '第一行主标题',
        line2: '第二行副标题',
        subTitle: '底部中文结论副标题',
      },
      prompts: seedPrompts.prompts,
      promptsByRatio: seedPrompts.byRatio,
      ...(id === 'bilibili' || id === 'youtube'
        ? { chapters: [{ time: '00:00', title: '开场实证' }, { time: '02:30', title: '越界假章节' }] }
        : {}),
      ...(id === 'gongzhonghao'
        ? {
            summary: '公众号测试摘要信息',
            article: '这是一篇用于校验公众号文章落盘的正文内容。'.repeat(10),
          }
        : {}),
    });
    const pkg = {
      schemaVersion: 2,
      topicId: '999EV-2026-12-09-01',
      topicTitle: '审核测试选题',
      disclaimer: '免责声明：基于公开资料整理。',
      platforms: Object.fromEntries(PLATFORMS.map((p) => [p.id, makePlat(p.id, `${p.name}测试标题`)])),
    };
    // 1) 仅写 package.json 未落盘 8 平台目录且章节越界 -> 阻断
    fs.writeFileSync(path.join(tmp, '交付包/package.json'), JSON.stringify(pkg, null, 2));
    const qaBefore = runPreDeliverQa(tmp, { skipClipSheet: true });
    assert.ok(qaBefore.blockers.some((b) => b.includes('平台落盘文件')));
    assert.ok(qaBefore.blockers.some((b) => b.includes('超出成片总时长')));

    // 2) 修正为真实章节时间码 + writePublishPackage 落盘 8 平台目录 + 写 chapters.txt/subtitles.srt -> 交付包校验通过
    pkg.platforms.bilibili.chapters = [{ time: '00:00', title: '开场实证' }, { time: '00:30', title: '拆解复盘' }];
    pkg.platforms.youtube.chapters = [{ time: '00:00', title: '开场实证' }, { time: '00:30', title: '拆解复盘' }];
    fs.writeFileSync(path.join(tmp, '文案/subtitles.srt'), '1\n00:00:00,000 --> 00:00:03,000\n测试字幕\n');
    writePublishPackage(tmp, pkg);
    fs.writeFileSync(path.join(tmp, '交付包/B站/chapters.txt'), '00:00 开场实证\n00:30 拆解复盘\n');
    fs.writeFileSync(path.join(tmp, '交付包/YouTube/chapters.txt'), '00:00 开场实证\n00:30 拆解复盘\n');
    const qaAfter = runPreDeliverQa(tmp, { skipClipSheet: true });
    assert.equal(qaAfter.checks.publishPackage.ok, true, `unexpected blockers: ${qaAfter.blockers.join('; ')}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('checkSubShotDurationSync handles parentShotId, parentId, and unsplit standalone parent S02 drift', () => {
  const nar = {
    fps: 30,
    shots: [
      { id: 'S01', duration: 300 }, // 10s
      { id: 'S02', duration: 300 }, // 10s (unsplit)
      { id: 'S03', duration: 450 }, // 15s (uses parentId)
    ],
  };
  const cov = {
    segments: [
      { id: 'S01-A', parentShotId: 'S01', durationSec: 5 },
      { id: 'S01-B', parentShotId: 'S01', durationSec: 5 },
      { id: 'S02', durationSec: 6 }, // 偏差 4s > 1.5s -> blocker
      { id: 'S03-A', parentId: 'S03', durationSec: 6 },
      { id: 'S03-B', parentId: 'S03', durationSec: 6 }, // 合计 12s vs 15s -> 偏差 3s -> blocker
    ],
  };
  const warnings = [];
  const blockers = [];
  const res = checkSubShotDurationSync(nar, cov, warnings, 0.6, blockers, 1.5);
  assert.equal(res.checked, true);
  assert.equal(res.parentCount, 3);
  assert.equal(blockers.length, 2);
  assert.ok(blockers.some((b) => b.includes('S02')));
  assert.ok(blockers.some((b) => b.includes('S03')));
});

test('scanEvidenceManifestCrossCheck rejects status=rejected and validates needs_manual via real PNG IHDR dimensions', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'emv3-png-hdr-'));
  try {
    const evDir = path.join(tmp, 'evidence');
    fs.mkdirSync(evDir, { recursive: true });
    // Minimal 24-byte PNG header with 2880x1800 (2x Retina -> CSS 1440x900)
    const pngHdr = Buffer.alloc(24);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]).copy(pngHdr, 0);
    pngHdr.writeUInt32BE(2880, 16);
    pngHdr.writeUInt32BE(1800, 20);
    fs.writeFileSync(path.join(evDir, 'F02.png'), pngHdr);

    const manifest = {
      items: [
        { fact_id: 'F01', fileName: 'F01.png', publicFile: 'evidence/F01.png', status: 'rejected', pageW: 1440, pageH: 900 },
        { fact_id: 'F02', fileName: 'F02.png', publicFile: 'evidence/F02.png', status: 'needs_manual' },
      ],
    };

    const rejBlockers = [];
    scanEvidenceManifestCrossCheck(`<EvidenceShot src="evidence/F01.png" duration={240} />`, 'ShotRej.tsx', manifest, rejBlockers, [], tmp);
    assert.equal(rejBlockers.length, 1);
    assert.match(rejBlockers[0], /rejected/);

    const oobBlockers = [];
    scanEvidenceManifestCrossCheck(
      `<EvidenceShot src="evidence/F02.png" highlights={[{ at: 20, box: { x: 100, y: 1200, w: 300, h: 40 } }]} duration={240} />`,
      'ShotManualBad.tsx',
      manifest,
      oobBlockers,
      [],
      tmp,
    );
    assert.equal(oobBlockers.length, 1);
    assert.match(oobBlockers[0], /1440x900/);

    const okBlockers = [];
    scanEvidenceManifestCrossCheck(
      `<EvidenceShot src="evidence/F02.png" highlights={[{ at: 20, box: { x: 100, y: 200, w: 300, h: 40 } }]} duration={240} />`,
      'ShotManualOk.tsx',
      manifest,
      okBlockers,
      [],
      tmp,
    );
    assert.equal(okBlockers.length, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('evaluateArchiveGate blocks when public media changes after pre-deliver-qa.json', () => {
  const tmp = makeTempTopic();
  try {
    const projectDir = path.join(tmp, '工程');
    const srcDir = path.join(projectDir, 'src');
    const reviewDir = path.join(tmp, '文案', 'review');
    const rawDir = path.join(projectDir, 'public', 'raw');
    fs.mkdirSync(rawDir, { recursive: true });
    fs.writeFileSync(path.join(srcDir, 'workbench.ts'), 'export default {};\n');

    const nowSec = Math.floor(Date.now() / 1000);
    const oldTime = new Date((nowSec - 20) * 1000);
    const midTime = new Date((nowSec - 10) * 1000);
    const newTime = new Date((nowSec - 2) * 1000);

    fs.utimesSync(path.join(srcDir, 'workbench.ts'), oldTime, oldTime);
    const freshBeforeMedia = buildFreshReceipts(tmp, projectDir, srcDir, { stillsCount: 6 });
    const qaPath = path.join(reviewDir, 'pre-deliver-qa.json');
    const verifyPath = path.join(reviewDir, 'verify-episode.json');
    const hfPath = path.join(reviewDir, 'hf-layout-report.json');
    const finalPath = path.join(reviewDir, 'final-review.json');
    fs.writeFileSync(qaPath, JSON.stringify({ ok: true, blockers: [], provenance: freshBeforeMedia.qaProv }));
    fs.writeFileSync(verifyPath, JSON.stringify({ ok: true, provenance: freshBeforeMedia.verifyProv, checks: { stills: { skipped: false, count: 6 } } }));
    fs.writeFileSync(hfPath, JSON.stringify(freshBeforeMedia.hfLayout));
    fs.writeFileSync(finalPath, JSON.stringify({ verdict: 'PASS', round: 1, p0Count: 0 }));
    fs.utimesSync(qaPath, midTime, midTime);
    fs.utimesSync(verifyPath, newTime, newTime);
    fs.utimesSync(hfPath, newTime, newTime);
    fs.utimesSync(finalPath, newTime, newTime);

    const mediaFile = path.join(rawDir, 'clip01.mp4');
    fs.writeFileSync(mediaFile, 'fake-mp4');
    fs.utimesSync(mediaFile, newTime, newTime);

    const res = evaluateArchiveGate(projectDir, srcDir);
    assert.equal(res.ok, false);
    assert.match(res.error, /publicMediaHash/);
    assert.match(res.error, /deliver-prep\.mjs/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('scanSourceCreditOverflows blocks explicit placement="top-left" in shot files without flagging SourceCredit.tsx itself', () => {
  const shotBlockers = [];
  scanSourceCreditOverflows(
    `export const Shot02 = () => <SourceCredit source="某机构报告" placement="top-left" duration={180} />;`,
    '工程/src/shots/Shot02.tsx',
    shotBlockers,
  );
  assert.equal(shotBlockers.length, 1);
  assert.match(shotBlockers[0], /placement="top-left"/);

  const selfBlockers = [];
  scanSourceCreditOverflows(
    `export type SourceCreditProps = { placement?: 'bottom-left' | 'bottom-right' | 'top-left' };`,
    '工程/src/lib/SourceCredit.tsx',
    selfBlockers,
  );
  assert.equal(selfBlockers.length, 0);
});

test('default contract lock blocks unauthorized parameter overrides and rejects deleted CLI override flags', () => {
  const exemptAttr = ['data-hf', 'custom-canvas'].join('-') + '="approved"';
  const res = validateEpisodeDefaultContractLock({
    topicId: '099EV-2026-12-30-01',
    schemaVersion: 2,
    topicBrief: { durationTier: 'T3_8M_DEEP_DIVE' },
    scriptData: {
      schema_version: 2,
      duration_tier: 'T2',
      voice: { voice_id: 'unauthorized_voice', speed_pct: 8 },
      segments: [{ id: 'S01', speed_pct: 9, voice_direction: '急促', display_text: '测试。', tts_text: '测试。' }],
    },
    coverage: { durationTier: 'T1' },
    narrationData: { fps: 24, outroHoldSec: 3.5, speedPct: 8, voiceId: 'unauthorized_voice' },
    shotSourceEntries: [
      {
        id: 'Shot01A.tsx',
        rel: '工程/src/shots/Shot01A.tsx',
        code: `<div ${exemptAttr}><ImpactSlamShot theme="cut-desk" /></div>`,
      },
    ],
  });
  assert.equal(res.ok, false);
  const joined = res.blockers.join('\n');
  assert.match(joined, /CONTRACT_SPEED_PCT_LOCKED/);
  assert.match(joined, /CONTRACT_VOICE_ID_LOCKED/);
  assert.match(joined, /CONTRACT_SEGMENT_VOICE_OVERRIDE_LOCKED/);
  assert.match(joined, /CONTRACT_TIER_DRIFT/);
  assert.match(joined, /CONTRACT_FPS_LOCKED/);
  assert.match(joined, /CONTRACT_OUTRO_HOLD_LOCKED/);
  assert.match(joined, /CONTRACT_THEME_LOCKED/);
  assert.match(joined, /CONTRACT_SELF_EXEMPT_BANNED/);

  // 确认 CLI 调参与豁免参数渠道已被物理删除并拒绝执行
  const prepFlag = ['--allow', 'over', '28s'].join('-');
  const prepRun = spawnSync(process.execPath, ['tools/narration/prepare.mjs', '/tmp/ep', '/tmp/film', prepFlag], {
    encoding: 'utf8',
  });
  assert.notEqual(prepRun.status, 0);
  assert.match(`${prepRun.stdout}${prepRun.stderr}`, /已废除一切 CLI 覆盖与豁免参数/);

  const ttsFlag = ['--speed', 'pct'].join('-');
  const ttsRun = spawnSync('python3', ['tools/doubao-tts/tts_doubao_engine.py', ttsFlag, '8'], {
    encoding: 'utf8',
  });
  assert.notEqual(ttsRun.status, 0);
  assert.match(`${ttsRun.stdout}${ttsRun.stderr}`, /unrecognized arguments/);
});
