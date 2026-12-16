<div align="center">

# event-media (v3)

<p>
  <a href="./README_CN.md"><img src="https://img.shields.io/badge/%E4%B8%AD%E6%96%87-%E5%BD%93%E5%89%8D-16a34a?style=for-the-badge" alt="中文文档"></a>
  <a href="./README.md"><img src="https://img.shields.io/badge/English-README-2563eb?style=for-the-badge" alt="English README"></a>
</p>

[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
[![Remotion](https://img.shields.io/badge/Remotion-4.0-2563eb)](template/package.json)
[![Workbench](https://img.shields.io/badge/Workbench-5198-10b981)](workbench/README.md)

</div>

## 项目简介

`event-media` 是一套基于 [Remotion](https://www.remotion.dev/) 的私有端到端程序化视频生产流水线，整合了：

- **ConflictLens 结构化冲突选题引擎**（`tools/conflict-lens/`）：三层 39 源 8 路并发采集、评论区反驳提取、双语防缝合聚类、四维正交一票否决、品味防火墙即时闭环，以及对齐编辑部母版的 `T1–T4` `Scene IR` 分镜交接，原生集成于工作台顶栏「新建选题」。
- **152+ 动效镜头卡库**（`demos/`、`references/shots/`）：纯代码驱动的高清产品/UI 动效配方，配套严格 TypeScript 类型门禁与首中尾抽帧冒烟测试。
- **豆包 TTS 3.0 口播配音与词轴字幕**（`tools/doubao-tts/`、`tools/narration/`）：配音前逐字审音签章门禁、火山流式服务级词轴、交付单段 48kHz 响度与 `<= -1.0 dBTP` 真峰值质检、自动 BGM 侧链闪避。
- **可视化动效工作台与 8 平台封面工作室**（`workbench/`，端口 `5198`）：多轨时间轴精修、成片库切换、定稿快照（`定稿.json` 自动同步 `subtitles.srt`）、顶栏「封面与发布包」8 平台封面合成与硬校验（含 `公众号/文章.md` 与 `YouTube/subtitles.srt`），以及闲时串行批量渲染队列（渲染后自动运行音画质检与 3×4 抽帧）。
- **单期选题统一目录**（`项目输出/<00XEV-YYYY-MM-DD-NN>/`）：每期选题统一收拢 `文案/`、`素材/`、`工程/`、`交付/`、`交付包/`、`成片/`，适配 macOS exFAT 与跨平台无冒号命名。
- **全时长叙事架构与信源合规**（`references/narrative-architectures.md`、`references/compliance.md`、`assets/lib/SourceCredit.tsx`）：覆盖 30 秒到 10 分钟+ 全时长叙事结构与防遮挡信源角标，配套双阶段自动 QA（`tools/qa/`）。
- **剪映草稿导出**（`jianying-export/`）：支持 macOS / Windows 剪映草稿生成与音效/字幕对齐。

## 快速开始

```bash
git clone https://github.com/jian454836867-creator/event-media.git
cd event-media
```

### 1. 新建选题目录
```bash
node workbench/scripts/new-topic.mjs "选题名称"
```

### 2. 豆包 TTS 3.0 审音、配音与旁白注入
先配置 `tools/doubao-tts/.env`（模板见 [tools/doubao-tts/.env.example](tools/doubao-tts/.env.example)），再依次执行：
```bash
# 校验阶段 0.5 白话台账（v2 剧本缺失 vernacular-ledger.json 将在配音前 0 费用硬阻断）
node tools/doubao-tts/hotwords.mjs ledger-check "项目输出/<编号>/文案"

# 扫描多音字与数字开头英文词（如 3D / 4K）
node tools/doubao-tts/hotwords.mjs scan "项目输出/<编号>/文案"

# 审音签章后验签
node tools/doubao-tts/hotwords.mjs verify-pronunciation "项目输出/<编号>/文案"

# 批量合成与 48kHz 真峰值质检（只读锁定 1.05x 基准语速，即 speed_pct = 5）
python3 tools/doubao-tts/tts_doubao_engine.py --episode-dir "项目输出/<编号>/文案"

# 初始化 工程/src/ 后生成旁白、词轴字幕与闪避曲线
node tools/narration/prepare.mjs "项目输出/<编号>/文案" "项目输出/<编号>/工程" 30
```

### 3. 归档进工作台精修与批量出片
```bash
# 归档至成片库并打开工作台（http://localhost:5198）
node workbench/scripts/open.mjs "项目输出/<编号>/工程" --deliver --title "选题名称"
```
- 精修完成后点击顶栏 **「保存定稿」** 写入 `定稿.json`；
- 闲时打开 **「导出库」** 批量勾选并串行渲染至各自 `成片/` 目录。

## 核心文档索引

- Agent 创作规范：[SKILL.md](SKILL.md)
- 全链路生产流程：[references/pipeline.md](references/pipeline.md)
- 工作台使用指南：[workbench/GUIDE.md](workbench/GUIDE.md)
- 编辑部受控母版选型索引：[references/editorial-archetypes-index.md](references/editorial-archetypes-index.md)
- 豆包配音与旁白适配：[tools/doubao-tts/README.md](tools/doubao-tts/README.md) · [tools/narration/README.md](tools/narration/README.md)
- 结构化冲突选题引擎：[tools/conflict-lens/README.md](tools/conflict-lens/README.md)
- 论文与可溯源数据检索：[tools/paper-research/README.md](tools/paper-research/README.md)
- 全时长叙事架构与合规角标：[references/narrative-architectures.md](references/narrative-architectures.md) · [references/compliance.md](references/compliance.md)

## 质量与回归自检

```bash
npm --prefix workbench run typecheck
npm --prefix workbench run test:platform
npm --prefix workbench run test:themes
npm --prefix workbench run test:legacy
node --test tools/doubao-tts/tests/hotwords.test.mjs
node --test tools/paper-research/tests/research.test.mjs
node --test workbench/scripts/test-cover-package.mjs
node --test tools/narration/tests/integration.test.mjs
bash shot-polish/tsc-demos.sh
```

---

<sub>基于 [Apache-2.0](LICENSE) 协议，二次开发自开源项目 `video-shotcraft`。</sub>
