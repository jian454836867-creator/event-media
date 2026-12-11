import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  applyNarrativeRotationLock,
  checkDehydrationAndBlacklist,
  checkFreshnessWindow,
  checkHardNumbers,
  chineseBigramJaccard,
  countChars,
  debrandForXiaohongshu,
  enforcePlatformTitleLimits,
  isDuplicateCandidate,
  normalizeCanonicalUrl,
  runSixGates,
} from '../gates.mjs';
import { validatePublishPackage } from '../../../workbench/scripts/cover-package.mjs';
import {
  allocateTrackQuotas,
  applyFeedbackWeight,
  buildFusedSignal,
  computeEffectiveWeight,
  generateAdjacentCandidates,
  getRecentNarrativeTypes,
  recordTopicFeedback,
  selectTopOnePerNarrative,
} from '../radar.mjs';
import { curateCandidateDeterministic } from '../llm-curate.mjs';
import { createManualTopic, promoteCandidate } from '../promote.mjs';
import { getPublicApiStatus, saveLocalApiConfig } from '../llm-curate.mjs';
import {
  buildDefaultCoverPrompts,
  buildScriptBeatsForTier,
  PLATFORM_SPECS,
  recommendDurationTier,
  TRACKS,
} from '../tracks.mjs';
import { checkOpeningBlacklist } from '../../shared/investigation-rules.mjs';
import { syncAgyBridge } from '../sync-bridge.mjs';
import { buildAgyCliArgs, getPublicBridgeStatus } from '../agy-bridge.mjs';
import { buildDiscoverAgentPrompt, buildKeywordAgentPrompt, buildManualTopicAgentPrompt, buildPromoteResumePrompt, shellQuote } from '../agent-prompts.mjs';

function makeValidCandidate(overrides = {}) {
  const nowIso = new Date().toISOString();
  return {
    id: 'cand_test_001',
    trackId: 'wealth-biz',
    trackName: '日常消费与商业账本',
    timelinessMode: 'timely',
    publishedAt: nowIso,
    freshnessAnchor72h: '2026-12-07 市场监管抽检公报披露现制冷饮乳脂率与标称差异数据',
    narrativeType: 'ledger',
    viewerTakeaway: '3分钟看懂商场高价现制雪糕的配料表等级差异与单克真实乳脂成本',
    openingContrast:
      '一杯单球卖 38 元的商场现制冰淇淋，公开备案配方里的乳脂含量只有 6.2%，还不如便利店 6 元国标全乳脂雪糕的 8%。',
    missingEvidence: ['单一门店租金分摊原件'],
    namedEntities: ['某网红雪糕品牌'],
    categoryAlias: '这类商场现制雪糕',
    titleFormulaId: 'F03_SPEC_INVERSION',
    platformTitles: {
      xiaohongshu: '38元某网红雪糕品牌，配料表藏了什么猫腻你一定要看完',
      shipinhao: '单球卖38元的商场现制雪糕，配料表算完账看懂了，到底差在哪里呢',
      douyin: '38元一口的现制冰淇淋，真比6元国标雪糕料更足吗？实测数据公开',
      gongzhonghao: '拆解38元现制冰淇淋账本：国标等级与配料表里的真实温差',
      toutiao: '单球38元现制雪糕与6元国标雪糕对比，公开配料表数据看懂成本结构',
      bilibili: '【硬核算账】单球38元vs便利店6元！扒完国标文件看懂现制雪糕真实成本结构与避坑方法',
      youtube: '单球38元的商场现制冰淇淋贵在哪？公开国标与乳脂成本深度拆解完整版避坑指南',
      zhihu: '商场里动辄三四十元一个球的现制冰淇淋，原料成本真的比袋装雪糕高很多吗？看公开国标怎么说',
    },
    factClaims: [
      {
        factId: 'F01',
        claim: 'GB/T 31114 规定清型全乳脂冰淇淋主体乳脂质量分数须不低于 8%',
        epistemicGrade: 'primary_doc',
        anchors: ['8%', 'GB/T 31114'],
        sourceUrl: 'https://openstd.samr.gov.cn/bzgk/gb/newGbInfo?hcno=12345',
      },
      {
        factId: 'F02',
        claim: '2026 年公开抽检样本 40 批次中，单球均价 38 元款平均乳脂率 6.2%',
        epistemicGrade: 'official_verdict',
        anchors: ['40', '38', '6.2%'],
        sourceUrl: 'https://www.samr.gov.cn/zw/zfxxgk/2026-12-07',
      },
    ],
    sourceUrl: 'https://openstd.samr.gov.cn/bzgk/gb/newGbInfo?hcno=12345',
    ...overrides,
  };
}

test('1. 冷启动 8 赛道等权均匀抽样与 15% 保底探索率断言', () => {
  const equal = allocateTrackQuotas({}, 16, new Date('2026-12-08T00:00:00Z'));
  assert.equal(equal.length, TRACKS.length);
  assert.equal(equal.reduce((s, x) => s + x.quota, 0), 16);
  for (const row of equal) {
    assert.ok(row.quota >= 1 && row.quota <= 3, `冷启动单赛道配额应均匀分布，实际 ${row.quota}`);
  }

  // 头部单赛道拉满 5.0 权重时，低权重赛道仍应获得 >=15% 的探索席位
  const skewedState = {
    'wealth-biz': { weight: 5.0, lastFeedbackAt: '2026-12-08T00:00:00Z' },
    'society-data': { weight: 0.2, lastFeedbackAt: '2026-12-08T00:00:00Z' },
    'health-body': { weight: 0.2, lastFeedbackAt: '2026-12-08T00:00:00Z' },
    'ai-tech': { weight: 0.2, lastFeedbackAt: '2026-12-08T00:00:00Z' },
  };
  const skewed = allocateTrackQuotas(skewedState, 20, new Date('2026-12-08T00:00:00Z'));
  const explorationTracks = skewed.filter((x) => x.isExploration);
  assert.ok(explorationTracks.length >= 3, '20 席位中至少 15%（3 席）应分配给低权重探索赛道');
  assert.ok(
    explorationTracks.every((x) => x.trackId !== 'wealth-biz'),
    '保底探索席位应优先给低权重赛道，而非头部高权重赛道',
  );
});

test('2. win/flat/drop 回标乘数与 30 天半衰期时间衰减公式精度断言', () => {
  assert.equal(applyFeedbackWeight(1.0, 'win'), 1.35);
  assert.equal(applyFeedbackWeight(4.5, 'win'), 5.0);
  assert.equal(applyFeedbackWeight(2.0, 'flat'), 2.0);
  assert.equal(applyFeedbackWeight(1.0, 'drop'), 0.7);
  assert.equal(applyFeedbackWeight(0.25, 'drop'), 0.2);

  // 30 天半衰期：w=3.0 经过 30 天后应衰减到 1 + (3 - 1) * 0.5 = 2.0
  const t0 = '2026-11-08T00:00:00.000Z';
  const t30 = new Date('2026-12-08T00:00:00.000Z');
  const eff30 = computeEffectiveWeight(3.0, t0, t30);
  assert.ok(Math.abs(eff30 - 2.0) < 1e-5, `预期 2.0，实际 ${eff30}`);

  // 经过 60 天后应衰减到 1 + (3 - 1) * 0.25 = 1.5
  const t60 = new Date('2027-01-07T00:00:00.000Z');
  const eff60 = computeEffectiveWeight(3.0, t0, t60);
  assert.ok(Math.abs(eff60 - 1.5) < 1e-5, `预期 1.5，实际 ${eff60}`);
});

test('3. 72h 窗口期校验、情绪脱水/开场 30 秒黑名单拦截与无硬数据候选淘汰断言', () => {
  const now = new Date('2026-12-08T00:00:00.000Z');

  // 超过 72h 的 timely 热点必须淘汰
  const stale = makeValidCandidate({ publishedAt: '2026-12-01T00:00:00.000Z' });
  assert.equal(checkFreshnessWindow(stale, now).ok, false);

  // 开场 30 秒黑名单必须拦截
  const blacklisted = makeValidCandidate({
    openingContrast: '先别急，贵出来的钱去了哪？我们把公开资料摊开看看 38 元雪糕。',
  });
  assert.equal(checkDehydrationAndBlacklist(blacklisted).ok, false);

  // 情绪脱水后无事实骨架必须淘汰
  const emotional = makeValidCandidate({
    openingContrast: '令人发指！套路极深！这事很离谱！惊天内幕全是智商税！',
  });
  assert.equal(checkDehydrationAndBlacklist(emotional).ok, false);

  // 缺少硬数据锚点（<2条）必须淘汰
  const noNumbers = makeValidCandidate({
    factClaims: [
      { factId: 'F01', claim: '有人觉得这款产品卖得有点贵', anchors: [], sourceUrl: 'https://example.com' },
    ],
  });
  assert.equal(checkHardNumbers(noNumbers).ok, false);

  // 正常 S 级候选通过全部六关
  const okRes = runSixGates(makeValidCandidate({ publishedAt: now.toISOString() }), { now });
  assert.equal(okRes.passed, true);
});

test('4. 六大叙事模型连续两期防重锁（读取最近 2 期 选题.json 自动避重）断言', () => {
  const root = mkdtempSync(join(tmpdir(), 'radar-lock-'));
  const wbRoot = join(root, 'workbench');
  mkdirSync(wbRoot, { recursive: true });
  const stateFile = join(root, '.radar-state.json');

  try {
    const c1 = makeValidCandidate({ id: 'c1', narrativeType: 'ledger' });
    promoteCandidate({
      candidate: c1,
      wbRoot,
      stateFile,
      now: new Date('2026-12-07T10:00:00Z'),
    });
    const c2 = makeValidCandidate({
      id: 'c2',
      narrativeType: 'rule',
      platformTitles: { shipinhao: '最新医保门诊报销比例规则变化实测拆解' },
      sourceUrl: 'https://www.gov.cn/zhengce/2026-12-07',
    });
    promoteCandidate({
      candidate: c2,
      wbRoot,
      stateFile,
      now: new Date('2026-12-08T10:00:00Z'),
    });

    const recent = getRecentNarrativeTypes(wbRoot, 2);
    assert.deepEqual(recent, ['rule', 'ledger']);

    const ordered = applyNarrativeRotationLock(
      [
        { id: 'a', narrativeType: 'rule' },
        { id: 'b', narrativeType: 'contrast' },
        { id: 'c', narrativeType: 'process' },
      ],
      recent,
    );
    assert.equal(ordered[ordered.length - 1].id, 'a', '与上一期相同的 rule 应降权至队尾');
    assert.equal(ordered[ordered.length - 1].narrativeLocked, true);
    assert.equal(ordered[0].id, 'b');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('5. 8 平台硬字数上限（对齐封面工作台：含今日头条、无快手）与小红书去品牌泛化断言', () => {
  const ids = PLATFORM_SPECS.map((p) => p.id);
  assert.equal(ids.length, 8);
  assert.ok(ids.includes('toutiao'), '应包含今日头条 toutiao');
  assert.ok(!ids.includes('kuaishou'), '不应包含已剔除的快手 kuaishou');

  const cand = makeValidCandidate();
  const res = enforcePlatformTitleLimits(cand);
  assert.equal(res.ok, true);
  assert.equal(res.xiaohongshuBrandProtected, true);
  assert.ok(!res.platformTitles.xiaohongshu.includes('某网红雪糕品牌'), '小红书标题必须剥离具体品牌名');

  for (const spec of PLATFORM_SPECS) {
    const t = res.platformTitles[spec.id];
    assert.ok(t && countChars(t) <= spec.maxChars, `${spec.id} 标题超限：${countChars(t)} > ${spec.maxChars}`);
  }
});

test('6. URL/DOI 精确去重与中文 Bigram Jaccard > 0.35 去重锁断言', () => {
  const existing = [
    {
      title: '单球卖38元的商场现制雪糕，配料表算完账看懂了',
      urls: ['https://doi.org/10.1038/s41586-026-00001-x'],
    },
  ];

  // DOI 精确命中
  const sameDoi = makeValidCandidate({
    platformTitles: { shipinhao: '完全不同的标题但引用同一篇论文' },
    sourceUrl: 'https://dx.doi.org/10.1038/s41586-026-00001-x',
  });
  assert.equal(isDuplicateCandidate(sameDoi, existing).duplicate, true);

  // 中文 Bigram Jaccard > 0.35 命中
  const sim = chineseBigramJaccard(
    '单球卖38元的商场现制雪糕，配料表算完账看懂了',
    '商场单球卖38元的现制雪糕，看完配料表算完账懂了',
  );
  assert.ok(sim > 0.35, `预期相似度 > 0.35，实际 ${sim}`);
  const nearDup = makeValidCandidate({
    sourceUrl: 'https://example.org/new-url',
    factClaims: [{ factId: 'F01', claim: 'test', anchors: ['38'], sourceUrl: 'https://example.org/new-url' }],
    platformTitles: { shipinhao: '商场单球卖38元的现制雪糕，看完配料表算完账懂了' },
  });
  assert.equal(isDuplicateCandidate(nearDup, existing).duplicate, true);
});

test('7. 爆款 win 回标与 adjacent 相邻题裂变（同痛点、异叙事模型）断言', () => {
  const root = mkdtempSync(join(tmpdir(), 'radar-adj-'));
  const wbRoot = join(root, 'workbench');
  mkdirSync(wbRoot, { recursive: true });
  const stateFile = join(root, '.radar-state.json');

  try {
    const promoted = promoteCandidate({
      candidate: makeValidCandidate({ narrativeType: 'ledger' }),
      wbRoot,
      stateFile,
    });
    const fb = recordTopicFeedback({
      topicId: promoted.topic.id,
      outcome: 'win',
      stateFile,
      wbRoot,
    });
    assert.equal(fb.outcome, 'win');
    assert.equal(fb.trackState.weight, 1.35);

    const adj = generateAdjacentCandidates({
      topicId: promoted.topic.id,
      count: 4,
      stateFile,
      wbRoot,
    });
    assert.ok(adj.count >= 3 && adj.count <= 5, `预期生成 3-5 条相邻题，实际 ${adj.count}`);
    for (const c of adj.generated) {
      assert.notEqual(c.narrativeType, 'ledger', '相邻追击题必须切换不同叙事模型');
      assert.equal(c.parentTopicId, promoted.topic.id);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('8. 一键立项落盘（选题.json / research-dossier / topic-brief / compliance-ledger）+ 手动新建 + API 配置脱敏断言', () => {
  const root = mkdtempSync(join(tmpdir(), 'radar-promote-'));
  const wbRoot = join(root, 'workbench');
  mkdirSync(wbRoot, { recursive: true });
  const stateFile = join(root, '.radar-state.json');
  const apiCfgFile = join(root, '.radar-api.json');

  try {
    const res = promoteCandidate({
      candidate: makeValidCandidate(),
      preferredPlatform: 'shipinhao',
      wbRoot,
      stateFile,
    });

    assert.equal(res.ok, true);
    assert.ok(existsSync(res.files.metaPath));
    assert.ok(existsSync(res.files.briefPath));
    assert.ok(existsSync(res.files.dossierJsonPath));
    assert.ok(existsSync(res.files.dossierMdPath));
    assert.ok(existsSync(res.files.complianceLedgerPath));

    const meta = JSON.parse(readFileSync(res.files.metaPath, 'utf8'));
    assert.equal(meta.trackId, 'wealth-biz');
    assert.equal(meta.narrativeType, 'ledger');
    assert.equal(meta.outcome, 'pending');

    const brief = JSON.parse(readFileSync(res.files.briefPath, 'utf8'));
    assert.equal(brief.compliance.requiresBrandDisclaimer, true);
    assert.ok(brief.platformTitles.toutiao, 'topic-brief 应包含 toutiao 平台标题');

    // 手动快速新建测试（对齐 CLI 路线：不预设时长档位，先调查再由证据密度推荐并等用户拍板）
    const manual = createManualTopic({ title: '手动快速新建选题验证', wbRoot });
    assert.equal(manual.ok, true);
    assert.equal(manual.topic.title, '手动快速新建选题验证');
    assert.equal(manual.meta.durationTier, undefined);
    const manualMeta = JSON.parse(readFileSync(join(manual.topic.dir, '选题.json'), 'utf8'));
    assert.equal(manualMeta.durationTier, undefined);
    const manualPrompt = buildManualTopicAgentPrompt({
      topicId: manual.topic.id,
      title: manual.topic.title,
      topicDir: manual.topic.dir,
    });
    assert.match(manualPrompt, /不预设时长档位/);
    assert.match(manualPrompt, /必须暂停确认/);
    assert.doesNotMatch(manualPrompt, /当前已锁定目标时长架构/);

    // API 配置保存与脱敏返回测试
    const saved = saveLocalApiConfig(
      { provider: 'deepseek', apiKey: 'sk-1234567890abcdef', model: 'deepseek-chat' },
      apiCfgFile,
    );
    assert.equal(saved.configured, true);
    assert.equal(saved.mode, 'llm');
    assert.equal(saved.keyHint, 'sk-1***cdef');
    const pub = getPublicApiStatus(apiCfgFile, {});
    assert.equal(pub.keyHint, 'sk-1***cdef');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('9. 72h 中文热点 × 学术论文底座融合、独有观点与下游 4 幕写稿分镜铺垫断言', () => {
  const root = mkdtempSync(join(tmpdir(), 'radar-fuse-'));
  const wbRoot = join(root, 'workbench');
  mkdirSync(wbRoot, { recursive: true });
  const stateFile = join(root, '.radar-state.json');

  try {
    const nowIso = new Date().toISOString();
    const hotItem = {
      title: '近期多地猪肉零售价单周上涨 12.4%，养殖端出栏节奏引发热议',
      publisher: '中文民生资讯',
      date: nowIso.slice(0, 10),
      publishedAt: nowIso,
      url: 'https://news.example.cn/pork-price-2026',
      quote: '近 72 小时多地农贸市场猪肉均价环比上涨 12.4%，生猪出栏均重同步波动 6.5%',
      numbers: ['12.4%', '6.5%'],
      zhSubject: '猪肉涨价',
    };
    const academicItems = [
      {
        title: 'Hog Cycle Dynamics and Cobweb Expectations in Pork Markets',
        publisher: 'American Journal of Agricultural Economics',
        year: '2024',
        cited_by_count: 86,
        url: 'https://doi.org/10.1093/ajae/pork2024',
        quote: 'Empirical cobweb lag across 18 months explains 64% of retail pork price oscillations.',
        numbers: ['18', '64%'],
      },
    ];

    const fused = buildFusedSignal(hotItem, academicItems, TRACKS[0]);
    assert.equal(fused.isHotAcademicFused, true);
    assert.equal(fused.academicBackbone.length, 1);

    const curated = curateCandidateDeterministic(fused, TRACKS[0], 0);
    assert.equal(curated.isHotAcademicFused, true);
    assert.ok(curated.uniqueThesis && curated.uniqueThesis.includes('猪肉涨价'));
    assert.equal(curated.scriptBeats.length, 4);
    assert.ok(curated.scriptBeats[2].writablePoint.includes('Hog Cycle Dynamics'));

    const promoted = promoteCandidate({ candidate: curated, wbRoot, stateFile });
    const brief = JSON.parse(readFileSync(promoted.files.briefPath, 'utf8'));
    assert.equal(brief.isHotAcademicFused, true);
    assert.equal(brief.durationTier, 'T2');
    assert.equal(brief.scriptBeats.length, 5);
    assert.equal(brief.academicBackbone.length, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('10. 6 大叙事类型每类只保留 1 个最优选断言', () => {
  const pool = [
    makeValidCandidate({ id: 'r1', narrativeType: 'rule', isHotAcademicFused: false, timelinessMode: 'evergreen' }),
    makeValidCandidate({
      id: 'r2_best',
      narrativeType: 'rule',
      isHotAcademicFused: true,
      timelinessMode: 'timely',
      academicBackbone: [{ title: 'Paper A', publisher: 'Nature', year: '2026', url: 'https://doi.org/10.1/a' }],
    }),
    makeValidCandidate({ id: 'i1', narrativeType: 'identity', isHotAcademicFused: true }),
    makeValidCandidate({ id: 'i2', narrativeType: 'identity', isHotAcademicFused: false }),
  ];

  const picked = selectTopOnePerNarrative(pool, { 'wealth-biz': 1.5 });
  assert.equal(picked.length, 2, 'rule 与 identity 两个类型各只应保留 1 个最优选');
  const ruleWinner = picked.find((c) => c.narrativeType === 'rule');
  const idWinner = picked.find((c) => c.narrativeType === 'identity');
  assert.equal(ruleWinner.id, 'r2_best', '热点+学术融合的候选应在同类竞争中胜出');
  assert.equal(idWinner.id, 'i1');
});

test('11. T1–T4 全时长叙事架构无缝衔接（4拍/5幕/6幕/纪录片分章 + 立项落盘）断言', () => {
  const cand = makeValidCandidate();
  assert.equal(buildScriptBeatsForTier(cand, 'T1').length, 4);
  assert.equal(buildScriptBeatsForTier(cand, 'T2').length, 5);
  assert.equal(buildScriptBeatsForTier(cand, 'T3').length, 6);
  assert.equal(buildScriptBeatsForTier(cand, 'T4').length, 5);

  const root = mkdtempSync(join(tmpdir(), 'radar-tier-'));
  const wbRoot = join(root, 'workbench');
  mkdirSync(wbRoot, { recursive: true });
  const stateFile = join(root, '.radar-state.json');

  try {
    const promoted = promoteCandidate({ candidate: cand, durationTier: 'T3', wbRoot, stateFile });
    const meta = JSON.parse(readFileSync(promoted.files.metaPath, 'utf8'));
    const brief = JSON.parse(readFileSync(promoted.files.briefPath, 'utf8'));
    assert.equal(meta.durationTier, 'T3');
    assert.equal(brief.durationTier, 'T3');
    assert.equal(brief.scriptBeats.length, 6);
    assert.equal(brief.wordBudget, '1,200–3,000 字');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('12. Agent 驱动桥接同步、三风格×三画幅封面生图词与唯一会话 conversationId 落盘断言', () => {
  const root = mkdtempSync(join(tmpdir(), 'radar-agy-'));
  const wbRoot = join(root, 'workbench');
  mkdirSync(wbRoot, { recursive: true });
  const stateFile = join(root, '.radar-state.json');
  const bridgeFile = join(root, '.agy-bridge.json');

  try {
    const synced = syncAgyBridge(bridgeFile, {
      ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:49999',
      ANTIGRAVITY_CSRF_TOKEN: 'tok-test-123',
      ANTIGRAVITY_PROJECT_ID: 'proj-test-abc',
      HOME: root,
    });
    assert.equal(synced.hasLs, true);
    const status = getPublicBridgeStatus(bridgeFile, { HOME: root });
    assert.equal(status.connected, true);
    assert.equal(status.hasHttpBridge, true);

    const discoverPrompt = buildDiscoverAgentPrompt({ recentNarratives: ['ledger'] });
    assert.ok(discoverPrompt.includes('sync-bridge.mjs'));
    assert.ok(discoverPrompt.includes('cinema') && discoverPrompt.includes('surreal') && discoverPrompt.includes('macro'));

    const kwPrompt = buildKeywordAgentPrompt({ keyword: '猪肉涨价' });
    assert.ok(kwPrompt.includes('猪肉涨价'));

    const cand = makeValidCandidate({ agentConversationId: 'conv-unique-001' });
    const cover = buildDefaultCoverPrompts(cand);
    assert.ok(cover.prompts.cinema.zh && cover.prompts.cinema.en);
    assert.ok(cover.prompts.surreal.zh && cover.prompts.macro.zh);
    assert.ok(cover.byRatio.cinema['3:4'].zh.includes('上空下实'));
    assert.ok(cover.byRatio.cinema['9:16'].zh.includes('下三分之一'));
    assert.ok(cover.byRatio.cinema['16:9'].zh.includes('左空右实'));

    const promoted = promoteCandidate({ candidate: cand, durationTier: 'T2', wbRoot, stateFile });
    assert.ok(existsSync(promoted.files.coverPromptsPath));
    const packJson = JSON.parse(readFileSync(join(promoted.topic.dir, '交付包', 'package.json'), 'utf8'));
    assert.ok(packJson.platforms.douyin.promptsByRatio.cinema['3:4'].zh.includes('上空下实'));
    const meta = JSON.parse(readFileSync(promoted.files.metaPath, 'utf8'));
    assert.equal(meta.conversationId, 'conv-unique-001');
    const brief = JSON.parse(readFileSync(promoted.files.briefPath, 'utf8'));
    assert.equal(brief.conversationId, 'conv-unique-001');
    assert.ok(brief.coverPrompts?.prompts?.cinema?.zh);

    const resumePrompt = buildPromoteResumePrompt({
      topicId: promoted.topic.id,
      title: promoted.topic.title,
      topicDir: promoted.topic.dir,
      durationTier: 'T2',
      briefPath: promoted.files.briefPath,
    });
    assert.ok(resumePrompt.includes(promoted.topic.id));
    assert.ok(resumePrompt.includes('--deliver --no-open'), '立项恢复指令必须明确无头归档约定');
    assert.ok(resumePrompt.includes('不执行耗时的整片 MP4 渲染'), '立项恢复指令必须明确默认不渲染整片 MP4');
    assert.equal(resumePrompt.includes('严禁做封面图片核验或交付包阻塞校验'), false, '不得再与 pre-deliver-qa 交付包校验冲突');
    assert.equal(resumePrompt.includes('阶段 1 口播文案定稿'), false, '不得再使用与 pipeline.md 错位的阶段编号');
    const cliArgs = buildAgyCliArgs({ conversationId: 'conv-unique-001', prompt: resumePrompt, projectId: 'proj-1' });
    assert.equal(cliArgs[cliArgs.length - 2], '--print', '--print 必须紧跟在 prompt 之前');
    assert.equal(cliArgs[cliArgs.length - 1], resumePrompt);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('13. 硬化回归：URL 内容参数保留、去品牌词长降序、近 2 期防重锁、空密钥/桥接不覆写、完整交付包校验与 shell 转义', () => {
  // 1) normalizeCanonicalUrl 保留内容 ID 参数、仅剥离追踪参数
  assert.notEqual(
    normalizeCanonicalUrl('https://openstd.samr.gov.cn/bzgk/gb/newGbInfo?hcno=111&utm_source=x'),
    normalizeCanonicalUrl('https://openstd.samr.gov.cn/bzgk/gb/newGbInfo?hcno=222&fbclid=abc'),
  );
  assert.equal(
    normalizeCanonicalUrl('https://www.youtube.com/watch?v=abc123&utm_medium=share&si=xyz'),
    normalizeCanonicalUrl('https://youtube.com/watch?v=abc123'),
  );

  // 2) debrandForXiaohongshu 按词长降序替换
  const db = debrandForXiaohongshu('实测 Apple Watch Ultra 续航', ['Apple', 'Apple Watch Ultra'], '高端运动手表');
  assert.equal(db.title, '实测 高端运动手表 续航');

  // 3) applyNarrativeRotationLock 同时锁定最近 2 期
  const locked = applyNarrativeRotationLock(
    [
      { id: '1', narrativeType: 'ledger' },
      { id: '2', narrativeType: 'rule' },
      { id: '3', narrativeType: 'contrast' },
    ],
    ['rule', 'ledger'],
  );
  assert.equal(locked[0].id, '3');
  assert.equal(locked[0].narrativeLocked, false);
  assert.equal(locked[1].narrativeLocked, true);
  assert.equal(locked[2].narrativeLocked, true);

  // 4) shellQuote 阻断双引号/反引号/$() 注入
  const quoted = shellQuote('test "$(rm -rf /)" `whoami`');
  assert.ok(quoted.startsWith("'") && quoted.endsWith("'"));
  assert.ok(!quoted.includes('"$(rm') || quoted.startsWith("'"));

  // 5) 空 apiKey / 空桥接环境变量不抹除旧配置 + promote 预写 package.json 通过 validatePublishPackage
  const root = mkdtempSync(join(tmpdir(), 'radar-hard-'));
  const wbRoot = join(root, 'workbench');
  mkdirSync(wbRoot, { recursive: true });
  const stateFile = join(root, '.radar-state.json');
  const apiCfgFile = join(root, '.radar-api.json');
  const bridgeFile = join(root, '.agy-bridge.json');
  try {
    saveLocalApiConfig({ provider: 'deepseek', apiKey: 'sk-keep-me-123456', model: 'deepseek-chat' }, apiCfgFile);
    const updatedApi = saveLocalApiConfig({ provider: 'deepseek', apiKey: '', model: 'deepseek-reasoner' }, apiCfgFile);
    assert.equal(updatedApi.configured, true);
    assert.equal(updatedApi.keyHint, 'sk-k***3456');

    syncAgyBridge(bridgeFile, { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:50000', ANTIGRAVITY_CSRF_TOKEN: 'secret-tok', HOME: root });
    const afterEmpty = syncAgyBridge(bridgeFile, { HOME: root });
    assert.equal(afterEmpty.hasLs, true);

    const promoted = promoteCandidate({ candidate: makeValidCandidate(), durationTier: 'T2', wbRoot, stateFile });
    const pkg = JSON.parse(readFileSync(join(promoted.topic.dir, '交付包', 'package.json'), 'utf8'));
    const val = validatePublishPackage(pkg);
    assert.equal(val.ok, true, `package.json 校验失败：${val.errors.join('；')}`);
    assert.ok(existsSync(promoted.files.lockedEvidencePath), '立项必须同步冻结 文案/locked-evidence.json');
    const lockedSnap = JSON.parse(readFileSync(promoted.files.lockedEvidencePath, 'utf8'));
    assert.ok(lockedSnap.lockedCount >= 1);
    assert.equal(lockedSnap.facts[0].locked, true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('14. T1–T4 2.0 叙事架构：T4 零预告直入过 OB06、T3 六大模型动态第 2 幕 + 中场钩子、T2 先果后因 + 紧凑4幕 + 双模态、自动推荐与硬天花板', () => {
  const baseCand = makeValidCandidate({ trackId: 'ai-tech', narrativeType: 'ledger' });

  // 1) T4 零预告直入通过 OB06 黑名单，并支持 3–5 章动态可变
  const t4_3 = buildScriptBeatsForTier(baseCand, 'T4', { chapterCount: 3 });
  const t4_5 = buildScriptBeatsForTier(baseCand, 'T4', { chapterCount: 5 });
  assert.equal(t4_3.length, 5); // 现场直入 + 3 章 + 终章
  assert.equal(t4_5.length, 7); // 现场直入 + 5 章 + 终章
  assert.equal(t4_3[0].writablePoint.includes('预告 3 个'), false);
  assert.equal(checkOpeningBlacklist(t4_3[0].writablePoint).ok, true);

  // 2) T3 第 2 幕按 6 大叙事模型动态变阵：仅 process 走时间线，其余走专属打法，且第 3 幕均含中场翻盘钩子
  for (const nType of ['ledger', 'contrast', 'rule', 'identity', 'cost', 'process']) {
    const beats = buildScriptBeatsForTier({ ...baseCand, narrativeType: nType }, 'T3');
    assert.equal(beats.length, 6);
    if (nType === 'process') {
      assert.ok(beats[1].act.includes('时间线'));
    } else {
      assert.equal(beats[1].act.includes('时间线'), false, `${nType} 不应在第 2 幕死锁时间线`);
    }
    assert.ok(beats[2].act.includes('中场翻盘钩子') && beats[2].writablePoint.includes('中场翻盘钩子'));
  }

  // 3) T2 先果后因 + 紧凑 4 幕 + 双模态收束（不硬凑 3 条避坑口诀）
  const t2Tech = buildScriptBeatsForTier(baseCand, 'T2');
  assert.equal(t2Tech.length, 5);
  assert.ok(t2Tech[1].act.includes('横向参照对比'), 'T2 第 2 幕应先亮硬结果与横向对比');
  assert.ok(t2Tech[2].act.includes('降维拆机制'), 'T2 第 3 幕再降维拆机制');
  assert.ok(t2Tech[4].act.includes('产业验证锚点'));
  assert.equal(t2Tech[4].writablePoint.includes('3 条自查/避坑'), false);

  const t2Compact = buildScriptBeatsForTier(baseCand, 'T2', { compact: true });
  assert.equal(t2Compact.length, 4, 'T2 compact 模式应自动合并为紧凑 4 幕');

  const t2Health = buildScriptBeatsForTier({ ...baseCand, trackId: 'health-body' }, 'T2');
  assert.ok(t2Health[4].act.includes('消费检验标尺'));

  // 4) T1 第 3 拍为命门/代价反转，非免责护栏弹窗
  const t1 = buildScriptBeatsForTier(baseCand, 'T1');
  assert.equal(t1.length, 4);
  assert.ok(t1[2].act.includes('命门'));
  assert.equal(t1[2].act.includes('边界护栏'), false);

  // 5) recommendDurationTier 4 维打分 + 三条硬天花板 + 存量/增量证据账本
  const thinCand = makeValidCandidate({
    factClaims: [{ factId: 'F01', claim: '仅1条锚点 45%', anchors: ['45%'], sourceUrl: 'https://example.org/only1', epistemicGrade: 'primary_doc' }],
    academicBackbone: [],
    hotTrigger: { title: '突发热点', url: 'https://example.org/only1' },
    sourceUrl: 'https://example.org/only1',
    missingEvidenceNote: '',
  });
  const thinRec = recommendDurationTier(thinCand);
  assert.equal(thinRec.tier, 'T1', '独立信源 <3 条应触发硬天花板封顶 T1');
  assert.ok(thinRec.minAdditionalSources >= 2);

  const richCand = makeValidCandidate({
    trackId: 'ai-tech',
    narrativeType: 'ledger',
    timelinessMode: 'evergreen',
    missingEvidenceNote: '',
    factClaims: Array.from({ length: 7 }, (_, i) => ({
      factId: `F0${i + 1}`,
      claim: `核实事实 ${i + 1}：实测 ${100 + i * 10}%`,
      anchors: [`${100 + i * 10}%`],
      sourceUrl: `https://example.org/fact-${i + 1}`,
      epistemicGrade: 'primary_doc',
    })),
    academicBackbone: [
      { title: 'Paper 1', publisher: 'Nature', year: '2025', url: 'https://nature.com/p1' },
      { title: 'Paper 2', publisher: 'Science', year: '2026', url: 'https://science.org/p2' },
    ],
  });
  const richRec = recommendDurationTier(richCand);
  assert.equal(richRec.tier, 'T3');
  assert.ok(richRec.verifiedSourceCount >= 7);
  assert.equal(richRec.academicCount, 2);
  assert.ok(richRec.reason.includes('立即固化') && richRec.reason.includes('增补'));

  const gapRec = recommendDurationTier({ ...richCand, missingEvidenceNote: '尚缺第三方实验室原始检测报告' });
  assert.equal(gapRec.tier, 'T2', '存在核心证据缺口应自动保守降 1 档');
});
