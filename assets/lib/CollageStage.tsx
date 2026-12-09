import React from 'react';
import { AbsoluteFill, Img, OffthreadVideo } from 'remotion';

export type CollageStageProps = {
  /** 明暗交替主题：dark=深灰黑调査底，paper=暖纸白对照底 */
  theme?: 'dark' | 'paper';
  /** L1 可选实拍底图或视频（自动模糊压暗处理） */
  backdropSrc?: string;
  backdropType?: 'image' | 'video';
  /** 背景模糊半径（px，默认 18） */
  backdropBlur?: number;
  /** 背景压暗/柔化不透明度（0–1，默认 dark=0.28 / paper=0.14） */
  backdropOpacity?: number;
  /** 是否显示极淡透视网格（默认 true） */
  showGrid?: boolean;
  /** L4 右上角静默品牌印章（如频道名） */
  brandStamp?: string;
  /** 是否开启极轻胶片暗角纹理（默认 true） */
  showTexture?: boolean;
  children: React.ReactNode;
};

/**
 * 四层画面空间结构容器（负责 L1 背景层 + L4 纹理与品牌印章层）：
 * - L1：虚化底图/实拍 + 极淡透视网格 + 章节明暗交替（dark / paper）
 * - L2/L3：由 children 承载（CutoutHero / TornPaperCard / EvidenceShot）
 * - L4：极轻胶片暗角 + 右上角静默品牌章（避开左上角 SourceCredit 与底部 46px 字幕）
 */
export const CollageStage: React.FC<CollageStageProps> = ({
  theme = 'dark',
  backdropSrc,
  backdropType = 'image',
  backdropBlur = 18,
  backdropOpacity,
  showGrid = true,
  brandStamp = '事件',
  showTexture = true,
  children,
}) => {
  const isPaper = theme === 'paper';
  const baseBg = isPaper ? '#F4F1EA' : '#121418';
  const resolvedOpacity = backdropOpacity ?? (isPaper ? 0.14 : 0.28);
  const gridColor = isPaper ? 'rgba(20, 24, 31, 0.055)' : 'rgba(255, 255, 255, 0.045)';

  return (
    <AbsoluteFill style={{ backgroundColor: baseBg, overflow: 'hidden' }}>
      {/* L1: 模糊压暗背景层 */}
      {backdropSrc && (
        <AbsoluteFill
          style={{
            opacity: resolvedOpacity,
            filter: `blur(${backdropBlur}px) saturate(${isPaper ? 0.55 : 0.72})`,
            transform: 'scale(1.08)',
          }}
        >
          {backdropType === 'video' ? (
            <OffthreadVideo
              src={backdropSrc}
              muted
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            <Img
              src={backdropSrc}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          )}
        </AbsoluteFill>
      )}

      {/* L1: 极淡透视辅助网格 */}
      {showGrid && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            backgroundImage: `linear-gradient(${gridColor} 1px, transparent 1px), linear-gradient(90deg, ${gridColor} 1px, transparent 1px)`,
            backgroundSize: '64px 64px',
            maskImage: 'radial-gradient(ellipse 85% 80% at 50% 50%, black 45%, transparent 100%)',
            WebkitMaskImage: 'radial-gradient(ellipse 85% 80% at 50% 50%, black 45%, transparent 100%)',
          }}
        />
      )}

      {/* L2 + L3: 实体抠图主体、手撕纸卡片与数据层 */}
      <AbsoluteFill>{children}</AbsoluteFill>

      {/* L4: 极轻暗角纹理（不干扰阅读） */}
      {showTexture && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            zIndex: 50,
            background: isPaper
              ? 'radial-gradient(ellipse 92% 88% at 50% 50%, transparent 62%, rgba(20, 18, 14, 0.14) 100%)'
              : 'radial-gradient(ellipse 90% 86% at 50% 50%, transparent 56%, rgba(0, 0, 0, 0.42) 100%)',
          }}
        />
      )}

      {/* L4: 右上角静默品牌章 */}
      {brandStamp && brandStamp.trim() && (
        <div
          style={{
            position: 'absolute',
            top: 48,
            right: 72,
            zIndex: 55,
            padding: '5px 12px',
            borderRadius: 6,
            border: isPaper ? '1px solid rgba(20, 24, 31, 0.16)' : '1px solid rgba(255, 255, 255, 0.14)',
            background: isPaper ? 'rgba(244, 241, 234, 0.72)' : 'rgba(18, 20, 24, 0.58)',
            color: isPaper ? 'rgba(24, 28, 36, 0.62)' : 'rgba(226, 232, 240, 0.56)',
            fontFamily: '"PingFang SC", "Hiragino Sans GB", -apple-system, sans-serif',
            fontSize: 18,
            fontWeight: 600,
            letterSpacing: '0.08em',
            pointerEvents: 'none',
          }}
        >
          {brandStamp.trim()}
        </div>
      )}
    </AbsoluteFill>
  );
};

CollageStage.displayName = 'CollageStage';
