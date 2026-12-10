import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDossier,
  extractArxivId,
  extractDoi,
  extractExactNumbersFromText,
  isCandidateRelevant,
  mergeLockedAndFreshDossier,
  reconstructOpenAlexAbstract,
  renderDossierMarkdown,
} from '../research.mjs';

test('reconstructOpenAlexAbstract reconstructs full ordered text from inverted index', () => {
  const inv = { Large: [0], language: [1], models: [2], achieve: [3], '94.2%': [4], 'accuracy.': [5] };
  assert.equal(reconstructOpenAlexAbstract(inv), 'Large language models achieve 94.2% accuracy.');
  assert.equal(reconstructOpenAlexAbstract(null), '');
});

test('extractExactNumbersFromText extracts years, percentages, commas, and scientific notation', () => {
  const nums = extractExactNumbersFromText('In 2024, throughput rose by 3.5x (94.2%, 1,250 tokens/s, 1.2 × 10^6 params).');
  assert.ok(nums.includes('2024'));
  assert.ok(nums.includes('94.2%'));
  assert.ok(nums.includes('1,250'));
  assert.ok(nums.some((n) => n.includes('10^6')));
  // ISO 日期不应拆出 -12 / -07 伪负数
  const dateNums = extractExactNumbersFromText('Published 2026-12-07 with -3.5% drop.');
  assert.ok(dateNums.includes('2026'));
  assert.ok(dateNums.includes('-3.5%'));
  assert.ok(!dateNums.includes('-12') && !dateNums.includes('-07'));
});

test('extractArxivId and extractDoi parse URLs and bare identifiers', () => {
  assert.equal(extractArxivId('https://arxiv.org/abs/1706.03762v7'), '1706.03762v7');
  assert.equal(extractArxivId('arXiv:2401.12345'), '2401.12345');
  assert.equal(extractArxivId('2303.08774'), '2303.08774');
  assert.equal(extractDoi('https://doi.org/10.1038/s41586-021-03819-2.'), '10.1038/s41586-021-03819-2');
  // SICI DOI 括号配对不截断，外部包裹括号正确剥离
  assert.equal(
    extractDoi('(see https://doi.org/10.1002/(SICI)1097-4571(199205)43:4<284::AID-ASI3>3.0.CO;2-0).'),
    '10.1002/(SICI)1097-4571(199205)43:4<284::AID-ASI3>3.0.CO;2-0',
  );
  assert.equal(
    extractDoi('(https://doi.org/10.1002/abc(123))'),
    '10.1002/abc(123)',
  );
});

test('isCandidateRelevant matches English academic queries and Chinese core terms', () => {
  assert.equal(
    isCandidateRelevant('Attention Is All You Need', 'Transformer architecture replaces recurrence', {
      englishQueries: ['Transformer attention'],
      rawTopic: '注意力机制',
    }),
    true,
  );
  assert.equal(
    isCandidateRelevant('Unrelated Cooking Recipe', 'Boil water and add pasta', {
      englishQueries: ['Transformer attention'],
      rawTopic: '注意力机制',
    }),
    false,
  );
});

test('buildDossier deduplicates, sorts by score, assigns F01..Fnn, and renders Markdown', () => {
  const dossier = buildDossier(
    'Transformer',
    ['Transformer'],
    [
      { title: 'Paper B', url: 'https://example.org/b', quote: 'Improved by 12.5% in 2023.', publisher: 'arXiv', date: '2023-05-01', track: 'academic', score: 480 },
      { title: 'Paper A', url: 'https://example.org/a', quote: 'Published in 2017 with 8 attention heads.', publisher: 'NeurIPS', date: '2017-06-12', cited_by_count: 90000, track: 'academic', score: 900 },
      { title: 'Paper A', url: 'https://example.org/a/', quote: 'Duplicate entry.', publisher: 'OpenAlex', date: '2017', track: 'academic', score: 500 },
    ],
    10,
  );
  assert.equal(dossier.facts.length, 2);
  assert.equal(dossier.facts[0].fact_id, 'F01');
  assert.equal(dossier.facts[0].source_title, 'Paper A');
  assert.equal(dossier.facts[0].year, '2017');
  assert.equal(dossier.timeline[0].year, '2017');
  const md = renderDossierMarkdown(dossier);
  assert.ok(md.includes('### F01 · Paper A'));
  assert.ok(md.includes('https://example.org/a'));
});

test('mergeLockedAndFreshDossier preserves locked F01..F0k at top and deduplicates newly researched entries', () => {
  const lockedDossier = buildDossier(
    'Solid-State Battery',
    ['solid state'],
    [
      {
        title: 'Locked Fact 1',
        url: 'https://example.org/locked-1',
        quote: '821 Wh/L volumetric energy density.',
        publisher: 'Official',
        date: '2026-01-10',
        track: 'academic',
        score: 900,
        locked: true,
        origin: 'radar_verified',
      },
      {
        title: 'Locked Fact 2',
        url: 'https://arxiv.org/abs/2501.12345',
        quote: 'Cycle life 1200 cycles.',
        publisher: 'arXiv',
        date: '2025-02-01',
        track: 'academic',
        score: 850,
        locked: true,
        origin: 'radar_verified',
      },
    ],
    10,
  );
  const freshDossier = buildDossier(
    'Solid-State Battery',
    ['solid state', 'sulfide'],
    [
      // 重复 URL（带尾斜杠）和重复 arXiv ID 都应被去重过滤
      { title: 'Dup 1', url: 'https://example.org/locked-1/', quote: 'dup', publisher: 'Web', date: '2026', track: 'context', score: 999 },
      { title: 'Dup arXiv', url: 'https://arxiv.org/pdf/2501.12345', quote: 'dup', publisher: 'arXiv', date: '2025', track: 'academic', score: 999 },
      { title: 'Fresh Deep Paper', url: 'https://nature.com/articles/s41560-026-0001', quote: 'Cost dropped 38%.', publisher: 'Nature Energy', date: '2026-03-01', track: 'academic', score: 700 },
    ],
    10,
  );

  const merged = mergeLockedAndFreshDossier(lockedDossier, freshDossier, lockedDossier);
  assert.equal(merged.facts.length, 3);
  assert.equal(merged.facts[0].fact_id, 'F01');
  assert.equal(merged.facts[0].locked, true);
  assert.equal(merged.facts[0].url, 'https://example.org/locked-1');
  assert.equal(merged.facts[1].fact_id, 'F02');
  assert.equal(merged.facts[1].locked, true);
  assert.equal(merged.facts[2].fact_id, 'F03');
  assert.equal(merged.facts[2].locked, false);
  assert.equal(merged.facts[2].origin, 'deep_research');
  assert.equal(merged.merge_meta.locked_preserved, 2);
  assert.equal(merged.merge_meta.added_new_deduped, 1);
});
