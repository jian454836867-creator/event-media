---
name: event-media-v3
description: End-to-end investigative & explanatory video production pipeline built on Remotion, paper research, primary-source evidence capture, Doubao TTS narration, 3-tier sub-shot architecture, 124 motion shot cards, and workbench delivery. 用于 event-media-v3 深度调查、科普拆解、商业/科技/社会事实核查类口播视频的全流程生产，以及单镜头动效抽卡与音效检索对齐。
---

# event-media-v3：深度调查与科普口播视频生产线

一个自包含的中文深度视频制作流水线：全赛道选题雷达与取证自动定档（T1–T4 2.0）、学术与一手原件抓取（`research.mjs` + `capture.mjs`）、豆包口播审音配音、三级分镜嵌套架构、124 张镜头配方卡（150 条动态样片）、本机 CC0 音效金库与动效工作台无头归档交付。

> **唯一事实源声明**：本仓库已彻底单轨化，**所有选题（T1–T4）统一执行 `investigation` 深度调查与科普口播标准**（已全面废除历史产品宣传片、模板替换与共同创作流程）。全部画面几何安全区、口播人设、三级子分镜护栏、联网白名单与零 `npx` 硬红线均以仓库根 `AGENTS.md` 为唯一权威源。

---

## 调用时先判断任务范围

1. **完整选题制作（默认唯一主线）**：按 `references/pipeline.md` 与 `references/narrative-architectures.md` 执行流水线（阶段 0 选题取证与定档 → 阶段 0.5 口语转译台账 `vernacular-ledger.json` → 阶段 1A/1B 口播初稿与 `script.json` v2 + `LS01–LS12` → 阶段 1.5 独立盲听签章 `script-ear-check.json` → 阶段 1.8/1.9 审音与豆包配音 → 阶段 2 视觉方向与镜头卡选型 → 阶段 3 分镜与三级子分镜规划 → 阶段 4 真实素材与原件取证采集 → 阶段 5 逐镜头实现 → 阶段 6 声音设计 → 阶段 7 独立终检与无头归档交付）。
2. **仅处理已有视频或镜头的音效**：直接读 `references/sound-design.md` 与 `references/sfx-sourcing.md`。优先运行 `python3 assets/scripts/sfx-source.py vault` 从本机 CC0 库检索复用；只要候选时执行 `sfx-source.py search` 并给出试听入口，不改画面、不渲染。
3. **单镜头 / 单动效制作**：从单一事实源 `assets/lib/catalog/catalog.ts` 与自动生成的 `references/editorial-archetypes.md` 选卡（可在工作台素材库 10 个分组实时预览效果并切换 5 套皮肤），严格按组件 Props 契约、规范与禁忌接入，避免返工。

---

## 核心工程理念

1. **证据先行、立项固化、增量去重**：选题阶段通过 `research.mjs` 核实的一手信源在立项瞬间即打标 `locked: true` 写入 `文案/research-dossier.json` 并冻结只读快照 `文案/locked-evidence.json`；下游继续深挖时仅增量去重追加，严禁覆写丢失。所有数字、论文 ID、样本描述与条款必须与 `research-dossier.json` 逐字对齐。
2. **电影感来自真实影像、运镜、节奏与声音配合**：真实视频与原件取证优先（真实查证视频 → 大模型电影级视频 → 免费环境素材库，严禁免费库冒充证据）；一种动画手法全片只当一次主角；关键信息落定后必须留足纯阅读时间（短花字 ≥2.5–3s、完整短句 ≥4s、证据原件 ≥8s）。
3. **配音不断气、画面细切分（三级子分镜）**：母分镜（`10s–28s`，双峰节奏：长段 `100–145` 净字 + `2–4` 段 `56–75` 净字短段即 `10–13s`）整段豆包配音保住自然气口；镜头轨内用 `splitShotByCues` + `scopedCue` 切分为职责纯粹的四类子分镜（`evidence_video` / `bridge_data` / `evidence_doc` / `mechanism_canvas`），声画逐字咬合。
4. **统一编辑部动效系统与单一事实源选卡**：选卡统一查 `assets/lib/catalog/catalog.ts` 与 `references/editorial-archetypes.md`（旧 `demos/` 与 `references/shots/` 已归档至 `_legacy/` 仅供旧工程兼容），所有母版默认走 `light-ui` 主题 token 与 `HF_PROPS_CONTRACT` 双端校验。
5. **强节奏 BGM 卡拍**：用户指定强节奏 BGM 时先按 `references/music-beat-sync.md` 做节奏分析，时间线用 `beatF(n)` 表达；配了 BGM 的工程均支持通过 `bgm` inputProp 同步输出带 BGM / 无 BGM 两版。
6. **验收贯穿全程 + 独立终审 + 默认不整片渲染**：阶段 5 起每镜用 `verify-episode.mjs` / `sample-stills.mjs` 单 Chromium 批量抽帧自检；交付前必须派干净上下文 subagent 按 `references/final-review.md` 与 `references/aesthetic-rules.md` 独立终检（区分 `[P0 阻断]` 与 `[P2 建议]`，最多 2 轮封顶）。默认终审通过后执行 `--deliver --no-open` 无头归档入「成片库」即完成，**不预渲染整片 MP4**。
7. **确定性渲染**：严禁 `Date.now()` / `Math.random()` / 无参 `new Date()`，一切伪随机使用固定种子。

---

## 联网工序白名单（沙盒执行边界）

- 以下出站联网 CLI **首次调用即显式开启联网权限**（遇离线沙盒 DNS 拦截会以退出码 `78` 秒退）：`tools/paper-research/research.mjs`、`tools/evidence-capture/capture.mjs`、`tools/broll-fetch/fetch.mjs`、`tools/doubao-tts/tts_doubao_engine.py`、`assets/scripts/sfx-source.py`（仅 `search` / `get`，不含纯离线 `vault`）。
- 常规流水线无需单独执行 `--test-connection`；`prepare.mjs`、`build-cues.mjs`、`verify-episode.mjs`、`sample-stills.mjs`、`pre-deliver-qa.mjs` 一律纯离线运行。

---

## 标准生产与交付收尾

1. **立项与工程初始化**：工作台「新建选题」一键立项（按取证密度自动推荐 T1–T4 2.0 档位并预选，用户拍板启动），或运行 `node workbench/scripts/new-topic.mjs "选题名称"`；进入阶段 5 时运行 `node workbench/scripts/init-episode.mjs "项目输出/<编号>"` 自动初始化零 `node_modules` 工程与白名单 `src/lib/`（随时可用 `node tools/qa/episode-status.mjs "项目输出/<编号>"` 诊断断点进度）。所有产物严格收口在 `项目输出/<编号>/` 下的 `文案/`、`素材/`、`工程/`、`成片/`、`交付包/`（工作台归档与定稿会自动维护 `交付/`、`定稿.json` 与 `design-spec.md`，严禁顶层散落 `YouTube/` 等平台目录）。
2. **8 平台交付包硬校验**：`node workbench/scripts/cover-package.mjs --topic <编号> --input <input.json>`（覆盖抖音/小红书/视频号/B站/公众号/今日头条/知乎/YouTube，含 `公众号/文章.md`、`YouTube/subtitles.srt` 与 `B站/YouTube/chapters.txt`；严禁自动生成封面图，仅保留生图提示词）。
3. **编译、零漏词门禁与静帧抽检**：`node tools/qa/verify-episode.mjs --topic "项目输出/<编号>"`（内置零依赖 `tsc`、`narration.workbench.ts` 哈希核验、`cue()` 零漏词阻断与单 Chromium 关键静帧抽检）。
4. **交付前前置 QA**：`node tools/qa/pre-deliver-qa.mjs "项目输出/<编号>"`（校验字幕视觉宽、母分镜 `<= 28s`、口播人设与开场黑名单、三源素材覆盖率、静态 AST 门禁含 `duration`/确定性 API/`manifest.json` 坐标与论文 ID 出处对账、`audio_qa_report.json`、`locked-evidence.json` 防丢失及 8 平台交付包，产出 `文案/review/pre-deliver-qa.json` 与 `clip-sheet.jpg`）。
5. **独立终审通过（落盘 `文案/review/final-review.json`）后无头归档**：

```bash
node workbench/scripts/open.mjs "项目输出/<编号>/工程" --deliver --no-open --title "选题名称"
```

脚本通过 `tools/qa/archive-gate.mjs` 自动校验 `pre-deliver-qa.json`、`verify-episode.json`（严禁 `--no-stills`）与 `final-review.json` 三凭证时效与通过状态，归档进「成片库」并刷新索引后直接以退出码 `0` 结束。告知用户工作台地址 http://localhost:5198，由用户在「成片库」导入审看、「保存定稿」并在「导出库」触发渲染（渲染后自动运行 `tools/qa/post-render-qa.mjs` 输出 `*.qa.json` 与 `*.contact.jpg`）。

**可选后续扩展（仅用户主动提及或需要时触发）**：
- **剪映工程导出**：读 `references/jianying-export.md` 执行；
- **社交平台直发**：读 `references/publish-upload-post.md` 执行（先 dry-run，命令只跑一次，异常只用 `--status <requestId>` 查询）。

---

## 何时读哪个文件

| 时机 | 读 |
|---|---|
| 全流程硬红线（唯一事实源） | `AGENTS.md` |
| 8 阶段完整制作流水线 | `references/pipeline.md` |
| 全时长 T1–T4 2.0 叙事与 6 大模型变阵 | `references/narrative-architectures.md` |
| 口播写稿主理人人设与禁用词 | `references/scriptwriter-persona.md` |
| 配音前独立盲听审查规范（阶段 1.5） | `references/script-ear-check.md` |
| 论文与一手数据调研 / 增量合并 | `tools/paper-research/README.md` |
| 豆包审音配音与字幕生成 | `tools/doubao-tts/README.md` + `tools/narration/README.md` |
| 信源合规与防遮挡角标 | `references/compliance.md` + `assets/lib/SourceCredit.tsx` |
| 分镜与逐镜头实现 | `references/shots/` 配方卡全文 + `gallery/api/library.json` + 对应 `demos/` TSX 源码 + `assets/lib/` |
| 声音设计与卡拍 | `references/sound-design.md` + `references/sfx-sourcing.md`（卡拍再读 `references/music-beat-sync.md`） |
| 独立终检与审美红线 | `references/final-review.md` + `references/aesthetic-rules.md` |
| 动效工作台清单与交付 | `references/workbench.md`（§2–3 `src/workbench.ts`） |
| 剪映导出 / 社交发布 | `references/jianying-export.md` / `references/publish-upload-post.md` |

---

## 资产与测试速查

- **`assets/lib/`**：按需拷贝进单集 `工程/src/lib/`（严禁带入依赖 `three` 的 `FlatPanel.tsx` / `helpers/camera.tsx` 与 `helpers/__tests__/`）。核心组件：`PureEvidenceVideo`、`LoopingBgVideo`、`EvidenceShot`、`SourceCredit`、`ChannelBadge`、`ShotFrame`、`CinematicHook`、`PageCam`、`ClipCard`、`CollageStage`、`CutoutHero`、`TornPaperCard`、`VerticalEmbed`、`VoiceSync`、`NarrationCaption`、`DigitRoll`、`FlashCut`、`Caption`、`VerticalTicker`。
- **SFX 与 BGM**：优先 `python3 assets/scripts/sfx-source.py vault` 从 `assets/audio/sfx-vault/` 复用 CC0 音效，缺项再联网 `get` 并自动沉淀；BGM 备选位于 `assets/audio/bgm/`。
- **底座测试**：
  - `npm test`（Vitest 纯函数单测）
  - `npm --prefix workbench run typecheck && npm --prefix workbench run test:themes && npm --prefix workbench run test:legacy`（工作台全量 TS 检查与主题/历史兼容回归）
  - `node --test tools/qa/tests/*.test.mjs tools/topic-radar/tests/radar.test.mjs tools/paper-research/tests/research.test.mjs tools/cue-sync/tests/*.test.mjs tools/narration/tests/*.test.mjs tools/evidence-capture/tests/*.test.mjs tools/doubao-tts/tests/*.test.mjs tools/shared/tests/*.test.mjs workbench/scripts/test-cover-package.mjs workbench/scripts/test-platform.mjs`
  - `python3 -m unittest discover -s tools/doubao-tts/tests -p 'test_*.py' -v && python3 -m unittest discover -s assets/scripts -p 'test_sfx_source.py' -v && python3 -m unittest publish/test_upload_post.py -v`
