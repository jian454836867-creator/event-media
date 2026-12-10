/**
 * Antigravity 本地会话驱动桥接层（双保险：ConversationService HTTP + agy CLI 自动兜底）
 *
 * 1. 创建唯一会话：优先调本机 ConversationService/CreateConversation；若 Antigravity 重启导致端口/token 过期，
 *    自动无缝回退到本机 `agy --print --output-format json`（CLI 内置自动发现，永不断连）。
 * 2. 查询会话状态：调 ConversationService/GetConversation，返回 RUN_STATE_RUNNING / RUN_STATE_IDLE。
 * 3. 重命名并置顶：立项后调 ConversationService/UpdateConversation 将会话改名为「<topicId> · <title>」。
 * 4. 同会话全自动续接：调用本机 `agy --resume <conversationId> --print "<续接指令>"`，在同一个唯一会话里
 *    直接唤醒 Agent 继续完成 写稿 → 分镜 → 配音 → 渲染 → 交付到成片库。
 */
import { spawn } from 'node:child_process';
import { accessSync, closeSync, constants, existsSync, openSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRIDGE_FILE, findAgyBin } from './sync-bridge.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..', '..');
export const RESUME_LOG_FILE = join(HERE, '.agy-resume.log');

export function buildAgyCliArgs({ conversationId = '', prompt = '', projectId = '', outputFormat = '' } = {}) {
  const args = ['--mode', 'auto'];
  if (outputFormat) args.push('--output-format', outputFormat);
  if (projectId) args.push('--project', projectId);
  if (conversationId) args.push('--resume', conversationId);
  args.push('--print', prompt);
  return args;
}

function isExecutableFile(p) {
  if (!p) return false;
  try {
    const st = statSync(p);
    if (!st.isFile()) return false;
    accessSync(p, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function resolveExecutableAgyBin(explicitBin, env = process.env) {
  const candidate = String(explicitBin || '').trim();
  if (candidate && candidate !== 'agy' && isExecutableFile(candidate)) {
    return candidate;
  }
  return findAgyBin(env);
}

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
  const agyBin = resolveExecutableAgyBin(env.AGY_BIN || fileData.agyBin, env);

  return {
    lsAddress,
    csrfToken,
    projectId,
    agyBin,
    updatedAt: fileData.updatedAt || '',
    hasHttpBridge: Boolean(lsAddress && csrfToken),
    hasAgyCli: Boolean(agyBin),
  };
}

export function getPublicBridgeStatus(bridgeFile = BRIDGE_FILE, env = process.env) {
  const b = readAgyBridge(bridgeFile, env);
  return {
    connected: b.hasHttpBridge || b.hasAgyCli,
    hasHttpBridge: b.hasHttpBridge,
    hasAgyCli: b.hasAgyCli,
    hasProject: Boolean(b.projectId),
    updatedAt: b.updatedAt,
  };
}

async function callConversationService(method, body, bridge, fetchImpl = fetch) {
  if (!bridge.hasHttpBridge) {
    throw new Error('HTTP 桥接未配置');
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

/** 后台通过 agy CLI 启动新会话（当 HTTP 桥接过期时自动兜底，不阻塞接口） */
function spawnAgyNewConversation({ prompt, bridge }) {
  const args = buildAgyCliArgs({ prompt, projectId: bridge.projectId, outputFormat: 'json' });
  const logFd = openSync(RESUME_LOG_FILE, 'a');
  try {
    const child = spawn(bridge.agyBin, args, {
      cwd: REPO_ROOT,
      stdio: ['ignore', logFd, logFd],
      detached: true,
    });
    child.on('error', () => {
      // 吞掉异步 spawn 错误，防止未捕获异常打崩 Vite 主进程
    });
    child.unref();
  } finally {
    try { closeSync(logFd); } catch { /* ignore */ }
  }
  return {
    conversationId: '',
    via: 'agy-cli-fallback',
    runState: 'RUN_STATE_RUNNING',
  };
}

/** 创建新的唯一 Antigravity 会话并立即提交首条任务 Prompt */
export async function createAgentConversation({
  title,
  prompt,
  tags = ['topic-radar'],
  model = 'pro',
  bridgeFile = BRIDGE_FILE,
  fetchImpl = fetch,
}) {
  const bridge = readAgyBridge(bridgeFile);
  if (bridge.hasHttpBridge) {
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
      return {
        ok: true,
        conversationId: String(conv.id || ''),
        title: conv.annotations?.title || title,
        runState: conv.state?.runState || 'RUN_STATE_RUNNING',
        via: 'conversation-service',
      };
    } catch {
      // Antigravity 重启导致旧端口/token 失效时，自动无缝回退到 agy CLI，并在 Agent 首步自动刷新桥接文件
    }
  }

  if (!bridge.hasAgyCli) {
    throw new Error('未检测到 Antigravity 本地服务或 agy CLI，请确认 Antigravity 正在运行');
  }
  const fallback = spawnAgyNewConversation({ prompt, bridge });
  return {
    ok: true,
    conversationId: fallback.conversationId,
    title,
    runState: fallback.runState,
    via: fallback.via,
  };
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

/** 重命名并置顶该选题的唯一会话 */
export async function renameAgentConversation(
  conversationId,
  { title, tags, pinned = true, bridgeFile = BRIDGE_FILE, fetchImpl = fetch } = {},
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

/** 在同一个唯一会话里通过 agy --resume 全自动继续执行立项后的全流程制作 */
export function resumeAgentConversation({ conversationId, prompt, bridgeFile = BRIDGE_FILE }) {
  if (!conversationId) {
    return { ok: false, reason: '缺少 conversationId，无法续接同一会话' };
  }
  const bridge = readAgyBridge(bridgeFile);
  if (!bridge.hasAgyCli) {
    return { ok: false, reason: '未找到本机 agy CLI' };
  }

  const args = buildAgyCliArgs({
    conversationId,
    prompt,
    projectId: bridge.projectId,
  });
  const logFd = openSync(RESUME_LOG_FILE, 'a');
  try {
    const child = spawn(bridge.agyBin, args, {
      cwd: REPO_ROOT,
      stdio: ['ignore', logFd, logFd],
      detached: true,
    });
    child.on('error', () => {
      // 吞掉异步 spawn 错误，防止未捕获异常打崩 Vite 主进程
    });
    child.unref();
  } finally {
    try { closeSync(logFd); } catch { /* ignore */ }
  }

  return {
    ok: true,
    conversationId,
    via: 'agy-resume',
  };
}
