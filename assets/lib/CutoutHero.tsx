import React from 'react';
import { Easing, Img, interpolate, useCurrentFrame } from 'remotion';
import { resolveAssetSrc } from './helpers/resolveAssetSrc';

export type CutoutHeroProps = {
  /** 透明底 PNG 抠图路径（优先实物照 / 官网图 / 原视频帧抠图） */
  src: string;
  /** 触发入场帧（支持 cue()）；跨镜延续时设 persist=true 跳过入场 */
  at?: number;
  /** 调查模式建议 13–23f（0.43–0.77s），动完即完全静止 */
  entranceFrames?: number;
  /** 跨镜延续标志：为 true 时首帧即静止在位，不重复入场 */
  persist?: boolean;
  /** 描边宽度（px，默认 4px 米白轮廓） */
  outlineWidth?: number;
  outlineColor?: string;
  /** 静止姿态旋转角度（度，默认 -2） */
  rotate?: number;
  /** 容器定位与尺寸（支持大比例出画 bleed） */
  style?: React.CSSProperties;
  /** 若为 AI 生成概念物件，必须传 true 自动挂「AI 概念示意，非涉事实物」标 */
  isAiConcept?: boolean;
};

const CLAMP = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/**
 * L2 实体抠图主体层：
 * - 4px 米白实拍剪纸描边，支持大比例出画与跨镜持久停留
 * - 入场短（13–23f）、停留稳（动完立刻静止，绝不持续晃动）
 * - AI 概念物件强制自带合规免责标
 */
export const CutoutHero: React.FC<CutoutHeroProps> = ({
  src,
  at = 0,
  entranceFrames = 16,
  persist = false,
  outlineWidth = 4,
  outlineColor = '#F7F4EC',
  rotate = -2,
  style,
  isAiConcept = false,
}) => {
  const frame = useCurrentFrame();
  const safeDur = Math.max(13, Math.min(23, entranceFrames));
  const p = persist
    ? 1
    : interpolate(frame, [at, at + safeDur], [0, 1], {
        ...CLAMP,
        easing: Easing.out(Easing.cubic),
      });

  if (p <= 0.001) return null;

  const ty = (1 - p) * 28;
  const sc = 0.96 + 0.04 * p;
  const w = Math.max(1, outlineWidth);
  const strokeFilter = [
    `drop-shadow(${w}px 0 0 ${outlineColor})`,
    `drop-shadow(-${w}px 0 0 ${outlineColor})`,
    `drop-shadow(0 ${w}px 0 ${outlineColor})`,
    `drop-shadow(0 -${w}px 0 ${outlineColor})`,
    `drop-shadow(${w}px ${w}px 0 ${outlineColor})`,
    `drop-shadow(-${w}px -${w}px 0 ${outlineColor})`,
    `drop-shadow(0 18px 30px rgba(0, 0, 0, 0.36))`,
  ].join(' ');

  const resolvedSrc = resolveAssetSrc(src);
  if (!resolvedSrc) return null;

  const { transform: extraTransform, ...restStyle } = style ?? {};
  const motionTransform = `translateY(${ty.toFixed(2)}px) scale(${sc.toFixed(4)}) rotate(${rotate}deg)`;
  const combinedTransform = extraTransform ? `${motionTransform} ${extraTransform}` : motionTransform;

  return (
    <>
      <div
        style={{
          position: 'absolute',
          opacity: p,
          zIndex: 20,
          pointerEvents: 'none',
          ...restStyle,
          transform: combinedTransform,
        }}
      >
        <Img
          src={resolvedSrc}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            filter: strokeFilter,
          }}
        />
      </div>
      {/* AI 概念免责标独立锚定在画面左上安全区，不随主体出画 bleed 被裁切 */}
      {isAiConcept && (
        <div
          style={{
            position: 'absolute',
            left: 76,
            top: 48,
            zIndex: 55,
            padding: '5px 12px',
            borderRadius: 6,
            background: 'rgba(15, 18, 24, 0.82)',
            border: '1px solid rgba(255, 255, 255, 0.2)',
            color: '#F8FAFC',
            fontFamily: '"PingFang SC", "Hiragino Sans GB", -apple-system, sans-serif',
            fontSize: 16,
            fontWeight: 500,
            whiteSpace: 'nowrap',
            opacity: p,
            pointerEvents: 'none',
          }}
        >
          AI 概念示意，非涉事实物
        </div>
      )}
    </>
  );
};

CutoutHero.displayName = 'CutoutHero';
