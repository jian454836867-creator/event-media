import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { initEpisodeProject, syncEpisodeLib } from '../../../workbench/scripts/init-episode.mjs';
import { computeSrcFingerprint } from '../hf-layout-gate.mjs';
import {
  checkEditorialArchetypeRatio,
  checkEditorialArchetypeUniqueness,
  checkHfLayoutReport,
  scanMissingDurationProps,
  scanRawAbsoluteLayoutStacking,
  scanRogueLibCopies,
} from '../pre-deliver-qa.mjs';
import { renderEpisodeQaStills } from '../sample-stills.mjs';

function makeTempTopic(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  fs.mkdirSync(path.join(dir, '文案', 'review'), { recursive: true });
  fs.mkdirSync(path.join(dir, '素材'), { recursive: true });
  initEpisodeProject(dir);
  return dir;
}

test('静态门禁 F1：scanRogueLibCopies 阻断单集根目录野生底座副本且 syncEpisodeLib 报出清单', () => {
  const topicDir = makeTempTopic('hf-rogue-');
  try {
    const srcDir = path.join(topicDir, '工程', 'src');
    fs.writeFileSync(path.join(srcDir, 'PageCam.tsx'), 'export const PageCam = () => null;\n', 'utf8');

    const blockers = [];
    const hits = scanRogueLibCopies(srcDir, topicDir, blockers);
    assert.equal(hits.length, 1);
    assert.equal(hits[0].canonicalName, 'PageCam.tsx');
    assert.ok(blockers.some((b) => b.includes('HF_STATIC_ROGUE_LIB_COPY') && b.includes('PageCam.tsx')));

    const syncRes = syncEpisodeLib(topicDir);
    assert.equal(syncRes.ok, true);
    assert.ok(syncRes.rogueLibCopies.includes('PageCam.tsx'));
  } finally {
    fs.rmSync(topicDir, { recursive: true, force: true });
  }
});

test('静态门禁 F2：scanRawAbsoluteLayoutStacking 阻断裸 position:absolute 堆叠与自授豁免属性，放行合规 ShotFrame', () => {
  const rawAbsCode = `
    export const ShotBad = () => (
      <div>
        <div style={{ position: 'absolute', top: 220, left: 140 }}>Card 1</div>
        <div style={{ position: 'absolute', top: 480, left: 140 }}>Card 2</div>
      </div>
    );
  `;
  const blockers1 = [];
  const hits1 = scanRawAbsoluteLayoutStacking(rawAbsCode, '工程/src/shots/ShotBad.tsx', blockers1, {
    shotRole: 'bridge_data',
  });
  assert.equal(hits1.length, 1);
  assert.ok(blockers1[0].includes('HF_STATIC_RAW_ABSOLUTE_LAYOUT'));

  const selfExemptCode = `
    export const ShotCustom = () => (
      <div className="rogue" data-hf-custom-canvas="approved">
        <div style={{ position: 'absolute', top: 220, left: 140 }}>A</div>
        <div style={{ position: 'absolute', top: 480, left: 140 }}>B</div>
      </div>
    );
  `;
  const blockers2 = [];
  const hits2 = scanRawAbsoluteLayoutStacking(selfExemptCode, '工程/src/shots/ShotCustom.tsx', blockers2, {
    shotRole: 'mechanism_canvas',
  });
  assert.ok(hits2.length >= 1);
  assert.ok(blockers2.some((b) => b.includes('CONTRACT_SELF_EXEMPT_BANNED')));

  const managedCode = `
    import { ShotFrame } from '../lib/ShotFrame';
    export const ShotClean = () => (
      <ShotFrame shotId="S04-A">
        <div>Card A</div>
        <div>Card B</div>
      </ShotFrame>
    );
  `;
  const blockers3 = [];
  const hits3 = scanRawAbsoluteLayoutStacking(managedCode, '工程/src/shots/ShotClean.tsx', blockers3, {
    shotRole: 'mechanism_canvas',
  });
  assert.equal(hits3.length, 0);
  assert.equal(blockers3.length, 0);
});

test('静态门禁 F3：checkHfLayoutReport 阻断源码指纹过期与未清零阻断项', () => {
  const topicDir = makeTempTopic('hf-report-');
  try {
    const srcDir = path.join(topicDir, '工程', 'src');
    const fp = computeSrcFingerprint(srcDir);
    const reportPath = path.join(topicDir, '文案', 'review', 'hf-layout-report.json');

    // 1) 指纹不匹配 -> 阻断
    fs.writeFileSync(
      reportPath,
      JSON.stringify({ ok: true, srcFingerprint: 'deadbeef00000000', blockers: [], warnings: [], auditedFrameCount: 1 }),
      'utf8',
    );
    const b1 = [];
    const w1 = [];
    const r1 = checkHfLayoutReport(topicDir, b1, w1);
    assert.equal(r1.ok, false);
    assert.equal(r1.stale, true);
    assert.ok(b1.some((msg) => msg.includes('源码指纹已过期')));

    // 2) 指纹一致且 ok=true -> 通过
    fs.writeFileSync(
      reportPath,
      JSON.stringify({ ok: true, srcFingerprint: fp, blockers: [], warnings: [], auditedFrameCount: 2 }),
      'utf8',
    );
    const b2 = [];
    const w2 = [];
    const r2 = checkHfLayoutReport(topicDir, b2, w2);
    assert.equal(r2.ok, true);
    assert.equal(b2.length, 0);
  } finally {
    fs.rmSync(topicDir, { recursive: true, force: true });
  }
});

test('真实 Chromium 对抗性故障注入：单次打包并发验证 Clean + 用例 A/B/C/D1/D2/E 全部精确捕获', async () => {
  const topicDir = makeTempTopic('hf-chromium-');
  try {
    const srcDir = path.join(topicDir, '工程', 'src');
    // 构造 7 个关键帧（f0..f6）分别对应 Clean 与 6 类故障注入，只需一次 bundle + 单 Chromium 实例
    const rootCode = `
import React from 'react';
import { AbsoluteFill, Composition, useCurrentFrame } from 'remotion';
import { ChannelBadge } from './lib/ChannelBadge';
import { NarrationCaption } from './lib/NarrationCaption';
import { ShotFrame } from './lib/ShotFrame';
import { SourceCredit } from './lib/SourceCredit';

const AuditHarness: React.FC = () => {
  const frame = useCurrentFrame();

  return (
    <AbsoluteFill style={{ background: '#0B0D12', color: '#F8FAFC', fontFamily: 'sans-serif' }}>
      <ChannelBadge name="事件" />
      <SourceCredit source="测试信源 2026" duration={120} />
      <NarrationCaption text="这是一句测试字幕" duration={120} />

      {frame === 0 && (
        <ShotFrame shotId="S00_CLEAN" layout="grid-3card">
          <div style={{ background: '#1E293B', padding: 24, borderRadius: 12, fontSize: 36, lineHeight: 1.4 }}>
            卡片一：安全区内清晰大字
          </div>
          <div style={{ background: '#1E293B', padding: 24, borderRadius: 12, fontSize: 36, lineHeight: 1.4 }}>
            卡片二：安全区内清晰大字
          </div>
          <div style={{ background: '#1E293B', padding: 24, borderRadius: 12, fontSize: 36, lineHeight: 1.4 }}>
            卡片三：安全区内清晰大字
          </div>
        </ShotFrame>
      )}

      {frame === 1 && (
        <ShotFrame shotId="S01_OVERFLOW" layout="grid-3card" top={168} bottom={180}>
          <div style={{ background: '#1E293B', padding: 24, fontSize: 44, lineHeight: 1.6, overflow: 'hidden' }}>
            {Array.from({ length: 18 }, (_, i) => '第' + (i + 1) + '行超长正文测试截断溢出腰斩问题。').join('')}
          </div>
          <div style={{ background: '#1E293B', padding: 24, fontSize: 36 }}>正常卡</div>
          <div style={{ background: '#1E293B', padding: 24, fontSize: 36 }}>正常卡</div>
        </ShotFrame>
      )}

      {frame === 2 && (
        <div style={{ position: 'absolute', left: 100, top: 930, fontSize: 36, color: '#fff' }}>
          侵入底栏禁区压到信源和字幕的悬浮文字
        </div>
      )}

      {frame === 3 && (
        <ShotFrame shotId="S03_SMALL_FONT" layout="single">
          <div style={{ transform: 'scale(0.7)', fontSize: 30, color: '#fff' }}>
            外层缩小后跌破26px红线的文字
          </div>
        </ShotFrame>
      )}

      {frame === 4 && (
        <ShotFrame shotId="S04_OVERSCALE" layout="single">
          <div style={{ transform: 'scale(1.35)', fontSize: 36, color: '#fff' }}>
            文字容器过度放大超1.15倍
          </div>
        </ShotFrame>
      )}

      {frame === 5 && (
        <ShotFrame shotId="S05_SVG_CLIP" layout="single">
          <svg width={400} height={120} style={{ overflow: 'hidden', background: '#1E293B' }}>
            <text x={370} y={70} fontSize={36} fill="#fff">
              右侧数值贴边被裁掉999%
            </text>
          </svg>
        </ShotFrame>
      )}

      {frame === 6 && (
        <ShotFrame shotId="S06_3D_DEAD" layout="single">
          <div
            style={{
              width: 420,
              height: 220,
              background: '#1E293B',
              transform: 'rotateY(90deg)',
              fontSize: 36,
              color: '#fff',
            }}
          >
            侧立90度隐形死点卡片
          </div>
        </ShotFrame>
      )}
    </AbsoluteFill>
  );
};

export const RemotionRoot: React.FC = () => (
  <Composition
    id="Main"
    component={AuditHarness}
    durationInFrames={30}
    fps={30}
    width={1920}
    height={1080}
  />
);
`;
    fs.writeFileSync(path.join(srcDir, 'Root.tsx'), rootCode, 'utf8');

    const res = await renderEpisodeQaStills(topicDir, {
      compositionId: 'Main',
      concurrency: 2,
      hfAudit: true,
      targets: [
        { name: 'f0_clean.png', frame: 0, auditOnly: true },
        { name: 'f1_overflow.png', frame: 1, auditOnly: true },
        { name: 'f2_safezone.png', frame: 2, auditOnly: true },
        { name: 'f3_smallfont.png', frame: 3, auditOnly: true },
        { name: 'f4_overscale.png', frame: 4, auditOnly: true },
        { name: 'f5_svgclip.png', frame: 5, auditOnly: true },
        { name: 'f6_3ddead.png', frame: 6, auditOnly: true },
      ],
    });

    assert.equal(res.ok, false);
    assert.ok(res.hfLayoutReport);
    assert.equal(res.hfLayoutReport.auditedFrameCount, 7);

    const byFrame = (f) => res.hfLayoutReport.blockers.filter((b) => b.frame === f).map((b) => b.code);

    assert.deepEqual(byFrame(0), [], 'Clean 帧不应有任何 blocker');
    assert.ok(byFrame(1).includes('HF_OVERFLOW_CLIPPED'), `用例 A 应捕获 HF_OVERFLOW_CLIPPED，实际：${byFrame(1)}`);
    assert.ok(byFrame(2).includes('HF_SAFEZONE_COLLISION'), `用例 B 应捕获 HF_SAFEZONE_COLLISION，实际：${byFrame(2)}`);
    assert.ok(byFrame(3).includes('HF_FONT_TOO_SMALL'), `用例 C 应捕获 HF_FONT_TOO_SMALL，实际：${byFrame(3)}`);
    assert.ok(byFrame(4).includes('HF_TEXT_OVERSCALE'), `用例 D1 应捕获 HF_TEXT_OVERSCALE，实际：${byFrame(4)}`);
    assert.ok(byFrame(5).includes('HF_SVG_CLIPPED'), `用例 D2 应捕获 HF_SVG_CLIPPED，实际：${byFrame(5)}`);
    assert.ok(
      byFrame(6).includes('HF_BLANK_OR_3D_COLLAPSE'),
      `用例 E 应捕获 HF_BLANK_OR_3D_COLLAPSE，实际：${byFrame(6)}`,
    );
  } finally {
    fs.rmSync(topicDir, { recursive: true, force: true });
  }
});

test('静态门禁 F4：受控叙事母版漏传 duration 或 shotId 时由 scanMissingDurationProps 拦截', () => {
  const code = `
    export const ShotBadArchetype = () => (
      <DropCurveShot role="mechanism_canvas" header={{ title: '测试' }} points={[]} />
    );
  `;
  const blockers = [];
  const hits = scanMissingDurationProps(code, '工程/src/shots/ShotBadArchetype.tsx', blockers);
  assert.equal(hits.length, 2);
  assert.ok(blockers.some((b) => b.includes('duration')));
  assert.ok(blockers.some((b) => b.includes('shotId')));
});

test('静态门禁 F5：编辑部母版 8:2 配比铁律（8:2 放行，7:3 阻断）', () => {
  const makeEntry = (id, isEditorial) => ({
    id,
    rel: `工程/src/shots/${id}.tsx`,
    code: isEditorial
      ? `export const ${id} = () => <DropCurveShot shotId="${id}" duration={150} role="mechanism_canvas" header={{ title: 't' }} points={[]} />;`
      : `export const ${id} = () => <ShotFrame shotId="${id}"><div>custom</div></ShotFrame>;`,
  });

  // 8 个编辑部母版 + 2 个定制 = 80% / 20% -> 放行
  const okBlockers = [];
  const okEntries = [
    ...Array.from({ length: 8 }, (_, i) => makeEntry(`S0${i + 1}`, true)),
    makeEntry('S09', false),
    makeEntry('S10', false),
  ];
  const okStats = checkEditorialArchetypeRatio(okEntries, okBlockers);
  assert.equal(okStats.editorialCount, 8);
  assert.equal(okStats.customCount, 2);
  assert.equal(okBlockers.length, 0);

  // 7 个编辑部母版 + 3 个定制 = 70% / 30% > 20% -> 阻断
  const badBlockers = [];
  const badEntries = [
    ...Array.from({ length: 7 }, (_, i) => makeEntry(`S0${i + 1}`, true)),
    makeEntry('S08', false),
    makeEntry('S09', false),
    makeEntry('S10', false),
  ];
  const badStats = checkEditorialArchetypeRatio(badEntries, badBlockers);
  assert.equal(badStats.editorialCount, 7);
  assert.equal(badStats.customCount, 3);
  assert.equal(badBlockers.length, 1);
  assert.ok(badBlockers[0].includes('8:2'));
});

test('静态门禁 F6：编辑部动效母版单集唯一性铁律（每个动效母版最多出现 1 次，重复即阻断）', () => {
  const uniqueBlockers = [];
  const uniqueRes = checkEditorialArchetypeUniqueness(
    [
      { id: 'Shot01B', rel: '工程/src/shots/Shot01B.tsx', code: '<NotifyStackShot shotId="S01-B" duration={150} />' },
      { id: 'Shot19B', rel: '工程/src/shots/Shot19B.tsx', code: '<VersusSlamShot shotId="S19-B" duration={150} />' },
      { id: 'Shot20A', rel: '工程/src/shots/Shot20A.tsx', code: '<ChecklistPaperShot shotId="S20-A" duration={150} />' },
    ],
    uniqueBlockers,
  );
  assert.equal(uniqueRes.duplicateCount, 0);
  assert.equal(uniqueBlockers.length, 0);

  const dupBlockers = [];
  const dupRes = checkEditorialArchetypeUniqueness(
    [
      { id: 'Shot19B', rel: '工程/src/shots/Shot19B.tsx', code: '<VersusSlamShot shotId="S19-B" duration={150} />' },
      { id: 'Shot20A', rel: '工程/src/shots/Shot20A.tsx', code: '<VersusSlamShot shotId="S20-A" duration={150} />' },
    ],
    dupBlockers,
  );
  assert.equal(dupRes.duplicateCount, 1);
  assert.equal(dupBlockers.length, 1);
  assert.ok(dupBlockers[0].includes('VersusSlamShot'));
  assert.ok(dupBlockers[0].includes('Shot19B.tsx') && dupBlockers[0].includes('Shot20A.tsx'));
});

test('真实 Chromium 四十一大编辑部母版验真：全母版默认 light-ui（事件/SHIJIAN 字墙）通过 HyperFramesLayoutProbe 且 0 blocker', async () => {
  const topicDir = makeTempTopic('hf-archetypes-');
  try {
    const srcDir = path.join(topicDir, '工程', 'src');
    // 校验 initEpisodeProject 已自动递归同步 archetypes/ 与 fonts/
    assert.ok(fs.existsSync(path.join(srcDir, 'lib', 'archetypes', 'index.ts')));
    assert.ok(fs.existsSync(path.join(srcDir, 'lib', 'fonts', 'Inter.ttf')));

    const rootCode = `
import React from 'react';
import { Composition, useCurrentFrame } from 'remotion';
import {
  BoardingPassShot,
  BrandSignOutroShot,
  CardGlitchDemoShot,
  ChatWallShot,
  ChecklistPaperShot,
  ChipsBurstShot,
  CognitionFlipShot,
  DepthLayersShot,
  DivergeCurveShot,
  DropCurveShot,
  DynamicIslandShot,
  EditorialListShot,
  EvidenceMetricShot,
  FilmLeakShot,
  FlipBoardShot,
  FlowNodesShot,
  FocusCalloutShot,
  GlitchTitleShot,
  GlyphCutShot,
  GrowZoomShot,
  HeroRevealShot,
  HotRankShot,
  InspectorPanelShot,
  IsoLayersShot,
  LogoEquationShot,
  LoupeZoomShot,
  LuggageTagShot,
  MarkerStatementShot,
  MatrixGridShot,
  NotifyStackShot,
  PhoneCastShot,
  PostFeedShot,
  PromptTypeShot,
  QuoteCiteShot,
  RouteMapShot,
  RulerChapterShot,
  ShowcaseWallShot,
  ShuffleCardsShot,
  SlideWallShot,
  TallyNumberShot,
  TextSwapShot,
} from './lib/archetypes';

const ArchetypeShowcase: React.FC = () => {
  const frame = useCurrentFrame();

  if (frame === 10) {
    return (
      <DropCurveShot
        shotId="S01_DROPCURVE"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'RETENTION', title: '观众留存陡降曲线与归因区间' }}
        source={{ source: '后台完播率实测数据', date: '2026' }}
        chartTitle="上一条 · 观众留存曲线"
        note="标出节点为真实数据"
        span={20}
        drawStartFrame={0}
        points={[
          { x: 2, y: 61, label: '2 秒跳出 39%', hot: true, revealFrame: 0 },
          { x: 5, y: 32, label: '5 秒完播 32%', revealFrame: 0 },
        ]}
        avgLine={{ x: 16.4, label: '平均只看 16.4 秒', revealFrame: 0 }}
        blameZone={{ x0: 0, x1: 3, label: '前 3 秒未直接开口', revealFrame: 0 }}
      />
    );
  }

  if (frame === 20) {
    return (
      <DivergeCurveShot
        shotId="S02_DIVERGE"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'WINDOW', title: '红利窗口期后的红绿分叉走势' }}
        source={{ source: '行业周期复盘模型', date: '2026' }}
        windowLabel="红利窗口期"
        drawStartFrame={0}
        upperBranch={{ label: '建立壁垒', sublabel: '复利持续走高', revealFrame: 0 }}
        lowerBranch={{ label: '盲目跟风', sublabel: '同质化内卷滑坡', revealFrame: 0 }}
      />
    );
  }

  if (frame === 30) {
    return (
      <MatrixGridShot
        shotId="S03_MATRIX"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'MATRIX', title: '三个周期核心要素矩阵对照' }}
        source={{ source: '公开行业年报整理', date: '2026' }}
        columns={[
          { heading: '2009', subheading: '早期电商' },
          { heading: '2018', subheading: '短视频红利' },
          { heading: '2026', subheading: 'AI 内容工业', highlighted: true },
        ]}
        rows={[
          { label: '入场门槛', cells: ['货源与物流', '拍摄与剪辑', '审美与洞察'], revealFrame: 0 },
          { label: '生产效率', cells: ['人工上架', '团队周更', '单人日更'], revealFrame: 0 },
          { label: '核心壁垒', cells: ['供应链', '账号矩阵', '证据与观点'], revealFrame: 0 },
        ]}
      />
    );
  }

  if (frame === 40) {
    return (
      <FlipBoardShot
        shotId="S04_BOARD"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'WATCHLIST', title: '重点主体关键信号翻牌观察' }}
        source={{ source: '财报与公告追踪', date: '2026' }}
        boardTitle="重点观察清单"
        rows={[
          { entity: 'ALPHA CORP', category: '云基础设施', signal: 'CAPEX +68%', status: '已确认', statusTone: 'accent', revealFrame: 0 },
          { entity: 'BETA LABS', category: '端侧芯片', signal: '良率突破 85%', status: '达标', statusTone: 'positive', revealFrame: 0 },
          { entity: 'GAMMA LOG', category: '跨境履约', signal: '时效压缩 40%', status: '预警', statusTone: 'danger', revealFrame: 0 },
        ]}
      />
    );
  }

  if (frame === 50) {
    return (
      <DepthLayersShot
        shotId="S05_DEPTH"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'DEEP DIVE', title: '往下多想一层拆解事件本质' }}
        source={{ source: '产业链结构拆解', date: '2026' }}
        layers={[
          { indexLabel: '01', text: '看到的只是价格战与流量波动', revealFrame: 0 },
          { indexLabel: '02', text: '底层是供应链周转与分发权重', revealFrame: 10 },
          { indexLabel: '03', text: '毛利结构决定谁能扛过补贴周期', revealFrame: 20 },
          { indexLabel: '04', text: '决定格局的是不可复制的交付能力', revealFrame: 30 },
        ]}
      />
    );
  }

  if (frame === 60) {
    return (
      <CognitionFlipShot
        shotId="S06_FLIP"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'REFRAME', title: '穿透表象看真正护城河' }}
        source={{ source: '头部企业拆解对比', date: '2026' }}
        front={{ kicker: '你以为', statement: '决定胜负的是技术参数领先' }}
        back={{ kicker: '其实', statement: '成本结构与生态锁定才是护城河', highlightWord: '成本结构' }}
        flipStartFrame={10}
        flipDurationFrames={16}
        stamp={{ text: '认知×2', subtext: 'INSIGHT', revealFrame: 30 }}
      />
    );
  }

  if (frame === 70) {
    return (
      <QuoteCiteShot
        shotId="S07_QUOTE"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'STATEMENT', title: '权威公开原话核心引述' }}
        source={{ source: '2026 数字经济峰会公报', date: '2026' }}
        quote="人工智能不应成为少数巨头的专属壁垒，而应当成为普惠全社会的基础设施。"
        highlightWord="基础设施"
        underlineWord="普惠全社会"
        markFrame={10}
        speaker="联合声明原文"
        roleTitle="国际数字经济峰会"
        citationTag="COMMUNIQUÉ 2026"
      />
    );
  }

  if (frame === 80) {
    return (
      <HotRankShot
        shotId="S08_HOTRANK"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'TRENDING', title: '焦点议题热度榜选中聚焦' }}
        source={{ source: '公开舆情热度指数', date: '2026' }}
        unit="万热度"
        focusIndex={1}
        focusFrame={10}
        footnote="DATA · PUBLIC TREND INDEX 2026"
        rows={[
          { rank: 1, title: '全球算力能耗突破临界点', value: 820 },
          { rank: 2, title: 'AI 普惠倡议正式落地执行', value: 1460 },
          { rank: 3, title: '跨境数据合规新规正式生效', value: 640 },
          { rank: 4, title: '开源模型首次追平闭源旗舰', value: 590 },
        ]}
      />
    );
  }

  if (frame === 90) {
    return (
      <ChecklistPaperShot
        shotId="S09_CHECKLIST"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'FACT CHECK', title: '四项核心传闻交叉核查结果' }}
        source={{ source: '年报与第三方实测比对', date: '2026' }}
        sheetTitle="关键事实核查清单"
        sheetTag="DOSSIER · P.01"
        items={[
          { text: '官方年报原始数据已交叉比对', state: 'yes', markFrame: 10, meta: 'STEP 1' },
          { text: '网传全员降薪无公开信源佐证', state: 'no', markFrame: 20, meta: 'STEP 2' },
          { text: '三家独立机构测算口径完全一致', state: 'yes', markFrame: 30, meta: 'STEP 3' },
          { text: '得出可验证的前瞻观察指标', state: 'pending', markFrame: 40, meta: 'STEP 4' },
        ]}
        stamp={{ text: '已核实', subtext: 'VERIFIED', revealFrame: 45, tone: 'danger' }}
      />
    );
  }

  if (frame === 100) {
    return (
      <MarkerStatementShot
        shotId="S10_MARKER"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'VERDICT', title: '终局核心结论' }}
        hideHeader
        badgeLabel="NOTE · 核心结论"
        lines={[
          { text: '工具只决定下限', revealFrame: 0, markWord: '下限', markKind: 'circle', markFrame: 10, subtext: 'TOOLS ONLY SET THE FLOOR.' },
          { text: '证据与洞察决定上限', revealFrame: 10, markWord: '证据与洞察', markKind: 'highlight', markFrame: 20 },
        ]}
        stamp={{ text: '记住这句', subtext: 'TAKEAWAY', revealFrame: 30 }}
      />
    );
  }

  if (frame === 110) {
    return (
      <HeroRevealShot
        shotId="S11_HERO"
        role="mechanism_canvas"
        duration={180}
        header={{ title: '开篇切口' }}
        badge="CHAPTER 01"
        headline="先看底层账本再下结论"
        highlightWord="底层账本"
        subheadline="剥离公关修辞后的真实财务水位"
        serifNote="Read the ledger first."
      />
    );
  }

  if (frame === 120) {
    return (
      <TallyNumberShot
        shotId="S12_TALLY"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'SCALE', title: '核心样本覆盖规模' }}
        value={10.3}
        decimals={1}
        suffix="+"
        unit="万"
        caption="跨周期追踪的有效公开样本数"
        kickerEn="VERIFIED DATASET"
        deltaBadge="↑ 同比扩增 68%"
        settleFrame={30}
      />
    );
  }

  if (frame === 130) {
    return (
      <FocusCalloutShot
        shotId="S13_FOCUS"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'DOCUMENT', title: '财报附注关键条款定位' }}
        windowTitle="2026 年度财报 · 第 42 页"
        focusBox={{ xPct: 12, yPct: 38, wPct: 76, hPct: 26, revealFrame: 0 }}
        callout={{ iconText: '注', title: '口径变更隐蔽点', detail: '应收账款坏账计提比例下调直接推高了账面净利', revealFrame: 0 }}
      />
    );
  }

  if (frame === 140) {
    return (
      <EditorialListShot
        shotId="S14_LIST"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'BREAKDOWN', title: '拆解事件的三道核心步骤' }}
        listTag="EDITORIAL · STEP BY STEP"
        items={[
          { title: '锁定原始公告与披露口径', detail: '对照历年财报附注确认统计范围是否一致', revealFrame: 0 },
          { title: '还原真实现金流与毛利结构', detail: '剔除一次性政府补贴与非经常性损益干扰', revealFrame: 10 },
          { title: '交叉比对同行与供应链反馈', detail: '验证产能利用率与终端渠道真实动销水位', revealFrame: 20 },
        ]}
      />
    );
  }

  if (frame === 150) {
    return (
      <IsoLayersShot
        shotId="S15_ISOLAYERS"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'ARCHITECTURE', title: '可拆解多层结构与黑盒成品对比' }}
        leftTitle="三层解耦架构"
        layers={[
          { name: '底层算力层', tag: 'INFRA', tone: 'info' },
          { name: '模型协议层', tag: 'PROTOCOL', tone: 'accent' },
          { name: '场景交付层', tag: 'DELIVERY', tone: 'positive' },
        ]}
        rightTitle="黑盒压平输出"
        flatLabel="不可逆 · 无法审计"
        explodeFrame={0}
      />
    );
  }

  if (frame === 160) {
    return (
      <FlowNodesShot
        shotId="S16_FLOW"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'PIPELINE', title: '事件从触发到发酵的传导链条' }}
        nodes={[
          { badge: 'STEP 01', title: '政策吹风', subtitle: '行业协会发布初步征求意见稿', revealFrame: 0 },
          { badge: 'STEP 02', title: '渠道抢跑', subtitle: '下游经销商集中备货推高报价', revealFrame: 10 },
          { badge: 'STEP 03', title: '终端反噬', subtitle: '需求透支引发二季度库存积压', revealFrame: 20 },
        ]}
        linkLabels={['预期放大', '库存传导']}
        takeawayPill="核心矛盾：短期抢跑透支了真实需求"
      />
    );
  }

  if (frame === 170) {
    return (
      <ChipsBurstShot
        shotId="S17_CHIPS"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'KEYWORDS', title: '高频出现的十二个核心变量' }}
        items={['毛利率', '现金流', '周转率', '市占率', '良率', '产能', '补贴', '关税', '渠道', '复购', '研发', '合规']}
        highlighted={['现金流', '良率', '合规']}
        columns={4}
        highlightFrame={10}
      />
    );
  }

  if (frame === 180) {
    return (
      <RouteMapShot
        shotId="S18_ROUTE"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'GLOBAL ROUTE', title: '供应链出海两条核心履约路径' }}
        origin={{ x: 0.18, y: 0.68, city: '深圳制造端' }}
        destinations={[
          { x: 0.58, y: 0.36, city: '欧洲仓', tag: '直达 13 天', revealFrame: 0 },
          { x: 0.84, y: 0.62, city: '北美市场', tag: '份额 +42%', revealFrame: 10 },
        ]}
      />
    );
  }

  if (frame === 190) {
    return (
      <NotifyStackShot
        shotId="S19_NOTIFY"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'BREAKING', title: '四十八小时内密集落地的三条信号' }}
        items={[
          { app: '快讯', icon: '⚡', title: '财报电话会突发下调全年指引', body: '盘后股价 15 分钟内快速跳水 12%', revealFrame: 0 },
          { app: '研报', icon: '📊', title: '三家机构同步下调评级至中性', body: '核心分歧直指渠道库存周转天数', revealFrame: 10 },
          { app: '监管', icon: '🏛', title: '交易所发出年报问询函', body: '要求 48 小时内补充披露真实收入口径', revealFrame: 20, highlight: true },
        ]}
      />
    );
  }

  if (frame === 200) {
    return (
      <PostFeedShot
        shotId="S20_POST"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'VOICES', title: '一线从业者与分析师公开表态' }}
        posts={[
          {
            author: '陈工',
            handle: '@supply_chain_cn',
            avatarChar: '陈',
            content: '上游电芯报价已经连续六周横盘，所谓降本一半靠的是压缩包装与质检。',
            highlightWord: '连续六周横盘',
            metricLabel: '1.8 万赞 · 420 万阅读',
            revealFrame: 0,
          },
          {
            author: '林研究员',
            handle: '@macro_desk',
            avatarChar: '林',
            avatarColor: '#E5484D',
            content: '看懂这份年报只需要盯住经营性现金流净额，它比利润表诚实十倍。',
            highlightWord: '经营性现金流净额',
            metricLabel: '9,600 赞 · 210 万阅读',
            revealFrame: 10,
          },
        ]}
      />
    );
  }

  if (frame === 210) {
    return (
      <LogoEquationShot
        shotId="S21_EQUATION"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'FORMULA', title: '真正跑通商业闭环的两个前提' }}
        leftTerms={[
          { label: '常压良率', sublabel: '产线直通率 > 85%', revealFrame: 0 },
          { label: '正向现金流', sublabel: '脱离补贴可自转', revealFrame: 10 },
        ]}
        resultTerm={{ label: '真实护城河', sublabel: '穿越周期的交付力', revealFrame: 20 }}
        takeaway="不看实验室峰值海报，只看良率与现金流。"
      />
    );
  }

  if (frame === 220) {
    return (
      <ShuffleCardsShot
        shotId="S22_SHUFFLE"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'RESHAPE', title: '旧护城河失效后的行业格局重排' }}
        oldCards={['信息差壁垒', '渠道压货', '补贴换量', '概念包装']}
        winner={{ badge: 'NEW WINNER', title: '硬核证据与交付效率', subtitle: '透明时代唯一能长期沉淀的资产' }}
        revealWinnerFrame={10}
      />
    );
  }
  if (frame === 230) {
    return (
      <ShowcaseWallShot
        shotId="S23_SHOWCASE"
        role="mechanism_canvas"
        duration={180}
        header={{ title: '开场展示墙' }}
        tiles={[
          { label: '年报披露', tag: 'PDF' },
          { label: '财报会议', tag: 'CALL' },
          { label: '海关数据', tag: 'DATA' },
          { label: '产线调研', tag: 'FIELD' },
          { label: '渠道访谈', tag: 'TALK' },
          { label: '监管问询', tag: 'FILE' },
          { label: '同行对标', tag: 'COMP' },
          { label: '历史复盘', tag: 'LOG' },
        ]}
        headline="八组原始信源交叉核验"
        subheadline="剥离公关修辞还原全貌"
      />
    );
  }
  if (frame === 240) {
    return (
      <SlideWallShot
        shotId="S24_SLIDEWALL"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'CASES', title: '高频样本横向巡览与聚焦' }}
        wallItems={[
          { title: '样本 A', metric: '+42%' },
          { title: '样本 B', metric: '+68%' },
          { title: '样本 C', metric: '-19%' },
          { title: '样本 D', metric: '+85%' },
        ]}
        spotlight={{ tag: '焦点样本', title: '资本开支增速创三年新高', metric: 'CAPEX +68.4%', revealFrame: 0 }}
      />
    );
  }
  if (frame === 250) {
    return (
      <ChatWallShot
        shotId="S25_CHATWALL"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'FEEDBACK', title: '一线真实声音与核心反馈' }}
        messages={[
          { sender: '经销商', text: '二季度压货明显比去年重' },
          { sender: '产线主管', text: '夜班排产连续两周减半' },
          { sender: '研究员', text: '重点看经营性现金流净额' },
          { sender: '海外买手', text: '欧洲仓直发压到两周内' },
        ]}
        featured={{ tag: '核心证言', sender: '供应链负责人', text: '决定生死的不是参数，而是常压量产良率。', revealFrame: 0 }}
      />
    );
  }
  if (frame === 260) {
    return (
      <GlyphCutShot
        shotId="S26_GLYPHCUT"
        role="mechanism_canvas"
        duration={180}
        header={{ title: '破题开窗' }}
        glyph="破"
        kicker="EVENT · KEYWORD"
        caption="击穿表面繁荣直指底层账本"
      />
    );
  }
  if (frame === 270) {
    return (
      <GlitchTitleShot
        shotId="S27_GLITCH"
        role="mechanism_canvas"
        duration={180}
        header={{ title: '故障标题' }}
        signalKicker=">> SIGNAL · ALERT"
        headline="大洗牌"
        subheadline="旧逻辑失效，新周期正式开启"
      />
    );
  }
  if (frame === 280) {
    return (
      <FilmLeakShot
        shotId="S28_LEAK"
        role="mechanism_canvas"
        duration={180}
        header={{ title: '胶片情绪卡' }}
        reelLabel="REEL 07 · CHAPTER IV"
        headline="时间会过滤掉所有噪音"
        subheadline="Only verified facts survive."
      />
    );
  }
  if (frame === 290) {
    return (
      <EvidenceMetricShot
        shotId="S29_EVMETRIC"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'METRIC', title: '公开平台核心数据核验' }}
        platform="公开财报"
        value={14.6}
        decimals={1}
        unit="亿元"
        caption="单季度经营性现金流净流出"
        deltaBadge="↑ 同比扩大 38%"
        sourceFootnote="ANNUAL REPORT 2026 P.42"
      />
    );
  }
  if (frame === 300) {
    return (
      <LoupeZoomShot
        shotId="S30_LOUPE"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'INSPECT', title: '财报附注两处异常细节' }}
        windowTitle="2026 年度报告 · 财务附注"
        stops={[
          { title: '应收账款激增', detail: '账期超过一年的应收款项同比翻倍', xPct: 38, yPct: 44 },
          { title: '研发资本化抬高', detail: '部分常规维护支出计入无形资产', xPct: 62, yPct: 72 },
        ]}
        switchFrame={0}
      />
    );
  }
  if (frame === 310) {
    return (
      <PhoneCastShot
        shotId="S31_PHONECAST"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'MOBILE', title: '热搜背后被忽略的关键细节' }}
        appName="事件速览"
        screenLines={['热搜第一转发破百万', '原文附注被截图裁掉', '官方悄然修改了措辞']}
        popCard={{ badge: 'KEY DETAIL', title: '被裁掉的那一行附注', detail: '仅在 60°C 恒温箱条件下成立', revealFrame: 0 }}
      />
    );
  }
  if (frame === 320) {
    return (
      <GrowZoomShot
        shotId="S32_GROW"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'DRILL DOWN', title: '从总览切入核心细节' }}
        summaryRows={['阶段一 · 试水', '阶段二 · 关键拐点', '阶段三 · 洗牌']}
        detailCard={{ tag: 'STAGE 02', heading: '为什么拐点发生在二季度', body: '渠道备货周期与终端消费出现剪刀差。', expandFrame: 0 }}
      />
    );
  }
  if (frame === 330) {
    return (
      <PromptTypeShot
        shotId="S33_PROMPT"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'PROMPT', title: '标准化交叉核查指令' }}
        fileName="fact-check.brief"
        promptText="提取最近三年年报的经营性现金流与存货周转天数。"
        sendFrame={10}
      />
    );
  }
  if (frame === 340) {
    return (
      <InspectorPanelShot
        shotId="S34_INSPECTOR"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'PARAMS', title: '三个核心变量如何撬动利润' }}
        targetTitle="整包净利率"
        targetMetric="由 6.2% 跃升至 18.5%"
        params={[
          { label: '产线良率', fromPct: 48, toPct: 88, valueLabel: '88%' },
          { label: 'BOM 成本', fromPct: 82, toPct: 38, valueLabel: '-34%' },
          { label: '产能利用', fromPct: 52, toPct: 91, valueLabel: '91%' },
        ]}
      />
    );
  }
  if (frame === 350) {
    return (
      <RulerChapterShot
        shotId="S35_RULER"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'CHAPTER', title: '全片拆解进度定位' }}
        chapters={['01 现象起底', '02 账本真相', '03 行业格局', '04 终局判断']}
        activeIndex={1}
        summary="剥离公关口径后，我们把最近四个季度的现金流明细逐行核对。"
      />
    );
  }
  if (frame === 360) {
    return (
      <CardGlitchDemoShot
        shotId="S36_BREAK"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'AUDIT', title: '常见误区逐项点名纠正' }}
        cardText="单一峰值海报"
        faultLabels={['口径偷换', '样本失真', '忽略前提']}
        restoreFrame={10}
      />
    );
  }
  if (frame === 370) {
    return (
      <TextSwapShot
        shotId="S37_SWAP"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'REWRITE', title: '把隐去的前提补全回来' }}
        beforeText="续航破千"
        afterText="仅限实验室恒温单体样品"
        swapFrame={0}
      />
    );
  }
  if (frame === 380) {
    return (
      <BoardingPassShot
        shotId="S38_PASS"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'MIGRATION', title: '从内卷红海迈向全球履约' }}
        fromLabel="国内价格战"
        toLabel="全球直营仓"
        passTitle="供应链出海升级"
        passSubtitle="只换交付网络，毛利直接翻倍"
        flightCode="SJ 2026"
        gate="A08"
      />
    );
  }
  if (frame === 390) {
    return (
      <LuggageTagShot
        shotId="S39_LUGGAGE"
        role="mechanism_canvas"
        duration={180}
        header={{ eyebrow: 'TAGS', title: '必须盯紧的三张底牌' }}
        tags={[
          { code: 'TAG · 01', title: '常压良率', detail: '脱离高压夹具稳超 85%', revealFrame: 0 },
          { code: 'TAG · 02', title: '正向现金流', detail: '剔除补贴后自我造血', revealFrame: 0 },
          { code: 'TAG · 03', title: '实车交付', detail: '以目录与拆测为准', revealFrame: 0 },
        ]}
      />
    );
  }
  if (frame === 400) {
    return (
      <DynamicIslandShot
        shotId="S40_ISLAND"
        role="mechanism_canvas"
        duration={180}
        header={{ title: '关注事件' }}
        islandTitle="关注事件 SHIJIAN"
        islandSubtitle="用硬核证据拆解每一个大事件"
      />
    );
  }

  return (
    <BrandSignOutroShot
      shotId="S41_SIGN"
      role="mechanism_canvas"
      duration={180}
      header={{ title: '片尾签名' }}
      brandName="事件"
      tagline="只看硬核证据，不听情绪噪音"
    />
  );
};

export const RemotionRoot: React.FC = () => (
  <Composition
    id="Main"
    component={ArchetypeShowcase}
    durationInFrames={420}
    fps={30}
    width={1920}
    height={1080}
  />
);
`;
    fs.writeFileSync(path.join(srcDir, 'Root.tsx'), rootCode, 'utf8');

    const res = await renderEpisodeQaStills(topicDir, {
      compositionId: 'Main',
      concurrency: 2,
      hfAudit: true,
      targets: Array.from({ length: 41 }, (_, i) => ({
        name: `a${String(i + 1).padStart(2, '0')}.png`,
        frame: (i + 1) * 10,
        auditOnly: true,
      })),
    });

    assert.ok(res.hfLayoutReport);
    assert.equal(res.hfLayoutReport.auditedFrameCount, 41);
    assert.deepEqual(
      res.hfLayoutReport.blockers,
      [],
      `四十一大母版不应有任何 DOM 几何阻断，实际：${JSON.stringify(res.hfLayoutReport.blockers, null, 2)}`,
    );
    assert.equal(res.ok, true);
  } finally {
    fs.rmSync(topicDir, { recursive: true, force: true });
  }
});
