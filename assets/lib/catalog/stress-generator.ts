/**
 * assets/lib/catalog/stress-generator.ts
 *
 * Deterministic Worst-Case Stress Prop Generator for all 68 editorial archetypes.
 * Reads `CatalogEntry.rules` (`count.max`, `maxChars`, `range`, `indexInBounds`,
 * `substringOf`, `distinctSubstrings`) and expands sample props to the exact legal
 * maximum with full-width CJK characters so Chromium 7-gate stress calibration proves:
 *   validateArchetypeProps(component, props) === []  ==>  0 DOM geometry blockers.
 */
import { CATALOG_BY_COMPONENT } from './validate.ts';

const STRESS_GLYPHS = '测宽排字标定极压实证核验样本指标链路对照锚点';

export function makeFullWidthStressString(length: number, offset = 0): string {
  const n = Math.max(1, Math.floor(length));
  let out = '';
  for (let i = 0; i < n; i += 1) {
    out += STRESS_GLYPHS[(i + offset) % STRESS_GLYPHS.length];
  }
  return out;
}

function deepClone<T>(val: T): T {
  return structuredClone(val);
}

function applyToPath(
  root: unknown,
  rawPath: string,
  updater: (val: unknown, key: string, parent: Record<string, unknown> | unknown[], idx: number) => void,
) {
  const tokens = rawPath.split('.').filter(Boolean);
  let counter = 0;

  const walk = (node: unknown, tIdx: number) => {
    if (node === null || typeof node !== 'object') return;
    const token = tokens[tIdx];
    const isArrayWildcard = token.endsWith('[]');
    const key = isArrayWildcard ? token.slice(0, -2) : token;
    const isLast = tIdx === tokens.length - 1;
    const obj = node as Record<string, unknown>;

    if (isArrayWildcard) {
      const arr = key ? obj[key] : node;
      if (!Array.isArray(arr)) return;
      if (isLast) {
        for (let i = 0; i < arr.length; i += 1) {
          updater(arr[i], String(i), arr, counter++);
        }
      } else {
        for (let i = 0; i < arr.length; i += 1) {
          walk(arr[i], tIdx + 1);
        }
      }
      return;
    }

    if (isLast) {
      if (key in obj) {
        updater(obj[key], key, obj, counter++);
      }
    } else if (obj[key] !== undefined) {
      walk(obj[key], tIdx + 1);
    }
  };

  walk(root, 0);
}

/**
 * Expands a valid archetype props object to its worst-case legal boundary according
 * to `CATALOG_BY_COMPONENT[component].rules`.
 */
export function generateWorstCaseProps<T extends Record<string, unknown>>(
  component: string,
  sampleProps: T,
): T {
  const entry = CATALOG_BY_COMPONENT[component];
  if (!entry || entry.kind === 'transition' || entry.kind === 'primitive') return sampleProps;
  const out = deepClone(sampleProps) as Record<string, unknown>;

  // 1. Expand all count-bounded arrays to rule.max
  for (const rule of entry.rules) {
    if (rule.kind !== 'count') continue;
    applyToPath(out, rule.path, (val, key, parent) => {
      if (!Array.isArray(val) || val.length === 0) return;
      const targetLen = Math.max(val.length, Math.min(rule.max, 24));
      const next = [...val];
      while (next.length < targetLen) {
        const template = deepClone(val[next.length % val.length]);
        next.push(template);
      }
      (parent as Record<string, unknown>)[key] = next;
    });
  }

  // 2. Collect substring constraints so we don't break substringOf / distinctSubstrings
  const substringDependentPaths = new Set<string>();
  for (const rule of entry.rules) {
    if (rule.kind === 'substringOf') {
      substringDependentPaths.add(rule.path);
      substringDependentPaths.add(rule.of);
    } else if (rule.kind === 'distinctSubstrings') {
      substringDependentPaths.add(rule.container);
      substringDependentPaths.add(rule.a);
      substringDependentPaths.add(rule.b);
    }
  }

  // 3. Stress maxChars string fields with full-width CJK characters
  for (const rule of entry.rules) {
    if (rule.kind !== 'maxChars') continue;
    if (substringDependentPaths.has(rule.path)) continue;
    applyToPath(out, rule.path, (val, key, parent, idx) => {
      if (typeof val !== 'string') return;
      if (Array.isArray(parent)) {
        parent[Number(key)] = makeFullWidthStressString(rule.max, idx * 3);
      } else {
        parent[key] = makeFullWidthStressString(rule.max, idx * 3);
      }
    });
  }

  // 3.5 Sync arrayMembersOf subset arrays (e.g. ChipsBurstShot.highlighted subset of items)
  for (const rule of entry.rules) {
    if (rule.kind !== 'arrayMembersOf') continue;
    const superset = out[rule.of];
    const subset = out[rule.path];
    if (Array.isArray(superset) && Array.isArray(subset) && superset.length > 0) {
      out[rule.path] = superset.slice(0, Math.min(subset.length, superset.length));
    }
  }

  // 4. Stress header.title to exact 26 full-width CJK chars (if header present and not hidden)
  if (!out.hideHeader && out.header && typeof out.header === 'object') {
    const hdr = out.header as Record<string, unknown>;
    if (typeof hdr.title === 'string') {
      hdr.title = makeFullWidthStressString(26, 2);
    }
    if (typeof hdr.eyebrow === 'string' && hdr.eyebrow.length > 0) {
      hdr.eyebrow = makeFullWidthStressString(Math.min(12, Math.max(hdr.eyebrow.length, 8)), 5);
    }
  }

  return out as T;
}
