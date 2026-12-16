/**
 * tools/feishu-review/feishu-approval-guard.mjs
 *
 * Single Source of Truth (SSOT) validator, credential parser, reply classifier,
 * and HMAC-SHA256 receipt verifier for Stage 1.5 Feishu Human Script Approval.
 *
 * Enforces zero-backdoor human sign-off before Doubao TTS synthesis and final delivery:
 * - Binds approval cryptographically to `computeSpokenTextHash(scriptDoc)`
 * - Signs receipt with `FEISHU_APP_SECRET` from `/Users/mr-jian/event-media-v3/key.txt`
 * - Rejects stale hashes, forged JSON receipts, unauthorized approvers, and pending change requests
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeSpokenTextHash } from '../doubao-tts/pronunciation-files.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '../..');

const RULES_PATH = path.join(REPO_ROOT, 'tools', 'shared', 'script-lint-rules.json');
const ALL_RULES = JSON.parse(fs.readFileSync(RULES_PATH, 'utf8'));

export const FEISHU_APPROVAL_CONTRACT = Object.freeze(
  ALL_RULES.feishuScriptApproval || {
    requiredForSchemaV2: true,
    receiptRelativePath: '文案/review/feishu-script-approval.json',
    credentialsRelativePath: 'key.txt',
    approveKeywords: ['同意', '通过', '可以', '没问题', '准', '过', 'ok', 'approve', 'approved', 'pass', 'yes'],
    preGateTopicIds: [],
  },
);

export const PRE_GATE_TOPIC_IDS = new Set(FEISHU_APPROVAL_CONTRACT.preGateTopicIds || []);
export const DEFAULT_KEY_FILE_PATH = path.join(
  REPO_ROOT,
  FEISHU_APPROVAL_CONTRACT.credentialsRelativePath || 'key.txt',
);

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const APPROVE_KEYWORDS_ALT = (FEISHU_APPROVAL_CONTRACT.approveKeywords || ['同意', '通过', '可以', 'ok'])
  .map((w) => escapeRegex(String(w).trim()))
  .filter(Boolean)
  .sort((a, b) => b.length - a.length)
  .join('|');

const PURE_APPROVE_RE = new RegExp(
  `^(?:${APPROVE_KEYWORDS_ALT})[!！。.,，~～\\s]*(?:进入?(?:下一阶段|配音|合成)|继续(?:吧|推进)?)?[!！。.,，~～\\s]*$`,
  'i',
);

const NEGATIVE_GUARD_RE = /(?:不\s*(?:同意|通过|可以|行|准|好|ok)|别|退回|重(?:写|改)|修改|还得改|有问题)/i;

/**
 * Parse Feishu credentials from key.txt content (supports both KEY=VAL and Chinese colon labels).
 */
export function parseFeishuCredentialsFromText(rawText) {
  const text = String(rawText || '');
  const pickEnv = (key) => {
    const matches = [...text.matchAll(new RegExp(`^\\s*${escapeRegex(key)}\\s*=\\s*(.*?)\\s*$`, 'gm'))];
    for (let i = matches.length - 1; i >= 0; i -= 1) {
      const val = matches[i][1].replace(/^['"]|['"]$/g, '').trim();
      if (val) return val;
    }
    return '';
  };
  const pickLabel = (labelRe) => {
    const m = text.match(labelRe);
    return m ? m[1].trim() : '';
  };

  const appId = pickEnv('FEISHU_APP_ID') || pickLabel(/App\s*ID\s*[：:]\s*([A-Za-z0-9_]+)/i);
  const appSecret = pickEnv('FEISHU_APP_SECRET') || pickLabel(/App\s*Secret\s*[：:]\s*([A-Za-z0-9_]+)/i);
  const chatId = pickEnv('FEISHU_CHAT_ID');
  const approverOpenId = pickEnv('FEISHU_APPROVER_OPEN_ID') || pickEnv('FEISHU_OPEN_ID');
  const openId = pickEnv('FEISHU_OPEN_ID') || approverOpenId;

  return {
    appId,
    appSecret,
    chatId,
    openId,
    approverOpenId,
  };
}

export function resolveFeishuKeyFilePath(explicitKeyFilePath) {
  if (explicitKeyFilePath) return path.resolve(explicitKeyFilePath);
  if (process.env.EVENT_MEDIA_FEISHU_KEY_FILE) {
    return path.resolve(process.env.EVENT_MEDIA_FEISHU_KEY_FILE);
  }
  return DEFAULT_KEY_FILE_PATH;
}

export function loadFeishuCredentials({ keyFilePath } = {}) {
  const resolvedPath = resolveFeishuKeyFilePath(keyFilePath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`找不到飞书凭证文件：${resolvedPath}（请在 key.txt 配置 FEISHU_APP_ID / FEISHU_APP_SECRET / FEISHU_CHAT_ID）`);
  }
  const creds = parseFeishuCredentialsFromText(fs.readFileSync(resolvedPath, 'utf8'));
  if (!creds.appId || !creds.appSecret) {
    throw new Error(`飞书凭证文件缺少 FEISHU_APP_ID 或 FEISHU_APP_SECRET：${resolvedPath}`);
  }
  if (!creds.chatId && !creds.openId && !creds.approverOpenId) {
    throw new Error(`飞书凭证文件缺少接收目标（FEISHU_CHAT_ID 或 FEISHU_APPROVER_OPEN_ID）：${resolvedPath}`);
  }
  return { ...creds, keyFilePath: resolvedPath };
}

/**
 * Extract plain human text from Feishu IM message content (`text` or `post` rich text).
 */
export function extractPlainTextFromFeishuMessage(messageType, contentJsonStr) {
  if (!contentJsonStr) return '';
  let parsed;
  try {
    parsed = typeof contentJsonStr === 'string' ? JSON.parse(contentJsonStr) : contentJsonStr;
  } catch {
    return String(contentJsonStr || '').trim();
  }

  if (messageType === 'text') {
    return String(parsed?.text || '').trim();
  }

  if (messageType === 'post') {
    const root = parsed?.zh_cn || parsed?.en_us || parsed;
    const lines = [];
    if (root?.title) lines.push(String(root.title).trim());
    const blocks = Array.isArray(root?.content) ? root.content : [];
    for (const para of blocks) {
      if (!Array.isArray(para)) continue;
      let buf = '';
      for (const node of para) {
        if (!node || typeof node !== 'object') continue;
        if (node.tag === 'at') continue;
        if (typeof node.text === 'string') buf += node.text;
      }
      if (buf.trim()) lines.push(buf.trim());
    }
    return lines.join('\n').trim();
  }

  return '';
}

/**
 * Classify approver's reply text strictly:
 * - Pure affirmative keyword -> APPROVED
 * - Any negation ("不同意", "不可以") or multi-clause feedback -> CHANGES_REQUESTED
 */
export function classifyFeishuReplyText(rawText) {
  const stripped = String(rawText || '')
    .replace(/@_user_\d+/g, '')
    .replace(/\u200b/g, '')
    .trim();

  if (!stripped) {
    return { kind: 'IGNORE', cleanedText: '' };
  }
  if (NEGATIVE_GUARD_RE.test(stripped)) {
    return { kind: 'CHANGES_REQUESTED', cleanedText: stripped };
  }
  if (PURE_APPROVE_RE.test(stripped)) {
    return { kind: 'APPROVED', cleanedText: stripped };
  }
  return { kind: 'CHANGES_REQUESTED', cleanedText: stripped };
}

export function computeFeishuApprovalHmac({
  appSecret,
  topicId,
  spokenTextHash,
  sentMessageId,
  replyId,
  approverOpenId,
  approvedAt,
}) {
  if (!appSecret) throw new Error('计算飞书审稿签章 HMAC 缺少 appSecret');
  const payload = [
    'feishu-script-approval:v1',
    String(topicId || '').trim(),
    String(spokenTextHash || '').trim(),
    String(sentMessageId || '').trim(),
    String(replyId || '').trim(),
    String(approverOpenId || '').trim(),
    String(approvedAt || '').trim(),
  ].join('|');
  return createHmac('sha256', String(appSecret)).update(payload, 'utf8').digest('hex');
}

export function buildFeishuApprovalReceipt({
  appSecret,
  topicId,
  topicTitle = '',
  spokenTextHash,
  sentMessageId,
  replyId,
  replyType = 'im_message',
  replyText = '',
  approverOpenId,
  chatId = '',
  approvedAt = new Date().toISOString(),
}) {
  const hmacSignature = computeFeishuApprovalHmac({
    appSecret,
    topicId,
    spokenTextHash,
    sentMessageId,
    replyId,
    approverOpenId,
    approvedAt,
  });
  return {
    schema_version: 1,
    topic_id: topicId,
    topic_title: topicTitle,
    verdict: 'APPROVED',
    spoken_text_hash: spokenTextHash,
    sent_message_id: sentMessageId,
    reply_id: replyId,
    reply_type: replyType,
    reply_text: replyText,
    approver_open_id: approverOpenId,
    chat_id: chatId,
    approved_at: approvedAt,
    hmac_signature: hmacSignature,
  };
}

export function resolveTopicDirAndId(topicOrEpisodeDir, scriptDoc = null) {
  const abs = path.resolve(topicOrEpisodeDir);
  const isWenAn = path.basename(abs) === '文案';
  const topicDir = isWenAn ? path.dirname(abs) : abs;
  const episodeDir = isWenAn ? abs : path.join(abs, '文案');

  let meta = null;
  let brief = null;
  try {
    const metaPath = path.join(topicDir, '选题.json');
    if (fs.existsSync(metaPath)) meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  } catch {
    /* ignore */
  }
  try {
    const briefPath = path.join(episodeDir, 'topic-brief.json');
    if (fs.existsSync(briefPath)) brief = JSON.parse(fs.readFileSync(briefPath, 'utf8'));
  } catch {
    /* ignore */
  }

  const topicId = String(
    meta?.id || brief?.topicId || scriptDoc?.topic_id || path.basename(topicDir),
  ).trim();
  const topicTitle = String(
    meta?.title || brief?.workingTitle || brief?.title || scriptDoc?.title || '',
  ).trim();

  return { topicDir, episodeDir, topicId, topicTitle, brief };
}

/**
 * Offline cryptographic & hash validation of `文案/review/feishu-script-approval.json`.
 */
export function validateFeishuScriptApproval({
  topicDir: rawDir,
  scriptDoc = null,
  schemaVersion = null,
  keyFilePath = null,
} = {}) {
  const { topicDir, episodeDir, topicId } = resolveTopicDirAndId(rawDir, scriptDoc);
  const scriptPath = path.join(episodeDir, 'script.json');

  let doc = scriptDoc;
  if (!doc) {
    if (!fs.existsSync(scriptPath)) {
      return {
        ok: false,
        code: 'SCRIPT_MISSING',
        topicId,
        error: `找不到口播剧本文件：${scriptPath}`,
      };
    }
    try {
      doc = JSON.parse(fs.readFileSync(scriptPath, 'utf8'));
    } catch (err) {
      return {
        ok: false,
        code: 'SCRIPT_INVALID_JSON',
        topicId,
        error: `文案/script.json 解析失败：${err.message}`,
      };
    }
  }

  const resolvedSchemaVer = Number(schemaVersion ?? doc?.schema_version ?? 1);
  if (resolvedSchemaVer < 2) {
    return {
      ok: true,
      exempt: true,
      reason: 'legacy_schema_v1',
      topicId,
    };
  }
  if (PRE_GATE_TOPIC_IDS.has(topicId)) {
    return {
      ok: true,
      exempt: true,
      reason: 'pre_gate_topic',
      topicId,
    };
  }

  const receiptRel = FEISHU_APPROVAL_CONTRACT.receiptRelativePath || '文案/review/feishu-script-approval.json';
  const receiptPath = path.join(topicDir, receiptRel);
  const reviewCmd = `node tools/feishu-review/review-script.mjs "项目输出/${topicId}"`;

  if (!fs.existsSync(receiptPath)) {
    return {
      ok: false,
      code: 'FEISHU_APPROVAL_MISSING',
      topicId,
      receiptPath,
      error: `[FEISHU_APPROVAL_MISSING] 口播稿尚未经飞书审阅通过（缺少 ${receiptRel}）。必须先运行 ${reviewCmd} 推送飞书，待用户回复同意后方可进入配音与下一阶段。`,
    };
  }

  let receipt;
  try {
    receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
  } catch (err) {
    return {
      ok: false,
      code: 'FEISHU_APPROVAL_CORRUPT',
      topicId,
      receiptPath,
      error: `[FEISHU_APPROVAL_CORRUPT] ${receiptRel} JSON 损坏（${err.message}），请重跑 ${reviewCmd}。`,
    };
  }

  const verdict = String(receipt?.verdict || '').trim().toUpperCase();
  if (verdict === 'CHANGES_REQUESTED') {
    const fb = String(receipt?.feedback || '请按飞书回复修改口播稿').trim();
    return {
      ok: false,
      code: 'FEISHU_CHANGES_REQUESTED',
      topicId,
      receiptPath,
      feedback: fb,
      error: `[FEISHU_CHANGES_REQUESTED] 用户在飞书退回修改口播稿，意见：「${fb}」。请修改 文案/script.json 后重跑 ${reviewCmd} 直至审阅通过。`,
    };
  }
  if (verdict !== 'APPROVED') {
    return {
      ok: false,
      code: 'FEISHU_APPROVAL_NOT_APPROVED',
      topicId,
      receiptPath,
      error: `[FEISHU_APPROVAL_NOT_APPROVED] 飞书审稿状态为 ${verdict || '未知'}（非 APPROVED），请运行 ${reviewCmd} 完成审阅。`,
    };
  }

  const currentHash = computeSpokenTextHash(doc);
  const recordedHash = String(receipt?.spoken_text_hash || '').trim();
  if (!recordedHash || recordedHash !== currentHash) {
    return {
      ok: false,
      code: 'FEISHU_APPROVAL_STALE_HASH',
      topicId,
      receiptPath,
      currentHash,
      recordedHash,
      error: `[FEISHU_APPROVAL_STALE_HASH] 文案/script.json 在飞书审阅后发生了改动（当前指纹 ${currentHash.slice(0, 12)} ≠ 审阅指纹 ${(recordedHash || 'missing').slice(0, 12)}），旧同意签章已失效，请重跑 ${reviewCmd} 重新提交飞书审阅。`,
    };
  }

  const recTopicId = String(receipt?.topic_id || '').trim();
  const sentMsgId = String(receipt?.sent_message_id || '').trim();
  const replyId = String(receipt?.reply_id || '').trim();
  const approverOpenId = String(receipt?.approver_open_id || '').trim();
  const approvedAt = String(receipt?.approved_at || '').trim();
  const hmacSig = String(receipt?.hmac_signature || '').trim();

  if (
    recTopicId !== topicId ||
    !/^om_[A-Za-z0-9]+/.test(sentMsgId) ||
    !replyId ||
    !/^ou_[A-Za-z0-9]+/.test(approverOpenId) ||
    !Number.isFinite(Date.parse(approvedAt)) ||
    !/^[a-f0-9]{64}$/.test(hmacSig)
  ) {
    return {
      ok: false,
      code: 'FEISHU_APPROVAL_INCOMPLETE',
      topicId,
      receiptPath,
      error: `[FEISHU_APPROVAL_INCOMPLETE] ${receiptRel} 字段不完整或消息 ID / 审批人 ID 非法，严禁手工伪造签章，请通过 ${reviewCmd} 真实获取飞书审批。`,
    };
  }

  const resolvedKeyPath = resolveFeishuKeyFilePath(keyFilePath);
  if (fs.existsSync(resolvedKeyPath)) {
    let creds;
    try {
      creds = loadFeishuCredentials({ keyFilePath: resolvedKeyPath });
    } catch (err) {
      return {
        ok: false,
        code: 'FEISHU_CREDENTIALS_INVALID',
        topicId,
        receiptPath,
        error: `[FEISHU_CREDENTIALS_INVALID] ${err.message}`,
      };
    }

    if (creds.approverOpenId && approverOpenId !== creds.approverOpenId) {
      return {
        ok: false,
        code: 'FEISHU_APPROVAL_WRONG_APPROVER',
        topicId,
        receiptPath,
        error: `[FEISHU_APPROVAL_WRONG_APPROVER] 审稿回复人 (${approverOpenId}) 与 key.txt 锁定的审批人 (${creds.approverOpenId}) 不一致。`,
      };
    }

    const expectedHmac = computeFeishuApprovalHmac({
      appSecret: creds.appSecret,
      topicId,
      spokenTextHash: recordedHash,
      sentMessageId: sentMsgId,
      replyId,
      approverOpenId,
      approvedAt,
    });
    const actualBuf = Buffer.from(hmacSig, 'hex');
    const expectedBuf = Buffer.from(expectedHmac, 'hex');
    if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
      return {
        ok: false,
        code: 'FEISHU_APPROVAL_BAD_SIGNATURE',
        topicId,
        receiptPath,
        error: `[FEISHU_APPROVAL_BAD_SIGNATURE] ${receiptRel} 的 HMAC 签名校验失败，严禁手工伪造飞书审稿签章，请运行 ${reviewCmd}。`,
      };
    }
  }

  return {
    ok: true,
    exempt: false,
    topicId,
    spokenTextHash: currentHash,
    sentMessageId: sentMsgId,
    replyId,
    approverOpenId,
    approvedAt,
    receiptPath,
  };
}
