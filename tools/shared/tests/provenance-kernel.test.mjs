import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildStageReceipt,
  computePublicMediaFingerprint,
  computeTopicMetaFingerprint,
  computeTreeHash,
  freezeV0Snapshot,
  readStageReceipts,
  verifyReceiptInputs,
  writeStageReceipt,
} from '../provenance-kernel.mjs';

test('computeTreeHash & computePublicMediaFingerprint detect content edits deterministically', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prov-tree-'));
  try {
    const srcDir = path.join(tmp, 'src');
    const pubDir = path.join(tmp, 'public');
    fs.mkdirSync(srcDir, { recursive: true });
    fs.mkdirSync(pubDir, { recursive: true });
    fs.writeFileSync(path.join(srcDir, 'Main.tsx'), 'export const x = 1;\n');
    fs.writeFileSync(path.join(pubDir, 'clip.mp4'), Buffer.alloc(200_000, 0x41));

    const h1 = computeTreeHash(srcDir);
    const p1 = computePublicMediaFingerprint(pubDir);
    assert.equal(h1.length, 24);
    assert.equal(p1.length, 24);
    assert.equal(computeTreeHash(srcDir), h1);

    // Edit source -> tree hash changes
    fs.writeFileSync(path.join(srcDir, 'Main.tsx'), 'export const x = 2;\n');
    assert.notEqual(computeTreeHash(srcDir), h1);

    // Edit tail byte of large media file -> public fingerprint changes
    const buf = Buffer.alloc(200_000, 0x41);
    buf[buf.length - 1] = 0x42;
    fs.writeFileSync(path.join(pubDir, 'clip.mp4'), buf);
    assert.notEqual(computePublicMediaFingerprint(pubDir), p1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('StageReceipt round-trip, freshness invalidation & write-once freezeV0Snapshot', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prov-receipt-'));
  try {
    fs.mkdirSync(path.join(tmp, '文案'), { recursive: true });
    fs.writeFileSync(path.join(tmp, '文案', 'script.json'), JSON.stringify({ shots: [{ id: 'S01', text: 'v0' }] }));

    const meta1 = computeTopicMetaFingerprint(tmp);
    const v0 = freezeV0Snapshot(tmp, 'narration', { speedPct: 100 });
    assert.equal(v0.created, true);

    // Second freeze must NOT overwrite existing v0
    const v0Again = freezeV0Snapshot(tmp, 'narration', { speedPct: 112 });
    assert.equal(v0Again.created, false);
    const savedV0 = JSON.parse(fs.readFileSync(v0.path, 'utf8'));
    assert.equal(savedV0.payload.speedPct, 100);

    const receipt = buildStageReceipt({
      stageId: 'pre_deliver_qa',
      topicId: '014EV-test',
      inputs: { metaHash: meta1, srcTreeHash: 'aaa111' },
      outputs: { report: 'ok' },
      v0Pointer: v0.path,
      metrics: { blockers: 0 },
      ok: true,
    });
    const written = writeStageReceipt(tmp, receipt);
    assert.ok(written.receiptHash.length === 16);

    const ledger = readStageReceipts(tmp);
    assert.equal(ledger.stages.pre_deliver_qa.topicId, '014EV-test');
    assert.equal(verifyReceiptInputs(ledger.stages.pre_deliver_qa, { metaHash: meta1, srcTreeHash: 'aaa111' }).fresh, true);

    // Upstream script edit invalidates metaHash
    fs.writeFileSync(path.join(tmp, '文案', 'script.json'), JSON.stringify({ shots: [{ id: 'S01', text: 'v1' }] }));
    const meta2 = computeTopicMetaFingerprint(tmp);
    const check = verifyReceiptInputs(ledger.stages.pre_deliver_qa, { metaHash: meta2, srcTreeHash: 'aaa111' });
    assert.equal(check.fresh, false);
    assert.equal(check.mismatches[0].key, 'metaHash');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
