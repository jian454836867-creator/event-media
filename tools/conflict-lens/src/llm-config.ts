import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from '../../shared/fs-clean.mjs';
import type {
  LlmLiveProbeResult,
  LlmProviderId,
  LlmProviderPreset,
  PublicLlmApiStatus,
} from './schema.ts';
import { PROJECT_ROOT, buildHttpEndpoint, parseLlmJson } from './utils.ts';

export const PROVIDER_PRESETS: Record<LlmProviderId, LlmProviderPreset> = {
  ark: {
    id: 'ark',
    label: '火山方舟（豆包）',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    defaultModel: 'doubao-1-5-pro-32k-250115',
    envKey: 'ARK_API_KEY',
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    defaultModel: 'deepseek-flash',
    envKey: 'DEEPSEEK_API_KEY',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI 兼容接口',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4.1',
    envKey: 'OPENAI_API_KEY',
  },
};

interface StoredLlmConfig {
  provider: LlmProviderId;
  apiKey: string;
  baseUrl: string;
  model: string;
  updatedAt?: string;
}

export interface ResolvedLlmEndpoint {
  source: 'env' | 'local';
  provider: LlmProviderId;
  providerLabel: string;
  apiKey: string;
  endpointUrl: string;
  baseUrl: string;
  model: string;
}

export function getApiConfigFilePath(): string {
  if (process.env.CONFLICTLENS_API_CONFIG_FILE) {
    return path.resolve(process.env.CONFLICTLENS_API_CONFIG_FILE);
  }
  return path.join(PROJECT_ROOT, '.conflict-lens-api.json');
}

function normalizeProviderId(raw?: string): LlmProviderId {
  const val = (raw || '').trim().toLowerCase();
  if (val === 'ark' || val === 'deepseek' || val === 'openai') return val;
  return 'deepseek';
}

function buildCompletionsUrl(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, '');
  if (clean.endsWith('/chat/completions')) return clean;
  return `${clean}/chat/completions`;
}

function maskKey(key: string): string {
  const k = key.trim();
  if (!k) return '未配置';
  if (k.length <= 8) return `${k.slice(0, 2)}***${k.slice(-2)}`;
  return `${k.slice(0, 4)}...${k.slice(-4)}`;
}

export function readLocalLlmConfig(
  configFile = getApiConfigFilePath()
): StoredLlmConfig | null {
  try {
    if (existsSync(configFile)) {
      const parsed = JSON.parse(readFileSync(configFile, 'utf8')) as Partial<StoredLlmConfig>;
      if (parsed && typeof parsed === 'object') {
        const provider = normalizeProviderId(parsed.provider);
        return {
          provider,
          apiKey: String(parsed.apiKey || '').trim(),
          baseUrl: String(parsed.baseUrl || PROVIDER_PRESETS[provider].baseUrl).trim(),
          model: String(parsed.model || PROVIDER_PRESETS[provider].defaultModel).trim(),
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function saveLocalLlmConfig(
  params: {
    provider?: string;
    apiKey?: string;
    baseUrl?: string;
    model?: string;
    clearApiKey?: boolean;
  },
  configFile = getApiConfigFilePath()
): PublicLlmApiStatus {
  const provider = normalizeProviderId(params.provider);
  const preset = PROVIDER_PRESETS[provider];
  const existing = readLocalLlmConfig(configFile);
  const incomingKey = String(params.apiKey || '').trim();
  const cleanKey = params.clearApiKey
    ? ''
    : incomingKey || String(existing?.apiKey || '').trim();
  const baseUrl = String(
    params.baseUrl || (existing?.provider === provider ? existing.baseUrl : '') || preset.baseUrl
  )
    .trim()
    .replace(/\/+$/, '');
  const model = String(
    params.model || (existing?.provider === provider ? existing.model : '') || preset.defaultModel
  ).trim();

  const payload: StoredLlmConfig = {
    provider,
    apiKey: cleanKey,
    baseUrl,
    model,
    updatedAt: new Date().toISOString(),
  };
  writeFileAtomic(configFile, JSON.stringify(payload, null, 2) + '\n', {
    encoding: 'utf8',
    mode: 0o600,
  });
  llmProbeCache = null;
  return getPublicLlmApiStatus(configFile);
}

export function resolveLlmEndpoint(
  configFile = getApiConfigFilePath(),
  env: NodeJS.ProcessEnv = process.env
): ResolvedLlmEndpoint | null {
  // 1. 显式 ConflictLens 原生环境变量优先
  if (env.LLM_API_KEY?.trim()) {
    const baseHost = (env.LLM_BASE_HOST || 'api.openai.com').trim();
    const basePath = (env.LLM_BASE_PATH || '/v1/chat/completions').trim();
    const endpointUrl = env.LLM_BASE_URL?.trim()
      ? buildCompletionsUrl(env.LLM_BASE_URL)
      : buildHttpEndpoint(baseHost, basePath);
    const model = (env.LLM_MODEL || 'gpt-4.1').trim();
    return {
      source: 'env',
      provider: 'openai',
      providerLabel: '环境变量 (LLM_API_KEY)',
      apiKey: env.LLM_API_KEY.trim(),
      endpointUrl,
      baseUrl: endpointUrl.replace(/\/chat\/completions$/, ''),
      model,
    };
  }

  // 2. 本机热配置文件（沙箱自测可通过 CONFLICTLENS_DISABLE_LOCAL_API=1 隔离）
  if (env.CONFLICTLENS_DISABLE_LOCAL_API !== '1' && !env.CONFLICTLENS_DATA_DIR) {
    const local = readLocalLlmConfig(configFile);
    if (local && local.apiKey) {
      const preset = PROVIDER_PRESETS[local.provider];
      const baseUrl = (local.baseUrl || preset.baseUrl).replace(/\/+$/, '');
      return {
        source: 'local',
        provider: preset.id,
        providerLabel: preset.label,
        apiKey: local.apiKey,
        endpointUrl: buildCompletionsUrl(baseUrl),
        baseUrl,
        model: local.model || preset.defaultModel,
      };
    }
  } else if (env.CONFLICTLENS_API_CONFIG_FILE) {
    const local = readLocalLlmConfig(configFile);
    if (local && local.apiKey) {
      const preset = PROVIDER_PRESETS[local.provider];
      const baseUrl = (local.baseUrl || preset.baseUrl).replace(/\/+$/, '');
      return {
        source: 'local',
        provider: preset.id,
        providerLabel: preset.label,
        apiKey: local.apiKey,
        endpointUrl: buildCompletionsUrl(baseUrl),
        baseUrl,
        model: local.model || preset.defaultModel,
      };
    }
  }

  // 3. 平台环境变量 (ARK / DEEPSEEK / OPENAI)
  if (!env.CONFLICTLENS_DATA_DIR) {
    if (env.ARK_API_KEY?.trim()) {
      const baseUrl = (env.ARK_BASE_URL || PROVIDER_PRESETS.ark.baseUrl).replace(/\/+$/, '');
      return {
        source: 'env',
        provider: 'ark',
        providerLabel: PROVIDER_PRESETS.ark.label,
        apiKey: env.ARK_API_KEY.trim(),
        endpointUrl: buildCompletionsUrl(baseUrl),
        baseUrl,
        model: (env.ARK_MODEL || PROVIDER_PRESETS.ark.defaultModel).trim(),
      };
    }
    if (env.DEEPSEEK_API_KEY?.trim()) {
      const baseUrl = (env.DEEPSEEK_BASE_URL || PROVIDER_PRESETS.deepseek.baseUrl).replace(/\/+$/, '');
      return {
        source: 'env',
        provider: 'deepseek',
        providerLabel: PROVIDER_PRESETS.deepseek.label,
        apiKey: env.DEEPSEEK_API_KEY.trim(),
        endpointUrl: buildCompletionsUrl(baseUrl),
        baseUrl,
        model: (env.DEEPSEEK_MODEL || PROVIDER_PRESETS.deepseek.defaultModel).trim(),
      };
    }
    if (env.OPENAI_API_KEY?.trim()) {
      const baseUrl = (env.OPENAI_BASE_URL || PROVIDER_PRESETS.openai.baseUrl).replace(/\/+$/, '');
      return {
        source: 'env',
        provider: 'openai',
        providerLabel: PROVIDER_PRESETS.openai.label,
        apiKey: env.OPENAI_API_KEY.trim(),
        endpointUrl: buildCompletionsUrl(baseUrl),
        baseUrl,
        model: (env.OPENAI_MODEL || PROVIDER_PRESETS.openai.defaultModel).trim(),
      };
    }
  }

  return null;
}

export function getPublicLlmApiStatus(
  configFile = getApiConfigFilePath(),
  env: NodeJS.ProcessEnv = process.env
): PublicLlmApiStatus {
  const resolved = resolveLlmEndpoint(configFile, env);
  const local = readLocalLlmConfig(configFile);
  const presets = Object.values(PROVIDER_PRESETS);

  if (resolved) {
    return {
      configured: true,
      mode: 'llm',
      provider: resolved.provider,
      providerLabel: resolved.providerLabel,
      baseUrl: resolved.baseUrl,
      model: resolved.model,
      keyHint: maskKey(resolved.apiKey),
      source: resolved.source,
      presets,
    };
  }

  const fallbackProvider = local?.provider || 'deepseek';
  const preset = PROVIDER_PRESETS[fallbackProvider];
  return {
    configured: false,
    mode: 'deterministic',
    provider: preset.id,
    providerLabel: preset.label,
    baseUrl: local?.baseUrl || preset.baseUrl,
    model: local?.model || preset.defaultModel,
    keyHint: '未配置（使用本地确定性四维引擎）',
    source: 'none',
    presets,
  };
}

function buildExtraModelParams(cfg: ResolvedLlmEndpoint): Record<string, unknown> {
  // DeepSeek V4 Flash 默认开启长思考链，在结构化 JSON 抽取/聚类场景显式关闭 thinking 可提速 10 倍并防止超时
  if (
    cfg.endpointUrl.includes('deepseek.com') &&
    cfg.model.toLowerCase().includes('flash')
  ) {
    return { thinking: { type: 'disabled' } };
  }
  return {};
}

export async function callChatCompletionsJson<T>(params: {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  timeoutMs?: number;
  endpoint?: ResolvedLlmEndpoint;
}): Promise<{ parsed: T; model: string; providerLabel: string }> {
  const cfg = params.endpoint || resolveLlmEndpoint();
  if (!cfg) {
    throw new Error('未配置可用的大模型 API Key');
  }

  const response = await fetch(cfg.endpointUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model: cfg.model,
      temperature: params.temperature ?? 0.2,
      response_format: { type: 'json_object' },
      ...buildExtraModelParams(cfg),
      messages: [
        { role: 'system', content: params.systemPrompt },
        { role: 'user', content: params.userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(params.timeoutMs ?? 45000),
  });

  if (!response.ok) {
    throw new Error(`LLM 接口请求失败: HTTP ${response.status} (${cfg.model})`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content || '{}';
  const parsed = parseLlmJson<T>(content);
  return {
    parsed,
    model: cfg.model,
    providerLabel: cfg.providerLabel,
  };
}

let llmProbeCache: {
  cacheKey: string;
  expiresAt: number;
  result: LlmLiveProbeResult;
} | null = null;

export function clearLlmProbeCache(): void {
  llmProbeCache = null;
}

export async function probeLlmHealth(options: {
  configFile?: string;
  env?: NodeJS.ProcessEnv;
  force?: boolean;
  timeoutMs?: number;
} = {}): Promise<LlmLiveProbeResult> {
  const configFile = options.configFile ?? getApiConfigFilePath();
  const env = options.env ?? process.env;
  const pub = getPublicLlmApiStatus(configFile, env);
  const cfg = resolveLlmEndpoint(configFile, env);
  const nowIso = new Date().toISOString();

  if (!cfg) {
    return {
      configured: false,
      reachable: false,
      provider: pub.provider,
      providerLabel: pub.providerLabel,
      model: pub.model,
      checkedAt: nowIso,
    };
  }

  const cacheKey = `${cfg.endpointUrl}|${cfg.model}|${maskKey(cfg.apiKey)}`;
  if (
    !options.force &&
    llmProbeCache &&
    llmProbeCache.cacheKey === cacheKey &&
    Date.now() < llmProbeCache.expiresAt
  ) {
    return llmProbeCache.result;
  }

  const t0 = Date.now();
  try {
    const response = await fetch(cfg.endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0,
        max_tokens: 8,
        ...buildExtraModelParams(cfg),
        messages: [{ role: 'user', content: 'ping' }],
      }),
      signal: AbortSignal.timeout(options.timeoutMs ?? 8000),
    });
    const latencyMs = Date.now() - t0;

    if (!response.ok) {
      let detail = '';
      try {
        const errJson = (await response.json()) as {
          error?: { message?: string };
          message?: string;
        };
        detail = String(errJson.error?.message || errJson.message || '').trim();
      } catch {
        detail = '';
      }
      const errMsg = detail
        ? `HTTP ${response.status}: ${detail.slice(0, 140)}`
        : `HTTP ${response.status} (${cfg.model})`;
      const failed: LlmLiveProbeResult = {
        configured: true,
        reachable: false,
        provider: cfg.provider,
        providerLabel: cfg.providerLabel,
        model: cfg.model,
        latencyMs,
        httpStatus: response.status,
        checkedAt: nowIso,
        error: errMsg,
      };
      llmProbeCache = {
        cacheKey,
        expiresAt: Date.now() + 20_000,
        result: failed,
      };
      return failed;
    }

    const okResult: LlmLiveProbeResult = {
      configured: true,
      reachable: true,
      provider: cfg.provider,
      providerLabel: cfg.providerLabel,
      model: cfg.model,
      latencyMs,
      httpStatus: response.status,
      checkedAt: nowIso,
    };
    llmProbeCache = {
      cacheKey,
      expiresAt: Date.now() + 60_000,
      result: okResult,
    };
    return okResult;
  } catch (err) {
    const latencyMs = Date.now() - t0;
    const failed: LlmLiveProbeResult = {
      configured: true,
      reachable: false,
      provider: cfg.provider,
      providerLabel: cfg.providerLabel,
      model: cfg.model,
      latencyMs,
      checkedAt: nowIso,
      error: err instanceof Error ? err.message : String(err),
    };
    llmProbeCache = {
      cacheKey,
      expiresAt: Date.now() + 15_000,
      result: failed,
    };
    return failed;
  }
}
