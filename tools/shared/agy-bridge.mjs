/**
 * Antigravity 本地桌面端会话桥接层（仅允许桌面端 ConversationService HTTP 直连）
 *
 * 硬约束：永久禁用任何后台独立 agy CLI 子进程回退。
 * 若桌面端 HTTP 桥接未同步或端口失效，直接抛出明确报错，提示在当前桌面端会话运行
 * `node tools/shared/sync-bridge.mjs` 刷新连接。
 */
import { existsSync, readFileSync } from 'node:fs';
import { BRIDGE_FILE } from './sync-bridge.mjs';

export function readAgyBridge(bridgeFile = BRIDGE_FILE, env = process.env) {
  let fileData = {};
  try {
    if (existsSync(bridgeFile)) {
      fileData = JSON.parse(readFileSync(bridgeFile, 'utf8')) || {};
    }
  } catch {
    fileData = {};
  }

  const lsAddress = String(env.ANTIGRAVITY_LS_ADDRESS || fileData.lsAddress || '').trim();
  const csrfToken = String(env.ANTIGRAVITY_CSRF_TOKEN || fileData.csrfToken || '').trim();
  const projectId = String(env.ANTIGRAVITY_PROJECT_ID || fileData.projectId || '').trim();

  return {
    lsAddress,
    csrfToken,
    projectId,
    updatedAt: fileData.updatedAt || '',
    hasHttpBridge: Boolean(lsAddress && csrfToken),
  };
}

export function getPublicBridgeStatus(bridgeFile = BRIDGE_FILE, env = process.env) {
  const b = readAgyBridge(bridgeFile, env);
  return {
    connected: b.hasHttpBridge,
    hasHttpBridge: b.hasHttpBridge,
    hasProject: Boolean(b.projectId),
    updatedAt: b.updatedAt,
  };
}

/**
 * 真实探测桌面端 Antigravity ConversationService HTTP 端口与 CSRF 令牌活性，
 * 杜绝桌面端重启换端口后 `.agy-bridge.json` 静态文件导致的“假绿灯”。
 */
export async function probeBridgeHealth({
  bridgeFile = BRIDGE_FILE,
  env = process.env,
  fetchImpl = fetch,
  timeoutMs = 1800,
} = {}) {
  const b = readAgyBridge(bridgeFile, env);
  const checkedAt = new Date().toISOString();
  if (!b.hasHttpBridge) {
    return {
      configured: false,
      reachable: false,
      connected: false,
      hasHttpBridge: false,
      hasProject: Boolean(b.projectId),
      lsAddressMasked: '未配置',
      updatedAt: b.updatedAt,
      checkedAt,
      error: '未检测到 .agy-bridge.json，请在桌面端当前会话运行 node tools/shared/sync-bridge.mjs',
    };
  }

  const t0 = Date.now();
  const url = `http://${b.lsAddress}/product.v1.ConversationService/GetConversation`;
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Connect-Protocol-Version': '1',
        'x-antigravity-csrf-token': b.csrfToken,
      },
      body: JSON.stringify({ conversationId: '__health_probe__' }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const latencyMs = Date.now() - t0;

    if (res.status === 401 || res.status === 403) {
      return {
        configured: true,
        reachable: false,
        connected: false,
        hasHttpBridge: true,
        hasProject: Boolean(b.projectId),
        lsAddressMasked: b.lsAddress,
        updatedAt: b.updatedAt,
        checkedAt,
        latencyMs,
        httpStatus: res.status,
        error: `桌面端 CSRF 令牌校验未通过 (HTTP ${res.status})，请运行 node tools/shared/sync-bridge.mjs 刷新`,
      };
    }

    return {
      configured: true,
      reachable: true,
      connected: true,
      hasHttpBridge: true,
      hasProject: Boolean(b.projectId),
      lsAddressMasked: b.lsAddress,
      updatedAt: b.updatedAt,
      checkedAt,
      latencyMs,
      httpStatus: res.status,
    };
  } catch (err) {
    const latencyMs = Date.now() - t0;
    const rawMsg = err instanceof Error ? err.message : String(err);
    return {
      configured: true,
      reachable: false,
      connected: false,
      hasHttpBridge: true,
      hasProject: Boolean(b.projectId),
      lsAddressMasked: b.lsAddress,
      updatedAt: b.updatedAt,
      checkedAt,
      latencyMs,
      error: `端口 ${b.lsAddress} 无法连通 (${rawMsg})，桌面端重启后请运行 node tools/shared/sync-bridge.mjs`,
    };
  }
}

async function callConversationService(method, body, bridge, fetchImpl = fetch) {
  if (!bridge.hasHttpBridge) {
    throw new Error('Antigravity 桌面端 HTTP 桥接未配置，请在当前桌面端会话运行 node tools/shared/sync-bridge.mjs');
  }
  const url = `http://${bridge.lsAddress}/product.v1.ConversationService/${method}`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Connect-Protocol-Version': '1',
      'x-antigravity-csrf-token': bridge.csrfToken,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`ConversationService/${method} 失败 (HTTP ${res.status}): ${errText.slice(0, 160)}`);
  }
  return await res.json();
}

/** 仅通过 Antigravity 桌面端 HTTP 服务创建可见会话并提交首条任务 Prompt（永久禁用后台 CLI 回退） */
export async function createAgentConversation({
  title,
  prompt,
  tags = ['conflict-lens'],
  model = 'pro',
  bridgeFile = BRIDGE_FILE,
  fetchImpl = fetch,
}) {
  const bridge = readAgyBridge(bridgeFile);
  if (!bridge.hasHttpBridge) {
    throw new Error(
      'Antigravity 桌面端桥接未连接（已永久禁用后台 CLI 自动启动），请在桌面端会话运行 node tools/shared/sync-bridge.mjs 刷新连接后重试。',
    );
  }
  try {
    const payload = {
      title,
      model,
      tags,
      prompt: [{ text: prompt }],
      ...(bridge.projectId ? { projectId: bridge.projectId } : {}),
    };
    const data = await callConversationService('CreateConversation', payload, bridge, fetchImpl);
    const conv = data?.conversation || {};
    const convId = String(conv.id || '').trim();
    if (!convId) {
      throw new Error('ConversationService/CreateConversation 未返回有效的 conversation.id');
    }
    return {
      ok: true,
      conversationId: convId,
      title: conv.annotations?.title || title,
      runState: conv.state?.runState || 'RUN_STATE_RUNNING',
      via: 'conversation-service',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Antigravity 桌面端桥接请求失败（已永久禁用后台 CLI 回退）：${msg}。请在当前桌面端会话运行 node tools/shared/sync-bridge.mjs 刷新连接后重试。`,
    );
  }
}

/** 查询会话运行态（RUN_STATE_RUNNING / RUN_STATE_IDLE） */
export async function getAgentConversationState(conversationId, { bridgeFile = BRIDGE_FILE, fetchImpl = fetch } = {}) {
  if (!conversationId) {
    return { conversationId: '', runState: 'RUN_STATE_IDLE', summary: '', title: '' };
  }
  const bridge = readAgyBridge(bridgeFile);
  if (!bridge.hasHttpBridge) {
    return { conversationId, runState: 'RUN_STATE_UNKNOWN', summary: '', title: '' };
  }
  try {
    const data = await callConversationService('GetConversation', { conversationId }, bridge, fetchImpl);
    return {
      conversationId: String(data?.id || conversationId),
      runState: String(data?.state?.runState || 'RUN_STATE_IDLE'),
      summary: String(data?.state?.summary || ''),
      title: String(data?.annotations?.title || ''),
      updateTime: String(data?.state?.updateTime || ''),
    };
  } catch {
    return { conversationId, runState: 'RUN_STATE_UNKNOWN', summary: '', title: '' };
  }
}

/** 重命名并置顶该选题的桌面端唯一会话 */
export async function renameAgentConversation(
  conversationId,
  {
    title = '',
    tags = /** @type {string[] | undefined} */ (undefined),
    pinned = true,
    bridgeFile = BRIDGE_FILE,
    fetchImpl = fetch,
  } = {},
) {
  if (!conversationId) return { ok: false, skipped: true };
  const bridge = readAgyBridge(bridgeFile);
  if (!bridge.hasHttpBridge) return { ok: false, skipped: true };
  try {
    const annotations = {
      ...(title ? { title } : {}),
      ...(Array.isArray(tags) ? { tags } : {}),
      pinned,
    };
    await callConversationService('UpdateConversation', { conversationId, annotations }, bridge, fetchImpl);
    return { ok: true, conversationId, title };
  } catch {
    return { ok: false, conversationId };
  }
}
