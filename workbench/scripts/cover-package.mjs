/**
 * event-media-v3 8 平台发布交付包生成、硬校验与落盘工具（单一事实源）
 * 融合 8 平台独立封面制作器标准接口（交付包/package.json）+ 全平台中文标题/封面花字硬校验 +
 * 3 风格（cinema / surreal / macro）× 3 画幅（3:4 / 9:16 / 16:9）双语封面底图生图提示词扩写与落盘 +
 * 公众号文章.md + YouTube SRT/章节联动。
 *
 * 8 大平台（全平台标题、正文与封面 5 行花字统一使用中文，含 YouTube）：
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
  { id: 'douyin', dir: '抖音', name: '抖音', defaultRatios: ['9:16'], titleMax: 30, needChapters: false, needArticle: false, needFirstComment: true },
  { id: 'xiaohongshu', dir: '小红书', name: '小红书', defaultRatios: ['3:4'], titleMax: 20, needChapters: false, needArticle: false, needFirstComment: true },
  { id: 'shipinhao', dir: '视频号', name: '视频号', defaultRatios: ['3:4', '9:16'], titleMax: 30, needChapters: false, needArticle: false, needFirstComment: true },
  { id: 'bilibili', dir: 'B站', name: 'B站', defaultRatios: ['16:9'], titleMax: 40, needChapters: true, needArticle: false, needFirstComment: true },
  { id: 'gongzhonghao', dir: '公众号', name: '公众号', defaultRatios: ['16:9'], titleMax: 30, needChapters: false, needArticle: true, needFirstComment: false },
  { id: 'toutiao', dir: '今日头条', name: '今日头条', defaultRatios: ['16:9'], titleMax: 30, needChapters: false, needArticle: false, needFirstComment: true },
  { id: 'zhihu', dir: '知乎', name: '知乎', defaultRatios: ['16:9'], titleMax: 40, needChapters: false, needArticle: false, needFirstComment: true },
  { id: 'youtube', dir: 'YouTube', name: 'YouTube', defaultRatios: ['16:9'], titleMax: 100, needChapters: true, needArticle: false, needFirstComment: true },
];

export const PLATFORM_MAP = Object.fromEntries(PLATFORMS.map((p) => [p.id, p]));

export const PROMPT_STYLES = [
  { id: 'cinema', label: '🎬 电影光影感（cinema）' },
  { id: 'surreal', label: '🔥 超现实大片（surreal）' },
  { id: 'macro', label: '✨ 商业微距感（macro）' },
];

export const PROMPT_RATIOS = [
  { id: '3:4', label: '① 3:4 竖版生图词（上空下实，重心偏下）' },
  { id: '9:16', label: '② 9:16 全屏竖版生图词（重心下三分之一）' },
  { id: '16:9', label: '③ 16:9 横屏生图词（左空右实，重心偏右）' },
];

export const COVER_TEXT_REQUIRED_FIELDS = ['kicker', 'bigNum', 'line1', 'line2', 'subTitle'];
export const COVER_TEXT_CHINESE_FIELDS = ['kicker', 'line1', 'line2', 'subTitle'];

const CJK_RE = /[\u4e00-\u9fff]/;
const EN_ALPHA_RE = /[A-Za-z]{3,}/;

export const DEFAULT_DISCLAIMER =
  '免责声明：本期内容基于公开官方文档、学术论文及脱敏演示资料整理，仅供技术交流与信息参考，不构成任何商业、投资或合规背书。';

export function cleanBasePromptMeta(raw, isEnglish) {
  const txt = String(raw || '').trim();
  if (isEnglish) {
    return txt
      .replace(/\s+for typography/gi, '')
      .replace(/--ar\s+\S+/gi, '')
      .replace(/--stylize\s+\S+/gi, '')
      .trim();
  }
  return txt
    .replace(/前中后三层丰富景深/g, '远近三层立体景深')
    .replace(/前中后多层/g, '远近多层')
    .replace(/方便(压大字|压字|排大字|排版)/g, '自然过渡')
    .replace(/供压字/g, '自然过渡')
    .trim();
}

/**
 * 按 3:4 / 9:16 / 16:9 生成三版全铺满非对称构图生图词（保障各平台压字留白区不被主体侵占）
 */
export function buildRatioSpecificPrompt(promptText, targetRatio, isEnglish = false) {
  const baseClean = cleanBasePromptMeta(promptText, isEnglish);
  if (!baseClean) return '';
  if (targetRatio === '16:9') {
    if (isEnglish) {
      const c169 = baseClean
        .replace(/in the sharp midground/gi, 'in the right-side focal zone')
        .replace(/right through the center/gi, 'across the right focal subject')
        .replace(/in the center/gi, 'on the right-third focal point');
      return (
        'Asymmetric right-weighted widescreen composition, visual center of gravity strictly shifted to the right-side focal zone while keeping the left 45% as expansive, unobstructed dark atmospheric bokeh negative space (strictly off-center, never centered): ' +
        c169 +
        ', hero subject anchored distinctly on the right side with clean open dark bokeh across the left'
      );
    }
    const z169 = baseClean
      .replace(/中景/g, '画面偏右侧焦点区')
      .replace(/(桌面|台面|画面)中央/g, '台面偏右侧焦点处')
      .replace(/乌云中心/g, '右侧乌云裂口处')
      .replace(/漩涡中心/g, '右侧漩涡焦点处');
    return (
      '左空右实非对称横向构图，画面视觉重心明确移至右半侧黄金分割焦点区，左半侧近四成画面保持空旷深邃的暗调柔焦散景留白（主体严禁居中摆放）：' +
      z169 +
      '，整体视觉重心稳居画面偏右侧，左半幅纯净深暗开阔无杂物遮挡'
    );
  }
  if (targetRatio === '3:4') {
    if (isEnglish) {
      const c34 = baseClean
        .replace(/in the sharp midground/gi, 'low in the bottom-half focal zone')
        .replace(/right through the center/gi, 'down into the lower focal subject')
        .replace(/in the center/gi, 'in the lower-third focal zone')
        .replace(/creamy dark bokeh gradient on the left[^,.]*/gi, 'expansive unobstructed dark atmospheric bokeh across the upper 42% of the frame')
        .replace(/on the left (one-third|third|side)[^,.]*/gi, 'across the open upper atmospheric bokeh zone')
        .replace(/dark left (gradient|vignette|space|bokeh[^,.]*)/gi, 'expansive dark atmospheric bokeh filling the upper portion of the frame')
        .replace(/on the right two-thirds/gi, 'in the lower half of the vertical frame');
      return (
        'Asymmetric bottom-weighted vertical composition, visual center of gravity strictly lowered into the bottom half of the frame while keeping the entire upper 42% as open, unobstructed dark atmospheric bokeh negative space (strictly off-center, never in the middle): ' +
        c34 +
        ', hero subject anchored low in the bottom half with wide-open dark bokeh above'
      );
    }
    const z34 = baseClean
      .replace(/中景/g, '画面下半幅偏底焦点区')
      .replace(/(桌面|台面|画面)中央/g, '台面偏下方焦点处')
      .replace(/乌云中心/g, '下方乌云裂口处')
      .replace(/漩涡中心/g, '下方漩涡焦点处')
      .replace(/(画面)?左侧[^，。]*(暗角|暗部|暗调|阴影|散景|渐变|留白)[^，。]*/g, '画面上半部近四成区域保持空旷深邃的暗调环境散景留白')
      .replace(/右侧三分之二/g, '竖向画面下半幅视觉焦点区')
      .replace(/右侧/g, '画面偏下方');
    return (
      '上空下实非对称竖向构图，画面视觉重心明确下沉至下半幅偏底位置，上半部近四成画面保持空旷深邃的暗调柔焦虚化留白（主体严禁居中或偏上）：' +
      z34 +
      '，整体视觉重心稳居画面偏下方，上半幅纯净深暗开阔无遮挡'
    );
  }
  if (isEnglish) {
    const c916 = baseClean
      .replace(/in the sharp midground/gi, 'deep in the bottom-third focal zone')
      .replace(/right through the center/gi, 'down into the bottom-third focal subject')
      .replace(/in the center/gi, 'in the bottom-third focal zone')
      .replace(/creamy dark bokeh gradient on the left[^,.]*/gi, 'tall unobstructed dark atmospheric bokeh across the upper 48% of the frame')
      .replace(/on the left (one-third|third|side)[^,.]*/gi, 'across the tall upper atmospheric bokeh zone')
      .replace(/dark left (gradient|vignette|space|bokeh[^,.]*)/gi, 'expansive vertical dark bokeh filling the upper half of the frame')
      .replace(/on the right two-thirds/gi, 'in the bottom-third focal zone with soft dark foreground shadow at the very bottom');
    return (
      'Tall asymmetric bottom-heavy vertical composition, visual center of gravity firmly pressed down into the bottom-third focal zone while leaving the entire upper half as expansive, unobstructed dark atmospheric bokeh negative space (strictly off-center, never centered): ' +
      c916 +
      ', hero subject anchored low in the bottom third with tall open dark atmospheric space above'
    );
  }
  const z916 = baseClean
    .replace(/中景/g, '画面下三分之一焦点区')
    .replace(/(桌面|台面|画面)中央/g, '台面偏下段焦点处')
    .replace(/乌云中心/g, '偏下段乌云裂口处')
    .replace(/漩涡中心/g, '偏下段漩涡焦点处')
    .replace(/(画面)?左侧[^，。]*(暗角|暗部|暗调|阴影|散景|渐变|留白)[^，。]*/g, '修长画幅上半部近半高挑空间保持空旷深暗的环境光影与柔焦散景留白')
    .replace(/右侧三分之二/g, '画面下三分之一核心视觉焦点区')
    .replace(/右侧/g, '画面偏下段');
  return (
    '上虚下实修长竖向非对称构图，画面视觉重心大幅下压至画面下三分之一黄金焦点区，上半幅近半高挑空间保持大面积空旷深暗的柔焦散景留白（主体严禁居中摆放）：' +
    z916 +
    '，整体视觉重心稳落在画面下三分之一处，上半幅高挑深邃开阔，最底部边缘自然暗角过渡'
  );
}

export function expandCoverPromptsByRatio(prompts = {}) {
  const byRatio = {};
  for (const { id: styleKey } of PROMPT_STYLES) {
    const base = prompts?.[styleKey] || { zh: '', en: '' };
    byRatio[styleKey] = {
      '3:4': {
        zh: buildRatioSpecificPrompt(base.zh, '3:4', false),
        en: buildRatioSpecificPrompt(base.en, '3:4', true),
      },
      '9:16': {
        zh: buildRatioSpecificPrompt(base.zh, '9:16', false),
        en: buildRatioSpecificPrompt(base.en, '9:16', true),
      },
      '16:9': {
        zh: buildRatioSpecificPrompt(base.zh, '16:9', false),
        en: buildRatioSpecificPrompt(base.en, '16:9', true),
      },
    };
  }
  return byRatio;
}

/**
 * 为阶段 0 立项提供初始 3 风格 × 3 画幅双语封面生图提示词骨架（阶段 7 必须结合深挖证据定制化打磨并落盘）
 */
export function buildDefaultCoverPrompts(seed = {}) {
  if (seed?.coverPrompts?.prompts?.cinema?.zh && seed?.coverPrompts?.prompts?.surreal?.zh && seed?.coverPrompts?.prompts?.macro?.zh) {
    const existing = seed.coverPrompts;
    return {
      ...existing,
      byRatio: existing.byRatio || expandCoverPromptsByRatio(existing.prompts),
    };
  }
  const rawTitle = String(seed?.title || seed?.workingTitle || '深度调查选题').trim();
  const cleanSubject = rawTitle.replace(/[【】「」『』《》“”"'：:？?！!]/g, ' ').trim();
  const line1 = Array.from(cleanSubject.split(/\s+/)[0] || cleanSubject).slice(0, 7).join('') || '深度调查';
  const line2 = Array.from(cleanSubject).slice(7, 15).join('') || '底层真相拆解';
  const subTitle = Array.from(String(seed?.conflictSkeleton || `${rawTitle}一手公开证据核验`)).slice(0, 20).join('');

  const prompts = {
    cinema: {
      zh: `电影级叙事静物大片，前中后三层丰富景深：前景为带有微光散景的深蓝冷调光学玻璃柔焦虚化；中景胡桃木调查研究台面上，一束温暖琥珀金丁达尔体积光穿透精密水晶棱镜与呼应「${line1}」的具象实物模型，驱散周围灰冷雾气并折射出悬浮微尘与金色焦散光斑；远景为柔和失焦的暖色档案架散景。深海青蓝与流光琥珀金强烈电影冷暖撞色，哈苏中画幅 85mm f/1.4 大光圈拍摄，画面左侧自然柔和暗角散景方便压字，柯达 Portra 400 胶片质感，无任何文字、数字与水印`,
      en: `Cinematic editorial still-life photography with rich 3-layer depth: cool teal frosted glass bokeh in foreground; in the sharp midground on a dark walnut investigation desk, warm amber golden volumetric god rays pierce through a precision crystal prism and a tactile physical architectural/mechanical metaphor model, dispersing cool mist into glowing dust motes and golden caustics; soft warm archival shelf bokeh in background. Striking teal-blue and warm amber color grading, shot on Hasselblad X2D 85mm f/1.4, creamy dark bokeh gradient on the left side for typography, Kodak Portra 400 film grain, no text, no letters, no numbers, no watermark`,
    },
    surreal: {
      zh: `超现实概念杂志封面大片，深蓝丝绒夜雾微缩景观悬浮在复古胡桃木圆桌上方，一道璀璨温暖的琥珀金扫描光幕从迷雾中央切开，显露出底层结构严密的黄铜标尺与晶莹光学晶体（隐喻穿透表象拆解「${line1}」的制度与结构真相），极致明暗戏剧张力，A24 电影海报美学，画面左侧柔和深色景深渐变留白方便压字，超高清物理材质细节，无任何文字、数字与水印`,
      en: `Surreal conceptual magazine cover photography, deep midnight-blue mist hovering above an antique walnut desk, sliced right through the center by a sharp molten-amber light curtain revealing precision brass calipers and luminous optical crystal structures underneath, dramatic chiaroscuro, deep cobalt and molten gold palette, A24 film poster aesthetic, soft dark bokeh gradient on the left for text placement, ultra-detailed tactile textures, no text, no letters, no numbers, no watermark`,
    },
    macro: {
      zh: `徕卡商业微距艺术大片，深邃蓝宝石丝绒与拉丝钛金属交织的检验台面上，一枚刻着微米级精密刻度纹路的黄铜与水晶复合结构件静置在晶莹透镜中央，四周绽放出温暖琥珀色焦散光斑与前中后多层次折射光圈，极致细腻材质对比，画面左侧自然柔焦暗调留白方便压字，Leica APO-Macro 100mm f/2.8，无任何文字、字母、数字与水印`,
      en: `Luxury commercial macro photography, a finely etched brass-and-crystal precision structural core resting inside an optical lens over deep sapphire velvet and brushed titanium, surrounded by warm amber caustic light refractions and layered bokeh orbs, rich tactile material contrast, creamy dark vignette on the left for typography, Leica APO-Macro 100mm f/2.8, no text, no letters, no numbers, no watermark`,
    },
  };

  return {
    line1,
    line2,
    subTitle,
    sceneMood: String(seed?.sceneMood || 'teal_amber'),
    sceneSummary: String(seed?.sceneSummary || `围绕「${rawTitle}」的三层景深电影静物隐喻 + 冷暖光影碰撞（纯无字底图）`),
    prompts,
    byRatio: expandCoverPromptsByRatio(prompts),
  };
}

export function renderCoverPromptsMarkdown(topicId, title, coverPrompts) {
  const prompts = coverPrompts?.prompts || {};
  const byRatio = coverPrompts?.byRatio || expandCoverPromptsByRatio(prompts);
  const lines = [
    `# 封面生图提示词（3 风格 × 3:4 / 9:16 / 16:9 全铺满无字底图）：${topicId}`,
    '',
    `> **硬红线**：严禁自动调用生图工具出图；本文件供主理人在生图工具或工作台「封面与发布包」按需复制使用。全 8 平台（含 YouTube）封面叠字均使用中文，底图严禁带任何文字、字母、数字或水印。`,
    '',
    `- **选题标题**：${title}`,
    ...(coverPrompts?.line1 ? [`- **封面花字第 1 行**：${coverPrompts.line1}`] : []),
    ...(coverPrompts?.line2 ? [`- **封面花字第 2 行**：${coverPrompts.line2}`] : []),
    ...(coverPrompts?.subTitle ? [`- **封面副标题**：${coverPrompts.subTitle}`] : []),
    ...(coverPrompts?.sceneSummary ? [`- **视觉隐喻摘要**：${coverPrompts.sceneSummary}`] : []),
    `- **配色氛围**：\`${coverPrompts?.sceneMood || 'teal_amber'}\``,
    '',
  ];
  for (const { id: styleKey, label: styleLabel } of PROMPT_STYLES) {
    lines.push(`## ${styleLabel}`, '');
    const rMap = byRatio[styleKey] || {};
    for (const { id: ratioKey, label: ratioLabel } of PROMPT_RATIOS) {
      const entry = rMap[ratioKey] || prompts[styleKey] || { zh: '', en: '' };
      lines.push(`### ${ratioLabel}`);
      lines.push(`- **中文词**：${entry.zh || ''}`);
      lines.push(`- **English**：${entry.en || ''}`);
      lines.push('');
    }
  }
  return lines.join('\n');
}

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

function hasCompleteBasePrompts(prompts) {
  if (!prompts || typeof prompts !== 'object') return false;
  return PROMPT_STYLES.every(
    ({ id }) =>
      Boolean(String(prompts[id]?.zh || '').trim()) &&
      Boolean(String(prompts[id]?.en || '').trim()),
  );
}

function normalizePromptsByRatio(prompts, existingByRatio) {
  const expanded = expandCoverPromptsByRatio(prompts);
  if (!existingByRatio || typeof existingByRatio !== 'object') return expanded;
  const merged = {};
  for (const { id: sKey } of PROMPT_STYLES) {
    merged[sKey] = {};
    for (const { id: rKey } of PROMPT_RATIOS) {
      const cur = existingByRatio?.[sKey]?.[rKey];
      merged[sKey][rKey] = {
        zh: String(cur?.zh || '').trim() || expanded[sKey][rKey].zh,
        en: String(cur?.en || '').trim() || expanded[sKey][rKey].en,
      };
    }
  }
  return merged;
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
    } else {
      if (titleLen > spec.titleMax) {
        errors.push(`${spec.name} 主推标题超长：${titleLen} 字 > 硬上限 ${spec.titleMax} 字`);
      }
      if (!CJK_RE.test(title)) {
        errors.push(`${spec.name} 主推标题 title 必须使用中文（当前为纯非中文文本）`);
      }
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
        if (!CJK_RE.test(at)) {
          errors.push(`${spec.name} 备选标题 #${idx + 1} 必须使用中文`);
        }
      });
    }

    if (!spec.needArticle) {
      const cap = String(p.caption || '').trim();
      if (!cap) {
        errors.push(`${spec.name} 缺少发布正文 caption`);
      } else if (!CJK_RE.test(cap)) {
        errors.push(`${spec.name} 发布正文 caption 必须使用中文`);
      }
    }
    if (spec.needFirstComment) {
      const fc = String(p.firstComment || '').trim();
      if (!fc) {
        errors.push(`${spec.name} 缺少置顶第一条评论 firstComment`);
      } else if (!CJK_RE.test(fc)) {
        errors.push(`${spec.name} 置顶评论 firstComment 必须使用中文`);
      }
    }
    if (!Array.isArray(p.hashtags) || p.hashtags.length === 0) {
      warnings.push(`${spec.name} 未填写 hashtags 标签`);
    }

    // 封面 5 行花字硬校验：8 大平台（含 YouTube）必填且文案必须为中文
    if (!p.coverText || typeof p.coverText !== 'object') {
      errors.push(`${spec.name} 缺少封面 5 行花字配置 coverText`);
    } else {
      for (const field of COVER_TEXT_REQUIRED_FIELDS) {
        const val = String(p.coverText[field] || '').trim();
        if (!val) {
          errors.push(`${spec.name} 缺少封面文案 coverText.${field}`);
        } else if (COVER_TEXT_CHINESE_FIELDS.includes(field) && !CJK_RE.test(val)) {
          errors.push(`${spec.name} 封面文案 coverText.${field} 必须设置为中文（当前为 "${val}"）`);
        }
      }
    }

    // 封面底图生图提示词硬校验：3 风格（cinema/surreal/macro）× 3 画幅（3:4 / 9:16 / 16:9）双语必填
    if (!p.prompts || typeof p.prompts !== 'object') {
      errors.push(`${spec.name} 缺少封面底图生图提示词 prompts（需包含 cinema / surreal / macro 中英双语）`);
    } else {
      for (const { id: styleId } of PROMPT_STYLES) {
        const zh = String(p.prompts?.[styleId]?.zh || '').trim();
        const en = String(p.prompts?.[styleId]?.en || '').trim();
        if (zh.length < 20 || !CJK_RE.test(zh)) {
          errors.push(`${spec.name} 缺少有效的 prompts.${styleId}.zh 中文封面生图提示词`);
        }
        if (en.length < 20 || !EN_ALPHA_RE.test(en)) {
          errors.push(`${spec.name} 缺少有效的 prompts.${styleId}.en 英文封面生图提示词`);
        }
      }
    }

    if (!p.promptsByRatio || typeof p.promptsByRatio !== 'object') {
      errors.push(`${spec.name} 缺少按画幅构图适配的生图提示词 promptsByRatio（3:4 / 9:16 / 16:9）`);
    } else {
      for (const { id: styleId } of PROMPT_STYLES) {
        for (const { id: ratioId } of PROMPT_RATIOS) {
          const rZh = String(p.promptsByRatio?.[styleId]?.[ratioId]?.zh || '').trim();
          const rEn = String(p.promptsByRatio?.[styleId]?.[ratioId]?.en || '').trim();
          if (rZh.length < 20 || !CJK_RE.test(rZh) || rEn.length < 20 || !EN_ALPHA_RE.test(rEn)) {
            errors.push(`${spec.name} 缺少有效的 promptsByRatio.${styleId}["${ratioId}"] 双语构图生图提示词`);
          }
        }
      }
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
    `- **默认封面比例**：${spec.defaultRatios.join(' / ')}`,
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
    lines.push('## 封面 5 行花字预设（全中文）');
    lines.push(`- 顶部角标：${p.coverText.kicker || ''}`);
    lines.push(`- 核心大数字：${p.coverText.bigNum || ''}`);
    lines.push(`- 主标第一行：${p.coverText.line1 || ''}`);
    lines.push(`- 主标第二行：${p.coverText.line2 || ''}`);
    lines.push(`- 底部副标：${p.coverText.subTitle || ''}`);
    lines.push('');
  }

  if (p.prompts || p.promptsByRatio) {
    lines.push('## 封面底图生图提示词（当前平台默认画幅 · 全套 3 画幅见 `../生图提示词.md`）', '');
    for (const ratioKey of spec.defaultRatios) {
      lines.push(`### 画幅 \`${ratioKey}\``);
      for (const { id: styleId, label: styleLabel } of PROMPT_STYLES) {
        const entry = p.promptsByRatio?.[styleId]?.[ratioKey] || p.prompts?.[styleId] || { zh: '', en: '' };
        if (!entry.zh && !entry.en) continue;
        lines.push(`- **${styleLabel}（中文）**：${entry.zh || ''}`);
        lines.push(`- **${styleLabel}（English）**：${entry.en || ''}`);
      }
      lines.push('');
    }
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

function resolveSharedCoverPrompts(pkg, existingPkg, briefCoverPrompts) {
  // 1) 顶层 coverPrompts（支持 { prompts: { cinema... }, byRatio, ... } 或直接 { cinema, surreal, macro }）
  if (pkg.coverPrompts && typeof pkg.coverPrompts === 'object') {
    if (hasCompleteBasePrompts(pkg.coverPrompts.prompts)) {
      return {
        ...pkg.coverPrompts,
        byRatio: normalizePromptsByRatio(pkg.coverPrompts.prompts, pkg.coverPrompts.byRatio),
      };
    }
    if (hasCompleteBasePrompts(pkg.coverPrompts)) {
      return {
        prompts: pkg.coverPrompts,
        byRatio: expandCoverPromptsByRatio(pkg.coverPrompts),
      };
    }
  }
  if (hasCompleteBasePrompts(pkg.prompts)) {
    return {
      prompts: pkg.prompts,
      byRatio: normalizePromptsByRatio(pkg.prompts, pkg.promptsByRatio),
    };
  }
  // 2) 任一平台传入的完整 prompts
  for (const spec of PLATFORMS) {
    const plat = pkg.platforms?.[spec.id];
    if (hasCompleteBasePrompts(plat?.prompts)) {
      return {
        prompts: plat.prompts,
        byRatio: normalizePromptsByRatio(plat.prompts, plat.promptsByRatio),
      };
    }
  }
  // 3) 既有 package.json 中已保存的 coverPrompts / 平台 prompts
  if (hasCompleteBasePrompts(existingPkg?.coverPrompts?.prompts)) {
    return {
      ...existingPkg.coverPrompts,
      byRatio: normalizePromptsByRatio(existingPkg.coverPrompts.prompts, existingPkg.coverPrompts.byRatio),
    };
  }
  for (const spec of PLATFORMS) {
    const prevP = existingPkg?.platforms?.[spec.id];
    if (hasCompleteBasePrompts(prevP?.prompts)) {
      return {
        prompts: prevP.prompts,
        byRatio: normalizePromptsByRatio(prevP.prompts, prevP.promptsByRatio),
      };
    }
  }
  // 4) 立项阶段 topic-brief.json 预置的 coverPrompts
  if (hasCompleteBasePrompts(briefCoverPrompts?.prompts)) {
    return {
      ...briefCoverPrompts,
      byRatio: normalizePromptsByRatio(briefCoverPrompts.prompts, briefCoverPrompts.byRatio),
    };
  }
  return null;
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

  const sharedCoverPrompts = resolveSharedCoverPrompts(pkg, existingPkg, briefCoverPrompts);
  if (sharedCoverPrompts) {
    const sampleCt =
      pkg.platforms?.shipinhao?.coverText ||
      pkg.platforms?.bilibili?.coverText ||
      pkg.platforms?.douyin?.coverText ||
      {};
    pkg.coverPrompts = {
      line1: sharedCoverPrompts.line1 || sampleCt.line1 || '',
      line2: sharedCoverPrompts.line2 || sampleCt.line2 || '',
      subTitle: sharedCoverPrompts.subTitle || sampleCt.subTitle || '',
      sceneMood: sharedCoverPrompts.sceneMood || 'teal_amber',
      sceneSummary: sharedCoverPrompts.sceneSummary || '',
      prompts: sharedCoverPrompts.prompts,
      byRatio: sharedCoverPrompts.byRatio,
    };
  }

  for (const spec of PLATFORMS) {
    if (!pkg.platforms?.[spec.id]) continue;
    const p = pkg.platforms[spec.id];
    const prevP = existingPkg?.platforms?.[spec.id];
    if (!hasCompleteBasePrompts(p.prompts)) {
      if (hasCompleteBasePrompts(prevP?.prompts)) {
        p.prompts = prevP.prompts;
      } else if (sharedCoverPrompts?.prompts) {
        p.prompts = sharedCoverPrompts.prompts;
      }
    }
    if (hasCompleteBasePrompts(p.prompts)) {
      p.promptsByRatio = normalizePromptsByRatio(
        p.prompts,
        p.promptsByRatio || prevP?.promptsByRatio || sharedCoverPrompts?.byRatio,
      );
    }
    p.name = p.name || spec.name;
    p.defaultRatios = [...spec.defaultRatios];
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

  // 落盘独立可读封面生图提示词文档（交付包/生图提示词.md + 文案/cover-prompts.md 双向同步）
  const promptsForDoc = pkg.coverPrompts || {
    prompts: pkg.platforms?.youtube?.prompts,
    byRatio: pkg.platforms?.youtube?.promptsByRatio,
  };
  const coverPromptsMd = renderCoverPromptsMarkdown(pkg.topicId, pkg.topicTitle, promptsForDoc);
  const packPromptsMdPath = path.join(packDir, '生图提示词.md');
  fs.writeFileSync(packPromptsMdPath, coverPromptsMd, 'utf8');
  const copyDir = path.join(topicDir, '文案');
  let copyPromptsMdPath = null;
  if (fs.existsSync(copyDir) && fs.statSync(copyDir).isDirectory()) {
    copyPromptsMdPath = path.join(copyDir, 'cover-prompts.md');
    fs.writeFileSync(copyPromptsMdPath, coverPromptsMd, 'utf8');
  }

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

  return {
    ok: true,
    packDir,
    coverPromptsFiles: [packPromptsMdPath, ...(copyPromptsMdPath ? [copyPromptsMdPath] : [])],
    writtenPlatforms,
    hasYouTubeSrt: hasSrt,
    validation: check,
  };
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

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  runCli(process.argv.slice(2)).catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}
