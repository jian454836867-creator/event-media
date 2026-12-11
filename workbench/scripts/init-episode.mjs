#!/usr/bin/env node
/**
 * workbench/scripts/init-episode.mjs
 *
 * 标准化单集 Remotion 工程初始化脚手架（零 node_modules，幂等安全）：
 * 1) 初始化 工程/{src,src/shots,src/lib,src/lib/helpers,public/{raw,broll,evidence,narration,audio/sfx,audio/bgm}}
 * 2) 写入最小化的 package.json / remotion.config.ts / tsconfig.json / src/index.ts / src/Root.tsx（已存在不覆盖，除非 --force）
 * 3) 自动按白名单拷贝 assets/lib/ 组件与 helpers/ 纯函数（自动剔除依赖 three 的 FlatPanel.tsx / helpers/camera.tsx 与 vitest 的 helpers/__tests__/）
 *
 * 用法：
 *   node workbench/scripts/init-episode.mjs "项目输出/<编号>" [--force]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isJunkFile, readdirClean } from '../../tools/shared/fs-clean.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../..');
const ASSETS_LIB_DIR = path.join(REPO_ROOT, 'assets', 'lib');

/** 严禁拷入单集零依赖工程的底座文件/目录黑名单（依赖 three、vitest 或工作台样例） */
export const EXCLUDED_LIB_ENTRIES = new Set(['FlatPanel.tsx', 'camera.tsx', '__tests__', 'samples.tsx']);

function writeIfMissing(filePath, content, force = false) {
  if (!force && fs.existsSync(filePath)) return false;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
  return true;
}

function copyWhitelistedLib(srcDir, dstDir, copied) {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(dstDir, { recursive: true });
  for (const ent of readdirClean(srcDir, { withFileTypes: true })) {
    if (ent.name.startsWith('.') || isJunkFile(ent.name)) continue;
    if (EXCLUDED_LIB_ENTRIES.has(ent.name)) continue;
    const srcPath = path.join(srcDir, ent.name);
    const dstPath = path.join(dstDir, ent.name);
    if (ent.isDirectory()) {
      copyWhitelistedLib(srcPath, dstPath, copied);
    } else if (
      ent.isFile() &&
      /\.(ts|tsx|css|ttf|woff2?|otf|mp4|png|svg)$/i.test(ent.name) &&
      !/\.test\.tsx?$/i.test(ent.name)
    ) {
      fs.copyFileSync(srcPath, dstPath);
      copied.push(path.relative(dstDir, dstPath));
    }
  }
}

function findRogueLibCopiesInSrc(srcDir, assetsLibDir) {
  if (!fs.existsSync(srcDir) || !fs.existsSync(assetsLibDir)) return [];
  const canonical = new Set(
    readdirClean(assetsLibDir, { withFileTypes: true })
      .filter((e) => e.isFile() && /\.(ts|tsx)$/i.test(e.name) && !/\.test\.tsx?$/i.test(e.name))
      .map((e) => e.name),
  );
  const rogue = [];
  const walk = (dir) => {
    for (const ent of readdirClean(dir, { withFileTypes: true })) {
      if (ent.name.startsWith('.') || ent.name === 'node_modules' || isJunkFile(ent.name)) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (dir === srcDir && (ent.name === 'lib' || ent.name === 'helpers')) continue;
        walk(full);
      } else if (ent.isFile() && canonical.has(ent.name)) {
        rogue.push(path.relative(srcDir, full));
      }
    }
  };
  walk(srcDir);
  return rogue;
}

/**
 * 幂等刷新存量单集 工程/src/lib/ 白名单底座组件，并检测根目录野生副本
 */
export function syncEpisodeLib(topicDir, { assetsLibDir = ASSETS_LIB_DIR } = {}) {
  const absTopic = path.resolve(topicDir);
  if (!fs.existsSync(absTopic)) {
    throw new Error(`选题目录不存在：${absTopic}`);
  }
  const projectDir = path.join(absTopic, '工程');
  const srcDir = path.join(projectDir, 'src');
  const libDstDir = path.join(srcDir, 'lib');
  fs.mkdirSync(path.join(libDstDir, 'helpers'), { recursive: true });

  const copiedLib = [];
  copyWhitelistedLib(assetsLibDir, libDstDir, copiedLib);
  for (const banned of [
    path.join(libDstDir, 'FlatPanel.tsx'),
    path.join(libDstDir, 'helpers', 'camera.tsx'),
    path.join(libDstDir, 'helpers', '__tests__'),
    path.join(libDstDir, 'catalog', 'samples.tsx'),
  ]) {
    if (fs.existsSync(banned)) {
      fs.rmSync(banned, { recursive: true, force: true });
    }
  }
  const rogueLibCopies = findRogueLibCopiesInSrc(srcDir, assetsLibDir);
  return {
    ok: true,
    mode: 'sync-lib',
    topicDir: absTopic,
    projectDir,
    copiedLibCount: copiedLib.length,
    rogueLibCopies,
  };
}

export function initEpisodeProject(topicDir, { force = false, assetsLibDir = ASSETS_LIB_DIR } = {}) {
  const absTopic = path.resolve(topicDir);
  if (!fs.existsSync(absTopic)) {
    throw new Error(`选题目录不存在：${absTopic}`);
  }
  const projectDir = path.join(absTopic, '工程');
  const srcDir = path.join(projectDir, 'src');
  const libDstDir = path.join(srcDir, 'lib');

  const dirsToEnsure = [
    path.join(srcDir, 'shots'),
    path.join(libDstDir, 'helpers'),
    path.join(projectDir, 'public', 'raw'),
    path.join(projectDir, 'public', 'broll'),
    path.join(projectDir, 'public', 'evidence'),
    path.join(projectDir, 'public', 'narration'),
    path.join(projectDir, 'public', 'audio', 'sfx'),
    path.join(projectDir, 'public', 'audio', 'bgm'),
  ];
  for (const d of dirsToEnsure) fs.mkdirSync(d, { recursive: true });

  const topicName = path.basename(absTopic);
  const createdFiles = [];

  if (
    writeIfMissing(
      path.join(projectDir, 'package.json'),
      JSON.stringify(
        {
          name: `episode-${topicName.toLowerCase().replace(/[^a-z0-9-]+/g, '-')}`,
          private: true,
          version: '0.1.0',
          type: 'module',
          note: '零独立 node_modules 工程，统一复用底座 workbench/node_modules，使用 node tools/qa/verify-episode.mjs 校验。',
        },
        null,
        2,
      ) + '\n',
      force,
    )
  ) {
    createdFiles.push('工程/package.json');
  }

  if (
    writeIfMissing(
      path.join(projectDir, 'remotion.config.ts'),
      `import { Config } from '@remotion/cli/config';\n\nConfig.setVideoImageFormat('jpeg');\nConfig.setOverwriteOutput(true);\n`,
      force,
    )
  ) {
    createdFiles.push('工程/remotion.config.ts');
  }

  if (
    writeIfMissing(
      path.join(projectDir, 'tsconfig.json'),
      JSON.stringify(
        {
          compilerOptions: {
            target: 'ES2022',
            lib: ['ES2022', 'DOM', 'DOM.Iterable'],
            module: 'ESNext',
            moduleResolution: 'bundler',
            allowImportingTsExtensions: true,
            resolveJsonModule: true,
            esModuleInterop: true,
            isolatedModules: true,
            jsx: 'react-jsx',
            strict: true,
            skipLibCheck: true,
            noEmit: true,
          },
          include: ['src/**/*.ts', 'src/**/*.tsx'],
        },
        null,
        2,
      ) + '\n',
      force,
    )
  ) {
    createdFiles.push('工程/tsconfig.json');
  }

  if (
    writeIfMissing(
      path.join(srcDir, 'index.ts'),
      `import { registerRoot } from 'remotion';\nimport { RemotionRoot } from './Root';\n\nregisterRoot(RemotionRoot);\n`,
      force,
    )
  ) {
    createdFiles.push('工程/src/index.ts');
  }

  if (
    writeIfMissing(
      path.join(srcDir, 'Root.tsx'),
      `import React from 'react';\nimport { Composition } from 'remotion';\n\nconst PlaceholderMain: React.FC = () => (\n  <div style={{ width: '100%', height: '100%', background: '#0B0D12', color: '#F5F7FA', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 48 }}>\n    ${topicName}\n  </div>\n);\n\nexport const RemotionRoot: React.FC = () => (\n  <Composition\n    id="Main"\n    component={PlaceholderMain}\n    durationInFrames={300}\n    fps={30}\n    width={1920}\n    height={1080}\n  />\n);\n`,
      force,
    )
  ) {
    createdFiles.push('工程/src/Root.tsx');
  }

  const copiedLib = [];
  copyWhitelistedLib(assetsLibDir, libDstDir, copiedLib);

  // 确保黑名单文件即便此前手工误拷也能被自动清理
  for (const banned of [
    path.join(libDstDir, 'FlatPanel.tsx'),
    path.join(libDstDir, 'helpers', 'camera.tsx'),
    path.join(libDstDir, 'helpers', '__tests__'),
    path.join(libDstDir, 'catalog', 'samples.tsx'),
  ]) {
    if (fs.existsSync(banned)) {
      fs.rmSync(banned, { recursive: true, force: true });
    }
  }

  const rogueLibCopies = findRogueLibCopiesInSrc(srcDir, assetsLibDir);
  return {
    ok: true,
    topicDir: absTopic,
    projectDir,
    createdFiles,
    copiedLibCount: copiedLib.length,
    rogueLibCopies,
  };
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const argv = process.argv.slice(2);
  const force = argv.includes('--force');
  const syncLibOnly = argv.includes('--sync-lib');
  let target = '';
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--topic' && argv[i + 1]) target = argv[++i];
    else if (!argv[i].startsWith('--') && !target) target = argv[i];
  }
  if (!target) {
    console.error('用法：node workbench/scripts/init-episode.mjs "项目输出/<编号>" [--force] [--sync-lib]');
    process.exit(2);
  }
  const resolved = fs.existsSync(path.resolve(target))
    ? path.resolve(target)
    : path.join(REPO_ROOT, '项目输出', target);
  const res = syncLibOnly ? syncEpisodeLib(resolved) : initEpisodeProject(resolved, { force });
  console.log(JSON.stringify(res, null, 2));
}
