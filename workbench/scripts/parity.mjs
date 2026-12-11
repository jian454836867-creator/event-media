#!/usr/bin/env node
// 导入结果 vs 原片 逐帧对照：证明「按清单拆解再合成」没有改变画面。
//
//   node scripts/parity.mjs [--frames 150,240,470,1000] [--tolerance 2]
//
// 渲染 ProjImported（清单刚导入、未改动的工作台工程）与 ProjOriginal（成片工程自己的 Main）
// 同一帧的 PNG 到 .parity/，用 PIL 逐像素比对（每通道差 > tolerance 的像素占比）。
// 前置：已 `node scripts/open.mjs <工程>` 链接成片，清单提供了 `original`，本机有 python/python3 + Pillow。
// 打包一次、渲多帧（remotion still 每次都重新打包，8 帧要跑八次 bundle）。
// 退出码：0 全部一致；1 有帧存在差异；2 无法得出结论（前置缺失 / 比对未执行）——绝不假绿。
import { bundle } from "@remotion/bundler";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, cpSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const wb = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const explicitFrames = args.includes("--frames");
const RAW_FRAMES = opt("frames", "150,240,470,1000").split(",").map(Number).filter((n) => Number.isFinite(n) && n >= 0);
const TOL = Number(opt("tolerance", "2"));

if (!existsSync(join(wb, "proj", "workbench.ts")) && !existsSync(join(wb, "proj", "workbench.tsx"))) {
  console.error("未链接带清单的成片工程：先 node scripts/open.mjs <工程目录>");
  process.exit(2);
}
// 比对依赖先检查，别渲完一堆帧才发现比不了（优先 python + Pillow，缺失时自动回退内置 ffmpeg）
const pythonCommands = process.platform === "win32" ? ["python", "python3"] : ["python3", "python"];
const python = pythonCommands.find((c) => spawnSync(c, ["-c", "import PIL"], { encoding: "utf8" }).status === 0);
const ffmpegExe = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
const localFfmpeg = join(wb, "..", ".local-tools", "bin", ffmpegExe);
const ffmpegCandidates = [...(existsSync(localFfmpeg) ? [localFfmpeg] : []), "ffmpeg"];
const ffmpeg = !python
  ? ffmpegCandidates.find((c) => spawnSync(c, ["-version"], { encoding: "utf8" }).status === 0)
  : null;
if (!python && !ffmpeg) {
  console.error("parity 需要 python + Pillow 或 ffmpeg 做像素比对：pip install pillow");
  process.exit(2);
}

// Remotion 静态服务器拒绝符号链接：同导出流程，先解引用同步到 .render-public
const out = join(wb, ".parity");
mkdirSync(out, { recursive: true });
const renderPublic = join(wb, ".render-public");
try {
  rmSync(renderPublic, { recursive: true, force: true });
  mkdirSync(renderPublic, { recursive: true });
  cpSync(join(wb, "public"), renderPublic, {
    recursive: true,
    dereference: true,
    filter: (src) => !/[\\/]cardpreviews$/.test(src),
  });
} catch (e) {
  console.error("素材同步失败（无法解引用 public/）：", e);
  process.exit(2);
}

console.log("bundling…");
const serveUrl = await bundle({
  entryPoint: join(wb, "src/remotion/index.ts"),
  publicDir: renderPublic,
  // 与 remotion.config.ts 同款别名（程序化 API 不读 remotion.config.ts）
  webpackOverride: (c) => ({
    ...c,
    resolve: {
      ...c.resolve,
      symlinks: false,
      alias: { ...(c.resolve?.alias ?? {}), "@proj": join(wb, "proj"), "@demos": join(wb, "demosrc"), "@lib": join(wb, "libsrc") },
    },
  }),
});

const PY_DIFF = `
import sys
from PIL import Image, ImageChops
a = Image.open(sys.argv[1]).convert("RGB"); b = Image.open(sys.argv[2]).convert("RGB")
if a.size != b.size:
    print("SIZE", a.size, b.size); sys.exit(3)
d = ImageChops.difference(a, b)
px = d.getdata(); tol = int(sys.argv[3])
bad = sum(1 for p in px if max(p) > tol)
print(bad, a.size[0] * a.size[1], max(max(p) for p in px))
`;

const results = []; // { f, verdict: "same" | "diff" | "inconclusive", detail }
let browser = null;
try {
  browser = typeof openBrowser === "function" ? await openBrowser("chrome", { chromiumOptions: { gl: "angle" } }) : null;
  const compImported = await selectComposition({ serveUrl, id: "ProjImported", inputProps: {}, ...(browser ? { puppeteerInstance: browser } : {}) });
  const compOriginal = await selectComposition({ serveUrl, id: "ProjOriginal", inputProps: {}, ...(browser ? { puppeteerInstance: browser } : {}) });
  const minDur = Math.min(
    Number.isFinite(compImported?.durationInFrames) ? compImported.durationInFrames : Infinity,
    Number.isFinite(compOriginal?.durationInFrames) ? compOriginal.durationInFrames : Infinity,
  );
  const maxFrame = Number.isFinite(minDur) ? Math.max(0, minDur - 1) : Infinity;
  let framesToCheck = RAW_FRAMES.filter((f) => f <= maxFrame);
  if (!explicitFrames && Number.isFinite(maxFrame) && framesToCheck.length < RAW_FRAMES.length) {
    // 短片（<1000f）按比例自动采样，避免越界崩溃
    framesToCheck = [...new Set([0.15, 0.35, 0.6, 0.85].map((r) => Math.min(maxFrame, Math.max(0, Math.round(maxFrame * r)))))];
  }
  if (!framesToCheck.length) framesToCheck = [0];

  const renderWithBrowser = async (composition, id, frame) => {
    const output = join(out, `${id}-f${frame}.png`);
    await renderStill({
      composition,
      serveUrl,
      output,
      frame,
      imageFormat: "png",
      ...(browser ? { puppeteerInstance: browser } : { chromiumOptions: { gl: "angle" } }),
    });
    return output;
  };

const readPngSize = (file) => {
  try {
    const hdr = readFileSync(file).subarray(0, 24);
    if (hdr.length >= 24 && hdr[0] === 0x89 && hdr[1] === 0x50 && hdr[2] === 0x4e && hdr[3] === 0x47) {
      return [hdr.readUInt32BE(16), hdr.readUInt32BE(20)];
    }
  } catch { /* fallback to buffer length check */ }
  return null;
};

const compareWithFfmpeg = (a, b, tol) => {
  const sizeA = readPngSize(a);
  const sizeB = readPngSize(b);
  if (sizeA && sizeB && (sizeA[0] !== sizeB[0] || sizeA[1] !== sizeB[1])) {
    return { ok: false, detail: `SIZE (${sizeA[0]}, ${sizeA[1]}) (${sizeB[0]}, ${sizeB[1]})` };
  }
  const decode = (file) => spawnSync(
    ffmpeg,
    ["-v", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  const decA = decode(a);
  if (decA.status !== 0) {
    return { ok: false, detail: String(decA.stderr || `ffmpeg 退出码 ${decA.status}`).trim() };
  }
  const decB = decode(b);
  if (decB.status !== 0) {
    return { ok: false, detail: String(decB.stderr || `ffmpeg 退出码 ${decB.status}`).trim() };
  }
  const bufA = Buffer.isBuffer(decA.stdout) ? decA.stdout : Buffer.from(decA.stdout || "");
  const bufB = Buffer.isBuffer(decB.stdout) ? decB.stdout : Buffer.from(decB.stdout || "");
  if (bufA.length !== bufB.length || bufA.length === 0 || bufA.length % 3 !== 0) {
    return { ok: false, detail: `RGB 字节流长度异常：${bufA.length} vs ${bufB.length}` };
  }
  const total = bufA.length / 3;
  let bad = 0;
  let maxd = 0;
  for (let i = 0; i < bufA.length; i += 3) {
    const dr = Math.abs(bufA[i] - bufB[i]);
    const dg = Math.abs(bufA[i + 1] - bufB[i + 1]);
    const db = Math.abs(bufA[i + 2] - bufB[i + 2]);
    const m = dr > dg ? (dr > db ? dr : db) : (dg > db ? dg : db);
    if (m > tol) bad += 1;
    if (m > maxd) maxd = m;
  }
  return { ok: true, bad, total, maxd };
};

  for (const f of framesToCheck) {
    const a = await renderWithBrowser(compImported, "ProjImported", f);
    const b = await renderWithBrowser(compOriginal, "ProjOriginal", f);
    let bad;
    let total;
    let maxd;
    if (python) {
      const py = spawnSync(python, ["-c", PY_DIFF, a, b, String(TOL)], { encoding: "utf8" });
      if (py.status !== 0) {
        const detail = (py.stdout + py.stderr).trim().split("\n").pop() ?? "";
        results.push({ f, verdict: "inconclusive", detail });
        console.log(`f${f}: ? 比对未完成（${detail || `python 退出码 ${py.status}`}）`);
        continue;
      }
      [bad, total, maxd] = py.stdout.trim().split(/\s+/).map(Number);
      if (![bad, total, maxd].every(Number.isFinite) || total <= 0) {
        results.push({ f, verdict: "inconclusive", detail: `比对输出不可解析：${py.stdout.trim()}` });
        console.log(`f${f}: ? 比对输出不可解析`);
        continue;
      }
    } else {
      const cmp = compareWithFfmpeg(a, b, TOL);
      if (!cmp.ok) {
        results.push({ f, verdict: "inconclusive", detail: cmp.detail });
        console.log(`f${f}: ? 比对未完成（${cmp.detail}）`);
        continue;
      }
      ({ bad, total, maxd } = cmp);
    }
    const ratio = bad / total;
    const same = ratio < 0.001; // 千分之一以下的像素差异视为一致（抗锯齿/字体光栅噪声）
    results.push({ f, verdict: same ? "same" : "diff", detail: `${bad}/${total}` });
    console.log(`f${f}: ${same ? "✓ 一致" : "✗ 有差异"}  差异像素 ${bad}/${total} (${(ratio * 100).toFixed(3)}%)，最大通道差 ${maxd}`);
  }
} finally {
  if (browser) {
    try { await browser.close({ silent: false }); } catch { /* ignore */ }
  }
  if (serveUrl) rmSync(serveUrl, { recursive: true, force: true });
  rmSync(renderPublic, { recursive: true, force: true });
}

const diff = results.filter((r) => r.verdict === "diff");
const inconclusive = results.filter((r) => r.verdict === "inconclusive");
if (inconclusive.length) {
  console.log(`\n${inconclusive.length}/${results.length} 帧未能比对，结论不成立（不是"一致"）。PNG 见 ${out}`);
  process.exit(2);
}
if (diff.length) {
  console.log(`\n${diff.length}/${results.length} 帧有差异，PNG 见 ${out}`);
  process.exit(1);
}
console.log(`\n${results.length} 帧全部一致，PNG 见 ${out}`);
