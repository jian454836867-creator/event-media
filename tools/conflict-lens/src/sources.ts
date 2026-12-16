import { readFile } from 'node:fs/promises';
import type {
  FeedHarvestDiagnostic,
  RawSignal,
  SignalCluster,
  SourceFeedConfig,
  SourceTier,
} from './schema.ts';
import { enrichSignalsWithCommentRebuttals } from './comments.ts';
import {
  clusterSignalsBilingualTfIdf,
  clusterSignalsSemantically,
} from './matcher.ts';
import {
  type ParsedFeedEntry,
  fetchNativeDirectEntries,
  isNativeDirectFeedType,
} from './native-adapters.ts';
import {
  DEFAULT_HTTP_HEADERS,
  buildHttpEndpoint,
  decodeXmlEntities,
  mapWithConcurrency,
  resolveProjectPath,
  shortStableHash,
  writeJsonAtomic,
} from './utils.ts';

export { decodeXmlEntities };

export function buildEndpoint(host: string, routePath: string): string {
  return buildHttpEndpoint(host, routePath);
}

export function computeMedian(values: number[]): number {
  const valid = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (valid.length === 0) return 0;
  const mid = Math.floor(valid.length / 2);
  return valid.length % 2 === 1
    ? valid[mid]
    : Math.round((valid[mid - 1] + valid[mid]) / 2);
}

export function extractMetricsFromXmlBlock(
  rawBlock: string,
  cleanedSummary: string
): { views?: number; comments?: number } {
  let views: number | undefined;
  const ytViewsMatch = rawBlock.match(/<media:statistics[^>]+views=["'](\d+)["']/i);
  if (ytViewsMatch?.[1]) {
    views = Number(ytViewsMatch[1]);
  } else {
    const zhViewsMatch = `${rawBlock} ${cleanedSummary}`.match(
      /(?:播放量?|观看|views?)[:：=\s"']*([0-9][0-9,.]*)\s*(万|w|k|m)?/i
    );
    if (zhViewsMatch?.[1]) {
      const num = Number(zhViewsMatch[1].replace(/,/g, ''));
      if (Number.isFinite(num) && num > 0) {
        const unit = (zhViewsMatch[2] || '').toLowerCase();
        const mult =
          unit === '万' || unit === 'w'
            ? 10000
            : unit === 'k'
              ? 1000
              : unit === 'm'
                ? 1000000
                : 1;
        views = Math.round(num * mult);
      }
    }
  }

  const slashCommentsMatch = rawBlock.match(/<slash:comments>\s*(\d+)\s*<\/slash:comments>/i);
  const textCommentsMatch = `${rawBlock} ${cleanedSummary}`.match(
    /(?:评论|弹幕量?|comments?)[:：=\s"']*([0-9][0-9,]*)/i
  );
  const comments = slashCommentsMatch?.[1]
    ? Number(slashCommentsMatch[1])
    : textCommentsMatch?.[1]
      ? Number(textCommentsMatch[1].replace(/,/g, ''))
      : undefined;

  return { views, comments };
}

export function parseXmlEntries(xml: string): ParsedFeedEntry[] {
  const blocks = xml.match(/<(item|entry)[\s\S]*?<\/(item|entry)>/gi) || [];
  return blocks.map((block) => {
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const summaryMatch =
      block.match(/<content:encoded[^>]*>([\s\S]*?)<\/content:encoded>/i) ||
      block.match(/<media:description[^>]*>([\s\S]*?)<\/media:description>/i) ||
      block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i) ||
      block.match(/<description[^>]*>([\s\S]*?)<\/description>/i) ||
      block.match(/<content[^>]*>([\s\S]*?)<\/content>/i);

    const altLinkMatch =
      block.match(/<link[^>]+rel=["']alternate["'][^>]+href=["']([^"']+)["']/i) ||
      block.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']alternate["']/i);
    const anyHrefMatch = block.match(/<link[^>]+href=["']([^"']+)["']/i);
    const linkTextMatch = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    const guidTextMatch = block.match(/<(?:id|guid)[^>]*>([^<\s]+)<\/(?:id|guid)>/i);
    const dateMatch = block.match(
      /<(published|pubDate|updated|dc:date)>([\s\S]*?)<\/(published|pubDate|updated|dc:date)>/i
    );

    const rawSummaryHtml = (summaryMatch?.[1] || '').replace(
      /<!\[CDATA\[([\s\S]*?)\]\]>/g,
      '$1'
    );

    const clean = (s?: string) =>
      decodeXmlEntities(
        (s || '')
          .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
          .replace(/<[^>]+>/g, ' ')
      )
        .replace(/\s+/g, ' ')
        .trim();

    const cleanedSummary = clean(rawSummaryHtml).slice(0, 750);
    const { views, comments } = extractMetricsFromXmlBlock(block, cleanedSummary);
    const rawLink =
      altLinkMatch?.[1] ||
      anyHrefMatch?.[1] ||
      clean(linkTextMatch?.[1]) ||
      guidTextMatch?.[1] ||
      '';

    return {
      title: clean(titleMatch?.[1]),
      summary: cleanedSummary,
      rawSummaryHtml,
      link: decodeXmlEntities(rawLink).trim(),
      published: clean(dateMatch?.[2]) || new Date().toISOString(),
      views,
      comments,
    };
  });
}

export async function loadSourcesConfig(): Promise<SourceFeedConfig[]> {
  const rawCfg = await readFile(resolveProjectPath('data', 'sources.json'), 'utf-8');
  const parsed = JSON.parse(rawCfg) as { feeds?: SourceFeedConfig[] };
  return Array.isArray(parsed.feeds) ? parsed.feeds : [];
}

export async function saveSourcesConfig(feeds: SourceFeedConfig[]): Promise<void> {
  await writeJsonAtomic(resolveProjectPath('data', 'sources.json'), { feeds });
}

function deduplicateSignalsByUrl(signals: RawSignal[]): RawSignal[] {
  const tierPriority = (t: SourceTier) =>
    t === 'outlier_benchmark' ? 3 : t === 'high_potential' ? 2 : 1;
  const byUrl = new Map<string, RawSignal>();

  for (const sig of signals) {
    const key = sig.url.trim().toLowerCase();
    const existing = byUrl.get(key);
    if (!existing) {
      byUrl.set(key, sig);
      continue;
    }
    if (
      tierPriority(sig.tier) > tierPriority(existing.tier) ||
      (sig.summary || '').length > (existing.summary || '').length
    ) {
      byUrl.set(key, sig);
    }
  }
  return Array.from(byUrl.values());
}

export async function fetchFeedEntriesForCalibration(
  feed: SourceFeedConfig
): Promise<ParsedFeedEntry[]> {
  if (isNativeDirectFeedType(feed.type)) {
    return fetchNativeDirectEntries(feed);
  }
  const endpoint = buildEndpoint(feed.host, feed.path);
  const res = await fetch(endpoint, {
    headers: DEFAULT_HTTP_HEADERS,
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const xml = await res.text();
  return parseXmlEntries(xml);
}

export interface LastHarvestReportSnapshot {
  harvestedAt: string;
  totalSignals: number;
  diagnostics: FeedHarvestDiagnostic[];
}

export async function loadLastHarvestReport(): Promise<LastHarvestReportSnapshot | null> {
  try {
    const raw = await readFile(
      resolveProjectPath('data', 'last_harvest_report.json'),
      'utf-8'
    );
    const parsed = JSON.parse(raw) as Partial<LastHarvestReportSnapshot>;
    if (parsed && Array.isArray(parsed.diagnostics) && parsed.harvestedAt) {
      return {
        harvestedAt: String(parsed.harvestedAt),
        totalSignals: Number(parsed.totalSignals ?? 0),
        diagnostics: parsed.diagnostics,
      };
    }
  } catch {
    // 尚无历史采集快照
  }
  return null;
}

export async function harvestLiveSignalsWithReport(): Promise<{
  signals: RawSignal[];
  diagnostics: FeedHarvestDiagnostic[];
}> {
  const feeds = await loadSourcesConfig();

  const perFeedResults = await mapWithConcurrency(feeds, 8, async (feed) => {
    const feedSignals: RawSignal[] = [];

    if (!feed.enabled) {
      return {
        signals: feedSignals,
        diagnostic: {
          feedId: feed.id,
          name: feed.name,
          tier: feed.tier,
          ok: false,
          fetchedCount: 0,
          acceptedCount: 0,
          note: '已禁用 (enabled=false)',
        } satisfies FeedHarvestDiagnostic,
      };
    }

    const endpoint = buildEndpoint(feed.host, feed.path);
    try {
      let items: ParsedFeedEntry[] = [];

      if (isNativeDirectFeedType(feed.type)) {
        items = await fetchNativeDirectEntries(feed);
      } else {
        const res = await fetch(endpoint, {
          headers: DEFAULT_HTTP_HEADERS,
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) {
          return {
            signals: feedSignals,
            diagnostic: {
              feedId: feed.id,
              name: feed.name,
              tier: feed.tier,
              ok: false,
              fetchedCount: 0,
              acceptedCount: 0,
              note: `HTTP ${res.status}`,
            } satisfies FeedHarvestDiagnostic,
          };
        }

        if (feed.type === 'hn_api') {
          const payload = (await res.json()) as {
            hits?: Array<{
              objectID: string;
              title: string;
              url?: string;
              points?: number;
              num_comments?: number;
              created_at?: string;
            }>;
          };
          const hits = payload.hits || [];
          let accepted = 0;
          for (const hit of hits) {
            if (!hit.title) continue;
            accepted++;
            feedSignals.push({
              id: `hn_${hit.objectID}`,
              sourceId: feed.id,
              sourceName: feed.name,
              tier: feed.tier,
              title: decodeXmlEntities(hit.title),
              summary: `Hacker News 深度讨论热度 ${hit.points ?? 0} 分，评论交锋 ${hit.num_comments ?? 0} 条。`,
              url: hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`,
              publishedAt: hit.created_at || new Date().toISOString(),
              metrics: {
                viewsOrScore: hit.points ?? 0,
                commentsCount: hit.num_comments ?? 0,
              },
              tags: feed.tags,
            });
          }
          return {
            signals: feedSignals,
            diagnostic: {
              feedId: feed.id,
              name: feed.name,
              tier: feed.tier,
              ok: true,
              fetchedCount: hits.length,
              acceptedCount: accepted,
            } satisfies FeedHarvestDiagnostic,
          };
        }

        const xml = await res.text();
        items = parseXmlEntries(xml);
      }

      const observedViews = items
        .map((it) => it.views || 0)
        .filter((v) => v > 0);
      const rollingMedian =
        observedViews.length >= 4 ? computeMedian(observedViews) : 0;
      const effectiveMedian =
        rollingMedian > 0 ? rollingMedian : feed.baselineMedianMetric || 0;
      const medianSource =
        rollingMedian > 0 ? 'rolling_feed_window' : 'configured_baseline';
      const requiredMult = feed.outlierMultiplier ?? 3.0;

      let accepted = 0;
      let missingViewsCount = 0;

      for (const item of items) {
        if (!item.title) continue;

        let outlierRatio: number | undefined;
        if (feed.tier === 'outlier_benchmark') {
          if (!item.views || effectiveMedian <= 0) {
            missingViewsCount++;
            continue;
          }
          outlierRatio = Number((item.views / effectiveMedian).toFixed(2));
          if (outlierRatio < requiredMult) {
            continue;
          }
        }

        accepted++;
        const canonicalUrl = item.link || `${endpoint}#${shortStableHash(item.title)}`;
        const stableId = `${feed.id.replace(/[^A-Za-z0-9_-]/g, '_')}_${shortStableHash(
          `${canonicalUrl}|${item.title}`
        )}`;

        feedSignals.push({
          id: stableId,
          sourceId: feed.id,
          sourceName: feed.name,
          tier: feed.tier,
          title: item.title,
          summary: item.summary,
          url: canonicalUrl,
          publishedAt: item.published,
          metrics: {
            viewsOrScore: item.views,
            commentsCount: item.comments,
            baselineMedian: effectiveMedian || undefined,
            outlierRatio,
            medianSource: effectiveMedian ? medianSource : undefined,
          },
          tags: feed.tags,
        });
      }

      return {
        signals: feedSignals,
        diagnostic: {
          feedId: feed.id,
          name: feed.name,
          tier: feed.tier,
          ok: true,
          fetchedCount: items.length,
          acceptedCount: accepted,
          note:
            feed.tier === 'outlier_benchmark'
              ? missingViewsCount > 0 && accepted === 0
                ? `RSS 条目未附带播放量数值 (${missingViewsCount} 条跳过)`
                : `中位数基准=${effectiveMedian}，命中 >=${requiredMult}x 异常爆款 ${accepted} 条`
              : undefined,
        } satisfies FeedHarvestDiagnostic,
      };
    } catch (err) {
      return {
        signals: feedSignals,
        diagnostic: {
          feedId: feed.id,
          name: feed.name,
          tier: feed.tier,
          ok: false,
          fetchedCount: 0,
          acceptedCount: 0,
          note: err instanceof Error ? err.message : String(err),
        } satisfies FeedHarvestDiagnostic,
      };
    }
  });

  const diagnostics = perFeedResults.map((r) => r.diagnostic);
  const rawCollected = deduplicateSignalsByUrl(
    perFeedResults.flatMap((r) => r.signals)
  );

  const enriched = await enrichSignalsWithCommentRebuttals(rawCollected, {
    allowNetwork: true,
  });

  if (enriched.length > 0) {
    const rawPath = resolveProjectPath('data', 'raw_signals.json');
    let preservedManual: RawSignal[] = [];
    try {
      const prev = JSON.parse(await readFile(rawPath, 'utf-8'));
      if (Array.isArray(prev)) {
        const freshUrls = new Set(enriched.map((e) => e.url.trim().toLowerCase()));
        preservedManual = (prev as RawSignal[]).filter(
          (s) =>
            s.sourceId === 'manual-inject' &&
            !freshUrls.has(s.url.trim().toLowerCase())
        );
      }
    } catch {
      // 首次写入无历史文件
    }
    const mergedSignals = [...preservedManual, ...enriched];
    await writeJsonAtomic(rawPath, mergedSignals);
    await writeJsonAtomic(resolveProjectPath('data', 'last_harvest_report.json'), {
      harvestedAt: new Date().toISOString(),
      totalSignals: mergedSignals.length,
      diagnostics,
    } satisfies LastHarvestReportSnapshot);
    return { signals: mergedSignals, diagnostics };
  }
  return { signals: enriched, diagnostics };
}

export async function harvestLiveSignals(): Promise<RawSignal[]> {
  const { signals } = await harvestLiveSignalsWithReport();
  return signals;
}

export async function injectCustomSignal(input: {
  title: string;
  summary: string;
  url?: string;
  tier?: 'high_potential' | 'public_sentiment' | 'outlier_benchmark';
  controversyOrDelta?: string;
  outlierRatio?: number;
}): Promise<RawSignal> {
  const title = String(input.title || '').trim();
  const summary = String(input.summary || '').trim();
  if (title.length < 4 || summary.length < 10) {
    throw new Error('手动投喂线索需要至少 4 字标题与 10 字事实/争议摘要');
  }
  const existing = await loadOrSeedSignals();
  const tier = input.tier || 'high_potential';
  const cleanUrl =
    (input.url || '').trim() || `urn:manual:signal:${shortStableHash(`${title}|${summary}`)}`;
  const sig: RawSignal = {
    id: `manual_${shortStableHash(`${cleanUrl}|${title}`)}`,
    sourceId: 'manual-inject',
    sourceName: '人工手动投喂线索',
    tier,
    title,
    summary,
    controversyOrDelta: input.controversyOrDelta?.trim() || undefined,
    url: cleanUrl,
    publishedAt: new Date().toISOString(),
    metrics:
      tier === 'outlier_benchmark'
        ? { outlierRatio: input.outlierRatio ?? 3.5 }
        : undefined,
    tags: ['人工投喂'],
  };

  const enriched = await enrichSignalsWithCommentRebuttals([sig], {
    allowNetwork: false,
  });
  const dedupedExisting = existing.filter(
    (e) => e.id !== enriched[0].id && e.url !== enriched[0].url
  );
  const nextList = [enriched[0], ...dedupedExisting];
  await writeJsonAtomic(resolveProjectPath('data', 'raw_signals.json'), nextList);
  return enriched[0];
}

export function getSeedSignals(): RawSignal[] {
  return [
    {
      id: 'sig_grid_01',
      sourceId: 'hp-arxiv-econ-soc',
      sourceName: 'IEEE / 能源系统实证简报 (2026 Q4)',
      tier: 'high_potential',
      title: '北美弗吉尼亚数据中心走廊配电变压器交付周期延长至 38 个月，批发节点负电价与峰值溢价剪刀差扩大 4.7 倍',
      summary:
        '实证数据显示 AI 集群并非缺“总发电量”，而是毫秒级负载阶跃导致局部高压变压器热老化加速；PJM 电网容量拍卖清算价格单年暴涨 833%（从 28.92 美元/MW-day 飙至 269.92 美元/MW-day）。',
      controversyOrDelta:
        '核心瓶颈根本不是发电厂不够，而是 1970 年代老旧输变电铁芯产能与 AI 训练毫秒级功率脉冲的物理冲突。',
      url: 'urn:source:pjm-capacity-auction-2026-report',
      publishedAt: '2026-12-12T14:00:00.000Z',
      tags: ['学术实证'],
    },
    {
      id: 'sig_grid_02',
      sourceId: 'ps-zhihu-hot',
      sourceName: '知乎/B站科技区高赞反驳评论聚合',
      tier: 'public_sentiment',
      title: '热议：为什么科技巨头宁可重启退役核电站也不直接接光伏风电？高赞反驳指出评论区 90% 的人都搞错了“缺电”的含义',
      summary:
        '主帖普遍认为是绿电总度数不够，其实风光发电大发时电价甚至是负数；业内电网工程师算了一笔账：真正卡死算力机房的是电网转动惯量缺失与特种取向硅钢变压器排队 3 年。',
      url: 'urn:source:zhihu-grid-inertia-rebuttal-98412',
      publishedAt: '2026-12-12T18:20:00.000Z',
      metrics: { viewsOrScore: 14200, commentsCount: 1850 },
      tags: ['大众误区'],
    },
    {
      id: 'sig_grid_03',
      sourceId: 'ob-yt-practical-eng',
      sourceName: 'Practical Engineering (对标基准库 Outlier 监控)',
      tier: 'outlier_benchmark',
      title: 'Why One Failed Power Transformer Can Freeze a 500-Mile Electricity Grid Corridor',
      summary:
        'Substation high-voltage transformer lead times and grid inertia bottleneck explained.',
      url: 'urn:source:outlier-practical-eng-transformer-4x',
      publishedAt: '2026-12-10T10:00:00.000Z',
      metrics: {
        viewsOrScore: 2600000,
        baselineMedian: 650000,
        outlierRatio: 4.0,
        medianSource: 'rolling_feed_window',
      },
      tags: ['海外工程标杆'],
    },
    {
      id: 'sig_food_01',
      sourceId: 'hp-sec-catering',
      sourceName: '餐饮供应链招股书与门店坪效拆解研报',
      tier: 'high_potential',
      title: '头部商场快餐连锁单店财报拆解：后厨面积每增加 15 平米，一线商场月租金与排烟改造摊销吞噬 6.8% 净利率，高于食材本身溢价',
      summary:
        '多家主打“猛火现炒”的新晋网红连锁披露数据显示：所谓门店现炒实际采用“前端净菜调理包 + 门店最后 45 秒高温爆香增锅气”的双段工艺，将出餐标准差控制在 8 秒内，翻台率维持 4.8 轮/天。',
      controversyOrDelta:
        '消灭纯现炒的不是老板黑心省买菜钱，而是商业综合体消防排烟管径配额与黄金铺位租金坪效的数学死锁。',
      url: 'urn:source:catering-prospectus-unit-economics-2026',
      publishedAt: '2026-12-12T11:10:00.000Z',
      tags: ['招股书拆解'],
    },
    {
      id: 'sig_food_02',
      sourceId: 'ps-douyin-hot',
      sourceName: '小红书/抖音热议吐槽与餐饮从业者对线',
      tier: 'public_sentiment',
      title: '吐槽“商场里挂着现炒招牌的湘菜馆点完菜 3 分钟就上齐了”，评论区厨师长自曝商场物业根本不批明火重油烟管道',
      summary:
        '消费者愤怒于被预制菜欺骗，其实业内厨师长算一笔账：商场 3500W 额定电灶配额与每平米 18 元/天租金下，传统后厨从洗菜切肉开始现炒的餐厅翻台率掉一半，活不过 4 个月。',
      url: 'urn:source:social-mall-kitchen-quota-debate-3310',
      publishedAt: '2026-12-12T20:00:00.000Z',
      metrics: { viewsOrScore: 29500, commentsCount: 4120 },
      tags: ['消费槽点'],
    },
    {
      id: 'sig_air_01',
      sourceId: 'hp-sec-airline',
      sourceName: '超低成本航空年报与支线机场对赌协议披露',
      tier: 'high_potential',
      title: '欧洲与北美超低成本航司年报：基础机票平均单座亏损 11.4 美元，但选座/登机箱行李卡尺罚款/联名卡返佣单座创收 64.2 美元，外加地方机场按人头返还起降补贴',
      summary:
        '瑞安与 Frontier 等廉价航空与二线冷门机场签有客流对赌条款：只要每年运送旅客过线，机场不仅免除起降费还倒贴人头营销补贴；登机口地勤查超规行李可获每件提成奖励。',
      controversyOrDelta: '99 元特价票不是清库存甩卖，而是用来触发地方机场对赌补贴和登机口行李卡尺罚款的流量诱饵。',
      url: 'urn:source:ulcc-annual-report-ancillary-breakdown-2026',
      publishedAt: '2026-12-11T16:40:00.000Z',
      tags: ['航空年报'],
    },
    {
      id: 'sig_air_02',
      sourceId: 'ob-yt-wendover',
      sourceName: 'Wendover Productions (对标基准库 3.4x Outlier)',
      tier: 'outlier_benchmark',
      title: 'How Budget Airlines Make More Money Flying Cheap Flights With Airport Subsidies and Baggage Fees',
      summary:
        'Unit economics of ultra-low-cost airline fares, secondary airport subsidies, and gate luggage sizer bounties.',
      url: 'urn:source:outlier-ulcc-seat-margin-3.4x',
      publishedAt: '2026-12-09T12:00:00.000Z',
      metrics: {
        viewsOrScore: 9850000,
        baselineMedian: 2890000,
        outlierRatio: 3.41,
        medianSource: 'rolling_feed_window',
      },
      tags: ['海外商业爆款'],
    },
    {
      id: 'sig_gossip_01',
      sourceId: 'ps-weibo-hot',
      sourceName: '娱乐热搜飙升榜',
      tier: 'public_sentiment',
      title: '刚刚突发！某顶流艺人工作室凌晨秒删声明引发粉丝与路人骂战',
      summary: '网友扒出行程时间线前后矛盾，评论区双方控评互撕超过十万条，但无任何公开司法或行业机制信息。',
      url: 'urn:source:ent-gossip-ephemeral-771',
      publishedAt: '2026-12-12T23:40:00.000Z',
      tags: ['娱乐动态'],
    },
    {
      id: 'sig_fluff_01',
      sourceId: 'ps-toutiao-hot',
      sourceName: '科技行业通稿聚合',
      tier: 'public_sentiment',
      title: '今年智能手机市场竞争愈发激烈，各大厂商纷纷加大影像与 AI 投入以争夺高端用户',
      summary: '多家手机品牌在秋季发布会上强调端侧大模型与潜望长焦升级，分析师认为未来创新与用户体验将成为破局关键。',
      url: 'urn:source:smartphone-pr-fluff-009',
      publishedAt: '2026-12-12T15:00:00.000Z',
      tags: ['行业通稿'],
    },
  ];
}

export async function loadOrSeedSignals(): Promise<RawSignal[]> {
  const rawPath = resolveProjectPath('data', 'raw_signals.json');
  try {
    const raw = await readFile(rawPath, 'utf-8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed as RawSignal[];
  } catch {
    // seed below
  }
  const seeds = await enrichSignalsWithCommentRebuttals(getSeedSignals(), {
    allowNetwork: false,
  });
  await writeJsonAtomic(rawPath, seeds);
  return seeds;
}

export function clusterSignalsByPotentialGap(signals: RawSignal[]): SignalCluster[] {
  return clusterSignalsBilingualTfIdf(signals);
}

export async function clusterSignalsAsync(signals: RawSignal[]): Promise<SignalCluster[]> {
  return clusterSignalsSemantically(signals);
}
