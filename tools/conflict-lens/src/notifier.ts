import type { TopicBriefCard } from './schema.ts';
import { buildEndpoint } from './sources.ts';

export async function pushDailyDigestWebhook(
  briefs: TopicBriefCard[],
  reportPath: string
): Promise<{ pushed: boolean; reason: string }> {
  const host = process.env.WEBHOOK_HOST;
  const routePath = process.env.WEBHOOK_PATH;

  if (!host || !routePath) {
    return {
      pushed: false,
      reason: '未设置 WEBHOOK_HOST / WEBHOOK_PATH，跳过远程推送（本地日报已落盘）',
    };
  }

  const pending = briefs.filter((b) => b.status === 'pending');
  const vetoedCount = briefs.filter((b) => b.status === 'auto_vetoed').length;
  const dateStr = new Date().toISOString().slice(0, 10);

  const summaryText = [
    `【ConflictLens 每日立项精选 · ${dateStr}】`,
    `通过四维硬指标：${pending.length} 张 | 红线一票否决：${vetoedCount} 组`,
    '',
    ...pending.map(
      (c, i) =>
        `${i + 1}. [${c.recommendedTier}] ${c.workingTitle}\n   冲突骨架：${c.conflictSkeleton}\n   锚点核验：${c.factAnchors.filter((a) => a.urlVerifiedInInput).length} 个一手出处`
    ),
    '',
    `本地日报路径：${reportPath}`,
  ].join('\n');

  const payload = {
    msg_type: 'text',
    content: { text: summaryText },
    text: summaryText,
  };

  try {
    const res = await fetch(buildEndpoint(host, routePath), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });
    return {
      pushed: res.ok,
      reason: res.ok ? 'Webhook 推送成功' : `Webhook 返回 HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      pushed: false,
      reason: `Webhook 请求异常: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
