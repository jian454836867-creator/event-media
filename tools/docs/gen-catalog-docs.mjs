#!/usr/bin/env node
/**
 * 由单一事实源 assets/lib/catalog/catalog.ts 自动生成权威手册 references/editorial-archetypes.md
 * 用法：node tools/docs/gen-catalog-docs.mjs [--check]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CATALOG, EDITORIAL_COMPONENT_NAMES } from '../../assets/lib/catalog/catalog.ts';
import { CATALOG_GROUPS } from '../../assets/lib/catalog/types.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../..');
const OUT_PATH = path.join(REPO_ROOT, 'references', 'editorial-archetypes.md');

function formatRule(rule) {
  switch (rule.kind) {
    case 'maxChars':
      return `\`${rule.path}\` ≤ ${rule.max} 字`;
    case 'minChars':
      return `\`${rule.path}\` ≥ ${rule.min} 字`;
    case 'count':
      return `\`${rule.path}\` 数量 ${rule.min}–${rule.max}`;
    case 'range':
      return `\`${rule.path}\` ∈ [${rule.min}, ${rule.max}]`;
    case 'readBudget':
      return `\`${rule.path}\` ≤ duration - ${rule.minHoldFrames}f`;
    case 'substringOf':
      return `\`${rule.path}\` 须为 \`${rule.of}\` 精确子串`;
    case 'distinctSubstrings':
      return `\`${rule.a}\` 与 \`${rule.b}\` 在 \`${rule.container}\` 中互不重叠`;
    case 'indexInBounds':
      return `\`${rule.path}\` 须在 \`${rule.arrayPath}\` 索引范围内`;
    case 'arrayMembersOf':
      return `\`${rule.path}\` 各项须存在于 \`${rule.of}\``;
    default:
      return JSON.stringify(rule);
  }
}

export function renderCatalogDocs() {
  const editorialCount = EDITORIAL_COMPONENT_NAMES.length;
  const transCount = CATALOG.filter((e) => e.kind === 'transition').length;
  const primCount = CATALOG.filter((e) => e.kind === 'primitive').length;

  const lines = [];
  lines.push('<!-- 自动生成，勿手改：node tools/docs/gen-catalog-docs.mjs -->');
  lines.push(`# 编辑部动效系统权威手册（共 ${CATALOG.length} 项：${editorialCount} 母版/过场 + ${transCount} 转场 + ${primCount} 原语）`);
  lines.push('');
  lines.push('> **单一事实源（SSOT）**：本手册由 `assets/lib/catalog/catalog.ts` 自动生成，与 `assets/lib/archetypes/` 源码、`tools/qa/pre-deliver-qa.mjs` 门禁 ⑨、`tools/qa/lint-motion-system.mjs` 静态门禁及 `workbench/src/cards/archetypeCards.tsx` 工作台卡片严格一一对应。');
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 一、全局铁律与机审契约');
  lines.push('');
  lines.push(`1. **8:2 配比硬门禁**：全片 \`bridge_data\` / \`mechanism_canvas\` 类动效镜头**默认必须使用本手册登记的 ${editorialCount} 个编辑部母版/过场**；非编辑部定制动效占比严格 **\`<= 20%\`**（\`tools/qa/pre-deliver-qa.mjs\` 门禁 ⑨ 阻断）。`);
  lines.push('2. **唯一视觉系统与 5 套皮肤**：默认 **`light-ui`（编辑部浅色 UI）**——`#1D1D1F` 深灰底 + `事件 / SHIJIAN` 品牌字墙 + 纯白编辑部 UI 卡片 + `#FFCC00` 明黄高亮 + `Inter / JetBrains Mono / Instrument Serif`；支持 `cut-desk / renzhi / xuge / zhangfei` 一键切换，所有组件 100% 从 `themeTokens.ts` 取色（零硬编码色值，由 `lint-motion-system.mjs` L1 静态阻断）。');
  lines.push('3. **双端 Props 契约防返工**：所有镜头母版经 `ArchetypeStage`、转场经 `TransitionStage` 自动执行 `validateArchetypeProps()`：');
  lines.push('   - **工作台实时预览态**：任何超字数、数组越界、子串不匹配或留屏不足，画面顶部立刻弹出红色契约告警条；');
  lines.push('   - **渲染期门禁**：经 `HyperFramesLayoutProbe` 上报 `HF_PROPS_CONTRACT` 阻断码，写入 `hf-layout-report.json`。');
  lines.push('4. **全局通用禁忌**：');
  lines.push('   - 严禁用于 `evidence_video`（纯实拍证据必须走 `PureEvidenceVideo.tsx`）；');
  lines.push('   - 严禁连续超过 2 个无视频画布子镜（第 3 个必须切回视频类子镜换气）；');
  lines.push('   - 严禁使用已永久禁用的滑杆拉帘（前后/正反对比一律用 `VersusSlamShot`）；');
  lines.push('   - 严禁对 `preserve-3d` 容器直接挂 `filter` / 半透明 `opacity`，严禁入场后无限正弦抖动。');
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 二、全目录快速选型速查表');
  lines.push('');
  lines.push('| 分组 | 组件名 | 工作台 ID | 建议时长 | 适用场景 | 备选 |');
  lines.push('| :--- | :--- | :--- | :--- | :--- | :--- |');
  for (const grp of CATALOG_GROUPS) {
    const items = CATALOG.filter((e) => e.group === grp.id);
    for (const e of items) {
      const alt = e.alternatives.length ? e.alternatives.map((a) => `\`${a}\``).join(' / ') : '—';
      lines.push(
        `| ${grp.labelZh.replace('编辑部 · ', '')} | \`${e.component}\`（${e.nameZh}） | \`arch-${e.id}\` | ${e.durationSec[0]}–${e.durationSec[1]}s | ${e.useWhen} | ${alt} |`,
      );
    }
  }
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 三、分组逐件规范详解');
  lines.push('');

  let idx = 1;
  for (const grp of CATALOG_GROUPS) {
    const items = CATALOG.filter((e) => e.group === grp.id);
    if (items.length === 0) continue;
    lines.push(`### ${grp.labelZh}（${items.length} 项）`);
    lines.push('');
    for (const e of items) {
      const tag = e.countsAsEditorial ? '计入 8:2 编辑部母版' : e.kind === 'transition' ? '转场轨遮罩' : '共享原语';
      lines.push(`#### ${idx}. \`${e.component}\`（${e.nameZh} · ${e.nameEn}）`);
      lines.push(`- **工作台 ID / 分类口径**：\`arch-${e.id}\` ｜ ${tag} ｜ 建议时长 \`${e.durationSec[0]}–${e.durationSec[1]}s\` ｜ 推荐抽帧 \`f${e.sampleFrame}\``);
      if (e.mergedFrom && e.mergedFrom.length > 0) {
        lines.push(`- **合并吸收来源**：${e.mergedFrom.map((s) => `\`${s}\``).join('、')}`);
      }
      lines.push(`- **适用范围**：${e.useWhen}`);
      lines.push(`- **使用方法**：${e.howTo}`);
      lines.push(`- **使用规范**：${e.norms.join('；')}。`);
      lines.push(`- **禁忌**：${e.taboos.join('；')}。`);
      if (e.rules.length > 0) {
        lines.push(`- **机审 Props 规则**：${e.rules.map(formatRule).join('；')}`);
      }
      if (e.alternatives.length > 0) {
        lines.push(`- **备选组件**：${e.alternatives.map((a) => `\`${a}\``).join('、')}`);
      }
      lines.push('');
      idx += 1;
    }
  }

  return lines.join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const content = renderCatalogDocs();
  if (process.argv.includes('--check')) {
    const existing = fs.existsSync(OUT_PATH) ? fs.readFileSync(OUT_PATH, 'utf8') : '';
    if (existing !== content) {
      console.error('❌ references/editorial-archetypes.md 与 catalog.ts 不同步，请运行 node tools/docs/gen-catalog-docs.mjs');
      process.exit(1);
    }
    console.log('✅ references/editorial-archetypes.md 与 catalog.ts 完全同步');
    process.exit(0);
  }
  fs.writeFileSync(OUT_PATH, content, 'utf8');
  console.log(`✅ 已生成 references/editorial-archetypes.md（共 ${CATALOG.length} 项组件）`);
}
