import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { resolveMediaBin } from '../../tools/shared/media-bin.mjs';
import { createPreviewProxyMiddleware, WB_PROXY_PREFIX } from '../preview-proxy-plugin.ts';
import { generatePreviewProxies, proxyRelPathFor } from './gen-preview-proxies.mjs';

function invokeMiddleware(middleware, reqPath, headers = {}, method = 'GET') {
  return new Promise((resolveInvoke) => {
    const req = { url: reqPath, method, headers };
    const out = new PassThrough();
    const chunks = [];
    const resHeaders = {};
    let statusCode = 200;

    out.on('data', (c) => chunks.push(c));
    out.on('finish', () => {
      resolveInvoke({ status: statusCode, headers: resHeaders, body: Buffer.concat(chunks) });
    });

    const res = Object.assign(out, {
      setHeader(k, v) {
        resHeaders[String(k).toLowerCase()] = String(v);
      },
      writeHead(code, hdrs = {}) {
        statusCode = code;
        for (const [k, v] of Object.entries(hdrs)) {
          resHeaders[String(k).toLowerCase()] = String(v);
        }
        return res;
      },
    });
    Object.defineProperty(res, 'statusCode', {
      get: () => statusCode,
      set: (code) => {
        statusCode = code;
      },
      enumerable: true,
      configurable: true,
    });

    middleware(req, res, () => {
      statusCode = 404;
      res.end('fallthrough');
    });
  });
}

test('206 分片流命中代理、未就绪透明回退原文件且阻断路径穿越', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-proxy-test-'));
  const publicDir = path.join(tmp, 'public');
  const proxyDir = path.join(tmp, 'proxy');
  fs.mkdirSync(path.join(publicDir, 'raw'), { recursive: true });
  fs.mkdirSync(path.join(proxyDir, 'raw'), { recursive: true });

  const origBuf = Buffer.alloc(8192, 0x41); // 'A'
  const proxyBuf = Buffer.alloc(6000, 0x42); // 'B'
  fs.writeFileSync(path.join(publicDir, 'raw', 'clip.mp4'), origBuf);
  fs.writeFileSync(path.join(proxyDir, 'raw', 'clip.mp4'), proxyBuf);

  const mw = createPreviewProxyMiddleware(() => ({ publicDir, proxyDir }));

  try {
    // 1) 命中代理缓存 + Range 1024-4095 -> 206, 3072 bytes, 全为 'B'
    const r1 = await invokeMiddleware(mw, `${WB_PROXY_PREFIX}raw/clip.mp4`, { range: 'bytes=1024-4095' });
    assert.equal(r1.status, 206);
    assert.equal(r1.headers['x-wb-proxy'], 'hit');
    assert.equal(r1.headers['content-length'], '3072');
    assert.equal(r1.headers['content-range'], 'bytes 1024-4095/6000');
    assert.equal(r1.body.length, 3072);
    assert.equal(r1.body[0], 0x42);

    // 2) 删除代理模拟后台转码未就绪 -> 自动回退读取 public/ 原文件且同样返回 206
    fs.rmSync(path.join(proxyDir, 'raw', 'clip.mp4'));
    const r2 = await invokeMiddleware(mw, `${WB_PROXY_PREFIX}raw/clip.mp4`, { range: 'bytes=1024-4095' });
    assert.equal(r2.status, 206);
    assert.equal(r2.headers['x-wb-proxy'], 'fallback');
    assert.equal(r2.headers['content-length'], '3072');
    assert.equal(r2.headers['content-range'], 'bytes 1024-4095/8192');
    assert.equal(r2.body[0], 0x41);

    // 3) 路径穿越拦截
    const r3 = await invokeMiddleware(mw, `${WB_PROXY_PREFIX}..%2F..%2Fetc%2Fpasswd`);
    assert.equal(r3.status, 404);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('generatePreviewProxies 增量生成 1920px WebP 代理且二次运行秒级命中缓存', async () => {
  const ffmpeg = resolveMediaBin('ffmpeg');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-gen-proxy-'));
  const publicDir = path.join(tmp, 'public');
  fs.mkdirSync(path.join(publicDir, 'evidence'), { recursive: true });

  // 用内置 ffmpeg 生成一张 2400x1200 的测试 PNG（> 1920px 触发 WebP 代理）
  const pngPath = path.join(publicDir, 'evidence', 'big_doc.png');
  const gen = spawnSync(
    ffmpeg,
    ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x1e293b:s=2400x1200:d=1', '-frames:v', '1', pngPath],
    { encoding: 'utf8' },
  );
  assert.equal(gen.status, 0, `生成测试 PNG 失败: ${gen.stderr}`);

  const projectKey = `test-proxy-${Date.now()}`;
  let proxyDirToClean = null;
  try {
    const r1 = await generatePreviewProxies({ publicDir, projectKey, concurrency: 2 });
    proxyDirToClean = r1.proxyDir;
    assert.equal(r1.ok, true);
    assert.equal(r1.generated, 1);
    assert.equal(r1.cached, 0);
    const webpPath = path.join(r1.proxyDir, proxyRelPathFor('evidence/big_doc.png'));
    assert.ok(fs.existsSync(webpPath));

    // 二次运行：文件未变更，必须 100% 命中缓存
    const r2 = await generatePreviewProxies({ publicDir, projectKey, concurrency: 2 });
    assert.equal(r2.ok, true);
    assert.equal(r2.generated, 0);
    assert.equal(r2.cached, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
    if (proxyDirToClean) fs.rmSync(proxyDirToClean, { recursive: true, force: true });
  }
});
