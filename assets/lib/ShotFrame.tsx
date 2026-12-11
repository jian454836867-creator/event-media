import React, { useLayoutEffect, useRef, useState } from 'react';
import { getRemotionEnvironment } from 'remotion';
import { useHyperFramesAuditProbe } from './HyperFramesLayoutProbe';

export type ShotFrameLayout = 'single' | 'split-2col' | 'grid-3card' | 'tree-flow';

export type ShotFrameProps = {
  /** 可选镜头 ID（如 "S04"），写入 data-hf-shot 供渲染期 DOM 几何门禁精准定位 */
  shotId?: string;
  /**
   * 标准化零绝对定位布局骨架（源自 HyperFrames 先静态 Flex/Grid 排版理念）：
   * - single: 居中单主角（大公式 / 单张核心卡）
   * - split-2col: 左右双栏对比 / 左图右字（默认 1fr 1fr，可通过 columns 覆盖如 "1.2fr 0.8fr"）
   * - grid-3card: 三列等宽卡片矩阵（彻底消除手工算 x/y 导致的重叠或溢出）
   * - tree-flow: 纵向居中 Flex 树状流（搭配行间独立 SVG 引线，永不压线）
   */
  layout?: ShotFrameLayout;
  /** 自定义 Grid 列比（仅 split-2col / grid-3card 生效） */
  columns?: string;
  /** 顶部安全距（默认 168px，预留给镜头主标题与副标题） */
  top?: number;
  /** 底部安全距（锁定 >= 176px，严禁压到 bottom:114 SourceCredit 与 bottom:24 字幕） */
  bottom?: number;
  /** 左右安全距（默认 76px） */
  padX?: number;
  /** 槽位间距（px，默认 28） */
  gap?: number;
  style?: React.CSSProperties;
  children: React.ReactNode;
};

/**
 * 统一正文安全区 Flex/Grid 布局骨架组件（ShotFrame 2.0）：
 * - 强制将所有正文卡片约束在 bottom >= 176px 的安全视口内
 * - 注入 data-hf-frame / data-hf-shot / data-hf-layout / data-hf-safe-bottom 探针标记
 * - 开发预览态（!isRendering）自动检测溢出并以红框显影提示；正式渲染态与 QA 抽帧由 HyperFramesLayoutProbe 硬阻断
 */
export const ShotFrame: React.FC<ShotFrameProps> = ({
  shotId,
  layout = 'single',
  columns,
  top = 168,
  bottom = 180,
  padX = 76,
  gap = 28,
  style,
  children,
}) => {
  const styleBottom = typeof style?.bottom === 'number' ? style.bottom : bottom;
  const safeBottom = Math.max(176, bottom, styleBottom);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [previewOverflowPx, setPreviewOverflowPx] = useState(0);

  useHyperFramesAuditProbe(shotId);

  let isRendering = true;
  try {
    isRendering = getRemotionEnvironment().isRendering;
  } catch {
    isRendering = true;
  }

  useLayoutEffect(() => {
    if (isRendering) return;
    // 连续播放期跳过逐帧 DOM 盒模型测量，仅在暂停态/首帧检视时显影红框，零主线程回流
    if (
      typeof window !== 'undefined' &&
      (window as Window & { __WB_PREVIEW_PLAYING__?: boolean }).__WB_PREVIEW_PLAYING__ === true
    ) {
      return;
    }
    const el = rootRef.current;
    if (!el) return;
    let maxOverflow = Math.max(
      el.scrollHeight - el.clientHeight,
      el.scrollWidth - el.clientWidth,
    );
    for (const child of Array.from(el.children)) {
      if (!(child instanceof HTMLElement)) continue;
      if (child.getAttribute('data-hf-preview-warning') === 'true') continue;
      maxOverflow = Math.max(
        maxOverflow,
        child.scrollHeight - child.clientHeight,
        child.scrollWidth - child.clientWidth,
      );
    }
    const next = maxOverflow > 2 ? Math.round(maxOverflow) : 0;
    setPreviewOverflowPx((prev) => (prev === next ? prev : next));
  });

  const showPreviewWarning = !isRendering && previewOverflowPx > 0;

  const layoutStyle: React.CSSProperties =
    layout === 'split-2col'
      ? {
          display: 'grid',
          gridTemplateColumns: columns ?? '1fr 1fr',
          gap,
          alignItems: 'stretch',
        }
      : layout === 'grid-3card'
        ? {
            display: 'grid',
            gridTemplateColumns: columns ?? 'repeat(3, minmax(0, 1fr))',
            gap,
            alignItems: 'stretch',
          }
        : layout === 'tree-flow'
          ? {
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 0,
            }
          : {
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap,
            };

  return (
    <div
      ref={rootRef}
      data-hf-frame="root"
      data-hf-shot={shotId}
      data-hf-layout={layout}
      data-hf-safe-bottom={safeBottom}
      style={{
        position: 'absolute',
        top,
        left: padX,
        right: padX,
        boxSizing: 'border-box',
        minHeight: 0,
        minWidth: 0,
        overflow: showPreviewWarning ? 'visible' : 'hidden',
        outline: showPreviewWarning ? '3px dashed #ff3b30' : undefined,
        ...layoutStyle,
        ...style,
        bottom: safeBottom,
      }}
    >
      {showPreviewWarning && (
        <div
          data-hf-preview-warning="true"
          style={{
            position: 'absolute',
            top: -34,
            left: 0,
            zIndex: 99,
            padding: '4px 10px',
            borderRadius: 6,
            background: 'rgba(185, 28, 28, 0.94)',
            color: '#fff',
            fontSize: 16,
            fontWeight: 700,
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          [溢出 +{previewOverflowPx}px · 请精简文案或拆分子分镜]
        </div>
      )}
      {children}
    </div>
  );
};

ShotFrame.displayName = 'ShotFrame';
