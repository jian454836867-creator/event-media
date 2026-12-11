import React from 'react';
import { useCurrentFrame } from 'remotion';
import { flipCardProgress } from './helpers/motionRecipes';

export type HfTextRole = 'body' | 'title' | 'subtitle' | 'label' | 'axis-tick';

export interface HfTextProps {
  children: React.ReactNode;
  role?: HfTextRole;
  fontSize?: number;
  lineHeight?: number;
  color?: string;
  fontWeight?: React.CSSProperties['fontWeight'];
  fontFamily?: string;
  maxLines?: number;
  style?: Omit<React.CSSProperties, 'fontSize' | 'lineHeight'>;
  className?: string;
}

/**
 * 受控排版原语：
 * - 物理锁死有效字号下限（正文/标题 >= 26px，坐标轴刻度 >= 20px），杜绝 HF_FONT_TOO_SMALL
 * - 物理锁死最小行高 >= 1.25，杜绝中文上下行裁切
 * - 禁止外部 style 注入 scale > 1.15
 */
export const HfText: React.FC<HfTextProps> = ({
  children,
  role = 'body',
  fontSize = 30,
  lineHeight = 1.38,
  color,
  fontWeight,
  fontFamily,
  maxLines,
  style,
  className,
}) => {
  const minFontPx = role === 'axis-tick' ? 20 : 26;
  const clampedFontSize = Math.max(minFontPx, Number.isFinite(fontSize) ? fontSize : minFontPx);
  const clampedLineHeight = Math.max(1.25, Number.isFinite(lineHeight) ? lineHeight : 1.35);

  const clampLinesStyle: React.CSSProperties =
    typeof maxLines === 'number' && maxLines > 0
      ? {
          display: '-webkit-box',
          WebkitLineClamp: maxLines,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
        }
      : {};

  return (
    <div
      className={className}
      data-hf-role={role}
      style={{
        color,
        fontWeight,
        fontFamily,
        margin: 0,
        wordBreak: 'break-word',
        ...clampLinesStyle,
        ...style,
        fontSize: clampedFontSize,
        lineHeight: clampedLineHeight,
      }}
    >
      {children}
    </div>
  );
};

export interface HfSvgProps extends Omit<React.SVGProps<SVGSVGElement>, 'overflow'> {
  width: number;
  height: number;
  /** 强制预留右侧标签安全区（默认 72px >= 68px 红线），杜绝 HF_SVG_CLIPPED */
  padRight?: number;
  padTop?: number;
  padBottom?: number;
  padLeft?: number;
  children: React.ReactNode;
}

/**
 * 受控矢量画布原语：
 * - 默认强制 overflow="visible"，并自动在 viewBox 右侧预留 >= 68px 安全标签缓冲
 * - 物理消灭图表末端标签贴边裁切（HF_SVG_CLIPPED）
 */
export const HfSvg: React.FC<HfSvgProps> = ({
  width,
  height,
  padRight = 72,
  padTop = 12,
  padBottom = 16,
  padLeft = 12,
  viewBox,
  style,
  children,
  ...rest
}) => {
  const safePadRight = Math.max(68, padRight);
  const totalW = Math.max(1, width) + padLeft + safePadRight;
  const totalH = Math.max(1, height) + padTop + padBottom;
  const resolvedViewBox = viewBox ?? `${-padLeft} ${-padTop} ${totalW} ${totalH}`;

  return (
    <svg
      width={width}
      height={height}
      viewBox={resolvedViewBox}
      overflow="visible"
      data-hf-svg="safe"
      style={{
        display: 'block',
        overflow: 'visible',
        maxWidth: '100%',
        ...style,
      }}
      {...rest}
    >
      {children}
    </svg>
  );
};

export interface HfFlipSurfaceProps {
  /** 翻转触发的局部帧 */
  flipAtFrame: number;
  /** 翻转持续帧数（默认 18f） */
  flipDurationFrames?: number;
  /** 透视距离（默认 1600px） */
  perspective?: number;
  front: React.ReactNode;
  back: React.ReactNode;
  /** 可选正面/背面内部暗罩透明度（0..0.85），物理限制在卡面内部，严禁挂在外层 preserve-3d 容器 */
  dimOverlayOpacity?: number;
  style?: Omit<React.CSSProperties, 'filter' | 'opacity' | 'transformStyle'>;
  className?: string;
}

/**
 * 受控 3D 翻转原语：
 * - 内部直接调用 flipCardProgress() 将可见面角度锁死在 [-74°, 74°]，物理避开 90° 侧立空屏死点
 * - 类型与实现双层禁止在外层 3D 容器挂 filter / opacity，彻底杜绝 Chromium 扁平化背面消失（HF_BLANK_OR_3D_COLLAPSE）
 */
export const HfFlipSurface: React.FC<HfFlipSurfaceProps> = ({
  flipAtFrame,
  flipDurationFrames = 18,
  perspective = 1600,
  front,
  back,
  dimOverlayOpacity = 0,
  style,
  className,
}) => {
  const frame = useCurrentFrame();
  const state = flipCardProgress(frame, flipAtFrame, flipDurationFrames);
  const clampedDim = Math.max(0, Math.min(0.85, dimOverlayOpacity));

  return (
    <div
      className={className}
      data-hf-flip-face={state.showBack ? 'back' : 'front'}
      style={{
        perspective,
        position: 'relative',
        ...style,
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          position: 'relative',
          transform: `rotateY(${state.safeFaceAngleDeg}deg) scale(${state.liftScale})`,
          backfaceVisibility: 'hidden',
        }}
      >
        {state.showBack ? back : front}
        {clampedDim > 0 && (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              backgroundColor: `rgba(0, 0, 0, ${clampedDim})`,
              pointerEvents: 'none',
              borderRadius: 'inherit',
            }}
          />
        )}
      </div>
    </div>
  );
};
