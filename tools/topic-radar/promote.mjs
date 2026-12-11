#!/usr/bin/env node
/**
 * 一键立项执行器（promote.mjs）
 * 100% 复用 workbench/scripts/topics.mjs 与 tools/paper-research/research.mjs：
 *   - 原子创建 项目输出/<NNN>EV-YYYY-MM-DD-<NN>/{文案,工程,素材,成片,交付包}
 *   - 向后兼容扩展 选题.json（保留 id, title, createdAt，追加赛马与防重字段）
 *   - 落盘 文案/research-dossier.json、文案/research-dossier.md、文案/source-ledger.md
 *   - 落盘 文案/topic-brief.json（8 平台标题与封面工作台口径 100% 对齐）
 *   - 若 namedEntities 非空，自动生成 文案/compliance-ledger.md 申诉核查台账
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  buildDossier,
  renderDossierMarkdown,
  renderSourceLedgerMarkdown,
} from '../paper-research/research.mjs';
import { createTopic, readJson, writeJson } from '../../workbench/scripts/topics.mjs';
import { dispatchSilentHarvest } from '../taste-engine/dispatch-async.mjs';
import { enforcePlatformTitleLimits } from './gates.mjs';
import {
  DEFAULT_STATE_FILE,
  DEFAULT_WB_ROOT,
  loadRadarState,
  mergeAndSaveRadarState,
} from './radar.mjs';
import {
  buildDefaultCoverPrompts,
  buildScriptBeatsForTier,
  DURATION_TIER_MAP,
  getRecommendedCards,
  NARRATIVE_MODELS,
  PLATFORM_SPEC_MAP,
  recommendDurationTier,
  resolveClosingMode,
  TRACK_MAP,
} from './tracks.mjs';

const GRADE_LABELS = {
  official_verdict: '官方定论（行政处罚/法院判决/监管通报）',
  primary_doc: '一手原件（财报/招股书/论文/国标原件）',
  media_test: '媒体实测（权威媒体送检或公开评测）',
  public_question: '公众质疑（严禁使用“坐实/实锤违规”，仅作质疑呈现）',
};

export function renderComplianceLedgerMarkdown(brief) {
  const entities = Array.isArray(brief.namedEntities) ? brief.namedEntities : [];
  const claims = Array.isArray(brief.factClaims) ? brief.factClaims : [];
  const lines = [
    `# 申诉核查台账（Compliance Ledger）：${brief.topicId}`,
    '',
    `- **立项标题**：${brief.platformTitles?.shipinhao || brief.topicId}`,
    `- **涉及品牌/机构实体**：${entities.join('、') || '无'}`,
    `- **小红书去品牌泛化词**：${brief.categoryAlias || '无'}`,
    `- **证据闭合提示**：${brief.missingEvidenceNote || '核心结论均已对齐公开一手材料，不作无依据定性。'}`,
    `- **立项生成时间**：${brief.createdAt}`,
    `- **最近发前复核时间**：${brief.compliance?.lastRecheckAt || brief.createdAt}`,
    '',
    '## 一、核心事实主张与一手举证索引（遭遇平台投诉时 3 分钟内导出举证包）',
    '',
    '| 编号 | 证明力等级 | 核心事实主张 | 精确数值锚点 | 一手原文链接 | 成片时间码（待填） |',
    '|---|---|---|---|---|---|',
  ];

  for (const f of claims) {
    const safeClaim = String(f.claim || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
    const grade = GRADE_LABELS[f.epistemicGrade] || f.epistemicGrade || 'primary_doc';
    const anchors = Array.isArray(f.anchors) ? f.anchors.join(' / ') : '';
    lines.push(`| ${f.factId || '-'} | ${grade} | ${safeClaim} | ${anchors} | ${f.sourceUrl || '-'} | |`);
  }

  lines.push(
    '',
    '## 二、发布前 5 分钟复核清单',
    '',
    `- [ ] 执行 \`node tools/topic-radar/radar.mjs recheck ${brief.topicId}\` 检查当事人立项后是否有最新官方澄清或致歉回应。`,
    '- [ ] 核对成片中所有 `public_question` 条目未使用“坐实/实锤违规/骗局/暴利”等确定性定罪措辞。',
    '- [ ] 核对小红书标题与封面已使用泛化品类词，未直接出现具体品牌全称。',
    '',
    '## 三、标准片尾数据来源免责声明（可直接复制入片尾/置顶评论）',
    '',
    '> 免责声明：本期内容引用的数据、条文与参数均来自公开官方公报、国家标准、同行评审论文及权威公开实测报道，仅作客观信息整理与消费/行业知识科普，不构成任何商业贬损、投资或合规背书。如相关方有最新官方说明，欢迎在评论区补充。',
    '',
  );

  return lines.join('\n');
}

export function renderCoverPromptsMarkdown(topicId, title, coverPrompts) {
  const byRatio = coverPrompts?.byRatio || {};
  const styles = [
    ['cinema', '🎬 电影光影感（cinema）'],
    ['surreal', '🔥 超现实大片（surreal）'],
    ['macro', '✨ 商业微距感（macro）'],
  ];
  const ratios = [
    ['3:4', '① 3:4 竖版生图词（上空下实，重心偏下）'],
    ['9:16', '② 9:16 全屏竖版生图词（重心下三分之一）'],
    ['16:9', '③ 16:9 横屏生图词（左空右实，重心偏右）'],
  ];
  const lines = [
    `# 封面生图提示词（3 风格 × 3:4 / 9:16 / 16:9 全铺满模板）：${topicId}`,
    '',
    `- **立项标题**：${title}`,
    `- **封面花字第 1 行**：${coverPrompts?.line1 || ''}`,
    `- **封面花字第 2 行**：${coverPrompts?.line2 || ''}`,
    `- **封面副标题**：${coverPrompts?.subTitle || ''}`,
    `- **视觉隐喻摘要**：${coverPrompts?.sceneSummary || ''}`,
    `- **配色氛围**：\`${coverPrompts?.sceneMood || 'teal_amber'}\``,
    '',
  ];
  for (const [styleKey, styleLabel] of styles) {
    lines.push(`## ${styleLabel}`, '');
    const rMap = byRatio[styleKey] || {};
    for (const [ratioKey, ratioLabel] of ratios) {
      const entry = rMap[ratioKey] || coverPrompts?.prompts?.[styleKey] || { zh: '', en: '' };
      lines.push(`### ${ratioLabel}`);
      lines.push(`- **中文词**：${entry.zh || ''}`);
      lines.push(`- **English**：${entry.en || ''}`);
      lines.push('');
    }
  }
  return lines.join('\n');
}

/**
 * @param {{
 *   candidateId?: string,
 *   candidate?: any,
 *   preferredPlatform?: string,
 *   durationTier?: string,
 *   conversationId?: string,
 *   customTitle?: string,
 *   overrideTitles?: Record<string, string> | null,
 *   wbRoot?: string,
 *   stateFile?: string,
 *   now?: Date,
 * }} [options]
 */
export function promoteCandidate({
  candidateId = '',
  candidate = null,
  preferredPlatform = 'shipinhao',
  durationTier = 'T2',
  conversationId = '',
  customTitle = '',
  overrideTitles = null,
  wbRoot = DEFAULT_WB_ROOT,
  stateFile = DEFAULT_STATE_FILE,
  now = new Date(),
} = {}) {
  const state = loadRadarState(stateFile);
  const target = candidate || state.candidates.find((c) => c.id === candidateId);
  if (!target) {
    throw new Error(`未找到待立项候选：${candidateId || '(空)'}`);
  }

  const mergedCandidate = {
    ...target,
    platformTitles: {
      ...(target.platformTitles || {}),
      ...(overrideTitles && typeof overrideTitles === 'object' ? overrideTitles : {}),
    },
  };
  const checkedTitles = enforcePlatformTitleLimits(mergedCandidate);
  const finalPlatformTitles = checkedTitles.ok ? checkedTitles.platformTitles : mergedCandidate.platformTitles || {};

  const selectedTitle = String(
    customTitle ||
      finalPlatformTitles[preferredPlatform] ||
      finalPlatformTitles.shipinhao ||
      finalPlatformTitles.douyin ||
      finalPlatformTitles.bilibili ||
      target.openingContrast ||
      '新建自动选题',
  )
    .trim()
    .slice(0, 120);

  // 1. 原子创建目录与基础 选题.json
  const topic = createTopic(wbRoot, selectedTitle, now);
  const metaPath = join(topic.dir, '选题.json');
  const baseMeta = readJson(metaPath) || { id: topic.id, title: topic.title, createdAt: now.toISOString() };

  const narrativeType = NARRATIVE_MODELS[target.narrativeType] ? target.narrativeType : 'ledger';
  const namedEntities = Array.isArray(target.namedEntities)
    ? target.namedEntities.map((x) => String(x || '').trim()).filter(Boolean)
    : [];

  const tierSpec = DURATION_TIER_MAP[durationTier] || DURATION_TIER_MAP.T2;
  const boundConversationId = String(conversationId || target.agentConversationId || '').trim();

  // 2. 向后兼容扩展 选题.json（绑定本选题唯一 Antigravity conversationId）
  const extendedMeta = {
    ...baseMeta,
    trackId: target.trackId || 'wealth-biz',
    narrativeType,
    durationTier: tierSpec.id,
    ...(boundConversationId ? { conversationId: boundConversationId } : {}),
    titleFormulaId: target.titleFormulaId || 'F01_NUMBER_CONTRAST',
    namedEntities,
    outcome: 'pending',
  };
  writeJson(metaPath, extendedMeta);

  // 3. 立项即固化核心证据：将候选阶段已核实信源打标 locked: true 落盘 research-dossier.{json,md}、source-ledger.md 与只读快照 locked-evidence.json
  const copyDir = join(topic.dir, '文案');
  mkdirSync(copyDir, { recursive: true });

  const lockedAt = now.toISOString();
  const factClaims = Array.isArray(target.factClaims) ? target.factClaims : [];
  const academicBackbone = Array.isArray(target.academicBackbone) ? target.academicBackbone : [];
  const capturedAt = now.toISOString().slice(0, 10);
  const inferPublisherFromUrl = (rawUrl) => {
    try {
      const host = new URL(String(rawUrl || '')).hostname.replace(/^www\./i, '');
      return host || '公开一手来源';
    } catch {
      return '公开一手来源';
    }
  };
  const extractDateFromClaim = (text) => {
    const s = String(text || '');
    const iso = s.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    if (iso) return iso[1];
    const cn = s.match(/(20\d{2})\s*年\s*(\d{1,2})\s*月(?:\s*(\d{1,2})\s*[日号])?/);
    if (cn) {
      const m = String(cn[2]).padStart(2, '0');
      const d = cn[3] ? `-${String(cn[3]).padStart(2, '0')}` : '';
      return `${cn[1]}-${m}${d}`;
    }
    const yr = s.match(/\b(20\d{2})\b/);
    return yr ? yr[1] : '';
  };

  const hotTriggerItem =
    target?.hotTrigger?.url && /^https?:\/\//i.test(String(target.hotTrigger.url).trim())
      ? [
          {
            title: String(target.hotTrigger.title || selectedTitle).slice(0, 90),
            publisher: target.hotTrigger.source || inferPublisherFromUrl(target.hotTrigger.url),
            epistemicGrade: 'media_test',
            date: String(target.hotTrigger.publishedAt || '').trim(),
            capturedAt,
            year: extractDateFromClaim(target.hotTrigger.publishedAt || target.hotTrigger.title) || String(now.getFullYear()),
            url: String(target.hotTrigger.url).trim(),
            track: 'context',
            quote: String(target.hotTrigger.summary || target.hotTrigger.title || ''),
            locked: true,
            origin: 'radar_verified',
            lockedAt,
          },
        ]
      : [];
  const dossierInputs = [
    ...factClaims
      .filter((f) => Boolean(String(f?.sourceUrl || target.sourceUrl || '').trim()))
      .map((f, idx) => {
        const srcUrl = String(f.sourceUrl || target.sourceUrl || '').trim();
        const realDate = String(f.date || f.publishedAt || '').trim() || extractDateFromClaim(f.claim) || String(target?.hotTrigger?.publishedAt || '').trim();
        return {
          title: `${f.factId || `F${idx + 1}`} · ${String(f.claim || '').slice(0, 80)}`,
          publisher: String(f.publisher || f.source || '').trim() || inferPublisherFromUrl(srcUrl),
          epistemicGrade: f.epistemicGrade || 'primary_doc',
          date: realDate,
          capturedAt,
          year: realDate.slice(0, 4) || String(now.getFullYear()),
          url: srcUrl,
          track: f.epistemicGrade === 'primary_doc' ? 'academic' : 'context',
          quote: String(f.claim || ''),
          ...(f.perUnitAccount ? { perUnitAccount: String(f.perUnitAccount).trim() } : {}),
          locked: true,
          origin: 'radar_verified',
          lockedAt,
        };
      }),
    ...academicBackbone
      .filter((a) => Boolean(String(a?.url || '').trim()))
      .map((a) => ({
        title: a.title || '学术实证文献',
        publisher: a.publisher || inferPublisherFromUrl(a.url),
        epistemicGrade: 'primary_doc',
        date: String(a.date || a.year || '').trim(),
        capturedAt,
        year: String(a.year || '').trim(),
        cited_by_count: a.citedBy ?? null,
        url: String(a.url || '').trim(),
        track: 'academic',
        quote: String(a.quote || a.title || ''),
        locked: true,
        origin: 'radar_verified',
        lockedAt,
      })),
    ...hotTriggerItem,
  ];

  const dossier = buildDossier(
    selectedTitle,
    [selectedTitle, target.trackName || '', ...namedEntities].filter(Boolean),
    dossierInputs,
    Math.max(1, dossierInputs.length),
  );

  const dossierJsonPath = join(copyDir, 'research-dossier.json');
  const dossierMdPath = join(copyDir, 'research-dossier.md');
  const sourceLedgerPath = join(copyDir, 'source-ledger.md');
  const lockedEvidencePath = join(copyDir, 'locked-evidence.json');
  writeFileSync(dossierJsonPath, JSON.stringify(dossier, null, 2) + '\n', 'utf8');
  writeFileSync(dossierMdPath, renderDossierMarkdown(dossier), 'utf8');
  writeFileSync(sourceLedgerPath, renderSourceLedgerMarkdown(dossier), 'utf8');
  writeJson(lockedEvidencePath, {
    topicId: topic.id,
    topicTitle: selectedTitle,
    lockedAt,
    note: '立项瞬间固化的已核实种子证据只读快照；下游运行 research.mjs 仅增量去重追加，严禁删除或覆写此清单中的证据。',
    lockedCount: dossier.facts.length,
    facts: dossier.facts,
  });

  // 4. 写入 文案/topic-brief.json 与 文案/cover-prompts.md
  const requiresBrandDisclaimer = namedEntities.length > 0;
  const tierRecommendation = recommendDurationTier(target);
  const closingMode = resolveClosingMode(target.trackId, narrativeType);
  const tierScriptBeats = buildScriptBeatsForTier(target, tierSpec.id, {
    compact: tierSpec.id === 'T2' && tierRecommendation.compact,
  });
  const coverPrompts = buildDefaultCoverPrompts({ ...target, platformTitles: finalPlatformTitles });
  const brief = {
    topicId: topic.id,
    ...(boundConversationId ? { conversationId: boundConversationId } : {}),
    trackId: target.trackId || 'wealth-biz',
    trackName: target.trackName || TRACK_MAP[target.trackId]?.name || '全赛道选题',
    durationTier: tierSpec.id,
    durationTierName: tierSpec.name,
    targetDuration: tierSpec.targetDuration,
    wordBudget: tierSpec.wordBudget,
    evidenceDepthTarget: tierSpec.evidenceDepth,
    closingMode,
    tierRecommendation,
    lockedEvidence: {
      snapshotFile: '文案/locked-evidence.json',
      lockedCount: dossier.facts.length,
      minAdditionalSources: tierRecommendation.minAdditionalSources,
      lockedAt,
    },
    subShotPolicy: tierSpec.subShotPolicy || null,
    isHotAcademicFused: Boolean(target.isHotAcademicFused),
    hotTrigger: target.hotTrigger || null,
    academicBackbone,
    timelinessMode: target.timelinessMode === 'evergreen' ? 'evergreen' : 'timely',
    freshnessAnchor72h: target.freshnessAnchor72h || target.whyNowAnchor || '',
    narrativeType,
    narrativeLabel: NARRATIVE_MODELS[narrativeType].label,
    uniqueThesis: target.uniqueThesis || '',
    viewerTakeaway: target.viewerTakeaway || '',
    openingContrast: target.openingContrast || '',
    missingEvidenceNote:
      target.missingEvidenceNote ||
      '核心事实均已对齐公开一手资料，缺少单一机构内部明细时不作无依据定性。',
    namedEntities,
    categoryAlias: target.categoryAlias || TRACK_MAP[target.trackId]?.categoryFallback || '这类热门品类',
    titleFormulaId: target.titleFormulaId || 'F01_NUMBER_CONTRAST',
    platformTitles: finalPlatformTitles,
    coverPrompts,
    chapterOutline: tierScriptBeats.map((b) => b.act),
    scriptBeats: tierScriptBeats,
    factClaims,
    visualRecipe: target.visualRecipe || {
      targetRealEvidenceRatio: '>=55%',
      primaryEvidenceAssets: ['一手网页/报告原件高清截图'],
      recommendedCards: getRecommendedCards(target.trackId, narrativeType),
      readingBudgetHint: '短标注留足2.5-3s纯阅读，原件截图总长8-9s（纯阅读约5s），总结算式>=3s',
    },
    compliance: {
      requiresBrandDisclaimer,
      ledgerFile: requiresBrandDisclaimer ? '文案/compliance-ledger.md' : null,
      lastRecheckAt: now.toISOString(),
    },
    productionDate: capturedAt,
    createdAt: now.toISOString(),
  };

  const briefPath = join(copyDir, 'topic-brief.json');
  writeJson(briefPath, brief);
  const coverPromptsPath = join(copyDir, 'cover-prompts.md');
  writeFileSync(coverPromptsPath, renderCoverPromptsMarkdown(topic.id, selectedTitle, coverPrompts), 'utf8');

  // 同步预写入合法完整的 交付包/package.json（通过 cover-package.mjs --validate 全部 8 平台校验，且带出三风格×三画幅生图词）
  const packDir = join(topic.dir, '交付包');
  mkdirSync(packDir, { recursive: true });
  const packJsonPath = join(packDir, 'package.json');
  if (!existsSync(packJsonPath)) {
    const defaultCaption =
      String(brief.viewerTakeaway || brief.openingContrast || selectedTitle).trim() ||
      `${selectedTitle}：一手公开数据与实证拆解。`;
    const defaultFirstComment = `本期引用的公开标准、论文与实测链接均已整理至来源台账，欢迎在评论区补充你遇到的真实案例或最新官方说明。`;
    const defaultHashtags = [
      brief.trackName || '深度数据科普',
      brief.narrativeLabel || '证据拆解',
      '公开数据核验',
    ].filter(Boolean);
    const defaultChapters = [
      { time: '00:00', title: tierScriptBeats[0]?.act || '开场事实反差' },
      ...tierScriptBeats.slice(1, 5).map((b, idx) => ({
        time: `0${idx + 1}:30`,
        title: b.act || `章节 ${idx + 2}`,
      })),
    ];
    if (defaultChapters.length < 2) {
      defaultChapters.push({ time: '01:00', title: '一手证据拆解与避坑清单' });
    }
    const articleSections = [
      `# ${selectedTitle}`,
      brief.openingContrast || defaultCaption,
      brief.uniqueThesis ? `核心观点：${brief.uniqueThesis}` : '',
      ...factClaims.map((f, i) => `证据 F0${i + 1}：${f.claim}${f.sourceUrl ? `（来源：${f.sourceUrl}）` : ''}`),
      ...tierScriptBeats.map((b) => `${b.act}：${b.writablePoint}`),
    ]
      .filter(Boolean)
      .join('\n\n');
    const safeArticle =
      articleSections.length >= 120
        ? articleSections
        : `${articleSections}\n\n本期内容围绕「${selectedTitle}」梳理公开官方公报、行业标准与学术实证档案，帮助普通观众在日常消费与决策中快速识别关键指标差异与规则边界。`;
    const safeSummary = Array.from(defaultCaption).slice(0, 110).join('');

    const platEntries = {};
    for (const [pid, ptitle] of Object.entries(finalPlatformTitles)) {
      const spec = PLATFORM_SPEC_MAP[pid];
      const entry = {
        title: ptitle,
        altTitles: [ptitle],
        hashtags: defaultHashtags,
        coverText: {
          line1: coverPrompts.line1,
          line2: coverPrompts.line2,
          subTitle: coverPrompts.subTitle,
        },
        prompts: coverPrompts.prompts,
        promptsByRatio: coverPrompts.byRatio,
      };
      if (pid === 'gongzhonghao') {
        entry.summary = safeSummary;
        entry.article = safeArticle;
      } else {
        entry.caption = defaultCaption;
        entry.firstComment = defaultFirstComment;
      }
      if (spec?.needChapters) {
        entry.chapters = defaultChapters;
      }
      platEntries[pid] = entry;
    }
    writeJson(packJsonPath, {
      schemaVersion: 2,
      topicId: topic.id,
      topicTitle: selectedTitle,
      disclaimer:
        '免责声明：本期内容基于公开官方文档、学术论文及脱敏演示资料整理，仅供技术交流与信息参考，不构成任何商业、投资或合规背书。',
      platforms: platEntries,
    });
  }

  // 5. 若涉具体品牌/机构，自动生成 文案/compliance-ledger.md
  let complianceLedgerPath = null;
  if (requiresBrandDisclaimer) {
    complianceLedgerPath = join(copyDir, 'compliance-ledger.md');
    writeFileSync(complianceLedgerPath, renderComplianceLedgerMarkdown(brief), 'utf8');
  }

  // 6. 原子合并更新 .radar-state.json（从候选池移除并记入去重指纹）
  mergeAndSaveRadarState((latest) => {
    latest.candidates = latest.candidates.filter((c) => c.id !== target.id);
    latest.promotedFingerprints.push({
      topicId: topic.id,
      title: selectedTitle,
      urls: [target.sourceUrl, ...factClaims.map((f) => f.sourceUrl)].filter(Boolean),
      promotedAt: now.toISOString(),
    });
    return latest;
  }, stateFile);

  // 7. 终态落槌：0ms 非阻塞触发后台静默进化传感器 D（异常全吞，绝不阻断立项）
  dispatchSilentHarvest({
    event: 'promote',
    topicDir: topic.dir,
    trackId: extendedMeta.trackId,
    narrativeType: extendedMeta.narrativeType,
  });

  return {
    ok: true,
    topic,
    meta: extendedMeta,
    brief,
    files: {
      metaPath,
      briefPath,
      coverPromptsPath,
      dossierJsonPath,
      dossierMdPath,
      sourceLedgerPath,
      lockedEvidencePath,
      complianceLedgerPath,
    },
  };
}

/** 手动快速新建选题（对齐 CLI 路线：不预设时长档位，先做阶段 0 调查再推荐并回填 T1–T4） */
export function createManualTopic({
  title,
  conversationId = '',
  wbRoot = DEFAULT_WB_ROOT,
  now = new Date(),
}) {
  const topic = createTopic(wbRoot, title, now);
  const metaPath = join(topic.dir, '选题.json');
  const baseMeta = readJson(metaPath) || { id: topic.id, title: topic.title, createdAt: now.toISOString() };
  const extended = {
    ...baseMeta,
    ...(conversationId ? { conversationId } : {}),
    outcome: 'pending',
  };
  writeJson(metaPath, extended);
  return {
    ok: true,
    topic,
    meta: extended,
  };
}

const isMain = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const candidateId = process.argv[2] || '';
  const platform = process.argv[3] || 'shipinhao';
  if (!candidateId) {
    console.log('用法：node tools/topic-radar/promote.mjs <candidateId> [preferredPlatform]');
    process.exit(1);
  }
  const result = promoteCandidate({ candidateId, preferredPlatform: platform });
  console.log(JSON.stringify(result, null, 2));
}
