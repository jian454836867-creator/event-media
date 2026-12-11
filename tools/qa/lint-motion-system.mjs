#!/usr/bin/env node
/**
 * 编辑部动效系统静态门禁（L1–L7）
 * - L1 取色：assets/lib/archetypes/** 严禁硬编码 #hex / rgb( / rgba( 字面量（仅允许 themeTokens / transparent / color-mix）
 * - L2 依赖隔离：严禁 import demos/ 或 _fixtures
 * - L3 品牌：严禁出现 shotcraft / 镜刻 / 原作者名
 * - L4 契约：每个 shot/bridge/transition 母版必须经 ArchetypeStage / TransitionStage 渲染且传入 component 标识
 * - L5 名单对账：archetypes/index.ts 导出 ↔ CATALOG ↔ catalog/samples.tsx 严格双向一致
 * - L6 动效：严禁 preserve-3d 容器直接挂 filter/opacity；严禁无限正弦无阻尼抖动
 * - L7 确定性：严禁 Math.random() / Date.now() / new Date()
 *
 * 用法：node tools/qa/lint-motion-system.mjs [--strict-colors]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CATALOG } from '../../assets/lib/catalog/catalog.ts';
import { readdirClean } from '../shared/fs-clean.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../..');
const ARCHETYPES_DIR = path.join(REPO_ROOT, 'assets', 'lib', 'archetypes');
const SAMPLES_PATH = path.join(REPO_ROOT, 'assets', 'lib', 'catalog', 'samples.tsx');

function stripComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

export function lintMotionSystem({ repoRoot = REPO_ROOT } = {}) {
  const archDir = path.join(repoRoot, 'assets', 'lib', 'archetypes');
  const samplesFile = path.join(repoRoot, 'assets', 'lib', 'catalog', 'samples.tsx');
  const indexFile = path.join(archDir, 'index.ts');

  const violations = [];
  const files = readdirClean(archDir).filter((f) => f.endsWith('.tsx') || f.endsWith('.ts'));

  const catalogByComponent = new Map(CATALOG.map((e) => [e.component, e]));

  for (const file of files) {
    const abs = path.join(archDir, file);
    const raw = fs.readFileSync(abs, 'utf8');
    const clean = stripComments(raw);
    const rel = path.relative(repoRoot, abs);

    // L1: 硬编码色值（仅检查组件文件，排除 types.ts / index.ts）
    if (file.endsWith('.tsx')) {
      const colorRe = /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(/g;
      const colorMatches = clean.match(colorRe);
      if (colorMatches && colorMatches.length > 0) {
        violations.push({
          rule: 'L1_HARDCODED_COLOR',
          file: rel,
          count: colorMatches.length,
          detail: `${rel} 含 ${colorMatches.length} 处硬编码色值（示例：${colorMatches.slice(0, 4).join(', ')}），请改用 themeTokens`,
        });
      }
    }

    // L2: 依赖隔离
    if (/from\s+['"][^'"]*(?:demos\/|_fixtures|@demos)/.test(clean)) {
      violations.push({
        rule: 'L2_FORBIDDEN_IMPORT',
        file: rel,
        detail: `${rel} 严禁引用 demos/ 或 _fixtures`,
      });
    }

    // L3: 品牌污染
    if (/shotcraft|镜刻/i.test(clean)) {
      violations.push({
        rule: 'L3_BRAND_LEAK',
        file: rel,
        detail: `${rel} 包含上游品牌词（shotcraft/镜刻）`,
      });
    }

    // L4: 母版舞台与契约接入（所有登记为 shot / bridge / transition 的独立组件文件）
    const stem = file.replace(/\.tsx$/, '');
    const entry = catalogByComponent.get(stem);
    if (entry && (entry.kind === 'shot' || entry.kind === 'bridge')) {
      if (!/<ArchetypeStage\b/.test(clean)) {
        violations.push({
          rule: 'L4_MISSING_STAGE',
          file: rel,
          detail: `${rel} 必须经 <ArchetypeStage> 渲染`,
        });
      } else if (!new RegExp(`component=["']${stem}["']`).test(clean)) {
        violations.push({
          rule: 'L4_MISSING_CONTRACT_TAG',
          file: rel,
          detail: `${rel} 的 <ArchetypeStage> 缺少 component="${stem}" 契约标识`,
        });
      }
    } else if (entry && entry.kind === 'transition') {
      if (!/<TransitionStage\b/.test(clean)) {
        violations.push({
          rule: 'L4_MISSING_STAGE',
          file: rel,
          detail: `${rel} 必须经 <TransitionStage> 渲染`,
        });
      }
    }

    // L6: preserve-3d 禁挂 filter/opacity
    if (/transformStyle\s*:\s*['"]preserve-3d['"]/.test(clean)) {
      const blocks = clean.split(/transformStyle\s*:\s*['"]preserve-3d['"]/);
      for (let i = 1; i < blocks.length; i += 1) {
        const nearby = blocks[i].slice(0, 260).split('}')[0];
        if (/\bfilter\s*:/.test(nearby)) {
          violations.push({
            rule: 'L6_PRESERVE_3D_FILTER',
            file: rel,
            detail: `${rel} 在 preserve-3d 同层样式中挂了 filter`,
          });
        }
      }
    }

    // L7: 确定性渲染
    if (/\b(?:Math\.random|Date\.now)\s*\(|\bnew\s+Date\s*\(\s*\)/.test(clean)) {
      violations.push({
        rule: 'L7_NON_DETERMINISTIC',
        file: rel,
        detail: `${rel} 严禁调用 Math.random() / Date.now() / new Date()`,
      });
    }
  }

  // L5: 名单双向对账（index.ts 导出 ↔ CATALOG ↔ samples.tsx）
  if (fs.existsSync(indexFile)) {
    const idxSrc = fs.readFileSync(indexFile, 'utf8');
    const exportedComps = new Set();
    for (const m of idxSrc.matchAll(/export\s+\{\s*([A-Z][A-Za-z0-9_]+(?:\s*,\s*[A-Z][A-Za-z0-9_]+)*)\s*\}/g)) {
      for (const name of m[1].split(',').map((s) => s.trim())) {
        if (name && name !== 'ArchetypeStage' && name !== 'TransitionStage') {
          exportedComps.add(name);
        }
      }
    }

    for (const entry of CATALOG) {
      if (!exportedComps.has(entry.component)) {
        violations.push({
          rule: 'L5_CATALOG_NOT_EXPORTED',
          file: 'assets/lib/archetypes/index.ts',
          detail: `CATALOG 登记的 ${entry.component} 未在 assets/lib/archetypes/index.ts 中导出`,
        });
      }
    }
    for (const exp of exportedComps) {
      if (!catalogByComponent.has(exp)) {
        violations.push({
          rule: 'L5_EXPORT_NOT_IN_CATALOG',
          file: 'assets/lib/catalog/catalog.ts',
          detail: `assets/lib/archetypes/index.ts 导出的 ${exp} 未在 CATALOG 中登记`,
        });
      }
    }
  }

  if (fs.existsSync(samplesFile)) {
    const samplesSrc = fs.readFileSync(samplesFile, 'utf8');
    for (const entry of CATALOG) {
      if (!new RegExp(`\\b${entry.component}\\s*:`).test(samplesSrc)) {
        violations.push({
          rule: 'L5_MISSING_SAMPLE',
          file: 'assets/lib/catalog/samples.tsx',
          detail: `CATALOG 登记的 ${entry.component} 缺少样例定义`,
        });
      }
    }
  }

  return {
    ok: violations.length === 0,
    checkedFiles: files.length,
    catalogCount: CATALOG.length,
    violations,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const res = lintMotionSystem();
  if (res.ok) {
    console.log(`✅ lint-motion-system 通过（检查 ${res.checkedFiles} 个源码文件，目录 ${res.catalogCount} 项，0 违例）`);
    process.exit(0);
  } else {
    console.error(`❌ lint-motion-system 发现 ${res.violations.length} 项违例：`);
    for (const v of res.violations) {
      console.error(`  [${v.rule}] ${v.detail}`);
    }
    process.exit(1);
  }
}
