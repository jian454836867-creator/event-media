<!-- 自动生成，勿手改：node tools/docs/gen-catalog-docs.mjs -->
# 编辑部动效系统轻量选型索引（76 项：68 母版/过场 + 转场 + 原语）

> **唯一选型入口**：新片镜头选型只认本索引（`references/_archive/` 历史归档严禁作为选型依据）。选定目标组件后，按需运行 `node tools/docs/gen-catalog-docs.mjs --inspect <组件名1> <组件名2>` 查看详细 Props 规则与禁忌，切勿整本吞入 85KB 全量手册。
> **硬红线**：① 全片 `evidence_video >= 55%`（必含 `real_footage`）、动效模板总时长 `bridge_data + mechanism_canvas <= 25%`、`mechanism_canvas <= 10%`，且严禁连续 2 个动效模板挨着用（`bridge_data` 必挂循环背景视频）；② 动效镜头中编辑部母版占比 `>= 80%`，常规文本槽位 `<= 22` 字（仅 `QuoteCiteShot.quote` / `VoiceprintShot.transcript <= 56` 字承载单段核心原话）；③ 相邻 5 个镜头内严禁复用同一母版（T1/T2 全片限 1 次，T3 限 2 次，T4 限 3 次），必传 `shotId` 与 `duration`。

| 分组 | 组件名 | 时长 | 适用场景 | 核心机审约束 |
| :--- | :--- | :--- | :--- | :--- |
| 数据与趋势 | `DropCurveShot`（衰减留存曲线） | 6–14s | 观众留存率陡降、用户流失、毛利率/销量滑坡，并需框出“罪魁祸首时间段”的数据归因段。 | `points` 数量 2–4；`points[].label` ≤ 14 字 |
| 数据与趋势 | `DivergeCurveShot`（窗口期分叉曲线） | 6–14s | 红利窗口期之后两类玩家/两条技术路线的命运分叉（绿线上扬 vs 红线滑坡）。 | `windowLabel` ≤ 10 字；`upperBranch.label` ≤ 8 字 |
| 数据与趋势 | `MatrixGridShot`（多列矩阵对照表） | 7–14s | 跨年代（如 2009 / 2018 / 2026）、多竞品、多方案的横向多维要素对照，并突出当前/最终一列。 | `columns` 数量 2–4；`rows` 数量 2–5 |
| 数据与趋势 | `FlipBoardShot`（机场翻牌观察屏） | 6–14s | 重点企业/机构观察清单、多主体关键指标速览、事件状态看板。 | `rows` 数量 2–5；`rows[].entity` ≤ 16 字 |
| 数据与趋势 | `TallyNumberShot`（里程表滚轮大字） | 5.5–11s | 需要单一震撼大数字锤击观众认知的时刻（营收规模、样本量、同比增幅、资金缺口）。 | `caption` ≤ 22 字；`settleFrame` ≤ duration - 60f |
| 数据与趋势 | `HotRankShot`（热榜议题聚焦） | 6–13s | 从热搜榜、政策议题、行业榜单中点出其中最关键的一条并放大热度/数值聚焦。 | `rows` 数量 3–5；`rows[].title` ≤ 20 字 |
| 数据与趋势 | `AxisRescaleShot`（坐标轴爆表重标） | 6–13s | 指标数值突然冲破历史区间上限、被迫重绘坐标轴刻度以凸显极端量级差异的数据冲击段。 | `series` 数量 2–6；`series[].label` ≤ 10 字 |
| 数据与趋势 | `LiveSignalShot`（实时示波刹停） | 6–12s | 价格、舆情热度、交易量或算力负载的高频波动并在异常尖峰处急停锁定分析。 | `samples` 数量 8–24；`peakIndex` 须在 `samples` 索引范围内 |
| 数据与趋势 | `UnitDotsShot`（百点比例重组） | 6–13s | 用「每 100 个人/样本里有 X 个」将抽象百分比转化为直观视觉面积占比的体感数据段。 | `highlightCount` ∈ [1, 100]；`bigNumber` ≤ 10 字 |
| 数据与趋势 | `GaugeReadoutShot`（仪表与滚带读数） | 5.5–11s | 展示单一指标在安全区/警戒区之间的具体落位（支持表盘扫针 dial 与精密刻度滚带 tape 双形态）。 | `label` ≤ 16 字；`statusText` ≤ 14 字 |
| 数据与趋势 | `BarCompareShot`（错峰柱状对比） | 6–13s | 3–6 个主体/年份/方案的同量纲数值柱状对比，支持行业均值基准线与单项高亮突出。 | `bars` 数量 3–6；`bars[].label` ≤ 10 字 |
| 数据与趋势 | `TimelineTravelShot`（时间线穿行急停） | 6–13s | 沿时间刻度快速掠过 3–5 个历史节点并在关键转折日期急停放大拆解。 | `stops` 数量 3–5；`focusIndex` 须在 `stops` 索引范围内 |
| 剖析与结构 | `DepthLayersShot`（深度剖析层叠标尺） | 6–14s | 剥洋葱式深度剖析（表象 → 机制 → 利益结构 → 终局边界），左侧标尺指针随口播逐层下移。 | `layers` 数量 2–4；`layers[].text` ≤ 22 字 |
| 剖析与结构 | `CognitionFlipShot`（认知翻转卡） | 6–12s | 强烈反转观众固有认知（「你以为……」→ 3D 翻面 →「其实……」+ 墨迹角章）。 | `front.statement` ≤ 22 字；`back.statement` ≤ 22 字 |
| 剖析与结构 | `IsoLayersShot`（等轴测图层爆炸） | 6–13s | 仅限软件/协议/商业白盒多层架构（算力/协议/应用）与“不可逆封闭黑盒压平成品”的抽象对比。 | `layers` 数量 3–3；`layers[].name` ≤ 8 字 |
| 剖析与结构 | `FlowNodesShot`（三节点虚线流程图） | 6–14s | 3 步因果传导链（政策吹风 → 渠道抢跑 → 终端反噬）、业务流转或机制闭环推演。 | `nodes` 数量 3–3；`nodes[].title` ≤ 8 字 |
| 剖析与结构 | `RouteMapShot`（点阵地图航线） | 6–14s | 供应链出海、跨境履约、全球市场辐射、地缘流向等带空间跨度的叙事。 | `origin.x` ∈ [0.12, 0.88]；`origin.y` ∈ [0.2, 0.8] |
| 剖析与结构 | `ChipsBurstShot`（标签爆发网格） | 6–12s | 从一堆繁杂变量/概念/噪声中筛选出 2–4 个真正决定胜负的核心关键词（其余压暗）。 | `items` 数量 4–15；`items[]` ≤ 8 字 |
| 剖析与结构 | `InspectorPanelShot`（参数面板实时联动） | 6–13s | 拆解 3 个关键变量（良率/成本/利用率等）拖动后如何撬动左侧核心指标。 | `params` 数量 3–3；`params[].label` ≤ 10 字 |
| 剖析与结构 | `GrowZoomShot`（总览一镜长出详情） | 6–13s | 从 3 个并列阶段/项目总览中点亮中间项并展开下方详情白卡。 | `summaryRows` 数量 3–3；`summaryRows[]` ≤ 12 字 |
| 剖析与结构 | `CascadeTreeShot`（股权穿透层级树） | 6–14s | 股权穿透、母子公司控制链、组织架构或资金流向的自上而下逐层展开。 | `branches` 数量 2–3；`root.title` ≤ 14 字 |
| 剖析与结构 | `RelationHubShot`（利益关联辐射图） | 6–14s | 展示核心主体与多方利益相关者的辐射关联（hub）或多路资金/信源汇流至单一中心（converge）。 | `satellites` 数量 3–5；`center.title` ≤ 14 字 |
| 证据与取证 | `FocusCalloutShot`（黄框标注说明卡） | 6–14s | 编辑部浅色 macOS 窗口展示财报片段、网页截图或文档示意，用明黄框锁定局部并配右侧深色说明卡拆解。 | `callout.title` ≤ 14 字；`callout.detail` ≤ 22 字 |
| 证据与取证 | `EvidenceMetricShot`（数据证据双栏简报） | 6–13s | 左截图框选 + 右平台徽标/大数字滚动/增量胶囊与来源脚注。 | `caption` ≤ 22 字；`sourceFootnote` ≤ 22 字 |
| 证据与取证 | `LoupeZoomShot`（放大镜双站巡检） | 7–14s | 文档窗口上放大镜依次滑移巡检两处异常细节 + 右侧解读卡。 | `stops` 数量 2–2；`stops[].xPct` ∈ [15, 85] |
| 证据与取证 | `ChecklistPaperShot`（胶带核查稿纸） | 6–14s | 事实核查、辟谣清单、投资/避坑自查清单，支持逐行手写打勾（yes）、红叉划掉（no）、马克笔聚焦（pending）并砸下墨迹印章。 | `items` 数量 2–5；`items[].text` ≤ 22 字 |
| 证据与取证 | `PhoneCastShot`（手机弹出解读卡） | 6–13s | 社媒热帖、移动端界面截图配合右侧弹出的重点拆解卡。 | `screenLines` 数量 3–3；`screenLines[]` ≤ 20 字 |
| 证据与取证 | `PromptTypeShot`（指令流式打字卡） | 5.5–11s | 展示 AI 工作流指令、核查口径提问逐字输入并触发执行。 | `promptText` ≤ 22 字 |
| 证据与取证 | `ScanLockShot`（文档扫描锁定） | 6–13s | 在多段公告/合同条款中用扫描线、四角括号或准星定位并锁定其中最可疑的一条。 | `blocks` 数量 3–4；`blocks[].text` ≤ 22 字 |
| 证据与取证 | `ScrollLockShot`（长表滚动刹停） | 6–12s | 在长名单、更新日志或监管处罚记录中快速滚动并急停锁定关键一行。 | `rows` 数量 5–8；`targetIndex` 须在 `rows` 索引范围内 |
| 证据与取证 | `SearchFilterShot`（检索词收敛筛选） | 6–12s | 输入关键词从一批候选案例/文件中迅速筛选并锁定唯一命中目标。 | `candidates` 数量 4–6；`query` ≤ 22 字 |
| 证据与取证 | `FreezeAnnotateShot`（静帧定格圈注） | 6–13s | 对画面静帧或文档截图瞬间定格暂停，手绘圆圈锁定局部细节并弹出右侧解读卡。 | `annotationTitle` ≤ 14 字；`annotationDetail` ≤ 22 字 |
| 证据与取证 | `DocPillsShot`（文档驻留发牌） | 6–14s | 左侧固定原始文档摘要，右侧随口播节拍依次发出 3 条核心要点白卡。 | `pills` 数量 3–3；`docExcerpt` ≤ 22 字 |
| 证据与取证 | `DossierStackShot`（卷宗叠压计数） | 6–14s | 多篇论文、裁判文书或监管文件逐张飞入叠压并递增计数，强化“铁证如山”的体量感。 | `cards` 数量 3–5；`cards[].title` ≤ 22 字 |
| 证据与取证 | `VoiceprintShot`（录音证据声纹） | 6–13s | 呈现电话会议录音、一线访谈原声或客服通话证据的声纹律动与逐字引述。 | `transcript` ≤ 56 字；`highlightWord` 须为 `transcript` 精确子串 |
| 引述与舆论 | `QuoteCiteShot`（权威原话引语卡） | 6–14s | 引述官方公报、CEO 财报电话会原话、权威论文核心判断，并用马克笔+红笔下划线点出关键短语。 | `quote` ≤ 56 字；`highlightWord` 须为 `quote` 精确子串 |
| 引述与舆论 | `PostFeedShot`（推文评论双卡流） | 6–14s | 左右并排呈现两位一线从业者、分析师或正反双方舆论代表性发声，并用马克笔高亮关键句。 | `posts` 数量 1–2；`posts[].content` ≤ 22 字 |
| 引述与舆论 | `NotifyStackShot`（突发通知横幅堆叠） | 6–13s | 还原 24–48 小时内接连爆发的多条市场快讯、研报评级变动、监管函等密集事件流。 | `items` 数量 2–4；`items[].title` ≤ 20 字 |
| 引述与舆论 | `ChatWallShot`（舆论反馈聊天墙） | 6–13s | 多列聊天/评论反馈上下滚动 + 胶带置顶一条核心证言。 | `messages` 数量 3–8；`messages[].text` ≤ 22 字 |
| 引述与舆论 | `TextSwapShot`（文案替换自适应） | 5.5–11s | 演示“简短公关口号 → 补全真实限制前提”的文字替换与容器扩宽（expand），或退格删改重打（retype）暴露口径改口痕迹。 | `beforeText` ≤ 12 字；`afterText` ≤ 22 字 |
| 引述与舆论 | `VersusSlamShot`（左右独立对峙卡） | 6–13s | 正反双方观点对撞、前后方案/版本对比（永久替代已禁用的滑杆拉帘）。 | `left.points` 数量 2–3；`right.points` 数量 2–3 |
| 引述与舆论 | `CardGlitchDemoShot`（卡片故障点名演示） | 6–12s | 依次红标点名“错误做法三宗罪”，随后一键恢复正确标准态。 | `faultLabels` 数量 3–3；`faultLabels[]` ≤ 8 字 |
| 运镜与空间 | `ShowcaseWallShot`（开场网页展示墙） | 5.5–11s | 多页面/多信源案例铺底 + 居中主标题卡压场。 | `tiles` 数量 4–8；`headline` ≤ 14 字 |
| 运镜与空间 | `SlideWallShot`（满屏滑动案例墙） | 6–12s | 多案例横滑铺陈，并拉出一张焦点卡放大 + REC 取景框。 | `wallItems` 数量 3–8；`spotlight.title` ≤ 18 字 |
| 运镜与空间 | `SpatialTourShot`（空间证据巡览） | 6–14s | 3–4 张关联证据卡在空间网格中依次被聚光与光标巡览点亮，末段拉回全景总览。 | `stops` 数量 3–4；`stops[].title` ≤ 14 字 |
| 运镜与空间 | `TabletopDossierShot`（档案桌俯仰揭示） | 6–12s | 整份核心档案板从俯卧视角平稳抬正（tilt）或俯视桌面三卡横掠扎落（drop）。 | `metrics` 数量 2–3；`headline` ≤ 18 字 |
| 运镜与空间 | `PullBackRevealShot`（拉远全局与孤立聚焦） | 6–13s | 从单一震撼指标向后拉远展开完整背景矩阵（reveal），或压暗全局孤立唯一异常项（isolate）。 | `contextItems` 数量 3–4；`focusLabel` ≤ 18 字 |
| 节奏与冲击 | `GlitchTitleShot`（青红像散故障标题） | 4.5–9s | 危机拐点、反面警示、格局震荡的强视觉冲击标题。 | `headline` ≤ 12 字；`subheadline` ≤ 22 字 |
| 节奏与冲击 | `GlyphCutShot`（超大汉字字形开窗） | 5–10s | 单字/双字巨型字形开窗破题，右侧配核心观点白卡。 | `glyph` ≥ 1 字；`glyph` ≤ 2 字 |
| 节奏与冲击 | `FilmLeakShot`（胶片漏光情绪卡） | 5–10s | 历史回望、深度人物/行业沉淀情绪停顿段。 | `headline` ≤ 16 字 |
| 节奏与冲击 | `ImpactSlamShot`（连续砸入计数） | 5.5–12s | 多张监管罚单、连续亏损记录或负面事件接连砸入屏幕，同时右上角累计跳字加码。 | `hits` 数量 2–3；`hits[].headline` ≤ 18 字 |
| 节奏与冲击 | `FlashCropsShot`（三级闪切递进推近） | 5–10s | 对同一核心证据做三段硬切递进放大（全景 → 关键段 → 核心词），支持快门白闪（flash）或硬跳切（jump）。 | `stages` 数量 3–3；`stages[].text` ≤ 22 字 |
| 节奏与冲击 | `SplitPanelsShot`（多格并行分镜墙） | 5.5–12s | 同步展现三方博弈视角（diag3 斜标三列）或四地/四线同时发生的并行蒙太奇（quad4 四宫格）。 | `panels` 数量 3–4；`panels[].title` ≤ 14 字 |
| 章节与收尾 | `HeroRevealShot`（光线揭示章节大字） | 5–10s | 大幕转场章节卡、开篇硬核核心提问、强转折破题页（自带 hideHeader 全画幅居中构图）。 | `headline` ≤ 14 字；`subheadline` ≤ 22 字 |
| 章节与收尾 | `RulerChapterShot`（时间标尺章节导航） | 5–10s | 顶部「事件 · SHIJIAN TIMELINE」时间标尺定位当前章节进度 + 下方本章导语卡。 | `chapters` 数量 3–5；`chapters[]` ≤ 10 字 |
| 章节与收尾 | `TitleDemoteShot`（标题降格长出正文） | 6–13s | 章节大标题居中亮相一拍后平滑收缩为左上角节标签，紧接着在下方长出本章核心要点卡。 | `bigTitle` ≤ 14 字；`bodyPoints` 数量 2–3 |
| 章节与收尾 | `EditorialListShot`（编辑部步骤白卡列） | 6–14s | 清晰有序的 3 步法、三要点拆解；当前讲到的白卡亮起明黄边框，已讲完的自动打绿勾。 | `items` 数量 2–4；`items[].title` ≤ 18 字 |
| 章节与收尾 | `MarkerStatementShot`（手绘马克笔金句） | 6–12s | 整集收尾定格金句、核心洞察点题（手绘黄圈 + 斜切马克笔反黑高亮 + 可选角章）。 | `lines` 数量 1–2；`lines[].text` ≤ 16 字 |
| 章节与收尾 | `LogoEquationShot`（要素等式收尾） | 6–12s | 用 [要素 A] + [要素 B] = [终局结果] 收敛整段论证或全片终局判断。 | `leftTerms` 数量 2–2；`leftTerms[].label` ≤ 8 字 |
| 章节与收尾 | `ShuffleCardsShot`（格局重排洗牌卡） | 6–13s | 表现“旧时代护城河全部失效划掉，新格局赢家翻出接管舞台”的宏观转折。 | `oldCards` 数量 2–4；`oldCards[]` ≤ 8 字 |
| 章节与收尾 | `BoardingPassShot`（登机牌迁移卡） | 5.5–11s | 表现“从旧战场 → 新市场 / 出海迁移 / 范式跃迁”的登机牌隐喻。 | `fromLabel` ≤ 10 字；`toLabel` ≤ 10 字 |
| 章节与收尾 | `LuggageTagShot`（挂绳吊牌三联卡） | 6–12s | 三枚并列核心标签、三条核心底牌或三大风险提示垂挂入场。 | `tags` 数量 3–3；`tags[].title` ≤ 10 字 |
| 章节与收尾 | `DynamicIslandShot`（灵动岛品牌名片条） | 4.5–9s | 频道导流、关注引导或片尾轻量名片弹出。 | `islandTitle` ≤ 14 字；`islandSubtitle` ≤ 22 字 |
| 章节与收尾 | `BrandSignOutroShot`（品牌拼装片尾签名） | 4.5–8s | 全片收尾「事件」品牌片尾 Logo 动画定格，衔接片尾 2.0s BGM 呼吸留白。 | `tagline` ≤ 18 字 |
| 章节与收尾 | `PushStackBridgeShot`（底推换章过场） | 4.5–9s | 上一章结论卡被下一章全幅编辑部白卡从底边物理推入顶出，完成硬核转折换章。 | `prevTitle` ≤ 16 字；`nextTitle` ≤ 16 字 |
| 章节与收尾 | `IrisMatchBridgeShot`（圆心光圈换章） | 4.5–9s | 由一个中心核心数字圆环平滑扩张成下一章的核心论点大卡，强化数据到结论的语义衔接。 | `ringMetric` ≤ 10 字；`headline` ≤ 16 字 |
| 章节与收尾 | `LineCarryBridgeShot`（线条接力换章） | 4.5–9s | 顶部进度线条从旧话题延伸并顺势拐角围出下一章白卡边框，实现无硬切的平滑因果承接。 | `fromLabel` ≤ 12 字；`toLabel` ≤ 12 字 |
| 章节与收尾 | `PortalBridgeShot`（开窗穿越换章） | 4.5–9s | 通过深色卡片展开（card）或巨型章节字形穿越（glyph）揭出下一章核心论点。 | `portalGlyph` ≤ 2 字；`headline` ≤ 16 字 |
| 转场 | `WhipCutTransition`（甩镜遮挡转场） | 0.5–1s | 跨骑在两个镜头硬切点上的编辑部高速横扫遮挡卡，在 cutFrame 峰值帧盖住下方换景。 | `duration` ∈ [8, 45] |
| 转场 | `LightBurnTransition`（漏光聚光烧切转场） | 0.5–1s | 用暖色漏光（leak）或角落聚光（spotlight）在峰值帧吞掉接缝，适合情绪过渡或时间跨度切换。 | `duration` ∈ [8, 45] |
| 转场 | `GlitchTearTransition`（故障撕裂转场） | 0.4–0.8s | 危机揭露、反转打脸或突发暴雷瞬间的条带故障撕裂硬切。 | `duration` ∈ [8, 36] |
| 转场 | `PanelWipeTransition`（双门百叶窗擦除转场） | 0.6–1s | 大幕结构切换时的对开门合拢再打开（barn）或百叶窗切条（blinds）几何擦除。 | `duration` ∈ [10, 45] |
| 原语 | `MarkerStroke`（手绘马克笔标注原语） | 3–10s | 给关键词叠加手绘马克笔反黑高亮（highlight）、椭圆圈（circle）、下划线（underline）或红笔斜划删除线（strike）。 | — |
| 原语 | `InkStamp`（墨迹圆章原语） | 3–10s | 带墨迹缺口的双环圆章（如「已核实」「认知×2」「记住这句」），砸下后 6 帧阻尼归零微震。 | — |
| 原语 | `SheenSweep`（卡面单次扫光原语） | 2–6s | 数字落定或核心结论卡揭晓瞬间，在卡片表面掠过一道 38° 单次高光扫带提升质感。 | — |
| 原语 | `TextReveal`（逐词模糊揭示原语） | 2–8s | 标题或金句按词/短块错峰上浮、淡入并从柔焦收敛至完全锐利，落定后零模糊残留。 | — |
