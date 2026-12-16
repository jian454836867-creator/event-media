#!/usr/bin/env node
/**
 * 节律与声学定标工具（P0 基线测量 & P5 成片复核共用）
 *
 * 统一静音口径（pauseGe250msRatio）：
 *   (段内相邻非标点词间停顿 >= 0.25s 之和 + 段间 gap_before_s 之和 + 段尾 hold_after_s 之和) / 总成片旁白时长
 *
 * 用法：
 *   node tools/qa/rhythm-metrics.mjs --all
 *   node tools/qa/rhythm-metrics.mjs 项目输出/013EV-2026-12-10-01
 *   node tools/qa/rhythm-metrics.mjs --all --json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const COMMA_PUNCT_RE = /^[，,、；;：:]$/;
const SENTENCE_END_PUNCT_RE = /^[。！？!?]$/;
const ANY_PUNCT_RE = /^[\s，,。！？!?；;：:、…—\-“”‘’"'（）()《》<>【】\[\]·]+$/;
const CLAUSE_SPLIT_RE = /[，。！？；：、,!?;—]+/;
const NET_CHAR_RE = /[\u4e00-\u9fffA-Za-z0-9]/g;
const BEAT_OR_BREATH_TAG_RE = /\[(?:beat|breath|pause|sil|break)(?:=[^\]]*)?\]/gi;

function readJsonSafe(filePath, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function countNetChars(text) {
  const cleaned = String(text || '').replace(BEAT_OR_BREATH_TAG_RE, '');
  const m = cleaned.match(NET_CHAR_RE);
  return m ? m.length : 0;
}

function quantile(sorted, q) {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function summarizeNumbers(values) {
  if (!values.length) {
    return { count: 0, mean: 0, median: 0, p25: 0, p75: 0, p90: 0, min: 0, max: 0 };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: sorted.length,
    mean: Number((sum / sorted.length).toFixed(4)),
    median: Number(quantile(sorted, 0.5).toFixed(4)),
    p25: Number(quantile(sorted, 0.25).toFixed(4)),
    p75: Number(quantile(sorted, 0.75).toFixed(4)),
    p90: Number(quantile(sorted, 0.9).toFixed(4)),
    min: Number(sorted[0].toFixed(4)),
    max: Number(sorted[sorted.length - 1].toFixed(4)),
  };
}

function isPunctWord(w) {
  const token = String(w?.word ?? '').trim();
  return !token || ANY_PUNCT_RE.test(token);
}

export function analyzeEpisodeRhythm(topicDir) {
  const absDir = path.resolve(topicDir);
  const episodeName = path.basename(absDir);
  const copyDir = path.join(absDir, '文案');
  const cacheDir = path.join(copyDir, 'cache');

  const script = readJsonSafe(path.join(copyDir, 'script.json'));
  if (!script || !Array.isArray(script.segments) || script.segments.length === 0) {
    return { ok: false, episodeName, error: 'missing_script' };
  }
  const brief = readJsonSafe(path.join(copyDir, 'topic-brief.json'), {});
  const ready = readJsonSafe(path.join(cacheDir, 'narration-ready.json'), {});

  const alignments = [];
  for (let i = 0; i < script.segments.length; i++) {
    const seg = script.segments[i];
    const id = seg.id || seg.shot_id || `S${String(i + 1).padStart(2, '0')}`;
    const alignPath = path.join(cacheDir, `alignment_${id}.json`);
    const align = readJsonSafe(alignPath);
    if (!align || !Array.isArray(align.words)) {
      return { ok: false, episodeName, error: `missing_alignment_${id}` };
    }
    alignments.push({ id, seg, align });
  }

  let totalNetChars = 0;
  let voicedSec = 0;
  let interSegmentGapSec = 0;
  let holdAfterSecSum = 0;
  let commaCount = 0;
  let sentenceEndCount = 0;
  let questionCount = 0;

  const segDurations = [];
  const clauseLengths = [];
  const intraGaps = [];
  const commaPauses = [];
  const sentenceEndPauses = [];

  const contentWordSpans = [];

  for (const { seg, align } of alignments) {
    const text = String(seg.tts_text || seg.display_text || seg.text || '');
    const cleaned = text.replace(BEAT_OR_BREATH_TAG_RE, '');
    totalNetChars += countNetChars(cleaned);

    const cMatches = cleaned.match(/[，,]/g);
    const pMatches = cleaned.match(/[。！？!?]/g);
    const qMatches = cleaned.match(/[？?]/g);
    commaCount += cMatches ? cMatches.length : 0;
    sentenceEndCount += pMatches ? pMatches.length : 0;
    questionCount += qMatches ? qMatches.length : 0;

    for (const part of cleaned.split(CLAUSE_SPLIT_RE)) {
      const n = countNetChars(part);
      if (n > 0) clauseLengths.push(n);
    }

    const gapBefore = Number(align.gap_before_s || 0);
    const holdAfter = Number(seg.hold_after_s || 0);
    interSegmentGapSec += gapBefore;
    holdAfterSecSum += holdAfter;
    segDurations.push(Number(align.duration_s || 0) + gapBefore + holdAfter);

    const words = align.words || [];
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (!isPunctWord(w)) {
        const st = Number(w.start_s || 0);
        const ed = Number(w.end_s || 0);
        voicedSec += Math.max(0, ed - st);
        contentWordSpans.push([st, ed]);
      }
    }

    // 扫描相邻非标点词之间的真实停顿，并按中间穿插的标点分类回归
    let lastContentIdx = -1;
    for (let i = 0; i < words.length; i++) {
      if (isPunctWord(words[i])) continue;
      if (lastContentIdx >= 0) {
        const gap = Math.max(0, Number(words[i].start_s || 0) - Number(words[lastContentIdx].end_s || 0));
        intraGaps.push(gap);

        // 检查两个内容词之间是否有标点词元
        let sawSentenceEnd = false;
        let sawComma = false;
        for (let j = lastContentIdx + 1; j < i; j++) {
          const tok = String(words[j]?.word ?? '').trim();
          if (SENTENCE_END_PUNCT_RE.test(tok)) sawSentenceEnd = true;
          else if (COMMA_PUNCT_RE.test(tok)) sawComma = true;
        }
        if (sawSentenceEnd) sentenceEndPauses.push(gap);
        else if (sawComma) commaPauses.push(gap);
      }
      lastContentIdx = i;
    }
  }

  const lastAlign = alignments[alignments.length - 1].align;
  const lastHoldSec = Number(alignments[alignments.length - 1].seg.hold_after_s || 0);
  const totalVoiceSec = Number(lastAlign.end_s || 0) + lastHoldSec;
  const intraGe250Sec = intraGaps.filter((g) => g >= 0.25).reduce((a, b) => a + b, 0);
  const pauseGe250msSec = intraGe250Sec + interSegmentGapSec + holdAfterSecSum;
  let globalWordGapGe250Sec = lastHoldSec;
  for (let k = 1; k < contentWordSpans.length; k++) {
    const g = Math.max(0, contentWordSpans[k][0] - contentWordSpans[k - 1][1]);
    if (g >= 0.25) globalWordGapGe250Sec += g;
  }

  const clauseStats = summarizeNumbers(clauseLengths);
  const segDurStats = summarizeNumbers(segDurations);
  const commaPauseStats = summarizeNumbers(commaPauses);
  const sentenceEndPauseStats = summarizeNumbers(sentenceEndPauses);
  const resolvedTier =
    script.durationTier ||
    script.duration_tier ||
    brief.durationTier ||
    brief.duration_tier ||
    'unknown';

  return {
    ok: true,
    episodeName,
    schemaVersion: script.schema_version ?? 1,
    durationTier: resolvedTier,
    speedPct: ready.speedPct ?? null,
    segmentCount: alignments.length,
    totalVoiceSec: Number(totalVoiceSec.toFixed(2)),
    totalNetChars,
    effectiveCharsPerMin: totalVoiceSec > 0 ? Number(((totalNetChars / totalVoiceSec) * 60).toFixed(1)) : 0,
    voicedSec: Number(voicedSec.toFixed(2)),
    speakingCharsPerMin: voicedSec > 0 ? Number(((totalNetChars / voicedSec) * 60).toFixed(1)) : 0,
    interSegmentGapSec: Number(interSegmentGapSec.toFixed(2)),
    interSegmentGapRatio: totalVoiceSec > 0 ? Number((interSegmentGapSec / totalVoiceSec).toFixed(4)) : 0,
    intraGe250Sec: Number(intraGe250Sec.toFixed(2)),
    pauseGe250msSec: Number(pauseGe250msSec.toFixed(2)),
    pauseGe250msRatio: totalVoiceSec > 0 ? Number((pauseGe250msSec / totalVoiceSec).toFixed(4)) : 0,
    wordGapGe250msSec: Number(globalWordGapGe250Sec.toFixed(2)),
    wordGapGe250msRatio: totalVoiceSec > 0 ? Number((globalWordGapGe250Sec / totalVoiceSec).toFixed(4)) : 0,
    wordSpanSilenceRatio: totalVoiceSec > 0 ? Number((1 - voicedSec / totalVoiceSec).toFixed(4)) : 0,
    longPausesGe650ms: intraGaps.filter((g) => g >= 0.65).length,
    longPausesGe1000ms: intraGaps.filter((g) => g >= 1.0).length,
    longPausesGe1200ms: intraGaps.filter((g) => g >= 1.2).length,
    maxIntraPauseSec: intraGaps.length ? Number(Math.max(...intraGaps).toFixed(3)) : 0,
    commaRatio: commaCount + sentenceEndCount > 0 ? Number((commaCount / (commaCount + sentenceEndCount)).toFixed(3)) : 0,
    questionCount,
    clauseStats,
    segDurStats,
    commaPauseStats,
    sentenceEndPauseStats,
  };
}

function runCli() {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const scanAll = args.includes('--all');
  const positional = args.filter((a) => !a.startsWith('--'));

  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  let targets = positional;
  if (scanAll || targets.length === 0) {
    const outDir = path.join(repoRoot, '项目输出');
    if (fs.existsSync(outDir)) {
      targets = fs
        .readdirSync(outDir)
        .sort()
        .map((name) => path.join(outDir, name))
        .filter((full) => {
          if (!fs.statSync(full).isDirectory()) return false;
          const cacheDir = path.join(full, '文案', 'cache');
          if (!fs.existsSync(cacheDir)) return false;
          const files = fs.readdirSync(cacheDir).filter((f) => /^alignment_S\d+\.json$/.test(f));
          return files.length >= 10;
        });
    }
  }

  const results = targets.map(analyzeEpisodeRhythm).filter((r) => r.ok);

  // 跨集聚合标点停顿样本（以各集均值/中位数加权汇总）
  const agg = {
    episodeCount: results.length,
    effectiveCharsPerMinMean: Number(
      (results.reduce((a, r) => a + r.effectiveCharsPerMin, 0) / Math.max(1, results.length)).toFixed(1)
    ),
    speakingCharsPerMinMean: Number(
      (results.reduce((a, r) => a + r.speakingCharsPerMin, 0) / Math.max(1, results.length)).toFixed(1)
    ),
    pauseGe250msRatioMean: Number(
      (results.reduce((a, r) => a + r.pauseGe250msRatio, 0) / Math.max(1, results.length)).toFixed(4)
    ),
    commaPauseMeanSec: Number(
      (
        results.reduce((a, r) => a + r.commaPauseStats.mean * r.commaPauseStats.count, 0) /
        Math.max(1, results.reduce((a, r) => a + r.commaPauseStats.count, 0))
      ).toFixed(4)
    ),
    sentenceEndPauseMeanSec: Number(
      (
        results.reduce((a, r) => a + r.sentenceEndPauseStats.mean * r.sentenceEndPauseStats.count, 0) /
        Math.max(1, results.reduce((a, r) => a + r.sentenceEndPauseStats.count, 0))
      ).toFixed(4)
    ),
  };

  if (asJson) {
    console.log(JSON.stringify({ aggregate: agg, episodes: results }, null, 2));
    return;
  }

  console.log('| 单集 | 档位 | speed | 段数 | 总长(s) | 净字 | 有效语速(字/分) | 纯开口(字/分) | ≥250ms静音比 | 段间比 | 子句中位/P90/Max | 逗号停顿均/中位(ms) | 句末停顿均/中位(ms) | 问号 | ≥1.0s停顿 |');
  console.log('|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|');
  for (const r of results) {
    console.log(
      `| ${r.episodeName} | ${r.durationTier} | ${r.speedPct ?? '-'} | ${r.segmentCount} | ${r.totalVoiceSec} | ${r.totalNetChars} | ${r.effectiveCharsPerMin} | ${r.speakingCharsPerMin} | ${(r.pauseGe250msRatio * 100).toFixed(1)}% | ${(r.interSegmentGapRatio * 100).toFixed(1)}% | ${r.clauseStats.median}/${r.clauseStats.p90}/${r.clauseStats.max} | ${Math.round(r.commaPauseStats.mean * 1000)}/${Math.round(r.commaPauseStats.median * 1000)} | ${Math.round(r.sentenceEndPauseStats.mean * 1000)}/${Math.round(r.sentenceEndPauseStats.median * 1000)} | ${r.questionCount} | ${r.longPausesGe1000ms} |`
    );
  }
  console.log('\n跨集回归汇总:', JSON.stringify(agg));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli();
}
