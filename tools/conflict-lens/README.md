# ConflictLens v2.3 · 结构化冲突过滤器（`event-media-v3` 内置选题系统）

零第三方依赖、直接由 Node.js 原生 TypeScript 驱动的**深度机制类内容选题、四维正交一票否决、品味防火墙即时闭环与 T1–T4 编辑部母版 `Scene IR` 交接系统**，已原生集成至 `workbench`（`http://localhost:5198` 顶栏「新建选题」）。

## 模块结构

- `src/schema.ts`：强类型数据契约（三层线索、逐源采集诊断、评论反驳、跨层簇、四维淘汰、品味防火墙与下游 `Scene IR` 生产包）。
- `src/llm-config.ts`：多模型接口凭证解析器与实时对话真探活（兼容工作台本地 `.conflict-lens-api.json` 热配置与火山方舟豆包 / DeepSeek `deepseek-flash` / OpenAI 兼容环境变量；无 Key 自动降级至本地确定性四维引擎）。
- `src/sources.ts` & `src/native-adapters.ts` & `src/comments.ts` & `src/calibrator.ts`：三层 39 个真实信源 100% 免 Docker 原生直采（含知乎/B站/抖音/头条/GitHub Trending/HuggingFace Daily Papers/YouTube/arXiv/HN，同时保留可选 `RSSHUB_HOST` 扩展）、评论区反驳提取、`outlier_benchmark` `>= 3.0x` 滚动中位数门槛与动态校准。
- `src/health.ts`：6 大配合模块实时连通性体检引擎（RPC 底座、海外公网源、国内免 Docker 直采源、LLM 真实 API 探针、Antigravity 桥接端口活性探针、定时值守与推送状态），彻底消除静态配置导致的“假绿灯”。
- `src/matcher.ts`：防“缝合怪簇”跨语种动态语义聚类引擎（双语实体同义集 + 同语种零词法重合防误合 + TF-IDF 层次聚类 + LLM 语义精排）。
- `src/prompt.ts` & `src/evaluator.ts`：前置品味防火墙拦截（引号显式词条 + “禁止预制菜”类自然语言直输拦截）+ 四维正交一票否决 + 输入 URL 白名单防幻觉硬校验。
- `src/feedback.ts` & `src/compactor.ts`：审稿、在线改档（`T1–T4`）、撤销回滚与母题级负样本自动归纳。
- `src/downstream.ts`：与 `references/narrative-architectures.md` 2.0 单一事实源完全同构，严格生成 **T1 四拍穿透 (60s) / T2 先果后因五幕 (180s) / T3 六幕深水区调查链（含 6 大叙事模型动态第 2 幕 + 中场翻盘钩子，420s）/ T4 零序幕 25s 直入 + 四章递进 + 终章全景 (720s)** `Scene IR` 分镜表（直接映射 `assets/lib/archetypes/` 真实编辑部母版，口播初稿对齐 `tools/shared/script-lint-rules.json` 零黑话与平视陈述收尾）。
- `src/promote-bridge.ts` & `src/agent-prompts.ts`：立项瞬间原子创建 `项目输出/<NNN>EV-YYYY-MM-DD-<NN>/`，固化真实 `https?://` 证据至 `文案/locked-evidence.json`，落盘 `文案/topic-brief.json` 与 `文案/scene-ir.json`，并支持通过 `tools/shared/agy-bridge.mjs` 一键拉起 Antigravity 专属制作会话。
- `src/rpc.ts`：供 `workbench/conflict-lens-plugin.ts` Worker 热重载调用的统一 RPC 入口。
- `src/self-test.ts`：27 项怀疑式红队零污染沙箱回归自检（覆盖免 Docker 原生直采、6 盏实时健康灯防假绿灯、2.0 叙事分幕架构、`taste-engine` 三端品味闭环及 `event-media-v3` 集成门禁）。

## 常用命令

```bash
# 1. 运行 26 项零污染沙箱回归自检 / 6 大模块实时健康体检
node tools/conflict-lens/src/self-test.ts
node tools/conflict-lens/src/cli.ts health

# 2. 离线闭环演练 / 在线拉取 39 源并过滤
node tools/conflict-lens/src/cli.ts demo
node tools/conflict-lens/src/cli.ts harvest
node tools/conflict-lens/src/cli.ts filter

# 3. 命令行投喂线索、立项建题与撤销回滚
node tools/conflict-lens/src/cli.ts add-signal high_potential "某行业招股书披露核心损耗异常" "单店租金与排烟改造吞噬 6.8% 净利率，远超食材成本波动"
node tools/conflict-lens/src/cli.ts triage brief_grid_transformer_01 approved
node tools/conflict-lens/src/cli.ts triage brief_mall_wok_economics_02 rejected common_sense_fluff "需要下沉到具体商场物业合同排烟管径条款"
node tools/conflict-lens/src/cli.ts triage brief_grid_transformer_01 undo

# 4. 校准对标频道中位数 / 安装每日 07:30 定时流水线
node tools/conflict-lens/src/cli.ts calibrate
bash tools/conflict-lens/ops/install-schedule.sh
```
