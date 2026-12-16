# final-review — 成片唯一独立终检

独立审查 Subagent 必须处于干净上下文（不参与制作），结合 `aesthetic-rules.md` 对成片静帧、工程源码、证据台账与 8 平台交付包做一次性终检。

> **职责边界**：机器预检（`deliver-prep.mjs` 汇总 `verify-episode` + `hf-layout-report` + `pre-deliver-qa`）已验证的像素溢出、字数、哈希与 TS 编译项，终审无需人工重复数数；终审聚焦**事实一致性、叙事逻辑、视觉隐喻准确度、SVG 内部遮挡与视听质感**。

## 审查输入
- `工程/out/qa/` 关键静帧 + `工程/src/` 源码（默认不预渲染整片 MP4，涉及 MP4 实测条目直接标注跳过）
- `文案/topic-brief.json`、`文案/scene-ir.json`（若存在）、`文案/research-dossier.json`、`文案/locked-evidence.json`、`文案/vernacular-ledger.json`、`文案/script.json`
- `素材/asset-coverage.json`、`交付包/package.json`
- `文案/review/deliver-prep.json`（及分项明细 `pre-deliver-qa.json`、`verify-episode.json`、`hf-layout-report.json`、`audio_qa_report.json`）

## 检查项

### P — 命题与证据一致性（高优 P0 区）
- **P1**：核心反差命题、受众利害与独有观点清楚，篇幅聚焦主问题；**立项初心保真（`[P0 阻断]`）**：`topic-brief.json` 的 `conflictSkeleton` 与 `locked-evidence.json` 锁定的核心一手事实锚点已在成片口播与证据链中实质兑现，未发生“僵尸锁库、写稿另起炉灶偏题”。
- **P2**：画面数字、论文 ID、样本人群、机构名与 `research-dossier.json` / `locked-evidence.json` / `script.json` 100% 零矛盾（列入 `vernacular-ledger.json` 的 `visual_only_terms` 若已在 `SourceCredit`/`EvidenceShot` 呈现即视为闭环）。
- **P3**：无脱离一手证据的夸大定性、无前 30 秒硬塞风控免责台词、无单列片尾免责泄气幕。

### N — 口播活人感与叙事收束
- **N1**：通读 `文案/script.json`，确认语流自然有活人感，无严重电报结巴腔、无学术论文报幕腔、无英文缩写硬读。
- **N2**：开场 30 秒时间锚点与制作日期一致（无裸念未来日期、无错写“同一天”）。
- **N3**：收尾采用「扣题定性 → 平视陈述现实处境/判断标尺 → 留白」单主线回环，严禁突变为“记住这三条铁律 / 一看二看”等祈使打卡口诀。

### V — 视觉构图、母版与三级分镜
- **V1**：遵循 `design-spec.md` 与编辑部浅色 UI 体系（或指定皮肤），无赛博霓虹漂移、无顶部 `CHAPTER 01` 眉标、无原件红框、无 `before-after-slider-scrub`；**核心视觉母题兑现与静音自明性（`[P0 阻断]`）**：对照 `topic-brief.json` 的 `visualMotifs`（`climaxSceneDescription`）与 `scene-ir.json`，确认立项规划的核心视觉高潮已在对应高潮镜真实落地，并执行「遮住底部字幕看静帧」测试——若机制高潮镜仅剩几个孤立名词标签配空洞几何贴图（如空心菱形叠片），看不出结构差异或受力/因果传导方向，一律按 `[P0 阻断] V1 视觉表意空洞` 打回，严禁退化为纯文字列表卡或空心几何贴图糊弄过关。
- **V2**：四类子分镜纯粹性与配比成立：全片以高质量 `evidence_video`（`>= 55%`，必含真实 `real_footage`，纯净无数据卡遮挡，涉案镜 `isEvidence: true` 未使用免费库冒充）为主导，动效模板（`bridge_data + mechanism_canvas <= 25%`、`mechanism_canvas <= 10%`）零连续堆叠，`bridge_data` 真实挂载低干扰循环视频衬底且前景母版紧凑包裹不空洞撑满，`evidence_doc` 停满 `>= 8s` 且相邻间隔 `>= 25s`，无连续 3 个无视频画布/原件。
- **V3**：肉眼重点检查机器探针不覆盖的 **SVG 内部元素重叠**（如 `DropCurveShot` 曲线标签与气泡、`BarCompareShot` 基线胶囊与柱顶数值、`FlowNodesShot` 连线文字、`ChecklistPaperShot` 印章与末行）、**`EvidenceShot` 单行整句左右留白与 `DivergeCurveShot` Y 轴正负极性**、高反差底片压暗分离度、文字锐度、3D 翻转斜态（`0.7 * dur`）与底部安全区（字幕 `bottom: 24` / `SourceCredit bottom: 114` / 主内容 `>= 176`）。

### A — 音频与交付包
- **A1**：`audio_qa_report.json` 为 `PASS`（大段 `-16.0 ± 0.6 LUFS`、真峰值 `<= -1.0 dBTP`），`narration.generated.json` 无 `estimated` 估算段。
- **A2**：BGM 带首尾 `24f` 淡入淡出且受 `bgm` inputProp 控制；SFX 克制无廉价游戏/电子提示音，许可均为 CC0/CC-BY；**8 平台交付包与生图提示词核验（`[P0 阻断]`）**：`交付包/package.json` 全 8 平台（含 YouTube）标题、正文与 `coverText` 封面 5 行花字均为完整中文（禁英文封面花字），`交付包/生图提示词.md`、`文案/cover-prompts.md` 及各平台 `prompts` / `promptsByRatio`（3 风格 × 3 画幅双语无字底图提示词）已完整落盘且紧扣本集核心意象，CC BY-SA 素材已署名。

## 报告格式与落盘（归档门禁必需）
强制区分 `[P0 阻断]` 与 `[P2 建议]`，每条问题附镜头名与帧号：
```text
P2 ✓ 画面数字与论文编号与 research-dossier.json 完全一致。
[P0 阻断] V3 ✗ S05-B f1420：DropCurveShot avgLine 标签压住右侧数据气泡，见 S05-B_mid.png。
[P2 建议] V1 △ S03-A f640：副标题留白可微调（不阻断交付）。
```
完成后落盘 `文案/review/final-review.json`（兼容旧字段，支持 `scope: "full" | "incremental"` 及可选 `reviews` 审计链）：
```json
{
  "verdict": "PASS",
  "round": 2,
  "scope": "incremental",
  "p0Count": 0,
  "p2Count": 1,
  "reviews": [
    { "round": 1, "scope": "full", "p0Count": 2, "reviewedAt": "2026-12-12T00:00:00.000Z" },
    { "round": 2, "scope": "incremental", "p0Count": 0, "reviewedAt": "2026-12-12T00:15:00.000Z" }
  ],
  "reviewedAt": "2026-12-12T00:15:00.000Z"
}
```

## 防死循环硬规则
1. **仅 `[P0 阻断]` 触发返工**，`[P2 建议]` 严禁触发重渲与复审。
2. **最多 2 轮全量终审封顶（增量复审免计轮次）**：“最多 2 轮”指 **最多 2 次全量终审（`scope: "full"`）**；针对 P0 修复镜头的**局部增量复核（`scope: "incremental"`，仅看改动镜头与对应静帧）不消耗全量轮次**，P0 清零即可 `PASS` 归档（`full` 轮次 `> 2` 由 `archive-gate` 拦截转人工裁定）。
3. **零改动免复审**：上次 `PASS` 后若 `工程/src` 与视觉素材无改动，直接沿用原结论，严禁重复派审。
