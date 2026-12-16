import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { DurationTier, TopicBriefCard, VisualArchetype } from './schema.ts';
import {
  normalizeDurationTier,
  normalizeVisualArchetype,
  resolveProjectPath,
  writeJsonAtomic,
} from './utils.ts';

const TIER_LABELS: Record<DurationTier, string> = {
  T1_60S_SLICE: 'T1 · 60秒极速爆款档（4拍穿透结构）',
  T2_3M_MECHANISM: 'T2 · 2-4分钟深度拆解档（先果后因5幕式）',
  T3_8M_DEEP_DIVE: 'T3 · 5-10分钟专题调查档（6幕深水区调查链）',
  T4_15M_DOCUMENTARY: 'T4 · 10分钟+纪录片长片档（零序幕25s直入+4章+终章）',
};

const VISUAL_LABELS: Record<VisualArchetype, string> = {
  data_contrast: '悬殊数据动态对比',
  system_breakdown: '黑盒系统结构拆解',
  timeline_cascade: '时间线崩溃链路推演',
  spatial_scale: '空间尺度与流向对比',
};

const ENGINE_LABELS: Record<string, string> = {
  llm: '在线大模型主评',
  deterministic_heuristic: '本地确定性规则引擎',
};

export async function exportDailyMarkdownReport(
  briefs: TopicBriefCard[],
  dateStr = new Date().toISOString().slice(0, 10)
): Promise<string> {
  const outputDailyDir = resolveProjectPath('output', 'daily');
  await mkdir(outputDailyDir, { recursive: true });
  const activeCards = briefs.filter((b) => b.status !== 'auto_vetoed');
  const vetoedCards = briefs.filter((b) => b.status === 'auto_vetoed');

  const lines: string[] = [
    `# ConflictLens 每日选题立项简报 (${dateStr})`,
    '',
    `> 本次共扫描候选簇 **${briefs.length}** 组 | 通过四维硬指标 **${activeCards.length}** 张 | 红线一票否决拦截 **${vetoedCards.length}** 组`,
    '',
  ];

  activeCards.forEach((card, index) => {
    const safeTier = normalizeDurationTier(card.recommendedTier);
    const engineLabel =
      ENGINE_LABELS[card.evaluationEngine || 'deterministic_heuristic'] ||
      card.evaluationEngine ||
      '本地确定性规则引擎';
    lines.push(`## ${index + 1}. ${card.workingTitle}`);
    lines.push(
      `- **卡片 ID**：\`${card.id}\` | **当前状态**：\`${card.status}\` | **判据引擎**：${engineLabel}${card.engineDiagnostic ? ` (${card.engineDiagnostic})` : ''} | **跨层势能交叉**：${card.crossTierSynergy ? '是（高势能增量 × 大众痛点/爆款母题）' : '单层高密度线索'}`
    );
    lines.push(`- **一句话冲突骨架**：${card.conflictSkeleton}`);
    lines.push(
      `- **体量档位建议**：**${TIER_LABELS[safeTier]}** —— ${card.tierRationale}`
    );
    lines.push('');
    lines.push('### 核心视觉母题预判');
    for (const vm of card.visualMotifs || []) {
      const safeArch = normalizeVisualArchetype(vm.archetype);
      lines.push(
        `- **[${VISUAL_LABELS[safeArch]}]** ${vm.climaxSceneDescription}（视觉组件：${vm.dataOrStructureElements}）`
      );
    }
    lines.push('');
    lines.push('### 3+ 硬核事实锚点（已通过原始信源 URL 白名单核验）');
    for (const anchor of card.factAnchors || []) {
      const badge = anchor.urlVerifiedInInput ? '已核验出处' : '待二次核查';
      lines.push(
        `- **[${badge}]** ${anchor.claim} — [${anchor.sourceTitle}](${anchor.sourceUrl})`
      );
    }
    lines.push('');
    lines.push('### 四维正交判据快照');
    lines.push(
      `- **认知反差**：直觉「${card.evaluation.cognitiveContrast.publicIntuition}」 vs 真实机制「${card.evaluation.cognitiveContrast.actualMechanism}」`
    );
    lines.push(`- **视觉可拍性**：${card.evaluation.visualShootability.reasoning}`);
    lines.push(
      `- **时效半衰期**：\`${card.evaluation.halfLife.halfLifeCategory}\` — ${card.evaluation.halfLife.reasoning}`
    );
    lines.push('');
  });

  if (vetoedCards.length > 0) {
    lines.push('## 附录：被四维红线 / 品味防火墙自动一票否决的废题记录');
    for (const v of vetoedCards) {
      const reasons = [
        v.evaluation.cognitiveContrast.vetoReason,
        v.evaluation.factGranularity.vetoReason,
        v.evaluation.visualShootability.vetoReason,
        v.evaluation.halfLife.vetoReason,
      ].filter(Boolean);
      lines.push(`- ~~${v.workingTitle}~~ -> **淘汰原因**：${reasons.join('；')}`);
    }
    lines.push('');
  }

  const outPath = path.join(outputDailyDir, `daily-brief-${dateStr}.md`);
  await writeFile(outPath, lines.join('\n'), 'utf-8');
  return outPath;
}

export async function exportApprovedResearchPack(card: TopicBriefCard): Promise<string> {
  const outputApprovedDir = resolveProjectPath('output', 'approved');
  await mkdir(outputApprovedDir, { recursive: true });
  const safeTier = normalizeDurationTier(card.recommendedTier);
  const jsonPath = path.join(outputApprovedDir, `${card.id}-brief.json`);
  const mdPath = path.join(outputApprovedDir, `${card.id}-downstream-seed.md`);

  await writeJsonAtomic(jsonPath, card);

  const seedContent = `# 立项交接单：${card.workingTitle}

- **立项编号**：\`${card.id}\`
- **目标体量**：${TIER_LABELS[safeTier]}
- **立项时间**：${new Date().toISOString()}

## 1. 核心叙事钩子（前 15 秒破题骨架）
${card.conflictSkeleton}

- **大众直觉靶子（前 5 秒立靶）**：${card.evaluation.cognitiveContrast.publicIntuition}
- **底层机制反转（核心拆解线）**：${card.evaluation.cognitiveContrast.actualMechanism}

## 2. 视觉分镜与高潮画面预埋（对接下游分镜 / Scene IR）
${(card.visualMotifs || [])
  .map((m, idx) => {
    const safeArch = normalizeVisualArchetype(m.archetype);
    return `${idx + 1}. **[${VISUAL_LABELS[safeArch]}]** ${m.climaxSceneDescription}\n   - 画面数据/结构要素：${m.dataOrStructureElements}`;
  })
  .join('\n')}

## 3. 已锁定的初始事实锚点（严禁无出处扩写）
${(card.factAnchors || [])
  .map((a, idx) => `${idx + 1}. ${a.claim}\n   - 原始出处：[${a.sourceTitle}](${a.sourceUrl})`)
  .join('\n')}
`;

  await writeFile(mdPath, seedContent, 'utf-8');
  return mdPath;
}
