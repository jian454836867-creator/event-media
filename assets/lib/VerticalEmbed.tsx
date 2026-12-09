import React from 'react';
import { AbsoluteFill, OffthreadVideo } from 'remotion';

export type VerticalEmbedProps = {
  /** 竖屏原始实拍视频路径 */
  src: string;
  /** 裁除顶部黑边/平台 UI 条比例（百分比，默认 8） */
  cropTopPct?: number;
  /** 裁除底部黑边/平台 UI 条比例（百分比，默认 10） */
  cropBottomPct?: number;
  /** 居中竖屏窗口宽度（px，1920 宽画布下默认 540） */
  frameWidth?: number;
  /** 竖屏圆角（px，默认 16） */
  borderRadius?: number;
  /** 是否静音（默认 true，由主旁白主导） */
  muted?: boolean;
  /** 原片起始偏置帧（秒） */
  startFrom?: number;
};

/**
 * 竖屏原片居中内嵌组件：
 * - 裁除竖屏原片顶底黑边或平台 UI 条后居中呈现
 * - 自动用同源视频模糊压暗铺满 16:9 背景，杜绝生硬黑边
 */
export const VerticalEmbed: React.FC<VerticalEmbedProps> = ({
  src,
  cropTopPct = 8,
  cropBottomPct = 10,
  frameWidth = 540,
  borderRadius = 16,
  muted = true,
  startFrom = 0,
}) => {
  const safeTop = Math.max(0, Math.min(35, cropTopPct));
  const safeBottom = Math.max(0, Math.min(35, cropBottomPct));
  const scaleY = 100 / Math.max(30, 100 - safeTop - safeBottom);
  const shiftPct = (safeBottom - safeTop) / 2;

  return (
    <AbsoluteFill style={{ backgroundColor: '#0E1014', overflow: 'hidden' }}>
      {/* 同源模糊压暗打底 */}
      <AbsoluteFill
        style={{
          filter: 'blur(34px) brightness(0.36) saturate(0.75)',
          transform: 'scale(1.18)',
        }}
      >
        <OffthreadVideo
          src={src}
          muted
          startFrom={startFrom}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      </AbsoluteFill>

      {/* 居中去顶底条竖屏主体 */}
      <AbsoluteFill
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          paddingTop: 42,
          paddingBottom: 112,
        }}
      >
        <div
          style={{
            width: frameWidth,
            height: '100%',
            borderRadius,
            overflow: 'hidden',
            boxShadow: '0 24px 64px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.14)',
            backgroundColor: '#000',
            position: 'relative',
          }}
        >
          <OffthreadVideo
            src={src}
            muted={muted}
            startFrom={startFrom}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transform: `scale(${scaleY.toFixed(4)}) translateY(${shiftPct.toFixed(2)}%)`,
            }}
          />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

VerticalEmbed.displayName = 'VerticalEmbed';
