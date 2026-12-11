import { CATALOG } from './catalog.ts';
import type { CatalogEntry, ContractViolation, PropRule } from './types.ts';

export const CATALOG_BY_COMPONENT: Readonly<Record<string, CatalogEntry>> = Object.fromEntries(
  CATALOG.map((entry) => [entry.component, entry]),
);

export const CATALOG_BY_ID: Readonly<Record<string, CatalogEntry>> = Object.fromEntries(
  CATALOG.map((entry) => [entry.id, entry]),
);

interface ResolvedValue {
  readonly path: string;
  readonly value: unknown;
  readonly parent?: Record<string, unknown>;
}

/**
 * 解析点分与数组通配路径，例如：
 * - 'quote'
 * - 'header.title'
 * - 'items[].title'
 * - 'rows[].cells[]'
 */
function resolvePath(root: unknown, rawPath: string): ResolvedValue[] {
  const segments = rawPath.split('.');
  let current: ResolvedValue[] = [{ path: '', value: root }];

  for (const seg of segments) {
    const isArrayWildcard = seg.endsWith('[]');
    const key = isArrayWildcard ? seg.slice(0, -2) : seg;
    const next: ResolvedValue[] = [];

    for (const item of current) {
      if (item.value === null || item.value === undefined || typeof item.value !== 'object') {
        continue;
      }
      const record = item.value as Record<string, unknown>;
      const child = key ? record[key] : item.value;
      const prefix = item.path ? `${item.path}.${key}` : key;

      if (isArrayWildcard) {
        if (Array.isArray(child)) {
          child.forEach((el, idx) => {
            next.push({
              path: `${prefix}[${idx}]`,
              value: el,
              parent: record,
            });
          });
        }
      } else if (child !== undefined) {
        next.push({
          path: prefix,
          value: child,
          parent: record,
        });
      }
    }
    current = next;
  }

  return current;
}

/** 计算视觉字符长度（去除首尾空白后按 Unicode 码点数计数） */
function charCount(text: string): number {
  return Array.from(text.trim()).length;
}

function evalRule(
  component: string,
  shotId: string,
  props: object,
  rule: PropRule,
  violations: ContractViolation[],
): void {
  switch (rule.kind) {
    case 'maxChars': {
      for (const hit of resolvePath(props, rule.path)) {
        if (typeof hit.value !== 'string') continue;
        const len = charCount(hit.value);
        if (len > rule.max) {
          violations.push({
            component,
            shotId,
            rule,
            detail: `${component}.${hit.path} 长度 ${len} 字 > 上限 ${rule.max} 字（"${hit.value.slice(0, 18)}"）`,
          });
        }
      }
      break;
    }
    case 'minChars': {
      for (const hit of resolvePath(props, rule.path)) {
        if (typeof hit.value !== 'string') continue;
        const len = charCount(hit.value);
        if (len < rule.min) {
          violations.push({
            component,
            shotId,
            rule,
            detail: `${component}.${hit.path} 长度 ${len} 字 < 下限 ${rule.min} 字`,
          });
        }
      }
      break;
    }
    case 'count': {
      for (const hit of resolvePath(props, rule.path)) {
        if (!Array.isArray(hit.value)) continue;
        const n = hit.value.length;
        if (n < rule.min || n > rule.max) {
          violations.push({
            component,
            shotId,
            rule,
            detail: `${component}.${hit.path} 数量 ${n} 越界（允许 ${rule.min}–${rule.max}）`,
          });
        }
      }
      break;
    }
    case 'range': {
      for (const hit of resolvePath(props, rule.path)) {
        if (typeof hit.value !== 'number' || !Number.isFinite(hit.value)) continue;
        if (hit.value < rule.min || hit.value > rule.max) {
          violations.push({
            component,
            shotId,
            rule,
            detail: `${component}.${hit.path}=${hit.value} 超出范围 [${rule.min}, ${rule.max}]`,
          });
        }
      }
      break;
    }
    case 'readBudget': {
      const durVal = resolvePath(props, 'duration')[0]?.value;
      const duration = typeof durVal === 'number' ? durVal : 0;
      if (duration <= 0) break;
      const maxAllowed = duration - rule.minHoldFrames;
      for (const hit of resolvePath(props, rule.path)) {
        if (typeof hit.value !== 'number' || !Number.isFinite(hit.value)) continue;
        if (hit.value > maxAllowed) {
          violations.push({
            component,
            shotId,
            rule,
            detail: `${component}.${hit.path}=${hit.value}f 留屏不足（须 <= ${maxAllowed}f，保证 >= ${rule.minHoldFrames}f 读屏）`,
          });
        }
      }
      break;
    }
    case 'substringOf': {
      const targets = resolvePath(props, rule.path);
      const isSibling = rule.path.includes('[]') && rule.of.includes('[]');
      if (isSibling) {
        const containerPath = rule.path.split('[]')[0];
        const subKey = rule.path.split('[].')[1];
        const ofKey = rule.of.split('[].')[1];
        const arrHits = resolvePath(props, containerPath);
        for (const arrHit of arrHits) {
          if (!Array.isArray(arrHit.value)) continue;
          arrHit.value.forEach((item, idx) => {
            if (!item || typeof item !== 'object') return;
            const rec = item as Record<string, unknown>;
            const sub = rec[subKey];
            const hay = rec[ofKey];
            if (typeof sub === 'string' && sub.length > 0 && typeof hay === 'string' && !hay.includes(sub)) {
              violations.push({
                component,
                shotId,
                rule,
                detail: `${component}.${containerPath}[${idx}].${subKey}("${sub}") 不是 ${ofKey} 的精确子串`,
              });
            }
          });
        }
      } else {
        const containers = resolvePath(props, rule.of);
        const hay = containers[0]?.value;
        if (typeof hay !== 'string') break;
        for (const hit of targets) {
          if (typeof hit.value === 'string' && hit.value.length > 0 && !hay.includes(hit.value)) {
            violations.push({
              component,
              shotId,
              rule,
              detail: `${component}.${hit.path}("${hit.value}") 不是 ${rule.of} 的精确子串`,
            });
          }
        }
      }
      break;
    }
    case 'distinctSubstrings': {
      const aVal = resolvePath(props, rule.a)[0]?.value;
      const bVal = resolvePath(props, rule.b)[0]?.value;
      const hay = resolvePath(props, rule.container)[0]?.value;
      if (typeof aVal !== 'string' || typeof bVal !== 'string' || typeof hay !== 'string') break;
      if (!aVal || !bVal) break;
      const idxA = hay.indexOf(aVal);
      const idxB = hay.indexOf(bVal);
      if (idxA >= 0 && idxB >= 0) {
        const endA = idxA + aVal.length;
        const endB = idxB + bVal.length;
        if (idxA < endB && idxB < endA) {
          violations.push({
            component,
            shotId,
            rule,
            detail: `${component}.${rule.a}("${aVal}") 与 ${rule.b}("${bVal}") 在 ${rule.container} 中字符重叠`,
          });
        }
      }
      break;
    }
    case 'indexInBounds': {
      const arr = resolvePath(props, rule.arrayPath)[0]?.value;
      if (!Array.isArray(arr)) break;
      for (const hit of resolvePath(props, rule.path)) {
        if (typeof hit.value !== 'number' || !Number.isInteger(hit.value)) continue;
        if (hit.value < 0 || hit.value >= arr.length) {
          violations.push({
            component,
            shotId,
            rule,
            detail: `${component}.${hit.path}=${hit.value} 越界（${rule.arrayPath} 长度为 ${arr.length}）`,
          });
        }
      }
      break;
    }
    case 'arrayMembersOf': {
      const targetArr = resolvePath(props, rule.path)[0]?.value;
      const superset = resolvePath(props, rule.of)[0]?.value;
      if (!Array.isArray(targetArr) || !Array.isArray(superset)) break;
      const set = new Set(superset);
      for (const member of targetArr) {
        if (!set.has(member)) {
          violations.push({
            component,
            shotId,
            rule,
            detail: `${component}.${rule.path} 包含不存在于 ${rule.of} 的项 "${String(member)}"`,
          });
        }
      }
      break;
    }
  }
}

/**
 * 校验任意受控母版的 Props 契约（纯函数，零 Remotion 依赖）。
 * 同时检查公共字段（shotId、duration、header.title）与目录声明的组件专属规则。
 */
export function validateArchetypeProps(
  component: string,
  props: object,
): ContractViolation[] {
  const violations: ContractViolation[] = [];
  const rawShotId = resolvePath(props, 'shotId')[0]?.value;
  const shotId = typeof rawShotId === 'string' ? rawShotId : '';
  const entry = CATALOG_BY_COMPONENT[component];

  if (!shotId.trim()) {
    violations.push({
      component,
      shotId: '',
      rule: { kind: 'minChars', path: 'shotId', min: 1 },
      detail: `${component} 缺少必填属性 shotId`,
    });
  }

  const duration = resolvePath(props, 'duration')[0]?.value;
  if (typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0) {
    violations.push({
      component,
      shotId,
      rule: { kind: 'range', path: 'duration', min: 1, max: 3600 },
      detail: `${component} 缺少合法的 duration（当前：${String(duration)}）`,
    });
  }

  const hideHeader = resolvePath(props, 'hideHeader')[0]?.value === true;
  if (entry && (entry.kind === 'shot' || entry.kind === 'bridge') && !hideHeader) {
    const titleVal = resolvePath(props, 'header.title')[0]?.value;
    if (typeof titleVal === 'string' && charCount(titleVal) > 26) {
      violations.push({
        component,
        shotId,
        rule: { kind: 'maxChars', path: 'header.title', max: 26 },
        detail: `${component}.header.title 长度 ${charCount(titleVal)} 字 > 上限 26 字`,
      });
    }
  }

  if (!entry) return violations;

  for (const rule of entry.rules) {
    evalRule(component, shotId, props, rule, violations);
  }

  return violations;
}
