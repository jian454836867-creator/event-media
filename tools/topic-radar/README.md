# `topic-radar` v2.0 — 全赛道自动找选题与赛马收敛系统

零外部 npm 依赖、零工作流入侵的自动找选题引擎，直接集成到工作台顶栏「新建选题」按钮。

## 核心能力
- **8 大冷启动赛道轮盘**：按 30 天热度半衰期衰减后的有效权重 + 15% 保底探索率发牌。
- **后台六关两锁静默淘汰**：72h 时效窗口/常青锚点、观众收获与证据缩圈、情绪脱水/账目去钱/开场30秒黑名单、一手硬数据锚点（复用 `tools/paper-research/research.mjs`）、视觉素材配比预检、8 平台硬字数（`≤20 / ≤30 / ≤40`）与小红书去品牌泛化；叠加连续两期叙事模型防重锁 + URL/DOI/Bigram 去重锁。
- **8 平台口径与封面工作台 100% 对齐**：`小红书 / 微信视频号 / 抖音 / 微信公众号 / 今日头条 / B站 / YouTube / 知乎`。
- **手动快速新建**：顶栏「新建选题」弹窗内保留轻量手动输入标题立项，自动找选题与手建两不误。
- **合规防投诉台账与发前复核**：涉具体品牌/机构时自动落盘 `文案/compliance-ledger.md`，支持发布前 5 分钟 `recheck` 巡检最新回应。

## LLM API 配置（可选，不配也可运行）
支持以下两种方式启用 LLM 深度精炼模式（未配置时自动以确定性中文引擎运行）：
1. **工作台弹窗右上角「API 配置」**：支持直接填入火山方舟（豆包）、DeepSeek 或 OpenAI 兼容接口密钥，保存在本地 `tools/topic-radar/.radar-api.json`（已加入 `.gitignore`，不入库）。
2. **环境变量**：`ARK_API_KEY` / `DEEPSEEK_API_KEY` / `OPENAI_API_KEY`（可选 `ARK_MODEL`、`DEEPSEEK_MODEL`、`OPENAI_BASE_URL`、`OPENAI_MODEL`）。

## CLI 用法
```bash
# 查看当前赛马权重、候选池与历史回标
node tools/topic-radar/radar.mjs state

# 全赛道（或指定赛道）并发嗅探与六关两锁过滤
node tools/topic-radar/radar.mjs discover
node tools/topic-radar/radar.mjs discover --track wealth-biz --limit 8

# 一键立项（生成目录四件套 + topic-brief.json + research-dossier + 合规台账）
node tools/topic-radar/promote.mjs <candidateId> shipinhao

# 回标真实播放表现（win / flat / drop）
node tools/topic-radar/radar.mjs feedback <topicId> win

# 爆款一键追击相邻题（同痛点、异叙事模型）
node tools/topic-radar/radar.mjs adjacent <topicId>

# 发布前 5 分钟最新回应复核
node tools/topic-radar/radar.mjs recheck <topicId>
```
