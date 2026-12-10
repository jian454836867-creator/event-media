#!/usr/bin/env node
// 生成静态索引与本机清单（全部不进库，npm install 的 prepare 钩子与 dev/build/studio 前置钩子都会跑）：
//   src/cards/demo-index.ts   demos/ 镜头卡 demo 组件静态索引（webpack/Vite 双兼容——Remotion CLI 不认 import.meta.glob）
//   src/cards/legacy-index.ts 下架 demo 的旧工程兼容索引（不进入素材库）
//   src/cards/demoMeta.ts     demo → 中文名 / 画廊分类 / 预览视频（由 gallery/api/library.json + translations.js 生成）
//   src/mediaManifest.ts      public/ 素材清单（含项目下载的 Freesound 音效）+ BGM 库
//   src/projMeta.ts           已链接成片工程的元数据
// 同时保证 public/ 下的仓库级链接就位：cardpreviews → gallery/media、
// bgmlib → assets/audio/bgm、textures/live（demo 纹理兜底 → demos/_textures）。
import {
  existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, realpathSync, statSync, unlinkSync, writeFileSync,
} from "node:fs";
import { dirname, extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isJunkFile, readdirClean } from "../../tools/shared/fs-clean.mjs";
import { linkDir, restoreGitSymlink } from "./link.mjs";
import { activeFilmId, filmManifestPath, migrateFilmDelivery, migrateLegacyLibrary, resolveProjectRoot } from "./film-delivery.mjs";

const wb = join(dirname(fileURLToPath(import.meta.url)), "..");
const repo = join(wb, "..");
const projectOnly = process.argv.includes("--project-only");
const banner = "// 自动生成，勿手改：node scripts/gen-index.mjs\n";
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** 内容未变时绝不触发 writeFileSync，彻底消除无意义的 Vite 55 模块连环 HMR 风暴 */
const writeIfChanged = (filePath, content) => {
  try {
    if (existsSync(filePath) && readFileSync(filePath, "utf8") === content) return false;
  } catch { /* fall through */ }
  writeFileSync(filePath, content);
  return true;
};

// 先迁移旧成片库，再建立仓库级 public/ 链接，避免迁移触发 syncProjectPublic 清掉仓库级软链
try { migrateLegacyLibrary(wb); migrateFilmDelivery(wb); }
catch (error) { console.warn("成片库迁移未完成：", error.message); }

// —— 仓库级链接（相对符号链接，幂等）——
const ensureLink = (linkPath, target) => {
  const abs = join(dirname(linkPath), target);
  if (!existsSync(abs)) return false;
  try {
    const st = lstatSync(linkPath);
    if (st.isSymbolicLink()) unlinkSync(linkPath);
    else return true; // 真实文件/目录（成片工程链接进来的）：不动
  } catch { /* 不存在 */ }
  mkdirSync(dirname(linkPath), { recursive: true });
  linkDir(target, linkPath);
  return true;
};
const publicDir = join(wb, "public");
mkdirSync(publicDir, { recursive: true });
ensureLink(join(publicDir, "cardpreviews"), "../../gallery/media");
// Remove only the retired repository link, including when its target is gone.
// Never remove a user-owned directory or a link to another collection.
try {
  const oldSfx = join(publicDir, "sfxlib");
  if (lstatSync(oldSfx).isSymbolicLink() && readlinkSync(oldSfx) === "../../assets/audio/sfx") unlinkSync(oldSfx);
} catch (error) { if (error.code !== "ENOENT") throw error; }
ensureLink(join(publicDir, "bgmlib"), "../../assets/audio/bgm");
// 独立命名空间，绝不往用户链接的 public/textures 写入旧截图。
ensureLink(join(publicDir, "legacy-textures"), "../../demos/_legacy/_textures");
// demo 纹理兜底：成片工程自己带 public/textures 时以工程为准（不往工程目录里塞东西）
{
  const tex = join(publicDir, "textures");
  let texIsLink = false;
  try { texIsLink = lstatSync(tex).isSymbolicLink(); } catch { /* 无 */ }
  if (!texIsLink && !existsSync(join(tex, "live"))) ensureLink(join(tex, "live"), "../../../demos/_textures");
}

// —— demo 索引：文件导出 `<Stem>: React.FC`（无必填 props 的组件）即接入 ——
// 时长取值链：导出的 `*_DURATION|*_DUR` 常量（与 assets/scripts/smoke-render-demos.py 同口径，最可靠）
//   → 镜头卡 md「时长:」里的 `NNNf` → 画廊 library.json duration 里的 `NNNf`
//   → 文件内未导出的 `const *DUR*|TOTAL|*END = N` → 缺省 150f（clip 可再裁剪/定格，motion-lab 系卡按 clip 长度归一化）
const DUR_PAT = /export const (\w+_DURATION|\w+_DUR)\s*=\s*([^;\n]+)/;
const MATERIAL_REQUIRED = new Set(["ClipCardLooping"]); // 需要真实 mp4 素材，无法自动生成
const DISABLED_SLUGS = new Set(["before-after-slider-scrub"]); // AGENTS.md 永久禁用的拉帘对比模板

/** 静态求值导出的时长常量，避免首屏为了读取整数帧长而同步加载全部 demo 模块 */
const evalStaticDuration = (src, expr) => {
  if (!expr) return 0;
  const consts = new Map();
  for (const m of src.matchAll(/^const\s+([A-Za-z_]\w*)(?:\s*:[^=]+)?\s*=\s*\[([\s\S]*?)\]\s*;/gm)) {
    const body = m[2].replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "").trim();
    if (!body) { consts.set(`${m[1]}.length`, "0"); continue; }
    let depth = 0, items = 0, hasToken = false, inStr = "";
    for (let i = 0; i < body.length; i++) {
      const ch = body[i];
      if (inStr) { if (ch === "\\") i++; else if (ch === inStr) inStr = ""; continue; }
      if (ch === "'" || ch === '"' || ch === "`") { inStr = ch; hasToken = true; continue; }
      if (ch === "{" || ch === "[" || ch === "(") { depth++; hasToken = true; continue; }
      if (ch === "}" || ch === "]" || ch === ")") { depth--; continue; }
      if (ch === "," && depth === 0) { if (hasToken) { items++; hasToken = false; } continue; }
      if (!/\s/.test(ch)) hasToken = true;
    }
    if (hasToken) items++;
    consts.set(`${m[1]}.length`, String(items));
  }
  for (const m of src.matchAll(/^const\s+([A-Za-z_]\w*)(?:\s*:[^=]+)?\s*=\s*([^;\n]+);/gm)) {
    const rhs = m[2].replace(/\/\/.*$/, "").trim();
    if (/^[A-Za-z0-9_.\s+\-*/()]+$/.test(rhs)) consts.set(m[1], `(${rhs})`);
  }
  let cur = expr.replace(/\/\/.*$/, "").replace(/\s+as\s+const\b/g, "").trim();
  for (let pass = 0; pass < 8; pass++) {
    let next = cur.replace(/\b([A-Za-z_]\w*\.length)\b/g, (k) => consts.get(k) ?? k);
    next = next.replace(/\b([A-Za-z_]\w*)\b/g, (k) => consts.get(k) ?? k);
    if (next === cur) break;
    cur = next;
  }
  if (!/^[0-9+\-*/()\s.]+$/.test(cur)) return 0;
  try {
    const val = Number(new Function(`return (${cur});`)());
    return Number.isFinite(val) && val > 0 ? Math.round(val) : 0;
  } catch {
    return 0;
  }
};

const demosDir = join(wb, "demosrc");
if (restoreGitSymlink(demosDir)) {
  console.log("demosrc 被 git 签出成了普通文件（core.symlinks=false），已重建为目录链接。");
  console.log("git status 会显示 workbench/demosrc 已删除，不要提交；可用 git update-index --skip-worktree workbench/demosrc 隐藏。");
}
const framesIn = (text) => { const m = text && /(\d{2,4})\s*f\b/.exec(text); return m ? Number(m[1]) : 0; };
const cardMdFrames = (category, slug) => {
  try { const md = readFileSync(join(repo, "references/shots", category, `${slug}.md`), "utf8"); const m = /^时长:\s*(.*)$/m.exec(md); return framesIn(m?.[1]); } catch { return 0; }
};
let libForDur = { cards: [] };
try { libForDur = JSON.parse(readFileSync(join(repo, "gallery/api/library.json"), "utf8")); } catch { /* 下面再报 */ }
const libDurFrames = (slug) => framesIn(libForDur.cards.find((c) => c.name === slug)?.duration);
const demosReady =
  existsSync(join(wb, "src/cards/demo-index.ts"))
  && existsSync(join(wb, "src/cards/legacy-index.ts"))
  && existsSync(join(wb, "src/cards/demoMeta.ts"));
const skipDemoScan = projectOnly && demosReady;

const demos = [];
const meta = {};
if (!skipDemoScan) {
const walkDemos = (dir) => {
  for (const e of readdirClean(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (isJunkFile(e.name) || e.name.startsWith("_") || e.name.startsWith(".")) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) { walkDemos(p); continue; }
    if (!e.name.endsWith(".tsx")) continue;
    const stem = e.name.replace(/\.tsx$/, "");
    if (MATERIAL_REQUIRED.has(stem)) continue;
    const src = readFileSync(p, "utf8");
    if (!new RegExp(`export const ${stem}\\s*:\\s*React\\.FC\\s*=`).test(src)) continue;
    const rel = relative(demosDir, p).replace(/\.tsx$/, "").split(sep).join("/");
    const [category, slug] = rel.split("/");
    if (DISABLED_SLUGS.has(slug)) continue;
    const m = DUR_PAT.exec(src);
    let durExport = m?.[1];
    let duration = durExport ? evalStaticDuration(src, m?.[2]) : 0;
    let needDurImport = Boolean(durExport && !duration);
    let durationSource = "export";
    if (!durExport) {
      duration = cardMdFrames(category, slug); durationSource = "card";
      if (!duration) { duration = libDurFrames(slug); durationSource = "gallery"; }
      if (!duration) {
        const im = /^const ([A-Z0-9_]*(?:DUR|TOTAL|_END|FRAMES)[A-Z0-9_]*)\s*=\s*(\d+)\s*;/m.exec(src);
        if (im) { duration = Number(im[2]); durationSource = "inline"; }
      }
      if (!duration) { duration = 150; durationSource = "default"; }
    }
    demos.push({ stem, durExport, needDurImport, duration, durationSource, rel, category, slug });
  }
};
walkDemos(demosDir);
{
  const dupes = demos.map((d) => d.stem).filter((s, i, a) => a.indexOf(s) !== i);
  if (dupes.length) throw new Error(`demo 组件名重复（卡 id 用组件名，必须唯一）：${[...new Set(dupes)].join(", ")}`);
}
const fallbackDurImports = demos
  .map((d, i) => (d.needDurImport ? `import { ${d.durExport} as d${i} } from "@demos/${d.rel}";` : ""))
  .filter(Boolean)
  .join("\n");
writeIfChanged(
  join(wb, "src/cards/demo-index.ts"),
  banner +
    'import type React from "react";\n' +
    'import { lazyDemoComponent } from "./lazyCard";\n' +
    (fallbackDurImports ? fallbackDurImports + "\n" : "") +
    `\nexport type DemoModule = {
  stem: string;
  slug: string;
  component: React.ComponentType<Record<string, unknown>>;
  duration: number;
  /** 时长来源：export=demo 自己导出 / card=镜头卡 md / gallery=画廊 / inline=文件内常量 / default=缺省 150f */
  durationSource: "export" | "card" | "gallery" | "inline" | "default";
};

export const DEMO_MODULES: DemoModule[] = [
` +
    demos
      .map((d, i) => `  { stem: "${d.stem}", slug: "${d.slug}", component: lazyDemoComponent(() => import("@demos/${d.rel}"), "${d.stem}"), duration: ${d.needDurImport ? `d${i}` : d.duration}, durationSource: "${d.durationSource}" },`)
      .join("\n") +
    "\n];\n",
);

// —— 冻结的旧工程兼容索引：不参与 demos / meta / 素材库计数 ——
const legacyDir = join(demosDir, "_legacy");
const legacy = JSON.parse(readFileSync(join(legacyDir, "manifest.json"), "utf8")).cards;
const legacyStems = new Set();
for (const card of legacy) {
  if (!/^\w+$/.test(card.stem) || !/^[a-z0-9-]+\/[a-z0-9-]+\/\w+$/.test(card.path)
      || !Number.isInteger(card.duration) || card.duration < 2 || legacyStems.has(card.stem))
    throw new Error(`invalid legacy demo definition: ${card.stem}`);
  const src = readFileSync(join(legacyDir, `${card.path}.tsx`), "utf8");
  if (!new RegExp(`export const ${card.stem}\\s*:\\s*React\\.FC\\s*=`).test(src))
    throw new Error(`legacy demo export missing: ${card.stem}`);
  legacyStems.add(card.stem);
}
writeIfChanged(
  join(wb, "src/cards/legacy-index.ts"),
  banner +
    'import type React from "react";\n' +
    'import { lazyDemoComponent } from "./lazyCard";\n' +
    `\nexport const LEGACY_DEMO_MODULES: {
  stem: string; name: string; nameEn?: string; category: string; duration: number;
  component: React.ComponentType<Record<string, unknown>>;
}[] = [\n` +
    legacy.map((c) => `  { ...${JSON.stringify({ stem: c.stem, name: c.name, nameEn: c.nameEn, category: c.category, duration: c.duration })}, component: lazyDemoComponent(() => import("@demos/_legacy/${c.path}"), "${c.stem}") },`).join("\n") +
    "\n];\n",
);

// —— demo 元数据：画廊 library.json（分类 / 一句话 / 式）+ translations.js（中文名）——
let lib = { cards: [], categories: {} };
try { lib = JSON.parse(readFileSync(join(repo, "gallery/api/library.json"), "utf8")); } catch { console.warn("gen-index: 读不到 gallery/api/library.json，demo 用英文名"); }
let i18n = { cardsZh: {}, stylesZh: {} };
try {
  const win = {};
  new Function("window", readFileSync(join(repo, "gallery/translations.js"), "utf8"))(win);
  i18n = win.GALLERY_I18N ?? i18n;
} catch { console.warn("gen-index: 读不到 gallery/translations.js，demo 用英文名"); }
const cardBySlug = new Map(lib.cards.map((c) => [c.name, c]));
const mediaDir = join(repo, "gallery/media");
const filesPerSlug = new Map();
for (const d of demos) filesPerSlug.set(d.slug, (filesPerSlug.get(d.slug) ?? 0) + 1);
// 固化后缀变体 Demo 到画廊 style.key 的映射（原本仅存于 shot-polish/final-notes/*.json）
const STEM_TO_STYLE_KEY = {
  AxisRescaleShockV2: "axis-rescale-shock",
  CrashImpactReal: "crash-zoom-punch",
  CrashZoomReal: "crash-zoom-punch",
  CursorCastEnsemble: "cast-ensemble",
  DiagramCascadeBuild: "diagram-cascade",
  FreezeAnnotateReal: "freeze-annotate",
  IconFlipBloomLogo: "icon-flip-bloom",
  InputMorphsIntoLogo: "input-morph-assemble",
  LetterformDriftAssembly: "drift-assembly",
  MultiplaneReal: "multiplane",
  OscilloscopeStreamV2: "oscilloscope-stream",
  PanelToCanvasMaterialize: "panel-to-canvas",
  PortalWipeV2: "mask-wipe",
  RisoMisregistrationHit: "misregistration-hit",
  SheenSweepRetry: "sheen-sweep",
  SpotlightSweepReveal: "spotlight-sweep",
  TypewriterErrorRetype: "error-retype",
  UnitDotSwarmRegroupV2: "unit-dot-swarm-regroup",
  WhipBrakeReal: "whip-pan",
};
for (const d of demos) {
  const card = cardBySlug.get(d.slug);
  const styles = card?.styles ?? [];
  const mappedKey = STEM_TO_STYLE_KEY[d.stem];
  let style = (mappedKey && styles.find((s) => s.key === mappedKey)) || styles.find((s) => norm(s.key) === norm(d.stem));
  if (!style && styles.length === 1 && filesPerSlug.get(d.slug) === 1) style = styles[0];
  const cardZh = i18n.cardsZh?.[d.slug] ?? d.slug;
  const name = style ? (i18n.stylesZh?.[style.key] ?? style.key) : `${cardZh} · ${d.stem}`;
  const nameEn = style ? style.key : `${d.slug} · ${d.stem}`;
  const summaryEn = (style && i18n.stylesEn?.[style.key]) || i18n.cardsEn?.[d.slug] || undefined;
  const catKey = card?.category ?? d.category;
  const preview = style && existsSync(join(mediaDir, `${style.key}.mp4`)) ? `${style.key}.mp4` : undefined;
  meta[d.stem] = {
    name,
    nameEn,
    card: cardZh,
    category: lib.categories?.[catKey]?.zh ?? catKey,
    categoryKey: catKey,
    styleKey: style?.key,
    preview,
    summary: style?.description ?? card?.summary,
    summaryEn,
  };
}
const catOrder = Object.keys(lib.categories ?? {});
const categoryEn = Object.fromEntries(
  [...new Set(demos.map((d) => meta[d.stem].categoryKey))].map((k) => [lib.categories?.[k]?.zh ?? k, lib.categories?.[k]?.en ?? k]),
);
const categories = [...new Set(demos.map((d) => meta[d.stem].categoryKey))]
  .sort((a, b) => (catOrder.indexOf(a) + 1 || 99) - (catOrder.indexOf(b) + 1 || 99))
  .map((k) => lib.categories?.[k]?.zh ?? k);
const ruAll = {};
const ruDir = join(wb, "i18n/ru");
if (existsSync(ruDir))
  for (const f of readdirClean(ruDir).filter((n) => !isJunkFile(n) && n.endsWith(".json")).sort())
    Object.assign(ruAll, JSON.parse(readFileSync(join(ruDir, f), "utf8")));
const ruUsed = new Set(categories);
for (const m of Object.values(meta)) {
  ruUsed.add(m.name).add(m.card);
  if (m.summary) ruUsed.add(m.summary);
}
for (const card of legacy) ruUsed.add(card.name).add(card.category);
const textRu = Object.fromEntries(Object.entries(ruAll).filter(([zh]) => ruUsed.has(zh)));
writeIfChanged(
  join(wb, "src/cards/demoMeta.ts"),
  banner +
    "// demo 组件名 → 中文名 / 所属镜头卡 / 画廊分类 / 预览视频（gallery/media 本地已拉取时）/ 一句话\n" +
    `export type DemoMeta = { name: string; nameEn: string; card: string; category: string; categoryKey: string; styleKey?: string; preview?: string; summary?: string; summaryEn?: string };\n` +
    `export const DEMO_META: Record<string, DemoMeta> = ${JSON.stringify(meta, null, 2)};\n\n` +
    `/** 画廊分类（中文，按画廊顺序），只含有 demo 的分类 */\nexport const DEMO_CATEGORIES: string[] = ${JSON.stringify(categories)};\n` +
    `/** 分类中文名 → 英文名（i18n 词典合并用，英文界面按此显示分类） */\nexport const DEMO_CATEGORY_EN: Record<string, string> = ${JSON.stringify(categoryEn)};\n` +
    `/** 中文原文 → 俄文（demo 卡名 / 分类 / 一句话，来自 workbench/i18n/ru/*.json，俄文界面按此显示） */\nexport const DEMO_TEXT_RU: Record<string, string> = ${JSON.stringify(textRu, null, 2)};\n`,
);
}

// —— 素材清单：扫描 public/（成片工程素材经符号链接接入；cardpreviews / bgmlib 单列）——
const KIND = {
  ".mp4": "video", ".webm": "video", ".mov": "video",
  ".png": "image", ".jpg": "image", ".jpeg": "image", ".webp": "image", ".gif": "image", ".svg": "image",
  ".wav": "audio", ".mp3": "audio", ".m4a": "audio", ".aac": "audio", ".ogg": "audio", ".flac": "audio",
};
const SKIP_TOP = new Set(["cardpreviews", "bgmlib", "legacy-textures"]);
const media = [];
const walk = (dir, rel) => {
  let ents;
  try { ents = readdirClean(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents.sort((a, b) => a.name.localeCompare(b.name))) {
    if (isJunkFile(e.name) || e.name.startsWith(".")) continue;
    const p = join(dir, e.name);
    const r = rel ? `${rel}/${e.name}` : e.name;
    let st;
    try { st = statSync(p); } catch (err) { console.warn(`gen-index: 跳过无法读取的素材链接 ${r} (${err.code ?? err.message})`); continue; }
    if (st.isDirectory()) { if (!rel && SKIP_TOP.has(e.name)) continue; walk(p, r); }
    else {
      const kind = KIND[extname(e.name).toLowerCase()];
      if (kind) media.push({ file: r, dir: rel, name: e.name, kind });
    }
  }
};
walk(publicDir, "");
const listAudio = (sub) => {
  const out = [];
  const base = join(publicDir, sub);
  if (!existsSync(base)) return out;
  const push = (rel, cat) => {
    const name = rel.split("/").pop();
    if (KIND[extname(name).toLowerCase()] === "audio") out.push({ file: `${sub}/${rel}`, cat, name: name.replace(/\.[^.]+$/, "") });
  };
  for (const e of readdirClean(base, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (isJunkFile(e.name) || e.name.startsWith(".")) continue;
    let isDir = false;
    try { isDir = statSync(join(base, e.name)).isDirectory(); } catch { continue; }
    if (isDir) {
      for (const f of readdirClean(join(base, e.name)).sort()) if (!isJunkFile(f) && !f.startsWith(".")) push(`${e.name}/${f}`, e.name);
    } else push(e.name, "");
  }
  return out;
};
const bgmLib = listAudio("bgmlib");
writeIfChanged(
  join(wb, "src/mediaManifest.ts"),
  banner +
    "// 成片工程 public/ 素材清单：按本机 public/ 下的链接扫描生成（不进库）\n" +
    'export type MediaItem = { file: string; dir: string; name: string; kind: "video" | "image" | "audio" };\n' +
    `export const MEDIA_ITEMS: MediaItem[] = ${JSON.stringify(media, null, 2)};\n\n` +
    "export type LibAudio = { file: string; cat: string; name: string };\n" +
    "/** 仓库 BGM 备选 assets/audio/bgm/（public/bgmlib 链接） */\n" +
    `export const BGM_LIB: LibAudio[] = ${JSON.stringify(bgmLib, null, 2)};\n`,
);

// —— 已链接成片工程元数据 ——
const projLink = join(wb, "proj");
const projLinked = existsSync(projLink);
let projDir = "";
if (projLinked) {
  try { projDir = resolveProjectRoot(realpathSync(projLink)); } catch { projDir = ""; }
}
const manifestPath = filmManifestPath(projLink);
const hasManifest = Boolean(manifestPath);
writeIfChanged(
  join(wb, "src/projMeta.ts"),
  banner +
    "// 已链接的成片工程：按本机 proj 链接生成（不进库）\n" +
    `export const PROJ_LINKED = ${projLinked};\n` +
    `/** 成片工程根目录（src/ 的上级；未链接为空） */\nexport const PROJ_DIR = ${JSON.stringify(projDir)};\n` +
    `export const PROJ_HAS_MANIFEST = ${hasManifest};\n` +
    `export const PROJ_LIBRARY_ID: string | null = ${JSON.stringify(activeFilmId(wb))};\n`,
);

const srcCount = demos.reduce((a, d) => ((a[d.durationSource] = (a[d.durationSource] ?? 0) + 1), a), {});
console.log(
  `gen-index: ${demos.length} 张 demo 卡（${Object.values(meta).filter((m) => m.preview).length} 张有预览视频；时长来源 ${JSON.stringify(srcCount)}）` +
    `, ${media.length} 个工程素材（含项目音频）, BGM ${bgmLib.length}` +
    `, 成片工程 ${projLinked ? `${projDir}${hasManifest ? "" : "（无 workbench.ts 清单）"}` : "未链接"}`,
);
