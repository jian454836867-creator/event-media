import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { VISUAL_MOTIF_FAMILIES } from '../../shared/investigation-rules.mjs';
import { callChatCompletionsJson, resolveLlmEndpoint } from './llm-config.ts';
import type {
  DownstreamProductionPack,
  DownstreamSceneBlock,
  DurationTier,
  NarrativeModelType,
  TopicBriefCard,
  VisualArchetype,
} from './schema.ts';
import {
  isSafeBriefId,
  normalizeCreatorTrackId,
  normalizeDurationTier,
  normalizeNarrativeModel,
  normalizeVisualArchetype,
  resolveProjectPath,
  toShortDurationTier,
  writeJsonAtomic,
} from './utils.ts';

/**
 * 与 tools/shared/script-lint-rules.json 单一事实源对齐的翻译腔、书面黑话与括号清洗规则
 */
const TRANSLATIONESE_REPLACEMENTS: Array<{ bad: RegExp; fix: string; label: string }> = [
  { bad: /值得注意的是[，,]?/g, fix: '', label: '值得注意的是' },
  { bad: /总而言之[，,]?|综上所述[，,]?/g, fix: '说白了，', label: '总而言之/综上所述' },
  { bad: /不可否认[，,]?/g, fix: '', label: '不可否认' },
  { bad: /不仅如此[，,]?/g, fix: '再往下看，', label: '不仅如此' },
  { bad: /不难发现[，,]?/g, fix: '你看这组数，', label: '不难发现' },
  { bad: /赋能/g, fix: '撑起', label: '赋能' },
  { bad: /抓手/g, fix: '切入点', label: '抓手' },
  { bad: /闭环/g, fix: '链条', label: '闭环' },
  { bad: /底层逻辑在于/g, fix: '真正卡脖子的是', label: '底层逻辑在于' },
  { bad: /让我们拭目以待/g, fix: '', label: '让我们拭目以待' },
  { bad: /(?:是一把)?双刃剑/g, fix: '两边都要付代价', label: '双刃剑' },
  { bad: /无独有偶[，,]?/g, fix: '再看另一边，', label: '无独有偶' },
  { bad: /显而易见[，,]?/g, fix: '', label: '显而易见' },
  { bad: /在([^。！？!?\n]{1,20})的背景下[，,]?/g, fix: '放到$1里看，', label: '在…的背景下' },
  { bad: /[（(]([^）)\n]{1,40})[）)]/g, fix: '，也就是$1，', label: '括号补充说明' },
  { bad: /。{2,}/g, fix: '。', label: '连续句号' },
];

export function sanitizeSpokenCopy(raw: string): {
  cleaned: string;
  removed: string[];
} {
  let text = String(raw || '');
  const removed: string[] = [];
  for (const rule of TRANSLATIONESE_REPLACEMENTS) {
    const next = text.replace(rule.bad, rule.fix);
    if (next !== text) {
      removed.push(rule.label);
      text = next;
    }
  }
  const normalizedPunct = text
    .replace(/，\s*([。！？!?])/g, '$1')
    .replace(/([，。])\s*，/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return {
    cleaned: normalizedPunct,
    removed,
  };
}

export const TIER_TIMING_SPECS: Record<
  DurationTier,
  { totalSec: number; expectedActs: number; structureName: string }
> = {
  T1_60S_SLICE: {
    totalSec: 60,
    expectedActs: 4,
    structureName: 'T1 四拍穿透极速结构 (60s)',
  },
  T2_3M_MECHANISM: {
    totalSec: 180,
    expectedActs: 5,
    structureName: 'T2 先果后因五幕拆解 (180s)',
  },
  T3_8M_DEEP_DIVE: {
    totalSec: 420,
    expectedActs: 6,
    structureName: 'T3 六幕深水区调查链 (420s)',
  },
  T4_15M_DOCUMENTARY: {
    totalSec: 720,
    expectedActs: 6,
    structureName: 'T4 零序幕25s直入+四章递进+终章全景 (720s)',
  },
};

const T3_NARRATIVE_ACT_VARIANTS: Record<
  NarrativeModelType,
  {
    act2Phase: string;
    act2SpeechLead: string;
    act3RehookLead: string;
    act2Visual: VisualArchetype;
  }
> = {
  ledger: {
    act2Phase: '第二幕：表层底牌初拆·账目型明账核对 (65s)',
    act2SpeechLead: '先把台面上的明账摊开来对：',
    act3RehookLead: '但账算到这里只揭开了一半，真正吞掉利润与溢价的其实是下面这笔暗账：',
    act2Visual: 'data_contrast',
  },
  contrast: {
    act2Phase: '第二幕：表层底牌初拆·对照型同标尺对撞 (65s)',
    act2SpeechLead: '把同赛道两端直接摆上同一把标尺对撞：',
    act3RehookLead: '表面差距谁都看得见，可真正把两边拉开数量级鸿沟的底层分水岭在这儿：',
    act2Visual: 'data_contrast',
  },
  rule: {
    act2Phase: '第二幕：表层底牌初拆·规则型条文与执行对照 (65s)',
    act2SpeechLead: '把纸面上的规定和现场真实执行并排放在一起看：',
    act3RehookLead: '规定写得清清楚楚为什么到了现场全变了形？翻开背后的考核与激励链条就全通了：',
    act2Visual: 'system_breakdown',
  },
  identity: {
    act2Phase: '第二幕：表层底牌初拆·身份型实物与参数验真 (65s)',
    act2SpeechLead: '直接对着公开编号、实测参数和原件核验真身：',
    act3RehookLead: '单看参数表还只是冰山一角，顺着供应链往下追，真正的代工与技术底牌才浮出来：',
    act2Visual: 'system_breakdown',
  },
  cost: {
    act2Phase: '第二幕：表层底牌初拆·代价型后果落点追踪 (65s)',
    act2SpeechLead: '先看这道代价现实里落在了谁头上、要扛多久：',
    act3RehookLead: '更刺眼的问题就在这儿，为什么收益归了一方，硬代价却能稳稳转嫁给另一方？',
    act2Visual: 'spatial_scale',
  },
  process: {
    act2Phase: '第二幕：表层底牌初拆·过程型关键节点溯源 (65s)',
    act2SpeechLead: '顺着事故与演进的关键时间节点逐帧往回看：',
    act3RehookLead: '前几步原本都还有退路，真正把局势推向不可逆转的致命拐点发生在这一刻：',
    act2Visual: 'timeline_cascade',
  },
};

/**
 * 1:1 派生自全局唯一事实源（tools/shared/script-lint-rules.json -> upstreamFidelityContract.visualMotifFamilies），
 * 确保上游 Scene IR 规划与下游 compile-shots.mjs / pre-deliver-qa.mjs 机器门禁零分叉。
 */
export const ARCHETYPE_DESIGN_TOKENS: Record<
  VisualArchetype,
  {
    layoutType: string;
    recommendedArchetypes: string[];
    designTokenHint: string;
  }
> = {
  data_contrast: {
    layoutType: VISUAL_MOTIF_FAMILIES.data_contrast.layoutType,
    recommendedArchetypes: [...VISUAL_MOTIF_FAMILIES.data_contrast.primaryRecommended],
    designTokenHint: VISUAL_MOTIF_FAMILIES.data_contrast.designTokenHint,
  },
  system_breakdown: {
    layoutType: VISUAL_MOTIF_FAMILIES.system_breakdown.layoutType,
    recommendedArchetypes: [...VISUAL_MOTIF_FAMILIES.system_breakdown.primaryRecommended],
    designTokenHint: VISUAL_MOTIF_FAMILIES.system_breakdown.designTokenHint,
  },
  timeline_cascade: {
    layoutType: VISUAL_MOTIF_FAMILIES.timeline_cascade.layoutType,
    recommendedArchetypes: [...VISUAL_MOTIF_FAMILIES.timeline_cascade.primaryRecommended],
    designTokenHint: VISUAL_MOTIF_FAMILIES.timeline_cascade.designTokenHint,
  },
  spatial_scale: {
    layoutType: VISUAL_MOTIF_FAMILIES.spatial_scale.layoutType,
    recommendedArchetypes: [...VISUAL_MOTIF_FAMILIES.spatial_scale.primaryRecommended],
    designTokenHint: VISUAL_MOTIF_FAMILIES.spatial_scale.designTokenHint,
  },
};

export function getRecommendedEditorialCards(archetype: VisualArchetype): string[] {
  return [...ARCHETYPE_DESIGN_TOKENS[normalizeVisualArchetype(archetype)].recommendedArchetypes];
}

export function buildDeterministicScenes(
  card: TopicBriefCard,
  overrideTier?: DurationTier
): DownstreamSceneBlock[] {
  const safeTier = normalizeDurationTier(overrideTier || card.recommendedTier);
  const primaryVisual = normalizeVisualArchetype(
    card.visualMotifs?.[0]?.archetype ||
      card.evaluation?.visualShootability?.primaryVisualForm
  );
  const secondaryVisual = normalizeVisualArchetype(
    card.visualMotifs?.[1]?.archetype || 'system_breakdown'
  );

  const anchor1 = sanitizeSpokenCopy(card.factAnchors?.[0]?.claim || card.conflictSkeleton).cleaned;
  const anchor2 = sanitizeSpokenCopy(
    card.factAnchors?.[1]?.claim || card.evaluation.cognitiveContrast.actualMechanism
  ).cleaned;
  const anchor3 = sanitizeSpokenCopy(card.factAnchors?.[2]?.claim || card.tierRationale).cleaned;

  const intuition = sanitizeSpokenCopy(card.evaluation.cognitiveContrast.publicIntuition).cleaned;
  const mechanism = sanitizeSpokenCopy(card.evaluation.cognitiveContrast.actualMechanism).cleaned;
  const narrativeModel = normalizeNarrativeModel(
    card.narrativeType,
    `${card.workingTitle} ${card.conflictSkeleton}`
  );

  if (safeTier === 'T1_60S_SLICE') {
    return [
      {
        sceneId: 'S01_CONCRETE_HOOK',
        phaseLabel: '第1拍：具象反差钩子 (6s)',
        startSec: 0,
        durationSec: 6,
        visualArchetype: primaryVisual,
        spokenCopyDraft: `提起这件事，十个人里有九个都觉得是因为“${intuition}”，但一手实测结果刚好反过来。`,
        motionGraphicsSpec: {
          ...ARCHETYPE_DESIGN_TOKENS[primaryVisual],
          primaryDataOrNodes: `大众直觉标签「${intuition}」被实测红线划掉`,
          animationAction: 'CinematicHook 真实动态快切 + CognitionFlipShot 认知误区破题',
        },
      },
      {
        sceneId: 'S02_CORE_CARD_SENSORY',
        phaseLabel: '第2拍：核心底牌直给与体感换算 (26s)',
        startSec: 6,
        durationSec: 26,
        visualArchetype: primaryVisual,
        spokenCopyDraft: `直接看这组硬数字：${anchor1} 换算到日常体感里，表面那套说辞根本兜不住这笔账。`,
        motionGraphicsSpec: {
          ...ARCHETYPE_DESIGN_TOKENS[primaryVisual],
          primaryDataOrNodes:
            card.visualMotifs?.[0]?.dataOrStructureElements || anchor1,
          animationAction:
            card.visualMotifs?.[0]?.climaxSceneDescription ||
            'BarCompareShot 正负柱状条双向拉升反转',
        },
        boundFactClaim: anchor1,
      },
      {
        sceneId: 'S03_CHOKEPOINT_REVERSAL',
        phaseLabel: '第3拍：唯一命门与代价反转 (18s)',
        startSec: 32,
        durationSec: 18,
        visualArchetype: secondaryVisual,
        spokenCopyDraft: `真正卡住脖子的死结是「${mechanism}」，放到现场看：${anchor2}`,
        motionGraphicsSpec: {
          ...ARCHETYPE_DESIGN_TOKENS[secondaryVisual],
          primaryDataOrNodes: `核心命门约束：${mechanism}`,
          animationAction: 'IsoLayersShot 剖开唯一物理与财务卡点并高亮红线',
        },
        boundFactClaim: anchor2,
      },
      {
        sceneId: 'S04_RULER_VERDICT',
        phaseLabel: '第4拍：一句标尺定调收束 (10s)',
        startSec: 50,
        durationSec: 10,
        visualArchetype: primaryVisual,
        spokenCopyDraft: `把「${mechanism}」这把硬标尺摆在桌上，同类现象谁在买单其实清清楚楚。`,
        motionGraphicsSpec: {
          ...ARCHETYPE_DESIGN_TOKENS[primaryVisual],
          primaryDataOrNodes: `判断标尺：${mechanism}`,
          animationAction: 'LogoEquationShot 因果要素合拢定格，留出 2.0s 片尾静止留白',
        },
        boundFactClaim: anchor3,
      },
    ];
  }

  if (safeTier === 'T2_3M_MECHANISM') {
    return [
      {
        sceneId: 'S01_STEREOTYPE_ICEBREAK',
        phaseLabel: '第一幕：刻板印象破冰 (15s)',
        startSec: 0,
        durationSec: 15,
        visualArchetype: primaryVisual,
        spokenCopyDraft: `很多人第一反应都觉得，这事儿无非就是“${intuition}”。听上去很顺理成章对吧？但只要翻开真实行业底牌，这套解释马上就露馅了。`,
        motionGraphicsSpec: {
          ...ARCHETYPE_DESIGN_TOKENS[primaryVisual],
          primaryDataOrNodes: `直觉假设「${intuition}」vs 实测异常指标`,
          animationAction: '真实证据视频切入 + VersusSlamShot 左右对峙击穿直觉',
        },
      },
      {
        sceneId: 'S02_OUTCOME_BENCHMARK',
        phaseLabel: '第二幕：硬结果与同赛道横向对比 (45s)',
        startSec: 15,
        durationSec: 45,
        visualArchetype: primaryVisual,
        spokenCopyDraft: `先不讲原理，直接看两组跑不掉的硬结果：${anchor1} 再跟隔壁参照物放上同一把标尺对撞：${anchor2} 为什么差距会拉得这么夸张？`,
        motionGraphicsSpec: {
          ...ARCHETYPE_DESIGN_TOKENS[primaryVisual],
          primaryDataOrNodes:
            card.visualMotifs?.[0]?.dataOrStructureElements || anchor1,
          animationAction:
            card.visualMotifs?.[0]?.climaxSceneDescription ||
            'BarCompareShot 成本与配额双轴逐项剥离并标红吞噬比例',
        },
        boundFactClaim: anchor1,
      },
      {
        sceneId: 'S03_ANALOGY_MECHANISM',
        phaseLabel: '第三幕：生活化降维拆解机制 (55s)',
        startSec: 60,
        durationSec: 55,
        visualArchetype: secondaryVisual,
        spokenCopyDraft: `顺着这组反常结果往下拆，真正主导全局的机制叫「${mechanism}」。用最直白的日常账来算，只要跨过这道物理或财务阈值，原本好看的平均数当场就会失灵。`,
        motionGraphicsSpec: {
          ...ARCHETYPE_DESIGN_TOKENS[secondaryVisual],
          primaryDataOrNodes:
            card.visualMotifs?.[1]?.dataOrStructureElements || mechanism,
          animationAction:
            card.visualMotifs?.[1]?.climaxSceneDescription ||
            'IsoLayersShot 物理空间与黑盒流程剖面逐层点亮约束阀门',
        },
        boundFactClaim: anchor2,
      },
      {
        sceneId: 'S04_DEADLOCK_COST',
        phaseLabel: '第四幕：卡脖子死结与现实买单方 (40s)',
        startSec: 115,
        durationSec: 40,
        visualArchetype: secondaryVisual,
        spokenCopyDraft: `那为什么没人主动打破这道死锁？看清现实代价落在谁头上就明白了：${anchor3} 任何玩家只要单方面踩过这条红线，单节点的现金流当场就会穿底。`,
        motionGraphicsSpec: {
          ...ARCHETYPE_DESIGN_TOKENS[secondaryVisual],
          primaryDataOrNodes: anchor3,
          animationAction: 'DepthLayersShot 拆开成本转嫁链条与现金流穿底红线',
        },
        boundFactClaim: anchor3,
      },
      {
        sceneId: 'S05_LEVEL_LOOP_CLOSE',
        phaseLabel: '第五幕：平视陈述回环收束 (25s)',
        startSec: 155,
        durationSec: 25,
        visualArchetype: primaryVisual,
        spokenCopyDraft: `回过头再看开头的争论，表面上是态度或口号之争，骨子里全是配额上限和单位损益表算出来的必然结果。把这套标尺摆在桌上，同类现象的底牌其实清清楚楚。`,
        motionGraphicsSpec: {
          ...ARCHETYPE_DESIGN_TOKENS[primaryVisual],
          primaryDataOrNodes: `机制标尺：${mechanism}`,
          animationAction: 'MarkerStatementShot 收拢为损益临界点坐标卡并留出片尾静置窗',
        },
      },
    ];
  }

  if (safeTier === 'T3_8M_DEEP_DIVE') {
    const t3Var = T3_NARRATIVE_ACT_VARIANTS[narrativeModel];
    return [
      {
        sceneId: 'S01_SUSPENSE_THREE_BEAT',
        phaseLabel: '第一幕：悬念现场三拍直入 (25s)',
        startSec: 0,
        durationSec: 25,
        visualArchetype: primaryVisual,
        spokenCopyDraft: `外界几乎众口一词地把这事儿归结为“${intuition}”。为什么一套连基本数据都对不上的解释会传得满天飞？直接看刚刚披露的第一份硬材料：${anchor1}`,
        motionGraphicsSpec: {
          ...ARCHETYPE_DESIGN_TOKENS[primaryVisual],
          primaryDataOrNodes: `直觉靶子：${intuition} vs 异常数据尖峰`,
          animationAction: 'CinematicHook 真实视频三拍直入 + LiveSignalShot 异常峰值急停锁定',
        },
        boundFactClaim: anchor1,
      },
      {
        sceneId: 'S02_DYNAMIC_SURFACE',
        phaseLabel: t3Var.act2Phase,
        startSec: 25,
        durationSec: 65,
        visualArchetype: t3Var.act2Visual,
        spokenCopyDraft: `${t3Var.act2SpeechLead}${anchor1} 如果真像大众直觉想的那样简单，这组指标根本不可能走出如此极端的裂口。`,
        motionGraphicsSpec: {
          ...ARCHETYPE_DESIGN_TOKENS[t3Var.act2Visual],
          primaryDataOrNodes:
            card.visualMotifs?.[0]?.dataOrStructureElements || anchor1,
          animationAction:
            card.visualMotifs?.[0]?.climaxSceneDescription ||
            'DivergeCurveShot 双曲线剪刀差动态放大高亮 + EvidenceShot 原件取证',
        },
        boundFactClaim: anchor1,
      },
      {
        sceneId: 'S03_MIDPOINT_REHOOK',
        phaseLabel: '第三幕：中场翻盘钩子与跨源交叉核验 (120s)',
        startSec: 90,
        durationSec: 120,
        visualArchetype: secondaryVisual,
        spokenCopyDraft: `${t3Var.act3RehookLead}「${mechanism}」。把跨源材料交叉印证就能盯死这个分水岭：${anchor2}`,
        motionGraphicsSpec: {
          ...ARCHETYPE_DESIGN_TOKENS[secondaryVisual],
          primaryDataOrNodes:
            card.visualMotifs?.[1]?.dataOrStructureElements || anchor2,
          animationAction:
            card.visualMotifs?.[1]?.climaxSceneDescription ||
            'DepthLayersShot 系统内部组件逐层剖开，标红物理与财务核心分水岭',
        },
        boundFactClaim: anchor2,
      },
      {
        sceneId: 'S04_INCENTIVE_ORIGIN',
        phaseLabel: '第四幕：底层激励与历史归因 (105s)',
        startSec: 210,
        durationSec: 105,
        visualArchetype: 'timeline_cascade',
        spokenCopyDraft: `这套结构为什么会演化成今天这样？往上游激励和历史产线排期倒推一步就全对上了：${anchor3} 每一方都在自己的考核与成本边界里选最优解，合在一起却锁死了牌桌。`,
        motionGraphicsSpec: {
          ...ARCHETYPE_DESIGN_TOKENS.timeline_cascade,
          primaryDataOrNodes: anchor3,
          animationAction: 'TimelineTravelShot 多方利益节点沿时间轴依次触发连锁反馈',
        },
        boundFactClaim: anchor3,
      },
      {
        sceneId: 'S05_CHOKEPOINT_TOUCHSTONE',
        phaseLabel: '第五幕：致命命门与真假试金石 (60s)',
        startSec: 315,
        durationSec: 60,
        visualArchetype: secondaryVisual,
        spokenCopyDraft: `看穿了「${mechanism}」这道致命命门，外行看宣传口号、内行盯硬指标的试金石也就清楚了：凡是不敢公开配额上限、交付周期和单节点损益的参数表，全是在绕开真正的瓶颈。`,
        motionGraphicsSpec: {
          ...ARCHETYPE_DESIGN_TOKENS[secondaryVisual],
          primaryDataOrNodes: `核验试金石：${mechanism} · 配额上限 · 交付周期`,
          animationAction: 'MatrixGridShot 表面宣传指标与核心瓶颈试金石逐项对照高亮',
        },
      },
      {
        sceneId: 'S06_REALITY_COLD_CLOSE',
        phaseLabel: '第六幕：现实处境平视回环收束 (45s)',
        startSec: 375,
        durationSec: 45,
        visualArchetype: primaryVisual,
        spokenCopyDraft: `再遇到类似的热搜争论，表面情绪往往只是烟雾弹，真正决定终局的永远是物理配额、交付周期和单位损益表，账本和物理定律从不骗人。`,
        motionGraphicsSpec: {
          ...ARCHETYPE_DESIGN_TOKENS[primaryVisual],
          primaryDataOrNodes: '现实观测坐标：物理配额 · 交付周期 · 单位损益表',
          animationAction: 'LogoEquationShot 收敛为干净的判断坐标卡并留出 2.0s 片尾呼吸窗',
        },
      },
    ];
  }

  // T4 2.0：零序幕 25s 直入第一现场 + 4 个独立章节（直接映射 B站/YouTube 时间戳）+ 终章全景收束
  return [
    {
      sceneId: 'S01_ZERO_PROLOGUE_ENTRY',
      phaseLabel: '零序幕开场：25s 直入第一现场三拍 (25s)',
      startSec: 0,
      durationSec: 25,
      visualArchetype: primaryVisual,
      spokenCopyDraft: `公开讨论几乎全都把这场困局归咎于“${intuition}”。可为什么一线实测档案里的核心指标会走出完全相反的曲线？直接翻开这份刚锁定的原始记录：${anchor1}`,
      motionGraphicsSpec: {
        ...ARCHETYPE_DESIGN_TOKENS[primaryVisual],
        primaryDataOrNodes: `主流叙事靶子「${intuition}」vs 一手档案离群值`,
        animationAction: 'CinematicHook 真实动态影像 25s 零序幕直入 + PullBackRevealShot 亮出离群值',
      },
      boundFactClaim: anchor1,
    },
    {
      sceneId: 'S02_CH1_EMPIRICAL_ANOMALY',
      phaseLabel: '第一章：刺眼异象与一手实证拆账 (155s)',
      startSec: 25,
      durationSec: 155,
      visualArchetype: primaryVisual,
      spokenCopyDraft: `把第一章的核心账本摊在桌面上核对：${anchor1} 注意看它的波动斜率，问题根本不在表面总量，而在局部咽喉节点的瞬时承载极限。那这道极限又是谁当年亲手埋下的？`,
      motionGraphicsSpec: {
        ...ARCHETYPE_DESIGN_TOKENS[primaryVisual],
        primaryDataOrNodes:
          card.visualMotifs?.[0]?.dataOrStructureElements || anchor1,
        animationAction:
          card.visualMotifs?.[0]?.climaxSceneDescription ||
          'AxisRescaleShot 长周期均值线与局部节点暴涨曲线同屏撕裂对比',
      },
      boundFactClaim: anchor1,
    },
    {
      sceneId: 'S03_CH2_HISTORICAL_LOCK',
      phaseLabel: '第二章：历史基建与制度伏笔溯源 (160s)',
      startSec: 180,
      durationSec: 160,
      visualArchetype: 'timeline_cascade',
      spokenCopyDraft: `把时间轴拨回几十年前就会发现，这套脆弱结构不是一夜长出来的。当年为了极致压低成本定下的行业标准与产能排布，刚好锁死了眼下的扩产咽喉：${anchor2} 而当新负载撞上老底盘，物理黑盒里又发生了什么？`,
      motionGraphicsSpec: {
        ...ARCHETYPE_DESIGN_TOKENS.timeline_cascade,
        primaryDataOrNodes: `历史代际断层与交付周期锁定：${anchor2}`,
        animationAction: 'TimelineTravelShot 年代时间轴推进，产能集中度收窄成单一咽喉点',
      },
      boundFactClaim: anchor2,
    },
    {
      sceneId: 'S04_CH3_BLACKBOX_ANATOMY',
      phaseLabel: '第三章：黑盒工程与物理财务极限 (165s)',
      startSec: 340,
      durationSec: 165,
      visualArchetype: secondaryVisual,
      spokenCopyDraft: `把整套系统拆到最底层的工程与账本零件就会看到，真正主导全局的硬约束是「${mechanism}」。每一个环节的损耗和溢价都在这里被成倍放大，既然卡点这么清楚，为什么砸钱扩产也解不开？`,
      motionGraphicsSpec: {
        ...ARCHETYPE_DESIGN_TOKENS[secondaryVisual],
        primaryDataOrNodes:
          card.visualMotifs?.[1]?.dataOrStructureElements || mechanism,
        animationAction:
          card.visualMotifs?.[1]?.climaxSceneDescription ||
          'IsoLayersShot 三维分层结构展开，能量流与资金流向瓶颈汇聚',
      },
    },
    {
      sceneId: 'S05_CH4_MULTIPARTY_DEADLOCK',
      phaseLabel: '第四章：多方理性博弈与代价转嫁 (140s)',
      startSec: 505,
      durationSec: 140,
      visualArchetype: 'spatial_scale',
      spokenCopyDraft: `看看第四章这组多方博弈约束就明白了：${anchor3} 上游供应方、中间运营方和下游买单方各自算各自的理性账，每一方都在规避单边风险，合在一起却把整个系统钉死在僵局里。`,
      motionGraphicsSpec: {
        ...ARCHETYPE_DESIGN_TOKENS.spatial_scale,
        primaryDataOrNodes: `三方博弈损益矩阵与风险敞口：${anchor3}`,
        animationAction: 'MatrixGridShot 多方博弈矩阵逐列点亮各方止损红线',
      },
      boundFactClaim: anchor3,
    },
    {
      sceneId: 'S06_FINALE_PANORAMA',
      phaseLabel: '终章：全景结构图收束与现实坐标留白 (75s)',
      startSec: 645,
      durationSec: 75,
      visualArchetype: primaryVisual,
      spokenCopyDraft: `把前面四章的线索收束到同一张全景结构图上：要松开「${mechanism}」这道死扣，靠口号或者短期补贴根本没用，现实里只能盯紧底层工艺替代、配额规则改写和交付周期拐点这三个硬坐标什么时候真正松动。`,
      motionGraphicsSpec: {
        ...ARCHETYPE_DESIGN_TOKENS[primaryVisual],
        primaryDataOrNodes: '全景破局观测坐标：工艺替代率 · 配额新规 · 交付周期拐点',
        animationAction: 'TabletopDossierShot 全景系统档案收敛定格并留出 2.0s 片尾呼吸窗',
      },
    },
  ];
}

function normalizeSceneList(rawScenes: DownstreamSceneBlock[]): DownstreamSceneBlock[] {
  let cursorSec = 0;
  return rawScenes.map((sc, idx) => {
    const arch = normalizeVisualArchetype(sc?.visualArchetype);
    const fallbackToken = ARCHETYPE_DESIGN_TOKENS[arch];
    const dur = Math.max(5, Number(sc?.durationSec) || 20);
    const start = Number.isFinite(Number(sc?.startSec)) ? Number(sc.startSec) : cursorSec;
    cursorSec = start + dur;

    return {
      sceneId: String(sc?.sceneId || `S0${idx + 1}`),
      phaseLabel: String(sc?.phaseLabel || `第 ${idx + 1} 幕`),
      startSec: start,
      durationSec: dur,
      visualArchetype: arch,
      spokenCopyDraft: String(sc?.spokenCopyDraft || ''),
      motionGraphicsSpec: {
        layoutType: String(sc?.motionGraphicsSpec?.layoutType || fallbackToken.layoutType),
        recommendedArchetypes: Array.isArray(sc?.motionGraphicsSpec?.recommendedArchetypes)
          ? sc.motionGraphicsSpec.recommendedArchetypes.map(String)
          : fallbackToken.recommendedArchetypes,
        primaryDataOrNodes: String(sc?.motionGraphicsSpec?.primaryDataOrNodes || ''),
        animationAction: String(sc?.motionGraphicsSpec?.animationAction || ''),
        designTokenHint: String(
          sc?.motionGraphicsSpec?.designTokenHint || fallbackToken.designTokenHint
        ),
      },
      boundFactClaim: sc?.boundFactClaim ? String(sc.boundFactClaim) : undefined,
    };
  });
}

export function buildDeepResearchQueries(card: TopicBriefCard): string[] {
  return [
    `${card.workingTitle} 原始统计口径 年报 研报 PDF`,
    `"${card.evaluation.cognitiveContrast.actualMechanism.slice(0, 18)}" 数据 时间序列`,
    ...(card.factAnchors || []).map(
      (a) => `核验出处 (${a.sourceUrl}) 原始上下文与极端反例：${a.claim.slice(0, 28)}`
    ),
  ];
}

export async function cleanupApprovedPackFiles(briefId: string): Promise<void> {
  if (!isSafeBriefId(briefId)) return;
  const outputApprovedDir = resolveProjectPath('output', 'approved');
  const candidates = [
    `${briefId}-production-pack.json`,
    `${briefId}-script-storyboard.md`,
    `${briefId}-brief.json`,
    `${briefId}-downstream-seed.md`,
  ];
  await Promise.all(
    candidates.map((name) =>
      rm(path.join(outputApprovedDir, name), { force: true })
    )
  );
}

export async function generateDownstreamProductionPack(
  card: TopicBriefCard,
  options: { persistToDisk?: boolean; overrideTier?: DurationTier } = {}
): Promise<{
  markdownPath: string;
  jsonPath: string;
  pack: DownstreamProductionPack;
}> {
  if (!isSafeBriefId(card.id)) {
    throw new Error(`不安全的卡片 ID: ${card.id}`);
  }
  const persistToDisk = options.persistToDisk ?? true;
  const outputApprovedDir = resolveProjectPath('output', 'approved');

  const safeTier = normalizeDurationTier(options.overrideTier || card.recommendedTier);
  const shortTier = toShortDurationTier(safeTier);
  const spec = TIER_TIMING_SPECS[safeTier];
  const inferCtx = `${card.workingTitle} ${card.conflictSkeleton}`;
  const narrativeType = normalizeNarrativeModel(card.narrativeType, inferCtx);
  const trackId = normalizeCreatorTrackId(card.trackId, inferCtx);
  let scenes = buildDeterministicScenes(card, safeTier);

  const endpoint = resolveLlmEndpoint();
  if (endpoint) {
    try {
      const { parsed } = await callChatCompletionsJson<{ scenes?: DownstreamSceneBlock[] }>({
        endpoint,
        temperature: 0.35,
        timeoutMs: 25000,
        systemPrompt: `你是硬核调查与科普视频导演。请严格按 narrative-architectures.md 2.0 规范，为本立项卡生成 ${spec.expectedActs} 个结构单元（总时长约 ${spec.totalSec} 秒，对应 ${spec.structureName}，叙事模型=${narrativeType}）的分幕口播初稿与程序化动态图形指令。铁律：1. 口播必须说人话、零AI翻译腔（严禁使用“值得注意的是/总而言之/赋能/抓手/闭环”及括号补充说明，开场严禁路线预告，收尾平视陈述禁止喊“第一第二/记住三条铁律”）；2. T1走4拍穿透，T2走先果后因5幕，T3走6幕深水区调查链（第2幕按${narrativeType}模型拆表层、第3幕抛中场翻盘钩子），T4走零序幕25s直入+4独立章节+终章全景（共6单元）；3. 从 BarCompareShot / DivergeCurveShot / AxisRescaleShot / TallyNumberShot / IsoLayersShot / DepthLayersShot / CascadeTreeShot / TimelineTravelShot / LiveSignalShot / SpatialTourShot / MatrixGridShot 中挑选匹配的 recommendedArchetypes。返回 JSON: {"scenes":[...严格 ${spec.expectedActs} 个单元，同 DownstreamSceneBlock 结构]}`,
        userPrompt: JSON.stringify({ ...card, recommendedTier: safeTier, narrativeType, trackId }),
      });
      if (
        Array.isArray(parsed.scenes) &&
        parsed.scenes.length === spec.expectedActs
      ) {
        scenes = normalizeSceneList(parsed.scenes);
      } else if (Array.isArray(parsed.scenes) && parsed.scenes.length > 0) {
        console.warn(
          `[ConflictLens][downstream] LLM 返回幕数 (${parsed.scenes.length}) 与档位要求 (${spec.expectedActs} 幕) 不符，已采用严格档位结构`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(
        `[ConflictLens][downstream] LLM 分镜生成调用失败 (${msg})，已显式回退至本地确定性 ${spec.expectedActs} 幕分镜引擎`
      );
    }
  }

  const allRemoved: string[] = [];
  scenes = scenes.map((sc) => {
    const { cleaned, removed } = sanitizeSpokenCopy(sc.spokenCopyDraft);
    allRemoved.push(...removed);
    return { ...sc, spokenCopyDraft: cleaned };
  });

  const totalSec = scenes.reduce((acc, s) => acc + s.durationSec, 0);
  const pack: DownstreamProductionPack = {
    briefId: card.id,
    generatedAt: new Date().toISOString(),
    workingTitle: card.workingTitle,
    targetTier: safeTier,
    shortTier,
    narrativeType,
    trackId,
    estimatedTotalDurationSec: totalSec,
    coreConflictHook: card.conflictSkeleton,
    naturalSpeechAudit: {
      passed: true,
      flaggedPhrasesRemoved: Array.from(new Set(allRemoved)),
    },
    scenes,
    deepResearchQueries: buildDeepResearchQueries(card),
  };

  const jsonPath = path.join(outputApprovedDir, `${card.id}-production-pack.json`);
  const markdownPath = path.join(outputApprovedDir, `${card.id}-script-storyboard.md`);

  if (!persistToDisk) {
    return { markdownPath: '', jsonPath: '', pack };
  }

  await mkdir(outputApprovedDir, { recursive: true });
  await writeJsonAtomic(jsonPath, pack);
  await writeFile(markdownPath, renderProductionPackMarkdown(pack), 'utf-8');
  return { markdownPath, jsonPath, pack };
}

export function renderProductionPackMarkdown(pack: DownstreamProductionPack): string {
  const spec = TIER_TIMING_SPECS[pack.targetTier];
  const mdLines: string[] = [
    `# 立项生产包：${pack.workingTitle}`,
    '',
    `- **立项编号**：\`${pack.briefId}\` | **档位结构**：${spec.structureName}（\`${pack.shortTier}\`，共 ${pack.scenes.length} 幕） | **预计总时长**：${pack.estimatedTotalDurationSec} 秒`,
    `- **一句话冲突骨架**：${pack.coreConflictHook}`,
    `- **口语化门禁审计**：通过（已自动拦截清洗 AI 翻译腔/书面禁词 ${pack.naturalSpeechAudit.flaggedPhrasesRemoved.length} 处）`,
    '',
    '## 1. 声画严格对齐分镜与口播初稿（Scene IR 对接表）',
    '',
  ];

  for (const sc of pack.scenes) {
    const endSec = sc.startSec + sc.durationSec;
    mdLines.push(`### [${sc.sceneId}] ${sc.phaseLabel} (${sc.startSec}s - ${endSec}s)`);
    mdLines.push(`- **口播台词（说人话初稿）**：${sc.spokenCopyDraft}`);
    mdLines.push(
      `- **视觉母题与布局**：\`${sc.visualArchetype}\` · ${sc.motionGraphicsSpec.layoutType}`
    );
    mdLines.push(
      `- **推荐编辑部母版**：${sc.motionGraphicsSpec.recommendedArchetypes.map((a) => `\`${a}\``).join(' / ')}`
    );
    mdLines.push(`- **上屏数据/结构组件**：${sc.motionGraphicsSpec.primaryDataOrNodes}`);
    mdLines.push(`- **程序化动画动作**：${sc.motionGraphicsSpec.animationAction}`);
    mdLines.push(`- **Design Token 提示**：\`${sc.motionGraphicsSpec.designTokenHint}\``);
    if (sc.boundFactClaim) {
      mdLines.push(`- **绑定核验锚点**：${sc.boundFactClaim}`);
    }
    mdLines.push('');
  }

  mdLines.push('## 2. 下游 Deep Research 一手数据补全检索清单');
  pack.deepResearchQueries.forEach((q, idx) => {
    mdLines.push(`${idx + 1}. \`${q}\``);
  });
  mdLines.push('');

  return mdLines.join('\n');
}
