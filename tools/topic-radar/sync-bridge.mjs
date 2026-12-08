#!/usr/bin/env node
/**
 * 自动同步 Antigravity 本地服务桥接配置到 workbench/.agy-bridge.json（不进 git）
 * 任意 Antigravity 会话执行此脚本即可自动刷新最新的端口、CSRF Token 与 Project ID。
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const BRIDGE_FILE = resolve(HERE, '..', '..', 'workbench', '.agy-bridge.json');

function findAgyBin() {
  const candidates = [
    process.env.AGY_BIN,
    join(process.env.HOME || '', '.local', 'bin', 'agy'),
    '/usr/local/bin/agy',
    '/opt/homebrew/bin/agy',
  ].filter(Boolean);
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return 'agy';
}

export function syncAgyBridge(bridgeFile = BRIDGE_FILE, env = process.env) {
  const lsAddress = String(env.ANTIGRAVITY_LS_ADDRESS || '').trim();
  const csrfToken = String(env.ANTIGRAVITY_CSRF_TOKEN || '').trim();
  const projectId = String(env.ANTIGRAVITY_PROJECT_ID || '').trim();
  const agyBin = findAgyBin();

  const payload = {
    lsAddress,
    csrfToken,
    projectId,
    agyBin,
    updatedAt: new Date().toISOString(),
  };

  mkdirSync(dirname(bridgeFile), { recursive: true });
  writeFileSync(bridgeFile, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  return {
    ok: true,
    bridgeFile,
    hasLs: Boolean(lsAddress && csrfToken),
    hasProject: Boolean(projectId),
    agyBin,
    updatedAt: payload.updatedAt,
  };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const res = syncAgyBridge();
  console.log(JSON.stringify(res, null, 2));
}
