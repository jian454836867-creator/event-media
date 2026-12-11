# pipeline — event-media-v3 八阶段制作流水线

本文件定义 `event-media-v3` 深度调查与科普口播视频的唯一标准流水线（阶段 0–7）。所有选题（T1–T4 2.0）统一执行 `investigation` 硬门禁，具体几何安全区、口播禁用词、三级子分镜护栏与联网白名单均以仓库根 `AGENTS.md` 为唯一事实源。

## 目录

- 阶段 0：选题立项、一手调研与证据固化
- 阶段 1：口播定稿与豆包审音配音
- 阶段 2：视觉方向与镜头卡选型
- 阶段 3：分镜与三级子分镜规划
- 阶段 4：真实视频与原件取证素材采集
- 阶段 5：逐镜头实现与静帧自检
- 阶段 6：声音设计（本地 CC0 优先 + 卡拍/BGM）
- 阶段 7：独立终检与无头归档交付

两处执行铁律：
1. **证据先固化再深挖**：立项瞬间锁死 `文案/locked-evidence.json`，下游重跑 `research.mjs --topic-dir` 仅增量去重追加，永不覆盖早期已核实证据。
2. **验收贯穿全程、默认不整片渲染**：每镜头完成即用 `node tools/qa/verify-episode.mjs` / `node tools/qa/sample-stills.mjs` 单 Chromium 静帧自检（产物每次清空并写入 `工程/out/qa/`，严禁裸跑 `npx remotion still`）。阶段 7 通过后直接 `--deliver --no-open` 无头归档入「成片库」，由用户在工作台审核定稿并在「导出库」触发渲染。

---

## 阶段 0：选题立项、一手调研与证据固化

1. **立项**：在工作台「新建选题」一键立项（系统通过 `recommendDurationTier(cand)` 按取证密度自动推荐并预选 T1–T4 2.0 档位，用户拍板或手动改档后立项），或运行 `node workbench/scripts/new-topic.mjs "选题名称"`。所有资料严格收口于 `项目输出/<编号>/`（`文案/`、`素材/`、`工程/`、`成片/`、`交付包/`）。
2. **档位与叙事骨架**：按 `references/narrative-architectures.md` 锁定 T1–T4 2.0 时长档位（`T1 30–75s / T2 75s–4m / T3 4–10m / T4 10m+`）及 6 大叙事模型第 2/3 幕动态变阵策略。
3. **双轨增量深挖一手档案**：按 `tools/paper-research/README.md` 显式开网执行双轨取证（**严禁把中文长标题/问句裸传给 `research.mjs search`**）：① 学术轨先拆 2–4 个核心实体短词 + `--en "<English academic terms>"` 不带 `--topic-dir` 试搜预览，确认切题后再带 `--topic-dir "项目输出/<编号>"`（或单篇 `arxiv` / `doi`）落盘，重洗未锁定草稿可加 `--replace-unlocked`；② 产业公告/研报/国标等非学术一手网页通过 `add-fact --topic-dir "项目输出/<编号>"` 规范入账；③ 手动立项核验无误后执行 `lock --topic-dir "项目输出/<编号>"` 冻结 `文案/locked-evidence.json`（雷达立项已自动冻结；脚本始终置顶保留锁定证据并去重追加至 `文案/research-dossier.json/.md` 与 `source-ledger.md`）。
4. **原件取证截图**：显式开网运行 `node tools/evidence-capture/capture.mjs "项目输出/<编号>"`，抓取 2x 高清原件截图及词/行级精确坐标 `anchorBoxes` / `bgLuminance` 至 `素材/evidence/{F01.png..., manifest.json}`。

**产出**：`文案/topic-brief.json`、`文案/locked-evidence.json`、`文案/research-dossier.json/.md`、`文案/source-ledger.md`、`素材/evidence/manifest.json`。

---

## 阶段 0.5：口语转译台账（眼耳分流）

1. **产出 `文案/vernacular-ledger.json`**：对照 `文案/research-dossier.json` 的每条 `fact_id`，逐一填写 `plain_conclusion`（≤35 字纯口语结论，禁直译腔）、`rmb_or_sensory_anchor`（单台/单人人民币或体感换算）、`spoken_source_alias`（`first` 首次冠名 / `subsequent` 二次代称）与 `visual_only_terms`（仅上画面 `SourceCredit`/`EvidenceShot`、禁止念进 `tts_text` 的国标/型号/代码词）。
2. **机审联动**：`validateVernacularLedger` 与 `pre-deliver-qa.mjs` 会硬拦截台账 `fact_id` 失配、直译词与 `visual_only_terms` 泄露到口播。

**产出**：`文案/vernacular-ledger.json`。

---

## 阶段 1：口播定稿、独立盲听与豆包审音配音

1. **阶段 1A 纯享口播初稿（`文案/voiceover-draft.md`）**：严格按 `references/scriptwriter-persona.md` 撰写（**禁预标 `S01..Sxx` 槽位**；采用双峰节奏：长段 `100–145` 净字 + `2–4` 段 `56–75` 净字短段即 `10–13s`；取消“段尾必收金句”；数据优先单台/单人人民币或时间实账，严禁百分比报菜名、论文报幕腔、风控免责台词、`OB01–OB06` 开场黑名单与绝对禁用词）。
2. **阶段 1B 落盘 `文案/script.json`（`schema_version: 2`）与 `LS01–LS12`**：按母分镜 ID（`S01..Sxx`，每段 `10s–28s`，严禁超 `28s`）落盘，顶层声明 `"schema_version": 2`，每段必填 `fact_ids: string[]`（为空时须提供合法 `fact_exempt: "hook" | "bookend" | "beat"`，`role` 仅管配音语气）。先运行 `node tools/doubao-tts/hotwords.mjs scan "项目输出/<编号>/文案"`（自动幂等冻结首版快照 `文案/provenance/v0-script.json`）与 `python3 tools/doubao-tts/tts_doubao_engine.py --lint-only --episode-dir "项目输出/<编号>/文案"` 通过 0 费用 `LS01–LS12` 听感门禁。
3. **阶段 1.5 配音前独立盲听签章**：派干净上下文子代理按 `references/script-ear-check.md`（仅读 `vernacular-ledger.json`、`script.json`、`scriptwriter-persona.md`，禁读分镜）审查 E1–E4，调用 `node tools/doubao-tts/hotwords.mjs spoken-hash "项目输出/<编号>/文案/script.json"` 并落盘 `文案/review/script-ear-check.json`（`verdict: "PASS"`, `p0_count: 0`）。
4. **阶段 1.8/1.9 审音与批量配音**：完成 `pronunciation.json` 逐段审音后运行 `hotwords.mjs verify-pronunciation`（两层词典 + 多义短词黑名单），再显式开网运行 `python3 tools/doubao-tts/tts_doubao_engine.py --episode-dir 项目输出/<编号>/文案`（发音签章 + LS01–LS12 + 盲听签章三锁齐备才联网，无需单独 `--test-connection`），产出 48kHz 单段 WAV、服务级词轴与 `文案/review/audio_qa_report.json`（确认 `PASS`）。

**产出**：`文案/voiceover-draft.md`、`文案/script.json`、`文案/review/script-ear-check.json`、48kHz 分镜配音与词轴、`文案/review/audio_qa_report.json`。

---

## 阶段 2：视觉方向与镜头卡选型

1. **视觉与动效 tokens**：根据选题调性与主理人纪实/深拆质感锁定色板、字体、明暗节奏与动效性格 tokens（能量轴 + 调性轴，写入 `design-spec.md`；如需定调可先用纯 HTML/CSS 静态 styleframe 验证，不预渲染视频）。
2. **目录驱动选卡映射**：按 `references/narrative-architectures.md` 与 `references/editorial-archetypes.md`（由 `assets/lib/catalog/catalog.ts` 自动生成）执行「故事段落 → 编辑部母版/过场/转场」映射。一种视觉母版全片避免连续重复，并在工作台素材库中实时预览确认。
3. **单一事实源与契约护栏**：直接复用 `assets/lib/archetypes/` 的受控组件与 `assets/lib/helpers/motionRecipes.ts` 纯时间配方，严禁从 `demos/_legacy/` 拷贝旧 demo 绝对像素坐标、硬编码色值或固定帧号表。

**产出**：`design-spec.md`（色板/字体/动效 tokens + 镜头卡映射表）。

---

## 阶段 3：分镜与三级子分镜规划

1. **帧级时间轴与三级嵌套**：依据阶段 1 锁定的母分镜配音时长，规划「幕/章 → 母分镜（`S01..Sxx`）→ 视觉子分镜（`Sxx-A/B/C`）」方案：`<9s` 不拆（`S01` 开场快切除外）、`9s–17s` 拆 `1–2` 子镜、`18s–28s` 拆 `2–3` 子镜。
2. **四类子分镜职责与时长护栏**：
   - `evidence_video`（`3.5s–7.0s`，`S01` 特例 `1.5s–2.5s`）：纯净证据原片，使用 `PureEvidenceVideo.tsx` 物理禁叠数据卡；
   - `bridge_data`（`5.5s–14.0s`）：使用 `LoopingBgVideo.tsx` 低干扰过桥衬底 + `assets/lib/archetypes/` 受控叙事母版（或 `ShotFrame` 2.0 前景数据卡）；
   - `evidence_doc`（`>= 8.0s`，相邻间隔 `>= 25s`）：使用 `EvidenceShot.tsx` 荧光黄双模笔触 + `anchorBoxes` 精确坐标；
   - `mechanism_canvas`（`6.0s–14.0s`）：**默认使用** `assets/lib/archetypes/` 编辑部浅色 UI 受控母版（单一事实源 `assets/lib/catalog/catalog.ts`，共 68 个母版/过场 + 4 个转场遮罩 + 4 个原语，选型、Props 规范与禁忌详参 `references/editorial-archetypes.md`；默认 `light-ui` 皮肤配 `事件 / SHIJIAN` 品牌字墙，可切 `cut-desk` / `renzhi` / `xuge` / `zhangfei`）；仅在编辑部母版无法满足需求时才使用定制机制镜或其他动效，且全片动效类镜头中**编辑部母版与非编辑部动效比例必须 >= 8:2（非编辑部占比 <= 20%，由 `pre-deliver-qa.mjs` 硬门禁拦截）**；连续最多 2 个无视频画布/原件子镜，第 3 个必须切回视频类子镜换气。
3. **落盘逐段素材台账**：生成 `素材/asset-coverage.json`（按子分镜粒度登记 `parentShotId`、`shotRole`、`visualType`、`durationSec`、`publicPath` 与来源留痕），确保去重真实动态影像占比 `>= 50%`、无连续 3 模板。
4. **若用户指定强节奏 BGM**：按 `references/music-beat-sync.md` 先出音乐结构表，镜头边界锚到 `beatF(n)`。

**产出**：`design-spec.md` 完整分镜表、`素材/asset-coverage.json`。

---

## 阶段 4：真实视频与原件取证素材采集

严格执行三源真实视频优先级与留痕制度：
1. **首选（P1 · `real_footage` → `素材/raw/`）**：全网真实搜索新闻现场、官方发布会、实测原片或用户实拍，登记 `sourceUrl` / `sourceNote`。严禁 `ffmpeg` 直连远程 HTTPS，一律先下载到本地再裁剪转码。
2. **次选（P2 · `ai_video` → `素材/ai-video/`）**：仅在已查证无可用真实原片或需隐喻视觉时启用，登记 `realVideoSearchLog` / `prompt` / `fallbackReason` 并挂克制示意角标。
3. **备选（P3 · `stock_broll` → `素材/broll/`）**：显式开网调用 `node tools/broll-fetch/fetch.mjs --topic-dir "项目输出/<编号>" --query "<英文动作词>" --name "<文件名>" --duration <秒>`（自动写 `manifest.json` 留痕），仅作过桥与环境衬底，**严禁冒充案件证据**。
4. **帧数盘点**：编码前按 `.agents/skills/remotion-fast-qa/SKILL.md` 盘点全部 MP4 真实帧数，防止短片冻帧。

**产出**：`素材/raw/`、`素材/broll/`、`素材/evidence/` 及已整理至 `工程/public/` 的媒体文件。

---

## 阶段 5：逐镜头实现与静帧自检

**前置条件**：运行 `node workbench/scripts/init-episode.mjs "项目输出/<编号>"` 自动初始化零 `node_modules` 的 `工程/` 骨架与白名单 `src/lib/`（自动剔除 `FlatPanel.tsx`、`helpers/camera.tsx` 与 `helpers/__tests__/`），**严禁在单集工程安装独立 `node_modules` 或裸跑 `npx`**，统一复用内置盘 `workbench/node_modules`。中途恢复或交接时可随时运行 `node tools/qa/episode-status.mjs "项目输出/<编号>"` 查看阶段完成度与下一步命令。

1. **生成旁白与词轴**：运行 `node tools/narration/prepare.mjs 项目输出/<编号>/文案 项目输出/<编号>/工程 30` 与 `node tools/cue-sync/build-cues.mjs "项目输出/<编号>"`，产出 `src/narration.generated.json`、`src/narration.workbench.ts` 与 `src/cueMap.ts`。
2. **子镜切分与声画咬合**：在母分镜内用 `splitShotByCues(parentId, from, duration, specs)` 吸附气口帧切分子镜，子镜内用 `scopedCue(parentId, sub.localOffset, sub.duration)` + `VoiceSync` 实现「读到哪、哪动起来」。正文数据卡统一用 `ShotFrame.tsx` 静态 Flex/Grid 布局，严禁主内容区手写绝对定位叠卡片。
3. **引用组件与信源红线**：所有引用一手数据/原件的镜头挂载 `SourceCredit.tsx`（`bottom: 114, maxWidth: 780`，显式传实际帧数 `duration`）；全片保持右上角 `<ChannelBadge name="事件" />` 不断档；严禁 `preserve-3d` 直挂 `filter`/`opacity`；严禁使用 `before-after-slider-scrub`。
4. **单 Chromium 静帧验收**：每批镜头完成后运行 `node tools/qa/verify-episode.mjs --topic "项目输出/<编号>"`（零依赖 `tsc` + `cue()` 零漏词门禁 + 单 Chromium 关键帧抽检，3D 翻转自动采 `0.7 * dur` 立体斜态）或 `node tools/qa/sample-stills.mjs`，肉眼逐帧核对构图/字锐度/底栏安全区。
5. **写入 `src/workbench.ts`**：按 `references/workbench.md` §2–3 通过 `withNarration()` 导出时间线、子分镜组件、字幕与音频清单，确保工作台无损拆解。

**产出**：零编译错误、零漏词的 `工程/src/` + `工程/out/qa/` 静帧档案 + `src/workbench.ts`。

---

## 阶段 6：声音设计

**前置条件**：画面时间线已锁定（画面改动后必须全表重对 SFX 相对帧号）。

1. **本地 CC0 金库优先**：按 `references/sound-design.md` 与 `references/sfx-sourcing.md`，先跑 `python3 assets/scripts/sfx-source.py vault` 从本机 `assets/audio/sfx-vault/` 秒取复用；仅缺特殊拟音时显式开网 `search` / `get`（下载后自动沉淀入库，并生成 `public/audio/sfx/audio-manifest.json` 与 `FREESOUND-CREDITS.md`）。调查模式严禁高频廉价电子提示音。
2. **BGM 与淡入淡出**：选用合适 BGM（或 `assets/audio/bgm/` 备选），首尾必须加 `24f` `interpolate` 淡入淡出，并受 `bgm` inputProp 控制（方便导出库同时导出无 BGM 版），同步配置进 `src/workbench.ts`。
3. **中央 SFX 表 + 相对钉帧**：使用 `SHOTS.x.from + offset` 或 `beatF(n)`，按 `sound-design.md §4.6` 扣除音源峰值滞后与实测 `OUTPUT_AUDIO_OFFSET`；>5s 样本显式给 `durationInFrames`。

**产出**：带声工程（含 `bgm` inputProp、SFX 相对钉帧表、`audio-manifest.json` 与 `FREESOUND-CREDITS.md`）。

---

## 阶段 7：独立终检与无头归档交付（默认不整片渲染）

1. **8 平台交付包生成与硬校验**：运行 `node workbench/scripts/cover-package.mjs --topic <编号> --input <input.json>`（严禁自动生图，仅保留封面生图提示词与 8 平台发布文案/`公众号/文章.md`/`YouTube/subtitles.srt`）。
2. **全量编译与前置 QA 门禁**：依次运行：
   - `node tools/qa/verify-episode.mjs --topic "项目输出/<编号>"`（确认 `ok: true`，零 TS 错、零 `cue()` 漏词、静帧已刷新至 `工程/out/qa/`）；
   - `node tools/qa/pre-deliver-qa.mjs "项目输出/<编号>"`（确认 `ok: true, blockers: []`，产出 `文案/review/pre-deliver-qa.json` 与 `clip-sheet.jpg`）。
3. **独立终检（必做）**：派一个干净上下文 subagent 按 `references/final-review.md` 与 `references/aesthetic-rules.md` 逐镜头检查静帧、工程源码、数据出处一致性与音频清单，并将结论落盘至 `文案/review/final-review.json`（`{"verdict":"PASS","round":1,"p0Count":0,"reviewedAt":"..."}`）。终审报告强制区分 `[P0 阻断]` 与 `[P2 建议]`，仅 P0 触发返工，**最多 2 轮封顶**（第 2 轮仅增量复核改过镜头），源码零改动严禁重复派审。
4. **无头归档交付**：终审 `PASS` 后执行：

```bash
node workbench/scripts/open.mjs "项目输出/<编号>/工程" --deliver --no-open --title "选题名称"
```

脚本自动校验 `pre-deliver-qa.json`、`verify-episode.json`（严禁 `--no-stills`）与 `final-review.json` 三凭证均通过且晚于工程源码及核心台账最新修改，归档进「成片库」并刷新索引后直接以退出码 `0` 结束（不启动 dev server、不弹出浏览器）。告知用户工作台地址 http://localhost:5198，由用户在工作台「成片库」审看定稿并在「导出库」触发渲染（渲染完成后自动触发 `tools/qa/post-render-qa.mjs` 输出 `*.qa.json` 与 `*.contact.jpg`）。
