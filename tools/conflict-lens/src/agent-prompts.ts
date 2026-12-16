import { UPSTREAM_FIDELITY_CONTRACT } from '../../shared/investigation-rules.mjs';
import { compileEvolutionContext } from '../../taste-engine/compile-context.mjs';
import { TIER_TIMING_SPECS } from './downstream.ts';
import type {
  CreatorTrackId,
  DurationTier,
  EventMediaShortTier,
  NarrativeModelType,
} from './schema.ts';
import {
  normalizeCreatorTrackId,
  normalizeDurationTier,
  normalizeNarrativeModel,
  toShortDurationTier,
} from './utils.ts';

const TIER_BUDGET_DESC: Record<
  EventMediaShortTier,
  { label: string; targetDuration: string; wordBudget: string; evidenceDepth: string }
> = {
  T1: {
    label: 'T1 · 极速爆款档',
    targetDuration: '30–75 秒',
    wordBudget: '155–390 字',
    evidenceDepth: '2–4 条一手核心锚点（F01–F04）',
  },
  T2: {
    label: 'T2 · 深度拆解档',
    targetDuration: '75 秒–4 分钟',
    wordBudget: '360–1,150 字',
    evidenceDepth: '4–8 条论文/行业一手信源（F01–F08）',
  },
  T3: {
    label: 'T3 · 专题调查档',
    targetDuration: '4–10 分钟',
    wordBudget: '1,150–2,950 字',
    evidenceDepth: '8–15 条跨源交叉证据链',
  },
  T4: {
    label: 'T4 · 纪录片长片档',
    targetDuration: '10 分钟以上',
    wordBudget: '2,950–7,500 字',
    evidenceDepth: '15+ 条全量事实与来源台账',
  },
};

export function shellQuote(raw: string): string {
  const s = String(raw ?? '').replace(/[\r\n\0]+/g, ' ');
  return `'${s.replace(/'/g, "'\\''")}'`;
}

function getEvolutionPromptSnippet(narrativeType: NarrativeModelType): string {
  try {
    const ctx = compileEvolutionContext({
      narrativeType,
      platformIds: ['bilibili', 'douyin'],
    });
    const block = String(ctx?.promptBlock || '').trim();
    return block ? block.slice(0, 750) : '';
  } catch {
    return '';
  }
}

const INVESTIGATION_EXECUTION_BRIEF = `
执行核心约定（全局底线见 \`AGENTS.md\`，完整流程见 \`references/pipeline.md\`，上下游保真唯一事实源见 \`tools/shared/script-lint-rules.json -> upstreamFidelityContract\`）：
- **上下游保真硬契约（四道机器门禁已开启）**：${UPSTREAM_FIDELITY_CONTRACT.purpose}
  1. **事实锚点防僵尸锁库**：\`文案/locked-evidence.json\` 中 \`evidenceRole: "primary_doc"\` 为一手核心铁证，必须写入阶段 0.5 \`文案/vernacular-ledger.json\` 并在 \`文案/script.json\` 的 \`fact_ids\` 中实际引用（若阶段 0 深挖出更权威的一手原件替代，须在 \`vernacular-ledger.json\` 该条显式标注 \`"superseded_by": "F0x"\`，否则配音前 \`hotwords.mjs ledger-check\` 0 费用直接阻断）；\`evidenceRole: "hook_lead"\` 为热榜/问答/视频切口线索，阶段 0 须溯源补齐背后的一手论文/财报/法规原件以支撑 \`EvidenceShot\` 纸面截图。
  2. **核心视觉母题防退化锁**：分镜实现前必读 \`文案/topic-brief.json\` 的 \`visualMotifs\` 与 \`文案/scene-ir.json\`，必须选用对应母题族群（\`data_contrast\` / \`system_breakdown\` / \`timeline_cascade\` / \`spatial_scale\`）的受控编辑部母版兑现立项规划的视觉高潮，严禁退化为纯文字列表卡糊弄过关（\`compile-shots.mjs\` 与 \`pre-deliver-qa.mjs\` 硬阻断）。
- **标准工序**：阶段 0 取证锁库（\`research.mjs\` + \`lock\` + \`capture.mjs\` 并即时读 \`Fxx.png\` 原图） → 阶段 0.5 白话台账（\`文案/vernacular-ledger.json\`） → 阶段 1 口播双轨定稿（\`script.json\` v2 + \`hotwords.mjs scan / ledger-check\` + \`tts_doubao_engine.py --lint-only\` + 6 项快速自检含逐数反查原件与截图对表）→ **阶段 1.5 飞书人工审稿硬门禁（显式开网运行 \`node tools/feishu-review/review-script.mjs "<选题目录>"\` 推送飞书等待用户同意，落盘 \`文案/review/feishu-script-approval.json\`；若退回修改意见则改稿重推，未同意严禁进入配音与下一阶段）** → 审音与豆包配音（\`hotwords.mjs verify-pronunciation\` + \`tts_doubao_engine.py\`） → 阶段 2–5 选卡（先读 \`文案/topic-brief.json\` + \`文案/scene-ir.json\` + \`references/editorial-archetypes-index.md\` 再 \`--inspect\`）与三级子分镜实现 → 阶段 6 声音设计（\`sfx-source.py vault\`） → 阶段 7 8 平台交付包（\`cover-package.mjs\`）、\`deliver-prep.mjs "<选题目录>" --bundle\`、唯一独立终审（\`final-review.json\`）与 \`open.mjs --deliver --no-open\` 无头归档。
- **硬底线**：严禁自动生图，但必须通过 \`cover-package.mjs\` 落盘本集专属 3 风格×3 画幅中英双语封面生图提示词（\`交付包/生图提示词.md\` + \`文案/cover-prompts.md\`），且全 8 平台（含 YouTube）封面花字 \`coverText\` 一律使用中文；默认不执行耗时的整片 MP4 渲染；联网 CLI 首次即开网；严禁裸跑 \`npx\`。
`.trim();

export function buildConflictLensProductionPrompt(params: {
  topicId: string;
  title: string;
  topicDir: string;
  conflictLensTier: DurationTier | string;
  briefPath: string;
  sceneIrPath: string;
  narrativeType?: NarrativeModelType | string;
  trackId?: CreatorTrackId | string;
}): string {
  const clTier = normalizeDurationTier(params.conflictLensTier);
  const shortTier = toShortDurationTier(clTier);
  const spec = TIER_TIMING_SPECS[clTier];
  const budget = TIER_BUDGET_DESC[shortTier];
  const narrativeType = normalizeNarrativeModel(params.narrativeType, params.title);
  const trackId = normalizeCreatorTrackId(params.trackId, params.title);
  const evoBlock = getEvolutionPromptSnippet(narrativeType);

  return [
    `【新选题专属制作会话】我已通过 ConflictLens 结构化冲突过滤器选定本选题并完成立项，本会话为 **${params.topicId}** 的唯一专属制作会话，请在本会话内一路推进全部工序，直到归档交付至成片库！`,
    '',
    `- **选题编号**：\`${params.topicId}\``,
    `- **选定工作标题**：${params.title}`,
    `- **选题目录**：\`${params.topicDir}\``,
    `- **锁定体量与 2.0 叙事结构**：${budget.label}（\`${shortTier}\` · ${budget.targetDuration} · ${budget.wordBudget} · ${spec.structureName}，共 ${spec.expectedActs} 个结构单元 · 证据深度：${budget.evidenceDepth}）`,
    `- **叙事模型与赛道归属**：叙事模型 \`${narrativeType}\`（对照 \`references/narrative-architectures.md\` 2.0 展开） · 赛道 \`${trackId}\``,
    `- **四维冲突立项简报**：\`${params.briefPath}\``,
    `- **2.0 Scene IR 声画分镜表**：\`${params.sceneIrPath}\``,
    '',
    '请立刻按顺序执行：',
    '1. 先运行 `node tools/shared/sync-bridge.mjs` 保持工作台桥接最新；',
    `2. 读取 \`${params.briefPath}\`、\`${params.sceneIrPath}\` 以及 \`文案/locked-evidence.json\`（**立项已固化的真实 https 一手证据严禁覆写丢失**）；对照 \`deepResearchQueries\` 与 ${shortTier} 证据深度要求增量补齐一手材料：**严禁裸传中文长句给 \`research.mjs\`**，学术轨拆出 2–4 个核心短词 + \`--en "<English academic terms>"\` 先不带 \`--topic-dir\` 试搜预览，确认切题后再带 \`--topic-dir ${shellQuote(params.topicDir)}\` 增量落盘；产业财报/监管原件/权威报道用 \`add-fact --topic-dir ${shellQuote(params.topicDir)}\` 规范入账，核验后执行 \`research.mjs lock --topic-dir ${shellQuote(params.topicDir)}\` 与 \`node tools/evidence-capture/capture.mjs ${shellQuote(params.topicDir)}\` 抓取 2x 高清原件截图及 \`anchorBoxes\` 至 \`素材/evidence/\`；`,
    `3. 以 \`文案/scene-ir.json\` 的冲突骨架、幕节奏与推荐编辑部母版为起点，严格遵循 \`AGENTS.md\` 与 \`references/pipeline.md\` 连续推进阶段 0.5 白话台账 → 阶段 1 口播双轨定稿并通过 \`node tools/feishu-review/review-script.mjs ${shellQuote(params.topicDir)}\` 推送飞书由我审阅同意后，再执行审音与豆包配音 → 阶段 2–5 三级子分镜实现与静帧快验 → 阶段 6 声音设计 → 阶段 7 8 平台交付包（\`cover-package.mjs\`）、\`deliver-prep.mjs --bundle\`、独立终审与 \`--deliver --no-open\` 无头归档入成片库。`,
    ...(evoBlock ? ['', evoBlock] : []),
    '',
    INVESTIGATION_EXECUTION_BRIEF,
  ].join('\n');
}

export function buildManualTopicProductionPrompt(params: {
  topicId: string;
  title: string;
  topicDir: string;
  durationTier?: string;
  narrativeType?: NarrativeModelType | string;
}): string {
  const hasExplicitTier = Boolean(params.durationTier && /^T[1-4]/i.test(params.durationTier));
  const shortTier = hasExplicitTier ? toShortDurationTier(params.durationTier) : null;
  const budget = shortTier ? TIER_BUDGET_DESC[shortTier] : null;
  const narrativeType = normalizeNarrativeModel(params.narrativeType, params.title);
  const evoBlock = getEvolutionPromptSnippet(narrativeType);

  return [
    `你正在执行手动新建选题 **${params.topicId}「${params.title}」** 的全流程制作任务（本会话为该选题的唯一专属会话，后续所有工序都在本会话内完成，直到归档交付至成片库）。`,
    '',
    '请按以下顺序推进：',
    '1. 先执行 `node tools/shared/sync-bridge.mjs` 自动刷新工作台桥接；',
    budget
      ? `2. 选题目录已创建在 \`${params.topicDir}\`，当前已指定目标时长架构：**${budget.label}（${budget.targetDuration}，${budget.wordBudget}，证据深度：${budget.evidenceDepth}）**；`
      : `2. 选题目录已创建在 \`${params.topicDir}\`，**当前不预设时长档位**——必须先完成阶段 0 一手实证调查，再基于可核实证据密度推荐 T1–T4 档位并等待用户拍板；`,
    `3. 启动阶段 0 双轨取证（**严禁直接把完整中文长标题/问句裸传给 \`research.mjs search\`**）：拆出 2–4 个核心实体短词与对应英文学术词，① 学术轨先不带 \`--topic-dir\` 执行 \`node tools/paper-research/research.mjs search "<核心短词>" --en "<English terms>"\` 预览确认切题后再带 \`--topic-dir ${shellQuote(params.topicDir)}\` 落盘；② 产业/公告/国标轨联网检索一手直链并用 \`add-fact --topic-dir ${shellQuote(params.topicDir)}\` 入账；③ 核验无误后运行 \`research.mjs lock --topic-dir ${shellQuote(params.topicDir)}\` 冻结 \`文案/locked-evidence.json\`，再运行 \`node tools/evidence-capture/capture.mjs ${shellQuote(params.topicDir)}\` 抓取 2x 高清原件截图至 \`素材/evidence/\`；`,
    budget
      ? `4. 补全 \`文案/topic-brief.json\`，随后连续推进阶段 0.5 白话台账、阶段 1 口播双轨定稿并通过 \`node tools/feishu-review/review-script.mjs ${shellQuote(params.topicDir)}\` 推送飞书获我审阅同意后再进豆包配音、三级子分镜实现、声音设计、8 平台交付包、前置 QA 与独立终审，直至无头归档交付至成片库。`
      : '4. **【必须暂停确认】阶段 0 取证完成后，对照 `references/narrative-architectures.md` 向用户汇报一手证据简报与 T1–T4 推荐档位，待用户明确拍板确认档位后，回填 `durationTier` 至 `选题.json` 与 `文案/topic-brief.json`，再一路推进阶段 0.5–7 直至归档交付至成片库。**',
    ...(evoBlock ? ['', evoBlock] : []),
    '',
    INVESTIGATION_EXECUTION_BRIEF,
  ].join('\n');
}
