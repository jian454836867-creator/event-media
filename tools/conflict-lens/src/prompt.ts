import { VISUAL_MOTIF_FAMILIES } from '../../shared/investigation-rules.mjs';
import type {
  NegativeFirewallStore,
  SignalCluster,
  TopicBriefCard,
} from './schema.ts';
import {
  normalizeCreatorTrackId,
  normalizeDurationTier,
  normalizeNarrativeModel,
  normalizeVisualArchetype,
} from './utils.ts';

const ABSTRACT_META_RULE_PREFIXES = [
  '纯资讯通稿',
  '无法转化为',
  '已经被全网',
  '类似《',
  '以『',
  '凡将',
  '凡核心',
  '凡复用',
  '凡无法',
  '凡半衰期',
  '凡依赖',
];

function extractActionableTokensFromRule(rule: string): string[] {
  const trimmed = (rule || '').trim();
  if (!trimmed || trimmed.startsWith('[品味归纳·')) return [];

  const tokens: string[] = [];
  // 1. 提取引号显式锁定的禁止词条：「XXX」、“XXX”、"XXX"
  const quotedMatches = trimmed.match(/[「“"『]([^」”"』]{2,24})[」”"』]/g) || [];
  for (const rawQuoted of quotedMatches) {
    const inner = rawQuoted.slice(1, -1).trim();
    if (
      inner.length >= 2 &&
      !ABSTRACT_META_RULE_PREFIXES.some((p) => inner.startsWith(p))
    ) {
      tokens.push(inner);
    }
  }

  // 2. 提取用户自然语言直输的无引号短规则（如：“禁止预制菜”、“不要廉价航空题材”、“屏蔽区块链”）
  const directMatch = trimmed.match(
    /^(?:严禁|禁止|拒绝|不要|不看|淘汰|屏蔽)(?:放行|任何|一切|所有|关于|涉及|有关)?\s*([^，。；,.;（(“"「『]{2,18})$/
  );
  if (directMatch?.[1]) {
    const cleanedSubject = directMatch[1]
      .replace(/(?:相关|有关|类的?|方面的?)?(?:选题|题材|内容|视频|新闻|话题|线索|通稿)$/u, '')
      .trim();
    if (
      cleanedSubject.length >= 2 &&
      cleanedSubject.length <= 12 &&
      !ABSTRACT_META_RULE_PREFIXES.some((p) => cleanedSubject.startsWith(p))
    ) {
      tokens.push(cleanedSubject);
    }
  }

  return tokens;
}

export function checkLexicalBlacklist(
  text: string,
  firewall: NegativeFirewallStore
): string | null {
  const normalized = text.toLowerCase();
  for (const word of firewall.globalLexicalBlacklist || []) {
    if (word && normalized.includes(word.toLowerCase())) {
      return `命中全局词法黑名单：「${word}」`;
    }
  }
  for (const item of firewall.rejectedHistory || []) {
    for (const kw of item.blockedKeywords || []) {
      if (kw && kw.length >= 2 && normalized.includes(kw.toLowerCase())) {
        return `命中历史毙稿负样本词根：「${kw}」（源自毙稿：${item.userOneLineReason}）`;
      }
    }
  }
  for (const rule of firewall.standingNegativeRules || []) {
    const ruleTokens = extractActionableTokensFromRule(rule);
    for (const token of ruleTokens) {
      if (normalized.includes(token.toLowerCase())) {
        return `命中常驻品味防火墙红线：「${token}」（规则：${rule}）`;
      }
    }
  }
  return null;
}

export function buildSystemPrompt(firewall: NegativeFirewallStore): string {
  const activeRecentRules = (firewall.rejectedHistory || [])
    .filter((r) => !r.compactedIntoRule)
    .slice(-10)
    .map(
      (r, idx) =>
        `  - [近期未归档毙稿 #${idx + 1}] (${r.category}) 批注：${r.userOneLineReason} -> 约束：${r.extractedNegativeRule}`
    )
    .join('\n');

  const standingRules = (firewall.standingNegativeRules || [])
    .map((r, idx) => `  - [常驻与母题归纳红线 #${idx + 1}] ${r}`)
    .join('\n');

  return `你是一个极端严苛的深度视频选题总编与「结构化冲突过滤器」。
你的任务不是帮我凑齐 10 个标题，而是用「四维正交硬指标 + 一票否决制」残酷淘汰平庸线索，只放行既有流量切口、又有强烈反常识底层机制、且能转化为高密度视觉画面的立项 Brief 卡片。

【第一部分：前置品味防火墙（违反任一条直接触发一票否决 vetoTriggered=true）】
${standingRules}
${activeRecentRules ? '\n近期新增动态负向约束：\n' + activeRecentRules : ''}

【第二部分：四维正交硬指标与一票否决红线（禁止打模糊总分）】
你必须按以下四个正交维度逐一审讯候选线索，任何一个维度踩中淘汰红线，该维度 passed=false, vetoTriggered=true：

1. 认知反差度 (cognitiveContrast)
   - 核心追问：大众的直觉认知（A）是什么？背后的真实物理/商业/制度底层机制或数据（B）是什么？A 与 B 之间是否存在剧烈反差？
   - 一票否决红线：顺着大众常识讲道理、正确的废话（如“因为竞争激烈所以降价”）、纯资讯播报。

2. 事实颗粒度 (factGranularity)
   - 核心追问：能否从提供的信源材料中提取至少 3 个具体的硬核锚点（精确数字、历史切片、极端案例、关键人物/机构博弈）？
   - 一票否决红线：只有宏大概念和抽象名词，缺乏具体事实支撑；严禁编造输入材料之外的虚假链接！每个锚点的 sourceUrl 必须原样引用输入材料中的 URL。

3. 视觉可拍性 (visualShootability)
   - 核心追问：核心机制能否转化为具体的【空间尺度对比 (spatial_scale)】、【悬殊数据动态演化 (data_contrast)】、【黑盒结构拆解 (system_breakdown)】或【崩溃时间线推演 (timeline_cascade)】？
   - 一票否决红线：全程只能靠口播“嘴硬说”的纯哲学思辨、道德批判或纯情绪输出。

4. 时效半衰期 (halfLife)
   - 核心追问：这是“48小时后就没人关心的碎片八卦 (ephemeral_48h)”，还是“借着热点切入的底层常青机制 (timely_hook_evergreen_core)”或“常青底层规律 (evergreen_fundamental)”？
   - 一票否决红线：时效极短且无法挂载任何底层机制的纯吃瓜事件。

【第三部分：语言与卡片交付铁律】
- 说人话：冲突骨架必须口语化、锋利、零 AI 翻译腔，严格采用句式：“大多数人以为 [现象X] 是因为 [直觉A]，但底层数据/机制表明其实是 [真实机制B] 在起作用。”
- 多档位体量适配：准确判定适合 T1_60S_SLICE、T2_3M_MECHANISM、T3_8M_DEEP_DIVE 还是 T4_15M_DOCUMENTARY。
- 仅输出合法 JSON 对象，不要包含额外解释文本。`;
}

export function buildClusterUserPrompt(cluster: SignalCluster): string {
  const allSignals = [cluster.primarySignal, ...cluster.supportingSignals];
  const serializedSignals = allSignals
    .map((s, i) => {
      const rebuttalLines = (s.topRebuttals || [])
        .map((r) => `  * [${r.rebuttalSignal} | 权重 ${r.upvotes}] ${r.excerpt}`)
        .join('\n');
      return `[信源 #${i + 1}] 层级=${s.tier} | 来源=${s.sourceName}
标题：${s.title}
URL：${s.url}
核心摘要：${s.summary}
${s.controversyOrDelta ? `争议焦点/硬核增量：${s.controversyOrDelta}` : ''}
${rebuttalLines ? `提取到的前排高赞反驳：\n${rebuttalLines}` : ''}
${s.metrics?.outlierRatio ? `异常爆款倍数：平时滚动中位数的 ${s.metrics.outlierRatio.toFixed(2)} 倍` : ''}`;
    })
    .join('\n\n---\n\n');

  return `请对以下跨层语义聚合线索簇（议题域：${cluster.topicTag}，聚类方式：${cluster.matchingMethod || 'bilingual_tfidf'}，跨层势能交叉：${cluster.hasCrossTierSynergy ? '是' : '否'}）执行四维正交拆解与立项 Brief 生成：

${serializedSignals}

请严格按以下完整嵌套 JSON 结构返回（不得省略字段）：
{
  "workingTitle": "去营销号味的工作暂定名（直指核心机制冲突）",
  "conflictSkeleton": "大多数人以为...是因为...，但底层数据/机制表明其实是...在起作用。",
  "recommendedTier": "T1_60S_SLICE | T2_3M_MECHANISM | T3_8M_DEEP_DIVE | T4_15M_DOCUMENTARY",
  "tierRationale": "为什么该体量最匹配其反转次数与信息密度",
  "narrativeType": "ledger | contrast | rule | identity | cost | process",
  "trackId": "wealth-biz | hard-sci | society-data | career-eff | health-body | psych-mind",
  "visualMotifs": [
    {
      "archetype": "data_contrast | system_breakdown | timeline_cascade | spatial_scale",
      "climaxSceneDescription": "具体到画面元素的核心视觉高潮描述",
      "dataOrStructureElements": "画面所需的数据序列或结构拆解组件"
    }
  ],
  "factAnchors": [
    {
      "claim": "反直觉的具体数据或极端案例陈述",
      "evidenceType": "exact_metric | historical_slice | extreme_case | actor_game",
      "sourceTitle": "对应输入信源标题",
      "sourceUrl": "必须原样复制上面输入信源中的 URL"
    }
  ],
  "evaluation": {
    "cognitiveContrast": {
      "passed": true,
      "vetoTriggered": false,
      "vetoReason": "",
      "publicIntuition": "大众普遍直觉 A",
      "actualMechanism": "底层真实机制 B",
      "reasoning": "反差强度分析"
    },
    "factGranularity": {
      "passed": true,
      "vetoTriggered": false,
      "vetoReason": "",
      "verifiedAnchorCount": 3,
      "reasoning": "锚点硬度说明"
    },
    "visualShootability": {
      "passed": true,
      "vetoTriggered": false,
      "vetoReason": "",
      "primaryVisualForm": "data_contrast",
      "reasoning": "视觉化落地路径"
    },
    "halfLife": {
      "passed": true,
      "vetoTriggered": false,
      "vetoReason": "",
      "halfLifeCategory": "timely_hook_evergreen_core",
      "reasoning": "半衰期与常青价值判断"
    }
  }
}`;
}

export function enforceHardGates(
  card: TopicBriefCard,
  allowedUrls: Set<string>
): TopicBriefCard {
  card.workingTitle = String(card.workingTitle || '未命名候选议题').trim();
  card.conflictSkeleton = String(card.conflictSkeleton || '').trim();
  card.recommendedTier = normalizeDurationTier(card.recommendedTier);
  card.tierRationale = String(card.tierRationale || '').trim();
  const inferContext = `${card.workingTitle} ${card.conflictSkeleton}`;
  card.narrativeType = normalizeNarrativeModel(card.narrativeType, inferContext);
  card.trackId = normalizeCreatorTrackId(card.trackId, inferContext);

  card.visualMotifs = Array.isArray(card.visualMotifs)
    ? card.visualMotifs
        .map((m) => ({
          archetype: normalizeVisualArchetype(m?.archetype),
          climaxSceneDescription: String(m?.climaxSceneDescription || '').trim(),
          dataOrStructureElements: String(m?.dataOrStructureElements || '').trim(),
        }))
        .filter((m) => m.climaxSceneDescription.length > 0)
    : [];

  const rawAnchors = Array.isArray(card.factAnchors) ? card.factAnchors : [];
  const verifiedAnchors = rawAnchors.map((anchor) => {
    const cleanUrl = String(anchor?.sourceUrl || '').trim();
    return {
      claim: String(anchor?.claim || '').trim(),
      evidenceType: anchor?.evidenceType || 'exact_metric',
      sourceTitle: String(anchor?.sourceTitle || '原始信源').trim(),
      sourceUrl: cleanUrl,
      urlVerifiedInInput: Boolean(cleanUrl) && allowedUrls.has(cleanUrl),
    };
  });

  const realAnchorCount = verifiedAnchors.filter(
    (a) => a.urlVerifiedInInput && a.claim.length > 0
  ).length;
  card.factAnchors = verifiedAnchors;

  const ev = card.evaluation || ({} as TopicBriefCard['evaluation']);
  card.evaluation = {
    cognitiveContrast: {
      passed: Boolean(ev.cognitiveContrast?.passed),
      vetoTriggered: Boolean(ev.cognitiveContrast?.vetoTriggered),
      vetoReason: ev.cognitiveContrast?.vetoReason || undefined,
      publicIntuition: String(ev.cognitiveContrast?.publicIntuition || '大众常规直觉'),
      actualMechanism: String(ev.cognitiveContrast?.actualMechanism || '待补充深层机制'),
      reasoning: String(ev.cognitiveContrast?.reasoning || ''),
    },
    factGranularity: {
      passed: Boolean(ev.factGranularity?.passed),
      vetoTriggered: Boolean(ev.factGranularity?.vetoTriggered),
      vetoReason: ev.factGranularity?.vetoReason || undefined,
      verifiedAnchorCount: realAnchorCount,
      reasoning: String(ev.factGranularity?.reasoning || ''),
    },
    visualShootability: {
      passed: Boolean(ev.visualShootability?.passed),
      vetoTriggered: Boolean(ev.visualShootability?.vetoTriggered),
      vetoReason: ev.visualShootability?.vetoReason || undefined,
      primaryVisualForm: normalizeVisualArchetype(ev.visualShootability?.primaryVisualForm),
      reasoning: String(ev.visualShootability?.reasoning || ''),
    },
    halfLife: {
      passed: Boolean(ev.halfLife?.passed),
      vetoTriggered: Boolean(ev.halfLife?.vetoTriggered),
      vetoReason: ev.halfLife?.vetoReason || undefined,
      halfLifeCategory: ev.halfLife?.halfLifeCategory || 'timely_hook_evergreen_core',
      reasoning: String(ev.halfLife?.reasoning || ''),
    },
  };

  if (realAnchorCount < 3) {
    card.evaluation.factGranularity.passed = false;
    card.evaluation.factGranularity.vetoTriggered = true;
    card.evaluation.factGranularity.vetoReason =
      card.evaluation.factGranularity.vetoReason ||
      `可溯源真实事实锚点不足 3 个（实测有效溯源 ${realAnchorCount} 个），触发防幻觉一票否决红线。`;
  }

  ensureCardVisualMotifIntegrity(card, { requireVerifiedUrl: true });

  const dims = [
    card.evaluation.cognitiveContrast,
    card.evaluation.factGranularity,
    card.evaluation.visualShootability,
    card.evaluation.halfLife,
  ];

  const anyVeto = dims.some((d) => !d.passed || d.vetoTriggered);
  if (anyVeto) {
    card.status = 'auto_vetoed';
  } else if (card.status === 'auto_vetoed') {
    card.status = 'pending';
  }

  return card;
}

/**
 * 确保通过审核的选题卡绝不出现空 `visualMotifs: []`（从源头堵死下游视觉高潮无契约可依的漏洞）：
 * - 若 LLM 漏输出 visualMotifs 但卡片已具备真实锚点与底层机制，按唯一事实源 VISUAL_MOTIF_FAMILIES 合成具象高潮描述；
 * - 若既无 visualMotifs 又缺乏支撑视觉落地的有效锚点/机制，则在硬门禁阶段触发 visualShootability 一票否决。
 */
export function ensureCardVisualMotifIntegrity(
  card: TopicBriefCard,
  options: { requireVerifiedUrl?: boolean } = {}
): TopicBriefCard {
  const validExisting = Array.isArray(card.visualMotifs)
    ? card.visualMotifs
        .map((m) => ({
          archetype: normalizeVisualArchetype(m?.archetype),
          climaxSceneDescription: String(m?.climaxSceneDescription || '').trim(),
          dataOrStructureElements: String(m?.dataOrStructureElements || '').trim(),
        }))
        .filter((m) => m.climaxSceneDescription.length > 0)
    : [];
  card.visualMotifs = validExisting;

  if (card.visualMotifs.length > 0) {
    return card;
  }

  const shootability = card.evaluation?.visualShootability;
  if (!shootability?.passed || shootability.vetoTriggered) {
    return card;
  }

  const usableAnchors = (card.factAnchors || []).filter(
    (a) =>
      (!options.requireVerifiedUrl || a.urlVerifiedInInput) &&
      String(a?.claim || '').trim().length > 0
  );
  const mech = String(card.evaluation?.cognitiveContrast?.actualMechanism || '').trim();

  if (usableAnchors.length >= 2 && mech.length > 0 && mech !== '待补充深层机制') {
    const primaryArch = normalizeVisualArchetype(shootability.primaryVisualForm);
    const fam = VISUAL_MOTIF_FAMILIES[primaryArch];
    card.visualMotifs = [
      {
        archetype: primaryArch,
        climaxSceneDescription: `围绕「${String(card.workingTitle || '').slice(0, 32)}」构建${fam.label}主高潮：直观揭示「${mech.slice(0, 48)}」`,
        dataOrStructureElements: usableAnchors
          .slice(0, 2)
          .map((a) => String(a.claim || '').trim().slice(0, 42))
          .join(' vs '),
      },
    ];
    return card;
  }

  if (options.requireVerifiedUrl) {
    shootability.passed = false;
    shootability.vetoTriggered = true;
    shootability.vetoReason =
      shootability.vetoReason ||
      '缺少可落地的核心视觉母题（visualMotifs 为空且无具象锚点支撑），触发视觉可拍性一票否决红线。';
  }

  return card;
}
