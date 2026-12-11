import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { getPreviewProxyDir } from "../tools/shared/cache-paths.mjs";
import { generatePreviewProxies, proxyRelPathFor } from "./scripts/gen-preview-proxies.mjs";

export const WB_PROXY_PREFIX = "/__wb_proxy__/";

const MIME_BY_EXT: Record<string, string> = {
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

const inFlightProxyBuilds = new Map<string, Promise<unknown>>();

/** 非阻塞触发后台增量预览代理生成（同工程自动去重防并发踩踏） */
export function triggerPreviewProxiesBackground(publicDir: string, projectKey: string): void {
  if (!publicDir || !fs.existsSync(publicDir)) return;
  const key = `${path.resolve(publicDir)}::${projectKey}`;
  if (inFlightProxyBuilds.has(key)) return;
  const task = generatePreviewProxies({ publicDir, projectKey })
    .catch(() => {
      /* 失败时由中间件自动回退原画，绝不中断工作台 */
    })
    .finally(() => {
      inFlightProxyBuilds.delete(key);
    });
  inFlightProxyBuilds.set(key, task);
}

/** 解析当前工作台激活工程对应的 public 目录与代理缓存目录 */
export function resolveActiveProxyRoots(wbRoot: string): {
  publicDir: string;
  proxyDir: string;
  projectKey: string;
} {
  const projLink = path.join(wbRoot, "proj");
  let projectKey = "default";
  let publicDir = path.join(wbRoot, "public");

  try {
    if (fs.existsSync(projLink)) {
      const realProj = fs.realpathSync(projLink);
      // workbench/proj 通常指向 <projectRoot>/src 或 <projectRoot>/remotion/src
      let projectRoot = realProj;
      if (path.basename(projectRoot) === "src") {
        projectRoot = path.dirname(projectRoot);
        if (path.basename(projectRoot) === "remotion") {
          projectRoot = path.dirname(projectRoot);
        }
      }
      // 提取稳定唯一的单集/归档键名：
      // 1) 项目输出/<topicId>/工程 -> <topicId>
      // 2) 项目输出/<topicId>/交付/<uuid>/project -> <topicId>_<uuid前8位>
      const base = path.basename(projectRoot);
      const parent = path.dirname(projectRoot);
      const parentName = path.basename(parent);
      const grandParent = path.dirname(parent);
      const greatGrandParent = path.dirname(grandParent);
      if (base === "工程" && parentName) {
        projectKey = parentName;
      } else if (base === "project" && path.basename(grandParent) === "交付") {
        const topicName = path.basename(greatGrandParent);
        projectKey = topicName ? `${topicName}_${parentName.slice(0, 8)}` : parentName;
      } else {
        projectKey = base || "default";
      }
      const projPublic = path.join(projectRoot, "public");
      if (fs.existsSync(projPublic)) publicDir = projPublic;
    }
  } catch {
    /* ignore */
  }

  return {
    publicDir,
    proxyDir: getPreviewProxyDir(projectKey),
    projectKey,
  };
}

function safeJoinUnder(baseDir: string, relPath: string): string | null {
  const absBase = path.resolve(baseDir);
  const candidate = path.resolve(absBase, relPath);
  if (candidate !== absBase && !candidate.startsWith(absBase + path.sep)) {
    return null;
  }
  return candidate;
}

/**
 * 流式返回静态文件，完整支持 HTTP Range (206 Partial Content) 与 HEAD
 */
export function serveFileWithRange(
  req: IncomingMessage,
  res: ServerResponse,
  filePath: string,
  extraHeaders: Record<string, string> = {},
): void {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      res.statusCode = 404;
      res.end("Not Found");
      return;
    }
  } catch {
    res.statusCode = 404;
    res.end("Not Found");
    return;
  }

  const total = stat.size;
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_BY_EXT[ext] || "application/octet-stream";
  const etag = `W/"${total}-${Math.round(stat.mtimeMs)}"`;

  const commonHeaders: Record<string, string | number> = {
    "Content-Type": contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=60",
    ETag: etag,
    ...extraHeaders,
  };

  const rangeHeader = req.headers.range;
  if (rangeHeader && /^bytes=/i.test(rangeHeader)) {
    const match = rangeHeader.match(/^bytes=(\d*)-(\d*)$/i);
    if (!match) {
      res.writeHead(416, { "Content-Range": `bytes */${total}` });
      res.end();
      return;
    }
    let start = match[1] ? Number.parseInt(match[1], 10) : 0;
    let end = match[2] ? Number.parseInt(match[2], 10) : total - 1;
    if (!match[1] && match[2]) {
      // suffix-byte-range-spec: bytes=-500
      const suffix = Number.parseInt(match[2], 10);
      start = Math.max(0, total - suffix);
      end = total - 1;
    }
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      end < start ||
      start >= total
    ) {
      res.writeHead(416, { "Content-Range": `bytes */${total}` });
      res.end();
      return;
    }
    end = Math.min(end, total - 1);
    const chunkLen = end - start + 1;
    res.writeHead(206, {
      ...commonHeaders,
      "Content-Range": `bytes ${start}-${end}/${total}`,
      "Content-Length": chunkLen,
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    ...commonHeaders,
    "Content-Length": total,
  });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

/**
 * 可独立单测的预览代理中间件：
 * - 优先从内置 SSD 代理缓存目录读取 WebP / 540p MP4
 * - 未命中时无缝回退读取单集 public/ 原文件（同样支持 206 分片流，绝不 404）
 */
export function createPreviewProxyMiddleware(
  getRoots: () => { publicDir: string; proxyDir: string; projectKey?: string },
) {
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const rawUrl = req.url || "";
    if (!rawUrl.startsWith(WB_PROXY_PREFIX)) {
      next();
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.statusCode = 405;
      res.end("Method Not Allowed");
      return;
    }

    const urlPath = rawUrl.split("?")[0].slice(WB_PROXY_PREFIX.length);
    let relPath: string;
    try {
      relPath = urlPath
        .split("/")
        .map((seg) => decodeURIComponent(seg))
        .join("/");
    } catch {
      res.statusCode = 400;
      res.end("Bad Request");
      return;
    }

    const { publicDir, proxyDir } = getRoots();
    const proxyRel = proxyRelPathFor(relPath);
    const proxyPath = safeJoinUnder(proxyDir, proxyRel);
    if (proxyPath && fs.existsSync(proxyPath)) {
      serveFileWithRange(req, res, proxyPath, { "X-WB-Proxy": "hit" });
      return;
    }

    const fallbackPath = safeJoinUnder(publicDir, relPath);
    if (fallbackPath && fs.existsSync(fallbackPath)) {
      serveFileWithRange(req, res, fallbackPath, { "X-WB-Proxy": "fallback" });
      return;
    }

    res.statusCode = 404;
    res.end("Not Found");
  };
}

export function previewProxyPlugin(wbRoot: string): Plugin {
  return {
    name: "shotcraft-preview-proxy",
    configureServer(server) {
      // 启动工作台服务时后台增量构建当前激活工程代理，不阻塞首屏
      const initRoots = resolveActiveProxyRoots(wbRoot);
      if (initRoots.projectKey !== "default") {
        triggerPreviewProxiesBackground(initRoots.publicDir, initRoots.projectKey);
      }
      server.middlewares.use(createPreviewProxyMiddleware(() => resolveActiveProxyRoots(wbRoot)));
    },
  };
}
