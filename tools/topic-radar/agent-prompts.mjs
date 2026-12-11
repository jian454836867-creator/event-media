/**
 * Agent 驱动任务 Prompt 模板库（彻底解决半截文案 + 内置电影级三风格封面生图规范 + T1–T4 叙事架构）
 */
import { DURATION_TIER_MAP, NARRATIVE_MODELS, PLATFORM_SPECS, TRACK_MAP } from './tracks.mjs';
import { compileEvolutionContext } from '../taste-engine/compile-context.mjs';

function buildEvolutionPromptBlock({ narrativeType = '', platformId = '' } = {}) {
  try {
    const ctx = compileEvolutionContext({ narrativeType, platformId });
    const block = String(ctx?.promptBlock || '').trim();
    return block ? block.slice(0, 750) : '';
  } catch {
    return '';
  }
}

/** POSIX 单引号安全转义，阻断双引号 / 反引号 / $() shell 注入 */
export function shellQuote(raw) {
  const s = String(raw ?? '').replace(/[\r\n\0]+/g, ' ');
  return `'${s.replace(/'/g, "'\\''")}'`;
}

const COVER_PROMPT_RULES = `
封面生图提示词规范（内置三风格 × 三画幅全铺满电影级构图标准）：
- line1：主标题第 1 行（4–7 字，如“睡超8小时”）
- line2：主标题第 2 行（5–8 字，如“反而加速衰老”）
- subTitle：副标题（10–16 字，补充一手数据背书）
- sceneMood：配色氛围（如 "teal_amber" | "emerald_gold"）
- sceneSummary：一句画面视觉隐喻摘要
- prompts：必须输出 3 套电影级基础生图词（cinema 电影光影感 / surreal 超现实大片 / macro 商业微距感），每套含中文 zh 与英文 en，严格遵循全铺满无黑边、中景/中央具象物理隐喻物、冷暖高级电影撞色、无任何文字/数字/水印；
- 落盘与展示时会自动调用 \`tools/topic-radar/tracks.mjs\` 内置的 \`buildRatioSpecificPrompt\` 展开为 **3:4（上空下实重心偏下） / 9:16（重心下三分之一） / 16:9（左空右实）** 三种画幅全铺满中英双语生图词，并同步预写入 \`交付包/package.json\` 以 100% 兼容「封面与发布包」工作台。
`;

const OUTPUT_CONTRACT_RULES = `
输出落盘硬要求：
1. 必须先执行一次 \`node tools/topic-radar/sync-bridge.mjs\`（自动刷新本地桥接端口与 Token，确保工作台不断连）。
2. 每条候选必须同时具备：
   - 72h 实时热点触发（使用 search_web 搜索真实近期讨论，带真实原文 URL 与发布日期）
   - 学术/一手实证底座（调用 \`node tools/paper-research/research.mjs search "<关键词>"\` 获取真实论文/数据 URL 与精确数值锚点，严禁编造数字）
3. 6 大叙事类型（ledger 账目型 / cost 代价型 / rule 规则型 / process 过程型 / contrast 对照型 / identity 身份型）**每个类型最多只输出 1 个最优选**。
4. 8 平台标题硬规则（与封面工作台 100% 对齐，**必须完整成句、严禁半截话、严禁截断**）：
   ${PLATFORM_SPECS.map((p) => `- ${p.id}（${p.name}）：≤ ${p.maxChars} 字${p.debrand ? '（必须将具体品牌名替换为品类泛称，严禁直接带品牌名）' : ''}`).join('\n   ')}
5. 每条候选必须包含：id, trackId, trackName, isHotAcademicFused: true, hotTrigger, academicBackbone, timelinessMode, freshnessAnchor72h, narrativeType, narrativeLabel, uniqueThesis（一句反常识独有观点）, viewerTakeaway, openingContrast（严禁“先别急/贵出来的钱去了哪/我们把公开资料摊开看”等空话）, missingEvidenceNote（仅作合规台账风控备忘，不进入口播台词）, namedEntities, categoryAlias, titleFormulaId, platformTitles（完整 8 平台键）, coverPrompts（按上方封面生图提示词规范输出 line1/line2/subTitle/sceneMood/sceneSummary 及 cinema/surreal/macro 中英双语 prompts）, factClaims（≥2 条，每条只聚焦 1 个核心主张且 ≤4 个数字，含真实 publisher、事件/报道 date、epistemicGrade、真实 sourceUrl 及可选 perUnitAccount 单台/单人实账；严禁把多条事件混装或写成“X 年 Y 期刊指出”报幕句）, visualRecipe, agentConversationId（填当前环境变量 ANTIGRAVITY_CONVERSATION_ID）。
6. 【写库硬约束】严禁手工改写 \`tools/topic-radar/.radar-state.json\`；写完候选数组后先写入临时 JSON，再执行 \`node tools/topic-radar/radar-ingest.mjs --input <tmp.json>\` 强制过六关两锁、防重锁与原子落盘，最后简短汇报入库结果。
`;

export function buildDiscoverAgentPrompt({ trackId = '', recentNarratives = [], trackQuotas = [] } = {}) {
  const trackHint = trackId && TRACK_MAP[trackId]
    ? `本次聚焦赛道：**${TRACK_MAP[trackId].name} (${trackId})**，产出自该赛道切入但覆盖不同叙事类型的 2–4 个最优选。`
    : `本次执行**全赛道轮盘发现**，请按当前赛马配额优先覆盖高权重赛道并保留低权探索，**6 大叙事类型（${Object.values(NARRATIVE_MODELS).map((n) => n.label).join('/')}）每个类型只精选 1 个最强候选（共 6 张）**。`;

  const lockHint = recentNarratives.length
    ? `连续两期防重提示：上一期已使用「${NARRATIVE_MODELS[recentNarratives[0]]?.label || recentNarratives[0]}」，本次请优先把其他 5 类排在前面。`
    : '当前无连续防重限制。';

  const quotaSummary = trackQuotas.length
    ? trackQuotas.map((q) => `${q.shortName}:${q.sharePct}%`).join(' | ')
    : '8 赛道等权冷启动';

  const evoBlock = buildEvolutionPromptBlock({ narrativeType: recentNarratives[0] || '' });

  return [
    '你正在执行「event-media-v3 全赛道自动找选题」任务（由工作台「新建选题」按钮发起，本会话为当前批次的唯一工作会话）。',
    '',
    trackHint,
    `当前赛道配额参考：${quotaSummary}`,
    lockHint,
    ...(evoBlock ? ['', evoBlock] : []),
    '',
    COVER_PROMPT_RULES.trim(),
    '',
    OUTPUT_CONTRACT_RULES.trim(),
    '',
    '完成后请直接结束本轮并简短汇报本次写入工作台的 6 类最优候选清单即可（本会话只负责找选题；用户在工作台点击「一键立项」后，系统会为每个立项选题单独开启专属制作会话一路做到交付成片库）。',
  ].join('\n');
}

export function buildKeywordAgentPrompt({ keyword, trackId = 'wealth-biz', recentNarratives = [] } = {}) {
  const track = TRACK_MAP[trackId] || { id: 'wealth-biz', name: '日常消费与商业账本' };
  const lockHint = recentNarratives.length
    ? `连续防重提示：上一期已使用「${NARRATIVE_MODELS[recentNarratives[0]]?.label || recentNarratives[0]}」，请优先换用其他叙事类型。`
    : '';

  return [
    `你正在执行「event-media-v3 热点词融合深挖」任务（由工作台发起，本会话为该选题的唯一专属会话）。`,
    `用户指定的热点主题词：**「${keyword}」**（建议归属赛道：${track.name} / ${track.id}）。`,
    lockHint,
    '',
    '请围绕该主题词执行：',
    `1. 用 search_web 搜索「${keyword}」最近 72 小时的真实讨论、价格/规则变化或官方通报（提取精确数字与原文 URL）。`,
    `2. 调用 \`node tools/paper-research/research.mjs search ${shellQuote(keyword)}\` 检索相关的学术论文、经济周期/行为机制或行业实证数据作为深层底座。`,
    `3. 从 2–3 个**不同叙事类型**（如账目型 / 规则型 / 过程型 / 身份型，每类最多 1 个最优选）切入，各自提炼一个有独有观点的完整选题候选，写入 \`tools/topic-radar/.radar-state.json\` 的 \`candidates\` 顶部（保留原有未冲突候选或置顶展示）。`,
    '',
    COVER_PROMPT_RULES.trim(),
    '',
    OUTPUT_CONTRACT_RULES.trim(),
    '',
    '写盘完成后请直接结束本轮并简短汇报生成的候选清单即可（本会话只负责选题深挖；用户在工作台点「一键立项」后会为该选题单独开启专属制作会话做到底）。',
  ]
    .filter(Boolean)
    .join('\n');
}

const INVESTIGATION_EXECUTION_BRIEF = `
执行与交付核心约定（唯一权威口径见 \`AGENTS.md\`、\`SKILL.md\`、\`references/pipeline.md\`、\`references/script-ear-check.md\` 与 \`references/final-review.md\`，严禁偏离）：
- **标准工序**：阶段 0 选题与一手调研取证（\`research.mjs\` + \`lock\` + \`capture.mjs\`） → **阶段 0.5 口语转译台账**（\`文案/vernacular-ledger.json\`，完成口语结论、人民币锚点与 \`visual_only_terms\` 眼耳分流） → **阶段 1A 自由口播初稿**（\`voiceover-draft.md\`，禁预标 \`S01..Sxx\`，双峰节奏：长段 100–145 字 + 2–4 段 56–75 字短段） → **阶段 1B 剧本落盘与 0 费用听感门禁**（\`文案/script.json\` 必须带 \`schema_version: 2\` 与每段 \`fact_ids\` / \`fact_exempt\`，跑 \`hotwords.mjs scan\` 冻结 \`v0-script.json\` 并过 \`LS01–LS12\`） → **阶段 1.5 配音前盲听子代理**（按 \`references/script-ear-check.md\` 产出 \`文案/review/script-ear-check.json\` 锁定 \`spoken_text_hash\`） → **阶段 1.8/1.9 审音与豆包配音**（\`verify-pronunciation\` + \`tts_doubao_engine.py\` 三锁齐备才联网，产出 \`review/audio_qa_report.json\`） → 三级子分镜与逐镜头实现（\`prepare.mjs\` + \`build-cues.mjs\` + \`splitShotByCues\` / \`scopedCue\`） → 声音设计（\`sfx-source.py vault\`） → 8 平台交付包校验与前置 QA → 关键静帧抽检与独立终审 → 归档入成片库。
- **封面与 8 平台交付包**：严禁自动生成封面图片或做封面图核验（仅在立项简报与 \`交付包/package.json\` 保留生图提示词）；但 **8 平台文本/结构交付包**须在归档前通过 \`node workbench/scripts/cover-package.mjs\` 与 \`node tools/qa/pre-deliver-qa.mjs\` 硬校验。
- **默认不渲染整片 MP4**：全程以 \`node tools/qa/verify-episode.mjs --topic "<选题目录>"\`（含零依赖 \`tsc\`、\`cue()\` 零漏词门禁与单 Chromium 关键静帧抽检）和独立 subagent 终检为准，**不执行耗时的整片 MP4 渲染**；终审通过后直接执行 \`node workbench/scripts/open.mjs "<工程目录>" --deliver --no-open --title "<标题>"\` 归档进「成片库」即任务完成。
- **联网白名单与零 \`npx\`**：调用 \`research.mjs\` / \`capture.mjs\` / \`fetch.mjs\` / \`tts_doubao_engine.py\` / \`sfx-source.py\`（仅 \`search\`/\`get\`）时首次即显式开网，无需单独 \`--test-connection\`；严禁裸跑 \`npx tsc\` / \`npx remotion\`。
`;

export function buildManualTopicAgentPrompt({ topicId, title, topicDir, durationTier = '', narrativeType = '' } = {}) {
  const tier = durationTier ? DURATION_TIER_MAP[durationTier] : null;
  const evoBlock = buildEvolutionPromptBlock({ narrativeType });
  return [
    `你正在执行新选题 **${topicId}「${title}」** 的全流程制作任务（本会话为该选题的唯一专属会话，后续所有工序都在本会话内完成，直到归档交付至成片库）。`,
    '',
    '请按以下顺序推进（严格对齐 CLI 先调研后定档路线）：',
    '1. 先执行 `node tools/topic-radar/sync-bridge.mjs` 自动刷新工作台桥接。',
    tier
      ? `2. 选题目录已创建在 \`${topicDir}\`，当前已锁定目标时长架构：**${tier.name}（${tier.targetDuration}，${tier.wordBudget}，${tier.structureName}，证据深度：${tier.evidenceDepth}）**。`
      : `2. 选题目录已创建在 \`${topicDir}\`，**当前不预设时长档位**——严禁拍脑袋先定 T1–T4，必须先完成阶段 0 实证调查，再给出推荐并等用户拍板定档。`,
    `3. 立刻启动阶段 0 双轨取证（**严禁直接把完整中文长标题/问句裸传给 \`research.mjs search\`**）：先从标题拆出 2–4 个核心实体短词与对应英文学术词，① 学术轨先不带 \`--topic-dir\` 执行 \`node tools/paper-research/research.mjs search "<核心短词>" --en "<English academic terms>"\` 预览 \`facts_preview\`，确认 100% 切题后再带 \`--topic-dir ${shellQuote(topicDir)}\`（或单篇 \`arxiv\` / \`doi\`）落盘（如草稿需重洗可加 \`--replace-unlocked\`）；② 产业/国标/公告轨联网查 72h 最新动态与企业公告/研报/国标直链，并用 \`node tools/paper-research/research.mjs add-fact --topic-dir ${shellQuote(topicDir)} --url "<直链>" --title "<标题>" --publisher "<机构>" --year "<年>" --quote "<原文摘录>"\` 规范入账；③ 核验无误后运行 \`node tools/paper-research/research.mjs lock --topic-dir ${shellQuote(topicDir)}\` 冻结 \`文案/locked-evidence.json\`，再运行 \`node tools/evidence-capture/capture.mjs ${shellQuote(topicDir)}\` 抓取 2x 高清原件截图与 \`focusBox\` 坐标至 \`素材/evidence/\`。`,
    tier
      ? '4. 同步补全 `文案/topic-brief.json`（含完整不截断的 8 平台标题 + cinema/surreal/macro 三套中英双语封面生图提示词 `coverPrompts`）与 `文案/cover-prompts.md`。'
      : '4. 阶段 0 调查完成后，严格依据实际核实的一手信源数量、学术纵深、时效属性与视觉证据完备度，对照 `references/narrative-architectures.md`（及 `tools/topic-radar/tracks.mjs` 的 `recommendDurationTier` 4 维打分 + 3 条硬天花板），向用户汇报 **阶段 0 取证简报** 与 **T1–T4 2.0 推荐时长档位及量化理由**（若触发封顶如 T1，同时说明升档至 T2/T3 还需补充哪些一手信源）。',
    ...(evoBlock ? ['', evoBlock, ''] : []),
    INVESTIGATION_EXECUTION_BRIEF.trim(),
    tier
      ? '5. 完成后给出简短立项简报，并直接连续推进阶段 0.5 口语转译台账、阶段 1A/1B 口播写稿与 LS01–LS12、阶段 1.5 盲听签章、豆包配音、三级子分镜实现、声音设计、前置 QA、关键静帧独立终审，直至归档交付至成片库。'
      : '5. **【必须暂停确认】在用户明确拍板确认最终时长档位前，严禁擅自回填 `durationTier`、严禁进入口播写稿或豆包配音。** 请向用户提供清晰选择：① 按推荐档位开做；② 手动指定其他档位（T1/T2/T3/T4，若当前证据不足以支撑所选档位则先定向补挖一手材料）；③ 调整切角或暂缓。待用户确认档位后，再将最终 `durationTier` 回填至 `选题.json`、`文案/topic-brief.json`（含 8 平台标题与三套 `coverPrompts`）及 `文案/cover-prompts.md`，并一路全自动推进阶段 0.5 台账、口播写稿、盲听签章、豆包配音、三级子分镜实现、声音设计、前置 QA、关键静帧独立终审，直至归档交付至成片库。',
  ].join('\n');
}

export function buildPromoteResumePrompt({ topicId, title, topicDir, durationTier = 'T2', briefPath, narrativeType = '' } = {}) {
  const tier = DURATION_TIER_MAP[durationTier] || DURATION_TIER_MAP.T2;
  const evoBlock = buildEvolutionPromptBlock({ narrativeType });
  return [
    `【新选题专属制作会话】我已在工作台选定本选题并完成立项，本会话为 **${topicId}** 的唯一专属制作会话，请在本会话内一路推进全部工序，直到归档交付至成片库！`,
    '',
    `- **选题编号**：\`${topicId}\``,
    `- **选定主标题**：${title}`,
    `- **选题目录**：\`${topicDir}\``,
    `- **目标时长架构**：${tier.name}（${tier.targetDuration} · ${tier.wordBudget} · ${tier.structureName}）`,
    `- **立项简报路径**：\`${briefPath}\``,
    '',
    '请立刻执行：',
    '1. 运行 `node tools/topic-radar/sync-bridge.mjs` 保持桥接最新；',
    `2. 读取 \`${briefPath}\`（内含独有观点、72h 热点、学术底座、8 平台标题、${tier.id} 2.0 叙事骨架、\`tierRecommendation\` 证据增补目标与封面生图提示词 \`coverPrompts\`）以及 \`文案/research-dossier.md\` 与 \`文案/locked-evidence.json\`（**立项已固化锁定的种子证据，严禁覆盖丢失**）；请先按 \`tierRecommendation.minAdditionalSources\` 增量补足去重一手材料：**严禁裸传长问句给 \`research.mjs\`**，学术轨先以核心短词 + \`--en "<English terms>"\` 不带 \`--topic-dir\` 试搜预览，确认切题后再带 \`--topic-dir ${shellQuote(topicDir)}\`（或精准 \`arxiv\` / \`doi\`）增量落盘，非学术一手网页（公告/研报/国标）用 \`add-fact --topic-dir ${shellQuote(topicDir)}\` 入账（脚本自动置顶保留全部锁定证据并去重追加），再运行 \`node tools/evidence-capture/capture.mjs ${shellQuote(topicDir)}\` 自动抓取原件高清证据截图与 \`focusBox\` 坐标至 \`素材/evidence/\`；`,
    '3. 遵循仓库 `AGENTS.md`、`SKILL.md`、`references/narrative-architectures.md`、`references/scriptwriter-persona.md` 与 `references/script-ear-check.md`，连续推进阶段 0.5 口语转译台账 → 阶段 1A/1B 口播定稿与 LS01–LS12 → 阶段 1.5 盲听签章 → 审音与豆包配音 → 三级子分镜实现 → 声音设计 → 8 平台交付包与前置 QA → 关键静帧独立终审 → `--deliver --no-open` 归档入成片库（若需要确认大纲或风格，先简明列出关键确认项再继续）。',
    ...(evoBlock ? ['', evoBlock, ''] : []),
    INVESTIGATION_EXECUTION_BRIEF.trim(),
  ].join('\n');
}
