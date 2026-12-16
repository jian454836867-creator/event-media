---
name: event-media-v3
description: End-to-end investigative & explanatory video production pipeline built on Remotion, paper research, primary-source evidence capture, Doubao TTS narration, 3-tier sub-shot architecture, editorial motion archetypes, and workbench delivery.
---

# event-media-v3：深度调查与科普口播视频生产线

> **单轨声明**：全仓 T1–T4 选题统一执行 `investigation` 深度调查与科普口播标准（旧产品宣传片与 `demos/_legacy/` 已全面废除）。全局硬红线见 [AGENTS.md](AGENTS.md)。

## 1. 任务路由

1. **完整选题制作（默认主线）**：按 `references/pipeline.md` 依次推进（全链路受 `tools/shared/script-lint-rules.json -> upstreamFidelityContract` 唯一事实源约束，防止前道立项锁定的硬核事实锚点与核心视觉母题在后道被静默弃用或退化为纯文字列表卡）：
   `阶段 0 取证锁库与定档` → `阶段 0.5 白话台账 vernacular-ledger.json` → `阶段 1 口播定稿、审音与豆包配音` → `阶段 2 视觉方向与编辑部母版选型` → `阶段 3 三级子分镜规划` → `阶段 4 真实素材与原件采集` → `阶段 5 逐镜头实现与静帧自检` → `阶段 6 声音设计` → `阶段 7 独立终审与无头归档交付`。
2. **仅处理音效**：读 `references/sound-design.md` 与 `references/sfx-sourcing.md`，优先 `python3 assets/scripts/sfx-source.py vault` 复用本机 CC0 金库。
3. **单镜头 / 动效制作**：先读轻量索引 `references/editorial-archetypes-index.md` 选卡，再跑 `node tools/docs/gen-catalog-docs.mjs --inspect <组件名>` 查看详细 Props 规则与禁忌。

## 2. 交付收尾命令链

1. **立项与初始化**：工作台「新建选题」（ConflictLens 四维冲突过滤 + `Scene IR` 交接）一键立项，或运行 `node tools/conflict-lens/src/cli.ts triage <briefId> approved` / `node workbench/scripts/new-topic.mjs "选题名称"`；进入阶段 5 时 `node workbench/scripts/init-episode.mjs "项目输出/<编号>"`（断点进度诊断用 `node tools/qa/episode-status.mjs "项目输出/<编号>"`）。
2. **8 平台交付包**：`node workbench/scripts/cover-package.mjs --topic <编号> --input <input.json>`（严禁自动生成封面图，仅留生图提示词）。
3. **一键机器预检（编译静帧 + DOM 几何 + 静态 QA）**：`node tools/qa/deliver-prep.mjs "项目输出/<编号>" --bundle`（非沙盒运行，原子产出 `文案/review/deliver-prep.json` 主凭证及分项明细）。
4. **唯一独立终审 + 无头归档**：派干净上下文 Subagent 按 `references/final-review.md` 终检（改后仅对改动镜头做 `scope: "incremental"` 增量复审，免计全量轮次），落盘 `文案/review/final-review.json` 后执行：
   ```bash
   node workbench/scripts/open.mjs "项目输出/<编号>/工程" --deliver --no-open --title "选题名称"
   ```
   告知用户工作台地址 http://localhost:5198 审看并触发导出渲染（默认不预渲染整片 MP4）。

## 3. 按需阅读索引（切勿一次全读）

| 阶段 / 场景 | 读取文件 |
| :--- | :--- |
| 全局底线 | `AGENTS.md` |
| 八阶段完整流水线 | `references/pipeline.md` |
| T1–T4 叙事架构与 6 大模型 | `references/narrative-architectures.md` |
| 口播主理人人设与双轨写法 | `references/scriptwriter-persona.md` + `references/oral-rewrite-examples.md` |
| 配音前 6 项快速自检 | `references/script-ear-check.md` |
| 编辑部母版选型（先索引后按需查单卡） | `references/editorial-archetypes-index.md` + `gen-catalog-docs.mjs --inspect` |
| 来源台账与角标防冲突规范 | `references/compliance.md` |
| 声音设计与本地 CC0 音效 | `references/sound-design.md` + `references/sfx-sourcing.md`（用户指定强节奏 BGM 卡拍时必读 `music-beat-sync.md`） |
| 独立终审与视觉质量底线 | `references/final-review.md` + `references/aesthetic-rules.md` |
| 冲突过滤选题 / 论文取证 / 豆包配音 / 字幕 | `tools/conflict-lens/README.md` / `tools/paper-research/README.md` / `tools/doubao-tts/README.md` / `tools/narration/README.md` |
| 工作台清单 / 剪映导出 / 海外直发 | `references/workbench.md` / `references/jianying-export.md` / `references/publish-upload-post.md`（海外 Upload-Post 直发，独立于国内 8 平台交付包，仅用户主动要求时读） |
