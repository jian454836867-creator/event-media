import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFocusKeywords,
  computeCaptureClip,
  detectBlockedPage,
  findChromeBinary,
  VIEWPORT_CSS_HEIGHT,
} from '../capture.mjs';

test('1. buildFocusKeywords 优先提取非年份硬数字（含千分位变体）与关键原句', () => {
  const kws = buildFocusKeywords({
    fact_id: 'F03',
    source_title: '《Frontiers in Nutrition》（2022）：儿童导向营销分析',
    numbers: ['2022', '3464', '1054', '0.05'],
    quote: 'Among 3,464 packaged foods across five major supermarkets, 1,054 carried child-directed marketing.',
  });
  assert.ok(!kws.includes('2022'), '应跳过孤立年份 2022');
  assert.ok(kws.includes('3464') && kws.includes('3,464'), '应同时包含纯数字与千分位格式');
  assert.ok(kws.includes('1054') && kws.includes('1,054'), '应包含 1054 与 1,054');
});

test('2. detectBlockedPage 准确拦截反爬/验证码/空页，放行正常文章页', () => {
  assert.ok(detectBlockedPage({ title: 'Just a moment...', bodyText: 'Checking if the site connection is secure Cloudflare Ray ID: 123' }));
  assert.ok(detectBlockedPage({ title: '403 Forbidden', bodyText: 'Access denied', statusCode: 403 }));
  assert.ok(detectBlockedPage({ title: '空页面', bodyText: 'short' }));
  assert.equal(
    detectBlockedPage({
      title: 'Frontiers in Nutrition | Child-Directed Marketing',
      bodyText: 'A'.repeat(600),
      statusCode: 200,
    }),
    null,
  );
});

test('3. computeCaptureClip 保证超长页面围绕 focusBox 精准裁剪并同步修正坐标', () => {
  const { clipY, clipH, focusBox } = computeCaptureClip(5000, {
    x: 200,
    y: 2600,
    w: 600,
    h: 40,
    cx: 500,
    cy: 2620,
    matchedText: '3,464',
  });
  assert.equal(clipH, 2000);
  assert.ok(clipY > 1500 && clipY < 2200, `clipY 应落在正文附近，实测 ${clipY}`);
  assert.equal(focusBox.cy, 2620 - clipY);
  assert.ok(focusBox.cy > 400 && focusBox.cy < 1200, '修正后的 focusBox.cy 应处于画面中上部');

  const shortPage = computeCaptureClip(800, null);
  assert.equal(shortPage.clipY, 0);
  assert.equal(shortPage.clipH, VIEWPORT_CSS_HEIGHT);
});

test('4. findChromeBinary 在本机能自动发现可用的 Chrome/Chromium', () => {
  const bin = findChromeBinary();
  assert.ok(bin && bin.length > 0, '本机应能探测到可用 Chromium 二进制');
});
