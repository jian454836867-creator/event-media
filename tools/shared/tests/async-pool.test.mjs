import assert from 'node:assert/strict';
import test from 'node:test';
import { mapWithConcurrency } from '../async-pool.mjs';

test('mapWithConcurrency preserves input order and caps active workers', async () => {
  const items = [40, 10, 30, 5, 25, 15, 20];
  let active = 0;
  let peak = 0;

  const out = await mapWithConcurrency(items, 3, async (ms, idx) => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, ms));
    active -= 1;
    return `${idx}:${ms}`;
  });

  assert.ok(peak <= 3, `peak concurrency ${peak} exceeded 3`);
  assert.ok(peak >= 2, `expected concurrent execution, got peak=${peak}`);
  assert.deepEqual(
    out,
    items.map((ms, idx) => `${idx}:${ms}`),
  );
});

test('mapWithConcurrency handles empty list and propagates first error cleanly', async () => {
  assert.deepEqual(await mapWithConcurrency([], 4, async (x) => x), []);

  let started = 0;
  await assert.rejects(
    () =>
      mapWithConcurrency([1, 2, 3, 4, 5, 6], 2, async (n) => {
        started += 1;
        await new Promise((r) => setTimeout(r, 5));
        if (n === 2) throw new Error('boom-2');
        return n;
      }),
    /boom-2/,
  );
  assert.ok(started < 6, `should stop dispatching after error, started=${started}`);
});
