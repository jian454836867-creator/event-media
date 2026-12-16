#!/usr/bin/env node
/**
 * tools/qa/check-shot.mjs
 *
 * 30ms single-shot offline TypeScript AST + CJK/ASCII box-model height pre-checker
 * for the <= 20% custom motion shots.
 * Shifts HyperFrames 7-gate failures left to write-time (before Chromium bundling).
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const requireFromWorkbench = createRequire(path.join(REPO_ROOT, 'workbench', 'package.json'));
const ts = requireFromWorkbench('typescript');

export const SAFE_BOTTOM_Y = 1080 - 176; // 904px @ 1080p

/**
 * Offline CJK/ASCII line-wrapping box-model height estimator.
 * CJK full-width glyph ~= 1.0em, ASCII/digits ~= 0.56em.
 */
export function estimateTextBlockHeightPx(
  text,
  { fontSize = 30, lineHeight = 1.35, maxWidth = 800, paddingY = 0 } = {},
) {
  const s = String(text || '');
  if (!s.trim()) return paddingY * 2;
  const paragraphs = s.split(/\r?\n/);
  let totalLines = 0;
  for (const para of paragraphs) {
    if (!para) {
      totalLines += 1;
      continue;
    }
    let widthPx = 0;
    for (const ch of para) {
      const code = ch.codePointAt(0) || 0;
      const isAscii = code < 128;
      widthPx += fontSize * (isAscii ? 0.56 : 1.0);
    }
    totalLines += Math.max(1, Math.ceil(widthPx / Math.max(fontSize, maxWidth)));
  }
  return Math.ceil(totalLines * fontSize * lineHeight + paddingY * 2);
}

function getPropName(prop) {
  if (!prop.name) return '';
  if (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) return prop.name.text;
  return '';
}

function getNumericLiteral(expr) {
  if (!expr) return null;
  if (ts.isNumericLiteral(expr)) return Number(expr.text);
  if (ts.isPrefixUnaryExpression(expr) && expr.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(expr.operand)) {
    return -Number(expr.operand.text);
  }
  return null;
}

function getStringLiteral(expr) {
  if (!expr) return null;
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) return expr.text;
  return null;
}

/**
 * Runs fast AST static & box-model geometry checks on a single custom TSX shot file.
 */
export function checkSingleShotSource(sourceCode, fileName = 'ShotCustom.tsx') {
  const sf = ts.createSourceFile(fileName, sourceCode, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const blockers = [];
  const warnings = [];

  const hasShotFrame = /<ShotFrame\b|<ArchetypeStage\b|<PureEvidenceVideo\b|<EvidenceShot\b/.test(sourceCode);
  if (/data-hf-custom-canvas\b/.test(sourceCode)) {
    blockers.push({
      code: 'CONTRACT_SELF_EXEMPT_BANNED',
      line: 1,
      message: '严禁使用 data-hf-custom-canvas 自授豁免属性绕过布局门禁',
    });
  }

  const lineOf = (node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

  const visit = (node) => {
    // 1. Non-deterministic APIs (Math.random / Date.now / new Date())
    if (ts.isCallExpression(node)) {
      const exprText = node.expression.getText(sf);
      if (exprText === 'Math.random' || exprText === 'Date.now') {
        blockers.push({ code: 'NON_DETERMINISTIC_API', line: lineOf(node), message: `禁止使用非确定性 API: ${exprText}()` });
      }
    }
    if (ts.isNewExpression(node) && node.expression.getText(sf) === 'Date' && (!node.arguments || node.arguments.length === 0)) {
      blockers.push({ code: 'NON_DETERMINISTIC_API', line: lineOf(node), message: '禁止使用无参 new Date()' });
    }

    // 2. Banned slider template
    if (ts.isStringLiteral(node) && /before-after-slider-scrub/i.test(node.text)) {
      blockers.push({ code: 'BANNED_SLIDER_TEMPLATE', line: lineOf(node), message: '永久禁用 before-after-slider-scrub 滑杆拉帘模板' });
    }

    // 3. PureEvidenceVideo must have zero children
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(sf) === 'PureEvidenceVideo') {
      const nonEmptyChildren = node.children.filter((c) => !(ts.isJsxText(c) && !c.text.trim()));
      if (nonEmptyChildren.length > 0) {
        blockers.push({ code: 'PURE_EVIDENCE_OVERLAY', line: lineOf(node), message: 'PureEvidenceVideo 严禁嵌套任何子元素/数据卡' });
      }
    }

    // 4. Inspect inline style objects
    if (ts.isObjectLiteralExpression(node)) {
      const props = new Map();
      for (const p of node.properties) {
        if (ts.isPropertyAssignment(p)) {
          props.set(getPropName(p), p.initializer);
        }
      }

      // 4a. preserve-3d + filter/opacity ban
      const transformStyle = getStringLiteral(props.get('transformStyle'));
      if (transformStyle === 'preserve-3d') {
        if (props.has('filter')) {
          blockers.push({ code: 'PRESERVE_3D_FILTER', line: lineOf(node), message: '严禁对 transformStyle: "preserve-3d" 容器直接挂 filter' });
        }
        const op = getNumericLiteral(props.get('opacity'));
        if (op !== null && op < 1) {
          blockers.push({ code: 'PRESERVE_3D_OPACITY', line: lineOf(node), message: '严禁对 transformStyle: "preserve-3d" 容器直接挂半透明 opacity' });
        }
      }

      // 4b. Font size < 26px ban (except axis-tick >= 20px)
      const fontSize = getNumericLiteral(props.get('fontSize'));
      if (fontSize !== null && fontSize < 26) {
        const surroundingText = node.parent?.parent?.getText(sf) || '';
        const isAxisTick = /axis-tick/.test(surroundingText);
        if (!isAxisTick || fontSize < 20) {
          blockers.push({
            code: 'HF_FONT_TOO_SMALL',
            line: lineOf(node),
            message: `静态字号 fontSize=${fontSize}px 低于红线（正文须 >= 26px，推荐使用 <HfText>）`,
          });
        }
      }

      // 4c. Static transform scale > 1.15
      const transformStr = getStringLiteral(props.get('transform'));
      if (transformStr) {
        const m = transformStr.match(/scale\(\s*([0-9.]+)\s*\)/);
        if (m && Number(m[1]) > 1.151) {
          blockers.push({
            code: 'HF_TEXT_OVERSCALE',
            line: lineOf(node),
            message: `静态缩放 scale(${m[1]}) 超过 1.15 红线`,
          });
        }
      }

      // 4d. Raw absolute coordinate stacking without ShotFrame
      const pos = getStringLiteral(props.get('position'));
      if (pos === 'absolute' && !hasShotFrame) {
        const topVal = getNumericLiteral(props.get('top'));
        const leftVal = getNumericLiteral(props.get('left'));
        if (topVal !== null && leftVal !== null) {
          blockers.push({
            code: 'RAW_ABSOLUTE_STACKING',
            line: lineOf(node),
            message: '主内容区禁止脱离 <ShotFrame> 手写裸 position: absolute + top/left 堆叠',
          });
        }
      }

      // 4e. Static bottom < 176 collision check
      const bottomVal = getNumericLiteral(props.get('bottom'));
      if (bottomVal !== null && bottomVal > 0 && bottomVal < 176 && pos === 'absolute') {
        const ctx = node.parent?.parent?.getText(sf) || '';
        if (!/SourceCredit|NarrationCaption|ChannelBadge|data-hf-overlay/.test(ctx)) {
          warnings.push({
            code: 'BOTTOM_SAFEZONE_RISK',
            line: lineOf(node),
            message: `绝对定位 bottom=${bottomVal}px < 176px，存在压字幕/信源角标风险`,
          });
        }
      }

      // 4f. Offline box-model height collision estimate for static top + height/text
      const topVal = getNumericLiteral(props.get('top'));
      const heightVal = getNumericLiteral(props.get('height'));
      if (topVal !== null && heightVal !== null && topVal + heightVal > SAFE_BOTTOM_Y) {
        blockers.push({
          code: 'HF_SAFEZONE_COLLISION',
          line: lineOf(node),
          message: `静态盒模型底沿 top(${topVal}) + height(${heightVal}) = ${topVal + heightVal}px > 安全底线 ${SAFE_BOTTOM_Y}px`,
        });
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sf);

  return {
    ok: blockers.length === 0,
    fileName,
    blockers,
    warnings,
  };
}

export function checkSingleShotFile(filePath) {
  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) {
    return {
      ok: false,
      fileName: abs,
      blockers: [{ code: 'FILE_NOT_FOUND', line: 0, message: `文件不存在: ${abs}` }],
      warnings: [],
    };
  }
  const code = fs.readFileSync(abs, 'utf8');
  return checkSingleShotSource(code, path.basename(abs));
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const shotIdx = process.argv.indexOf('--shot');
  const shotPath = shotIdx >= 0 ? process.argv[shotIdx + 1] : process.argv[2];
  if (!shotPath) {
    console.error('用法：node tools/qa/check-shot.mjs --shot <path/to/ShotXX.tsx>');
    process.exit(2);
  }
  const t0 = Date.now();
  const res = checkSingleShotFile(shotPath);
  const dt = Date.now() - t0;
  if (res.ok) {
    console.log(`✅ check-shot 通过（${res.fileName}，耗时 ${dt}ms，0 blocker，${res.warnings.length} warning）`);
    process.exit(0);
  } else {
    console.error(`❌ check-shot 拦截 ${res.blockers.length} 项阻断（${res.fileName}，耗时 ${dt}ms）：`);
    for (const b of res.blockers) {
      console.error(`  L${b.line} [${b.code}] ${b.message}`);
    }
    process.exit(1);
  }
}
