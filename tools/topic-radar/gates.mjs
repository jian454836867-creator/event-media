/**
 * 后台“六关两锁”静默淘汰与合规风控校验器（纯函数管线，零外部依赖）
 *
 * 六关：
 *   1. 72 小时时效窗口 / 老题新做锚点关
 *   2. 日常切身解药与证据闭合缩圈关
 *   3. 情绪脱水、账目去钱测试与开场 30 秒空话黑名单关
 *   4. 一手硬数据实锤关（复用 tools/paper-research/research.mjs 的 extractExactNumbersFromText）
 *   5. 视觉配比与一手证据可拍性预检关
 *   6. 8 平台硬字数上限（≤20 / ≤30 / ≤40）与小红书去品牌品类泛化关
 *
 * 两锁：
 *   锁 1：六大叙事模型连续两期防重锁
 *   锁 2：URL / DOI / arXiv ID 精确去重 + 中文 Bigram Jaccard > 0.35 语义去重锁
 */
import { extractArxivId, extractDoi, extractExactNumbersFromText } from '../paper-research/research.mjs';
import { checkOpeningBlacklist, OPENING_BLACKLIST_PATTERNS } from '../shared/investigation-rules.mjs';
import { getRecommendedCards, NARRATIVE_MODELS, PLATFORM_SPECS } from './tracks.mjs';

export { OPENING_BLACKLIST_PATTERNS };

export const EMOTIONAL_FILLER_WORDS = [
  '令人发指',
  '套路极深',
  '惊天内幕',
  '智商税',
  '太离谱了',
  '这事很离谱',
  '全网震怒',
  '细思极恐',
  '彻底撕开遮羞布',
  '看完气炸了',
  '割韭菜神器',
];

const UNVERIFIED_ACCUSATION_RE = /(暴利|骗局|黑幕|实锤违规|坐实违规|纯属欺诈)/g;

export function countChars(str) {
  return Array.from(String(str || '').trim()).length;
}

export function truncateByChars(str, maxChars) {
  const chars = Array.from(String(str || '').trim());
  if (chars.length <= maxChars) return chars.join('');
  if (maxChars <= 1) return chars.slice(0, maxChars).join('');
  return chars
    .slice(0, maxChars)
    .join('')
    .replace(/[，,、：:；;（(\-]+$/g, '')
    .trim();
}

/** 第 1 关：72 小时时效窗口与“老题新做”锚点关 */
export function checkFreshnessWindow(candidate, now = new Date()) {
  const mode = candidate?.timelinessMode === 'evergreen' ? 'evergreen' : 'timely';
  if (mode === 'timely') {
    const anchor = String(candidate?.freshnessAnchor72h || '').trim();
    if (anchor.length < 6) {
      return { ok: false, reason: 'timely 选题缺少 72 小时内具体增量变化锚点' };
    }
    if (candidate?.publishedAt) {
      const pubMs = Date.parse(candidate.publishedAt);
      if (Number.isFinite(pubMs)) {
        const diffHours = (now.getTime() - pubMs) / (1000 * 60 * 60);
        if (diffHours > 72) {
          return {
            ok: false,
            reason: `时效热点已超过 72 小时窗口（${Math.round(diffHours)}h），禁止伪装突发热点`,
          };
        }
      }
    }
    return { ok: true, mode };
  }
  const whyNow = String(candidate?.whyNowAnchor || candidate?.freshnessAnchor72h || '').trim();
  if (whyNow.length < 6) {
    return { ok: false, reason: 'evergreen 选题缺少当下重讲钩子（whyNowAnchor）' };
  }
  return { ok: true, mode };
}

/** 第 2 关：日常切身解药与证据闭合缩圈关 */
export function checkTakeawayAndShrinkAngle(candidate) {
  const takeaway = String(candidate?.viewerTakeaway || '').trim();
  if (countChars(takeaway) < 8) {
    return { ok: false, reason: '缺少明确的一句话观众收获（viewerTakeaway）' };
  }
  const strippedTakeaway = EMOTIONAL_FILLER_WORDS.reduce((s, w) => s.replaceAll(w, ''), takeaway).trim();
  if (countChars(strippedTakeaway) < 6 || /^(这事|这件事|太)?离谱/.test(strippedTakeaway)) {
    return { ok: false, reason: '观众收获空洞，仅剩情绪宣泄' };
  }

  const missingEvidence = Array.isArray(candidate?.missingEvidence)
    ? candidate.missingEvidence.map((x) => String(x || '').trim()).filter(Boolean)
    : typeof candidate?.missingEvidence === 'string' && candidate.missingEvidence.trim()
      ? [candidate.missingEvidence.trim()]
      : [];

  let openingContrast = String(candidate?.openingContrast || '').trim();
  let missingEvidenceNote = String(candidate?.missingEvidenceNote || '').trim();
  let angleShrunk = false;

  if (missingEvidence.length > 0) {
    angleShrunk = true;
    openingContrast = openingContrast.replace(UNVERIFIED_ACCUSATION_RE, '公开口径差异');
    if (!missingEvidenceNote) {
      missingEvidenceNote = `暂缺一手材料（${missingEvidence.join('、')}），切口已自动收窄至公开可核查硬指标对比，不定性暴利或骗局。`;
    }
  }

  return {
    ok: true,
    angleShrunk,
    openingContrast,
    missingEvidenceNote,
  };
}

/** 第 3 关：情绪脱水、账目去钱测试与开场 30 秒空话黑名单关 */
export function checkDehydrationAndBlacklist(candidate) {
  const opening = String(candidate?.openingContrast || '').trim();
  if (countChars(opening) < 12) {
    return { ok: false, reason: '开场反差句过短，缺乏具象事实对比' };
  }

  const bl = checkOpeningBlacklist(opening);
  if (!bl.ok) {
    return { ok: false, reason: `开场 30 秒命中空话黑名单：${bl.hits[0].label}（${bl.hits[0].match}）` };
  }

  let dehydrated = opening;
  for (const word of EMOTIONAL_FILLER_WORDS) {
    dehydrated = dehydrated.replaceAll(word, '');
  }
  dehydrated = dehydrated.replace(/[！!？?~～\s]+/g, ' ').trim();

  const nums = extractExactNumbersFromText(dehydrated);
  const hasContrastMarker = /(比|但|却|不如|反差|对比|只有|高达|降至|涨至|超|vs|VS|相比|实际|公开)/.test(dehydrated);
  if (countChars(dehydrated) < 10 || (nums.length === 0 && !hasContrastMarker)) {
    return { ok: false, reason: '情绪脱水后缺少事实骨架或认知反差' };
  }

  if (candidate?.narrativeType === 'ledger') {
    const withoutMoney = dehydrated
      .replace(/[¥￥$]?\s*\d+(?:\.\d+)?\s*(?:元|块|万元|亿元|美元|美金|港币|欧元|人民币)/g, '')
      .trim();
    const hasStructuralConflict = /(成本|配料|成分|标准|比例|占比|毛利|结构|损耗|规则|条款|克重|含量|抽成|分摊|等级|差距|对比|指标|效率|时长|门槛)/.test(
      `${withoutMoney} ${candidate?.viewerTakeaway || ''}`,
    );
    if (!hasStructuralConflict) {
      return { ok: false, reason: '账目型选题未通过“去钱测试”：隐去金额后缺乏结构性失衡或规则冲突' };
    }
  }

  return { ok: true, dehydratedOpening: dehydrated };
}

export function inferEpistemicGrade(claim) {
  const existing = claim?.epistemicGrade;
  if (['official_verdict', 'primary_doc', 'media_test', 'public_question'].includes(existing)) {
    return existing;
  }
  const url = String(claim?.sourceUrl || claim?.url || '').toLowerCase();
  const text = `${claim?.claim || ''} ${claim?.publisher || ''}`.toLowerCase();
  if (/(gov\.cn|\.gov\/|samr|ftc\.gov|sec\.gov|court|处罚决定|监管通报|官方公报)/.test(`${url} ${text}`)) {
    return 'official_verdict';
  }
  if (/(doi\.org|arxiv\.org|openalex|nature\.com|science\.org|pubmed|who\.int|gb\/t|财报|招股书|国家标准|论文)/.test(`${url} ${text}`)) {
    return 'primary_doc';
  }
  if (/(实测|送检|评测|检测报告|sciencedaily|reuters|bloomberg|consumerreports)/.test(`${url} ${text}`)) {
    return 'media_test';
  }
  return 'public_question';
}

/** 第 4 关：一手硬数据实锤关（≥2 条含精确数值的一手记录 + ≥1 可核实原始 URL/DOI） */
export function checkHardNumbers(candidate) {
  const claims = Array.isArray(candidate?.factClaims) ? candidate.factClaims : [];
  const enriched = [];
  let numericCount = 0;
  let validUrlCount = 0;

  for (let i = 0; i < claims.length; i += 1) {
    const raw = claims[i] || {};
    const text = String(raw.claim || raw.quote || '').trim();
    const explicitAnchors = Array.isArray(raw.anchors) ? raw.anchors.map((a) => String(a || '').trim()).filter(Boolean) : [];
    const extracted = extractExactNumbersFromText(text);
    const anchors = [...new Set([...explicitAnchors, ...extracted])];
    const sourceUrl = String(raw.sourceUrl || raw.url || '').trim();
    const hasVerifiableLink = /^https?:\/\/[^\s]+/i.test(sourceUrl) || Boolean(extractDoi(sourceUrl)) || Boolean(extractArxivId(sourceUrl));
    const epistemicGrade = inferEpistemicGrade({ ...raw, sourceUrl });

    if (anchors.length > 0) numericCount += 1;
    if (hasVerifiableLink) validUrlCount += 1;

    let safeClaim = text;
    let complianceWarning = '';
    if (epistemicGrade === 'public_question' && /(坐实|实锤违规|确认违法)/.test(safeClaim)) {
      safeClaim = safeClaim.replace(/(坐实|实锤违规|确认违法)/g, '引发质疑');
      complianceWarning = '证据等级为 public_question，已自动将确定性定罪词降级为“引发质疑”。';
    }

    enriched.push({
      factId: raw.factId || `F${String(i + 1).padStart(2, '0')}`,
      claim: safeClaim,
      epistemicGrade,
      anchors: anchors.slice(0, 8),
      sourceUrl,
      ...(complianceWarning ? { complianceWarning } : {}),
    });
  }

  if (numericCount < 2) {
    return { ok: false, reason: `硬数据实锤不足：仅命中 ${numericCount} 条含精确数值锚点的记录（门槛 ≥ 2 条）` };
  }
  if (validUrlCount < 1) {
    return { ok: false, reason: '缺少可点击核实的原始 URL / DOI / 官方公报链接（门槛 ≥ 1 条）' };
  }

  return { ok: true, factClaims: enriched, numericCount, validUrlCount };
}

/** 第 5 关：视觉配比与一手证据可拍性预检关 */
export function checkVisualRecipe(candidate) {
  const recommendedCards =
    Array.isArray(candidate?.visualRecipe?.recommendedCards) && candidate.visualRecipe.recommendedCards.length > 0
      ? candidate.visualRecipe.recommendedCards.slice(0, 3)
      : getRecommendedCards(candidate?.trackId, candidate?.narrativeType);

  const primaryEvidenceAssets =
    Array.isArray(candidate?.visualRecipe?.primaryEvidenceAssets) && candidate.visualRecipe.primaryEvidenceAssets.length > 0
      ? candidate.visualRecipe.primaryEvidenceAssets.map((s) => String(s || '').trim()).filter(Boolean)
      : [
          '一手原始网页 / 官方公告 / 论文核心数据图表高清截图（保留原始数字与页眉出处）',
          '公开参数表或条款原文高亮裁切（微倾角 -3°~3° + 4px 白描边防 PPT 感）',
        ];

  if (primaryEvidenceAssets.length < 1 || recommendedCards.length < 1) {
    return { ok: false, reason: '缺少可展示的一手视觉载体或预绑动效卡' };
  }

  return {
    ok: true,
    visualRecipe: {
      targetRealEvidenceRatio: candidate?.visualRecipe?.targetRealEvidenceRatio || '>=55%',
      primaryEvidenceAssets,
      recommendedCards,
      readingBudgetHint:
        candidate?.visualRecipe?.readingBudgetHint ||
        '短标注留足2.5-3s纯阅读，原件截图总长8-9s（纯阅读约5s），总结算式>=3s',
    },
  };
}

/** 小红书去品牌品类泛化替换（按词长降序替换，避免短词截断长品牌名） */
export function debrandForXiaohongshu(title, namedEntities = [], categoryAlias = '这类热门产品') {
  let out = String(title || '').trim();
  const entities = Array.isArray(namedEntities)
    ? [...new Set(namedEntities.map((e) => String(e || '').trim()).filter((e) => e.length >= 2))].sort(
        (a, b) => b.length - a.length,
      )
    : [];
  const alias = String(categoryAlias || '这类热门产品').trim() || '这类热门产品';
  let replaced = false;

  for (const entity of entities) {
    if (out.includes(entity)) {
      out = out.split(entity).join(alias);
      replaced = true;
    } else if (new RegExp(entity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(out)) {
      out = out.replace(new RegExp(entity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), alias);
      replaced = true;
    }
  }

  return { title: out, replaced };
}

/** 第 6 关：8 平台硬字数上限（≤20 / ≤30 / ≤40）与小红书去品牌泛化关 */
export function enforcePlatformTitleLimits(candidate) {
  const rawTitles = candidate?.platformTitles && typeof candidate.platformTitles === 'object' ? candidate.platformTitles : {};
  const fallbackBase =
    String(
      rawTitles.shipinhao ||
        rawTitles.douyin ||
        rawTitles.bilibili ||
        candidate?.title ||
        candidate?.viewerTakeaway ||
        '',
    ).trim();

  if (!fallbackBase) {
    return { ok: false, reason: '缺少可用于生成 8 平台标题的基础标题文本' };
  }

  const namedEntities = Array.isArray(candidate?.namedEntities)
    ? candidate.namedEntities.map((e) => String(e || '').trim()).filter(Boolean)
    : [];
  const categoryAlias = String(candidate?.categoryAlias || '这类热门品类').trim();

  const platformTitles = {};
  let xiaohongshuBrandProtected = false;

  for (const spec of PLATFORM_SPECS) {
    let title = String(rawTitles[spec.id] || fallbackBase).trim();
    if (spec.debrand && namedEntities.length > 0) {
      const res = debrandForXiaohongshu(title, namedEntities, categoryAlias);
      title = res.title;
      if (res.replaced) xiaohongshuBrandProtected = true;
      // 即使原标题已不含品牌词，只要存在实体且已泛化，同样标注保护状态
      if (!namedEntities.some((e) => title.toLowerCase().includes(e.toLowerCase()))) {
        xiaohongshuBrandProtected = true;
      }
    }
    if (countChars(title) > spec.maxChars) {
      title = truncateByChars(title, spec.maxChars);
    }
    platformTitles[spec.id] = title;
  }

  return { ok: true, platformTitles, xiaohongshuBrandProtected };
}

/** 中文双字词组（Bigram）提取与 Jaccard 相似度 */
export function extractChineseBigrams(text) {
  const clean = String(text || '')
    .toLowerCase()
    .replace(/[^\u4e00-\u9fa5a-z0-9]/g, '');
  const chars = Array.from(clean);
  const set = new Set();
  if (chars.length < 2) {
    if (chars.length === 1) set.add(chars[0]);
    return set;
  }
  for (let i = 0; i < chars.length - 1; i += 1) {
    set.add(chars[i] + chars[i + 1]);
  }
  return set;
}

export function chineseBigramJaccard(a, b) {
  const setA = extractChineseBigrams(a);
  const setB = extractChineseBigrams(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const g of setA) {
    if (setB.has(g)) inter += 1;
  }
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : inter / union;
}

const TRACKING_QUERY_PARAMS = new Set([
  'fbclid',
  'gclid',
  'yclid',
  'dclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'spm',
  'from',
  'isappinstalled',
  'ref',
  'ref_src',
  'ref_url',
  'share_token',
  'vd_source',
  'buvid',
  'si',
  'igshid',
  'nsukey',
  'scene',
]);

export function normalizeCanonicalUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  const doi = extractDoi(s);
  if (doi) return `doi:${doi.toLowerCase()}`;
  const arxiv = extractArxivId(s);
  if (arxiv) return `arxiv:${arxiv.toLowerCase().replace(/v\d+$/, '')}`;
  try {
    const u = new URL(s);
    const kept = [];
    for (const [k, v] of u.searchParams.entries()) {
      const kl = k.toLowerCase();
      if (kl.startsWith('utm_') || TRACKING_QUERY_PARAMS.has(kl)) continue;
      kept.push([kl, v]);
    }
    kept.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
    const qs = kept.length > 0 ? `?${kept.map(([k, v]) => `${k}=${v}`).join('&')}` : '';
    return `${u.hostname.replace(/^www\./, '').toLowerCase()}${u.pathname.replace(/\/+$/, '')}${qs}`;
  } catch {
    return s.toLowerCase();
  }
}

/** 锁 2：URL / DOI / arXiv ID 精确去重 + 中文 Bigram Jaccard > 0.35 语义去重锁 */
export function isDuplicateCandidate(candidate, existingRecords = [], threshold = 0.35) {
  const candUrls = new Set(
    [
      candidate?.sourceUrl,
      ...(Array.isArray(candidate?.factClaims) ? candidate.factClaims.map((f) => f?.sourceUrl || f?.url) : []),
    ]
      .map(normalizeCanonicalUrl)
      .filter(Boolean),
  );

  const candTexts = [
    candidate?.title,
    candidate?.platformTitles?.shipinhao,
    candidate?.platformTitles?.douyin,
    candidate?.openingContrast,
  ]
    .map((s) => String(s || '').trim())
    .filter(Boolean);

  for (const rec of existingRecords) {
    const recUrls = Array.isArray(rec?.urls)
      ? rec.urls.map(normalizeCanonicalUrl).filter(Boolean)
      : [normalizeCanonicalUrl(rec?.sourceUrl || rec?.url)].filter(Boolean);
    for (const u of recUrls) {
      if (candUrls.has(u)) {
        return { duplicate: true, reason: `URL/DOI/arXiv 精确去重命中：${u}` };
      }
    }
    const recText = String(rec?.title || rec?.text || '').trim();
    if (recText) {
      for (const ct of candTexts) {
        const sim = chineseBigramJaccard(ct, recText);
        if (sim > threshold) {
          return { duplicate: true, reason: `中文 Bigram 相似度 ${sim.toFixed(2)} > ${threshold}（命中：${recText.slice(0, 24)}）` };
        }
      }
    }
  }

  return { duplicate: false };
}

/** 锁 1：六大叙事模型连续两期防重锁（与最近 2 期相同的叙事模型全部降权至队尾并标记锁定态） */
export function applyNarrativeRotationLock(candidates, recentNarrativeTypes = []) {
  const recent = (Array.isArray(recentNarrativeTypes) ? recentNarrativeTypes : []).filter((n) => Boolean(NARRATIVE_MODELS[n]));
  const lastOne = recent[0] || null;
  const recentTwo = recent.slice(0, 2);
  const recentSet = new Set(recentTwo);

  const primary = [];
  const demotedRecentSecond = [];
  const demotedLastOne = [];

  for (const cand of candidates) {
    const isLastSame = Boolean(lastOne && cand.narrativeType === lastOne);
    const isInRecentTwo = Boolean(recentSet.has(cand.narrativeType));
    const tagged = {
      ...cand,
      narrativeLocked: isInRecentTwo,
      narrativeLockHint: isLastSame
        ? `与上一期（${NARRATIVE_MODELS[lastOne].label}）相同，已触发连续两期防重锁自动排至队尾`
        : isInRecentTwo
          ? `与近两期内使用过的（${NARRATIVE_MODELS[cand.narrativeType].label}）重复，已触发防重锁排至队尾`
          : '',
    };
    if (isLastSame) demotedLastOne.push(tagged);
    else if (isInRecentTwo) demotedRecentSecond.push(tagged);
    else primary.push(tagged);
  }

  return [...primary, ...demotedRecentSecond, ...demotedLastOne];
}

/** 串行执行六关静默校验，返回 { passed, candidate, failedGate, reason } */
export function runSixGates(rawCandidate, { now = new Date(), existingRecords = [] } = {}) {
  const candidate = { ...rawCandidate };
  if (!NARRATIVE_MODELS[candidate.narrativeType]) {
    candidate.narrativeType = 'ledger';
  }
  candidate.narrativeLabel = NARRATIVE_MODELS[candidate.narrativeType].label;

  const g1 = checkFreshnessWindow(candidate, now);
  if (!g1.ok) return { passed: false, failedGate: 'G1_FRESHNESS', reason: g1.reason };

  const g2 = checkTakeawayAndShrinkAngle(candidate);
  if (!g2.ok) return { passed: false, failedGate: 'G2_TAKEAWAY', reason: g2.reason };
  candidate.openingContrast = g2.openingContrast;
  candidate.missingEvidenceNote = g2.missingEvidenceNote;

  const g3 = checkDehydrationAndBlacklist(candidate);
  if (!g3.ok) return { passed: false, failedGate: 'G3_DEHYDRATION', reason: g3.reason };

  const g4 = checkHardNumbers(candidate);
  if (!g4.ok) return { passed: false, failedGate: 'G4_HARD_NUMBERS', reason: g4.reason };
  candidate.factClaims = g4.factClaims;

  const g5 = checkVisualRecipe(candidate);
  if (!g5.ok) return { passed: false, failedGate: 'G5_VISUAL_RECIPE', reason: g5.reason };
  candidate.visualRecipe = g5.visualRecipe;

  const g6 = enforcePlatformTitleLimits(candidate);
  if (!g6.ok) return { passed: false, failedGate: 'G6_PLATFORM_TITLES', reason: g6.reason };
  candidate.platformTitles = g6.platformTitles;
  candidate.xiaohongshuBrandProtected = g6.xiaohongshuBrandProtected;

  const dup = isDuplicateCandidate(candidate, existingRecords);
  if (dup.duplicate) return { passed: false, failedGate: 'LOCK2_DEDUP', reason: dup.reason };

  return { passed: true, candidate };
}
