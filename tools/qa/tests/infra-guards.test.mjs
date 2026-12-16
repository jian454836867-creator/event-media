import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { computeSourceCreditLayout } from '../../../assets/lib/helpers/subshotMetrics.ts';
import {
  DEFAULT_CAPTURE_CONCURRENCY,
  SANDBOX_NETWORK_BLOCKED_EXIT_CODE,
  computeCaptureClip,
  detectBlockedPage,
  isSandboxNetworkError,
  parseCaptureCliArgs,
} from '../../evidence-capture/capture.mjs';
import { purgeJunkFiles } from '../../shared/fs-clean.mjs';
import {
  extractArchetypeComponentsFromTsx,
  validateLockedEvidenceConsumption,
  validateVisualMotifFidelity,
} from '../../shared/investigation-rules.mjs';
import { syncAgyBridge } from '../../shared/sync-bridge.mjs';
import { buildChaptersFromNarration } from '../../../workbench/scripts/cover-package.mjs';
import { buildChaptersFromShots, formatChaptersTxt } from '../../narration/prepare.mjs';
import {
  checkAudioQaReport,
  checkEvidenceVideoSourceLicense,
  checkLockedEvidencePreserved,
  checkSubShotDurationSync,
  checkTopicRootStructure,
  extractReferencedVisualAssets,
  findEvidenceVideoViolationsInCode,
  measureCaptionVisualChars,
  runPreDeliverQa,
  scanSourceCreditOverflows,
} from '../pre-deliver-qa.mjs';
import {
  buildDefaultTargets,
  computeSettledSampleFrame,
  computeTransitionSampleFrame,
  parseFramesArg,
} from '../sample-stills.mjs';
import { buildSubShotSamplePlan } from '../verify-episode.mjs';

test('capture.mjs: sandbox network error detection & exit code 78', () => {
  assert.equal(SANDBOX_NETWORK_BLOCKED_EXIT_CODE, 78);
  assert.equal(isSandboxNetworkError(new Error('net::ERR_NAME_NOT_RESOLVED at https://example.com')), true);
  assert.equal(isSandboxNetworkError(Object.assign(new Error('dns failed'), { code: 'ENOTFOUND' })), true);
  assert.equal(isSandboxNetworkError(new Error('HTTP 500 Internal Server Error')), false);
});

test('capture.mjs: detectBlockedPage blocks HTTP 403/404 and >40% overlay mask', () => {
  const r403 = detectBlockedPage({ statusCode: 403, title: 'Ok', bodyText: 'a'.repeat(500) });
  assert.match(String(r403), /HTTP 403/);

  const rOverlay = detectBlockedPage({
    statusCode: 200,
    title: 'Article',
    bodyText: 'a'.repeat(500),
    overlayCoverage: 0.48,
  });
  assert.match(String(rOverlay), /遮罩占比过高/);

  const rClean = detectBlockedPage({
    statusCode: 200,
    title: 'Nature Article',
    bodyText: 'a'.repeat(500),
    overlayCoverage: 0.05,
  });
  assert.equal(rClean, null);
});

test('capture.mjs: computeCaptureClip adjusts anchorBoxes relative to clipY', () => {
  const res = computeCaptureClip(
    4000,
    { x: 200, y: 1800, w: 900, h: 60, cx: 650, cy: 1830 },
    2000,
    [{ query: '756Wh', x: 210, y: 1810, w: 120, h: 28, cx: 270, cy: 1824, bgLuminance: 0.95 }],
  );
  assert.ok(res.clipY > 0);
  assert.equal(res.anchorBoxes[0].y, 1810 - res.clipY);
  assert.equal(res.anchorBoxes[0].bgLuminance, 0.95);
});

test('pre-deliver-qa: SourceCredit width estimation & AST blocker', () => {
  const shortLayout = computeSourceCreditLayout({
    source: 'Science Adv. (2025)',
    date: '2025',
    tag: '一手论文',
  });
  assert.equal(shortLayout.overflows, false);
  assert.ok(shortLayout.estimatedWidth < 780, `Expected short credit < 780px, got ${shortLayout.estimatedWidth}`);

  const longLayout = computeSourceCreditLayout({
    source: 'Samsung SDI Official Annual Sustainability & Solid-State Battery Technical Whitepaper Full Edition',
    date: '2026-12',
    tag: '一手公开研报',
  });
  assert.equal(longLayout.overflows, true);
  assert.ok(longLayout.estimatedWidth > 780, `Expected long credit > 780px, got ${longLayout.estimatedWidth}`);

  const blockers = [];
  const hits = scanSourceCreditOverflows(
    `<SourceCredit tag="一手公开研报" source="Samsung SDI Official Annual Sustainability & Solid-State Battery Technical Whitepaper Full Edition" date="2026-12" duration={180} />`,
    '工程/src/shots/Shot01.tsx',
    blockers,
  );
  assert.equal(hits.length, 1);
  assert.equal(blockers.length, 1);
});

test('pre-deliver-qa: extractReferencedVisualAssets & checkAudioQaReport (Doubao FAIL schema)', () => {
  const refs = extractReferencedVisualAssets(`
    const v = staticFile('broll/robot_arm.mp4');
    const bg = <PureEvidenceVideo src="media/ev_factory.mp4" durationInFrames={120} />;
    const arch = <VersusSlamShot background={{ mode: 'looping_video', videoSrc: 'raw/lab_flame.mp4' }} />;
    const wall = <ShowcaseWallShot tiles={[{ label: 'A', imageSrc: 'evidence/F01.png' }]} />;
    const col = <CollageStage backdropSrc="raw/backdrop.jpg" />;
    const sfx = staticFile('audio/sfx/click.wav');
  `);
  assert.deepEqual(refs.sort(), [
    'broll/robot_arm.mp4',
    'evidence/F01.png',
    'media/ev_factory.mp4',
    'raw/backdrop.jpg',
    'raw/lab_flame.mp4',
  ]);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-audio-'));
  try {
    const reviewDir = path.join(tmp, 'review');
    fs.mkdirSync(reviewDir, { recursive: true });
    fs.writeFileSync(
      path.join(reviewDir, 'audio_qa_report.json'),
      JSON.stringify({
        episode_id: 'TEST-01',
        verdict: 'FAIL',
        passed: false,
        segment_count: 6,
        segment_max_tp_dbtp: -0.4,
        checks: [
          { name: 'segment_tp_ceiling', expect: '<= -1.0 dBTP', actual: '-0.40 dBTP', pass: false },
        ],
      }),
      'utf8',
    );
    const blockers = [];
    const warnings = [];
    const res = checkAudioQaReport(tmp, blockers, warnings);
    assert.equal(res.present, true);
    assert.equal(res.ok, false);
    assert.equal(res.shotsChecked, 6);
    assert.ok(blockers.length >= 2, `Expected >=2 blockers for FAIL Doubao report, got ${blockers.length}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('fs-clean: purgeJunkFiles removes AppleDouble and .DS_Store recursively', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-junk-'));
  try {
    const sub = path.join(tmp, '文案', 'review');
    fs.mkdirSync(sub, { recursive: true });
    fs.writeFileSync(path.join(sub, '._pre-deliver-qa.json'), 'junk');
    fs.writeFileSync(path.join(sub, '.DS_Store'), 'junk');
    fs.writeFileSync(path.join(sub, 'pre-deliver-qa.json'), '{"ok":true}');

    const removed = purgeJunkFiles(tmp);
    assert.equal(removed.removedCount, 2);
    assert.equal(fs.existsSync(path.join(sub, '._pre-deliver-qa.json')), false);
    assert.equal(fs.existsSync(path.join(sub, '.DS_Store')), false);
    assert.equal(fs.existsSync(path.join(sub, 'pre-deliver-qa.json')), true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('sample-stills: 3D flip transition frame, short shot clamp, and --frames parser', () => {
  assert.equal(computeTransitionSampleFrame(100, 20), 114);
  assert.notEqual(computeTransitionSampleFrame(100, 20), 110);
  assert.equal(computeSettledSampleFrame(100, 20), 126);

  const shortTargets = buildDefaultTargets({ shots: [{ id: 'S01', from: 100, duration: 8 }] });
  assert.ok(shortTargets[0].frame >= 100 && shortTargets[0].frame < 108);

  const parsed = parseFramesArg('S01_mid:120, 360');
  assert.deepEqual(parsed, [
    { name: 'S01_mid.png', frame: 120 },
    { name: 'frame_02_f360.png', frame: 360 },
  ]);

  // 子分镜粒度全覆盖抽帧：1 个母分镜拆 3 子镜应产出 3 帧且按 shotRole 差异化选帧
  const subPlan = { fps: 30, shots: [{ id: 'S04', from: 300, duration: 660 }] };
  const subCov = {
    segments: [
      { id: 'S04-A', parentShotId: 'S04', shotRole: 'evidence_video', durationSec: 5 },
      { id: 'S04-B', parentShotId: 'S04', shotRole: 'bridge_data', durationSec: 9 },
      { id: 'S04-C', parentShotId: 'S04', shotRole: 'evidence_doc', durationSec: 8 },
    ],
  };
  const subTargets = buildDefaultTargets(subPlan, subCov);
  assert.equal(subTargets.length, 3);
  assert.equal(subTargets[0].name, 'S04-A_peak.png');
  assert.equal(subTargets[0].frame, 300 + 75); // 0.50 * 150
  assert.equal(subTargets[1].frame, 450 + Math.round(270 * 0.68));
  assert.equal(subTargets[2].frame, 720 + Math.round(240 * 0.78));

  const verifyPlan = buildSubShotSamplePlan(subPlan, subCov, [], 1200);
  assert.equal(verifyPlan.length, 3);
  assert.equal(verifyPlan[2].label, 'S04-C');

  // 账实时长对账：母分镜实际 22s vs 台账 18s 应告警
  const driftWarnings = [];
  const syncRes = checkSubShotDurationSync(
    subPlan,
    { segments: [{ id: 'S04-A', parentShotId: 'S04', durationSec: 18 }] },
    driftWarnings,
  );
  assert.equal(syncRes.checked, true);
  assert.equal(syncRes.drifts.length, 1);
  assert.equal(driftWarnings.length, 1);

  // 第一级幕/章时间戳聚合与 cover-package 消费
  const chapters = buildChaptersFromShots(
    [
      { id: 'S01', actId: 'ACT1', chapterTitle: '开场悬念', from: 0, duration: 300 },
      { id: 'S02', actId: 'ACT1', chapterTitle: '开场悬念', from: 300, duration: 300 },
      { id: 'S03', actId: 'ACT2', chapterTitle: '核心拆账', from: 600, duration: 450 },
    ],
    30,
  );
  assert.deepEqual(chapters, [
    { id: 'ACT1', title: '开场悬念', from: 0, time: '00:00' },
    { id: 'ACT2', title: '核心拆账', from: 600, time: '00:20' },
  ]);
  assert.equal(formatChaptersTxt(chapters), '00:00 开场悬念\n00:20 核心拆账\n');
  const pkgChapters = buildChaptersFromNarration({ fps: 30, chapters, shots: [] });
  assert.equal(pkgChapters.length, 2);
  assert.equal(pkgChapters[1].time, '00:20');
});

test('sync-bridge: refuses to overwrite projectId when cwd is on /Volumes/', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-bridge-'));
  try {
    const bridgeFile = path.join(tmp, '.agy-bridge.json');
    fs.writeFileSync(bridgeFile, JSON.stringify({ projectId: 'internal-ssd-id' }));
    const res = syncAgyBridge(
      bridgeFile,
      { ANTIGRAVITY_PROJECT_ID: 'external-disk-id' },
      '/Volumes/Mr-jian/shipin1/event-media-v3',
    );
    assert.equal(res.skippedExternalProjectId, true);
    const saved = JSON.parse(fs.readFileSync(bridgeFile, 'utf8'));
    assert.equal(saved.projectId, 'internal-ssd-id');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('pre-deliver-qa: missing audio_qa_report blocks investigation, visual caption width, and stray root dir warning', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-p0-p2-'));
  try {
    // 1) 启用口播但缺少 audio_qa_report.json 在调查模式必须阻断
    const blockers = [];
    const warnings = [];
    const missQa = checkAudioQaReport(tmp, blockers, warnings, { requireReport: true, profile: 'investigation' });
    assert.equal(missQa.present, false);
    assert.equal(missQa.ok, false);
    assert.equal(blockers.length, 1);
    assert.match(blockers[0], /audio_qa_report\.json/);

    // 2) 中英数字混排字幕按视觉等效汉字宽估算（不误杀合理混排，拦截真实超宽）
    assert.ok(measureCaptionVisualChars('抽检 3,464 款产品中 1,054 款不合格') <= 22);
    assert.ok(measureCaptionVisualChars('这是一条明显超过二十二个汉字长度限制的纯中文长字幕测试') > 22);

    // 3) 选题根目录白名单检查：检出散落的 YouTube/ 等非标准目录
    fs.mkdirSync(path.join(tmp, '文案'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'YouTube'), { recursive: true });
    const rootWarnings = [];
    const struct = checkTopicRootStructure(tmp, rootWarnings);
    assert.deepEqual(struct.strayDirs, ['YouTube']);
    assert.equal(rootWarnings.length, 1);

    // 4) 立项固化证据防丢失门禁：locked-evidence.json URL 丢失即阻断
    fs.writeFileSync(
      path.join(tmp, '文案', 'locked-evidence.json'),
      JSON.stringify({ facts: [{ fact_id: 'F01', url: 'https://example.org/must-keep' }] }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmp, '文案', 'research-dossier.json'),
      JSON.stringify({ facts: [{ fact_id: 'F01', url: 'https://example.org/other' }] }),
      'utf8',
    );
    const lockBlockers = [];
    const lockRes = checkLockedEvidencePreserved(tmp, lockBlockers);
    assert.equal(lockRes.ok, false);
    assert.equal(lockRes.missingUrls.length, 1);
    assert.equal(lockBlockers.length, 1);

    // 5) hook_lead 舆情切口在 vernacular-ledger.json 显式声明 superseded_by 指向有效一手原件时允许合法溯源升级
    fs.writeFileSync(
      path.join(tmp, '文案', 'locked-evidence.json'),
      JSON.stringify({
        facts: [
          { fact_id: 'F01', url: 'https://www.zhihu.com/question/261209981', evidenceRole: 'hook_lead' },
        ],
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmp, '文案', 'research-dossier.json'),
      JSON.stringify({
        facts: [{ fact_id: 'F02', url: 'https://arxiv.org/abs/2612.09981', evidenceRole: 'primary_doc' }],
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmp, '文案', 'vernacular-ledger.json'),
      JSON.stringify({
        facts: [{ fact_id: 'F01', superseded_by: 'F02', plain_conclusion: '已溯源至一手预印本' }],
      }),
      'utf8',
    );
    const upgradeBlockers = [];
    const upgradeRes = checkLockedEvidencePreserved(tmp, upgradeBlockers);
    assert.equal(upgradeRes.ok, true);
    assert.equal(upgradeBlockers.length, 0);
    assert.equal(upgradeRes.upgradedHookLeadUrls.length, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('upstream fidelity SSOT: blocks zombie locked evidence & degraded visual motifs, passes when honored', () => {
  const lockedSnapshot = {
    facts: [
      {
        fact_id: 'F01',
        url: 'https://arxiv.org/abs/2612.09981',
        evidenceRole: 'primary_doc',
        origin: 'conflict_lens_verified',
      },
    ],
  };
  const dossier = {
    facts: [
      { fact_id: 'F01', url: 'https://arxiv.org/abs/2612.09981' },
      { fact_id: 'F02', url: 'https://www.sec.gov/ixviewer/2026-10k' },
    ],
  };

  // Zombie lock: F01 in ledger, but script.json only cites F02 without superseded_by
  const zombieRes = validateLockedEvidenceConsumption({
    lockedSnapshot,
    dossier,
    ledger: { facts: [{ fact_id: 'F01' }, { fact_id: 'F02' }] },
    scriptData: { segments: [{ id: 'S01', fact_ids: ['F02'] }] },
  });
  assert.equal(zombieRes.ok, false);
  assert.ok(zombieRes.blockers.some((b) => b.includes('僵尸锁库未引用')));

  // Honored directly in script.json
  const honoredRes = validateLockedEvidenceConsumption({
    lockedSnapshot,
    dossier,
    ledger: { facts: [{ fact_id: 'F01' }, { fact_id: 'F02' }] },
    scriptData: { segments: [{ id: 'S01', fact_ids: ['F01', 'F02'] }] },
  });
  assert.equal(honoredRes.ok, true);

  // Visual motif fidelity: blocks EditorialListShot-only degradation when data_contrast + system_breakdown required
  const brief = {
    durationTier: 'T3',
    visualMotifs: [
      { archetype: 'data_contrast', climaxSceneDescription: '双轴剪刀差' },
      { archetype: 'system_breakdown', climaxSceneDescription: '三层黑盒剖面' },
    ],
  };
  const lazyTsx = `
    import { EditorialListShot, MarkerStatementShot } from '../lib/archetypes';
    export const Shot02 = () => <EditorialListShot shotId="S02" duration={210} />;
  `;
  const extractedLazy = extractArchetypeComponentsFromTsx(lazyTsx);
  const motifBad = validateVisualMotifFidelity({
    topicBrief: brief,
    usedArchetypeComponents: extractedLazy,
    durationTier: 'T3',
  });
  assert.equal(motifBad.ok, false);
  assert.deepEqual(motifBad.missingFamilies, ['data_contrast', 'system_breakdown']);

  const faithfulTsx = `
    import { DivergeCurveShot, IsoLayersShot } from '../lib/archetypes';
    export const Shot02 = () => <DivergeCurveShot shotId="S02" duration={240} />;
    export const Shot05 = () => <IsoLayersShot shotId="S05" duration={270} />;
  `;
  const motifGood = validateVisualMotifFidelity({
    topicBrief: brief,
    usedArchetypeComponents: extractArchetypeComponentsFromTsx(faithfulTsx),
    durationTier: 'T3',
  });
  assert.equal(motifGood.ok, true);
  assert.deepEqual(motifGood.matchedFamilies, ['data_contrast', 'system_breakdown']);
});

test('pre-deliver-qa: missing publish package blocks investigation, component-scoped evidence_video check avoids sibling false positives, and public/narration audio_qa_report path works', () => {
  // 1) 同文件合并导出 Shot01A (PureEvidenceVideo) + Shot01B (LoopingBgVideo + DigitRoll) 不误杀
  const siblingClean = `
    import { PureEvidenceVideo } from './lib/PureEvidenceVideo';
    import { LoopingBgVideo } from './lib/LoopingBgVideo';
    import { DigitRoll } from './lib/DigitRoll';
    export const Shot01A = () => (
      <PureEvidenceVideo src="media/raw.mp4" source="现场" duration={150} />
    );
    export const Shot01B = () => (
      <LoopingBgVideo src="broll/bg.mp4" clipDurationInFrames={120} durationInFrames={200}>
        <DigitRoll value={821} />
      </LoopingBgVideo>
    );
  `;
  assert.deepEqual(findEvidenceVideoViolationsInCode(siblingClean), []);

  // 但若 PureEvidenceVideo 所在组件体内部违规叠加 DigitRoll，必须精准拦截
  const siblingDirty = `
    export const Shot01A = () => (
      <>
        <PureEvidenceVideo src="media/raw.mp4" source="现场" duration={150} />
        <DigitRoll value={821} />
      </>
    );
    export const Shot01B = () => <div />;
  `;
  assert.deepEqual(findEvidenceVideoViolationsInCode(siblingDirty), ['DigitRoll']);

  // 2) 缺失 交付包/package.json 在调查模式必须阻断，且 工程/public/narration/audio_qa_report.json 可被识别
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-pkg-nar-'));
  try {
    fs.mkdirSync(path.join(tmp, '文案'), { recursive: true });
    fs.mkdirSync(path.join(tmp, '素材'), { recursive: true });
    fs.mkdirSync(path.join(tmp, '工程', 'src'), { recursive: true });
    fs.mkdirSync(path.join(tmp, '工程', 'public', 'narration'), { recursive: true });
    fs.writeFileSync(path.join(tmp, '选题.json'), JSON.stringify({ durationTier: 'T2' }));
    fs.writeFileSync(
      path.join(tmp, '工程', 'public', 'narration', 'audio_qa_report.json'),
      JSON.stringify({ verdict: 'PASS', passed: true, segment_count: 1 }),
    );
    const narBlockers = [];
    const narWarnings = [];
    const audioRes = checkAudioQaReport(tmp, narBlockers, narWarnings, { requireReport: true, profile: 'investigation' });
    assert.equal(audioRes.present, true);
    assert.equal(audioRes.ok, true);

    const qa = runPreDeliverQa(tmp);
    assert.equal(qa.checks.publishPackage.present, false);
    assert.equal(qa.checks.publishPackage.ok, false);
    assert.ok(qa.blockers.some((b) => b.includes('缺少 8 平台交付包 交付包/package.json')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('capture.mjs: default concurrency is 2 and CLI --concurrency parses cleanly', () => {
  assert.equal(DEFAULT_CAPTURE_CONCURRENCY, 2);
  const parsedDefault = parseCaptureCliArgs(['项目输出/015EV', '--ids', 'F01,F02']);
  assert.equal(parsedDefault.topicDir, '项目输出/015EV');
  assert.deepEqual(parsedDefault.options.ids, ['F01', 'F02']);
  assert.equal(parsedDefault.options.concurrency, undefined);

  const parsedCustom = parseCaptureCliArgs(['项目输出/015EV', '--concurrency', '4', '--limit', '6']);
  assert.equal(parsedCustom.options.concurrency, 4);
  assert.equal(parsedCustom.options.limit, 6);
});

test('pre-deliver-qa: checkEvidenceVideoSourceLicense blocks platform/CC BY-SA drift and passes valid credits', () => {
  const wikimediaSeg = {
    id: 'S03-A',
    shotRole: 'evidence_video',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Factory_line.webm',
    sourceNote: 'Wikimedia Commons · CC BY-SA 4.0',
  };

  // 1) Wikimedia CC BY-SA 错标 Pixabay -> 阻断
  const b1 = [];
  const hit1 = checkEvidenceVideoSourceLicense(
    wikimediaSeg,
    `<PureEvidenceVideo src="raw/ev02.mp4" source="Pixabay · 实拍" duration={150} />`,
    '工程/src/shots/Shot03A.tsx',
    b1,
  );
  assert.ok(hit1);
  assert.equal(b1.length, 1);
  assert.match(b1[0], /Wikimedia/);
  assert.match(b1[0], /CC BY-SA 4\.0/);

  // 2) 标了 Wikimedia 但漏 CC BY-SA 4.0 -> 阻断
  const b2 = [];
  const hit2 = checkEvidenceVideoSourceLicense(
    wikimediaSeg,
    `<PureEvidenceVideo src="raw/ev02.mp4" source="Wikimedia Commons · 工厂实拍" duration={150} />`,
    '工程/src/shots/Shot03A.tsx',
    b2,
  );
  assert.ok(hit2);
  assert.equal(b2.length, 1);
  assert.match(b2[0], /CC BY-SA 4\.0/);

  // 3) 平台与许可都匹配 -> 放行
  const b3 = [];
  const hit3 = checkEvidenceVideoSourceLicense(
    wikimediaSeg,
    `<PureEvidenceVideo src="raw/ev02.mp4" source="Wikimedia Commons · CC BY-SA 4.0" duration={150} />`,
    '工程/src/shots/Shot03A.tsx',
    b3,
  );
  assert.equal(hit3, null);
  assert.equal(b3.length, 0);

  // 4) CinematicHook（无 PureEvidenceVideo）-> 跳过不误报
  const b4 = [];
  const hit4 = checkEvidenceVideoSourceLicense(
    wikimediaSeg,
    `<CinematicHook src={staticFile('raw/ev01.mp4')} title="开场" />`,
    '工程/src/shots/Shot01A.tsx',
    b4,
  );
  assert.equal(hit4, null);
  assert.equal(b4.length, 0);
});
