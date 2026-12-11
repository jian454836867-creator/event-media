/**
 * 双模选题精炼引擎（LLM 增强模式 + 无 Key 确定性中文提炼引擎）
 * 零外部依赖，支持火山方舟 ARK_API_KEY / DeepSeek DEEPSEEK_API_KEY / OpenAI 兼容 OPENAI_API_KEY
 * 以及本机 .radar-api.json 热配置（不进 git）。
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractExactNumbersFromText } from '../paper-research/research.mjs';
import { writeFileAtomic } from '../shared/fs-clean.mjs';
import {
  countChars,
  enforcePlatformTitleLimits,
  inferEpistemicGrade,
  truncateByChars,
} from './gates.mjs';
import {
  getRecommendedCards,
  NARRATIVE_MODELS,
  PLATFORM_SPECS,
  TITLE_FORMULAS,
} from './tracks.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const API_CONFIG_FILE = join(HERE, '.radar-api.json');

export const PROVIDER_PRESETS = {
  ark: {
    id: 'ark',
    label: '火山方舟（豆包）',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    defaultModel: 'doubao-1-5-pro-32k-250115',
    envKey: 'ARK_API_KEY',
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    envKey: 'DEEPSEEK_API_KEY',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI 兼容接口',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    envKey: 'OPENAI_API_KEY',
  },
};

export function readLocalApiConfig(configFile = API_CONFIG_FILE) {
  try {
    if (!existsSync(configFile)) return null;
    const raw = JSON.parse(readFileSync(configFile, 'utf8'));
    if (!raw || typeof raw !== 'object') return null;
    return {
      provider: String(raw.provider || 'deepseek'),
      apiKey: String(raw.apiKey || '').trim(),
      baseUrl: String(raw.baseUrl || '').trim(),
      model: String(raw.model || '').trim(),
    };
  } catch {
    return null;
  }
}

export function saveLocalApiConfig({ provider = 'deepseek', apiKey = '', baseUrl = '', model = '', clearApiKey = false }, configFile = API_CONFIG_FILE) {
  const preset = PROVIDER_PRESETS[provider] || PROVIDER_PRESETS.openai;
  const existing = readLocalApiConfig(configFile);
  const incomingKey = String(apiKey || '').trim();
  const cleanKey = clearApiKey ? '' : incomingKey || String(existing?.apiKey || '').trim();
  const payload = {
    provider: preset.id,
    apiKey: cleanKey,
    baseUrl: String(baseUrl || existing?.baseUrl || preset.baseUrl).trim().replace(/\/+$/, ''),
    model: String(model || existing?.model || preset.defaultModel).trim(),
    updatedAt: new Date().toISOString(),
  };
  writeFileAtomic(configFile, JSON.stringify(payload, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
  return getPublicApiStatus(configFile);
}

export function resolveLlmConfig(configFile = API_CONFIG_FILE, env = process.env) {
  const local = readLocalApiConfig(configFile);
  if (local && local.apiKey) {
    const preset = PROVIDER_PRESETS[local.provider] || PROVIDER_PRESETS.openai;
    return {
      source: 'local',
      provider: preset.id,
      providerLabel: preset.label,
      apiKey: local.apiKey,
      baseUrl: (local.baseUrl || preset.baseUrl).replace(/\/+$/, ''),
      model: local.model || preset.defaultModel,
    };
  }
  if (env.ARK_API_KEY) {
    return {
      source: 'env',
      provider: 'ark',
      providerLabel: PROVIDER_PRESETS.ark.label,
      apiKey: env.ARK_API_KEY.trim(),
      baseUrl: (env.ARK_BASE_URL || PROVIDER_PRESETS.ark.baseUrl).replace(/\/+$/, ''),
      model: env.ARK_MODEL || PROVIDER_PRESETS.ark.defaultModel,
    };
  }
  if (env.DEEPSEEK_API_KEY) {
    return {
      source: 'env',
      provider: 'deepseek',
      providerLabel: PROVIDER_PRESETS.deepseek.label,
      apiKey: env.DEEPSEEK_API_KEY.trim(),
      baseUrl: (env.DEEPSEEK_BASE_URL || PROVIDER_PRESETS.deepseek.baseUrl).replace(/\/+$/, ''),
      model: env.DEEPSEEK_MODEL || PROVIDER_PRESETS.deepseek.defaultModel,
    };
  }
  if (env.OPENAI_API_KEY) {
    return {
      source: 'env',
      provider: 'openai',
      providerLabel: PROVIDER_PRESETS.openai.label,
      apiKey: env.OPENAI_API_KEY.trim(),
      baseUrl: (env.OPENAI_BASE_URL || PROVIDER_PRESETS.openai.baseUrl).replace(/\/+$/, ''),
      model: env.OPENAI_MODEL || PROVIDER_PRESETS.openai.defaultModel,
    };
  }
  return null;
}

export function maskApiKey(key) {
  const s = String(key || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '***';
  return `${s.slice(0, 4)}***${s.slice(-4)}`;
}

export function getPublicApiStatus(configFile = API_CONFIG_FILE, env = process.env) {
  const cfg = resolveLlmConfig(configFile, env);
  if (!cfg) {
    return {
      configured: false,
      mode: 'deterministic',
      provider: 'deepseek',
      providerLabel: '未配置（确定性中文引擎运行中）',
      baseUrl: PROVIDER_PRESETS.deepseek.baseUrl,
      model: PROVIDER_PRESETS.deepseek.defaultModel,
      keyHint: '',
      source: 'none',
      presets: Object.values(PROVIDER_PRESETS).map(({ id, label, baseUrl, defaultModel, envKey }) => ({
        id,
        label,
        baseUrl,
        defaultModel,
        envKey,
      })),
    };
  }
  return {
    configured: true,
    mode: 'llm',
    provider: cfg.provider,
    providerLabel: cfg.providerLabel,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    keyHint: maskApiKey(cfg.apiKey),
    source: cfg.source,
    presets: Object.values(PROVIDER_PRESETS).map(({ id, label, baseUrl, defaultModel, envKey }) => ({
      id,
      label,
      baseUrl,
      defaultModel,
      envKey,
    })),
  };
}

const SYSTEM_PROMPT = `你是百万播放深度数据科普视频总编。请把“最近 72 小时现实热点”与“学术/实证背景底座”深度融合，提炼一个有独有观点、下游写稿和分镜可直接开拍的视频选题。

硬性工作原则：
1. 绝不复读新闻！必须把 72h 热点表象与学术/历史/结构机制结合，形成一句反常识、可辩护的独有观点（uniqueThesis），并为下游写稿/分镜铺好 4 幕推进骨架（scriptBeats：每幕明确写什么 + 演什么画面）。
2. 概括现有讨论 → 提出一个可继续深挖的具体问题 → 明确利益相关人群 → 指出当前还缺哪份关键一手材料（缺关键成本/合同原件时必须收窄切口到公开可查证的硬指标，严禁定性“暴利/骗局/黑幕”）。
3. 无法核实的热度严禁编造数字；所有数字必须来自给定一手资料，仅有二手转述需单独标明 epistemicGrade。每条 factClaim 只聚焦 1 个核心主张、最多 4 个精确数字，必须保留真实 publisher 与报道/事件 date，严禁写成“X（年份）与 Y 指出”的报幕前缀；如有单台/单人人民币或时间实账，单独填入 perUnitAccount。
4. openingContrast 严禁使用空话黑名单（如“先别急”“贵出来的钱去了哪”“我们把公开资料摊开看”），首句直接抛出具象事实与数字反差。
5. narrativeType 只能从 ledger / cost / rule / process / contrast / identity 六选一。
6. 严格输出 8 个平台差异化标题（JSON 键名固定）：
   - xiaohongshu (≤20字，必须把具体品牌/公司名替换为品类泛称，严禁直接带品牌名)
   - shipinhao (≤30字)
   - douyin (≤30字，前10字直击数字反差)
   - gongzhonghao (≤30字)
   - toutiao (≤30字)
   - bilibili (≤40字)
   - youtube (≤100字)
   - zhihu (≤40字，提问式或机理解答)
7. 仅输出合法 JSON，不要附带任何 Markdown 代码块以外的多余说明。`;

function extractJsonObject(text) {
  const s = String(text || '').trim();
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1].trim() : s;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(body.slice(start, end + 1));
  } catch {
    return null;
  }
}

export async function curateCandidateWithLlm(rawItem, track, llmConfig, fetchImpl = fetch) {
  const userPrompt = JSON.stringify(
    {
      trackId: track.id,
      trackName: track.name,
      preferredNarratives: track.preferredNarratives,
      rawSignal: {
        title: rawItem.title,
        publisher: rawItem.publisher,
        date: rawItem.date || rawItem.publishedAt || '',
        url: rawItem.url,
        quote: String(rawItem.quote || '').slice(0, 900),
        extractedNumbers: rawItem.numbers || extractExactNumbersFromText(`${rawItem.title} ${rawItem.quote}`),
        hotTrigger: rawItem.hotTrigger || null,
        academicBackbone: (rawItem.academicBackbone || []).slice(0, 3),
        extraEvidence: (rawItem.extraEvidence || []).slice(0, 3),
      },
      requiredJsonSchema: {
        timelinessMode: 'timely | evergreen',
        freshnessAnchor72h: 'string',
        whyNowAnchor: 'string',
        narrativeType: 'ledger | cost | rule | process | contrast | identity',
        uniqueThesis: 'string (结合72h热点与学术底座形成的一句话独有观点)',
        viewerTakeaway: 'string (一句大白话说明观众能搞懂什么或避开什么坑)',
        openingContrast: 'string (首句直接抛具象反差)',
        missingEvidence: ['string'],
        missingEvidenceNote: 'string',
        namedEntities: ['string'],
        categoryAlias: 'string',
        titleFormulaId: 'string',
        platformTitles: Object.fromEntries(PLATFORM_SPECS.map((p) => [p.id, `string (<=${p.maxChars}字)`])),
        chapterOutline: ['00:00 ...', '02:30 ...', '05:30 ...', '08:00 ...'],
        scriptBeats: [
          { act: '01 开场钩子 (0:00-0:30)', writablePoint: 'string', visualPlan: 'string' },
          { act: '02 热点表象拆解 (0:30-2:30)', writablePoint: 'string', visualPlan: 'string' },
          { act: '03 学术机制深挖 (2:30-5:30)', writablePoint: 'string', visualPlan: 'string' },
          { act: '04 独有结论与解药 (5:30-8:00)', writablePoint: 'string', visualPlan: 'string' },
        ],
      },
    },
    null,
    2,
  );

  const res = await fetchImpl(`${llmConfig.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${llmConfig.apiKey}`,
    },
    body: JSON.stringify({
      model: llmConfig.model,
      temperature: 0.4,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(25000),
  });

  if (!res.ok) {
    throw new Error(`LLM 接口返回 HTTP ${res.status}`);
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content || '';
  const parsed = extractJsonObject(content);
  if (!parsed) throw new Error('LLM 返回内容无法解析为合法 JSON');

  const narrativeType = NARRATIVE_MODELS[parsed.narrativeType] ? parsed.narrativeType : track.preferredNarratives[0] || 'ledger';
  const baseClaims = buildFactClaimsFromSignal(rawItem);
  const cards = getRecommendedCards(track.id, narrativeType);
  const defaultBeats = buildScriptBeats(rawItem, track, narrativeType, cards, baseClaims);

  return {
    id: rawItem.id,
    trackId: track.id,
    trackName: track.name,
    isHotAcademicFused: Boolean(rawItem.isHotAcademicFused),
    hotTrigger: rawItem.hotTrigger || null,
    academicBackbone: Array.isArray(rawItem.academicBackbone) ? rawItem.academicBackbone : [],
    timelinessMode: parsed.timelinessMode === 'evergreen' ? 'evergreen' : 'timely',
    freshnessAnchor72h: parsed.freshnessAnchor72h || parsed.whyNowAnchor || buildFreshnessAnchor(rawItem, track),
    whyNowAnchor: parsed.whyNowAnchor || parsed.freshnessAnchor72h || buildFreshnessAnchor(rawItem, track),
    publishedAt: rawItem.publishedAt || '',
    narrativeType,
    narrativeLabel: NARRATIVE_MODELS[narrativeType].label,
    uniqueThesis:
      String(parsed.uniqueThesis || '').trim() ||
      buildDefaultUniqueThesis(rawItem, track, baseClaims),
    viewerTakeaway: String(parsed.viewerTakeaway || '').trim(),
    openingContrast: String(parsed.openingContrast || '').trim(),
    missingEvidence: Array.isArray(parsed.missingEvidence) ? parsed.missingEvidence : [],
    missingEvidenceNote: String(parsed.missingEvidenceNote || '').trim(),
    namedEntities: Array.isArray(parsed.namedEntities) ? parsed.namedEntities : [],
    categoryAlias: String(parsed.categoryAlias || track.categoryFallback).trim(),
    titleFormulaId: String(parsed.titleFormulaId || TITLE_FORMULAS[0].id),
    platformTitles: parsed.platformTitles || {},
    chapterOutline:
      Array.isArray(parsed.chapterOutline) && parsed.chapterOutline.length >= 2
        ? parsed.chapterOutline
        : buildDefaultChapters(track.shortName, rawItem),
    scriptBeats:
      Array.isArray(parsed.scriptBeats) && parsed.scriptBeats.length >= 3
        ? parsed.scriptBeats
        : defaultBeats,
    factClaims: baseClaims,
    sourceUrl: rawItem.url,
    curationMode: 'llm',
    visualRecipe: {
      targetRealEvidenceRatio: '>=55%',
      primaryEvidenceAssets: [
        `${rawItem.publisher || '一手信源'} 原始网页/文献图表高清截图（保留原始数字与发布日期）`,
        '核心指标对照表高亮裁切（建议微倾角 -3°~3° + 4px 白描边防 PPT 感）',
      ],
      recommendedCards: cards,
      readingBudgetHint: '短标注留足2.5-3s纯阅读，原件截图总长8-9s（纯阅读约5s），总结算式>=3s',
    },
  };
}

function buildFactClaimsFromSignal(rawItem) {
  const claims = [];
  const primaryNums = rawItem.numbers?.length
    ? rawItem.numbers
    : extractExactNumbersFromText(`${rawItem.title} ${rawItem.quote}`);

  claims.push({
    factId: 'F01',
    claim: String(rawItem.quote || rawItem.title).slice(0, 180),
    publisher: String(rawItem.publisher || '公开一手来源').trim(),
    date: String(rawItem.date || rawItem.publishedAt || rawItem.year || '').trim(),
    epistemicGrade: inferEpistemicGrade({ url: rawItem.url, publisher: rawItem.publisher, claim: rawItem.quote }),
    anchors: primaryNums.slice(0, 4),
    sourceUrl: rawItem.url,
  });

  const extras = Array.isArray(rawItem.extraEvidence) ? rawItem.extraEvidence : [];
  for (const ex of extras) {
    if (!ex || !ex.url) continue;
    const exNums = ex.numbers?.length ? ex.numbers : extractExactNumbersFromText(`${ex.title || ''} ${ex.quote || ''}`);
    claims.push({
      factId: `F${String(claims.length + 1).padStart(2, '0')}`,
      claim: String(ex.quote || ex.title || '').slice(0, 180),
      publisher: String(ex.publisher || '交叉信源').trim(),
      date: String(ex.date || ex.publishedAt || ex.year || '').trim(),
      epistemicGrade: inferEpistemicGrade({ url: ex.url, publisher: ex.publisher, claim: ex.quote }),
      anchors: exNums.slice(0, 4),
      sourceUrl: ex.url,
    });
    if (claims.length >= 4) break;
  }

  // 如果单条一手记录内含多个独立数据锚点且暂无第二条外部记录，拆出第二条同源实证断言（不编造数字）
  if (claims.length < 2 && primaryNums.length >= 2) {
    claims.push({
      factId: 'F02',
      claim: `${rawItem.title}（实测/披露关键数值 ${primaryNums.slice(0, 3).join(' / ')}）`,
      publisher: String(rawItem.publisher || '公开一手来源').trim(),
      date: String(rawItem.date || rawItem.publishedAt || rawItem.year || '').trim(),
      epistemicGrade: inferEpistemicGrade({ url: rawItem.url, publisher: rawItem.publisher, claim: rawItem.title }),
      anchors: primaryNums.slice(1, 5),
      sourceUrl: rawItem.url,
    });
  }

  return claims;
}

function buildFreshnessAnchor(rawItem, track) {
  const pub = rawItem.publisher || '公开一手信源';
  const dateTag = rawItem.date || rawItem.year || '近期';
  return `${dateTag} ${pub} 披露「${track.shortName}」一手实证数据，对照当下日常消费与规则痛点`;
}

function buildDefaultUniqueThesis(rawItem, track, factClaims) {
  const subject = extractCompactChineseTopic(rawItem, track);
  const acad = Array.isArray(rawItem.academicBackbone) && rawItem.academicBackbone[0] ? rawItem.academicBackbone[0] : null;
  const numA = factClaims?.[0]?.anchors?.[0] || rawItem.numbers?.[0] || '核心数据';
  if (acad) {
    return `表面看是「${subject}」的短期热点波动，但对照 ${acad.publisher}（${acad.year || '实证研究'}）的 ${numA} 长期机制数据，真正决定走向的是背后的周期与激励结构，而非情绪传闻。`;
  }
  return `拆开「${subject}」的公开账本与 ${numA} 硬指标后会发现，大众讨论往往盯着表面价格/事件，真正拉开差距的是底层的结构规则。`;
}

function buildScriptBeats(rawItem, track, narrativeType, cards, factClaims) {
  const subject = extractCompactChineseTopic(rawItem, track);
  const hotTitle = rawItem.hotTrigger?.title || rawItem.title || subject;
  const acad = Array.isArray(rawItem.academicBackbone) && rawItem.academicBackbone[0] ? rawItem.academicBackbone[0] : null;
  const numA = factClaims?.[0]?.anchors?.[0] || rawItem.numbers?.[0] || '关键数值';
  const numB = factClaims?.[1]?.anchors?.[0] || rawItem.numbers?.[1] || numA;
  const card1 = cards[0] || 'demo:ProductCardProgressiveAssemble';
  const card2 = cards[1] || 'demo:TextColumnConverge';
  const card3 = cards[2] || 'demo:TimelineTravel';

  return [
    {
      act: '01 热点钩子 (0:00-0:30)',
      writablePoint: `直接切入近 72h 热议的「${truncateByChars(hotTitle, 24)}」，甩出 ${numA} 与日常认知的反差，不铺垫废话。`,
      visualPlan: `新闻/公报原件微倾角高亮截图 + ${card1} 强反差数字弹出`,
    },
    {
      act: '02 表象拆解 (0:30-2:30)',
      writablePoint: `用「${NARRATIVE_MODELS[narrativeType]?.label || '结构'}」视角拆开大众最容易误判的环节，对照公开指标 ${numB} 展示缺口在哪。`,
      visualPlan: `一手参数/价格清单左右并排对照卡 + ${card2} 双栏对比`,
    },
    {
      act: '03 学术底座深挖 (2:30-5:30)',
      writablePoint: acad
        ? `引入 ${acad.publisher}（${acad.year || '论文'}）研究「${truncateByChars(acad.title, 36)}」，解释这背后的底层周期/行为/制度机制，拉开与纯新闻复读机的差距。`
        : `引入跨源一手实证档案（F01–F02）还原底层形成机制与历史参照，给出独有解释框架。`,
      visualPlan: `学术论文/官方报告原文关键段落高亮标红 + ${card3} 因果演变演绎`,
    },
    {
      act: '04 独有结论与验证标尺 (5:30-8:00)',
      writablePoint: `给出普通人/行业可验证的 1–2 个硬核标尺或未来验证锚点，合规口径随具体证据半句内嵌，不单列泄气免责幕。`,
      visualPlan: `硬指标验证标尺卡（纯阅读 ≥4s）+ 减法字标定版`,
    },
  ];
}

function buildDefaultChapters(subject, rawItem) {
  const num = (rawItem.numbers && rawItem.numbers[0]) || '核心实测值';
  return [
    `00:00 开场事实反差：${subject}里被忽略的 ${num} 关键指标`,
    `02:20 一手原件拆解：公开数据与日常体感为什么差这么远`,
    `05:10 底层激励与命门：成本/条款究竟卡在了哪一环`,
    `07:45 现实处境与验证标尺：看清长期走势的硬核锚点`,
  ];
}

function extractCompactChineseTopic(rawItem, track) {
  const zhHint = String(rawItem.zhSubject || '').trim();
  if (zhHint) return zhHint;
  const rawTitle = String(rawItem.title || '').trim();
  const hasChinese = /[\u4e00-\u9fa5]{3,}/.test(rawTitle);
  if (hasChinese) {
    return truncateByChars(rawTitle.replace(/[【】\[\]（）()《》]/g, ''), 12);
  }
  return track.shortName;
}

/** 无 Key 确定性中文引擎：基于真实抓取条目与精确数值锚点构造结构化候选，零假数据 */
export function curateCandidateDeterministic(rawItem, track, index = 0) {
  const preferred = track.preferredNarratives || ['ledger', 'rule'];
  const narrativeType = preferred[index % preferred.length] || 'ledger';
  const narrative = NARRATIVE_MODELS[narrativeType];
  const formula = TITLE_FORMULAS[index % TITLE_FORMULAS.length];

  const factClaims = buildFactClaimsFromSignal(rawItem);
  const allAnchors = [...new Set(factClaims.flatMap((c) => c.anchors || []))];
  const numA = allAnchors[0] || '';
  const numB = allAnchors[1] || allAnchors[0] || '';
  const subject = extractCompactChineseTopic(rawItem, track);
  const pub = rawItem.publisher || '公开研究机构';
  const dateLabel = rawItem.date || rawItem.year || '最新';

  const isRecent72h = (() => {
    if (!rawItem.publishedAt) return false;
    const ms = Date.parse(rawItem.publishedAt);
    if (!Number.isFinite(ms)) return false;
    return (Date.now() - ms) / (1000 * 60 * 60) <= 72;
  })();

  const timelinessMode = isRecent72h ? 'timely' : 'evergreen';
  const freshnessAnchor72h = isRecent72h
    ? `${dateLabel} ${pub} 72小时内最新披露：${subject}关键数据 ${numA}${numB && numB !== numA ? ` / ${numB}` : ''}`
    : `${pub}（${dateLabel}）一手实证对标当下「${track.name}」高频争议，实测锚点 ${numA}`;

  const openingContrast =
    narrativeType === 'ledger'
      ? `公开数据显示，围绕${subject}的真实结构指标达到 ${numA}，与多数人直觉里的定价和成本比例存在明显落差（对比基准 ${numB}）。`
      : narrativeType === 'rule'
        ? `${pub}公开记录显示，${subject}在纸面条款与实际执行中出现 ${numA} 的偏差，对照 ${numB} 的标准门槛差距一目了然。`
        : narrativeType === 'cost'
          ? `围绕${subject}的一手样本追踪显示，隐性代价波及幅度达到 ${numA}，且持续周期远超常规预期（关键参照 ${numB}）。`
          : narrativeType === 'contrast'
            ? `同样条件下，${pub}披露的对照样本在${subject}上拉开了 ${numA} 与 ${numB} 的真实差距，直接打破常见经验判断。`
            : narrativeType === 'identity'
              ? `核验${subject}公开参数与实测指标后发现，核心成分/规格数值停留在 ${numA}，与宣传印象中的 ${numB} 存在显著温差。`
              : `按时间节点复盘${subject}演变过程，关键指标从 ${numA} 滑向 ${numB} 的转折点，其实早在公开文件里写明了。`;

  const viewerTakeaway = `3分钟看懂${subject}的核心公开指标（${numA}）与结构规则，下次遇到同类消费或决策直接对照避坑`;

  const namedEntities = Array.isArray(rawItem.namedEntities) ? rawItem.namedEntities : [];
  const categoryAlias = rawItem.categoryAlias || track.categoryFallback;

  const rawPlatformTitles = {
    xiaohongshu: `${subject}实测${numA}，这3个指标别看漏`,
    shipinhao: `扒完${pub}一手数据，${subject}的${numA}差距看懂了`,
    douyin: `${numA}对比${numB}！${subject}公开数据打破常识`,
    gongzhonghao: `拆解${subject}公开账本：${numA}背后的真实结构`,
    toutiao: `${subject}公开数据曝光：${numA}与实际体验为何差这么多`,
    bilibili: `【硬核拆解】实测${numA} vs ${numB}！翻完${pub}一手资料看懂${subject}底层逻辑`,
    youtube: `${subject}真实数据拆解：${pub}一手证据里的${numA}关键反差与避坑指南`,
    zhihu: `为什么${subject}的公开指标（${numA}）和普通人的日常感受差距这么大？`,
  };

  const cards = getRecommendedCards(track.id, narrativeType);
  const uniqueThesis = buildDefaultUniqueThesis(rawItem, track, factClaims);
  const scriptBeats = buildScriptBeats(rawItem, track, narrativeType, cards, factClaims);

  const base = {
    id: rawItem.id,
    trackId: track.id,
    trackName: track.name,
    isHotAcademicFused: Boolean(rawItem.isHotAcademicFused),
    hotTrigger: rawItem.hotTrigger || null,
    academicBackbone: Array.isArray(rawItem.academicBackbone) ? rawItem.academicBackbone : [],
    timelinessMode,
    freshnessAnchor72h,
    whyNowAnchor: freshnessAnchor72h,
    publishedAt: rawItem.publishedAt || '',
    narrativeType,
    narrativeLabel: narrative.label,
    uniqueThesis,
    viewerTakeaway,
    openingContrast,
    missingEvidence: rawItem.missingEvidence || ['单一企业内部未公开财务明细'],
    missingEvidenceNote: '暂缺单一机构内部未公开明细，切口已自动收窄至公开可核查的一手统计/标准指标对比，不定性暴利或骗局。',
    namedEntities,
    categoryAlias,
    titleFormulaId: formula.id,
    platformTitles: rawPlatformTitles,
    chapterOutline: buildDefaultChapters(subject, { numbers: allAnchors }),
    scriptBeats,
    factClaims,
    sourceUrl: rawItem.url,
    curationMode: 'deterministic',
    visualRecipe: {
      targetRealEvidenceRatio: '>=55%',
      primaryEvidenceAssets: [
        `${pub} 原文页面与核心数据表格高清截图（保留页眉来源与原始数字 ${numA}）`,
        `${subject} 关键指标对比卡高亮裁切（微倾角 -3°~3° + 4px 白描边防 PPT 感）`,
      ],
      recommendedCards: cards,
      readingBudgetHint: '短标注留足2.5-3s纯阅读，原件截图总长8-9s（纯阅读约5s），总结算式>=3s',
    },
  };

  const checked = enforcePlatformTitleLimits(base);
  if (checked.ok) {
    base.platformTitles = checked.platformTitles;
    base.xiaohongshuBrandProtected = checked.xiaohongshuBrandProtected;
  }
  return base;
}

export async function curateSignal(rawItem, track, { index = 0, llmConfig = null, fetchImpl = fetch } = {}) {
  if (llmConfig && llmConfig.apiKey) {
    try {
      const llmCand = await curateCandidateWithLlm(rawItem, track, llmConfig, fetchImpl);
      // 补齐字数与去品牌保护
      const checked = enforcePlatformTitleLimits(llmCand);
      if (checked.ok) {
        llmCand.platformTitles = checked.platformTitles;
        llmCand.xiaohongshuBrandProtected = checked.xiaohongshuBrandProtected;
      }
      if (countChars(llmCand.openingContrast) >= 12 && countChars(llmCand.viewerTakeaway) >= 8) {
        return llmCand;
      }
      console.warn(`[llm-curate] LLM 输出未达最小字数门禁，降级至确定性引擎（track=${track?.id || 'unknown'}）`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[llm-curate] LLM 策展失败，降级至确定性引擎（track=${track?.id || 'unknown'}）：${msg}`);
    }
  }
  return curateCandidateDeterministic(rawItem, track, index);
}
