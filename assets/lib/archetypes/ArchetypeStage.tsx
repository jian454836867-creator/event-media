import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import '../motionFonts.css';
import { ChannelBadge } from '../ChannelBadge';
import { LoopingBgVideo } from '../LoopingBgVideo';
import { ShotHeader } from '../ShotHeader';
import { SourceCredit } from '../SourceCredit';
import { resolveArchetypeTheme } from '../themeTokens';
import type { BaseArchetypeProps } from './types';

export interface ArchetypeStageProps extends BaseArchetypeProps {
  readonly children: React.ReactNode;
}

/**
 * 所有受控叙事母版的统一底层舞台（默认「编辑部浅色 UI」light-ui）：
 * - light-ui / zhangfei：1:1 复刻 motionlib wallBg 深灰品牌字墙（实心「事件」+ 空心斜体「SHIJIAN」交错缓移 + 柔焦径向暗角）
 * - cut-desk / renzhi / xuge：双点环境聚光 + 透视地板网格
 * - bridge_data 支持 background.mode === 'looping_video' 低干扰过桥底片
 */
export const ArchetypeStage: React.FC<ArchetypeStageProps> = ({
  duration,
  header,
  background,
  source,
  theme,
  channelName = '事件',
  hideHeader = false,
  children,
}) => {
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);
  const bgMode = background?.mode ?? 'canvas_grid';
  const wallPrimary = background?.wallPrimary ?? '事件';
  const wallSecondary = background?.wallSecondary ?? 'SHIJIAN';
  const useBrandWall = tokens.preset === 'light-ui' || tokens.preset === 'zhangfei';
  const tSec = frame / 30;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: tokens.canvasBg,
        color: tokens.textPrimary,
        fontFamily: tokens.fontFamily,
        overflow: 'hidden',
      }}
    >
      {bgMode === 'looping_video' && background?.videoSrc ? (
        <LoopingBgVideo
          src={background.videoSrc}
          clipDurationInFrames={background.clipDurationInFrames ?? 180}
          startFrom={background.startFrom ?? 0}
          durationInFrames={duration}
          darkenOpacity={background.darkenOpacity ?? 0.72}
          blurPx={background.blurPx ?? 2}
        />
      ) : (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            overflow: 'hidden',
          }}
        >
          {/* 编辑部浅色 UI（light-ui）与 zhangfei 标志性品牌字墙：「事件」+「SHIJIAN」 */}
          {bgMode === 'canvas_grid' && useBrandWall && (
            <>
              <svg
                viewBox="0 0 1920 1080"
                width="1920"
                height="1080"
                style={{ position: 'absolute', inset: 0 }}
              >
                {Array.from({ length: 10 }, (_, r) => {
                  const y = r * 132 + 44;
                  const shift = -((tSec * 14 + (r % 2) * 260) % 720) - 220;
                  return (
                    <g key={`wall-row-${r}`}>
                      {Array.from({ length: 5 }, (_, k) => {
                        const baseX = shift + k * 720;
                        return (
                          <g key={`cell-${r}-${k}`}>
                            <text
                              x={baseX}
                              y={y}
                              fill={tokens.wallInkPrimary}
                              fontSize="92"
                              fontWeight="900"
                              fontFamily={tokens.fontFamily}
                            >
                              {wallPrimary}
                            </text>
                            <text
                              x={baseX + 240}
                              y={y}
                              fill="none"
                              stroke={tokens.wallInkOutline}
                              strokeWidth="2.5"
                              fontSize="92"
                              fontWeight="900"
                              fontStyle="italic"
                              letterSpacing="4"
                              fontFamily={tokens.latinFamily}
                            >
                              {wallSecondary}
                            </text>
                          </g>
                        );
                      })}
                    </g>
                  );
                })}
              </svg>
              {/* 复刻 core.js wallBg 的柔焦径向暗角 */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background:
                    'radial-gradient(circle 1250px at 38% 40%, rgba(255,255,255,0.04) 0%, rgba(0,0,0,0.55) 100%)',
                }}
              />
            </>
          )}

          {/* cut-desk / renzhi / xuge 环境聚光 + 透视地板网格 */}
          {bgMode === 'canvas_grid' && !useBrandWall && (
            <>
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: `radial-gradient(ellipse 56% 52% at 22% 18%, ${tokens.stageGlowA} 0%, transparent 70%), radial-gradient(ellipse 50% 48% at 84% 20%, ${tokens.stageGlowB} 0%, transparent 72%)`,
                }}
              />
              <svg
                viewBox="0 0 1920 340"
                width="1920"
                height="340"
                preserveAspectRatio="none"
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: 0,
                  height: 340,
                  opacity: 0.72,
                }}
              >
                <defs>
                  <linearGradient id={`floorFade-${tokens.preset}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
                    <stop offset="28%" stopColor="#FFFFFF" stopOpacity="0.65" />
                    <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.18" />
                  </linearGradient>
                  <mask id={`floorMask-${tokens.preset}`}>
                    <rect width="1920" height="340" fill={`url(#floorFade-${tokens.preset})`} />
                  </mask>
                </defs>
                <g mask={`url(#floorMask-${tokens.preset})`} stroke={tokens.gridLine} strokeWidth="1.2">
                  {[0, 26, 58, 96, 142, 196, 258, 330].map((y) => (
                    <line key={`h-${y}`} x1="0" y1={y} x2="1920" y2={y} />
                  ))}
                  {Array.from({ length: 19 }, (_, idx) => {
                    const ratio = (idx - 9) / 9;
                    const topX = 960 + ratio * 640;
                    const botX = 960 + ratio * 1580;
                    return <line key={`v-${idx}`} x1={topX} y1={0} x2={botX} y2={340} />;
                  })}
                </g>
              </svg>
            </>
          )}
        </div>
      )}

      {!hideHeader && (
        <ShotHeader
          eyebrow={header.eyebrow}
          title={header.title}
          subtitle={header.subtitle}
          theme={tokens}
        />
      )}

      {children}

      {source && (
        <SourceCredit
          source={source.source}
          date={source.date}
          tag={source.tag}
          duration={duration}
        />
      )}
      <ChannelBadge name={channelName} theme={tokens.isLight ? 'paper' : 'dark'} />
    </AbsoluteFill>
  );
};

ArchetypeStage.displayName = 'ArchetypeStage';
