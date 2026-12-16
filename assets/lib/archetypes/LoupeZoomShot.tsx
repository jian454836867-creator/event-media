import React from 'react';
import { Easing, Img, interpolate, useCurrentFrame } from 'remotion';
import { resolveAssetSrc } from '../helpers/resolveAssetSrc';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface LoupeZoomShotProps extends BaseArchetypeProps {
  /** 窗口标题 */
  readonly windowTitle: string;
  /** 可选原件截图路径（相对 public/，如 "evidence/F03.png"）；传入即自动加载真图并在放大镜内执行 1.85× 光学局部放大 */
  readonly imageSrc?: string;
  /** 可选文档原文补充行（最多 2 条）；未传 imageSrc 时与 stops 自动渲染为真实可读的档案页 */
  readonly docLines?: readonly string[];
  /** 放大镜聚焦的站点文案（2 个站点依次移动） */
  readonly stops: readonly [
    { readonly title: string; readonly detail: string; readonly xPct: number; readonly yPct: number },
    { readonly title: string; readonly detail: string; readonly xPct: number; readonly yPct: number },
  ];
  /** 切换到第 2 站的帧号（默认 48） */
  readonly switchFrame?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 30：Optical Bento 3.0 双环光学折射放大镜 × 双站明暗分舱巡检（LoupeZoomShot）
 * - 传入 imageSrc 时：底图显示真实原件截图，且圆形放大镜内以 clipPath + 1.85× scale 呈现真实局部放大画面
 * - 未传 imageSrc 时：自动调用 stops 与 docLines 生成双条款档案原件页，放大镜滑过处同样呈现 1.85× 光学局部放大（零空灰框骨架）
 */
export const LoupeZoomShot: React.FC<LoupeZoomShotProps> = (props) => {
  const { shotId, theme, windowTitle, imageSrc, docLines, stops, switchFrame = 48 } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const inP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const moveP = interpolate(frame, [switchFrame, switchFrame + 16], [0, 1], CLAMP_OUT);
  const activeIdx = moveP < 0.5 ? 0 : 1;
  const lx = interpolate(moveP, [0, 1], [stops[0].xPct, stops[1].xPct]);
  const ly = interpolate(moveP, [0, 1], [stops[0].yPct, stops[1].yPct]);

  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  const renderDocumentSurface = (magnifiedClone: boolean) => {
    if (imageSrc) {
      return (
        <Img
          src={resolveAssetSrc(imageSrc)}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: 'block',
            opacity: magnifiedClone ? 1 : 0.82,
          }}
        />
      );
    }

    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          padding: '16px 20px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: 12,
          boxSizing: 'border-box',
        }}
      >
        {stops.map((st, idx) => {
          const focused = activeIdx === idx;
          return (
            <div
              key={`doc-clause-${idx}`}
              style={{
                flex: 1,
                minHeight: 0,
                borderRadius: 14,
                background: focused ? tokens.skeletonHighlight : tokens.surfaceBg,
                border: `${focused ? '2px' : '1px'} solid ${focused ? tokens.accent : tokens.surfaceBorder}`,
                padding: '14px 18px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 6,
                boxSizing: 'border-box',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <span
                  style={{
                    fontSize: 26,
                    fontWeight: 900,
                    lineHeight: 1.22,
                    color: focused ? tokens.paperInk : paperInk,
                    wordBreak: 'break-word',
                  }}
                >
                  {`0${idx + 1} · ${st.title}`}
                </span>
                <VectorIcon name="doc" color={focused ? tokens.paperInk : paperMuted} size={22} />
              </div>
              <div
                style={{
                  fontSize: 26,
                  fontWeight: 700,
                  lineHeight: 1.32,
                  color: focused ? tokens.paperInk : paperMuted,
                  wordBreak: 'break-word',
                }}
              >
                {docLines?.[idx] ?? st.detail}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const lensRadiusPx = 92;

  return (
    <ArchetypeStage {...props} component="LoupeZoomShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          style={{
            opacity: inP,
            transform: `translateY(${((1 - inP) * 14).toFixed(2)}px)`,
          }}
        >
          {/* 左舱：文档视窗与 1.85× 真实光学折射放大镜 */}
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              flex: '1.16 1 0%',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div
              style={{
                minHeight: 54,
                padding: '10px 22px',
                background: tokens.recessedWellBg,
                borderBottom: `1px solid ${tokens.surfaceBorder}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
                flexShrink: 0,
                boxSizing: 'border-box',
              }}
            >
              <div aria-hidden="true" style={{ display: 'flex', gap: 9, flexShrink: 0 }}>
                <span style={{ width: 13, height: 13, borderRadius: '50%', background: tokens.dotRed }} />
                <span style={{ width: 13, height: 13, borderRadius: '50%', background: tokens.dotYellow }} />
                <span style={{ width: 13, height: 13, borderRadius: '50%', background: tokens.dotGreen }} />
              </div>
              <div
                style={{
                  fontSize: 26,
                  fontWeight: 800,
                  lineHeight: 1.25,
                  color: paperInk,
                  fontFamily: tokens.monoFamily,
                  minWidth: 0,
                  wordBreak: 'break-word',
                  textAlign: 'center',
                }}
              >
                {windowTitle}
              </div>
              <div aria-hidden="true" style={{ flexShrink: 0 }}>
                <VectorIcon name="search" color={tokens.info} size={22} />
              </div>
            </div>

            <div
              style={{
                position: 'relative',
                flex: 1,
                minHeight: 0,
                margin: 14,
                borderRadius: 16,
                background: tokens.recessedWellBg,
                boxShadow: tokens.recessedWellShadow,
                border: `1px solid ${tokens.surfaceBorder}`,
                overflow: 'hidden',
              }}
            >
              {/* 底稿层（真图或自动生成的真实数据条款页） */}
              <div style={{ position: 'absolute', inset: 0 }}>{renderDocumentSurface(false)}</div>

              {/* 巡检轨迹虚线与站点锚标 */}
              <svg
                aria-hidden="true"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  overflow: 'visible',
                  pointerEvents: 'none',
                }}
              >
                <line
                  x1={stops[0].xPct}
                  y1={stops[0].yPct}
                  x2={stops[1].xPct}
                  y2={stops[1].yPct}
                  stroke={tokens.info}
                  strokeWidth={0.6}
                  strokeDasharray="2 2"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>

              {stops.map((st, idx) => (
                <div
                  key={`anchor-${idx}`}
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: `${st.xPct}%`,
                    top: `${st.yPct}%`,
                    width: 22,
                    height: 22,
                    transform: 'translate(-50%, -50%)',
                    borderRadius: '50%',
                    background: activeIdx === idx ? tokens.accent : tokens.surfaceBg,
                    border: `2.5px solid ${activeIdx === idx ? tokens.darkPanelBg : tokens.info}`,
                  }}
                />
              ))}

              {/* 透镜内部 1.85× 真实局部放大光学层（以 lx%, ly% 为不动点精确对齐，overflow:hidden 隔离缩放投影） */}
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 0,
                  overflow: 'hidden',
                  clipPath: `circle(${lensRadiusPx}px at ${lx.toFixed(2)}% ${ly.toFixed(2)}%)`,
                  WebkitClipPath: `circle(${lensRadiusPx}px at ${lx.toFixed(2)}% ${ly.toFixed(2)}%)`,
                  pointerEvents: 'none',
                  background: tokens.surfaceBg,
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    transformOrigin: `${lx.toFixed(2)}% ${ly.toFixed(2)}%`,
                    transform: 'scale(1.85)',
                  }}
                >
                  {renderDocumentSurface(true)}
                </div>
              </div>

              {/* 双环光学玻璃折射镜框与高光圈 */}
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: `${lx.toFixed(2)}%`,
                  top: `${ly.toFixed(2)}%`,
                  width: lensRadiusPx * 2 + 6,
                  height: lensRadiusPx * 2 + 6,
                  transform: 'translate(-50%, -50%)',
                  borderRadius: '50%',
                  border: `7px solid ${tokens.darkPanelBg}`,
                  boxShadow: `${tokens.shadowLg}, 0 0 28px ${tokens.accentGlow}`,
                  background: `radial-gradient(circle at 28% 24%, color-mix(in srgb, ${tokens.maskWhite} 34%, transparent) 0%, transparent 52%)`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  pointerEvents: 'none',
                  boxSizing: 'border-box',
                }}
              >
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    borderRadius: '50%',
                    border: `3.5px solid ${tokens.accent}`,
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>
          </PaperChamber>

          {/* 右侧双站分舱：当前激活站用 TitaniumVault 高亮锁定，另一站用 PaperChamber */}
          <div
            style={{
              flex: '0.84 1 0%',
              minWidth: 0,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            {stops.map((stop, idx) => {
              const isActive = activeIdx === idx;
              const stepLabel = idx === 0 ? 'LOUPE · 01 / 02' : 'LOUPE · 02 / 02';
              const titleFontSize = stop.title.length > 18 ? 30 : 34;
              const detailFontSize = stop.detail.length > 46 ? 26 : 28;

              if (isActive) {
                return (
                  <TitaniumVault
                    key={`stop-${idx}`}
                    tokens={tokens}
                    topBeamColor={tokens.accent}
                    topBeamGlow={tokens.accentGlow}
                    glowColor={tokens.accentSoft}
                    borderColor={tokens.accent}
                    watermark={idx === 0 ? '01' : '02'}
                    style={{
                      flex: 1,
                      padding: '20px 26px',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                      <BentoPill
                        tokens={tokens}
                        text={stepLabel}
                        bg={tokens.accent}
                        fg={tokens.accentInk}
                        icon="target"
                        mono
                      />
                    </div>
                    <div
                      style={{
                        fontSize: titleFontSize,
                        fontWeight: 900,
                        lineHeight: 1.26,
                        color: tokens.darkPanelText,
                        wordBreak: 'break-word',
                      }}
                    >
                      {stop.title}
                    </div>
                    <div
                      style={{
                        fontSize: detailFontSize,
                        fontWeight: 600,
                        lineHeight: 1.34,
                        color: tokens.textSecondary,
                        wordBreak: 'break-word',
                      }}
                    >
                      {stop.detail}
                    </div>
                  </TitaniumVault>
                );
              }

              return (
                <PaperChamber
                  key={`stop-${idx}`}
                  tokens={tokens}
                  style={{
                    flex: 1,
                    padding: '20px 26px',
                    justifyContent: 'space-between',
                    gap: 10,
                    opacity: 0.78,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <BentoPill
                      tokens={tokens}
                      text={stepLabel}
                      bg={tokens.recessedWellBg}
                      fg={paperMuted}
                      borderColor={tokens.surfaceBorder}
                      mono
                    />
                  </div>
                  <div
                    style={{
                      fontSize: titleFontSize,
                      fontWeight: 800,
                      lineHeight: 1.26,
                      color: paperInk,
                      wordBreak: 'break-word',
                    }}
                  >
                    {stop.title}
                  </div>
                  <div
                    style={{
                      fontSize: detailFontSize,
                      fontWeight: 600,
                      lineHeight: 1.34,
                      color: paperMuted,
                      wordBreak: 'break-word',
                    }}
                  >
                    {stop.detail}
                  </div>
                </PaperChamber>
              );
            })}
          </div>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

LoupeZoomShot.displayName = 'LoupeZoomShot';
