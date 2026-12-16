import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFocusKeywords,
  buildInspectScript,
  computeCaptureClip,
  detectBlockedPage,
  findChromeBinary,
  matchAnchorQueryInText,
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

test('2. detectBlockedPage 准确拦截反爬/验证码/空页/高占比遮罩/4xx，放行正常文章页与 PDF', () => {
  assert.ok(detectBlockedPage({ title: 'Just a moment...', bodyText: 'Checking if the site connection is secure Cloudflare Ray ID: 123' }));
  assert.ok(detectBlockedPage({ title: '403 Forbidden', bodyText: 'Access denied', statusCode: 403 }));
  assert.ok(detectBlockedPage({ title: '空页面', bodyText: 'short' }));
  assert.ok(detectBlockedPage({ title: '正常标题', bodyText: 'A'.repeat(800), statusCode: 200, overlayCoverage: 0.65 }));
  assert.equal(
    detectBlockedPage({
      title: 'Frontiers in Nutrition | Child-Directed Marketing',
      bodyText: 'A'.repeat(600),
      statusCode: 200,
    }),
    null,
  );
  assert.equal(
    detectBlockedPage({ title: '', bodyText: '', statusCode: 200, contentType: 'application/pdf', isPdf: true, url: 'https://arxiv.org/pdf/2401.00001.pdf' }),
    null,
  );
  assert.ok(
    detectBlockedPage({ title: '', bodyText: '', statusCode: 404, contentType: 'application/pdf', isPdf: true }),
  );
});

test('3. computeCaptureClip 保证超长页面围绕 focusBox 精准裁剪并同步折算 anchorBoxes 与 bgLuminance', () => {
  const { clipY, clipH, focusBox, anchorBoxes } = computeCaptureClip(
    5000,
    {
      x: 200,
      y: 2600,
      w: 600,
      h: 40,
      cx: 500,
      cy: 2620,
      matchedText: '756Wh',
      bgLuminance: 0.96,
    },
    2000,
    [
      { query: '756Wh', x: 200, y: 2600, w: 600, h: 28, cx: 500, cy: 2614, wordX: 310, wordW: 72, bgLuminance: 0.96 },
      { query: '821Wh', x: 200, y: 2740, w: 600, h: 28, cx: 500, cy: 2754, wordX: 420, wordW: 74, bgLuminance: 0.14 },
      { query: '视口外尾部词', x: 200, y: 4950, w: 600, h: 28, cx: 500, cy: 4964, bgLuminance: 1.0 },
    ],
  );
  assert.equal(clipH, 2000);
  assert.ok(clipY > 1500 && clipY < 2200, `clipY 应落在正文附近，实测 ${clipY}`);
  assert.equal(focusBox.cy, 2620 - clipY);
  assert.equal(anchorBoxes.length, 2, '裁剪窗口外的锚点应被自动剔除');
  assert.equal(anchorBoxes[0].y, 2600 - clipY);
  assert.equal(anchorBoxes[1].bgLuminance, 0.14, '深色横幅亮度应完整透传至 manifest.json');

  const shortPage = computeCaptureClip(800, null);
  assert.equal(shortPage.clipY, 0);
  assert.equal(shortPage.clipH, VIEWPORT_CSS_HEIGHT);
});

test('4. buildInspectScript 内置 TreeWalker + Range.getClientRects() 词/单行级测绘、边界防护与页眉降级', () => {
  const script = buildInspectScript(['756Wh', '821Wh'], ['756Wh', '821Wh', '9%', '내년 하반기']);
  assert.ok(script.includes('createTreeWalker'));
  assert.ok(script.includes('getClientRects()'));
  assert.ok(script.includes('sampleBgLuminance'));
  assert.ok(script.includes('anchorHeaderFallbacks'));
  assert.ok(script.includes('내년 하반기'));
  // 确保注入到 page.evaluate 的脚本本身语法合法
  assert.doesNotThrow(() => new Function(script));
});

test('5. matchAnchorQueryInText 对短数字启用词边界防护，避免 "20" 误中 "2026"', () => {
  assert.equal(matchAnchorQueryInText('Published: November 24 2026', '20'), -1);
  assert.equal(matchAnchorQueryInText('Rate rose to 3.20%', '20'), -1);
  assert.equal(matchAnchorQueryInText('Intake > 20 servings per week', '20'), 9);
  assert.equal(matchAnchorQueryInText('Contains 20mg sodium', '20'), 9);
  assert.equal(matchAnchorQueryInText('1756Wh cell vs 756Wh', '756Wh'), 15);
});

test('6. findChromeBinary 在本机能自动发现可用的 Chrome/Chromium', () => {
  const bin = findChromeBinary();
  assert.ok(bin && bin.length > 0, '本机应能探测到可用 Chromium 二进制');
});
