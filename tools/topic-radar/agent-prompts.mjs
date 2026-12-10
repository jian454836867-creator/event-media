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

export function buildManualTopicAgentPrompt({ topicId, title, topicDir, durationTier = 'T2' } = {}) {
  const tier = DURATION_TIER_MAP[durationTier] || DURATION_TIER_MAP.T2;
  return [
    `你正在执行新选题 **${topicId}「${title}」** 的全流程制作任务（本会话为该选题的唯一专属会话，后续所有工序都在本会话内完成，直到交付到成片库）。`,
    '',
    '请按以下顺序推进：',
    '1. 先执行 `node tools/topic-radar/sync-bridge.mjs` 自动刷新工作台桥接。',
    `2. 选题目录已创建在 \`${topicDir}\`，目标时长架构：**${tier.name}（${tier.targetDuration}，${tier.wordBudget}，${tier.structureName}，证据深度：${tier.evidenceDepth}）**。`,
    `3. 立刻按仓库 \`SKILL.md\`、\`references/narrative-architectures.md\` 与 \`references/scriptwriter-persona.md\`（口播写稿主理人人设与语感铁律）启动阶段 0：联网查 72h 最新动态 + 运行 \`node tools/paper-research/research.mjs search ${shellQuote(title)} --topic-dir ${shellQuote(topicDir)}\` 落盘可溯源文献档案 + 运行 \`node tools/evidence-capture/capture.mjs ${shellQuote(topicDir)}\` 自动抓取网页/论文/国标 2x 高清原件截图与 \`focusBox\` 坐标至 \`素材/evidence/\`。`,
    '4. 同步补全 `文案/topic-brief.json`（含完整不截断的 8 平台标题 + cinema/surreal/macro 三套中英双语封面生图提示词 `coverPrompts`）与 `文案/cover-prompts.md`。',
    '5. **封面、配音、画面与字幕硬红线**：① 严禁自动生成封面图片、严禁执行封面核验（封面由用户在工作台「封面与发布包」手动制作，提供生图提示词即可）；② **真实视频片头、严格三源优先级与留痕硬制度**：开场 `S01` 必须抓眼球，严禁纯模板开场，配合 `assets/lib/CinematicHook.tsx` 做 2–3 镜动作快切；**必须先找真实查证素材并留痕**，视频来源严格按 **首选：真实搜索到的查证视频/实拍（`素材/raw/`，登记 `sourceUrl`/`sourceNote`） → 次选：大模型生成电影级视频（`素材/ai-video/`，登记 `realVideoSearchLog`+`prompt`+`fallbackReason`） → 备选：免费可商用素材库（`node tools/broll-fetch/fetch.mjs` → `素材/broll/`，自动写 `manifest.json` 留痕，严禁当案件证据）**；**全片模板/卡片镜头严禁连续 3 个挨着用**（最多连续 2 个），中间必须穿插真实视频转场，模板时长可适当缩短保持紧凑；③ 写 `script.json` 的 `tts_text` 时，**≥ 4 位的数量/金额/统计数字必须保留英文千分位逗号**（如 `3,464 款`、`1,054 款`），**3 位数 + 款/期/型**直接写中文基数词（如 `三百五十四款`，`display_text` 保留阿拉伯数字），年份如 `2022 年` 与编号不加逗号；④ **画面去噪与按需取证**：**严禁在镜头顶部添加 `CHAPTER 01/02/03`、`PROLOGUE`、`EPILOGUE` 等章节胶囊/眉标**；只在核心反直觉铁证、法规/国标/招股书原文条款处按需插入真实原件截图，相邻两张截图必须间隔 **≥ 25–35 秒**；统一用 `assets/lib/EvidenceShot.tsx` 做超近景 2.5D 特写 + **纯荧光黄笔触扫过具体证据行（严禁红框）**，并用 `cue()` 实现说到哪里划到哪里；⑤ **声画逐字咬合**：配音后运行 `node tools/cue-sync/build-cues.mjs` 生成 `src/cueMap.ts`，关键数字/卡片/要点/划重点必须用 `cue()` + `assets/lib/VoiceSync.tsx` 实现「读到哪、哪动起来」；⑥ 口播生成字幕时，**单条字幕必须硬控制在 ≤ 20–22 个汉字**，全程大字单行不折两行，且**字号固定 `46px`、底距固定 `24px`**；⑦ **音效本地优先**：SFX 一律先跑 `python3 assets/scripts/sfx-source.py vault` 从本机常驻 CC0 库秒取，缺特殊拟音才联网下载（下载后自动入库）。',
    '6. **三级子分镜架构、联网白名单与零 `npx` 校验**：① 严格采用「幕 → 母分镜整段配音（`10s–28s`）→ 四类视觉子分镜」架构：用 `cueMap.ts` 的 `splitShotByCues` 按台词停顿气口切分子镜、`scopedCue` 驱动子镜本地词轴，`evidence_video` 用 `PureEvidenceVideo.tsx`（0 数据卡遮挡，`3.5s–7.0s`）、`bridge_data` 用 `LoopingBgVideo.tsx` 低干扰过桥衬底拆数据（`5.5s–14.0s`）、`evidence_doc` 用 `EvidenceShot.tsx`（`>= 8.0s`，相邻间隔 `>= 25s`）、`mechanism_canvas`（`6.0s–14.0s`，最多连续 2 镜），并在 `素材/asset-coverage.json` 按子分镜粒度如实登记 `shotRole` 与 `parentShotId`；② 调用 `research.mjs` / `capture.mjs` / `fetch.mjs` / `tts_doubao_engine.py` / `sfx-source.py`（`search`/`get` 联网子命令，不含离线 `vault`）时首次即显式开网（无需单独跑 `--test-connection`）；③ 类型检查与交付门禁统一执行 `node tools/qa/verify-episode.mjs --topic "项目输出/<编号>"` 与 `node tools/qa/pre-deliver-qa.mjs "项目输出/<编号>"`，静帧抽检用 `node tools/qa/sample-stills.mjs`（3D 翻转取 `at + Math.round(dur * 0.7)`），严禁裸跑 `npx tsc` / `npx remotion`。',
    '7. 完成后请给出简短立项简报，并直接按阶段推进口播写稿、分镜搭建、配音合成、渲染直到交付到成片库为止。',
  ].join('\n');
}

export function buildPromoteResumePrompt({ topicId, title, topicDir, durationTier = 'T2', briefPath } = {}) {
  const tier = DURATION_TIER_MAP[durationTier] || DURATION_TIER_MAP.T2;
  return [
    `【新选题专属制作会话】我已在工作台选定本选题并完成立项，本会话为 **${topicId}** 的唯一专属制作会话，请在本会话内一路推进全部工序，直到交付到成片库！`,
    '',
    `- **选题编号**：\`${topicId}\``,
    `- **选定主标题**：${title}`,
    `- **选题目录**：\`${topicDir}\``,
    `- **目标时长架构**：${tier.name}（${tier.targetDuration} · ${tier.wordBudget} · ${tier.structureName}）`,
    `- **立项简报路径**：\`${briefPath}\``,
    '',
    '请立刻执行：',
    '1. 运行 `node tools/topic-radar/sync-bridge.mjs` 保持桥接最新；',
    `2. 读取 \`${briefPath}\`（内含独有观点、72h 热点、学术底座、8 平台标题、${tier.id} 叙事骨架与封面生图提示词 \`coverPrompts\`）以及 \`文案/research-dossier.md\`，并先运行 \`node tools/evidence-capture/capture.mjs ${shellQuote(topicDir)}\` 自动抓取原件高清证据截图与 \`focusBox\` 坐标至 \`素材/evidence/\`；`,
    '3. 按仓库 `SKILL.md`、`references/narrative-architectures.md` 与 `references/scriptwriter-persona.md`（写口播稿前必读，严格按实战派主理人人设、碎句气口、数据体感化、生活化降维比喻及绝对禁用词零容忍撰写）开始执行 **阶段 1 口播文案定稿 → 阶段 2 分镜与镜头卡工程 → 配音与字幕 → 渲染预览 → 交付到成片库**（若需要我确认大纲或风格，先简明列出关键确认项再继续）。',
    '4. **封面、配音、画面与字幕硬红线（务必遵守）**：① 严禁自动生成封面图片、严禁做封面图片核验或交付包阻塞校验（封面由我自己在工作台「封面与发布包」手动制作，你的终点是把正片完整交付到成片库）；② **真实视频片头、严格三源优先级与留痕硬制度**：开场 `S01` 必须抓眼球，严禁纯模板开场，配合 `assets/lib/CinematicHook.tsx` 做 2–3 镜动作快切；**必须先找真实查证素材并留痕**，视频来源严格按 **首选：真实搜索到的查证视频/实拍（`素材/raw/`，登记 `sourceUrl`/`sourceNote`） → 次选：大模型生成电影级视频（`素材/ai-video/`，登记 `realVideoSearchLog`+`prompt`+`fallbackReason`） → 备选：免费可商用素材库（`node tools/broll-fetch/fetch.mjs` → `素材/broll/`，自动写 `manifest.json` 留痕，严禁当案件证据）**；**全片模板/卡片镜头严禁连续 3 个挨着用**（最多连续 2 个），中间必须穿插真实视频转场，模板时长可适当缩短保持紧凑；③ 写 `script.json` 的 `tts_text` 时，**≥ 4 位的数量/金额/统计数字必须保留英文千分位逗号**（如 `3,464 款`、`1,054 款`），**3 位数 + 款/期/型**直接写中文基数词（如 `三百五十四款`，`display_text` 保留阿拉伯数字），年份如 `2022 年` 与编号不加逗号；④ **画面去噪与按需取证**：**严禁在镜头顶部添加 `CHAPTER 01/02/03`、`PROLOGUE`、`EPILOGUE` 等章节胶囊/眉标**；只在核心反直觉铁证、法规/国标/招股书原文条款处按需插入真实原件截图，相邻两张截图必须间隔 **≥ 25–35 秒**；统一用 `assets/lib/EvidenceShot.tsx` 做超近景 2.5D 特写 + **纯荧光黄笔触扫过具体证据行（严禁红框）**，并用 `cue()` 实现说到哪里划到哪里；⑤ **声画逐字咬合**：配音后运行 `node tools/cue-sync/build-cues.mjs` 生成 `src/cueMap.ts`，关键数字/卡片/要点/划重点必须用 `cue()` + `assets/lib/VoiceSync.tsx` 实现「读到哪、哪动起来」；⑥ **口播切句生成字幕时，单条字幕硬控制在 ≤ 20–22 个汉字，全程大字单行不折两行，字号固定 `46px`、底距固定 `24px`**；⑦ **音效本地优先**：SFX 一律先跑 `python3 assets/scripts/sfx-source.py vault` 从本机常驻 CC0 库秒取，缺特殊拟音才联网下载（下载后自动入库）。',
    '5. **三级子分镜架构、联网白名单与零 `npx` 校验**：① 严格采用「幕 → 母分镜整段配音（`10s–28s`）→ 四类视觉子分镜」架构：用 `cueMap.ts` 的 `splitShotByCues` 按台词停顿气口切分子镜、`scopedCue` 驱动子镜本地词轴，`evidence_video` 用 `PureEvidenceVideo.tsx`（0 数据卡遮挡，`3.5s–7.0s`）、`bridge_data` 用 `LoopingBgVideo.tsx` 低干扰过桥衬底拆数据（`5.5s–14.0s`）、`evidence_doc` 用 `EvidenceShot.tsx`（`>= 8.0s`，相邻间隔 `>= 25s`）、`mechanism_canvas`（`6.0s–14.0s`，最多连续 2 镜），并在 `素材/asset-coverage.json` 按子分镜粒度如实登记 `shotRole` 与 `parentShotId`；② 调用 `research.mjs` / `capture.mjs` / `fetch.mjs` / `tts_doubao_engine.py` / `sfx-source.py`（`search`/`get` 联网子命令，不含离线 `vault`）时首次即显式开网（无需单独跑 `--test-connection`）；③ 类型检查与交付门禁统一执行 `node tools/qa/verify-episode.mjs --topic "项目输出/<编号>"` 与 `node tools/qa/pre-deliver-qa.mjs "项目输出/<编号>"`，静帧抽检用 `node tools/qa/sample-stills.mjs`（3D 翻转取 `at + Math.round(dur * 0.7)`），严禁裸跑 `npx tsc` / `npx remotion`。',
  ].join('\n');
}
