import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { renderCatalogDocs } from '../../../../tools/docs/gen-catalog-docs.mjs';
import { lintMotionSystem } from '../../../../tools/qa/lint-motion-system.mjs';
import { CATALOG, EDITORIAL_COMPONENT_NAMES } from '../catalog.ts';
import { CATALOG_GROUP_MAP, CATALOG_GROUPS } from '../types.ts';
import { CATALOG_BY_COMPONENT, CATALOG_BY_ID, validateArchetypeProps } from '../validate.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

test('CATALOG 唯一性与分组完整性校验', () => {
  assert.equal(CATALOG.length, 76, `目录应为 76 项（68 母版/过场 + 4 转场 + 4 原语），当前 ${CATALOG.length}`);
  assert.equal(EDITORIAL_COMPONENT_NAMES.length, 68, `编辑部母版/过场应为 68 项，当前 ${EDITORIAL_COMPONENT_NAMES.length}`);
  const ids = new Set();
  const comps = new Set();
  for (const entry of CATALOG) {
    assert.ok(!ids.has(entry.id), `重复 id: ${entry.id}`);
    assert.ok(!comps.has(entry.component), `重复 component: ${entry.component}`);
    ids.add(entry.id);
    comps.add(entry.component);
    assert.ok(CATALOG_GROUP_MAP[entry.group], `未知分组: ${entry.group}`);
    assert.ok(entry.useWhen.trim().length > 0, `${entry.component} 缺少 useWhen`);
    assert.ok(entry.howTo.trim().length > 0, `${entry.component} 缺少 howTo`);
    assert.ok(entry.norms.length > 0, `${entry.component} 缺少 norms`);
    assert.ok(entry.taboos.length > 0, `${entry.component} 缺少 taboos`);
    assert.ok(entry.sampleFrame > 0, `${entry.component} sampleFrame 必须 > 0`);
  }
  assert.equal(Object.keys(CATALOG_BY_ID).length, CATALOG.length);
  assert.equal(Object.keys(CATALOG_BY_COMPONENT).length, CATALOG.length);
  assert.ok(EDITORIAL_COMPONENT_NAMES.length >= 41);
  assert.equal(CATALOG_GROUPS.length, 9);
});

test('validateArchetypeProps 拦截必填项、字数上限、越界索引、子串重叠与留屏预算', () => {
  // 1) 缺 shotId / duration
  const vMissing = validateArchetypeProps('DropCurveShot', { points: [] });
  assert.ok(vMissing.some((v) => v.detail.includes('shotId')));
  assert.ok(vMissing.some((v) => v.detail.includes('duration')));
  assert.ok(vMissing.some((v) => v.rule.kind === 'count'));

  // 2) QuoteCiteShot 超长 + highlightWord/underlineWord 重叠
  const vQuote = validateArchetypeProps('QuoteCiteShot', {
    shotId: 'S04',
    duration: 150,
    header: { title: '测试' },
    quote: '这是一段故意写得特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别长的引语原文超过六十二个字',
    speaker: '某高管',
    highlightWord: '故意写得',
    underlineWord: '写得特别',
  });
  assert.ok(vQuote.some((v) => v.rule.kind === 'maxChars'));
  assert.ok(vQuote.some((v) => v.rule.kind === 'distinctSubstrings'));

  // 3) HotRankShot focusIndex 越界
  const vRank = validateArchetypeProps('HotRankShot', {
    shotId: 'S05',
    duration: 150,
    header: { title: '热榜' },
    rows: [
      { rank: 1, title: '第一条', value: 100 },
      { rank: 2, title: '第二条', value: 80 },
      { rank: 3, title: '第三条', value: 60 },
    ],
    focusIndex: 4,
  });
  assert.ok(vRank.some((v) => v.rule.kind === 'indexInBounds'));

  // 4) TallyNumberShot 留屏预算不足
  const vTally = validateArchetypeProps('TallyNumberShot', {
    shotId: 'S06',
    duration: 150,
    header: { title: '大数字' },
    value: 99,
    caption: '同比增长幅度',
    settleFrame: 120,
  });
  assert.ok(vTally.some((v) => v.rule.kind === 'readBudget'));

  // 5) 合法传参 0 违例
  const vClean = validateArchetypeProps('TallyNumberShot', {
    shotId: 'S06',
    duration: 150,
    header: { title: '大数字' },
    value: 99,
    caption: '同比增长幅度',
    settleFrame: 60,
  });
  assert.equal(vClean.length, 0);

  // 6) AxisRescaleShot shockFrame 与 ChecklistPaperShot stamp.revealFrame 留屏预算校验
  const vAxisLate = validateArchetypeProps('AxisRescaleShot', {
    shotId: 'S03',
    duration: 180,
    series: [{ label: '2021死亡', value: 5.64 }, { label: '2021新发', value: 24.94 }],
    breakValue: 168.08,
    breakLabel: '现患总存量',
    oldMax: 30,
    newMax: 200,
    unit: '千例',
    shockFrame: 150,
  });
  assert.ok(vAxisLate.some((v) => v.rule.kind === 'readBudget'));

  const vChecklistLate = validateArchetypeProps('ChecklistPaperShot', {
    shotId: 'S16',
    duration: 278,
    sheetTitle: '核查清单',
    items: [
      { text: '条款一', state: 'yes', markFrame: 20 },
      { text: '条款二', state: 'yes', markFrame: 40 },
    ],
    stamp: { text: '已核实', revealFrame: 218 },
  });
  assert.ok(vChecklistLate.some((v) => v.rule.kind === 'readBudget'));
  assert.ok(CATALOG_BY_COMPONENT.DivergeCurveShot.taboos.some((t) => t.includes('负向指标')));
  assert.ok(CATALOG_BY_COMPONENT.AxisRescaleShot.taboos.some((t) => t.includes('占位数值')));
});

test('CATALOG 精炼字数红线：除 QuoteCiteShot.quote 与 VoiceprintShot.transcript (<= 56 字) 外，其余 maxChars 一律 <= 22 字', () => {
  const PRIVILEGED_SINGLE_PARAGRAPH_SLOTS = new Set([
    'QuoteCiteShot:quote',
    'VoiceprintShot:transcript',
  ]);
  for (const entry of CATALOG) {
    for (const rule of entry.rules) {
      if (rule.kind !== 'maxChars') continue;
      const key = `${entry.component}:${rule.path}`;
      if (PRIVILEGED_SINGLE_PARAGRAPH_SLOTS.has(key)) {
        assert.equal(rule.max, 56, `${key} 特批单段原话上限应为 56 字，当前 ${rule.max}`);
      } else {
        assert.ok(rule.max <= 22, `${key} 常规动效文案槽位上限必须 <= 22 字，当前 ${rule.max}`);
      }
    }
  }
});

test('lint-motion-system 全库 L1–L7 静态门禁 0 违例', () => {
  const res = lintMotionSystem({ repoRoot: REPO_ROOT });
  assert.equal(res.ok, true, res.violations.map((v) => `[${v.rule}] ${v.detail}`).join('\n'));
});

test('references/editorial-archetypes.md 与 catalog.ts 完全同步（防手册过期）', () => {
  const docPath = path.join(REPO_ROOT, 'references', 'editorial-archetypes.md');
  const actual = fs.readFileSync(docPath, 'utf8');
  const expected = renderCatalogDocs();
  assert.equal(actual, expected, 'references/editorial-archetypes.md 已过期，请运行 node tools/docs/gen-catalog-docs.mjs');
});
