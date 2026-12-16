#!/usr/bin/env node
/**
 * tools/feishu-review/review-script.mjs
 *
 * Stage 1.5 Mandatory Feishu Human Script Review & Approval CLI.
 *
 * Flow:
 *  1. Rejects any bypass/override flags (`--skip*`, `--allow*`, `--force*`, `--offline*`).
 *  2. If `--status`, runs offline cryptographic receipt verification and exits 0/1.
 *  3. Runs zero-cost pre-flight checks (`hotwords.mjs ledger-check` + `tts_doubao_engine.py --lint-only`)
 *     so broken scripts never disturb the user on Feishu.
 *  4. Connects to Feishu Official Long-Connection WebSocket (`wss://msg-frontier.feishu.cn/ws/v2`)
 *     using pure Node built-in `WebSocket` + `pbbp2` protobuf framing (zero external npm packages).
 *  5. Pushes formatted interactive script card(s) to `FEISHU_CHAT_ID` (`key.txt`).
 *  6. Blocks waiting for `FEISHU_APPROVER_OPEN_ID` reply or card button click:
 *     - Affirmative ("同意" / "通过" / "可以" / "ok" / Approve button) -> writes HMAC-signed
 *       `文案/review/feishu-script-approval.json` and exits 0.
 *     - Modification feedback -> writes `CHANGES_REQUESTED` with exact user feedback and exits 10.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { computeSpokenTextHash } from '../doubao-tts/pronunciation-files.mjs';
import { writeFileAtomic } from '../shared/fs-clean.mjs';
import {
  FEISHU_APPROVAL_CONTRACT,
  REPO_ROOT,
  buildFeishuApprovalReceipt,
  classifyFeishuReplyText,
  extractPlainTextFromFeishuMessage,
  loadFeishuCredentials,
  resolveTopicDirAndId,
  validateFeishuScriptApproval,
} from './feishu-approval-guard.mjs';

const BANNED_FLAG_RE = /^--(?:allow|skip|force|bypass|offline|mock|no-feishu)(?:$|[-=])/i;
const MAX_CARD_BODY_CHARS = 14000;

// ---------------------------------------------------------------------------
// Minimal Feishu ws/v2 pbbp2.Frame Protobuf Wire Codec (zero dependencies)
// ---------------------------------------------------------------------------

function encodeVarint(n) {
  let v = BigInt(n);
  if (v < 0n) v = BigInt.asUintN(64, v);
  const out = [];
  while (v >= 0x80n) {
    out.push(Number((v & 0x7fn) | 0x80n));
    v >>= 7n;
  }
  out.push(Number(v));
  return Buffer.from(out);
}

function decodeVarint(buf, off) {
  let res = 0n;
  let shift = 0n;
  let i = off;
  while (i < buf.length) {
    const b = BigInt(buf[i]);
    i += 1;
    res |= (b & 0x7fn) << shift;
    if ((b & 0x80n) === 0n) return [res, i];
    shift += 7n;
  }
  throw new Error('Truncated protobuf varint in Feishu ws/v2 frame');
}

function encodeBytesField(fieldNo, bytes) {
  const b = Buffer.isBuffer(bytes) ? bytes : Buffer.from(String(bytes), 'utf8');
  return Buffer.concat([encodeVarint((fieldNo << 3) | 2), encodeVarint(b.length), b]);
}

export function encodePbbp2Frame({
  SeqID = 0n,
  LogID = 0n,
  service = 0,
  method = 0,
  headers = [],
  payloadEncoding = '',
  payloadType = '',
  payload = null,
}) {
  const parts = [
    Buffer.concat([encodeVarint((1 << 3) | 0), encodeVarint(SeqID)]),
    Buffer.concat([encodeVarint((2 << 3) | 0), encodeVarint(LogID)]),
    Buffer.concat([encodeVarint((3 << 3) | 0), encodeVarint(service)]),
    Buffer.concat([encodeVarint((4 << 3) | 0), encodeVarint(method)]),
  ];
  for (const h of headers) {
    const hb = Buffer.concat([
      encodeBytesField(1, h.key ?? ''),
      encodeBytesField(2, h.value ?? ''),
    ]);
    parts.push(encodeBytesField(5, hb));
  }
  if (payloadEncoding) parts.push(encodeBytesField(6, payloadEncoding));
  if (payloadType) parts.push(encodeBytesField(7, payloadType));
  if (payload && payload.length > 0) {
    parts.push(encodeBytesField(8, Buffer.isBuffer(payload) ? payload : Buffer.from(payload)));
  }
  return Buffer.concat(parts);
}

function decodeHeaderMsg(buf) {
  let i = 0;
  let key = '';
  let value = '';
  while (i < buf.length) {
    const [tag, n1] = decodeVarint(buf, i);
    i = n1;
    const fn = Number(tag >> 3n);
    const wt = Number(tag & 7n);
    if (wt === 2) {
      const [len, n2] = decodeVarint(buf, i);
      i = n2;
      const end = i + Number(len);
      const s = buf.subarray(i, end).toString('utf8');
      i = end;
      if (fn === 1) key = s;
      else if (fn === 2) value = s;
    } else if (wt === 0) {
      const [, n2] = decodeVarint(buf, i);
      i = n2;
    } else if (wt === 5) {
      i += 4;
    } else if (wt === 1) {
      i += 8;
    } else {
      break;
    }
  }
  return { key, value };
}

export function decodePbbp2Frame(raw) {
  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
  let i = 0;
  const frame = {
    SeqID: 0n,
    LogID: 0n,
    service: 0,
    method: 0,
    headers: [],
    payloadEncoding: '',
    payloadType: '',
    payload: Buffer.alloc(0),
  };
  while (i < buf.length) {
    const [tag, n1] = decodeVarint(buf, i);
    i = n1;
    const fn = Number(tag >> 3n);
    const wt = Number(tag & 7n);
    if (wt === 0) {
      const [val, n2] = decodeVarint(buf, i);
      i = n2;
      if (fn === 1) frame.SeqID = val;
      else if (fn === 2) frame.LogID = val;
      else if (fn === 3) frame.service = Number(BigInt.asIntN(32, val));
      else if (fn === 4) frame.method = Number(BigInt.asIntN(32, val));
    } else if (wt === 2) {
      const [len, n2] = decodeVarint(buf, i);
      i = n2;
      const end = i + Number(len);
      const sub = buf.subarray(i, end);
      i = end;
      if (fn === 5) frame.headers.push(decodeHeaderMsg(sub));
      else if (fn === 6) frame.payloadEncoding = sub.toString('utf8');
      else if (fn === 7) frame.payloadType = sub.toString('utf8');
      else if (fn === 8) frame.payload = sub;
    } else if (wt === 5) {
      i += 4;
    } else if (wt === 1) {
      i += 8;
    } else {
      break;
    }
  }
  return frame;
}

function headerMap(headers) {
  const out = Object.create(null);
  for (const h of headers || []) {
    out[h.key] = h.value;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Script Readability & Interactive Card Formatting
// ---------------------------------------------------------------------------

export function computeScriptReadabilityMetrics(scriptDoc) {
  const segs = Array.isArray(scriptDoc?.segments)
    ? scriptDoc.segments
    : Array.isArray(scriptDoc?.shots)
      ? scriptDoc.shots
      : [];
  let cjkChars = 0;
  const sentLens = [];
  for (const seg of segs) {
    const raw = String(seg?.tts_text || seg?.display_text || seg?.text || '');
    const stripped = raw.replace(/\[[^\]]+\]/g, '').trim();
    const cjk = stripped.match(/[\u4e00-\u9fff]/g);
    cjkChars += cjk ? cjk.length : 0;
    for (const s of stripped.split(/[。！？!?]+/)) {
      const clean = s.trim();
      if (clean) sentLens.push(clean.length);
    }
  }
  const avgSentenceChars = sentLens.length
    ? Number((sentLens.reduce((a, b) => a + b, 0) / sentLens.length).toFixed(1))
    : 0;
  const maxSentenceChars = sentLens.length ? Math.max(...sentLens) : 0;
  const estDurationSec = Math.round(cjkChars / 5.2);

  return {
    segmentCount: segs.length,
    cjkChars,
    sentenceCount: sentLens.length,
    avgSentenceChars,
    maxSentenceChars,
    estDurationSec,
  };
}

export function buildFeishuScriptReviewCards({
  topicId,
  topicTitle,
  brief = null,
  scriptDoc,
  spokenTextHash,
  approverOpenId = '',
  lintWarnings = [],
}) {
  const segs = Array.isArray(scriptDoc?.segments)
    ? scriptDoc.segments
    : Array.isArray(scriptDoc?.shots)
      ? scriptDoc.shots
      : [];
  const metrics = computeScriptReadabilityMetrics(scriptDoc);
  const tier = String(brief?.durationTier || scriptDoc?.duration_tier || scriptDoc?.durationTier || 'T3');
  const narrative = String(brief?.narrativeType || scriptDoc?.narrative_type || 'investigation');
  const track = String(brief?.trackId || 'default');

  const formattedSegments = segs.map((seg, idx) => {
    const sid = String(seg?.id || seg?.shot_id || `S${String(idx + 1).padStart(2, '0')}`);
    const display = String(seg?.display_text || seg?.text || seg?.tts_text || '').trim();
    const rawTts = String(seg?.tts_text || '');
    const hasBeat = /\[beat(?:=[^\]]+)?\]/i.test(rawTts);
    const facts = Array.isArray(seg?.fact_ids) && seg.fact_ids.length > 0
      ? ` \`${seg.fact_ids.join(',')}\``
      : seg?.fact_exempt
        ? ` \`${seg.fact_exempt}\``
        : '';
    const beatBadge = hasBeat ? ' `⏸重锤停顿`' : '';
    return `**${sid}**${facts}${beatBadge}\n${display}`;
  });

  // Chunk segment blocks safely under Feishu card size ceiling
  const chunks = [];
  let cur = [];
  let curChars = 0;
  for (const line of formattedSegments) {
    if (cur.length > 0 && curChars + line.length > MAX_CARD_BODY_CHARS) {
      chunks.push(cur.join('\n\n'));
      cur = [line];
      curChars = line.length;
    } else {
      cur.push(line);
      curChars += line.length + 2;
    }
  }
  if (cur.length > 0) chunks.push(cur.join('\n\n'));
  if (chunks.length === 0) chunks.push('（无口播段落）');

  const totalParts = chunks.length;
  const atTag = approverOpenId ? `<at id="${approverOpenId}"></at> ` : '';
  const warnBlock = lintWarnings.length > 0
    ? `\n> ⚠️ 机审软提示：${lintWarnings.slice(0, 3).join('；')}`
    : '';

  return chunks.map((chunkMd, idx) => {
    const isFirst = idx === 0;
    const isLast = idx === totalParts - 1;
    const partSuffix = totalParts > 1 ? ` (${idx + 1}/${totalParts})` : '';
    const elements = [];

    if (isFirst) {
      elements.push({
        tag: 'markdown',
        content: [
          `${atTag}**《${topicTitle || topicId}》**`,
          `📊 **档位**：\`${tier}\` · **叙事**：\`${narrative}\` · **赛道**：\`${track}\``,
          `🧾 **篇幅**：\`${metrics.segmentCount} 段\` · \`${metrics.cjkChars} 净字\` · 预计约 \`${Math.floor(metrics.estDurationSec / 60)}分${metrics.estDurationSec % 60}秒\``,
          `📏 **句长体检**：共 \`${metrics.sentenceCount} 句\` · 均句长 \`${metrics.avgSentenceChars} 字\` · 最长句 \`${metrics.maxSentenceChars} 字\` · 指纹 \`${spokenTextHash.slice(0, 8)}\`${warnBlock}`,
        ].join('\n'),
      });
      elements.push({ tag: 'hr' });
    }

    elements.push({
      tag: 'markdown',
      content: chunkMd,
    });

    if (isLast) {
      elements.push({ tag: 'hr' });
      elements.push({
        tag: 'markdown',
        content:
          '💬 **审阅操作**：\n' +
          '• 直接在本群回复 **「同意」**（或 **「通过 / 可以 / ok」**）即刻放行进入豆包配音；\n' +
          '• 直接回复 **任何具体修改意见**（如：*“S01开头换成真实例子，S09句长改短”*），Agent 将自动按意见改稿后重新推送审阅。',
      });
      elements.push({
        tag: 'action',
        actions: [
          {
            tag: 'button',
            text: { tag: 'plain_text', content: '✅ 同意定稿，进入配音' },
            type: 'primary',
            value: {
              decision: 'approve',
              topic_id: topicId,
              spoken_text_hash: spokenTextHash,
            },
          },
          {
            tag: 'button',
            text: { tag: 'plain_text', content: '✏️ 需修改（请在群内发意见）' },
            type: 'default',
            value: {
              decision: 'revise',
              topic_id: topicId,
              spoken_text_hash: spokenTextHash,
            },
          },
        ],
      });
    }

    return {
      config: { wide_screen_mode: true, enable_forward: true },
      header: {
        template: 'blue',
        title: {
          tag: 'plain_text',
          content: `📝 口播定稿待审 · ${topicId}${partSuffix}`,
        },
      },
      elements,
    };
  });
}

// ---------------------------------------------------------------------------
// Pre-flight Zero-Cost Script Gates & Feishu HTTP Helpers
// ---------------------------------------------------------------------------

function runPreflightGates(episodeDir) {
  const ledgerRun = spawnSync(
    process.execPath,
    [path.join(REPO_ROOT, 'tools', 'doubao-tts', 'hotwords.mjs'), 'ledger-check', episodeDir],
    { encoding: 'utf8', timeout: 30_000 },
  );
  let ledgerJson = null;
  try {
    ledgerJson = JSON.parse(ledgerRun.stdout || '{}');
  } catch {
    /* ignore */
  }
  if (ledgerRun.status !== 0 || !ledgerJson?.ok) {
    const reasons = ledgerJson?.violations?.map((v) => v.detail || v.type) || [
      (ledgerRun.stderr || ledgerRun.stdout || 'ledger-check 未通过').trim(),
    ];
    return {
      ok: false,
      stage: 'ledger-check',
      errors: reasons,
      warnings: [],
    };
  }

  const lintRun = spawnSync(
    'python3',
    [
      path.join(REPO_ROOT, 'tools', 'doubao-tts', 'tts_doubao_engine.py'),
      '--lint-only',
      '--episode-dir',
      episodeDir,
    ],
    { encoding: 'utf8', timeout: 30_000 },
  );
  let lintJson = null;
  try {
    lintJson = JSON.parse(lintRun.stdout || '{}');
  } catch {
    /* ignore */
  }
  if (lintRun.status !== 0 || !lintJson?.ok) {
    const errs = Array.isArray(lintJson?.errors) && lintJson.errors.length > 0
      ? lintJson.errors
      : [(lintRun.stderr || lintRun.stdout || 'tts_doubao_engine.py --lint-only 未通过').trim()];
    return {
      ok: false,
      stage: 'tts-lint-only',
      errors: errs,
      warnings: Array.isArray(lintJson?.warnings) ? lintJson.warnings : [],
    };
  }

  return {
    ok: true,
    warnings: Array.isArray(lintJson?.warnings) ? lintJson.warnings : [],
  };
}

async function fetchTenantAccessToken(appId, appSecret) {
  const resp = await fetch('https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
  });
  const data = await resp.json();
  if (!resp.ok || data.code !== 0 || !data.tenant_access_token) {
    throw new Error(`获取飞书 tenant_access_token 失败 (HTTP ${resp.status}, code=${data.code}): ${data.msg || ''}`);
  }
  return data.tenant_access_token;
}

async function fetchWsEndpoint(appId, appSecret) {
  const resp = await fetch('https://open.feishu.cn/callback/ws/endpoint', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8', locale: 'zh' },
    body: JSON.stringify({ AppID: appId, AppSecret: appSecret }),
  });
  const data = await resp.json();
  const url = data?.data?.URL;
  if (!resp.ok || data.code !== 0 || !url) {
    throw new Error(
      `获取飞书长连接网关地址失败 (HTTP ${resp.status}, code=${data.code}): ${data.msg || '请确认飞书开放平台已开启「使用长连接接收事件」'}`,
    );
  }
  return {
    url,
    clientConfig: data.data?.ClientConfig || {},
  };
}

async function sendFeishuMessage({ token, receiveIdType, receiveId, msgType, contentObj, replyToMessageId = '' }) {
  const endpoint = replyToMessageId
    ? `https://open.feishu.cn/open-apis/im/v1/messages/${encodeURIComponent(replyToMessageId)}/reply`
    : `https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=${encodeURIComponent(receiveIdType)}`;
  const body = replyToMessageId
    ? { msg_type: msgType, content: JSON.stringify(contentObj) }
    : { receive_id: receiveId, msg_type: msgType, content: JSON.stringify(contentObj) };

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const data = await resp.json();
  if (!resp.ok || data.code !== 0) {
    throw new Error(`发送飞书消息失败 (HTTP ${resp.status}, code=${data.code}): ${data.msg || ''}`);
  }
  return String(data?.data?.message_id || '');
}

// ---------------------------------------------------------------------------
// CLI Argument Parser & Main Orchestrator
// ---------------------------------------------------------------------------

export function parseReviewCliArgs(argv) {
  let targetDir = '';
  let statusOnly = false;
  let timeoutSec = 1800;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = String(argv[i] || '');
    if (BANNED_FLAG_RE.test(arg)) {
      throw new Error(`已禁止任何跳过或离线伪造飞书审稿的 CLI 参数：${arg}`);
    }
    if (arg === '--status') {
      statusOnly = true;
    } else if (arg === '--timeout-sec') {
      const next = Number(argv[i + 1]);
      if (!Number.isFinite(next) || next < 15) {
        throw new Error('--timeout-sec 必须为 >= 15 的秒数');
      }
      timeoutSec = Math.min(7200, Math.round(next));
      i += 1;
    } else if (arg.startsWith('--')) {
      throw new Error(`未知参数：${arg}（用法：node tools/feishu-review/review-script.mjs "<选题目录>" [--status] [--timeout-sec 1800]）`);
    } else if (!targetDir) {
      targetDir = arg;
    }
  }

  if (!targetDir) {
    throw new Error('用法：node tools/feishu-review/review-script.mjs "<选题目录>" [--status] [--timeout-sec 1800]');
  }
  return { targetDir, statusOnly, timeoutSec };
}

async function runInteractiveFeishuReview({ targetDir, timeoutSec }) {
  const { topicDir, episodeDir, topicId, topicTitle, brief } = resolveTopicDirAndId(targetDir);
  const scriptPath = path.join(episodeDir, 'script.json');
  if (!fs.existsSync(scriptPath)) {
    throw new Error(`找不到口播剧本文件：${scriptPath}`);
  }
  const scriptDoc = JSON.parse(fs.readFileSync(scriptPath, 'utf8'));
  const spokenTextHash = computeSpokenTextHash(scriptDoc);

  // 1) Idempotent check: if current exact hash is already validly approved, return immediately
  const existing = validateFeishuScriptApproval({ topicDir, scriptDoc });
  if (existing.ok) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          already_approved: true,
          exempt: Boolean(existing.exempt),
          topic_id: topicId,
          spoken_text_hash: spokenTextHash,
          receipt_path: existing.receiptPath || null,
        },
        null,
        2,
      ),
    );
    return 0;
  }

  // 2) Run zero-cost pre-flight checks BEFORE disturbing user on Feishu
  const preflight = runPreflightGates(episodeDir);
  if (!preflight.ok) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          code: 'PREFLIGHT_LINT_BLOCKED',
          stage: preflight.stage,
          message: '推送飞书前必须先清零 0 费用机审阻断项，严禁把带硬伤的初稿推给用户',
          errors: preflight.errors,
          warnings: preflight.warnings,
        },
        null,
        2,
      ),
    );
    return 2;
  }

  // 3) Load credentials & acquire token + ws/v2 URL
  const creds = loadFeishuCredentials();
  let token = await fetchTenantAccessToken(creds.appId, creds.appSecret);
  const receiveIdType = creds.chatId ? 'chat_id' : 'open_id';
  const receiveId = creds.chatId || creds.approverOpenId || creds.openId;

  const receiptRel = FEISHU_APPROVAL_CONTRACT.receiptRelativePath || '文案/review/feishu-script-approval.json';
  const receiptPath = path.join(topicDir, receiptRel);
  fs.mkdirSync(path.dirname(receiptPath), { recursive: true });

  // 4) Open Feishu ws/v2 WebSocket BEFORE sending card to eliminate fast-reply race condition
  let sentAtMs = 0;
  let lastSentMessageId = '';
  let finished = false;
  let activeWs = null;
  let pingTimer = null;
  let seqCounter = 1n;
  const seenMessageIds = new Set();
  const fragmentBuckets = new Map();

  let resolveDecision;
  let rejectDecision;
  const decisionPromise = new Promise((res, rej) => {
    resolveDecision = res;
    rejectDecision = rej;
  });

  const connectSocket = async () => {
    const { url: wsUrl, clientConfig } = await fetchWsEndpoint(creds.appId, creds.appSecret);
    const serviceId = Number(new URL(wsUrl).searchParams.get('service_id') || 0);
    const pingIntervalMs = Math.max(25_000, Math.min(60_000, Number(clientConfig.PingInterval || 45) * 1000));

    return new Promise((resolveOpen, rejectOpen) => {
      const ws = new WebSocket(wsUrl);
      ws.binaryType = 'arraybuffer';
      activeWs = ws;
      let opened = false;

      const sendAck = (inFrame, respObj = { code: 200 }) => {
        try {
          const ackPayload = Buffer.from(JSON.stringify(respObj), 'utf8');
          const ackHeaders = [...inFrame.headers.filter((h) => h.key !== 'biz_rt'), { key: 'biz_rt', value: '8' }];
          ws.send(
            encodePbbp2Frame({
              SeqID: inFrame.SeqID,
              LogID: inFrame.LogID,
              service: inFrame.service,
              method: inFrame.method,
              headers: ackHeaders,
              payload: ackPayload,
            }),
          );
        } catch {
          /* ignore socket close race */
        }
      };

      ws.addEventListener('open', () => {
        opened = true;
        try {
          ws.send(
            encodePbbp2Frame({
              SeqID: seqCounter++,
              LogID: 0n,
              service: serviceId,
              method: 0,
              headers: [{ key: 'type', value: 'ping' }],
            }),
          );
        } catch {
          /* ignore */
        }
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          if (finished || ws.readyState !== WebSocket.OPEN) return;
          try {
            ws.send(
              encodePbbp2Frame({
                SeqID: seqCounter++,
                LogID: 0n,
                service: serviceId,
                method: 0,
                headers: [{ key: 'type', value: 'ping' }],
              }),
            );
          } catch {
            /* ignore */
          }
        }, pingIntervalMs);
        resolveOpen(ws);
      });

      ws.addEventListener('message', async (ev) => {
        if (finished) return;
        let frame;
        try {
          frame = decodePbbp2Frame(ev.data);
        } catch {
          return;
        }
        if (frame.method === 0) return; // CONTROL pong

        const hmap = headerMap(frame.headers);
        const msgKey = hmap.message_id || `${frame.SeqID}`;
        const sum = Math.max(1, Number(hmap.sum || 1));
        const seq = Math.max(0, Number(hmap.seq || 0));

        let fullPayloadBuf = frame.payload;
        if (sum > 1) {
          let bucket = fragmentBuckets.get(msgKey);
          if (!bucket) {
            bucket = { parts: new Array(sum).fill(null), received: 0, createdAt: Date.now() };
            fragmentBuckets.set(msgKey, bucket);
          }
          if (!bucket.parts[seq]) {
            bucket.parts[seq] = frame.payload;
            bucket.received += 1;
          }
          if (bucket.received < sum) return;
          fullPayloadBuf = Buffer.concat(bucket.parts);
          fragmentBuckets.delete(msgKey);
        }

        let eventJson;
        try {
          eventJson = JSON.parse(fullPayloadBuf.toString('utf8'));
        } catch {
          sendAck(frame, { code: 200 });
          return;
        }

        const frameType = hmap.type || '';
        const eventType = eventJson?.header?.event_type || eventJson?.type || '';

        // Handle Interactive Card Button Callback (`card.action.trigger`)
        if (frameType === 'card' || eventType === 'card.action.trigger') {
          const operatorOpenId = String(
            eventJson?.event?.operator?.open_id || eventJson?.open_id || '',
          ).trim();
          const actionVal = eventJson?.event?.action?.value || eventJson?.action?.value || {};
          const eventId = String(
            eventJson?.header?.event_id || eventJson?.token || `card_${Date.now()}`,
          ).trim();

          if (creds.approverOpenId && operatorOpenId && operatorOpenId !== creds.approverOpenId) {
            sendAck(frame, { code: 200 });
            return;
          }
          if (
            actionVal?.topic_id &&
            (actionVal.topic_id !== topicId || actionVal.spoken_text_hash !== spokenTextHash)
          ) {
            sendAck(frame, { code: 200 });
            return;
          }

          if (actionVal?.decision === 'approve') {
            const toastPayload = {
              toast: { type: 'success', content: '已确认审阅通过，正在进入豆包配音阶段' },
            };
            sendAck(frame, {
              code: 200,
              data: Buffer.from(JSON.stringify(toastPayload), 'utf8').toString('base64'),
            });
            if (!sentAtMs || !lastSentMessageId) return;
            finished = true;
            resolveDecision({
              decision: 'APPROVED',
              replyId: eventId,
              replyType: 'card_action',
              replyText: '点击卡片「同意定稿」按钮',
              approverOpenId: operatorOpenId || creds.approverOpenId,
            });
            return;
          }

          if (actionVal?.decision === 'revise') {
            const toastPayload = {
              toast: { type: 'info', content: '请直接在本群发送具体修改意见' },
            };
            sendAck(frame, {
              code: 200,
              data: Buffer.from(JSON.stringify(toastPayload), 'utf8').toString('base64'),
            });
            try {
              token = await fetchTenantAccessToken(creds.appId, creds.appSecret);
              await sendFeishuMessage({
                token,
                receiveIdType,
                receiveId,
                msgType: 'text',
                contentObj: { text: `✏️ 请直接在本群输入对 ${topicId} 口播稿的具体修改意见，收到后立即改稿重推。` },
                replyToMessageId: lastSentMessageId,
              });
            } catch {
              /* non-fatal */
            }
            return;
          }

          sendAck(frame, { code: 200 });
          return;
        }

        // Always ACK IM event immediately so Feishu never retries
        sendAck(frame, { code: 200 });

        // Handle IM Chat Reply (`im.message.receive_v1`)
        if (eventType === 'im.message.receive_v1') {
          if (!sentAtMs || !lastSentMessageId) return;
          const sender = eventJson?.event?.sender || {};
          const msg = eventJson?.event?.message || {};
          const senderType = String(sender?.sender_type || '');
          const senderOpenId = String(sender?.sender_id?.open_id || '').trim();
          const msgId = String(msg?.message_id || '').trim();
          const chatId = String(msg?.chat_id || '').trim();
          const createTimeMs = Number(msg?.create_time || 0);

          if (senderType !== 'user' || !msgId || seenMessageIds.has(msgId)) return;
          seenMessageIds.add(msgId);

          if (creds.chatId && chatId && chatId !== creds.chatId) return;
          if (creds.approverOpenId && senderOpenId !== creds.approverOpenId) return;
          if (createTimeMs > 0 && createTimeMs < sentAtMs - 2000) return;

          const plainText = extractPlainTextFromFeishuMessage(
            String(msg?.message_type || ''),
            msg?.content,
          );
          const classified = classifyFeishuReplyText(plainText);
          if (classified.kind === 'IGNORE') return;

          finished = true;
          resolveDecision({
            decision: classified.kind,
            replyId: msgId,
            replyType: 'im_message',
            replyText: classified.cleanedText,
            approverOpenId: senderOpenId || creds.approverOpenId,
          });
        }
      });

      ws.addEventListener('error', (err) => {
        if (!opened) {
          rejectOpen(new Error(`飞书长连接握手失败：${err?.message || 'WebSocket error'}`));
        }
      });

      ws.addEventListener('close', () => {
        if (!opened) {
          rejectOpen(new Error('飞书长连接在握手阶段被关闭'));
          return;
        }
        if (!finished) {
          setTimeout(() => {
            if (!finished) {
              connectSocket().catch(() => {
                /* retry loop handled on next drop or overall timeout */
              });
            }
          }, 2000);
        }
      });
    });
  };

  await connectSocket();

  // 5) Build and push review card(s) to Feishu
  const cards = buildFeishuScriptReviewCards({
    topicId,
    topicTitle,
    brief,
    scriptDoc,
    spokenTextHash,
    approverOpenId: creds.approverOpenId,
    lintWarnings: preflight.warnings,
  });

  sentAtMs = Date.now();
  const sentIds = [];
  for (const card of cards) {
    const mid = await sendFeishuMessage({
      token,
      receiveIdType,
      receiveId,
      msgType: 'interactive',
      contentObj: card,
    });
    sentIds.push(mid);
  }
  lastSentMessageId = sentIds[sentIds.length - 1] || sentIds[0] || '';
  console.error(
    `[feishu-review] 已推送口播稿至飞书（${topicId}，共 ${cards.length} 张卡片，message_id=${lastSentMessageId}），正在等待审批人回复（超时 ${timeoutSec}s）…`,
  );

  // 6) Wait for approver reply or timeout
  const overallTimer = setTimeout(() => {
    if (!finished) {
      finished = true;
      rejectDecision(
        new Error(
          `等待飞书审稿回复超时（>${timeoutSec}s）。用户在飞书回复前严禁擅自进入配音或下一阶段，请继续重跑等待或提醒用户审阅。`,
        ),
      );
    }
  }, timeoutSec * 1000);

  let outcome;
  try {
    outcome = await decisionPromise;
  } finally {
    clearTimeout(overallTimer);
    if (pingTimer) clearInterval(pingTimer);
    if (activeWs && activeWs.readyState === WebSocket.OPEN) {
      try {
        activeWs.close();
      } catch {
        /* ignore */
      }
    }
  }

  // 7) Persist receipt & send brief acknowledgement in Feishu
  try {
    token = await fetchTenantAccessToken(creds.appId, creds.appSecret);
  } catch {
    /* keep existing token */
  }

  if (outcome.decision === 'APPROVED') {
    const approvedAt = new Date().toISOString();
    const receipt = buildFeishuApprovalReceipt({
      appSecret: creds.appSecret,
      topicId,
      topicTitle,
      spokenTextHash,
      sentMessageId: lastSentMessageId,
      replyId: outcome.replyId,
      replyType: outcome.replyType,
      replyText: outcome.replyText,
      approverOpenId: outcome.approverOpenId,
      chatId: creds.chatId,
      approvedAt,
    });
    writeFileAtomic(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`);

    try {
      await sendFeishuMessage({
        token,
        receiveIdType,
        receiveId,
        msgType: 'text',
        contentObj: {
          text: `✅ 已收到审阅通过（${topicId} · 指纹 ${spokenTextHash.slice(0, 8)}），正在进入审音与豆包配音阶段。`,
        },
        replyToMessageId: lastSentMessageId,
      });
    } catch {
      /* non-fatal ack */
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          verdict: 'APPROVED',
          topic_id: topicId,
          spoken_text_hash: spokenTextHash,
          sent_message_id: lastSentMessageId,
          reply_id: outcome.replyId,
          approver_open_id: outcome.approverOpenId,
          approved_at: approvedAt,
          receipt_path: receiptPath,
        },
        null,
        2,
      ),
    );
    return 0;
  }

  // CHANGES_REQUESTED
  const updatedAt = new Date().toISOString();
  const rejectReceipt = {
    schema_version: 1,
    topic_id: topicId,
    topic_title: topicTitle,
    verdict: 'CHANGES_REQUESTED',
    spoken_text_hash: spokenTextHash,
    sent_message_id: lastSentMessageId,
    reply_id: outcome.replyId,
    reply_type: outcome.replyType,
    feedback: outcome.replyText,
    approver_open_id: outcome.approverOpenId,
    chat_id: creds.chatId,
    updated_at: updatedAt,
  };
  writeFileAtomic(receiptPath, `${JSON.stringify(rejectReceipt, null, 2)}\n`);

  try {
    await sendFeishuMessage({
      token,
      receiveIdType,
      receiveId,
      msgType: 'text',
      contentObj: {
        text: `📝 已收到修改意见：「${outcome.replyText.slice(0, 120)}」，正在按要求修改口播稿，改完后重新推送审阅。`,
      },
      replyToMessageId: lastSentMessageId,
    });
  } catch {
    /* non-fatal ack */
  }

  console.log(
    JSON.stringify(
      {
        ok: false,
        verdict: 'CHANGES_REQUESTED',
        topic_id: topicId,
        spoken_text_hash: spokenTextHash,
        feedback: outcome.replyText,
        receipt_path: receiptPath,
      },
      null,
      2,
    ),
  );
  return 10;
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  let parsed;
  try {
    parsed = parseReviewCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`[feishu-review] ${err.message}`);
    process.exit(2);
  }

  if (parsed.statusOnly) {
    const res = validateFeishuScriptApproval({ topicDir: parsed.targetDir });
    console.log(JSON.stringify(res, null, 2));
    process.exit(res.ok ? 0 : 1);
  }

  runInteractiveFeishuReview(parsed)
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(`[feishu-review] ${err?.message || err}`);
      process.exit(1);
    });
}
