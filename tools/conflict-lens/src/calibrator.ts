import type { SourceFeedConfig } from './schema.ts';
import {
  buildEndpoint,
  computeMedian,
  fetchFeedEntriesForCalibration,
  loadSourcesConfig,
  saveSourcesConfig,
} from './sources.ts';
import {
  DEFAULT_HTTP_HEADERS,
  isValidFeedHost,
  isValidFeedPath,
  mapWithConcurrency,
} from './utils.ts';

export async function setBilibiliFeedUid(
  feedId: string,
  numericUid: string
): Promise<SourceFeedConfig> {
  if (!/^\d+$/.test(numericUid.trim())) {
    throw new Error(`无效的数字 UID: ${numericUid}`);
  }
  const feeds = await loadSourcesConfig();
  const target = feeds.find((f) => f.id === feedId);
  if (!target) {
    throw new Error(`在 data/sources.json 中未找到信源 ID: ${feedId}`);
  }

  if (target.type === 'bilibili_up_api') {
    target.host = 'api.bilibili.com';
    target.path = `/x/web-interface/search/type?mid=${numericUid.trim()}&kw=${encodeURIComponent(target.name)}`;
  } else {
    target.path = `/bilibili/user/video/${numericUid.trim()}`;
  }
  target.enabled = true;
  target.lastCalibratedAt = new Date().toISOString();

  await saveSourcesConfig(feeds);
  return target;
}

export async function updateSourceFeedConfig(params: {
  feedId: string;
  enabled?: boolean;
  path?: string;
  host?: string;
  baselineMedianMetric?: number;
  outlierMultiplier?: number;
}): Promise<SourceFeedConfig> {
  const feeds = await loadSourcesConfig();
  const target = feeds.find((f) => f.id === params.feedId);
  if (!target) {
    throw new Error(`未找到信源 ID: ${params.feedId}`);
  }
  if (typeof params.enabled === 'boolean') {
    target.enabled = params.enabled;
  }
  if (params.path !== undefined) {
    const cleanPath = params.path.trim();
    if (!isValidFeedPath(cleanPath)) {
      throw new Error(`非法的信源路由 path: ${cleanPath}`);
    }
    target.path = cleanPath;
  }
  if (params.host !== undefined) {
    const cleanHost = params.host.trim();
    if (!isValidFeedHost(cleanHost)) {
      throw new Error(`非法的信源主机 host: ${cleanHost}`);
    }
    target.host = cleanHost;
  }
  if (params.baselineMedianMetric !== undefined) {
    const num = Number(params.baselineMedianMetric);
    if (!Number.isFinite(num) || num <= 0) {
      throw new Error('baselineMedianMetric 必须是大于 0 的有效数值');
    }
    target.baselineMedianMetric = Math.round(num);
  }
  if (params.outlierMultiplier !== undefined) {
    const mult = Number(params.outlierMultiplier);
    if (!Number.isFinite(mult) || mult < 1 || mult > 50) {
      throw new Error('outlierMultiplier 必须在 1.0 到 50.0 之间');
    }
    target.outlierMultiplier = Number(mult.toFixed(2));
  }
  target.lastCalibratedAt = new Date().toISOString();
  await saveSourcesConfig(feeds);
  return target;
}

export async function calibrateBenchmarkMedians(): Promise<{
  calibratedFeeds: Array<{
    id: string;
    name: string;
    oldMedian?: number;
    newMedian: number;
    sampleSize: number;
  }>;
  skippedFeeds: string[];
}> {
  const feeds = await loadSourcesConfig();
  const benchmarkFeeds = feeds.filter((f) => f.tier === 'outlier_benchmark');

  const calibratedFeeds: Array<{
    id: string;
    name: string;
    oldMedian?: number;
    newMedian: number;
    sampleSize: number;
  }> = [];
  const skippedFeeds: string[] = [];

  await mapWithConcurrency(benchmarkFeeds, 6, async (feed) => {
    if (!feed.enabled) {
      skippedFeeds.push(`${feed.id} (已禁用)`);
      return;
    }

    try {
      const items = await fetchFeedEntriesForCalibration(feed);
      const viewsList = items
        .map((it) => it.views || 0)
        .filter((v) => v > 0);

      if (viewsList.length < 3) {
        skippedFeeds.push(
          `${feed.id} (未返回足够播放量样本: ${viewsList.length} 条)`
        );
        return;
      }

      const oldMedian = feed.baselineMedianMetric;
      const newMedian = computeMedian(viewsList);
      feed.baselineMedianMetric = newMedian;
      feed.lastCalibratedAt = new Date().toISOString();

      calibratedFeeds.push({
        id: feed.id,
        name: feed.name,
        oldMedian,
        newMedian,
        sampleSize: viewsList.length,
      });
    } catch (err) {
      skippedFeeds.push(
        `${feed.id} (${err instanceof Error ? err.message : '连接超时'})`
      );
    }
  });

  if (calibratedFeeds.length > 0) {
    await saveSourcesConfig(feeds);
  }

  return { calibratedFeeds, skippedFeeds };
}

export async function resolvePendingBilibiliViaRsshub(): Promise<
  Array<{ id: string; resolvedUid: string; name: string }>
> {
  const feeds = await loadSourcesConfig();
  const vsearchFeeds = feeds.filter((f) => f.path.startsWith('/bilibili/vsearch/'));
  const resolved: Array<{ id: string; resolvedUid: string; name: string }> = [];

  await mapWithConcurrency(vsearchFeeds, 5, async (feed) => {
    const searchEndpoint = buildEndpoint(feed.host, feed.path);
    try {
      const res = await fetch(searchEndpoint, {
        headers: DEFAULT_HTTP_HEADERS,
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return;
      const xml = await res.text();
      const uidMatch = xml.match(/space\.bilibili\.com\/(\d+)/i);
      if (uidMatch?.[1]) {
        feed.path = `/bilibili/user/video/${uidMatch[1]}`;
        feed.enabled = true;
        feed.lastCalibratedAt = new Date().toISOString();
        resolved.push({
          id: feed.id,
          resolvedUid: uidMatch[1],
          name: feed.name,
        });
      }
    } catch {
      // RSSHub 未启动时保留 vsearch 路由
    }
  });

  if (resolved.length > 0) {
    await saveSourcesConfig(feeds);
  }

  return resolved;
}
