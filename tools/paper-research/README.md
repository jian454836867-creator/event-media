# 论文与可溯源数据检索工具（`tools/paper-research`）

从 `event-media-v2` 移植并解耦的零依赖学术与实时数据检索命令行，用于在选题立项与分镜/文案阶段拉取**可核实的一手论文数据、年份、百分比与原文链接**，杜绝无出处编造。

## 已接入的 6 个数据源

| 轨道 | 接口 | 能力特点 | 是否需要 API Key |
|---|---|---|---|
| **学术轨** | **OpenAlex** (`api.openalex.org`) | 完整倒排索引摘要还原（零截断）、引用量排序、DOI | 否 |
| **学术轨** | **arXiv API** (`export.arxiv.org`) | 标题/摘要检索 + 支持按 arXiv ID/URL 精准拉取论文 | 否 |
| **学术轨** | **Crossref** (`api.crossref.org`) | DOI 精准解析、期刊信息与引用量 | 否 |
| **学术轨** | **Semantic Scholar** (`api.semanticscholar.org`) | 学术图谱检索、会议/期刊与引用量 | 可选（环境变量 `SEMANTIC_SCHOLAR_API_KEY`） |
| **背景轨** | **Wikipedia（中/英）** | 自动通过中文词条的跨语言链接（langlinks）映射权威英文学术词 | 否 |
| **背景轨** | **Hacker News Algolia** | 科技/工程社区热点讨论与原始链接 | 否 |

## 常用命令

```bash
# 1. 先不带 --topic-dir 试搜预览（严禁裸传中文长问句；中文 >12 字或含标点/疑问词未传 --en 将以退出码 2 拦截）
node tools/paper-research/research.mjs search "大语言模型推理加速" --en "LLM inference acceleration"

# 2. 确认 facts_preview 切题后，再带 --topic-dir 增量落盘到选题的 文案/ 目录（重洗未锁定草稿可加 --replace-unlocked）
node tools/paper-research/research.mjs search "大语言模型推理加速" --en "LLM inference acceleration" --topic-dir "项目输出/<编号>"

# 3. 仅查 4 大纯学术论文接口（OpenAlex + arXiv + Crossref + Semantic Scholar）
node tools/paper-research/research.mjs search "Attention Is All You Need" --sources academic --limit 8

# 4. 按 arXiv ID 或 DOI 精准拉取单篇论文
node tools/paper-research/research.mjs arxiv "2401.12345" --topic-dir "项目输出/<编号>"
node tools/paper-research/research.mjs doi "10.1038/s41586-021-03819-2" --topic-dir "项目输出/<编号>"

# 5. 登记核实过的非学术一手网页（企业公告 / 行业研报 / 国标等）并同步刷新 md 与 source-ledger.md
node tools/paper-research/research.mjs add-fact --topic-dir "项目输出/<编号>" --url "https://example.org/report" --title "报告标题" --publisher "发布机构" --year "2026" --quote "原文关键摘录与数值"

# 6. 冻结已核实的核心证据为 locked: true 并写入 文案/locked-evidence.json（补齐手动立项种子快照）
node tools/paper-research/research.mjs lock --topic-dir "项目输出/<编号>" --ids F01,F02,F03
```

## 硬防呆退出码

- `2`：`QUERY_REJECTED`（裸传中文长句/问句且未传 `--en`，发请求前拦截）或结果为空。
- `3`：`RELEVANCE_ZERO`（远端有返回但相关性门禁 0 命中，零降级拒写磁盘，防止跑偏文献污染 `research-dossier.json`）。
- `78`：`SANDBOX_NETWORK_BLOCKED`（离线沙盒 DNS 拦截，请显式开启联网权限后重试）。

## 落盘产物（写入 `项目输出/<编号>/文案/`）

- `research-dossier.json`：结构化可溯源档案，含 `F01..Fnn` 事实编号、原文摘要、自动提取的数字/年份/百分比锚点（`numbers`）、出版源、被引次数、时间轴与 URL。
- `research-dossier.md`：人类与 Agent 可直接阅读的 Markdown 速查表。

## 离线单元测试

```bash
node --test tools/paper-research/tests/research.test.mjs
```
