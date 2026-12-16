import { callChatCompletionsJson, resolveLlmEndpoint } from './llm-config.ts';
import type { RawSignal, SignalCluster, SourceTier } from './schema.ts';

const BILINGUAL_CONCEPT_MAP: Array<{ conceptId: string; label: string; terms: string[] }> = [
  {
    conceptId: 'CONCEPT_GRID_POWER',
    label: '电网容量与算力能耗瓶颈',
    terms: [
      'grid', 'transformer', 'transformers', 'electricity', 'substation', 'pjm', 'megawatt', 'inertia',
      '电网', '变压器', '缺电', '核电', '光伏', '风电', '算力', '负电价', '转动惯量', '变电站',
    ],
  },
  {
    conceptId: 'CONCEPT_RETAIL_UNIT_ECON',
    label: '连锁餐饮与零售单店坪效账本',
    terms: [
      'restaurant', 'kitchen', 'catering', 'mall', 'prefab', 'turnover',
      '餐饮', '现炒', '预制菜', '料理包', '后厨', '商场', '坪效', '翻台率', '排烟', '中央厨房',
    ],
  },
  {
    conceptId: 'CONCEPT_AIRLINE_PRICING',
    label: '航空物流定价与隐形补贴机制',
    terms: [
      'airline', 'airlines', 'flight', 'flights', 'airport', 'fare', 'fares', 'baggage', 'luggage', 'ulcc',
      '航空', '机票', '廉航', '廉价航空', '机场', '起降', '行李', '选座', '航司', '航线',
    ],
  },
  {
    conceptId: 'CONCEPT_SEMICONDUCTOR_MFG',
    label: '半导体光刻与精密制造供应链',
    terms: [
      'semiconductor', 'wafer', 'lithography', 'euv', 'asml', 'tsmc', 'dram', 'nand', 'pellicle',
      '芯片', '半导体', '光刻', '晶圆', '良率', '制程', '封装', '固态硬盘', '防尘薄膜',
    ],
  },
  {
    conceptId: 'CONCEPT_MACRO_DEBT_FX',
    label: '国债汇率与金融清算暗箱',
    terms: [
      'treasury', 'bond', 'currency', 'inflation', 'central bank', 'hedge fund', 'clearing', 'tariff',
      '国债', '汇率', '日元', '通胀', '加息', '央行', '做空', '违约', '关税', '金融危机', '清算',
    ],
  },
  {
    conceptId: 'CONCEPT_PLATFORM_ALGO_TAX',
    label: '平台算法抽成与灰产博弈',
    terms: [
      'algorithm', 'monopoly', 'commission', 'piracy', 'fraud', 'adtech', 'arbitrage',
      '算法', '抽成', '灰产', '盗版', '杀熟', '投流', '反垄断', '风控',
    ],
  },
  {
    conceptId: 'CONCEPT_BIO_EVOLUTION_MED',
    label: '生命演化与医疗临床经济学',
    terms: [
      'evolution', 'genome', 'clinical', 'pharma', 'patent', 'vaccine', 'protein',
      '演化', '进化', '古生物', '基因', '临床', '创新药', '集采', '专利悬崖', '医保',
    ],
  },
  {
    conceptId: 'CONCEPT_INFRA_FAILURE',
    label: '基础设施失效与系统级崩溃复盘',
    terms: [
      'outage', 'postmortem', 'post-mortem', 'bgp', 'dns', 'cascade', 'dam', 'corridor',
      '断网', '宕机', '事故复盘', '大坝', '桥梁', '管网',
    ],
  },
];

const BILINGUAL_SYNSETS: Array<[string, string[]]> = [
  ['syn_transformer', ['transformer', 'transformers', 'substation', '变压器', '变电站', '硅钢']],
  ['syn_grid_inertia', ['grid', 'electricity', 'inertia', 'pjm', '电网', '转动惯量', '负电价', '缺电']],
  ['syn_power_gen', ['nuclear', 'solar', 'wind', '核电', '核电站', '光伏', '风电']],
  ['syn_ai_compute', ['datacenter', 'data center', 'gpu cluster', '数据中心', '算力机房', '万卡集群']],
  ['syn_kitchen_wok', ['kitchen', 'cooking', 'prefab', 'restaurant', '后厨', '现炒', '预制菜', '料理包', '湘菜']],
  ['syn_mall_rent', ['mall', 'rent', 'exhaust', 'turnover', '商场', '租金', '坪效', '排烟', '净利率', '翻台率']],
  ['syn_airline_fare', ['airline', 'airlines', 'flight', 'flights', 'fare', 'fares', 'ulcc', '航空', '航司', '廉价航空', '机票', '裸票']],
  ['syn_airport_sub', ['airport', 'subsidy', 'subsidies', 'secondary airport', '机场', '起降', '补贴', '对赌']],
  ['syn_baggage_fee', ['baggage', 'luggage', 'ancillary', 'sizer', '行李', '登机箱', '卡尺', '选座']],
  ['syn_euv_litho', ['lithography', 'euv', 'pellicle', 'asml', '光刻', '光刻机', '防尘薄膜']],
  ['syn_wafer_yield', ['wafer', 'yield', 'semiconductor', 'fab', '晶圆', '良率', '芯片', '半导体']],
  ['syn_fx_rate', ['currency', 'exchange rate', 'yen', 'carry trade', 'rate hike', '汇率', '日元', '加息', '套利交易']],
  ['syn_tariff_trade', ['tariff', 'tariffs', 'customs duty', 'trade war', '关税', '报关', '贸易壁垒']],
  ['syn_sovereign_bond', ['treasury', 'sovereign bond', 'bond yield', '国债', '美债', '收益率倒挂']],
  ['syn_bgp_dns_outage', ['outage', 'bgp', 'dns', 'postmortem', '宕机', '断网', '路由泄露', '事故复盘']],
];

const EN_STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'why', 'how', 'what', 'when', 'where',
  'are', 'was', 'were', 'have', 'has', 'had', 'not', 'but', 'can', 'will', 'more', 'than',
  'into', 'about', 'over', 'after', 'new', 'most', 'their', 'they', 'you', 'your', 'out',
]);

const ZH_STOPWORDS = new Set([
  '为什么', '如何', '怎么', '什么', '我们', '他们', '这个', '一个', '因为', '所以', '但是',
  '就是', '其实', '可以', '已经', '今年', '最新', '引发', '热议', '讨论', '问题', '表示',
]);

export interface DualFeatureVector {
  conceptSet: Set<string>;
  synsetVec: Map<string, number>;
  lexicalVec: Map<string, number>;
  dominantLang: 'zh' | 'en' | 'mixed';
}

export function extractDualFeatures(sig: RawSignal): DualFeatureVector {
  const rawText = `${sig.title} ${sig.title} ${sig.summary} ${sig.controversyOrDelta || ''}`.toLowerCase();
  const conceptSet = new Set<string>();
  const synsetVec = new Map<string, number>();
  const lexicalVec = new Map<string, number>();

  const addSyn = (k: string, w: number) => synsetVec.set(k, (synsetVec.get(k) || 0) + w);
  const addLex = (k: string, w: number) => lexicalVec.set(k, (lexicalVec.get(k) || 0) + w);

  for (const concept of BILINGUAL_CONCEPT_MAP) {
    if (concept.terms.some((t) => rawText.includes(t))) {
      conceptSet.add(concept.conceptId);
    }
  }

  for (const [synId, variants] of BILINGUAL_SYNSETS) {
    const hits = variants.filter((v) => rawText.includes(v)).length;
    if (hits > 0) {
      addSyn(synId, 2.2 + Math.min(hits, 3) * 0.7);
    }
  }

  const enWords = rawText.match(/[a-z][a-z0-9-]{2,}/g) || [];
  for (const word of enWords) {
    if (EN_STOPWORDS.has(word)) continue;
    const stem = word.replace(/(ing|ed|es|s)$/, '');
    if (stem.length >= 3) addLex(`en_${stem}`, 1.0);
  }

  const zhBlocks = rawText.match(/[\u4e00-\u9fa5]{2,}/g) || [];
  for (const block of zhBlocks) {
    if (ZH_STOPWORDS.has(block)) continue;
    if (block.length <= 3) {
      addLex(`zh_${block}`, 1.3);
    } else {
      for (let i = 0; i < block.length - 1; i++) {
        const bg = block.slice(i, i + 2);
        if (!ZH_STOPWORDS.has(bg)) addLex(`zh_${bg}`, 1.0);
      }
    }
  }

  const zhCharCount = (rawText.match(/[\u4e00-\u9fa5]/g) || []).length;
  const enCharCount = (rawText.match(/[a-z]/g) || []).length;
  const dominantLang: 'zh' | 'en' | 'mixed' =
    zhCharCount > 10 && enCharCount > 25
      ? 'mixed'
      : zhCharCount >= 8
        ? 'zh'
        : 'en';

  return { conceptSet, synsetVec, lexicalVec, dominantLang };
}

function rawMapCosine(
  a: Map<string, number>,
  b: Map<string, number>,
  idf?: Map<string, number>
): number {
  if (a.size === 0 || b.size === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (const [k, wA] of a.entries()) {
    const scale = idf ? idf.get(k) || 1.0 : 1.0;
    const vA = wA * scale;
    normA += vA * vA;
    const wB = b.get(k);
    if (wB !== undefined) dot += vA * (wB * scale);
  }
  for (const [k, wB] of b.entries()) {
    const scale = idf ? idf.get(k) || 1.0 : 1.0;
    const vB = wB * scale;
    normB += vB * vB;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function countSharedKeys(a: Map<string, number>, b: Map<string, number>): number {
  let shared = 0;
  for (const k of a.keys()) {
    if (b.has(k)) shared++;
  }
  return shared;
}

function dualSimilarity(
  a: DualFeatureVector,
  b: DualFeatureVector,
  lexIdf: Map<string, number>
): number {
  const synSim = rawMapCosine(a.synsetVec, b.synsetVec);
  const sharedSynCount = countSharedKeys(a.synsetVec, b.synsetVec);
  const lexSim = rawMapCosine(a.lexicalVec, b.lexicalVec, lexIdf);

  let sharedConcept = false;
  for (const c of a.conceptSet) {
    if (b.conceptSet.has(c)) {
      sharedConcept = true;
      break;
    }
  }

  const samePureLang =
    (a.dominantLang === 'zh' && b.dominantLang === 'zh') ||
    (a.dominantLang === 'en' && b.dominantLang === 'en');
  if (samePureLang && lexSim < 0.05 && sharedSynCount < 2) {
    return lexSim + (sharedConcept ? 0.08 : 0);
  }

  if (sharedSynCount > 0) {
    const conceptBonus = sharedConcept ? 0.08 : 0;
    return Math.min(1, Math.max(synSim * 0.78 + lexSim * 0.22 + conceptBonus, lexSim));
  }

  return lexSim + (sharedConcept && lexSim >= 0.16 ? 0.06 : 0);
}

function inferClusterTopicLabel(signals: RawSignal[]): string {
  const combined = signals
    .map((s) => `${s.title} ${s.summary} ${s.controversyOrDelta || ''}`.toLowerCase())
    .join(' ');

  let bestConcept: { label: string; hits: number } | null = null;
  for (const concept of BILINGUAL_CONCEPT_MAP) {
    const hits = concept.terms.filter((t) => combined.includes(t)).length;
    if (hits > 0 && (!bestConcept || hits > bestConcept.hits)) {
      bestConcept = { label: concept.label, hits };
    }
  }
  if (bestConcept) return bestConcept.label;
  return signals[0].tags[0] || signals[0].title.slice(0, 18);
}

export function clusterSignalsBilingualTfIdf(
  signals: RawSignal[],
  similarityThreshold = 0.34
): SignalCluster[] {
  const eligible = signals.filter((sig) => {
    if (sig.tier === 'outlier_benchmark') {
      return (sig.metrics?.outlierRatio ?? 0) >= 3.0;
    }
    return true;
  });

  if (eligible.length === 0) return [];

  const vectors = eligible.map((s) => extractDualFeatures(s));

  const docFreq = new Map<string, number>();
  for (const v of vectors) {
    for (const token of v.lexicalVec.keys()) {
      docFreq.set(token, (docFreq.get(token) || 0) + 1);
    }
  }
  const N = eligible.length;
  const lexIdf = new Map<string, number>();
  for (const [token, df] of docFreq.entries()) {
    lexIdf.set(token, Math.log((N + 1) / (df + 0.5)) + 1);
  }

  const groups: Array<{ indices: number[]; maxSim: number }> = eligible.map((_, idx) => ({
    indices: [idx],
    maxSim: 1.0,
  }));

  while (groups.length > 1) {
    let bestPair: [number, number] | null = null;
    let bestSim = -1;

    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        if (groups[i].indices.length + groups[j].indices.length > 6) continue;

        let sumSim = 0;
        let count = 0;
        for (const idxA of groups[i].indices) {
          for (const idxB of groups[j].indices) {
            sumSim += dualSimilarity(vectors[idxA], vectors[idxB], lexIdf);
            count++;
          }
        }
        const avgSim = sumSim / count;
        if (avgSim > bestSim) {
          bestSim = avgSim;
          bestPair = [i, j];
        }
      }
    }

    if (!bestPair || bestSim < similarityThreshold) break;

    const [gA, gB] = bestPair;
    groups[gA] = {
      indices: [...groups[gA].indices, ...groups[gB].indices],
      maxSim: Number(bestSim.toFixed(3)),
    };
    groups.splice(gB, 1);
  }

  return buildClustersFromIndexGroups(eligible, groups, 'bilingual_tfidf');
}

function buildClustersFromIndexGroups(
  eligible: RawSignal[],
  groups: Array<{ indices: number[]; maxSim: number; customLabel?: string }>,
  method: 'llm_semantic' | 'bilingual_tfidf'
): SignalCluster[] {
  const rankTier = (t: SourceTier) =>
    t === 'high_potential' ? 0 : t === 'public_sentiment' ? 1 : 2;

  const clusters: SignalCluster[] = groups.map((g, idx) => {
    const members = g.indices.map((i) => eligible[i]).filter(Boolean);
    members.sort((a, b) => rankTier(a.tier) - rankTier(b.tier));

    const tiers = new Set(members.map((m) => m.tier));
    const hasCrossTierSynergy =
      tiers.has('high_potential') &&
      (tiers.has('public_sentiment') || tiers.has('outlier_benchmark'));

    const topicTag = g.customLabel || inferClusterTopicLabel(members);

    return {
      clusterId: `cluster_${idx + 1}_${members[0].id}`,
      topicTag,
      primarySignal: members[0],
      supportingSignals: members.slice(1),
      hasCrossTierSynergy,
      similarityScore: g.maxSim,
      matchingMethod: members.length > 1 ? method : 'single_signal',
    };
  });

  return clusters.sort((a, b) => {
    if (a.hasCrossTierSynergy !== b.hasCrossTierSynergy) {
      return Number(b.hasCrossTierSynergy) - Number(a.hasCrossTierSynergy);
    }
    return b.supportingSignals.length - a.supportingSignals.length;
  });
}

function selectStratifiedSampleIndices(eligible: RawSignal[], limit = 60): number[] {
  if (eligible.length <= limit) {
    return eligible.map((_, i) => i);
  }
  const byTier: Record<SourceTier, number[]> = {
    outlier_benchmark: [],
    high_potential: [],
    public_sentiment: [],
  };
  eligible.forEach((sig, idx) => {
    byTier[sig.tier].push(idx);
  });

  // 同层内按不同 sourceId 轮转抽样，避免单一高产源（如 Nature 75 条）挤占全部语义聚类窗口
  const roundRobinPick = (indices: number[], quota: number): number[] => {
    const buckets = new Map<string, number[]>();
    for (const idx of indices) {
      const sid = eligible[idx].sourceId;
      const arr = buckets.get(sid) || [];
      arr.push(idx);
      buckets.set(sid, arr);
    }
    const picked: number[] = [];
    const queues = Array.from(buckets.values());
    let added = true;
    while (picked.length < quota && added) {
      added = false;
      for (const q of queues) {
        if (q.length > 0 && picked.length < quota) {
          picked.push(q.shift()!);
          added = true;
        }
      }
    }
    return picked;
  };

  const pickedOutliers = roundRobinPick(byTier.outlier_benchmark, 18);
  const pickedHigh = roundRobinPick(byTier.high_potential, 24);
  const pickedPublic = roundRobinPick(
    byTier.public_sentiment,
    limit - pickedOutliers.length - pickedHigh.length
  );
  return [...pickedHigh, ...pickedPublic, ...pickedOutliers];
}

export async function clusterSignalsSemantically(
  signals: RawSignal[]
): Promise<SignalCluster[]> {
  const endpoint = resolveLlmEndpoint();
  if (!endpoint || signals.length < 3) {
    return clusterSignalsBilingualTfIdf(signals);
  }

  try {
    const eligible = signals.filter((s) =>
      s.tier === 'outlier_benchmark' ? (s.metrics?.outlierRatio ?? 0) >= 3.0 : true
    );

    const sampleOrigIndices = selectStratifiedSampleIndices(eligible, 60);
    const sampledSignals = sampleOrigIndices.map((i) => eligible[i]);
    const sampledSet = new Set(sampleOrigIndices);
    const unsampledSignals = eligible.filter((_, idx) => !sampledSet.has(idx));

    const compactDigest = sampledSignals
      .map((s, idx) => `[#${idx}] (${s.tier}) ${s.title} — ${s.summary.slice(0, 120)}`)
      .join('\n');

    const { parsed } = await callChatCompletionsJson<{
      clusters?: Array<{ label: string; indices: number[] }>;
    }>({
      endpoint,
      temperature: 0.1,
      timeoutMs: 22000,
      systemPrompt:
        '你是跨语种深度选题聚类引擎。请将讨论同一底层机制或可直接构成“大众现象切口 × 硬核机制增量”的线索归入同一簇（每簇 1-5 条，不要强行合并无关话题）。严格返回 JSON: {"clusters":[{"label":"议题短标签","indices":[0,2]}]}',
      userPrompt: compactDigest,
    });

    if (!parsed.clusters?.length) return clusterSignalsBilingualTfIdf(signals);

    const used = new Set<number>();
    const groups: Array<{ indices: number[]; maxSim: number; customLabel?: string }> = [];
    for (const c of parsed.clusters) {
      const cleanIdx = (c.indices || []).filter(
        (i) => Number.isInteger(i) && i >= 0 && i < sampledSignals.length && !used.has(i)
      );
      if (cleanIdx.length > 0) {
        cleanIdx.forEach((i) => used.add(i));
        groups.push({ indices: cleanIdx, maxSim: 0.95, customLabel: c.label });
      }
    }
    for (let i = 0; i < sampledSignals.length; i++) {
      if (!used.has(i)) groups.push({ indices: [i], maxSim: 1.0 });
    }

    const llmClusters = buildClustersFromIndexGroups(
      sampledSignals,
      groups,
      'llm_semantic'
    );
    const tailClusters =
      unsampledSignals.length > 0
        ? clusterSignalsBilingualTfIdf(unsampledSignals)
        : [];

    return [...llmClusters, ...tailClusters].sort((a, b) => {
      if (a.hasCrossTierSynergy !== b.hasCrossTierSynergy) {
        return Number(b.hasCrossTierSynergy) - Number(a.hasCrossTierSynergy);
      }
      return b.supportingSignals.length - a.supportingSignals.length;
    });
  } catch (err) {
    console.warn(
      `[ConflictLens WARN] LLM 语义聚类调用失败 (${err instanceof Error ? err.message : String(err)})，已回退双语 TF-IDF 聚类引擎`
    );
    return clusterSignalsBilingualTfIdf(signals);
  }
}
