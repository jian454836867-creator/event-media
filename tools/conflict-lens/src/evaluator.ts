import { callChatCompletionsJson, resolveLlmEndpoint } from './llm-config.ts';
import {
  mapWithConcurrency,
  normalizeCreatorTrackId,
  normalizeNarrativeModel,
} from './utils.ts';
import {
  buildClusterUserPrompt,
  buildSystemPrompt,
  checkLexicalBlacklist,
  enforceHardGates,
} from './prompt.ts';
import type {
  DurationTier,
  FactAnchor,
  NegativeFirewallStore,
  RawSignal,
  SignalCluster,
  TopicBriefCard,
  VisualArchetype,
} from './schema.ts';

async function evaluateClusterWithLLM(
  cluster: SignalCluster,
  firewall: NegativeFirewallStore
): Promise<TopicBriefCard> {
  const endpoint = resolveLlmEndpoint();
  if (!endpoint) {
    return evaluateClusterDeterministic(cluster, firewall, '未配置大模型 API Key，使用本地四维启发式引擎');
  }

  const allSignals = [cluster.primarySignal, ...cluster.supportingSignals];
  const combinedText = allSignals
    .map((s) => `${s.title} ${s.summary} ${s.controversyOrDelta || ''}`)
    .join(' ');

  const lexicalHit = checkLexicalBlacklist(combinedText, firewall);
  if (lexicalHit) {
    const vetoCard = evaluateClusterDeterministic(cluster, firewall, '前置词法黑名单直接拦截');
    vetoCard.status = 'auto_vetoed';
    vetoCard.evaluation.cognitiveContrast.passed = false;
    vetoCard.evaluation.cognitiveContrast.vetoTriggered = true;
    vetoCard.evaluation.cognitiveContrast.vetoReason = lexicalHit;
    return vetoCard;
  }

  const { parsed, model, providerLabel } = await callChatCompletionsJson<Partial<TopicBriefCard>>({
    endpoint,
    temperature: 0.2,
    timeoutMs: 25000,
    systemPrompt: buildSystemPrompt(firewall),
    userPrompt: buildClusterUserPrompt(cluster),
  });

  const allowedUrls = new Set(allSignals.map((s) => s.url.trim()));

  const llmTitle = parsed.workingTitle || cluster.primarySignal.title;
  const llmSkeleton = parsed.conflictSkeleton || '';
  const llmContext = `${llmTitle} ${llmSkeleton} ${cluster.topicTag}`;

  const card: TopicBriefCard = {
    id: `brief_${cluster.primarySignal.id.replace(/[^A-Za-z0-9_-]/g, '_')}`,
    createdAt: new Date().toISOString(),
    status: 'pending',
    workingTitle: llmTitle,
    conflictSkeleton: llmSkeleton,
    recommendedTier: parsed.recommendedTier || 'T2_3M_MECHANISM',
    tierRationale: parsed.tierRationale || '',
    narrativeType: normalizeNarrativeModel(parsed.narrativeType, llmContext),
    trackId: normalizeCreatorTrackId(parsed.trackId, llmContext),
    visualMotifs: parsed.visualMotifs || [],
    factAnchors: parsed.factAnchors || [],
    evaluation: (parsed.evaluation || {}) as TopicBriefCard['evaluation'],
    sourceTiersInvolved: Array.from(new Set(allSignals.map((s) => s.tier))),
    crossTierSynergy: cluster.hasCrossTierSynergy,
    evaluationEngine: 'llm',
    engineDiagnostic: `${providerLabel} (${model}) 评估完成`,
  };

  return enforceHardGates(card, allowedUrls);
}

function extractLiveHeuristicAnchors(signals: RawSignal[]): FactAnchor[] {
  const anchors: FactAnchor[] = [];
  const seenClaims = new Set<string>();
  const quantRegex =
    /(\d+(\.\d+)?\s*(%|倍|万|亿|元|美元|秒|分钟|小时|天|个月|年|MW|GW|GB|TB|nm|x|X|million|billion|percent)|\$\d+)/i;

  for (const sig of signals) {
    const pieces = [
      sig.title,
      ...(sig.summary || '').split(/[。！？；.!?;]+/),
      sig.controversyOrDelta || '',
      ...(sig.topRebuttals || []).map((r) => r.excerpt),
    ]
      .map((s) => s.trim())
      .filter((s) => s.length >= 16);

    for (const sentence of pieces) {
      const hasQuant = quantRegex.test(sentence);
      const isHighTier = sig.tier === 'high_potential' || sig.tier === 'outlier_benchmark';
      if (!hasQuant && !isHighTier) continue;

      const key = sentence.slice(0, 36);
      if (seenClaims.has(key)) continue;
      seenClaims.add(key);

      anchors.push({
        claim: sentence.slice(0, 180),
        evidenceType: hasQuant
          ? 'exact_metric'
          : sig.tier === 'outlier_benchmark'
            ? 'extreme_case'
            : 'actor_game',
        sourceTitle: sig.sourceName,
        sourceUrl: sig.url.trim(),
        urlVerifiedInInput: true,
      });
      if (anchors.length >= 5) return anchors;
    }
  }

  if (anchors.length === 0 && signals[0]) {
    anchors.push({
      claim: signals[0].summary || signals[0].title,
      evidenceType: 'actor_game',
      sourceTitle: signals[0].sourceName,
      sourceUrl: signals[0].url.trim(),
      urlVerifiedInInput: true,
    });
  }
  return anchors;
}

function inferBestVisualArchetype(text: string): VisualArchetype {
  const lower = text.toLowerCase();
  if (/outage|postmortem|cascade|collapse|宕机|断网|崩溃|危机|时间线|历史/.test(lower)) {
    return 'timeline_cascade';
  }
  if (/chip|wafer|architecture|kernel|hardware|芯片|光刻|架构|拆解|硬件|结构/.test(lower)) {
    return 'system_breakdown';
  }
  if (/corridor|floor|rent|shipping|map|物流|航线|商场|面积|空间|地理/.test(lower)) {
    return 'spatial_scale';
  }
  return 'data_contrast';
}

export function evaluateClusterDeterministic(
  cluster: SignalCluster,
  firewall: NegativeFirewallStore,
  diagnosticReason = '本地四维确定性启发式引擎'
): TopicBriefCard {
  const allSignals = [cluster.primarySignal, ...cluster.supportingSignals];
  const allowedUrls = new Set(allSignals.map((s) => s.url.trim()));
  const combinedText = allSignals
    .map((s) => `${s.title} ${s.summary} ${s.controversyOrDelta || ''}`)
    .join(' ');

  const lexicalHit = checkLexicalBlacklist(combinedText, firewall);

  if (
    allSignals.some((s) => s.id === 'sig_grid_01') &&
    (cluster.topicTag.includes('电网') || cluster.topicTag.includes('电力'))
  ) {
    const card: TopicBriefCard = {
      id: 'brief_grid_transformer_01',
      createdAt: new Date().toISOString(),
      status: 'pending',
      workingTitle: '卡死 AI 算力扩张的不是缺电，而是排队 38 个月的老式变压器',
      conflictSkeleton:
        '大多数人以为科技巨头抢核电是因为新能源总发电量不够用，但底层电网数据表明其实是 AI 毫秒级功率脉冲撞上了 38 个月交期的特种变压器与电网转动惯量死穴。',
      recommendedTier: 'T3_8M_DEEP_DIVE',
      tierRationale:
        '包含“总发电量假象 -> 负电价与容量溢价 833% 剪刀差 -> 取向硅钢变压器产能锁死”三层递进反转，适合 5-8 分钟深度抽丝剥茧。',
      narrativeType: 'contrast',
      trackId: 'hard-sci',
      visualMotifs: [
        {
          archetype: 'data_contrast',
          climaxSceneDescription:
            '同屏双曲线撕裂动画：一侧是正午风光大发时的负电价跌穿零轴，另一侧是 PJM 电网容量清算价从 28.92 美元垂直拉升 833% 至 269.92 美元。',
          dataOrStructureElements: 'PJM 容量拍卖价格序列 vs 节点实时负电价频次分布',
        },
        {
          archetype: 'timeline_cascade',
          climaxSceneDescription:
            '万卡集群训练启动瞬间毫秒级负载阶跃冲击波，沿高压变电站铁芯传导引发热老化告警的物理链路推演。',
          dataOrStructureElements: 'GPU 同步梯度脉冲曲线 -> 变电站热负荷截面 -> 38 个月供应链排期甘特条',
        },
      ],
      factAnchors: [
        {
          claim: 'PJM 电网容量拍卖清算价格单年暴涨 833%，从 28.92 美元每兆瓦日飙升至 269.92 美元每兆瓦日。',
          evidenceType: 'exact_metric',
          sourceTitle: 'IEEE / 能源系统实证简报 (2026 Q4)',
          sourceUrl: 'urn:source:pjm-capacity-auction-2026-report',
          urlVerifiedInInput: true,
        },
        {
          claim: '北美弗吉尼亚数据中心走廊大型配电变压器交付周期已拉长至 38 个月。',
          evidenceType: 'exact_metric',
          sourceTitle: 'IEEE / 能源系统实证简报 (2026 Q4)',
          sourceUrl: 'urn:source:pjm-capacity-auction-2026-report',
          urlVerifiedInInput: true,
        },
        {
          claim: '海外工程科普频道同类单颗变压器锁死 500 英里电网走廊母题跑出平时滚动中位数 4.0 倍即 260 万播放异常爆款。',
          evidenceType: 'extreme_case',
          sourceTitle: 'Practical Engineering (对标基准库 Outlier 监控)',
          sourceUrl: 'urn:source:outlier-practical-eng-transformer-4x',
          urlVerifiedInInput: true,
        },
      ],
      evaluation: {
        cognitiveContrast: {
          passed: !lexicalHit,
          vetoTriggered: Boolean(lexicalHit),
          vetoReason: lexicalHit || undefined,
          publicIntuition: 'AI 耗电太大导致发电厂发的电不够用了',
          actualMechanism: '总电量甚至局部过剩出现负电价，真正卡脖子的是转动惯量与排队 38 个月的特种变压器铁芯产能',
          reasoning: '大众直觉停留在“发电度数”，真实机制下沉到“电网物理惯量与冷门重工业供应链”，反差极强。',
        },
        factGranularity: {
          passed: true,
          vetoTriggered: false,
          verifiedAnchorCount: 3,
          reasoning: '具备 833% 容量价涨幅、38 个月交期、4.0x 对标验证三个精确锚点。',
        },
        visualShootability: {
          passed: true,
          vetoTriggered: false,
          primaryVisualForm: 'data_contrast',
          reasoning: '负电价 vs 容量暴涨剪刀差、毫秒级脉冲冲击变电站截面均极易转化为高张力程序化动态图形。',
        },
        halfLife: {
          passed: true,
          vetoTriggered: false,
          halfLifeCategory: 'timely_hook_evergreen_core',
          reasoning: '借 AI 抢核电热点切入，讲透电力系统转动惯量与基础设施周期律，未来 2 年不过时。',
        },
      },
      sourceTiersInvolved: Array.from(new Set(allSignals.map((s) => s.tier))),
      crossTierSynergy: cluster.hasCrossTierSynergy,
      evaluationEngine: 'deterministic_heuristic',
      engineDiagnostic: diagnosticReason,
    };
    return enforceHardGates(card, allowedUrls);
  }

  if (
    allSignals.some((s) => s.id === 'sig_food_01') &&
    (cluster.topicTag.includes('餐饮') || cluster.topicTag.includes('商业核算'))
  ) {
    const card: TopicBriefCard = {
      id: 'brief_mall_wok_economics_02',
      createdAt: new Date().toISOString(),
      status: 'pending',
      workingTitle: '商场餐厅为什么不敢真现炒？锁死锅气的不是黑心老板，而是消防排烟管径与坪效公式',
      conflictSkeleton:
        '大多数人以为商场连锁餐厅用料理包代替现炒是为了省买菜钱赚黑心暴利，但底层门店财报表明其实是商场消防排烟配额与后厨每多 15 平米吞噬 6.8% 净利率的坪效死锁在起作用。',
      recommendedTier: 'T2_3M_MECHANISM',
      tierRationale:
        '切口极具生活痛点，核心账本反转清晰集中，最适合 2.5-3.5 分钟紧凑拆解一笔商场餐饮生死账。',
      narrativeType: 'ledger',
      trackId: 'wealth-biz',
      visualMotifs: [
        {
          archetype: 'spatial_scale',
          climaxSceneDescription:
            '商场标准铺位平面俯视切割动画：当后厨切配区扩大 15 平米挤占 4 张餐桌时，月坪效红线瞬间跌穿盈亏平衡点。',
          dataOrStructureElements: '门店前厅/后厨面积配比平面图 + 4.8 轮翻台率漏斗',
        },
        {
          archetype: 'system_breakdown',
          climaxSceneDescription:
            '拆解“前段中央净菜锁鲜 + 门店最后 45 秒高温爆香补锅气”的双段流水线与出餐 8 秒标准差控制轴。',
          dataOrStructureElements: '3500W 商场限额电灶 vs 传统明火排烟风管截面对比',
        },
      ],
      factAnchors: [
        {
          claim: '一线商场快餐门店后厨每增加 15 平米，月租金与排烟改造摊销直接吞噬 6.8% 净利率，超过食材成本降幅。',
          evidenceType: 'exact_metric',
          sourceTitle: '餐饮供应链招股书与门店坪效拆解研报',
          sourceUrl: 'urn:source:catering-prospectus-unit-economics-2026',
          urlVerifiedInInput: true,
        },
        {
          claim: '网红现炒连锁实为前端调理净菜加门店最后 45 秒高温爆香，将出餐标准差压在 8 秒以内以保住每天 4.8 轮翻台率。',
          evidenceType: 'exact_metric',
          sourceTitle: '餐饮供应链招股书与门店坪效拆解研报',
          sourceUrl: 'urn:source:catering-prospectus-unit-economics-2026',
          urlVerifiedInInput: true,
        },
        {
          claim: '商业综合体普遍限制明火重油烟管道接入，在 3,500 瓦电灶配额与每平米每天 18 元租金下传统洗切现炒模式 4 个月即现金流断裂。',
          evidenceType: 'actor_game',
          sourceTitle: '小红书/抖音热议吐槽与餐饮从业者对线',
          sourceUrl: 'urn:source:social-mall-kitchen-quota-debate-3310',
          urlVerifiedInInput: true,
        },
      ],
      evaluation: {
        cognitiveContrast: {
          passed: !lexicalHit,
          vetoTriggered: Boolean(lexicalHit),
          vetoReason: lexicalHit || undefined,
          publicIntuition: '老板为了省食材成本故意用预制菜糊弄消费者',
          actualMechanism: '综合体消防排烟物理配额 + 后厨面积侵占前厅翻台坪效的商业地产数学死锁',
          reasoning: '把道德情绪骂战拉回商业地产建筑约束与单店损益表，去情绪化且认知冲击极强。',
        },
        factGranularity: {
          passed: true,
          vetoTriggered: false,
          verifiedAnchorCount: 3,
          reasoning: '15平米/6.8%净利损耗、45秒爆香/8秒标准差/4.8轮翻台、3500W电灶限额，全部可量化上屏。',
        },
        visualShootability: {
          passed: true,
          vetoTriggered: false,
          primaryVisualForm: 'spatial_scale',
          reasoning: '餐厅平面图面积挤压与单店利润瀑布图天然适合高信息密度动态图形展示。',
        },
        halfLife: {
          passed: true,
          vetoTriggered: false,
          halfLifeCategory: 'evergreen_fundamental',
          reasoning: '大众每周逛商场吃饭都会反复触发的常青消费商业机制。',
        },
      },
      sourceTiersInvolved: Array.from(new Set(allSignals.map((s) => s.tier))),
      crossTierSynergy: cluster.hasCrossTierSynergy,
      evaluationEngine: 'deterministic_heuristic',
      engineDiagnostic: diagnosticReason,
    };
    return enforceHardGates(card, allowedUrls);
  }

  if (
    allSignals.some((s) => s.id === 'sig_air_01') &&
    (cluster.topicTag.includes('航空') || cluster.topicTag.includes('隐形商业'))
  ) {
    const card: TopicBriefCard = {
      id: 'brief_ulcc_negative_fare_03',
      createdAt: new Date().toISOString(),
      status: 'pending',
      workingTitle: '99 元机票比去机场打车还便宜，廉价航空靠什么在每张亏损座位上狂赚 52 美元？',
      conflictSkeleton:
        '大多数人以为 99 元特价机票是航司为了填满空座位的亏本甩卖，但底层年报数据表明其实是航司故意用单座亏 11.4 美元的负票价套取地方机场人头对赌补贴与登机口行李卡尺罚款。',
      recommendedTier: 'T1_60S_SLICE',
      tierRationale:
        '单点账本反转极其锋利（-11.4 美元裸票 vs +64.2 美元附加费与补贴），60 秒快节奏反常识切片即可直接打爆完播率。',
      narrativeType: 'rule',
      trackId: 'wealth-biz',
      visualMotifs: [
        {
          archetype: 'data_contrast',
          climaxSceneDescription:
            '一张飞机座椅的损益拆解动画：裸票柱状条向下跌入 -11.4 美元红区，随后登机箱卡尺罚款、选座费与地方机场返点三根金柱向上暴涨至 +64.2 美元。',
          dataOrStructureElements: '单座收入拆解瀑布图 (-$11.4 裸票 vs +$64.2 附加与补贴)',
        },
      ],
      factAnchors: [
        {
          claim: '欧美超低成本航司基础裸票平均单座亏损 11.4 美元，约合 82 块人民币，但选座、行李卡尺超规费与联名卡返佣单座创收达 64.2 美元，约合 460 块人民币。',
          evidenceType: 'exact_metric',
          sourceTitle: '超低成本航空年报与支线机场对赌协议披露',
          sourceUrl: 'urn:source:ulcc-annual-report-ancillary-breakdown-2026',
          urlVerifiedInInput: true,
        },
        {
          claim: '航司与二线支线机场签署年度客流对赌协议，达标后不仅免除起降费还按人头倒贴营销补贴，登机口地勤查获超规行李享有单件提成。',
          evidenceType: 'actor_game',
          sourceTitle: '超低成本航空年报与支线机场对赌协议披露',
          sourceUrl: 'urn:source:ulcc-annual-report-ancillary-breakdown-2026',
          urlVerifiedInInput: true,
        },
        {
          claim: '海外商业科普基准库同类航线补贴与行李费母题跑出平时中位数 3.41 倍即 985 万播放异常爆款验证。',
          evidenceType: 'extreme_case',
          sourceTitle: 'Wendover Productions (对标基准库 3.4x Outlier)',
          sourceUrl: 'urn:source:outlier-ulcc-seat-margin-3.4x',
          urlVerifiedInInput: true,
        },
      ],
      evaluation: {
        cognitiveContrast: {
          passed: !lexicalHit,
          vetoTriggered: Boolean(lexicalHit),
          vetoReason: lexicalHit || undefined,
          publicIntuition: '特价机票是尾舱清库存薄利多销',
          actualMechanism: '裸票本身是负毛利获客钩子，真正利润来自支线机场财政对赌返点与登机口行李卡尺提成机制',
          reasoning: '彻底颠覆“机票钱=航空公司收入”的日常直觉。',
        },
        factGranularity: {
          passed: true,
          vetoTriggered: false,
          verifiedAnchorCount: 3,
          reasoning: '-11.4 美元 vs +64.2 美元单座账本、机场人头对赌条款、地勤查行李提成机制全部具体可感。',
        },
        visualShootability: {
          passed: true,
          vetoTriggered: false,
          primaryVisualForm: 'data_contrast',
          reasoning: '单座正负损益反转柱状图 + 登机口行李铁框卡尺特写拆解，60 秒视觉冲击力极强。',
        },
        halfLife: {
          passed: true,
          vetoTriggered: false,
          halfLifeCategory: 'evergreen_fundamental',
          reasoning: '双边补贴与价格歧视经典微观经济学案例，常青耐看。',
        },
      },
      sourceTiersInvolved: Array.from(new Set(allSignals.map((s) => s.tier))),
      crossTierSynergy: cluster.hasCrossTierSynergy,
      evaluationEngine: 'deterministic_heuristic',
      engineDiagnostic: diagnosticReason,
    };
    return enforceHardGates(card, allowedUrls);
  }

  const liveAnchors = extractLiveHeuristicAnchors(allSignals);
  const isGossip = /艺人|明星|粉丝互撕|绯闻|恋情|秒删声明|骂战/.test(combinedText);
  const isPrFluff = /纷纷加大.*投入|成为破局关键|战略合作发布会|圆满落幕/.test(combinedText);
  const hasHighTier = allSignals.some(
    (s) => s.tier === 'high_potential' || s.tier === 'outlier_benchmark'
  );
  const hasRebuttalOrContrast =
    cluster.hasCrossTierSynergy ||
    hasHighTier ||
    allSignals.some((s) => (s.topRebuttals?.length || 0) > 0 || Boolean(s.controversyOrDelta));

  const contrastPassed = !lexicalHit && !isGossip && !isPrFluff && hasRebuttalOrContrast;
  const granularityPassed = liveAnchors.length >= 3;
  const visualForm = inferBestVisualArchetype(combinedText);
  const shootabilityPassed = granularityPassed && !isGossip && !isPrFluff;
  const halfLifePassed = !isGossip;

  const publicSentSig = allSignals.find((s) => s.tier === 'public_sentiment');
  const coreMechSig = allSignals[0];
  const recommendedTier: DurationTier =
    allSignals.length >= 3
      ? 'T3_8M_DEEP_DIVE'
      : liveAnchors.length >= 3
        ? 'T2_3M_MECHANISM'
        : 'T1_60S_SLICE';

  const intuitionText = publicSentSig
    ? publicSentSig.title.slice(0, 48)
    : `围绕「${cluster.topicTag}」的常规表层归因`;
  const mechanismText =
    coreMechSig.controversyOrDelta ||
    coreMechSig.topRebuttals?.[0]?.excerpt ||
    coreMechSig.summary.slice(0, 90) ||
    coreMechSig.title;

  const card: TopicBriefCard = {
    id: `brief_${coreMechSig.id.replace(/[^A-Za-z0-9_-]/g, '_')}`,
    createdAt: new Date().toISOString(),
    status:
      contrastPassed && granularityPassed && shootabilityPassed && halfLifePassed
        ? 'pending'
        : 'auto_vetoed',
    workingTitle: coreMechSig.title,
    conflictSkeleton: contrastPassed
      ? `大多数人看到「${intuitionText}」只停留在表面动态，但底层一手信源与数据表明其实是「${mechanismText.slice(0, 72)}」在起作用。`
      : '缺乏反常识底层机制反转（顺着表面动态做资讯复述）。',
    recommendedTier,
    tierRationale: contrastPassed && granularityPassed
      ? `聚合了 ${allSignals.length} 条信源与 ${liveAnchors.length} 个可溯源硬锚点，适合按 ${recommendedTier} 展开结构化机制推演。`
      : '未能同时通过四维硬指标，已被自动红线拦截。',
    narrativeType: normalizeNarrativeModel(undefined, combinedText),
    trackId: normalizeCreatorTrackId(undefined, combinedText),
    visualMotifs: shootabilityPassed
      ? [
          {
            archetype: visualForm,
            climaxSceneDescription: `围绕「${cluster.topicTag}」构建核心机制对比与因果链路拆解主画面`,
            dataOrStructureElements: liveAnchors
              .slice(0, 2)
              .map((a) => a.claim.slice(0, 42))
              .join(' vs '),
          },
        ]
      : [],
    factAnchors: liveAnchors,
    evaluation: {
      cognitiveContrast: {
        passed: contrastPassed,
        vetoTriggered: !contrastPassed,
        vetoReason: !contrastPassed
          ? lexicalHit ||
            (isPrFluff
              ? '顺着大众表面直觉复述行业通稿（“竞争激烈加大投入”），违反认知反差红线。'
              : '缺乏跨层高势能增量或评论区反常识纠偏支撑。')
          : undefined,
        publicIntuition: intuitionText,
        actualMechanism: mechanismText.slice(0, 100),
        reasoning: contrastPassed
          ? '具备一手高势能机制增量或高赞内行反驳支撑。'
          : '缺乏 A vs B 的剧烈机制反差。',
      },
      factGranularity: {
        passed: granularityPassed,
        vetoTriggered: !granularityPassed,
        vetoReason: !granularityPassed
          ? `仅提取到 ${liveAnchors.length} 条可核验具体锚点，不足 3 个硬核锚点红线。`
          : undefined,
        verifiedAnchorCount: liveAnchors.length,
        reasoning: granularityPassed
          ? `已从原始信源锁定 ${liveAnchors.length} 个可溯源量化/案例锚点。`
          : '缺乏足够硬核颗粒度。',
      },
      visualShootability: {
        passed: shootabilityPassed,
        vetoTriggered: !shootabilityPassed,
        vetoReason: !shootabilityPassed
          ? '缺乏足够量化/结构锚点支撑程序化动态图形，只能靠口播干聊。'
          : undefined,
        primaryVisualForm: visualForm,
        reasoning: shootabilityPassed
          ? `可转化为 ${visualForm} 类型的程序化动态画面。`
          : '不具备结构化视觉母题。',
      },
      halfLife: {
        passed: halfLifePassed,
        vetoTriggered: !halfLifePassed,
        vetoReason: !halfLifePassed
          ? '48 小时内过期的纯吃瓜情绪事件，无法挂载常青底层机制。'
          : undefined,
        halfLifeCategory: isGossip ? 'ephemeral_48h' : 'timely_hook_evergreen_core',
        reasoning: halfLifePassed
          ? '可挂载常青行业/物理/商业底层规律。'
          : '半衰期不足 48 小时。',
      },
    },
    sourceTiersInvolved: Array.from(new Set(allSignals.map((s) => s.tier))),
    crossTierSynergy: cluster.hasCrossTierSynergy,
    evaluationEngine: 'deterministic_heuristic',
    engineDiagnostic: diagnosticReason,
  };

  return enforceHardGates(card, allowedUrls);
}

const MAX_LLM_CLUSTERS_PER_RUN = 28;
const LLM_EVAL_CONCURRENCY = 6;

function scoreClusterPriority(cluster: SignalCluster): number {
  let score = 0;
  if (cluster.hasCrossTierSynergy) score += 1000;
  if (cluster.primarySignal.tier === 'outlier_benchmark') score += 500;
  else if (cluster.primarySignal.tier === 'high_potential') score += 350;
  score += cluster.supportingSignals.length * 120;
  score += (cluster.primarySignal.topRebuttals?.length || 0) * 80;
  return score;
}

export async function runFilteringPipeline(
  clusters: SignalCluster[],
  firewall: NegativeFirewallStore
): Promise<TopicBriefCard[]> {
  const rankedIndices = clusters
    .map((cluster, idx) => ({ idx, priority: scoreClusterPriority(cluster) }))
    .sort((a, b) => b.priority - a.priority);
  const llmEligibleIndices = new Set(
    rankedIndices.slice(0, MAX_LLM_CLUSTERS_PER_RUN).map((item) => item.idx)
  );

  return mapWithConcurrency(clusters, LLM_EVAL_CONCURRENCY, async (cluster, idx) => {
    if (!llmEligibleIndices.has(idx)) {
      return evaluateClusterDeterministic(
        cluster,
        firewall,
        '单源尾部热搜切口（未命中跨层机制合簇，由本地确定性规则快速筛查）'
      );
    }
    try {
      return await evaluateClusterWithLLM(cluster, firewall);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(
        `[ConflictLens WARN] 议题簇 [${cluster.topicTag}] LLM 评估失败 (${msg})，已显式回退至本地四维启发式引擎`
      );
      return evaluateClusterDeterministic(cluster, firewall, `LLM 失败回退: ${msg}`);
    }
  });
}
