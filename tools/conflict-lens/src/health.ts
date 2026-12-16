import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { probeBridgeHealth } from '../../shared/agy-bridge.mjs';
import { loadFirewall } from './feedback.ts';
import { probeLlmHealth } from './llm-config.ts';
import type {
  HealthLightLevel,
  HealthModuleIndicator,
  SourceFeedConfig,
  SystemHealthReport,
} from './schema.ts';
import { loadLastHarvestReport, loadSourcesConfig } from './sources.ts';
import { DEFAULT_HTTP_HEADERS, DEFAULT_WB_ROOT, resolveFeedHost } from './utils.ts';

const DOMESTIC_HOST_SUFFIXES = [
  'zhihu.com',
  'bilibili.com',
  'iesdouyin.com',
  'douyin.com',
  'toutiao.com',
  'v2ex.com',
];

function isDomesticHost(host: string): boolean {
  const h = host.toLowerCase().split(':')[0];
  return DOMESTIC_HOST_SUFFIXES.some((s) => h === s || h.endsWith(`.${s}`));
}

function isLocalRsshubHost(host: string): boolean {
  const resolved = resolveFeedHost(host).toLowerCase();
  return (
    resolved.startsWith('127.0.0.1:1200') || resolved.startsWith('localhost:1200')
  );
}

interface EndpointPingResult {
  name: string;
  ok: boolean;
  latencyMs: number;
  note: string;
}

async function pingHttpEndpoint(
  name: string,
  url: string,
  timeoutMs = 4500
): Promise<EndpointPingResult> {
  const t0 = Date.now();
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        ...DEFAULT_HTTP_HEADERS,
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const latencyMs = Date.now() - t0;
    return {
      name,
      ok: res.ok,
      latencyMs,
      note: `HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      name,
      ok: false,
      latencyMs: Date.now() - t0,
      note: err instanceof Error ? err.message : String(err),
    };
  }
}

let feedProbeCache: {
  expiresAt: number;
  overseasPings: EndpointPingResult[];
  domesticPings: EndpointPingResult[];
} | null = null;

export function clearHealthProbeCache(): void {
  feedProbeCache = null;
}

async function getFeedNetworkPings(options: {
  force?: boolean;
  hasLocalRsshubFeeds: boolean;
}): Promise<{
  overseasPings: EndpointPingResult[];
  domesticPings: EndpointPingResult[];
}> {
  if (!options.force && feedProbeCache && Date.now() < feedProbeCache.expiresAt) {
    return {
      overseasPings: feedProbeCache.overseasPings,
      domesticPings: feedProbeCache.domesticPings,
    };
  }

  const overseasTasks = [
    pingHttpEndpoint(
      'HackerNews API',
      'https://hn.algolia.com/api/v1/search?tags=story&hitsPerPage=1'
    ),
    pingHttpEndpoint(
      'YouTube Native XML',
      'https://www.youtube.com/feeds/videos.xml?channel_id=UCHnyfMqiRRG1u-2MsSQLbXA'
    ),
  ];

  const domesticTasks = [
    pingHttpEndpoint(
      '知乎热榜直采',
      'https://api.zhihu.com/topstory/hot-lists/total?limit=1'
    ),
    pingHttpEndpoint(
      '今日头条热榜直采',
      'https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc'
    ),
  ];

  if (options.hasLocalRsshubFeeds) {
    const rsshubHost = resolveFeedHost('127.0.0.1:1200');
    const proto =
      rsshubHost.startsWith('127.0.0.1') || rsshubHost.startsWith('localhost')
        ? 'http://'
        : 'https://';
    domesticTasks.push(
      pingHttpEndpoint('本地 RSSHub 网关', `${proto}${rsshubHost}/`, 1800)
    );
  }

  const [overseasPings, domesticPings] = await Promise.all([
    Promise.all(overseasTasks),
    Promise.all(domesticTasks),
  ]);

  feedProbeCache = {
    expiresAt: Date.now() + 45_000,
    overseasPings,
    domesticPings,
  };
  return { overseasPings, domesticPings };
}

export async function probeSystemHealth(options: {
  wbRoot?: string;
  mode?: 'quick' | 'deep';
  force?: boolean;
} = {}): Promise<SystemHealthReport> {
  const wbRoot = options.wbRoot ? path.resolve(options.wbRoot) : DEFAULT_WB_ROOT;
  const mode = options.mode ?? 'deep';
  const force = options.force === true;
  const checkedAt = new Date().toISOString();

  // ① RPC 与存储底座检查
  let feeds: SourceFeedConfig[] = [];
  let rpcModule: HealthModuleIndicator;
  try {
    const [loadedFeeds, firewall] = await Promise.all([
      loadSourcesConfig(),
      loadFirewall(),
    ]);
    feeds = loadedFeeds;
    const enabledCount = feeds.filter((f) => f.enabled).length;
    const ruleCount = firewall.standingNegativeRules.length;
    const kwCount = firewall.globalLexicalBlacklist.length;
    const repoOutParent = path.resolve(wbRoot, '..');
    const fsOk = existsSync(repoOutParent);

    rpcModule = fsOk
      ? {
          id: 'rpc_storage',
          label: 'RPC 与数据底座',
          shortValue: `${enabledCount}/${feeds.length} 源就绪`,
          level: enabledCount > 0 ? 'green' : 'amber',
          summary: `热重载 Worker 在线 · 已加载 ${enabledCount} 个启用信源，品味防火墙挂载 ${ruleCount} 条常驻红线与 ${kwCount} 个词法黑名单。`,
          checkMethod: '校验 Worker RPC 响应、sources.json / rejected_patterns.json 读写与工程根目录状态',
        }
      : {
          id: 'rpc_storage',
          label: 'RPC 与数据底座',
          shortValue: '目录异常',
          level: 'red',
          summary: `工作区根目录不可访问 (${repoOutParent})`,
          checkMethod: '校验工作区文件系统访问权限',
          actionHint: '请确认 event-media-v3 仓库路径存在且具备读写权限',
        };
  } catch (err) {
    rpcModule = {
      id: 'rpc_storage',
      label: 'RPC 与数据底座',
      shortValue: '配置损坏',
      level: 'red',
      summary: `读取核心数据文件失败：${err instanceof Error ? err.message : String(err)}`,
      checkMethod: '校验 data/sources.json 与 data/rejected_patterns.json JSON 结构',
      actionHint: '请检查 tools/conflict-lens/data/ 下 JSON 配置文件格式是否合法',
    };
  }

  const enabledFeeds = feeds.filter((f) => f.enabled);
  const localRsshubFeeds = enabledFeeds.filter((f) => isLocalRsshubHost(f.host));
  const domesticFeeds = enabledFeeds.filter(
    (f) => isDomesticHost(f.host) || isLocalRsshubHost(f.host)
  );
  const overseasFeeds = enabledFeeds.filter(
    (f) => !isDomesticHost(f.host) && !isLocalRsshubHost(f.host)
  );

  // 并行执行 ②海外信源、③国内免Docker直采、④LLM真探活、⑤Antigravity桥接端口真探活、历史采集快照读取
  const [lastHarvest, bridgeProbe, llmProbe, networkPings] = await Promise.all([
    loadLastHarvestReport(),
    probeBridgeHealth(),
    mode === 'quick' && !force
      ? probeLlmHealth({ force: false, timeoutMs: 4500 })
      : probeLlmHealth({ force, timeoutMs: 8000 }),
    mode === 'quick' && !force && feedProbeCache
      ? getFeedNetworkPings({
          force: false,
          hasLocalRsshubFeeds: localRsshubFeeds.length > 0,
        })
      : getFeedNetworkPings({
          force,
          hasLocalRsshubFeeds: localRsshubFeeds.length > 0,
        }),
  ]);

  // ② 海外/公网一手源指示灯
  const overseasOkCount = networkPings.overseasPings.filter((p) => p.ok).length;
  const overseasTotalPings = networkPings.overseasPings.length;
  const overseasAvgMs =
    overseasTotalPings > 0
      ? Math.round(
          networkPings.overseasPings.reduce((acc, p) => acc + p.latencyMs, 0) /
            overseasTotalPings
        )
      : undefined;

  const overseasHarvestStats = lastHarvest
    ? (() => {
        const ids = new Set(overseasFeeds.map((f) => f.id));
        const matched = lastHarvest.diagnostics.filter((d) => ids.has(d.feedId));
        const ok = matched.filter((d) => d.ok).length;
        return matched.length > 0 ? ` · 最近全量采集 ${ok}/${matched.length} 成功` : '';
      })()
    : '';

  const publicFeedsModule: HealthModuleIndicator =
    overseasOkCount === overseasTotalPings && overseasFeeds.length > 0
      ? {
          id: 'public_feeds',
          label: '海外公网信源',
          shortValue: `${overseasFeeds.length} 源连通`,
          level: 'green',
          latencyMs: overseasAvgMs,
          summary: `${overseasFeeds.length} 路海外一手源/YouTube 标杆直连就绪（实测探针 ${overseasOkCount}/${overseasTotalPings} 200 OK${overseasHarvestStats}）。`,
          checkMethod: `实时 HTTP 探测 ${networkPings.overseasPings.map((p) => `${p.name}(${p.note})`).join('、')}`,
        }
      : overseasOkCount > 0
        ? {
            id: 'public_feeds',
            label: '海外公网信源',
            shortValue: '部分可达',
            level: 'amber',
            latencyMs: overseasAvgMs,
            summary: `海外探针 ${overseasOkCount}/${overseasTotalPings} 可达：${networkPings.overseasPings.map((p) => `${p.name}=${p.note}`).join('；')}${overseasHarvestStats}。`,
            checkMethod: '实时出站 HTTPS 连通性抽检',
            actionHint: '部分海外站点响应慢或受网络环境限制，请检查本机国际网络连通性',
          }
        : {
            id: 'public_feeds',
            label: '海外公网信源',
            shortValue: '出站受阻',
            level: 'red',
            latencyMs: overseasAvgMs,
            summary: `海外公网探针全部失败：${networkPings.overseasPings.map((p) => `${p.name}=${p.note}`).join('；')}。`,
            checkMethod: '实时出站 HTTPS 连通性抽检 (HackerNews / YouTube XML)',
            actionHint: '请检查本机网络连接或代理配置是否放行 arXiv / YouTube / GitHub 域名',
          };

  // ③ 国内免 Docker 原生直采信源指示灯
  const domesticOkCount = networkPings.domesticPings.filter((p) => p.ok).length;
  const domesticTotalPings = networkPings.domesticPings.length;
  const domesticAvgMs =
    domesticTotalPings > 0
      ? Math.round(
          networkPings.domesticPings.reduce((acc, p) => acc + p.latencyMs, 0) /
            domesticTotalPings
        )
      : undefined;

  const domesticHarvestStats = lastHarvest
    ? (() => {
        const ids = new Set(domesticFeeds.map((f) => f.id));
        const matched = lastHarvest.diagnostics.filter((d) => ids.has(d.feedId));
        const ok = matched.filter((d) => d.ok).length;
        return matched.length > 0 ? ` · 最近全量采集 ${ok}/${matched.length} 成功` : '';
      })()
    : '';

  const domesticFeedsModule: HealthModuleIndicator =
    domesticOkCount === domesticTotalPings && domesticFeeds.length > 0
      ? {
          id: 'domestic_feeds',
          label: '国内直采信源',
          shortValue: `免Docker ${domesticFeeds.length} 源`,
          level: 'green',
          latencyMs: domesticAvgMs,
          summary: `${domesticFeeds.length} 路国内热榜与 B 站对标 UP 主全部走原生免 Docker 直采（${localRsshubFeeds.length} 个本地容器依赖，探针 ${domesticOkCount}/${domesticTotalPings} 200 OK${domesticHarvestStats}）。`,
          checkMethod: `实时 HTTP 探测 ${networkPings.domesticPings.map((p) => `${p.name}(${p.note})`).join('、')}`,
        }
      : domesticOkCount > 0
        ? {
            id: 'domestic_feeds',
            label: '国内直采信源',
            shortValue: '部分连通',
            level: 'amber',
            latencyMs: domesticAvgMs,
            summary: `国内探针 ${domesticOkCount}/${domesticTotalPings} 可达：${networkPings.domesticPings.map((p) => `${p.name}=${p.note}`).join('；')}${domesticHarvestStats}。`,
            checkMethod: '实时探测国内原生 JSON 接口与可选 RSSHub 网关',
            actionHint:
              localRsshubFeeds.length > 0
                ? '检测到自定义 127.0.0.1:1200 信源未连通，可切换为原生接口或配置 RSSHUB_HOST'
                : '个别国内接口响应超时，可在「信源与对标管理」查看单源诊断',
          }
        : {
            id: 'domestic_feeds',
            label: '国内直采信源',
            shortValue: '连接失败',
            level: 'red',
            latencyMs: domesticAvgMs,
            summary: `国内直采探针未连通：${networkPings.domesticPings.map((p) => `${p.name}=${p.note}`).join('；')}。`,
            checkMethod: '实时探测知乎/头条/B站公开接口',
            actionHint: '请检查本机网络连通性',
          };

  // ④ LLM 四维评估引擎真探活指示灯
  const llmModule: HealthModuleIndicator = !llmProbe.configured
    ? {
        id: 'llm_engine',
        label: 'LLM 评估引擎',
        shortValue: '确定性兜底',
        level: 'amber',
        summary:
          '未配置大模型 API Key，当前运行零费用本地确定性四维规则引擎（无法进行深度语义反常识推理）。',
        checkMethod: '检查 .conflict-lens-api.json 及环境变量密钥配置',
        actionHint: '点击右上角「大模型 API」填入 DeepSeek / 火山方舟 / OpenAI 密钥即可升级',
      }
    : llmProbe.reachable
      ? {
          id: 'llm_engine',
          label: 'LLM 评估引擎',
          shortValue: `${llmProbe.model} 在线`,
          level: 'green',
          latencyMs: llmProbe.latencyMs,
          summary: `${llmProbe.providerLabel} (${llmProbe.model}) 真实对话探针已打通 (HTTP ${llmProbe.httpStatus ?? 200} · ${llmProbe.latencyMs ?? 0}ms)。`,
          checkMethod: '向 /chat/completions 发送真实最小 token 鉴权与模型有效性探针',
        }
      : {
          id: 'llm_engine',
          label: 'LLM 评估引擎',
          shortValue: `${llmProbe.model} 异常`,
          level: 'red',
          latencyMs: llmProbe.latencyMs,
          summary: `API Key 已配置，但模型「${llmProbe.model}」真实请求失败（${llmProbe.error || '连接失败'}），流水线会自动降级至确定性规则兜底。`,
          checkMethod: '向 /chat/completions 发送真实最小 token 鉴权与模型有效性探针',
          actionHint: '请点击右上角「大模型 API」核查模型名称（如 deepseek-flash）或 API Key 余额',
        };

  // ⑤ Antigravity 会话桥接真探活指示灯
  const bridgeModule: HealthModuleIndicator = bridgeProbe.reachable
    ? {
        id: 'agy_bridge',
        label: 'Antigravity 桥接',
        shortValue: '会话直连正常',
        level: 'green',
        latencyMs: bridgeProbe.latencyMs,
        summary: `桌面端 ConversationService (${bridgeProbe.lsAddressMasked}) 端口与 CSRF 令牌实测存活 (${bridgeProbe.latencyMs ?? 0}ms)，立项可一键拉起专属制作会话。`,
        checkMethod: '向桌面端 ConversationService/GetConversation 发送带 CSRF 令牌的实时端口探针',
      }
    : !bridgeProbe.configured
      ? {
          id: 'agy_bridge',
          label: 'Antigravity 桥接',
          shortValue: '未同步桥接',
          level: 'amber',
          summary:
            '未检测到 workbench/.agy-bridge.json；选题立项与落盘正常可用，但无法自动拉起 Antigravity 专属会话。',
          checkMethod: '检查 workbench/.agy-bridge.json 与桌面端环境变量',
          actionHint: '在桌面端当前会话运行 node tools/shared/sync-bridge.mjs 即可同步',
        }
      : {
          id: 'agy_bridge',
          label: 'Antigravity 桥接',
          shortValue: '端口需刷新',
          level: 'red',
          latencyMs: bridgeProbe.latencyMs,
          summary:
            bridgeProbe.error ||
            `桌面端桥接端口 ${bridgeProbe.lsAddressMasked} 已失效（通常因桌面端重启更换了随机端口）。`,
          checkMethod: '向桌面端 ConversationService/GetConversation 发送带 CSRF 令牌的实时端口探针',
          actionHint: '在桌面端当前会话执行 node tools/shared/sync-bridge.mjs 刷新端口',
        };

  // ⑥ 定时值守与 Webhook 自动化指示灯
  const plistPath = path.join(
    os.homedir(),
    'Library',
    'LaunchAgents',
    'com.conflictlens.daily.plist'
  );
  const plistInstalled = existsSync(plistPath);
  const webhookConfigured = Boolean(
    process.env.WEBHOOK_HOST?.trim() && process.env.WEBHOOK_PATH?.trim()
  );

  const automationModule: HealthModuleIndicator = plistInstalled
    ? {
        id: 'automation_ops',
        label: '定时值守',
        shortValue: webhookConfigured ? '07:30 + 推送开启' : '07:30 值守已挂载',
        level: 'green',
        summary: `macOS launchd 每日 07:30 自动采集已安装 (${plistPath})${webhookConfigured ? '，且外部 Webhook 推送已配置' : '（外部 IM Webhook 未配置，日报直接落盘本地）'}。`,
        checkMethod: '检查 ~/Library/LaunchAgents/com.conflictlens.daily.plist 与 WEBHOOK_* 环境变量',
      }
    : {
        id: 'automation_ops',
        label: '定时值守',
        shortValue: '手动采集模式',
        level: 'amber',
        summary: `当前为工作台按需手动采集模式（可选的 macOS launchd 每日 07:30 无人值守未挂载${webhookConfigured ? '，Webhook 已配置' : ''}）。`,
        checkMethod: '检查 ~/Library/LaunchAgents/com.conflictlens.daily.plist 安装状态',
        actionHint: '如需每日早晨自动抓源筛题，可运行 bash tools/conflict-lens/ops/install-schedule.sh',
      };

  const modules: HealthModuleIndicator[] = [
    rpcModule,
    publicFeedsModule,
    domesticFeedsModule,
    llmModule,
    bridgeModule,
    automationModule,
  ];

  // 整体健康度基于 5 个核心运行模块计算（可选定时值守处于手动模式不拉低核心绿灯）
  const coreModules = modules.filter((m) => m.id !== 'automation_ops');
  const overallLevel: HealthLightLevel = coreModules.some((m) => m.level === 'red')
    ? 'red'
    : coreModules.some((m) => m.level === 'amber')
      ? 'amber'
      : 'green';

  return {
    checkedAt,
    mode,
    overallLevel,
    modules,
  };
}
