import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { renderCueMapTs } from '../../cue-sync/build-cues.mjs';
import { purgeJunkFiles } from '../../shared/fs-clean.mjs';
import {
  ADAPTER_SSOT_PATH,
  cleanupProjectWebpackCacheOnly,
  pickSmartKeyframeOffset,
  REPO_ROOT,
  runZeroDepTypecheck,
  scanEpisodeCueTokens,
  verifyEpisode,
} from '../verify-episode.mjs';

test('1. runZeroDepTypecheck 零 node_modules 严格编译内置盘 assets/lib 全部 TSX 组件通过', () => {
  const res = runZeroDepTypecheck(path.join(REPO_ROOT, 'assets', 'lib'));
  assert.equal(res.ok, true, `assets/lib 类型检查失败:\n${res.errors.join('\n')}`);
});

test('2. verifyEpisode 在无 node_modules 的独立临时单集工程上完成 1:N 子分镜编译、PureEvidenceVideo children 禁令验证、词元扫描与 ._* 清理', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'emv3-verify-ep-'));
  try {
    const srcDir = path.join(tmp, '工程', 'src');
    const libDir = path.join(srcDir, 'lib');
    fs.mkdirSync(path.join(libDir, 'helpers'), { recursive: true });
    fs.mkdirSync(path.join(tmp, '文案'), { recursive: true });

    // 拷贝底座组件（不含 three 组件，与 AGENTS.md 规范一致）
    for (const file of [
      'HyperFramesLayoutProbe.tsx',
      'ShotFrame.tsx',
      'ChannelBadge.tsx',
      'SourceCredit.tsx',
      'VerticalEmbed.tsx',
      'PureEvidenceVideo.tsx',
      'LoopingBgVideo.tsx',
      'PageCam.tsx',
      'EvidenceShot.tsx',
      'NarrationCaption.tsx',
    ]) {
      fs.copyFileSync(path.join(REPO_ROOT, 'assets', 'lib', file), path.join(libDir, file));
    }
    for (const helper of ['resolveAssetSrc.ts', 'subshotMetrics.ts', 'mediaPremount.ts']) {
      fs.copyFileSync(path.join(REPO_ROOT, 'assets', 'lib', 'helpers', helper), path.join(libDir, 'helpers', helper));
    }

    fs.copyFileSync(ADAPTER_SSOT_PATH, path.join(srcDir, 'narration.workbench.ts'));
    fs.writeFileSync(
      path.join(srcDir, 'cueMap.ts'),
      renderCueMapTs({
        fps: 30,
        shotsMap: {
          S01: [
            { w: '实拍', f: 6, e: 16 },
            { w: '821Wh', f: 165, e: 190 },
          ],
        },
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(srcDir, 'narration.generated.json'),
      JSON.stringify({
        fps: 30,
        total: 360,
        shots: [{ id: 'S01', from: 0, duration: 360 }],
        voiceover: [{ from: 0, duration: 350, src: 'narration/S01.wav', volume: 1, label: 'S01', voiceLevels: [] }],
        captions: [{ id: 'c1', from: 0, duration: 120, text: '测试字幕' }],
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(srcDir, 'Shot01.tsx'),
      `import React from 'react';
import { splitShotByCues, scopedCue } from './cueMap';
import { PureEvidenceVideo } from './lib/PureEvidenceVideo';
import { LoopingBgVideo } from './lib/LoopingBgVideo';

export const [S01A, S01B] = splitShotByCues('S01', 0, 360, [
  { id: 'A' },
  { id: 'B', atQuery: '821Wh' },
]);
const cueB = scopedCue('S01', S01B.localOffset, S01B.duration);

export const Shot01A: React.FC = () => (
  <PureEvidenceVideo src="media/raw.mp4" source="路测实录" date="2026-12" duration={S01A.duration} />
);
export const Shot01B: React.FC = () => (
  <LoopingBgVideo src="broll/arm.mp4" clipDurationInFrames={150} startFrom={18} durationInFrames={S01B.duration}>
    <div style={{ color: '#fff' }}>{cueB('821Wh')}</div>
  </LoopingBgVideo>
);
`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(srcDir, 'workbench.ts'),
      `import plan from './narration.generated.json';
import { withNarration } from './narration.workbench';
import { S01A, S01B, Shot01A, Shot01B } from './Shot01';
import { NarrationCaption } from './lib/NarrationCaption';

export const WORKBENCH = withNarration(
  {
    fps: 30,
    total: 360,
    shots: [
      { ...S01A, component: Shot01A },
      { ...S01B, component: Shot01B },
    ],
  },
  plan,
  NarrationCaption,
);
`,
      'utf8',
    );

    // 放入模拟 AppleDouble 残留文件，验证自动清理
    const appleDouble = path.join(srcDir, '._Shot01A.tsx');
    fs.writeFileSync(appleDouble, 'junk');

    const res = await verifyEpisode(tmp, { noStills: true });
    assert.equal(res.ok, true, `预期通过但失败: ${res.blockers.join('; ')}`);
    assert.equal(res.checks.cueScan.checkedQueries, 2);
    assert.equal(res.checks.cueScan.missedQueries.length, 0);
    assert.equal(fs.existsSync(appleDouble), false, '._* 元数据残留应被自动清除');
    const persistedReport = path.join(tmp, '文案', 'review', 'verify-episode.json');
    assert.equal(fs.existsSync(persistedReport), true, 'verifyEpisode 应自动落盘 文案/review/verify-episode.json');
    assert.equal(JSON.parse(fs.readFileSync(persistedReport, 'utf8')).ok, true);

    // 验证 PureEvidenceVideo 编译期物理封锁 children：只要包裹子元素即 TS 编译报错阻断
    fs.writeFileSync(
      path.join(srcDir, 'IllegalOverlay.tsx'),
      `import React from 'react';
import { PureEvidenceVideo } from './lib/PureEvidenceVideo';
export const Illegal: React.FC = () => (
  <PureEvidenceVideo src="a.mp4" source="x">
    <div>违规叠加数据卡</div>
  </PureEvidenceVideo>
);
`,
      'utf8',
    );
    const badRes = await verifyEpisode(tmp, { noStills: true });
    assert.equal(badRes.ok, false, 'PureEvidenceVideo 传入 children 必须在编译期被 tsc 阻断');
    assert.ok(badRes.blockers.some((b) => /never|children|TS2322/i.test(b)));

    // 移除非法文件后，注入未命中词元，验证 cue() MISS 必须直接阻断（blockers）而非仅 warning
    fs.rmSync(path.join(srcDir, 'IllegalOverlay.tsx'), { force: true });
    fs.writeFileSync(
      path.join(srcDir, 'ShotMiss.tsx'),
      `import React from 'react';
import { cue } from './cueMap';
export const ShotMiss: React.FC = () => <div>{cue('S01', '不存在的词元')}</div>;
`,
      'utf8',
    );
    const missRes = await verifyEpisode(tmp, { noStills: true });
    assert.equal(missRes.ok, false, 'cue() 词元未命中必须作为 blocker 阻断');
    assert.equal(missRes.checks.cueScan.missedQueries.length, 1);
    assert.ok(missRes.blockers.some((b) => b.includes('不存在的词元') && b.includes('MISS')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('3. pickSmartKeyframeOffset 对 3D 翻转镜头统一采 0.7 * dur 避开 0.5 * dur 90° 侧立死点', () => {
  assert.equal(pickSmartKeyframeOffset(300, 'transform: `rotateY(${deg}deg)`'), 210);
  assert.equal(pickSmartKeyframeOffset(300, '<div>plain 2d card</div>'), 186);
});

test('4. purgeJunkFiles 递归清除 ._* 与 .DS_Store 且不误删正常源码', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'emv3-clean-'));
  try {
    fs.mkdirSync(path.join(tmp, 'sub'), { recursive: true });
    fs.writeFileSync(path.join(tmp, '.DS_Store'), 'x');
    fs.writeFileSync(path.join(tmp, 'sub', '._clip.mp4'), 'x');
    fs.writeFileSync(path.join(tmp, 'sub', 'clip.mp4'), 'real');
    const out = purgeJunkFiles(tmp);
    assert.equal(out.removedCount, 2);
    assert.equal(fs.existsSync(path.join(tmp, 'sub', 'clip.mp4')), true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('5. scanEpisodeCueTokens 按词法块隔离同名 scopedCue 局部变量，避免跨母分镜误报 MISS', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'emv3-scoped-cue-'));
  try {
    fs.writeFileSync(
      path.join(tmp, 'cueMap.ts'),
      renderCueMapTs({
        fps: 30,
        shotsMap: {
          S01: [{ w: '开场实拍', f: 6, e: 24 }],
          S02: [{ w: '核心结论', f: 12, e: 36 }],
        },
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmp, 'MultiShots.tsx'),
      `import { scopedCue } from './cueMap';
export const ShotA = () => {
  const c = scopedCue('S01', 0, 120);
  return <div>{c('开场实拍')}</div>;
};
export const ShotB = () => {
  const c = scopedCue('S02', 0, 120);
  return <div>{c('核心结论')}</div>;
};
`,
      'utf8',
    );
    const res = scanEpisodeCueTokens(tmp);
    assert.equal(res.checkedQueries, 2);
    assert.equal(res.missedQueries.length, 0);
    assert.equal(res.blockers.length, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('6. scanEpisodeCueTokens 完整支持候选数组、cueRange 尾词与 splitShotByCues atQuery', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'emv3-cue-arr-'));
  try {
    fs.writeFileSync(
      path.join(tmp, 'cueMap.ts'),
      renderCueMapTs({
        fps: 30,
        shotsMap: {
          S02: [
            { w: '这块', f: 6, e: 14 },
            { w: '锂离子', f: 15, e: 30 },
            { w: '电池', f: 31, e: 45 },
            { w: '能量密度', f: 46, e: 66 },
          ],
        },
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmp, 'Shot02.tsx'),
      `import { cue, cueRange, scopedCue, splitShotByCues } from './cueMap';
const subs = splitShotByCues('S02', 0, 120, [
  { id: 'S02-A', atQuery: ['七百五十六', '锂离子'] },
  { id: 'S02-B', atQuery: '能量密度' },
]);
export const Shot02 = () => {
  const a = cue('S02', ['七百五十六', '锂离子']); // 至少 1 个命中 → 通过
  const rOk = cueRange('S02', '锂离子', '能量密度'); // 顺向命中 → 通过
  const c = scopedCue('S02', 0, 120);
  const cArr = c(['缺席A', '缺席B']); // 全落空 → blocker
  const rBad = cueRange('S02', '能量密度', '锂离子'); // 尾词在 start 之前 → blocker
  return <div>{a + rOk.from + cArr + rBad.to + subs.length}</div>;
};
`,
      'utf8',
    );
    const res = scanEpisodeCueTokens(tmp);
    assert.equal(res.checkedQueries, 7);
    assert.equal(res.missedQueries.length, 2);
    assert.equal(res.blockers.length, 2);
    assert.ok(res.blockers.some((b) => b.includes('缺席A')));
    assert.ok(res.blockers.some((b) => b.includes("cueRange('S02', ..., '锂离子')")));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('7. scanEpisodeCueTokens 阻断 { nth: 2 } 落空与 splitShotByCues 逆序 atQuery', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'emv3-cue-nth-order-'));
  try {
    fs.writeFileSync(
      path.join(tmp, 'cueMap.ts'),
      renderCueMapTs({
        fps: 30,
        shotsMap: {
          S03: [
            { w: '第一项', f: 6, e: 18 },
            { w: '成本', f: 20, e: 32 },
            { w: '第二项', f: 35, e: 50 },
          ],
        },
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmp, 'Shot03.tsx'),
      `import { cue, splitShotByCues } from './cueMap';
// 子镜 2 的 atQuery「第一项」出现在子镜 1 的「第二项」之前，顺序游标必须拦截
const subs = splitShotByCues('S03', 0, 180, [
  { id: 'S03-A' },
  { id: 'S03-B', atQuery: '第二项' },
  { id: 'S03-C', atQuery: '第一项' },
]);
export const Shot03 = () => {
  const ok1 = cue('S03', '成本', { nth: 1 });
  const bad2 = cue('S03', '成本', { nth: 2 }); // 仅出现 1 次，nth: 2 必须阻断
  return <div>{ok1 + bad2 + subs.length}</div>;
};
`,
      'utf8',
    );
    const res = scanEpisodeCueTokens(tmp);
    assert.equal(res.checkedQueries, 4);
    assert.equal(res.missedQueries.length, 2);
    assert.ok(res.blockers.some((b) => b.includes('nth: 2')));
    assert.ok(res.blockers.some((b) => b.includes('[2].atQuery')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('8. scanEpisodeCueTokens 阻断 scopedCue 跨子镜静默夹紧、尾卡不足 1s 与收尾不足 4s，且放行显式 Math.min 夹紧', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'emv3-cue-subshot-window-'));
  try {
    const srcDir = path.join(tmp, '工程', 'src');
    fs.mkdirSync(path.join(srcDir, 'shots'), { recursive: true });
    fs.mkdirSync(path.join(tmp, '素材'), { recursive: true });

    fs.writeFileSync(
      path.join(srcDir, 'cueMap.ts'),
      renderCueMapTs({
        fps: 30,
        shotsMap: {
          S04: [
            { w: '中试线', f: 40, e: 55 },
            { w: '窗口卡在', f: 180, e: 195 },
            { w: '2030', f: 350, e: 370 },
          ],
          S28: [
            { w: '检测单', f: 60, e: 80 },
            { w: '难而对', f: 210, e: 230 },
          ],
        },
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(srcDir, 'narration.generated.json'),
      JSON.stringify({
        fps: 30,
        total: 660,
        shots: [
          { id: 'S04', from: 0, duration: 400 },
          { id: 'S28', from: 400, duration: 260 },
        ],
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmp, '素材', 'asset-coverage.json'),
      JSON.stringify({
        segments: [
          { id: 'S04-B', parentShotId: 'S04', fromFrame: 20, durationInFrames: 260, shotRole: 'mechanism_canvas' },
          { id: 'S28-C', parentShotId: 'S28', fromFrame: 400, durationInFrames: 260, shotRole: 'bridge_data' },
        ],
      }),
      'utf8',
    );

    // 1) S04-B 跨镜引用 2030（命中帧 347 >= 20+260）+ S28-C 收尾难而对仅余 53f (<4.0s)
    fs.writeFileSync(
      path.join(srcDir, 'shots', 'Shot04B.tsx'),
      `import { scopedCue } from '../cueMap';
const sub = SUBSHOT_MAP['S04-B'];
export const Shot04B = () => {
  const c = scopedCue('S04', sub.localOffset, sub.duration);
  const tOk = c('中试线');
  const tOverflow = c('2030');
  return tOk + tOverflow;
};
`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(srcDir, 'shots', 'Shot28C.tsx'),
      `import { scopedCue } from '../cueMap';
const sub = SUBSHOT_MAP['S28-C'];
export const Shot28C = () => {
  const c = scopedCue('S28', sub.localOffset, sub.duration);
  const tSignoff = c('难而对');
  return tSignoff;
};
`,
      'utf8',
    );
    const bad = scanEpisodeCueTokens(srcDir);
    assert.equal(bad.missedQueries.length, 0);
    assert.equal(bad.outOfWindowQueries.length, 2);
    assert.ok(bad.outOfWindowQueries.some((x) => x.subShotId === 'S04-B' && x.reason === 'cross_subshot_overflow'));
    assert.ok(bad.outOfWindowQueries.some((x) => x.subShotId === 'S28-C' && x.reason === 'closing_under_4s'));
    assert.equal(bad.blockers.length, 2);

    // 2) 修正为显式 Math.min(..., dur - N) 后全部放行
    fs.writeFileSync(
      path.join(srcDir, 'shots', 'Shot04B.tsx'),
      `import { scopedCue } from '../cueMap';
const sub = SUBSHOT_MAP['S04-B'];
export const Shot04B = () => {
  const c = scopedCue('S04', sub.localOffset, sub.duration);
  const tOk = c('中试线');
  const tSafe = Math.min(c('窗口卡在'), sub.duration - 110);
  return tOk + tSafe;
};
`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(srcDir, 'shots', 'Shot28C.tsx'),
      `import { scopedCue } from '../cueMap';
const sub = SUBSHOT_MAP['S28-C'];
export const Shot28C = () => {
  const c = scopedCue('S28', sub.localOffset, sub.duration);
  const tSignoff = Math.min(c('检测单'), sub.duration - 135);
  return tSignoff;
};
`,
      'utf8',
    );
    const good = scanEpisodeCueTokens(srcDir);
    assert.equal(good.blockers.length, 0);
    assert.equal(good.outOfWindowQueries.length, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('9. cleanupProjectWebpackCacheOnly 仅清理纯 .cache 残留，绝不误删真实 node_modules 依赖', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'emv3-nm-clean-'));
  try {
    const cacheOnlyDir = path.join(tmp, 'ep1');
    fs.mkdirSync(path.join(cacheOnlyDir, 'node_modules', '.cache', 'webpack'), { recursive: true });
    assert.equal(cleanupProjectWebpackCacheOnly(cacheOnlyDir), true);
    assert.equal(fs.existsSync(path.join(cacheOnlyDir, 'node_modules')), false);

    const realDepsDir = path.join(tmp, 'ep2');
    fs.mkdirSync(path.join(realDepsDir, 'node_modules', '.cache'), { recursive: true });
    fs.mkdirSync(path.join(realDepsDir, 'node_modules', 'react'), { recursive: true });
    assert.equal(cleanupProjectWebpackCacheOnly(realDepsDir), false);
    assert.equal(fs.existsSync(path.join(realDepsDir, 'node_modules', 'react')), true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
