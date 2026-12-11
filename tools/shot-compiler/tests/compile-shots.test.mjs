import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { compileShotsPlan, validateShotsPlan } from '../compile-shots.mjs';

test('validateShotsPlan blocks 8:2 editorial ratio violation and invalid archetype props', () => {
  const badPlan = {
    shots: [
      { id: 'S01-A', parentId: 'S01', kind: 'custom', componentFile: 'Shot01A.tsx' },
      { id: 'S02-A', parentId: 'S02', kind: 'archetype', component: 'QuoteCiteShot', props: { header: { title: '短标题' }, quote: '超长'.repeat(40), speaker: '作者' } },
    ],
  };
  const res = validateShotsPlan(badPlan);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => /8:2/.test(e)));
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
          component: 'TallyNumberShot',
          props: {
            header: { eyebrow: '实测数据', title: '能量密度跃升' },
            value: '450',
            unit: 'Wh/kg',
            label: '实验室固态原型',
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
