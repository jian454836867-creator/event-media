import assert from 'node:assert/strict';
import test from 'node:test';
import { checkSingleShotSource, estimateTextBlockHeightPx } from '../check-shot.mjs';

test('estimateTextBlockHeightPx accurately estimates multi-line CJK/ASCII height', () => {
  const h1 = estimateTextBlockHeightPx('十个全宽汉字测试样例', { fontSize: 30, lineHeight: 1.4, maxWidth: 600 });
  assert.equal(h1, 42); // 10 * 30 = 300px <= 600px -> 1 line -> 30 * 1.4 = 42

  const h2 = estimateTextBlockHeightPx('十个全宽汉字测试样例'.repeat(3), { fontSize: 30, lineHeight: 1.4, maxWidth: 400 });
  assert.equal(h2, 126); // 30 * 30 = 900px / 400 = 3 lines -> 3 * 42 = 126
});

test('checkSingleShotSource catches fontSize<26, scale>1.15, preserve-3d+filter, Math.random, and bottom overflow', () => {
  const badShot = `
    import React from 'react';
    export const BadShot = () => {
      const r = Math.random();
      return (
        <div style={{ position: 'absolute', top: 820, left: 100, height: 140, transformStyle: 'preserve-3d', filter: 'blur(2px)' }}>
          <span style={{ fontSize: 18, transform: 'scale(1.4)' }}>bad {r}</span>
        </div>
      );
    };
  `;
  const res = checkSingleShotSource(badShot, 'BadShot.tsx');
  assert.equal(res.ok, false);
  const codes = new Set(res.blockers.map((b) => b.code));
  assert.ok(codes.has('NON_DETERMINISTIC_API'));
  assert.ok(codes.has('PRESERVE_3D_FILTER'));
  assert.ok(codes.has('HF_FONT_TOO_SMALL'));
  assert.ok(codes.has('HF_TEXT_OVERSCALE'));
  assert.ok(codes.has('RAW_ABSOLUTE_STACKING'));
  assert.ok(codes.has('HF_SAFEZONE_COLLISION'));
});

test('checkSingleShotSource passes clean custom shot using ShotFrame + HfText', () => {
  const cleanShot = `
    import React from 'react';
    import { ShotFrame } from '../lib/ShotFrame';
    import { HfText } from '../lib/HfPrimitives';
    export const CleanShot = () => (
      <ShotFrame shotId="S09-A">
        <HfText fontSize={32}>合规内容</HfText>
      </ShotFrame>
    );
  `;
  const res = checkSingleShotSource(cleanShot, 'CleanShot.tsx');
  assert.equal(res.ok, true, `unexpected blockers: ${JSON.stringify(res.blockers)}`);
});
