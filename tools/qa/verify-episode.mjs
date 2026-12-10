#!/usr/bin/env node
/**
 * tools/qa/verify-episode.mjs
 *
 * 单集零 node_modules 编译、词元对账与智能关键帧批量抽检工具（100% 复用内置盘 workbench 依赖）：
 * 1) 零依赖 TypeScript 严格检查：在内置盘热缓存生成临时 tsconfig，显式将 react / remotion / @types
 *    映射至 /Users/mr-jian/event-media-v3/workbench/node_modules，单集工程无需安装 node_modules；
 * 2) 校验单集 src/narration.workbench.ts 镜像副本与底座 tools/narration/workbench-adapter.ts 哈希一致；
 * 3) 静态扫描 Shot*.tsx 中的 cue() / scopedCue() 查询词元，核验是否在 cueMap.ts 中真实命中（防错别字回退兜底帧）；
 * 4) 单 Chromium 实例批量关键帧抽检（可选 --no-stills 跳过）：自动识别 3D 翻转镜头并在 0.7 * dur 立体斜态采样，
 *    避开 0.5 * dur 的 90° 侧立隐形死点；每次抽检前清空旧 out/qa/ 并在收尾自动清理 ._* 元数据残留。
 *
 * 用法：
 *   node tools/qa/verify-episode.mjs <选题目录或工程目录> [--no-stills] [--sync-adapter] [--comp Main]
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findCueFrameInTimeline } from '../cue-sync/build-cues.mjs';
import { ensureHotDir } from '../shared/cache-paths.mjs';
import { isJunkFile, purgeJunkFiles, readdirClean, writeFileAtomic } from '../shared/fs-clean.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '../..');
export const WORKBENCH_ROOT = path.join(REPO_ROOT, 'workbench');
export const WORKBENCH_TSC_BIN = path.join(WORKBENCH_ROOT, 'node_modules', '.bin', 'tsc');
export const ADAPTER_SSOT_PATH = path.join(REPO_ROOT, 'tools', 'narration', 'workbench-adapter.ts');

const sha256File = (filePath) => createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
const PLACEHOLDER_TOKEN_RE = /\[(?:Insert\s+Date|TBD|XX)\]\s*%?/i;

function stripJsComments(code) {
  return String(code || '').replace(
    /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
    (m, lit) => (lit ? lit : ''),
  );
}

function parseCueMapJsonBlock(code, varName) {
  const marker = `export const ${varName}`;
  const idx = code.indexOf(marker);
  if (idx < 0) return null;
  const eqIdx = code.indexOf('=', idx);
  if (eqIdx < 0) return null;
  const braceStart = code.indexOf('{', eqIdx);
  if (braceStart < 0) return null;
  let depth = 0;
  let inStr = false;
  let strCh = '';
  let esc = false;
  for (let i = braceStart; i < code.length; i++) {
    const ch = code[i];
    if (inStr) {
      if (esc) {
        esc = false;
      } else if (ch === '\\') {
        esc = true;
      } else if (ch === strCh) {
        inStr = false;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      inStr = true;
      strCh = ch;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(code.slice(braceStart, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/**
 * 扫描单集工程 srcDir 下的 cue() / scopedCue() 调用词元与未替换占位符
 */
export function scanEpisodeCueTokens(srcDir) {
  const blockers = [];
  const warnings = [];
  if (!fs.existsSync(srcDir)) {
    return { checkedQueries: 0, missedQueries: [], blockers, warnings };
  }

  const cueMapPath = path.join(srcDir, 'cueMap.ts');
  let shotsMap = null;
  let aliasesMap = {};
  if (fs.existsSync(cueMapPath)) {
    const cueMapCode = fs.readFileSync(cueMapPath, 'utf8');
    shotsMap = parseCueMapJsonBlock(cueMapCode, 'CUE_WORDS');
    aliasesMap = parseCueMapJsonBlock(cueMapCode, 'CUE_ALIASES') || {};
  }

  const files = [];
  const walk = (dir) => {
    for (const ent of readdirClean(dir, { withFileTypes: true })) {
      if (ent.name.startsWith('.') || ent.name === 'node_modules' || isJunkFile(ent.name)) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/i.test(ent.name) && ent.name !== 'cueMap.ts') files.push(full);
    }
  };
  walk(srcDir);

  let checkedQueries = 0;
  const missedQueries = [];

  for (const file of files) {
    const raw = fs.readFileSync(file, 'utf8');
    const clean = stripJsComments(raw);
    const rel = path.relative(srcDir, file);

    const ph = clean.match(PLACEHOLDER_TOKEN_RE);
    if (ph) {
      blockers.push(`代码包含未替换的占位符 "${ph[0]}"（命中：${rel}）`);
    }

    if (!shotsMap) continue;

    // 1) 直接调用：cue('S04', '821Wh') / cueRange('S04', '756Wh', '821Wh')
    const directCueRe = /\bcue(?:Range)?\s*\(\s*['"`]([^'"`]+)['"`]\s*,\s*['"`]([^'"`]+)['"`]/g;
    let m;
    while ((m = directCueRe.exec(clean)) !== null) {
      const shotId = m[1];
      const query = m[2];
      checkedQueries += 1;
      const timeline = shotsMap[shotId];
      if (!timeline) {
        warnings.push(`${rel}: cue('${shotId}', '${query}') 引用的母分镜 ID "${shotId}" 不在 cueMap.ts 中`);
        missedQueries.push({ file: rel, shotId, query });
        continue;
      }
      const SENTINEL = -999999;
      const hitFrame = findCueFrameInTimeline(timeline, query, {
        aliases: aliasesMap[shotId] || [],
        fallback: SENTINEL,
      });
      if (hitFrame === SENTINEL) {
        warnings.push(`${rel}: cue('${shotId}', '${query}') 未在词轴命中，将退回兜底帧`);
        missedQueries.push({ file: rel, shotId, query });
      }
    }

    // 2) scopedCue 绑定调用：const cueB = scopedCue('S04', ...) -> cueB('821Wh')
    const scopedBindRe = /\b(?:const|let)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*scopedCue\s*\(\s*['"`]([^'"`]+)['"`]/g;
    let sb;
    while ((sb = scopedBindRe.exec(clean)) !== null) {
      const fnVar = sb[1];
      const parentId = sb[2];
      const callRe = new RegExp(`\\b${fnVar}(?:\\.range)?\\s*\\(\\s*['"\`]([^'"\`]+)['"\`]`, 'g');
      let cm;
      while ((cm = callRe.exec(clean)) !== null) {
        const query = cm[1];
        checkedQueries += 1;
        const timeline = shotsMap[parentId];
        if (!timeline) {
          warnings.push(`${rel}: ${fnVar}('${query}') 绑定的母分镜 "${parentId}" 不在 cueMap.ts 中`);
          missedQueries.push({ file: rel, shotId: parentId, query });
          continue;
        }
        const SENTINEL = -999999;
        const hitFrame = findCueFrameInTimeline(timeline, query, {
          aliases: aliasesMap[parentId] || [],
          fallback: SENTINEL,
        });
        if (hitFrame === SENTINEL) {
          warnings.push(`${rel}: ${fnVar}('${query}')（母分镜 ${parentId}）未在词轴命中，将退回兜底帧`);
          missedQueries.push({ file: rel, shotId: parentId, query });
        }
      }
    }
  }

  return { checkedQueries, missedQueries, blockers, warnings };
}

/** 解析传入路径为 { topicDir, projectDir, srcDir } */
export function resolveEpisodePaths(inputDir) {
  const abs = path.resolve(inputDir);
  if (!fs.existsSync(abs)) {
    throw new Error(`找不到目标目录：${abs}`);
  }
  if (fs.existsSync(path.join(abs, '工程', 'src'))) {
    return {
      topicDir: abs,
      projectDir: path.join(abs, '工程'),
      srcDir: path.join(abs, '工程', 'src'),
    };
  }
  if (fs.existsSync(path.join(abs, 'src'))) {
    const parent = path.dirname(abs);
    const isTopicChild = path.basename(abs) === '工程' && fs.existsSync(path.join(parent, '文案'));
    return {
      topicDir: isTopicChild ? parent : null,
      projectDir: abs,
      srcDir: path.join(abs, 'src'),
    };
  }
  return {
    topicDir: null,
    projectDir: path.dirname(abs),
    srcDir: abs,
  };
}

/**
 * 构建指向内置盘 workbench/node_modules 的零依赖临时 tsconfig.json
 */
export function buildZeroDepTsconfig(srcDir) {
  const absSrc = path.resolve(srcDir);
  const wbNodeModules = path.join(WORKBENCH_ROOT, 'node_modules');
  return {
    compilerOptions: {
      target: 'ES2022',
      lib: ['ES2022', 'DOM', 'DOM.Iterable'],
      module: 'ESNext',
      moduleResolution: 'bundler',
      allowImportingTsExtensions: true,
      resolveJsonModule: true,
      esModuleInterop: true,
      isolatedModules: true,
      moduleDetection: 'force',
      jsx: 'react-jsx',
      strict: true,
      skipLibCheck: true,
      noEmit: true,
      preserveSymlinks: true,
      baseUrl: WORKBENCH_ROOT,
      typeRoots: [path.join(wbNodeModules, '@types')],
      paths: {
        '*': ['./node_modules/*'],
        react: ['./node_modules/@types/react/index.d.ts'],
        'react/jsx-runtime': ['./node_modules/@types/react/jsx-runtime.d.ts'],
        'react/jsx-dev-runtime': ['./node_modules/@types/react/jsx-dev-runtime.d.ts'],
        'react-dom': ['./node_modules/@types/react-dom/index.d.ts'],
        'react-dom/*': ['./node_modules/@types/react-dom/*'],
        three: ['./node_modules/@types/three/index.d.ts'],
        'three/*': ['./node_modules/@types/three/*'],
      },
    },
    include: [
      path.join(absSrc, '**/*.ts'),
      path.join(absSrc, '**/*.tsx'),
    ],
    exclude: [
      path.join(absSrc, '**/__tests__/**'),
      path.join(absSrc, '**/*.test.ts'),
      path.join(absSrc, '**/*.test.tsx'),
    ],
  };
}

/**
 * 调用内置盘 workbench/node_modules/.bin/tsc 对零 node_modules 的 srcDir 执行严格类型检查
 */
export function runZeroDepTypecheck(srcDir) {
  if (!fs.existsSync(WORKBENCH_TSC_BIN)) {
    throw new Error(`找不到内置盘 TypeScript 编译器：${WORKBENCH_TSC_BIN}`);
  }
  const verifyCacheDir = ensureHotDir('verify');
  const hash = createHash('sha1').update(path.resolve(srcDir)).digest('hex').slice(0, 12);
  const tsconfigPath = path.join(verifyCacheDir, `tsconfig.verify.${hash}.json`);
  const cfg = buildZeroDepTsconfig(srcDir);
  writeFileAtomic(tsconfigPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8');

  try {
    const res = spawnSync(process.execPath, [WORKBENCH_TSC_BIN, '--noEmit', '--pretty', 'false', '-p', tsconfigPath], {
      cwd: WORKBENCH_ROOT,
      encoding: 'utf8',
    });
    const output = `${res.stdout || ''}\n${res.stderr || ''}`.trim();
    const errors = output
      ? output
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
      : [];
    return {
      ok: res.status === 0,
      exitCode: res.status ?? 1,
      tsconfigPath,
      errors,
    };
  } finally {
    try {
      fs.rmSync(tsconfigPath, { force: true });
    } catch {
      // ignore cleanup error
    }
  }
}

/**
 * 计算某个分镜/子分镜的最佳关键帧采样偏移：
 * - 若镜头代码含 CSS 3D 翻转（rotateY / preserve-3d / backfaceVisibility），统一采 0.7 * dur 立体斜态，
 *   严禁采 0.5 * dur（90° 侧立隐形死点）；
 * - 若带有 shotRole，则按职责差异化选帧（evidence_doc 0.78 / bridge_data 0.68 / mechanism_canvas 0.70 / evidence_video 0.50）；
 * - 普通镜头采 0.62 * dur（入场动效全部落定、退场淡出尚未开始的稳定阅读帧）。
 */
export function pickSmartKeyframeOffset(durationInFrames, shotCode = '', shotRole = '') {
  const dur = Math.max(1, Math.round(Number(durationInFrames) || 1));
  if (dur <= 2) return 0;
  const is3dFlip = /\brotateY\s*\(|preserve-3d|backfaceVisibility/i.test(String(shotCode || ''));
  let ratio = 0.62;
  if (is3dFlip) {
    ratio = 0.7;
  } else if (shotRole === 'evidence_doc') {
    ratio = 0.78;
  } else if (shotRole === 'bridge_data') {
    ratio = 0.68;
  } else if (shotRole === 'mechanism_canvas') {
    ratio = 0.7;
  } else if (shotRole === 'evidence_video') {
    ratio = 0.5;
  }
  return Math.max(1, Math.min(dur - 2, Math.round(dur * ratio)));
}

/**
 * 构建子分镜优先的关键帧抽检计划：若 asset-coverage.json 含子分镜元数据，按子镜粒度全覆盖抽帧（绝不漏检子镜）；
 * 否则回退到 narration.generated.json 的母分镜列表。
 */
export function buildSubShotSamplePlan(narrationPlan, assetCoverage, allTsxCode = [], maxDurationInFrames = Infinity) {
  const fps = Number(narrationPlan?.fps) > 0 ? Number(narrationPlan.fps) : 30;
  const parentShots = Array.isArray(narrationPlan?.shots) ? narrationPlan.shots : [];
  const covSegments = Array.isArray(assetCoverage?.segments) ? assetCoverage.segments : [];
  const hasSubShots = covSegments.some((s) => Boolean(s?.shotRole || s?.parentShotId));
  const maxFrame = Number.isFinite(maxDurationInFrames) ? Math.max(0, maxDurationInFrames - 1) : Infinity;

  const findCode = (id) => {
    const rawId = String(id || '').trim().toUpperCase().replace(/[-_]/g, '');
    const stripped = rawId.replace(/^S0*/, '');
    const candidates = new Set([rawId, `SHOT${stripped}`, `SHOT0${stripped}`, `S${stripped}`, `S0${stripped}`]);
    return allTsxCode.find((f) => candidates.has(f.baseNorm))?.code || '';
  };

  if (hasSubShots && covSegments.length > 0) {
    const parentById = new Map(parentShots.map((p) => [String(p.id || '').toUpperCase(), p]));
    const parentCursor = new Map();
    let globalCursor = 0;
    const out = [];
    for (const seg of covSegments) {
      const dur = Math.max(1, Math.round((Number(seg?.durationSec) || 1) * fps));
      const pid = String(seg?.parentShotId || '').trim().toUpperCase();
      let from = globalCursor;
      if (pid && parentById.has(pid)) {
        const p = parentById.get(pid);
        const cur = parentCursor.has(pid) ? parentCursor.get(pid) : Number(p.from) || 0;
        from = cur;
        parentCursor.set(pid, cur + dur);
        globalCursor = Math.max(globalCursor, cur + dur);
      } else {
        globalCursor += dur;
      }
      const offset = pickSmartKeyframeOffset(dur, findCode(seg.id), seg?.shotRole || '');
      const absFrame = Math.min(maxFrame, Math.max(0, from + offset));
      out.push({ label: seg.id || 'sub', frame: absFrame, shotRole: seg?.shotRole || '' });
    }
    return out;
  }

  return parentShots.map((s) => {
    const offset = pickSmartKeyframeOffset(s.duration, findCode(s.id), s.shotRole || '');
    const absFrame = Math.min(maxFrame, Math.max(0, (Number(s.from) || 0) + offset));
    return { label: s.id, frame: absFrame, shotRole: s.shotRole || '' };
  });
}

function checkAdapterMirror(srcDir, syncAdapter = false) {
  const mirrorPath = path.join(srcDir, 'narration.workbench.ts');
  if (!fs.existsSync(mirrorPath) || !fs.existsSync(ADAPTER_SSOT_PATH)) {
    return { present: false, ok: true, synced: false };
  }
  const ssotHash = sha256File(ADAPTER_SSOT_PATH);
  const mirrorHash = sha256File(mirrorPath);
  if (ssotHash === mirrorHash) {
    return { present: true, ok: true, synced: false };
  }
  if (syncAdapter) {
    writeFileAtomic(mirrorPath, fs.readFileSync(ADAPTER_SSOT_PATH, 'utf8'), 'utf8');
    return { present: true, ok: true, synced: true };
  }
  return {
    present: true,
    ok: false,
    synced: false,
    reason: 'src/narration.workbench.ts 与内置盘底座 tools/narration/workbench-adapter.ts 哈希不一致（请重跑 prepare.mjs 或追加 --sync-adapter）',
  };
}

function findEntryPoint(srcDir) {
  for (const name of ['index.ts', 'index.tsx', 'Root.tsx']) {
    const p = path.join(srcDir, name);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

async function renderEpisodeKeyframes({ projectDir, srcDir, compositionId = 'Main' }) {
  const entryPoint = findEntryPoint(srcDir);
  if (!entryPoint) {
    return { skipped: true, reason: '未找到 src/index.ts(x) 入口文件' };
  }
  const req = createRequire(path.join(WORKBENCH_ROOT, 'package.json'));
  const { bundle } = req('@remotion/bundler');
  const { openBrowser, renderStill, selectComposition } = req('@remotion/renderer');

  const outQaDir = path.join(projectDir, 'out', 'qa');
  fs.rmSync(outQaDir, { recursive: true, force: true });
  fs.mkdirSync(outQaDir, { recursive: true });

  const publicDir = path.join(projectDir, 'public');
  const tempPublic = path.join(ensureHotDir('verify'), `pub-${process.pid}-${Date.now()}`);
  fs.mkdirSync(tempPublic, { recursive: true });
  if (fs.existsSync(publicDir)) {
    fs.cpSync(publicDir, tempPublic, {
      recursive: true,
      dereference: true,
      filter: (src) => !isJunkFile(path.basename(src)),
    });
  }

  const wbModules = path.join(WORKBENCH_ROOT, 'node_modules');
  let serveUrl = null;
  let browser = null;
  try {
    serveUrl = await bundle({
      entryPoint,
      publicDir: tempPublic,
      webpackOverride: (config) => ({
        ...config,
        resolve: {
          ...config.resolve,
          symlinks: false,
          modules: [wbModules, ...(config.resolve?.modules ?? ['node_modules'])],
        },
      }),
    });

    browser = typeof openBrowser === 'function' ? await openBrowser('chrome', { chromiumOptions: { gl: 'angle' } }) : null;
    const composition = await selectComposition({
      serveUrl,
      id: compositionId,
      inputProps: {},
      ...(browser ? { puppeteerInstance: browser } : {}),
    });

    const narPath = path.join(srcDir, 'narration.generated.json');
    const allTsxCode = [];
    const walkSrc = (dir) => {
      for (const ent of readdirClean(dir, { withFileTypes: true })) {
        if (ent.name.startsWith('.') || ent.name === 'node_modules' || isJunkFile(ent.name)) continue;
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          if (dir === srcDir && (ent.name === 'lib' || ent.name === 'helpers')) continue;
          walkSrc(full);
        } else if (/\.(tsx|ts)$/i.test(ent.name)) {
          allTsxCode.push({
            name: ent.name,
            baseNorm: path.basename(ent.name, path.extname(ent.name)).toUpperCase().replace(/[-_]/g, ''),
            code: fs.readFileSync(full, 'utf8'),
          });
        }
      }
    };
    walkSrc(srcDir);

    let sampleFrames = [];
    if (fs.existsSync(narPath)) {
      const nar = JSON.parse(fs.readFileSync(narPath, 'utf8'));
      const covPath = path.join(path.dirname(projectDir), '素材', 'asset-coverage.json');
      let coverage = null;
      if (fs.existsSync(covPath)) {
        try { coverage = JSON.parse(fs.readFileSync(covPath, 'utf8')); } catch { /* ignore */ }
      }
      sampleFrames = buildSubShotSamplePlan(nar, coverage, allTsxCode, composition.durationInFrames);
    }
    if (sampleFrames.length === 0) {
      const maxF = Math.max(0, composition.durationInFrames - 1);
      sampleFrames = [0.15, 0.4, 0.7, 0.9].map((r, idx) => ({
        label: `sample${idx + 1}`,
        frame: Math.min(maxF, Math.round(maxF * r)),
      }));
    }

    const rendered = [];
    for (const item of sampleFrames) {
      const outFile = path.join(outQaDir, `${item.label}-f${item.frame}.png`);
      await renderStill({
        composition,
        serveUrl,
        output: outFile,
        frame: item.frame,
        imageFormat: 'png',
        ...(browser ? { puppeteerInstance: browser } : { chromiumOptions: { gl: 'angle' } }),
      });
      rendered.push({ label: item.label, frame: item.frame, file: outFile });
    }
    return { skipped: false, count: rendered.length, outQaDir, rendered };
  } finally {
    if (browser) {
      try { await browser.close({ silent: false }); } catch { /* ignore */ }
    }
    if (serveUrl) {
      fs.rmSync(serveUrl, { recursive: true, force: true });
    }
    fs.rmSync(tempPublic, { recursive: true, force: true });
  }
}

export async function verifyEpisode(targetDir, options = {}) {
  const { topicDir, projectDir, srcDir } = resolveEpisodePaths(targetDir);
  const blockers = [];
  const warnings = [];

  if (fs.existsSync(path.join(projectDir, 'node_modules')) && projectDir !== WORKBENCH_ROOT && projectDir !== REPO_ROOT) {
    warnings.push(`单集工程目录存在冗余 node_modules（${path.join(projectDir, 'node_modules')}），建议删除以保持零依赖轻量结构`);
  }

  const adapterCheck = checkAdapterMirror(srcDir, Boolean(options.syncAdapter));
  if (!adapterCheck.ok && adapterCheck.reason) {
    blockers.push(adapterCheck.reason);
  }

  const tscRes = runZeroDepTypecheck(srcDir);
  if (!tscRes.ok) {
    for (const err of tscRes.errors.slice(0, 25)) {
      blockers.push(`TS 编译错误：${err}`);
    }
  }

  const cueScan = scanEpisodeCueTokens(srcDir);
  warnings.push(...cueScan.warnings);
  blockers.push(...cueScan.blockers);

  let stills = { skipped: true, reason: '--no-stills 已跳过静帧渲染' };
  if (!options.noStills && blockers.length === 0) {
    stills = await renderEpisodeKeyframes({
      projectDir,
      srcDir,
      compositionId: options.compositionId || 'Main',
    });
  }

  const cleanTarget = topicDir || projectDir;
  const cleaned = purgeJunkFiles(cleanTarget);

  return {
    ok: blockers.length === 0,
    topicDir,
    projectDir,
    srcDir,
    blockers,
    warnings,
    checks: {
      adapterMirror: adapterCheck,
      typecheck: { ok: tscRes.ok, errorCount: tscRes.errors.length },
      cueScan,
      stills,
      junkCleaned: cleaned.removedCount,
    },
  };
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const args = process.argv.slice(2);
  let target = '';
  let compositionId = 'Main';
  let noStills = false;
  let syncAdapter = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--no-stills') noStills = true;
    else if (a === '--sync-adapter') syncAdapter = true;
    else if ((a === '--topic' || a === '--project') && args[i + 1]) target = args[++i];
    else if ((a === '--comp' || a === '--composition') && args[i + 1]) compositionId = args[++i];
    else if (!a.startsWith('--') && !target) target = a;
  }
  if (!target) {
    console.error('用法：node tools/qa/verify-episode.mjs [--topic] <选题目录或工程目录> [--no-stills] [--sync-adapter] [--comp Main]');
    process.exit(2);
  }

  verifyEpisode(target, { noStills, syncAdapter, compositionId })
    .then((res) => {
      console.log(JSON.stringify(res, null, 2));
      if (!res.ok) process.exit(1);
    })
    .catch((err) => {
      console.error('[verify-episode] 失败：', err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
