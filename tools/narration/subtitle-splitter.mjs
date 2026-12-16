// Adapted from event-media-v2/core/audio/subtitle_splitter.mjs.
/**
 * Zero-hardcoding semantic & punctuation subtitle splitter (project-FPS).
 *
 * Rules:
 * 1. Never hard-cut mid-word, mid-number (e.g. 1,740 / 3.14 / 1:1), or mid-entity.
 * 2. Split strictly at real clause punctuation boundaries (CJK punctuation, em-dash, ellipsis,
 *    or ASCII sentence punctuation outside numeric literals).
 * 3. Strip TTS-only breath/pause control tags and unnatural intra-quantifier breath commas.
 * 4. Align each subtitle cue to word timestamps from Doubao TTS alignment,
 *    covering [startFrame, startFrame + durationFrames] without gaps or tail truncation.
 */

const TTS_TAG_RE = /<break\b[^>]*\/?>|\[(?:pause|breath|beat|sil|break)(?:=[^\]]*)?\]|\|+/giu;
const INTRA_QUANTIFIER_COMMA_RE =
  /(?<!第)([0-9一二三四五六七八九十百千万亿两零]+(?:\.[0-9]+)?)，([年岁天秒分时元美元倍%‰页行米千米公里厘米毫米克千克吨次个位人项条篇座家度帧赫兹字节万亿])/gu;

/**
 * Strip TTS-only pause markers while preserving genuine written text and numeric formatting.
 */
export function cleanTtsPauseMarks(rawText) {
  let s = String(rawText ?? '')
    .normalize('NFC')
    .replace(TTS_TAG_RE, '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Apply twice to handle chained quantifier-unit pairs like "100，万，美元"
  s = s.replace(INTRA_QUANTIFIER_COMMA_RE, '$1$2');
  s = s.replace(INTRA_QUANTIFIER_COMMA_RE, '$1$2');
  return s;
}

/**
 * Count effective display characters (CJK chars count as 1, ASCII words/numbers count compactly).
 */
export function countEffectiveChars(str) {
  const s = String(str ?? '').trim();
  if (!s) return 0;
  let units = 0;
  const tokens = s.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[A-Za-z0-9_.,:%+-]+|[^\s]/gu) || [];
  for (const tk of tokens) {
    if (/^[A-Za-z0-9_.,:%+-]+$/.test(tk)) {
      // An English word or number occupies roughly half a CJK em per character visually
      units += Math.max(1, Math.ceil(tk.length * 0.55));
    } else if (/^[，。！？；：、,.!?;:——……“”‘’（）()《》【】\[\]]+$/.test(tk)) {
      units += 0.35;
    } else {
      units += 1;
    }
  }
  return Math.round(units * 10) / 10;
}

/**
 * Tokenize text into atomic clauses ending at real punctuation boundaries,
 * never splitting inside numbers like 3.14, 1,740, 16:9, or abbreviations like U.S.
 */
function tokenizeIntoClauses(cleanedText) {
  const clauses = [];
  let buf = '';
  const n = cleanedText.length;

  const isDigit = (ch) => ch >= '0' && ch <= '9';

  for (let i = 0; i < n; i++) {
    const ch = cleanedText[i];
    const prev = i > 0 ? cleanedText[i - 1] : '';
    const next = i + 1 < n ? cleanedText[i + 1] : '';

    // Multi-char Chinese dash / ellipsis
    if ((ch === '—' && next === '—') || (ch === '…' && next === '…')) {
      buf += ch + next;
      i++;
      clauses.push(buf.trim());
      buf = '';
      continue;
    }

    // CJK clause punctuation
    if ('，。！？；：、'.includes(ch)) {
      buf += ch;
      // Consume immediately adjacent closing quotes/brackets with this clause
      while (i + 1 < n && '”’）》】"\')]'.includes(cleanedText[i + 1])) {
        buf += cleanedText[++i];
      }
      clauses.push(buf.trim());
      buf = '';
      continue;
    }

    // ASCII punctuation (only outside numeric literals)
    if ('.!?;,:'.includes(ch)) {
      const betweenDigits = isDigit(prev) && isDigit(next);
      const isAbbrevDot = ch === '.' && /[A-Za-z]/.test(prev) && /[A-Za-z]/.test(next);
      const isCommaOrColonWithoutSpace = (ch === ',' || ch === ':') && next !== '' && next !== ' ';
      if (!betweenDigits && !isAbbrevDot && !isCommaOrColonWithoutSpace) {
        buf += ch;
        while (i + 1 < n && '"\')]”’'.includes(cleanedText[i + 1])) {
          buf += cleanedText[++i];
        }
        clauses.push(buf.trim());
        buf = '';
        continue;
      }
    }

    buf += ch;
  }

  if (buf.trim()) {
    clauses.push(buf.trim());
  }
  return clauses.filter(Boolean);
}

/**
 * Split a single extra-long punctuation-free clause ONLY at natural whitespace or discourse conjunctions,
 * never slicing inside an English word, number, or 2-char phrase.
 */
function rawCharLen(str) {
  return Array.from(String(str ?? '').trim()).length;
}

function softSplitLongClause(clause, maxChars, maxRawChars = 22) {
  if (countEffectiveChars(clause) <= maxChars * 1.45 && rawCharLen(clause) <= maxRawChars) {
    return [clause];
  }

  // Try splitting on spaces first if mixed Chinese/English
  if (clause.includes(' ')) {
    const words = clause.split(/\s+/).filter(Boolean);
    if (words.length > 1) {
      const parts = [];
      let cur = '';
      for (const w of words) {
        const candidate = cur ? `${cur} ${w}` : w;
        if (cur && (countEffectiveChars(candidate) > maxChars || rawCharLen(candidate) > maxRawChars)) {
          parts.push(cur);
          cur = w;
        } else {
          cur = candidate;
        }
      }
      if (cur) parts.push(cur);
      if (parts.length > 1) return parts;
    }
  }

  // Fallback: split before natural Chinese structural conjunctions near the middle
  const conjRe = /(?=(?:但是|然而|因此|所以|而且|并且|却在|而是|直到|一旦|如果|因为|从而|导致|使得))/gu;
  const subParts = clause.split(conjRe).map((s) => s.trim()).filter(Boolean);
  if (subParts.length <= 1) return [clause];

  const merged = [];
  let acc = '';
  for (const sp of subParts) {
    if (
      acc &&
      countEffectiveChars(acc) >= 6 &&
      (countEffectiveChars(acc + sp) > maxChars || rawCharLen(acc + sp) > maxRawChars)
    ) {
      merged.push(acc);
      acc = sp;
    } else {
      acc += sp;
    }
  }
  if (acc) merged.push(acc);
  return merged;
}

function stripTrailingWeakPunct(text) {
  return String(text ?? '')
    .trim()
    .replace(/[，、；：,:;]+$/u, '')
    .replace(/^[，、；：,:;\s]+/u, '')
    .trim();
}

/**
 * Semantic punctuation splitter: produces balanced 5..maxChars subtitle segments.
 */
export function splitTextByPunctuationRule(text, opts = {}) {
  const maxChars = Number.isFinite(opts.maxChars) && opts.maxChars > 4 ? opts.maxChars : 20;
  const maxRawChars = Number.isFinite(opts.maxRawChars) && opts.maxRawChars > 4 ? opts.maxRawChars : 22;
  const minChars = Number.isFinite(opts.minChars) && opts.minChars > 0 ? opts.minChars : Math.min(5, Math.floor(maxChars * 0.35));
  const stripTrailing = opts.stripTrailingWeakPunct !== false;

  const cleaned = cleanTtsPauseMarks(text);
  if (!cleaned) return [];

  const rawClauses = tokenizeIntoClauses(cleaned);
  const clauses = rawClauses.flatMap((c) => softSplitLongClause(c, maxChars, maxRawChars));

  const chunks = [];
  let buf = '';

  const joinParts = (a, b) => (/[A-Za-z0-9]$/.test(a) && /^[A-Za-z0-9]/.test(b) ? `${a} ${b}` : `${a}${b}`);
  const displayRawLen = (s) => rawCharLen(stripTrailing ? stripTrailingWeakPunct(s) : s.trim());

  for (let i = 0; i < clauses.length; i++) {
    const clause = clauses[i];
    const nextClause = clauses[i + 1] || '';

    if (!buf) {
      buf = clause;
    } else {
      const combined = joinParts(buf, clause);
      // 严禁因英文 0.55 折算合并出原始长度超过 22 字的长字幕
      if (displayRawLen(combined) > maxRawChars || countEffectiveChars(combined) > maxChars) {
        chunks.push(buf.trim());
        buf = clause;
      } else {
        buf = combined;
      }
    }

    const curLen = countEffectiveChars(buf);
    const nextLen = countEffectiveChars(nextClause);
    const endsWithStrongPunct = /[。！？!?]|——|……/.test(buf.slice(-2));
    const nextCombinedRaw = nextClause ? displayRawLen(joinParts(buf, nextClause)) : 0;

    if (endsWithStrongPunct && curLen >= Math.max(3, minChars - 1)) {
      chunks.push(buf.trim());
      buf = '';
      continue;
    }

    if (
      curLen >= minChars &&
      (curLen >= Math.min(11, maxChars * 0.55) || curLen + nextLen > maxChars || nextCombinedRaw > maxRawChars)
    ) {
      chunks.push(buf.trim());
      buf = '';
    }
  }

  if (buf.trim()) {
    const tail = buf.trim();
    const tailLen = countEffectiveChars(tail);
    if (chunks.length > 0 && tailLen < minChars) {
      const prev = chunks[chunks.length - 1];
      const merged = joinParts(prev, tail);
      if (
        displayRawLen(merged) <= maxRawChars &&
        countEffectiveChars(prev) + tailLen <= maxChars + 4
      ) {
        chunks[chunks.length - 1] = merged;
      } else {
        chunks.push(tail);
      }
    } else {
      chunks.push(tail);
    }
  }

  return chunks
    .map((c) => (stripTrailing ? stripTrailingWeakPunct(c) : c.trim()))
    .filter(Boolean);
}

/**
 * General-purpose spoken syllable weight estimator (zero hardcoded lexicon).
 */
export function estimateSpokenWeight(str) {
  const s = String(str ?? '').trim();
  if (!s) return 1;

  let syllables = 0;
  const tokens = s.match(/\d+(?:,\d{3})*(?:\.\d+)?%?|[A-Za-z]+|[\p{Script=Han}]|[^\s]/gu) || [];

  for (const tk of tokens) {
    if (/^\d+(?:,\d{3})*(?:\.\d+)?%?$/.test(tk)) {
      const hasPct = tk.endsWith('%');
      const cleanNum = tk.replace(/[,%]/g, '');
      if (hasPct) syllables += 3; // "百分之"
      if (cleanNum.includes('.')) {
        const [intPart, decPart] = cleanNum.split('.');
        syllables += Math.max(1, intPart.length * 1.6) + 1 + decPart.length;
      } else if (cleanNum.length === 4 && /^(?:18|19|20)\d{2}$/.test(cleanNum)) {
        syllables += 4; // 4-digit year read digit-by-digit
      } else {
        syllables += Math.max(1, cleanNum.length * 1.65);
      }
    } else if (/^[A-Za-z]+$/.test(tk)) {
      if (tk === tk.toUpperCase() && tk.length <= 5) {
        syllables += tk.length; // Acronym spelled out (e.g. PDF, GPU, API)
      } else {
        syllables += Math.max(1, Math.ceil(tk.length / 2.6));
      }
    } else if (/^[\p{Script=Han}]$/u.test(tk)) {
      syllables += 1;
    } else if (/^[，。！？；：、——…….!?;:]$/.test(tk)) {
      syllables += 0.45; // Natural prosodic pause weight
    }
  }

  return Math.max(1, syllables);
}

/** The TTS engine supplies absolute seconds. Quantize once at the target FPS. */
function normalizeAlignmentWords(alignment, shotStart, shotDuration, fps) {
  const shotEnd = shotStart + shotDuration;
  return (alignment?.words ?? []).flatMap((w) => {
    const word = String(w.word ?? '').trim();
    if (!normalizeForAlign(word) || !Number.isFinite(w.start_s) || !Number.isFinite(w.end_s)) return [];
    const start_frame = Math.max(shotStart, Math.min(shotEnd - 1, Math.round(w.start_s * fps)));
    const end_frame = Math.max(start_frame + 1, Math.min(shotEnd, Math.round(w.end_s * fps)));
    return [{ word, start_frame, end_frame }];
  });
}

function normalizeForAlign(str) {
  return String(str ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}a-z0-9]/gu, '');
}

function expandChunksWithNumberAlignments(chunks, numberAlignments, displayText = '') {
  if (!Array.isArray(numberAlignments) || numberAlignments.length === 0) {
    return chunks;
  }
  const copy = [...chunks];
  let chunkStart = 0;
  let offsetInChunk = 0;

  for (const rec of numberAlignments) {
    const src = String(rec?.source_token || '');
    const spk = String(rec?.spoken_token || '');
    if (!src || !spk) continue;

    const unit = String(rec?.unit || '');
    const dispSpan = Array.isArray(rec?.display_span) && rec.display_span.length === 2 ? rec.display_span : null;
    const leftCtx =
      displayText && dispSpan ? displayText.slice(Math.max(0, dispSpan[0] - 4), dispSpan[0]) : '';
    const rightCtx =
      displayText && dispSpan ? displayText.slice(dispSpan[1], dispSpan[1] + 4) : '';

    const matches = [];
    for (let ci = chunkStart; ci < copy.length; ci++) {
      const text = copy[ci];
      let pos = ci === chunkStart ? offsetInChunk : 0;
      while (pos <= text.length - src.length) {
        const idx = text.indexOf(src, pos);
        if (idx < 0) break;
        let score = 0;
        const after = text.slice(idx + src.length);
        const before = text.slice(0, idx);
        if (unit && after.trimStart().startsWith(unit)) score += 6;
        if (leftCtx && before.endsWith(leftCtx)) score += 4;
        if (rightCtx && after.startsWith(rightCtx)) score += 4;
        if (
          /(?:编号|序号|第|版本|文件名?)\s*(?:为|是)?\s*[:：=#\-]?\s*$/u.test(before) ||
          /^\s*号/u.test(after) ||
          /^[._/\\]/.test(after)
        ) {
          score -= 10;
        }
        matches.push({ ci, idx, score });
        pos = idx + 1;
      }
    }
    if (matches.length === 0) continue;
    let best = matches[0];
    for (const m of matches) {
      if (m.score > best.score) best = m;
    }
    const text = copy[best.ci];
    copy[best.ci] = text.slice(0, best.idx) + spk + text.slice(best.idx + src.length);
    chunkStart = best.ci;
    offsetInChunk = best.idx + spk.length;
  }
  return copy;
}

/**
 * Align subtitle chunks directly against Doubao TTS word timestamps by matching
 * each chunk's normalized text (and next-chunk anchors) against the spoken word stream.
 * Returns an array of internal boundary frames (length = chunks.length - 1), or null per boundary on miss.
 */
function matchChunkBoundariesToSpokenWords(
  chunks,
  spokenWords,
  numberAlignments = null,
  displayText = '',
  leadFrames = 1,
  lexiconHits = [],
  spokenRewrites = [],
) {
  if (!spokenWords.length || chunks.length <= 1) return null;

  const flat = [];
  for (const w of spokenWords) {
    const norm = normalizeForAlign(w.word);
    if (!norm) continue;
    for (const ch of norm) {
      flat.push({ ch, start_frame: w.start_frame, end_frame: w.end_frame });
    }
  }
  if (flat.length < chunks.length) return null;

  const flatStr = flat.map((x) => x.ch).join('');
  // 优先消费 spoken_rewrites（已覆盖的字符片段跳过后续 number_alignments / lexicon_hits 二次展开）
  const rewriteList = Array.isArray(spokenRewrites)
    ? spokenRewrites
      .filter((r) => r && r.display_token && r.spoken_token && r.display_token !== r.spoken_token)
      .sort((a, b) => String(b.display_token).length - String(a.display_token).length)
    : [];
  const rewriteCoveredDisplayTokens = new Set();
  const preExpandedChunks = chunks.map((chunk) => {
    let text = String(chunk || '');
    for (const rw of rewriteList) {
      if (text.includes(rw.display_token)) {
        text = text.replaceAll(rw.display_token, rw.spoken_token);
        rewriteCoveredDisplayTokens.add(rw.display_token);
      }
    }
    return text;
  });

  const filteredNumberAlignments = Array.isArray(numberAlignments)
    ? numberAlignments.filter((rec) => !rec?.source_token || !rewriteCoveredDisplayTokens.has(rec.source_token))
    : numberAlignments;
  const matchChunks = expandChunksWithNumberAlignments(preExpandedChunks, filteredNumberAlignments, displayText);
  const normChunks = matchChunks.map((text) => {
    for (const { src, spoken } of lexiconHits) {
      if (src && spoken && !rewriteCoveredDisplayTokens.has(src)) {
        text = text.replaceAll(src, spoken);
      }
    }
    return normalizeForAlign(text);
  });
  const matchedBoundaries = new Array(chunks.length - 1).fill(null);

  let cursor = 0;
  for (let i = 0; i < chunks.length - 1; i++) {
    const curNorm = normChunks[i];
    const nextNorm = normChunks[i + 1] || '';

    // 1. Try direct exact match of current chunk at or right after cursor
    let nextStartPos = -1;
    if (curNorm.length >= 2) {
      const idx = flatStr.indexOf(curNorm, cursor);
      if (idx >= cursor && idx <= cursor + 12) {
        nextStartPos = idx + curNorm.length;
      }
    }

    // 2. If TTS expanded numbers/acronyms (e.g. "19.5" -> "十九点五"), locate next chunk's leading anchor
    if (nextStartPos < 0 && nextNorm.length >= 2) {
      const searchFrom = Math.min(flat.length - 1, cursor + Math.max(1, Math.floor(curNorm.length * 0.4)));
      const searchLimit = Math.min(flat.length, cursor + Math.max(24, curNorm.length * 3));
      const slice = flatStr.slice(searchFrom, searchLimit);
      for (const anchorLen of [4, 3, 2]) {
        if (nextNorm.length < anchorLen) continue;
        const anchor = nextNorm.slice(0, anchorLen);
        const rel = slice.indexOf(anchor);
        if (rel >= 0) {
          nextStartPos = searchFrom + rel;
          break;
        }
      }
    }

    // 3. Also try matching the tail of current chunk (last 2-3 Han/alnum chars)
    if (nextStartPos < 0 && curNorm.length >= 2) {
      const searchFrom = Math.min(flat.length - 1, cursor + Math.max(1, Math.floor(curNorm.length * 0.4)));
      const searchLimit = Math.min(flat.length, cursor + Math.max(24, curNorm.length * 3));
      const slice = flatStr.slice(searchFrom, searchLimit);
      for (const tailLen of [3, 2]) {
        if (curNorm.length < tailLen) continue;
        const tail = curNorm.slice(-tailLen);
        const rel = slice.indexOf(tail);
        if (rel >= 0) {
          nextStartPos = searchFrom + rel + tailLen;
          break;
        }
      }
    }

    if (nextStartPos > cursor && nextStartPos <= flat.length) {
      const prevEnd = flat[nextStartPos - 1].end_frame;
      const nextStart = nextStartPos < flat.length ? flat[nextStartPos].start_frame : prevEnd;
      // Switch right as the next phrase begins (short lead, never cutting off the previous word)
      matchedBoundaries[i] = {
        boundary: Math.max(prevEnd, nextStart - leadFrames),
        prevEnd,
        nextStart,
      };
      cursor = nextStartPos;
    } else {
      cursor = Math.min(flat.length, cursor + Math.max(1, curNorm.length));
    }
  }

  return matchedBoundaries;
}

/**
 * Contract export (#11 & #19):
 * Build project-FPS subtitle cues for a single shot.
 *
 * @param {object} params
 * @param {string} params.displayText
 * @param {object} [params.alignment]
 * @param {number} params.startFrame
 * @param {number} params.durationFrames
 * @param {number} [params.maxChars=20]
 * @param {string} [params.shotId]
 * @returns {Array<{ shot_id?: string, start_frame: number, end_frame: number, text: string }>}
 */
export function buildSubtitleCuesForShot({
  displayText,
  alignment = null,
  startFrame = 0,
  durationFrames,
  fps = 30,
  maxChars = 20,
  shotId = undefined,
} = {}) {
  const sStart = Math.max(0, Math.round(Number(startFrame) || 0));
  const sDur = Math.max(1, Math.round(Number(durationFrames) || fps));
  const sEnd = sStart + sDur;
  const resolvedShotId = shotId || alignment?.shot_id || undefined;

  const textSource = displayText ?? alignment?.display_text ?? alignment?.text ?? '';
  const chunks = splitTextByPunctuationRule(textSource, { maxChars });
  // Extremely short narration can have fewer frames than natural subtitle chunks.
  if (chunks.length > sDur) chunks.splice(sDur - 1, Infinity, chunks.slice(sDur - 1).join(' '));
  if (chunks.length === 0) return [];

  if (chunks.length === 1) {
    const single = { start_frame: sStart, end_frame: sEnd, text: chunks[0] };
    if (resolvedShotId) single.shot_id = resolvedShotId;
    return [single];
  }

  const spokenWords = normalizeAlignmentWords(alignment, sStart, sDur, fps);
  const leadFrames = Math.max(1, Math.round((2 * fps) / 60));
  const directBoundaries = matchChunkBoundariesToSpokenWords(
    chunks,
    spokenWords,
    alignment?.number_alignments ?? [],
    textSource,
    leadFrames,
    alignment?.lexicon_hits ?? [],
    alignment?.spoken_rewrites ?? [],
  );
  const weights = chunks.map(estimateSpokenWeight);
  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1;

  // Minimum frames per cue so no cue flashes unreadably fast
  const minCueFrames = Math.max(1, Math.min(Math.max(1, Math.round(fps * 0.2)), Math.floor(sDur / chunks.length)));
  // 静音收隐门槛：相邻分句词间空白 >= 650ms 时，前条字幕尾音后延 200ms 准时收隐
  const silenceHideGapFrames = Math.max(1, Math.round(0.65 * fps));
  const tailHoldFrames = Math.max(1, Math.round(0.2 * fps));

  const starts = [sStart];
  const ends = new Array(chunks.length);
  let cumulativeWeight = 0;

  for (let i = 0; i < chunks.length - 1; i++) {
    cumulativeWeight += weights[i];
    const ratio = cumulativeWeight / totalWeight;

    const directInfo = directBoundaries ? directBoundaries[i] : null;
    let candidateFrame;
    if (directInfo && Number.isFinite(directInfo.boundary)) {
      candidateFrame = directInfo.boundary;
    } else if (spokenWords.length >= chunks.length) {
      const wordIdx = Math.min(
        spokenWords.length - 1,
        Math.max(0, Math.round(ratio * spokenWords.length) - 1),
      );
      candidateFrame = spokenWords[wordIdx].end_frame;
    } else {
      candidateFrame = Math.round(sStart + sDur * ratio);
    }

    const prevStart = starts[starts.length - 1];
    const remainingChunks = chunks.length - 1 - i;
    const minAllowed = prevStart + minCueFrames;
    const maxAllowed = sEnd - remainingChunks * minCueFrames;

    const clampedNextStart = Math.max(minAllowed, Math.min(maxAllowed, candidateFrame));

    // 若词间存在 >= 650ms 的真实静音缝（如 [beat=1500ms] 重锤停顿），前条字幕提前收隐
    if (
      directInfo &&
      Number.isFinite(directInfo.prevEnd) &&
      Number.isFinite(directInfo.nextStart) &&
      directInfo.nextStart - directInfo.prevEnd >= silenceHideGapFrames
    ) {
      const earlyEnd = Math.min(clampedNextStart - 1, Math.max(minAllowed, directInfo.prevEnd + tailHoldFrames));
      ends[i] = earlyEnd;
    } else {
      ends[i] = clampedNextStart;
    }
    starts.push(clampedNextStart);
  }
  ends[chunks.length - 1] = sEnd;

  return chunks.map((text, idx) => {
    const cue = {
      start_frame: starts[idx],
      end_frame: ends[idx],
      text,
    };
    if (resolvedShotId) cue.shot_id = resolvedShotId;
    return cue;
  });
}

