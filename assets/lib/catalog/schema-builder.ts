/**
 * assets/lib/catalog/schema-builder.ts
 *
 * Data-driven PropField[] Schema generator for all 68 editorial archetypes.
 * 100% structurally compatible with workbench/src/cards/types.ts (PropField),
 * enabling zero-code visual copy, accent color, and theme tuning inside Workbench Inspector
 * without violating validateShotPartition timeline locks.
 */
import { CATALOG_BY_COMPONENT } from './validate.ts';

export type HfPropField =
  | { type: 'text'; key: string; label: string; default: string }
  | { type: 'textarea'; key: string; label: string; default: string }
  | { type: 'number'; key: string; label: string; default: number; min?: number; max?: number; step?: number }
  | { type: 'slider'; key: string; label: string; default: number; min: number; max: number; step?: number }
  | { type: 'color'; key: string; label: string; default: string }
  | { type: 'select'; key: string; label: string; default: string; options: { value: string; label: string }[] }
  | { type: 'boolean'; key: string; label: string; default: boolean };

export const ARCHETYPE_THEME_OPTIONS: { value: string; label: string }[] = [
  { value: 'light-ui', label: '编辑部浅色 UI（默认）' },
  { value: 'cut-desk', label: '剪辑台暖黑 · cut-desk' },
  { value: 'renzhi', label: '认知暗金 · renzhi' },
  { value: 'xuge', label: '深蓝极光 · xuge' },
  { value: 'zhangfei', label: '信息台字墙 · zhangfei' },
];

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const SKIP_TOP_KEYS = new Set([
  'shotId',
  'role',
  'duration',
  'header',
  'background',
  'source',
  'theme',
  'channelName',
  'hideHeader',
  'startFrame',
  'children',
]);

const FIELD_LABEL_ZH: Record<string, string> = {
  title: '标题',
  subtitle: '副标题',
  eyebrow: '眉头标签',
  label: '标签',
  value: '数值',
  unit: '单位',
  quote: '引文',
  author: '作者/出处',
  front: '正面误区',
  back: '背面铁律',
  caption: '说明',
  summary: '结论',
  badge: '徽标',
  note: '备注',
  text: '正文',
  headline: '主标语',
  subline: '副标语',
  accentColor: '高亮强调色',
  leftTitle: '左侧标题',
  rightTitle: '右侧标题',
  windowTitle: '原件窗口标题',
  imageSrc: '原件截图路径',
  docLines: '原文条款摘录',
  docRows: '核验账本条目',
  platform: '披露信源/平台',
  sourceFootnote: '来源脚注',
  deltaBadge: '变动幅度胶囊',
};

function labelForKey(key: string): string {
  return FIELD_LABEL_ZH[key] || key;
}

/**
 * Generates a flat, Inspector-ready PropField[] schema for an editorial archetype
 * from its Catalog metadata + initial props.
 *
 * Uses dot-notation keys (e.g. `header.title`, `items.0.label`) so flat Inspector edits
 * can be applied back to nested archetype props via `applyFlatArchetypeOverrides()`.
 */
export function buildArchetypeSchema(
  componentName: string,
  initialProps: Record<string, unknown> = {},
  options: { maxDynamicFields?: number } = {},
): HfPropField[] {
  const entry = CATALOG_BY_COMPONENT[componentName];
  const maxDynamic = options.maxDynamicFields ?? 14;
  const fields: HfPropField[] = [];
  const seenKeys = new Set<string>();

  const pushField = (field: HfPropField) => {
    if (seenKeys.has(field.key)) return;
    seenKeys.add(field.key);
    fields.push(field);
  };

  // 1. Core shell controls (theme + header + source)
  const themeDefault = typeof initialProps.theme === 'string' ? initialProps.theme : 'light-ui';
  pushField({
    type: 'select',
    key: 'theme',
    label: '视觉皮肤',
    default: themeDefault,
    options: ARCHETYPE_THEME_OPTIONS,
  });

  if (!entry || entry.kind !== 'transition') {
    const header = (initialProps.header && typeof initialProps.header === 'object'
      ? initialProps.header
      : {}) as Record<string, unknown>;
    pushField({
      type: 'text',
      key: 'header.eyebrow',
      label: '眉头标签',
      default: typeof header.eyebrow === 'string' ? header.eyebrow : (entry?.defaultEyebrow ?? ''),
    });
    pushField({
      type: 'text',
      key: 'header.title',
      label: '眉头主标题',
      default: typeof header.title === 'string' ? header.title : (entry?.defaultTitle ?? ''),
    });
    const sourceDefault =
      typeof initialProps.source === 'string'
        ? initialProps.source
        : (initialProps.source && typeof initialProps.source === 'object' && typeof (initialProps.source as Record<string, unknown>).label === 'string'
            ? String((initialProps.source as Record<string, unknown>).label)
            : (entry?.defaultSource ?? ''));
    pushField({
      type: 'text',
      key: 'source',
      label: '底部信源',
      default: sourceDefault,
    });
  }

  // 2. Top-level primitive props & 1D array item text/number props
  let dynamicCount = 0;
  for (const [key, val] of Object.entries(initialProps)) {
    if (dynamicCount >= maxDynamic) break;
    if (SKIP_TOP_KEYS.has(key) || val === undefined || val === null) continue;

    if (typeof val === 'string') {
      if (HEX_COLOR_RE.test(val) || /color$/i.test(key)) {
        pushField({ type: 'color', key, label: labelForKey(key), default: HEX_COLOR_RE.test(val) ? val : '#1e40af' });
      } else if (val.length > 36) {
        pushField({ type: 'textarea', key, label: labelForKey(key), default: val });
      } else {
        pushField({ type: 'text', key, label: labelForKey(key), default: val });
      }
      dynamicCount += 1;
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      pushField({ type: 'number', key, label: labelForKey(key), default: val });
      dynamicCount += 1;
    } else if (typeof val === 'boolean') {
      pushField({ type: 'boolean', key, label: labelForKey(key), default: val });
      dynamicCount += 1;
    } else if (Array.isArray(val) && val.length > 0 && val.length <= 8) {
      for (let i = 0; i < val.length && dynamicCount < maxDynamic; i += 1) {
        const item = val[i];
        if (typeof item === 'string') {
          pushField({ type: 'text', key: `${key}.${i}`, label: `${labelForKey(key)} #${i + 1}`, default: item });
          dynamicCount += 1;
        } else if (item && typeof item === 'object' && !Array.isArray(item)) {
          const obj = item as Record<string, unknown>;
          for (const subKey of ['label', 'title', 'front', 'back', 'text', 'value', 'note']) {
            if (dynamicCount >= maxDynamic) break;
            const subVal = obj[subKey];
            if (typeof subVal === 'string') {
              pushField({
                type: subVal.length > 36 ? 'textarea' : 'text',
                key: `${key}.${i}.${subKey}`,
                label: `${labelForKey(key)}#${i + 1}·${labelForKey(subKey)}`,
                default: subVal,
              });
              dynamicCount += 1;
            }
          }
        }
      }
    }
  }

  return fields;
}

function deepClone<T>(val: T): T {
  return structuredClone(val);
}

/**
 * Applies flat dot-path overrides from Workbench Inspector (e.g. `{ "header.title": "...", "items.0.label": "..." }`)
 * back onto a cloned copy of the nested archetype props object without mutating the original.
 */
export function applyFlatArchetypeOverrides<T extends object>(
  baseProps: T,
  flatOverrides: Record<string, unknown> = {},
): T {
  const result = deepClone(baseProps) as Record<string, unknown>;
  for (const [rawKey, value] of Object.entries(flatOverrides)) {
    if (value === undefined) continue;
    // Never allow Inspector flat overrides to alter locked timeline duration
    if (rawKey === 'duration' || rawKey === 'from') continue;
    const parts = rawKey.split('.');
    if (parts.length === 1) {
      result[rawKey] = value;
      continue;
    }
    let cursor: unknown = result;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const seg = parts[i];
      if (cursor === null || typeof cursor !== 'object') break;
      const nextSeg = parts[i + 1];
      const isNextIndex = /^\d+$/.test(nextSeg);
      const container = cursor as Record<string, unknown>;
      if (container[seg] === undefined || container[seg] === null || typeof container[seg] !== 'object') {
        container[seg] = isNextIndex ? [] : {};
      }
      cursor = container[seg];
    }
    if (cursor !== null && typeof cursor === 'object') {
      const last = parts[parts.length - 1];
      (cursor as Record<string, unknown>)[last] = value;
    }
  }
  return result as T;
}
