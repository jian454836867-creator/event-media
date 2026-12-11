/**
 * 媒体子序列预挂载（单一事实源）：
 * 镜头内部的多镜硬切 / 循环续播 `<Sequence>` 若不预挂载，新的 `<video>` 会在切换帧才创建，
 * Remotion Player 检测到缓冲即暂停走带，表现为预览「明显卡一下又过去」。
 * 统一提前 `MEDIA_PREMOUNT_SECONDS` 挂载（opacity 0 + 冻结首帧预加载）。
 * Remotion 在 `isRendering === true` 时自动忽略 premountFor，成片导出零影响。
 * 注意：premountFor 不支持 `layout="none"`，调用方须使用默认 absolute-fill 布局。
 */
export const MEDIA_PREMOUNT_SECONDS = 1;

export const mediaPremountFrames = (fps: number): number =>
  Math.max(1, Math.round(fps * MEDIA_PREMOUNT_SECONDS));
