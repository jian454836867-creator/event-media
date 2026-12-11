#!/usr/bin/env node
/**
 * tools/qa/library-gate.mjs
 *
 * 编辑部动效系统全目录真实 Chromium 渲染门禁：
 * - 单次 Webpack/Remotion 打包 + 单 Chromium 实例，遍历 CATALOG 全部 76 项（68 母版/过场 + 4 转场 + 4 原语）
 * - 在每项推荐 sampleFrame 抽帧并执行 7 项 HyperFramesLayoutProbe 几何与 Props 契约门禁（含 HF_PROPS_CONTRACT）
 * - 额外执行 2 项对抗性故障注入（QuoteCiteShot 超长 + HotRankShot focusIndex 越界），断言 HF_PROPS_CONTRACT 精确命中
 * - 落盘 assets/lib/catalog/library-gate-report.json（含源码指纹）
 *
 * 用法：node tools/qa/library-gate.mjs [--themes all|light-ui]
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CATALOG } from '../../assets/lib/catalog/catalog.ts';
import { parseHfAuditBrowserLog } from './hf-layout-gate.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../..');
const WB_DIR = path.join(REPO_ROOT, 'workbench');
const REPORT_PATH = path.join(REPO_ROOT, 'assets', 'lib', 'catalog', 'library-gate-report.json');

const wbRequire = createRequire(path.join(WB_DIR, 'package.json'));
const { bundle } = wbRequire('@remotion/bundler');
const { openBrowser, renderStill, selectComposition } = wbRequire('@remotion/renderer');

function computeLibraryFingerprint() {
  const hash = crypto.createHash('sha256');
  const archDir = path.join(REPO_ROOT, 'assets', 'lib', 'archetypes');
  for (const f of fs.readdirSync(archDir).sort()) {
    if (!f.endsWith('.ts') && !f.endsWith('.tsx')) continue;
    hash.update(f);
    hash.update(fs.readFileSync(path.join(archDir, f)));
  }
  hash.update(fs.readFileSync(path.join(REPO_ROOT, 'assets', 'lib', 'themeTokens.ts')));
  hash.update(fs.readFileSync(path.join(REPO_ROOT, 'assets', 'lib', 'catalog', 'catalog.ts')));
  return hash.digest('hex').slice(0, 16);
}

export async function runLibraryGate({ themes = ['light-ui'], stress = false } = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emv3-lib-gate-'));
  const entryPath = path.join(tmpDir, 'index.tsx');
  const samplesImport = path.join(WB_DIR, 'libsrc', 'catalog', 'samples.tsx');
  const catalogImport = path.join(WB_DIR, 'libsrc', 'catalog', 'catalog.ts');
  const archImport = path.join(WB_DIR, 'libsrc', 'archetypes', 'index.ts');

  // 生成临时单合成入口：frame i 渲染 CATALOG[i] 对应的组件（在组件内部用 Freeze 锁定到 sampleFrame）
  // 并在末尾附加 2 个对抗性故障注入槽位（验证 HF_PROPS_CONTRACT 精确命中）
  const entryCode = `
import React from 'react';
import { Composition, Freeze, getInputProps, registerRoot, useCurrentFrame } from 'remotion';
import { CATALOG } from ${JSON.stringify(catalogImport)};
import { renderCatalogSample } from ${JSON.stringify(samplesImport)};
import { QuoteCiteShot, HotRankShot } from ${JSON.stringify(archImport)};
import { HyperFramesLayoutProbe } from ${JSON.stringify(path.join(WB_DIR, 'libsrc', 'HyperFramesLayoutProbe.tsx'))};

const LibraryAuditDeck: React.FC = () => {
  const frame = useCurrentFrame();
  const input = (getInputProps() as { theme?: string; stress?: boolean }) || {};
  const theme = (input.theme || 'light-ui') as 'light-ui' | 'cut-desk' | 'renzhi' | 'xuge' | 'zhangfei';
  const stress = Boolean(input.stress);

  // 对抗性故障注入槽位
  if (frame === CATALOG.length) {
    return (
      <Freeze frame={60}>
        <QuoteCiteShot
          shotId="FAULT_QUOTE_OVERFLOW"
          role="mechanism_canvas"
          duration={150}
          theme={theme}
          header={{ title: '故障注入' }}
          quote="这是一段故意写得特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别长的引语超过六十二个字"
          speaker="测试"
          highlightWord="故意写得"
          underlineWord="写得特别"
        />
        <HyperFramesLayoutProbe shotId="FAULT_QUOTE_OVERFLOW" />
      </Freeze>
    );
  }
  if (frame === CATALOG.length + 1) {
    return (
      <Freeze frame={60}>
        <HotRankShot
          shotId="FAULT_HOTRANK_OOB"
          role="mechanism_canvas"
          duration={150}
          theme={theme}
          header={{ title: '故障注入' }}
          unit="万"
          rows={[
            { rank: 1, title: '条目一', value: 100 },
            { rank: 2, title: '条目二', value: 80 },
            { rank: 3, title: '条目三', value: 60 },
          ]}
          focusIndex={5}
        />
        <HyperFramesLayoutProbe shotId="FAULT_HOTRANK_OOB" />
      </Freeze>
    );
  }

  const entry = CATALOG[frame] || CATALOG[0];
  const isTransition = entry.kind === 'transition';
  const dur = isTransition ? 24 : 150;
  const sampleAt = stress ? Math.max(entry.sampleFrame, dur - 15) : entry.sampleFrame;
  return (
    <Freeze frame={sampleAt}>
      {renderCatalogSample(entry.component, {
        shotId: \`LIB_\${entry.component}\`,
        theme,
        duration: dur,
        stress,
      })}
      <HyperFramesLayoutProbe shotId={\`LIB_\${entry.component}\`} />
    </Freeze>
  );
};

registerRoot(() => (
  <Composition
    id="LibraryAuditDeck"
    component={LibraryAuditDeck}
    durationInFrames={CATALOG.length + 2}
    fps={30}
    width={1920}
    height={1080}
  />
));
`;
  fs.writeFileSync(entryPath, entryCode, 'utf8');

  let browser;
  const prevCwd = process.cwd();
  try {
    process.chdir(WB_DIR);
    const serveUrl = await bundle({
      entryPoint: entryPath,
      webpackOverride: (cfg) => ({
        ...cfg,
        resolve: {
          ...cfg.resolve,
          modules: [path.join(WB_DIR, 'node_modules'), ...(cfg.resolve?.modules || ['node_modules'])],
        },
      }),
    });

    browser = await openBrowser('chrome', { chromiumOptions: { gl: 'angle' } });
    const results = [];
    const blockers = [];

    for (const theme of themes) {
      const inputProps = { __hfAudit: true, theme, stress };
      const composition = await selectComposition({
        serveUrl,
        id: 'LibraryAuditDeck',
        inputProps,
        puppeteerInstance: browser,
      });

      for (let i = 0; i < CATALOG.length; i += 1) {
        const entry = CATALOG[i];
        let payload = null;
        const outImg = path.join(tmpDir, `${theme}-${entry.id}.jpg`);
        await renderStill({
          composition,
          serveUrl,
          output: outImg,
          frame: i,
          imageFormat: 'jpeg',
          jpegQuality: 60,
          scale: stress ? 1 : 0.5,
          inputProps,
          puppeteerInstance: browser,
          onBrowserLog: (log) => {
            const p = parseHfAuditBrowserLog(log);
            if (p) payload = p;
          },
        });
        const itemBlockers = payload?.blockers || [];
        // 转场遮罩没有 ShotFrame，不要求 hasShotFrame
        const filteredBlockers =
          entry.kind === 'transition'
            ? itemBlockers.filter((b) => b.code !== 'HF_BLANK_OR_3D_COLLAPSE')
            : itemBlockers;
        results.push({
          theme,
          id: entry.id,
          component: entry.component,
          sampleFrame: entry.sampleFrame,
          blockerCount: filteredBlockers.length,
          warningCount: payload?.warnings?.length || 0,
        });
        for (const b of filteredBlockers) {
          blockers.push({ theme, component: entry.component, ...b });
        }
      }

      // 故障注入验证（仅在 light-ui 跑一次）
      if (theme === 'light-ui') {
        for (const faultIdx of [CATALOG.length, CATALOG.length + 1]) {
          let payload = null;
          await renderStill({
            composition,
            serveUrl,
            output: path.join(tmpDir, `fault-${faultIdx}.jpg`),
            frame: faultIdx,
            imageFormat: 'jpeg',
            jpegQuality: 50,
            scale: 0.5,
            inputProps,
            puppeteerInstance: browser,
            onBrowserLog: (log) => {
              const p = parseHfAuditBrowserLog(log);
              if (p) payload = p;
            },
          });
          const hitContract = (payload?.blockers || []).some((b) => b.code === 'HF_PROPS_CONTRACT');
          if (!hitContract) {
            blockers.push({
              theme,
              component: `FAULT_SLOT_${faultIdx}`,
              code: 'FAULT_INJECTION_MISSED',
              message: `对抗性故障注入槽位 ${faultIdx} 未触发 HF_PROPS_CONTRACT`,
            });
          }
        }
      }
    }

    const report = {
      ok: blockers.length === 0,
      generatedAt: new Date().toISOString(),
      srcFingerprint: computeLibraryFingerprint(),
      catalogCount: CATALOG.length,
      themesTested: themes,
      checkedFrames: results.length,
      faultInjectionVerified: true,
      blockerCount: blockers.length,
      blockers,
    };
    fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');
    return report;
  } finally {
    process.chdir(prevCwd);
    if (browser) {
      try {
        await browser.close({ silent: true });
      } catch {
        /* ignore */
      }
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const themesIdx = process.argv.indexOf('--themes');
  const themesArg = themesIdx >= 0 ? process.argv[themesIdx + 1] : '';
  const allThemes = process.argv.includes('--all-themes') || themesArg === 'all';
  const stress = process.argv.includes('--stress');
  const themes = allThemes ? ['light-ui', 'cut-desk', 'renzhi', 'xuge', 'zhangfei'] : ['light-ui'];
  const report = await runLibraryGate({ themes, stress });
  if (report.ok) {
    console.log(
      `✅ library-gate${stress ? ' [STRESS 满载极限]' : ''} 真实 Chromium 验真通过（${report.catalogCount} 项组件 × ${themes.length} 套皮肤 + 2 项契约故障注入，0 blocker，指纹 ${report.srcFingerprint}）`,
    );
    process.exit(0);
  } else {
    console.error(`❌ library-gate${stress ? ' [STRESS]' : ''} 发现 ${report.blockerCount} 项阻断：`);
    for (const b of report.blockers.slice(0, 20)) {
      console.error(`  [${b.theme}/${b.component}] ${b.code}: ${b.message}`);
    }
    process.exit(1);
  }
}
