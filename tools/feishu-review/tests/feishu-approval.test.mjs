import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { computeSpokenTextHash } from '../../doubao-tts/pronunciation-files.mjs';
import { inspectEpisodeStatus } from '../../qa/episode-status.mjs';
import { runPreDeliverQa } from '../../qa/pre-deliver-qa.mjs';
import {
  buildFeishuApprovalReceipt,
  classifyFeishuReplyText,
  extractPlainTextFromFeishuMessage,
  parseFeishuCredentialsFromText,
  validateFeishuScriptApproval,
} from '../feishu-approval-guard.mjs';
import {
  buildFeishuScriptReviewCards,
  decodePbbp2Frame,
  encodePbbp2Frame,
  parseReviewCliArgs,
} from '../review-script.mjs';

test('parseFeishuCredentialsFromText parses env and label formats cleanly', () => {
  const sample = [
    '飞书',
    'App ID：cli_test_label_id',
    'App Secret：secret_from_label',
    'FEISHU_APP_ID=cli_test_env_id',
    'FEISHU_APP_SECRET=secret_from_env',
    'FEISHU_CHAT_ID=oc_chat_12345',
    'FEISHU_APPROVER_OPEN_ID=ou_approver_999',
  ].join('\n');

  const creds = parseFeishuCredentialsFromText(sample);
  assert.equal(creds.appId, 'cli_test_env_id');
  assert.equal(creds.appSecret, 'secret_from_env');
  assert.equal(creds.chatId, 'oc_chat_12345');
  assert.equal(creds.approverOpenId, 'ou_approver_999');
});

test('classifyFeishuReplyText strictly separates approval from negation and revision feedback', () => {
  for (const okText of ['同意', '通过！', '可以', 'OK', '同意，进配音', '@_user_1  没问题！']) {
    const res = classifyFeishuReplyText(okText);
    assert.equal(res.kind, 'APPROVED', `expected APPROVED for: ${okText}`);
  }

  for (const revText of [
    '不同意',
    '不可以',
    '不通过，重写开头',
    '前面可以，但 S09 术语太多，改成大白话',
    '把平均句长压到 38 字以内再发我',
  ]) {
    const res = classifyFeishuReplyText(revText);
    assert.equal(res.kind, 'CHANGES_REQUESTED', `expected CHANGES_REQUESTED for: ${revText}`);
  }

  assert.equal(classifyFeishuReplyText('@_user_1   ').kind, 'IGNORE');
});

test('extractPlainTextFromFeishuMessage extracts both text and multi-paragraph post payloads', () => {
  assert.equal(
    extractPlainTextFromFeishuMessage('text', JSON.stringify({ text: '同意' })),
    '同意',
  );

  const postPayload = {
    title: '修改意见',
    content: [
      [{ tag: 'at', user_id: 'ou_bot' }, { tag: 'text', text: 'S01 开场换成真实案例；' }],
      [{ tag: 'text', text: 'S10 少念长串小数。' }],
    ],
  };
  assert.equal(
    extractPlainTextFromFeishuMessage('post', JSON.stringify(postPayload)),
    '修改意见\nS01 开场换成真实案例；\nS10 少念长串小数。',
  );
});

test('pbbp2 protobuf codec round-trips control and data frames byte-accurately', () => {
  const payload = Buffer.from(JSON.stringify({ schema: '2.0', event: { ok: true } }), 'utf8');
  const encoded = encodePbbp2Frame({
    SeqID: 9876543210n,
    LogID: 12345n,
    service: 33554678,
    method: 1,
    headers: [
      { key: 'type', value: 'event' },
      { key: 'message_id', value: 'msg_001' },
      { key: 'sum', value: '1' },
      { key: 'seq', value: '0' },
    ],
    payload,
  });
  const decoded = decodePbbp2Frame(encoded);
  assert.equal(decoded.SeqID, 9876543210n);
  assert.equal(decoded.LogID, 12345n);
  assert.equal(decoded.service, 33554678);
  assert.equal(decoded.method, 1);
  assert.equal(decoded.headers.length, 4);
  assert.deepEqual(JSON.parse(decoded.payload.toString('utf8')), { schema: '2.0', event: { ok: true } });
});

test('buildFeishuScriptReviewCards formats metrics and chunks oversized scripts', () => {
  const shortScript = {
    schema_version: 2,
    segments: [
      { id: 'S01', display_text: '第一段测试文本。', tts_text: '第一段测试文本。[beat=1200ms]', fact_ids: ['F01'] },
      { id: 'S02', display_text: '第二段测试文本。', tts_text: '第二段测试文本。', fact_ids: ['F02'] },
    ],
  };
  const cards = buildFeishuScriptReviewCards({
    topicId: '025EV-2026-12-14-01',
    topicTitle: '飞书审稿卡片测试',
    scriptDoc: shortScript,
    spokenTextHash: 'abcdef1234567890',
    approverOpenId: 'ou_approver_999',
  });
  assert.equal(cards.length, 1);
  assert.match(cards[0].header.title.content, /025EV-2026-12-14-01/);

  // Long script (>14000 chars) chunks into multiple sequential cards with actions only on final card
  const hugeScript = {
    schema_version: 2,
    segments: Array.from({ length: 120 }, (_, idx) => ({
      id: `S${String(idx + 1).padStart(2, '0')}`,
      display_text: '这是一段用于测试超长纪录片多卡片自动分片推送的口播正文句子。'.repeat(5),
      tts_text: '这是一段用于测试超长纪录片多卡片自动分片推送的口播正文句子。'.repeat(5),
      fact_ids: ['F01'],
    })),
  };
  const multiCards = buildFeishuScriptReviewCards({
    topicId: '026EV-2026-12-14-02',
    topicTitle: '超长分片测试',
    scriptDoc: hugeScript,
    spokenTextHash: '1234567890abcdef',
  });
  assert.ok(multiCards.length >= 2);
  assert.equal(multiCards[0].elements.some((el) => el.tag === 'action'), false);
  assert.equal(multiCards[multiCards.length - 1].elements.some((el) => el.tag === 'action'), true);
});

test('parseReviewCliArgs rejects all bypass/skip/offline flags', () => {
  for (const bad of ['--skip-feishu', '--allow-unapproved', '--force', '--offline', '--mock']) {
    assert.throws(() => parseReviewCliArgs(['项目输出/025EV', bad]), /禁止任何跳过或离线伪造/);
  }
  const ok = parseReviewCliArgs(['项目输出/025EV', '--status', '--timeout-sec', '600']);
  assert.equal(ok.targetDir, '项目输出/025EV');
  assert.equal(ok.statusOnly, true);
  assert.equal(ok.timeoutSec, 600);
});

test('validateFeishuScriptApproval, runPreDeliverQa, and inspectEpisodeStatus enforce HMAC + spoken_text_hash lock', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'emv3-feishu-gate-'));
  const prevEnvKey = process.env.EVENT_MEDIA_FEISHU_KEY_FILE;
  try {
    const fakeKeyPath = path.join(tmpRoot, 'fake-key.txt');
    fs.writeFileSync(
      fakeKeyPath,
      [
        'FEISHU_APP_ID=cli_unit_test_app',
        'FEISHU_APP_SECRET=unit_test_super_secret_key_999',
        'FEISHU_CHAT_ID=oc_unit_test_chat',
        'FEISHU_APPROVER_OPEN_ID=ou_unit_test_approver_001',
      ].join('\n'),
      'utf8',
    );
    process.env.EVENT_MEDIA_FEISHU_KEY_FILE = fakeKeyPath;

    const topicId = '025EV-2026-12-15-01';
    const topicDir = path.join(tmpRoot, topicId);
    fs.mkdirSync(path.join(topicDir, '文案', 'review'), { recursive: true });
    fs.mkdirSync(path.join(topicDir, '素材', 'evidence'), { recursive: true });
    fs.writeFileSync(path.join(topicDir, '选题.json'), JSON.stringify({ id: topicId, title: '飞书门禁测试', durationTier: 'T2' }));
    fs.writeFileSync(path.join(topicDir, '文案', 'research-dossier.json'), JSON.stringify({ facts: [{ id: 'F01' }] }));
    fs.writeFileSync(path.join(topicDir, '素材', 'evidence', 'manifest.json'), JSON.stringify({ items: [] }));

    const scriptDoc = {
      schema_version: 2,
      segments: [
        {
          id: 'S01',
          display_text: '拆开最新供应链报价单，单台存储成本直接涨了一百八十块。',
          tts_text: '拆开最新供应链报价单，单台存储成本直接涨了一百八十块。',
          fact_ids: ['F01'],
        },
      ],
    };
    const scriptPath = path.join(topicDir, '文案', 'script.json');
    fs.writeFileSync(scriptPath, JSON.stringify(scriptDoc, null, 2));

    // 1) Missing receipt -> blocked in guard, pre-deliver-qa, and episode-status
    const missingRes = validateFeishuScriptApproval({ topicDir, keyFilePath: fakeKeyPath });
    assert.equal(missingRes.ok, false);
    assert.equal(missingRes.code, 'FEISHU_APPROVAL_MISSING');

    const statusBefore = inspectEpisodeStatus(topicDir);
    assert.equal(statusBefore.stages[1].details.feishuApproved, false);
    assert.match(statusBefore.nextAction, /review-script\.mjs/);

    const qaMissing = runPreDeliverQa(topicDir, { skipClipSheet: true });
    assert.ok(qaMissing.blockers.some((b) => b.includes('FEISHU_APPROVAL_MISSING')));

    // 2) CHANGES_REQUESTED -> blocked and quotes exact user feedback
    const receiptPath = path.join(topicDir, '文案', 'review', 'feishu-script-approval.json');
    fs.writeFileSync(
      receiptPath,
      JSON.stringify({
        schema_version: 1,
        topic_id: topicId,
        verdict: 'CHANGES_REQUESTED',
        feedback: '开场换成真实门店名称，中段删掉数学黑话',
      }),
    );
    const changesRes = validateFeishuScriptApproval({ topicDir, keyFilePath: fakeKeyPath });
    assert.equal(changesRes.ok, false);
    assert.equal(changesRes.code, 'FEISHU_CHANGES_REQUESTED');
    assert.match(changesRes.error, /删掉数学黑话/);

    // 3) Forged HMAC signature -> blocked
    const spokenHash = computeSpokenTextHash(scriptDoc);
    const validReceipt = buildFeishuApprovalReceipt({
      appSecret: 'unit_test_super_secret_key_999',
      topicId,
      topicTitle: '飞书门禁测试',
      spokenTextHash: spokenHash,
      sentMessageId: 'om_real_msg_123456',
      replyId: 'om_reply_654321',
      approverOpenId: 'ou_unit_test_approver_001',
      chatId: 'oc_unit_test_chat',
      approvedAt: '2026-12-14T12:50:00.000Z',
    });
    fs.writeFileSync(
      receiptPath,
      JSON.stringify({ ...validReceipt, hmac_signature: '0'.repeat(64) }, null, 2),
    );
    const badSig = validateFeishuScriptApproval({ topicDir, keyFilePath: fakeKeyPath });
    assert.equal(badSig.ok, false);
    assert.equal(badSig.code, 'FEISHU_APPROVAL_BAD_SIGNATURE');

    // 4) Wrong approver open_id -> blocked
    const wrongUserReceipt = buildFeishuApprovalReceipt({
      appSecret: 'unit_test_super_secret_key_999',
      topicId,
      spokenTextHash: spokenHash,
      sentMessageId: 'om_real_msg_123456',
      replyId: 'om_reply_654321',
      approverOpenId: 'ou_someone_else_999',
      approvedAt: '2026-12-14T12:50:00.000Z',
    });
    fs.writeFileSync(receiptPath, JSON.stringify(wrongUserReceipt, null, 2));
    const badUser = validateFeishuScriptApproval({ topicDir, keyFilePath: fakeKeyPath });
    assert.equal(badUser.ok, false);
    assert.equal(badUser.code, 'FEISHU_APPROVAL_WRONG_APPROVER');

    // 5) Valid HMAC receipt -> passes!
    fs.writeFileSync(receiptPath, JSON.stringify(validReceipt, null, 2));
    const okRes = validateFeishuScriptApproval({ topicDir, keyFilePath: fakeKeyPath });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.exempt, false);

    const qaApproved = runPreDeliverQa(topicDir, { skipClipSheet: true });
    assert.equal(qaApproved.checks.feishuScriptApproval.ok, true);

    // 6) Post-approval script edit (even 1 character) -> invalidates stamp immediately!
    scriptDoc.segments[0].tts_text += '真贵。';
    fs.writeFileSync(scriptPath, JSON.stringify(scriptDoc, null, 2));
    const staleRes = validateFeishuScriptApproval({ topicDir, keyFilePath: fakeKeyPath });
    assert.equal(staleRes.ok, false);
    assert.equal(staleRes.code, 'FEISHU_APPROVAL_STALE_HASH');

    // 7) Pre-gate historical topic (020EV-2026-12-13-02) is cleanly exempt
    const histDir = path.join(tmpRoot, '020EV-2026-12-13-02');
    fs.mkdirSync(path.join(histDir, '文案'), { recursive: true });
    fs.writeFileSync(path.join(histDir, '文案', 'script.json'), JSON.stringify(scriptDoc));
    const histRes = validateFeishuScriptApproval({ topicDir: histDir, keyFilePath: fakeKeyPath });
    assert.equal(histRes.ok, true);
    assert.equal(histRes.exempt, true);
  } finally {
    if (prevEnvKey === undefined) delete process.env.EVENT_MEDIA_FEISHU_KEY_FILE;
    else process.env.EVENT_MEDIA_FEISHU_KEY_FILE = prevEnvKey;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
