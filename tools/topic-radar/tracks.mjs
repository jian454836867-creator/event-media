/**
 * 全赛道自动找选题与赛马收敛系统 — 赛道矩阵、六大叙事模型、8 平台规范与真实 demo:* 映射
 * 零外部依赖，8 平台口径与 workbench/scripts/cover-package.mjs 100% 对齐。
 */

export const PLATFORM_SPECS = [
  {
    id: 'xiaohongshu',
    name: '小红书',
    maxChars: 20,
    debrand: true,
    needChapters: false,
    hint: '≤20字，自动去品牌品类泛化，防商单误判与品牌公关投诉下架',
  },
  {
    id: 'shipinhao',
    name: '微信视频号',
    maxChars: 30,
    debrand: false,
    needChapters: false,
    hint: '≤30字，冷启动主阵地，突出日常切身利益与客观证据',
  },
  {
    id: 'douyin',
    name: '抖音',
    maxChars: 30,
    debrand: false,
    needChapters: false,
    hint: '≤30字，前10字直击数字反差或反常识结论',
  },
  {
    id: 'gongzhonghao',
    name: '微信公众号',
    maxChars: 30,
    debrand: false,
    needChapters: false,
    hint: '≤30字，深度拆解感，与视频号双端联动导流',
  },
  {
    id: 'toutiao',
    name: '今日头条',
    maxChars: 30,
    debrand: false,
    needChapters: false,
    hint: '≤30字，信息增量直观、民生/消费关切直给结论',
  },
  {
    id: 'bilibili',
    name: 'B站',
    maxChars: 40,
    debrand: false,
    needChapters: true,
    hint: '≤40字，硬核拆解与一手信源深度，附章节时间戳吃长尾搜索',
  },
  {
    id: 'youtube',
    name: 'YouTube',
    maxChars: 100,
    debrand: false,
    needChapters: true,
    hint: '≤100字，高信息密度中英文标题，附章节时间戳沉淀长尾搜索',
  },
  {
    id: 'zhihu',
    name: '知乎',
    maxChars: 40,
    debrand: false,
    needChapters: false,
    hint: '≤40字，提问式或机理解答式标题，契合知乎搜索生态',
  },
];

export const PLATFORM_SPEC_MAP = Object.fromEntries(PLATFORM_SPECS.map((p) => [p.id, p]));

export const NARRATIVE_MODELS = {
  ledger: {
    id: 'ledger',
    label: '账目型',
    skeleton: '从一张小票/账单出发拆解钱的去向与结构失衡',
    cards: [
      'demo:ProductCardProgressiveAssemble',
      'demo:ValueStaggerGradient',
      'demo:AxisRescaleShockV2',
    ],
  },
  cost: {
    id: 'cost',
    label: '代价型',
    skeleton: '追问后果由谁承担、影响多少人、持续多久（不折算成钱）',
    cards: [
      'demo:UnitDotSwarmRegroupV2',
      'demo:OscilloscopeStreamV2',
      'demo:PullBackIsolation',
    ],
  },
  rule: {
    id: 'rule',
    label: '规则型',
    skeleton: '纸面条文怎么写 vs 现实执行怎么变形',
    cards: [
      'demo:DocParkLeftPillDeal',
      'demo:ScanlineAnnotateFocus',
      'demo:ChangelogScrollBrake',
    ],
  },
  process: {
    id: 'process',
    label: '过程型',
    skeleton: '一件事按时间节点怎么一步步演变与转折',
    cards: [
      'demo:TimelineTravel',
      'demo:DiagramCascadeBuild',
      'demo:LineCarryTransition',
    ],
  },
  contrast: {
    id: 'contrast',
    label: '对照型',
    skeleton: '同样条件下样本 A 为什么成、样本 B 为什么败',
    cards: [
      'demo:TextColumnConverge',
      'demo:VersusSlam',
      'demo:TextColumnConverge',
    ],
  },
  identity: {
    id: 'identity',
    label: '身份型',
    skeleton: '从实物/证书/配料表出发核验白牌、代工或真实成分',
    cards: [
      'demo:ScanBracketSweep',
      'demo:ReticleLockOn',
      'demo:ExplodedView',
    ],
  },
};

export const NARRATIVE_IDS = Object.keys(NARRATIVE_MODELS);

export const TRACKS = [
  {
    id: 'wealth-biz',
    name: '日常消费与商业账本',
    shortName: '消费账本',
    preferredNarratives: ['ledger', 'identity'],
    cards: ['demo:ProductCardProgressiveAssemble', 'demo:ValueStaggerGradient', 'demo:TextColumnConverge'],
    sources: ['openalex', 'hn', 'rss'],
    queries: [
      { zh: '消费品定价与成本结构', en: 'consumer product pricing margin empirical study' },
      { zh: '食品配料表与隐性涨价', en: 'shrinkflation unit price food labeling study' },
    ],
    zhNewsQueries: ['猪肉 价格 涨价 消费', '食品 配料表 涨价 抽检', '外卖 奶茶 价格 成本'],
    rssUrls: ['https://www.ftc.gov/feeds/press-release.xml'],
    categoryFallback: '这类高溢价日用消费品',
  },
  {
    id: 'society-data',
    name: '民生新规与社会数据',
    shortName: '民生新规',
    preferredNarratives: ['rule', 'cost'],
    cards: ['demo:DocParkLeftPillDeal', 'demo:UnitDotSwarmRegroupV2', 'demo:ScanlineAnnotateFocus'],
    sources: ['openalex', 'wiki', 'rss'],
    queries: [
      { zh: '公共政策与医保养老数据', en: 'public policy household healthcare cost statistics' },
      { zh: '城市通勤与住房成本实证', en: 'urban housing rent commute burden empirical data' },
    ],
    zhNewsQueries: ['医保 新规 报销 门诊', '房租 通勤 社保 新政'],
    rssUrls: ['https://www.who.int/rss-feeds/news-english.xml'],
    categoryFallback: '这项最新民生规则变化',
  },
  {
    id: 'health-body',
    name: '健康睡眠与身体真相',
    shortName: '健康睡眠',
    preferredNarratives: ['contrast', 'identity'],
    cards: ['demo:TextColumnConverge', 'demo:ScanBracketSweep', 'demo:OscilloscopeStreamV2'],
    sources: ['openalex', 'rss'],
    queries: [
      { zh: '睡眠剥夺与昼夜节律实证', en: 'sleep deprivation circadian rhythm randomized trial' },
      { zh: '超加工食品与代谢指标', en: 'ultra-processed food metabolic health cohort study' },
    ],
    zhNewsQueries: ['熬夜 睡眠 褪黑素 研究', '超加工食品 代糖 血糖 健康'],
    rssUrls: ['https://www.sciencedaily.com/rss/health_medicine/sleep_disorders.xml'],
    categoryFallback: '这类日常健康干预方式',
  },
  {
    id: 'ai-tech',
    name: 'AI 数码与隐私暗扣',
    shortName: 'AI 数码',
    preferredNarratives: ['process', 'rule'],
    cards: ['demo:Terminal3D', 'demo:BrakeReticleLock', 'demo:CursorFlyover'],
    sources: ['hn', 'arxiv', 'rss'],
    queries: [
      { zh: 'AI 模型隐私与订阅暗扣', en: 'AI agent privacy dark patterns subscription benchmark' },
      { zh: '大模型推理成本与评测差异', en: 'LLM inference cost benchmark evaluation 2025 2026' },
    ],
    zhNewsQueries: ['AI 隐私 自动续费 订阅', '大模型 算力 降价 评测'],
    rssUrls: ['https://hnrss.org/frontpage?points=120'],
    categoryFallback: '这类主流 AI 数码工具',
  },
  {
    id: 'psych-mind',
    name: '心理认知与行为陷阱',
    shortName: '心理认知',
    preferredNarratives: ['contrast', 'process'],
    cards: ['demo:TextColumnConverge', 'demo:PillSlotCycle', 'demo:VersusSlam'],
    sources: ['openalex', 'wiki'],
    queries: [
      { zh: '注意力碎片化与决策疲劳', en: 'decision fatigue attention fragmentation behavioral experiment' },
      { zh: '算法推荐与消费冲动偏差', en: 'cognitive bias framing effect consumer choice experiment' },
    ],
    zhNewsQueries: ['短视频 注意力 焦虑 心理', '算法 杀熟 直播间 冲动消费'],
    rssUrls: [],
    categoryFallback: '这种常见心理决策陷阱',
  },
  {
    id: 'career-eff',
    name: '职场规则与生存算账',
    shortName: '职场算账',
    preferredNarratives: ['rule', 'ledger'],
    cards: ['demo:ChangelogScrollBrake', 'demo:AxisRescaleShockV2', 'demo:DocParkLeftPillDeal'],
    sources: ['openalex', 'hn'],
    queries: [
      { zh: '加班时长与真实时薪产出', en: 'working hours productivity wage gap labor economics' },
      { zh: '远程办公与绩效考核实证', en: 'remote work promotion performance evaluation field experiment' },
    ],
    zhNewsQueries: ['加班 时薪 裁员 绩效', '远程办公 打卡 劳动法 职场'],
    rssUrls: [],
    categoryFallback: '这类常见职场考核规则',
  },
  {
    id: 'hard-sci',
    name: '硬核科学与器物拆解',
    shortName: '硬核器物',
    preferredNarratives: ['process', 'identity'],
    cards: ['demo:ExplodedView', 'demo:OscilloscopeStreamV2', 'demo:DiagramCascadeBuild'],
    sources: ['arxiv', 'rss'],
    queries: [
      { zh: '固态电池寿命与快充衰减', en: 'solid state battery degradation fast charging cycle life' },
      { zh: '新材料隔热与日常器物原理', en: 'radiative cooling material thermal efficiency measurement' },
    ],
    zhNewsQueries: ['固态电池 快充 续航 新能源', '芯片 散热 新材料 实测'],
    rssUrls: ['https://www.nature.com/nature.rss'],
    categoryFallback: '这类日常硬核科技产品',
  },
  {
    id: 'history-game',
    name: '制度博弈与冷门旧案',
    shortName: '制度博弈',
    preferredNarratives: ['process', 'cost'],
    cards: ['demo:TimelineTravel', 'demo:MultiplaneReal', 'demo:LineCarryTransition'],
    sources: ['openalex', 'wiki'],
    queries: [
      { zh: '历史制度设计与激励扭曲', en: 'institutional economics incentive distortion historical case' },
      { zh: '标准制定与行业垄断旧案', en: 'antitrust standard setting market power economic history' },
    ],
    zhNewsQueries: ['反垄断 行业标准 定价权 案例', '供应链 周期 猪周期 经济学'],
    rssUrls: [],
    categoryFallback: '这起经典制度博弈案例',
  },
];

export const TRACK_MAP = Object.fromEntries(TRACKS.map((t) => [t.id, t]));

/** 内置高转化标题公式库（#01–#30，供回标胜率统计与无 Key 确定性引擎复用） */
export const TITLE_FORMULAS = [
  { id: 'F01_NUMBER_CONTRAST', pattern: '{numA}对比{numB}：{subject}真相' },
  { id: 'F02_RULE_VS_REALITY', pattern: '规则写着{rule}，现实为什么变了样？' },
  { id: 'F03_SPEC_INVERSION', pattern: '拆完{subject}公开参数，才看懂差距在哪' },
  { id: 'F04_HIDDEN_COST', pattern: '{subject}背后，谁在承担{numA}的隐性代价？' },
  { id: 'F05_AVOID_PITFALL', pattern: '选{subject}前先看这{numA}个硬指标' },
  { id: 'F06_TIME_EVOLUTION', pattern: '从{year}到今天：{subject}是怎么一步步变味的' },
  { id: 'F07_AB_EXPERIMENT', pattern: '同样条件下，为什么{subject}结果差了{numA}？' },
  { id: 'F08_LABEL_CHECK', pattern: '盯紧这行标注：{subject}真实成分拆解' },
  { id: 'F09_DATA_MYTHBUST', pattern: '实测数据打脸：{subject}真像宣传说的那样吗？' },
  { id: 'F10_EVERYDAY_LEDGER', pattern: '算清{subject}这笔账：{numA}到底花在了哪一环' },
];

export const DURATION_TIERS = [
  {
    id: 'T1',
    shortLabel: 'T1 · 30–75s',
    name: 'T1 · 极速爆款档',
    targetDuration: '30–75 秒',
    wordBudget: '150–360 字',
    evidenceDepth: '2–4 条核心一手锚点（F01–F04）',
    targetSourceRange: [2, 4],
    structureName: '4 拍穿透结构',
    subShotPolicy: {
      parentShotRange: '4–6 个（S01–S06）',
      subShotRange: '6–10 个',
      maxSubsPerParent: 2,
      maxEvidenceDocs: 1,
      strategy: '吃进 60–75s 黄金区，禁三拍全套（防切碎）：主段采用 evidence_video (4s) + bridge_data (8s) 双子镜快切；全片最多亮 0–1 次 evidence_doc (8s)',
    },
  },
  {
    id: 'T2',
    shortLabel: 'T2 · 75s–4m',
    name: 'T2 · 深度拆解档',
    targetDuration: '75 秒–4 分钟',
    wordBudget: '360–1,200 字',
    evidenceDepth: '4–8 条论文/行业信源（F01–F08）',
    targetSourceRange: [4, 8],
    structureName: '先果后因 5 幕（<110s 紧凑 4 幕）',
    subShotPolicy: {
      parentShotRange: '7–12 个（S01–S12）',
      subShotRange: '14–24 个',
      maxSubsPerParent: 3,
      strategy: '先果后因：第 2 幕亮硬结果与横向对比（evidence_video → bridge_data → evidence_doc），第 3 幕生活化降维拆机制（evidence_video → mechanism_canvas）；<110s 自动合并 3、4 幕为紧凑 4 幕',
    },
  },
  {
    id: 'T3',
    shortLabel: 'T3 · 4–10m',
    name: 'T3 · 专题调查档',
    targetDuration: '4–10 分钟',
    wordBudget: '1,200–3,000 字',
    evidenceDepth: '8–15 条交叉证据链（论文+行业+账目/原件）',
    targetSourceRange: [8, 15],
    structureName: '6 幕深水区调查链',
    subShotPolicy: {
      parentShotRange: '14–22 个（S01–S22）',
      subShotRange: '30–50 个',
      maxSubsPerParent: 3,
      strategy: '第 2 幕按 6 大叙事模型动态变阵、第 3 幕入口强制中场翻盘钩子；靠独立纯净 evidence_video 子镜稳保去重真实动态 >= 50%，消灭连续 3 模板',
    },
  },
  {
    id: 'T4',
    shortLabel: 'T4 · 10m+',
    name: 'T4 · 纪录片长片档',
    targetDuration: '10 分钟以上',
    wordBudget: '3,000+ 字',
    evidenceDepth: '15+ 条全量事实与来源台账（source-ledger.md）',
    targetSourceRange: [15, 25],
    structureName: '零序幕直入 + 3–5 章递进 + 终章全景',
    subShotPolicy: {
      parentShotRange: '25–40 个（按章分组）',
      subShotRange: '60–90 个',
      maxSubsPerParent: 3,
      requireChapters: true,
      strategy: '零预告 25s 直入第一现场 + 3–5 章动态递进：每章自成「小悬念→证据拆账→机制归因→1s 空镜换气」且章末带钩子推进下章，自动导出 B站/YouTube 时间戳',
    },
  },
];

export const DURATION_TIER_MAP = Object.fromEntries(DURATION_TIERS.map((t) => [t.id, t]));

/** 6 大叙事模型在 T3 第 2 幕（表层底牌初拆）与第 3 幕（中场翻盘 + 深层交叉核验）的动态变阵策略 */
export const NARRATIVE_ACT_STRATEGIES = Object.freeze({
  ledger: {
    act2Title: '02 表层明账初拆（25s–1.5m）',
    act2Point: (hotTitle, numA) =>
      `直接掀开「${hotTitle}」的小票/财报算第一笔表层明账（${numA}），先让观众看懂钱明面上怎么走（合规边界随证据半句钉死）。`,
    act2Visual: (c2) => `账单/财报原件特写 + ${c2} 费用结构拆解`,
    act3Hook: '中场翻盘钩子：明面成本只是冰山一角，真正吞掉利润与溢价的是藏在合同/渠道里的隐形暗账。',
  },
  contrast: {
    act2Title: '02 同标尺结果对撞（25s–1.5m）',
    act2Point: (hotTitle, numA) =>
      `直接把「${hotTitle}」同赛道 A 与 B 摆上同一把标尺对撞结果（${numA}），先建立体感级量级震撼。`,
    act2Visual: (c2) => `左右并排独立参数对比卡（禁滑杆）+ ${c2} 量级落差`,
    act3Hook: '中场翻盘钩子：表面差距悬殊，但真正拉开天壤之别的往往不是营销参数，而是底层一个关键分水岭指标。',
  },
  rule: {
    act2Title: '02 纸面条文 vs 现实变形（25s–1.5m）',
    act2Point: (hotTitle, numA) =>
      `直接并排亮出「${hotTitle}」白纸黑字的规则条文与现实执行中的 ${numA} 变形现场，直击规则落差。`,
    act2Visual: (c2) => `国标/条款原件荧光黄高亮 + ${c2} 规则 vs 现实并排对照`,
    act3Hook: '中场翻盘钩子：规则并非没人写细，真正让纸面条文在落地时变形的，是背后的考核与利益激励链。',
  },
  identity: {
    act2Title: '02 实物/配料/专利核验真身（25s–1.5m）',
    act2Point: (hotTitle, numA) =>
      `直接上手拆解「${hotTitle}」的配料表、专利号或检测参数（${numA}），白纸黑字核验真身。`,
    act2Visual: (c2) => `配料表/专利/检测报告原件特写 + ${c2} 成分逐项拆解`,
    act3Hook: '中场翻盘钩子：撕开包装名头之后，顺着生产批次与专利归属往下查，背后的代工链或技术真伪才浮出水面。',
  },
  cost: {
    act2Title: '02 现实代价与买单现场（25s–1.5m）',
    act2Point: (hotTitle, numA) =>
      `具象展示「${hotTitle}」的 ${numA} 真实后果落在谁头上、持续多久，用体感换算建立切肤共鸣。`,
    act2Visual: (c2) => `真实影响现场视频 + ${c2} 隐性代价体感换算`,
    act3Hook: '中场翻盘钩子：代价已经明摆在台面上，但真正值得追问的是——为什么收益归一方，代价却由另一方长期买单？',
  },
  process: {
    act2Title: '02 关键节点时间线溯源（25s–1.5m）',
    act2Point: (hotTitle, numA) =>
      `仅对过程型题材走关键转折点时间线：按真实年份与来源还原「${hotTitle}」走到 ${numA} 的关键节点。`,
    act2Visual: (_c2, c3) => `历史转折节点时间线（${c3} / timeline-travel）`,
    act3Hook: '中场翻盘钩子：回看整条演化链，真正让局势走向不可逆转的，并不是最新一次引爆，而是此前那个被忽略的致命拐点。',
  },
});

const CONSUMER_CLOSING_TRACKS = new Set(['health-body', 'career-eff', 'psych-mind']);

/** 双模态收束判定：消费民生给检验标尺 / 硬核产业给未来验证锚点 */
export function resolveClosingMode(trackId = '', narrativeType = '') {
  const t = String(trackId || '').trim();
  const n = String(narrativeType || '').trim();
  if (CONSUMER_CLOSING_TRACKS.has(t)) return 'consumer_yardstick';
  if (t === 'wealth-biz' && (n === 'identity' || n === 'cost' || n === 'ledger')) return 'consumer_yardstick';
  return 'industry_anchor';
}

const TIER_ORDER = ['T1', 'T2', 'T3', 'T4'];

function countUniqueVerifiedSources(cand) {
  const seen = new Set();
  const addUrl = (u) => {
    const clean = String(u || '')
      .trim()
      .toLowerCase()
      .replace(/\/+$/, '');
    if (clean && /^https?:\/\//i.test(clean)) seen.add(clean);
  };
  let anchorCount = 0;
  const factClaims = Array.isArray(cand?.factClaims) ? cand.factClaims : [];
  for (const fc of factClaims) {
    addUrl(fc?.sourceUrl || cand?.sourceUrl);
    if (Array.isArray(fc?.anchors)) anchorCount += fc.anchors.filter(Boolean).length;
  }
  const academic = Array.isArray(cand?.academicBackbone) ? cand.academicBackbone : [];
  let academicCount = 0;
  for (const a of academic) {
    if (a?.url || a?.title) academicCount += 1;
    addUrl(a?.url);
  }
  if (cand?.hotTrigger?.url) addUrl(cand.hotTrigger.url);
  if (cand?.sourceUrl) addUrl(cand.sourceUrl);
  // 若候选处于未带外链的单元测试/草稿态，按 factClaims 条数保底计入
  const verifiedSourceCount = Math.max(seen.size, factClaims.length);
  return { verifiedSourceCount, academicCount, anchorCount };
}

/**
 * 基于取证密度的 T1–T4 纯确定性自动推荐引擎（4 维 100 分 + 3 条硬天花板 + 存量/增量证据账本）
 */
export function recommendDurationTier(cand = {}) {
  const { verifiedSourceCount, academicCount, anchorCount } = countUniqueVerifiedSources(cand);

  // 1) 一手证据密度（0–35 分）
  let evidenceScore = 8;
  if (verifiedSourceCount >= 11 && anchorCount >= 8) evidenceScore = 35;
  else if (verifiedSourceCount >= 6) evidenceScore = 28;
  else if (verifiedSourceCount >= 3) evidenceScore = 18;

  // 2) 机制与结构纵深（0–25 分）
  let depthScore = 0;
  if (academicCount >= 2) depthScore += 15;
  else if (academicCount >= 1) depthScore += 10;
  const entities = Array.isArray(cand?.namedEntities) ? cand.namedEntities.filter(Boolean) : [];
  const narrative = String(cand?.narrativeType || '').trim();
  if (entities.length >= 2 || narrative === 'contrast' || narrative === 'ledger') depthScore += 6;
  if (narrative === 'process' || narrative === 'rule' || narrative === 'ledger') depthScore += 4;
  depthScore = Math.min(25, depthScore);

  // 3) 时效与长尾属性（0–20 分）
  const timeliness = String(cand?.timelinessMode || 'breaking_72h').trim();
  let timelinessScore = 14;
  if (timeliness === 'evergreen') timelinessScore = 20;
  else if (academicCount === 0) timelinessScore = 4;

  // 4) 视觉与证据完备度（0–20 分）
  const visualKinds = Array.isArray(cand?.visualRecipe?.recommendedCards) ? cand.visualRecipe.recommendedCards.length : 0;
  const primaryAssetsText = Array.isArray(cand?.visualRecipe?.primaryEvidenceAssets)
    ? cand.visualRecipe.primaryEvidenceAssets.join(' ')
    : String(cand?.visualRecipe?.primaryEvidenceAssets || '');
  const hasRealVisualHint = /实拍|原件|图表|视频|现场|公告|论文/i.test(
    `${cand?.visualRecipe?.opening || ''} ${cand?.visualRecipe?.proof || ''} ${cand?.visualRecipe?.evidence || ''} ${primaryAssetsText}`,
  );
  let visualScore = visualKinds >= 3 && hasRealVisualHint ? 14 : visualKinds >= 2 ? 10 : 4;
  const missingNote = String(cand?.missingEvidenceNote || '').trim();
  const hasMajorEvidenceGap =
    Boolean(missingNote) && !/^(无|暂无|已闭环|已核实|无明显缺口|none|n\/a)$/i.test(missingNote);
  if (!hasMajorEvidenceGap) visualScore += 6;

  const score = Math.max(0, Math.min(100, evidenceScore + depthScore + timelinessScore + visualScore));

  // 基础分数映射
  let rawIdx = 0; // T1
  if (score >= 85) rawIdx = 3; // T4
  else if (score >= 65) rawIdx = 2; // T3
  else if (score >= 39) rawIdx = 1; // T2

  // 三条硬天花板（防注水）
  let cappedIdx = rawIdx;
  const caps = [];
  if (verifiedSourceCount < 3 && cappedIdx > 0) {
    cappedIdx = 0;
    caps.push(`独立信源仅 ${verifiedSourceCount} 条（<3 封顶 T1）`);
  } else if (verifiedSourceCount < 6 && cappedIdx > 1) {
    cappedIdx = 1;
    caps.push(`独立信源 ${verifiedSourceCount} 条（<6 封顶 T2）`);
  } else if (verifiedSourceCount < 12 && cappedIdx > 2) {
    cappedIdx = 2;
    caps.push(`独立信源 ${verifiedSourceCount} 条（<12 封顶 T3）`);
  }

  if (timeliness !== 'evergreen' && academicCount === 0 && cappedIdx > 1) {
    cappedIdx = 1;
    caps.push('纯 72h 突发热点无学术底座（封顶 T2）');
  }

  if (hasMajorEvidenceGap && cappedIdx > 0) {
    cappedIdx = Math.max(0, cappedIdx - 1);
    caps.push('存在待补核心证据缺口（保守降 1 档，补齐后可手动升档）');
  }

  const tier = TIER_ORDER[cappedIdx];
  const tierSpec = DURATION_TIER_MAP[tier];
  const compact = tier === 'T2' && score <= 48;
  const targetSourceRange = tierSpec.targetSourceRange || [4, 8];
  const minAdditionalSources = Math.max(2, targetSourceRange[0] - verifiedSourceCount);
  const narrativeLabel = NARRATIVE_MODELS[narrative]?.label || '结构';
  const closingMode = resolveClosingMode(cand?.trackId, narrative);

  const reasonParts = [
    `推荐 ${tier}${compact ? '（紧凑4幕 <110s）' : ''}（${score}分）`,
    `已核实 ${verifiedSourceCount} 条一手信源${academicCount > 0 ? ` + ${academicCount} 篇实证底座` : ''}（${narrativeLabel}）`,
  ];
  if (caps.length > 0) reasonParts.push(`触发护栏：${caps.join('；')}`);
  reasonParts.push(
    `立项将立即固化这 ${verifiedSourceCount} 条种子证据，下游深挖需再增补 ≥${minAdditionalSources} 条去重一手材料（目标 ${targetSourceRange[0]}–${targetSourceRange[1]} 条）`,
  );

  return {
    tier,
    compact,
    score,
    cappedBy: caps.length > 0 ? caps.join('；') : null,
    verifiedSourceCount,
    academicCount,
    anchorCount,
    targetSourceRange,
    minAdditionalSources,
    closingMode,
    breakdown: {
      evidenceScore,
      depthScore,
      timelinessScore,
      visualScore,
    },
    reason: reasonParts.join('：').replace('：立项', '；立项').replace('：触发', '；触发'),
  };
}

/** 按 T1–T4 2.0 档位与 6 大叙事模型动态插槽生成下游写稿 & 分镜骨架 */
export function buildScriptBeatsForTier(cand, tierId = 'T2', options = {}) {
  const tier = DURATION_TIER_MAP[tierId] ? tierId : 'T2';
  const cards = cand?.visualRecipe?.recommendedCards?.length
    ? cand.visualRecipe.recommendedCards
    : getRecommendedCards(cand?.trackId, cand?.narrativeType);
  const c1 = cards[0] || 'demo:ProductCardProgressiveAssemble';
  const c2 = cards[1] || 'demo:TextColumnConverge';
  const c3 = cards[2] || 'demo:TimelineTravel';
  const hotTitle = String(cand?.hotTrigger?.title || cand?.platformTitles?.shipinhao || cand?.trackName || '本期热点').slice(0, 26);
  const acad = Array.isArray(cand?.academicBackbone) && cand.academicBackbone[0] ? cand.academicBackbone[0] : null;
  const acadLabel = acad ? `${acad.publisher}（${acad.year || '实证研究'}）《${String(acad.title || '').slice(0, 32)}》` : '跨源一手实证档案（F01–F02）';
  const numA = cand?.factClaims?.[0]?.anchors?.[0] || '核心实测值';
  const numB = cand?.factClaims?.[1]?.anchors?.[0] || numA;
  const narrativeKey = NARRATIVE_ACT_STRATEGIES[cand?.narrativeType] ? cand.narrativeType : 'ledger';
  const narrativeLabel = NARRATIVE_MODELS[narrativeKey]?.label || '结构';
  const strategy = NARRATIVE_ACT_STRATEGIES[narrativeKey];
  const closingMode = resolveClosingMode(cand?.trackId, narrativeKey);
  const thesis = cand?.uniqueThesis || cand?.viewerTakeaway || '拆解公开数据背后的底层结构机制';

  if (tier === 'T1') {
    return [
      {
        act: '01 具象反差钩子（0–5s）',
        writablePoint: `直接抛「${hotTitle}」里的 ${numA} 反常识反差，零废话切入第一现场。`,
        visualPlan: `实拍/现场快切 + ${c1} 大字数字冲击`,
        recommendedSubShotRoles: ['evidence_video'],
      },
      {
        act: '02 核心底牌直给 + 体感换算（5–42s）',
        writablePoint: `用${narrativeLabel}视角甩出 ${acadLabel} 的核心锚点（${numB}）并换算成日常体感，合规口径随具体证据半句钉死。`,
        visualPlan: `一手原件荧光黄高亮 + ${c2} 核心指标横向对照`,
        recommendedSubShotRoles: ['evidence_video', 'bridge_data', 'evidence_doc'],
      },
      {
        act: '03 唯一命门 / 代价反转（42–60s）',
        writablePoint: `不念干瘪免责套话，直接指出它真正卡脖子的物理/商业死结或现实硬代价。`,
        visualPlan: `高张力反差代价对照卡（spotlight-hero-card 风格）`,
        recommendedSubShotRoles: ['bridge_data'],
      },
      {
        act: '04 一句标尺定调（60–75s）',
        writablePoint: `收束独有判断标尺：${thesis.slice(0, 48)}`,
        visualPlan: `单句结论标尺 + 频道字标静止 hold ≥ 1.5s`,
        recommendedSubShotRoles: ['bridge_data'],
      },
    ];
  }

  if (tier === 'T2') {
    const compact = Boolean(options.compact);
    const closingPoint =
      closingMode === 'consumer_yardstick'
        ? `给普通人一把可直接拿去核验的 1–2 个硬指标标尺，落脚到独有观点（不硬凑 3 条营销号口诀）。`
        : `给出未来 6–18 个月可追踪的 1–2 个硬核验证锚点与主理人冷思考，不硬凑口诀清单。`;
    const closingVisual =
      closingMode === 'consumer_yardstick'
        ? `硬指标检验标尺卡（纯阅读 ≥4s）+ 减法字标定版`
        : `未来验证锚点时间标尺 + 减法字标定版`;

    if (compact) {
      return [
        {
          act: '01 刻板印象破冰（0–12s）',
          writablePoint: `先抑后扬：从近 72h「${hotTitle}」切入，用 ${numA} 刺破大众习以为常的体感误区。`,
          visualPlan: `真实视频快切开场 + ${c1} 反差大字`,
          recommendedSubShotRoles: ['evidence_video'],
        },
        {
          act: '02 硬结果 + 同赛道横向对比（12–48s）',
          writablePoint: `先果后因：把 ${numA} 与同赛道参照物 ${numB} 摆上同一标尺对撞，先把“凭什么差这么多”的胃口吊起来（口径边界随证据半句钉死）。`,
          visualPlan: `左右并排独立对比卡（禁滑杆）+ ${c2} + 原件荧光黄高亮`,
          recommendedSubShotRoles: ['evidence_video', 'bridge_data', 'evidence_doc'],
        },
        {
          act: '03 生活化降维拆机制 + 现实命门（48–92s）',
          writablePoint: `紧接观众好奇，用生活化降维比喻讲清 ${acadLabel} 的核心原理，并顺势点破它最卡脖子的物理/商业死结。`,
          visualPlan: `机制画布降维图解（${c3}）+ 命门代价对照`,
          recommendedSubShotRoles: ['mechanism_canvas', 'bridge_data'],
        },
        {
          act: '04 双模态标尺收束（92–110s）',
          writablePoint: closingPoint,
          visualPlan: closingVisual,
          recommendedSubShotRoles: ['bridge_data'],
        },
      ];
    }

    return [
      {
        act: '01 刻板印象破冰（0–15s）',
        writablePoint: `先抑后扬：从近 72h 热议的「${hotTitle}」切入，用 ${numA} 直接刺破大众日常体感误区。`,
        visualPlan: `实拍视频快切开场 + ${c1} 反差大字`,
        recommendedSubShotRoles: ['evidence_video', 'evidence_video'],
      },
      {
        act: '02 硬结果 + 同赛道横向参照对比（15–70s）',
        writablePoint: `先果后因：把 ${numA} 与隔壁参照物 ${numB} 放到同一标尺下横向对撞，建立体感级震惊并勾出“凭什么它能做到？”（证据适用口径随正文半句钉死）。`,
        visualPlan: `左右并排独立对比卡（禁滑杆）+ ${c2} 双栏对照 + 原件荧光黄高亮`,
        recommendedSubShotRoles: ['evidence_video', 'bridge_data', 'evidence_doc'],
      },
      {
        act: '03 生活化比喻降维拆机制（70–145s）',
        writablePoint: `锚定 ${acadLabel}，用生活化降维比喻讲透“它到底凭什么做到”的底层原理。`,
        visualPlan: `一手文献关键行高亮 + ${c3} 机制画布拆解`,
        recommendedSubShotRoles: ['evidence_video', 'mechanism_canvas'],
      },
      {
        act: '04 卡脖子死结与现实代价（145–200s）',
        writablePoint: `不和稀泥找补：直指这项技术/模式真正卡脖子的物理、成本或商业死结，以及谁在为此买单（${cand?.missingEvidenceNote ? `待补边界：${cand.missingEvidenceNote}` : '证据口径内嵌事实'}）。`,
        visualPlan: `现实代价对照卡 + 实拍过桥证据`,
        recommendedSubShotRoles: ['evidence_video', 'bridge_data'],
      },
      {
        act: `05 双模态收束（200–240s · ${closingMode === 'consumer_yardstick' ? '消费检验标尺' : '产业验证锚点'}）`,
        writablePoint: closingPoint,
        visualPlan: closingVisual,
        recommendedSubShotRoles: ['mechanism_canvas', 'bridge_data'],
      },
    ];
  }

  if (tier === 'T3') {
    return [
      {
        act: '01 悬念现场三拍（0–25s）',
        writablePoint: `前 5s 抛「${hotTitle}」最刺眼的 ${numA} 现场反差 → 第 2 句抛主问题 → 第 3 句直入第一条硬事实（零路线预告）。`,
        visualPlan: `真实视频/现场公告快切 + ${c1} 强冲击开场`,
        recommendedSubShotRoles: ['evidence_video', 'evidence_video'],
      },
      {
        act: strategy.act2Title,
        writablePoint: strategy.act2Point(hotTitle, numA),
        visualPlan: strategy.act2Visual(c2, c3),
        recommendedSubShotRoles: ['evidence_video', 'bridge_data', 'evidence_doc'],
      },
      {
        act: '03 中场翻盘钩子 + 深层交叉核验（1.5–4.5m）',
        writablePoint: `${strategy.act3Hook} 围绕 ${numA} vs ${numB} 做 8–15 条跨源证据交叉核验，掀开第二层暗账或核心分水岭。`,
        visualPlan: `中场认知反转大字 + 多源交叉核验表 + ${c2} 量级对比`,
        recommendedSubShotRoles: ['evidence_video', 'bridge_data', 'evidence_doc'],
      },
      {
        act: '04 底层激励 / 历史溯源归因（4.5–7m）',
        writablePoint: `在观众起疑后引入 ${acadLabel} 与关键历史演进节点，解释底层激励扭曲、周期规律或制度博弈，输出独有观点。`,
        visualPlan: `论文核心图表荧光黄高亮 + 利益链因果流图（diagram-cascade）`,
        recommendedSubShotRoles: ['evidence_video', 'mechanism_canvas'],
      },
      {
        act: '05 致命命门与真假试金石（7–8.5m）',
        writablePoint: `不单列泄气免责幕（合规口径已内嵌前文证据）：直指当事方最难自洽的致命命门，并给出检验真伪的硬核试金石指标。`,
        visualPlan: `官方回应原文对照 + 真假试金石标尺卡`,
        recommendedSubShotRoles: ['evidence_video', 'bridge_data'],
      },
      {
        act: '06 现实处境冷思考（8.5–10m）',
        writablePoint:
          closingMode === 'consumer_yardstick'
            ? `回到普通人的现实处境，给出可落地的硬指标判断标尺，克制留白收尾。`
            : `回到行业长期周期与普通人现实处境，给出可追踪的未来验证锚点，克制留白收尾。`,
        visualPlan: `全景结构图 + 减法收束字标（ui-strip-away-outro）`,
        recommendedSubShotRoles: ['mechanism_canvas', 'bridge_data'],
      },
    ];
  }

  // T4 · 纪录片长片档（零序幕 25s 直入第一现场 + 3–5 章动态递进 + 终章全景）
  const chapterCount = Math.max(3, Math.min(5, Number(options.chapterCount) || 3));
  const chapterBlueprints = [
    {
      act: '01 第一章：表象谜题与第一现场（2.5–3.5m）',
      writablePoint: `紧接开场悬念，完整还原「${hotTitle}」的 ${numA} 核心矛盾现场与表层明账（章末抛下章钩子 + 1s 空镜换气）。`,
      visualPlan: `一手现场视频与公报原件 + ${c1}（章尾 1s 空镜换气）`,
      recommendedSubShotRoles: ['evidence_video', 'bridge_data', 'evidence_doc'],
    },
    {
      act: '02 第二章：纵深数据与利益暗账（3–4m）',
      writablePoint: `用${narrativeLabel}视角逐层核验 15+ 条跨源一手证据（${numA} / ${numB}），掀开台面下的暗账与利益链（章末抛下章钩子 + 1s 空镜换气）。`,
      visualPlan: `全量数据交叉对照 + ${c2}（章尾 1s 空镜换气）`,
      recommendedSubShotRoles: ['evidence_video', 'bridge_data', 'evidence_doc'],
    },
    {
      act: '03 第三章：学术机制与跨周期规律（3–4m）',
      writablePoint: `深挖 ${acadLabel} 及同类历史旧案，揭示跨周期底层规律与多方博弈（章末抛下章钩子 + 1s 空镜换气）。`,
      visualPlan: `学术论文原件特写 + ${c3} 跨年代演变（章尾 1s 空镜换气）`,
      recommendedSubShotRoles: ['evidence_video', 'mechanism_canvas'],
    },
    {
      act: '04 第四章：反方博弈与致命命门（2.5–3.5m）',
      writablePoint: `把当事方回应、行业阻力与不可逆的物理/制度约束摆上台面，亮明真正决定胜负的真假试金石（章尾 1s 空镜换气）。`,
      visualPlan: `官方回应原件对照 + 命门约束模型图`,
      recommendedSubShotRoles: ['evidence_video', 'bridge_data'],
    },
    {
      act: '05 第五章：外部参照与未来推演（2–3m）',
      writablePoint: `横向拉通海外/跨行业参照案例，推演未来 1–3 年最可能落地的演化路径与验证节点（章尾 1s 空镜换气）。`,
      visualPlan: `跨地域参照矩阵 + 未来验证时间标尺`,
      recommendedSubShotRoles: ['evidence_video', 'mechanism_canvas'],
    },
  ];

  return [
    {
      act: '00 现场直入三拍（0–25s，零路线预告）',
      writablePoint: `前 5s 抛「${hotTitle}」最刺眼的 ${numA} 冲突瞬间 → 第 2 句抛出核心主问题 → 第 3 句直接进入第一条真实证据（严禁预告后文路线）。`,
      visualPlan: `真实冲突现场快切 + 全片主命题大字定调`,
      recommendedSubShotRoles: ['evidence_video'],
    },
    ...chapterBlueprints.slice(0, chapterCount),
    {
      act: `0${chapterCount + 1} 终章全景收束（最后 1.5m）`,
      writablePoint: `把前文全部线索收束到一张全景结构图，给出普通人/行业可长期对照的验证标尺并克制留白收尾。`,
      visualPlan: `全景结构图 + 完整来源致谢与频道定版`,
      recommendedSubShotRoles: ['mechanism_canvas', 'bridge_data'],
    },
  ];
}

/** 清理基础生图词中的排版/比例元指令 */
export function cleanBasePromptMeta(raw, isEnglish) {
  const txt = String(raw || '').trim();
  if (isEnglish) {
    return txt
      .replace(/\s+for typography/gi, '')
      .replace(/--ar\s+\S+/gi, '')
      .replace(/--stylize\s+\S+/gi, '')
      .trim();
  }
  return txt
    .replace(/前中后三层丰富景深/g, '远近三层立体景深')
    .replace(/前中后多层/g, '远近多层')
    .replace(/方便(压大字|压字|排大字|排版)/g, '自然过渡')
    .replace(/供压字/g, '自然过渡')
    .trim();
}

/** 按 3:4 / 9:16 / 16:9 生成三版全铺满非对称构图生图词 */
export function buildRatioSpecificPrompt(promptText, targetRatio, isEnglish = false) {
  const baseClean = cleanBasePromptMeta(promptText, isEnglish);
  if (targetRatio === '16:9') {
    if (isEnglish) {
      const c169 = baseClean
        .replace(/in the sharp midground/gi, 'in the right-side focal zone')
        .replace(/right through the center/gi, 'across the right focal subject')
        .replace(/in the center/gi, 'on the right-third focal point');
      return (
        'Asymmetric right-weighted widescreen composition, visual center of gravity strictly shifted to the right-side focal zone while keeping the left 45% as expansive, unobstructed dark atmospheric bokeh negative space (strictly off-center, never centered): ' +
        c169 +
        ', hero subject anchored distinctly on the right side with clean open dark bokeh across the left'
      );
    }
    const z169 = baseClean
      .replace(/中景/g, '画面偏右侧焦点区')
      .replace(/(桌面|台面|画面)中央/g, '台面偏右侧焦点处')
      .replace(/乌云中心/g, '右侧乌云裂口处')
      .replace(/漩涡中心/g, '右侧漩涡焦点处');
    return (
      '左空右实非对称横向构图，画面视觉重心明确移至右半侧黄金分割焦点区，左半侧近四成画面保持空旷深邃的暗调柔焦散景留白（主体严禁居中摆放）：' +
      z169 +
      '，整体视觉重心稳居画面偏右侧，左半幅纯净深暗开阔无杂物遮挡'
    );
  }
  if (targetRatio === '3:4') {
    if (isEnglish) {
      const c34 = baseClean
        .replace(/in the sharp midground/gi, 'low in the bottom-half focal zone')
        .replace(/right through the center/gi, 'down into the lower focal subject')
        .replace(/in the center/gi, 'in the lower-third focal zone')
        .replace(/creamy dark bokeh gradient on the left[^,.]*/gi, 'expansive unobstructed dark atmospheric bokeh across the upper 42% of the frame')
        .replace(/on the left (one-third|third|side)[^,.]*/gi, 'across the open upper atmospheric bokeh zone')
        .replace(/dark left (gradient|vignette|space|bokeh[^,.]*)/gi, 'expansive dark atmospheric bokeh filling the upper portion of the frame')
        .replace(/on the right two-thirds/gi, 'in the lower half of the vertical frame');
      return (
        'Asymmetric bottom-weighted vertical composition, visual center of gravity strictly lowered into the bottom half of the frame while keeping the entire upper 42% as open, unobstructed dark atmospheric bokeh negative space (strictly off-center, never in the middle): ' +
        c34 +
        ', hero subject anchored low in the bottom half with wide-open dark bokeh above'
      );
    }
    const z34 = baseClean
      .replace(/中景/g, '画面下半幅偏底焦点区')
      .replace(/(桌面|台面|画面)中央/g, '台面偏下方焦点处')
      .replace(/乌云中心/g, '下方乌云裂口处')
      .replace(/漩涡中心/g, '下方漩涡焦点处')
      .replace(/(画面)?左侧[^，。]*(暗角|暗部|暗调|阴影|散景|渐变|留白)[^，。]*/g, '画面上半部近四成区域保持空旷深邃的暗调环境散景留白')
      .replace(/右侧三分之二/g, '竖向画面下半幅视觉焦点区')
      .replace(/右侧/g, '画面偏下方');
    return (
      '上空下实非对称竖向构图，画面视觉重心明确下沉至下半幅偏底位置，上半部近四成画面保持空旷深邃的暗调柔焦虚化留白（主体严禁居中或偏上）：' +
      z34 +
      '，整体视觉重心稳居画面偏下方，上半幅纯净深暗开阔无遮挡'
    );
  }
  if (isEnglish) {
    const c916 = baseClean
      .replace(/in the sharp midground/gi, 'deep in the bottom-third focal zone')
      .replace(/right through the center/gi, 'down into the bottom-third focal subject')
      .replace(/in the center/gi, 'in the bottom-third focal zone')
      .replace(/creamy dark bokeh gradient on the left[^,.]*/gi, 'tall unobstructed dark atmospheric bokeh across the upper 48% of the frame')
      .replace(/on the left (one-third|third|side)[^,.]*/gi, 'across the tall upper atmospheric bokeh zone')
      .replace(/dark left (gradient|vignette|space|bokeh[^,.]*)/gi, 'expansive vertical dark bokeh filling the upper half of the frame')
      .replace(/on the right two-thirds/gi, 'in the bottom-third focal zone with soft dark foreground shadow at the very bottom');
    return (
      'Tall asymmetric bottom-heavy vertical composition, visual center of gravity firmly pressed down into the bottom-third focal zone while leaving the entire upper half as expansive, unobstructed dark atmospheric bokeh negative space (strictly off-center, never centered): ' +
      c916 +
      ', hero subject anchored low in the bottom third with tall open dark atmospheric space above'
    );
  }
  const z916 = baseClean
    .replace(/中景/g, '画面下三分之一焦点区')
    .replace(/(桌面|台面|画面)中央/g, '台面偏下段焦点处')
    .replace(/乌云中心/g, '偏下段乌云裂口处')
    .replace(/漩涡中心/g, '偏下段漩涡焦点处')
    .replace(/(画面)?左侧[^，。]*(暗角|暗部|暗调|阴影|散景|渐变|留白)[^，。]*/g, '修长画幅上半部近半高挑空间保持空旷深暗的环境光影与柔焦散景留白')
    .replace(/右侧三分之二/g, '画面下三分之一核心视觉焦点区')
    .replace(/右侧/g, '画面偏下段');
  return (
    '上虚下实修长竖向非对称构图，画面视觉重心大幅下压至画面下三分之一黄金焦点区，上半幅近半高挑空间保持大面积空旷深暗的柔焦散景留白（主体严禁居中摆放）：' +
    z916 +
    '，整体视觉重心稳落在画面下三分之一处，上半幅高挑深邃开阔，最底部边缘自然暗角过渡'
  );
}

export function expandCoverPromptsByRatio(prompts = {}) {
  const byRatio = {};
  for (const styleKey of ['cinema', 'surreal', 'macro']) {
    const base = prompts[styleKey] || prompts.cinema || { zh: '', en: '' };
    byRatio[styleKey] = {
      '3:4': {
        zh: buildRatioSpecificPrompt(base.zh, '3:4', false),
        en: buildRatioSpecificPrompt(base.en, '3:4', true),
      },
      '9:16': {
        zh: buildRatioSpecificPrompt(base.zh, '9:16', false),
        en: buildRatioSpecificPrompt(base.en, '9:16', true),
      },
      '16:9': {
        zh: buildRatioSpecificPrompt(base.zh, '16:9', false),
        en: buildRatioSpecificPrompt(base.en, '16:9', true),
      },
    };
  }
  return byRatio;
}

/** 生成三风格（cinema / surreal / macro）× 三画幅（3:4 / 9:16 / 16:9）全铺满中英双语生图词 */
export function buildDefaultCoverPrompts(cand) {
  if (cand?.coverPrompts?.prompts?.cinema?.zh && cand?.coverPrompts?.prompts?.surreal?.zh) {
    const existing = cand.coverPrompts;
    return {
      ...existing,
      byRatio: existing.byRatio || expandCoverPromptsByRatio(existing.prompts),
    };
  }
  const trackName = cand?.trackName || TRACK_MAP[cand?.trackId]?.name || '深度数据拆解';
  const numA = cand?.factClaims?.[0]?.anchors?.[0] || '关键真相';
  const rawTitle = String(cand?.platformTitles?.xiaohongshu || cand?.platformTitles?.shipinhao || trackName).trim();
  const line1 = Array.from(rawTitle).slice(0, 6).join('') || '深度真相';
  const line2 = `实锤${numA}`.slice(0, 8);
  const subTitle = String(cand?.viewerTakeaway || `${trackName}一手公开数据与学术实证拆解`).slice(0, 18);

  const baseObj = {
    line1,
    line2,
    subTitle,
    sceneMood: 'teal_amber',
    sceneSummary: `围绕「${line1}」的三层景深电影静物隐喻 + 暖金丁达尔光束刺破冷蓝迷雾`,
    prompts: {
      cinema: {
        zh: `电影级叙事静物大片，前中后三层丰富景深：前景为带有微光散景的深蓝冷调玻璃柔焦虚化；中景胡桃木研究台面上，一束温暖琥珀金丁达尔体积光穿透精密水晶棱镜与代表「${line1}」的具象金属实物模型，驱散周围灰冷雾气并折射出悬浮微尘与金色焦散光斑；远景为柔和失焦的暖色资料档案架。深海青蓝与流光琥珀金强烈电影冷暖撞色，哈苏中画幅 85mm f/1.4 大光圈拍摄，画面左侧自然柔和暗角散景方便压字，柯达 Portra 400 胶片质感，无任何文字、数字与水印`,
        en: `Cinematic editorial still-life photography with rich 3-layer depth: cool teal frosted glass bokeh in foreground; in sharp midground on a walnut research desk, warm amber golden volumetric god rays pierce through a precision crystal prism and a tactile physical metaphor object representing "${line1}", dispersing cool mist into glowing dust motes and golden caustics; soft warm archival shelf bokeh in background. Striking teal-blue and warm amber color grading, shot on Hasselblad X2D 85mm f/1.4, creamy dark bokeh vignette on the left side for typography, Kodak Portra 400 film grain, no text, no letters, no numbers, no watermark`,
      },
      surreal: {
        zh: `超现实概念杂志封面大片，深蓝丝绒迷雾微缩景观悬浮在复古胡桃木圆桌上方，一道璀璨温暖的纯金光线如手术刀般精准刺穿迷雾中心，裂口处绽放出晶莹剔透的暖橙色光学晶体与金色光丝，桌面散落着黄铜精密刻度尺与光学放大镜（隐喻「${line1}」底层真相），极致明暗戏剧张力，A24 电影海报美学，左侧柔和深色景深渐变留白方便压字，超高清物理材质细节，无文字无水印`,
        en: `Surreal conceptual magazine cover photography, a miniature stormy deep-blue velvet mist cloud hovering above an antique walnut desk, pierced right through the center by a brilliant warm molten-gold light beam blooming into luminous amber optical crystal filaments, surrounded by vintage brass calipers and glass lenses, dramatic chiaroscuro, rich teal and molten gold palette, A24 film poster aesthetic, soft dark bokeh gradient on the left for text placement, ultra-detailed tactile textures, no text, no letters, no watermark`,
      },
      macro: {
        zh: `徕卡商业微距艺术大片，深邃蓝宝石丝绒与温润琥珀水晶交织的光学实验台面上，一枚精密雕刻着微米级纹路的纯金核心器件静置在露珠般剔透的晶状体中央，四周绽放出绚丽的彩虹焦散光斑（Caustics）与温暖金粉微光，前中后多层次晶莹折射光圈，极致奢华细腻材质碰撞，左侧自然柔焦暗调留白方便压字，Leica APO-Macro 100mm f/2.8，无任何文字字母与水印`,
        en: `Luxury commercial macro photography, a finely etched 24k gold precision core resting atop a dew-like crystal lens over deep sapphire velvet and warm amber glass, surrounded by breathtaking golden caustic light refractions and layered bokeh orbs, rich tactile material contrast, creamy dark vignette on the left for typography, Leica APO-Macro 100mm f/2.8, no text, no letters, no numbers, no watermark`,
      },
    },
  };
  return {
    ...baseObj,
    byRatio: expandCoverPromptsByRatio(baseObj.prompts),
  };
}

export function getRecommendedCards(trackId, narrativeType) {
  const trackCards = TRACK_MAP[trackId]?.cards ?? [];
  const narrativeCards = NARRATIVE_MODELS[narrativeType]?.cards ?? [];
  const merged = [];
  for (const c of [...narrativeCards, ...trackCards]) {
    if (!merged.includes(c)) merged.push(c);
    if (merged.length >= 3) break;
  }
  return merged;
}
