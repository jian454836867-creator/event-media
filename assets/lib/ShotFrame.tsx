import React from 'react';

export type ShotFrameLayout = 'single' | 'split-2col' | 'grid-3card' | 'tree-flow';

export type ShotFrameProps = {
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
 * 统一正文安全区 Flex/Grid 布局骨架组件（严禁主内容区手写 position: absolute; top: Npx）：
 * - 强制将所有正文卡片约束在 bottom >= 176px 的安全视口内
 * - 让浏览器自动计算折行、高度与对齐，再叠加 VoiceReveal 相对归零动效，根治盲写像素导致的压线与裁字
 */
export const ShotFrame: React.FC<ShotFrameProps> = ({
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
      style={{
        position: 'absolute',
        top,
        left: padX,
        right: padX,
        boxSizing: 'border-box',
        minHeight: 0,
        minWidth: 0,
        overflow: 'hidden',
        ...layoutStyle,
        ...style,
        bottom: safeBottom,
      }}
    >
      {children}
    </div>
  );
};

ShotFrame.displayName = 'ShotFrame';
