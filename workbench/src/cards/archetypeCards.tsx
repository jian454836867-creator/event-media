import React from "react";
import {
  BoardingPassShot,
  BrandSignOutroShot,
  CardGlitchDemoShot,
  ChatWallShot,
  ChecklistPaperShot,
  ChipsBurstShot,
  CognitionFlipShot,
  DepthLayersShot,
  DivergeCurveShot,
  DropCurveShot,
  DynamicIslandShot,
  EditorialListShot,
  EvidenceMetricShot,
  FilmLeakShot,
  FlipBoardShot,
  FlowNodesShot,
  FocusCalloutShot,
  GlitchTitleShot,
  GlyphCutShot,
  GrowZoomShot,
  HeroRevealShot,
  HotRankShot,
  InspectorPanelShot,
  IsoLayersShot,
  LogoEquationShot,
  LoupeZoomShot,
  LuggageTagShot,
  MarkerStatementShot,
  MatrixGridShot,
  NotifyStackShot,
  PhoneCastShot,
  PostFeedShot,
  PromptTypeShot,
  QuoteCiteShot,
  RouteMapShot,
  RulerChapterShot,
  ShowcaseWallShot,
  ShuffleCardsShot,
  SlideWallShot,
  TallyNumberShot,
  TextSwapShot,
} from "@lib/archetypes";
import type { ArchetypeThemePreset } from "@lib/themeTokens";
import type { CardDef, PropField } from "./types";

const THEME_OPTIONS = [
  { value: "light-ui", label: "编辑部浅色 UI（默认）" },
  { value: "cut-desk", label: "剪辑台暖黑 · cut-desk" },
  { value: "renzhi", label: "认知暗金 · renzhi" },
  { value: "xuge", label: "深蓝极光 · xuge" },
  { value: "zhangfei", label: "信息台字墙 · zhangfei" },
];

const commonSchema = (defaultEyebrow: string, defaultTitle: string, defaultSource = "公开资料与财报整理"): PropField[] => [
  { type: "select", key: "theme", label: "视觉皮肤", default: "light-ui", options: THEME_OPTIONS },
  { type: "text", key: "eyebrow", label: "眉头标签", default: defaultEyebrow },
  { type: "text", key: "title", label: "主标题", default: defaultTitle },
  { type: "text", key: "wallPrimary", label: "背景字墙中文", default: "事件" },
  { type: "text", key: "wallSecondary", label: "背景字墙英文", default: "SHIJIAN" },
  { type: "text", key: "source", label: "底部信源", default: defaultSource },
];

interface CommonProps {
  theme?: string;
  eyebrow?: string;
  title?: string;
  wallPrimary?: string;
  wallSecondary?: string;
  source?: string;
  duration?: number;
}

const baseOf = (p: CommonProps, shotId: string, fallbackEyebrow: string, fallbackTitle: string) => ({
  shotId,
  role: "mechanism_canvas" as const,
  duration: Number(p.duration) || 150,
  theme: (p.theme as ArchetypeThemePreset) || "light-ui",
  header: {
    eyebrow: p.eyebrow ?? fallbackEyebrow,
    title: p.title ?? fallbackTitle,
  },
  background: {
    mode: "canvas_grid" as const,
    wallPrimary: p.wallPrimary || "事件",
    wallSecondary: p.wallSecondary || "SHIJIAN",
  },
  source: p.source ? { source: p.source, date: "2026" } : undefined,
});

const wrap = (
  id: string,
  name: string,
  nameEn: string,
  summary: string,
  defaultEyebrow: string,
  defaultTitle: string,
  render: (p: CommonProps) => React.ReactElement,
): CardDef => ({
  id: `arch-${id}`,
  name,
  nameEn,
  category: "编辑部母版",
  durationInFrames: 150,
  durationProp: "duration",
  accent: "#FFCC00",
  summary,
  schema: commonSchema(defaultEyebrow, defaultTitle),
  component: (rawProps) => render(rawProps as CommonProps),
});

/**
 * 22 大「编辑部浅色 UI」全新原生 Remotion 受控叙事母版（默认事件 / SHIJIAN 品牌字墙）
 */
export const ARCHETYPE_CARDS: CardDef[] = [
  wrap("drop-curve", "衰减留存曲线", "Drop Curve", "【适用】留存陡降/指标下滑归因｜【规范】2–3 个数据点，标签≤12字｜【禁忌】禁超5点、禁归因框与首点重合", "RETENTION", "观众留存陡降曲线与归因区间", (p) => (
    <DropCurveShot
      {...baseOf(p, "WB_DROPCURVE", "RETENTION", "观众留存陡降曲线与归因区间")}
      chartTitle={p.title || "观众留存曲线"}
      note="标出节点为真实数据"
      span={20}
      points={[
        { x: 2, y: 61, label: "2 秒跳出 39%", hot: true, revealFrame: 20 },
        { x: 5, y: 32, label: "5 秒完播 32%", revealFrame: 34 },
      ]}
      avgLine={{ x: 16.4, label: "平均只看 16.4 秒", revealFrame: 46 }}
      blameZone={{ x0: 0, x1: 3, label: "前 3 秒未直接开口", revealFrame: 56 }}
    />
  )),
  wrap("diverge-curve", "窗口期分叉曲线", "Diverge Curve", "【适用】窗口期后两条路线命运分叉｜【规范】分支标题≤6字、副标≤10字｜【禁忌】禁用于3条以上曲线", "WINDOW", "红利窗口期后的红绿分叉走势", (p) => (
    <DivergeCurveShot
      {...baseOf(p, "WB_DIVERGE", "WINDOW", "红利窗口期后的红绿分叉走势")}
      windowLabel="红利窗口期"
      upperBranch={{ label: "建立壁垒", sublabel: "复利持续走高", revealFrame: 34 }}
      lowerBranch={{ label: "盲目跟风", sublabel: "同质化内卷滑坡", revealFrame: 44 }}
    />
  )),
  wrap("matrix-grid", "多列矩阵对照表", "Matrix Grid", "【适用】3列以上多周期/多主体横评｜【规范】2–4列×3–4行，仅高亮1列｜【禁忌】禁超5列或单格长段", "MATRIX", "三个周期核心要素矩阵对照", (p) => (
    <MatrixGridShot
      {...baseOf(p, "WB_MATRIX", "MATRIX", "三个周期核心要素矩阵对照")}
      columns={[
        { heading: "2009", subheading: "早期电商" },
        { heading: "2018", subheading: "短视频红利" },
        { heading: "2026", subheading: "AI 内容工业", highlighted: true },
      ]}
      rows={[
        { label: "入场门槛", cells: ["货源与物流", "拍摄与剪辑", "审美与洞察"], revealFrame: 12 },
        { label: "生产效率", cells: ["人工上架", "团队周更", "单人日更"], revealFrame: 26 },
        { label: "核心壁垒", cells: ["供应链", "账号矩阵", "证据与观点"], revealFrame: 40 },
      ]}
    />
  )),
  wrap("flip-board", "机场翻牌观察屏", "Flip Board", "【适用】企业/项目关键信号观察看板｜【规范】3–4行，主体≤12字、信号≤10字｜【禁忌】禁填超长全称", "WATCHLIST", "重点主体关键信号翻牌观察", (p) => (
    <FlipBoardShot
      {...baseOf(p, "WB_BOARD", "WATCHLIST", "重点主体关键信号翻牌观察")}
      boardTitle="重点观察清单"
      rows={[
        { entity: "ALPHA CORP", category: "云基础设施", signal: "CAPEX +68%", status: "已确认", statusTone: "accent", revealFrame: 10 },
        { entity: "BETA LABS", category: "端侧芯片", signal: "良率突破 85%", status: "达标", statusTone: "positive", revealFrame: 24 },
        { entity: "GAMMA LOG", category: "跨境履约", signal: "时效压缩 40%", status: "预警", statusTone: "danger", revealFrame: 38 },
      ]}
    />
  )),
  wrap("focus-callout", "黄框标注说明卡", "Focus Callout", "【适用】截图/财报局部黄框+旁白拆解｜【规范】标题≤10字、说明≤28字｜【禁忌】禁替代EvidenceShot长论文取证", "DOCUMENT", "财报附注关键条款定位", (p) => (
    <FocusCalloutShot
      {...baseOf(p, "WB_FOCUS", "DOCUMENT", "财报附注关键条款定位")}
      windowTitle="2026 年度财报 · 第 42 页"
      focusBox={{ xPct: 12, yPct: 38, wPct: 76, hPct: 26, revealFrame: 16 }}
      callout={{ iconText: "注", title: "口径变更隐蔽点", detail: "应收账款坏账计提比例下调直接推高了账面净利", revealFrame: 24 }}
    />
  )),
  wrap("depth-layers", "深度剖析层叠标尺", "Depth Layers", "【适用】表象→机制→底层逐层下钻｜【规范】3–4层，每层≤20字且递增入场｜【禁忌】禁超5层或间隔<12f", "DEEP DIVE", "往下多想一层拆解事件本质", (p) => (
    <DepthLayersShot
      {...baseOf(p, "WB_DEPTH", "DEEP DIVE", "往下多想一层拆解事件本质")}
      layers={[
        { indexLabel: "01", text: "看到的只是价格战与流量波动", revealFrame: 8 },
        { indexLabel: "02", text: "底层是供应链周转与分发权重", revealFrame: 24 },
        { indexLabel: "03", text: "毛利结构决定谁能扛过补贴周期", revealFrame: 42 },
        { indexLabel: "04", text: "决定格局的是不可复制的交付能力", revealFrame: 60 },
      ]}
    />
  )),
  wrap("cognition-flip", "认知翻转卡", "Cognition Flip", "【适用】「你以为→其实」认知反转｜【规范】文案≤18字，抽帧避90°死点｜【禁忌】preserve-3d容器禁挂filter/opacity", "REFRAME", "穿透表象看真正护城河", (p) => (
    <CognitionFlipShot
      {...baseOf(p, "WB_FLIP", "REFRAME", "穿透表象看真正护城河")}
      front={{ kicker: "你以为", statement: "决定胜负的是技术参数领先" }}
      back={{ kicker: "其实", statement: "成本结构与生态锁定才是护城河", highlightWord: "成本结构" }}
      flipStartFrame={40}
      flipDurationFrames={18}
      stamp={{ text: "认知×2", subtext: "INSIGHT", revealFrame: 66 }}
    />
  )),
  wrap("quote-cite", "权威原话引语卡", "Quote Cite", "【适用】官方/论文/高管原话划词引述｜【规范】正文20–56字，高亮词互不重叠｜【禁忌】严禁编造或超65字", "STATEMENT", "权威公开原话核心引述", (p) => (
    <QuoteCiteShot
      {...baseOf(p, "WB_QUOTE", "STATEMENT", "权威公开原话核心引述")}
      quote="人工智能不应成为少数巨头的专属壁垒，而应当成为普惠全社会的基础设施。"
      highlightWord="基础设施"
      underlineWord="普惠全社会"
      markFrame={32}
      speaker="联合声明原文"
      roleTitle="国际数字经济峰会"
      citationTag="COMMUNIQUÉ 2026"
    />
  )),
  wrap("hot-rank", "热榜议题聚焦", "Hot Rank", "【适用】热搜/议题榜单选中一项聚焦｜【规范】4–5条，单条≤18字，统一单位｜【禁忌】禁超5条或混用量纲", "TRENDING", "焦点议题热度榜选中聚焦", (p) => (
    <HotRankShot
      {...baseOf(p, "WB_HOTRANK", "TRENDING", "焦点议题热度榜选中聚焦")}
      unit="万热度"
      focusIndex={1}
      focusFrame={34}
      footnote="DATA · PUBLIC TREND INDEX 2026"
      rows={[
        { rank: 1, title: "全球算力能耗突破临界点", value: 820 },
        { rank: 2, title: "AI 普惠倡议正式落地执行", value: 1460 },
        { rank: 3, title: "跨境数据合规新规正式生效", value: 640 },
        { rank: 4, title: "开源模型首次追平闭源旗舰", value: 590 },
      ]}
    />
  )),
  wrap("checklist-paper", "胶带核查稿纸", "Checklist Paper", "【适用】事实核查/辟谣/避坑自查清单｜【规范】3–4条，每条≤18字，末条后盖章｜【禁忌】禁超5条或外加旋转", "FACT CHECK", "四项核心传闻交叉核查结果", (p) => (
    <ChecklistPaperShot
      {...baseOf(p, "WB_CHECKLIST", "FACT CHECK", "四项核心传闻交叉核查结果")}
      sheetTitle="关键事实核查清单"
      sheetTag="DOSSIER · P.01"
      items={[
        { text: "官方年报原始数据已交叉比对", state: "yes", markFrame: 16, meta: "STEP 1" },
        { text: "网传全员降薪无公开信源佐证", state: "no", markFrame: 32, meta: "STEP 2" },
        { text: "三家独立机构测算口径完全一致", state: "yes", markFrame: 48, meta: "STEP 3" },
        { text: "得出可验证的前瞻观察指标", state: "pending", markFrame: 64, meta: "STEP 4" },
      ]}
      stamp={{ text: "已核实", subtext: "VERIFIED", revealFrame: 76, tone: "danger" }}
    />
  )),
  wrap("marker-statement", "手绘马克笔金句", "Marker Statement", "【适用】片尾定格金句/核心洞察点题｜【规范】2行每行≤12字，留屏≥4.2s｜【禁忌】禁超3行或markWord非子串", "VERDICT", "终局核心结论", (p) => (
    <MarkerStatementShot
      {...baseOf(p, "WB_MARKER", "VERDICT", "终局核心结论")}
      hideHeader
      badgeLabel="NOTE · 核心结论"
      lines={[
        { text: "工具只决定下限", revealFrame: 6, markWord: "下限", markKind: "circle", markFrame: 22, subtext: "TOOLS ONLY SET THE FLOOR." },
        { text: "证据与洞察决定上限", revealFrame: 28, markWord: "证据与洞察", markKind: "highlight", markFrame: 44 },
      ]}
      stamp={{ text: "记住这句", subtext: "TAKEAWAY", revealFrame: 62 }}
    />
  )),
  wrap("hero-reveal", "光线揭示章节大字", "Hero Reveal", "【适用】大幕转场章节卡/核心提问｜【规范】主标≤12字、副标≤22字，留屏≥3.5s｜【禁忌】禁长段换行或替S01实拍钩子", "CHAPTER 01", "先看底层账本再下结论", (p) => (
    <HeroRevealShot
      {...baseOf(p, "WB_HERO", "CHAPTER 01", "先看底层账本再下结论")}
      badge={p.eyebrow || "CHAPTER 01"}
      headline={p.title || "先看底层账本再下结论"}
      highlightWord="底层账本"
      subheadline="剥离公关修辞后的真实财务水位"
      serifNote="Read the ledger first."
    />
  )),
  wrap("tally-number", "里程表滚轮大字", "Tally Number", "【适用】单一震撼核心数字+同比增量｜【规范】前40%落定，说明≤18字，留屏≥3.5s｜【禁忌】禁同屏堆多数字", "SCALE", "核心样本覆盖规模", (p) => (
    <TallyNumberShot
      {...baseOf(p, "WB_TALLY", "SCALE", "核心样本覆盖规模")}
      value={10.3}
      decimals={1}
      suffix="+"
      unit="万"
      caption="跨周期追踪的有效公开样本数"
      kickerEn="VERIFIED DATASET"
      deltaBadge="↑ 同比扩增 68%"
      settleFrame={42}
    />
  )),
  wrap("editorial-list", "编辑部步骤白卡列", "Editorial List", "【适用】3–4步方法论/要点有序拆解｜【规范】3–4条，标题≤16字、说明≤24字｜【禁忌】禁超4条或塞多行长段", "BREAKDOWN", "拆解事件的三道核心步骤", (p) => (
    <EditorialListShot
      {...baseOf(p, "WB_LIST", "BREAKDOWN", "拆解事件的三道核心步骤")}
      listTag="EDITORIAL · STEP BY STEP"
      items={[
        { title: "锁定原始公告与披露口径", detail: "对照历年财报附注确认统计范围是否一致", revealFrame: 8 },
        { title: "还原真实现金流与毛利结构", detail: "剔除一次性政府补贴与非经常性损益干扰", revealFrame: 34 },
        { title: "交叉比对同行与供应链反馈", detail: "验证产能利用率与终端渠道真实动销水位", revealFrame: 60 },
      ]}
    />
  )),
  wrap("iso-layers", "等轴测图层爆炸", "Iso Layers", "【适用】多层解耦架构 vs 黑盒压平对比｜【规范】固定3层，层名≤6字｜【禁忌】禁非3层或右栏塞长段文字", "ARCHITECTURE", "可拆解多层结构与黑盒成品对比", (p) => (
    <IsoLayersShot
      {...baseOf(p, "WB_ISOLAYERS", "ARCHITECTURE", "可拆解多层结构与黑盒成品对比")}
      leftTitle="三层解耦架构"
      layers={[
        { name: "底层算力层", tag: "INFRA", tone: "info" },
        { name: "模型协议层", tag: "PROTOCOL", tone: "accent" },
        { name: "场景交付层", tag: "DELIVERY", tone: "positive" },
      ]}
      rightTitle="黑盒压平输出"
      flatLabel="不可逆 · 无法审计"
      explodeFrame={12}
    />
  )),
  wrap("flow-nodes", "三节点虚线流程图", "Flow Nodes", "【适用】3步因果传导链/机制推演｜【规范】固定3节点，标题≤6字、连线标≤6字｜【禁忌】禁4步以上长流程", "PIPELINE", "事件从触发到发酵的传导链条", (p) => (
    <FlowNodesShot
      {...baseOf(p, "WB_FLOW", "PIPELINE", "事件从触发到发酵的传导链条")}
      nodes={[
        { badge: "STEP 01", title: "政策吹风", subtitle: "行业协会发布初步征求意见稿", revealFrame: 6 },
        { badge: "STEP 02", title: "渠道抢跑", subtitle: "下游经销商集中备货推高报价", revealFrame: 26 },
        { badge: "STEP 03", title: "终端反噬", subtitle: "需求透支引发二季度库存积压", revealFrame: 46 },
      ]}
      linkLabels={["预期放大", "库存传导"]}
      takeawayPill="核心矛盾：短期抢跑透支了真实需求"
    />
  )),
  wrap("chips-burst", "标签爆发网格", "Chips Burst", "【适用】繁杂变量中筛出2–4个核心词｜【规范】8–12词每词≤5字，高亮2–4个｜【禁忌】禁超16词或全部高亮", "KEYWORDS", "高频出现的十二个核心变量", (p) => (
    <ChipsBurstShot
      {...baseOf(p, "WB_CHIPS", "KEYWORDS", "高频出现的十二个核心变量")}
      items={["毛利率", "现金流", "周转率", "市占率", "良率", "产能", "补贴", "关税", "渠道", "复购", "研发", "合规"]}
      highlighted={["现金流", "良率", "合规"]}
      columns={4}
      highlightFrame={30}
    />
  )),
  wrap("route-map", "点阵地图航线", "Route Map", "【适用】跨境履约/供应链出海路径示意｜【规范】1–3终点，坐标0.14..0.86防贴边｜【禁忌】禁当精确测绘地图或终点过近", "GLOBAL ROUTE", "供应链出海两条核心履约路径", (p) => (
    <RouteMapShot
      {...baseOf(p, "WB_ROUTE", "GLOBAL ROUTE", "供应链出海两条核心履约路径")}
      origin={{ x: 0.18, y: 0.68, city: "深圳制造端" }}
      destinations={[
        { x: 0.58, y: 0.36, city: "欧洲仓", tag: "直达 13 天", revealFrame: 12 },
        { x: 0.84, y: 0.62, city: "北美市场", tag: "份额 +42%", revealFrame: 32 },
      ]}
    />
  )),
  wrap("notify-stack", "突发通知横幅堆叠", "Notify Stack", "【适用】24–48h突发快讯/监管函连发｜【规范】3–4条，仅1条highlight｜【禁忌】禁超4条或全条高亮", "BREAKING", "四十八小时内密集落地的三条信号", (p) => (
    <NotifyStackShot
      {...baseOf(p, "WB_NOTIFY", "BREAKING", "四十八小时内密集落地的三条信号")}
      items={[
        { app: "快讯", icon: "⚡", title: "财报电话会突发下调全年指引", body: "盘后股价 15 分钟内快速跳水 12%", revealFrame: 8 },
        { app: "研报", icon: "📊", title: "三家机构同步下调评级至中性", body: "核心分歧直指渠道库存周转天数", revealFrame: 26 },
        { app: "监管", icon: "🏛", title: "交易所发出年报问询函", body: "要求 48 小时内补充披露真实收入口径", revealFrame: 44, highlight: true },
      ]}
    />
  )),
  wrap("post-feed", "推文评论双卡流", "Post Feed", "【适用】两位从业者/舆论观点并排对比｜【规范】1–2条，正文≤42字，须有真实信源｜【禁忌】禁伪造名人言论或超50字", "VOICES", "一线从业者与分析师公开表态", (p) => (
    <PostFeedShot
      {...baseOf(p, "WB_POST", "VOICES", "一线从业者与分析师公开表态")}
      posts={[
        {
          author: "陈工",
          handle: "@supply_chain_cn",
          avatarChar: "陈",
          content: "上游电芯报价已经连续六周横盘，所谓降本一半靠的是压缩包装与质检。",
          highlightWord: "连续六周横盘",
          metricLabel: "1.8 万赞 · 420 万阅读",
          revealFrame: 8,
        },
        {
          author: "林研究员",
          handle: "@macro_desk",
          avatarChar: "林",
          avatarColor: "#E5484D",
          content: "看懂这份年报只需要盯住经营性现金流净额，它比利润表诚实十倍。",
          highlightWord: "经营性现金流净额",
          metricLabel: "9,600 赞 · 210 万阅读",
          revealFrame: 24,
        },
      ]}
    />
  )),
  wrap("logo-equation", "要素等式收尾", "Logo Equation", "【适用】[A]+[B]=[结果] 终局逻辑收敛｜【规范】要素≤6字、副标≤10字，留屏≥3.5s｜【禁忌】禁塞长段解释", "FORMULA", "真正跑通商业闭环的两个前提", (p) => (
    <LogoEquationShot
      {...baseOf(p, "WB_EQUATION", "FORMULA", "真正跑通商业闭环的两个前提")}
      leftTerms={[
        { label: "常压良率", sublabel: "产线直通率 > 85%", revealFrame: 8 },
        { label: "正向现金流", sublabel: "脱离补贴可自转", revealFrame: 24 },
      ]}
      resultTerm={{ label: "真实护城河", sublabel: "穿越周期的交付力", revealFrame: 42 }}
      takeaway="不看实验室峰值海报，只看良率与现金流。"
    />
  )),
  wrap("shuffle-cards", "格局重排洗牌卡", "Shuffle Cards", "【适用】旧护城河失效→新赢家翻牌｜【规范】旧卡3–4张每张≤6字，赢家标题≤12字｜【禁忌】禁超4张旧卡", "RESHAPE", "旧护城河失效后的行业格局重排", (p) => (
    <ShuffleCardsShot
      {...baseOf(p, "WB_SHUFFLE", "RESHAPE", "旧护城河失效后的行业格局重排")}
      oldCards={["信息差壁垒", "渠道压货", "补贴换量", "概念包装"]}
      winner={{ badge: "NEW WINNER", title: "硬核证据与交付效率", subtitle: "透明时代唯一能长期沉淀的资产" }}
      revealWinnerFrame={34}
    />
  )),
  wrap("showcase-wall", "开场网页展示墙", "Showcase Wall", "【适用】多页面/案例铺底+主标压场｜【规范】最多8格，主标≤12字｜【禁忌】禁格子内塞长段正文", "SHOWCASE", "全网案例一屏总览", (p) => (
    <ShowcaseWallShot
      {...baseOf(p, "WB_SHOWCASE", "SHOWCASE", "全网案例一屏总览")}
      tiles={[
        { label: "年报披露", tag: "PDF · P14" },
        { label: "财报电话会", tag: "TRANSCRIPT" },
        { label: "海关数据", tag: "EXPORT" },
        { label: "产线调研", tag: "FIELD" },
        { label: "渠道访谈", tag: "INTERVIEW" },
        { label: "监管问询", tag: "FILING" },
        { label: "同行对标", tag: "BENCHMARK" },
        { label: "历史复盘", tag: "ARCHIVE" },
      ]}
      headline={p.title || "八组原始信源交叉核验"}
      subheadline="剥离公关修辞，还原事件全貌"
    />
  )),
  wrap("slide-wall", "满屏滑动案例墙", "Slide Wall", "【适用】多案例横滑+焦点拉前放大｜【规范】背景4–6卡，焦点标题≤16字｜【禁忌】禁焦点卡遮挡底栏", "CASES", "高频样本横向巡览与聚焦", (p) => (
    <SlideWallShot
      {...baseOf(p, "WB_SLIDEWALL", "CASES", "高频样本横向巡览与聚焦")}
      wallItems={[
        { title: "样本 A · 新能源", metric: "+42%" },
        { title: "样本 B · 半导体", metric: "+68%" },
        { title: "样本 C · 跨境仓", metric: "-19%" },
        { title: "样本 D · 端侧 AI", metric: "+85%" },
        { title: "样本 E · 消费电子", metric: "-12%" },
        { title: "样本 F · 云基建", metric: "+54%" },
      ]}
      spotlight={{ tag: "焦点样本", title: "资本开支增速创三年新高", metric: "CAPEX +68.4%", revealFrame: 16 }}
    />
  )),
  wrap("chat-wall", "舆论反馈聊天墙", "Chat Wall", "【适用】多方聊天/评论滚动+胶带置顶｜【规范】背景4条，置顶≤36字｜【禁忌】禁编造未核实聊天记录", "FEEDBACK", "一线真实声音与核心反馈", (p) => (
    <ChatWallShot
      {...baseOf(p, "WB_CHATWALL", "FEEDBACK", "一线真实声音与核心反馈")}
      messages={[
        { sender: "华东经销商", text: "二季度压货明显比去年重" },
        { sender: "产线主管", text: "夜班排产已经连续两周减半" },
        { sender: "券商研究员", text: "重点看经营性现金流净额" },
        { sender: "海外买手", text: "欧洲仓直发时效压到了两周内" },
      ]}
      featured={{ tag: "核心证言", sender: "一线供应链负责人", text: "真正决定生死的不是发布会参数，而是常压量产良率能不能稳在 85% 以上。", revealFrame: 16 }}
    />
  )),
  wrap("glyph-cut", "超大汉字字形开窗", "Glyph Cut", "【适用】单字/双字强冲击破题开窗｜【规范】glyph限1–2字，右侧≤22字｜【禁忌】禁填3字以上破坏开窗比例", "FOCUS", "一字定调核心矛盾", (p) => (
    <GlyphCutShot
      {...baseOf(p, "WB_GLYPHCUT", "FOCUS", "一字定调核心矛盾")}
      glyph="破"
      kicker="EVENT · KEYWORD"
      caption={p.title || "击穿表面繁荣，直指底层账本"}
    />
  )),
  wrap("glitch-title", "青红像散故障标题", "Glitch Title", "【适用】反面警示/危机拐点强冲击｜【规范】主标≤8字，18f后阻尼定格｜【禁忌】禁持续无限抖动", "ALERT", "洗牌时刻", (p) => (
    <GlitchTitleShot
      {...baseOf(p, "WB_GLITCH", "ALERT", "洗牌时刻")}
      signalKicker=">> SIGNAL · TURNING POINT"
      headline="大洗牌"
      subheadline="旧逻辑失效，新周期正式开启"
    />
  )),
  wrap("film-leak", "胶片漏光情绪卡", "Film Leak", "【适用】深度人物/历史回望情绪停顿｜【规范】主标≤14字，配英文衬线｜【禁忌】禁用于密集数据段", "REEL", "时间会过滤一切噪音", (p) => (
    <FilmLeakShot
      {...baseOf(p, "WB_LEAK", "REEL", "时间会过滤一切噪音")}
      reelLabel="REEL 07 · CHAPTER IV"
      headline={p.title || "时间会过滤掉所有噪音"}
      subheadline="Only verified facts survive the cycle."
    />
  )),
  wrap("evidence-metric", "数据证据双栏简报", "Evidence Metric", "【适用】左截图框选+右平台大数字｜【规范】单数字+明确脚注｜【禁忌】禁替代EvidenceShot长论文精确高亮", "METRIC", "公开平台核心数据核验", (p) => (
    <EvidenceMetricShot
      {...baseOf(p, "WB_EV_METRIC", "METRIC", "公开平台核心数据核验")}
      platform="公开财报"
      value={14.6}
      decimals={1}
      unit="亿元"
      caption="单季度经营性现金流净流出"
      deltaBadge="↑ 同比扩大 38%"
      sourceFootnote="SOURCE · ANNUAL REPORT 2026 P.42"
    />
  )),
  wrap("loupe-zoom", "放大镜双站巡检", "Loupe Zoom", "【适用】窗口文档内两处局部依次巡检｜【规范】固定2站，说明≤24字｜【禁忌】禁坐标超出15..85%", "INSPECT", "财报附注两处异常细节", (p) => (
    <LoupeZoomShot
      {...baseOf(p, "WB_LOUPE", "INSPECT", "财报附注两处异常细节")}
      windowTitle="2026 年度报告 · 财务附注"
      stops={[
        { title: "应收账款激增", detail: "账期超过一年的应收款项同比翻倍", xPct: 38, yPct: 44 },
        { title: "研发资本化抬高", detail: "部分常规维护支出被计入无形资产", xPct: 62, yPct: 72 },
      ]}
      switchFrame={48}
    />
  )),
  wrap("phone-cast", "手机弹出解读卡", "Phone Cast", "【适用】移动端截图/社媒热帖重点拆解｜【规范】屏内3短条，右卡≤26字｜【禁忌】禁塞密集长表格", "MOBILE", "热搜背后被忽略的关键细节", (p) => (
    <PhoneCastShot
      {...baseOf(p, "WB_PHONECAST", "MOBILE", "热搜背后被忽略的关键细节")}
      appName="事件速览"
      screenLines={["热搜第一：全网转发破百万", "关键细节：原文附注被截图裁掉", "后续回应：官方悄然修改措辞"]}
      popCard={{ badge: "KEY DETAIL", title: "被裁掉的那一行附注", detail: "原文明确标注该测试仅在 60°C 实验室恒温箱条件下成立", revealFrame: 18 }}
    />
  )),
  wrap("grow-zoom", "总览一镜长出详情", "Grow Zoom", "【适用】从多条目总览中展开一项细讲｜【规范】顶栏3项，详情≤30字｜【禁忌】禁顶栏超3项挤字", "DRILL DOWN", "从总览切入核心细节", (p) => (
    <GrowZoomShot
      {...baseOf(p, "WB_GROW", "DRILL DOWN", "从总览切入核心细节")}
      summaryRows={["阶段一 · 试水", "阶段二 · 关键拐点", "阶段三 · 洗牌"]}
      detailCard={{ tag: "FOCUS · STAGE 02", heading: "为什么拐点发生在第二季度", body: "渠道备货周期与终端消费增速出现剪刀差，库存天数骤增 45%。", expandFrame: 20 }}
    />
  )),
  wrap("prompt-type", "指令流式打字卡", "Prompt Type", "【适用】展示AI工作流/核查指令执行｜【规范】正文≤42字，留屏≥3.5s｜【禁忌】禁超长代码刷屏", "PROMPT", "标准化交叉核查指令", (p) => (
    <PromptTypeShot
      {...baseOf(p, "WB_PROMPT", "PROMPT", "标准化交叉核查指令")}
      fileName="fact-check.brief"
      promptText="提取最近三年年报的经营性现金流与存货周转天数，标注所有口径变更项。"
      sendFrame={42}
      sendLabel="执行核查"
    />
  )),
  wrap("inspector-panel", "参数面板实时联动", "Inspector Panel", "【适用】多变量调节如何影响最终结果｜【规范】固定3滑杆，标签≤8字｜【禁忌】禁用于纯叙事段落", "PARAMS", "三个核心变量如何撬动利润", (p) => (
    <InspectorPanelShot
      {...baseOf(p, "WB_INSPECTOR", "PARAMS", "三个核心变量如何撬动利润")}
      targetTitle="整包净利率"
      targetMetric="由 6.2% 跃升至 18.5%"
      params={[
        { label: "产线直通良率", fromPct: 48, toPct: 88, valueLabel: "88%" },
        { label: "单瓦时BOM成本", fromPct: 82, toPct: 38, valueLabel: "-34%" },
        { label: "产能利用率", fromPct: 52, toPct: 91, valueLabel: "91%" },
      ]}
    />
  )),
  wrap("ruler-chapter", "时间标尺章节导航", "Ruler Chapter", "【适用】全片进度定位+大章节切换｜【规范】3–4章节，每章≤8字｜【禁忌】禁超5章压扁标尺", "CHAPTER", "全片拆解进度定位", (p) => (
    <RulerChapterShot
      {...baseOf(p, "WB_RULER", "CHAPTER", "全片拆解进度定位")}
      chapters={["01 现象起底", "02 账本真相", "03 行业格局", "04 终局判断"]}
      activeIndex={1}
      summary="剥离公关口径后，我们把最近四个季度的现金流与库存明细逐行对了一遍。"
    />
  )),
  wrap("card-glitch-demo", "卡片故障点名演示", "Card Glitch Demo", "【适用】对比“错误做法三宗罪→正确标准”｜【规范】固定3故障标签，每标≤6字｜【禁忌】禁用于严肃数据展示", "AUDIT", "常见误区逐项点名纠正", (p) => (
    <CardGlitchDemoShot
      {...baseOf(p, "WB_BREAK", "AUDIT", "常见误区逐项点名纠正")}
      cardText="单一峰值海报"
      faultLabels={["口径偷换", "样本失真", "忽略前提"]}
      restoreFrame={50}
    />
  )),
  wrap("text-swap", "文案替换自适应", "Text Swap", "【适用】对比“旧说法→完整真相”扩充｜【规范】前短后长，后文≤16字｜【禁忌】禁后文超长换行超3行", "REWRITE", "把隐去的前提补全回来", (p) => (
    <TextSwapShot
      {...baseOf(p, "WB_SWAP", "REWRITE", "把隐去的前提补全回来")}
      beforeText="续航破千"
      afterText="仅限实验室 60°C 恒温单体样品"
      swapFrame={24}
      note="补齐隐藏前提 · 还原真实口径"
    />
  )),
  wrap("boarding-pass", "登机牌迁移卡", "Boarding Pass", "【适用】旧阶段→新阶段/出海跨越隐喻｜【规范】主标≤14字，双端≤8字｜【禁忌】禁塞复杂图表", "MIGRATION", "从内卷红海迈向全球履约", (p) => (
    <BoardingPassShot
      {...baseOf(p, "WB_PASS", "MIGRATION", "从内卷红海迈向全球履约")}
      fromLabel="国内价格战"
      toLabel="全球直营仓"
      passTitle="供应链出海升级"
      passSubtitle="只换交付网络，毛利空间直接翻倍"
      flightCode="SJ 2026"
      gate="A08"
    />
  )),
  wrap("luggage-tag", "挂绳吊牌三联卡", "Luggage Tag", "【适用】三枚并列核心标签/风险提示｜【规范】固定3枚，标题≤8字、说明≤18字｜【禁忌】禁18f后持续晃动", "TAGS", "必须盯紧的三张底牌", (p) => (
    <LuggageTagShot
      {...baseOf(p, "WB_LUGGAGE", "TAGS", "必须盯紧的三张底牌")}
      tags={[
        { code: "TAG · 01", title: "常压良率", detail: "脱离高压夹具后仍稳定超过 85%", revealFrame: 4 },
        { code: "TAG · 02", title: "正向现金流", detail: "剔除补贴后主营业务自我造血", revealFrame: 14 },
        { code: "TAG · 03", title: "实车交付", detail: "以工信部目录与第三方拆测为准", revealFrame: 24 },
      ]}
    />
  )),
  wrap("dynamic-island", "灵动岛品牌名片条", "Dynamic Island", "【适用】频道导流/关注引导/主理人亮相｜【规范】主标≤10字，副标≤18字｜【禁忌】禁出现非「事件」频道名", "FOLLOW", "关注事件频道", (p) => (
    <DynamicIslandShot
      {...baseOf(p, "WB_ISLAND", "FOLLOW", "关注事件频道")}
      islandTitle="关注 · 事件 SHIJIAN"
      islandSubtitle="用硬核证据拆解每一个大事件"
      emblemChar="事"
    />
  )),
  wrap("brand-sign-outro", "品牌拼装片尾签名", "Brand Sign Outro", "【适用】全片收尾「事件」品牌定格｜【规范】标语≤16字，留屏≥2s呼吸｜【禁忌】禁出现原作者姓名水印", "OUTRO", "事件 · 片尾签名", (p) => (
    <BrandSignOutroShot
      {...baseOf(p, "WB_SIGN", "OUTRO", "事件 · 片尾签名")}
      brandName="事件"
      tagline="只看硬核证据，不听情绪噪音"
      meta="SHIJIAN · DEEP INVESTIGATION · 2026"
    />
  )),
];
