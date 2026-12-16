import { afterEach, describe, expect, it, vi } from 'vitest';

const envState = { isRendering: false };

vi.mock('remotion', () => ({
  getRemotionEnvironment: () => ({ isRendering: envState.isRendering }),
  staticFile: (p: string) => `/public/${p.replace(/^\/+/, '')}`,
}));

import { isWorkbenchLivePlaying, isWorkbenchReducedPreview, resolveAssetSrc } from '../resolveAssetSrc';

const testHost: {
  window?: {
    __WB_PREVIEW_QUALITY__?: 'smooth' | 'fast' | 'full';
    __WB_PREVIEW_PLAYING__?: boolean;
  };
} = globalThis;

afterEach(() => {
  envState.isRendering = false;
  delete testHost.window;
});

describe('resolveAssetSrc 物理隔离与双轨分流对抗测试', () => {
  it('导出渲染态（isRendering=true）即使 window.__WB_PREVIEW_QUALITY__="fast" 也 100% 直出原始高清路径', () => {
    envState.isRendering = true;
    testHost.window = { __WB_PREVIEW_QUALITY__: 'fast', __WB_PREVIEW_PLAYING__: true };

    const img = resolveAssetSrc('evidence/F06.png');
    const vid = resolveAssetSrc('raw/p1_ev_cutopen_saw.mp4');

    expect(img).toBe('/public/evidence/F06.png');
    expect(vid).toBe('/public/raw/p1_ev_cutopen_saw.mp4');
    expect(img).not.toContain('/__wb_proxy__/');
    expect(vid).not.toContain('/__wb_proxy__/');
    expect(isWorkbenchLivePlaying(true)).toBe(false);
    expect(isWorkbenchReducedPreview(true)).toBe(false);
  });

  it('工作台原画档（quality="full"）在 isRendering=false 时同样 100% 直出原始路径', () => {
    envState.isRendering = false;
    testHost.window = { __WB_PREVIEW_QUALITY__: 'full', __WB_PREVIEW_PLAYING__: false };

    expect(resolveAssetSrc('evidence/F01.png')).toBe('/public/evidence/F01.png');
    expect(resolveAssetSrc('raw/clip.mp4')).toBe('/public/raw/clip.mp4');
    expect(isWorkbenchReducedPreview(false)).toBe(false);
    expect(isWorkbenchLivePlaying(false)).toBe(false);
  });

  it('工作台流畅/极速档仅将视觉重资产路由至 /__wb_proxy__/，音频始终直通原文件', () => {
    envState.isRendering = false;
    testHost.window = { __WB_PREVIEW_QUALITY__: 'smooth', __WB_PREVIEW_PLAYING__: true };

    expect(resolveAssetSrc('evidence/F06.png')).toBe('/__wb_proxy__/evidence/F06.png');
    expect(resolveAssetSrc('./raw/p1_ev_cutopen_saw.mp4')).toBe('/__wb_proxy__/raw/p1_ev_cutopen_saw.mp4');
    expect(resolveAssetSrc('narration/S01.wav')).toBe('/public/narration/S01.wav');
    expect(resolveAssetSrc('audio/bgm/theme.mp3')).toBe('/public/audio/bgm/theme.mp3');
    expect(isWorkbenchReducedPreview(false)).toBe(true);
    expect(isWorkbenchLivePlaying(false)).toBe(true);
  });

  it('对已解析的绝对路径、URL 或 /public/ 路径保持幂等', () => {
    envState.isRendering = false;
    testHost.window = { __WB_PREVIEW_QUALITY__: 'fast' };

    expect(resolveAssetSrc('/public/evidence/F01.png')).toBe('/public/evidence/F01.png');
    expect(resolveAssetSrc('https://example.com/a.mp4')).toBe('https://example.com/a.mp4');
    expect(resolveAssetSrc('')).toBe('');
  });
});
