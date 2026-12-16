<!-- 自动生成，勿手改：node tools/docs/gen-catalog-docs.mjs -->
# 编辑部动效系统权威手册（共 76 项：68 母版/过场 + 4 转场 + 4 原语）

> **单一事实源（SSOT）**：本手册由 `assets/lib/catalog/catalog.ts` 自动生成，与 `assets/lib/archetypes/` 源码、`tools/qa/pre-deliver-qa.mjs` 门禁 ⑨、`tools/qa/lint-motion-system.mjs` 静态门禁及 `workbench/src/cards/archetypeCards.tsx` 工作台卡片严格一一对应。

---

## 一、全局铁律与机审契约

1. **证据视频优先与 8:2 母版配比硬门禁**：全片纯净证据视频（`evidence_video`）总时长 **`>= 55%`** 且必含真实查证视频（`real_footage`）；动效模板总时长（`bridge_data + mechanism_canvas`）严格 **`<= 25%`**，其中纯画布动效（`mechanism_canvas`）**`<= 10%`**，且**严禁连续 2 个动效模板挨着用**（中间必须由 `evidence_video` 或 `evidence_doc` 隔开，`bridge_data` 必须真实挂载 `looping_video` 背景视频衬底）。在动效镜头内部，**`>= 80%` 必须使用本手册登记的 68 个编辑部母版/过场**，非编辑部定制动效占比 **`<= 20%`**（`tools/qa/pre-deliver-qa.mjs` 门禁 ⑨ 阻断）。
2. **紧凑自适应比例与精炼字数红线**：动效模板严禁空洞撑满 1080p 安全区，卡片统一采用紧凑自适应包裹比例（`height: "auto"` + 受控 `maxWidth`）；**所有常规文案槽位上限统一收紧至 `<= 22` 字**，全库仅 `QuoteCiteShot.quote` 与 `VoiceprintShot.transcript`（`<= 56` 字）允许承载极其重要的单段核心原话或录音证言。
3. **唯一视觉系统与 5 套皮肤**：默认 **`light-ui`（编辑部浅色 UI）**——`#1D1D1F` 深灰底 + `事件 / SHIJIAN` 品牌字墙 + 纯白编辑部 UI 卡片 + `#FFCC00` 明黄高亮 + `Inter / JetBrains Mono / Instrument Serif`；支持 `cut-desk / renzhi / xuge / zhangfei` 一键切换，所有组件 100% 从 `themeTokens.ts` 取色（零硬编码色值，由 `lint-motion-system.mjs` L1 静态阻断）。
4. **双端 Props 契约防返工**：所有镜头母版经 `ArchetypeStage`、转场经 `TransitionStage` 自动执行 `validateArchetypeProps()`：
   - **工作台实时预览态**：任何超字数、数组越界、子串不匹配或留屏不足，画面顶部立刻弹出红色契约告警条；
   - **渲染期门禁**：经 `HyperFramesLayoutProbe` 上报 `HF_PROPS_CONTRACT` 阻断码，写入 `hf-layout-report.json`。
5. **全局通用禁忌**：
   - 严禁用于 `evidence_video`（纯实拍证据必须走 `PureEvidenceVideo.tsx`）；
   - 严禁连续 2 个动效模板（`bridge_data` / `mechanism_canvas`）挨着用，严禁连续超过 2 个无视频画布/原件子镜（第 3 个必须切回 `evidence_video` 换气）；
   - 严禁使用已永久禁用的滑杆拉帘（前后/正反对比一律用 `VersusSlamShot`）；
   - 严禁对 `preserve-3d` 容器直接挂 `filter` / 半透明 `opacity`，严禁入场后无限正弦抖动。

---

## 二、全目录快速选型速查表

| 分组 | 组件名 | 工作台 ID | 建议时长 | 适用场景 | 备选 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 数据与趋势 | `DropCurveShot`（衰减留存曲线） | `arch-drop-curve` | 6–14s | 观众留存率陡降、用户流失、毛利率/销量滑坡，并需框出“罪魁祸首时间段”的数据归因段。 | `DivergeCurveShot` / `AxisRescaleShot` |
| 数据与趋势 | `DivergeCurveShot`（窗口期分叉曲线） | `arch-diverge-curve` | 6–14s | 红利窗口期之后两类玩家/两条技术路线的命运分叉（绿线上扬 vs 红线滑坡）。 | `MatrixGridShot` / `DropCurveShot` |
| 数据与趋势 | `MatrixGridShot`（多列矩阵对照表） | `arch-matrix-grid` | 7–14s | 跨年代（如 2009 / 2018 / 2026）、多竞品、多方案的横向多维要素对照，并突出当前/最终一列。 | `FlipBoardShot` / `DivergeCurveShot` |
| 数据与趋势 | `FlipBoardShot`（机场翻牌观察屏） | `arch-flip-board` | 6–14s | 重点企业/机构观察清单、多主体关键指标速览、事件状态看板。 | `HotRankShot` / `MatrixGridShot` |
| 数据与趋势 | `TallyNumberShot`（里程表滚轮大字） | `arch-tally-number` | 5.5–11s | 需要单一震撼大数字锤击观众认知的时刻（营收规模、样本量、同比增幅、资金缺口）。 | `EvidenceMetricShot` / `MarkerStatementShot` |
| 数据与趋势 | `HotRankShot`（热榜议题聚焦） | `arch-hot-rank` | 6–13s | 从热搜榜、政策议题、行业榜单中点出其中最关键的一条并放大热度/数值聚焦。 | `EditorialListShot` / `FlipBoardShot` |
| 数据与趋势 | `AxisRescaleShot`（坐标轴爆表重标） | `arch-axis-rescale` | 6–13s | 指标数值突然冲破历史区间上限、被迫重绘坐标轴刻度以凸显极端量级差异的数据冲击段。 | `DropCurveShot` / `BarCompareShot` |
| 数据与趋势 | `LiveSignalShot`（实时示波刹停） | `arch-live-signal` | 6–12s | 价格、舆情热度、交易量或算力负载的高频波动并在异常尖峰处急停锁定分析。 | `DropCurveShot` / `AxisRescaleShot` |
| 数据与趋势 | `UnitDotsShot`（百点比例重组） | `arch-unit-dots` | 6–13s | 用「每 100 个人/样本里有 X 个」将抽象百分比转化为直观视觉面积占比的体感数据段。 | `TallyNumberShot` / `BarCompareShot` |
| 数据与趋势 | `GaugeReadoutShot`（仪表与滚带读数） | `arch-gauge-readout` | 5.5–11s | 展示单一指标在安全区/警戒区之间的具体落位（支持表盘扫针 dial 与精密刻度滚带 tape 双形态）。 | `TallyNumberShot` / `BarCompareShot` |
| 数据与趋势 | `BarCompareShot`（错峰柱状对比） | `arch-bar-compare` | 6–13s | 3–6 个主体/年份/方案的同量纲数值柱状对比，支持行业均值基准线与单项高亮突出。 | `HotRankShot` / `MatrixGridShot` |
| 数据与趋势 | `TimelineTravelShot`（时间线穿行急停） | `arch-timeline-travel` | 6–13s | 沿时间刻度快速掠过 3–5 个历史节点并在关键转折日期急停放大拆解。 | `RulerChapterShot` / `NotifyStackShot` |
| 剖析与结构 | `DepthLayersShot`（深度剖析层叠标尺） | `arch-depth-layers` | 6–14s | 剥洋葱式深度剖析（表象 → 机制 → 利益结构 → 终局边界），左侧标尺指针随口播逐层下移。 | `EditorialListShot` / `IsoLayersShot` |
| 剖析与结构 | `CognitionFlipShot`（认知翻转卡） | `arch-cognition-flip` | 6–12s | 强烈反转观众固有认知（「你以为……」→ 3D 翻面 →「其实……」+ 墨迹角章）。 | `MarkerStatementShot` / `ShuffleCardsShot` |
| 剖析与结构 | `IsoLayersShot`（等轴测图层爆炸） | `arch-iso-layers` | 6–13s | 仅限软件/协议/商业白盒多层架构（算力/协议/应用）与“不可逆封闭黑盒压平成品”的抽象对比。 | `DepthLayersShot` / `FlowNodesShot` / `CascadeTreeShot` |
| 剖析与结构 | `FlowNodesShot`（三节点虚线流程图） | `arch-flow-nodes` | 6–14s | 3 步因果传导链（政策吹风 → 渠道抢跑 → 终端反噬）、业务流转或机制闭环推演。 | `EditorialListShot` / `CascadeTreeShot` |
| 剖析与结构 | `RouteMapShot`（点阵地图航线） | `arch-route-map` | 6–14s | 供应链出海、跨境履约、全球市场辐射、地缘流向等带空间跨度的叙事。 | `FlowNodesShot` / `RelationHubShot` |
| 剖析与结构 | `ChipsBurstShot`（标签爆发网格） | `arch-chips-burst` | 6–12s | 从一堆繁杂变量/概念/噪声中筛选出 2–4 个真正决定胜负的核心关键词（其余压暗）。 | `EditorialListShot` / `MatrixGridShot` |
| 剖析与结构 | `InspectorPanelShot`（参数面板实时联动） | `arch-inspector-panel` | 6–13s | 拆解 3 个关键变量（良率/成本/利用率等）拖动后如何撬动左侧核心指标。 | `FlowNodesShot` / `MatrixGridShot` |
| 剖析与结构 | `GrowZoomShot`（总览一镜长出详情） | `arch-grow-zoom` | 6–13s | 从 3 个并列阶段/项目总览中点亮中间项并展开下方详情白卡。 | `EditorialListShot` / `DepthLayersShot` |
| 剖析与结构 | `CascadeTreeShot`（股权穿透层级树） | `arch-cascade-tree` | 6–14s | 股权穿透、母子公司控制链、组织架构或资金流向的自上而下逐层展开。 | `RelationHubShot` / `FlowNodesShot` |
| 剖析与结构 | `RelationHubShot`（利益关联辐射图） | `arch-relation-hub` | 6–14s | 展示核心主体与多方利益相关者的辐射关联（hub）或多路资金/信源汇流至单一中心（converge）。 | `CascadeTreeShot` / `RouteMapShot` |
| 证据与取证 | `FocusCalloutShot`（黄框标注说明卡） | `arch-focus-callout` | 6–14s | 编辑部浅色 macOS 窗口展示财报片段、网页截图或文档示意，用明黄框锁定局部并配右侧深色说明卡拆解。 | `LoupeZoomShot` / `EvidenceMetricShot` |
| 证据与取证 | `EvidenceMetricShot`（数据证据双栏简报） | `arch-evidence-metric` | 6–13s | 左截图框选 + 右平台徽标/大数字滚动/增量胶囊与来源脚注。 | `TallyNumberShot` / `FocusCalloutShot` |
| 证据与取证 | `LoupeZoomShot`（放大镜双站巡检） | `arch-loupe-zoom` | 7–14s | 文档窗口上放大镜依次滑移巡检两处异常细节 + 右侧解读卡。 | `FocusCalloutShot` / `ScanLockShot` |
| 证据与取证 | `ChecklistPaperShot`（胶带核查稿纸） | `arch-checklist-paper` | 6–14s | 事实核查、辟谣清单、投资/避坑自查清单，支持逐行手写打勾（yes）、红叉划掉（no）、马克笔聚焦（pending）并砸下墨迹印章。 | `EditorialListShot` |
| 证据与取证 | `PhoneCastShot`（手机弹出解读卡） | `arch-phone-cast` | 6–13s | 社媒热帖、移动端界面截图配合右侧弹出的重点拆解卡。 | `PostFeedShot` / `FocusCalloutShot` |
| 证据与取证 | `PromptTypeShot`（指令流式打字卡） | `arch-prompt-type` | 5.5–11s | 展示 AI 工作流指令、核查口径提问逐字输入并触发执行。 | `SearchFilterShot` / `TextSwapShot` |
| 证据与取证 | `ScanLockShot`（文档扫描锁定） | `arch-scan-lock` | 6–13s | 在多段公告/合同条款中用扫描线、四角括号或准星定位并锁定其中最可疑的一条。 | `FocusCalloutShot` / `LoupeZoomShot` |
| 证据与取证 | `ScrollLockShot`（长表滚动刹停） | `arch-scroll-lock` | 6–12s | 在长名单、更新日志或监管处罚记录中快速滚动并急停锁定关键一行。 | `HotRankShot` / `ScanLockShot` |
| 证据与取证 | `SearchFilterShot`（检索词收敛筛选） | `arch-search-filter` | 6–12s | 输入关键词从一批候选案例/文件中迅速筛选并锁定唯一命中目标。 | `ChipsBurstShot` / `PromptTypeShot` |
| 证据与取证 | `FreezeAnnotateShot`（静帧定格圈注） | `arch-freeze-annotate` | 6–13s | 对画面静帧或文档截图瞬间定格暂停，手绘圆圈锁定局部细节并弹出右侧解读卡。 | `FocusCalloutShot` / `LoupeZoomShot` |
| 证据与取证 | `DocPillsShot`（文档驻留发牌） | `arch-doc-pills` | 6–14s | 左侧固定原始文档摘要，右侧随口播节拍依次发出 3 条核心要点白卡。 | `EditorialListShot` / `FocusCalloutShot` |
| 证据与取证 | `DossierStackShot`（卷宗叠压计数） | `arch-dossier-stack` | 6–14s | 多篇论文、裁判文书或监管文件逐张飞入叠压并递增计数，强化“铁证如山”的体量感。 | `ChecklistPaperShot` / `DocPillsShot` |
| 证据与取证 | `VoiceprintShot`（录音证据声纹） | `arch-voiceprint` | 6–13s | 呈现电话会议录音、一线访谈原声或客服通话证据的声纹律动与逐字引述。 | `QuoteCiteShot` / `PostFeedShot` |
| 引述与舆论 | `QuoteCiteShot`（权威原话引语卡） | `arch-quote-cite` | 6–14s | 引述官方公报、CEO 财报电话会原话、权威论文核心判断，并用马克笔+红笔下划线点出关键短语。 | `PostFeedShot` / `ChatWallShot` |
| 引述与舆论 | `PostFeedShot`（推文评论双卡流） | `arch-post-feed` | 6–14s | 左右并排呈现两位一线从业者、分析师或正反双方舆论代表性发声，并用马克笔高亮关键句。 | `QuoteCiteShot` / `ChatWallShot` |
| 引述与舆论 | `NotifyStackShot`（突发通知横幅堆叠） | `arch-notify-stack` | 6–13s | 还原 24–48 小时内接连爆发的多条市场快讯、研报评级变动、监管函等密集事件流。 | `PostFeedShot` / `TimelineTravelShot` |
| 引述与舆论 | `ChatWallShot`（舆论反馈聊天墙） | `arch-chat-wall` | 6–13s | 多列聊天/评论反馈上下滚动 + 胶带置顶一条核心证言。 | `PostFeedShot` / `QuoteCiteShot` |
| 引述与舆论 | `TextSwapShot`（文案替换自适应） | `arch-text-swap` | 5.5–11s | 演示“简短公关口号 → 补全真实限制前提”的文字替换与容器扩宽（expand），或退格删改重打（retype）暴露口径改口痕迹。 | `CognitionFlipShot` / `CardGlitchDemoShot` |
| 引述与舆论 | `VersusSlamShot`（左右独立对峙卡） | `arch-versus-slam` | 6–13s | 正反双方观点对撞、前后方案/版本对比（永久替代已禁用的滑杆拉帘）。 | `MatrixGridShot` / `CognitionFlipShot` |
| 引述与舆论 | `CardGlitchDemoShot`（卡片故障点名演示） | `arch-card-glitch-demo` | 6–12s | 依次红标点名“错误做法三宗罪”，随后一键恢复正确标准态。 | `ChecklistPaperShot` / `TextSwapShot` |
| 运镜与空间 | `ShowcaseWallShot`（开场网页展示墙） | `arch-showcase-wall` | 5.5–11s | 多页面/多信源案例铺底 + 居中主标题卡压场。 | `SlideWallShot` / `SpatialTourShot` |
| 运镜与空间 | `SlideWallShot`（满屏滑动案例墙） | `arch-slide-wall` | 6–12s | 多案例横滑铺陈，并拉出一张焦点卡放大 + REC 取景框。 | `ShowcaseWallShot` / `TabletopDossierShot` |
| 运镜与空间 | `SpatialTourShot`（空间证据巡览） | `arch-spatial-tour` | 6–14s | 3–4 张关联证据卡在空间网格中依次被聚光与光标巡览点亮，末段拉回全景总览。 | `ShowcaseWallShot` / `TabletopDossierShot` |
| 运镜与空间 | `TabletopDossierShot`（档案桌俯仰揭示） | `arch-tabletop-dossier` | 6–12s | 整份核心档案板从俯卧视角平稳抬正（tilt）或俯视桌面三卡横掠扎落（drop）。 | `SpatialTourShot` / `PullBackRevealShot` |
| 运镜与空间 | `PullBackRevealShot`（拉远全局与孤立聚焦） | `arch-pull-back-reveal` | 6–13s | 从单一震撼指标向后拉远展开完整背景矩阵（reveal），或压暗全局孤立唯一异常项（isolate）。 | `TallyNumberShot` / `TabletopDossierShot` |
| 节奏与冲击 | `GlitchTitleShot`（青红像散故障标题） | `arch-glitch-title` | 4.5–9s | 危机拐点、反面警示、格局震荡的强视觉冲击标题。 | `HeroRevealShot` / `ImpactSlamShot` |
| 节奏与冲击 | `GlyphCutShot`（超大汉字字形开窗） | `arch-glyph-cut` | 5–10s | 单字/双字巨型字形开窗破题，右侧配核心观点白卡。 | `HeroRevealShot` / `MarkerStatementShot` |
| 节奏与冲击 | `FilmLeakShot`（胶片漏光情绪卡） | `arch-film-leak` | 5–10s | 历史回望、深度人物/行业沉淀情绪停顿段。 | `HeroRevealShot` / `QuoteCiteShot` |
| 节奏与冲击 | `ImpactSlamShot`（连续砸入计数） | `arch-impact-slam` | 5.5–12s | 多张监管罚单、连续亏损记录或负面事件接连砸入屏幕，同时右上角累计跳字加码。 | `NotifyStackShot` / `GlitchTitleShot` |
| 节奏与冲击 | `FlashCropsShot`（三级闪切递进推近） | `arch-flash-crops` | 5–10s | 对同一核心证据做三段硬切递进放大（全景 → 关键段 → 核心词），支持快门白闪（flash）或硬跳切（jump）。 | `GlitchTitleShot` / `GlyphCutShot` |
| 节奏与冲击 | `SplitPanelsShot`（多格并行分镜墙） | `arch-split-panels` | 5.5–12s | 同步展现三方博弈视角（diag3 斜标三列）或四地/四线同时发生的并行蒙太奇（quad4 四宫格）。 | `MatrixGridShot` / `VersusSlamShot` |
| 章节与收尾 | `HeroRevealShot`（光线揭示章节大字） | `arch-hero-reveal` | 5–10s | 大幕转场章节卡、开篇硬核核心提问、强转折破题页（自带 hideHeader 全画幅居中构图）。 | `MarkerStatementShot` / `TitleDemoteShot` |
| 章节与收尾 | `RulerChapterShot`（时间标尺章节导航） | `arch-ruler-chapter` | 5–10s | 顶部「事件 · SHIJIAN TIMELINE」时间标尺定位当前章节进度 + 下方本章导语卡。 | `HeroRevealShot` / `TimelineTravelShot` |
| 章节与收尾 | `TitleDemoteShot`（标题降格长出正文） | `arch-title-demote` | 6–13s | 章节大标题居中亮相一拍后平滑收缩为左上角节标签，紧接着在下方长出本章核心要点卡。 | `HeroRevealShot` / `EditorialListShot` |
| 章节与收尾 | `EditorialListShot`（编辑部步骤白卡列） | `arch-editorial-list` | 6–14s | 清晰有序的 3 步法、三要点拆解；当前讲到的白卡亮起明黄边框，已讲完的自动打绿勾。 | `DepthLayersShot` / `ChecklistPaperShot` |
| 章节与收尾 | `MarkerStatementShot`（手绘马克笔金句） | `arch-marker-statement` | 6–12s | 整集收尾定格金句、核心洞察点题（手绘黄圈 + 斜切马克笔反黑高亮 + 可选角章）。 | `LogoEquationShot` / `HeroRevealShot` |
| 章节与收尾 | `LogoEquationShot`（要素等式收尾） | `arch-logo-equation` | 6–12s | 用 [要素 A] + [要素 B] = [终局结果] 收敛整段论证或全片终局判断。 | `MarkerStatementShot` / `FlowNodesShot` |
| 章节与收尾 | `ShuffleCardsShot`（格局重排洗牌卡） | `arch-shuffle-cards` | 6–13s | 表现“旧时代护城河全部失效划掉，新格局赢家翻出接管舞台”的宏观转折。 | `CognitionFlipShot` / `VersusSlamShot` |
| 章节与收尾 | `BoardingPassShot`（登机牌迁移卡） | `arch-boarding-pass` | 5.5–11s | 表现“从旧战场 → 新市场 / 出海迁移 / 范式跃迁”的登机牌隐喻。 | `RouteMapShot` / `ShuffleCardsShot` |
| 章节与收尾 | `LuggageTagShot`（挂绳吊牌三联卡） | `arch-luggage-tag` | 6–12s | 三枚并列核心标签、三条核心底牌或三大风险提示垂挂入场。 | `EditorialListShot` / `ChipsBurstShot` |
| 章节与收尾 | `DynamicIslandShot`（灵动岛品牌名片条） | `arch-dynamic-island` | 4.5–9s | 频道导流、关注引导或片尾轻量名片弹出。 | `BrandSignOutroShot` |
| 章节与收尾 | `BrandSignOutroShot`（品牌拼装片尾签名） | `arch-brand-sign-outro` | 4.5–8s | 全片收尾「事件」品牌片尾 Logo 动画定格，衔接片尾 2.0s BGM 呼吸留白。 | `DynamicIslandShot` / `MarkerStatementShot` |
| 章节与收尾 | `PushStackBridgeShot`（底推换章过场） | `arch-push-stack-bridge` | 4.5–9s | 上一章结论卡被下一章全幅编辑部白卡从底边物理推入顶出，完成硬核转折换章。 | `HeroRevealShot` / `IrisMatchBridgeShot` |
| 章节与收尾 | `IrisMatchBridgeShot`（圆心光圈换章） | `arch-iris-match-bridge` | 4.5–9s | 由一个中心核心数字圆环平滑扩张成下一章的核心论点大卡，强化数据到结论的语义衔接。 | `PushStackBridgeShot` / `PortalBridgeShot` |
| 章节与收尾 | `LineCarryBridgeShot`（线条接力换章） | `arch-line-carry-bridge` | 4.5–9s | 顶部进度线条从旧话题延伸并顺势拐角围出下一章白卡边框，实现无硬切的平滑因果承接。 | `PushStackBridgeShot` / `RulerChapterShot` |
| 章节与收尾 | `PortalBridgeShot`（开窗穿越换章） | `arch-portal-bridge` | 4.5–9s | 通过深色卡片展开（card）或巨型章节字形穿越（glyph）揭出下一章核心论点。 | `GlyphCutShot` / `HeroRevealShot` |
| 转场 | `WhipCutTransition`（甩镜遮挡转场） | `arch-trans-whip-cut` | 0.5–1s | 跨骑在两个镜头硬切点上的编辑部高速横扫遮挡卡，在 cutFrame 峰值帧盖住下方换景。 | `LightBurnTransition` / `PanelWipeTransition` |
| 转场 | `LightBurnTransition`（漏光聚光烧切转场） | `arch-trans-light-burn` | 0.5–1s | 用暖色漏光（leak）或角落聚光（spotlight）在峰值帧吞掉接缝，适合情绪过渡或时间跨度切换。 | `WhipCutTransition` / `PanelWipeTransition` |
| 转场 | `GlitchTearTransition`（故障撕裂转场） | `arch-trans-glitch-tear` | 0.4–0.8s | 危机揭露、反转打脸或突发暴雷瞬间的条带故障撕裂硬切。 | `WhipCutTransition` |
| 转场 | `PanelWipeTransition`（双门百叶窗擦除转场） | `arch-trans-panel-wipe` | 0.6–1s | 大幕结构切换时的对开门合拢再打开（barn）或百叶窗切条（blinds）几何擦除。 | `WhipCutTransition` / `PushStackBridgeShot` |
| 原语 | `MarkerStroke`（手绘马克笔标注原语） | `arch-prim-marker-stroke` | 3–10s | 给关键词叠加手绘马克笔反黑高亮（highlight）、椭圆圈（circle）、下划线（underline）或红笔斜划删除线（strike）。 | `InkStamp` |
| 原语 | `InkStamp`（墨迹圆章原语） | `arch-prim-ink-stamp` | 3–10s | 带墨迹缺口的双环圆章（如「已核实」「认知×2」「记住这句」），砸下后 6 帧阻尼归零微震。 | `MarkerStroke` |
| 原语 | `SheenSweep`（卡面单次扫光原语） | `arch-prim-sheen-sweep` | 2–6s | 数字落定或核心结论卡揭晓瞬间，在卡片表面掠过一道 38° 单次高光扫带提升质感。 | `MarkerStroke` |
| 原语 | `TextReveal`（逐词模糊揭示原语） | `arch-prim-text-reveal` | 2–8s | 标题或金句按词/短块错峰上浮、淡入并从柔焦收敛至完全锐利，落定后零模糊残留。 | `MarkerStroke` |

---

## 三、分组逐件规范详解

### 编辑部 · 数据与趋势（12 项）

#### 1. `DropCurveShot`（衰减留存曲线 · Drop Curve）
- **工作台 ID / 分类口径**：`arch-drop-curve` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–14s` ｜ 推荐抽帧 `f90`
- **适用范围**：观众留存率陡降、用户流失、毛利率/销量滑坡，并需框出“罪魁祸首时间段”的数据归因段。
- **使用方法**：必填 points（x, y(0..100), label, hot?, revealFrame）；可选 span（默认 20）、xUnit、yUnit、avgLine、blameZone、chartTitle、note。
- **使用规范**：points 严格控制在 2–3 个，label <= 12 字；points 的 x 间隔至少占 span 的 15% 防止胶囊重叠；有真实口径差异时务必在 note 写明。
- **禁忌**：严禁塞入 5 个以上密集数据点；严禁让 blameZone.x1 与首点完全重合导致标签遮挡；严禁把示意曲线当精确逐秒实测表而不标 note。
- **机审 Props 规则**：`points` 数量 2–4；`points[].label` ≤ 14 字；`points[].y` ∈ [0, 100]
- **备选组件**：`DivergeCurveShot`、`AxisRescaleShot`

#### 2. `DivergeCurveShot`（窗口期分叉曲线 · Diverge Curve）
- **工作台 ID / 分类口径**：`arch-diverge-curve` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–14s` ｜ 推荐抽帧 `f96`
- **适用范围**：红利窗口期之后两类玩家/两条技术路线的命运分叉（绿线上扬 vs 红线滑坡）。
- **使用方法**：必填 windowLabel、upperBranch（label, sublabel, revealFrame）、lowerBranch；可选 yAxisLabel、xAxisLabel、drawStartFrame。
- **使用规范**：label 控制在 6 字内，sublabel 控制在 10 字内；上下分支 revealFrame 错峰 10–18f 对应口播转折；yAxisLabel 必须采用正向增益/稳态指标名（如健康稳态/收益/渗透率），使绿线上扬对应更佳状态。
- **禁忌**：严禁用于 3 条及以上多曲线对比（多维对比改用 MatrixGridShot）；严禁把 sublabel 写成长句超出分支框；严禁将 yAxisLabel 设为负向指标（如风险/亏损/死亡率）导致绿升红降语义倒挂。
- **机审 Props 规则**：`windowLabel` ≤ 10 字；`upperBranch.label` ≤ 8 字；`upperBranch.sublabel` ≤ 12 字；`lowerBranch.label` ≤ 8 字；`lowerBranch.sublabel` ≤ 12 字
- **备选组件**：`MatrixGridShot`、`DropCurveShot`

#### 3. `MatrixGridShot`（多列矩阵对照表 · Matrix Grid）
- **工作台 ID / 分类口径**：`arch-matrix-grid` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `7–14s` ｜ 推荐抽帧 `f96`
- **适用范围**：跨年代（如 2009 / 2018 / 2026）、多竞品、多方案的横向多维要素对照，并突出当前/最终一列。
- **使用方法**：必填 columns（heading, subheading?, highlighted?）、rows（label, cells[], revealFrame）。
- **使用规范**：列数严格 2–4 列（最佳 3 列），行数 3–4 行；单元格文案控制在 8 字内，仅高亮 1 列。
- **禁忌**：严禁做成 5 列以上密集 Excel 表格；严禁多列同时高亮导致视觉失焦；严禁单格塞入整句长段文字触发截断。
- **机审 Props 规则**：`columns` 数量 2–4；`rows` 数量 2–5；`rows[].label` ≤ 10 字；`rows[].cells[]` ≤ 12 字
- **备选组件**：`FlipBoardShot`、`DivergeCurveShot`

#### 4. `FlipBoardShot`（机场翻牌观察屏 · Flip Board）
- **工作台 ID / 分类口径**：`arch-flip-board` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–14s` ｜ 推荐抽帧 `f96`
- **适用范围**：重点企业/机构观察清单、多主体关键指标速览、事件状态看板。
- **使用方法**：必填 boardTitle、rows（entity, category, signal, status, statusTone?, revealFrame）；可选 columnLabels（4 元组）。
- **使用规范**：行数严格 3–4 行，revealFrame 逐行错峰 12–16f；entity <= 12 字符、signal <= 10 字符、status <= 4 字。
- **禁忌**：严禁填超长公司全称触发省略号截断；严禁把大段解释硬塞进翻牌格（长解释用 EditorialListShot）。
- **机审 Props 规则**：`rows` 数量 2–5；`rows[].entity` ≤ 16 字；`rows[].signal` ≤ 14 字；`rows[].status` ≤ 6 字
- **备选组件**：`HotRankShot`、`MatrixGridShot`

#### 5. `TallyNumberShot`（里程表滚轮大字 · Tally Number）
- **工作台 ID / 分类口径**：`arch-tally-number` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `5.5–11s` ｜ 推荐抽帧 `f90`
- **适用范围**：需要单一震撼大数字锤击观众认知的时刻（营收规模、样本量、同比增幅、资金缺口）。
- **使用方法**：必填 value、caption；可选 decimals、suffix、unit、kickerEn、deltaBadge、settleFrame。
- **使用规范**：settleFrame 设为子镜前 35%–45% 处，保证落定后留 >= 3.5s 读屏；caption 控制在 18 字内。
- **禁忌**：严禁同屏堆叠多个大数字（多数字对比用 MatrixGridShot / HotRankShot）；严禁把 settleFrame 设到接近 duration 导致没滚完就切镜。
- **机审 Props 规则**：`caption` ≤ 22 字；`settleFrame` ≤ duration - 60f
- **备选组件**：`EvidenceMetricShot`、`MarkerStatementShot`

#### 6. `HotRankShot`（热榜议题聚焦 · Hot Rank）
- **工作台 ID / 分类口径**：`arch-hot-rank` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–13s` ｜ 推荐抽帧 `f96`
- **适用范围**：从热搜榜、政策议题、行业榜单中点出其中最关键的一条并放大热度/数值聚焦。
- **使用方法**：必填 unit、rows（rank, title, value）、focusIndex（0-based）；可选 focusFrame、footnote。
- **使用规范**：条目数严格 4–5 条，单条 title <= 18 字；focusFrame 对齐口播点出该焦点的时刻。
- **禁忌**：严禁 focusIndex 越界；严禁不设 unit 或混用不同量纲的数值；严禁超过 5 条导致行高压缩。
- **机审 Props 规则**：`rows` 数量 3–5；`rows[].title` ≤ 20 字；`focusIndex` 须在 `rows` 索引范围内
- **备选组件**：`EditorialListShot`、`FlipBoardShot`

#### 7. `AxisRescaleShot`（坐标轴爆表重标 · Axis Rescale）
- **工作台 ID / 分类口径**：`arch-axis-rescale` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–13s` ｜ 推荐抽帧 `f96`
- **合并吸收来源**：`AxisRescaleShockV2`
- **适用范围**：指标数值突然冲破历史区间上限、被迫重绘坐标轴刻度以凸显极端量级差异的数据冲击段。
- **使用方法**：必填 series（2–6 点：label, value）、breakValue、breakLabel、oldMax、newMax、unit；可选 shockFrame、note。
- **使用规范**：series 严格 2–6 点，label <= 8 字，breakLabel <= 14 字；breakValue 须大于 oldMax 且不超过 newMax。
- **禁忌**：严禁将常规平稳波动硬套爆表重标；严禁 shockFrame 晚于 duration - 54 导致新刻度读屏不足；严禁为凑足 series >= 2 点而捏造未经证据锁定的占位数值（不足 2 个基线真值时改用 BarCompareShot）。
- **机审 Props 规则**：`series` 数量 2–6；`series[].label` ≤ 10 字；`breakLabel` ≤ 16 字；`shockFrame` ≤ duration - 54f
- **备选组件**：`DropCurveShot`、`BarCompareShot`

#### 8. `LiveSignalShot`（实时示波刹停 · Live Signal）
- **工作台 ID / 分类口径**：`arch-live-signal` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–12s` ｜ 推荐抽帧 `f96`
- **合并吸收来源**：`OscilloscopeStreamV2`
- **适用范围**：价格、舆情热度、交易量或算力负载的高频波动并在异常尖峰处急停锁定分析。
- **使用方法**：必填 samples（8–24 个数值）、peakIndex、peakLabel、peakValueLabel；可选 unit、freezeFrame、baselineLabel。
- **使用规范**：samples 8–24 个点，peakIndex 指向真实尖峰位置；peakLabel <= 14 字，freezeFrame 后保持完全静止读屏。
- **禁忌**：严禁 peakIndex 越界；严禁在 freezeFrame 后继续抖动或漂移。
- **机审 Props 规则**：`samples` 数量 8–24；`peakIndex` 须在 `samples` 索引范围内；`peakLabel` ≤ 16 字
- **备选组件**：`DropCurveShot`、`AxisRescaleShot`

#### 9. `UnitDotsShot`（百点比例重组 · Unit Dots）
- **工作台 ID / 分类口径**：`arch-unit-dots` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–13s` ｜ 推荐抽帧 `f96`
- **合并吸收来源**：`UnitDotSwarmRegroupV2`
- **适用范围**：用「每 100 个人/样本里有 X 个」将抽象百分比转化为直观视觉面积占比的体感数据段。
- **使用方法**：必填 highlightCount（1..100）、highlightLabel、restLabel、bigNumber、caption；可选 totalDots（默认 100）、regroupFrame、tone。
- **使用规范**：highlightCount 介于 1..100，caption <= 22 字；bigNumber 控制在 8 字符内（如 "17%" 或 "17/100"）。
- **禁忌**：严禁用于非比例类的绝对金额数字（绝对数字用 TallyNumberShot）。
- **机审 Props 规则**：`highlightCount` ∈ [1, 100]；`bigNumber` ≤ 10 字；`caption` ≤ 22 字
- **备选组件**：`TallyNumberShot`、`BarCompareShot`

#### 10. `GaugeReadoutShot`（仪表与滚带读数 · Gauge Readout）
- **工作台 ID / 分类口径**：`arch-gauge-readout` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `5.5–11s` ｜ 推荐抽帧 `f96`
- **合并吸收来源**：`NeedleSweepSelftest`、`TapeScrollFixedPointer`
- **适用范围**：展示单一指标在安全区/警戒区之间的具体落位（支持表盘扫针 dial 与精密刻度滚带 tape 双形态）。
- **使用方法**：必填 value、min、max、unit、label；可选 variant（"dial"|"tape"）、threshold、statusText、tone、settleFrame。
- **使用规范**：value 须在 [min, max] 区间内，label <= 14 字；落定后保留 >= 3s 静止读屏。
- **禁忌**：严禁传入 min >= max 的非法量程；严禁同屏对比多个无量程关系指标（多指标对比用 BarCompareShot）。
- **机审 Props 规则**：`label` ≤ 16 字；`statusText` ≤ 14 字
- **备选组件**：`TallyNumberShot`、`BarCompareShot`

#### 11. `BarCompareShot`（错峰柱状对比 · Bar Compare）
- **工作台 ID / 分类口径**：`arch-bar-compare` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–13s` ｜ 推荐抽帧 `f96`
- **合并吸收来源**：`ValueStaggerGradient`
- **适用范围**：3–6 个主体/年份/方案的同量纲数值柱状对比，支持行业均值基准线与单项高亮突出。
- **使用方法**：必填 bars（3–6 项：label, value, valueLabel?, highlight?, tone?）、unit；可选 baseline（value, label）、note、startFrame。
- **使用规范**：bars 严格 3–6 项，单柱 label <= 8 字；所有柱体必须使用同一量纲 unit。
- **禁忌**：严禁超过 6 根柱子导致横轴挤字；严禁混用不同量纲数值。
- **机审 Props 规则**：`bars` 数量 3–6；`bars[].label` ≤ 10 字
- **备选组件**：`HotRankShot`、`MatrixGridShot`

#### 12. `TimelineTravelShot`（时间线穿行急停 · Timeline Travel）
- **工作台 ID / 分类口径**：`arch-timeline-travel` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–13s` ｜ 推荐抽帧 `f96`
- **合并吸收来源**：`TimelineTravel`
- **适用范围**：沿时间刻度快速掠过 3–5 个历史节点并在关键转折日期急停放大拆解。
- **使用方法**：必填 stops（3–5 项：date, title, detail?, highlight?）、focusIndex；可选 unitLabel、arriveFrame。
- **使用规范**：stops 严格 3–5 项，title <= 12 字，detail <= 20 字；focusIndex 指向本次口播重点落脚的历史节点。
- **禁忌**：严禁 focusIndex 越界；严禁超过 5 个节点导致刻度重叠。
- **机审 Props 规则**：`stops` 数量 3–5；`focusIndex` 须在 `stops` 索引范围内；`stops[].title` ≤ 14 字；`stops[].detail` ≤ 22 字
- **备选组件**：`RulerChapterShot`、`NotifyStackShot`

### 编辑部 · 剖析与结构（10 项）

#### 13. `DepthLayersShot`（深度剖析层叠标尺 · Depth Layers）
- **工作台 ID / 分类口径**：`arch-depth-layers` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–14s` ｜ 推荐抽帧 `f96`
- **适用范围**：剥洋葱式深度剖析（表象 → 机制 → 利益结构 → 终局边界），左侧标尺指针随口播逐层下移。
- **使用方法**：必填 layers（indexLabel, text, revealFrame）。
- **使用规范**：层数严格 3–4 层，每层 text <= 20 字（单行呈现）；revealFrame 严格递增对齐口播递进。
- **禁忌**：严禁塞入 5 层以上导致高度压扁；严禁相邻两层 revealFrame 间隔 < 12f。
- **机审 Props 规则**：`layers` 数量 2–4；`layers[].text` ≤ 22 字
- **备选组件**：`EditorialListShot`、`IsoLayersShot`

#### 14. `CognitionFlipShot`（认知翻转卡 · Cognition Flip）
- **工作台 ID / 分类口径**：`arch-cognition-flip` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–12s` ｜ 推荐抽帧 `f108`
- **适用范围**：强烈反转观众固有认知（「你以为……」→ 3D 翻面 →「其实……」+ 墨迹角章）。
- **使用方法**：必填 front（kicker, statement）、back（kicker, statement, highlightWord?）；可选 flipStartFrame、flipDurationFrames、stamp。
- **使用规范**：statement 控制在 18 字内，highlightWord 须为 back.statement 精确子串；抽帧采样避开 flipStartFrame + flipDurationFrames / 2（90° 侧立死点）。
- **禁忌**：严禁在 preserve-3d 容器上叠加 filter 或半透明 opacity；严禁翻面后留屏不足 3.5s。
- **机审 Props 规则**：`front.statement` ≤ 22 字；`back.statement` ≤ 22 字；`back.highlightWord` 须为 `back.statement` 精确子串
- **备选组件**：`MarkerStatementShot`、`ShuffleCardsShot`

#### 15. `IsoLayersShot`（等轴测图层爆炸 · Iso Layers）
- **工作台 ID / 分类口径**：`arch-iso-layers` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–13s` ｜ 推荐抽帧 `f96`
- **适用范围**：仅限软件/协议/商业白盒多层架构（算力/协议/应用）与“不可逆封闭黑盒压平成品”的抽象对比。
- **使用方法**：必填 leftTitle、layers（严格 3 层元组：name, tag, detail?）、rightTitle、flatLabel；可选 explodeFrame。
- **使用规范**：layer.name <= 6 字，tag <= 10 字符英文大写短标，建议填写 detail（<= 18 字中文机理说明）；flatLabel <= 10 字。
- **禁忌**：严禁传入非 3 层结构；严禁在右栏塞入长段文字；严禁用于物理建筑、机械受力、生物解剖或崩溃因果链（实体结构与因果拆解请用 FlowNodesShot / SplitPanelsShot 或 ShotFrame 定制剖面）。
- **机审 Props 规则**：`layers` 数量 3–3；`layers[].name` ≤ 8 字；`layers[].detail` ≤ 20 字；`flatLabel` ≤ 12 字
- **备选组件**：`DepthLayersShot`、`FlowNodesShot`、`CascadeTreeShot`

#### 16. `FlowNodesShot`（三节点虚线流程图 · Flow Nodes）
- **工作台 ID / 分类口径**：`arch-flow-nodes` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–14s` ｜ 推荐抽帧 `f96`
- **适用范围**：3 步因果传导链（政策吹风 → 渠道抢跑 → 终端反噬）、业务流转或机制闭环推演。
- **使用方法**：必填 nodes（严格 3 元组：badge, title, subtitle, revealFrame）、linkLabels（2 元组）；可选 takeawayPill。
- **使用规范**：node.title <= 6 字，subtitle <= 18 字；linkLabels 每项 4–6 字，takeawayPill <= 20 字。
- **禁忌**：严禁用于 4 步以上长流程（多步用 EditorialListShot）；严禁把 linkLabels 写成长句撑爆箭头槽位。
- **机审 Props 规则**：`nodes` 数量 3–3；`nodes[].title` ≤ 8 字；`nodes[].subtitle` ≤ 22 字；`takeawayPill` ≤ 22 字
- **备选组件**：`EditorialListShot`、`CascadeTreeShot`

#### 17. `RouteMapShot`（点阵地图航线 · Route Map）
- **工作台 ID / 分类口径**：`arch-route-map` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–14s` ｜ 推荐抽帧 `f96`
- **适用范围**：供应链出海、跨境履约、全球市场辐射、地缘流向等带空间跨度的叙事。
- **使用方法**：必填 origin（x, y, city）、destinations（x, y, city, tag, revealFrame）。
- **使用规范**：坐标归一化严格在 x: 0.14..0.86、y: 0.24..0.78；destinations 控制在 1–3 个，tag <= 8 字。
- **禁忌**：严禁作为精确地理测绘地图使用；严禁两个终点坐标过近导致胶囊重叠。
- **机审 Props 规则**：`origin.x` ∈ [0.12, 0.88]；`origin.y` ∈ [0.2, 0.8]；`destinations` 数量 1–4；`destinations[].x` ∈ [0.12, 0.88]；`destinations[].y` ∈ [0.2, 0.8]；`destinations[].tag` ≤ 10 字
- **备选组件**：`FlowNodesShot`、`RelationHubShot`

#### 18. `ChipsBurstShot`（标签爆发网格 · Chips Burst）
- **工作台 ID / 分类口径**：`arch-chips-burst` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–12s` ｜ 推荐抽帧 `f96`
- **适用范围**：从一堆繁杂变量/概念/噪声中筛选出 2–4 个真正决定胜负的核心关键词（其余压暗）。
- **使用方法**：必填 items、highlighted；可选 columns（2–5，默认 4）、highlightFrame。
- **使用规范**：标签总数 8–12 个（最多 15 个），单个 <= 5 字；highlighted 必须精确匹配 items，建议 2–4 个。
- **禁忌**：严禁超过 16 个标签导致纵向溢出；严禁全部高亮失去筛选对比意义。
- **机审 Props 规则**：`items` 数量 4–15；`items[]` ≤ 8 字；`highlighted` 各项须存在于 `items`
- **备选组件**：`EditorialListShot`、`MatrixGridShot`

#### 19. `InspectorPanelShot`（参数面板实时联动 · Inspector Panel）
- **工作台 ID / 分类口径**：`arch-inspector-panel` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–13s` ｜ 推荐抽帧 `f96`
- **适用范围**：拆解 3 个关键变量（良率/成本/利用率等）拖动后如何撬动左侧核心指标。
- **使用方法**：必填 targetTitle、targetMetric、params（3 滑杆元组：label, fromPct, toPct, valueLabel）。
- **使用规范**：label <= 8 字，fromPct/toPct 介于 8..100。
- **禁忌**：严禁用于没有因果变量关系的纯叙事段。
- **机审 Props 规则**：`params` 数量 3–3；`params[].label` ≤ 10 字；`params[].fromPct` ∈ [5, 100]；`params[].toPct` ∈ [5, 100]
- **备选组件**：`FlowNodesShot`、`MatrixGridShot`

#### 20. `GrowZoomShot`（总览一镜长出详情 · Grow Zoom）
- **工作台 ID / 分类口径**：`arch-grow-zoom` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–13s` ｜ 推荐抽帧 `f96`
- **适用范围**：从 3 个并列阶段/项目总览中点亮中间项并展开下方详情白卡。
- **使用方法**：必填 summaryRows（3 项元组）、detailCard（tag, heading, body, expandFrame?）。
- **使用规范**：顶栏每项 <= 10 字，body <= 22 字（禁塞大段解释）。
- **禁忌**：严禁顶栏超过 3 项导致文字被省略号裁断。
- **机审 Props 规则**：`summaryRows` 数量 3–3；`summaryRows[]` ≤ 12 字；`detailCard.body` ≤ 22 字
- **备选组件**：`EditorialListShot`、`DepthLayersShot`

#### 21. `CascadeTreeShot`（股权穿透层级树 · Cascade Tree）
- **工作台 ID / 分类口径**：`arch-cascade-tree` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–14s` ｜ 推荐抽帧 `f96`
- **合并吸收来源**：`DiagramCascadeBuild`
- **适用范围**：股权穿透、母子公司控制链、组织架构或资金流向的自上而下逐层展开。
- **使用方法**：必填 root（title, tag?）、branches（2–3 支：title, ratio?, leaves(1–2项), revealFrame?）；可选 takeaway。
- **使用规范**：branches 严格 2–3 支，每支 leaves 1–2 项，节点标题 <= 10 字；折角连线自动先于子节点描出。
- **禁忌**：严禁超过 3 支主干或单支超 2 叶导致横向挤字。
- **机审 Props 规则**：`branches` 数量 2–3；`root.title` ≤ 14 字；`branches[].title` ≤ 12 字；`takeaway` ≤ 22 字
- **备选组件**：`RelationHubShot`、`FlowNodesShot`

#### 22. `RelationHubShot`（利益关联辐射图 · Relation Hub）
- **工作台 ID / 分类口径**：`arch-relation-hub` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–14s` ｜ 推荐抽帧 `f96`
- **合并吸收来源**：`IntegrationHubMap`、`OrbFlylineRelay`、`FlylineArc`、`BezierSourceConvergeMerge`
- **适用范围**：展示核心主体与多方利益相关者的辐射关联（hub）或多路资金/信源汇流至单一中心（converge）。
- **使用方法**：必填 center（title, subtitle?）、satellites（3–5 项：label, tag?, tone?）；可选 variant（"hub"|"converge"）、connectFrame、takeaway。
- **使用规范**：satellites 严格 3–5 项，单节点 label <= 10 字；贝塞尔飞线落定后自动静止，不做持续闪烁。
- **禁忌**：严禁超过 5 个卫星节点导致连线交叉杂乱。
- **机审 Props 规则**：`satellites` 数量 3–5；`center.title` ≤ 14 字；`satellites[].label` ≤ 12 字；`takeaway` ≤ 22 字
- **备选组件**：`CascadeTreeShot`、`RouteMapShot`

### 编辑部 · 证据与取证（13 项）

#### 23. `FocusCalloutShot`（黄框标注说明卡 · Focus Callout）
- **工作台 ID / 分类口径**：`arch-focus-callout` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–14s` ｜ 推荐抽帧 `f96`
- **适用范围**：编辑部浅色 macOS 窗口展示财报片段、网页截图或文档示意，用明黄框锁定局部并配右侧深色说明卡拆解。
- **使用方法**：必填 windowTitle、callout（iconText?, title, detail, revealFrame?）；可选 imageSrc（传入即自动加载真实原件截图，未传则自动提取业务字段与 docLines 生成真实可读的档案原文页）、docLines、focusBox（xPct, yPct, wPct, hPct, revealFrame?）。
- **使用规范**：callout.title <= 10 字，detail <= 22 字；有原件截图时优先传 imageSrc（须登记在 asset-coverage.json 且位于工程 public/）；未传 imageSrc 时自动渲染真实数据原文凭证面。
- **禁忌**：严禁替代 EvidenceShot 做全屏长论文精确取证；严禁 focusBox 百分比超出 0..100。
- **机审 Props 规则**：`callout.title` ≤ 14 字；`callout.detail` ≤ 22 字；`focusBox.xPct` ∈ [0, 100]；`focusBox.yPct` ∈ [0, 100]；`focusBox.wPct` ∈ [1, 100]；`focusBox.hPct` ∈ [1, 100]
- **备选组件**：`LoupeZoomShot`、`EvidenceMetricShot`

#### 24. `EvidenceMetricShot`（数据证据双栏简报 · Evidence Metric）
- **工作台 ID / 分类口径**：`arch-evidence-metric` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–13s` ｜ 推荐抽帧 `f96`
- **适用范围**：左截图框选 + 右平台徽标/大数字滚动/增量胶囊与来源脚注。
- **使用方法**：必填 platform、value、caption、sourceFootnote；可选 imageSrc（传入即自动加载真实截图原件，未传则自动用 docRows 或当前指标生成真实核验账本页）、docRows、decimals、unit、deltaBadge。
- **使用规范**：单数字配清晰来源脚注，与 research-dossier.json 零矛盾；有截图原件时优先传 imageSrc，无截图时自动渲染真实指标凭证表。
- **禁忌**：严禁替代 EvidenceShot 做全屏长论文多高亮框精确取证。
- **机审 Props 规则**：`caption` ≤ 22 字；`sourceFootnote` ≤ 22 字
- **备选组件**：`TallyNumberShot`、`FocusCalloutShot`

#### 25. `LoupeZoomShot`（放大镜双站巡检 · Loupe Zoom）
- **工作台 ID / 分类口径**：`arch-loupe-zoom` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `7–14s` ｜ 推荐抽帧 `f96`
- **适用范围**：文档窗口上放大镜依次滑移巡检两处异常细节 + 右侧解读卡。
- **使用方法**：必填 windowTitle、stops（严格 2 站元组：title, detail, xPct, yPct）；可选 imageSrc（传入即自动加载真图并在放大镜内执行 1.85× 光学局部放大，未传则自动调用 stops 与 docLines 生成双条款原件页并同步光学放大）、docLines、switchFrame。
- **使用规范**：xPct/yPct 限制在 18..82 防贴边，detail <= 22 字；若传 imageSrc 须登记在 asset-coverage.json 且位于工程 public/。
- **禁忌**：严禁超过 2 站或让 switchFrame 过晚导致第 2 站读屏不足 2.5s。
- **机审 Props 规则**：`stops` 数量 2–2；`stops[].xPct` ∈ [15, 85]；`stops[].yPct` ∈ [15, 85]；`stops[].detail` ≤ 22 字
- **备选组件**：`FocusCalloutShot`、`ScanLockShot`

#### 26. `ChecklistPaperShot`（胶带核查稿纸 · Checklist Paper）
- **工作台 ID / 分类口径**：`arch-checklist-paper` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–14s` ｜ 推荐抽帧 `f96`
- **适用范围**：事实核查、辟谣清单、投资/避坑自查清单，支持逐行手写打勾（yes）、红叉划掉（no）、马克笔聚焦（pending）并砸下墨迹印章。
- **使用方法**：必填 sheetTitle、items（text, state, markFrame, meta?）；可选 sheetTag、stamp。
- **使用规范**：条目数严格 3–4 条，单条 text <= 18 字；stamp.revealFrame 安排在末条 markFrame + 10 之后，且 <= duration - 90 以保证 >= 3s 读屏并在 0.7*dur 静帧落定。
- **禁忌**：严禁超过 5 条触发垂直溢出；严禁对整张纸卡外加大幅 CSS 旋转导致边角溢出 ShotFrame。
- **机审 Props 规则**：`items` 数量 2–5；`items[].text` ≤ 22 字；`stamp.revealFrame` ≤ duration - 90f
- **备选组件**：`EditorialListShot`

#### 27. `PhoneCastShot`（手机弹出解读卡 · Phone Cast）
- **工作台 ID / 分类口径**：`arch-phone-cast` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–13s` ｜ 推荐抽帧 `f96`
- **适用范围**：社媒热帖、移动端界面截图配合右侧弹出的重点拆解卡。
- **使用方法**：必填 appName、screenLines（3 条元组）、popCard（badge, title, detail, revealFrame?）。
- **使用规范**：手机内 3 条每条 <= 16 字，右侧 detail <= 22 字。
- **禁忌**：严禁把密集横屏数据表硬塞进竖屏手机框。
- **机审 Props 规则**：`screenLines` 数量 3–3；`screenLines[]` ≤ 20 字；`popCard.detail` ≤ 22 字
- **备选组件**：`PostFeedShot`、`FocusCalloutShot`

#### 28. `PromptTypeShot`（指令流式打字卡 · Prompt Type）
- **工作台 ID / 分类口径**：`arch-prompt-type` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `5.5–11s` ｜ 推荐抽帧 `f90`
- **适用范围**：展示 AI 工作流指令、核查口径提问逐字输入并触发执行。
- **使用方法**：必填 fileName、promptText；可选 sendFrame、sendLabel。
- **使用规范**：promptText <= 22 字短指令，sendFrame 留足 >= 3s 读屏。
- **禁忌**：严禁贴入超长段落或代码段。
- **机审 Props 规则**：`promptText` ≤ 22 字
- **备选组件**：`SearchFilterShot`、`TextSwapShot`

#### 29. `ScanLockShot`（文档扫描锁定 · Scan Lock）
- **工作台 ID / 分类口径**：`arch-scan-lock` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–13s` ｜ 推荐抽帧 `f96`
- **合并吸收来源**：`ReticleLockOn`、`ScanBracketSweep`、`ScanlineAnnotateFocus`
- **适用范围**：在多段公告/合同条款中用扫描线、四角括号或准星定位并锁定其中最可疑的一条。
- **使用方法**：必填 docTitle、blocks（3–4 段：label, text, flagged?）、stampLabel；可选 variant（"scanline"|"bracket"|"reticle"）、lockFrame。
- **使用规范**：blocks 严格 3–4 条，每条 text <= 22 字，仅 1 条 flagged；stampLabel <= 8 字。
- **禁忌**：严禁替代 EvidenceShot 做全屏长论文多高亮精确取证。
- **机审 Props 规则**：`blocks` 数量 3–4；`blocks[].text` ≤ 22 字；`stampLabel` ≤ 10 字
- **备选组件**：`FocusCalloutShot`、`LoupeZoomShot`

#### 30. `ScrollLockShot`（长表滚动刹停 · Scroll Lock）
- **工作台 ID / 分类口径**：`arch-scroll-lock` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–12s` ｜ 推荐抽帧 `f96`
- **合并吸收来源**：`BrakeReticleLock`、`ChangelogScrollBrake`
- **适用范围**：在长名单、更新日志或监管处罚记录中快速滚动并急停锁定关键一行。
- **使用方法**：必填 listTitle、rows（5–8 行：code, text, meta?）、targetIndex、badgeText；可选 brakeFrame。
- **使用规范**：rows 严格 5–8 行，单行 text <= 20 字；targetIndex 须在 rows 索引范围内。
- **禁忌**：严禁 targetIndex 越界；严禁在 brakeFrame 后继续抖动。
- **机审 Props 规则**：`rows` 数量 5–8；`targetIndex` 须在 `rows` 索引范围内；`rows[].text` ≤ 22 字
- **备选组件**：`HotRankShot`、`ScanLockShot`

#### 31. `SearchFilterShot`（检索词收敛筛选 · Search Filter）
- **工作台 ID / 分类口径**：`arch-search-filter` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–12s` ｜ 推荐抽帧 `f96`
- **合并吸收来源**：`TypeAndFilter`
- **适用范围**：输入关键词从一批候选案例/文件中迅速筛选并锁定唯一命中目标。
- **使用方法**：必填 query、candidates（4–6 项：title, tag, matched?, detail?）；可选 matchFrame、resultBadge。
- **使用规范**：candidates 严格 4–6 项，title <= 16 字，仅 1 项 matched。
- **禁忌**：严禁全部 matched 失去筛选语义。
- **机审 Props 规则**：`candidates` 数量 4–6；`query` ≤ 22 字；`candidates[].title` ≤ 18 字
- **备选组件**：`ChipsBurstShot`、`PromptTypeShot`

#### 32. `FreezeAnnotateShot`（静帧定格圈注 · Freeze Annotate）
- **工作台 ID / 分类口径**：`arch-freeze-annotate` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–13s` ｜ 推荐抽帧 `f90`
- **合并吸收来源**：`FreezeAnnotateReal`
- **适用范围**：对画面静帧或文档截图瞬间定格暂停，手绘圆圈锁定局部细节并弹出右侧解读卡。
- **使用方法**：必填 frameLabel、headline、annotationTitle、annotationDetail；可选 imageSrc、focusPct（x, y）、freezeFrame。
- **使用规范**：annotationTitle <= 12 字，annotationDetail <= 22 字；仅用于 bridge_data / mechanism_canvas，严禁用于 evidence_video。
- **禁忌**：严禁在 evidence_video 镜头上叠加圈注；严禁 focusPct 越出 15..85 导致圆圈贴边。
- **机审 Props 规则**：`annotationTitle` ≤ 14 字；`annotationDetail` ≤ 22 字；`focusPct.x` ∈ [15, 85]；`focusPct.y` ∈ [15, 85]
- **备选组件**：`FocusCalloutShot`、`LoupeZoomShot`

#### 33. `DocPillsShot`（文档驻留发牌 · Doc Pills）
- **工作台 ID / 分类口径**：`arch-doc-pills` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–14s` ｜ 推荐抽帧 `f96`
- **合并吸收来源**：`DocParkLeftPillDeal`
- **适用范围**：左侧固定原始文档摘要，右侧随口播节拍依次发出 3 条核心要点白卡。
- **使用方法**：必填 docTitle、docExcerpt、pills（严格 3 条：index, title, detail, revealFrame）；可选 docBadge。
- **使用规范**：pills 严格 3 条，title <= 14 字，detail <= 20 字；docExcerpt <= 22 字短提要（禁塞大段原文）。
- **禁忌**：严禁超过 3 条 pill 导致垂直拥挤。
- **机审 Props 规则**：`pills` 数量 3–3；`docExcerpt` ≤ 22 字；`pills[].title` ≤ 16 字；`pills[].detail` ≤ 22 字
- **备选组件**：`EditorialListShot`、`FocusCalloutShot`

#### 34. `DossierStackShot`（卷宗叠压计数 · Dossier Stack）
- **工作台 ID / 分类口径**：`arch-dossier-stack` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–14s` ｜ 推荐抽帧 `f96`
- **合并吸收来源**：`ResearchCardStackScroll`、`ListStackPress`
- **适用范围**：多篇论文、裁判文书或监管文件逐张飞入叠压并递增计数，强化“铁证如山”的体量感。
- **使用方法**：必填 stackTitle、cards（3–5 张：code, title, author, summary, revealFrame）；可选 counterLabel。
- **使用规范**：cards 严格 3–5 张，单卡 title <= 20 字，summary <= 22 字。
- **禁忌**：严禁超过 5 张或单卡正文超过 22 字。
- **机审 Props 规则**：`cards` 数量 3–5；`cards[].title` ≤ 22 字；`cards[].summary` ≤ 22 字
- **备选组件**：`ChecklistPaperShot`、`DocPillsShot`

#### 35. `VoiceprintShot`（录音证据声纹 · Voiceprint）
- **工作台 ID / 分类口径**：`arch-voiceprint` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–13s` ｜ 推荐抽帧 `f90`
- **合并吸收来源**：`VoiceWaveformLive`
- **适用范围**：呈现电话会议录音、一线访谈原声或客服通话证据的声纹律动与逐字引述。
- **使用方法**：必填 speaker、transcript；可选 roleLabel、highlightWord、timestamp、barsCount、settleFrame。
- **使用规范**：特许重要单段录音证言载体：transcript <= 56 字，highlightWord 须为精确子串；settleFrame 后波形定格静止，不做无限抖动。
- **禁忌**：严禁编造未核实的录音原话。
- **机审 Props 规则**：`transcript` ≤ 56 字；`highlightWord` 须为 `transcript` 精确子串
- **备选组件**：`QuoteCiteShot`、`PostFeedShot`

### 编辑部 · 引述与舆论（7 项）

#### 36. `QuoteCiteShot`（权威原话引语卡 · Quote Cite）
- **工作台 ID / 分类口径**：`arch-quote-cite` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–14s` ｜ 推荐抽帧 `f96`
- **适用范围**：引述官方公报、CEO 财报电话会原话、权威论文核心判断，并用马克笔+红笔下划线点出关键短语。
- **使用方法**：必填 quote、speaker；可选 highlightWord、underlineWord、markFrame、roleTitle、citationTag。
- **使用规范**：特许重要单段原话载体：quote 严格控制在 16–56 字，与 research-dossier.json 逐字一致；highlightWord 与 underlineWord 须为 quote 中互不重叠的精确子串。
- **禁忌**：严禁超过 56 字或将非核心过渡话塞入引语卡；严禁 highlightWord 和 underlineWord 字符重叠。
- **机审 Props 规则**：`quote` ≤ 56 字；`highlightWord` 须为 `quote` 精确子串；`underlineWord` 须为 `quote` 精确子串；`highlightWord` 与 `underlineWord` 在 `quote` 中互不重叠
- **备选组件**：`PostFeedShot`、`ChatWallShot`

#### 37. `PostFeedShot`（推文评论双卡流 · Post Feed）
- **工作台 ID / 分类口径**：`arch-post-feed` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–14s` ｜ 推荐抽帧 `f96`
- **适用范围**：左右并排呈现两位一线从业者、分析师或正反双方舆论代表性发声，并用马克笔高亮关键句。
- **使用方法**：必填 posts（author, handle, avatarChar, avatarColor?, content, highlightWord?, metricLabel, revealFrame）。
- **使用规范**：传入 1–2 条，单条 content <= 22 字（重要长原话请改用 QuoteCiteShot）；highlightWord 须为 content 精确子串。
- **禁忌**：严禁伪造未核实的真实名人言论；严禁单条正文超过 22 字。
- **机审 Props 规则**：`posts` 数量 1–2；`posts[].content` ≤ 22 字；`posts[].highlightWord` 须为 `posts[].content` 精确子串
- **备选组件**：`QuoteCiteShot`、`ChatWallShot`

#### 38. `NotifyStackShot`（突发通知横幅堆叠 · Notify Stack）
- **工作台 ID / 分类口径**：`arch-notify-stack` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–13s` ｜ 推荐抽帧 `f96`
- **适用范围**：还原 24–48 小时内接连爆发的多条市场快讯、研报评级变动、监管函等密集事件流。
- **使用方法**：必填 items（app, icon, title, body, revealFrame, highlight?）。
- **使用规范**：条数严格 3–4 条，title <= 18 字，body <= 20 字；仅对最核心的 1 条设 highlight: true。
- **禁忌**：严禁超过 4 条；严禁所有条目都设 highlight: true。
- **机审 Props 规则**：`items` 数量 2–4；`items[].title` ≤ 20 字；`items[].body` ≤ 22 字
- **备选组件**：`PostFeedShot`、`TimelineTravelShot`

#### 39. `ChatWallShot`（舆论反馈聊天墙 · Chat Wall）
- **工作台 ID / 分类口径**：`arch-chat-wall` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–13s` ｜ 推荐抽帧 `f96`
- **适用范围**：多列聊天/评论反馈上下滚动 + 胶带置顶一条核心证言。
- **使用方法**：必填 messages（sender, text）、featured（tag, sender, text, revealFrame?）。
- **使用规范**：messages 4–6 条，featured.text <= 22 字（重要长原话请改用 QuoteCiteShot）。
- **禁忌**：严禁编造未核实的真实人物聊天记录。
- **机审 Props 规则**：`messages` 数量 3–8；`messages[].text` ≤ 22 字；`featured.text` ≤ 22 字
- **备选组件**：`PostFeedShot`、`QuoteCiteShot`

#### 40. `TextSwapShot`（文案替换自适应 · Text Swap）
- **工作台 ID / 分类口径**：`arch-text-swap` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `5.5–11s` ｜ 推荐抽帧 `f96`
- **合并吸收来源**：`TypewriterErrorRetype`
- **适用范围**：演示“简短公关口号 → 补全真实限制前提”的文字替换与容器扩宽（expand），或退格删改重打（retype）暴露口径改口痕迹。
- **使用方法**：必填 beforeText、afterText；可选 mode（"expand"|"retype"）、swapFrame、note。
- **使用规范**：beforeText <= 8 字，afterText <= 18 字。
- **禁忌**：严禁 afterText 过长导致换行超过 2 行。
- **机审 Props 规则**：`beforeText` ≤ 12 字；`afterText` ≤ 22 字
- **备选组件**：`CognitionFlipShot`、`CardGlitchDemoShot`

#### 41. `VersusSlamShot`（左右独立对峙卡 · Versus Slam）
- **工作台 ID / 分类口径**：`arch-versus-slam` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–13s` ｜ 推荐抽帧 `f90`
- **合并吸收来源**：`VersusSlam`
- **适用范围**：正反双方观点对撞、前后方案/版本对比（永久替代已禁用的滑杆拉帘）。
- **使用方法**：必填 left、right（tag, title, points(2–3条), tone?）；可选 vsLabel（默认 "VS"）、impactFrame、verdict。
- **使用规范**：左右每侧 points 严格 2–3 条，每条 <= 16 字；两张独立白卡零重叠、零透字。
- **禁忌**：严禁塞入 4 条以上要点导致卡片垂直溢出。
- **机审 Props 规则**：`left.points` 数量 2–3；`right.points` 数量 2–3；`left.points[]` ≤ 20 字；`right.points[]` ≤ 20 字；`verdict` ≤ 22 字
- **备选组件**：`MatrixGridShot`、`CognitionFlipShot`

#### 42. `CardGlitchDemoShot`（卡片故障点名演示 · Card Glitch Demo）
- **工作台 ID / 分类口径**：`arch-card-glitch-demo` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–12s` ｜ 推荐抽帧 `f96`
- **适用范围**：依次红标点名“错误做法三宗罪”，随后一键恢复正确标准态。
- **使用方法**：必填 cardText、faultLabels（3 项元组）；可选 restoreFrame。
- **使用规范**：faultLabels 每项 <= 6 字，restoreFrame <= duration - 90。
- **禁忌**：严禁用于严肃实证财报数据段。
- **机审 Props 规则**：`faultLabels` 数量 3–3；`faultLabels[]` ≤ 8 字
- **备选组件**：`ChecklistPaperShot`、`TextSwapShot`

### 编辑部 · 运镜与空间（5 项）

#### 43. `ShowcaseWallShot`（开场网页展示墙 · Showcase Wall）
- **工作台 ID / 分类口径**：`arch-showcase-wall` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `5.5–11s` ｜ 推荐抽帧 `f90`
- **适用范围**：多页面/多信源案例铺底 + 居中主标题卡压场。
- **使用方法**：必填 tiles（label, tag?, imageSrc?）、headline；可选 subheadline。
- **使用规范**：最多 8 格（4×2），headline <= 12 字。
- **禁忌**：严禁格子内塞长段正文；严禁替代 S01 实拍钩子。
- **机审 Props 规则**：`tiles` 数量 4–8；`headline` ≤ 14 字；`subheadline` ≤ 22 字
- **备选组件**：`SlideWallShot`、`SpatialTourShot`

#### 44. `SlideWallShot`（满屏滑动案例墙 · Slide Wall）
- **工作台 ID / 分类口径**：`arch-slide-wall` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–12s` ｜ 推荐抽帧 `f96`
- **适用范围**：多案例横滑铺陈，并拉出一张焦点卡放大 + REC 取景框。
- **使用方法**：必填 wallItems（title, metric）、spotlight（tag, title, metric, revealFrame?）；可选 recLabel。
- **使用规范**：wallItems 4–6 项，spotlight.title <= 16 字。
- **禁忌**：严禁焦点卡过长挤压底栏安全区。
- **机审 Props 规则**：`wallItems` 数量 3–8；`spotlight.title` ≤ 18 字
- **备选组件**：`ShowcaseWallShot`、`TabletopDossierShot`

#### 45. `SpatialTourShot`（空间证据巡览 · Spatial Tour）
- **工作台 ID / 分类口径**：`arch-spatial-tour` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–14s` ｜ 推荐抽帧 `f108`
- **合并吸收来源**：`Basic3DScene`、`CursorFlyover`、`Terminal3D`
- **适用范围**：3–4 张关联证据卡在空间网格中依次被聚光与光标巡览点亮，末段拉回全景总览。
- **使用方法**：必填 stops（3–4 项：code, title, metric, detail）；可选 overviewLabel。
- **使用规范**：stops 严格 3–4 项，title <= 12 字，detail <= 20 字。
- **禁忌**：严禁超过 4 项导致网格拥挤。
- **机审 Props 规则**：`stops` 数量 3–4；`stops[].title` ≤ 14 字；`stops[].detail` ≤ 22 字
- **备选组件**：`ShowcaseWallShot`、`TabletopDossierShot`

#### 46. `TabletopDossierShot`（档案桌俯仰揭示 · Tabletop Dossier）
- **工作台 ID / 分类口径**：`arch-tabletop-dossier` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–12s` ｜ 推荐抽帧 `f96`
- **合并吸收来源**：`OverheadTabletopDrop`、`TiltReveal`
- **适用范围**：整份核心档案板从俯卧视角平稳抬正（tilt）或俯视桌面三卡横掠扎落（drop）。
- **使用方法**：必填 dossierTag、headline、metrics（2–3 项：label, value）、summary；可选 variant（"tilt"|"drop"）、settleFrame。
- **使用规范**：metrics 严格 2–3 项，summary <= 22 字；3D 采样帧须在 settleFrame + 10 之后，避开侧立死点。
- **禁忌**：严禁在 3D 容器外加 filter 或半透明 opacity。
- **机审 Props 规则**：`metrics` 数量 2–3；`headline` ≤ 18 字；`summary` ≤ 22 字
- **备选组件**：`SpatialTourShot`、`PullBackRevealShot`

#### 47. `PullBackRevealShot`（拉远全局与孤立聚焦 · Pull Back Reveal）
- **工作台 ID / 分类口径**：`arch-pull-back-reveal` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–13s` ｜ 推荐抽帧 `f96`
- **合并吸收来源**：`PullBackIsolation`、`CraneRiseReveal`
- **适用范围**：从单一震撼指标向后拉远展开完整背景矩阵（reveal），或压暗全局孤立唯一异常项（isolate）。
- **使用方法**：必填 focusMetric、focusLabel、contextItems（3–4 项：label, value）；可选 variant（"reveal"|"isolate"）、revealFrame、verdict。
- **使用规范**：contextItems 严格 3–4 项，focusMetric <= 12 字符。
- **禁忌**：严禁超过 4 个背景项导致底栏挤压。
- **机审 Props 规则**：`contextItems` 数量 3–4；`focusLabel` ≤ 18 字；`verdict` ≤ 22 字
- **备选组件**：`TallyNumberShot`、`TabletopDossierShot`

### 编辑部 · 节奏与冲击（6 项）

#### 48. `GlitchTitleShot`（青红像散故障标题 · Glitch Title）
- **工作台 ID / 分类口径**：`arch-glitch-title` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `4.5–9s` ｜ 推荐抽帧 `f80`
- **适用范围**：危机拐点、反面警示、格局震荡的强视觉冲击标题。
- **使用方法**：必填 headline、subheadline；可选 signalKicker。
- **使用规范**：headline <= 8 字，仅前 18 帧阻尼像散，之后完全静止定格。
- **禁忌**：严禁持续无限抖动；严禁用于平淡过渡段。
- **机审 Props 规则**：`headline` ≤ 12 字；`subheadline` ≤ 22 字
- **备选组件**：`HeroRevealShot`、`ImpactSlamShot`

#### 49. `GlyphCutShot`（超大汉字字形开窗 · Glyph Cut）
- **工作台 ID / 分类口径**：`arch-glyph-cut` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `5–10s` ｜ 推荐抽帧 `f80`
- **适用范围**：单字/双字巨型字形开窗破题，右侧配核心观点白卡。
- **使用方法**：必填 glyph、caption；可选 kicker。
- **使用规范**：glyph 严格 1–2 字，caption <= 22 字。
- **禁忌**：严禁填入 3 字以上破坏开窗字形比例。
- **机审 Props 规则**：`glyph` ≥ 1 字；`glyph` ≤ 2 字；`caption` ≤ 22 字
- **备选组件**：`HeroRevealShot`、`MarkerStatementShot`

#### 50. `FilmLeakShot`（胶片漏光情绪卡 · Film Leak）
- **工作台 ID / 分类口径**：`arch-film-leak` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `5–10s` ｜ 推荐抽帧 `f80`
- **适用范围**：历史回望、深度人物/行业沉淀情绪停顿段。
- **使用方法**：必填 reelLabel、headline、subheadline。
- **使用规范**：headline <= 14 字，subheadline 使用英文斜体衬线。
- **禁忌**：严禁用于高密度数据拆解段。
- **机审 Props 规则**：`headline` ≤ 16 字
- **备选组件**：`HeroRevealShot`、`QuoteCiteShot`

#### 51. `ImpactSlamShot`（连续砸入计数 · Impact Slam）
- **工作台 ID / 分类口径**：`arch-impact-slam` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `5.5–12s` ｜ 推荐抽帧 `f96`
- **合并吸收来源**：`ScoreSlam`、`HitCounter`、`ImpactBurstKit`、`KanadaPerspectiveSnap`
- **适用范围**：多张监管罚单、连续亏损记录或负面事件接连砸入屏幕，同时右上角累计跳字加码。
- **使用方法**：必填 hits（2–3 项：tag, headline, amount, slamFrame, tone?）；可选 counterPrefix（默认 "×"）、summary。
- **使用规范**：hits 严格 2–3 条，headline <= 16 字，每次冲击后 6f 内阻尼归零。
- **禁忌**：严禁超过 3 条砸入导致垂直溢出。
- **机审 Props 规则**：`hits` 数量 2–3；`hits[].headline` ≤ 18 字；`summary` ≤ 22 字
- **备选组件**：`NotifyStackShot`、`GlitchTitleShot`

#### 52. `FlashCropsShot`（三级闪切递进推近 · Flash Crops）
- **工作台 ID / 分类口径**：`arch-flash-crops` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `5–10s` ｜ 推荐抽帧 `f90`
- **合并吸收来源**：`PaparazziFlash`、`JumpCutPunchIn`
- **适用范围**：对同一核心证据做三段硬切递进放大（全景 → 关键段 → 核心词），支持快门白闪（flash）或硬跳切（jump）。
- **使用方法**：必填 stages（严格 3 阶段元组：badge, text）；可选 variant（"flash"|"jump"）、cutFrames（2 元组）、kicker。
- **使用规范**：stages 严格 3 项，字数逐级收敛变短以放大冲击力。
- **禁忌**：严禁单段塞入长段超过 22 字。
- **机审 Props 规则**：`stages` 数量 3–3；`stages[].text` ≤ 22 字
- **备选组件**：`GlitchTitleShot`、`GlyphCutShot`

#### 53. `SplitPanelsShot`（多格并行分镜墙 · Split Panels）
- **工作台 ID / 分类口径**：`arch-split-panels` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `5.5–12s` ｜ 推荐抽帧 `f90`
- **合并吸收来源**：`ComicPanelSplit`、`QuadSplitParallelScenes`
- **适用范围**：同步展现三方博弈视角（diag3 斜标三列）或四地/四线同时发生的并行蒙太奇（quad4 四宫格）。
- **使用方法**：必填 panels（3 项或 4 项：tag, title, metric, tone?）；可选 variant（"diag3"|"quad4"）、staggerFrames。
- **使用规范**：diag3 传 3 项、quad4 传 4 项，title <= 12 字，metric <= 14 字符。
- **禁忌**：严禁在每格内堆砌多行小字。
- **机审 Props 规则**：`panels` 数量 3–4；`panels[].title` ≤ 14 字
- **备选组件**：`MatrixGridShot`、`VersusSlamShot`

### 编辑部 · 章节与收尾（15 项）

#### 54. `HeroRevealShot`（光线揭示章节大字 · Hero Reveal）
- **工作台 ID / 分类口径**：`arch-hero-reveal` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `5–10s` ｜ 推荐抽帧 `f84`
- **适用范围**：大幕转场章节卡、开篇硬核核心提问、强转折破题页（自带 hideHeader 全画幅居中构图）。
- **使用方法**：必填 headline；可选 badge、highlightWord、subheadline、serifNote。
- **使用规范**：headline <= 12 字，subheadline <= 22 字，读屏总时长 >= 3.5s。
- **禁忌**：严禁把长段落塞进 headline；严禁在开场 S01 替代实拍钩子。
- **机审 Props 规则**：`headline` ≤ 14 字；`subheadline` ≤ 22 字；`highlightWord` 须为 `headline` 精确子串
- **备选组件**：`MarkerStatementShot`、`TitleDemoteShot`

#### 55. `RulerChapterShot`（时间标尺章节导航 · Ruler Chapter）
- **工作台 ID / 分类口径**：`arch-ruler-chapter` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `5–10s` ｜ 推荐抽帧 `f84`
- **适用范围**：顶部「事件 · SHIJIAN TIMELINE」时间标尺定位当前章节进度 + 下方本章导语卡。
- **使用方法**：必填 chapters（3–4 章）、activeIndex、summary。
- **使用规范**：章节数 3–4 个，每章 <= 8 字，summary <= 22 字。
- **禁忌**：严禁超过 5 章压扁标尺；严禁出现原作者标尺名。
- **机审 Props 规则**：`chapters` 数量 3–5；`chapters[]` ≤ 10 字；`activeIndex` 须在 `chapters` 索引范围内；`summary` ≤ 22 字
- **备选组件**：`HeroRevealShot`、`TimelineTravelShot`

#### 56. `TitleDemoteShot`（标题降格长出正文 · Title Demote）
- **工作台 ID / 分类口径**：`arch-title-demote` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–13s` ｜ 推荐抽帧 `f96`
- **合并吸收来源**：`TitleDemoteToLabel`
- **适用范围**：章节大标题居中亮相一拍后平滑收缩为左上角节标签，紧接着在下方长出本章核心要点卡。
- **使用方法**：必填 chapterTag、bigTitle、bodyHeading、bodyPoints（2–3 条）；可选 demoteFrame。
- **使用规范**：bigTitle <= 12 字，bodyPoints 2–3 条每条 <= 20 字。
- **禁忌**：严禁降格后把标题缩放到 26px 以下触发小字门禁。
- **机审 Props 规则**：`bigTitle` ≤ 14 字；`bodyPoints` 数量 2–3；`bodyPoints[]` ≤ 22 字
- **备选组件**：`HeroRevealShot`、`EditorialListShot`

#### 57. `EditorialListShot`（编辑部步骤白卡列 · Editorial List）
- **工作台 ID / 分类口径**：`arch-editorial-list` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–14s` ｜ 推荐抽帧 `f96`
- **适用范围**：清晰有序的 3 步法、三要点拆解；当前讲到的白卡亮起明黄边框，已讲完的自动打绿勾。
- **使用方法**：必填 items（title, detail, revealFrame）；可选 listTag。
- **使用规范**：条目数严格 3–4 条，title <= 16 字，detail <= 20 字；revealFrame 按口播节奏逐条递增。
- **禁忌**：严禁超过 4 条；严禁 detail 写两三行长段触发单行截断。
- **机审 Props 规则**：`items` 数量 2–4；`items[].title` ≤ 18 字；`items[].detail` ≤ 22 字
- **备选组件**：`DepthLayersShot`、`ChecklistPaperShot`

#### 58. `MarkerStatementShot`（手绘马克笔金句 · Marker Statement）
- **工作台 ID / 分类口径**：`arch-marker-statement` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–12s` ｜ 推荐抽帧 `f96`
- **适用范围**：整集收尾定格金句、核心洞察点题（手绘黄圈 + 斜切马克笔反黑高亮 + 可选角章）。
- **使用方法**：必填 lines（text, revealFrame, markWord?, markKind?, markFrame?, subtext?）；可选 badgeLabel、stamp、hideHeader。
- **使用规范**：行数严格 2 行（每行 <= 12 字）；作为片尾定格卡时末行入场帧 <= duration - 126（>= 4.2s 读屏）。
- **禁忌**：严禁写 3 行以上超大字；严禁 markWord 不是该行 text 的精确子串。
- **机审 Props 规则**：`lines` 数量 1–2；`lines[].text` ≤ 16 字；`lines[].markWord` 须为 `lines[].text` 精确子串
- **备选组件**：`LogoEquationShot`、`HeroRevealShot`

#### 59. `LogoEquationShot`（要素等式收尾 · Logo Equation）
- **工作台 ID / 分类口径**：`arch-logo-equation` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–12s` ｜ 推荐抽帧 `f96`
- **适用范围**：用 [要素 A] + [要素 B] = [终局结果] 收敛整段论证或全片终局判断。
- **使用方法**：必填 leftTerms（2 元组）、resultTerm；可选 takeaway。
- **使用规范**：每个 label <= 6 字，sublabel <= 10 字，takeaway <= 20 字；resultTerm.revealFrame <= duration - 105。
- **禁忌**：严禁在卡片里塞入大段解释文本；严禁 takeaway 与 resultTerm 逻辑矛盾。
- **机审 Props 规则**：`leftTerms` 数量 2–2；`leftTerms[].label` ≤ 8 字；`resultTerm.label` ≤ 8 字；`takeaway` ≤ 22 字
- **备选组件**：`MarkerStatementShot`、`FlowNodesShot`

#### 60. `ShuffleCardsShot`（格局重排洗牌卡 · Shuffle Cards）
- **工作台 ID / 分类口径**：`arch-shuffle-cards` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–13s` ｜ 推荐抽帧 `f96`
- **适用范围**：表现“旧时代护城河全部失效划掉，新格局赢家翻出接管舞台”的宏观转折。
- **使用方法**：必填 oldCards、winner（badge, title, subtitle）；可选 revealWinnerFrame。
- **使用规范**：oldCards 严格 3–4 张（每张 <= 6 字）；winner.title <= 12 字，subtitle <= 20 字。
- **禁忌**：严禁 oldCards 超过 4 张；严禁 revealWinnerFrame 晚于 duration - 105。
- **机审 Props 规则**：`oldCards` 数量 2–4；`oldCards[]` ≤ 8 字；`winner.title` ≤ 14 字；`winner.subtitle` ≤ 22 字
- **备选组件**：`CognitionFlipShot`、`VersusSlamShot`

#### 61. `BoardingPassShot`（登机牌迁移卡 · Boarding Pass）
- **工作台 ID / 分类口径**：`arch-boarding-pass` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `5.5–11s` ｜ 推荐抽帧 `f90`
- **适用范围**：表现“从旧战场 → 新市场 / 出海迁移 / 范式跃迁”的登机牌隐喻。
- **使用方法**：必填 fromLabel、toLabel、passTitle、passSubtitle、flightCode、gate。
- **使用规范**：两端标签 <= 8 字，passTitle <= 14 字。
- **禁忌**：严禁往票面塞复杂图表。
- **机审 Props 规则**：`fromLabel` ≤ 10 字；`toLabel` ≤ 10 字；`passTitle` ≤ 16 字；`passSubtitle` ≤ 22 字
- **备选组件**：`RouteMapShot`、`ShuffleCardsShot`

#### 62. `LuggageTagShot`（挂绳吊牌三联卡 · Luggage Tag）
- **工作台 ID / 分类口径**：`arch-luggage-tag` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `6–12s` ｜ 推荐抽帧 `f96`
- **适用范围**：三枚并列核心标签、三条核心底牌或三大风险提示垂挂入场。
- **使用方法**：必填 tags（3 枚元组：code, title, detail, revealFrame）。
- **使用规范**：title <= 8 字，detail <= 20 字，18 帧内阻尼摆动归零定格。
- **禁忌**：严禁入场后持续无限晃动。
- **机审 Props 规则**：`tags` 数量 3–3；`tags[].title` ≤ 10 字；`tags[].detail` ≤ 22 字
- **备选组件**：`EditorialListShot`、`ChipsBurstShot`

#### 63. `DynamicIslandShot`（灵动岛品牌名片条 · Dynamic Island）
- **工作台 ID / 分类口径**：`arch-dynamic-island` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `4.5–9s` ｜ 推荐抽帧 `f80`
- **适用范围**：频道导流、关注引导或片尾轻量名片弹出。
- **使用方法**：必填 islandTitle、islandSubtitle（左侧自动展示「事件」品牌 Logo 徽标）。
- **使用规范**：islandTitle <= 12 字，islandSubtitle <= 18 字。
- **禁忌**：严禁出现非「事件」频道的原作者名。
- **机审 Props 规则**：`islandTitle` ≤ 14 字；`islandSubtitle` ≤ 22 字
- **备选组件**：`BrandSignOutroShot`

#### 64. `BrandSignOutroShot`（品牌拼装片尾签名 · Brand Sign Outro）
- **工作台 ID / 分类口径**：`arch-brand-sign-outro` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `4.5–8s` ｜ 推荐抽帧 `f80`
- **适用范围**：全片收尾「事件」品牌片尾 Logo 动画定格，衔接片尾 2.0s BGM 呼吸留白。
- **使用方法**：必填 tagline；可选 brandName（默认 "事件"）、meta（默认 "SHIJIAN · DEEP INVESTIGATION · 2026"）。
- **使用规范**：tagline <= 16 字，留屏 >= 2.5s。
- **禁忌**：严禁出现原作者姓名水印。
- **机审 Props 规则**：`tagline` ≤ 18 字
- **备选组件**：`DynamicIslandShot`、`MarkerStatementShot`

#### 65. `PushStackBridgeShot`（底推换章过场 · Push Stack Bridge）
- **工作台 ID / 分类口径**：`arch-push-stack-bridge` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `4.5–9s` ｜ 推荐抽帧 `f90`
- **合并吸收来源**：`BottomPushStackWipe`
- **适用范围**：上一章结论卡被下一章全幅编辑部白卡从底边物理推入顶出，完成硬核转折换章。
- **使用方法**：必填 prevTag、prevTitle、nextTag、nextTitle、nextSubtitle；可选 pushFrame（默认 26）。
- **使用规范**：prevTitle / nextTitle <= 14 字，nextSubtitle <= 22 字。
- **禁忌**：严禁在单段内连续堆叠超过 2 次换章过场。
- **机审 Props 规则**：`prevTitle` ≤ 16 字；`nextTitle` ≤ 16 字；`nextSubtitle` ≤ 22 字
- **备选组件**：`HeroRevealShot`、`IrisMatchBridgeShot`

#### 66. `IrisMatchBridgeShot`（圆心光圈换章 · Iris Match Bridge）
- **工作台 ID / 分类口径**：`arch-iris-match-bridge` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `4.5–9s` ｜ 推荐抽帧 `f90`
- **合并吸收来源**：`CircleMatchIris`
- **适用范围**：由一个中心核心数字圆环平滑扩张成下一章的核心论点大卡，强化数据到结论的语义衔接。
- **使用方法**：必填 ringMetric、chapterTag、headline、subheadline；可选 expandFrame（默认 24）。
- **使用规范**：ringMetric <= 8 字符，headline <= 14 字，subheadline <= 22 字。
- **禁忌**：严禁在 ringMetric 中塞入长句。
- **机审 Props 规则**：`ringMetric` ≤ 10 字；`headline` ≤ 16 字；`subheadline` ≤ 22 字
- **备选组件**：`PushStackBridgeShot`、`PortalBridgeShot`

#### 67. `LineCarryBridgeShot`（线条接力换章 · Line Carry Bridge）
- **工作台 ID / 分类口径**：`arch-line-carry-bridge` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `4.5–9s` ｜ 推荐抽帧 `f90`
- **合并吸收来源**：`LineCarryTransition`
- **适用范围**：顶部进度线条从旧话题延伸并顺势拐角围出下一章白卡边框，实现无硬切的平滑因果承接。
- **使用方法**：必填 fromLabel、toLabel、headline、subheadline；可选 carryFrame（默认 20）。
- **使用规范**：fromLabel / toLabel <= 10 字，headline <= 14 字。
- **禁忌**：严禁两端标签过长挤占进度条长度。
- **机审 Props 规则**：`fromLabel` ≤ 12 字；`toLabel` ≤ 12 字；`headline` ≤ 16 字；`subheadline` ≤ 22 字
- **备选组件**：`PushStackBridgeShot`、`RulerChapterShot`

#### 68. `PortalBridgeShot`（开窗穿越换章 · Portal Bridge）
- **工作台 ID / 分类口径**：`arch-portal-bridge` ｜ 计入 8:2 编辑部母版 ｜ 建议时长 `4.5–9s` ｜ 推荐抽帧 `f90`
- **合并吸收来源**：`PortalWipeV2`、`LetterformZoom`
- **适用范围**：通过深色卡片展开（card）或巨型章节字形穿越（glyph）揭出下一章核心论点。
- **使用方法**：必填 chapterTag、headline、subheadline；可选 variant（"card"|"glyph"）、portalGlyph（1–2 字）、openFrame。
- **使用规范**：portalGlyph 严格 1–2 字，headline <= 14 字。
- **禁忌**：严禁 portalGlyph 超过 2 字破坏比例。
- **机审 Props 规则**：`portalGlyph` ≤ 2 字；`headline` ≤ 16 字；`subheadline` ≤ 22 字
- **备选组件**：`GlyphCutShot`、`HeroRevealShot`

### 编辑部 · 转场（4 项）

#### 69. `WhipCutTransition`（甩镜遮挡转场 · Whip Cut Transition）
- **工作台 ID / 分类口径**：`arch-trans-whip-cut` ｜ 转场轨遮罩 ｜ 建议时长 `0.5–1s` ｜ 推荐抽帧 `f12`
- **合并吸收来源**：`WhipBrakeReal`、`InvisibleCut`
- **适用范围**：跨骑在两个镜头硬切点上的编辑部高速横扫遮挡卡，在 cutFrame 峰值帧盖住下方换景。
- **使用方法**：必填 shotId、duration（典型 18–24f）；可选 cutFrame（默认 duration/2）、direction（"left"|"right"）、accentStripe、theme。
- **使用规范**：放在转场轨，使 cutFrame 精准对齐下方镜头硬切点。
- **禁忌**：严禁拉长超过 1.2s 当成正文镜头使用。
- **机审 Props 规则**：`duration` ∈ [8, 45]
- **备选组件**：`LightBurnTransition`、`PanelWipeTransition`

#### 70. `LightBurnTransition`（漏光聚光烧切转场 · Light Burn Transition）
- **工作台 ID / 分类口径**：`arch-trans-light-burn` ｜ 转场轨遮罩 ｜ 建议时长 `0.5–1s` ｜ 推荐抽帧 `f12`
- **合并吸收来源**：`LightLeakBurn`、`CornerSpotlightReveal`
- **适用范围**：用暖色漏光（leak）或角落聚光（spotlight）在峰值帧吞掉接缝，适合情绪过渡或时间跨度切换。
- **使用方法**：必填 shotId、duration（典型 18–26f）；可选 cutFrame、variant（"leak"|"spotlight"）、peakOpacity、theme。
- **使用规范**：cutFrame 对齐硬切接缝，首尾帧自然归零透明。
- **禁忌**：严禁在高频硬核数据段滥用造成画面泛白。
- **机审 Props 规则**：`duration` ∈ [8, 45]
- **备选组件**：`WhipCutTransition`、`PanelWipeTransition`

#### 71. `GlitchTearTransition`（故障撕裂转场 · Glitch Tear Transition）
- **工作台 ID / 分类口径**：`arch-trans-glitch-tear` ｜ 转场轨遮罩 ｜ 建议时长 `0.4–0.8s` ｜ 推荐抽帧 `f10`
- **合并吸收来源**：`GlitchDisplace`
- **适用范围**：危机揭露、反转打脸或突发暴雷瞬间的条带故障撕裂硬切。
- **使用方法**：必填 shotId、duration（典型 14–20f）；可选 cutFrame、strips（默认 12）、theme。
- **使用规范**：全片克制使用，单集建议 <= 1 次，仅用于核心危机拐点。
- **禁忌**：严禁连续多镜滥用故障撕裂。
- **机审 Props 规则**：`duration` ∈ [8, 36]
- **备选组件**：`WhipCutTransition`

#### 72. `PanelWipeTransition`（双门百叶窗擦除转场 · Panel Wipe Transition）
- **工作台 ID / 分类口径**：`arch-trans-panel-wipe` ｜ 转场轨遮罩 ｜ 建议时长 `0.6–1s` ｜ 推荐抽帧 `f12`
- **合并吸收来源**：`BarnDoorSplit`、`BlindsSlice`
- **适用范围**：大幕结构切换时的对开门合拢再打开（barn）或百叶窗切条（blinds）几何擦除。
- **使用方法**：必填 shotId、duration（典型 20–26f）；可选 cutFrame、variant（"barn"|"blinds"）、slats、theme。
- **使用规范**：仅用于大章节或核心论点切换，保持干脆利落。
- **禁忌**：严禁用于同段内相邻句子的碎切。
- **机审 Props 规则**：`duration` ∈ [10, 45]
- **备选组件**：`WhipCutTransition`、`PushStackBridgeShot`

### 编辑部 · 原语（4 项）

#### 73. `MarkerStroke`（手绘马克笔标注原语 · Marker Stroke）
- **工作台 ID / 分类口径**：`arch-prim-marker-stroke` ｜ 共享原语 ｜ 建议时长 `3–10s` ｜ 推荐抽帧 `f60`
- **适用范围**：给关键词叠加手绘马克笔反黑高亮（highlight）、椭圆圈（circle）、下划线（underline）或红笔斜划删除线（strike）。
- **使用方法**：包裹目标文字，传入 kind、startFrame（对齐口播）、durationFrames（默认 14）、color。
- **使用规范**：startFrame 对齐口播说出该词的帧号，durationFrames 建议 10–18f；circle 仅用于 2–4 字短词。
- **禁忌**：严禁在同一短句内连续叠加 3 个以上 MarkerStroke 导致画面杂乱。
- **备选组件**：`InkStamp`

#### 74. `InkStamp`（墨迹圆章原语 · Ink Stamp）
- **工作台 ID / 分类口径**：`arch-prim-ink-stamp` ｜ 共享原语 ｜ 建议时长 `3–10s` ｜ 推荐抽帧 `f60`
- **适用范围**：带墨迹缺口的双环圆章（如「已核实」「认知×2」「记住这句」），砸下后 6 帧阻尼归零微震。
- **使用方法**：传入 text、revealFrame；可选 subtext、color、size（默认 188）、rotateDeg（默认 -11）。
- **使用规范**：放在卡片右下角留白处，全 SVG 渲染。
- **禁忌**：严禁盖在正文核心数字或关键词正上方造成遮挡；严禁自行放大 scale > 1.15。
- **备选组件**：`MarkerStroke`

#### 75. `SheenSweep`（卡面单次扫光原语 · Sheen Sweep）
- **工作台 ID / 分类口径**：`arch-prim-sheen-sweep` ｜ 共享原语 ｜ 建议时长 `2–6s` ｜ 推荐抽帧 `f32`
- **合并吸收来源**：`SheenSweepRetry`
- **适用范围**：数字落定或核心结论卡揭晓瞬间，在卡片表面掠过一道 38° 单次高光扫带提升质感。
- **使用方法**：放入 position: relative 的卡片容器内，传入 startFrame；可选 durationFrames（默认 22）、color、angleDeg、opacity、borderRadius。
- **使用规范**：单张卡仅扫一次，起止之外自动卸载不残留。
- **禁忌**：严禁循环往复扫光分散正文注意力。
- **备选组件**：`MarkerStroke`

#### 76. `TextReveal`（逐词模糊揭示原语 · Text Reveal）
- **工作台 ID / 分类口径**：`arch-prim-text-reveal` ｜ 共享原语 ｜ 建议时长 `2–8s` ｜ 推荐抽帧 `f48`
- **合并吸收来源**：`BlurSlide`
- **适用范围**：标题或金句按词/短块错峰上浮、淡入并从柔焦收敛至完全锐利，落定后零模糊残留。
- **使用方法**：传入 text、startFrame；可选 staggerFrames（默认 4）、itemDurationFrames（默认 12）、splitBy（"word"|"char"）、style。
- **使用规范**：落定后自动切换 filter: none 与 translateY(0) 保证文字锐利。
- **禁忌**：严禁对超过 40 字的长段落逐字揭示导致读屏过慢。
- **备选组件**：`MarkerStroke`
