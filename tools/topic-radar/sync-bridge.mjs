#!/usr/bin/env node
/**
 * 自动同步 Antigravity 本地服务桥接配置到 workbench/.agy-bridge.json（不进 git）
 * 任意 Antigravity 会话执行此脚本即可自动刷新最新的端口、CSRF Token 与 Project ID。
 * 环境变量为空时不抹除已持久化的有效配置。
 */
import { accessSync, constants, existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileAtomic } from '../shared/fs-clean.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const BRIDGE_FILE = resolve(HERE, '..', '..', 'workbench', '.agy-bridge.json');

function isExecutable(p) {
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

export function findAgyBin(env = process.env) {
  const pathDirs = String(env.PATH || '').split(process.platform === 'win32' ? ';' : ':').filter(Boolean);
  const candidates = [
    env.AGY_BIN,
    join(env.HOME || '', '.local', 'bin', 'agy'),
    '/opt/homebrew/bin/agy',
    '/usr/local/bin/agy',
    ...pathDirs.map((d) => join(d, 'agy')),
  ].filter(Boolean);
  for (const p of candidates) {
    if (isExecutable(p)) return p;
  }
  return '';
}

export function syncAgyBridge(bridgeFile = BRIDGE_FILE, env = process.env, cwd = process.cwd()) {
  let prev = {};
  try {
    if (existsSync(bridgeFile)) {
      prev = JSON.parse(readFileSync(bridgeFile, 'utf8')) || {};
    }
  } catch {
    prev = {};
  }

  const isExternalVolume = /^\/Volumes\//i.test(String(cwd || ''));
  const lsAddress = String(env.ANTIGRAVITY_LS_ADDRESS || prev.lsAddress || '').trim();
  const csrfToken = String(env.ANTIGRAVITY_CSRF_TOKEN || prev.csrfToken || '').trim();
  const envProjectId = String(env.ANTIGRAVITY_PROJECT_ID || '').trim();
  const prevProjectId = String(prev.projectId || '').trim();
  const projectId = isExternalVolume ? prevProjectId : (envProjectId || prevProjectId);
  const detectedBin = findAgyBin(env);
  const agyBin = detectedBin || (isExecutable(prev.agyBin) ? prev.agyBin : '');

  const payload = {
    lsAddress,
    csrfToken,
    projectId,
    agyBin,
    updatedAt: new Date().toISOString(),
  };

  writeFileAtomic(bridgeFile, JSON.stringify(payload, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
  return {
    ok: true,
    bridgeFile,
    hasLs: Boolean(lsAddress && csrfToken),
    hasProject: Boolean(projectId),
    skippedExternalProjectId: Boolean(isExternalVolume && envProjectId),
    warning: isExternalVolume
      ? '检测到外置卷工作目录（/Volumes/），已拒绝覆盖 projectId；请切回内置硬盘仓库目录再同步。'
      : undefined,
    agyBin,
    updatedAt: payload.updatedAt,
  };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const res = syncAgyBridge();
  console.log(JSON.stringify(res, null, 2));
}
