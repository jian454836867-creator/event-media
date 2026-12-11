/**
 * tools/qa/archive-gate.mjs
 *
 * 无头归档前置门禁（单一事实源）：
 * 供 workbench/scripts/open.mjs --deliver 调用，阻断以下绕过：
 * 1) 缺失、失败或过期（早于源码/核心台账/档案改动）的 文案/review/pre-deliver-qa.json；
 * 2) 缺失、失败、过期或使用 --no-stills 跳过静帧抽检的 文案/review/verify-episode.json；
 * 3) 缺失、未通过、含未清零 P0 或过期的独立终审凭证 文案/review/final-review.json。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  computePublicMediaFingerprint,
  computeTopicMetaFingerprint,
  computeTreeHash,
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

export function getLatestPublicMtimeMs(dir) {
  let latest = 0;
  if (!dir || !existsSync(dir)) return latest;
  const walk = (cur) => {
    for (const ent of readdirSync(cur, { withFileTypes: true })) {
      if (ent.name.startsWith('.') || ent.name === 'node_modules') continue;
      const full = join(cur, ent.name);
      try {
        if (ent.isDirectory()) walk(full);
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
    walk(dir);
  } catch {
    /* ignore */
  }
  return latest;
}

/**
 * 校验单集工程是否满足归档入「成片库」的前置门禁。
 * @returns {{ ok: boolean, skipped?: boolean, error?: string }}
 */
export function evaluateArchiveGate(projectDir, srcDir) {
  const topicDir = dirname(projectDir);
  const isTopicLayout = existsSync(join(topicDir, '选题.json')) || existsSync(join(topicDir, '文案'));
  if (!isTopicLayout) return { ok: true, skipped: true };

  const srcMtime = getLatestSrcMtimeMs(srcDir);
  const publicMtime = getLatestPublicMtimeMs(join(projectDir, 'public'));
  const visualInputMtime = Math.max(srcMtime, publicMtime);
  const currentSrcTreeHash = computeTreeHash(srcDir);
  const currentPublicMediaHash = computePublicMediaFingerprint(join(projectDir, 'public'));
  const currentMetaHash = computeTopicMetaFingerprint(topicDir);
  const metaMtime = getLatestFilesMtimeMs([
    join(topicDir, '文案', 'script.json'),
    join(topicDir, '文案', 'vernacular-ledger.json'),
    join(topicDir, '文案', 'research-dossier.json'),
    join(topicDir, '文案', 'locked-evidence.json'),
    join(topicDir, '素材', 'asset-coverage.json'),
    join(topicDir, '素材', 'evidence', 'manifest.json'),
    join(topicDir, '文案', 'reading-budget.json'),
    join(projectDir, 'public', 'audio', 'sfx', 'audio-manifest.json'),
    join(topicDir, '交付包', 'package.json'),
    join(srcDir, 'narration.generated.json'),
    join(topicDir, '文案', 'review', 'script-ear-check.json'),
    join(topicDir, '文案', 'review', 'audio_qa_report.json'),
  ]);

  // 1) 校验前置 QA 报告（pre-deliver-qa.json）存在、通过且晚于源码及核心文案/档案/台账/交付包改动
  const qaPath = join(topicDir, '文案', 'review', 'pre-deliver-qa.json');
  if (!existsSync(qaPath)) {
    return {
      ok: false,
      error:
        `归档被门禁拦截：未找到前置 QA 报告 ${qaPath}。` +
        `请先运行 node tools/qa/pre-deliver-qa.mjs "${topicDir}" 通过后再归档（应急跳过可加 --skip-qa）。`,
    };
  }
  let report;
  try {
    report = JSON.parse(readFileSync(qaPath, 'utf8'));
  } catch (err) {
    return {
      ok: false,
      error: `归档被门禁拦截：前置 QA 报告 JSON 损坏（${err.message}），请重跑 pre-deliver-qa.mjs。`,
    };
  }
  if (!report || report.ok !== true) {
    const count = Array.isArray(report?.blockers) ? report.blockers.length : '未知';
    return {
      ok: false,
      error: `归档被门禁拦截：前置 QA 报告未通过（blockers=${count}），请修复后重跑 pre-deliver-qa.mjs。`,
    };
  }
  if (report.provenance) {
    const provCheck = verifyReceiptInputs(report.provenance, {
      srcTreeHash: currentSrcTreeHash,
      publicMediaHash: currentPublicMediaHash,
      metaHash: currentMetaHash,
    });
    if (!provCheck.fresh) {
      const keys = provCheck.mismatches.map((m) => m.key).join(', ');
      return {
        ok: false,
        error: `归档被门禁拦截：pre-deliver-qa.json 血缘 SHA-256 指纹已过期（变更维度：${keys}），请重跑 node tools/qa/pre-deliver-qa.mjs "${topicDir}" 刷新报告后再归档。`,
      };
    }
  }
  const qaMtime = statSync(qaPath).mtimeMs;
  if (Math.max(visualInputMtime, metaMtime) > qaMtime + 1500) {
    return {
      ok: false,
      error:
        `归档被门禁拦截：工程源码、public 素材或核心台账（script.json / research-dossier.json / locked-evidence.json / asset-coverage.json / package.json / narration.generated.json / audio_qa_report.json）在最近一次前置 QA 之后有新修改，请重跑 node tools/qa/pre-deliver-qa.mjs "${topicDir}" 刷新报告后再归档。`,
    };
  }

  // 2) 校验编译、词轴与静帧报告（verify-episode.json）存在、通过、未跳过静帧且晚于工程源码改动
  const verifyPath = join(topicDir, '文案', 'review', 'verify-episode.json');
  if (!existsSync(verifyPath)) {
    return {
      ok: false,
      error:
        `归档被门禁拦截：未找到单集编译与静帧校验报告 ${verifyPath}。` +
        `请先运行 node tools/qa/verify-episode.mjs --topic "${topicDir}" 通过后再归档（应急跳过可加 --skip-qa）。`,
    };
  }
  let verifyReport;
  try {
    verifyReport = JSON.parse(readFileSync(verifyPath, 'utf8'));
  } catch (err) {
    return {
      ok: false,
      error: `归档被门禁拦截：编译校验报告 JSON 损坏（${err.message}），请重跑 verify-episode.mjs。`,
    };
  }
  if (!verifyReport || verifyReport.ok !== true) {
    const count = Array.isArray(verifyReport?.blockers) ? verifyReport.blockers.length : '未知';
    return {
      ok: false,
      error: `归档被门禁拦截：单集编译/词轴校验未通过（blockers=${count}），请修复后重跑 verify-episode.mjs。`,
    };
  }
  if (verifyReport.checks?.stills?.skipped === true || Number(verifyReport.checks?.stills?.count || 0) <= 0) {
    return {
      ok: false,
      error:
        `归档被门禁拦截：verify-episode.json 跳过了静帧抽检（禁止使用 --no-stills 绕过视觉验收）。` +
        `请运行完整抽检 node tools/qa/verify-episode.mjs --topic "${topicDir}" 后再归档。`,
    };
  }
  if (verifyReport.provenance) {
    const provCheck = verifyReceiptInputs(verifyReport.provenance, {
      srcTreeHash: currentSrcTreeHash,
      publicMediaHash: currentPublicMediaHash,
    });
    if (!provCheck.fresh) {
      const keys = provCheck.mismatches.map((m) => m.key).join(', ');
      return {
        ok: false,
        error: `归档被门禁拦截：verify-episode.json 血缘 SHA-256 指纹已过期（变更维度：${keys}），请重跑 node tools/qa/verify-episode.mjs --topic "${topicDir}" 刷新报告后再归档。`,
      };
    }
  }
  const hfReportPath = join(topicDir, '文案', 'review', 'hf-layout-report.json');
  if (existsSync(hfReportPath)) {
    try {
      const hfRep = JSON.parse(readFileSync(hfReportPath, 'utf8'));
      const curFp = computeSrcFingerprint(srcDir);
      if (hfRep?.ok !== true || (Array.isArray(hfRep?.blockers) && hfRep.blockers.length > 0)) {
        return {
          ok: false,
          error: `归档被门禁拦截：hf-layout-report.json 存在未清零的 DOM 几何阻断项，请修复后重跑 verify-episode.mjs。`,
        };
      }
      if (hfRep?.srcFingerprint && curFp && hfRep.srcFingerprint !== curFp) {
        return {
          ok: false,
          error: `归档被门禁拦截：hf-layout-report.json 源码指纹已过期（报告=${hfRep.srcFingerprint}，当前=${curFp}），请重跑 verify-episode.mjs。`,
        };
      }
    } catch (err) {
      return {
        ok: false,
        error: `归档被门禁拦截：hf-layout-report.json JSON 损坏（${err.message}）。`,
      };
    }
  }
  const verifyMtime = statSync(verifyPath).mtimeMs;
  if (visualInputMtime > verifyMtime + 1500) {
    return {
      ok: false,
      error:
        `归档被门禁拦截：工程源码或 public 素材在最近一次 verify-episode 之后有新修改，请重跑 node tools/qa/verify-episode.mjs --topic "${topicDir}" 刷新报告后再归档。`,
    };
  }

  // 3) 校验独立终审凭证（final-review.json）存在、PASS、P0 清零且晚于工程源码改动
  const reviewPath = join(topicDir, '文案', 'review', 'final-review.json');
  if (!existsSync(reviewPath)) {
    return {
      ok: false,
      error:
        `归档被门禁拦截：未找到独立终审凭证 ${reviewPath}。` +
        `请派干净上下文 subagent 按 references/final-review.md 独立终检并将结果落盘至 文案/review/final-review.json（{"verdict":"PASS","round":1,"p0Count":0,"reviewedAt":"..."}）后再归档（应急跳过可加 --skip-qa）。`,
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
      error: `归档被门禁拦截：独立终审未通过（verdict=${verdict || 'missing'}, p0Count=${Number.isFinite(p0Count) ? p0Count : 'unknown'}），请修复全部 P0 阻断项并完成复核后再归档。`,
    };
  }
  const reviewMtime = statSync(reviewPath).mtimeMs;
  if (visualInputMtime > reviewMtime + 1500) {
    return {
      ok: false,
      error: `归档被门禁拦截：工程源码或 public 素材在最近一次独立终审之后有新修改，请对修改过的镜头做增量复核并更新 文案/review/final-review.json 后再归档。`,
    };
  }

  return { ok: true, skipped: false };
}
