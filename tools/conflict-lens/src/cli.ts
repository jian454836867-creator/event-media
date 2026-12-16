import {
  calibrateBenchmarkMedians,
  resolvePendingBilibiliViaRsshub,
  setBilibiliFeedUid,
} from './calibrator.ts';
import { enrichSignalsWithCommentRebuttals } from './comments.ts';
import { compactNegativeFirewall } from './compactor.ts';
import { generateDownstreamProductionPack } from './downstream.ts';
import { runFilteringPipeline } from './evaluator.ts';
import { exportDailyMarkdownReport } from './exporter.ts';
import {
  applyTriageDecision,
  loadBriefs,
  loadFirewall,
  removeFirewallEntry,
  saveBriefs,
  updateBriefTier,
} from './feedback.ts';
import { pushDailyDigestWebhook } from './notifier.ts';
import { probeSystemHealth } from './health.ts';
import {
  clusterSignalsAsync,
  getSeedSignals,
  harvestLiveSignalsWithReport,
  injectCustomSignal,
  loadOrSeedSignals,
  loadSourcesConfig,
} from './sources.ts';
import {
  DEFAULT_WB_ROOT,
  isExplicitValidTier,
  normalizeDurationTier,
  resolveProjectPath,
  withStorageLock,
  writeJsonAtomic,
} from './utils.ts';

function printHelp() {
  console.log(`ConflictLens v2.3 · 结构化冲突过滤器 命令行手册（event-media-v3 内置选题引擎）

用法:
  node tools/conflict-lens/src/cli.ts <command> [args...]

核心命令:
  demo                                            运行离线全模块闭环演练（重置演示卡片池并输出日报）
  daily                                           每日全自动流水线（8路并发采集 -> 聚类 -> 四维过滤 -> 归纳 -> Webhook推送）
  harvest                                         并发拉取 data/sources.json 中 39 个三层信源并输出逐源连接诊断报告
  filter                                          对当前线索池执行防缝合跨语种聚类与四维一票否决（保留已有人工审稿状态）
  add-signal <tier> <标题> <事实或争议摘要> [url] 手动投喂一条自定义高势能/舆情/爆款线索进入线索池
  triage <briefId> <approved|stashed|rejected|undo> [category] [原因]
                                                  命令行审稿、立项建题（写入 项目输出/<编号>/）与撤销回滚
  set-tier <briefId> <T1|T2|T3|T4>                切换指定卡片的时长体量档位（若已立项则同步更新选题目录与 Scene IR）
  remove-rule <index>                             按序号删除品味防火墙中的某条常驻红线（0 起始）
  remove-keyword <word>                           从品味防火墙全局词法黑名单中移除指定词汇
  downstream <briefId> [T1|T2|T3|T4]              为指定卡片生成 2.0 架构 T1(4拍)/T2(5幕)/T3(6幕)/T4(零序幕+4章+终章) Scene IR 生产包
  calibrate                                       通过 RSSHub 自动升级 vsearch 频道并并发校准对标频道近 15 期播放中位数
  set-uid <feedId> <numericUid>                   为指定 B站对标频道手动绑定数字 UID
  compact                                         将未归档毙稿记录归纳压缩为泛化母题级红线
  health                                          实时执行 6 大配合模块全链路连通性体检与指示灯诊断
  status                                          查看当前卡片池、信源池与品味防火墙统计状态
  help | --help | -h                              显示本帮助说明`);
}

async function runDemoPipeline() {
  return withStorageLock(async () => {
    console.log('=== ConflictLens v2.3 结构化冲突过滤器 (全模块红队加固演练) ===');
    const firewall = await loadFirewall();
    console.log(
      `[1/5] 已加载品味防火墙：常驻与归纳红线 ${firewall.standingNegativeRules.length} 条 | 未归档近期毙稿 ${firewall.rejectedHistory.filter((r) => !r.compactedIntoRule).length} 条 | 黑名单词 ${firewall.globalLexicalBlacklist.length} 个`
    );

    const rawSeeds = getSeedSignals();
    const signals = await enrichSignalsWithCommentRebuttals(rawSeeds, {
      allowNetwork: false,
    });
    await writeJsonAtomic(resolveProjectPath('data', 'raw_signals.json'), signals);
    const rebuttalHits = signals.filter((s) => (s.topRebuttals?.length || 0) > 0).length;
    console.log(
      `[2/5] 已载入异构种子线索 ${signals.length} 条（comments.ts 提取出评论区高赞反驳焦点 ${rebuttalHits} 条）`
    );

    const clusters = await clusterSignalsAsync(signals);
    const crossCount = clusters.filter((c) => c.hasCrossTierSynergy).length;
    console.log(
      `[3/5] matcher.ts 防缝合跨语种语义聚类完成：共归并 ${clusters.length} 个议题簇（跨层势能交叉簇 ${crossCount} 个）`
    );
    for (const cl of clusters) {
      console.log(
        `      - [${cl.topicTag}] 成员 ${1 + cl.supportingSignals.length} 条 | 跨层交叉=${cl.hasCrossTierSynergy} | 方式=${cl.matchingMethod} (相似度=${cl.similarityScore ?? 1})`
      );
    }

    const cards = await runFilteringPipeline(clusters, firewall);
    await saveBriefs(cards, { preserveDecisions: false });
    const reportPath = await exportDailyMarkdownReport(cards);

    const passed = cards.filter((c) => c.status === 'pending');
    const vetoed = cards.filter((c) => c.status === 'auto_vetoed');
    console.log(
      `[4/5] 四维正交红线过滤完成：放行待审立项卡片 ${passed.length} 张 | 一票否决自动淘汰 ${vetoed.length} 组`
    );
    console.log(`[5/5] 每日 Markdown 立项简报已输出至：${reportPath}`);
  });
}

async function runDailyAutomation() {
  console.log(`[Daily Cron] 启动每日全自动选题流水线 (${new Date().toISOString()})`);
  const { signals: live, diagnostics } = await harvestLiveSignalsWithReport();
  const okFeeds = diagnostics.filter((d) => d.ok).length;
  console.log(
    `[Daily Cron] 8 路并发信源探测完成：连通 ${okFeeds}/${diagnostics.length} 个源，命中有效线索 ${live.length} 条`
  );

  return withStorageLock(async () => {
    const signals = live.length > 0 ? live : await loadOrSeedSignals();
    console.log(`[Daily Cron] 当前入池线索总数: ${signals.length} 条`);

    let firewall = await loadFirewall();
    const compactRes = await compactNegativeFirewall(firewall, false);
    if (compactRes.compactedCount > 0) {
      firewall = compactRes.updatedFirewall;
      console.log(
        `[Daily Cron] 已自动归纳压缩 ${compactRes.compactedCount} 条历史毙稿为母题防线`
      );
    }

    const clusters = await clusterSignalsAsync(signals);
    const incomingCards = await runFilteringPipeline(clusters, firewall);
    const mergedCards = await saveBriefs(incomingCards, { preserveDecisions: true });
    const reportPath = await exportDailyMarkdownReport(mergedCards);
    const notifyRes = await pushDailyDigestWebhook(mergedCards, reportPath);
    console.log(`[Daily Cron] 日报已生成: ${reportPath} | 推送状态: ${notifyRes.reason}`);
  });
}

async function main() {
  const [cmd, arg1, arg2, arg3, ...rest] = process.argv.slice(2);

  if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
    printHelp();
    return;
  }

  if (!cmd || cmd === 'demo') {
    await runDemoPipeline();
    return;
  }

  if (cmd === 'daily') {
    await runDailyAutomation();
    return;
  }

  if (cmd === 'harvest') {
    console.log('正在 8 路并发拉取 data/sources.json 中 39 个在线信源并生成逐源诊断...');
    const { signals: live, diagnostics } = await harvestLiveSignalsWithReport();
    const okCount = diagnostics.filter((d) => d.ok).length;
    const failCount = diagnostics.length - okCount;
    console.log(`信源连通统计：成功 ${okCount} 个 | 失败/离线 ${failCount} 个`);
    for (const d of diagnostics) {
      const badge = d.ok ? 'OK  ' : 'FAIL';
      console.log(
        `  [${badge}] (${d.tier}) ${d.name} -> 拉取 ${d.fetchedCount} 条 / 入选 ${d.acceptedCount} 条${d.note ? ` | ${d.note}` : ''}`
      );
    }
    if (live.length === 0) {
      console.log('在线源未返回满足门槛的新条目，保留或初始化本地线索池...');
      await withStorageLock(() => loadOrSeedSignals());
    } else {
      console.log(
        `成功采集 ${live.length} 条高势能/反驳/爆款线索，已原子写入 data/raw_signals.json`
      );
    }
    return;
  }

  if (cmd === 'filter') {
    await withStorageLock(async () => {
      const firewall = await loadFirewall();
      const signals = await loadOrSeedSignals();
      const clusters = await clusterSignalsAsync(signals);
      const incomingCards = await runFilteringPipeline(clusters, firewall);
      const cards = await saveBriefs(incomingCards, { preserveDecisions: true });
      const reportPath = await exportDailyMarkdownReport(cards);
      const notifyRes = await pushDailyDigestWebhook(cards, reportPath);
      console.log(
        `过滤完成：待审 ${cards.filter((c) => c.status === 'pending').length} 张 | 已保留历史决策 ${cards.filter((c) => c.status === 'approved' || c.status === 'stashed' || c.status === 'rejected').length} 张 | 自动淘汰 ${cards.filter((c) => c.status === 'auto_vetoed').length} 组`
      );
      console.log(`日报路径：${reportPath} | 通知：${notifyRes.reason}`);
    });
    return;
  }

  if (cmd === 'add-signal') {
    if (!arg1 || !arg2 || !arg3) {
      console.error(
        '用法: node tools/conflict-lens/src/cli.ts add-signal <high_potential|public_sentiment|outlier_benchmark> <标题> <事实或争议摘要> [url]'
      );
      process.exit(1);
    }
    const validTiers = new Set(['high_potential', 'public_sentiment', 'outlier_benchmark']);
    const tier = (validTiers.has(arg1) ? arg1 : 'high_potential') as
      | 'high_potential'
      | 'public_sentiment'
      | 'outlier_benchmark';
    const created = await withStorageLock(() =>
      injectCustomSignal({
        tier,
        title: arg2,
        summary: arg3,
        url: rest[0],
      })
    );
    console.log(`已投喂线索 [${created.id}] (${created.tier})：${created.title}`);
    return;
  }

  if (cmd === 'calibrate' || cmd === 'calibrate-bili') {
    await withStorageLock(async () => {
      console.log('正在通过 RSSHub 自动升级 B站 vsearch 路由并并发校准对标频道近 15 期播放中位数...');
      const resolved = await resolvePendingBilibiliViaRsshub();
      if (resolved.length > 0) {
        console.log('已自动将 B站搜索路由升级为精确用户投稿路由：', resolved);
      }
      const cal = await calibrateBenchmarkMedians();
      console.log(`已完成中位数动态更新: ${cal.calibratedFeeds.length} 个频道`);
      for (const item of cal.calibratedFeeds) {
        console.log(
          `  * [${item.name}] 样本=${item.sampleSize}期 | 旧基准=${item.oldMedian ?? 'N/A'} -> 新实测中位数=${item.newMedian}`
        );
      }
      if (cal.skippedFeeds.length > 0) {
        console.log(`跳过项 (${cal.skippedFeeds.length}): ${cal.skippedFeeds.join(', ')}`);
      }
    });
    return;
  }

  if (cmd === 'set-uid') {
    if (!arg1 || !arg2) {
      console.error('用法: node tools/conflict-lens/src/cli.ts set-uid <feedId> <numericUid>');
      process.exit(1);
    }
    const updated = await withStorageLock(() => setBilibiliFeedUid(arg1, arg2));
    console.log(`已绑定并启用 [${updated.name}] -> ${updated.path}`);
    return;
  }

  if (cmd === 'set-tier') {
    if (!arg1 || !arg2) {
      console.error('用法: node tools/conflict-lens/src/cli.ts set-tier <briefId> <T1|T2|T3|T4>');
      process.exit(1);
    }
    const wbRoot = process.env.CONFLICTLENS_DATA_DIR ? undefined : DEFAULT_WB_ROOT;
    const res = await withStorageLock(() => updateBriefTier(arg1, arg2, { wbRoot }));
    console.log(
      `已更新卡片 [${res.updatedCard.id}] 时长档位为 -> ${res.updatedCard.recommendedTier}`
    );
    if (res.productionPack) {
      console.log(
        `（该卡片处于已立项状态，已同步重新生成 ${res.productionPack.scenes.length} 幕分镜生产包）`
      );
    }
    return;
  }

  if (cmd === 'compact') {
    await withStorageLock(async () => {
      const firewall = await loadFirewall();
      const res = await compactNegativeFirewall(firewall, true);
      console.log(
        `品味防火墙归纳压缩完成：共归并 ${res.compactedCount} 条历史毙稿，提炼/更新母题红线 ${res.newStandingRules.length} 条。`
      );
      for (const r of res.newStandingRules) {
        console.log(`  + ${r}`);
      }
    });
    return;
  }

  if (cmd === 'remove-rule') {
    const idx = Number(arg1);
    if (!Number.isInteger(idx) || idx < 0) {
      console.error('用法: node tools/conflict-lens/src/cli.ts remove-rule <0起始的规则序号>');
      process.exit(1);
    }
    const fw = await withStorageLock(() =>
      removeFirewallEntry({ standingRuleIndex: idx })
    );
    console.log(`已移除规则 #${idx}，当前剩余常驻红线 ${fw.standingNegativeRules.length} 条`);
    return;
  }

  if (cmd === 'remove-keyword') {
    if (!arg1) {
      console.error('用法: node tools/conflict-lens/src/cli.ts remove-keyword <要移除的黑名单词>');
      process.exit(1);
    }
    const fw = await withStorageLock(() =>
      removeFirewallEntry({ blacklistWord: arg1 })
    );
    console.log(`已移除黑名单词 "${arg1}"，当前剩余 ${fw.globalLexicalBlacklist.length} 个`);
    return;
  }

  if (cmd === 'downstream') {
    if (!arg1) {
      console.error('用法: node tools/conflict-lens/src/cli.ts downstream <briefId> [T1|T2|T3|T4]');
      process.exit(1);
    }
    const briefs = await loadBriefs();
    const target = briefs.find((b) => b.id === arg1);
    if (!target) {
      console.error(`未找到卡片: ${arg1}`);
      process.exit(1);
    }
    const overrideTier =
      arg2 && isExplicitValidTier(arg2) ? normalizeDurationTier(arg2) : undefined;
    const out = await generateDownstreamProductionPack(target, {
      persistToDisk: true,
      overrideTier,
    });
    console.log(
      `已生成 ${out.pack.scenes.length} 幕声画对齐分镜脚本 MD：${out.markdownPath}`
    );
    console.log(`已生成结构化 Scene IR JSON：${out.jsonPath}`);
    return;
  }

  if (cmd === 'triage') {
    if (!arg1 || !arg2) {
      console.error(
        '用法: node tools/conflict-lens/src/cli.ts triage <briefId> <approved|stashed|rejected|undo> [rejectCategory] [一句话原因]'
      );
      process.exit(1);
    }
    const rejectReason = rest.join(' ') || undefined;
    const wbRoot = process.env.CONFLICTLENS_DATA_DIR ? undefined : DEFAULT_WB_ROOT;
    const outcome = await withStorageLock(() =>
      applyTriageDecision({
        briefId: arg1,
        action: arg2,
        rejectCategory: arg3,
        rejectReason,
        wbRoot,
      })
    );
    console.log(
      `已更新卡片 [${outcome.updatedCard.id}] 状态为 -> ${outcome.updatedCard.status}`
    );
    if (outcome.promotedEpisode) {
      console.log(
        `已创建正式选题目录 [${outcome.promotedEpisode.topic.id}]：${outcome.promotedEpisode.topic.dir}`
      );
    }
    if (outcome.exportedPath) {
      console.log(`已生成分镜与口播初稿 MD：${outcome.exportedPath}`);
      console.log(`已生成结构化 Scene IR JSON：${outcome.productionPackJsonPath}`);
    }
    if (outcome.episodeCleanup) {
      console.log(`选题目录处理：${outcome.episodeCleanup.note}`);
    }
    if (outcome.newNegativePattern) {
      console.log(
        `已写入品味防火墙新记录：${outcome.newNegativePattern.extractedNegativeRule}`
      );
      if (outcome.autoCompactedCount) {
        console.log(
          `（已自动触发归纳压缩，归并 ${outcome.autoCompactedCount} 条历史记录为常驻母题红线）`
        );
      }
    }
    return;
  }

  if (cmd === 'health') {
    const report = await probeSystemHealth({ mode: 'deep', force: true });
    const icon = (lvl: string) =>
      lvl === 'green' ? '🟢' : lvl === 'amber' ? '🟡' : '🔴';
    console.log(
      `=== ConflictLens v2.3 六模块实时健康体检 (${report.checkedAt}) · 总状态 ${icon(report.overallLevel)} ${report.overallLevel.toUpperCase()} ===`
    );
    for (const m of report.modules) {
      console.log(
        `  ${icon(m.level)} [${m.label}] ${m.shortValue}${m.latencyMs !== undefined ? ` (${m.latencyMs}ms)` : ''}`
      );
      console.log(`      判定: ${m.summary}`);
      if (m.actionHint) {
        console.log(`      指引: ${m.actionHint}`);
      }
    }
    return;
  }

  if (cmd === 'status') {
    const briefs = await loadBriefs();
    const firewall = await loadFirewall();
    const feeds = await loadSourcesConfig();
    console.log('=== ConflictLens v2.3 当前状态 ===');
    console.log('信源池统计：', {
      totalFeeds: feeds.length,
      enabledFeeds: feeds.filter((f) => f.enabled).length,
      high_potential: feeds.filter((f) => f.tier === 'high_potential').length,
      public_sentiment: feeds.filter((f) => f.tier === 'public_sentiment').length,
      outlier_benchmark: feeds.filter((f) => f.tier === 'outlier_benchmark').length,
    });
    console.log('卡片池统计：', {
      pending: briefs.filter((b) => b.status === 'pending').length,
      approved: briefs.filter((b) => b.status === 'approved').length,
      stashed: briefs.filter((b) => b.status === 'stashed').length,
      rejected: briefs.filter((b) => b.status === 'rejected').length,
      auto_vetoed: briefs.filter((b) => b.status === 'auto_vetoed').length,
    });
    console.log(
      `品味防火墙：常驻与归纳红线 ${firewall.standingNegativeRules.length} 条 | 未归档近期毙稿 ${firewall.rejectedHistory.filter((r) => !r.compactedIntoRule).length} 条 (累计历史 ${firewall.rejectedHistory.length} 条) | 黑名单词 ${firewall.globalLexicalBlacklist.length} 个`
    );
    return;
  }

  console.error(`未知命令: ${cmd}（运行 node tools/conflict-lens/src/cli.ts --help 查看完整支持列表）`);
  process.exit(1);
}

main().catch((err) => {
  console.error('执行出错:', err instanceof Error ? err.message : err);
  process.exit(1);
});
