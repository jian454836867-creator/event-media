import { staticFile } from 'remotion';

const ALREADY_RESOLVED_RE = /^(?:https?:|data:|blob:|file:|\/)/i;

/**
 * 幂等资源路径解析：
 * - 已含 `/public/`、`http://`、`https://`、`data:`、`blob:`、`file:` 或以 `/` 开头（已被 `staticFile()` 处理过）的路径原样返回；
 * - 裸相对路径（如 `evidence/F01.png` 或 `./broll/clip.mp4`）规范化后调用 `staticFile()`。
 * 避免上游传 `staticFile(...)` 而下游组件又调一次 `staticFile(...)` 导致双斜杠或 404。
 */
export function resolveAssetSrc(src: string): string {
  const trimmed = src.trim();
  if (!trimmed) return '';
  if (ALREADY_RESOLVED_RE.test(trimmed) || trimmed.includes('/public/')) {
    return trimmed;
  }
  const normalized = trimmed.replace(/^\.\/+/, '');
  return staticFile(normalized);
}
