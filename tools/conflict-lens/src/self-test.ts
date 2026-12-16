import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type http from 'node:http';
import { access, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  UPSTREAM_FIDELITY_CONTRACT,
  VISUAL_MOTIF_FAMILIES,
  checkOpeningBlacklist,
  checkSpokenScriptStyle,
  classifyEvidenceSourceRole,
} from '../../shared/investigation-rules.mjs';
import { probeBridgeHealth } from '../../shared/agy-bridge.mjs';
import { buildConflictLensProductionPrompt } from './agent-prompts.ts';
import { enrichSignalsWithCommentRebuttals } from './comments.ts';
import {
  ARCHETYPE_DESIGN_TOKENS,
  TIER_TIMING_SPECS,
  buildDeterministicScenes,
  sanitizeSpokenCopy,
} from './downstream.ts';
import {
  evaluateClusterDeterministic,
  runFilteringPipeline,
} from './evaluator.ts';
import { loadBriefs, loadFirewall, saveBriefs } from './feedback.ts';
import { clearHealthProbeCache } from './health.ts';
import { clearLlmProbeCache } from './llm-config.ts';
import { clusterSignalsBilingualTfIdf } from './matcher.ts';
import {
  fetchNativeDirectEntries,
  parseGithubTrendingHtml,
  resetNativeAdapterCaches,
} from './native-adapters.ts';
import { enforceHardGates } from './prompt.ts';
import { dispatch } from './rpc.ts';
import type {
  DownstreamProductionPack,
  DurationTier,
  RawSignal,
  SystemHealthReport,
  TopicBriefCard,
} from './schema.ts';
import {
  type WorkbenchHttpRequest,
  type WorkbenchHttpResponse,
  handleWorkbenchHttpRequest,
} from './server.ts';
import {
  computeMedian,
  getSeedSignals,
  harvestLiveSignalsWithReport,
  parseXmlEntries,
  saveSourcesConfig,
} from './sources.ts';
import {
  PROJECT_ROOT,
  buildHttpEndpoint,
  decodeXmlEntities,
  isSafeBriefId,
  isValidFeedHost,
  normalizeDurationTier,
  normalizeTriageAction,
  parseLlmJson,
  resolveFeedHost,
  resolveProjectPath,
  toShortDurationTier,
} from './utils.ts';

async function sha256IfExists(filePath: string): Promise<string> {
  try {
    const buf = await readFile(filePath);
    return createHash('sha256').update(buf).digest('hex');
  } catch {
    return 'MISSING';
  }
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function dispatchServerRequest(options: {
  method: 'GET' | 'POST';
  path: string;
  body?: unknown;
  rawBody?: Buffer;
  headers?: http.IncomingHttpHeaders;
}): Promise<{ status: number; raw: string; json?: Record<string, unknown> }> {
  const payloadChunks: Buffer[] = [];
  if (options.rawBody !== undefined) {
    payloadChunks.push(options.rawBody);
  } else if (options.body !== undefined) {
    payloadChunks.push(Buffer.from(JSON.stringify(options.body), 'utf-8'));
  }

  const req: WorkbenchHttpRequest = {
    method: options.method,
    url: options.path,
    headers: options.headers || { 'content-type': 'application/json' },
    async *[Symbol.asyncIterator]() {
      for (const chunk of payloadChunks) {
        yield chunk;
      }
    },
  };

  let statusCode = 200;
  const resChunks: Buffer[] = [];
  let finishResolve: (() => void) | null = null;
  const donePromise = new Promise<void>((resolve) => {
    finishResolve = resolve;
  });

  const res: WorkbenchHttpResponse = {
    writeHead(code: number) {
      statusCode = code;
      return this;
    },
    end(chunk?: string | Buffer) {
      if (chunk) {
        resChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      if (finishResolve) finishResolve();
      return this;
    },
  };

  await handleWorkbenchHttpRequest(req, res);
  await donePromise;

  const raw = Buffer.concat(resChunks).toString('utf-8');
  let json: Record<string, unknown> | undefined;
  try {
    json = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    // 非 JSON 响应
  }
  return { status: statusCode, raw, json };
}

async function runAllChecks() {
  console.log('=== ConflictLens v2.3 怀疑式红队回归与 event-media-v3 集成自检套件 (24 项全检) ===');

  const realDataDir = path.resolve(PROJECT_ROOT, 'data');
  const beforeHashes = {
    sources: await sha256IfExists(path.join(realDataDir, 'sources.json')),
    firewall: await sha256IfExists(path.join(realDataDir, 'rejected_patterns.json')),
    briefs: await sha256IfExists(path.join(realDataDir, 'briefs.json')),
  };

  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'conflictlens-selftest-'));
  const tmpData = path.join(tmpRoot, 'data');
  const tmpOut = path.join(tmpRoot, 'output');
  const tmpWbRoot = path.join(tmpRoot, 'workbench');
  await mkdir(tmpWbRoot, { recursive: true });

  await cp(path.join(realDataDir, 'sources.json'), path.join(tmpData, 'sources.json'), {
    recursive: true,
  });
  await cp(
    path.join(realDataDir, 'rejected_patterns.json'),
    path.join(tmpData, 'rejected_patterns.json'),
    { recursive: true }
  );

  process.env.CONFLICTLENS_DATA_DIR = tmpData;
  process.env.CONFLICTLENS_OUTPUT_DIR = tmpOut;
  process.env.CONFLICTLENS_DISABLE_TASTE_HARVEST = '1';

  const prevLlmKey = process.env.LLM_API_KEY;
  delete process.env.LLM_API_KEY;

  try {
    // 1. JSON 剥离、审稿动作（含 undo/pending）校验、档位短码映射与路径穿越拦截
    const fencedJson = parseLlmJson<{ ok: boolean; score: number }>(
      '好的，结果如下：\n```json\n{"ok": true, "score": 99}\n```\n请查收。'
    );
    assert.equal(fencedJson.ok, true);
    assert.equal(fencedJson.score, 99);
    assert.equal(normalizeTriageAction('approve'), 'approved');
    assert.equal(normalizeTriageAction('stash'), 'stashed');
    assert.equal(normalizeTriageAction('R'), 'rejected');
    assert.equal(normalizeTriageAction('undo'), 'pending');
    assert.equal(normalizeTriageAction('restore'), 'pending');
    assert.throws(() => normalizeTriageAction('invalid_action'));
    assert.equal(normalizeDurationTier('t1'), 'T1_60S_SLICE');
    assert.equal(normalizeDurationTier('t2'), 'T2_3M_MECHANISM');
    assert.equal(normalizeDurationTier('t3'), 'T3_8M_DEEP_DIVE');
    assert.equal(normalizeDurationTier('t4'), 'T4_15M_DOCUMENTARY');
    assert.equal(toShortDurationTier('T1_60S_SLICE'), 'T1');
    assert.equal(toShortDurationTier('T2_3M_MECHANISM'), 'T2');
    assert.equal(toShortDurationTier('T3_8M_DEEP_DIVE'), 'T3');
    assert.equal(toShortDurationTier('T4_15M_DOCUMENTARY'), 'T4');
    assert.equal(isSafeBriefId('brief_grid_01'), true);
    assert.equal(isSafeBriefId('../etc/passwd'), false);
    console.log('  [PASS 1/24] JSON 代码块剥离、动作参数、T1-T4 短枚举映射与路径穿越防护');

    // 2. RSSHUB_HOST 动态路由覆盖与 SSRF 主机白名单校验
    const prevRsshub = process.env.RSSHUB_HOST;
    process.env.RSSHUB_HOST = 'rsshub.internal.example:1200';
    assert.equal(resolveFeedHost('127.0.0.1:1200'), 'rsshub.internal.example:1200');
    assert.ok(
      buildHttpEndpoint('127.0.0.1:1200', '/zhihu/hot').includes(
        'rsshub.internal.example:1200/zhihu/hot'
      )
    );
    assert.equal(resolveFeedHost('export.arxiv.org'), 'export.arxiv.org');
    if (prevRsshub === undefined) delete process.env.RSSHUB_HOST;
    else process.env.RSSHUB_HOST = prevRsshub;
    assert.equal(isValidFeedHost('127.0.0.1:1200'), true);
    assert.equal(isValidFeedHost('export.arxiv.org'), true);
    assert.equal(isValidFeedHost('10.0.0.8:8080'), false, '禁止内网裸 IP 防 SSRF');
    assert.equal(isValidFeedHost('evil@127.0.0.1'), false);
    console.log('  [PASS 2/24] RSSHUB_HOST 动态网关覆盖与防内网裸 IP SSRF 主机校验');

    // 3. 口播去翻译腔与黑话（含闭环/括号）无状态连续清洗
    for (let i = 0; i < 5; i++) {
      const res = sanitizeSpokenCopy(
        '值得注意的是，总而言之这能赋能行业抓手并打通闭环（含补充），无独有偶显而易见。'
      );
      assert.ok(!res.cleaned.includes('值得注意的是'));
      assert.ok(!res.cleaned.includes('赋能'));
      assert.ok(!res.cleaned.includes('闭环'));
      assert.ok(!res.cleaned.includes('（'));
      assert.ok(!res.cleaned.includes('无独有偶'));
      assert.ok(res.removed.length >= 5);
    }
    console.log('  [PASS 3/24] 口播去翻译腔与 script-lint 黑话清洗器连续调用零漂移');

    // 4. XML/HTML 实体解码（含十六进制 &#x2F;）、content:encoded、slash:comments 与中位数
    assert.equal(
      decodeXmlEntities('AT&amp;T&#39;s &#x2F; &quot;$10B&quot;'),
      'AT&T\'s / "$10B"'
    );
    const atomMultiLink = parseXmlEntries(
      '<entry><title>AT&amp;T&#39;s EUV Yield</title><link title="pdf" href="urn:arxiv:pdf/1" rel="related"/><link href="urn:arxiv:abs/1?v=1&amp;fmt=html" rel="alternate"/><content:encoded><![CDATA[<p>Wafer yield jumped 42%</p>]]></content:encoded><media:statistics views="4500000"/><slash:comments>318</slash:comments></entry>'
    );
    assert.equal(atomMultiLink[0].title, "AT&T's EUV Yield");
    assert.equal(atomMultiLink[0].link, 'urn:arxiv:abs/1?v=1&fmt=html');
    assert.equal(atomMultiLink[0].summary, 'Wafer yield jumped 42%');
    assert.equal(atomMultiLink[0].views, 4500000);
    assert.equal(atomMultiLink[0].comments, 318);

    const biliEntries = parseXmlEntries(
      '<item><title>硬盘容量科普</title><description>视频播放量 315.2万、弹幕量 4210</description></item>'
    );
    assert.equal(biliEntries[0].views, 3152000);
    assert.equal(biliEntries[0].comments, 4210);
    assert.equal(computeMedian([900000, 3500000, 1100000, 700000, 1000000]), 1000000);
    console.log('  [PASS 4/24] XML/十六进制实体、content:encoded、slash:comments 与中位数解析');

    // 5. Outlier 门禁防绕过 + 跨轮次确定性稳定 ID + 跨源 URL 去重测试
    const origFetch = globalThis.fetch;
    try {
      const originalFeeds = await readFile(resolveProjectPath('data', 'sources.json'), 'utf-8');
      await saveSourcesConfig([
        {
          id: 'test-ob-feed',
          name: 'Test Outlier Channel',
          tier: 'outlier_benchmark',
          type: 'rss',
          host: '127.0.0.1:1200',
          path: '/test/outlier',
          enabled: true,
          baselineMedianMetric: 100000,
          outlierMultiplier: 3.0,
          tags: ['测试标杆'],
        },
        {
          id: 'test-dup-feed',
          name: 'Duplicate Link Feed',
          tier: 'public_sentiment',
          type: 'rss',
          host: '127.0.0.1:1200',
          path: '/test/dup',
          enabled: true,
          tags: ['重复源'],
        },
      ]);
      const mockFetch: typeof fetch = async (input) => {
        const u = String(input);
        if (u.includes('/test/dup')) {
          return new Response(
            `<rss><channel><item><title>真正4.2倍异常爆款视频</title><description>简短摘要</description><link>urn:test:true-outlier</link></item></channel></rss>`,
            { status: 200 }
          );
        }
        return new Response(
          `<rss><channel>
            <item><title>无播放量字段的普通视频绝不能偷溜进池</title><description>普通简介无数字</description><link>urn:test:no-views</link></item>
            <item><title>仅有1.5倍播放量的平庸视频</title><description>播放量 150000</description><link>urn:test:low-views</link></item>
            <item><title>真正4.2倍异常爆款视频</title><description>播放量 420000 详细长摘要</description><link>urn:test:true-outlier</link></item>
          </channel></rss>`,
          { status: 200 }
        );
      };
      globalThis.fetch = mockFetch;

      const report1 = await harvestLiveSignalsWithReport();
      const report2 = await harvestLiveSignalsWithReport();
      assert.equal(report1.signals.length, 1, '重复 URL 必须自动去重且无播放量条目 0 漏放');
      assert.equal(report1.signals[0].tier, 'outlier_benchmark', '去重应优先保留高势能/爆款层元数据');
      assert.equal(
        report1.signals[0].id,
        report2.signals[0].id,
        '跨轮次重复采集同一条目 ID 必须 100% 稳定不漂移'
      );

      await saveSourcesConfig(JSON.parse(originalFeeds).feeds);
      await rm(resolveProjectPath('data', 'raw_signals.json'), { force: true });
    } finally {
      globalThis.fetch = origFetch;
    }
    console.log('  [PASS 5/24] Outlier 0 漏放、跨轮次稳定哈希 ID 与跨源重复 URL 自动去重');

    // 6. 评论区反驳提取 + 中英文异构标签跨层动态聚类
    const seeds = await enrichSignalsWithCommentRebuttals(getSeedSignals(), {
      allowNetwork: false,
    });
    assert.ok(seeds.filter((s) => (s.topRebuttals?.length || 0) > 0).length >= 3);
    const clusters = clusterSignalsBilingualTfIdf(seeds);
    assert.equal(clusters.length, 5);
    assert.equal(clusters.filter((c) => c.hasCrossTierSynergy).length, 3);
    console.log('  [PASS 6/24] 评论区反驳提取与中英异构标签跨层语义合簇');

    // 7. 防“缝合怪簇”测试：同一宏观金融领域下两件无关话题严禁误合并
    const macroSignals: RawSignal[] = [
      {
        id: 'macro_yen_1',
        sourceId: 'hp-arxiv',
        sourceName: 'FX Report',
        tier: 'high_potential',
        title: '日本央行意外加息 25 基点引发全球日元套利交易连锁平仓',
        summary: '机构借入低息日元买入高息资产的杠杆头寸在汇率急升中遭遇保证金追缴。',
        url: 'urn:macro:yen-carry-trade',
        publishedAt: '2026-12-13T01:00:00Z',
        tags: ['宏观金融'],
      },
      {
        id: 'macro_tariff_2',
        sourceId: 'ps-zhihu',
        sourceName: '外贸热议',
        tier: 'public_sentiment',
        title: '北美新一轮汽车零部件进口关税落地，跨境报关与墨西哥转口贸易成本飙升',
        summary: '原产地穿透核查收紧后，传统转口贴牌路径面临补缴高额关税风险。',
        url: 'urn:macro:auto-tariff-mexico',
        publishedAt: '2026-12-13T02:00:00Z',
        tags: ['宏观金融'],
      },
    ];
    const macroClusters = clusterSignalsBilingualTfIdf(macroSignals);
    assert.equal(macroClusters.length, 2);
    console.log('  [PASS 7/24] 防“缝合怪簇”验证（同大类无关新闻严格保持独立分簇）');

    // 8. 四维红线过滤、防幻觉 URL 白名单一票否决与引擎溯源标记
    const firewall = await loadFirewall();
    const cards = await runFilteringPipeline(clusters, firewall);
    assert.equal(cards.filter((c) => c.status === 'pending').length, 3);
    assert.equal(cards.filter((c) => c.status === 'auto_vetoed').length, 2);

    const fakeHallucinatedCard: TopicBriefCard = structuredClone(cards[0]);
    fakeHallucinatedCard.factAnchors = fakeHallucinatedCard.factAnchors.map((a) => ({
      ...a,
      sourceUrl: 'urn:hallucinated:fake-link-not-in-input',
    }));
    const gated = enforceHardGates(
      fakeHallucinatedCard,
      new Set(['urn:source:pjm-capacity-auction-2026-report'])
    );
    assert.equal(gated.status, 'auto_vetoed');
    assert.equal(gated.evaluation.factGranularity.verifiedAnchorCount, 0);
    console.log('  [PASS 8/24] 四维红线一票否决、URL 白名单反幻觉与引擎溯源标记');

    // 9. 全新在线非种子簇（中英跨语种半导体 EUV）无 LLM Key 合簇与动态锚点提取放行
    const liveChipSignals: RawSignal[] = [
      {
        id: 'live_chip_arxiv_1',
        sourceId: 'hp-arxiv-ai',
        sourceName: 'arXiv Semiconductor Yield Study',
        tier: 'high_potential',
        title: '2nm EUV Lithography Pellicle Thermal Degradation Cuts Wafer Yield by 34%',
        summary:
          'Empirical fab telemetry shows EUV pellicle membrane rupture above 600W source power causes 34% wafer scrap rate; replacement downtime costs $1.8 million per day.',
        url: 'https://arxiv.org/abs/2612.09981',
        publishedAt: '2026-12-13T01:00:00Z',
        tags: ['AI底层'],
      },
      {
        id: 'live_chip_zhihu_2',
        sourceId: 'ps-zhihu-hot',
        sourceName: '知乎半导体热议',
        tier: 'public_sentiment',
        title: '为什么高端显卡芯片良率迟迟压不下价格？其实卡住晶圆厂的是一层 50 纳米厚的防尘薄膜',
        summary:
          '大家都以为光刻机买回来就能满产，业内工艺工程师算一笔账：EUV 光刻防尘薄膜承受不住 600W 极紫外功率脉冲，每停机换膜一天损失上百万美元。',
        controversyOrDelta:
          '大众误以为光刻机只看分辨率，实则卡在 50nm 防尘薄膜热寿命与停机良率损耗。',
        url: 'https://www.zhihu.com/question/261209981',
        publishedAt: '2026-12-13T02:00:00Z',
        tags: ['大众误区'],
      },
    ];
    const liveClusters = clusterSignalsBilingualTfIdf(liveChipSignals);
    assert.equal(liveClusters.length, 1);
    assert.equal(liveClusters[0].hasCrossTierSynergy, true);
    const liveEvaluated = evaluateClusterDeterministic(liveClusters[0], firewall);
    assert.equal(liveEvaluated.status, 'pending');
    assert.ok(liveEvaluated.evaluation.factGranularity.verifiedAnchorCount >= 3);
    console.log('  [PASS 9/24] 真实中英跨语种 EUV 半导体线索精准合簇与离线动态锚点放行');

    // 10. 2.0 叙事骨架：T1(4拍/60s) / T2(5幕/180s) / T3(6幕含6大模型变阵/420s) / T4(6单元零序幕+4章+终章/720s) 与真实编辑部母版校验
    const sampleCard = structuredClone(cards.find((c) => c.status === 'pending')!);
    const tierChecks: Array<{ tier: DurationTier; acts: number; sec: number }> = [
      { tier: 'T1_60S_SLICE', acts: 4, sec: 60 },
      { tier: 'T2_3M_MECHANISM', acts: 5, sec: 180 },
      { tier: 'T3_8M_DEEP_DIVE', acts: 6, sec: 420 },
      { tier: 'T4_15M_DOCUMENTARY', acts: 6, sec: 720 },
    ];
    for (const tc of tierChecks) {
      sampleCard.recommendedTier = tc.tier;
      sampleCard.id = `brief_tier_check_${tc.tier.toLowerCase()}`;
      const scenes = buildDeterministicScenes(sampleCard);
      assert.equal(scenes.length, tc.acts);
      const sumSec = scenes.reduce((a, s) => a + s.durationSec, 0);
      assert.equal(sumSec, tc.sec);
      assert.equal(TIER_TIMING_SPECS[tc.tier].expectedActs, tc.acts);
      if (tc.tier === 'T4_15M_DOCUMENTARY') {
        assert.ok(
          scenes[0].phaseLabel.includes('零序幕') && scenes[0].durationSec === 25,
          'T4 必须采用 25s 零序幕直入结构'
        );
      }
      for (const sc of scenes) {
        assert.ok(sc.motionGraphicsSpec.recommendedArchetypes.length >= 2);
        assert.ok(
          sc.motionGraphicsSpec.recommendedArchetypes.every((name) => name.endsWith('Shot'))
        );
      }
    }
    console.log('  [PASS 10/27] 2.0 叙事架构 T1(4拍)/T2(5幕)/T3(6幕)/T4(零序幕+4章+终章) 与 *Shot 母版校验');

    // 11. data/sources.json 39 源零 PENDING_UID 且全部主机通过防 SSRF 域名白名单核验
    const sourcesJson = JSON.parse(
      await readFile(resolveProjectPath('data', 'sources.json'), 'utf-8')
    ) as {
      feeds: Array<{
        id: string;
        host: string;
        path: string;
        enabled: boolean;
      }>;
    };
    assert.equal(sourcesJson.feeds.length, 39);
    assert.equal(sourcesJson.feeds.filter((f) => f.enabled).length, 39);
    assert.equal(
      sourcesJson.feeds.filter((f) => f.host.includes('127.0.0.1:1200')).length,
      0,
      '全部 39 个默认信源必须零 Docker/RSSHub 本地端口硬依赖'
    );
    for (const f of sourcesJson.feeds) {
      assert.ok(isValidFeedHost(f.host), `信源 host 未通过安全校验: ${f.id} -> ${f.host}`);
      assert.ok(f.path.startsWith('/'), `信源 path 异常: ${f.id}`);
      assert.ok(!f.path.includes('PENDING_UID'), `残留未补齐 PENDING_UID: ${f.id}`);
      assert.ok(!f.path.includes('>'), `信源路径含未编码尖括号: ${f.id}`);
    }
    console.log('  [PASS 11/26] data/sources.json 全部 39 源 100% 免 Docker 直连且符合域名白名单规范');

    await saveBriefs(cards, { preserveDecisions: false });

    // 12. 本地服务跨站 CSRF / 非法 Content-Type / 内网 IP SSRF 注入拦截测试
    const csrfSecFetch = await dispatchServerRequest({
      method: 'POST',
      path: '/api/triage',
      headers: {
        'content-type': 'application/json',
        'sec-fetch-site': 'cross-site',
      },
      body: { briefId: 'brief_grid_transformer_01', action: 'rejected' },
    });
    assert.equal(csrfSecFetch.status, 403);

    const csrfOrigin = await dispatchServerRequest({
      method: 'POST',
      path: '/api/triage',
      headers: {
        'content-type': 'application/json',
        origin: ['https', '://', 'evil.attacker.example'].join(''),
      },
      body: { briefId: 'brief_grid_transformer_01', action: 'rejected' },
    });
    assert.equal(csrfOrigin.status, 403);

    const formPost = await dispatchServerRequest({
      method: 'POST',
      path: '/api/firewall/add',
      headers: { 'content-type': 'text/plain' },
      rawBody: Buffer.from('{"rule":"test"}'),
    });
    assert.equal(formPost.status, 415);

    const ssrfAttempt = await dispatchServerRequest({
      method: 'POST',
      path: '/api/sources/update',
      body: { feedId: 'ob-yt-veritasium', host: '10.20.30.40:8080' },
    });
    assert.equal(ssrfAttempt.status, 400);
    console.log('  [PASS 12/24] 跨站 CSRF (403)、表单 Content-Type (415) 与内网 SSRF (400) 全拦截');

    // 13. 未立项预览零磁盘污染 + 在线改档 (T3 -> T4 六幕) + 立项落盘 + 撤销后自动清理磁盘文件
    const gridPackFile = resolveProjectPath(
      'output',
      'approved',
      'brief_grid_transformer_01-production-pack.json'
    );
    const previewPending = await dispatchServerRequest({
      method: 'GET',
      path: '/api/downstream?briefId=brief_grid_transformer_01',
    });
    assert.equal(previewPending.status, 200);
    assert.equal(await fileExists(gridPackFile), false);

    const tierSwitchRes = await dispatchServerRequest({
      method: 'POST',
      path: '/api/briefs/tier',
      body: { briefId: 'brief_grid_transformer_01', tier: 'T4_15M_DOCUMENTARY' },
    });
    assert.equal(tierSwitchRes.status, 200);

    const approveT4Res = await dispatchServerRequest({
      method: 'POST',
      path: '/api/triage',
      body: { briefId: 'brief_grid_transformer_01', action: 'approved' },
    });
    assert.equal(approveT4Res.status, 200);
    assert.equal(await fileExists(gridPackFile), true);
    const savedPack = JSON.parse(
      await readFile(gridPackFile, 'utf-8')
    ) as DownstreamProductionPack;
    assert.equal(savedPack.targetTier, 'T4_15M_DOCUMENTARY');
    assert.equal(savedPack.shortTier, 'T4');
    assert.equal(savedPack.scenes.length, 6);

    const undoApproveRes = await dispatchServerRequest({
      method: 'POST',
      path: '/api/triage',
      body: { briefId: 'brief_grid_transformer_01', action: 'undo' },
    });
    assert.equal(undoApproveRes.status, 200);
    assert.equal(await fileExists(gridPackFile), false);
    console.log('  [PASS 13/24] 待审无盘预览、T3->T4 改档 6 幕落盘与撤销后过期文件自动清理');

    // 14. 毙稿防误伤 + 撤销回滚同步清除负样本记录
    const rejectRes = await dispatchServerRequest({
      method: 'POST',
      path: '/api/triage',
      body: {
        briefId: 'brief_mall_wok_economics_02',
        action: 'rejected',
        rejectCategory: 'common_sense_fluff',
        rejectReason: '测试毙稿并验证不盲截标题主语进词法黑名单',
      },
    });
    assert.equal(rejectRes.status, 200);
    const fwAfterReject = rejectRes.json?.firewall as {
      rejectedHistory: Array<{ briefId: string; blockedKeywords: string[] }>;
    };
    const rejEntry = fwAfterReject.rejectedHistory.find(
      (r) => r.briefId === 'brief_mall_wok_economics_02'
    );
    assert.ok(rejEntry);
    assert.deepEqual(rejEntry.blockedKeywords, []);

    const undoRejectRes = await dispatchServerRequest({
      method: 'POST',
      path: '/api/triage',
      body: { briefId: 'brief_mall_wok_economics_02', action: 'undo' },
    });
    assert.equal(undoRejectRes.status, 200);
    const fwAfterUndo = undoRejectRes.json?.firewall as {
      rejectedHistory: Array<{ briefId: string }>;
    };
    assert.equal(
      fwAfterUndo.rejectedHistory.some((r) => r.briefId === 'brief_mall_wok_economics_02'),
      false
    );
    console.log('  [PASS 14/24] 毙稿零误伤词法黑名单 + [undo] 撤销回滚与负样本同步清理');

    // 15. 无引号自然语言红线（“禁止预制菜”）即时淘汰与删除后即时恢复
    const addNaturalRuleRes = await dispatchServerRequest({
      method: 'POST',
      path: '/api/firewall/add',
      body: { rule: '禁止预制菜' },
    });
    assert.equal(addNaturalRuleRes.status, 200);
    const briefsAfterRuleAdd = (addNaturalRuleRes.json?.briefs || []) as TopicBriefCard[];
    assert.equal(
      briefsAfterRuleAdd.find((b) => b.id === 'brief_mall_wok_economics_02')?.status,
      'auto_vetoed'
    );

    const fwWithNatural = addNaturalRuleRes.json?.firewall as {
      standingNegativeRules: string[];
    };
    const natIdx = fwWithNatural.standingNegativeRules.indexOf('禁止预制菜');
    assert.ok(natIdx >= 0);

    const remNaturalRuleRes = await dispatchServerRequest({
      method: 'POST',
      path: '/api/firewall/remove',
      body: { standingRuleIndex: natIdx },
    });
    assert.equal(remNaturalRuleRes.status, 200);
    const briefsAfterRuleRem = (remNaturalRuleRes.json?.briefs || []) as TopicBriefCard[];
    assert.equal(
      briefsAfterRuleRem.find((b) => b.id === 'brief_mall_wok_economics_02')?.status,
      'pending'
    );
    console.log('  [PASS 15/24] 无引号自然语言红线（“禁止预制菜”）即时拦截与删除后即时恢复');

    // 16. 手动投喂带真实 https URL 线索与信源基准中位数更新
    const injectRes = await dispatchServerRequest({
      method: 'POST',
      path: '/api/signals/inject',
      body: {
        tier: 'high_potential',
        title: '集装箱港口自动化龙门吊改造成本拆解：单码头岸桥电气化投资回收期长达 11.5 年',
        summary:
          '港口运营商年报披露：虽然无人驾驶跨运车节省 35% 人工，但毫米波调度停机维护费与峰值岸电扩容摊销吃掉 22% 毛利，吞吐量低于 400 万标箱必亏。',
        url: 'https://arxiv.org/abs/2612.08812',
      },
    });
    assert.equal(injectRes.status, 200);
    assert.ok(((injectRes.json?.briefs as unknown[]) || []).length >= 6);

    const srcUpdateRes = await dispatchServerRequest({
      method: 'POST',
      path: '/api/sources/update',
      body: {
        feedId: 'ob-yt-veritasium',
        enabled: false,
        baselineMedianMetric: 5200000,
      },
    });
    assert.equal(srcUpdateRes.status, 200);
    const updatedFeed = srcUpdateRes.json?.updated as {
      enabled: boolean;
      baselineMedianMetric: number;
    };
    assert.equal(updatedFeed.enabled, false);
    assert.equal(updatedFeed.baselineMedianMetric, 5200000);
    console.log('  [PASS 16/24] 手动线索投喂重算与信源启停/基准中位数热更新接口');

    // 17. 三路并发审稿互斥锁零丢写压测 + 1MB 请求体 413 防爆拦截
    await Promise.all([
      dispatchServerRequest({
        method: 'POST',
        path: '/api/triage',
        body: { briefId: 'brief_grid_transformer_01', action: 'approved' },
      }),
      dispatchServerRequest({
        method: 'POST',
        path: '/api/triage',
        body: { briefId: 'brief_mall_wok_economics_02', action: 'stashed' },
      }),
      dispatchServerRequest({
        method: 'POST',
        path: '/api/triage',
        body: {
          briefId: 'brief_ulcc_negative_fare_03',
          action: 'rejected',
          rejectCategory: 'overwashed_cliche',
          rejectReason: '并发压测毙稿写入',
        },
      }),
    ]);

    const afterConcurrent = await loadBriefs();
    assert.equal(
      afterConcurrent.find((b) => b.id === 'brief_grid_transformer_01')?.status,
      'approved'
    );
    assert.equal(
      afterConcurrent.find((b) => b.id === 'brief_mall_wok_economics_02')?.status,
      'stashed'
    );
    assert.equal(
      afterConcurrent.find((b) => b.id === 'brief_ulcc_negative_fare_03')?.status,
      'rejected'
    );

    const oversizedBuf = Buffer.alloc(1024 * 1024 + 128, 'x');
    const tooLargeRes = await dispatchServerRequest({
      method: 'POST',
      path: '/api/firewall/add',
      rawBody: oversizedBuf,
    });
    assert.equal(tooLargeRes.status, 413);
    console.log('  [PASS 17/24] 三路并发审稿互斥锁零丢写压测 + 超 1MB 请求体 413 保护');

    // 18. 负样本归纳压缩接口验证
    const compactRes = await dispatchServerRequest({
      method: 'POST',
      path: '/api/firewall/compact',
      body: {},
    });
    assert.equal(compactRes.status, 200);
    assert.ok(Number(compactRes.json?.compactedCount) >= 1);
    console.log('  [PASS 18/24] 历史负样本一键归纳压缩为泛化母题级常驻防线');

    // 19. public/index.html 内联脚本语法与交互函数检查
    const htmlContent = await readFile(
      resolveProjectPath('public', 'index.html'),
      'utf-8'
    );
    const scriptMatch = htmlContent.match(/<script>([\s\S]*?)<\/script>/i);
    assert.ok(scriptMatch?.[1], '未找到前端内联 script');
    for (const fnName of [
      'removeStandingRule',
      'submitCustomSignal',
      'toggleFeedEnabled',
      'saveFeedMedian',
      'changeCardTier',
    ]) {
      assert.ok(
        scriptMatch[1].includes(fnName),
        `前端缺少关键交互函数: ${fnName}`
      );
    }
    const syntaxCheckBody = scriptMatch[1].replace(/fetchState\(\);\s*$/, '');
    assert.doesNotThrow(() => new Function(syntaxCheckBody));
    console.log('  [PASS 19/24] public/index.html 全部管理交互语法编译通过');

    // 20. [event-media-v3 集成门禁 1] Scene IR 全四档口播初稿通过 investigation-rules 口播黑名单与开场黑名单机审
    for (const tc of tierChecks) {
      for (const baseCard of cards.filter((c) => c.status === 'pending')) {
        const scenes = buildDeterministicScenes(baseCard, tc.tier);
        const openingRes = checkOpeningBlacklist(scenes[0].spokenCopyDraft);
        assert.equal(
          openingRes.ok,
          true,
          `开场命中黑名单: ${JSON.stringify(openingRes.hits)}`
        );
        const joinedCopy = scenes.map((s) => s.spokenCopyDraft).join('\n');
        const styleRes = checkSpokenScriptStyle(joinedCopy, { track: 'tts' });
        assert.equal(
          styleRes.ok,
          true,
          `口播初稿命中黑话/括号禁令 (${tc.tier}): ${JSON.stringify(styleRes.hits)}`
        );
        assert.equal(
          /第[一二三四1-4][，、：:\s][^。！？!?\n]{1,30}第[二三四2-4]/.test(joinedCopy),
          false,
          `口播初稿命中 LS13 第一第二盘点口诀 (${tc.tier})`
        );
      }
    }
    console.log('  [PASS 20/24] Scene IR 全四档口播初稿 100% 通过本仓 script-lint 开场与黑话门禁');

    // 21. [event-media-v3 集成门禁 2] RPC /triage 立项原子创建 项目输出/<编号>/ + 档位联动更新无重复建目录
    await dispatch({
      route: '/triage',
      root: tmpWbRoot,
      body: { briefId: 'brief_mall_wok_economics_02', action: 'undo' },
    });
    const promoteRpc = (await dispatch({
      route: '/triage',
      root: tmpWbRoot,
      body: {
        briefId: 'brief_mall_wok_economics_02',
        action: 'approved',
        overrideTier: 'T2_3M_MECHANISM',
        launchSession: false,
      },
    })) as {
      promotedEpisode?: {
        topic: { id: string; dir: string };
        shortTier: string;
        lockedHttpCount: number;
      };
    };
    assert.ok(promoteRpc.promotedEpisode?.topic.id.includes('EV-'));
    const promotedDir = promoteRpc.promotedEpisode!.topic.dir;
    const promotedId = promoteRpc.promotedEpisode!.topic.id;
    assert.equal(promoteRpc.promotedEpisode!.shortTier, 'T2');
    assert.equal(
      promoteRpc.promotedEpisode!.lockedHttpCount,
      0,
      '离线 urn: 种子严禁污染 locked-evidence.json'
    );

    const metaJson = JSON.parse(
      await readFile(path.join(promotedDir, '选题.json'), 'utf-8')
    ) as {
      durationTier: string;
      conflictLensTier: string;
      narrativeType: string;
      trackId: string;
    };
    assert.equal(metaJson.durationTier, 'T2');
    assert.equal(metaJson.conflictLensTier, 'T2_3M_MECHANISM');
    assert.equal(metaJson.narrativeType, 'ledger');
    assert.equal(metaJson.trackId, 'wealth-biz');

    // 切换已立项卡片为 T3，必须原地更新同一选题目录并生成 2.0 架构 6 幕深水区调查链
    const tierRpc = (await dispatch({
      route: '/briefs/tier',
      root: tmpWbRoot,
      body: { briefId: 'brief_mall_wok_economics_02', tier: 'T3' },
    })) as {
      promotedEpisode?: { topic: { id: string } };
      topics: Array<{ id: string; durationTier: string }>;
    };
    assert.equal(tierRpc.promotedEpisode?.topic.id, promotedId);
    assert.equal(tierRpc.topics.length, 1);
    assert.equal(tierRpc.topics[0].durationTier, 'T3');
    const sceneIrT3 = JSON.parse(
      await readFile(path.join(promotedDir, '文案', 'scene-ir.json'), 'utf-8')
    ) as DownstreamProductionPack;
    assert.equal(sceneIrT3.scenes.length, 6);
    console.log('  [PASS 21/27] RPC 立项创建标准 项目输出/<编号>/、写入 narrativeType/trackId 与 T3 六幕原地同步');

    // 22. [event-media-v3 集成门禁 3] 真实 https 信源卡片立项自动锁入 locked-evidence.json
    const currentBriefs = await loadBriefs();
    currentBriefs.push(liveEvaluated);
    await saveBriefs(currentBriefs, { preserveDecisions: true });

    const chipPromote = (await dispatch({
      route: '/triage',
      root: tmpWbRoot,
      body: {
        briefId: liveEvaluated.id,
        action: 'approved',
        launchSession: false,
      },
    })) as {
      promotedEpisode?: {
        topic: { id: string; dir: string };
        lockedHttpCount: number;
      };
    };
    assert.ok((chipPromote.promotedEpisode?.lockedHttpCount || 0) >= 2);
    const chipLocked = JSON.parse(
      await readFile(
        path.join(chipPromote.promotedEpisode!.topic.dir, '文案', 'locked-evidence.json'),
        'utf-8'
      )
    ) as { lockedCount: number; facts: Array<{ url: string; locked: boolean }> };
    assert.ok(chipLocked.lockedCount >= 2);
    assert.ok(chipLocked.facts.every((f) => f.locked && f.url.startsWith('https://')));
    console.log('  [PASS 22/24] 真实 https 信源立项自动固化 locked-evidence.json');

    // 23. [event-media-v3 集成门禁 4] 安全撤销保护：未开工空目录自动回收，已产生 script.json 的目录严禁误删
    const undoEmpty = (await dispatch({
      route: '/triage',
      root: tmpWbRoot,
      body: { briefId: 'brief_mall_wok_economics_02', action: 'undo' },
    })) as { episodeCleanup?: { cleaned: boolean } };
    assert.equal(undoEmpty.episodeCleanup?.cleaned, true);
    assert.equal(await fileExists(promotedDir), false, '未开工的空立项目录应在撤销时干净回收');

    const chipDir = chipPromote.promotedEpisode!.topic.dir;
    await writeFile(
      path.join(chipDir, '文案', 'script.json'),
      JSON.stringify({ schema_version: 2, segments: [] }),
      'utf-8'
    );
    const undoInProgress = (await dispatch({
      route: '/triage',
      root: tmpWbRoot,
      body: { briefId: liveEvaluated.id, action: 'undo' },
    })) as { episodeCleanup?: { cleaned: boolean; note: string } };
    assert.equal(undoInProgress.episodeCleanup?.cleaned, false);
    assert.equal(await fileExists(chipDir), true, '已有 script.json 的在制选题目录绝不允许误删');
    console.log('  [PASS 23/26] 安全撤销守卫（空壳可回收，已开工含 script.json 选题 100% 防误删）');

    // 25. [免 Docker 原生直采门禁] 知乎 19 位长整型问题 ID 防浮点截断、B站精确 mid 防搬运号污染、GitHub Trending 解析
    const ghParsed = parseGithubTrendingHtml(`
      <article class="Box-row">
        <h2><a href="/anthropics/claude-code">anthropics / claude-code</a></h2>
        <p>Agentic terminal coding tool</p>
        <span itemprop="programmingLanguage">TypeScript</span>
        <a href="/anthropics/claude-code/stargazers">18,420</a>
        <span>2,310 stars this week</span>
      </article>
    `);
    assert.equal(ghParsed.length, 1);
    assert.equal(ghParsed[0].link, 'https://github.com/anthropics/claude-code');
    assert.equal(ghParsed[0].views, 2310);

    const origFetch25 = globalThis.fetch;
    try {
      resetNativeAdapterCaches();
      globalThis.fetch = async (input) => {
        const u = String(input);
        if (u.includes('api.zhihu.com')) {
          return new Response(
            JSON.stringify({
              data: [
                {
                  card_id: 'Q_2114981466127995868',
                  detail_text: '1239 万热度',
                  target: {
                    id: 2114981466127996000,
                    title: '测试知乎超 MAX_SAFE_INTEGER 19 位问题 ID 防浮点截断',
                    url: 'https://api.zhihu.com/questions/2114981466127995868',
                    answer_count: 112,
                    follower_count: 384,
                  },
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (u.includes('www.bilibili.com')) {
          return new Response('ok', { status: 200 });
        }
        if (u.includes('search_type=bili_user')) {
          return new Response(
            JSON.stringify({
              code: 0,
              data: {
                result: [
                  {
                    mid: 520819684,
                    uname: '小Lin说',
                    res: [
                      {
                        bvid: 'BV1official01',
                        title: '官方最新一期视频',
                        play: '3100000',
                        dm: 8000,
                        pubdate: 1796374800,
                      },
                    ],
                  },
                ],
              },
            }),
            { status: 200 }
          );
        }
        if (u.includes('search_type=video')) {
          return new Response(
            JSON.stringify({
              code: 0,
              data: {
                result: [
                  {
                    mid: 999999999,
                    bvid: 'BV1fakefan99',
                    title: '野生搬运号剪辑切片绝不可混入官方基准池',
                    play: 99000000,
                    review: 10,
                  },
                  {
                    mid: 520819684,
                    bvid: 'BV1official02',
                    title: '官方 4 倍爆款视频',
                    play: 10200000,
                    review: 9500,
                  },
                ],
              },
            }),
            { status: 200 }
          );
        }
        return new Response('{}', { status: 200 });
      };

      const zhEntries = await fetchNativeDirectEntries({
        id: 'ps-zhihu-hot',
        name: '知乎热榜',
        tier: 'public_sentiment',
        type: 'zhihu_hot_api',
        host: 'api.zhihu.com',
        path: '/topstory/hot-lists/total?limit=5',
        enabled: true,
        tags: [],
      });
      assert.equal(
        zhEntries[0].link,
        'https://www.zhihu.com/question/2114981466127995868',
        '必须保留精确 19 位字符串 ID，严禁被 JS Number 舍入为 6000'
      );
      assert.equal(zhEntries[0].views, 12390000);

      const biliUpEntries = await fetchNativeDirectEntries({
        id: 'ob-bili-xiaolin',
        name: '小Lin说',
        tier: 'outlier_benchmark',
        type: 'bilibili_up_api',
        host: 'api.bilibili.com',
        path: '/x/web-interface/search/type?mid=520819684&kw=%E5%B0%8FLin%E8%AF%B4',
        enabled: true,
        tags: [],
      });
      assert.equal(biliUpEntries.length, 2, '非目标 mid 的野生搬运号切片必须 100% 剔除');
      assert.ok(biliUpEntries.every((e) => !e.link.includes('BV1fakefan99')));
    } finally {
      globalThis.fetch = origFetch25;
      resetNativeAdapterCaches();
    }
    console.log('  [PASS 24/26] 免 Docker 原生直采（知乎 19 位 ID 防截断、B站 mid 防搬运污染、GitHub 解析）');

    // 26. [6 盏实时健康指示灯防“假绿灯”门禁] 模型 400 报错必须亮红灯、失效桥接端口必须报断连
    const staleBridgePath = path.join(tmpRoot, 'stale-bridge.json');
    await writeFile(
      staleBridgePath,
      JSON.stringify({
        lsAddress: '127.0.0.1:1',
        csrfToken: 'dummy-token',
        projectId: 'proj-1',
        updatedAt: '2026-12-13T00:00:00Z',
      }),
      'utf-8'
    );
    const staleBridgeProbe = await probeBridgeHealth({
      bridgeFile: staleBridgePath,
      env: {},
      fetchImpl: async () => {
        throw new Error('connect ECONNREFUSED 127.0.0.1:1');
      },
    });
    assert.equal(
      staleBridgeProbe.connected,
      false,
      '桌面端重启后失效端口严禁只看静态文件显示假绿灯'
    );

    const origFetch26 = globalThis.fetch;
    try {
      process.env.LLM_API_KEY = 'sk-test-deprecated-model';
      process.env.LLM_MODEL = 'deprecated-model-v0';
      clearLlmProbeCache();
      clearHealthProbeCache();

      let mockLlmOk = false;
      globalThis.fetch = async (input) => {
        const u = String(input);
        if (u.includes('/chat/completions')) {
          if (!mockLlmOk) {
            return new Response(
              JSON.stringify({ error: { message: 'Model deprecated-model-v0 not supported' } }),
              { status: 400 }
            );
          }
          return new Response(
            JSON.stringify({ choices: [{ message: { content: 'pong' } }] }),
            { status: 200 }
          );
        }
        return new Response('ok', { status: 200 });
      };

      const badHealthRes = (await dispatch({
        route: '/health',
        root: tmpWbRoot,
        query: { force: '1' },
      })) as { ok: boolean; health: SystemHealthReport };
      assert.equal(badHealthRes.ok, true);
      assert.equal(badHealthRes.health.modules.length, 6);
      const badLlmMod = badHealthRes.health.modules.find((m) => m.id === 'llm_engine');
      assert.equal(
        badLlmMod?.level,
        'red',
        'API Key 虽非空但模型返回 HTTP 400 时，LLM 指示灯必须亮红灯告警'
      );

      mockLlmOk = true;
      process.env.LLM_MODEL = 'deepseek-flash';
      clearLlmProbeCache();
      const goodHealthRes = (await dispatch({
        route: '/health',
        root: tmpWbRoot,
        query: { force: '1' },
      })) as { ok: boolean; health: SystemHealthReport };
      const goodLlmMod = goodHealthRes.health.modules.find((m) => m.id === 'llm_engine');
      assert.equal(goodLlmMod?.level, 'green');
    } finally {
      delete process.env.LLM_API_KEY;
      delete process.env.LLM_MODEL;
      clearLlmProbeCache();
      clearHealthProbeCache();
      globalThis.fetch = origFetch26;
    }
    console.log('  [PASS 25/27] 6 盏实时健康指示灯矩阵（杜绝废弃模型 HTTP 400 与失效端口“假绿灯”）');

    // 27. [taste-engine 三端品味闭环门禁] golden-exemplars 开场与多平台终稿标题真注入 + user-script-lint 个人禁词库就位
    const tmpProfileDir = path.join(tmpRoot, 'creator-profile');
    await mkdir(tmpProfileDir, { recursive: true });
    await writeFile(
      path.join(tmpProfileDir, 'golden-exemplars.json'),
      JSON.stringify({
        schemaVersion: 1,
        hooksByNarrative: {
          identity: [
            {
              topicId: '016EV-2026-12-12-01',
              hook: '随车配发的机动车出厂合格证正式升格为强制国标。',
            },
          ],
        },
        titlesByPlatform: {
          bilibili: [{ topicId: '016EV', title: '【身份核验】合格证升强制国标拆解' }],
          douyin: [{ topicId: '016EV', title: '强制国标要求把智驾等级写进汽车合格证' }],
        },
      }),
      'utf-8'
    );
    const prevProfileEnv = process.env.EVENT_MEDIA_PROFILE_DIR;
    process.env.EVENT_MEDIA_PROFILE_DIR = tmpProfileDir;
    try {
      const promptIdentity = buildConflictLensProductionPrompt({
        topicId: '099EV-2026-12-14-01',
        title: '汽车强制国标与合格证身份核验',
        topicDir: '/tmp/099EV',
        conflictLensTier: 'T3_8M_DEEP_DIVE',
        briefPath: '/tmp/099EV/文案/topic-brief.json',
        sceneIrPath: '/tmp/099EV/文案/scene-ir.json',
        narrativeType: 'identity',
        trackId: 'hard-sci',
      });
      assert.ok(
        promptIdentity.includes('机动车出厂合格证正式升格为强制国标'),
        '同叙事模型高留存开场钩子必须真实注入新会话 Prompt'
      );
      assert.ok(
        promptIdentity.includes('【身份核验】合格证升强制国标拆解') &&
          promptIdentity.includes('强制国标要求把智驾等级写进汽车合格证'),
        'bilibili 与 douyin 终稿标题范例必须真实注入新会话 Prompt'
      );

      // 跨模型冷启动回退验证（当前模型 ledger 无历史开场时，自动回退已有 identity 语感范例）
      const promptLedgerFallback = buildConflictLensProductionPrompt({
        topicId: '100EV-2026-12-14-02',
        title: '连锁餐饮门店坪效账本拆解',
        topicDir: '/tmp/100EV',
        conflictLensTier: 'T2_3M_MECHANISM',
        briefPath: '/tmp/100EV/文案/topic-brief.json',
        sceneIrPath: '/tmp/100EV/文案/scene-ir.json',
        narrativeType: 'ledger',
        trackId: 'wealth-biz',
      });
      assert.ok(
        promptLedgerFallback.includes('跨模型语感参考'),
        '新模型冷启动时应优雅回退已有真实开场范例，杜绝空转'
      );
      assert.ok(promptLedgerFallback.includes('T2 先果后因五幕拆解'));
    } finally {
      if (prevProfileEnv === undefined) delete process.env.EVENT_MEDIA_PROFILE_DIR;
      else process.env.EVENT_MEDIA_PROFILE_DIR = prevProfileEnv;
    }
    const realUserLintPath = path.resolve(
      PROJECT_ROOT,
      '..',
      '..',
      '.creator-profile',
      'user-script-lint.json'
    );
    assert.equal(
      await fileExists(realUserLintPath),
      true,
      '.creator-profile/user-script-lint.json 必须真实落盘存在'
    );
    console.log('  [PASS 26/28] taste-engine 黄金开场/双平台标题真注入与 user-script-lint.json 落盘校验');

    // 27. 上下游交接保真契约唯一事实源校验（母版映射同源、空 visualMotifs 合成/否决、primary_doc vs hook_lead 信源分流、Prompt 意义注入）
    for (const key of ['data_contrast', 'system_breakdown', 'timeline_cascade', 'spatial_scale'] as const) {
      assert.deepEqual(
        ARCHETYPE_DESIGN_TOKENS[key].recommendedArchetypes,
        VISUAL_MOTIF_FAMILIES[key].primaryRecommended,
        `ARCHETYPE_DESIGN_TOKENS.${key} 必须 1:1 派生自唯一事实源 VISUAL_MOTIF_FAMILIES`
      );
    }
    assert.equal(classifyEvidenceSourceRole('https://arxiv.org/abs/2612.09981').evidenceRole, 'primary_doc');
    assert.equal(classifyEvidenceSourceRole('https://www.zhihu.com/question/261209981').evidenceRole, 'hook_lead');

    const chipBriefOnDisk = JSON.parse(
      await readFile(path.join(chipDir, '文案', 'topic-brief.json'), 'utf-8')
    ) as {
      fidelityContractPurpose?: string;
      primaryFactAnchors?: Array<{ sourceUrl: string }>;
      hookLeads?: Array<{ sourceUrl: string }>;
    };
    assert.equal(chipBriefOnDisk.fidelityContractPurpose, UPSTREAM_FIDELITY_CONTRACT.purpose);
    assert.ok((chipBriefOnDisk.primaryFactAnchors?.length || 0) >= 1);
    assert.ok(
      chipBriefOnDisk.hookLeads?.some((h) => h.sourceUrl.includes('zhihu.com')),
      '知乎问答链接立项时必须标记进 hookLeads 以便阶段 0 溯源一手原件'
    );

    const cardMissingMotif: TopicBriefCard = structuredClone(cards.find((c) => c.status === 'pending')!);
    cardMissingMotif.visualMotifs = [];
    const allowedSet = new Set(cardMissingMotif.factAnchors.map((a) => a.sourceUrl));
    const synthesizedCard = enforceHardGates(cardMissingMotif, allowedSet);
    assert.equal(synthesizedCard.status, 'pending');
    assert.equal(synthesizedCard.visualMotifs.length, 1);
    assert.ok(synthesizedCard.visualMotifs[0].climaxSceneDescription.length > 10);

    const fidelityPrompt = buildConflictLensProductionPrompt({
      topicId: '101EV-2026-12-14-03',
      title: 'EUV 光刻薄膜热衰减良率账本',
      topicDir: '/tmp/101EV',
      conflictLensTier: 'T2_3M_MECHANISM',
      briefPath: '/tmp/101EV/文案/topic-brief.json',
      sceneIrPath: '/tmp/101EV/文案/scene-ir.json',
      narrativeType: 'ledger',
      trackId: 'hard-sci',
    });
    assert.ok(
      fidelityPrompt.includes(UPSTREAM_FIDELITY_CONTRACT.purpose),
      '专属会话 Prompt 必须显式传达上下游保真契约的设计意义'
    );
    console.log('  [PASS 27/28] 上下游保真唯一事实源（母版同源、空视觉母题自愈、一手/切口分流、契约意义注入）校验通过');
  } finally {
    if (prevLlmKey !== undefined) process.env.LLM_API_KEY = prevLlmKey;
    delete process.env.CONFLICTLENS_DATA_DIR;
    delete process.env.CONFLICTLENS_OUTPUT_DIR;
    delete process.env.CONFLICTLENS_DISABLE_TASTE_HARVEST;
    await rm(tmpRoot, { recursive: true, force: true });
  }

  // 28. 真实工作区零污染哈希校验
  const afterHashes = {
    sources: await sha256IfExists(path.join(realDataDir, 'sources.json')),
    firewall: await sha256IfExists(path.join(realDataDir, 'rejected_patterns.json')),
    briefs: await sha256IfExists(path.join(realDataDir, 'briefs.json')),
  };
  assert.deepEqual(
    afterHashes,
    beforeHashes,
    '自测运行严禁篡改用户真实 data/ 目录中的任何字节！'
  );
  console.log('  [PASS 28/28] 真实生产目录 SHA-256 零篡改校验通过（沙箱自测 0 脏数据残留）');

  console.log('\n全部 28 项怀疑式红队与 event-media-v3 集成自检 100% 通过！');
}

runAllChecks().catch((err) => {
  console.error('自检失败:', err);
  process.exit(1);
});
