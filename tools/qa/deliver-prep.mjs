#!/usr/bin/env node
/**
 * tools/qa/deliver-prep.mjs
 *
 * 归档前唯一机器预检编排命令（单一主控凭证 文案/review/deliver-prep.json）：
 * 串行执行：
 *   1) verifyEpisode（强制开启静帧抽检与 HyperFrames DOM 几何门禁，禁止 --no-stills，同步刷新 verify-episode.json 与 hf-layout-report.json）
 *   2) runPreDeliverQa（秒级静态代码/文案/证据/音画/交付包门禁；clip-sheet.jpg 已存在且未过期时自动走缓存，传 --with-sheet 强制重拼）
 *   3) 汇总原子落盘唯一机器预检主凭证 文案/review/deliver-prep.json（含 toolVersion、fingerprintVersion、三域哈希与逐文件 metaFiles 摘要）
 *
 * 用法：
 *   node tools/qa/deliver-prep.mjs "项目输出/<编号>" [--bundle] [--with-sheet] [--sync-adapter] [--comp Main] [--concurrency 3]
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeFileAtomic } from '../shared/fs-clean.mjs';
import {
  buildStageReceipt,
  computePublicMediaFingerprint,
  computeTopicMetaFileDigests,
  computeTopicMetaFingerprint,
  computeTreeHash,
  computeVisualPublicFingerprint,
  writeStageReceipt,
} from '../shared/provenance-kernel.mjs';
import { runPreDeliverQa } from './pre-deliver-qa.mjs';
import { resolveEpisodePaths, verifyEpisode } from './verify-episode.mjs';

export async function runDeliverPrep(targetDir, options = {}) {
  if (options.noStills) {
    throw new Error('deliver-prep 强制执行完整静帧与 DOM 几何验收，严禁传 --no-stills（日常静态快检请用 verify-episode.mjs --no-stills）');
  }

  const { topicDir, projectDir, srcDir } = resolveEpisodePaths(targetDir);
  if (!topicDir || !fs.existsSync(path.join(topicDir, '文案'))) {
    throw new Error(`deliver-prep 需要标准选题目录（含 文案/ 与 工程/），当前路径无效：${targetDir}`);
  }

  const verifyRes = await verifyEpisode(topicDir, {
    noStills: false,
    bundleOnly: Boolean(options.bundle),
    syncAdapter: Boolean(options.syncAdapter),
    compositionId: options.compositionId || 'Main',
    concurrency: options.concurrency ?? 3,
  });

  // 即使 verify 存在阻断，也仅在 verify 通过后跑 pre-deliver（按 C1：任一步失败立即中止并输出修复指引）
  let preDeliverRes = null;
  if (verifyRes.ok) {
    preDeliverRes = runPreDeliverQa(topicDir, {
      skipClipSheet: false,
      forceClipSheet: Boolean(options.withSheet),
    });
  }

  const blockers = [
    ...(Array.isArray(verifyRes.blockers) ? verifyRes.blockers : []),
    ...(Array.isArray(preDeliverRes?.blockers) ? preDeliverRes.blockers : []),
  ];
  const warnings = [
    ...(Array.isArray(verifyRes.warnings) ? verifyRes.warnings : []),
    ...(Array.isArray(preDeliverRes?.warnings) ? preDeliverRes.warnings : []),
  ];

  const stillsCount = Number(verifyRes.checks?.stills?.count || 0);
  const hfLayoutOk = verifyRes.checks?.hfLayout?.ok === true;
  const verifyPartOk = Boolean(verifyRes.ok && stillsCount > 0 && hfLayoutOk);
  const preDeliverPartOk = Boolean(preDeliverRes && preDeliverRes.ok === true);
  const overallOk = Boolean(verifyPartOk && preDeliverPartOk && blockers.length === 0);

  const publicDir = path.join(projectDir, 'public');
  const srcTreeHash = computeTreeHash(srcDir);
  const visualPublicHash = computeVisualPublicFingerprint(publicDir);
  const publicMediaHash = computePublicMediaFingerprint(publicDir);
  const metaHash = computeTopicMetaFingerprint(topicDir);
  const metaFiles = computeTopicMetaFileDigests(topicDir);

  const provenance = buildStageReceipt({
    stageId: 'deliver_prep',
    topicId: path.basename(topicDir),
    inputs: {
      srcTreeHash,
      visualPublicHash,
      publicMediaHash,
      metaHash,
      metaFiles,
    },
    metrics: {
      stillsCount,
      blockerCount: blockers.length,
      warningCount: warnings.length,
    },
    ok: overallOk,
  });

  const payload = {
    ok: overallOk,
    checkedAt: new Date().toISOString(),
    topicDir,
    provenance,
    parts: {
      verify: {
        ok: verifyPartOk,
        stillsCount,
        hfLayoutOk,
      },
      preDeliver: preDeliverRes
        ? {
            ok: preDeliverPartOk,
            blockerCount: preDeliverRes.blockers.length,
            warningCount: preDeliverRes.warnings.length,
          }
        : {
            ok: false,
            skippedDueToVerifyFailure: true,
            blockerCount: 0,
            warningCount: 0,
          },
    },
    blockers,
    warnings,
  };

  const reviewDir = path.join(topicDir, '文案', 'review');
  fs.mkdirSync(reviewDir, { recursive: true });
  const reportPath = path.join(reviewDir, 'deliver-prep.json');
  writeFileAtomic(reportPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  try {
    writeStageReceipt(topicDir, provenance);
  } catch {
    /* ignore */
  }

  return { ...payload, reportPath };
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const args = process.argv.slice(2);
  let target = '';
  let bundle = false;
  let withSheet = false;
  let syncAdapter = false;
  let compositionId = 'Main';
  let concurrency = 3;

  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '--no-stills') {
      console.error('[deliver-prep] 错误：deliver-prep 严禁使用 --no-stills 跳过静帧抽检。');
      process.exit(2);
    } else if (a === '--bundle') {
      bundle = true;
    } else if (a === '--with-sheet' || a === '--force-sheet') {
      withSheet = true;
    } else if (a === '--sync-adapter') {
      syncAdapter = true;
    } else if ((a === '--topic' || a === '--project') && args[i + 1]) {
      target = args[++i];
    } else if ((a === '--comp' || a === '--composition') && args[i + 1]) {
      compositionId = args[++i];
    } else if (a === '--concurrency' && args[i + 1]) {
      concurrency = Math.max(1, Number(args[++i]) || 3);
    } else if (!a.startsWith('--') && !target) {
      target = a;
    }
  }

  if (!target) {
    console.error('用法：node tools/qa/deliver-prep.mjs "项目输出/<编号>" [--bundle] [--with-sheet] [--sync-adapter]');
    process.exit(2);
  }

  runDeliverPrep(target, { bundle, withSheet, syncAdapter, compositionId, concurrency })
    .then((res) => {
      console.log(JSON.stringify(res, null, 2));
      if (!res.ok) {
        console.error(
          `\n[deliver-prep] 预检未通过（共 ${res.blockers.length} 项阻断）。修复后请重跑：\n  node tools/qa/deliver-prep.mjs "${res.topicDir}" --bundle`,
        );
        process.exit(1);
      }
    })
    .catch((err) => {
      console.error('[deliver-prep] 失败：', err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
