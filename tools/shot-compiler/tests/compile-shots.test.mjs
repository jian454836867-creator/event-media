import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { compileShotsPlan, validateShotsPlan } from '../compile-shots.mjs';

test('validateShotsPlan blocks 8:2 editorial ratio violation, consecutive motion templates, missing bridge_data videoSrc, and invalid archetype props', () => {
  const badPlan = {
    shots: [
      { id: 'S01-A', parentId: 'S01', kind: 'custom', componentFile: 'Shot01A.tsx' },
      { id: 'S01-B', parentId: 'S01', kind: 'custom', componentFile: 'Shot01B.tsx' },
      {
        id: 'S02-A',
        parentId: 'S02',
        kind: 'archetype',
        role: 'bridge_data',
        component: 'QuoteCiteShot',
        props: { header: { title: '短标题' }, quote: '超长'.repeat(30), speaker: '作者' },
      },
    ],
  };
  const res = validateShotsPlan(badPlan);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => /8:2/.test(e)));
  assert.ok(res.errors.some((e) => /严禁连续出现/.test(e)));
  assert.ok(res.errors.some((e) => /role="bridge_data" 必须提供过桥底片 videoSrc/.test(e)));
  assert.ok(res.errors.some((e) => /QuoteCiteShot/.test(e)));
});

test('compileShotsPlan compiles pure_evidence + evidence_doc + archetype into TSX + shotRegistry + StageReceipt', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shot-compiler-'));
  try {
    fs.mkdirSync(path.join(tmp, '文案'), { recursive: true });
    fs.mkdirSync(path.join(tmp, '素材', 'evidence'), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, '素材', 'evidence', 'manifest.json'),
      JSON.stringify({
        items: [
          {
            fact_id: 'F01',
            publicFile: 'evidence/F01.png',
            pageW: 1440,
            pageH: 1500,
            publisher: 'Nature Energy',
            focusBox: { cx: 700, cy: 400, w: 500, h: 120 },
            anchorBoxes: [{ x: 450, y: 360, w: 480, h: 40 }],
          },
        ],
      }),
    );

    const plan = {
      shots: [
        { id: 'S01-A', parentId: 'S01', kind: 'pure_evidence', src: 'raw/s01.mp4', source: '实拍', date: '2026' },
        { id: 'S02-A', parentId: 'S02', kind: 'evidence_doc', factId: 'F01' },
        {
          id: 'S03-A',
          parentId: 'S03',
          kind: 'archetype',
          role: 'bridge_data',
          videoSrc: 'broll/lab-bg.mp4',
          component: 'TallyNumberShot',
          props: {
            header: { eyebrow: '实测数据', title: '能量密度跃升' },
            value: 450,
            unit: 'Wh/kg',
            caption: '实验室固态原型实测密度',
          },
        },
        {
          id: 'S04-A',
          parentId: 'S04',
          kind: 'cinematic_hook',
          clips: [{ src: "staticFile('raw/hook1.mp4')", startFrom: 0, duration: 45 }],
        },
      ],
    };
    fs.writeFileSync(path.join(tmp, '文案', 'shots-plan.json'), JSON.stringify(plan, null, 2));

    const res = compileShotsPlan(tmp);
    assert.equal(res.ok, true, `unexpected errors: ${res.errors.join('; ')}`);
    assert.equal(res.generatedFiles.length, 5); // 4 Shot*.tsx + shotRegistry.ts

    // Verify bridge_data auto-injected looping_video background
    const bridgeCode = fs.readFileSync(path.join(tmp, '工程', 'src', 'shots', 'ShotS03A.tsx'), 'utf8');
    assert.ok(bridgeCode.includes('"looping_video"'));
    assert.ok(bridgeCode.includes('"broll/lab-bg.mp4"'));

    // Verify CinematicHook stripped staticFile() wrapper so preview proxy works
    const hookCode = fs.readFileSync(path.join(tmp, '工程', 'src', 'shots', 'ShotS04A.tsx'), 'utf8');
    assert.ok(hookCode.includes('"raw/hook1.mp4"'));
    assert.ok(!hookCode.includes('staticFile('));

    // Verify shotRegistry exports SHOT_SCHEMAS with buildArchetypeSchema
    const regCode = fs.readFileSync(path.join(tmp, '工程', 'src', 'shotRegistry.ts'), 'utf8');
    assert.ok(regCode.includes('SHOT_SCHEMAS'));
    assert.ok(regCode.includes('buildArchetypeSchema("TallyNumberShot"'));

    // Verify StageReceipt written
    const receipts = JSON.parse(fs.readFileSync(path.join(tmp, '文案', 'provenance', 'receipts.json'), 'utf8'));
    assert.equal(receipts.stages.shots_compile.ok, true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('compileShotsPlan enforces topic-brief.json visualMotifs fidelity and blocks lazy text-list degradation', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shot-motif-fidelity-'));
  try {
    fs.mkdirSync(path.join(tmp, '文案'), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, '选题.json'),
      JSON.stringify({ durationTier: 'T2' }),
    );
    fs.writeFileSync(
      path.join(tmp, '文案', 'topic-brief.json'),
      JSON.stringify({
        durationTier: 'T2',
        visualMotifs: [
          {
            archetype: 'data_contrast',
            climaxSceneDescription: '均价冲高与毛利率倒挂的双轴剪刀差对比',
            dataOrStructureElements: 'ASP +39.8% vs 毛利率 -1.9pct',
          },
        ],
      }),
    );

    // Degraded plan: uses QuoteCiteShot only, ignoring data_contrast motif
    const degradedPlan = {
      shots: [
        { id: 'S01-A', parentId: 'S01', kind: 'pure_evidence', src: 'raw/s01.mp4', source: '实拍', date: '2026' },
        {
          id: 'S02-A',
          parentId: 'S02',
          kind: 'archetype',
          component: 'QuoteCiteShot',
          props: {
            header: { eyebrow: '财报摘录', title: '表面均价创新高' },
            quote: '智能手机平均售价创单季历史新高。',
            speaker: '三季度财报',
          },
        },
      ],
    };
    fs.writeFileSync(path.join(tmp, '文案', 'shots-plan.json'), JSON.stringify(degradedPlan, null, 2));
    const blocked = compileShotsPlan(tmp, { dryRun: true });
    assert.equal(blocked.ok, false);
    assert.ok(
      blocked.errors.some((e) => e.includes('核心视觉母题未兑现') && e.includes('data_contrast')),
      `expected visualMotifs blocker, got ${JSON.stringify(blocked.errors)}`,
    );

    // Faithful plan: replaces lazy card with TallyNumberShot (accepted data_contrast archetype)
    const faithfulPlan = {
      shots: [
        degradedPlan.shots[0],
        {
          id: 'S02-A',
          parentId: 'S02',
          kind: 'archetype',
          component: 'TallyNumberShot',
          props: {
            header: { eyebrow: '成本倒挂', title: '硬件涨价吃光溢价' },
            value: 1348,
            unit: '元/台',
            caption: '单台硬件销售成本',
          },
        },
      ],
    };
    fs.writeFileSync(path.join(tmp, '文案', 'shots-plan.json'), JSON.stringify(faithfulPlan, null, 2));
    const passed = compileShotsPlan(tmp, { dryRun: true });
    assert.equal(passed.ok, true, `unexpected errors: ${passed.errors.join('; ')}`);
    assert.deepEqual(passed.stats.visualMotifMatched, ['data_contrast']);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
