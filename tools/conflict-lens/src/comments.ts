import type { RawSignal, RebuttalComment } from './schema.ts';
import {
  DEFAULT_HTTP_HEADERS,
  buildHttpEndpoint,
  decodeXmlEntities,
  mapWithConcurrency,
} from './utils.ts';

const REBUTTAL_MARKERS: Array<{ pattern: RegExp; tag: string; bonus: number }> = [
  { pattern: /其实|真相是|根本不是|并不是|恰恰相反|搞反了|误区|错觉/, tag: '认知反转纠偏', bonus: 35 },
  { pattern: /算一笔账|成本|毛利|净利|摊销|坪效|财报|数据表明|实测/, tag: '业内财务/数据算账', bonus: 40 },
  { pattern: /业内|从业|工程师|厨师长|供应链|物理极限|瓶颈在于|卡在/, tag: '一线从业者揭底', bonus: 30 },
  {
    pattern: /\b(actually|misconception|myth|bottleneck|math doesn't|unit economics|real reason|contrary to)\b/i,
    tag: 'Counter-Intuitive Rebuttal',
    bonus: 35,
  },
  {
    pattern: /\b(\d+(\.\d+)?%|\$\d+|\d+x)\b/,
    tag: 'Quantitative Counter-Evidence',
    bonus: 20,
  },
];

function stripHtmlTags(html: string): string {
  const stripped = (html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeXmlEntities(stripped).replace(/\s+/g, ' ').trim();
}

export function rankRebuttalCandidates(
  candidates: Array<{ author?: string; upvotes?: number; text: string }>
): RebuttalComment[] {
  const scored: Array<{ item: RebuttalComment; score: number }> = [];

  for (const c of candidates) {
    const clean = stripHtmlTags(c.text);
    if (clean.length < 24) continue;

    const matchedTags: string[] = [];
    let markerBonus = 0;
    for (const m of REBUTTAL_MARKERS) {
      if (m.pattern.test(clean)) {
        matchedTags.push(m.tag);
        markerBonus += m.bonus;
      }
    }

    if (matchedTags.length === 0 && (c.upvotes || 0) < 50) continue;

    const upvotes = c.upvotes ?? 1;
    const score = markerBonus + Math.log10(upvotes + 1) * 18;
    scored.push({
      score,
      item: {
        author: c.author,
        upvotes,
        excerpt: clean.slice(0, 220),
        rebuttalSignal: matchedTags.join(' + ') || '高赞前排交锋',
      },
    });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((s) => s.item);
}

async function fetchHnTopRebuttals(hnObjectId: string): Promise<RebuttalComment[]> {
  if (!/^\d+$/.test(hnObjectId)) return [];
  const endpoint = buildHttpEndpoint('hn.algolia.com', `/api/v1/items/${hnObjectId}`);
  try {
    const res = await fetch(endpoint, {
      headers: DEFAULT_HTTP_HEADERS,
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      children?: Array<{
        author?: string;
        text?: string;
        points?: number;
        children?: Array<{ author?: string; text?: string; points?: number }>;
      }>;
    };

    const pool: Array<{ author?: string; upvotes?: number; text: string }> = [];
    for (const topComment of (data.children || []).slice(0, 15)) {
      if (topComment.text) {
        const replyWeight =
          (topComment.children?.length || 0) * 15 + (topComment.points || 10);
        pool.push({
          author: topComment.author,
          upvotes: replyWeight,
          text: topComment.text,
        });
      }
      for (const reply of (topComment.children || []).slice(0, 3)) {
        if (reply.text) {
          pool.push({
            author: reply.author,
            upvotes: (reply.points || 8) + 12,
            text: reply.text,
          });
        }
      }
    }

    return rankRebuttalCandidates(pool);
  } catch {
    return [];
  }
}

export function extractInlineControversyFromRssText(rawText: string): RebuttalComment[] {
  const sentences = rawText
    .split(/[。！？\n；;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 20);

  return rankRebuttalCandidates(
    sentences.map((text, idx) => ({
      upvotes: Math.max(10, 100 - idx * 15),
      text,
    }))
  );
}

export async function enrichSignalsWithCommentRebuttals(
  signals: RawSignal[],
  options: { allowNetwork?: boolean } = { allowNetwork: true }
): Promise<RawSignal[]> {
  const hnTargets = new Set<string>();
  if (options.allowNetwork) {
    for (const sig of signals) {
      if (
        sig.id.startsWith('hn_') &&
        (sig.metrics?.commentsCount || 0) >= 80 &&
        hnTargets.size < 6
      ) {
        hnTargets.add(sig.id);
      }
    }
  }

  return mapWithConcurrency(signals, 4, async (sig) => {
    const copy: RawSignal = { ...sig };

    if (hnTargets.has(copy.id)) {
      const hnId = copy.id.replace(/^hn_/, '');
      const rebuttals = await fetchHnTopRebuttals(hnId);
      if (rebuttals.length > 0) {
        copy.topRebuttals = rebuttals;
        copy.controversyOrDelta = `[评论区一线反驳 · ${rebuttals[0].rebuttalSignal}] ${rebuttals[0].excerpt}`;
      }
    }

    if (!copy.topRebuttals?.length && copy.tier === 'public_sentiment') {
      const inlineHits = extractInlineControversyFromRssText(
        `${copy.summary} ${copy.controversyOrDelta || ''}`
      );
      if (inlineHits.length > 0) {
        copy.topRebuttals = inlineHits;
        if (!copy.controversyOrDelta) {
          copy.controversyOrDelta = `[认知错位切口 · ${inlineHits[0].rebuttalSignal}] ${inlineHits[0].excerpt}`;
        }
      }
    }

    return copy;
  });
}
