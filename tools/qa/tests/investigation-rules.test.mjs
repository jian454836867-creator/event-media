import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  checkOpeningBlacklist,
  resolveProjectProfile,
  validateAssetCoverage,
  validateInvestigationSfx,
  validateReadingBudgets,
} from '../../shared/investigation-rules.mjs';
import { runPreDeliverQa } from '../pre-deliver-qa.mjs';

test('resolveProjectProfile switches cleanly between promo and investigation', () => {
  assert.equal(resolveProjectProfile({ durationTier: 'T1' }), 'promo');
  assert.equal(resolveProjectProfile({ durationTier: 'T3' }), 'investigation');
  assert.equal(resolveProjectProfile({ durationTier: 'T4' }), 'investigation');
  assert.equal(resolveProjectProfile({ durationTier: 'T2', hasTopicBrief: true }), 'investigation');
  assert.equal(resolveProjectProfile({ profile: 'promo', durationTier: 'T4' }), 'promo');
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
        { id: 'S02', durationSec: 60, visualType: 'real_footage', assetPath: '素材/a.mp4', sourceUrl: 'https://example.com/news-a' }, // duplicate clip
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

  // 严禁模板连续 3 个挨着用 + 开场必须真实视频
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

  // 无真实查证检索留痕且未登记来源 → 阻塞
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

  // 2 个模板中间穿插留痕的 ai_video / stock_broll（且已附真实查证检索留痕）→ 通过
  const interleaved = validateAssetCoverage(
    {
      durationTier: 'T2',
      realVideoSearchLog: [{ query: 'AI 职场加班 真实采访', result: '未找到无水印可商用原片，降级为 AI 生成 + 免费素材库' }],
      segments: [
        { id: 'S01', durationSec: 8, visualType: 'ai_video', role: 'action_hook', prompt: 'cinematic late night office', fallbackReason: '无合适无水印新闻原片' },
        { id: 'S02', durationSec: 8, visualType: 'mg' },
        { id: 'S03', durationSec: 8, visualType: 'evidence_doc' },
        { id: 'S04', durationSec: 5, visualType: 'stock_broll', role: 'bridge', sourceUrl: 'https://pixabay.com/videos/id-1046/' },
        { id: 'S05', durationSec: 8, visualType: 'template' },
      ],
    },
    { profile: 'investigation', durationTier: 'T2' },
  );
  assert.equal(interleaved.ok, true);
});

test('validateReadingBudgets enforces pure reading thresholds and 13-23f entrance window', () => {
  const res = validateReadingBudgets(
    [
      { id: 'C1', kind: 'short_callout', pureReadSec: 2.0, entranceFrames: 18 },
      { id: 'C2', kind: 'short_sentence', readyFrame: 18, exitFrame: 120 }, // 3.4s < 4.0s
      { id: 'E1', kind: 'evidence_doc', startFrame: 0, readyFrame: 60, exitFrame: 210, entranceFrames: 30 }, // total 7s < 8s, pure 5s, entrance 30f > 23f
      { id: 'F1', kind: 'final_equation', pureReadSec: 3.2, entranceFrames: 16 },
    ],
    { fps: 30, profile: 'investigation' },
  );
  assert.equal(res.ok, false);
  assert.equal(res.blockers.length, 3);
  assert.equal(res.warnings.length, 1);
});

test('validateInvestigationSfx blocks noisy SFX in investigation mode while keeping promo mode untouched', () => {
  const assets = [
    { id: '1', file: 'soft-impact.mp3', license: 'CC0' },
    { id: '2', file: 'page-turn.wav', license: 'CC0' },
    { id: '3', file: 'subtle-data-cue.wav', license: 'CC0', allowInInvestigation: true },
  ];
  const inv = validateInvestigationSfx(assets, { profile: 'investigation' });
  assert.equal(inv.ok, false);
  assert.equal(inv.blockers.length, 2);

  const promo = validateInvestigationSfx(assets, { profile: 'promo' });
  assert.equal(promo.ok, true);
  assert.equal(promo.blockers.length, 0);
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
    assert.ok(qa.blockers.some((b) => b.includes('漏配 bgm 轨')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
