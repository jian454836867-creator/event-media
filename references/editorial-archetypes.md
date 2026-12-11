# 编辑部浅色 UI 41 大受控叙事母版权威使用手册

> **单一事实源**：本手册与 `assets/lib/archetypes/` 源码、`tools/qa/pre-deliver-qa.mjs` 机审门禁、`workbench/src/cards/archetypeCards.tsx` 工作台卡片严格一一对应。全量覆盖 `gallery.html` 编辑部浅色 UI 与 14 精选源组件（仅永久禁用触犯红线的滑杆拉帘 `compare`）。

---

## 一、全局铁律与通用规范（所有 41 个母版共同遵守）

1. **8:2 配比硬门禁**：全片 `bridge_data` / `mechanism_canvas` 类动效镜头**默认必须使用本手册 41 大编辑部母版**；仅当 41 个母版均无法满足特定叙事需求时才允许使用定制镜头或其他动效，且「编辑部母版 : 非编辑部动效」必须 **`>= 8:2`（非编辑部占比严格 `<= 20%`）**，已接入 `tools/qa/pre-deliver-qa.mjs`（门禁 ⑨）阻断。
2. **默认视觉皮肤与去原作者化**：
   - 默认皮肤固定为 **`light-ui`（编辑部浅色 UI）**：`#1D1D1F` 深灰底 + 交错缓移品牌字墙（默认 `事件` + `SHIJIAN`）+ 纯白/浅灰编辑部 UI 卡片 + `#FFCC00` 明黄强调 + 原版 `Inter` / `JetBrains Mono` / `Instrument Serif` 字体。
   - 按选题气质可选切换 `theme="cut-desk" | "renzhi" | "xuge" | "zhangfei"`；**严禁**在背景字墙中出现任何原作者姓名水印。
3. **公共必填 Props（`BaseArchetypeProps`）**：
   - `shotId: string`（必填，写入 `data-hf-shot` 供 DOM 几何门禁定位）
   - `role: 'bridge_data' | 'mechanism_canvas'`（必填；`bridge_data` 可配 `background={{ mode: 'looping_video', videoSrc, clipDurationInFrames }}`，`mechanism_canvas` 默认 `canvas_grid` 品牌字墙）
   - `duration: number`（必填，子分镜真实帧数，联动 `SourceCredit` 与读屏门禁，漏传由 `pre-deliver-qa.mjs` 阻断）
   - `header: { eyebrow?: string; title: string; subtitle?: string }`（必填；全画幅大字母版可加 `hideHeader`）
   - `source?: { source: string; date?: string; tag?: string }`（有真实数据/引述时必传，严禁与 `research-dossier.json` 矛盾）
4. **全局通用禁忌**：
   - **严禁用于 `evidence_video`**：纯净实拍证据镜头必须走 `PureEvidenceVideo.tsx`，禁止套用任何编辑部母版。
   - **严禁连续超过 2 个无视频画布子镜**：连续最多 2 个 `mechanism_canvas` / `evidence_doc`，第 3 个必须切回视频类子镜换气。
   - **严禁跨子镜锚点与闪现**：所有 `revealFrame` / `markFrame` 必须用 `scopedCue(...)` 对齐本子镜口播，关键结论/数据卡入场帧须 `<= duration - 105`（保证 `>= 3.5s` 读屏），定格金句卡须 `<= duration - 126`（`>= 4.2s`）。
   - **严禁触碰 DOM 几何红线**：单行文本不超字数上限、不手写裸 `position: 'absolute'` 覆盖内容区、不压底部 `SourceCredit`（`bottom 114–152`）与字幕（`bottom 24–103`）。

---

## 二、快速选型速查表（按口播意图秒选）

| 口播要表达什么 | 首选母版 | 备选母版 |
| :--- | :--- | :--- |
| 留存陡降、指标下滑、开头归因 | `DropCurveShot` | `DivergeCurveShot` |
| 窗口期后两条路线分叉（胜出 vs 滑坡） | `DivergeCurveShot` | `MatrixGridShot` |
| 3 列以上多周期 / 多主体对照表 | `MatrixGridShot` | `FlipBoardShot` |
| 重点观察名单、公司/项目动态看板 | `FlipBoardShot` | `HotRankShot` |
| 单个震撼核心数字 + 同比增量 | `TallyNumberShot` | `MarkerStatementShot` |
| 舆情热榜 / 政策议题聚焦其中一项 | `HotRankShot` | `EditorialListShot` |
| 截图/财报页局部黄框标注 + 旁白拆解 | `FocusCalloutShot` | `EvidenceShot`（长文档取证） |
| 由表及里逐层下钻（表象 → 机制 → 底层） | `DepthLayersShot` | `EditorialListShot` |
| 颠覆认知反转（「你以为」→「其实」） | `CognitionFlipShot` | `MarkerStatementShot` |
| 多层架构拆解 vs 黑盒压平对比 | `IsoLayersShot` | `DepthLayersShot` |
| 三步因果传导链 / 流程推演 | `FlowNodesShot` | `EditorialListShot` |
| 跨境物流 / 供应链出海 / 地域辐射 | `RouteMapShot` | `FlowNodesShot` |
| 一堆高频关键词中筛出核心变量 | `ChipsBurstShot` | `EditorialListShot` |
| 权威官方原话 / 论文原句划词强调 | `QuoteCiteShot` | `PostFeedShot` |
| 谣言辟谣 / 事实核查逐条打勾划叉盖章 | `ChecklistPaperShot` | `EditorialListShot` |
| 分步骤拆解（1-2-3 当前项高亮） | `EditorialListShot` | `DepthLayersShot` |
| 48 小时内突发快讯 / 监管通知连发 | `NotifyStackShot` | `PostFeedShot` |
| 多位业内人士/网友推文评论对比 | `PostFeedShot` | `QuoteCiteShot` |
| 章节大标题切口 / 开篇强提问 | `HeroRevealShot` | `MarkerStatementShot` |
| 终局核心金句（手绘圈 + 马克笔） | `MarkerStatementShot` | `LogoEquationShot` |
| 终局商业/逻辑公式 `[A] + [B] = [结果]` | `LogoEquationShot` | `MarkerStatementShot` |
| 旧护城河失效 → 新格局赢家翻牌 | `ShuffleCardsShot` | `CognitionFlipShot` |

---

## 三、22 大编辑部母版逐件详解

### A. 数据、趋势与榜单类（6 个）

#### 1. `DropCurveShot`（衰减留存曲线）
* **源码 / 工作台 ID**：`assets/lib/archetypes/DropCurveShot.tsx` ｜ `arch-drop-curve`
* **用于什么地方**：观众留存率陡降、用户流失、毛利率/销量滑坡、并需框出“罪魁祸首时间段”的数据归因段（`bridge_data` / `mechanism_canvas`）。
* **怎么使用**：必填 `points: DropCurvePoint[]`（`x, y(0..100), label, hot?, revealFrame`）；可选 `span`（默认 `20`）、`xUnit`、`yUnit`、`avgLine`（虚线均值）、`blameZone`（红色归因带 + 倾斜红胶囊）、`chartTitle`、`note`。
* **使用规范**：`points` 严格控制在 **2–3 个**；`label` 控制在 **12 字内**；`points` 的 `x` 间隔至少占 `span` 的 `15%` 防止胶囊重叠；有真实口径差异时务必在 `note` 写明。
* **禁忌**：严禁塞入 5 个以上密集数据点；严禁让 `blameZone.x1` 与第一个 `point.x` 完全重合导致标签遮挡；严禁把示意曲线当精确逐秒实测表而不标 `note`。

#### 2. `DivergeCurveShot`（窗口期分叉曲线）
* **源码 / 工作台 ID**：`assets/lib/archetypes/DivergeCurveShot.tsx` ｜ `arch-diverge-curve`
* **用于什么地方**：红利窗口期之后两类玩家/两条技术路线的命运分叉（绿线上扬 vs 红线滑坡）。
* **怎么使用**：必填 `windowLabel`、`upperBranch: { label, sublabel, revealFrame }`、`lowerBranch: { label, sublabel, revealFrame }`；可选 `yAxisLabel`、`xAxisLabel`、`drawStartFrame`。
* **使用规范**：`label` 控制在 **6 字内**，`sublabel` 控制在 **10 字内**；`upperBranch.revealFrame` 与 `lowerBranch.revealFrame` 错峰 `10–18f` 对应口播转折。
* **禁忌**：严禁用于 3 条及以上多曲线对比（多维对比请改用 `MatrixGridShot`）；严禁把 `sublabel` 写成长句导致超出分支框。

#### 3. `MatrixGridShot`（多列矩阵对照表）
* **源码 / 工作台 ID**：`assets/lib/archetypes/MatrixGridShot.tsx` ｜ `arch-matrix-grid`
* **用于什么地方**：跨年代（如 2009 / 2018 / 2026）、多竞品、多方案的横向多维要素对照，并突出当前/最终一列。
* **怎么使用**：必填 `columns: MatrixColumnSpec[]`（`heading, subheading?, highlighted?`）、`rows: MatrixRowSpec[]`（`label, cells[], revealFrame`）。
* **使用规范**：列数严格 **2–4 列**（最佳 3 列），行数 **3–4 行**；单元格文案控制在 **8 字内**；仅高亮 **1 列**（`highlighted: true`）。
* **禁忌**：严禁做成 5 列以上密集 Excel 表格；严禁多列同时高亮导致视觉失焦；严禁单格塞入整句长段文字触发截断。

#### 4. `FlipBoardShot`（机场翻牌观察屏）
* **源码 / 工作台 ID**：`assets/lib/archetypes/FlipBoardShot.tsx` ｜ `arch-flip-board`
* **用于什么地方**：重点企业/机构观察清单、多主体关键指标速览、事件状态看板。
* **怎么使用**：必填 `boardTitle`、`rows: FlipBoardRowSpec[]`（`entity, category, signal, status, statusTone?, revealFrame`）；可选 `columnLabels`（4 元组）。
* **使用规范**：行数严格 **3–4 行**；`entity` 建议 **12 字符内**，`signal` 建议 **10 字符内**，`status` 控制在 **4 字内**；`revealFrame` 逐行错峰 `12–16f`。
* **禁忌**：严禁填超长公司全称（会触发省略号截断）；严禁把需要大段解释的逻辑硬塞进翻牌格（长解释请用 `EditorialListShot`）。

#### 5. `TallyNumberShot`（里程表滚轮大字）
* **源码 / 工作台 ID**：`assets/lib/archetypes/TallyNumberShot.tsx` ｜ `arch-tally-number`
* **用于什么地方**：需要单一震撼大数字锤击观众认知的时刻（营收规模、样本量、同比增幅、资金缺口）。
* **怎么使用**：必填 `value: number`、`caption: string`；可选 `decimals`、`suffix`（如 `+`/`%`）、`unit`（如 `万`/`亿元`）、`kickerEn`（英文乱码解码小标）、`deltaBadge`、`settleFrame`。
* **使用规范**：`settleFrame` 设为子镜前 `35%–45%` 处，保证落定后至少留 `>= 3.5s` 读屏；`caption` 控制在 **18 字内**。
* **禁忌**：严禁同屏堆叠多个大数字（多数字对比用 `MatrixGridShot` / `HotRankShot`）；严禁把 `settleFrame` 设到接近 `duration` 导致没滚完就切镜。

#### 6. `HotRankShot`（热榜议题聚焦）
* **源码 / 工作台 ID**：`assets/lib/archetypes/HotRankShot.tsx` ｜ `arch-hot-rank`
* **用于什么地方**：从热搜榜、政策议题、行业榜单中点出其中最关键的一条并放大热度/数值聚焦。
* **怎么使用**：必填 `unit`、`rows: HotRankRowSpec[]`（`rank, title, value`）、`focusIndex`（0-based）；可选 `focusFrame`、`footnote`。
* **使用规范**：条目数严格 **4–5 条**；单条 `title` 控制在 **18 字内**；`focusFrame` 对齐口播点出该焦点的时刻。
* **禁忌**：严禁 `focusIndex` 越界；严禁不设 `unit` 或混用不同量纲的数值；严禁超过 5 条导致行高压缩。

---

### B. 窗口标注、剖析与结构类（7 个）

#### 7. `FocusCalloutShot`（黄框标注说明卡）
* **源码 / 工作台 ID**：`assets/lib/archetypes/FocusCalloutShot.tsx` ｜ `arch-focus-callout`
* **用于什么地方**：编辑部浅色 macOS 窗口展示财报片段、网页截图或文档示意，用明黄框锁定局部并配右侧深色说明卡拆解。
* **怎么使用**：必填 `windowTitle`、`callout: { iconText?, title, detail, revealFrame? }`；可选 `imageSrc`（相对 `public/`，不传时渲染文档骨架）、`focusBox: { xPct, yPct, wPct, hPct, revealFrame? }`。
* **使用规范**：`callout.title` 控制在 **10 字内**，`detail` 控制在 **28 字内**；若传 `imageSrc`，需提前确认已登记在 `asset-coverage.json` 且位于 `工程/public/`。
* **禁忌**：**严禁替代 `EvidenceShot` 做全屏长论文精确取证**（长论文/多高亮框取证必须走 `EvidenceShot` 且严禁叠加浮卡）；严禁 `focusBox` 百分比超出 `0..100`。

#### 8. `DepthLayersShot`（深度剖析层叠标尺）
* **源码 / 工作台 ID**：`assets/lib/archetypes/DepthLayersShot.tsx` ｜ `arch-depth-layers`
* **用于什么地方**：剥洋葱式深度剖析（表象 → 机制 → 利益结构 → 终局边界），左侧标尺指针随口播逐层下移。
* **怎么使用**：必填 `layers: DepthLayerSpec[]`（`indexLabel, text, revealFrame`）。
* **使用规范**：层数严格 **3–4 层**；每层 `text` 控制在 **20 字内**（单行呈现，避免省略号）；`revealFrame` 严格递增对齐口播递进。
* **禁忌**：严禁塞入 5 层以上（高度不足会压扁）；严禁让相邻两层 `revealFrame` 间隔 `< 12f` 导致标尺跳变太快看不清。

#### 9. `CognitionFlipShot`（认知翻转卡）
* **源码 / 工作台 ID**：`assets/lib/archetypes/CognitionFlipShot.tsx` ｜ `arch-cognition-flip`
* **用于什么地方**：强烈反转观众固有认知（「你以为……」→ 3D 翻面 →「其实……」+ 墨迹角章）。
* **怎么使用**：必填 `front: { kicker, statement }`、`back: { kicker, statement, highlightWord? }`；可选 `flipStartFrame`、`flipDurationFrames`、`stamp`。
* **使用规范**：`statement` 控制在 **18 字内**；`highlightWord` 必须是 `back.statement` 的精确子串；抽帧采样避开 `flipStartFrame + flipDurationFrames / 2`（90° 侧立死点），优先采 `flipStartFrame + flipDurationFrames + 12`。
* **禁忌**：**严禁在外部包裹容器或卡面父级 `preserve-3d` 上叠加 `filter` 或半透明 `opacity`**（Chromium 会扁平化并剔除 180° 背面）；严禁翻面后留屏不足 `3.5s`。

#### 10. `IsoLayersShot`（等轴测图层爆炸）
* **源码 / 工作台 ID**：`assets/lib/archetypes/IsoLayersShot.tsx` ｜ `arch-iso-layers`
* **用于什么地方**：对比“可拆解的多层架构（算力/协议/应用、产业链上中下游）”与“不可逆的黑盒压平结果”。
* **怎么使用**：必填 `leftTitle`、`layers: [IsoLayerSpec, IsoLayerSpec, IsoLayerSpec]`（严格 3 层元组）、`rightTitle`、`flatLabel`；可选 `explodeFrame`。
* **使用规范**：`layer.name` 控制在 **6 字内**，`tag` 为 **10 字符内**英文大写短标；`flatLabel` 控制在 **10 字内**。
* **禁忌**：严禁传入非 3 层结构（类型已锁定 3 元组）；严禁在右栏塞入长段文字。

#### 11. `FlowNodesShot`（三节点虚线流程图）
* **源码 / 工作台 ID**：`assets/lib/archetypes/FlowNodesShot.tsx` ｜ `arch-flow-nodes`
* **用于什么地方**：3 步因果传导链（政策吹风 → 渠道抢跑 → 终端反噬）、业务流转或机制闭环推演。
* **怎么使用**：必填 `nodes: [FlowNodeSpec, FlowNodeSpec, FlowNodeSpec]`（严格 3 元组：`badge, title, subtitle, revealFrame`）、`linkLabels: [string, string]`；可选 `takeawayPill`。
* **使用规范**：`node.title` 控制在 **6 字内**，`subtitle` 控制在 **18 字内**；`linkLabels` 每项 **4–6 字**；`takeawayPill` 控制在 **22 字内**。
* **禁忌**：严禁用于 4 步以上长流程（多步请用 `EditorialListShot`）；严禁把 `linkLabels` 写成长句撑爆箭头槽位。

#### 12. `RouteMapShot`（点阵地图航线）
* **源码 / 工作台 ID**：`assets/lib/archetypes/RouteMapShot.tsx` ｜ `arch-route-map`
* **用于什么地方**：供应链出海、跨境履约、全球市场辐射、地缘流向等带空间跨度的叙事。
* **怎么使用**：必填 `origin: { x, y, city }`、`destinations: RouteStopSpec[]`（`x, y, city, tag, revealFrame`）。
* **使用规范**：坐标归一化范围严格限制在 `x: 0.14..0.86`、`y: 0.24..0.78`（防标签贴边）；`destinations` 控制在 **1–3 个**；`tag` 控制在 **8 字内**。
* **禁忌**：严禁作为精确地理测绘地图使用（底图是风格化点阵示意）；严禁让两个终点坐标距离过近（`|dx| < 0.18 && |dy| < 0.18`）导致胶囊重叠。

#### 13. `ChipsBurstShot`（标签爆发网格）
* **源码 / 工作台 ID**：`assets/lib/archetypes/ChipsBurstShot.tsx` ｜ `arch-chips-burst`
* **用于什么地方**：从一堆繁杂变量/概念/噪声中筛选出 2–4 个真正决定胜负的核心关键词（其余压暗）。
* **怎么使用**：必填 `items: string[]`、`highlighted: string[]`；可选 `columns`（2–5，默认 4）、`highlightFrame`。
* **使用规范**：标签总数建议 **8–12 个**（最多 15 个）；单个标签控制在 **5 字内**；高亮项 `highlighted` 必须精确匹配 `items` 中的字符串，建议 **2–4 个**。
* **禁忌**：严禁超过 16 个标签导致纵向溢出 `ShotFrame`；严禁全部高亮（失去筛选对比意义）。

---

### C. 引述、清单、舆论与收尾类（9 个）

#### 14. `QuoteCiteShot`（权威原话引语卡）
* **源码 / 工作台 ID**：`assets/lib/archetypes/QuoteCiteShot.tsx` ｜ `arch-quote-cite`
* **用于什么地方**：引述官方公报、CEO 财报电话会原话、权威论文核心判断，并用马克笔+红笔下划线点出关键短语。
* **怎么使用**：必填 `quote`、`speaker`；可选 `highlightWord`、`underlineWord`、`markFrame`、`roleTitle`、`citationTag`。
* **使用规范**：`quote` 严格控制在 **20–56 字**；`highlightWord` 与 `underlineWord` 须为 `quote` 中互不重叠的精确子串；必须与 `research-dossier.json` 逐字一致，严禁编造原话。
* **禁忌**：严禁超过 65 字导致正文溢出纸卡；严禁 `highlightWord` 和 `underlineWord` 字符重叠。

#### 15. `ChecklistPaperShot`（胶带核查稿纸）
* **源码 / 工作台 ID**：`assets/lib/archetypes/ChecklistPaperShot.tsx` ｜ `arch-checklist-paper`
* **用于什么地方**：事实核查、辟谣清单、投资/避坑自查清单，支持逐行手写打勾（`yes`）、红叉划掉（`no`）、马克笔聚焦（`pending`）并砸下墨迹印章。
* **怎么使用**：必填 `sheetTitle`、`items: ChecklistItemSpec[]`（`text, state, markFrame, meta?`）；可选 `sheetTag`、`stamp`。
* **使用规范**：条目数严格 **3–4 条**；单条 `text` 控制在 **18 字内**；`stamp.revealFrame` 安排在末条 `markFrame + 10` 之后。
* **禁忌**：严禁超过 5 条（会触发垂直溢出）；严禁对整张纸卡外加大幅 CSS 旋转导致边角溢出 `ShotFrame`。

#### 16. `EditorialListShot`（编辑部步骤白卡列）
* **源码 / 工作台 ID**：`assets/lib/archetypes/EditorialListShot.tsx` ｜ `arch-editorial-list`
* **用于什么地方**：清晰有序的 3 步法、三要点拆解；当前讲到的白卡亮起明黄边框，已讲完的自动打绿勾。
* **怎么使用**：必填 `items: EditorialListItemSpec[]`（`title, detail, revealFrame`）；可选 `listTag`。
* **使用规范**：条目数严格 **3–4 条**；`title` 控制在 **16 字内**，`detail` 控制在 **24 字内**；`revealFrame` 按口播节奏逐条递增。
* **禁忌**：严禁超过 4 条；严禁 `detail` 写两三行长段（单行省略会裁掉信息）。

#### 17. `NotifyStackShot`（突发通知横幅堆叠）
* **源码 / 工作台 ID**：`assets/lib/archetypes/NotifyStackShot.tsx` ｜ `arch-notify-stack`
* **用于什么地方**：还原 24–48 小时内接连爆发的多条市场快讯、研报评级变动、监管函等密集事件流。
* **怎么使用**：必填 `items: NotifyItemSpec[]`（`app, icon, title, body, revealFrame, highlight?`）。
* **使用规范**：条数严格 **3–4 条**；`title` 控制在 **18 字内**，`body` 控制在 **24 字内**；仅对最核心的 1 条设 `highlight: true`。
* **禁忌**：严禁超过 4 条；严禁所有条目都设 `highlight: true`。

#### 18. `PostFeedShot`（推文评论双卡流）
* **源码 / 工作台 ID**：`assets/lib/archetypes/PostFeedShot.tsx` ｜ `arch-post-feed`
* **用于什么地方**：左右并排呈现两位一线从业者、分析师或正反双方舆论代表性发声，并用马克笔高亮关键句。
* **怎么使用**：必填 `posts: PostCardSpec[]`（`author, handle, avatarChar, avatarColor?, content, highlightWord?, metricLabel, revealFrame`）。
* **使用规范**：传入 **1–2 条**（超过 2 条会自动截断为前 2 条）；单条 `content` 控制在 **42 字内**；`highlightWord` 须为 `content` 精确子串。
* **禁忌**：严禁伪造未核实的真实名人言论（需与 `research-dossier.json` 严格对齐）；严禁单条正文超过 50 字。

#### 19. `HeroRevealShot`（光线揭示章节大字）
* **源码 / 工作台 ID**：`assets/lib/archetypes/HeroRevealShot.tsx` ｜ `arch-hero-reveal`
* **用于什么地方**：大幕转场章节卡、开篇硬核核心提问、强转折破题页（自带 `hideHeader` 全画幅居中构图）。
* **怎么使用**：必填 `headline`；可选 `badge`、`highlightWord`、`subheadline`、`serifNote`（英文斜体衬线）。
* **使用规范**：`headline` 控制在 **12 字内**；`subheadline` 控制在 **22 字内**；读屏总时长 `>= 3.5s`。
* **禁忌**：严禁把长段落塞进 `headline`（96px 大字换行超 2 行会挤压垂直空间）；严禁在开场 `S01` 替代实拍钩子（开场 0–5s 需遵守快切规范）。

#### 20. `MarkerStatementShot`（手绘马克笔金句）
* **源码 / 工作台 ID**：`assets/lib/archetypes/MarkerStatementShot.tsx` ｜ `arch-marker-statement`
* **用于什么地方**：整集收尾定格金句、核心洞察点题（手绘黄圈 + 斜切马克笔反黑高亮 + 可选角章）。
* **怎么使用**：必填 `lines: MarkerStatementLine[]`（`text, revealFrame, markWord?, markKind?, markFrame?, subtext?`）；可选 `badgeLabel`、`stamp`、`hideHeader`。
* **使用规范**：行数严格 **2 行**（每行 `<= 12 字`）；作为 `short_sentence` / 片尾定格卡时，最后一行入场帧须 `<= duration - 126`（保证 `>= 4.2s >= 4.0s` 纯净读屏）。
* **禁忌**：严禁写 3 行以上超大字；严禁 `markWord` 不是该行 `text` 的精确子串。

#### 21. `LogoEquationShot`（要素等式收尾）
* **源码 / 工作台 ID**：`assets/lib/archetypes/LogoEquationShot.tsx` ｜ `arch-logo-equation`
* **用于什么地方**：用 `[要素 A] + [要素 B] = [终局结果]` 收敛整段论证或全片终局判断。
* **怎么使用**：必填 `leftTerms: [EquationTileSpec, EquationTileSpec]`、`resultTerm: EquationTileSpec`；可选 `takeaway`。
* **使用规范**：每个 `label` 控制在 **6 字内**，`sublabel` 控制在 **10 字内**；`takeaway` 控制在 **24 字内**；`resultTerm.revealFrame <= duration - 105`。
* **禁忌**：严禁在卡片里塞入大段解释文本；严禁在 `takeaway` 与 `resultTerm` 之间出现逻辑矛盾。

#### 22. `ShuffleCardsShot`（格局重排洗牌卡）
* **源码 / 工作台 ID**：`assets/lib/archetypes/ShuffleCardsShot.tsx` ｜ `arch-shuffle-cards`
* **用于什么地方**：表现“旧时代护城河全部失效划掉，新格局赢家翻出接管舞台”的宏观转折。
* **怎么使用**：必填 `oldCards: string[]`、`winner: { badge, title, subtitle }`；可选 `revealWinnerFrame`。
* **使用规范**：`oldCards` 严格 **3–4 张**（每张 `<= 6 字`）；`winner.title` 控制在 **12 字内**，`subtitle` 控制在 **20 字内**。
* **禁忌**：严禁 `oldCards` 超过 4 张；严禁 `revealWinnerFrame` 晚于 `duration - 105`。

---

### D. 素材墙、开窗与视觉特效类（6 个）

#### 23. `ShowcaseWallShot`（开场网页展示墙）
* **源码 / 工作台 ID**：`assets/lib/archetypes/ShowcaseWallShot.tsx` ｜ `arch-showcase-wall`
* **用于什么地方**：多页面/多信源案例铺底 + 居中主标题卡压场。
* **怎么使用**：必填 `tiles: Array<{ label, tag?, imageSrc? }>`、`headline`；可选 `subheadline`。
* **使用规范**：最多 8 格（4×2）；`headline <= 12 字`。
* **禁忌**：严禁格子内塞长段正文；严禁替代 `S01` 实拍钩子。

#### 24. `SlideWallShot`（满屏滑动案例墙）
* **源码 / 工作台 ID**：`assets/lib/archetypes/SlideWallShot.tsx` ｜ `arch-slide-wall`
* **用于什么地方**：多案例横滑铺陈，并拉出一张焦点卡放大 + REC 取景框。
* **怎么使用**：必填 `wallItems: Array<{ title, metric }>`、`spotlight: { tag, title, metric, revealFrame? }`；可选 `recLabel`。
* **使用规范**：`wallItems` 4–6 项；`spotlight.title <= 16 字`。
* **禁忌**：严禁焦点卡过长挤压底栏安全区。

#### 25. `ChatWallShot`（舆论反馈聊天墙）
* **源码 / 工作台 ID**：`assets/lib/archetypes/ChatWallShot.tsx` ｜ `arch-chat-wall`
* **用于什么地方**：多列聊天/评论反馈上下滚动 + 胶带置顶一条核心证言。
* **怎么使用**：必填 `messages: Array<{ sender, text }>`、`featured: { tag, sender, text, revealFrame? }`。
* **使用规范**：`messages` 4–6 条；`featured.text <= 38 字`。
* **禁忌**：严禁编造未核实的真实人物聊天记录。

#### 26. `GlyphCutShot`（超大汉字字形开窗）
* **源码 / 工作台 ID**：`assets/lib/archetypes/GlyphCutShot.tsx` ｜ `arch-glyph-cut`
* **用于什么地方**：单字/双字巨型字形开窗破题，右侧配核心观点白卡。
* **怎么使用**：必填 `glyph`、`caption`；可选 `kicker`。
* **使用规范**：`glyph` 严格 **1–2 字**；`caption <= 22 字`。
* **禁忌**：严禁填入 3 字以上破坏开窗字形比例。

#### 27. `GlitchTitleShot`（青红像散故障标题）
* **源码 / 工作台 ID**：`assets/lib/archetypes/GlitchTitleShot.tsx` ｜ `arch-glitch-title`
* **用于什么地方**：危机拐点、反面警示、格局震荡的强视觉冲击标题。
* **怎么使用**：必填 `headline`、`subheadline`；可选 `signalKicker`。
* **使用规范**：`headline <= 8 字`；仅前 18 帧阻尼像散，之后完全静止定格。
* **禁忌**：严禁持续无限抖动；严禁用于平淡过渡段。

#### 28. `FilmLeakShot`（胶片漏光情绪卡）
* **源码 / 工作台 ID**：`assets/lib/archetypes/FilmLeakShot.tsx` ｜ `arch-film-leak`
* **用于什么地方**：历史回望、深度人物/行业沉淀情绪停顿段。
* **怎么使用**：必填 `reelLabel`、`headline`、`subheadline`。
* **使用规范**：`headline <= 14 字`，`subheadline` 使用英文斜体衬线。
* **禁忌**：严禁用于高密度数据拆解段。

---

### E. 证据增强、交互演示与时间标尺类（7 个）

#### 29. `EvidenceMetricShot`（数据证据双栏简报）
* **源码 / 工作台 ID**：`assets/lib/archetypes/EvidenceMetricShot.tsx` ｜ `arch-evidence-metric`
* **用于什么地方**：左截图框选 + 右平台徽标/大数字滚动/增量胶囊与来源脚注。
* **怎么使用**：必填 `platform`、`value`、`caption`、`sourceFootnote`；可选 `imageSrc`、`decimals`、`unit`、`deltaBadge`。
* **使用规范**：单数字配清晰来源脚注，与 `research-dossier.json` 零矛盾。
* **禁忌**：严禁替代 `EvidenceShot` 做全屏长论文多高亮框精确取证。

#### 30. `LoupeZoomShot`（放大镜双站巡检）
* **源码 / 工作台 ID**：`assets/lib/archetypes/LoupeZoomShot.tsx` ｜ `arch-loupe-zoom`
* **用于什么地方**：文档窗口上放大镜依次滑移巡检两处异常细节 + 右侧解读卡。
* **怎么使用**：必填 `windowTitle`、`stops`（严格 2 站元组：`title, detail, xPct, yPct`）；可选 `switchFrame`。
* **使用规范**：`xPct`/`yPct` 限制在 `18..82` 防贴边；`detail <= 26 字`。
* **禁忌**：严禁超过 2 站或让 `switchFrame` 过晚导致第 2 站读屏不足 `2.5s`。

#### 31. `PhoneCastShot`（手机弹出解读卡）
* **源码 / 工作台 ID**：`assets/lib/archetypes/PhoneCastShot.tsx` ｜ `arch-phone-cast`
* **用于什么地方**：社媒热帖、移动端界面截图配合右侧弹出的重点拆解卡。
* **怎么使用**：必填 `appName`、`screenLines`（3 条元组）、`popCard: { badge, title, detail, revealFrame? }`。
* **使用规范**：手机内 3 条每条 `<= 16 字`；右侧 `detail <= 28 字`。
* **禁忌**：严禁把密集横屏数据表硬塞进竖屏手机框。

#### 32. `GrowZoomShot`（总览一镜长出详情）
* **源码 / 工作台 ID**：`assets/lib/archetypes/GrowZoomShot.tsx` ｜ `arch-grow-zoom`
* **用于什么地方**：从 3 个并列阶段/项目总览中点亮中间项并展开下方详情白卡。
* **怎么使用**：必填 `summaryRows`（3 项元组）、`detailCard: { tag, heading, body, expandFrame? }`。
* **使用规范**：顶栏每项 `<= 10 字`；`body <= 34 字`。
* **禁忌**：严禁顶栏超过 3 项导致文字被省略号裁断。

#### 33. `PromptTypeShot`（指令流式打字卡）
* **源码 / 工作台 ID**：`assets/lib/archetypes/PromptTypeShot.tsx` ｜ `arch-prompt-type`
* **用于什么地方**：展示 AI 工作流指令、核查口径提问逐字输入并触发执行。
* **怎么使用**：必填 `fileName`、`promptText`；可选 `sendFrame`、`sendLabel`。
* **使用规范**：`promptText <= 44 字`；`sendFrame` 留足 `>= 3s` 读屏。
* **禁忌**：严禁贴入超长代码段导致容器溢出。

#### 34. `InspectorPanelShot`（参数面板实时联动）
* **源码 / 工作台 ID**：`assets/lib/archetypes/InspectorPanelShot.tsx` ｜ `arch-inspector-panel`
* **用于什么地方**：拆解 3 个关键变量（良率/成本/利用率等）拖动后如何撬动左侧核心指标。
* **怎么使用**：必填 `targetTitle`、`targetMetric`、`params`（3 滑杆元组：`label, fromPct, toPct, valueLabel`）。
* **使用规范**：`label <= 8 字`，`fromPct`/`toPct` 介于 `8..100`。
* **禁忌**：严禁用于没有因果变量关系的纯叙事段。

#### 35. `RulerChapterShot`（时间标尺章节导航）
* **源码 / 工作台 ID**：`assets/lib/archetypes/RulerChapterShot.tsx` ｜ `arch-ruler-chapter`
* **用于什么地方**：顶部「事件 · SHIJIAN TIMELINE」时间标尺定位当前章节进度 + 下方本章导语卡。
* **怎么使用**：必填 `chapters`（3–4 章）、`activeIndex`、`summary`。
* **使用规范**：章节数 **3–4 个**，每章 `<= 8 字`；`summary <= 36 字`。
* **禁忌**：严禁超过 5 章压扁标尺；严禁出现原作者标尺名。

---

### F. 对比演示、隐喻卡与品牌收尾类（6 个）

#### 36. `CardGlitchDemoShot`（卡片故障点名演示）
* **源码 / 工作台 ID**：`assets/lib/archetypes/CardGlitchDemoShot.tsx` ｜ `arch-card-glitch-demo`
* **用于什么地方**：依次红标点名“错误做法三宗罪”，随后一键恢复正确标准态。
* **怎么使用**：必填 `cardText`、`faultLabels`（3 项元组）；可选 `restoreFrame`。
* **使用规范**：`faultLabels` 每项 `<= 6 字`；`restoreFrame <= duration - 90`。
* **禁忌**：严禁用于严肃实证财报数据段。

#### 37. `TextSwapShot`（文案替换自适应）
* **源码 / 工作台 ID**：`assets/lib/archetypes/TextSwapShot.tsx` ｜ `arch-text-swap`
* **用于什么地方**：演示“简短公关口号 → 补全真实限制前提”的文字替换与容器扩宽。
* **怎么使用**：必填 `beforeText`、`afterText`；可选 `swapFrame`、`note`。
* **使用规范**：`beforeText <= 8 字`，`afterText <= 18 字`。
* **禁忌**：严禁 `afterText` 过长导致换行超过 2 行。

#### 38. `BoardingPassShot`（登机牌迁移卡）
* **源码 / 工作台 ID**：`assets/lib/archetypes/BoardingPassShot.tsx` ｜ `arch-boarding-pass`
* **用于什么地方**：表现“从旧战场 → 新市场 / 出海迁移 / 范式跃迁”的登机牌隐喻。
* **怎么使用**：必填 `fromLabel`、`toLabel`、`passTitle`、`passSubtitle`、`flightCode`、`gate`。
* **使用规范**：两端标签 `<= 8 字`，`passTitle <= 14 字`。
* **禁忌**：严禁往票面塞复杂图表。

#### 39. `LuggageTagShot`（挂绳吊牌三联卡）
* **源码 / 工作台 ID**：`assets/lib/archetypes/LuggageTagShot.tsx` ｜ `arch-luggage-tag`
* **用于什么地方**：三枚并列核心标签、三条核心底牌或三大风险提示垂挂入场。
* **怎么使用**：必填 `tags`（3 枚元组：`code, title, detail, revealFrame`）。
* **使用规范**：`title <= 8 字`，`detail <= 20 字`；18 帧内阻尼摆动归零定格。
* **禁忌**：严禁入场后持续无限晃动。

#### 40. `DynamicIslandShot`（灵动岛品牌名片条）
* **源码 / 工作台 ID**：`assets/lib/archetypes/DynamicIslandShot.tsx` ｜ `arch-dynamic-island`
* **用于什么地方**：频道导流、关注引导或片尾轻量名片弹出。
* **怎么使用**：必填 `islandTitle`、`islandSubtitle`；可选 `emblemChar`（默认 `"事"`）。
* **使用规范**：`islandTitle <= 12 字`，`islandSubtitle <= 18 字`。
* **禁忌**：严禁出现非「事件」频道的原作者名。

#### 41. `BrandSignOutroShot`（品牌拼装片尾签名）
* **源码 / 工作台 ID**：`assets/lib/archetypes/BrandSignOutroShot.tsx` ｜ `arch-brand-sign-outro`
* **用于什么地方**：全片收尾「事件」品牌四块拼装定格，衔接片尾 `2.0s` BGM 呼吸留白。
* **怎么使用**：必填 `tagline`；可选 `brandName`（默认 `"事件"`）、`meta`（默认 `"SHIJIAN · DEEP INVESTIGATION · 2026"`）。
* **使用规范**：`tagline <= 16 字`；留屏 `>= 2.5s`。
* **禁忌**：严禁出现原作者姓名水印。

---

## 四、2 个全局共享手绘原语（`assets/lib/archetypes/primitives.tsx`）

1. **`MarkerStroke`**：
   - **用途**：给关键词叠加手绘马克笔反黑高亮（`highlight`）、手绘椭圆圈（`circle`）、手绘下划线（`underline`）或红笔斜划删除线（`strike`）。
   - **规范**：`startFrame` 对齐口播说出该词的帧号，`durationFrames` 默认 `14`（10–18f 最佳）。
   - **禁忌**：严禁在同一短句内连续叠加 3 个以上 `MarkerStroke` 导致画面杂乱；`circle` 仅用于 **2–4 字**短词。
2. **`InkStamp`**：
   - **用途**：带墨迹缺口的双环圆章（如「已核实」「认知×2」「记住这句」），砸下后 6 帧阻尼归零微震。
   - **规范**：全 SVG 实现，默认 `size={188}`、`rotateDeg={-11}`，放在卡片右下角留白处。
   - **禁忌**：严禁盖在正文核心数字或关键词正上方造成遮挡；严禁自行放大 `scale > 1.15`。
