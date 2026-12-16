#!/usr/bin/env node
/**
 * tools/evidence-capture/capture.mjs
 *
 * 自动取证截图工具（零新增 npm 依赖，纯 Node.js 原生 WebSocket + CDP 驱动本机 Chromium）：
 * - 读取 项目输出/<topicId>/文案/research-dossier.json 中的每条事实 F01..Fnn
 * - 以 1440px 宽 @ 2x（2880px 高清）截取真实网页/论文/国标页面
 * - 自动清理常见 Cookie/登录弹窗，定位关键句/关键数字的精确 focusBox 坐标
 * - 遇到反爬/验证码/登录墙绝不伪造截图，诚实标记 needs_manual 并输出人工补截清单
 * - 落盘至 项目输出/<topicId>/素材/evidence/{F01.png..., manifest.json}
 *   可选 --sync-public <dir> 同步拷贝到工程 public/evidence/
 */
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mapWithConcurrency } from '../shared/async-pool.mjs';
import { isJunkFile, readdirClean, writeFileAtomic } from '../shared/fs-clean.mjs';
import { isSandboxNetworkError, SANDBOX_NETWORK_BLOCKED_EXIT_CODE } from '../shared/network-errors.mjs';

export { isSandboxNetworkError, SANDBOX_NETWORK_BLOCKED_EXIT_CODE };

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../..');

export const VIEWPORT_CSS_WIDTH = 1440;
export const VIEWPORT_CSS_HEIGHT = 1100;
export const MAX_CLIP_CSS_HEIGHT = 2000;
export const DEVICE_SCALE_FACTOR = 2;
export const DEFAULT_CAPTURE_CONCURRENCY = 2;

const BLOCKED_TITLE_RE = /(just a moment|attention required|access denied|403 forbidden|404 not found|robot or human|verify you are human|captcha|security check|please enable cookies|sign in|log in|登录|安全验证|人机验证|访问受限)/i;
const BLOCKED_BODY_RE = /(enable javascript and cookies to continue|checking if the site connection is secure|cloudflare ray id|please verify you are a human|unusual traffic from your computer|请完成安全验证|滑动拼图|人机身份验证)/i;

/** 按优先级查找本机已安装的 Chromium / Chrome 可执行文件 */
export function findChromeBinary(env = process.env, home = homedir()) {
  if (env.EVIDENCE_CHROME_BIN && existsSync(env.EVIDENCE_CHROME_BIN)) {
    return env.EVIDENCE_CHROME_BIN;
  }

  const fixedCandidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];

  // 0. 优先探测工程自带的 Remotion chrome-headless-shell（workbench/node_modules/.remotion/chrome-headless-shell）
  const remotionShellRoot = join(REPO_ROOT, 'workbench', 'node_modules', '.remotion', 'chrome-headless-shell');
  if (existsSync(remotionShellRoot)) {
    const directCandidates = [
      join(remotionShellRoot, 'chrome-headless-shell'),
      join(remotionShellRoot, 'mac-arm64', 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell'),
      join(remotionShellRoot, 'mac-x64', 'chrome-headless-shell-mac-x64', 'chrome-headless-shell'),
      join(remotionShellRoot, 'linux64', 'chrome-headless-shell-linux64', 'chrome-headless-shell'),
    ];
    for (const c of directCandidates) {
      if (existsSync(c)) return c;
    }
    try {
      const stack = [remotionShellRoot];
      while (stack.length > 0) {
        const cur = stack.pop();
        for (const ent of readdirClean(cur, { withFileTypes: true })) {
          const full = join(cur, ent.name);
          if (ent.isFile() && ent.name === 'chrome-headless-shell') return full;
          if (ent.isDirectory()) stack.push(full);
        }
      }
    } catch { /* ignore unreadable dir */ }
  }

  // 1. 检查 Playwright 缓存里的 headless shell（启动极快、无窗口干扰）
  const cacheDirs = [
    join(home, 'Library', 'Caches', 'ms-playwright'),
    join(home, '.cache', 'ms-playwright'),
  ];
  for (const cacheDir of cacheDirs) {
    if (!existsSync(cacheDir)) continue;
    try {
      const entries = readdirClean(cacheDir)
        .filter((n) => n.startsWith('chromium_headless_shell-') || n.startsWith('chromium-'))
        .sort()
        .reverse();
      for (const dirName of entries) {
        const sub = join(cacheDir, dirName);
        const subEntries = readdirClean(sub);
        for (const inner of subEntries) {
          const candidates = [
            join(sub, inner, 'chrome-headless-shell'),
            join(sub, inner, 'chrome'),
            join(sub, inner, 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
          ];
          for (const c of candidates) {
            if (existsSync(c)) return c;
          }
        }
      }
    } catch { /* ignore unreadable cache */ }
  }

  for (const c of fixedCandidates) {
    if (existsSync(c)) return c;
  }
  return null;
}

/** 从一条事实记录提取用于网页定位的关键词（按优先级排序：非年份硬数字 > 短语 > 标题核心词） */
export function buildFocusKeywords(fact) {
  const out = [];
  const seen = new Set();
  const push = (s) => {
    const clean = String(s || '').trim();
    if (!clean || clean.length < 2 || seen.has(clean.toLowerCase())) return;
    seen.add(clean.toLowerCase());
    out.push(clean);
  };

  const numbers = Array.isArray(fact?.numbers) ? fact.numbers : [];
  for (const raw of numbers) {
    const num = String(raw || '').trim();
    if (!num) continue;
    // 跳过孤立的 4 位年份（页面到处都是年份，容易误命中页脚）
    if (/^(?:19|20)\d{2}$/.test(num)) continue;
    push(num);
    // 带逗号版本也加入（如 3464 -> 3,464）
    if (/^\d{4,}$/.test(num)) {
      push(num.replace(/\B(?=(\d{3})+(?!\d))/g, ','));
    }
  }

  const quote = String(fact?.quote || '').trim();
  if (quote) {
    // 提取中英文核心分句（长度 8..42，去掉首尾标点）
    const clauses = quote
      .split(/[。！？；;.!?\n]+/)
      .map((c) => c.trim())
      .filter((c) => c.length >= 8);
    for (const c of clauses.slice(0, 3)) {
      push(c.slice(0, 36));
    }
  }

  const title = String(fact?.source_title || '').trim();
  if (title) {
    const stripped = title.replace(/^《|》$/g, '').replace(/（[^）]*）|\([^)]*\)/g, '').trim();
    if (stripped.length >= 6) push(stripped.slice(0, 28));
  }

  return out;
}

/** 判定页面是否被反爬/验证码/登录墙/404/高占比遮罩拦截（PDF 页面放行免误判为空页） */
export function detectBlockedPage({
  title = '',
  bodyText = '',
  statusCode = 200,
  contentType = '',
  isPdf = false,
  url = '',
  overlayCoverage = 0,
} = {}) {
  if (Number.isFinite(statusCode) && statusCode >= 400) return `HTTP ${statusCode}`;
  const pdfDoc =
    Boolean(isPdf) ||
    /application\/pdf/i.test(String(contentType || '')) ||
    /\.pdf(?:[?#]|$)/i.test(String(url || ''));
  if (pdfDoc) return null;
  if (Number.isFinite(overlayCoverage) && overlayCoverage > 0.4) {
    return `弹窗/Cookie 遮罩占比过高 (${Math.round(overlayCoverage * 100)}%)`;
  }
  const cleanTitle = String(title || '').trim();
  const cleanBody = String(bodyText || '').trim();
  if (cleanBody.length < 80) return '页面正文过短或为空';
  if (BLOCKED_TITLE_RE.test(cleanTitle) && cleanBody.length < 1200) {
    return `页面被拦截或需人工验证 (${cleanTitle.slice(0, 40)})`;
  }
  if (BLOCKED_BODY_RE.test(cleanBody.slice(0, 2000)) && cleanBody.length < 2500) {
    return '页面触发安全验证/人机校验';
  }
  return null;
}

/** 根据整页高度与 focusBox 计算最佳裁剪窗口（同时折算所有 anchorBoxes 至裁剪后 1440px CSS 坐标系） */
export function computeCaptureClip(docHeight, focusBox, maxClipHeight = MAX_CLIP_CSS_HEIGHT, anchorBoxes = []) {
  const safeDocH = Math.max(VIEWPORT_CSS_HEIGHT, Math.round(Number(docHeight) || VIEWPORT_CSS_HEIGHT));
  const clipH = Math.min(safeDocH, maxClipHeight);
  let clipY = 0;
  if (focusBox && Number.isFinite(focusBox.cy) && safeDocH > clipH) {
    // 把 focusBox 放在裁剪窗口的 38% 处，保留上方标题上下文与下方段落
    clipY = Math.round(focusBox.cy - clipH * 0.38);
    clipY = Math.max(0, Math.min(safeDocH - clipH, clipY));
  }
  const adjustedBox = focusBox
    ? {
        ...focusBox,
        y: Math.round(focusBox.y - clipY),
        cy: Math.round(focusBox.cy - clipY),
      }
    : null;
  const adjustedAnchors = Array.isArray(anchorBoxes)
    ? anchorBoxes
        .map((a) => ({
          ...a,
          y: Math.round(a.y - clipY),
          cy: Math.round(a.cy - clipY),
        }))
        .filter((a) => a.y + a.h >= 0 && a.y <= clipH)
    : [];
  return { clipY, clipH, focusBox: adjustedBox, anchorBoxes: adjustedAnchors };
}

/** 极简 CDP WebSocket 会话（依赖 Node 22+ 原生 globalThis.WebSocket） */
class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.ws = null;
  }

  on(method, handler) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(handler);
  }

  async connect() {
    await new Promise((resolveConnect, rejectConnect) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      const timer = setTimeout(() => rejectConnect(new Error('CDP WebSocket 连接超时')), 10000);
      ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolveConnect();
      });
      ws.addEventListener('error', (err) => {
        clearTimeout(timer);
        rejectConnect(err instanceof Error ? err : new Error('CDP WebSocket 错误'));
      });
      ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.id && this.pending.has(msg.id)) {
            const { resolve: res, reject: rej, timer: t } = this.pending.get(msg.id);
            clearTimeout(t);
            this.pending.delete(msg.id);
            if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)));
            else res(msg.result);
          } else if (msg.method && this.listeners.has(msg.method)) {
            for (const fn of this.listeners.get(msg.method)) {
              try { fn(msg.params); } catch { /* ignore listener error */ }
            }
          }
        } catch { /* ignore malformed frame */ }
      });
    });
  }

  send(method, params = {}, timeoutMs = 20000) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('CDP 连接未打开'));
    }
    const id = this.nextId++;
    return new Promise((res, rej) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        rej(new Error(`CDP ${method} 超时 (${timeoutMs}ms)`));
      }, timeoutMs);
      this.pending.set(id, { resolve: res, reject: rej, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    for (const { reject, timer } of this.pending.values()) {
      clearTimeout(timer);
      reject(new Error('CDP 已关闭'));
    }
    this.pending.clear();
    if (this.ws) {
      try { this.ws.close(); } catch { /* ignore */ }
      this.ws = null;
    }
  }
}

/** 启动无头 Chrome 并返回 { proc, wsEndpoint, userDataDir } */
async function launchChrome(chromeBin) {
  const userDataDir = join(tmpdir(), `evidence-chrome-${process.pid}-${Date.now()}`);
  mkdirSync(userDataDir, { recursive: true });
  const args = [
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-default-browser-check',
    ...(process.platform === 'darwin' ? ['--use-gl=angle', '--use-angle=metal'] : ['--disable-gpu']),
    '--disable-dev-shm-usage',
    '--disable-blink-features=AutomationControlled',
    '--lang=zh-CN',
    `--user-data-dir=${userDataDir}`,
    `--window-size=${VIEWPORT_CSS_WIDTH},${VIEWPORT_CSS_HEIGHT}`,
    'about:blank',
  ];
  const proc = spawn(chromeBin, args, { stdio: ['ignore', 'ignore', 'pipe'] });

  const wsEndpoint = await new Promise((res, rej) => {
    let stderrBuf = '';
    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      rej(new Error(`启动 Chromium 超时: ${stderrBuf.slice(-300)}`));
    }, 12000);
    proc.stderr.on('data', (chunk) => {
      stderrBuf += String(chunk);
      const m = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        res(m[1]);
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      rej(new Error(`Chromium 提前退出 (code=${code}): ${stderrBuf.slice(-300)}`));
    });
  });

  return { proc, wsEndpoint, userDataDir };
}

/** 匹配证据文本中的 anchorQuery（对短数字/短英文词启用边界防护，防止如 "20" 误中 "2026"） */
export function matchAnchorQueryInText(rawVal, query) {
  const src = String(rawVal || '');
  const qRaw = String(query || '').trim();
  if (!src || !qRaw) return -1;
  const lowerSrc = src.toLowerCase();
  const qLower = qRaw.toLowerCase();
  const needsBoundary = qLower.length <= 5 || /^[\d.,+\-%]+$/.test(qLower);
  const startsDigit = /^\d/.test(qLower);
  const endsDigit = /\d$/.test(qLower);
  const startsAlpha = /^[a-z]/.test(qLower);
  const endsAlpha = /[a-z]$/.test(qLower);

  let from = 0;
  while (from <= lowerSrc.length - qLower.length) {
    const idx = lowerSrc.indexOf(qLower, from);
    if (idx < 0) return -1;
    if (!needsBoundary) return idx;
    const prev = idx > 0 ? lowerSrc[idx - 1] : '';
    const next = idx + qLower.length < lowerSrc.length ? lowerSrc[idx + qLower.length] : '';
    const badPrev = (startsDigit && /[\d.]/.test(prev)) || (startsAlpha && /[a-z0-9]/.test(prev));
    const badNext = (endsDigit && /[\d.]/.test(next)) || (endsAlpha && /[a-z0-9]/.test(next));
    if (!badPrev && !badNext) return idx;
    from = idx + 1;
  }
  return -1;
}

/** 在页面内清理弹窗并通过 Range.getClientRects() 测绘词/行级精确坐标与背景亮度 */
export function buildInspectScript(keywords, anchorQueries = []) {
  return `(() => {
    const keywords = ${JSON.stringify(keywords)};
    const anchorQueries = ${JSON.stringify(anchorQueries)};
    const matchAnchorQueryInText = ${matchAnchorQueryInText.toString()};

    const parseRgbLuminance = (colorStr) => {
      const m = String(colorStr || '').match(/rgba?\\((\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)(?:\\s*,\\s*([\\d.]+))?\\)/i);
      if (!m) return null;
      const a = m[4] === undefined ? 1 : Number(m[4]);
      if (a <= 0.08) return null;
      const r = Number(m[1]) / 255;
      const g = Number(m[2]) / 255;
      const b = Number(m[3]) / 255;
      return Number((0.2126 * r + 0.7152 * g + 0.0722 * b).toFixed(3));
    };

    const sampleBgLuminance = (el) => {
      let cur = el;
      while (cur && cur !== document.documentElement) {
        const lum = parseRgbLuminance(getComputedStyle(cur).backgroundColor);
        if (lum !== null) return lum;
        cur = cur.parentElement;
      }
      const rootLum = parseRgbLuminance(getComputedStyle(document.documentElement).backgroundColor);
      return rootLum !== null ? rootLum : 1.0;
    };

    // 1. 隐藏常见 Cookie/登录弹窗/悬浮遮罩，并统计未能隐藏的高占比遮罩面积
    const noiseSelectors = [
      '[id*="cookie" i]', '[class*="cookie" i]',
      '[id*="consent" i]', '[class*="consent" i]',
      '[id*="gdpr" i]', '[class*="gdpr" i]',
      '[role="dialog"]', '.modal', '.overlay',
    ];
    let maxOverlayRatio = 0;
    const vwArea = Math.max(1, window.innerWidth * window.innerHeight);
    for (const sel of noiseSelectors) {
      for (const el of document.querySelectorAll(sel)) {
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) continue;
        if (st.position === 'fixed' || st.position === 'sticky') {
          const r = el.getBoundingClientRect();
          const ratio = (Math.max(0, r.width) * Math.max(0, r.height)) / vwArea;
          if (el.offsetHeight < window.innerHeight * 0.65) {
            el.style.setProperty('display', 'none', 'important');
          } else if (ratio > maxOverlayRatio) {
            maxOverlayRatio = ratio;
          }
        }
      }
    }

    const title = document.title || '';
    const bodyText = (document.body?.innerText || '').trim();
    const docHeight = Math.max(
      document.documentElement?.scrollHeight || 0,
      document.body?.scrollHeight || 0,
      ${VIEWPORT_CSS_HEIGHT}
    );

    // 2. 沿文本节点通过 Range.getClientRects() 精确测绘单行坐标与 anchorBoxes
    let best = null;
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
    const candidates = [];
    const anchorHits = new Map();
    const anchorHeaderFallbacks = new Map();
    const effectiveAnchors = (anchorQueries.length > 0 ? anchorQueries : keywords.slice(0, 6)).filter(Boolean);
    let node;
    while ((node = walker.nextNode())) {
      const rawVal = node.nodeValue || '';
      const text = rawVal.replace(/\\s+/g, ' ').trim();
      if (text.length < 2) continue;
      const parent = node.parentElement;
      if (!parent) continue;
      const tag = parent.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'NAV' || tag === 'FOOTER') continue;
      const st = getComputedStyle(parent);
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) continue;
      const parentRect = parent.getBoundingClientRect();
      if (parentRect.width < 24 || parentRect.height < 10) continue;
      const parentAbsY = parentRect.top + window.scrollY;
      if (parentAbsY < 60) continue;

      const bgLum = sampleBgLuminance(parent);
      const inHeaderTag = Boolean(parent.closest && parent.closest('header'));
      const isMetaHeader =
        parentAbsY < 420 &&
        /(?:published|updated|copyright|issn|doi:|received|accepted|correspondence)/i.test(text);
      const isHeaderCandidate = inHeaderTag || isMetaHeader;

      // 2a. 精确行级 Range 测绘每个 anchorQuery（正文命中优先，页眉/日期元数据仅兜底）
      for (const q of effectiveAnchors) {
        if (anchorHits.has(q)) continue;
        const pos = matchAnchorQueryInText(rawVal, q);
        if (pos < 0) continue;
        try {
          const range = document.createRange();
          range.setStart(node, pos);
          range.setEnd(node, Math.min(rawVal.length, pos + String(q).length));
          const rects = Array.from(range.getClientRects()).filter((r) => r.width >= 6 && r.height >= 8);
          const hitRect = rects[0] || range.getBoundingClientRect();
          if (hitRect && hitRect.width >= 6 && hitRect.height >= 8) {
            // 尽量扩展至整行宽度（左右贴齐所在段落容器），保持精确单行 y/h
            const lineX = Math.max(0, Math.round(parentRect.left + window.scrollX));
            const lineW = Math.max(Math.round(hitRect.width), Math.min(Math.round(parentRect.width), 1180));
            const lineY = Math.max(0, Math.round(hitRect.top + window.scrollY));
            const lineH = Math.max(18, Math.round(hitRect.height));
            const hit = {
              query: q,
              matchedText: rawVal.slice(pos, pos + String(q).length).trim(),
              x: lineX,
              y: lineY,
              w: lineW,
              h: lineH,
              cx: Math.round(lineX + lineW / 2),
              cy: Math.round(lineY + lineH / 2),
              wordX: Math.max(0, Math.round(hitRect.left + window.scrollX)),
              wordW: Math.round(hitRect.width),
              bgLuminance: bgLum,
            };
            if (isHeaderCandidate) {
              if (!anchorHeaderFallbacks.has(q)) anchorHeaderFallbacks.set(q, hit);
            } else {
              anchorHits.set(q, hit);
            }
          }
        } catch { /* ignore invalid range */ }
      }

      // 2b. 段落级 focusBox 评分（兼容旧版 focusBox 契约）
      if (text.length < 4) continue;
      let score = 0;
      let matchedText = '';
      const lower = text.toLowerCase();
      for (let i = 0; i < keywords.length; i++) {
        const kw = keywords[i];
        if (!kw) continue;
        if (lower.includes(kw.toLowerCase())) {
          score += (keywords.length - i) * 10 + kw.length;
          if (!matchedText) matchedText = kw;
        }
      }
      if (score > 0) {
        if (parentRect.height <= 260 && parentRect.width <= 1250) score += 25;
        if (tag === 'P' || tag === 'LI' || tag === 'TD' || tag === 'SPAN' || tag === 'H1' || tag === 'H2') score += 10;
        candidates.push({
          score,
          matchedText,
          x: Math.round(parentRect.left + window.scrollX),
          y: Math.round(parentAbsY),
          w: Math.round(Math.min(parentRect.width, 1180)),
          h: Math.round(Math.min(parentRect.height, 180)),
          bgLuminance: bgLum,
        });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    if (candidates.length > 0) {
      const top = candidates[0];
      best = {
        x: Math.max(0, top.x),
        y: Math.max(0, top.y),
        w: Math.max(120, top.w),
        h: Math.max(28, top.h),
        cx: Math.round(Math.max(0, top.x) + Math.max(120, top.w) / 2),
        cy: Math.round(Math.max(0, top.y) + Math.max(28, top.h) / 2),
        matchedText: top.matchedText,
        bgLuminance: top.bgLuminance,
      };
    }

    const anchorBoxes = effectiveAnchors
      .map((q) => anchorHits.get(q) || anchorHeaderFallbacks.get(q))
      .filter(Boolean);

    return {
      title,
      finalUrl: location.href,
      contentType: document.contentType || '',
      isPdf: document.contentType === 'application/pdf' || Boolean(document.querySelector('embed[type="application/pdf"]')),
      bodyText: bodyText.slice(0, 3000),
      docHeight,
      overlayCoverage: Number(maxOverlayRatio.toFixed(3)),
      focusBox: best,
      anchorBoxes,
    };
  })()`;
}

async function captureSingleFact(browserHttpBase, fact, outDir, timeoutMs = 18000) {
  const url = String(fact?.url || '').trim();
  const baseItem = {
    fact_id: fact.fact_id,
    source_title: fact.source_title || '',
    publisher: fact.publisher || '',
    year: fact.year || '',
    url,
    finalUrl: url,
  };
  if (!/^https?:\/\//i.test(url)) {
    return { ...baseItem, status: 'needs_manual', reason: '无有效 HTTP/HTTPS 链接' };
  }

  let targetId = null;
  let client = null;
  try {
    const tabRes = await fetch(`${browserHttpBase}/json/new?about:blank`, { method: 'PUT' });
    const tab = await tabRes.json();
    targetId = tab.id;
    client = new CdpClient(tab.webSocketDebuggerUrl);
    await client.connect();

    await client.send('Page.enable');
    await client.send('Network.enable');
    let mainStatusCode = 200;
    let mainMimeType = '';
    client.on('Network.responseReceived', (params) => {
      if (params?.type === 'Document' && params.response) {
        const code = Number(params.response.status);
        if (Number.isFinite(code) && code > 0) mainStatusCode = code;
        if (params.response.mimeType) mainMimeType = String(params.response.mimeType);
      }
    });
    await client.send('Network.setUserAgentOverride', {
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      acceptLanguage: 'zh-CN,zh;q=0.9,en;q=0.8',
    });
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: VIEWPORT_CSS_WIDTH,
      height: VIEWPORT_CSS_HEIGHT,
      deviceScaleFactor: DEVICE_SCALE_FACTOR,
      mobile: false,
    });

    const navRes = await client.send('Page.navigate', { url }, timeoutMs);
    if (
      navRes?.errorText &&
      /\b(?:ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_NETWORK_ACCESS_DENIED|ERR_CONNECTION_REFUSED)\b/i.test(
        String(navRes.errorText),
      )
    ) {
      throw new Error(`${navRes.errorText} at ${url}`);
    }
    // 事件驱动等待主文档与字体就绪（替代固定死睡 3200ms），就绪后仅留 450ms 排版稳定窗口
    await client.send(
      'Runtime.evaluate',
      {
        expression: `new Promise((resolve) => {
          const done = () => setTimeout(resolve, 450);
          const waitFonts = () => Promise.race([
            document.fonts?.ready ?? Promise.resolve(),
            new Promise((r) => setTimeout(r, 800)),
          ]).then(done, done);
          if (document.readyState === 'complete') waitFonts();
          else {
            const t = setTimeout(waitFonts, 2200);
            window.addEventListener('load', () => { clearTimeout(t); waitFonts(); }, { once: true });
          }
        })`,
        awaitPromise: true,
      },
      5000,
    ).catch(() => new Promise((r) => setTimeout(r, 1200)));

    const keywords = buildFocusKeywords(fact);
    const explicitAnchors = Array.isArray(fact?.anchorQueries)
      ? fact.anchorQueries.map((s) => String(s || '').trim()).filter(Boolean)
      : [];
    const evalRes = await client.send(
      'Runtime.evaluate',
      { expression: buildInspectScript(keywords, explicitAnchors), returnByValue: true },
      10000,
    );
    const info = evalRes?.result?.value;
    const stalePng = join(outDir, `${fact.fact_id}.png`);
    const purgeStalePng = () => {
      try { if (existsSync(stalePng)) rmSync(stalePng, { force: true }); } catch { /* ignore */ }
    };
    if (!info) {
      purgeStalePng();
      return { ...baseItem, status: 'rejected', reason: '页面脚本评估失败' };
    }

    const blockedReason = detectBlockedPage({
      title: info.title,
      bodyText: info.bodyText,
      statusCode: mainStatusCode,
      contentType: mainMimeType || info.contentType,
      isPdf: info.isPdf,
      url: info.finalUrl || url,
      overlayCoverage: info.overlayCoverage,
    });
    if (blockedReason) {
      purgeStalePng();
      return {
        ...baseItem,
        finalUrl: info.finalUrl || url,
        status: 'rejected',
        reason: blockedReason,
      };
    }
    if (explicitAnchors.length > 0 && (!Array.isArray(info.anchorBoxes) || info.anchorBoxes.length === 0)) {
      purgeStalePng();
      return {
        ...baseItem,
        finalUrl: info.finalUrl || url,
        status: 'rejected',
        reason: `指定的 anchorQueries 均未在页面正文命中 (${explicitAnchors.join(', ')})`,
      };
    }

    const { clipY, clipH, focusBox, anchorBoxes } = computeCaptureClip(
      info.docHeight,
      info.focusBox,
      MAX_CLIP_CSS_HEIGHT,
      info.anchorBoxes || [],
    );
    const shotRes = await client.send(
      'Page.captureScreenshot',
      {
        format: 'png',
        captureBeyondViewport: true,
        clip: {
          x: 0,
          y: clipY,
          width: VIEWPORT_CSS_WIDTH,
          height: clipH,
          scale: DEVICE_SCALE_FACTOR,
        },
      },
      20000,
    );

    const fileName = `${fact.fact_id}.png`;
    const filePath = join(outDir, fileName);
    writeFileSync(filePath, Buffer.from(shotRes.data, 'base64'));

    const hasAnchorHit = Boolean(focusBox) || (Array.isArray(anchorBoxes) && anchorBoxes.length > 0);
    return {
      ...baseItem,
      finalUrl: info.finalUrl || url,
      status: hasAnchorHit ? 'captured' : 'needs_manual',
      ...(hasAnchorHit ? {} : { reason: '页面未命中关键词或数字锚点，已防盲截首屏降级为人工核验' }),
      fileName,
      publicFile: `evidence/${fileName}`,
      pageW: VIEWPORT_CSS_WIDTH,
      pageH: clipH,
      pixelW: VIEWPORT_CSS_WIDTH * DEVICE_SCALE_FACTOR,
      pixelH: clipH * DEVICE_SCALE_FACTOR,
      focusBox,
      anchorBoxes,
    };
  } catch (err) {
    if (isSandboxNetworkError(err)) {
      const netErr = new Error(`SANDBOX_NETWORK_BLOCKED: ${err instanceof Error ? err.message : String(err)}`);
      netErr.code = 'SANDBOX_NETWORK_BLOCKED';
      throw netErr;
    }
    return {
      ...baseItem,
      status: 'needs_manual',
      reason: err instanceof Error ? err.message : String(err),
    };
  } finally {
    if (client) client.close();
    if (targetId) {
      try { await fetch(`${browserHttpBase}/json/close/${targetId}`); } catch { /* ignore */ }
    }
  }
}

export async function captureTopicEvidence(topicDir, options = {}) {
  const absTopic = resolve(topicDir);
  const dossierPath = join(absTopic, '文案', 'research-dossier.json');
  if (!existsSync(dossierPath)) {
    throw new Error(`找不到研究档案：${dossierPath}`);
  }
  const dossier = JSON.parse(readFileSync(dossierPath, 'utf8'));
  let facts = Array.isArray(dossier.facts) ? dossier.facts : [];
  if (options.ids && options.ids.length > 0) {
    const wanted = new Set(options.ids.map((s) => s.trim().toUpperCase()));
    facts = facts.filter((f) => wanted.has(String(f.fact_id || '').toUpperCase()));
  }
  if (options.limit && options.limit > 0) {
    facts = facts.slice(0, options.limit);
  }

  const outDir = join(absTopic, '素材', 'evidence');
  mkdirSync(outDir, { recursive: true });

  const chromeBin = findChromeBinary();
  if (!chromeBin) {
    throw new Error('未找到可用的 Chrome / Chromium，请安装 Chrome 或设置 EVIDENCE_CHROME_BIN');
  }

  const { proc, wsEndpoint, userDataDir } = await launchChrome(chromeBin);
  const httpBase = wsEndpoint.replace(/^ws:\/\//, 'http://').replace(/\/devtools\/.*$/, '');
  const requestedConcurrency = Number(options.concurrency);
  const concurrency = Math.max(
    1,
    Math.min(
      Number.isFinite(requestedConcurrency) && requestedConcurrency > 0
        ? requestedConcurrency
        : DEFAULT_CAPTURE_CONCURRENCY,
      facts.length || 1,
    ),
  );
  let items = [];
  try {
    items = await mapWithConcurrency(facts, concurrency, async (fact) => {
      const item = await captureSingleFact(httpBase, fact, outDir, options.timeoutMs || 18000);
      if (!options.quiet) {
        const mark = item.status === 'captured' ? '✓' : '⚠';
        const detail = item.status === 'captured'
          ? `${item.fileName} (${item.pixelW}×${item.pixelH}, focus=${item.focusBox ? `${item.focusBox.cx},${item.focusBox.cy}` : 'center'})`
          : `需人工补截: ${item.reason}`;
        console.log(`[evidence-capture] ${mark} ${item.fact_id}: ${detail}`);
      }
      return item;
    });
  } finally {
    await new Promise((resolveExit) => {
      if (proc.exitCode !== null || proc.killed) {
        resolveExit();
        return;
      }
      const killTimer = setTimeout(() => {
        try { proc.kill('SIGKILL'); } catch { /* ignore */ }
        resolveExit();
      }, 3000);
      proc.once('exit', () => {
        clearTimeout(killTimer);
        resolveExit();
      });
      try { proc.kill('SIGTERM'); } catch { clearTimeout(killTimer); resolveExit(); }
    });
    try { rmSync(userDataDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }

  const manifestPath = join(outDir, 'manifest.json');
  let mergedItems = items;
  if (options.ids && options.ids.length > 0 && existsSync(manifestPath)) {
    try {
      const existing = JSON.parse(readFileSync(manifestPath, 'utf8'));
      const prevItems = Array.isArray(existing?.items) ? existing.items : [];
      const updatedById = new Map(items.map((it) => [String(it.fact_id || '').toUpperCase(), it]));
      const seenIds = new Set();
      mergedItems = prevItems.map((prev) => {
        const key = String(prev?.fact_id || '').toUpperCase();
        seenIds.add(key);
        return updatedById.has(key) ? updatedById.get(key) : prev;
      });
      for (const it of items) {
        const key = String(it.fact_id || '').toUpperCase();
        if (!seenIds.has(key)) mergedItems.push(it);
      }
    } catch { /* fallback to fresh items if existing manifest is corrupted */ }
  }

  const manifest = {
    topic_dir: basename(absTopic),
    generated_at: new Date().toISOString(),
    viewport_css_width: VIEWPORT_CSS_WIDTH,
    device_scale_factor: DEVICE_SCALE_FACTOR,
    captured_count: mergedItems.filter((i) => i.status === 'captured').length,
    manual_count: mergedItems.filter((i) => i.status !== 'captured').length,
    items: mergedItems,
  };
  writeFileAtomic(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  if (options.syncPublic) {
    const dest = join(resolve(options.syncPublic), 'evidence');
    mkdirSync(dest, { recursive: true });
    cpSync(outDir, dest, { recursive: true, filter: (src) => !isJunkFile(src) });
  }

  return manifest;
}

export function parseCaptureCliArgs(args) {
  const topicDir = args.find((a) => !a.startsWith('--'));
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    if (idx < 0 || idx + 1 >= args.length) return null;
    const next = args[idx + 1];
    return next && !next.startsWith('--') ? next : null;
  };
  const limitRaw = getArg('--limit');
  const idsRaw = getArg('--ids');
  const syncPublic = getArg('--sync-public');
  const concurrencyRaw = getArg('--concurrency');
  const concurrencyParsed = concurrencyRaw ? Number(concurrencyRaw) : undefined;
  return {
    topicDir,
    options: {
      limit: limitRaw ? Number(limitRaw) : undefined,
      ids: idsRaw ? idsRaw.split(',').filter(Boolean) : undefined,
      syncPublic: syncPublic || undefined,
      concurrency:
        Number.isFinite(concurrencyParsed) && concurrencyParsed > 0
          ? Math.floor(concurrencyParsed)
          : undefined,
    },
  };
}

// CLI 入口
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { topicDir, options } = parseCaptureCliArgs(process.argv.slice(2));
  if (!topicDir) {
    console.error(
      '用法：node tools/evidence-capture/capture.mjs "项目输出/<编号>" [--limit 8] [--ids F01,F02] [--concurrency 2] [--sync-public <project/public>]',
    );
    process.exit(1);
  }

  captureTopicEvidence(topicDir, options)
    .then((m) => {
      console.log(
        `[evidence-capture] 完成：成功 ${m.captured_count} 张，需人工补截 ${m.manual_count} 条 → 素材/evidence/manifest.json`,
      );
    })
    .catch((err) => {
      const blocked = err?.code === 'SANDBOX_NETWORK_BLOCKED' || isSandboxNetworkError(err);
      console.error('[evidence-capture] 失败：', err instanceof Error ? err.message : String(err));
      process.exit(blocked ? SANDBOX_NETWORK_BLOCKED_EXIT_CODE : 1);
    });
}
