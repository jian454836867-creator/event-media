import React from 'react';
import {
  ArchetypeStage,
  AxisRescaleShot,
  BarCompareShot,
  BoardingPassShot,
  BrandSignOutroShot,
  CardGlitchDemoShot,
  CascadeTreeShot,
  ChatWallShot,
  ChecklistPaperShot,
  ChipsBurstShot,
  CognitionFlipShot,
  DepthLayersShot,
  DivergeCurveShot,
  DocPillsShot,
  DossierStackShot,
  DropCurveShot,
  DynamicIslandShot,
  EditorialListShot,
  EvidenceMetricShot,
  FilmLeakShot,
  FlashCropsShot,
  FlipBoardShot,
  FlowNodesShot,
  FocusCalloutShot,
  FreezeAnnotateShot,
  GaugeReadoutShot,
  GlitchTearTransition,
  GlitchTitleShot,
  GlyphCutShot,
  GrowZoomShot,
  HeroRevealShot,
  HotRankShot,
  ImpactSlamShot,
  InkStamp,
  InspectorPanelShot,
  IrisMatchBridgeShot,
  IsoLayersShot,
  LightBurnTransition,
  LineCarryBridgeShot,
  LiveSignalShot,
  LogoEquationShot,
  LoupeZoomShot,
  LuggageTagShot,
  MarkerStatementShot,
  MarkerStroke,
  MatrixGridShot,
  NotifyStackShot,
  PanelWipeTransition,
  PhoneCastShot,
  PortalBridgeShot,
  PostFeedShot,
  PromptTypeShot,
  PullBackRevealShot,
  PushStackBridgeShot,
  QuoteCiteShot,
  RelationHubShot,
  RouteMapShot,
  RulerChapterShot,
  ScanLockShot,
  ScrollLockShot,
  SearchFilterShot,
  SheenSweep,
  ShowcaseWallShot,
  ShuffleCardsShot,
  SlideWallShot,
  SpatialTourShot,
  SplitPanelsShot,
  TabletopDossierShot,
  TallyNumberShot,
  TextReveal,
  TextSwapShot,
  TimelineTravelShot,
  TitleDemoteShot,
  UnitDotsShot,
  VersusSlamShot,
  VoiceprintShot,
  WhipCutTransition,
} from '../archetypes';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme, type ArchetypeThemePreset } from '../themeTokens';
import { applyFlatArchetypeOverrides } from './schema-builder.ts';
import { generateWorstCaseProps } from './stress-generator.ts';
import { CATALOG_BY_COMPONENT } from './validate.ts';

export interface SampleRenderOverrides {
  readonly theme?: ArchetypeThemePreset;
  readonly eyebrow?: string;
  readonly title?: string;
  readonly wallPrimary?: string;
  readonly wallSecondary?: string;
  readonly source?: string;
  readonly duration?: number;
  readonly shotId?: string;
  readonly stress?: boolean;
  readonly propOverrides?: Record<string, unknown>;
}

function baseProps(
  component: string,
  o: SampleRenderOverrides,
) {
  const entry = CATALOG_BY_COMPONENT[component];
  const fallbackEyebrow = entry?.defaultEyebrow ?? 'EDITORIAL';
  const fallbackTitle = entry?.defaultTitle ?? component;
  const fallbackSource = entry?.defaultSource;
  const sourceText = o.source !== undefined ? o.source : fallbackSource;
  return {
    shotId: o.shotId ?? `SAMPLE_${component.toUpperCase()}`,
    role: 'mechanism_canvas' as const,
    duration: Number(o.duration) || 150,
    theme: o.theme ?? ('light-ui' as ArchetypeThemePreset),
    header: {
      eyebrow: o.eyebrow ?? fallbackEyebrow,
      title: o.title ?? fallbackTitle,
    },
    background: {
      mode: 'canvas_grid' as const,
      wallPrimary: o.wallPrimary || '事件',
      wallSecondary: o.wallSecondary || 'SHIJIAN',
    },
    source: sourceText ? { source: sourceText, date: '2026' } : undefined,
  };
}

export type SampleRenderer = (overrides?: SampleRenderOverrides) => React.ReactElement;

/**
 * 所有目录组件的统一样例渲染工厂（工作台实时预览 & Chromium 全库门禁唯一事实源）
 */
export const CATALOG_SAMPLE_RENDERERS: Readonly<Record<string, SampleRenderer>> = {
  DropCurveShot: (o = {}) => (
    <DropCurveShot
      {...baseProps('DropCurveShot', o)}
      chartTitle={o.title || '观众留存曲线'}
      note="标出节点为真实数据"
      span={20}
      points={[
        { x: 2, y: 61, label: '2 秒跳出 39%', hot: true, revealFrame: 12 },
        { x: 5, y: 32, label: '5 秒完播 32%', revealFrame: 24 },
      ]}
      avgLine={{ x: 16.4, label: '平均只看 16.4 秒', revealFrame: 34 }}
      blameZone={{ x0: 0, x1: 3, label: '前 3 秒未直接开口', revealFrame: 42 }}
    />
  ),
  DivergeCurveShot: (o = {}) => (
    <DivergeCurveShot
      {...baseProps('DivergeCurveShot', o)}
      windowLabel="红利窗口期"
      upperBranch={{ label: '建立壁垒', sublabel: '复利持续走高', revealFrame: 28 }}
      lowerBranch={{ label: '盲目跟风', sublabel: '同质化内卷滑坡', revealFrame: 38 }}
    />
  ),
  MatrixGridShot: (o = {}) => (
    <MatrixGridShot
      {...baseProps('MatrixGridShot', o)}
      columns={[
        { heading: '2009', subheading: '早期电商' },
        { heading: '2018', subheading: '短视频红利' },
        { heading: '2026', subheading: 'AI 内容工业', highlighted: true },
      ]}
      rows={[
        { label: '入场门槛', cells: ['货源与物流', '拍摄与剪辑', '审美与洞察'], revealFrame: 10 },
        { label: '生产效率', cells: ['人工上架', '团队周更', '单人日更'], revealFrame: 24 },
        { label: '核心壁垒', cells: ['供应链', '账号矩阵', '证据与观点'], revealFrame: 38 },
      ]}
    />
  ),
  FlipBoardShot: (o = {}) => (
    <FlipBoardShot
      {...baseProps('FlipBoardShot', o)}
      boardTitle="重点观察清单"
      rows={[
        { entity: 'ALPHA CORP', category: '云基础设施', signal: 'CAPEX +68%', status: '已确认', statusTone: 'accent', revealFrame: 10 },
        { entity: 'BETA LABS', category: '端侧芯片', signal: '良率突破 85%', status: '达标', statusTone: 'positive', revealFrame: 24 },
        { entity: 'GAMMA LOG', category: '跨境履约', signal: '时效压缩 40%', status: '预警', statusTone: 'danger', revealFrame: 38 },
      ]}
    />
  ),
  TallyNumberShot: (o = {}) => (
    <TallyNumberShot
      {...baseProps('TallyNumberShot', o)}
      value={10.3}
      decimals={1}
      suffix="+"
      unit="万"
      caption="跨周期追踪的有效公开样本数"
      kickerEn="VERIFIED DATASET"
      deltaBadge="↑ 同比扩增 68%"
      settleFrame={42}
    />
  ),
  HotRankShot: (o = {}) => (
    <HotRankShot
      {...baseProps('HotRankShot', o)}
      unit="万热度"
      focusIndex={1}
      focusFrame={30}
      footnote="DATA · PUBLIC TREND INDEX 2026"
      rows={[
        { rank: 1, title: '全球算力能耗突破临界点', value: 820 },
        { rank: 2, title: 'AI 普惠倡议正式落地执行', value: 1460 },
        { rank: 3, title: '跨境数据合规新规正式生效', value: 640 },
        { rank: 4, title: '开源模型首次追平闭源旗舰', value: 590 },
      ]}
    />
  ),
  DepthLayersShot: (o = {}) => (
    <DepthLayersShot
      {...baseProps('DepthLayersShot', o)}
      layers={[
        { indexLabel: '01', text: '看到的只是价格战与流量波动', revealFrame: 8 },
        { indexLabel: '02', text: '底层是供应链周转与分发权重', revealFrame: 22 },
        { indexLabel: '03', text: '毛利结构决定谁能扛过补贴周期', revealFrame: 36 },
        { indexLabel: '04', text: '决定格局的是不可复制的交付能力', revealFrame: 50 },
      ]}
    />
  ),
  CognitionFlipShot: (o = {}) => (
    <CognitionFlipShot
      {...baseProps('CognitionFlipShot', o)}
      front={{ kicker: '你以为', statement: '决定胜负的是技术参数领先' }}
      back={{ kicker: '其实', statement: '成本结构与生态锁定才是护城河', highlightWord: '成本结构' }}
      flipStartFrame={36}
      flipDurationFrames={18}
      stamp={{ text: '认知×2', subtext: 'INSIGHT', revealFrame: 62 }}
    />
  ),
  IsoLayersShot: (o = {}) => (
    <IsoLayersShot
      {...baseProps('IsoLayersShot', o)}
      leftTitle="三层解耦架构"
      layers={[
        { name: '底层算力层', tag: 'INFRA', tone: 'info' },
        { name: '模型协议层', tag: 'PROTOCOL', tone: 'accent' },
        { name: '场景交付层', tag: 'DELIVERY', tone: 'positive' },
      ]}
      rightTitle="黑盒压平输出"
      flatLabel="不可逆 · 无法审计"
      explodeFrame={12}
    />
  ),
  FlowNodesShot: (o = {}) => (
    <FlowNodesShot
      {...baseProps('FlowNodesShot', o)}
      nodes={[
        { badge: 'STEP 01', title: '政策吹风', subtitle: '行业协会发布初步征求意见稿', revealFrame: 6 },
        { badge: 'STEP 02', title: '渠道抢跑', subtitle: '下游经销商集中备货推高报价', revealFrame: 24 },
        { badge: 'STEP 03', title: '终端反噬', subtitle: '需求透支引发二季度库存积压', revealFrame: 42 },
      ]}
      linkLabels={['预期放大', '库存传导']}
      takeawayPill="核心矛盾：短期抢跑透支了真实需求"
    />
  ),
  RouteMapShot: (o = {}) => (
    <RouteMapShot
      {...baseProps('RouteMapShot', o)}
      origin={{ x: 0.18, y: 0.68, city: '深圳制造端' }}
      destinations={[
        { x: 0.58, y: 0.36, city: '欧洲仓', tag: '直达 13 天', revealFrame: 12 },
        { x: 0.84, y: 0.62, city: '北美市场', tag: '份额 +42%', revealFrame: 30 },
      ]}
    />
  ),
  ChipsBurstShot: (o = {}) => (
    <ChipsBurstShot
      {...baseProps('ChipsBurstShot', o)}
      items={['毛利率', '现金流', '周转率', '市占率', '良率', '产能', '补贴', '关税', '渠道', '复购', '研发', '合规']}
      highlighted={['现金流', '良率', '合规']}
      columns={4}
      highlightFrame={28}
    />
  ),
  InspectorPanelShot: (o = {}) => (
    <InspectorPanelShot
      {...baseProps('InspectorPanelShot', o)}
      targetTitle="整包净利率"
      targetMetric="由 6.2% 跃升至 18.5%"
      params={[
        { label: '产线直通良率', fromPct: 48, toPct: 88, valueLabel: '88%' },
        { label: '单瓦时成本', fromPct: 82, toPct: 38, valueLabel: '-34%' },
        { label: '产能利用率', fromPct: 52, toPct: 91, valueLabel: '91%' },
      ]}
    />
  ),
  GrowZoomShot: (o = {}) => (
    <GrowZoomShot
      {...baseProps('GrowZoomShot', o)}
      summaryRows={['阶段一 · 试水', '阶段二 · 关键拐点', '阶段三 · 洗牌']}
      detailCard={{ tag: 'FOCUS · STAGE 02', heading: '为什么拐点发生在第二季度', body: '渠道备货与终端增速背离，库存骤增 45%', expandFrame: 20 }}
    />
  ),
  FocusCalloutShot: (o = {}) => (
    <FocusCalloutShot
      {...baseProps('FocusCalloutShot', o)}
      windowTitle="2026 年度财报 · 第 42 页"
      focusBox={{ xPct: 12, yPct: 38, wPct: 76, hPct: 26, revealFrame: 14 }}
      callout={{ iconText: '注', title: '口径变更隐蔽点', detail: '应收账款坏账计提比例下调直接推高了账面净利', revealFrame: 22 }}
    />
  ),
  EvidenceMetricShot: (o = {}) => (
    <EvidenceMetricShot
      {...baseProps('EvidenceMetricShot', o)}
      platform="公开财报"
      value={14.6}
      decimals={1}
      unit="亿元"
      caption="单季度经营性现金流净流出"
      deltaBadge="↑ 同比扩大 38%"
      sourceFootnote="2026 年度财报 · 第 42 页"
    />
  ),
  LoupeZoomShot: (o = {}) => (
    <LoupeZoomShot
      {...baseProps('LoupeZoomShot', o)}
      windowTitle="2026 年度报告 · 财务附注"
      stops={[
        { title: '应收账款激增', detail: '账期超过一年的应收款项同比翻倍', xPct: 38, yPct: 44 },
        { title: '研发资本化抬高', detail: '部分常规维护支出被计入无形资产', xPct: 62, yPct: 72 },
      ]}
      switchFrame={46}
    />
  ),
  ChecklistPaperShot: (o = {}) => (
    <ChecklistPaperShot
      {...baseProps('ChecklistPaperShot', o)}
      sheetTitle="关键事实核查清单"
      sheetTag="DOSSIER · P.01"
      items={[
        { text: '官方年报原始数据已交叉比对', state: 'yes', markFrame: 14, meta: 'STEP 1' },
        { text: '网传全员降薪无公开信源佐证', state: 'no', markFrame: 24, meta: 'STEP 2' },
        { text: '三家独立机构测算口径完全一致', state: 'yes', markFrame: 34, meta: 'STEP 3' },
        { text: '得出可验证的前瞻观察指标', state: 'pending', markFrame: 44, meta: 'STEP 4' },
      ]}
      stamp={{ text: '已核实', subtext: 'VERIFIED', revealFrame: 56, tone: 'danger' }}
    />
  ),
  PhoneCastShot: (o = {}) => (
    <PhoneCastShot
      {...baseProps('PhoneCastShot', o)}
      appName="事件速览"
      screenLines={['热搜第一：全网转发破百万', '关键细节：原文附注被截图裁掉', '后续回应：官方悄然修改措辞']}
      popCard={{ badge: 'KEY DETAIL', title: '被裁掉的那一行附注', detail: '原文明确标注该测试仅在实验室恒温箱条件下成立', revealFrame: 18 }}
    />
  ),
  PromptTypeShot: (o = {}) => (
    <PromptTypeShot
      {...baseProps('PromptTypeShot', o)}
      fileName="fact-check.brief"
      promptText="检索近三年现金流与存货口径变更项"
      sendFrame={42}
      sendLabel="执行核查"
    />
  ),
  QuoteCiteShot: (o = {}) => (
    <QuoteCiteShot
      {...baseProps('QuoteCiteShot', o)}
      quote="人工智能不应成为少数巨头的专属壁垒，而应当成为普惠全社会的基础设施。"
      highlightWord="基础设施"
      underlineWord="普惠全社会"
      markFrame={28}
      speaker="联合声明原文"
      roleTitle="国际数字经济峰会"
      citationTag="COMMUNIQUÉ 2026"
    />
  ),
  PostFeedShot: (o = {}) => {
    const tokens = resolveArchetypeTheme(o.theme);
    return (
      <PostFeedShot
        {...baseProps('PostFeedShot', o)}
        posts={[
          {
            author: '陈工',
            handle: '@supply_chain_cn',
            avatarChar: '陈',
            content: '上游电芯连续六周横盘，降本全靠压质检',
            highlightWord: '连续六周横盘',
            metricLabel: '1.8 万赞 · 420 万阅读',
            revealFrame: 8,
          },
          {
            author: '林研究员',
            handle: '@macro_desk',
            avatarChar: '林',
            avatarColor: tokens.danger,
            content: '只盯经营性现金流净额，比利润表诚实',
            highlightWord: '经营性现金流净额',
            metricLabel: '9,600 赞 · 210 万阅读',
            revealFrame: 24,
          },
        ]}
      />
    );
  },
  NotifyStackShot: (o = {}) => (
    <NotifyStackShot
      {...baseProps('NotifyStackShot', o)}
      items={[
        { app: '快讯', icon: '⚡', title: '财报电话会突发下调全年指引', body: '盘后股价 15 分钟内快速跳水 12%', revealFrame: 8 },
        { app: '研报', icon: '📊', title: '三家机构同步下调评级至中性', body: '核心分歧直指渠道库存周转天数', revealFrame: 24 },
        { app: '监管', icon: '🏛', title: '交易所发出年报问询函', body: '要求 48 小时内补充披露真实收入口径', revealFrame: 40, highlight: true },
      ]}
    />
  ),
  ChatWallShot: (o = {}) => (
    <ChatWallShot
      {...baseProps('ChatWallShot', o)}
      messages={[
        { sender: '华东经销商', text: '二季度压货明显比去年重' },
        { sender: '产线主管', text: '夜班排产已经连续两周减半' },
        { sender: '券商研究员', text: '重点看经营性现金流净额' },
        { sender: '海外买手', text: '欧洲仓直发时效压到了两周内' },
      ]}
      featured={{ tag: '核心证言', sender: '一线供应链负责人', text: '生死线不在参数，而在常压良率过 85%', revealFrame: 16 }}
    />
  ),
  TextSwapShot: (o = {}) => (
    <TextSwapShot
      {...baseProps('TextSwapShot', o)}
      beforeText="续航破千"
      afterText="仅限实验室 60°C 恒温单体样品"
      swapFrame={24}
      note="补齐隐藏前提 · 还原真实口径"
    />
  ),
  CardGlitchDemoShot: (o = {}) => (
    <CardGlitchDemoShot
      {...baseProps('CardGlitchDemoShot', o)}
      cardText="单一峰值海报"
      faultLabels={['口径偷换', '样本失真', '忽略前提']}
      restoreFrame={48}
    />
  ),
  ShowcaseWallShot: (o = {}) => (
    <ShowcaseWallShot
      {...baseProps('ShowcaseWallShot', o)}
      tiles={[
        { label: '年报披露', tag: 'PDF · P14' },
        { label: '财报电话会', tag: 'TRANSCRIPT' },
        { label: '海关数据', tag: 'EXPORT' },
        { label: '产线调研', tag: 'FIELD' },
        { label: '渠道访谈', tag: 'INTERVIEW' },
        { label: '监管问询', tag: 'FILING' },
        { label: '同行对标', tag: 'BENCHMARK' },
        { label: '历史复盘', tag: 'ARCHIVE' },
      ]}
      headline={o.title || '八组原始信源交叉核验'}
      subheadline="剥离公关修辞，还原事件全貌"
    />
  ),
  SlideWallShot: (o = {}) => (
    <SlideWallShot
      {...baseProps('SlideWallShot', o)}
      wallItems={[
        { title: '样本 A · 新能源', metric: '+42%' },
        { title: '样本 B · 半导体', metric: '+68%' },
        { title: '样本 C · 跨境仓', metric: '-19%' },
        { title: '样本 D · 端侧 AI', metric: '+85%' },
        { title: '样本 E · 消费电子', metric: '-12%' },
        { title: '样本 F · 云基建', metric: '+54%' },
      ]}
      spotlight={{ tag: '焦点样本', title: '资本开支增速创三年新高', metric: 'CAPEX +68.4%', revealFrame: 16 }}
    />
  ),
  GlitchTitleShot: (o = {}) => (
    <GlitchTitleShot
      {...baseProps('GlitchTitleShot', o)}
      signalKicker=">> SIGNAL · TURNING POINT"
      headline="大洗牌"
      subheadline="旧逻辑失效，新周期正式开启"
    />
  ),
  GlyphCutShot: (o = {}) => (
    <GlyphCutShot
      {...baseProps('GlyphCutShot', o)}
      glyph="破"
      kicker="EVENT · KEYWORD"
      caption={o.title || '击穿表面繁荣，直指底层账本'}
    />
  ),
  FilmLeakShot: (o = {}) => (
    <FilmLeakShot
      {...baseProps('FilmLeakShot', o)}
      reelLabel="REEL 07 · CHAPTER IV"
      headline={o.title || '时间会过滤掉所有噪音'}
      subheadline="Only verified facts survive the cycle."
    />
  ),
  HeroRevealShot: (o = {}) => (
    <HeroRevealShot
      {...baseProps('HeroRevealShot', o)}
      badge={o.eyebrow || 'CHAPTER 01'}
      headline="先看底层账本再下结论"
      highlightWord="底层账本"
      subheadline="剥离公关修辞后的真实财务水位"
      serifNote="Read the ledger first."
    />
  ),
  RulerChapterShot: (o = {}) => (
    <RulerChapterShot
      {...baseProps('RulerChapterShot', o)}
      chapters={['01 现象起底', '02 账本真相', '03 行业格局', '04 终局判断']}
      activeIndex={1}
      summary="逐行核对近四季度真实现金流与库存明细"
    />
  ),
  EditorialListShot: (o = {}) => (
    <EditorialListShot
      {...baseProps('EditorialListShot', o)}
      listTag="EDITORIAL · STEP BY STEP"
      items={[
        { title: '锁定原始公告与披露口径', detail: '对照历年财报附注确认统计范围是否一致', revealFrame: 8 },
        { title: '还原真实现金流与毛利结构', detail: '剔除一次性政府补贴与非经常性损益干扰', revealFrame: 30 },
        { title: '交叉比对同行与供应链反馈', detail: '验证产能利用率与终端渠道真实动销水位', revealFrame: 52 },
      ]}
    />
  ),
  MarkerStatementShot: (o = {}) => (
    <MarkerStatementShot
      {...baseProps('MarkerStatementShot', o)}
      hideHeader
      badgeLabel="NOTE · 核心结论"
      lines={[
        { text: '工具只决定下限', revealFrame: 6, markWord: '下限', markKind: 'circle', markFrame: 20, subtext: 'TOOLS ONLY SET THE FLOOR.' },
        { text: '证据与洞察决定上限', revealFrame: 24, markWord: '证据与洞察', markKind: 'highlight', markFrame: 40 },
      ]}
      stamp={{ text: '记住这句', subtext: 'TAKEAWAY', revealFrame: 56 }}
    />
  ),
  LogoEquationShot: (o = {}) => (
    <LogoEquationShot
      {...baseProps('LogoEquationShot', o)}
      leftTerms={[
        { label: '常压良率', sublabel: '产线直通率 > 85%', revealFrame: 8 },
        { label: '正向现金流', sublabel: '脱离补贴可自转', revealFrame: 24 },
      ]}
      resultTerm={{ label: '真实护城河', sublabel: '穿越周期的交付力', revealFrame: 40 }}
      takeaway="不看实验室峰值海报，只看良率与现金流。"
    />
  ),
  ShuffleCardsShot: (o = {}) => (
    <ShuffleCardsShot
      {...baseProps('ShuffleCardsShot', o)}
      oldCards={['信息差壁垒', '渠道压货', '补贴换量', '概念包装']}
      winner={{ badge: 'NEW WINNER', title: '硬核证据与交付效率', subtitle: '透明时代唯一能长期沉淀的资产' }}
      revealWinnerFrame={34}
    />
  ),
  BoardingPassShot: (o = {}) => (
    <BoardingPassShot
      {...baseProps('BoardingPassShot', o)}
      fromLabel="国内价格战"
      toLabel="全球直营仓"
      passTitle="供应链出海升级"
      passSubtitle="只换交付网络，毛利空间直接翻倍"
      flightCode="SJ 2026"
      gate="A08"
    />
  ),
  LuggageTagShot: (o = {}) => (
    <LuggageTagShot
      {...baseProps('LuggageTagShot', o)}
      tags={[
        { code: 'TAG · 01', title: '常压良率', detail: '脱离高压夹具后仍稳定超过 85%', revealFrame: 4 },
        { code: 'TAG · 02', title: '正向现金流', detail: '剔除补贴后主营业务自我造血', revealFrame: 14 },
        { code: 'TAG · 03', title: '实车交付', detail: '以工信部目录与第三方拆测为准', revealFrame: 24 },
      ]}
    />
  ),
  DynamicIslandShot: (o = {}) => (
    <DynamicIslandShot
      {...baseProps('DynamicIslandShot', o)}
      islandTitle="关注 · 事件频道"
      islandSubtitle="用硬核证据拆解每一个大事件"
    />
  ),
  BrandSignOutroShot: (o = {}) => (
    <BrandSignOutroShot
      {...baseProps('BrandSignOutroShot', o)}
      brandName="事件"
      tagline="只看硬核证据，不听情绪噪音"
      meta="SHIJIAN · DEEP INVESTIGATION · 2026"
    />
  ),

  // B1 新增：数据与结构（8）
  AxisRescaleShot: (o = {}) => (
    <AxisRescaleShot
      {...baseProps('AxisRescaleShot', o)}
      series={[
        { label: '2022', value: 18 },
        { label: '2023', value: 26 },
        { label: '2024', value: 34 },
        { label: '2025', value: 41 },
      ]}
      breakValue={168}
      breakLabel="2026 暴涨 168 亿"
      oldMax={50}
      newMax={200}
      unit="亿元"
      shockFrame={36}
      note="统计口径：经审计年度资本开支"
    />
  ),
  LiveSignalShot: (o = {}) => (
    <LiveSignalShot
      {...baseProps('LiveSignalShot', o)}
      samples={[18, 22, 19, 25, 23, 28, 31, 27, 35, 42, 38, 89, 54, 44, 39, 36]}
      peakIndex={11}
      peakLabel="公告发布 12 分钟"
      peakValueLabel="成交量 +380%"
      unit="万手"
      freezeFrame={44}
      baselineLabel="近 30 日均值"
    />
  ),
  UnitDotsShot: (o = {}) => (
    <UnitDotsShot
      {...baseProps('UnitDotsShot', o)}
      totalDots={100}
      highlightCount={17}
      highlightLabel="实现稳定盈利"
      restLabel="仍在盈亏线以下"
      bigNumber="17%"
      caption="每百家跨界企业仅 17 家跑出正向现金流"
      regroupFrame={32}
      tone="accent"
    />
  ),
  GaugeReadoutShot: (o = {}) => (
    <GaugeReadoutShot
      {...baseProps('GaugeReadoutShot', o)}
      variant="dial"
      value={84.5}
      min={0}
      max={100}
      unit="%"
      label="资产负债率实时水位"
      threshold={70}
      statusText="突破红线预警"
      tone="danger"
      settleFrame={44}
    />
  ),
  BarCompareShot: (o = {}) => (
    <BarCompareShot
      {...baseProps('BarCompareShot', o)}
      unit="天"
      bars={[
        { label: '同行 A', value: 42 },
        { label: '同行 B', value: 51 },
        { label: '行业均值', value: 56 },
        { label: '目标公司', value: 118, valueLabel: '118 天', highlight: true, tone: 'danger' },
      ]}
      baseline={{ value: 56, label: '行业安全线 56 天' }}
      note="口径：2026 Q2 存货周转天数"
    />
  ),
  TimelineTravelShot: (o = {}) => (
    <TimelineTravelShot
      {...baseProps('TimelineTravelShot', o)}
      stops={[
        { date: '2023.04', title: '产能扩张启动', detail: '宣布投入百亿建厂' },
        { date: '2024.09', title: '补贴政策退坡', detail: '终端售价首次承压' },
        { date: '2025.11', title: '库存触及高点', detail: '渠道周转拉长至 118 天', highlight: true },
        { date: '2026.03', title: '监管问询落地', detail: '要求核查收入确认口径' },
      ]}
      focusIndex={2}
      unitLabel="EVENT TIMELINE"
      arriveFrame={44}
    />
  ),
  CascadeTreeShot: (o = {}) => (
    <CascadeTreeShot
      {...baseProps('CascadeTreeShot', o)}
      root={{ title: '开曼离岸控股主体', tag: 'ULTIMATE' }}
      branches={[
        { title: '境内运营实体', ratio: '持股 51%', leaves: ['核心制造基地', '区域销售总代'], revealFrame: 18 },
        { title: '关联贸易公司', ratio: '实控一致', leaves: ['大客户通道', '海外保税仓'], revealFrame: 34 },
      ]}
      takeaway="穿透两层后，前两大客户与实控方存在交叉关联"
    />
  ),
  RelationHubShot: (o = {}) => (
    <RelationHubShot
      {...baseProps('RelationHubShot', o)}
      variant="hub"
      center={{ title: '核心平台主体', subtitle: '资金与订单中枢' }}
      satellites={[
        { label: '上游电芯厂', tag: '账期 180 天', tone: 'info' },
        { label: '关联租赁方', tag: '溢价 24%', tone: 'danger' },
        { label: '地方产业基金', tag: '补贴兜底', tone: 'accent' },
        { label: '海外直营仓', tag: '毛利 38%', tone: 'positive' },
      ]}
      connectFrame={16}
      takeaway="四条资金与货物流全部回流同一结算中枢"
    />
  ),

  // B2 新增：证据与舆论（8）
  ScanLockShot: (o = {}) => (
    <ScanLockShot
      {...baseProps('ScanLockShot', o)}
      variant="scanline"
      docTitle="2026 年度补充协议 · 第 7 条"
      blocks={[
        { label: '条款 7.1', text: '甲方按季度结算常规采购货款' },
        { label: '条款 7.2', text: '关联方享有 180 天无息展期且免担保', flagged: true },
        { label: '条款 7.3', text: '争议解决适用注册地仲裁条款' },
      ]}
      stampLabel="异常豁免"
      lockFrame={36}
    />
  ),
  ScrollLockShot: (o = {}) => (
    <ScrollLockShot
      {...baseProps('ScrollLockShot', o)}
      listTitle="监管公开处罚与问询记录"
      rows={[
        { code: '2025-11', text: '例行披露季度产销快报', meta: '常规' },
        { code: '2025-12', text: '变更部分海外仓折旧年限', meta: '附注' },
        { code: '2026-01', text: '大股东质押比例升至 74%', meta: '警示' },
        { code: '2026-02', text: '交易所下发年报二次问询函', meta: '重点' },
        { code: '2026-03', text: '审计机构出具带强调事项段意见', meta: '核查' },
        { code: '2026-04', text: '延迟披露一季度现金流明细', meta: '关注' },
      ]}
      targetIndex={3}
      badgeText="关键转折"
      brakeFrame={42}
    />
  ),
  SearchFilterShot: (o = {}) => (
    <SearchFilterShot
      {...baseProps('SearchFilterShot', o)}
      query="研发费用资本化率"
      candidates={[
        { title: '销售费用率明细', tag: 'P.18' },
        { title: '海外营收地区分布', tag: 'P.24' },
        { title: '研发支出资本化附注', tag: 'P.47', matched: true, detail: '资本化率由 18% 骤升至 52%' },
        { title: '固定资产折旧政策', tag: 'P.53' },
      ]}
      matchFrame={38}
      resultBadge="唯一命中"
    />
  ),
  FreezeAnnotateShot: (o = {}) => (
    <FreezeAnnotateShot
      {...baseProps('FreezeAnnotateShot', o)}
      frameLabel="发布会实测画面 · 02:14"
      headline="测试环境温度参数小字"
      annotationTitle="被忽略的恒温前提"
      annotationDetail="左下角注：仅限 60°C 恒温箱测试"
      focusPct={{ x: 46, y: 54 }}
      freezeFrame={24}
    />
  ),
  DocPillsShot: (o = {}) => (
    <DocPillsShot
      {...baseProps('DocPillsShot', o)}
      docTitle="年报审计意见摘要"
      docBadge="AUDIT · 2026"
      docExcerpt="前五大客户占营收 64%，两家新设未满年"
      pills={[
        { index: '01', title: '客户集中度骤升', detail: '单一渠道贡献超过三成收入', revealFrame: 12 },
        { index: '02', title: '新设实体突击下单', detail: '注册资本与采购体量明显倒挂', revealFrame: 28 },
        { index: '03', title: '回款周期翻倍拉长', detail: '应收账款增速显著高于营收', revealFrame: 44 },
      ]}
    />
  ),
  DossierStackShot: (o = {}) => (
    <DossierStackShot
      {...baseProps('DossierStackShot', o)}
      stackTitle="独立交叉验证卷宗"
      counterLabel="FILES"
      cards={[
        { code: 'DOC-01', title: '海关月度出口明细统计', author: '海关总署公开库', summary: '三季度同品类均价环比回落 14%', revealFrame: 8 },
        { code: 'DOC-02', title: '上游电芯厂商产能调研', author: '产业研究纪要', summary: '产线开工率连续两月停在 62%', revealFrame: 26 },
        { code: 'DOC-03', title: '第三方拆车实验室报告', author: '独立检测中心', summary: '常温实测续航较标称值低 21%', revealFrame: 44 },
      ]}
    />
  ),
  VoiceprintShot: (o = {}) => (
    <VoiceprintShot
      {...baseProps('VoiceprintShot', o)}
      speaker="华东区前销售总监"
      roleLabel="一线访谈原声"
      timestamp="01:42 · REC"
      transcript="三季度压给代理商的货，直到年底还有四成压在仓库里没动。"
      highlightWord="四成压在仓库里"
      settleFrame={46}
    />
  ),
  VersusSlamShot: (o = {}) => (
    <VersusSlamShot
      {...baseProps('VersusSlamShot', o)}
      left={{
        tag: '公关宣传口径',
        title: '实验室峰值海报',
        tone: 'danger',
        points: ['60°C 恒温单体样品测试', '未计入整包热管理损耗', '按补贴后名义毛利测算'],
      }}
      right={{
        tag: '量产实测账本',
        title: '常压交付真实水位',
        tone: 'positive',
        points: ['常温整车实测续航打八折', '量产直通良率决定真实成本', '剔除补贴看经营性现金流'],
      }}
      vsLabel="VS"
      impactFrame={14}
      verdict="硬标尺：常温量产良率与正向现金流"
    />
  ),

  // B3 新增：运镜、节奏与章节（7）
  SpatialTourShot: (o = {}) => (
    <SpatialTourShot
      {...baseProps('SpatialTourShot', o)}
      overviewLabel="OVERVIEW · 四组证据全景"
      stops={[
        { code: 'NODE 01', title: '产线良率实测', metric: '68.4%', detail: '连续三个月低于盈亏平衡线' },
        { code: 'NODE 02', title: '渠道库存天数', metric: '118 天', detail: '较去年同期翻倍积压' },
        { code: 'NODE 03', title: '经营性现金流', metric: '-14.6 亿', detail: '主营业务连续两季失血' },
        { code: 'NODE 04', title: '大股东质押率', metric: '74.2%', detail: '逼近金融机构预警红线' },
      ]}
    />
  ),
  TabletopDossierShot: (o = {}) => (
    <TabletopDossierShot
      {...baseProps('TabletopDossierShot', o)}
      variant="tilt"
      dossierTag="DOSSIER · 2026-Q2"
      headline="核心财务异常指标总览卷宗"
      metrics={[
        { label: '应收账款增速', value: '+94%' },
        { label: '研发资本化率', value: '52.1%' },
        { label: '存货周转天数', value: '118 天' },
      ]}
      summary="三项指标亮红灯，账面利润与现金流背离"
      settleFrame={34}
    />
  ),
  PullBackRevealShot: (o = {}) => (
    <PullBackRevealShot
      {...baseProps('PullBackRevealShot', o)}
      variant="reveal"
      focusMetric="+38%"
      focusLabel="财报封面的名义净利润增速"
      contextItems={[
        { label: '一次性政府补贴', value: '6.2 亿' },
        { label: '坏账计提下调', value: '3.8 亿' },
        { label: '主营扣非净利', value: '-2.4 亿' },
      ]}
      revealFrame={28}
      verdict="拉远看清全貌后，主营业务实际处于亏损状态"
    />
  ),
  ImpactSlamShot: (o = {}) => (
    <ImpactSlamShot
      {...baseProps('ImpactSlamShot', o)}
      counterPrefix="×"
      hits={[
        { tag: '2025.08', headline: '因虚假宣传被市监局立案处罚', amount: '罚没 480 万', slamFrame: 8, tone: 'accent' },
        { tag: '2025.12', headline: '关联交易未披露遭交易所通报', amount: '监管警示', slamFrame: 26, tone: 'info' },
        { tag: '2026.03', headline: '财务报表重述调减全年营收', amount: '调减 9.4 亿', slamFrame: 44, tone: 'danger' },
      ]}
      summary="八个月内连续三次监管重锤，彻底击穿市场信任"
    />
  ),
  FlashCropsShot: (o = {}) => (
    <FlashCropsShot
      {...baseProps('FlashCropsShot', o)}
      variant="flash"
      kicker="ZOOM IN · 逐级聚焦"
      stages={[
        { badge: '01 全景条款', text: '特定测试条件下综合续航达 1000 公里' },
        { badge: '02 附注小字', text: '仅限 60°C 恒温箱单体样本测试' },
        { badge: '03 核心真相', text: '并非常温量产整车实测' },
      ]}
      cutFrames={[22, 46]}
    />
  ),
  SplitPanelsShot: (o = {}) => (
    <SplitPanelsShot
      {...baseProps('SplitPanelsShot', o)}
      variant="diag3"
      staggerFrames={10}
      panels={[
        { tag: '上游原料端', title: '碳酸锂长协锁价', metric: '毛利承压', tone: 'info' },
        { tag: '中游制造端', title: '扩产导致产能过剩', metric: '开工率 62%', tone: 'accent' },
        { tag: '下游渠道端', title: '终端降价倒挂压货', metric: '库存 118 天', tone: 'danger' },
      ]}
    />
  ),
  TitleDemoteShot: (o = {}) => (
    <TitleDemoteShot
      {...baseProps('TitleDemoteShot', o)}
      chapterTag="CHAPTER 02 · 核心机制"
      bigTitle="为什么账面盈利却缺钱"
      bodyHeading="现金流与利润表背离的三条通道"
      bodyPoints={[
        '放宽代理商账期提前确认当季收入',
        '将常规维护支出转入研发资本化科目',
        '依赖一次性补贴抹平主营业务亏损',
      ]}
      demoteFrame={26}
    />
  ),

  // B4 新增：章节过场（4）
  PushStackBridgeShot: (o = {}) => (
    <PushStackBridgeShot
      {...baseProps('PushStackBridgeShot', o)}
      prevTag="CHAPTER 01 · 表面叙事"
      prevTitle="发布会参数全面领先"
      nextTag="CHAPTER 02 · 底层账本"
      nextTitle="拆开财报附注后的另一面"
      nextSubtitle="存货周转与经营性现金流同时发出背离信号"
      pushFrame={24}
    />
  ),
  IrisMatchBridgeShot: (o = {}) => (
    <IrisMatchBridgeShot
      {...baseProps('IrisMatchBridgeShot', o)}
      ringMetric="118 天"
      chapterTag="CHAPTER 02 · 库存真相"
      headline="翻倍拉长的渠道周转周期"
      subheadline="高增速背后是向代理商提前压货的账面透支"
      expandFrame={24}
    />
  ),
  LineCarryBridgeShot: (o = {}) => (
    <LineCarryBridgeShot
      {...baseProps('LineCarryBridgeShot', o)}
      fromLabel="01 产能扩张"
      toLabel="02 价格反噬"
      headline="过剩产能如何传导至终端"
      subheadline="三条链路揭示全行业毛利率同步下探的必然性"
      carryFrame={20}
    />
  ),
  PortalBridgeShot: (o = {}) => (
    <PortalBridgeShot
      {...baseProps('PortalBridgeShot', o)}
      variant="glyph"
      portalGlyph="破"
      chapterTag="CHAPTER 03 · 终局推演"
      headline="击穿泡沫后的真实护城河"
      subheadline="唯有常压良率与正向现金流能穿越周期"
      openFrame={22}
    />
  ),

  // B4 新增：转场遮罩（4）
  WhipCutTransition: (o = {}) => (
    <WhipCutTransition
      shotId={o.shotId ?? 'SAMPLE_WHIPCUT'}
      duration={Number(o.duration) || 24}
      theme={o.theme ?? 'light-ui'}
      direction="left"
      accentStripe
    />
  ),
  LightBurnTransition: (o = {}) => (
    <LightBurnTransition
      shotId={o.shotId ?? 'SAMPLE_LIGHTBURN'}
      duration={Number(o.duration) || 24}
      theme={o.theme ?? 'light-ui'}
      variant="leak"
    />
  ),
  GlitchTearTransition: (o = {}) => (
    <GlitchTearTransition
      shotId={o.shotId ?? 'SAMPLE_GLITCHTEAR'}
      duration={Number(o.duration) || 20}
      theme={o.theme ?? 'light-ui'}
      strips={12}
    />
  ),
  PanelWipeTransition: (o = {}) => (
    <PanelWipeTransition
      shotId={o.shotId ?? 'SAMPLE_PANELWIPE'}
      duration={Number(o.duration) || 24}
      theme={o.theme ?? 'light-ui'}
      variant="barn"
    />
  ),

  // 原语演示包装（Optical Bento 3.0 标本展示台）
  MarkerStroke: (o = {}) => {
    const bp = baseProps('MarkerStroke', o);
    const tokens = resolveArchetypeTheme(o.theme);
    const cardInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
    return (
      <ArchetypeStage {...bp}>
        <ShotFrame shotId={bp.shotId}>
          <div
            style={{
              width: '100%',
              height: '100%',
              borderRadius: 30,
              padding: 10,
              background: tokens.chassisBg,
              border: `1px solid ${tokens.chassisBorder}`,
              boxShadow: tokens.chassisShadow,
              display: 'flex',
              boxSizing: 'border-box',
            }}
          >
            <div
              style={{
                flex: 1,
                background: tokens.paperGradient,
                color: cardInk,
                border: `1px solid ${tokens.surfaceBorder}`,
                boxShadow: tokens.paperShadow,
                borderRadius: 22,
                padding: '48px 68px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 18,
                fontSize: 50,
                fontWeight: 900,
                lineHeight: 1.65,
              }}
            >
              <div>
                手绘{' '}
                <MarkerStroke kind="highlight" startFrame={10} color={tokens.accent} textColorWhenHighlighted={tokens.accentInk}>
                  马克笔反黑
                </MarkerStroke>{' '}
                与{' '}
                <MarkerStroke kind="circle" startFrame={22} color={tokens.accent}>
                  圈选
                </MarkerStroke>
              </div>
              <div>
                以及{' '}
                <MarkerStroke kind="underline" startFrame={34} color={tokens.danger}>
                  重点下划线
                </MarkerStroke>{' '}
                和{' '}
                <MarkerStroke kind="strike" startFrame={46} color={tokens.danger}>
                  划掉旧口径
                </MarkerStroke>
              </div>
            </div>
          </div>
        </ShotFrame>
      </ArchetypeStage>
    );
  },
  InkStamp: (o = {}) => {
    const bp = baseProps('InkStamp', o);
    const tokens = resolveArchetypeTheme(o.theme);
    const cardInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
    return (
      <ArchetypeStage {...bp}>
        <ShotFrame shotId={bp.shotId}>
          <div
            style={{
              width: '100%',
              height: '100%',
              borderRadius: 30,
              padding: 10,
              background: tokens.chassisBg,
              border: `1px solid ${tokens.chassisBorder}`,
              boxShadow: tokens.chassisShadow,
              display: 'flex',
              boxSizing: 'border-box',
            }}
          >
            <div
              style={{
                flex: 1,
                background: tokens.paperGradient,
                color: cardInk,
                border: `1px solid ${tokens.surfaceBorder}`,
                boxShadow: tokens.paperShadow,
                borderRadius: 22,
                padding: '44px 68px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 32,
              }}
            >
              <div style={{ fontSize: 38, fontWeight: 900 }}>墨迹缺口双环圆章原语</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 76 }}>
                <InkStamp text="已核实" subtext="VERIFIED" startFrame={12} color={tokens.danger} />
                <InkStamp text="认知×2" subtext="INSIGHT" startFrame={26} color={tokens.positive} rotateDeg={8} />
              </div>
            </div>
          </div>
        </ShotFrame>
      </ArchetypeStage>
    );
  },
  SheenSweep: (o = {}) => {
    const bp = baseProps('SheenSweep', o);
    const tokens = resolveArchetypeTheme(o.theme);
    return (
      <ArchetypeStage {...bp}>
        <ShotFrame shotId={bp.shotId}>
          <div
            style={{
              width: '100%',
              height: '100%',
              borderRadius: 30,
              padding: 10,
              background: tokens.chassisBg,
              border: `1px solid ${tokens.chassisBorder}`,
              boxShadow: tokens.chassisShadow,
              display: 'flex',
              boxSizing: 'border-box',
            }}
          >
            <div
              style={{
                flex: 1,
                position: 'relative',
                background: `radial-gradient(90% 80% at 18% 0%, ${tokens.accentSoft} 0%, transparent 68%), ${tokens.vaultGradient}`,
                color: tokens.darkPanelText,
                border: `1.5px solid ${tokens.accent}`,
                borderRadius: 22,
                padding: '56px 88px',
                boxShadow: tokens.vaultShadow,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 48,
                fontWeight: 900,
              }}
            >
              单次 38° 高光扫带质感原语
              <SheenSweep startFrame={16} durationFrames={28} color={tokens.maskWhite} borderRadius={22} />
            </div>
          </div>
        </ShotFrame>
      </ArchetypeStage>
    );
  },
  TextReveal: (o = {}) => {
    const bp = baseProps('TextReveal', o);
    const tokens = resolveArchetypeTheme(o.theme);
    return (
      <ArchetypeStage {...bp}>
        <ShotFrame shotId={bp.shotId}>
          <div
            style={{
              width: '100%',
              height: '100%',
              borderRadius: 30,
              padding: 10,
              background: tokens.chassisBg,
              border: `1px solid ${tokens.chassisBorder}`,
              boxShadow: tokens.chassisShadow,
              display: 'flex',
              boxSizing: 'border-box',
            }}
          >
            <div
              style={{
                flex: 1,
                background: `radial-gradient(90% 80% at 18% 0%, ${tokens.accentSoft} 0%, transparent 68%), ${tokens.vaultGradient}`,
                color: tokens.darkPanelText,
                border: `1px solid ${tokens.vaultBorder}`,
                boxShadow: tokens.vaultShadow,
                borderRadius: 22,
                padding: '56px 76px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 56,
                fontWeight: 900,
              }}
            >
              <TextReveal text="剥离公关修辞 还原底层账本" startFrame={12} staggerFrames={5} />
            </div>
          </div>
        </ShotFrame>
      </ArchetypeStage>
    );
  },
};

export function renderCatalogSample(
  component: string,
  overrides?: SampleRenderOverrides,
): React.ReactElement {
  const fn = CATALOG_SAMPLE_RENDERERS[component];
  if (!fn) {
    throw new Error(`Missing catalog sample renderer for component: ${component}`);
  }
  const el = fn(overrides);
  if (!overrides?.stress && !overrides?.propOverrides) return el;
  const rawProps = (el.props && typeof el.props === 'object' ? el.props : {}) as Record<string, unknown>;
  let nextProps: Record<string, unknown> = rawProps;
  if (overrides.stress) {
    nextProps = generateWorstCaseProps(component, nextProps);
  }
  if (overrides.propOverrides) {
    nextProps = applyFlatArchetypeOverrides(nextProps, overrides.propOverrides);
  }
  return React.cloneElement(el, nextProps);
}
