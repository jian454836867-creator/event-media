/**
 * Agent 驱动任务 Prompt 模板库（彻底解决半截文案 + 内置电影级三风格封面生图规范 + T1–T4 叙事架构）
 */
import { DURATION_TIER_MAP, NARRATIVE_MODELS, PLATFORM_SPECS, TRACK_MAP } from './tracks.mjs';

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
5. 每条候选必须包含：id, trackId, trackName, isHotAcademicFused: true, hotTrigger, academicBackbone, timelinessMode, freshnessAnchor72h, narrativeType, narrativeLabel, uniqueThesis（一句反常识独有观点）, viewerTakeaway, openingContrast（严禁“先别急/贵出来的钱去了哪/我们把公开资料摊开看”等空话）, missingEvidenceNote, namedEntities, categoryAlias, titleFormulaId, platformTitles（完整 8 平台键）, coverPrompts（按上方封面生图提示词规范输出 line1/line2/subTitle/sceneMood/sceneSummary 及 cinema/surreal/macro 中英双语 prompts）, factClaims（≥2 条含精确数值与真实 URL）, visualRecipe, agentConversationId（填当前环境变量 ANTIGRAVITY_CONVERSATION_ID）。
6. 写完候选数组后，读取 \`tools/topic-radar/.radar-state.json\`（若不存在则创建），把本次生成并通过 \`tools/topic-radar/gates.mjs\` 校验的候选写入 \`state.candidates\` 并保存，最后简短汇报本次生成的候选清单。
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

  return [
    '你正在执行「event-media-v3 全赛道自动找选题」任务（由工作台「新建选题」按钮发起，本会话为当前批次的唯一工作会话）。',
    '',
    trackHint,
    `当前赛道配额参考：${quotaSummary}`,
    lockHint,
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
执行与交付核心约定（唯一权威口径见 \`AGENTS.md\`、\`SKILL.md\`、\`references/pipeline.md\` 与 \`references/final-review.md\`，严禁偏离）：
- **标准工序**：阶段 0 选题与一手调研取证（\`research.mjs\` + \`capture.mjs\`） → 口播写稿与豆包配音（遵循 \`references/scriptwriter-persona.md\`，先审音后配音，产出 \`review/audio_qa_report.json\`） → 三级子分镜与逐镜头实现（\`prepare.mjs\` + \`build-cues.mjs\` + \`splitShotByCues\` / \`scopedCue\`，遵循四类子分镜纯粹性红线） → 声音设计（\`sfx-source.py vault\` 本地 CC0 优先） → 8 平台交付包校验与前置 QA → 关键静帧抽检与独立终审 → 归档入成片库。
- **封面与 8 平台交付包**：严禁自动生成封面图片或做封面图核验（仅在立项简报与 \`交付包/package.json\` 保留生图提示词）；但 **8 平台文本/结构交付包**须在归档前通过 \`node workbench/scripts/cover-package.mjs\` 与 \`node tools/qa/pre-deliver-qa.mjs\` 硬校验。
- **默认不渲染整片 MP4**：全程以 \`node tools/qa/verify-episode.mjs --topic "<选题目录>"\`（含零依赖 \`tsc\`、\`cue()\` 零漏词门禁与单 Chromium 关键静帧抽检）和独立 subagent 终检为准，**不执行耗时的整片 MP4 渲染**；终审通过后直接执行 \`node workbench/scripts/open.mjs "<工程目录>" --deliver --no-open --title "<标题>"\` 归档进「成片库」即任务完成。
- **联网白名单与零 \`npx\`**：调用 \`research.mjs\` / \`capture.mjs\` / \`fetch.mjs\` / \`tts_doubao_engine.py\` / \`sfx-source.py\`（仅 \`search\`/\`get\`）时首次即显式开网，无需单独 \`--test-connection\`；严禁裸跑 \`npx tsc\` / \`npx remotion\`。
`;

export function buildManualTopicAgentPrompt({ topicId, title, topicDir, durationTier = 'T2' } = {}) {
  const tier = DURATION_TIER_MAP[durationTier] || DURATION_TIER_MAP.T2;
  return [
    `你正在执行新选题 **${topicId}「${title}」** 的全流程制作任务（本会话为该选题的唯一专属会话，后续所有工序都在本会话内完成，直到归档交付至成片库）。`,
    '',
    '请按以下顺序推进：',
    '1. 先执行 `node tools/topic-radar/sync-bridge.mjs` 自动刷新工作台桥接。',
    `2. 选题目录已创建在 \`${topicDir}\`，目标时长架构：**${tier.name}（${tier.targetDuration}，${tier.wordBudget}，${tier.structureName}，证据深度：${tier.evidenceDepth}）**。`,
    `3. 立刻启动阶段 0：联网查 72h 最新动态 + 运行 \`node tools/paper-research/research.mjs search ${shellQuote(title)} --topic-dir ${shellQuote(topicDir)}\` 落盘可溯源文献档案 + 运行 \`node tools/evidence-capture/capture.mjs ${shellQuote(topicDir)}\` 自动抓取网页/论文/国标 2x 高清原件截图与 \`focusBox\` 坐标至 \`素材/evidence/\`。`,
    '4. 同步补全 `文案/topic-brief.json`（含完整不截断的 8 平台标题 + cinema/surreal/macro 三套中英双语封面生图提示词 `coverPrompts`）与 `文案/cover-prompts.md`。',
    INVESTIGATION_EXECUTION_BRIEF.trim(),
    '5. 完成后给出简短立项简报，并直接连续推进口播写稿、豆包配音、三级子分镜实现、声音设计、前置 QA、关键静帧独立终审，直至归档交付至成片库。',
  ].join('\n');
}

export function buildPromoteResumePrompt({ topicId, title, topicDir, durationTier = 'T2', briefPath } = {}) {
  const tier = DURATION_TIER_MAP[durationTier] || DURATION_TIER_MAP.T2;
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
    `2. 读取 \`${briefPath}\`（内含独有观点、72h 热点、学术底座、8 平台标题、${tier.id} 2.0 叙事骨架、\`tierRecommendation\` 证据增补目标与封面生图提示词 \`coverPrompts\`）以及 \`文案/research-dossier.md\` 与 \`文案/locked-evidence.json\`（**立项已固化锁定的种子证据，严禁覆盖丢失**）；请先按 \`tierRecommendation.minAdditionalSources\` 增量运行 \`node tools/paper-research/research.mjs search ... --topic-dir ${shellQuote(topicDir)}\` 补足去重一手材料（脚本会自动置顶保留全部锁定证据并去重追加），再运行 \`node tools/evidence-capture/capture.mjs ${shellQuote(topicDir)}\` 自动抓取原件高清证据截图与 \`focusBox\` 坐标至 \`素材/evidence/\`；`,
    '3. 遵循仓库 `AGENTS.md`、`SKILL.md`、`references/narrative-architectures.md` 与 `references/scriptwriter-persona.md`，连续推进口播定稿与豆包配音 → 三级子分镜实现 → 声音设计 → 8 平台交付包与前置 QA → 关键静帧独立终审 → `--deliver --no-open` 归档入成片库（若需要确认大纲或风格，先简明列出关键确认项再继续）。',
    INVESTIGATION_EXECUTION_BRIEF.trim(),
  ].join('\n');
}
