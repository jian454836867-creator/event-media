import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { renderCueMapTs } from '../../cue-sync/build-cues.mjs';
import { purgeJunkFiles } from '../../shared/fs-clean.mjs';
import {
  ADAPTER_SSOT_PATH,
  pickSmartKeyframeOffset,
  REPO_ROOT,
  runZeroDepTypecheck,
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
    for (const helper of ['resolveAssetSrc.ts', 'subshotMetrics.ts']) {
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
    assert.equal(res.checks.cueScan.checkedQueries, 1);
    assert.equal(res.checks.cueScan.missedQueries.length, 0);
    assert.equal(fs.existsSync(appleDouble), false, '._* 元数据残留应被自动清除');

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
