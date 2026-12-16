import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  checkOpeningBlacklist,
  checkScriptListenability,
  checkSpokenScriptStyle,
  isAllowedSfxLicense,
  resolveProjectProfile,
  validateAssetCoverage,
  validateInvestigationSfx,
  validateReadingBudgets,
} from '../../shared/investigation-rules.mjs';
import { hasConfiguredBgmTrack, runPreDeliverQa } from '../pre-deliver-qa.mjs';

test('resolveProjectProfile enforces single-track investigation across T1-T4', () => {
  assert.equal(resolveProjectProfile({ durationTier: 'T1' }), 'investigation');
  assert.equal(resolveProjectProfile({ durationTier: 'T2' }), 'investigation');
  assert.equal(resolveProjectProfile({ durationTier: 'T3' }), 'investigation');
  assert.equal(resolveProjectProfile({ durationTier: 'T4' }), 'investigation');
  assert.equal(resolveProjectProfile({ profile: 'investigation', durationTier: 'T1' }), 'investigation');
});

test('checkOpeningBlacklist catches all 6 banned opening phrases and allows concrete action hooks', () => {
  const banned = [
    '你付的 399 块到底买到了什么？',
    '贵出来的钱去了哪？今天一探究竟。',
    '这笔账怎么算才合理？',
    '我们把公开资料摊开一笔一笔看。',
    '先别急，这不能直接判给品牌方。',
    '我们要先看原料成本，再看渠道抽成。',
  ];
  for (const line of banned) {
    const res = checkOpeningBlacklist(line);
    assert.equal(res.ok, false, `Expected banned hit for: ${line}`);
    assert.ok(res.hits.length >= 1);
  }

  const good =
    '凌晨四点，质检员撕开第十二箱封条，称量出的净重比标签少了整整三十七克。同样的出厂批号，为什么线上和线下差了三倍价格？';
  const goodRes = checkOpeningBlacklist(good);
  assert.equal(goodRes.ok, true);
  assert.equal(goodRes.hits.length, 0);
});

test('validateAssetCoverage enforces strict real-motion ratio, Pexels ban on evidence, AI disclaimer, and image-to-MP4 ban', () => {
  const bad = validateAssetCoverage(
    {
      durationTier: 'T3',
      segments: [
        { id: 'S01', durationSec: 60, visualType: 'real_footage', assetPath: '素材/a.mp4', sourceUrl: 'https://example.com/news-a' },
        { id: 'S02', durationSec: 60, visualType: 'real_footage', assetPath: '素材/a.mp4', sourceUrl: 'https://example.com/news-a' },
        { id: 'S03', durationSec: 60, visualType: 'pexels_bridge', isEvidence: true, sourceUrl: 'https://pixabay.com/videos/id-1/' },
        { id: 'S04', durationSec: 60, visualType: 'ai_concept', disclaimerLabel: 'AI生成' },
        { id: 'S05', durationSec: 60, visualType: 'real_footage', fromImage: true },
      ],
    },
    { profile: 'investigation', durationTier: 'T3' },
  );
  assert.equal(bad.ok, false);
  assert.equal(bad.blockers.length, 3);
  assert.equal(bad.realMotionSec, 60);
  assert.equal(bad.totalDurationSec, 300);
  assert.ok(bad.warnings.some((w) => w.includes('低于 50%')));

  const good = validateAssetCoverage(
    {
      durationTier: 'T3',
      segments: [
        { id: 'S01', durationSec: 90, visualType: 'real_footage', assetPath: '素材/a.mp4', sourceUrl: 'https://example.com/news-a' },
        { id: 'S02', durationSec: 90, visualType: 'real_footage', assetPath: '素材/b.mp4', sourceNote: '发布会实录 2026-12' },
        { id: 'S03', durationSec: 60, visualType: 'pexels_bridge', role: 'bridge', sourceUrl: 'https://pixabay.com/videos/id-2/' },
        { id: 'S04', durationSec: 60, visualType: 'ai_concept', disclaimerLabel: 'AI 概念示意，非涉事实物' },
      ],
    },
    { profile: 'investigation', durationTier: 'T3' },
  );
  assert.equal(good.ok, true);
  assert.equal(good.realMotionRatio, 0.6);
  assert.equal(good.warnings.length, 0);

  const tripleTemplate = validateAssetCoverage(
    {
      durationTier: 'T2',
      segments: [
        { id: 'S01', durationSec: 12, visualType: 'mg' },
        { id: 'S02', durationSec: 12, visualType: 'evidence_doc' },
        { id: 'S03', durationSec: 12, visualType: 'cutout' },
      ],
    },
    { profile: 'investigation', durationTier: 'T2' },
  );
  assert.equal(tripleTemplate.ok, false);
  assert.ok(tripleTemplate.blockers.some((b) => b.includes('开场画面必须使用真实视频抓眼球')));
  assert.ok(tripleTemplate.blockers.some((b) => b.includes('严禁连续 3 个挨着用')));

  const noTrace = validateAssetCoverage(
    {
      durationTier: 'T2',
      segments: [
        { id: 'S01', durationSec: 8, visualType: 'stock_broll', role: 'action_hook' },
      ],
    },
    { profile: 'investigation', durationTier: 'T2' },
  );
  assert.equal(noTrace.ok, false);
  assert.ok(noTrace.blockers.some((b) => b.includes('必须留痕')));
  assert.ok(noTrace.blockers.some((b) => b.includes('必须先搜索真实查证视频并留痕')));

  const interleaved = validateAssetCoverage(
    {
      durationTier: 'T2',
      segments: [
        { id: 'S01', durationSec: 18, visualType: 'real_footage', role: 'action_hook', sourceNote: '现场发布会实拍原片' },
        { id: 'S02', durationSec: 5, visualType: 'mg' },
        { id: 'S03', durationSec: 9, visualType: 'evidence_doc' },
        { id: 'S04', durationSec: 28, visualType: 'real_footage', sourceUrl: 'https://example.com/lab-test' },
      ],
    },
    { profile: 'investigation', durationTier: 'T2' },
  );
  assert.equal(interleaved.ok, true, `unexpected blockers: ${interleaved.blockers.join(' | ')}`);

  // 新立项集即使填写了 realVideoSearchLog，若 real_footage === 0 仍硬阻断；历史封板集（preGateTopicIds）豁免
  const zeroRealNewTopic = validateAssetCoverage(
    {
      durationTier: 'T2',
      realVideoSearchLog: [{ query: 'AI 职场加班 真实采访', result: '未找到无水印可商用原片' }],
      segments: [
        { id: 'S01', durationSec: 12, visualType: 'ai_video', role: 'action_hook', prompt: 'cinematic late night office', fallbackReason: '无合适原片' },
        { id: 'S02', durationSec: 4, visualType: 'mg' },
        { id: 'S03', durationSec: 10, visualType: 'stock_broll', sourceUrl: 'https://pixabay.com/videos/id-1046/' },
      ],
    },
    { profile: 'investigation', durationTier: 'T2', topicId: '099EV-2026-12-16-01' },
  );
  assert.equal(zeroRealNewTopic.ok, false);
  assert.ok(zeroRealNewTopic.blockers.some((b) => b.includes('real_footage 为 0')));

  const legacyPreGateExempt = validateAssetCoverage(
    {
      durationTier: 'T2',
      realVideoSearchLog: [{ query: '历史归档查询', result: '历史存档' }],
      segments: [
        { id: 'S01', durationSec: 8, visualType: 'ai_video', role: 'action_hook', prompt: 'cinematic office', fallbackReason: '历史归档' },
        { id: 'S02', durationSec: 8, visualType: 'mg' },
        { id: 'S03', durationSec: 8, visualType: 'evidence_doc' },
        { id: 'S04', durationSec: 5, visualType: 'stock_broll', role: 'bridge', sourceUrl: 'https://pixabay.com/videos/id-1046/' },
        { id: 'S05', durationSec: 8, visualType: 'template' },
      ],
    },
    { profile: 'investigation', durationTier: 'T2', topicId: '021EV-2026-12-14-01' },
  );
  assert.equal(legacyPreGateExempt.ok, true);
});

test('validateReadingBudgets enforces pure reading thresholds and 13-23f entrance window', () => {
  const res = validateReadingBudgets(
    [
      { id: 'C1', kind: 'short_callout', pureReadSec: 2.0, entranceFrames: 18 },
      { id: 'C2', kind: 'short_sentence', readyFrame: 18, exitFrame: 120 },
      { id: 'E1', kind: 'evidence_doc', startFrame: 0, readyFrame: 60, exitFrame: 210, entranceFrames: 30 },
      { id: 'F1', kind: 'final_equation', pureReadSec: 3.2, entranceFrames: 16 },
    ],
    { fps: 30, profile: 'investigation' },
  );
  assert.equal(res.ok, false);
  assert.equal(res.blockers.length, 3);
  assert.equal(res.warnings.length, 1);
});

test('validateInvestigationSfx blocks noisy SFX unless explicitly allowInInvestigation', () => {
  const assets = [
    { id: '1', file: 'soft-impact.mp3', license: 'CC0' },
    { id: '2', file: 'page-turn.wav', license: 'CC0' },
    { id: '3', file: 'subtle-data-cue.wav', license: 'CC0', allowInInvestigation: true },
  ];
  const inv = validateInvestigationSfx(assets, { profile: 'investigation' });
  assert.equal(inv.ok, false);
  assert.equal(inv.blockers.length, 2);
});

test('runPreDeliverQa runs full investigation checks end-to-end on a topic directory', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'emv3-inv-qa-'));
  try {
    fs.mkdirSync(path.join(tmp, '文案'), { recursive: true });
    fs.mkdirSync(path.join(tmp, '素材'), { recursive: true });
    fs.mkdirSync(path.join(tmp, '工程', 'public', 'audio', 'sfx'), { recursive: true });

    fs.writeFileSync(path.join(tmp, 'meta.json'), JSON.stringify({ durationTier: 'T3' }));
    fs.writeFileSync(
      path.join(tmp, '文案', 'script.json'),
      JSON.stringify({
        segments: [{ id: 'S01', display_text: '先别急，这不能直接判给商家，我们要先看成本再看渠道。' }],
      }),
    );
    fs.writeFileSync(
      path.join(tmp, '素材', 'asset-coverage.json'),
      JSON.stringify({
        durationTier: 'T3',
        segments: [{ id: 'S01', durationSec: 200, visualType: 'pexels_bridge', isEvidence: true, sourceUrl: 'https://pixabay.com/videos/id-9/' }],
      }),
    );
    fs.writeFileSync(
      path.join(tmp, '工程', 'public', 'audio', 'sfx', 'audio-manifest.json'),
      JSON.stringify({ assets: [{ id: 'sfx1', file: 'punch-hit.wav', license: 'CC0' }] }),
    );
    fs.mkdirSync(path.join(tmp, '工程', 'public', 'audio', 'bgm'), { recursive: true });
    fs.mkdirSync(path.join(tmp, '工程', 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmp, '工程', 'public', 'audio', 'bgm', 'theme.mp3'), 'dummy');
    fs.writeFileSync(path.join(tmp, '工程', 'src', 'workbench.ts'), 'export const WORKBENCH = { shots: [] };\n');

    const qa = runPreDeliverQa(tmp);
    assert.equal(qa.profile, 'investigation');
    assert.equal(qa.ok, false);
    assert.ok(qa.blockers.some((b) => b.includes('OB05_DONT_RUSH_DISCLAIMER')));
    assert.ok(qa.blockers.some((b) => b.includes('OB06_ROADMAP_PREVIEW')));
    assert.ok(qa.blockers.some((b) => b.includes('免费素材库')));
    assert.ok(qa.blockers.some((b) => b.includes('punch')));
    assert.ok(qa.blockers.some((b) => b.includes('漏配有效的 bgm 轨')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('QA hardening: JSON SyntaxError, 选题.json, bgm regex, SFX whitelist & metadata, readingBudgets null/ef<13, static checks', () => {
  assert.equal(isAllowedSfxLicense('CC0'), true);
  assert.equal(isAllowedSfxLicense('CC-BY-4.0'), true);
  assert.equal(isAllowedSfxLicense('CC BY 3.0'), true);
  assert.equal(isAllowedSfxLicense('CC-BY-SA-4.0'), false);
  assert.equal(isAllowedSfxLicense('CC-BY-ND'), false);
  assert.equal(isAllowedSfxLicense('CC-BY-NC'), false);
  assert.equal(isAllowedSfxLicense(''), false);

  const sfxMeta = validateInvestigationSfx(
    [
      { id: 'a1', file: 'cue01.wav', title: 'Heavy Impact Hit', category: 'sfx', license: 'CC0' },
      { id: 'a2', file: 'cue02.wav', title: 'Clean Chime', description: 'soft chime', license: 'CC-BY-SA' },
    ],
    { profile: 'investigation' },
  );
  assert.equal(sfxMeta.ok, false);
  assert.ok(sfxMeta.blockers.some((b) => b.includes('Impact')));
  assert.ok(sfxMeta.blockers.some((b) => b.includes('白名单')));

  const rb = validateReadingBudgets(
    [
      { id: 'R1', kind: 'short_sentence', pureReadSec: null, readyFrame: 15, exitFrame: 150, entranceFrames: 10 },
      { id: 'R2', kind: 'short_callout' },
    ],
    { fps: 30, profile: 'investigation' },
  );
  assert.equal(rb.ok, false);
  assert.equal(rb.blockers.length, 1);
  assert.ok(rb.warnings.some((w) => w.includes('低于调查模式建议下限 13f')));

  assert.equal(hasConfiguredBgmTrack('export const W = { bgm: [] };'), false);
  assert.equal(hasConfiguredBgmTrack('export const W = { bgm: null };'), false);
  assert.equal(hasConfiguredBgmTrack('export const W = { // bgm: [{ src: "a.mp3" }]\n shots: [] };'), false);
  assert.equal(hasConfiguredBgmTrack('export const W = { bgm: [{ src: "a.mp3" }] };'), true);

  const covBad = validateAssetCoverage(
    {
      durationTier: 'T3',
      segments: [
        { id: 'S01', durationSec: 10, visualType: 'real_footage', fromImage: true, sourceUrl: 'https://example.com' },
        { id: 'S02', durationSec: 10 },
      ],
    },
    { profile: 'investigation', durationTier: 'T3' },
  );
  assert.equal(covBad.ok, false);
  assert.ok(covBad.blockers.some((b) => b.includes('开场首镜严禁使用图片转 MP4')));
  assert.ok(covBad.blockers.some((b) => b.includes('缺少必填字段 visualType')));

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'emv3-qa-hard-'));
  try {
    fs.mkdirSync(path.join(tmp, '文案', 'review'), { recursive: true });
    fs.mkdirSync(path.join(tmp, '素材'), { recursive: true });
    fs.mkdirSync(path.join(tmp, '交付包'), { recursive: true });
    fs.mkdirSync(path.join(tmp, '工程', 'src'), { recursive: true });

    fs.writeFileSync(path.join(tmp, '选题.json'), JSON.stringify({ durationTier: 'T4' }));
    fs.writeFileSync(
      path.join(tmp, '文案', 'script.json'),
      JSON.stringify({
        segments: [
          { id: 'S01', durationSec: 5, display_text: '第一句。' },
          { id: 'S02', durationSec: 5, display_text: '第二句。' },
          { id: 'S03', durationSec: 5, display_text: '第三句。' },
          { id: 'S04', durationSec: 8, display_text: '这笔账怎么算才清楚？' },
        ],
      }),
    );
    fs.writeFileSync(path.join(tmp, '素材', 'asset-coverage.json'), '{ invalid json');
    fs.writeFileSync(
      path.join(tmp, '工程', 'src', 'narration.generated.json'),
      JSON.stringify({
        total: 300,
        estimated: [],
        captions: [{ from: 0, duration: 90, text: '这是一条明显超过二十二个汉字长度上限的非法超长字幕文本' }],
      }),
    );
    fs.writeFileSync(
      path.join(tmp, '工程', 'src', 'Shot01.tsx'),
      `const x = 'before-after-slider-scrub';\nconst st = { transformStyle: 'preserve-3d', filter: 'blur(2px)' };\n`,
    );
    fs.writeFileSync(
      path.join(tmp, '文案', 'review', 'audio_qa_report.json'),
      JSON.stringify({ ok: false, shots: [{ id: 'S01', lufs: -12.0, true_peak_dbtp: -0.2 }] }),
    );
    fs.writeFileSync(path.join(tmp, '交付包', 'package.json'), JSON.stringify({ topicId: '' }));

    const qa = runPreDeliverQa(tmp);
    assert.equal(qa.profile, 'investigation');
    assert.equal(qa.ok, false);
    assert.ok(qa.blockers.some((b) => b.includes('JSON 语法错误')));
    assert.ok(qa.blockers.some((b) => b.includes('OB03_HOW_TO_CALCULATE_BILL')));
    assert.ok(qa.blockers.some((b) => b.includes('超过 22 字上限')));
    assert.ok(qa.blockers.some((b) => b.includes('before-after-slider-scrub')));
    assert.ok(qa.blockers.some((b) => b.includes('preserve-3d')));
    assert.ok(qa.blockers.some((b) => b.includes('交付包/package.json 校验失败')));
    assert.ok(qa.blockers.some((b) => b.includes('LUFS')));
    assert.ok(qa.blockers.some((b) => b.includes('dBTP')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('checkSpokenScriptStyle enforces scriptwriter-persona banned words, parens, and dots while allowing spoken anchors', () => {
  const cleanPersona = [
    '非常坦诚地讲，过去两年一提这个赛道，大家第一反应就是掉队了。',
    '说实话，在没扒完这份七十多页的报告之前，我也是这么认为的。',
    '给大家一点体感，相当于每个月多掏一顿火锅钱。客观事实，正视就行。',
  ].join('\n');
  assert.equal(checkSpokenScriptStyle(cleanPersona).ok, true);

  const badAiCopy = '在技术飞速发展的背景下，值得注意的是（这里省略三百字），不仅如此，它赋能了整个闭环，总而言之让我们拭目以待。。。';
  const res = checkSpokenScriptStyle(badAiCopy);
  assert.equal(res.ok, false);
  const hitIds = new Set(res.hits.map((h) => h.id));
  for (const id of [
    'SP01_ZONG_ER_YAN_ZHI',
    'SP03_ZHI_DE_ZHU_YI',
    'SP06_FU_NENG',
    'SP08_BI_HUAN',
    'SP09_IN_CONTEXT_OF',
    'SP10_BU_JIN_RU_CI',
    'SP11_SHI_MU_YI_DAI',
    'SP12_PAREN_ASIDE',
    'SP13_UNPRONOUNCEABLE_DOTS',
  ]) {
    assert.ok(hitIds.has(id), `expected hit ${id}`);
  }
});

test('3-tier sub-shot guardrails: shotRole duration bounds, adjacent evidence_doc >= 25s spacing, and parentShotId split count rules', () => {
  const validPlan = validateAssetCoverage(
    {
      durationTier: 'T2',
      segments: [
        { id: 'S01-A', parentShotId: 'S01', shotRole: 'evidence_video', durationSec: 2.2, visualType: 'real_footage', role: 'action_hook', sourceNote: '快切实拍1' },
        { id: 'S01-B', parentShotId: 'S01', shotRole: 'evidence_video', durationSec: 6.5, visualType: 'real_footage', sourceNote: '开场后续长实拍（S01-B 放开至 3.5-14s）' },
        { id: 'S02-A', parentShotId: 'S02', shotRole: 'bridge_data', durationSec: 6.5, visualType: 'stock_broll', sourceUrl: 'https://pixabay.com/videos/id-99/' },
        { id: 'S02-B', parentShotId: 'S02', shotRole: 'evidence_video', durationSec: 12.0, visualType: 'real_footage', sourceNote: '电芯拆解 12s 长证据实拍' },
        { id: 'S03-A', parentShotId: 'S03', shotRole: 'evidence_doc', durationSec: 8.5, visualType: 'evidence_doc' },
        { id: 'S03-B', parentShotId: 'S03', shotRole: 'mechanism_canvas', durationSec: 7.0, visualType: 'mechanism_canvas' },
        { id: 'S04', parentShotId: 'S04', shotRole: 'evidence_video', durationSec: 13.5, visualType: 'real_footage', sourceNote: '路测 13.5s 一镜到底不强拆' },
        { id: 'S05-A', parentShotId: 'S05', shotRole: 'bridge_data', durationSec: 6.5, visualType: 'stock_broll', sourceUrl: 'https://pixabay.com/videos/id-101/' },
        { id: 'S05-B', parentShotId: 'S05', shotRole: 'evidence_video', durationSec: 12.0, visualType: 'real_footage', sourceNote: '产线实拍' },
        { id: 'S05-C', parentShotId: 'S05', shotRole: 'evidence_doc', durationSec: 8.5, visualType: 'evidence_doc' },
      ],
    },
    { profile: 'investigation', durationTier: 'T2' },
  );
  assert.equal(validPlan.ok, true, `预期合法子分镜编排通过，实测阻塞: ${validPlan.blockers.join('; ')}`);
  assert.ok(validPlan.evidenceVideoRatio >= 0.55);
  assert.ok(validPlan.motionTemplateRatio <= 0.25);
  assert.ok(validPlan.mechanismCanvasRatio <= 0.1);

  // 严禁连续动效模板 + 严禁模板总占比 > 25% / mechanism_canvas > 10% / evidence_video < 55%
  const stackedTemplates = validateAssetCoverage(
    {
      durationTier: 'T2',
      segments: [
        { id: 'S01-A', parentShotId: 'S01', shotRole: 'evidence_video', durationSec: 2.2, visualType: 'real_footage', sourceNote: '开场' },
        { id: 'S01-B', parentShotId: 'S01', shotRole: 'bridge_data', durationSec: 8.0, visualType: 'stock_broll', sourceUrl: 'https://pixabay.com/videos/id-99/' },
        { id: 'S02-A', parentShotId: 'S02', shotRole: 'mechanism_canvas', durationSec: 10.0, visualType: 'mechanism_canvas' },
        { id: 'S02-B', parentShotId: 'S02', shotRole: 'evidence_video', durationSec: 6.0, visualType: 'real_footage', sourceNote: '实拍' },
      ],
    },
    { profile: 'investigation', durationTier: 'T2' },
  );
  assert.equal(stackedTemplates.ok, false);
  assert.ok(stackedTemplates.blockers.some((b) => b.includes('动效模板严禁连续出现') && b.includes('S01-B → S02-A')));
  assert.ok(stackedTemplates.blockers.some((b) => b.includes('动效模板（bridge_data + mechanism_canvas）总时长占比') && b.includes('超过 25% 硬上限')));
  assert.ok(stackedTemplates.blockers.some((b) => b.includes('纯画布动效（mechanism_canvas）总时长占比') && b.includes('超过 10% 硬上限')));
  assert.ok(stackedTemplates.blockers.some((b) => b.includes('纯净证据视频（evidence_video）总时长占比') && b.includes('低于 55% 硬下限')));

  const badSubShots = validateAssetCoverage(
    {
      durationTier: 'T2',
      segments: [
        { id: 'S01', parentShotId: 'S01', shotRole: 'evidence_video', durationSec: 3.0, visualType: 'real_footage', sourceNote: '开场超时' },
        { id: 'S02-A', parentShotId: 'S02', shotRole: 'evidence_video', durationSec: 2.0, visualType: 'real_footage', sourceNote: '过短闪切' },
        { id: 'S02-B', parentShotId: 'S02', shotRole: 'bridge_data', durationSec: 4.0, visualType: 'stock_broll', sourceUrl: 'https://pixabay.com/videos/id-1/' },
        { id: 'S03-A', parentShotId: 'S03', shotRole: 'evidence_doc', durationSec: 6.5, visualType: 'evidence_doc' },
        { id: 'S03-B', parentShotId: 'S03', shotRole: 'bridge_data', durationSec: 10.0, visualType: 'real_footage', isEvidence: true, sourceNote: '违规用新闻证据垫底' },
        { id: 'S04-A', parentShotId: 'S04', shotRole: 'evidence_doc', durationSec: 8.5, visualType: 'evidence_doc' },
        { id: 'S04-B', parentShotId: 'S04', shotRole: 'bridge_data', durationSec: 12.0, visualType: 'stock_broll', sourceUrl: 'https://pixabay.com/videos/id-2/' },
        { id: 'S04-C', parentShotId: 'S04', shotRole: 'mechanism_canvas', durationSec: 14.0, visualType: 'mechanism_canvas' },
      ],
    },
    { profile: 'investigation', durationTier: 'T2' },
  );
  assert.equal(badSubShots.ok, false);
  assert.ok(badSubShots.blockers.some((b) => b.includes('S01') && b.includes('超过护栏上限 2.5s')));
  assert.ok(badSubShots.blockers.some((b) => b.includes('S02-A') && b.includes('低于护栏下限 3s')));
  assert.ok(badSubShots.blockers.some((b) => b.includes('S02-B') && b.includes('低于护栏下限 5s')));
  assert.ok(badSubShots.blockers.some((b) => b.includes('母分镜 S02') && b.includes('< 9s')));
  assert.ok(badSubShots.blockers.some((b) => b.includes('S03-A') && b.includes('低于硬门槛 8s')));
  assert.ok(badSubShots.blockers.some((b) => b.includes('S03-B') && b.includes('新闻证据原片')));
  assert.ok(badSubShots.blockers.some((b) => b.includes('S03-A → S04-A') && b.includes('低于硬门槛 25s')));
  assert.ok(badSubShots.blockers.some((b) => b.includes('母分镜 S04') && b.includes('超过 28s 硬上限')));

  // D6=A 0.5s 气口缓冲带：3.2s evidence_video / 5.2s bridge_data / 5.8s mechanism_canvas 仅记 Warning 不阻断
  const buffered = validateAssetCoverage(
    {
      durationTier: 'T2',
      segments: [
        { id: 'S01', parentShotId: 'S01', shotRole: 'evidence_video', durationSec: 2.2, visualType: 'real_footage', sourceNote: '开场' },
        { id: 'S02-A', parentShotId: 'S02', shotRole: 'evidence_video', durationSec: 3.2, visualType: 'real_footage', sourceNote: '气口吸附' },
        { id: 'S02-B', parentShotId: 'S02', shotRole: 'bridge_data', durationSec: 5.2, visualType: 'stock_broll', sourceUrl: 'https://pixabay.com/videos/id-9/' },
        { id: 'S02-C', parentShotId: 'S02', shotRole: 'evidence_video', durationSec: 9.6, visualType: 'real_footage', sourceNote: '现场补镜' },
        { id: 'S03-A', parentShotId: 'S03', shotRole: 'evidence_video', durationSec: 12.0, visualType: 'real_footage', sourceNote: '实验室长镜' },
        { id: 'S03-B', parentShotId: 'S03', shotRole: 'mechanism_canvas', durationSec: 5.8, visualType: 'mechanism_canvas' },
        { id: 'S04-A', parentShotId: 'S04', shotRole: 'evidence_video', durationSec: 13.0, visualType: 'real_footage', sourceNote: '实测原片' },
        { id: 'S04-B', parentShotId: 'S04', shotRole: 'evidence_doc', durationSec: 9.0, visualType: 'evidence_doc' },
      ],
    },
    { profile: 'investigation', durationTier: 'T2' },
  );
  assert.equal(buffered.ok, true, `unexpected blockers: ${buffered.blockers.join(' | ')}`);
  assert.ok(buffered.warnings.some((w) => w.includes('S02-A') && w.includes('缓冲带')));
  assert.ok(buffered.warnings.some((w) => w.includes('S02-B') && w.includes('缓冲带')));
  assert.ok(buffered.warnings.some((w) => w.includes('S03-B') && w.includes('缓冲带')));
});

test('pre-deliver-qa static AST gates: blocks data cards in evidence_video, blocks >780px SourceCredit, and blocks asset drift', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'emv3-subshot-gates-'));
  try {
    fs.mkdirSync(path.join(tmp, '文案'), { recursive: true });
    fs.mkdirSync(path.join(tmp, '素材'), { recursive: true });
    fs.mkdirSync(path.join(tmp, '工程', 'src'), { recursive: true });
    fs.mkdirSync(path.join(tmp, '工程', 'public', 'media'), { recursive: true });
    fs.writeFileSync(path.join(tmp, '工程', 'public', 'media', 'roadtest.mp4'), 'video');
    fs.writeFileSync(path.join(tmp, '工程', 'public', 'media', 'orphan.mp4'), 'video');
    fs.writeFileSync(path.join(tmp, '工程', 'src', '._junk.tsx'), 'appledouble');

    fs.writeFileSync(path.join(tmp, '选题.json'), JSON.stringify({ durationTier: 'T2', profile: 'investigation' }));
    fs.writeFileSync(
      path.join(tmp, '素材', 'asset-coverage.json'),
      JSON.stringify({
        profile: 'investigation',
        durationTier: 'T2',
        segments: [
          {
            id: 'S01-A',
            parentShotId: 'S01',
            shotRole: 'evidence_video',
            durationSec: 2.2,
            visualType: 'real_footage',
            publicPath: 'media/roadtest.mp4',
            sourceNote: '官方路测实录',
          },
          {
            id: 'S01-B',
            parentShotId: 'S01',
            shotRole: 'bridge_data',
            durationSec: 8.0,
            visualType: 'stock_broll',
            publicPath: 'media/declared_but_unused.mp4',
            sourceUrl: 'https://pixabay.com/videos/id-77/',
          },
        ],
      }),
    );

    fs.writeFileSync(
      path.join(tmp, '工程', 'src', 'Shot01A.tsx'),
      `import React from 'react';
import { PureEvidenceVideo } from './lib/PureEvidenceVideo';
import { DigitRoll } from './lib/DigitRoll';
import { TornPaperCard } from './lib/TornPaperCard';
export const Shot01A = () => (
  <>
    <PureEvidenceVideo src="media/roadtest.mp4" source="路测" />
    <TornPaperCard><DigitRoll value={821} /></TornPaperCard>
  </>
);
`,
    );

    fs.writeFileSync(
      path.join(tmp, '工程', 'src', 'Shot01B.tsx'),
      `import React from 'react';
import { staticFile } from 'remotion';
import { TallyNumberShot } from './lib/archetypes/TallyNumberShot';
import { SourceCredit } from './lib/SourceCredit';
export const Shot01B = () => (
  <div>
    <TallyNumberShot shotId="S01-B" duration={240} value={99} caption="漏挂循环背景视频衬底测试" />
    <video src={staticFile('media/orphan.mp4')} />
    <video src={staticFile('media/ghost.mp4')} />
    <SourceCredit
      tag="官方长文通报"
      source="这是一段极长极长故意堆砌了大量机构全称与副标题导致即使缩到十七号字也必定超过七百八十像素上限的违规来源标注文本"
      date="2026-12-09"
    />
  </div>
);
`,
    );

    const qa = runPreDeliverQa(tmp);
    assert.equal(qa.ok, false);
    assert.ok(qa.blockers.some((b) => b.includes('evidence_video') && b.includes('DigitRoll')));
    assert.ok(qa.blockers.some((b) => b.includes('bridge_data') && b.includes('looping_video')));
    assert.ok(qa.blockers.some((b) => b.includes('<SourceCredit> 静态估算总宽') && b.includes('超出 780px')));
    assert.ok(qa.blockers.some((b) => b.includes('不存在：media/ghost.mp4')));
    assert.ok(qa.blockers.some((b) => b.includes('未在 素材/asset-coverage.json 登记的视频素材 "media/orphan.mp4"')));
    assert.ok(qa.blockers.some((b) => b.includes('declared_but_unused.mp4')));
    assert.equal(fs.existsSync(path.join(tmp, '工程', 'src', '._junk.tsx')), false, 'pre-deliver-qa 收尾应自动清除 ._*');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('T1-T4 tier sub-shot policies: T1 blocks 3-sub split and >1 evidence_doc; T4 warns missing chapterId', () => {
  const t1Bad = validateAssetCoverage(
    {
      durationTier: 'T1',
      segments: [
        { id: 'S01-A', parentShotId: 'S01', shotRole: 'evidence_video', durationSec: 2.2, visualType: 'real_footage', sourceNote: 'hook' },
        { id: 'S02-A', parentShotId: 'S02', shotRole: 'evidence_video', durationSec: 4.5, visualType: 'real_footage', sourceNote: 'ev' },
        { id: 'S02-B', parentShotId: 'S02', shotRole: 'bridge_data', durationSec: 7.0, visualType: 'stock_broll', sourceUrl: 'https://pixabay.com/1' },
        { id: 'S02-C', parentShotId: 'S02', shotRole: 'evidence_doc', durationSec: 8.5, visualType: 'evidence_doc' },
        { id: 'S03-A', parentShotId: 'S03', shotRole: 'bridge_data', durationSec: 12.0, visualType: 'stock_broll', sourceUrl: 'https://pixabay.com/2' },
        { id: 'S03-B', parentShotId: 'S03', shotRole: 'bridge_data', durationSec: 14.0, visualType: 'stock_broll', sourceUrl: 'https://pixabay.com/3' },
        { id: 'S04', parentShotId: 'S04', shotRole: 'evidence_doc', durationSec: 8.5, visualType: 'evidence_doc' },
      ],
    },
    { profile: 'investigation', durationTier: 'T1' },
  );
  assert.equal(t1Bad.ok, false);
  assert.ok(t1Bad.blockers.some((b) => /T1 极速爆款档严禁三拍全套/.test(b)));
  assert.ok(t1Bad.blockers.some((b) => /T1 档位全片最多允许 1 次 evidence_doc/.test(b)));

  const t4NoChapters = validateAssetCoverage(
    {
      durationTier: 'T4',
      segments: [
        { id: 'S01-A', parentShotId: 'S01', shotRole: 'evidence_video', durationSec: 2.2, visualType: 'real_footage', sourceNote: 'hook' },
        { id: 'S01-B', parentShotId: 'S01', shotRole: 'bridge_data', durationSec: 8.0, visualType: 'stock_broll', sourceUrl: 'https://pixabay.com/4' },
      ],
    },
    { profile: 'investigation', durationTier: 'T4' },
  );
  assert.ok(t4NoChapters.warnings.some((w) => /T4 纪录片长片建议采用四级嵌套/.test(w)));
});

test('checkScriptListenability blocks telegraph punctuation, bare opening dates, pct bombs and passes natural spoken copy', () => {
  const bad = checkScriptListenability({
    segments: [
      {
        shot_id: 'S01',
        display_text:
          '2026 年 12 月 19 日。大疆又要全线涨价。这离它上一次涨价。Pocket 4P 涨到 4,099 元。才过去不到三周。同时谷歌提前端出。安卓 18 首个测试版。电子产品为什么集体。一边涨价一边死抠内存？',
      },
      {
        shot_id: 'S03',
        display_text:
          '通用型内存环比暴涨 93% 到 98%。第二季度接着涨 58% 到 63%。闪存每季都在 55% 到 60% 之间。累计涨幅已经超过 300%。',
      },
      {
        shot_id: 'S07',
        display_text:
          '真正的隐形暗账是。很多机器卖得更贵了。总裁卢伟冰甚至把今年叫做。数十年未有之大变局。非常坦诚地讲。讲道理。大家不用觉得有多深奥。给大家一点体感。',
      },
      {
        shot_id: 'S14',
        display_text: '2026 年 Research Square 指出产能周期长。2024 年国际生产研究杂志指出存在牛鞭效应。看懂 BOM 账单很重要。',
      },
    ],
  });
  assert.equal(bad.ok, false);
  const bText = bad.blockers.join('\n');
  for (const id of [
    'LS02_MIDCLAUSE_PERIOD',
    'LS03_PCT_PER_SEGMENT',
    'LS04_PERSONA_TEMPLATE',
    'LS05_CITATION_PREAMBLE',
    'LS07_BARE_DATE_OPENING',
  ]) {
    assert.ok(bText.includes(id), `expected blocker ${id}, got: ${bText}`);
  }
  assert.ok(bad.warnings.some((w) => w.includes('LS01_COMMA_RATIO')));
  assert.ok(bad.warnings.some((w) => w.includes('LS06_SPOKEN_ACRONYM')));

  const good = checkScriptListenability({
    segments: [
      {
        shot_id: 'S01',
        display_text:
          '就在下周，12 月 19 号，大疆又要全线涨价了。离它上回把 Pocket 4P 涨到 4,099 元，才刚过去不到三周。更反常的是谷歌，居然破例提前端出了安卓 18 测试版，专门抢救 4GB 和 6GB 的小内存手机。年底的消费电子到底怎么了，为什么一边集体涨价，一边死抠内存？',
      },
      {
        shot_id: 'S08',
        display_text:
          '你看小米三季报那几行数字，特别扎眼。为了保利润，小米主动砍掉大批低端机，把手机均价一举拉高四百多块，冲上 1,486 元的历史新高。听起来像高端化大胜仗对吧？结果一看毛利率，反倒从 11.1% 跌到了 9.2%！为什么？因为每卖一台手机，硬件成本就从 944 块暴涨到了 1,348 块。辛辛苦苦涨上来的四百块钱，一分没留住，全给上游芯片厂交了过路费。',
      },
    ],
  });
  assert.equal(good.ok, true, `unexpected blockers: ${good.blockers.join('; ')}`);
  assert.ok(good.metrics.commaRatio >= 0.55);
});
