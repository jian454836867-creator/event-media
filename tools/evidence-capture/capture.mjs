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
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const VIEWPORT_CSS_WIDTH = 1440;
export const VIEWPORT_CSS_HEIGHT = 1100;
export const MAX_CLIP_CSS_HEIGHT = 2000;
export const DEVICE_SCALE_FACTOR = 2;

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

  // 优先检查 Playwright 缓存里的 headless shell（启动极快、无窗口干扰）
  const cacheDirs = [
    join(home, 'Library', 'Caches', 'ms-playwright'),
    join(home, '.cache', 'ms-playwright'),
  ];
  for (const cacheDir of cacheDirs) {
    if (!existsSync(cacheDir)) continue;
    try {
      const entries = readdirSync(cacheDir)
        .filter((n) => n.startsWith('chromium_headless_shell-') || n.startsWith('chromium-'))
        .sort()
        .reverse();
      for (const dirName of entries) {
        const sub = join(cacheDir, dirName);
        const subEntries = readdirSync(sub);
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

/** 判定页面是否被反爬/验证码/登录墙/404 拦截 */
export function detectBlockedPage({ title = '', bodyText = '', statusCode = 200 } = {}) {
  if (statusCode >= 400) return `HTTP ${statusCode}`;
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

/** 根据整页高度与 focusBox 计算最佳裁剪窗口（确保 focusBox 在画幅中上部且 PNG 不过大） */
export function computeCaptureClip(docHeight, focusBox, maxClipHeight = MAX_CLIP_CSS_HEIGHT) {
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
  return { clipY, clipH, focusBox: adjustedBox };
}

/** 极简 CDP WebSocket 会话（依赖 Node 22+ 原生 globalThis.WebSocket） */
class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.ws = null;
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

/** 在页面内清理弹窗并查找最佳 focusBox */
function buildInspectScript(keywords) {
  return `(() => {
    const keywords = ${JSON.stringify(keywords)};
    // 1. 隐藏常见 Cookie/登录弹窗/悬浮遮罩
    const noiseSelectors = [
      '[id*="cookie" i]', '[class*="cookie" i]',
      '[id*="consent" i]', '[class*="consent" i]',
      '[id*="gdpr" i]', '[class*="gdpr" i]',
      '[role="dialog"]', '.modal', '.overlay',
    ];
    for (const sel of noiseSelectors) {
      for (const el of document.querySelectorAll(sel)) {
        const st = getComputedStyle(el);
        if ((st.position === 'fixed' || st.position === 'sticky') && el.offsetHeight < window.innerHeight * 0.65) {
          el.style.setProperty('display', 'none', 'important');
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

    // 2. 沿文本节点查找最匹配的关键证据句/数字
    let best = null;
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
    const candidates = [];
    let node;
    while ((node = walker.nextNode())) {
      const text = (node.nodeValue || '').replace(/\\s+/g, ' ').trim();
      if (text.length < 4) continue;
      const parent = node.parentElement;
      if (!parent) continue;
      const tag = parent.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'NAV' || tag === 'FOOTER') continue;
      const st = getComputedStyle(parent);
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) continue;
      const rect = parent.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 12) continue;
      const absY = rect.top + window.scrollY;
      // 尽量排除极顶部导航与极底部版权页脚
      if (absY < 60) continue;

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
        // 偏好段落/摘要正文而非整页大容器
        if (rect.height <= 260 && rect.width <= 1250) score += 25;
        if (tag === 'P' || tag === 'LI' || tag === 'TD' || tag === 'SPAN' || tag === 'H1' || tag === 'H2') score += 10;
        candidates.push({
          score,
          matchedText,
          x: Math.round(rect.left + window.scrollX),
          y: Math.round(absY),
          w: Math.round(Math.min(rect.width, 1180)),
          h: Math.round(Math.min(rect.height, 180)),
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
      };
    }

    return {
      title,
      finalUrl: location.href,
      bodyText: bodyText.slice(0, 3000),
      docHeight,
      focusBox: best,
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

    await client.send('Page.navigate', { url }, timeoutMs);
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
    const evalRes = await client.send(
      'Runtime.evaluate',
      { expression: buildInspectScript(keywords), returnByValue: true },
      10000,
    );
    const info = evalRes?.result?.value;
    if (!info) {
      return { ...baseItem, status: 'needs_manual', reason: '页面脚本评估失败' };
    }

    const blockedReason = detectBlockedPage({ title: info.title, bodyText: info.bodyText });
    if (blockedReason) {
      return {
        ...baseItem,
        finalUrl: info.finalUrl || url,
        status: 'needs_manual',
        reason: blockedReason,
      };
    }

    const { clipY, clipH, focusBox } = computeCaptureClip(info.docHeight, info.focusBox);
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

    return {
      ...baseItem,
      finalUrl: info.finalUrl || url,
      status: 'captured',
      fileName,
      publicFile: `evidence/${fileName}`,
      pageW: VIEWPORT_CSS_WIDTH,
      pageH: clipH,
      pixelW: VIEWPORT_CSS_WIDTH * DEVICE_SCALE_FACTOR,
      pixelH: clipH * DEVICE_SCALE_FACTOR,
      focusBox,
    };
  } catch (err) {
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
  const items = new Array(facts.length);
  const concurrency = Math.max(1, Math.min(Number(options.concurrency) || 6, facts.length || 1));
  let nextIdx = 0;
  try {
    const worker = async () => {
      while (nextIdx < facts.length) {
        const i = nextIdx++;
        const fact = facts[i];
        const item = await captureSingleFact(httpBase, fact, outDir, options.timeoutMs || 18000);
        items[i] = item;
        if (!options.quiet) {
          const mark = item.status === 'captured' ? '✓' : '⚠';
          const detail = item.status === 'captured'
            ? `${item.fileName} (${item.pixelW}×${item.pixelH}, focus=${item.focusBox ? `${item.focusBox.cx},${item.focusBox.cy}` : 'center'})`
            : `需人工补截: ${item.reason}`;
          console.log(`[evidence-capture] ${mark} ${item.fact_id}: ${detail}`);
        }
      }
    };
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
  } finally {
    try { proc.kill('SIGTERM'); } catch { /* ignore */ }
    try { rmSync(userDataDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }

  const manifest = {
    topic_dir: basename(absTopic),
    generated_at: new Date().toISOString(),
    viewport_css_width: VIEWPORT_CSS_WIDTH,
    device_scale_factor: DEVICE_SCALE_FACTOR,
    captured_count: items.filter((i) => i.status === 'captured').length,
    manual_count: items.filter((i) => i.status !== 'captured').length,
    items,
  };
  writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  if (options.syncPublic) {
    const dest = join(resolve(options.syncPublic), 'evidence');
    mkdirSync(dest, { recursive: true });
    cpSync(outDir, dest, { recursive: true });
  }

  return manifest;
}

// CLI 入口
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const topicDir = args.find((a) => !a.startsWith('--'));
  if (!topicDir) {
    console.error('用法：node tools/evidence-capture/capture.mjs "项目输出/<编号>" [--limit 8] [--ids F01,F02] [--sync-public <project/public>]');
    process.exit(1);
  }
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : null;
  };
  const limitRaw = getArg('--limit');
  const idsRaw = getArg('--ids');
  const syncPublic = getArg('--sync-public');

  captureTopicEvidence(topicDir, {
    limit: limitRaw ? Number(limitRaw) : undefined,
    ids: idsRaw ? idsRaw.split(',').filter(Boolean) : undefined,
    syncPublic: syncPublic || undefined,
  })
    .then((m) => {
      console.log(
        `[evidence-capture] 完成：成功 ${m.captured_count} 张，需人工补截 ${m.manual_count} 条 → 素材/evidence/manifest.json`,
      );
    })
    .catch((err) => {
      console.error('[evidence-capture] 失败：', err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
