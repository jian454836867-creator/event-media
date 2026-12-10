/**
 * event-media-v3 8 平台发布交付包生成、硬校验与落盘工具
 * 融合 8 平台独立封面制作器标准接口（交付包/package.json）+ 标题/字段硬校验 + 公众号文章.md + YouTube SRT/章节联动。
 *
 * 8 大平台（已将快手替换为公众号）：
 *   douyin(抖音) / xiaohongshu(小红书) / shipinhao(视频号) / bilibili(B站) /
 *   gongzhonghao(公众号) / toutiao(今日头条) / zhihu(知乎) / youtube(YouTube)
 *
 * 用法：
 *   node workbench/scripts/cover-package.mjs --topic 002EV-2026-12-07-01 --input /path/to/input.json
 *   node workbench/scripts/cover-package.mjs --validate 项目输出/002EV-2026-12-07-01/交付包/package.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const PLATFORMS = [
  { id: 'douyin', dir: '抖音', name: '抖音', defaultRatios: ['3:4', '9:16'], titleMax: 30, needChapters: false, needArticle: false, needFirstComment: true },
  { id: 'xiaohongshu', dir: '小红书', name: '小红书', defaultRatios: ['3:4'], titleMax: 20, needChapters: false, needArticle: false, needFirstComment: true },
  { id: 'shipinhao', dir: '视频号', name: '视频号', defaultRatios: ['3:4', '9:16'], titleMax: 30, needChapters: false, needArticle: false, needFirstComment: true },
  { id: 'bilibili', dir: 'B站', name: 'B站', defaultRatios: ['16:9'], titleMax: 40, needChapters: true, needArticle: false, needFirstComment: true },
  { id: 'gongzhonghao', dir: '公众号', name: '公众号', defaultRatios: ['16:9'], titleMax: 30, needChapters: false, needArticle: true, needFirstComment: false },
  { id: 'toutiao', dir: '今日头条', name: '今日头条', defaultRatios: ['16:9'], titleMax: 30, needChapters: false, needArticle: false, needFirstComment: true },
  { id: 'zhihu', dir: '知乎', name: '知乎', defaultRatios: ['16:9'], titleMax: 40, needChapters: false, needArticle: false, needFirstComment: true },
  { id: 'youtube', dir: 'YouTube', name: 'YouTube', defaultRatios: ['16:9'], titleMax: 100, needChapters: true, needArticle: false, needFirstComment: true },
];

export const PLATFORM_MAP = Object.fromEntries(PLATFORMS.map((p) => [p.id, p]));

export const DEFAULT_DISCLAIMER =
  '免责声明：本期内容基于公开官方文档、学术论文及脱敏演示资料整理，仅供技术交流与信息参考，不构成任何商业、投资或合规背书。';

export function formatChapterTime(frame, fps = 30) {
  const totalSec = Math.max(0, Math.floor(Number(frame || 0) / (Number(fps) || 30)));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function buildChaptersFromNarration(narrationJson, labels = {}) {
  const fps = narrationJson?.fps || 30;
  const structured = Array.isArray(narrationJson?.chapters) ? narrationJson.chapters : [];
  if (structured.length >= 2) {
    return structured.map((c, i) => ({
      time: i === 0 ? '00:00' : (c.time || formatChapterTime(c.from, fps)),
      title: labels[c.id] || c.title || `章节 ${i + 1}`,
    }));
  }
  const shots = Array.isArray(narrationJson?.shots) ? narrationJson.shots : [];
  return shots.map((s, i) => ({
    time: i === 0 ? '00:00' : formatChapterTime(s.from, fps),
    title: labels[s.id] || s.chapterTitle || s.label || `章节 ${s.id}`,
  }));
}

export function validatePublishPackage(pkg) {
  const errors = [];
  const warnings = [];
  if (!pkg || typeof pkg !== 'object') {
    return { ok: false, errors: ['package.json 不是合法对象'], warnings };
  }
  if (!String(pkg.topicId || '').trim()) errors.push('缺少 topicId');
  if (!String(pkg.topicTitle || '').trim()) errors.push('缺少 topicTitle');
  if (!String(pkg.disclaimer || '').trim()) errors.push('缺少顶部共用免责段 disclaimer');
  const plats = pkg.platforms || {};

  for (const spec of PLATFORMS) {
    const p = plats[spec.id];
    if (!p || typeof p !== 'object') {
      errors.push(`缺少平台配置：${spec.name} (${spec.id})`);
      continue;
    }
    const title = String(p.title || '').trim();
    const titleLen = Array.from(title).length;
    if (!title) {
      errors.push(`${spec.name} 缺少主推标题 title`);
    } else if (titleLen > spec.titleMax) {
      errors.push(`${spec.name} 主推标题超长：${titleLen} 字 > 硬上限 ${spec.titleMax} 字`);
    }

    const altTitles = Array.isArray(p.altTitles) ? p.altTitles.map((x) => String(x || '').trim()).filter(Boolean) : [];
    if (altTitles.length === 0) {
      errors.push(`${spec.name} 缺少备选标题 altTitles（至少 1 条）`);
    } else {
      altTitles.forEach((at, idx) => {
        const atLen = Array.from(at).length;
        if (atLen > spec.titleMax) {
          errors.push(`${spec.name} 备选标题 #${idx + 1} 超长：${atLen} 字 > 硬上限 ${spec.titleMax} 字`);
        }
      });
    }

    if (!spec.needArticle && !String(p.caption || '').trim()) {
      errors.push(`${spec.name} 缺少发布正文 caption`);
    }
    if (spec.needFirstComment && !String(p.firstComment || '').trim()) {
      errors.push(`${spec.name} 缺少置顶第一条评论 firstComment`);
    }
    if (!Array.isArray(p.hashtags) || p.hashtags.length === 0) {
      warnings.push(`${spec.name} 未填写 hashtags 标签`);
    }

    if (spec.needChapters) {
      const chs = Array.isArray(p.chapters) ? p.chapters : [];
      if (chs.length < 2) {
        errors.push(`${spec.name} 缺少章节时间戳 chapters（至少 2 段）`);
      } else if (String(chs[0]?.time || '').trim() !== '00:00') {
        errors.push(`${spec.name} 章节时间戳首段必须从 00:00 开始（当前为 ${chs[0]?.time}）`);
      }
    }

    if (spec.needArticle) {
      const summary = String(p.summary || '').trim();
      const article = String(p.article || '').trim();
      const summaryLen = Array.from(summary).length;
      const articleLen = Array.from(article).length;
      if (!summary) errors.push(`${spec.name} 缺少摘要 summary`);
      if (summaryLen > 120) warnings.push(`${spec.name} 摘要偏长（${summaryLen} 字，建议 ≤120 字）`);
      if (articleLen < 120) errors.push(`${spec.name} 缺少完整公众号文章 article（当前 ${articleLen} 字，需 ≥120 字）`);
    }

    if (spec.id === 'xiaohongshu' && /(?:最强|第一|全网唯一|百分百)/.test(title)) {
      warnings.push(`小红书标题含极限词，建议弱化表达：${title}`);
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

export function renderPlatformMarkdown(spec, p, pkg) {
  const lines = [
    `# ${spec.name} · 发布信息`,
    '',
    `- **选题**：${pkg.topicTitle}（\`${pkg.topicId}\`）`,
    `- **默认封面比例**：${(p.defaultRatios || spec.defaultRatios).join(' / ')}`,
    '',
    '## 标题',
    `- **主推标题**：${p.title}`,
    ...(Array.isArray(p.altTitles) ? p.altTitles.map((t, i) => `- **备选标题 ${i + 1}**：${t}`) : []),
    '',
  ];

  if (spec.needArticle) {
    lines.push('## 公众号摘要', p.summary || '', '');
    lines.push('## 完整文章', '完整排版图文已同步导出至同目录 `文章.md`。', '');
  } else {
    lines.push('## 发布正文', p.caption || '', '');
  }

  if (Array.isArray(p.hashtags) && p.hashtags.length > 0) {
    lines.push('## 话题标签', p.hashtags.join(' '), '');
  }

  if (Array.isArray(p.chapters) && p.chapters.length > 0) {
    lines.push('## 章节时间戳');
    for (const c of p.chapters) lines.push(`${c.time} ${c.title}`);
    lines.push('');
  }

  if (p.firstComment) {
    lines.push('## 评论区第一条（置顶引导）', p.firstComment, '');
  }

  if (spec.id === 'youtube' && p.subtitleFile) {
    lines.push('## YouTube 外挂字幕', `- 同目录已自动同步精确时间轴字幕：\`${p.subtitleFile}\`（上传 YouTube Studio 后直接拖入 CC 字幕即可）`, '');
  }

  lines.push('## 共用免责段', pkg.disclaimer || DEFAULT_DISCLAIMER, '');

  if (p.coverText) {
    lines.push('## 封面 5 行花字预设');
    lines.push(`- 顶部角标：${p.coverText.kicker || ''}`);
    lines.push(`- 核心大数字：${p.coverText.bigNum || ''}`);
    lines.push(`- 主标第一行：${p.coverText.line1 || ''}`);
    lines.push(`- 主标第二行：${p.coverText.line2 || ''}`);
    lines.push(`- 底部副标：${p.coverText.subTitle || ''}`);
    lines.push('');
  }

  return lines.join('\n');
}

export function renderWechatArticleMarkdown(p, pkg) {
  const lines = [
    `# ${p.title}`,
    '',
    `> **摘要**：${p.summary || ''}`,
    '',
    String(p.article || '').trim(),
    '',
    '---',
    '',
    pkg.disclaimer || DEFAULT_DISCLAIMER,
    '',
  ];
  return lines.join('\n');
}

export function writePublishPackage(topicDir, rawPkg, { allowWarnings = true } = {}) {
  const pkg = JSON.parse(JSON.stringify(rawPkg));
  pkg.schemaVersion = pkg.schemaVersion || 2;
  pkg.updatedAt = new Date().toISOString();
  pkg.disclaimer = pkg.disclaimer || DEFAULT_DISCLAIMER;

  // Auto-fill chapters from narration.generated.json when omitted
  const narPath = path.join(topicDir, '工程', 'src', 'narration.generated.json');
  let autoChapters = [];
  if (fs.existsSync(narPath)) {
    try {
      autoChapters = buildChaptersFromNarration(JSON.parse(fs.readFileSync(narPath, 'utf8')));
    } catch { /* ignore */ }
  }

  const srtSource = path.join(topicDir, '文案', 'subtitles.srt');
  const hasSrt = fs.existsSync(srtSource);
  if (hasSrt) pkg.srtFile = '文案/subtitles.srt';

  // 防止重复写交付包时冲掉立项阶段预生成的 3 套封面生图提示词（prompts / promptsByRatio）
  const existingPkgPath = path.join(topicDir, '交付包', 'package.json');
  let existingPkg = null;
  if (fs.existsSync(existingPkgPath)) {
    try { existingPkg = JSON.parse(fs.readFileSync(existingPkgPath, 'utf8')); } catch { /* ignore */ }
  }
  const briefPath = path.join(topicDir, '文案', 'topic-brief.json');
  let briefCoverPrompts = null;
  if (fs.existsSync(briefPath)) {
    try {
      const brief = JSON.parse(fs.readFileSync(briefPath, 'utf8'));
      if (brief?.coverPrompts && typeof brief.coverPrompts === 'object') {
        briefCoverPrompts = brief.coverPrompts;
      }
    } catch { /* ignore */ }
  }

  for (const spec of PLATFORMS) {
    if (!pkg.platforms?.[spec.id]) continue;
    const p = pkg.platforms[spec.id];
    const prevP = existingPkg?.platforms?.[spec.id];
    if (!p.prompts && (prevP?.prompts || briefCoverPrompts?.prompts)) {
      p.prompts = prevP?.prompts || briefCoverPrompts.prompts;
    }
    if (!p.promptsByRatio && (prevP?.promptsByRatio || briefCoverPrompts?.byRatio)) {
      p.promptsByRatio = prevP?.promptsByRatio || briefCoverPrompts.byRatio;
    }
    p.name = p.name || spec.name;
    p.defaultRatios = Array.isArray(p.defaultRatios) && p.defaultRatios.length > 0 ? p.defaultRatios : spec.defaultRatios;
    if (spec.needChapters && (!Array.isArray(p.chapters) || p.chapters.length === 0) && autoChapters.length >= 2) {
      p.chapters = autoChapters;
    }
    if (spec.id === 'youtube' && hasSrt) {
      p.subtitleFile = 'subtitles.srt';
    }
  }

  const check = validatePublishPackage(pkg);
  if (!check.ok || (!allowWarnings && check.warnings.length > 0)) {
    const err = new Error(`PACK_FAIL:\n  - ${check.errors.join('\n  - ')}`);
    err.validation = check;
    throw err;
  }

  const packDir = path.join(topicDir, '交付包');
  fs.mkdirSync(packDir, { recursive: true });
  fs.writeFileSync(path.join(packDir, 'package.json'), JSON.stringify(pkg, null, 2) + '\n', 'utf8');

  const writtenPlatforms = [];
  for (const spec of PLATFORMS) {
    const p = pkg.platforms[spec.id];
    const pDir = path.join(packDir, spec.dir);
    fs.mkdirSync(pDir, { recursive: true });
    fs.writeFileSync(path.join(pDir, '发布信息.json'), JSON.stringify({ ...p, disclaimer: pkg.disclaimer }, null, 2) + '\n', 'utf8');
    fs.writeFileSync(path.join(pDir, '发布信息.md'), renderPlatformMarkdown(spec, p, pkg), 'utf8');
    if (spec.needArticle) {
      fs.writeFileSync(path.join(pDir, '文章.md'), renderWechatArticleMarkdown(p, pkg), 'utf8');
    }
    if (spec.id === 'youtube' && hasSrt) {
      fs.copyFileSync(srtSource, path.join(pDir, 'subtitles.srt'));
    }
    if (spec.needChapters && Array.isArray(p.chapters) && p.chapters.length >= 2) {
      const chaptersTxt = p.chapters.map((c) => `${c.time} ${c.title}`).join('\n') + '\n';
      fs.writeFileSync(path.join(pDir, 'chapters.txt'), chaptersTxt, 'utf8');
    } else if (spec.needChapters && fs.existsSync(path.join(topicDir, '文案', 'chapters.txt'))) {
      fs.copyFileSync(path.join(topicDir, '文案', 'chapters.txt'), path.join(pDir, 'chapters.txt'));
    }
    writtenPlatforms.push(spec.dir);
  }

  return { ok: true, packDir, writtenPlatforms, hasYouTubeSrt: hasSrt, validation: check };
}

async function runCli(argv) {
  const opt = (k) => {
    const i = argv.indexOf(`--${k}`);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : '';
  };
  const validatePath = opt('validate');
  if (validatePath) {
    const data = JSON.parse(fs.readFileSync(path.resolve(validatePath), 'utf8'));
    const res = validatePublishPackage(data);
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exit(1);
    return;
  }

  const topic = opt('topic');
  const input = opt('input');
  if (!topic || !input) {
    console.error('用法：node workbench/scripts/cover-package.mjs --topic <选题编号或目录> --input <package.json>');
    console.error('校验：node workbench/scripts/cover-package.mjs --validate <交付包/package.json>');
    process.exit(2);
  }
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const topicDir = fs.existsSync(path.resolve(topic))
    ? path.resolve(topic)
    : path.join(repoRoot, '项目输出', topic);
  const raw = JSON.parse(fs.readFileSync(path.resolve(input), 'utf8'));
  const result = writePublishPackage(topicDir, raw);
  console.log(JSON.stringify(result, null, 2));
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  runCli(process.argv.slice(2)).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
