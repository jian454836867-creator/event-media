import { getRemotionEnvironment, staticFile } from 'remotion';

const ALREADY_RESOLVED_RE = /^(?:https?:|data:|blob:|file:|\/)/i;
const PROXYABLE_EXT_RE = /\.(?:mp4|mov|webm|png|jpe?g|webp)$/i;
// 音频文件体积小且需保持波形采样精度，严禁走视觉降采样代理
const SKIP_PROXY_DIR_RE = /^(?:audio|narration|sfx|bgmlib)\//i;

declare global {
  interface Window {
    __WB_PREVIEW_QUALITY__?: 'smooth' | 'fast' | 'full';
    __WB_PREVIEW_PLAYING__?: boolean;
  }
}

/** 工作台实时连续播放态（非正式渲染且浏览器正在播放） */
export function isWorkbenchLivePlaying(isRendering: boolean): boolean {
  return (
    !isRendering &&
    typeof window !== 'undefined' &&
    window.__WB_PREVIEW_PLAYING__ === true
  );
}

/** 工作台降负预览画质态（流畅 smooth / 极速 fast；原画 full 与正式导出均返回 false） */
export function isWorkbenchReducedPreview(isRendering: boolean): boolean {
  return (
    !isRendering &&
    typeof window !== 'undefined' &&
    (window.__WB_PREVIEW_QUALITY__ === 'smooth' || window.__WB_PREVIEW_QUALITY__ === 'fast')
  );
}

/**
 * 幂等资源路径解析（带工作台实时预览代理双轨物理隔离）：
 * - 已含 `/public/`、`http://`、`https://`、`data:`、`blob:`、`file:` 或以 `/` 开头的路径原样返回；
 * - 严格三锁隔离：仅当 `isRendering === false` + 浏览器环境 + `quality` 为 `smooth` 或 `fast` + 视觉重资产时，
 *   路由至本地 Vite `/__wb_proxy__/` 流（代理未就绪时透明回退原文件）；
 * - 正式成片渲染（`isRendering === true`）、`verify-episode` 静帧 QA、工作台「原画」档与全部音频资产 100% 返回原始 `staticFile(...)`。
 */
export function resolveAssetSrc(src: string): string {
  const trimmed = src.trim();
  if (!trimmed) return '';
  if (ALREADY_RESOLVED_RE.test(trimmed) || trimmed.includes('/public/')) {
    return trimmed;
  }
  const normalized = trimmed.replace(/^\.\/+/, '');

  let isRendering = true;
  try {
    isRendering = getRemotionEnvironment().isRendering;
  } catch {
    isRendering = true;
  }

  if (
    isWorkbenchReducedPreview(isRendering) &&
    PROXYABLE_EXT_RE.test(normalized) &&
    !SKIP_PROXY_DIR_RE.test(normalized)
  ) {
    const encoded = normalized.split('/').map(encodeURIComponent).join('/');
    return `/__wb_proxy__/${encoded}`;
  }

  return staticFile(normalized);
}
