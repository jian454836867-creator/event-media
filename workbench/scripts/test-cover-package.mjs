import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildSrtFromCaptions, formatSrtTime } from '../../tools/narration/prepare.mjs';
import {
  PLATFORMS,
  buildDefaultCoverPrompts,
  validatePublishPackage,
  writePublishPackage,
} from './cover-package.mjs';

function makeValidPackage() {
  const defaultPrompts = buildDefaultCoverPrompts({
    title: '抖音官方CLI可接管日常运营',
    conflictSkeleton: '官方命令行工具内置写操作二次确认安全护栏',
  });
  const platforms = {};
  for (const spec of PLATFORMS) {
    platforms[spec.id] = {
      name: spec.name,
      defaultRatios: spec.defaultRatios,
      title: spec.id === 'xiaohongshu' ? '抖音官方CLI实测！太省事' : `抖音官方 CLI 实测：${spec.name}版`,
      altTitles: [spec.id === 'xiaohongshu' ? 'AI接管抖音运营有多爽' : `AI 接管日常运营 · ${spec.name}`],
      caption: `这是 ${spec.name} 平台定制发布正文，包含核心亮点与实操建议。`,
      hashtags: ['#抖音官方CLI', '#AI智能体'],
      firstComment: '你最想让 AI 帮你接管哪一步？评论区聊聊！',
      coverText: {
        kicker: '官方工具实测',
        bigNum: '5大能力',
        line1: '抖音官方CLI',
        line2: '接管日常运营',
        subTitle: '内置写操作二次确认安全护栏',
      },
      prompts: defaultPrompts.prompts,
      promptsByRatio: defaultPrompts.byRatio,
      ...(spec.needChapters ? { chapters: [{ time: '00:00', title: '开场钩子' }, { time: '00:15', title: '实测演示' }] } : {}),
      ...(spec.needArticle
        ? {
            summary: '抖音开放平台推出官方命令行工具，支持主流 AI 智能体接入并内置写操作二次确认安全护栏。',
            article: '## 一、抖音官方下场发 CLI 了\n\n'.concat('这是一篇面向创作者与开发者的完整公众号深度解读文章，详细拆解连接抖音 CLI、AI 分身 CLI 与兴趣卡 CLI 的五大日常运营能力以及写操作强制预览二次确认的安全护栏机制。'.repeat(3)),
          }
        : {}),
    };
  }
  return {
    topicId: '002EV-2026-12-07-01',
    topicTitle: '抖音官方Cli可接管日常运营',
    disclaimer: '基于公开资料与脱敏演示整理，仅供技术交流。',
    coverPrompts: defaultPrompts,
    platforms,
  };
}

test('formatSrtTime and buildSrtFromCaptions format exact SRT blocks', () => {
  assert.equal(formatSrtTime(0), '00:00:00,000');
  assert.equal(formatSrtTime(65.5), '00:01:05,500');
  const srt = buildSrtFromCaptions(
    [
      { from: 0, duration: 45, text: '第一句字幕' },
      { from: 45, duration: 60, text: '第二句字幕' },
    ],
    30,
  );
  assert.ok(srt.includes('1\n00:00:00,000 --> 00:00:01,500\n第一句字幕'));
  assert.ok(srt.includes('2\n00:00:01,500 --> 00:00:03,500\n第二句字幕'));
});

test('validatePublishPackage passes valid 8-platform pack and blocks English YouTube coverText, missing prompts, title overflow, or missing WeChat article', () => {
  const pkg = makeValidPackage();
  const okRes = validatePublishPackage(pkg);
  assert.equal(okRes.ok, true, `unexpected errors: ${okRes.errors.join('; ')}`);

  pkg.platforms.xiaohongshu.title = '这是一个绝对超过二十个字的小红书超长标题用来触发硬拦截';
  pkg.platforms.gongzhonghao.article = '太短了';
  pkg.platforms.youtube.coverText.line1 = '8-Degree Seismic Code';
  delete pkg.platforms.bilibili.prompts;
  const badRes = validatePublishPackage(pkg);
  assert.equal(badRes.ok, false);
  assert.ok(badRes.errors.some((e) => e.includes('小红书') && e.includes('超长')));
  assert.ok(badRes.errors.some((e) => e.includes('公众号') && e.includes('article')));
  assert.ok(badRes.errors.some((e) => e.includes('YouTube') && e.includes('coverText.line1') && e.includes('中文')));
  assert.ok(badRes.errors.some((e) => e.includes('B站') && e.includes('prompts')));
});

test('writePublishPackage expands top-level coverPrompts and persists 生图提示词.md, 文案/cover-prompts.md, 公众号/文章.md, and YouTube SRT', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'emv3-pack-'));
  try {
    fs.mkdirSync(path.join(tmp, '文案'), { recursive: true });
    fs.writeFileSync(path.join(tmp, '文案', 'subtitles.srt'), '1\n00:00:00,000 --> 00:00:02,000\n测试字幕\n', 'utf8');
    const pkg = makeValidPackage();
    // 模拟仅在顶层传 coverPrompts.prompts，验证 writePublishPackage 自动向 8 平台扩写 3:4 / 9:16 / 16:9 promptsByRatio
    for (const spec of PLATFORMS) {
      delete pkg.platforms[spec.id].prompts;
      delete pkg.platforms[spec.id].promptsByRatio;
    }
    delete pkg.coverPrompts.byRatio;

    const res = writePublishPackage(tmp, pkg);
    assert.equal(res.ok, true);
    assert.equal(res.hasYouTubeSrt, true);
    assert.equal(fs.existsSync(path.join(tmp, '交付包', '生图提示词.md')), true);
    assert.equal(fs.existsSync(path.join(tmp, '文案', 'cover-prompts.md')), true);
    assert.equal(fs.existsSync(path.join(tmp, '交付包', '公众号', '文章.md')), true);
    assert.equal(fs.existsSync(path.join(tmp, '交付包', 'YouTube', 'subtitles.srt')), true);
    assert.equal(fs.existsSync(path.join(tmp, '交付包', '快手')), false);

    // 抖音封面默认比例必须唯一绑定 9:16 竖屏
    const douyinSpec = PLATFORMS.find((p) => p.id === 'douyin');
    assert.deepEqual(douyinSpec?.defaultRatios, ['9:16']);
    const pkgLegacyDouyin = makeValidPackage();
    pkgLegacyDouyin.platforms.douyin.defaultRatios = ['3:4', '9:16'];
    writePublishPackage(tmp, pkgLegacyDouyin);
    const savedPkg = JSON.parse(fs.readFileSync(path.join(tmp, '交付包', 'package.json'), 'utf8'));
    assert.deepEqual(savedPkg.platforms.douyin.defaultRatios, ['9:16']);
    assert.ok(savedPkg.platforms.youtube.promptsByRatio?.cinema?.['16:9']?.zh.includes('左空右实'));
    const ytMd = fs.readFileSync(path.join(tmp, '交付包', 'YouTube', '发布信息.md'), 'utf8');
    assert.match(ytMd, /封面底图生图提示词/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
