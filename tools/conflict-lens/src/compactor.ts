import { callChatCompletionsJson, resolveLlmEndpoint } from './llm-config.ts';
import type {
  NegativeFirewallStore,
  RejectCategory,
  RejectedPattern,
} from './schema.ts';
import {
  resolveProjectPath,
  writeJsonAtomic,
} from './utils.ts';

const CATEGORY_META_PATTERNS: Record<
  RejectCategory,
  { label: string; generalizedPrinciple: string }
> = {
  common_sense_fluff: {
    label: '常识废话与表层归因',
    generalizedPrinciple:
      '凡将复杂商业/社会结果归结为“竞争激烈、内卷加剧、提高认知、重视用户体验”等任何人都能猜到的表层废话，且未能拆解到具体财务科目、物理瓶颈或博弈契约条款的选题，一律前置一票否决。',
  },
  unshootable_abstract: {
    label: '缺乏程序化视觉抓手',
    generalizedPrinciple:
      '凡核心论点属于纯抽象哲学思辨、职场情绪共鸣或宏观口号，无法具象化为“悬殊数据曲线对比、空间平面切割、黑盒结构拆解或时间线崩溃推演”四类画面之一的选题，一律前置一票否决。',
  },
  overwashed_cliche: {
    label: '全网洗稿陈旧母题',
    generalizedPrinciple:
      '凡复用大众营销号已反复讲烂的二手商业故事或陈年旧账，且没有最新财报/论文/判例带来反常识增量结论的选题，一律前置一票否决。',
  },
  weak_evidence: {
    label: '硬核锚点密度不足',
    generalizedPrinciple:
      '凡无法在原始一手信源中锁定至少 3 个精确量级数字、极端工程案例或具体利益博弈条款的空泛议题，一律前置一票否决。',
  },
  ephemeral_gossip: {
    label: '短命吃瓜无常青机制',
    generalizedPrinciple:
      '凡半衰期短于 48 小时的人物八卦、公关骂战或突发碎片新闻，若无法借壳切入背后的常青制度/商业核算模型，一律前置一票否决。',
  },
  cheap_marketing_tone: {
    label: '廉价焦虑与阴谋论腔调',
    generalizedPrinciple:
      '凡依赖惊悚标题党、阴谋论叙事或制造廉价阶层焦虑吸引眼球，而非依靠硬核因果链制造智识爽感的选题，一律前置一票否决。',
  },
};

export async function compactNegativeFirewall(
  firewall: NegativeFirewallStore,
  forceCompact = false
): Promise<{
  compactedCount: number;
  newStandingRules: string[];
  updatedFirewall: NegativeFirewallStore;
}> {
  const firewallPath = resolveProjectPath('data', 'rejected_patterns.json');
  const uncompacted = (firewall.rejectedHistory || []).filter(
    (r) => !r.compactedIntoRule
  );
  if (!forceCompact && uncompacted.length < 5) {
    return {
      compactedCount: 0,
      newStandingRules: [],
      updatedFirewall: firewall,
    };
  }

  const byCategory = new Map<RejectCategory, RejectedPattern[]>();
  for (const item of uncompacted) {
    const list = byCategory.get(item.category) || [];
    list.push(item);
    byCategory.set(item.category, list);
  }

  const newStandingRules: string[] = [];
  const compactedIds = new Set<string>();

  const endpoint = resolveLlmEndpoint();
  if (endpoint && uncompacted.length >= 2) {
    try {
      const { parsed } = await callChatCompletionsJson<{
        rules?: string[];
        blacklistWords?: string[];
      }>({
        endpoint,
        temperature: 0.2,
        timeoutMs: 12000,
        systemPrompt:
          '你是选题品味防火墙规则归纳器。请把用户近期零散的毙稿记录归纳为 1-3 条高度泛化、边界清晰、不会误伤硬核好题的「母题级一票否决规则」，并提取需要永久拉黑的套路词根。返回 JSON: {"rules":["规则1"],"blacklistWords":["套路词1"]}',
        userPrompt: JSON.stringify(
          uncompacted.map((u) => ({
            category: u.category,
            title: u.rejectedTitle,
            skeleton: u.conflictSkeleton,
            reason: u.userOneLineReason,
          }))
        ),
      });

      for (const r of parsed.rules || []) {
        if (r && !firewall.standingNegativeRules.includes(r)) {
          firewall.standingNegativeRules.push(r);
          newStandingRules.push(r);
        }
      }
      for (const w of parsed.blacklistWords || []) {
        if (w && w.length >= 3 && !firewall.globalLexicalBlacklist.includes(w)) {
          firewall.globalLexicalBlacklist.push(w);
        }
      }
      if ((parsed.rules || []).length > 0) {
        uncompacted.forEach((u) => compactedIds.add(u.id));
      }
    } catch (err) {
      console.warn(
        `[ConflictLens WARN] 负样本归纳 LLM 调用异常 (${err instanceof Error ? err.message : String(err)})，已回退本地分类归纳器`
      );
    }
  }

  if (compactedIds.size === 0) {
    for (const [cat, items] of byCategory.entries()) {
      if (!forceCompact && items.length < 2) continue;
      const meta = CATEGORY_META_PATTERNS[cat] || CATEGORY_META_PATTERNS.common_sense_fluff;

      const allCatHistory = (firewall.rejectedHistory || []).filter(
        (h) => h.category === cat
      );
      const userNotes = Array.from(
        new Set(
          allCatHistory
            .slice(-4)
            .map((i) => i.userOneLineReason.trim())
            .filter(Boolean)
        )
      ).join('；');

      const synthesizedRule = `[品味归纳·${meta.label}] ${meta.generalizedPrinciple}（近期审稿高频雷区：${userNotes}）`;

      const prefix = `[品味归纳·${meta.label}]`;
      const existingIdx = firewall.standingNegativeRules.findIndex((r) =>
        r.startsWith(prefix)
      );
      if (existingIdx >= 0) {
        firewall.standingNegativeRules[existingIdx] = synthesizedRule;
      } else {
        firewall.standingNegativeRules.push(synthesizedRule);
      }
      newStandingRules.push(synthesizedRule);

      for (const it of items) {
        compactedIds.add(it.id);
        for (const kw of it.blockedKeywords || []) {
          if (kw && kw.length >= 2 && !firewall.globalLexicalBlacklist.includes(kw)) {
            firewall.globalLexicalBlacklist.push(kw);
          }
        }
      }
    }
  }

  if (compactedIds.size > 0) {
    for (const item of firewall.rejectedHistory) {
      if (compactedIds.has(item.id)) {
        item.compactedIntoRule = true;
      }
    }
    const now = new Date().toISOString();
    firewall.lastCompactedAt = now;
    firewall.updatedAt = now;
    await writeJsonAtomic(firewallPath, firewall);
  }

  return {
    compactedCount: compactedIds.size,
    newStandingRules,
    updatedFirewall: firewall,
  };
}
