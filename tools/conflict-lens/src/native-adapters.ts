import type { SourceFeedConfig, SourceFeedType } from './schema.ts';
import { buildHttpEndpoint, decodeXmlEntities } from './utils.ts';

export interface ParsedFeedEntry {
  title: string;
  summary: string;
  rawSummaryHtml: string;
  link: string;
  published: string;
  views?: number;
  comments?: number;
}

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const BROWSER_JSON_HEADERS: Record<string, string> = {
  'User-Agent': BROWSER_UA,
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
};

const NATIVE_ADAPTER_TYPES = new Set<SourceFeedType>([
  'hf_papers_api',
  'github_trending_html',
  'zhihu_hot_api',
  'bilibili_ranking_api',
  'bilibili_up_api',
  'douyin_hot_api',
  'toutiao_hot_api',
]);

export function isNativeDirectFeedType(type: SourceFeedType): boolean {
  return NATIVE_ADAPTER_TYPES.has(type);
}

function cleanPlainText(raw?: string): string {
  return decodeXmlEntities((raw || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function unixSecToIso(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) {
    return new Date().toISOString();
  }
  const ms = sec > 1e12 ? sec : sec * 1000;
  return new Date(ms).toISOString();
}

function parseChineseMetricNumber(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  const str = String(raw ?? '').trim();
  if (!str) return undefined;
  const match = str.match(/([0-9][0-9,.]*)\s*(亿|万|w|k|m)?/i);
  if (!match?.[1]) return undefined;
  const base = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(base) || base <= 0) return undefined;
  const unit = (match[2] || '').toLowerCase();
  const mult =
    unit === '亿'
      ? 100_000_000
      : unit === '万' || unit === 'w'
        ? 10_000
        : unit === 'm'
          ? 1_000_000
          : unit === 'k'
            ? 1_000
            : 1;
  return Math.round(base * mult);
}

// --- Bilibili 匿名 buvid Cookie 缓存与并发节流闸门（免登录、免 Docker、防 -412 限流） ---
let cachedBiliCookie: { cookie: string; expiresAt: number } | null = null;
let inflightBiliCookie: Promise<string> | null = null;

let activeBiliRequests = 0;
const biliWaitQueue: Array<() => void> = [];
const MAX_CONCURRENT_BILI = 3;

async function withBiliConcurrencyGate<T>(fn: () => Promise<T>): Promise<T> {
  if (activeBiliRequests >= MAX_CONCURRENT_BILI) {
    await new Promise<void>((resolve) => {
      biliWaitQueue.push(resolve);
    });
  }
  activeBiliRequests++;
  try {
    return await fn();
  } finally {
    activeBiliRequests--;
    const next = biliWaitQueue.shift();
    if (next) next();
  }
}

export function resetNativeAdapterCaches(): void {
  cachedBiliCookie = null;
  inflightBiliCookie = null;
}

async function getBilibiliAnonymousCookie(): Promise<string> {
  if (cachedBiliCookie && Date.now() < cachedBiliCookie.expiresAt) {
    return cachedBiliCookie.cookie;
  }
  if (inflightBiliCookie) {
    return inflightBiliCookie;
  }
  inflightBiliCookie = (async () => {
    try {
      const res = await fetch('https://www.bilibili.com/', {
        headers: { 'User-Agent': BROWSER_UA },
        signal: AbortSignal.timeout(6000),
      });
      const rawCookies =
        typeof res.headers.getSetCookie === 'function'
          ? res.headers.getSetCookie()
          : [];
      const cookie = rawCookies
        .map((c) => c.split(';')[0].trim())
        .filter(Boolean)
        .join('; ');
      if (cookie) {
        cachedBiliCookie = {
          cookie,
          expiresAt: Date.now() + 25 * 60 * 1000,
        };
      }
      return cookie;
    } catch {
      return '';
    } finally {
      inflightBiliCookie = null;
    }
  })();
  return inflightBiliCookie;
}

// 1. HuggingFace Daily Papers (替代原 RSSHub /trendingpapers/papers)
interface HfDailyPaperItem {
  title?: string;
  summary?: string;
  publishedAt?: string;
  numComments?: number;
  paper?: {
    id?: string;
    title?: string;
    summary?: string;
    upvotes?: number;
    publishedAt?: string;
  };
}

async function fetchHfDailyPapers(endpoint: string): Promise<ParsedFeedEntry[]> {
  const res = await fetch(endpoint, {
    headers: BROWSER_JSON_HEADERS,
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const list = (await res.json()) as HfDailyPaperItem[];
  if (!Array.isArray(list)) return [];

  const entries: ParsedFeedEntry[] = [];
  for (const item of list.slice(0, 25)) {
    const paperId = String(item.paper?.id || '').trim();
    const title = cleanPlainText(item.title || item.paper?.title);
    if (!title) continue;
    const rawAbs = cleanPlainText(item.summary || item.paper?.summary);
    const upvotes = Number(item.paper?.upvotes ?? 0);
    const comments = Number(item.numComments ?? 0);
    const prefix = upvotes > 0 ? `[HF Daily Papers 社区热度 ${upvotes} 票] ` : '';
    const summary = `${prefix}${rawAbs}`.slice(0, 750);
    const link = paperId
      ? `https://arxiv.org/abs/${paperId}`
      : 'https://huggingface.co/papers';
    entries.push({
      title,
      summary,
      rawSummaryHtml: summary,
      link,
      published:
        item.publishedAt || item.paper?.publishedAt || new Date().toISOString(),
      views: upvotes > 0 ? upvotes : undefined,
      comments: comments > 0 ? comments : undefined,
    });
  }
  return entries;
}

// 2. GitHub Weekly Trending (直采 github.com/trending HTML，若 DOM 改版自动回退 GitHub REST Search API)
interface GithubSearchResponse {
  items?: Array<{
    full_name?: string;
    description?: string;
    html_url?: string;
    stargazers_count?: number;
    forks_count?: number;
    language?: string;
    created_at?: string;
  }>;
}

export function parseGithubTrendingHtml(html: string): ParsedFeedEntry[] {
  const articles =
    html.match(/<article[^>]*class=["'][^"']*Box-row[^"']*["'][^>]*>[\s\S]*?<\/article>/gi) ||
    [];
  const nowIso = new Date().toISOString();
  const entries: ParsedFeedEntry[] = [];

  for (const block of articles.slice(0, 25)) {
    const repoMatch = block.match(
      /<h2[^>]*>[\s\S]*?<a[^>]+href=["']\/([^"'/?#\s]+\/[^"'/?#\s]+)["']/i
    );
    const repoSlug = repoMatch?.[1]?.trim();
    if (!repoSlug) continue;

    const descMatch = block.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
    const desc = cleanPlainText(descMatch?.[1]);
    const langMatch = block.match(/itemprop=["']programmingLanguage["'][^>]*>([^<]+)</i);
    const lang = cleanPlainText(langMatch?.[1]);

    const starLinkMatch = block.match(
      /href=["']\/[^"']+\/stargazers["'][^>]*>([\s\S]*?)<\/a>/i
    );
    const totalStars = parseChineseMetricNumber(cleanPlainText(starLinkMatch?.[1]));
    const deltaMatch = block.match(/([0-9][0-9,]*)\s+stars\s+this\s+(?:week|day|month)/i);
    const deltaStars = parseChineseMetricNumber(deltaMatch?.[1]);

    const title = desc ? `${repoSlug}: ${desc.slice(0, 90)}` : repoSlug;
    const summaryParts = [
      `GitHub Trending 飙升开源仓库 (${lang || '多语言'})`,
      totalStars ? `累计 ${totalStars} Stars` : '',
      deltaStars ? `近期突增 ${deltaStars} Stars` : '',
      desc,
    ].filter(Boolean);
    const summary = summaryParts.join(' · ').slice(0, 750);

    entries.push({
      title,
      summary,
      rawSummaryHtml: summary,
      link: `https://github.com/${repoSlug}`,
      published: nowIso,
      views: deltaStars ?? totalStars,
    });
  }
  return entries;
}

async function fetchGithubWeeklyTrending(endpoint: string): Promise<ParsedFeedEntry[]> {
  try {
    const res = await fetch(endpoint, {
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(9000),
    });
    if (res.ok) {
      const html = await res.text();
      const parsed = parseGithubTrendingHtml(html);
      if (parsed.length > 0) return parsed;
    }
  } catch {
    // 自动降级至 GitHub 官方 Search REST API
  }

  const sevenDaysAgo = new Date(Date.now() - 7 * 86400 * 1000)
    .toISOString()
    .slice(0, 10);
  const apiRes = await fetch(
    `https://api.github.com/search/repositories?q=created:>${sevenDaysAgo}&sort=stars&order=desc&per_page=20`,
    {
      headers: {
        'User-Agent': 'ConflictLens-Reader/2.3',
        Accept: 'application/vnd.github+json',
      },
      signal: AbortSignal.timeout(9000),
    }
  );
  if (!apiRes.ok) throw new Error(`HTTP ${apiRes.status}`);
  const data = (await apiRes.json()) as GithubSearchResponse;
  return (data.items || []).map((repo) => {
    const slug = repo.full_name || 'unknown/repo';
    const desc = cleanPlainText(repo.description);
    const summary = `GitHub 近 7 日新晋高星仓库 (${repo.language || '多语言'}) · ${repo.stargazers_count ?? 0} Stars · ${desc}`.slice(
      0,
      750
    );
    return {
      title: desc ? `${slug}: ${desc.slice(0, 90)}` : slug,
      summary,
      rawSummaryHtml: summary,
      link: repo.html_url || `https://github.com/${slug}`,
      published: repo.created_at || new Date().toISOString(),
      views: repo.stargazers_count,
      comments: repo.forks_count,
    };
  });
}

// 3. 知乎实时热榜 (api.zhihu.com/topstory/hot-lists/total)
interface ZhihuHotListResponse {
  data?: Array<{
    card_id?: string;
    detail_text?: string;
    target?: {
      id?: number | string;
      title?: string;
      excerpt?: string;
      url?: string;
      created?: number;
      answer_count?: number;
      follower_count?: number;
    };
  }>;
}

async function fetchZhihuHotList(endpoint: string): Promise<ParsedFeedEntry[]> {
  const res = await fetch(endpoint, {
    headers: {
      ...BROWSER_JSON_HEADERS,
      Referer: 'https://www.zhihu.com/billboard',
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const payload = (await res.json()) as ZhihuHotListResponse;
  const items = payload.data || [];
  const entries: ParsedFeedEntry[] = [];

  for (const item of items.slice(0, 25)) {
    const target = item.target;
    const title = cleanPlainText(target?.title);
    if (!title) continue;

    // 优先从 url 或 card_id 提取精确 19 位问题 ID，避免 JS 双精度浮点截断长整型 id
    const urlIdMatch = String(target?.url || '').match(/questions\/(\d+)/);
    const cardIdClean = String(item.card_id || '').replace(/^Q_/, '');
    const questionId =
      urlIdMatch?.[1] ||
      (/^\d+$/.test(cardIdClean) ? cardIdClean : '') ||
      String(target?.id || '');
    const link = questionId
      ? `https://www.zhihu.com/question/${questionId}`
      : 'https://www.zhihu.com/billboard';

    const hotScore = parseChineseMetricNumber(item.detail_text);
    const answers = Number(target?.answer_count ?? 0);
    const followers = Number(target?.follower_count ?? 0);
    const rawExcerpt = cleanPlainText(target?.excerpt).replace(/^\[?\d+\s*张图片\]?$/g, '');
    const metaLine = `知乎热榜 (${item.detail_text || '高热'} · ${answers} 回答 · ${followers} 关注)`;
    const summary = (rawExcerpt ? `${metaLine}：${rawExcerpt}` : metaLine).slice(0, 750);

    entries.push({
      title,
      summary,
      rawSummaryHtml: summary,
      link,
      published: unixSecToIso(target?.created),
      views: hotScore,
      comments: answers > 0 ? answers : undefined,
    });
  }
  return entries;
}

// 4. B站全站热门排行榜 (api.bilibili.com/x/web-interface/ranking/v2)
interface BiliRankingResponse {
  code?: number;
  message?: string;
  data?: {
    list?: Array<{
      bvid?: string;
      aid?: number;
      title?: string;
      desc?: string;
      pubdate?: number;
      tname?: string;
      owner?: { name?: string };
      stat?: {
        view?: number;
        danmaku?: number;
        reply?: number;
      };
    }>;
  };
}

async function fetchBilibiliRanking(endpoint: string): Promise<ParsedFeedEntry[]> {
  return withBiliConcurrencyGate(async () => {
    const cookie = await getBilibiliAnonymousCookie();
    const res = await fetch(endpoint, {
      headers: {
        ...BROWSER_JSON_HEADERS,
        Referer: 'https://www.bilibili.com/v/popular/rank/all',
        ...(cookie ? { Cookie: cookie } : {}),
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = (await res.json()) as BiliRankingResponse;
    if (payload.code !== 0) {
      throw new Error(`Bilibili API code=${payload.code} (${payload.message || 'unknown'})`);
    }
    const list = payload.data?.list || [];
    const entries: ParsedFeedEntry[] = [];

    for (const item of list.slice(0, 25)) {
      const title = cleanPlainText(item.title);
      if (!title) continue;
      const views = Number(item.stat?.view ?? 0);
      const comments = Number(item.stat?.reply ?? 0) + Number(item.stat?.danmaku ?? 0);
      const upName = cleanPlainText(item.owner?.name) || 'UP主';
      const desc = cleanPlainText(item.desc);
      const summary = `B站全站飙升榜 · UP主「${upName}」(${item.tname || '综合'}) · 播放 ${views}，弹幕与评论 ${comments}。${desc}`.slice(
        0,
        750
      );
      const link = item.bvid
        ? `https://www.bilibili.com/video/${item.bvid}`
        : `https://www.bilibili.com/video/av${item.aid || ''}`;
      entries.push({
        title,
        summary,
        rawSummaryHtml: summary,
        link,
        published: unixSecToIso(item.pubdate),
        views: views > 0 ? views : undefined,
        comments: comments > 0 ? comments : undefined,
      });
    }
    return entries;
  });
}

// 5. B站对标 UP 主近期投稿与播放量直采 (免 Docker / 免登录，双接口交叉按精确 mid 过滤防搬运号污染)
interface BiliUserSearchResponse {
  code?: number;
  message?: string;
  data?: {
    result?: Array<{
      mid?: number;
      uname?: string;
      res?: Array<{
        bvid?: string;
        aid?: number;
        title?: string;
        pubdate?: number;
        play?: string | number;
        dm?: number;
        desc?: string;
      }>;
    }>;
  };
}

interface BiliVideoSearchResponse {
  code?: number;
  message?: string;
  data?: {
    result?: Array<{
      mid?: number;
      author?: string;
      bvid?: string;
      aid?: number;
      title?: string;
      description?: string;
      pubdate?: number;
      play?: string | number;
      review?: number;
      danmaku?: number;
    }>;
  };
}

export function extractBilibiliUpQuery(feed: SourceFeedConfig): {
  mid?: number;
  keyword: string;
} {
  const dummyUrl = new URL(feed.path, 'https://api.bilibili.com');
  const qMid = dummyUrl.searchParams.get('mid');
  const qKw = dummyUrl.searchParams.get('kw') || dummyUrl.searchParams.get('keyword');
  if (qMid && /^\d+$/.test(qMid)) {
    return {
      mid: Number(qMid),
      keyword: (qKw || feed.name).trim(),
    };
  }
  const legacyUidMatch = feed.path.match(/\/bilibili\/user\/video\/(\d+)/);
  if (legacyUidMatch?.[1]) {
    return {
      mid: Number(legacyUidMatch[1]),
      keyword: feed.name.trim(),
    };
  }
  const legacyVsearchMatch = feed.path.match(/\/bilibili\/vsearch\/([^/?#]+)/);
  if (legacyVsearchMatch?.[1]) {
    return {
      keyword: decodeURIComponent(legacyVsearchMatch[1]).trim() || feed.name.trim(),
    };
  }
  return { keyword: feed.name.trim() };
}

async function fetchBilibiliUpVideos(feed: SourceFeedConfig): Promise<ParsedFeedEntry[]> {
  return withBiliConcurrencyGate(async () => {
    const cookie = await getBilibiliAnonymousCookie();
    const { mid: configuredMid, keyword } = extractBilibiliUpQuery(feed);
    const headers: Record<string, string> = {
      ...BROWSER_JSON_HEADERS,
      Referer: 'https://search.bilibili.com/',
      ...(cookie ? { Cookie: cookie } : {}),
    };

    const userSearchUrl = `https://api.bilibili.com/x/web-interface/search/type?search_type=bili_user&keyword=${encodeURIComponent(keyword)}`;
    const videoSearchUrl = `https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword=${encodeURIComponent(keyword)}&page_size=42`;

    const [userRes, videoRes] = await Promise.all([
      fetch(userSearchUrl, { headers, signal: AbortSignal.timeout(8000) }),
      fetch(videoSearchUrl, { headers, signal: AbortSignal.timeout(8000) }),
    ]);

    if (!userRes.ok && !videoRes.ok) {
      throw new Error(`HTTP ${videoRes.status}`);
    }

    const byBvid = new Map<string, ParsedFeedEntry>();
    let targetMid = configuredMid;

    if (userRes.ok) {
      const userJson = (await userRes.json()) as BiliUserSearchResponse;
      const users = userJson.data?.result || [];
      const matchedUser = targetMid
        ? users.find((u) => Number(u.mid) === targetMid)
        : users[0];
      if (!targetMid && matchedUser?.mid) {
        targetMid = Number(matchedUser.mid);
      }
      for (const v of matchedUser?.res || []) {
        const bvid = String(v.bvid || '').trim();
        const title = cleanPlainText(v.title);
        if (!bvid || !title) continue;
        const views = parseChineseMetricNumber(v.play);
        const comments = Number(v.dm ?? 0);
        const desc = cleanPlainText(v.desc);
        const summary = `UP主「${feed.name}」投稿 · 播放量 ${views ?? 0}${desc ? ` · ${desc}` : ''}`.slice(
          0,
          750
        );
        byBvid.set(bvid, {
          title,
          summary,
          rawSummaryHtml: summary,
          link: `https://www.bilibili.com/video/${bvid}`,
          published: unixSecToIso(v.pubdate),
          views,
          comments: comments > 0 ? comments : undefined,
        });
      }
    }

    if (videoRes.ok) {
      const videoJson = (await videoRes.json()) as BiliVideoSearchResponse;
      if (videoJson.code !== 0 && byBvid.size === 0) {
        throw new Error(
          `Bilibili Search code=${videoJson.code} (${videoJson.message || 'unknown'})`
        );
      }
      for (const v of videoJson.data?.result || []) {
        if (targetMid && Number(v.mid) !== targetMid) {
          continue;
        }
        const bvid = String(v.bvid || '').trim();
        const title = cleanPlainText(v.title);
        if (!bvid || !title) continue;
        const views = parseChineseMetricNumber(v.play);
        const comments = Number(v.review ?? 0) + Number(v.danmaku ?? 0);
        const desc = cleanPlainText(v.description);
        const summary = `UP主「${feed.name}」投稿 · 播放量 ${views ?? 0}${desc ? ` · ${desc}` : ''}`.slice(
          0,
          750
        );
        const prev = byBvid.get(bvid);
        byBvid.set(bvid, {
          title,
          summary: desc ? summary : prev?.summary || summary,
          rawSummaryHtml: desc ? summary : prev?.rawSummaryHtml || summary,
          link: `https://www.bilibili.com/video/${bvid}`,
          published: unixSecToIso(v.pubdate),
          views: views ?? prev?.views,
          comments: comments > 0 ? comments : prev?.comments,
        });
      }
    }

    return Array.from(byBvid.values());
  });
}

// 6. 抖音实时热议榜 (www.iesdouyin.com/web/api/v2/hotsearch/billboard/word/)
interface DouyinBillboardResponse {
  word_list?: Array<{
    word?: string;
    hot_value?: number;
    event_time?: number;
  }>;
}

async function fetchDouyinHotList(endpoint: string): Promise<ParsedFeedEntry[]> {
  const res = await fetch(endpoint, {
    headers: {
      ...BROWSER_JSON_HEADERS,
      Referer: 'https://www.douyin.com/hot',
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const payload = (await res.json()) as DouyinBillboardResponse;
  const list = payload.word_list || [];
  const entries: ParsedFeedEntry[] = [];

  for (const item of list.slice(0, 25)) {
    const title = cleanPlainText(item.word);
    if (!title) continue;
    const views = parseChineseMetricNumber(item.hot_value);
    const summary = `抖音社会热议榜实时切口（热度值 ${views ?? 0}），用于探测国民级现象议题并与高势能一手机制源交叉合簇。`;
    entries.push({
      title,
      summary,
      rawSummaryHtml: summary,
      link: `https://www.douyin.com/hot/${encodeURIComponent(title)}`,
      published: unixSecToIso(item.event_time),
      views,
    });
  }
  return entries;
}

// 7. 今日头条热榜 (www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc)
interface ToutiaoHotBoardResponse {
  data?: Array<{
    ClusterId?: number | string;
    ClusterIdStr?: string;
    Title?: string;
    QueryWord?: string;
    HotValue?: string | number;
    Url?: string;
  }>;
}

async function fetchToutiaoHotBoard(endpoint: string): Promise<ParsedFeedEntry[]> {
  const res = await fetch(endpoint, {
    headers: {
      ...BROWSER_JSON_HEADERS,
      Referer: 'https://www.toutiao.com/',
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const payload = (await res.json()) as ToutiaoHotBoardResponse;
  const list = payload.data || [];
  const nowIso = new Date().toISOString();
  const entries: ParsedFeedEntry[] = [];

  for (const item of list.slice(0, 25)) {
    const title = cleanPlainText(item.Title || item.QueryWord);
    if (!title) continue;
    const clusterId = String(item.ClusterIdStr || item.ClusterId || '').trim();
    const views = parseChineseMetricNumber(item.HotValue);
    const queryWord = cleanPlainText(item.QueryWord);
    const summary = `今日头条大众热议焦点（热度值 ${views ?? 0}${queryWord && queryWord !== title ? ` · 检索词：${queryWord}` : ''}）。`;
    const link = clusterId
      ? `https://www.toutiao.com/trending/${clusterId}/`
      : item.Url || 'https://www.toutiao.com/';
    entries.push({
      title,
      summary,
      rawSummaryHtml: summary,
      link,
      published: nowIso,
      views,
    });
  }
  return entries;
}

export async function fetchNativeDirectEntries(
  feed: SourceFeedConfig
): Promise<ParsedFeedEntry[]> {
  const endpoint = buildHttpEndpoint(feed.host, feed.path);
  switch (feed.type) {
    case 'hf_papers_api':
      return fetchHfDailyPapers(endpoint);
    case 'github_trending_html':
      return fetchGithubWeeklyTrending(endpoint);
    case 'zhihu_hot_api':
      return fetchZhihuHotList(endpoint);
    case 'bilibili_ranking_api':
      return fetchBilibiliRanking(endpoint);
    case 'bilibili_up_api':
      return fetchBilibiliUpVideos(feed);
    case 'douyin_hot_api':
      return fetchDouyinHotList(endpoint);
    case 'toutiao_hot_api':
      return fetchToutiaoHotBoard(endpoint);
    default:
      throw new Error(`非原生直采类型: ${feed.type}`);
  }
}
