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
const INDEX_OUT_PATH = path.join(REPO_ROOT, 'references', 'editorial-archetypes-index.md');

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
  lines.push(`1. **证据视频优先与 8:2 母版配比硬门禁**：全片纯净证据视频（\`evidence_video\`）总时长 **\`>= 55%\`** 且必含真实查证视频（\`real_footage\`）；动效模板总时长（\`bridge_data + mechanism_canvas\`）严格 **\`<= 25%\`**，其中纯画布动效（\`mechanism_canvas\`）**\`<= 10%\`**，且**严禁连续 2 个动效模板挨着用**（中间必须由 \`evidence_video\` 或 \`evidence_doc\` 隔开，\`bridge_data\` 必须真实挂载 \`looping_video\` 背景视频衬底）。在动效镜头内部，**\`>= 80%\` 必须使用本手册登记的 ${editorialCount} 个编辑部母版/过场**，非编辑部定制动效占比 **\`<= 20%\`**（\`tools/qa/pre-deliver-qa.mjs\` 门禁 ⑨ 阻断）。`);
  lines.push('2. **紧凑自适应比例与精炼字数红线**：动效模板严禁空洞撑满 1080p 安全区，卡片统一采用紧凑自适应包裹比例（`height: "auto"` + 受控 `maxWidth`）；**所有常规文案槽位上限统一收紧至 `<= 22` 字**，全库仅 `QuoteCiteShot.quote` 与 `VoiceprintShot.transcript`（`<= 56` 字）允许承载极其重要的单段核心原话或录音证言。');
  lines.push('3. **唯一视觉系统与 5 套皮肤**：默认 **`light-ui`（编辑部浅色 UI）**——`#1D1D1F` 深灰底 + `事件 / SHIJIAN` 品牌字墙 + 纯白编辑部 UI 卡片 + `#FFCC00` 明黄高亮 + `Inter / JetBrains Mono / Instrument Serif`；支持 `cut-desk / renzhi / xuge / zhangfei` 一键切换，所有组件 100% 从 `themeTokens.ts` 取色（零硬编码色值，由 `lint-motion-system.mjs` L1 静态阻断）。');
  lines.push('4. **双端 Props 契约防返工**：所有镜头母版经 `ArchetypeStage`、转场经 `TransitionStage` 自动执行 `validateArchetypeProps()`：');
  lines.push('   - **工作台实时预览态**：任何超字数、数组越界、子串不匹配或留屏不足，画面顶部立刻弹出红色契约告警条；');
  lines.push('   - **渲染期门禁**：经 `HyperFramesLayoutProbe` 上报 `HF_PROPS_CONTRACT` 阻断码，写入 `hf-layout-report.json`。');
  lines.push('5. **全局通用禁忌**：');
  lines.push('   - 严禁用于 `evidence_video`（纯实拍证据必须走 `PureEvidenceVideo.tsx`）；');
  lines.push('   - 严禁连续 2 个动效模板（`bridge_data` / `mechanism_canvas`）挨着用，严禁连续超过 2 个无视频画布/原件子镜（第 3 个必须切回 `evidence_video` 换气）；');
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

export function renderCatalogIndex() {
  const editorialCount = EDITORIAL_COMPONENT_NAMES.length;
  const lines = [];
  lines.push('<!-- 自动生成，勿手改：node tools/docs/gen-catalog-docs.mjs -->');
  lines.push(`# 编辑部动效系统轻量选型索引（${CATALOG.length} 项：${editorialCount} 母版/过场 + 转场 + 原语）`);
  lines.push('');
  lines.push('> **唯一选型入口**：新片镜头选型只认本索引（`references/_archive/` 历史归档严禁作为选型依据）。选定目标组件后，按需运行 `node tools/docs/gen-catalog-docs.mjs --inspect <组件名1> <组件名2>` 查看详细 Props 规则与禁忌，切勿整本吞入 85KB 全量手册。');
  lines.push('> **硬红线**：① 全片 `evidence_video >= 55%`（必含 `real_footage`）、动效模板总时长 `bridge_data + mechanism_canvas <= 25%`、`mechanism_canvas <= 10%`，且严禁连续 2 个动效模板挨着用（`bridge_data` 必挂循环背景视频）；② 动效镜头中编辑部母版占比 `>= 80%`，常规文本槽位 `<= 22` 字（仅 `QuoteCiteShot.quote` / `VoiceprintShot.transcript <= 56` 字承载单段核心原话）；③ 相邻 5 个镜头内严禁复用同一母版（T1/T2 全片限 1 次，T3 限 2 次，T4 限 3 次），必传 `shotId` 与 `duration`。');
  lines.push('');
  lines.push('| 分组 | 组件名 | 时长 | 适用场景 | 核心机审约束 |');
  lines.push('| :--- | :--- | :--- | :--- | :--- |');
  for (const grp of CATALOG_GROUPS) {
    const items = CATALOG.filter((e) => e.group === grp.id);
    for (const e of items) {
      const ruleHint = e.rules.length ? e.rules.slice(0, 2).map(formatRule).join('；') : '—';
      lines.push(
        `| ${grp.labelZh.replace('编辑部 · ', '')} | \`${e.component}\`（${e.nameZh}） | ${e.durationSec[0]}–${e.durationSec[1]}s | ${e.useWhen} | ${ruleHint} |`,
      );
    }
  }
  lines.push('');
  return lines.join('\n');
}

export function renderCatalogInspect(names = []) {
  const wanted = new Set(names.map((n) => String(n || '').trim().toLowerCase()).filter(Boolean));
  const matched = CATALOG.filter(
    (e) => wanted.has(e.component.toLowerCase()) || wanted.has(e.id.toLowerCase()) || wanted.has(`arch-${e.id.toLowerCase()}`),
  );
  if (matched.length === 0) {
    return `未找到匹配组件：${names.join(', ')}`;
  }
  const lines = [];
  for (const e of matched) {
    lines.push(`### \`${e.component}\`（${e.nameZh} · arch-${e.id}）`);
    lines.push(`- 时长：${e.durationSec[0]}–${e.durationSec[1]}s ｜ 推荐抽帧：f${e.sampleFrame}`);
    lines.push(`- 适用：${e.useWhen}`);
    lines.push(`- 用法：${e.howTo}`);
    lines.push(`- 规范：${e.norms.join('；')}`);
    lines.push(`- 禁忌：${e.taboos.join('；')}`);
    if (e.rules.length > 0) lines.push(`- 机审 Props：${e.rules.map(formatRule).join('；')}`);
    lines.push('');
  }
  return lines.join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const inspectIdx = process.argv.indexOf('--inspect');
  if (inspectIdx >= 0) {
    const names = process.argv.slice(inspectIdx + 1).filter((a) => !a.startsWith('-'));
    console.log(renderCatalogInspect(names));
    process.exit(0);
  }
  const content = renderCatalogDocs();
  const indexContent = renderCatalogIndex();
  if (process.argv.includes('--check')) {
    const existing = fs.existsSync(OUT_PATH) ? fs.readFileSync(OUT_PATH, 'utf8') : '';
    const existingIdx = fs.existsSync(INDEX_OUT_PATH) ? fs.readFileSync(INDEX_OUT_PATH, 'utf8') : '';
    if (existing !== content || existingIdx !== indexContent) {
      console.error('❌ editorial-archetypes 文档与 catalog.ts 不同步，请运行 node tools/docs/gen-catalog-docs.mjs');
      process.exit(1);
    }
    console.log('✅ editorial-archetypes.md 与 editorial-archetypes-index.md 与 catalog.ts 完全同步');
    process.exit(0);
  }
  fs.writeFileSync(OUT_PATH, content, 'utf8');
  fs.writeFileSync(INDEX_OUT_PATH, indexContent, 'utf8');
  console.log(`✅ 已生成 editorial-archetypes.md 与轻量索引 editorial-archetypes-index.md（共 ${CATALOG.length} 项）`);
}
