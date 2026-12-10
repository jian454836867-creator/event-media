import { join, resolve } from 'node:path';
import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

function safeRealPath(p) {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
}
import { getTopic, readJson, writeJson } from '../../workbench/scripts/topics.mjs';
import {
  discoverByKeyword,
  discoverTopics,
  dismissCandidate,
  generateAdjacentCandidates,
  getRadarDashboardState,
  getRecentNarrativeTypes,
  recheckTopic,
  recordTopicFeedback,
} from './radar.mjs';
import { createManualTopic, promoteCandidate } from './promote.mjs';
import { getPublicApiStatus, saveLocalApiConfig } from './llm-curate.mjs';
import {
  createAgentConversation,
  getAgentConversationState,
  renameAgentConversation,
} from './agy-bridge.mjs';
import {
  buildDiscoverAgentPrompt,
  buildKeywordAgentPrompt,
  buildManualTopicAgentPrompt,
  buildPromoteResumePrompt,
} from './agent-prompts.mjs';

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

export async function dispatch({ route, root, body = {}, query = {} }) {
  if (route === '/state') {
    return getRadarDashboardState({ wbRoot: root });
  }
  if (route === '/api-config-get') {
    return getPublicApiStatus();
  }
  if (route === '/agent-status') {
    const conversationId = String(query.conversationId || '');
    const agent = await getAgentConversationState(conversationId);
    return { agent, state: getRadarDashboardState({ wbRoot: root }) };
  }
  if (route === '/agent-discover') {
    const trackId = typeof body.trackId === 'string' ? body.trackId : '';
    const dashboard = getRadarDashboardState({ wbRoot: root });
    const recentNarratives = getRecentNarrativeTypes(root, 2);
    const trackQuotas = Array.isArray(dashboard.tracks) ? dashboard.tracks : [];
    const prompt = buildDiscoverAgentPrompt({ trackId, recentNarratives, trackQuotas });
    const conv = await createAgentConversation({
      title: trackId ? `找选题 · ${trackId}` : '找选题 · 全赛道 6 类优选',
      prompt,
      tags: ['topic-radar', 'discover'],
      model: 'pro',
    });
    return { ...conv, state: dashboard };
  }
  if (route === '/agent-keyword') {
    const keyword = typeof body.keyword === 'string' ? body.keyword.trim() : '';
    if (!keyword) throw new Error('请输入热点关键词');
    const trackId = typeof body.trackId === 'string' ? body.trackId : 'wealth-biz';
    const recentNarratives = getRecentNarrativeTypes(root, 2);
    const prompt = buildKeywordAgentPrompt({ keyword, trackId, recentNarratives });
    const conv = await createAgentConversation({
      title: `选题深挖 · ${keyword}`,
      prompt,
      tags: ['topic-radar', 'keyword'],
      model: 'pro',
    });
    return { ...conv, keyword, state: getRadarDashboardState({ wbRoot: root }) };
  }
  if (route === '/discover') {
    const trackId = typeof body.trackId === 'string' ? body.trackId : '';
    const totalSlots = typeof body.totalSlots === 'number' ? body.totalSlots : 14;
    const result = await discoverTopics({ trackId, totalSlots, wbRoot: root });
    return { ...result, state: getRadarDashboardState({ wbRoot: root }) };
  }
  if (route === '/discover-keyword') {
    const keyword = typeof body.keyword === 'string' ? body.keyword : '';
    const trackId = typeof body.trackId === 'string' ? body.trackId : 'wealth-biz';
    const result = await discoverByKeyword({ keyword, trackId, wbRoot: root });
    return { ...result, state: getRadarDashboardState({ wbRoot: root }) };
  }
  if (route === '/promote') {
    const candidateId = typeof body.candidateId === 'string' ? body.candidateId : '';
    const preferredPlatform = typeof body.preferredPlatform === 'string' ? body.preferredPlatform : 'shipinhao';
    const durationTier = typeof body.durationTier === 'string' ? body.durationTier : 'T2';
    const conversationId = typeof body.conversationId === 'string' ? body.conversationId : '';
    const customTitle = typeof body.customTitle === 'string' ? body.customTitle : '';
    const overrideTitles = body.overrideTitles && typeof body.overrideTitles === 'object' ? body.overrideTitles : null;

    const result = promoteCandidate({
      candidateId,
      preferredPlatform,
      durationTier,
      conversationId,
      customTitle,
      overrideTitles,
      wbRoot: root,
    });

    // 每个立项选题都单独新开一个专属桌面端会话，从写稿一路做到交付成片库
    // 对软链 项目输出/ 做 realpathSync 还原，确保新会话拿到的路径落在 Antigravity 工作区内，不触发沙盒外路径受限
    const productionPrompt = buildPromoteResumePrompt({
      topicId: result.topic.id,
      title: result.topic.title,
      topicDir: safeRealPath(result.topic.dir),
      durationTier,
      briefPath: safeRealPath(result.files.briefPath),
    });

    let agentResumed = { ok: false, conversationId: '', via: 'dedicated-topic-session', reason: undefined };
    try {
      const created = await createAgentConversation({
        title: `${result.topic.id} · ${result.topic.title}`,
        prompt: productionPrompt,
        tags: ['topic-radar', result.topic.id, durationTier],
        model: 'pro',
      });
      const effectiveConvId = created.conversationId || conversationId;
      if (effectiveConvId) {
        if (created.conversationId) {
          await renameAgentConversation(created.conversationId, {
            title: `${result.topic.id} · ${result.topic.title}`,
            tags: ['topic-radar', result.topic.id, durationTier],
            pinned: true,
          });
        }
        const metaPath = join(result.topic.dir, '选题.json');
        const meta = readJson(metaPath) || {};
        const startedAt = new Date().toISOString();
        writeJson(metaPath, { ...meta, conversationId: effectiveConvId, status: 'in_production', startedAt });
        const brief = readJson(result.files.briefPath);
        if (brief) {
          writeJson(result.files.briefPath, { ...brief, conversationId: effectiveConvId, status: 'in_production', startedAt });
        }
      } else {
        const metaPath = join(result.topic.dir, '选题.json');
        const meta = readJson(metaPath) || {};
        writeJson(metaPath, { ...meta, status: 'in_production', startedAt: new Date().toISOString() });
      }
      agentResumed = {
        ok: created.ok,
        conversationId: effectiveConvId,
        via: 'dedicated-topic-session',
        reason: undefined,
      };
    } catch (e) {
      agentResumed = {
        ok: false,
        conversationId: '',
        via: 'dedicated-topic-session',
        reason: e instanceof Error ? e.message : '创建选题专属会话失败',
      };
    }

    return { ...result, agentResumed, state: getRadarDashboardState({ wbRoot: root }) };
  }
  if (route === '/manual-create') {
    const title = typeof body.title === 'string' ? body.title : '';
    const durationTier = typeof body.durationTier === 'string' ? body.durationTier : 'T2';
    const result = createManualTopic({ title, durationTier, wbRoot: root });
    let conversationId = '';
    try {
      const prompt = buildManualTopicAgentPrompt({
        topicId: result.topic.id,
        title: result.topic.title,
        topicDir: safeRealPath(result.topic.dir),
        durationTier,
      });
      const conv = await createAgentConversation({
        title: `${result.topic.id} · ${result.topic.title}`,
        prompt,
        tags: ['topic-radar', result.topic.id, durationTier],
        model: 'pro',
      });
      conversationId = conv.conversationId || '';
      if (conversationId) {
        const metaPath = join(result.topic.dir, '选题.json');
        const meta = readJson(metaPath) || {};
        writeJson(metaPath, { ...meta, conversationId, status: 'in_production', startedAt: new Date().toISOString() });
      }
    } catch {
      // 桥接未连时仍保留建目录成功
    }
    return { ...result, conversationId, state: getRadarDashboardState({ wbRoot: root }) };
  }
  if (route === '/dismiss') {
    const candidateId = typeof body.candidateId === 'string' ? body.candidateId : '';
    const result = dismissCandidate({ candidateId });
    return { ...result, state: getRadarDashboardState({ wbRoot: root }) };
  }
  if (route === '/feedback') {
    const topicId = typeof body.topicId === 'string' ? body.topicId : '';
    const outcome = typeof body.outcome === 'string' ? body.outcome : '';
    const result = recordTopicFeedback({ topicId, outcome, wbRoot: root });
    return { ...result, state: getRadarDashboardState({ wbRoot: root }) };
  }
  if (route === '/adjacent') {
    const topicId = typeof body.topicId === 'string' ? body.topicId : '';
    const count = typeof body.count === 'number' ? body.count : 4;
    const result = generateAdjacentCandidates({ topicId, count, wbRoot: root });
    return { ...result, state: getRadarDashboardState({ wbRoot: root }) };
  }
  if (route === '/start-topic') {
    const topicId = typeof body.topicId === 'string' ? body.topicId : '';
    const topic = getTopic(root, topicId);
    if (!topic) throw new Error(`选题不存在：${topicId}`);
    const metaPath = join(topic.dir, '选题.json');
    const meta = readJson(metaPath) || {};
    const briefPath = join(topic.dir, '文案', 'topic-brief.json');
    const durationTier = meta.durationTier || 'T2';
    const realTopicDir = safeRealPath(topic.dir);
    const realBriefPath = safeRealPath(briefPath);
    const prompt = existsSync(briefPath)
      ? buildPromoteResumePrompt({
          topicId: topic.id,
          title: topic.title,
          topicDir: realTopicDir,
          durationTier,
          briefPath: realBriefPath,
        })
      : buildManualTopicAgentPrompt({
          topicId: topic.id,
          title: topic.title,
          topicDir: realTopicDir,
          durationTier,
        });

    const created = await createAgentConversation({
      title: `${topic.id} · ${topic.title}`,
      prompt,
      tags: ['topic-radar', topic.id, durationTier],
      model: 'pro',
    });
    const startedAt = new Date().toISOString();
    if (created.conversationId) {
      await renameAgentConversation(created.conversationId, {
        title: `${topic.id} · ${topic.title}`,
        tags: ['topic-radar', topic.id, durationTier],
        pinned: true,
      });
      writeJson(metaPath, { ...meta, conversationId: created.conversationId, status: 'in_production', startedAt });
      const brief = readJson(briefPath);
      if (brief) writeJson(briefPath, { ...brief, conversationId: created.conversationId, status: 'in_production', startedAt });
    } else {
      writeJson(metaPath, { ...meta, status: 'in_production', startedAt });
    }
    return {
      ok: created.ok,
      topicId: topic.id,
      conversationId: created.conversationId,
      state: getRadarDashboardState({ wbRoot: root }),
    };
  }
  if (route === '/recheck') {
    const topicId = typeof body.topicId === 'string' ? body.topicId : '';
    return await recheckTopic({ topicId, wbRoot: root });
  }
  if (route === '/api-config') {
    const provider = typeof body.provider === 'string' ? body.provider : 'deepseek';
    const apiKey = typeof body.apiKey === 'string' ? body.apiKey : '';
    const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl : '';
    const model = typeof body.model === 'string' ? body.model : '';
    const apiStatus = saveLocalApiConfig({ provider, apiKey, baseUrl, model });
    return { ok: true, apiStatus };
  }

  throw new Error(`未知接口：${route}`);
}

const isMain = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const input = await readStdin();
  dispatch(input)
    .then((data) => {
      process.stdout.write(JSON.stringify({ ok: true, data }));
    })
    .catch((err) => {
      process.stdout.write(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
      process.exitCode = 1;
    });
}
