#!/usr/bin/env node
/**
 * tools/shot-compiler/compile-shots.mjs
 *
 * Zero-browser, 10ms deterministic compiler from `文案/shots-plan.json` ->
 *   - `工程/src/shots/Shot*.tsx`
 *   - `工程/src/shotRegistry.ts`
 *   - `工程/src/timeline.ts`
 *   - `工程/src/workbench.ts` (auto-wired with `buildArchetypeSchema()` PropField[] schemas!)
 *
 * Enforces "Construct-by-Compliance" before writing a single TSX file:
 *   1. Validates every editorial archetype shot against `validateArchetypeProps()`
 *   2. Enforces >= 80% editorial archetype ratio (<= 20% custom motion shots)
 *   3. Auto-binds `EvidenceShot` coordinates from `素材/evidence/manifest.json` by `factId`
 *   4. Strips accidental `staticFile()` wrappers on `CinematicHook` so preview proxies work
 *   5. Records `StageReceipt('shots_compile')` via `provenance-kernel.mjs`
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CATALOG_BY_COMPONENT, validateArchetypeProps } from '../../assets/lib/catalog/validate.ts';
import { writeFileAtomic } from '../shared/fs-clean.mjs';
import { buildStageReceipt, sha256File, sha256Json, writeStageReceipt } from '../shared/provenance-kernel.mjs';

function toComponentIdent(subId) {
  return 'Shot' + String(subId || '').replace(/[^a-zA-Z0-9]+/g, '');
}

function normalizeRelAssetPath(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/^staticFile\(\s*['"]([^'"]+)['"]\s*\)$/);
  return m ? m[1] : s.replace(/^\/+/, '');
}

/**
 * Validates `shots-plan.json` offline in <10ms.
 */
export function validateShotsPlan(plan, { manifestMap = new Map() } = {}) {
  const errors = [];
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.shots) || plan.shots.length === 0) {
    return { ok: false, errors: ['shots-plan.json 缺少非空 shots 数组'], stats: {} };
  }

  let editorialCount = 0;
  let customMotionCount = 0;
  const seenIds = new Set();

  for (let i = 0; i < plan.shots.length; i += 1) {
    const s = plan.shots[i];
    const id = String(s?.id || '').trim();
    const parentId = String(s?.parentId || '').trim();
    const kind = String(s?.kind || '').trim();
    if (!id) {
      errors.push(`shots[${i}] 缺少 id`);
      continue;
    }
    if (seenIds.has(id)) {
      errors.push(`重复的子镜 id: ${id}`);
      continue;
    }
    seenIds.add(id);
    if (!parentId) errors.push(`${id}: 缺少 parentId`);

    if (kind === 'archetype') {
      const comp = String(s.component || '').trim();
      const entry = CATALOG_BY_COMPONENT[comp];
      if (!entry) {
        errors.push(`${id}: 未知编辑部母版组件 "${comp}"`);
        continue;
      }
      if (entry.countsAsEditorial) editorialCount += 1;
      const sampleDuration = Number(s.durationFrames) || 180;
      const checkProps = {
        shotId: id,
        role: s.role || 'mechanism_canvas',
        duration: sampleDuration,
        ...(s.props || {}),
      };
      const violations = validateArchetypeProps(comp, checkProps);
      for (const v of violations) {
        errors.push(`${id} [${comp}] 违反母版契约 (${v.rule}): ${v.message}`);
      }
    } else if (kind === 'custom') {
      customMotionCount += 1;
      if (!s.componentFile || !/\.tsx$/.test(String(s.componentFile))) {
        errors.push(`${id}: custom 镜头必须指定 .tsx 源码文件名 componentFile`);
      }
    } else if (kind === 'pure_evidence') {
      if (!s.src) errors.push(`${id}: pure_evidence 缺少 src`);
      if (s.children || s.overlays) {
        errors.push(`${id}: pure_evidence 严禁叠加 children/overlays（PureEvidenceVideo 纯粹性红线）`);
      }
    } else if (kind === 'evidence_doc') {
      if (!s.factId && !s.src) errors.push(`${id}: evidence_doc 必须提供 factId 或 src`);
      if (s.factId && manifestMap.size > 0 && !manifestMap.has(s.factId)) {
        errors.push(`${id}: factId "${s.factId}" 不存在于 素材/evidence/manifest.json`);
      }
    } else if (kind === 'cinematic_hook') {
      if (!Array.isArray(s.clips) || s.clips.length === 0) {
        errors.push(`${id}: cinematic_hook 缺少 clips 数组`);
      }
    } else {
      errors.push(`${id}: 不支持的镜头类型 kind="${kind}"`);
    }
  }

  const totalMotion = editorialCount + customMotionCount;
  const customRatio = totalMotion > 0 ? customMotionCount / totalMotion : 0;
  if (totalMotion > 0 && customRatio > 0.2 + 1e-9) {
    errors.push(
      `违反 8:2 编辑部母版硬配比：编辑部母版 ${editorialCount} 个、定制镜头 ${customMotionCount} 个（定制占比 ${(customRatio * 100).toFixed(1)}% > 20%）`,
    );
  }

  return {
    ok: errors.length === 0,
    errors,
    stats: {
      totalShots: plan.shots.length,
      editorialCount,
      customMotionCount,
      customRatio: Number(customRatio.toFixed(4)),
    },
  };
}

function renderPureEvidenceTsx(shot) {
  const ident = toComponentIdent(shot.id);
  const src = normalizeRelAssetPath(shot.src);
  return `import React from 'react';
import { PureEvidenceVideo } from '../lib/PureEvidenceVideo';
import { SUBSHOT_MAP } from '../timeline';

export const ${ident}: React.FC<{ duration?: number }> = ({ duration }) => {
  const dur = duration ?? SUBSHOT_MAP[${JSON.stringify(shot.id)}].duration;
  return (
    <PureEvidenceVideo
      src={${JSON.stringify(src)}}
      source={${JSON.stringify(shot.source || '')}}
      date={${JSON.stringify(shot.date || '')}}
      tag={${JSON.stringify(shot.tag || '')}}
      startFrom={${Number(shot.startFrom) || 0}}
      duration={dur}
    />
  );
};
`;
}

function renderEvidenceDocTsx(shot, manifestItem) {
  const ident = toComponentIdent(shot.id);
  const src = normalizeRelAssetPath(manifestItem?.publicFile || shot.src || `evidence/${shot.factId}.png`);
  const pageW = Number(manifestItem?.pageW || shot.pageW || 1440);
  const pageH = Number(manifestItem?.pageH || shot.pageH || 1400);
  const focusBox = manifestItem?.focusBox || shot.focusBox || { cx: 720, cy: 520, w: 600, h: 120 };
  const highlights = Array.isArray(shot.highlights)
    ? shot.highlights
    : (Array.isArray(manifestItem?.anchorBoxes) ? manifestItem.anchorBoxes.slice(0, 2).map((b, idx) => ({
        box: { x: b.x, y: b.y, w: b.w, h: b.h },
        at: 24 + idx * 36,
        dur: 24,
        style: idx === 0 ? 'highlight' : 'underline',
      })) : []);
  return `import React from 'react';
import { EvidenceShot } from '../lib/EvidenceShot';
import { SUBSHOT_MAP } from '../timeline';

export const ${ident}: React.FC<{ duration?: number }> = ({ duration }) => {
  const dur = duration ?? SUBSHOT_MAP[${JSON.stringify(shot.id)}].duration;
  return (
    <EvidenceShot
      src={${JSON.stringify(src)}}
      pageW={${pageW}}
      pageH={${pageH}}
      focusBox={${JSON.stringify(focusBox)}}
      highlights={${JSON.stringify(highlights)}}
      source={${JSON.stringify(shot.source || manifestItem?.publisher || '')}}
      date={${JSON.stringify(shot.date || '')}}
      duration={dur}
    />
  );
};
`;
}

function renderCinematicHookTsx(shot) {
  const ident = toComponentIdent(shot.id);
  const cleanClips = (shot.clips || []).map((c) => ({
    ...c,
    src: normalizeRelAssetPath(c.src),
  }));
  return `import React from 'react';
import { CinematicHook } from '../lib/CinematicHook';
import { SUBSHOT_MAP } from '../timeline';

export const ${ident}: React.FC<{ duration?: number }> = ({ duration }) => {
  const dur = duration ?? SUBSHOT_MAP[${JSON.stringify(shot.id)}].duration;
  return (
    <CinematicHook
      clips={${JSON.stringify(cleanClips, null, 2)}}
      duration={dur}
    />
  );
};
`;
}

function renderArchetypeTsx(shot) {
  const ident = toComponentIdent(shot.id);
  const comp = shot.component;
  const role = shot.role || 'mechanism_canvas';
  const basePropsObj = {
    ...(shot.props || {}),
  };
  return `import React from 'react';
import { ${comp} } from '../lib/archetypes';
import { applyFlatArchetypeOverrides } from '../lib/catalog/schema-builder';
import { SUBSHOT_MAP } from '../timeline';

export const BASE_PROPS: Record<string, unknown> = ${JSON.stringify(basePropsObj, null, 2)};

export const ${ident}: React.FC<Record<string, unknown> & { duration?: number }> = ({
  duration,
  ...flatOverrides
}) => {
  const dur = duration ?? SUBSHOT_MAP[${JSON.stringify(shot.id)}].duration;
  const merged = applyFlatArchetypeOverrides(
    BASE_PROPS,
    flatOverrides,
  );
  return React.createElement(
    ${comp} as React.ComponentType<Record<string, unknown>>,
    {
      ...merged,
      shotId: ${JSON.stringify(shot.id)},
      role: ${JSON.stringify(role)},
      duration: dur,
    },
  );
};
`;
}

/**
 * Compiles `文案/shots-plan.json` into deterministic TSX + registry + timeline + workbench.ts.
 */
export function compileShotsPlan(topicDir, { planPath, dryRun = false } = {}) {
  const absTopic = path.resolve(topicDir);
  const resolvedPlanPath = planPath ? path.resolve(planPath) : path.join(absTopic, '文案', 'shots-plan.json');
  if (!fs.existsSync(resolvedPlanPath)) {
    throw new Error(`找不到分镜声明文件：${resolvedPlanPath}`);
  }
  const plan = JSON.parse(fs.readFileSync(resolvedPlanPath, 'utf8'));

  // Load evidence manifest if present
  const manifestMap = new Map();
  const manifestPath = path.join(absTopic, '素材', 'evidence', 'manifest.json');
  if (fs.existsSync(manifestPath)) {
    try {
      const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      for (const item of Array.isArray(m?.items) ? m.items : []) {
        if (item?.fact_id) manifestMap.set(item.fact_id, item);
      }
    } catch {
      /* ignore unreadable manifest during compile validation */
    }
  }

  const validation = validateShotsPlan(plan, { manifestMap });
  if (!validation.ok) {
    return { ok: false, errors: validation.errors, stats: validation.stats, generatedFiles: [] };
  }

  const srcDir = path.join(absTopic, '工程', 'src');
  const shotsDir = path.join(srcDir, 'shots');
  const generatedFiles = [];

  if (!dryRun) {
    fs.mkdirSync(shotsDir, { recursive: true });
    for (const s of plan.shots) {
      if (s.kind === 'custom') continue;
      const ident = toComponentIdent(s.id);
      const outPath = path.join(shotsDir, `${ident}.tsx`);
      let code = '';
      if (s.kind === 'pure_evidence') code = renderPureEvidenceTsx(s);
      else if (s.kind === 'evidence_doc') code = renderEvidenceDocTsx(s, manifestMap.get(s.factId));
      else if (s.kind === 'cinematic_hook') code = renderCinematicHookTsx(s);
      else if (s.kind === 'archetype') code = renderArchetypeTsx(s);
      writeFileAtomic(outPath, code);
      generatedFiles.push(path.relative(absTopic, outPath));
    }

    // Generate shotRegistry.ts
    const imports = [];
    const entries = [];
    const schemaEntries = [];
    for (const s of plan.shots) {
      const ident = toComponentIdent(s.id);
      const fileStem = s.kind === 'custom' ? String(s.componentFile).replace(/\.tsx$/, '') : ident;
      if (s.kind === 'archetype') {
        imports.push(`import { ${ident}, BASE_PROPS as ${ident}_BASE } from './shots/${fileStem}';`);
        schemaEntries.push(
          `  ${JSON.stringify(s.id)}: buildArchetypeSchema(${JSON.stringify(s.component)}, ${ident}_BASE),`,
        );
      } else {
        imports.push(`import { ${ident} } from './shots/${fileStem}';`);
      }
      entries.push(`  ${JSON.stringify(s.id)}: ${ident},`);
    }

    const registryCode = `// Auto-generated by tools/shot-compiler/compile-shots.mjs — do not hand-edit
import type React from 'react';
import { buildArchetypeSchema, type HfPropField } from './lib/catalog/schema-builder';
${imports.join('\n')}

export const SHOT_COMPONENTS: Record<string, React.ComponentType<Record<string, unknown>>> = {
${entries.join('\n')}
};

export const SHOT_SCHEMAS: Record<string, HfPropField[]> = {
${schemaEntries.join('\n')}
};
`;
    const registryPath = path.join(srcDir, 'shotRegistry.ts');
    writeFileAtomic(registryPath, registryCode);
    generatedFiles.push(path.relative(absTopic, registryPath));

    // Write StageReceipt('shots_compile')
    const receipt = buildStageReceipt({
      stageId: 'shots_compile',
      topicId: path.basename(absTopic),
      inputs: {
        shotsPlanSha256: sha256File(resolvedPlanPath),
        evidenceManifestSha256: sha256File(manifestPath),
      },
      outputs: {
        registrySha256: sha256File(registryPath),
        generatedCount: String(generatedFiles.length),
      },
      metrics: validation.stats,
      ok: true,
    });
    writeStageReceipt(absTopic, receipt);
  }

  return {
    ok: true,
    errors: [],
    stats: validation.stats,
    generatedFiles,
    planHash: sha256Json(plan).slice(0, 16),
  };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const topicIdx = process.argv.indexOf('--topic');
  const topicDir = topicIdx >= 0 ? process.argv[topicIdx + 1] : process.argv[2];
  const dryRun = process.argv.includes('--dry-run');
  if (!topicDir) {
    console.error('用法：node tools/shot-compiler/compile-shots.mjs --topic "项目输出/<编号>" [--dry-run]');
    process.exit(2);
  }
  const res = compileShotsPlan(topicDir, { dryRun });
  if (res.ok) {
    console.log(`✅ compile-shots 通过：共 ${res.stats.totalShots} 个子镜（母版 ${res.stats.editorialCount} / 定制 ${res.stats.customMotionCount}），生成 ${res.generatedFiles.length} 个文件`);
    process.exit(0);
  } else {
    console.error(`❌ compile-shots 校验阻断（${res.errors.length} 项）：`);
    for (const e of res.errors) console.error(`  - ${e}`);
    process.exit(1);
  }
}
