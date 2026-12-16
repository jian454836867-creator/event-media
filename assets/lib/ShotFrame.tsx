import React, { useEffect, useRef, useState } from 'react';
import { getRemotionEnvironment } from 'remotion';
import { isWorkbenchLivePlaying } from './helpers/resolveAssetSrc';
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
/**
 * 判定容器内是否存在处于非恒等 CSS transform（如入场滑入 translate / scale / rotate）的后代元素。
 * 浏览器盒模型中 scrollWidth/scrollHeight 会把 transform 临时位移出的投影计入溢出，
 * 预览态应将其识别为动画过渡而非静态文案排版溢出，避免播放或单帧检视入场过程闪红框。
 */
function hasActiveTransformInSubtree(container: HTMLElement): boolean {
  if (typeof window === 'undefined') return false;
  const selfTransform = window.getComputedStyle(container).transform;
  if (selfTransform && selfTransform !== 'none') return true;
  const nodes = container.querySelectorAll('*');
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (!(node instanceof HTMLElement)) continue;
    if (node.getAttribute('data-hf-preview-warning') === 'true') continue;
    const tf = window.getComputedStyle(node).transform;
    if (tf && tf !== 'none') return true;
  }
  return false;
}

/**
 * 预览态静态排版溢出测量：
 * 1) 先以 O(1) 的 scrollHeight/scrollWidth 快速短路（无溢出直接返回 0）；
 * 2) 若检测到超出，仅当该容器子树不含正在做位移/缩放的 CSS transform 时才视为真实静态排版溢出；
 * 3) 若子树含 transform，则退回无 transform 污染的直接子元素静态布局盒（offsetHeight/offsetWidth）校核，
 *    既杜绝入场动画误报红框，又保留真实文案/卡片撑爆容器时的告警能力。
 */
function measureStaticOverflowPx(container: HTMLElement): number {
  const rawOverflow = Math.max(
    container.scrollHeight - container.clientHeight,
    container.scrollWidth - container.clientWidth,
  );
  if (rawOverflow <= 2) return 0;
  if (!hasActiveTransformInSubtree(container)) {
    return Math.round(rawOverflow);
  }
  let layoutOverflow = 0;
  const cH = container.clientHeight;
  const cW = container.clientWidth;
  for (const child of Array.from(container.children)) {
    if (!(child instanceof HTMLElement)) continue;
    if (child.getAttribute('data-hf-preview-warning') === 'true') continue;
    const sameParent = child.offsetParent === container;
    const relTop = sameParent ? child.offsetTop : child.offsetTop - container.offsetTop;
    const relLeft = sameParent ? child.offsetLeft : child.offsetLeft - container.offsetLeft;
    const childBottomOverflow = relTop + child.offsetHeight - cH;
    const childRightOverflow = relLeft + child.offsetWidth - cW;
    layoutOverflow = Math.max(layoutOverflow, childBottomOverflow, childRightOverflow);
  }
  return layoutOverflow > 2 ? Math.round(layoutOverflow) : 0;
}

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

  useEffect(() => {
    if (isRendering) return;
    // 连续播放期跳过逐帧 DOM 盒模型测量，并清除既有红框，零主线程回流
    if (isWorkbenchLivePlaying(isRendering)) {
      setPreviewOverflowPx((prev) => (prev === 0 ? prev : 0));
      return;
    }
    // 暂停/拖拽时间轴期采用 120ms 静置防抖：拖拽滑块过程中自动取消上一帧定时器，消除每帧同步回流与 getComputedStyle 阻塞；停稳后立即精准显影真实溢出红框
    const timer = window.setTimeout(() => {
      if (isWorkbenchLivePlaying(isRendering)) return;
      const el = rootRef.current;
      if (!el) return;
      let maxOverflow = measureStaticOverflowPx(el);
      for (const child of Array.from(el.children)) {
        if (!(child instanceof HTMLElement)) continue;
        if (child.getAttribute('data-hf-preview-warning') === 'true') continue;
        maxOverflow = Math.max(maxOverflow, measureStaticOverflowPx(child));
      }
      const next = maxOverflow > 2 ? Math.round(maxOverflow) : 0;
      setPreviewOverflowPx((prev) => (prev === next ? prev : next));
    }, 120);
    return () => window.clearTimeout(timer);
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
