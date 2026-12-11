#!/usr/bin/env node
/**
 * event-media-v3 Academic Paper & Verifiable Data Research CLI
 * Ported & decoupled from event-media-v2 dual_track_researcher.mjs + document_parser.mjs.
 *
 * Sources (zero external npm dependencies):
 *   Academic track: OpenAlex, arXiv XML API, Crossref DOI API, Semantic Scholar Graph API
 *   Context track:  Wikipedia (zh/en + interlanguage links), Hacker News Algolia API
 *
 * Usage:
 *   node tools/paper-research/research.mjs search "<核心短词>" [--en "<en query>"] [--sources all|academic|openalex,arxiv,crossref,s2,wiki,hn] [--limit 12] [--topic-dir "项目输出/<编号>"] [--replace-unlocked]
 *   node tools/paper-research/research.mjs arxiv "<arxiv-id-or-url>" [--topic-dir "项目输出/<编号>"]
 *   node tools/paper-research/research.mjs doi "<doi-or-url>" [--topic-dir "项目输出/<编号>"]
 *   node tools/paper-research/research.mjs add-fact --topic-dir "项目输出/<编号>" --url "<https://...>" --title "<标题>" --quote "<原文摘录>" [--publisher "<机构>"] [--year "<年>"] [--date "<YYYY-MM-DD>"] [--track context|academic] [--lock]
 *   node tools/paper-research/research.mjs lock --topic-dir "项目输出/<编号>" [--ids F01,F02,...]
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ensureHotDir } from '../shared/cache-paths.mjs';
import { writeFileAtomic } from '../shared/fs-clean.mjs';

const RESEARCH_UA = 'EventMediaV3/3.0 (Verifiable Paper Research CLI; mailto:research@local.studio)';
const SEARCH_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const SANDBOX_NETWORK_BLOCKED_EXIT_CODE = 78;

export function isSandboxNetworkError(err) {
  const code = String(err?.code || err?.cause?.code || '').toUpperCase();
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || code === 'ENETUNREACH' || code === 'ECONNREFUSED') {
    return true;
  }
  const msg = String(err?.message || err || '');
  return /\b(?:ENOTFOUND|EAI_AGAIN|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ENETUNREACH)\b/i.test(msg);
}

function readHotCache(namespace, key, ttlMs) {
  try {
    const dir = ensureHotDir('research', namespace);
    const hash = createHash('sha1').update(String(key)).digest('hex');
    const file = path.join(dir, `${hash}.json`);
    if (!fs.existsSync(file)) return null;
    if (ttlMs > 0) {
      const st = fs.statSync(file);
      if (Date.now() - st.mtimeMs > ttlMs) return null;
    }
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function writeHotCache(namespace, key, value) {
  try {
    const dir = ensureHotDir('research', namespace);
    const hash = createHash('sha1').update(String(key)).digest('hex');
    writeFileAtomic(path.join(dir, `${hash}.json`), JSON.stringify(value), 'utf8');
  } catch { /* non-fatal cache write */ }
}

const EN_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'what', 'why', 'how', 'when', 'where',
  'who', 'which', 'are', 'was', 'were', 'been', 'have', 'has', 'had', 'does', 'did', 'can',
  'could', 'would', 'should', 'into', 'about', 'over', 'under', 'between', 'through', 'during',
]);

export function reconstructOpenAlexAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== 'object') return '';
  let maxPos = -1;
  for (const positions of Object.values(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const p of positions) {
      if (Number.isInteger(p) && p > maxPos) maxPos = p;
    }
  }
  if (maxPos < 0) return '';
  const words = new Array(maxPos + 1).fill('');
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const p of positions) {
      if (Number.isInteger(p) && p >= 0 && p <= maxPos) words[p] = word;
    }
  }
  return words.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

export function extractExactNumbersFromText(text) {
  // 先剥离 ISO 日期的 -MM-DD / -MM 后缀（保留 4 位年份），防止 2026-12-07 拆出 -12 / -07 伪负数
  const s = String(text || '').replace(/\b((?:1[5-9]|20)\d{2})-(?:0?[1-9]|1[0-2])(?:-(?:0?[1-9]|[12]\d|3[01]))?\b/g, '$1 ');
  const regex =
    /(?:\b\d+(?:\.\d+)?\s*[×x*]\s*10\^\{?-?\d+\}?|\b10\^\{?-?\d+\}?|[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?%?|[+-]?\d+(?:\.\d+)?%?(?:\s*(?:million|billion|trillion|万亿|亿|万))?)/gi;
  const raw = s.match(regex) || [];
  const out = [];
  const seen = new Set();
  for (const token of raw) {
    const clean = token.replace(/\s+/g, ' ').trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export function extractArxivId(input) {
  const s = String(input || '').trim();
  const urlMatch = s.match(
    /arxiv\.org\/(?:abs|pdf|html|e-print)\/([0-9]{4}\.[0-9]{4,5}(?:v\d+)?|[a-z-]+\/[0-9]{7}(?:v\d+)?)/i,
  );
  if (urlMatch) return urlMatch[1].replace(/\.pdf$/i, '');
  const prefixMatch = s.match(/\barxiv\s*:\s*([0-9]{4}\.[0-9]{4,5}(?:v\d+)?)/i);
  if (prefixMatch) return prefixMatch[1];
  const bareMatch = s.match(/^([0-9]{4}\.[0-9]{4,5}(?:v\d+)?)$/);
  return bareMatch ? bareMatch[1] : '';
}

export function extractDoi(input) {
  const s = String(input || '').trim();
  const m = s.match(/(10\.\d{4,9}\/[-._;()/:<>A-Z0-9]+)/i);
  if (!m) return '';
  let doi = m[1];
  while (doi.length > 0) {
    const last = doi[doi.length - 1];
    if (last === '.' || last === ',' || last === ';') {
      doi = doi.slice(0, -1);
    } else if (last === ')') {
      const opens = (doi.match(/\(/g) || []).length;
      const closes = (doi.match(/\)/g) || []).length;
      if (closes > opens) doi = doi.slice(0, -1);
      else break;
    } else {
      break;
    }
  }
  return doi;
}

function extractPrimaryYear(dateStr, textStr) {
  const dMatch = String(dateStr || '').match(/\b(1[5-9]\d{2}|20\d{2})\b/);
  if (dMatch) return dMatch[1];
  const tMatch = String(textStr || '').match(/\b(1[5-9]\d{2}|20\d{2})\b/);
  return tMatch ? tMatch[1] : '';
}

function tokenizeEnglishQuery(q) {
  return String(q || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !EN_STOPWORDS.has(t));
}

export function extractChineseCoreTerms(topic) {
  const cleaned = String(topic || '')
    .replace(/^(?:为什么|为何|如何|怎么|请问|到底|究竟|什么是|聊聊|解析|深度解读)/g, '')
    .replace(/(?:是什么|是怎么回事|真的吗|可能吗|为什么|为何|呢|吗|？|\?|！|!|。|，|,|；|;|：|:|“|”|"|「|」|《|》)/g, ' ')
    .trim();
  const baseParts = cleaned
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  const terms = new Set();
  for (const part of baseParts) {
    if (part.length <= 8) terms.add(part);
    const subParts = part
      .split(/(?:的|与|和|及|在|里|中|先|装进|对比|看清|背后|真相|原因|到底|为什么|为何|如何|怎么|等了\d+年|已经|正在|居然|竟然)/)
      .map((s) => s.replace(/^[0-9]+(?:年|月|日|个|次|倍|%|万|亿)?/, '').trim())
      .filter((s) => s.length >= 2 && s.length <= 10);
    for (const s of subParts) terms.add(s);
  }
  return [...terms];
}

/**
 * 检索词前置防呆校验：拦截直接将中文复合长问句裸发给英文学术库
 * 规则：若含中文且（汉字数 > 12 或含标点或含疑问词）且未提供 --en 英文学术词，则直接拒发请求
 */
export function validateSearchQuery(rawQuery, enHint = '') {
  const q = String(rawQuery || '').trim();
  const en = String(enHint || '').trim();
  if (!q) {
    return { ok: false, reason: '检索词不能为空' };
  }
  if (en) {
    return { ok: true };
  }
  const cjkChars = q.match(/[\u4e00-\u9fa5]/g) || [];
  if (cjkChars.length === 0) {
    return { ok: true };
  }
  const hasPunct = /[？?，,！!。；;：:]/.test(q);
  const hasQuestionWord = /(?:为什么|为何|到底|究竟|怎么|如何|是不是|能不能|真的吗)/.test(q);
  if (cjkChars.length > 12 || hasPunct || hasQuestionWord) {
    const suggested = extractChineseCoreTerms(q).slice(0, 3).join(' ');
    return {
      ok: false,
      reason: `禁止直接把中文长句/问句裸传给英文学术库（当前 ${cjkChars.length} 个汉字）：「${q}」。请拆为 2–4 个核心实体短词${suggested ? `（如 "${suggested}"）` : ''}并显式传入 --en "<English academic terms>" 后再检索（建议先不带 --topic-dir 预览切题后再落盘）。`,
    };
  }
  return { ok: true };
}

export function isCandidateRelevant(title, quote, { englishQueries = [], rawTopic = '' } = {}) {
  const hay = `${title} ${quote}`.toLowerCase();
  const titleLow = String(title || '').toLowerCase();
  const rawLow = String(rawTopic || '').toLowerCase().trim();

  if (rawLow.length >= 3 && hay.includes(rawLow)) return true;

  for (const zt of extractChineseCoreTerms(rawTopic)) {
    if (zt.length >= 2 && hay.includes(zt.toLowerCase())) return true;
  }

  for (const eq of englishQueries) {
    const tokens = tokenizeEnglishQuery(eq);
    if (tokens.length === 0) continue;
    if (tokens.length === 1) {
      if (titleLow.includes(tokens[0])) return true;
      continue;
    }
    const matchedInHay = tokens.filter((t) => hay.includes(t)).length;
    const matchedInTitle = tokens.filter((t) => titleLow.includes(t)).length;
    const needed = Math.max(2, Math.ceil(tokens.length * 0.55));
    if (matchedInHay >= needed && matchedInTitle >= 1) return true;
  }

  return false;
}

async function fetchJsonWithTimeout(url, headers = {}, timeoutMs = 12000) {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': RESEARCH_UA, ...headers },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    if (isSandboxNetworkError(err)) throw err;
    return null;
  }
}

export async function searchWikipedia(topic) {
  const results = [];
  let enCanonicalTitle = '';

  const zhSearch = await fetchJsonWithTimeout(
    `https://zh.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(topic)}&format=json&srlimit=2`,
    {},
    10000,
  );
  const zhHitTitle = zhSearch?.query?.search?.[0]?.title;
  if (zhHitTitle) {
    const [zhSummary, langLinkJson] = await Promise.all([
      fetchJsonWithTimeout(
        `https://zh.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(zhHitTitle)}`,
        {},
        10000,
      ),
      fetchJsonWithTimeout(
        `https://zh.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(zhHitTitle)}&prop=langlinks&lllang=en&format=json`,
        {},
        8000,
      ),
    ]);
    const pages = langLinkJson?.query?.pages || {};
    const firstPage = Object.values(pages)[0];
    const enTitle = firstPage?.langlinks?.[0]?.['*'];
    if (enTitle) enCanonicalTitle = enTitle;
    if (zhSummary?.extract && zhSummary?.content_urls?.desktop?.page) {
      results.push({
        title: `${zhSummary.title || zhHitTitle}（中文维基百科）`,
        url: zhSummary.content_urls.desktop.page,
        quote: String(zhSummary.extract).trim(),
        publisher: 'Wikipedia (zh)',
        date: zhSummary.timestamp ? String(zhSummary.timestamp).slice(0, 10) : '',
        track: 'context',
        score: 280,
      });
    }
  }

  // 若中文维基已给出规范英文词条，直接跳至英文摘要请求，消除白跑一轮跨洋 enSearch 的冗余 RTT
  let enHitTitle = enCanonicalTitle;
  if (!enHitTitle) {
    const enSearch = await fetchJsonWithTimeout(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(topic)}&format=json&srlimit=2`,
      {},
      10000,
    );
    enHitTitle = enSearch?.query?.search?.[0]?.title || '';
  }
  if (enHitTitle) {
    const enSummary = await fetchJsonWithTimeout(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(enHitTitle)}`,
      {},
      10000,
    );
    if (enSummary?.extract && enSummary?.content_urls?.desktop?.page) {
      results.push({
        title: `${enSummary.title || enHitTitle} (Wikipedia)`,
        url: enSummary.content_urls.desktop.page,
        quote: String(enSummary.extract).trim(),
        publisher: 'Wikipedia (en)',
        date: enSummary.timestamp ? String(enSummary.timestamp).slice(0, 10) : '',
        track: 'context',
        score: 300,
      });
    }
  }

  return { candidates: results, enCanonicalTitle };
}

export async function searchOpenAlex(query, limit = 8) {
  const cacheKey = `${query}|${limit}`;
  const cached = readHotCache('openalex', cacheKey, SEARCH_CACHE_TTL_MS);
  if (cached) return cached;
  const out = [];
  const data = await fetchJsonWithTimeout(
    `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${limit}&sort=relevance_score:desc`,
    {},
    12000,
  );
  for (const w of data?.results || []) {
    const title = String(w.title || '').trim();
    const fullAbstract = reconstructOpenAlexAbstract(w.abstract_inverted_index);
    const link = w.doi || w.id || '';
    if (title && link && fullAbstract.length >= 40) {
      out.push({
        title,
        url: link,
        quote: fullAbstract,
        publisher: w.primary_location?.source?.display_name || 'OpenAlex',
        date: w.publication_year ? String(w.publication_year) : '',
        cited_by_count: Number(w.cited_by_count || 0),
        track: 'academic',
        score: 500 + Math.min(400, Number(w.cited_by_count || 0)),
      });
    }
  }
  if (out.length > 0) writeHotCache('openalex', cacheKey, out);
  return out;
}

export async function searchArxiv(query, limit = 8) {
  const out = [];
  try {
    const url = `https://export.arxiv.org/api/query?search_query=ti:${encodeURIComponent(query)}+OR+abs:${encodeURIComponent(query)}&sortBy=relevance&sortOrder=descending&max_results=${limit}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': RESEARCH_UA },
      signal: AbortSignal.timeout(14000),
    });
    if (!res.ok) return out;
    const xml = await res.text();
    for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
      const block = m[1];
      const title = (block.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '').replace(/\s+/g, ' ').trim();
      const summary = (block.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] || '').replace(/\s+/g, ' ').trim();
      const idUrl = (block.match(/<id>([\s\S]*?)<\/id>/)?.[1] || '').trim();
      const published = (block.match(/<published>([\s\S]*?)<\/published>/)?.[1] || '').slice(0, 10);
      const authors = [...block.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/g)].map((a) => a[1].trim());
      if (title && idUrl && summary.length >= 40) {
        out.push({
          title,
          url: idUrl,
          quote: summary,
          authors: authors.slice(0, 5),
          publisher: 'arXiv',
          date: published,
          track: 'academic',
          score: 480,
        });
      }
    }
  } catch (err) {
    if (isSandboxNetworkError(err)) throw err;
    // non-fatal
  }
  return out;
}

export async function fetchArxivById(arxivId) {
  const cleanId = extractArxivId(arxivId) || String(arxivId || '').trim();
  if (!cleanId) throw new Error('无效的 arXiv ID 或链接');
  const url = `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(cleanId)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': RESEARCH_UA },
    signal: AbortSignal.timeout(14000),
  });
  if (!res.ok) throw new Error(`arXiv API HTTP ${res.status}`);
  const xml = await res.text();
  const entry = xml.match(/<entry>([\s\S]*?)<\/entry>/)?.[1];
  if (!entry) throw new Error(`未在 arXiv 找到论文：${cleanId}`);
  const title = (entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '').replace(/\s+/g, ' ').trim();
  const summary = (entry.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] || '').replace(/\s+/g, ' ').trim();
  const published = (entry.match(/<published>([\s\S]*?)<\/published>/)?.[1] || '').slice(0, 10);
  const doi = (entry.match(/<arxiv:doi[^>]*>([\s\S]*?)<\/arxiv:doi>/)?.[1] || '').trim();
  const authors = [...entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/g)].map((a) => a[1].trim());
  return {
    title,
    url: `https://arxiv.org/abs/${cleanId}`,
    pdf_url: `https://arxiv.org/pdf/${cleanId}.pdf`,
    doi: doi ? `https://doi.org/${doi}` : '',
    authors,
    quote: summary,
    publisher: 'arXiv',
    date: published,
    track: 'academic',
    score: 1000,
  };
}

export async function searchCrossref(query, limit = 6) {
  const out = [];
  const data = await fetchJsonWithTimeout(
    `https://api.crossref.org/works?query.title=${encodeURIComponent(query)}&rows=${limit}`,
    {},
    12000,
  );
  for (const it of data?.message?.items || []) {
    const title = String(it.title?.[0] || '').trim();
    const rawAbs = String(it.abstract || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!rawAbs || rawAbs.length < 40) continue;
    const link = it.DOI ? `https://doi.org/${it.DOI}` : it.URL || '';
    const yr = it.published?.['date-parts']?.[0]?.[0] || '';
    if (title && link) {
      out.push({
        title,
        url: link,
        quote: rawAbs,
        publisher: it['container-title']?.[0] || it.publisher || 'Crossref',
        date: yr ? String(yr) : '',
        cited_by_count: Number(it['is-referenced-by-count'] || 0),
        track: 'academic',
        score: 450 + Math.min(300, Number(it['is-referenced-by-count'] || 0)),
      });
    }
  }
  return out;
}

export async function fetchByDoi(doiInput) {
  const doi = extractDoi(doiInput);
  if (!doi) throw new Error('无效的 DOI 或链接');
  const [cr, oa] = await Promise.all([
    fetchJsonWithTimeout(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, {}, 12000),
    fetchJsonWithTimeout(`https://api.openalex.org/works/https://doi.org/${encodeURIComponent(doi)}`, {}, 12000),
  ]);
  const item = cr?.message;
  const title = String(oa?.title || item?.title?.[0] || '').trim();
  const oaAbs = reconstructOpenAlexAbstract(oa?.abstract_inverted_index);
  const crAbs = String(item?.abstract || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const quote = oaAbs.length >= crAbs.length ? oaAbs : crAbs;
  if (!title) throw new Error(`未查到 DOI：${doi}`);
  const yr = oa?.publication_year || item?.published?.['date-parts']?.[0]?.[0] || '';
  return {
    title,
    url: `https://doi.org/${doi}`,
    quote: quote || '(无公开摘要，仅返回元数据)',
    publisher: oa?.primary_location?.source?.display_name || item?.['container-title']?.[0] || 'Crossref/OpenAlex',
    date: yr ? String(yr) : '',
    cited_by_count: Number(oa?.cited_by_count ?? item?.['is-referenced-by-count'] ?? 0),
    track: 'academic',
    score: 1000,
  };
}

export async function searchSemanticScholar(query, limit = 6, apiKey = process.env.SEMANTIC_SCHOLAR_API_KEY || '') {
  const out = [];
  const headers = apiKey ? { 'x-api-key': apiKey } : {};
  const data = await fetchJsonWithTimeout(
    `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(query)}&limit=${limit}&fields=title,abstract,year,url,citationCount,venue`,
    headers,
    12000,
  );
  for (const p of data?.data || []) {
    const title = String(p.title || '').trim();
    const abstract = String(p.abstract || '').trim();
    const link = String(p.url || '').trim();
    if (title && abstract.length >= 40 && link) {
      out.push({
        title,
        url: link,
        quote: abstract,
        publisher: p.venue || 'Semantic Scholar',
        date: p.year ? String(p.year) : '',
        cited_by_count: Number(p.citationCount || 0),
        track: 'academic',
        score: 460 + Math.min(350, Number(p.citationCount || 0)),
      });
    }
  }
  return out;
}

export async function searchHackerNews(query, limit = 6) {
  const out = [];
  const data = await fetchJsonWithTimeout(
    `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=${limit}`,
    {},
    9000,
  );
  for (const h of data?.hits || []) {
    const title = String(h.title || '').trim();
    const link = h.url || (h.objectID ? `https://news.ycombinator.com/item?id=${h.objectID}` : '');
    const storyText = String(h.story_text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const date = String(h.created_at || '').slice(0, 10);
    const points = Number(h.points || 0);
    const comments = Number(h.num_comments || 0);
    if (points < 5 && !storyText) continue;
    const quote = storyText
      ? `${title} — ${storyText}`
      : `${title} (Published ${date}, Hacker News: ${points} points, ${comments} comments)`;
    if (title && link) {
      out.push({
        title,
        url: link,
        quote,
        publisher: 'Hacker News',
        date,
        track: 'context',
        score: 220 + Math.min(250, points),
      });
    }
  }
  return out;
}

export function buildDossier(topic, queryTerms, rawCandidates, limit = 12) {
  const sorted = [...rawCandidates].sort((a, b) => (b.score || 0) - (a.score || 0));
  const seen = new Set();
  const deduped = [];
  for (const c of sorted) {
    const titleKey = String(c.title || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, '');
    const urlKey = String(c.url || '').toLowerCase().replace(/\/+$/, '');
    if (!titleKey || seen.has(titleKey) || (urlKey && seen.has(urlKey))) continue;
    seen.add(titleKey);
    if (urlKey) seen.add(urlKey);
    deduped.push(c);
    if (deduped.length >= limit) break;
  }

  const facts = deduped.map((src, idx) => {
    const factId = `F${String(idx + 1).padStart(2, '0')}`;
    const year = extractPrimaryYear(src.date, `${src.title} ${src.quote}`);
    const numbers = extractExactNumbersFromText(`${src.date} ${src.title} ${src.quote}`);
    if (year && !numbers.includes(year)) numbers.unshift(year);
    return {
      fact_id: factId,
      source_title: src.title,
      publisher: src.publisher,
      year,
      date: src.date || '',
      cited_by_count: src.cited_by_count ?? null,
      url: src.url,
      track: src.track,
      numbers: numbers.slice(0, 20),
      quote: src.quote,
      ...(src.locked ? { locked: true } : {}),
      ...(src.origin ? { origin: src.origin } : {}),
      ...(src.lockedAt ? { lockedAt: src.lockedAt } : {}),
    };
  });

  return {
    topic,
    query_terms: queryTerms,
    generated_at: new Date().toISOString(),
    source_stats: {
      total_facts: facts.length,
      academic_count: facts.filter((f) => f.track === 'academic').length,
      context_count: facts.filter((f) => f.track === 'context').length,
      locked_count: facts.filter((f) => f.locked === true).length,
      deep_research_count: facts.filter((f) => f.origin === 'deep_research').length,
    },
    facts,
    timeline: facts
      .filter((f) => f.year)
      .sort((a, b) => Number(a.year) - Number(b.year))
      .map((f) => ({ fact_id: f.fact_id, year: f.year, title: f.source_title, url: f.url })),
  };
}

function normalizeFactDedupKeys(fact) {
  const keys = [];
  const url = String(fact?.url || '').trim().toLowerCase().replace(/\/+$/, '');
  if (url) keys.push(`url:${url}`);
  const doi = extractDoi(url || fact?.source_title || '');
  if (doi) keys.push(`doi:${doi.toLowerCase()}`);
  const arxiv = extractArxivId(url || fact?.source_title || '');
  if (arxiv) keys.push(`arxiv:${arxiv.toLowerCase()}`);
  const titleKey = String(fact?.source_title || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, '');
  if (titleKey && titleKey.length >= 6) keys.push(`title:${titleKey}`);
  return keys;
}

/**
 * 锁定优先 + 增量去重合并：
 * - 所有 locked: true（含 locked-evidence.json 快照）条目 100% 置顶保留，F01..F0k 编号永不漂移；
 * - options.replaceUnlocked=true 时清空历史未锁定草稿（消除跑偏草稿粘滞），仅保留锁定证据 + 本次新检索条目；
 * - 默认（replaceUnlocked=false）保留既有非锁定条目，与本次新深挖条目按 URL / DOI / arXiv / 标题严格去重后顺延编号追加。
 */
export function mergeLockedAndFreshDossier(existingDossier, freshDossier, lockedSnapshot = null, options = {}) {
  const replaceUnlocked = Boolean(options?.replaceUnlocked);
  const lockedPool = [];
  const existingUnlockedPool = [];
  const snapFacts = Array.isArray(lockedSnapshot?.facts) ? lockedSnapshot.facts : [];
  const prevFacts = Array.isArray(existingDossier?.facts) ? existingDossier.facts : [];
  const freshFacts = Array.isArray(freshDossier?.facts) ? freshDossier.facts : [];

  for (const f of snapFacts) {
    lockedPool.push({ ...f, locked: true, origin: f.origin || 'radar_verified' });
  }
  for (const f of prevFacts) {
    if (f?.locked === true) {
      lockedPool.push({ ...f, locked: true, origin: f.origin || 'radar_verified' });
    } else if (f && !replaceUnlocked) {
      existingUnlockedPool.push(f);
    }
  }

  const seen = new Set();
  const merged = [];
  const pushUnique = (fact, defaultOrigin) => {
    const keys = normalizeFactDedupKeys(fact);
    if (keys.length === 0) return false;
    if (keys.some((k) => seen.has(k))) return false;
    for (const k of keys) seen.add(k);
    merged.push({
      ...fact,
      origin: fact.origin || defaultOrigin,
    });
    return true;
  };

  for (const f of lockedPool) pushUnique(f, 'radar_verified');
  for (const f of existingUnlockedPool) pushUnique(f, 'deep_research');
  let addedCount = 0;
  for (const f of freshFacts) {
    if (pushUnique({ ...f, locked: Boolean(f.locked) }, f.origin || 'deep_research')) addedCount += 1;
  }

  const renumbered = merged.map((f, idx) => ({
    ...f,
    fact_id: `F${String(idx + 1).padStart(2, '0')}`,
  }));

  const queryTerms = [
    ...new Set([
      ...(!replaceUnlocked && Array.isArray(existingDossier?.query_terms) ? existingDossier.query_terms : []),
      ...(Array.isArray(freshDossier?.query_terms) ? freshDossier.query_terms : []),
    ]),
  ];

  return {
    topic: existingDossier?.topic || freshDossier?.topic || '',
    query_terms: queryTerms,
    generated_at: new Date().toISOString(),
    merge_meta: {
      locked_preserved: renumbered.filter((f) => f.locked === true).length,
      added_new_deduped: addedCount,
      replaced_unlocked: replaceUnlocked,
    },
    source_stats: {
      total_facts: renumbered.length,
      academic_count: renumbered.filter((f) => f.track === 'academic').length,
      context_count: renumbered.filter((f) => f.track === 'context').length,
      locked_count: renumbered.filter((f) => f.locked === true).length,
      deep_research_count: renumbered.filter((f) => f.origin === 'deep_research').length,
    },
    facts: renumbered,
    timeline: renumbered
      .filter((f) => f.year)
      .sort((a, b) => Number(a.year) - Number(b.year))
      .map((f) => ({ fact_id: f.fact_id, year: f.year, title: f.source_title, url: f.url })),
  };
}

export function renderDossierMarkdown(dossier) {
  const lines = [
    `# 可溯源论文与数据档案：${dossier.topic}`,
    '',
    `- **检索词**：${dossier.query_terms.join(' / ')}`,
    `- **信源统计**：共 ${dossier.source_stats.total_facts} 条（学术论文 ${dossier.source_stats.academic_count} 条，背景/社区 ${dossier.source_stats.context_count} 条）`,
    `- **生成时间**：${dossier.generated_at}`,
    '',
    '## 一手事实清单（F01–Fnn）',
    '',
  ];
  for (const f of dossier.facts) {
    const cite = f.cited_by_count != null ? ` · 被引 ${f.cited_by_count}` : '';
    lines.push(`### ${f.fact_id} · ${f.source_title}`);
    lines.push(`- **来源**：${f.publisher}${f.year ? ` (${f.year})` : ''}${cite} · [${f.track}]`);
    lines.push(`- **链接**：${f.url}`);
    if (f.numbers.length > 0) lines.push(`- **关键数值锚点**：\`${f.numbers.slice(0, 10).join('`, `')}\``);
    lines.push(`- **原文摘要**：${f.quote.slice(0, 500)}${f.quote.length > 500 ? '…' : ''}`);
    lines.push('');
  }
  return lines.join('\n');
}

function parseSources(flag) {
  const raw = String(flag || 'all').toLowerCase().trim();
  if (raw === 'all') return new Set(['openalex', 'arxiv', 'crossref', 's2', 'wiki', 'hn']);
  if (raw === 'academic') return new Set(['openalex', 'arxiv', 'crossref', 's2']);
  return new Set(raw.split(',').map((s) => s.trim()).filter(Boolean));
}

export function renderSourceLedgerMarkdown(dossier) {
  const lines = [
    `# 来源台账：${dossier.topic}`,
    '',
    `> 生成时间：${dossier.generated_at} · 供镜头 \`<SourceCredit />\` 标注与平台申诉溯源`,
    '',
    '| 编号 | 发布/年份 | 来源机构 | 标题 | 链接 | 使用镜头（待填） |',
    '|---|---|---|---|---|---|',
  ];
  for (const f of dossier.facts) {
    const safeTitle = String(f.source_title || '').replace(/\|/g, '\\|');
    const safePub = String(f.publisher || '').replace(/\|/g, '\\|');
    lines.push(`| ${f.fact_id} | ${f.year || '-'} | ${safePub} | ${safeTitle} | ${f.url} | |`);
  }
  lines.push('');
  return lines.join('\n');
}

function resolveCopyDir(topicDir) {
  return path.basename(topicDir) === '文案' ? topicDir : path.join(topicDir, '文案');
}

function readTopicMetaNearCopyDir(copyDir) {
  const topicRoot = path.dirname(copyDir);
  const metaPath = path.join(topicRoot, '选题.json');
  if (!fs.existsSync(metaPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  } catch {
    return null;
  }
}

function writeToTopicDir(topicDir, dossier, options = {}) {
  const targetDir = resolveCopyDir(topicDir);
  fs.mkdirSync(targetDir, { recursive: true });
  const jsonPath = path.join(targetDir, 'research-dossier.json');
  const mdPath = path.join(targetDir, 'research-dossier.md');
  const ledgerPath = path.join(targetDir, 'source-ledger.md');
  const lockedPath = path.join(targetDir, 'locked-evidence.json');

  let existingDossier = null;
  let lockedSnapshot = null;
  if (fs.existsSync(jsonPath)) {
    try { existingDossier = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch { /* ignore */ }
  }
  if (fs.existsSync(lockedPath)) {
    try { lockedSnapshot = JSON.parse(fs.readFileSync(lockedPath, 'utf8')); } catch { /* ignore */ }
  }

  const finalDossier =
    existingDossier || lockedSnapshot
      ? mergeLockedAndFreshDossier(existingDossier, dossier, lockedSnapshot, options)
      : dossier;

  fs.writeFileSync(jsonPath, JSON.stringify(finalDossier, null, 2) + '\n', 'utf8');
  fs.writeFileSync(mdPath, renderDossierMarkdown(finalDossier), 'utf8');
  fs.writeFileSync(ledgerPath, renderSourceLedgerMarkdown(finalDossier), 'utf8');
  return { jsonPath, mdPath, ledgerPath, dossier: finalDossier };
}

/**
 * 登记一条核实过的非学术一手信源（企业公告、行业研报、国标/法规等）至 research-dossier.json，
 * 并同步刷新 research-dossier.md 与 source-ledger.md；可选直接锁定并冻结到 locked-evidence.json。
 */
export function addManualFactToTopicDir(
  topicDir,
  { url, title, quote, publisher = 'Primary Web Source', year = '', date = '', track = 'context', lock = false } = {},
) {
  const cleanUrl = String(url || '').trim();
  const cleanTitle = String(title || '').trim();
  const cleanQuote = String(quote || '').trim();
  if (!topicDir) throw new Error('add-fact 必须提供 --topic-dir');
  if (!/^https?:\/\//i.test(cleanUrl)) throw new Error('add-fact 的 --url 必须是 http(s) 直链');
  if (!cleanTitle) throw new Error('add-fact 必须提供 --title');
  if (!cleanQuote) throw new Error('add-fact 必须提供 --quote 原文摘录');

  const copyDir = resolveCopyDir(topicDir);
  const meta = readTopicMetaNearCopyDir(copyDir);
  const topicLabel = meta?.title || cleanTitle;
  const normalizedTrack = track === 'academic' ? 'academic' : 'context';
  const lockedAt = lock ? new Date().toISOString() : '';

  const singleDossier = buildDossier(
    topicLabel,
    [publisher || 'manual-fact'],
    [
      {
        title: cleanTitle,
        url: cleanUrl,
        quote: cleanQuote,
        publisher: String(publisher || 'Primary Web Source').trim(),
        date: String(date || year || '').trim(),
        track: normalizedTrack,
        score: 950,
        origin: 'manual_verified',
        ...(lock ? { locked: true, lockedAt } : {}),
      },
    ],
    1,
  );

  const written = writeToTopicDir(topicDir, singleDossier);
  if (lock) {
    const lockedRes = lockFactsInTopicDir(topicDir, []);
    return { ...written, locked: lockedRes };
  }
  return written;
}

/**
 * 将 research-dossier.json 中指定（或全部）已核实条目打标 locked: true 并冻结至 文案/locked-evidence.json，
 * 补齐手动新建选题缺少种子快照的闭环。
 */
export function lockFactsInTopicDir(topicDir, ids = []) {
  if (!topicDir) throw new Error('lock 必须提供 --topic-dir');
  const copyDir = resolveCopyDir(topicDir);
  const jsonPath = path.join(copyDir, 'research-dossier.json');
  const mdPath = path.join(copyDir, 'research-dossier.md');
  const ledgerPath = path.join(copyDir, 'source-ledger.md');
  const lockedPath = path.join(copyDir, 'locked-evidence.json');

  if (!fs.existsSync(jsonPath)) {
    throw new Error(`未找到 ${jsonPath}，请先检索或登记一手信源后再执行 lock`);
  }
  const dossier = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const facts = Array.isArray(dossier.facts) ? dossier.facts : [];
  if (facts.length === 0) {
    throw new Error('research-dossier.json 中没有任何可锁定的事实条目');
  }

  const idSet = new Set(
    (Array.isArray(ids) ? ids : [])
      .map((x) => String(x || '').trim().toUpperCase())
      .filter(Boolean),
  );
  const lockAll = idSet.size === 0;
  const nowIso = new Date().toISOString();

  const lockedList = [];
  const unlockedList = [];
  for (const f of facts) {
    const fid = String(f.fact_id || '').toUpperCase();
    const shouldLock = f.locked === true || lockAll || idSet.has(fid);
    if (shouldLock) {
      lockedList.push({
        ...f,
        locked: true,
        lockedAt: f.lockedAt || nowIso,
        origin: f.origin || 'manual_verified',
      });
    } else {
      unlockedList.push(f);
    }
  }

  if (lockedList.length === 0) {
    throw new Error(`未匹配到指定的 fact_id：${[...idSet].join(', ')}`);
  }

  const ordered = [...lockedList, ...unlockedList].map((f, idx) => ({
    ...f,
    fact_id: `F${String(idx + 1).padStart(2, '0')}`,
  }));
  const lockedOnly = ordered.filter((f) => f.locked === true);

  const updated = {
    ...dossier,
    generated_at: nowIso,
    source_stats: {
      total_facts: ordered.length,
      academic_count: ordered.filter((f) => f.track === 'academic').length,
      context_count: ordered.filter((f) => f.track === 'context').length,
      locked_count: lockedOnly.length,
      deep_research_count: ordered.filter((f) => f.origin === 'deep_research').length,
    },
    facts: ordered,
    timeline: ordered
      .filter((f) => f.year)
      .sort((a, b) => Number(a.year) - Number(b.year))
      .map((f) => ({ fact_id: f.fact_id, year: f.year, title: f.source_title, url: f.url })),
  };

  const meta = readTopicMetaNearCopyDir(copyDir);
  const snapshot = {
    topicId: meta?.id || path.basename(path.dirname(copyDir)),
    topicTitle: meta?.title || dossier.topic || '',
    lockedAt: nowIso,
    note: '阶段 0 核验固化的种子证据只读快照；下游运行 research.mjs 仅增量去重追加，严禁删除或覆写此清单中的证据。',
    lockedCount: lockedOnly.length,
    facts: lockedOnly,
  };

  fs.writeFileSync(jsonPath, JSON.stringify(updated, null, 2) + '\n', 'utf8');
  fs.writeFileSync(mdPath, renderDossierMarkdown(updated), 'utf8');
  fs.writeFileSync(ledgerPath, renderSourceLedgerMarkdown(updated), 'utf8');
  fs.writeFileSync(lockedPath, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');

  return { jsonPath, mdPath, ledgerPath, lockedPath, lockedCount: lockedOnly.length, dossier: updated };
}

async function runCli(argv) {
  const cmd = argv[0];
  const arg1 = argv[1];
  const opt = (k, def = '') => {
    const i = argv.indexOf(`--${k}`);
    if (i < 0 || i + 1 >= argv.length) return def;
    const next = argv[i + 1];
    return next && !next.startsWith('--') ? next : def;
  };
  const hasFlag = (k) => argv.includes(`--${k}`);
  const limit = Math.max(1, Math.min(30, Number(opt('limit', '12')) || 12));
  const topicDir = opt('topic-dir', '');
  const replaceUnlocked = hasFlag('replace-unlocked');

  const needsArg1 = cmd !== 'add-fact' && cmd !== 'lock';
  if (!cmd || (needsArg1 && !arg1) || cmd === '--help' || cmd === '-h') {
    console.log(
      [
        '用法：',
        '  node tools/paper-research/research.mjs search "<核心短词>" [--en "<英文学术词>"] [--sources all|academic|openalex,arxiv,crossref,s2,wiki,hn] [--limit 12] [--topic-dir "项目输出/<编号>"] [--replace-unlocked]',
        '  node tools/paper-research/research.mjs arxiv "<arXiv ID 或链接>" [--topic-dir "项目输出/<编号>"]',
        '  node tools/paper-research/research.mjs doi "<DOI 或链接>" [--topic-dir "项目输出/<编号>"]',
        '  node tools/paper-research/research.mjs add-fact --topic-dir "项目输出/<编号>" --url "<https://...>" --title "<标题>" --quote "<原文摘录>" [--publisher "<机构>"] [--year "<年>"] [--date "<YYYY-MM-DD>"] [--track context|academic] [--lock]',
        '  node tools/paper-research/research.mjs lock --topic-dir "项目输出/<编号>" [--ids F01,F02,...]',
      ].join('\n'),
    );
    process.exit(cmd ? 0 : 1);
  }

  if (cmd === 'add-fact') {
    const res = addManualFactToTopicDir(topicDir, {
      url: opt('url', ''),
      title: opt('title', ''),
      quote: opt('quote', ''),
      publisher: opt('publisher', 'Primary Web Source'),
      year: opt('year', ''),
      date: opt('date', ''),
      track: opt('track', 'context'),
      lock: hasFlag('lock'),
    });
    console.log(
      JSON.stringify(
        {
          ok: true,
          command: 'add-fact',
          topicDir,
          total_facts: res.dossier.facts.length,
          locked_count: res.dossier.source_stats.locked_count,
          jsonPath: res.jsonPath,
          ...(res.locked ? { lockedPath: res.locked.lockedPath } : {}),
        },
        null,
        2,
      ),
    );
    return;
  }

  if (cmd === 'lock') {
    const idsRaw = opt('ids', '');
    const ids = idsRaw ? idsRaw.split(',').map((s) => s.trim()).filter(Boolean) : [];
    const res = lockFactsInTopicDir(topicDir, ids);
    console.log(
      JSON.stringify(
        {
          ok: true,
          command: 'lock',
          topicDir,
          lockedCount: res.lockedCount,
          lockedPath: res.lockedPath,
          jsonPath: res.jsonPath,
        },
        null,
        2,
      ),
    );
    return;
  }

  let dossier;
  if (cmd === 'arxiv') {
    const item = await fetchArxivById(arg1);
    dossier = buildDossier(item.title, [arg1], [item], 1);
  } else if (cmd === 'doi') {
    const item = await fetchByDoi(arg1);
    dossier = buildDossier(item.title, [arg1], [item], 1);
  } else if (cmd === 'search') {
    const sources = parseSources(opt('sources', 'all'));
    const enHint = opt('en', '').trim();
    const qCheck = validateSearchQuery(arg1, enHint);
    if (!qCheck.ok) {
      console.error(`[paper-research] [QUERY_REJECTED] ${qCheck.reason}`);
      process.exit(2);
    }

    const rawCandidates = [];
    const englishQueries = [];
    if (enHint) englishQueries.push(enHint);
    if (/^[a-zA-Z0-9\s:,'"-]+$/.test(arg1) && !englishQueries.includes(arg1)) englishQueries.push(arg1);

    if (sources.has('wiki')) {
      const wiki = await searchWikipedia(arg1);
      if (wiki.enCanonicalTitle && !englishQueries.includes(wiki.enCanonicalTitle)) {
        englishQueries.push(wiki.enCanonicalTitle);
      }
      rawCandidates.push(...wiki.candidates);
    }

    const queryTerm = englishQueries[0] || arg1;
    const tasks = [];
    if (sources.has('openalex')) tasks.push(searchOpenAlex(queryTerm, limit));
    if (sources.has('arxiv')) tasks.push(searchArxiv(queryTerm, limit));
    if (sources.has('crossref')) tasks.push(searchCrossref(queryTerm, Math.min(limit, 8)));
    if (sources.has('s2')) tasks.push(searchSemanticScholar(queryTerm, Math.min(limit, 8)));
    if (sources.has('hn')) tasks.push(searchHackerNews(queryTerm, Math.min(limit, 6)));

    const settled = await Promise.allSettled(tasks);
    let sandboxErr = null;
    for (const r of settled) {
      if (r.status === 'fulfilled' && Array.isArray(r.value)) {
        rawCandidates.push(...r.value);
      } else if (r.status === 'rejected' && isSandboxNetworkError(r.reason)) {
        sandboxErr = r.reason;
      }
    }
    if (rawCandidates.length === 0 && sandboxErr) {
      throw sandboxErr;
    }

    const relevanceCtx = { englishQueries, rawTopic: arg1 };
    const filtered = rawCandidates.filter((c) => isCandidateRelevant(c.title, c.quote, relevanceCtx));
    if (rawCandidates.length > 0 && filtered.length === 0) {
      console.error(
        `[paper-research] [RELEVANCE_ZERO] 远端返回 ${rawCandidates.length} 条原始候选，但相关性门禁全部淘汰（0 命中），已拒绝写入磁盘以避免污染 research-dossier.json。请拆分为更精准的核心词并显式传入 --en "<English academic terms>" 后重试。`,
      );
      process.exit(3);
    }
    dossier = buildDossier(arg1, [...new Set([arg1, ...englishQueries])], filtered, limit);
  } else {
    throw new Error(`未知子命令：${cmd}（支持 search / arxiv / doi / add-fact / lock）`);
  }

  let written = null;
  if (topicDir) {
    written = writeToTopicDir(topicDir, dossier, { replaceUnlocked });
  }

  console.log(
    JSON.stringify(
      {
        ok: dossier.facts.length > 0,
        topic: dossier.topic,
        query_terms: dossier.query_terms,
        source_stats: dossier.source_stats,
        written,
        facts_preview: dossier.facts.map((f) => ({
          fact_id: f.fact_id,
          year: f.year,
          publisher: f.publisher,
          title: f.source_title,
          numbers: f.numbers.slice(0, 6),
          url: f.url,
        })),
      },
      null,
      2,
    ),
  );
  if (dossier.facts.length === 0) process.exit(2);
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  runCli(process.argv.slice(2)).catch((err) => {
    const blocked = isSandboxNetworkError(err);
    const msg = err instanceof Error ? err.message : String(err);
    if (blocked) {
      console.error(`[paper-research] [SANDBOX_NETWORK_BLOCKED] 外网/DNS 被沙盒拦截（${msg}），请显式开启联网权限后重试`);
      process.exit(SANDBOX_NETWORK_BLOCKED_EXIT_CODE);
    }
    console.error(`[paper-research] ${msg}`);
    process.exit(1);
  });
}
