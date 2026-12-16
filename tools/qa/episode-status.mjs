#!/usr/bin/env node
/**
 * tools/qa/episode-status.mjs
 *
 * 只读单集进度与断点续跑诊断看板（纯派生，无额外状态文件）：
 * 扫描 项目输出/<编号> 下阶段 0–7 的核心产物、时间戳与 QA 状态，给出下一步精确命令。
 *
 * 用法：
 *   node tools/qa/episode-status.mjs "项目输出/<编号>" [--json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PLATFORMS } from '../../workbench/scripts/cover-package.mjs';
import { evaluateArchiveGate, getLatestPublicMtimeMs, getLatestSrcMtimeMs } from './archive-gate.mjs';
import { validateFeishuScriptApproval } from '../feishu-review/feishu-approval-guard.mjs';
import { isJunkFile, readdirClean } from '../shared/fs-clean.mjs';

function readJsonOrNull(p) {
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function countFiles(dir, extRe) {
  if (!fs.existsSync(dir)) return 0;
  let count = 0;
  const walk = (cur) => {
    for (const ent of readdirClean(cur, { withFileTypes: true })) {
      if (ent.name.startsWith('.') || isJunkFile(ent.name)) continue;
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (!extRe || extRe.test(ent.name)) count += 1;
    }
  };
  try {
    walk(dir);
  } catch {
    /* ignore */
  }
  return count;
}

export function inspectEpisodeStatus(topicDir) {
  const absTopic = path.resolve(topicDir);
  if (!fs.existsSync(absTopic)) {
    throw new Error(`找不到选题目录：${absTopic}`);
  }

  const meta = readJsonOrNull(path.join(absTopic, '选题.json'));
  const brief = readJsonOrNull(path.join(absTopic, '文案', 'topic-brief.json'));
  const locked = readJsonOrNull(path.join(absTopic, '文案', 'locked-evidence.json'));
  const dossier = readJsonOrNull(path.join(absTopic, '文案', 'research-dossier.json'));
  const evidenceManifest = readJsonOrNull(path.join(absTopic, '素材', 'evidence', 'manifest.json'));
  const script = readJsonOrNull(path.join(absTopic, '文案', 'script.json'));
  const feishuApproval = script
    ? validateFeishuScriptApproval({ topicDir: absTopic, scriptDoc: script })
    : { ok: false, code: 'SCRIPT_MISSING', error: '缺少 文案/script.json' };
  const audioQa = readJsonOrNull(path.join(absTopic, '文案', 'review', 'audio_qa_report.json'));
  const designSpecExists = fs.existsSync(path.join(absTopic, 'design-spec.md')) || fs.existsSync(path.join(absTopic, '文案', 'design-spec.md'));
  const coverage = readJsonOrNull(path.join(absTopic, '素材', 'asset-coverage.json'));
  const projectDir = path.join(absTopic, '工程');
  const srcDir = path.join(projectDir, 'src');
  const nar = readJsonOrNull(path.join(srcDir, 'narration.generated.json'));
  const cueMapExists = fs.existsSync(path.join(srcDir, 'cueMap.ts'));
  const wbExists = fs.existsSync(path.join(srcDir, 'workbench.ts')) || fs.existsSync(path.join(srcDir, 'workbench.tsx'));
  const verifyReport = readJsonOrNull(path.join(absTopic, '文案', 'review', 'verify-episode.json'));
  const sfxManifest = readJsonOrNull(path.join(projectDir, 'public', 'audio', 'sfx', 'audio-manifest.json'));
  const bgmCount = countFiles(path.join(projectDir, 'public', 'audio', 'bgm'), /\.(mp3|wav|m4a|aac|ogg|flac)$/i);
  const pkg = readJsonOrNull(path.join(absTopic, '交付包', 'package.json'));
  const preQa = readJsonOrNull(path.join(absTopic, '文案', 'review', 'pre-deliver-qa.json'));
  const deliverPrep = readJsonOrNull(path.join(absTopic, '文案', 'review', 'deliver-prep.json'));
  const finalReview = readJsonOrNull(path.join(absTopic, '文案', 'review', 'final-review.json'));
  const deliveredDir = path.join(absTopic, '交付');
  const deliveredCount = fs.existsSync(deliveredDir)
    ? readdirClean(deliveredDir).filter((n) => /^[a-f0-9-]{36}$/.test(n)).length
    : 0;
  const mediaCount = countFiles(path.join(absTopic, '素材'), /\.(mp4|mov|webm|png|jpe?g|webp)$/i);
  const srcMtime = getLatestSrcMtimeMs(srcDir);
  const publicMtime = getLatestPublicMtimeMs(path.join(projectDir, 'public'), { visualOnly: true });
  const visualInputMtime = Math.max(srcMtime, publicMtime);
  const packDir = path.join(absTopic, '交付包');
  const missingPlatformDocs = PLATFORMS.filter(
    (spec) => !fs.existsSync(path.join(packDir, spec.dir, '发布信息.md')),
  ).map((spec) => spec.dir);
  const allPlatformsCommitted = Boolean(pkg) && missingPlatformDocs.length === 0;
  const archiveGate = wbExists
    ? evaluateArchiveGate(projectDir, srcDir, { mode: 'status' })
    : { ok: false, error: '缺少 工程/src/workbench.ts' };

  const stages = [
    {
      stage: 0,
      name: '选题立项、调研与原件取证',
      done: Boolean(meta && dossier && evidenceManifest),
      details: {
        topicMeta: Boolean(meta),
        topicBrief: Boolean(brief),
        lockedEvidence: Array.isArray(locked?.facts) ? locked.facts.length : 0,
        dossierFacts: Array.isArray(dossier?.facts) ? dossier.facts.length : 0,
        evidenceManifest: Boolean(evidenceManifest),
      },
    },
    {
      stage: 1,
      name: '口播定稿、飞书审稿与豆包配音',
      done: Boolean(
        script &&
        feishuApproval.ok &&
        audioQa &&
        audioQa.ok !== false &&
        audioQa.passed !== false &&
        String(audioQa.verdict || '').toUpperCase() !== 'FAIL',
      ),
      details: {
        script: Boolean(script),
        feishuApproved: Boolean(feishuApproval.ok),
        feishuExempt: Boolean(feishuApproval.exempt),
        audioQaPresent: Boolean(audioQa),
        audioQaVerdict: audioQa?.verdict ?? (audioQa ? (audioQa.ok === false ? 'FAIL' : 'PASS') : 'missing'),
      },
    },
    {
      stage: 2,
      name: '视觉方向与分镜台账（阶段 2–3）',
      done: Boolean(designSpecExists && coverage && Array.isArray(coverage.segments) && coverage.segments.length > 0),
      details: {
        designSpec: designSpecExists,
        assetCoverageSegments: Array.isArray(coverage?.segments) ? coverage.segments.length : 0,
      },
    },
    {
      stage: 4,
      name: '真实视频与原件素材采集',
      done: mediaCount > 0,
      details: { mediaFilesInAssetsDir: mediaCount },
    },
    {
      stage: 5,
      name: '逐镜头实现与静帧自检',
      done: Boolean(nar && cueMapExists && wbExists && verifyReport?.ok === true && verifyReport?.checks?.stills?.skipped !== true),
      details: {
        narrationPrepared: Boolean(nar),
        cueMap: cueMapExists,
        workbenchManifest: wbExists,
        verifyOk: Boolean(verifyReport?.ok),
        stillsCount: Number(verifyReport?.checks?.stills?.count || 0),
        stillsSkipped: Boolean(verifyReport?.checks?.stills?.skipped),
        srcNewerThanVerify: Boolean(
          verifyReport && visualInputMtime > fs.statSync(path.join(absTopic, '文案', 'review', 'verify-episode.json')).mtimeMs + 1500,
        ),
        publicNewerThanVerify: Boolean(
          verifyReport && publicMtime > fs.statSync(path.join(absTopic, '文案', 'review', 'verify-episode.json')).mtimeMs + 1500,
        ),
      },
    },
    {
      stage: 6,
      name: '声音设计（SFX / BGM）',
      done: Boolean(sfxManifest || bgmCount > 0),
      details: { sfxManifest: Boolean(sfxManifest), bgmFiles: bgmCount },
    },
    {
      stage: 7,
      name: '8 平台交付包、前置 QA、独立终审与归档',
      done: deliveredCount > 0 && archiveGate.ok,
      details: {
        publishPackage: Boolean(pkg),
        allPlatformsCommitted,
        missingPlatformDocs,
        deliverPrepOk: Boolean(deliverPrep?.ok),
        preDeliverQaOk: Boolean(preQa?.ok),
        finalReviewVerdict: finalReview?.verdict || 'missing',
        archiveGateOk: archiveGate.ok,
        archiveGateFrozen: archiveGate.reason === 'frozen-delivery',
        archiveGateError: archiveGate.ok ? null : archiveGate.error,
        deliveredArchives: deliveredCount,
      },
    },
  ];

  const relTopic = path.relative(process.cwd(), absTopic) || absTopic;
  let nextAction = '已完成归档，可在工作台 http://localhost:5198「成片库」审看定稿并导出渲染。';
  if (deliveredCount > 0 && archiveGate.ok && archiveGate.reason === 'frozen-delivery') {
    nextAction = '历史已交付封存（frozen-delivery），可在工作台 http://localhost:5198「成片库」审看定稿并导出渲染。';
  } else if (!dossier) {
    nextAction = `node tools/paper-research/research.mjs search "<核心短词>" --en "<English academic terms>" --topic-dir "${relTopic}"`;
  } else if (!evidenceManifest) {
    nextAction = `node tools/evidence-capture/capture.mjs "${relTopic}"`;
  } else if (!script) {
    nextAction = `完成 文案/script.json（v2）并清零 0 费用机审后，运行 node tools/feishu-review/review-script.mjs "${relTopic}" 推送飞书审阅`;
  } else if (!feishuApproval.ok) {
    nextAction = `运行 node tools/feishu-review/review-script.mjs "${relTopic}" 推送口播稿至飞书并等待审阅同意后再进入配音`;
  } else if (!audioQa) {
    nextAction = `飞书审稿已通过，完成审音签章后运行 python3 tools/doubao-tts/tts_doubao_engine.py --episode-dir "${relTopic}/文案"`;
  } else if (!fs.existsSync(path.join(srcDir, 'index.ts')) && !fs.existsSync(path.join(srcDir, 'Root.tsx'))) {
    nextAction = `node workbench/scripts/init-episode.mjs "${relTopic}"`;
  } else if (!nar || !cueMapExists) {
    nextAction = `node tools/narration/prepare.mjs "${relTopic}/文案" "${relTopic}/工程" 30 && node tools/cue-sync/build-cues.mjs "${relTopic}"`;
  } else if (!pkg || !allPlatformsCommitted) {
    nextAction = `在工作台「封面制作器」保存全部 8 平台，或运行 node workbench/scripts/cover-package.mjs --topic "${path.basename(absTopic)}" --input <input.json>`;
  } else if (!deliverPrep?.ok && (!verifyReport?.ok || verifyReport?.checks?.stills?.skipped || !preQa?.ok)) {
    nextAction = `node tools/qa/deliver-prep.mjs "${relTopic}" --bundle`;
  } else if (String(finalReview?.verdict || '').toUpperCase() !== 'PASS') {
    nextAction = `派发干净上下文 subagent 按 references/final-review.md 独立终检并落盘 "${relTopic}/文案/review/final-review.json"`;
  } else if (!archiveGate.ok) {
    nextAction = archiveGate.error;
  } else if (deliveredCount === 0) {
    nextAction = `node workbench/scripts/open.mjs "${relTopic}/工程" --deliver --no-open --title "${meta?.title || path.basename(absTopic)}"`;
  }

  return {
    topicId: meta?.id || path.basename(absTopic),
    title: meta?.title || '',
    durationTier: meta?.durationTier || brief?.durationTier || 'unspecified',
    topicDir: absTopic,
    stages,
    nextAction,
  };
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const argv = process.argv.slice(2);
  const asJson = argv.includes('--json');
  const target = argv.find((a) => !a.startsWith('--'));
  if (!target) {
    console.error('用法：node tools/qa/episode-status.mjs "项目输出/<编号>" [--json]');
    process.exit(2);
  }
  const status = inspectEpisodeStatus(target);
  if (asJson) {
    console.log(JSON.stringify(status, null, 2));
  } else {
    console.log(`\n[episode-status] ${status.topicId} · ${status.title || '(无标题)'} [${status.durationTier}]\n`);
    for (const s of status.stages) {
      const icon = s.done ? '✓' : '○';
      console.log(`  ${icon} 阶段 ${s.stage}：${s.name}`);
    }
    console.log(`\n下一步建议：\n  ${status.nextAction}\n`);
  }
}
