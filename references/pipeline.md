# pipeline — event-media-v3 八阶段制作流水线

本文件定义 `event-media-v3` 深度调查与科普口播视频的唯一标准流水线（阶段 0–7）。所有选题（T1–T4）统一执行 `investigation` 硬门禁；阈值数字以 `tools/shared/script-lint-rules.json` 与 `tools/shared/investigation-rules.mjs` 为单一事实源，跨阶段红线见 `AGENTS.md`。

两处执行铁律：
1. **证据先固化再深挖，且前后道必须 100% 兑现（唯一事实源：`tools/shared/script-lint-rules.json -> upstreamFidelityContract`）**：立项瞬间锁死 `文案/locked-evidence.json`（自动区分 `primary_doc` 一手铁证与 `hook_lead` 舆情/视频切口），下游重跑 `research.mjs --topic-dir` 仅增量去重追加；同时以四道机器门禁强制兑现上游规划的硬核锚点与核心视觉母题，**核心设计意义是根治“前道精心筛选冲突与高潮视觉，后道僵尸锁库不写进剧本、或把数据/结构高潮偷懒做成纯文字列表卡糊弄过关”的上下游脱节**。
2. **验收贯穿全程、默认不整片渲染**：开发期用 `verify-episode.mjs` / `sample-stills.mjs` 单 Chromium 静帧自检（产物写入 `工程/out/qa/`，严禁裸跑 `npx`）。阶段 7 统一走 `deliver-prep.mjs --bundle` + 独立终审 + `--deliver --no-open` 无头归档入「成片库」。

## 阶段 0：选题立项、一手调研与证据固化
1. **立项**：工作台「新建选题」（ConflictLens 四维冲突过滤 + `Scene IR` 生产包）一键立项（或运行 `node tools/conflict-lens/src/cli.ts triage <briefId> approved` / `node workbench/scripts/new-topic.mjs "选题名称"`）。产物收口于 `项目输出/<编号>/`（含 `选题.json`、`文案/topic-brief.json`、`文案/scene-ir.json` 与 `文案/locked-evidence.json`）。
2. **双轨增量深挖与舆情切口溯源升级**：按 `tools/paper-research/README.md` 显式开网（严禁把中文长标题/问句裸传给 `research.mjs search`）：① 学术轨拆 2–4 个核心短词 + `--en` 先不带 `--topic-dir` 预览，切题后再带 `--topic-dir "项目输出/<编号>"` 落盘；② 产业公告/研报/国标走 `add-fact --topic-dir` 入账；③ 对 `topic-brief.json -> hookLeads`（知乎/热榜/视频等 `evidenceRole: "hook_lead"` 线索），必须溯源补齐其背后的官方论文、财报或法规一手原件（若升级替换原切口，在阶段 0.5 台账标注 `"superseded_by": "F0x"`）；手动立项核验无误后 `lock --topic-dir` 冻结 `文案/locked-evidence.json`。
3. **原件取证截图与即时读图首验**：显式开网运行 `node tools/evidence-capture/capture.mjs "项目输出/<编号>"`，抓取 2x 高清截图与 `anchorBoxes` 至 `素材/evidence/{F01.png..., manifest.json}`（优先对 `primary_doc` 一手原件做 `EvidenceShot` 纸面划线，避免拿热榜聚合页充当纸面铁证）；**抓取后立即用 `read_file` 逐张核验 `captured` 的 `Fxx.png`（剔除空白页并读清高亮句原文分子分母/家数），严禁拖到配音后写分镜时才首次看图**。

## 阶段 0.5：口语转译台账（眼耳分流 + 锁定锚点对账）
1. **产出 `文案/vernacular-ledger.json`**：对照 `research-dossier.json` 每条 `fact_id`（**必须完整覆盖 `locked-evidence.json` 中立项锁定的 `primary_doc` 一手核心锚点**；若某条立项锚点已被阶段 0 深挖出的更权威一手证据替代，须保留该条并显式填写 `"superseded_by": "F0x"`），填写 `plain_conclusion`、`rmb_or_sensory_anchor`、`spoken_source_alias`（`first`/`subsequent`）与 `visual_only_terms`（仅上画面 `SourceCredit`/`EvidenceShot`、禁念进 `tts_text`）。
2. **机审联动**：`hotwords.mjs ledger-check` 与 `pre-deliver-qa.mjs` 联合调用 `validateVernacularLedger` + `validateLockedEvidenceConsumption`，在配音前 0 费用硬拦截 `fact_id` 失配、直译词、`visual_only_terms` 泄露以及“立项核心一手证据漏入台账或剧本未引用（僵尸锁库）”。

## 阶段 1：口播定稿、飞书人工审稿与豆包审音配音
1. **阶段 1A 纯享口播初稿（`文案/voiceover-draft.md`）**：按 `references/scriptwriter-persona.md` 撰写（禁预标 `S01..Sxx`，自然长短段变速、单台人民币/体感实账优先、平视陈述收尾）。
2. **阶段 1B 落盘 `文案/script.json`（v2）、0 费用机审与逐数核销**：按母分镜 ID（`S01..Sxx`）落盘，每段必填 `fact_ids`（或合法 `fact_exempt`），`display_text` 与 `tts_text` 双轨独立（禁用 `hold_after_s`）。运行 `hotwords.mjs scan`、`hotwords.mjs ledger-check` 与 `tts_doubao_engine.py --lint-only --episode-dir "项目输出/<编号>/文案"` 清零硬阻断，再严格按 `references/script-ear-check.md` 完成 **6 项快速自检（含逐段数字/日期反查 `quote` 原文与 `Fxx.png` 截图对表，微调新增数字必重核）**。
3. **阶段 1.5 飞书人工审稿硬门禁（必过，未同意严禁进入下一阶段）**：显式开网运行 `node tools/feishu-review/review-script.mjs "项目输出/<编号>"`（自动读取 `/Users/mr-jian/event-media-v3/key.txt` 飞书自建应用凭证，通过原生 `ws/v2` 长连接推送全文卡片并等待用户回复，后台任务设 `NotificationTimeoutSeconds: 1800` 被动唤醒）。若用户在飞书回复具体修改意见（脚本退出码 `10`），立即按意见修订 `文案/script.json` 并重推飞书审阅；唯有用户在飞书回复「同意 / 通过 / 可以 / ok」（或点击卡片通过按钮）并落盘 HMAC 防篡改签章 `文案/review/feishu-script-approval.json`（严格绑定 `spoken_text_hash`）后，才允许推进至配音与后续工序。
4. **阶段 1.8/1.9 审音与批量配音**：完成 `pronunciation.json` 审音并通过 `hotwords.mjs verify-pronunciation` 后，显式开网运行 `python3 tools/doubao-tts/tts_doubao_engine.py --episode-dir "项目输出/<编号>/文案"`（自动强校验 `feishu-script-approval.json` 指纹与 HMAC），确认 `文案/review/audio_qa_report.json` 为 `PASS`。

## 阶段 2：视觉方向与镜头卡选型（承接立项核心视觉母题）
1. **视觉与动效 tokens**：按主理人纪实深拆质感锁定色板、字体与动效性格 tokens，写入 `design-spec.md`。
2. **先读立项视觉契约再克制选卡**：**必先读取 `文案/topic-brief.json` 的 `visualMotifs`（`climaxSceneDescription` / `archetype`）与 `文案/scene-ir.json`**，再结合轻量索引 `references/editorial-archetypes-index.md` 选定组件并运行 `node tools/docs/gen-catalog-docs.mjs --inspect <组件名...>` 查详细 Props 与禁忌。**动效模板只在算关键账、核心机制与极重要单段原话（仅 `QuoteCiteShot` / `VoiceprintShot <= 56` 字，其余母版文本槽位一律 `<= 22` 字）时克制点缀**；分镜工程必须真实落地 `visualMotifs` 对应的母题族群（映射唯一事实源：`tools/shared/script-lint-rules.json -> upstreamFidelityContract.visualMotifFamilies`；`compile-shots.mjs` 与 `pre-deliver-qa.mjs` 硬拦截把数据对比/结构剖面高潮退化为纯文字列表卡的行为）。直接复用 `assets/lib/archetypes/` 与 `motionRecipes.ts`，严禁从 `demos/_legacy/` 拷源码（仅供工作台旧存档兼容）。

## 阶段 3：分镜与三级子分镜规划
1. **三级嵌套**：规划「幕/章 → 母分镜（`S01..Sxx`）→ 视觉子分镜（`Sxx-A/B/C`）」，四类子分镜（`evidence_video` / `bridge_data` / `evidence_doc` / `mechanism_canvas`）职责边界与时长护栏以 `AGENTS.md` 第 4–5 条及 `investigation-rules.mjs` 为准。
2. **落盘逐段素材台账与硬配比门禁**：生成 `素材/asset-coverage.json`（登记 `parentShotId`、`shotRole`、`visualType`、`durationSec`、`publicPath` 与来源留痕）。全片硬门禁（唯一事实源 `script-lint-rules.json -> shotMixContract`）：纯净证据视频 `evidence_video >= 55%`（单镜 `3.5–14.0s`，按实际证据自由切分 `1–3` 子镜禁强拆凑模板）且必含真实查证视频 `real_footage`；动效模板总时长 `bridge_data + mechanism_canvas <= 25%`，纯画布动效 `mechanism_canvas <= 10%`；**严禁连续 2 个动效模板挨着用**（`bridge_data` 必挂循环背景视频衬底），且严禁连续 3 个无视频画布/原件子镜；T3/T4（或总长 `>= 180s`）去重 `real_footage >= 50%`。
3. **若用户指定强节奏 BGM**：按 `references/music-beat-sync.md` 先出音乐结构表，镜头边界锚到 `beatF(n)`。

## 阶段 4：真实视频与原件取证素材采集
1. **首选（P1 · `real_footage` → `素材/raw/`）**：搜索新闻现场、官方发布会或实测原片并登记 `sourceUrl` / `sourceNote`（先下载本地再裁剪转码，严禁 `ffmpeg` 直连远程 HTTPS）。
2. **次选（P2 · `ai_video` → `素材/ai-video/`）**：仅无真实原片或需隐喻视觉时启用，登记 `realVideoSearchLog` / `prompt` / `fallbackReason` 并标明示意角标。
3. **备选（P3 · `stock_broll` → `素材/broll/`）**：显式开网调用 `node tools/broll-fetch/fetch.mjs` 抓取环境衬底，**严禁冒充案件证据**。编码前盘点全部 MP4 真实帧数防冻帧。

## 阶段 5：逐镜头实现与静帧自检
1. **初始化工程骨架**：运行 `node workbench/scripts/init-episode.mjs "项目输出/<编号>"`（零 `node_modules`、零 `npx`，进度诊断用 `node tools/qa/episode-status.mjs "项目输出/<编号>"`）。
2. **生成旁白与词轴**：运行 `node tools/narration/prepare.mjs "项目输出/<编号>/文案" "项目输出/<编号>/工程" 30` 与 `node tools/cue-sync/build-cues.mjs "项目输出/<编号>"`。
3. **声画实现与安全区**：用 `splitShotByCues` + `scopedCue` 实现子镜切分，正文用 `ShotFrame.tsx` Flex/Grid 布局，挂载 `SourceCredit.tsx`（默认 `bottom-left` 或避让切 `bottom-right`，禁 `top-left`）与右上角 `<ChannelBadge name="事件" />`。
4. **开发期快验与清单**：用 `verify-episode.mjs` 或 `sample-stills.mjs` 抽帧核对，并按 `references/workbench.md` 写入 `src/workbench.ts`。

## 阶段 6：声音设计
1. **本地 CC0 金库优先**：先跑 `python3 assets/scripts/sfx-source.py vault` 复用本机 `assets/audio/sfx-vault/`，缺特殊拟音再开网 `search`/`get`（自动生成 `audio-manifest.json` 与 `FREESOUND-CREDITS.md`）。
2. **BGM 与钉帧**：BGM 首尾加 `24f` 淡入淡出并受 `bgm` inputProp 控制，同步入 `src/workbench.ts`；SFX 按 `sound-design.md` 扣除峰值滞后与输出偏移。

## 阶段 7：一键预检、独立终审与无头归档（默认不整片渲染）
1. **8 平台全中文交付包与生图提示词落盘**：运行 `node workbench/scripts/cover-package.mjs --topic <编号> --input <input.json>`（抖音默认 `9:16` 竖屏，小红书 `3:4`，其余横屏平台 `16:9`；**全 8 平台含 YouTube 的标题、正文与 `coverText` 封面 5 行花字一律使用中文**；严禁自动调生图 API 出图，但入参必须包含紧扣本集核心意象的 3 风格 `cinema`/`surreal`/`macro` 中英双语无字底图提示词，由工具自动扩写 `3:4`/`9:16`/`16:9` `promptsByRatio` 并强制落盘至 `交付包/生图提示词.md`、`文案/cover-prompts.md`、`交付包/package.json` 及各平台 `发布信息.{json,md}`）。
2. **收尾三步闭环**：
   ```bash
   node tools/qa/deliver-prep.mjs "项目输出/<编号>" --bundle
   # 派干净上下文 subagent 终审（或对已修镜头做 scope: "incremental" 增量复审，免计全量轮次） → 落盘 文案/review/final-review.json
   node workbench/scripts/open.mjs "项目输出/<编号>/工程" --deliver --no-open --title "选题名称"
   ```
   `open.mjs --deliver` 通过 `tools/qa/archive-gate.mjs` 单一事实源强校验 `deliver-prep.json`（含 `toolVersion`、三域哈希及必在的 `hf-layout-report.json`）与 `final-review.json`，通过后无头归档进「成片库」并退出码 `0` 结束。告知用户工作台地址 http://localhost:5198 审看并在「导出库」触发渲染。
