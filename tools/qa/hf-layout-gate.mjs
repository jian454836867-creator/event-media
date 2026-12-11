/**
 * tools/qa/hf-layout-gate.mjs
 *
 * HyperFrames 渲染期 Chromium DOM 几何硬门禁聚合器（单一事实源 SSOT）：
 * - 供 sample-stills.mjs / verify-episode.mjs 从 Remotion renderStill({ onBrowserLog }) 实时解析几何探针负载
 * - 生成带源码指纹的 hf-layout-report.json，供 pre-deliver-qa.mjs 验真防陈旧报告蒙混
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isJunkFile, readdirClean } from '../shared/fs-clean.mjs';

export const HF_AUDIT_LOG_PREFIX = '__HF_LAYOUT_AUDIT__:';

export const HF_VIOLATION_CODES = [
  'HF_OVERFLOW_CLIPPED',
  'HF_SAFEZONE_COLLISION',
  'HF_FONT_TOO_SMALL',
  'HF_TEXT_OVERSCALE',
  'HF_SVG_CLIPPED',
  'HF_BLANK_OR_3D_COLLAPSE',
  'HF_PROPS_CONTRACT',
];

/**
 * 从 Remotion renderStill onBrowserLog 回调对象中解析探针 JSON 负载
 */
export function parseHfAuditBrowserLog(log) {
  const text = typeof log === 'string' ? log : String(log?.text || '');
  const idx = text.indexOf(HF_AUDIT_LOG_PREFIX);
  if (idx < 0) return null;
  const rawJson = text.slice(idx + HF_AUDIT_LOG_PREFIX.length).trim();
  if (!rawJson) return null;
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * 计算单集工程 src/ 的内容 SHA-256 指纹（排除 ._* 垃圾文件与 node_modules）
 */
export function computeSrcFingerprint(srcDir) {
  if (!srcDir || !fs.existsSync(srcDir)) return '';
  const files = [];
  const walk = (dir) => {
    for (const ent of readdirClean(dir, { withFileTypes: true })) {
      if (ent.name.startsWith('.') || ent.name === 'node_modules' || isJunkFile(ent.name)) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (/\.(ts|tsx|json)$/i.test(ent.name)) files.push(full);
    }
  };
  walk(srcDir);
  files.sort();
  const hash = crypto.createHash('sha256');
  for (const f of files) {
    hash.update(path.relative(srcDir, f));
    hash.update('\0');
    hash.update(fs.readFileSync(f));
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 16);
}

/**
 * 汇总多帧 DOM 几何采集结果，生成标准 hf-layout-report.json 结构
 */
export function buildHfLayoutReport({ srcDir = '', frameAudits = [] } = {}) {
  const blockers = [];
  const warnings = [];
  const codeCounts = {};
  const frames = [];

  for (const entry of frameAudits) {
    const label = entry.label || `f${entry.frame}`;
    const payload = entry.payload || null;
    const frameBlockers = Array.isArray(payload?.blockers) ? payload.blockers : [];
    const frameWarnings = Array.isArray(payload?.warnings) ? payload.warnings : [];

    for (const b of frameBlockers) {
      const code = String(b?.code || 'HF_OVERFLOW_CLIPPED');
      codeCounts[code] = (codeCounts[code] || 0) + 1;
      blockers.push({
        label,
        frame: entry.frame,
        shotId: b.shotId || payload?.shotId || undefined,
        code,
        message: b.message || code,
        ...(b.snippet ? { snippet: b.snippet } : {}),
        ...(b.deltaPx !== undefined ? { deltaPx: b.deltaPx } : {}),
        ...(b.actualPx !== undefined ? { actualPx: b.actualPx } : {}),
      });
    }
    for (const w of frameWarnings) {
      warnings.push({
        label,
        frame: entry.frame,
        shotId: w.shotId || payload?.shotId || undefined,
        code: String(w?.code || 'HF_FONT_TOO_SMALL'),
        message: w.message || '',
        ...(w.snippet ? { snippet: w.snippet } : {}),
        ...(w.actualPx !== undefined ? { actualPx: w.actualPx } : {}),
      });
    }

    frames.push({
      label,
      frame: entry.frame,
      audited: Boolean(payload),
      hasShotFrame: Boolean(payload?.hasShotFrame),
      blockerCount: frameBlockers.length,
      warningCount: frameWarnings.length,
    });
  }

  return {
    ok: blockers.length === 0,
    checkedAt: new Date().toISOString(),
    srcFingerprint: computeSrcFingerprint(srcDir),
    auditedFrameCount: frames.filter((f) => f.audited).length,
    totalFrameCount: frames.length,
    codeCounts,
    blockers,
    warnings,
    frames,
  };
}

/**
 * 将单条 DOM 几何阻断对象格式化为可读报错文案
 */
export function formatHfLayoutBlocker(b) {
  const loc = b.shotId ? `${b.shotId}/${b.label}@f${b.frame}` : `${b.label}@f${b.frame}`;
  return `[${b.code}] (${loc}) ${b.message}`;
}
