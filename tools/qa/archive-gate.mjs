/**
 * tools/qa/archive-gate.mjs
 *
 * 无头归档前置门禁（单一事实源）：
 * - mode: 'deliver'（默认，供 workbench/scripts/open.mjs --deliver 与 export-library-plugin 调用）：
 *   100% 强校验当前规则版本（toolVersion）、血缘 SHA-256 指纹（精确点名变更文件）、
 *   必在的 hf-layout-report.json DOM 几何报告，以及独立终审凭证 final-review.json（全量轮次 <= 2，增量复审免计轮次）。
 *   绝不因存在历史 交付/<uuid>/entry.json 快照而短路免检。
 * - mode: 'status'（只读巡检态，供 tools/qa/episode-status.mjs 调用）：
 *   若存在历史已交付快照（entry.json / archive-override.json），且交付封存后核心工程与制作台账未再发生二次编辑
 *   （允许工作台封面工作室在归档后微调 交付包/package.json），则自动作为 frozen-delivery 冻结，不回溯打红历史完结片。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  TOPIC_META_FILES,
  computeFingerprintSpecVersion,
  computePublicMediaFingerprint,
  computeRuleEngineVersion,
  computeTopicMetaFileDigests,
  computeTopicMetaFingerprint,
  computeTreeHash,
  computeVisualPublicFingerprint,
  diffTopicMetaFileDigests,
  verifyReceiptInputs,
} from '../shared/provenance-kernel.mjs';
import { computeSrcFingerprint } from './hf-layout-gate.mjs';

export function getLatestSrcMtimeMs(dir) {
  let latest = 0;
  const walk = (cur) => {
    for (const ent of readdirSync(cur, { withFileTypes: true })) {
      if (ent.name.startsWith('.') || ent.name === 'node_modules') continue;
      const full = join(cur, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (/\.(ts|tsx|json)$/i.test(ent.name)) {
        const mt = statSync(full).mtimeMs;
        if (mt > latest) latest = mt;
      }
    }
  };
  try {
    walk(dir);
  } catch {
    /* ignore */
  }
  return latest;
}

export function getLatestFilesMtimeMs(paths) {
  let latest = 0;
  for (const p of paths) {
    try {
      if (existsSync(p)) {
        const mt = statSync(p).mtimeMs;
        if (mt > latest) latest = mt;
      }
    } catch {
      /* ignore */
    }
  }
  return latest;
}

const AUDIO_ONLY_PUBLIC_DIRS = new Set(['audio', 'narration', 'sfx', 'bgm']);

export function getLatestPublicMtimeMs(dir, { visualOnly = false } = {}) {
  let latest = 0;
  if (!dir || !existsSync(dir)) return latest;
  const walk = (cur, isRoot = false) => {
    for (const ent of readdirSync(cur, { withFileTypes: true })) {
      if (ent.name.startsWith('.') || ent.name === 'node_modules') continue;
      if (visualOnly && isRoot && ent.isDirectory() && AUDIO_ONLY_PUBLIC_DIRS.has(ent.name.toLowerCase())) continue;
      const full = join(cur, ent.name);
      try {
        if (ent.isDirectory()) walk(full, false);
        else {
          const mt = statSync(full).mtimeMs;
          if (mt > latest) latest = mt;
        }
      } catch {
        /* ignore broken symlinks */
      }
    }
  };
  try {
    walk(dir, true);
  } catch {
    /* ignore */
  }
  return latest;
}

/**
 * 读取选题目录下最近一次归档交付快照的时间戳（ms）。无任何交付快照时返回 0。
 */
export function getLatestDeliverySnapshotMs(topicDir) {
  const deliveryDir = join(topicDir, '交付');
  if (!existsSync(deliveryDir)) return 0;
  let latest = 0;
  try {
    const overridePath = join(deliveryDir, 'archive-override.json');
    if (existsSync(overridePath)) {
      const st = statSync(overridePath);
      if (st.mtimeMs > latest) latest = st.mtimeMs;
      try {
        const ov = JSON.parse(readFileSync(overridePath, 'utf8'));
        const parsed = Date.parse(ov?.overriddenAt || '');
        if (Number.isFinite(parsed) && parsed > latest) latest = parsed;
      } catch {
        /* ignore */
      }
    }
    for (const ent of readdirSync(deliveryDir, { withFileTypes: true })) {
      if (!ent.isDirectory() || ent.name.startsWith('.')) continue;
      const entryPath = join(deliveryDir, ent.name, 'entry.json');
      if (!existsSync(entryPath)) continue;
      const st = statSync(entryPath);
      if (st.mtimeMs > latest) latest = st.mtimeMs;
      try {
        const raw = JSON.parse(readFileSync(entryPath, 'utf8'));
        const deliveredMs = Date.parse(raw?.deliveredAt || '');
        if (Number.isFinite(deliveredMs) && deliveredMs > latest) latest = deliveredMs;
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
  return latest;
}

/**
 * 强校验 hf-layout-report.json（当完成静帧抽检 stillsCount > 0 时必须存在、通过且 srcFingerprint 最新）。
 */
export function validateHfLayoutReportForGate(topicDir, srcDir, stillsCount, refreshCmd) {
  const hfReportPath = join(topicDir, '文案', 'review', 'hf-layout-report.json');
  if (!existsSync(hfReportPath)) {
    if (Number(stillsCount || 0) > 0) {
      return {
        ok: false,
        error: `归档被门禁拦截：已完成静帧抽检但缺失 文案/review/hf-layout-report.json（禁止删报告绕过 DOM 几何门禁），请重跑 ${refreshCmd}。`,
      };
    }
    return { ok: true };
  }
  try {
    const hfRep = JSON.parse(readFileSync(hfReportPath, 'utf8'));
    const curFp = computeSrcFingerprint(srcDir);
    if (hfRep?.ok !== true || (Array.isArray(hfRep?.blockers) && hfRep.blockers.length > 0)) {
      return {
        ok: false,
        error: `归档被门禁拦截：hf-layout-report.json 存在未清零的 DOM 几何阻断项，请修复后重跑 ${refreshCmd}。`,
      };
    }
    if (!hfRep?.srcFingerprint || (curFp && hfRep.srcFingerprint !== curFp)) {
      return {
        ok: false,
        error: `归档被门禁拦截：hf-layout-report.json 源码指纹已过期（报告=${hfRep?.srcFingerprint || 'missing'}，当前=${curFp || 'empty'}），请重跑 ${refreshCmd}。`,
      };
    }
  } catch (err) {
    return {
      ok: false,
      error: `归档被门禁拦截：hf-layout-report.json JSON 损坏（${err.message}），请重跑 ${refreshCmd}。`,
    };
  }
  return { ok: true };
}

function validateReceiptProvenanceAndFreshness({
  reportObj,
  reportLabel,
  reportMtimeMs,
  expectedInputs,
  currentRuleVersion,
  currentFpVersion,
  currentMetaFiles,
  topicDir,
  refreshCmd,
}) {
  const prov = reportObj?.provenance;
  if (!prov || typeof prov !== 'object' || !prov.inputs || typeof prov.inputs !== 'object') {
    return {
      ok: false,
      error: `归档被门禁拦截：${reportLabel} 缺少血缘指纹 provenance（禁止无指纹伪造报告绕过门禁），请运行 ${refreshCmd} 刷新凭证。`,
    };
  }

  const recordedVer = String(prov.toolVersion || '').trim();
  if (recordedVer !== currentRuleVersion) {
    return {
      ok: false,
      error: `归档被门禁拦截：${reportLabel} 规则引擎版本已升级（${recordedVer || 'missing'} → ${currentRuleVersion}），请重跑 ${refreshCmd} 刷新凭证。`,
    };
  }

  const provCheck = verifyReceiptInputs(prov, expectedInputs);
  if (!provCheck.fresh) {
    const mismatchKeys = provCheck.mismatches.map((m) => m.key);
    if (mismatchKeys.includes('metaHash')) {
      const hasSameFpSpec =
        prov.inputs.metaFiles &&
        typeof prov.inputs.metaFiles === 'object' &&
        (!prov.fingerprintVersion || prov.fingerprintVersion === currentFpVersion);
      if (hasSameFpSpec) {
        const changedFiles = diffTopicMetaFileDigests(prov.inputs.metaFiles, currentMetaFiles);
        const otherDims = mismatchKeys.filter((k) => k !== 'metaHash');
        const parts = [];
        if (changedFiles.length > 0) parts.push(`变更文件：${changedFiles.join('、')}`);
        if (otherDims.length > 0) parts.push(`变更域：${otherDims.join(', ')}`);
        const detail = parts.length > 0 ? parts.join('；') : `变更维度：${mismatchKeys.join(', ')}`;
        return {
          ok: false,
          error: `归档被门禁拦截：${reportLabel} 血缘 SHA-256 指纹已过期（${detail}），请重跑 ${refreshCmd} 刷新凭证后再归档。`,
        };
      }

      // 旧凭证缺逐文件摘要或指纹清单版本升级：同时尝试用 mtime 辅助指出晚于凭证的台账文件
      const newerMeta = TOPIC_META_FILES.filter((rel) => {
        const full = join(topicDir, rel);
        try {
          return existsSync(full) && statSync(full).mtimeMs > reportMtimeMs + 1500;
        } catch {
          return false;
        }
      });
      const extraHint = newerMeta.length > 0 ? `；晚于凭证的变更文件：${newerMeta.join('、')}` : '';
      return {
        ok: false,
        error: `归档被门禁拦截：${reportLabel} 指纹清单版本已升级（${prov.fingerprintVersion || 'v1-legacy'} → ${currentFpVersion}${extraHint}），请重跑 ${refreshCmd} 刷新凭证后再归档。`,
      };
    }

    return {
      ok: false,
      error: `归档被门禁拦截：${reportLabel} 血缘 SHA-256 指纹已过期（变更维度：${mismatchKeys.join(', ')}），请重跑 ${refreshCmd} 刷新凭证后再归档。`,
    };
  }

  return { ok: true };
}

/**
 * 解析独立终审凭证的累计全量终审轮次（scope: "incremental" 局部增量复审免计全量轮次）。
 */
export function resolveFinalReviewFullRounds(finalReview) {
  if (!finalReview || typeof finalReview !== 'object') return 0;
  if (Array.isArray(finalReview.reviews) && finalReview.reviews.length > 0) {
    return finalReview.reviews.filter((r) => String(r?.scope || 'full').trim().toLowerCase() !== 'incremental').length;
  }
  const topScope = String(finalReview.scope || '').trim().toLowerCase();
  const legacyAuditedMode = String(finalReview?.auditedScope?.mode || '').trim().toLowerCase();
  const isIncremental = topScope === 'incremental' || legacyAuditedMode.startsWith('incremental');
  if (Number.isFinite(Number(finalReview.fullRounds))) {
    return Math.max(0, Number(finalReview.fullRounds));
  }
  const rawRound = Number.isFinite(Number(finalReview.round)) ? Math.max(1, Number(finalReview.round)) : 1;
  if (isIncremental) {
    // 若未提供 reviews 数组但显式标记为增量复审，则本次增量不计入全量轮次（至少已有 1 次全量）
    return Math.max(1, rawRound - 1);
  }
  return rawRound;
}

/**
 * 校验单集工程是否满足归档入「成片库」的前置门禁。
 * @param {string} projectDir
 * @param {string} srcDir
 * @param {{ mode?: 'deliver' | 'status' }} [options]
 * @returns {{ ok: boolean, skipped?: boolean, reason?: string, error?: string }}
 */
export function evaluateArchiveGate(projectDir, srcDir, options = {}) {
  const mode = options?.mode === 'status' ? 'status' : 'deliver';
  const topicDir = dirname(projectDir);
  const isTopicLayout = existsSync(join(topicDir, '选题.json')) || existsSync(join(topicDir, '文案'));
  if (!isTopicLayout) return { ok: true, skipped: true };

  const srcMtime = getLatestSrcMtimeMs(srcDir);
  const publicDir = join(projectDir, 'public');
  const publicMtime = getLatestPublicMtimeMs(publicDir);
  const visualPublicMtime = getLatestPublicMtimeMs(publicDir, { visualOnly: true });
  const visualInputMtime = Math.max(srcMtime, visualPublicMtime);
  const allInputMtime = Math.max(srcMtime, publicMtime);

  // 由 TOPIC_META_FILES 单一事实源派生 metaMtime（消灭手工双份清单漂移）
  const metaFilePaths = TOPIC_META_FILES.map((rel) => join(topicDir, rel));
  const extraEngineeringMetaPaths = [
    join(projectDir, 'public', 'audio', 'sfx', 'audio-manifest.json'),
    join(srcDir, 'narration.generated.json'),
  ];
  const metaMtime = getLatestFilesMtimeMs([...metaFilePaths, ...extraEngineeringMetaPaths]);

  // §8.2 只读巡检态（mode: 'status'）：已交付封存且核心工程/制作台账未再发生二次编辑的历史期自动冻结不回溯。
  // 注意：工作台「封面与发布包工作室」允许在归档后微调封面并回写 交付包/package.json，因此巡检冻结态不把归档后的 交付包/package.json 微调计为工程破冰；
  // 但实时归档态（mode: 'deliver'）永不走此分支，100% 强制校验包括 交付包/package.json 在内的全量最新规则与指纹。
  if (mode === 'status') {
    const latestArchiveMs = getLatestDeliverySnapshotMs(topicDir);
    if (latestArchiveMs > 0) {
      const coreProductionMetaPaths = [
        ...TOPIC_META_FILES.filter((rel) => rel !== '交付包/package.json').map((rel) => join(topicDir, rel)),
        ...extraEngineeringMetaPaths,
      ];
      const coreMetaMtime = getLatestFilesMtimeMs(coreProductionMetaPaths);
      if (Math.max(allInputMtime, coreMetaMtime) <= latestArchiveMs + 1500) {
        return { ok: true, skipped: true, reason: 'frozen-delivery' };
      }
    }
  }

  const currentSrcTreeHash = computeTreeHash(srcDir);
  const currentPublicMediaHash = computePublicMediaFingerprint(publicDir);
  const currentVisualPublicHash = computeVisualPublicFingerprint(publicDir);
  const currentMetaHash = computeTopicMetaFingerprint(topicDir);
  const currentMetaFiles = computeTopicMetaFileDigests(topicDir);
  const currentRuleVersion = computeRuleEngineVersion();
  const currentFpVersion = computeFingerprintSpecVersion();
  const prepCmd = `node tools/qa/deliver-prep.mjs "${topicDir}" --bundle`;

  // C2: 优先校验单一机器预检主凭证 文案/review/deliver-prep.json；若尚未生成则按补洞后的旧三凭证严格过渡把关
  const prepPath = join(topicDir, '文案', 'review', 'deliver-prep.json');
  if (existsSync(prepPath)) {
    let prepReport;
    try {
      prepReport = JSON.parse(readFileSync(prepPath, 'utf8'));
    } catch (err) {
      return {
        ok: false,
        error: `归档被门禁拦截：机器预检主凭证 deliver-prep.json JSON 损坏（${err.message}），请重跑 ${prepCmd}。`,
      };
    }
    if (!prepReport || prepReport.ok !== true) {
      const count = Array.isArray(prepReport?.blockers) ? prepReport.blockers.length : '未知';
      return {
        ok: false,
        error: `归档被门禁拦截：deliver-prep.json 未通过（blockers=${count}），请修复后重跑 ${prepCmd}。`,
      };
    }
    const stillsCount = Number(prepReport?.parts?.verify?.stillsCount || 0);
    if (prepReport?.parts?.verify?.ok !== true || stillsCount <= 0) {
      return {
        ok: false,
        error: `归档被门禁拦截：deliver-prep.json 缺少有效的编译与静帧抽检结果（stillsCount=${stillsCount}），请运行 ${prepCmd}。`,
      };
    }
    if (prepReport?.parts?.preDeliver?.ok !== true) {
      return {
        ok: false,
        error: `归档被门禁拦截：deliver-prep.json 中的前置静态 QA 未通过，请修复后重跑 ${prepCmd}。`,
      };
    }

    const prepMtime = statSync(prepPath).mtimeMs;
    const provRes = validateReceiptProvenanceAndFreshness({
      reportObj: prepReport,
      reportLabel: 'deliver-prep.json',
      reportMtimeMs: prepMtime,
      expectedInputs: {
        srcTreeHash: currentSrcTreeHash,
        visualPublicHash: currentVisualPublicHash,
        publicMediaHash: currentPublicMediaHash,
        metaHash: currentMetaHash,
      },
      currentRuleVersion,
      currentFpVersion,
      currentMetaFiles,
      topicDir,
      refreshCmd: prepCmd,
    });
    if (!provRes.ok) return provRes;

    const hfCheck = validateHfLayoutReportForGate(topicDir, srcDir, stillsCount, prepCmd);
    if (!hfCheck.ok) return hfCheck;

    if (Math.max(allInputMtime, metaMtime) > prepMtime + 1500) {
      const newerMeta = TOPIC_META_FILES.filter((rel) => {
        const full = join(topicDir, rel);
        return existsSync(full) && statSync(full).mtimeMs > prepMtime + 1500;
      });
      const fileHint = newerMeta.length > 0 ? `（变更文件：${newerMeta.join('、')}）` : '';
      return {
        ok: false,
        error: `归档被门禁拦截：工程源码、public 素材或核心台账${fileHint}在最近一次 deliver-prep 之后有新修改，请重跑 ${prepCmd} 刷新凭证后再归档。`,
      };
    }
  } else {
    // 过渡分支：校验补洞后的 pre-deliver-qa.json + verify-episode.json + 必在的 hf-layout-report.json
    const qaPath = join(topicDir, '文案', 'review', 'pre-deliver-qa.json');
    if (!existsSync(qaPath)) {
      return {
        ok: false,
        error: `归档被门禁拦截：未找到机器预检凭证（deliver-prep.json / pre-deliver-qa.json）。请先运行 ${prepCmd} 通过后再归档。`,
      };
    }
    let report;
    try {
      report = JSON.parse(readFileSync(qaPath, 'utf8'));
    } catch (err) {
      return {
        ok: false,
        error: `归档被门禁拦截：前置 QA 报告 JSON 损坏（${err.message}），请重跑 ${prepCmd}。`,
      };
    }
    if (!report || report.ok !== true) {
      const count = Array.isArray(report?.blockers) ? report.blockers.length : '未知';
      return {
        ok: false,
        error: `归档被门禁拦截：前置 QA 报告未通过（blockers=${count}），请修复后重跑 ${prepCmd}。`,
      };
    }
    const qaMtime = statSync(qaPath).mtimeMs;
    const qaProvRes = validateReceiptProvenanceAndFreshness({
      reportObj: report,
      reportLabel: 'pre-deliver-qa.json',
      reportMtimeMs: qaMtime,
      expectedInputs: {
        srcTreeHash: currentSrcTreeHash,
        publicMediaHash: currentPublicMediaHash,
        metaHash: currentMetaHash,
      },
      currentRuleVersion,
      currentFpVersion,
      currentMetaFiles,
      topicDir,
      refreshCmd: prepCmd,
    });
    if (!qaProvRes.ok) return qaProvRes;

    if (Math.max(allInputMtime, metaMtime) > qaMtime + 1500) {
      const newerMeta = TOPIC_META_FILES.filter((rel) => {
        const full = join(topicDir, rel);
        return existsSync(full) && statSync(full).mtimeMs > qaMtime + 1500;
      });
      const fileHint = newerMeta.length > 0 ? `（变更文件：${newerMeta.join('、')}）` : '';
      return {
        ok: false,
        error: `归档被门禁拦截：工程源码、public 素材或核心台账${fileHint}在最近一次前置 QA 之后有新修改，请重跑 ${prepCmd} 刷新凭证后再归档。`,
      };
    }

    const verifyPath = join(topicDir, '文案', 'review', 'verify-episode.json');
    if (!existsSync(verifyPath)) {
      return {
        ok: false,
        error: `归档被门禁拦截：未找到单集编译与静帧校验报告 ${verifyPath}。请先运行 ${prepCmd} 通过后再归档。`,
      };
    }
    let verifyReport;
    try {
      verifyReport = JSON.parse(readFileSync(verifyPath, 'utf8'));
    } catch (err) {
      return {
        ok: false,
        error: `归档被门禁拦截：编译校验报告 JSON 损坏（${err.message}），请重跑 ${prepCmd}。`,
      };
    }
    if (!verifyReport || verifyReport.ok !== true) {
      const count = Array.isArray(verifyReport?.blockers) ? verifyReport.blockers.length : '未知';
      return {
        ok: false,
        error: `归档被门禁拦截：单集编译/词轴校验未通过（blockers=${count}），请修复后重跑 ${prepCmd}。`,
      };
    }
    const stillsCount = Number(verifyReport.checks?.stills?.count || 0);
    if (verifyReport.checks?.stills?.skipped === true || stillsCount <= 0) {
      return {
        ok: false,
        error: `归档被门禁拦截：verify-episode.json 跳过了静帧抽检（禁止使用 --no-stills 绕过视觉验收）。请运行 ${prepCmd} 后再归档。`,
      };
    }
    const verifyMtime = statSync(verifyPath).mtimeMs;
    const verifyInputs = verifyReport.provenance?.inputs?.visualPublicHash
      ? { srcTreeHash: currentSrcTreeHash, visualPublicHash: currentVisualPublicHash }
      : { srcTreeHash: currentSrcTreeHash, publicMediaHash: currentPublicMediaHash };
    const verifyProvRes = validateReceiptProvenanceAndFreshness({
      reportObj: verifyReport,
      reportLabel: 'verify-episode.json',
      reportMtimeMs: verifyMtime,
      expectedInputs: verifyInputs,
      currentRuleVersion,
      currentFpVersion,
      currentMetaFiles,
      topicDir,
      refreshCmd: prepCmd,
    });
    if (!verifyProvRes.ok) return verifyProvRes;

    const hfCheck = validateHfLayoutReportForGate(topicDir, srcDir, stillsCount, prepCmd);
    if (!hfCheck.ok) return hfCheck;

    if (visualInputMtime > verifyMtime + 1500) {
      return {
        ok: false,
        error: `归档被门禁拦截：工程源码或 public 素材在最近一次 verify-episode 之后有新修改，请重跑 ${prepCmd} 刷新报告后再归档。`,
      };
    }
  }

  // 3) 校验独立终审凭证（final-review.json）：PASS、P0 清零、全量轮次 <= 2（增量复审免计全量轮次）、晚于最新视觉输入
  const reviewPath = join(topicDir, '文案', 'review', 'final-review.json');
  if (!existsSync(reviewPath)) {
    return {
      ok: false,
      error:
        `归档被门禁拦截：未找到独立终审凭证 ${reviewPath}。` +
        `请派干净上下文 subagent 按 references/final-review.md 独立终检并将结果落盘至 文案/review/final-review.json（{"verdict":"PASS","round":1,"scope":"full","p0Count":0,"reviewedAt":"..."}）后再归档。`,
    };
  }
  let finalReview;
  try {
    finalReview = JSON.parse(readFileSync(reviewPath, 'utf8'));
  } catch (err) {
    return {
      ok: false,
      error: `归档被门禁拦截：独立终审凭证 JSON 损坏（${err.message}），请修正后重跑。`,
    };
  }
  const verdict = String(finalReview?.verdict || '').trim().toUpperCase();
  const p0Count = Number(finalReview?.p0Count ?? (Array.isArray(finalReview?.p0) ? finalReview.p0.length : 0));
  if (verdict !== 'PASS' || !Number.isFinite(p0Count) || p0Count > 0) {
    return {
      ok: false,
      error: `归档被门禁拦截：独立终审未通过（verdict=${verdict || 'missing'}, p0Count=${Number.isFinite(p0Count) ? p0Count : 'unknown'}），请修复全部 P0 阻断项并完成增量复核后再归档。`,
    };
  }
  const fullRounds = resolveFinalReviewFullRounds(finalReview);
  if (fullRounds > 2) {
    return {
      ok: false,
      error: `归档被门禁拦截：独立终审累计全量轮次已超过 2 轮封顶（fullRounds=${fullRounds} > 2；针对已修镜头的增量复核请标记 "scope": "incremental"），请人工介入裁定后再归档。`,
    };
  }
  const reviewFileMtime = statSync(reviewPath).mtimeMs;
  const parsedReviewedAt = Date.parse(String(finalReview?.reviewedAt || ''));
  const effectiveReviewMs = Number.isFinite(parsedReviewedAt)
    ? Math.max(reviewFileMtime, parsedReviewedAt)
    : reviewFileMtime;
  if (visualInputMtime > effectiveReviewMs + 1500) {
    return {
      ok: false,
      error: `归档被门禁拦截：工程源码或视觉 public 素材在最近一次独立终审之后有新修改，请对修改过的镜头做局部增量复核（scope: "incremental"）并更新 文案/review/final-review.json 后再归档。`,
    };
  }

  return { ok: true, skipped: false };
}
