import React from 'react';
import { Easing, Img, interpolate, useCurrentFrame } from 'remotion';
import { resolveAssetSrc } from '../helpers/resolveAssetSrc';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface FreezeFocusPoint {
  /** 焦点水平百分比（0..100） */
  readonly x: number;
  /** 焦点垂直百分比（0..100） */
  readonly y: number;
}

export interface FreezeAnnotateShotProps extends BaseArchetypeProps {
  /** 顶部检视窗帧标签（如 "CAM-01 · 关键帧"） */
  readonly frameLabel: string;
  /** 画面主标题（用于结构化检视板或底部标题条） */
  readonly headline: string;
  /** 右侧深色批注卡标题 */
  readonly annotationTitle: string;
  /** 右侧深色批注卡说明正文 */
  readonly annotationDetail: string;
  /** 可选定格画面截图路径（相对 public/） */
  readonly imageSrc?: string;
  /** 手绘圈注焦点坐标（百分比 0..100，默认 { x: 48, y: 52 }） */
  readonly focusPct?: FreezeFocusPoint;
  /** 触发定格与圈注绘制的帧号（默认 24） */
  readonly freezeFrame?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const VIEW_W = 1000;
const VIEW_H = 600;

/**
 * 生成略带手绘收笔偏移的超椭圆圈注路径（1.08 圈，收笔不完全闭合）
 */
function buildHandDrawnRingPath(cx: number, cy: number, rx: number, ry: number): string {
  const steps = 96;
  const startAngle = -2.25;
  const exp = 0.72;
  const points: string[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const angle = startAngle + u * Math.PI * 2 * 1.08;
    const tighten = 1 - 0.045 * u;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const px = cx + Math.sign(cosA) * Math.pow(Math.abs(cosA), exp) * rx * tighten;
    const py = cy + Math.sign(sinA) * Math.pow(Math.abs(sinA), exp) * ry * tighten;
    points.push(`${px.toFixed(1)} ${py.toFixed(1)}`);
  }
  return `M ${points.join(' L ')}`;
}

function formatTimecode(frameCount: number): string {
  const safe = Math.max(0, Math.floor(frameCount));
  const seconds = Math.floor(safe / 30);
  const subFrames = safe % 30;
  return `${String(seconds).padStart(2, '0')}:${String(subFrames).padStart(2, '0')}`;
}

/**
 * 受控叙事母版：定格检视与手绘圈注（FreezeAnnotateShot）
 * 左侧编辑部检视画布在 freezeFrame 瞬间定格，时间码切换为 PAUSED，
 * 随后围绕 focusPct 一笔画出手绘圆圈，右侧弹出深色批注说明卡。
 */
export const FreezeAnnotateShot: React.FC<FreezeAnnotateShotProps> = (props) => {
  const {
    shotId,
    theme,
    frameLabel,
    headline,
    annotationTitle,
    annotationDetail,
    imageSrc,
    focusPct = { x: 48, y: 52 },
    freezeFrame = 24,
  } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const safeFreeze = Math.max(6, freezeFrame);
  const frozen = frame >= safeFreeze;
  const cardIn = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);

  // 定格前平滑推轨，抵达 safeFreeze 瞬间刹停归零
  const activeFrame = Math.min(frame, safeFreeze);
  const preFreezeDrift = interpolate(activeFrame, [0, safeFreeze], [-26, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // 定格快门微闪（4 帧自然归零）
  const flashP = frozen
    ? 1 - interpolate(frame, [safeFreeze, safeFreeze + 5], [0, 1], CLAMP_OUT)
    : 0;

  // 手绘圈注与引线绘制
  const ringP = interpolate(frame, [safeFreeze + 3, safeFreeze + 17], [0, 1], CLAMP_OUT);
  const bracketP = interpolate(frame, [safeFreeze, safeFreeze + 10], [0, 1], CLAMP_OUT);
  const calloutP = interpolate(frame, [safeFreeze + 8, safeFreeze + 22], [0, 1], CLAMP_OUT);

  const clampedX = Math.min(82, Math.max(18, focusPct.x));
  const clampedY = Math.min(78, Math.max(22, focusPct.y));
  const cx = (clampedX / 100) * VIEW_W;
  const cy = (clampedY / 100) * VIEW_H;
  const ringPath = buildHandDrawnRingPath(cx, cy, 132, 92);

  const timecodeLabel = formatTimecode(activeFrame);

  return (
    <ArchetypeStage {...props} component="FreezeAnnotateShot" contractProps={props}>
      <ShotFrame
        shotId={shotId}
        layout="split-2col"
        columns="1.32fr 0.88fr"
        top={168}
        bottom={180}
        padX={76}
        gap={32}
      >
        {/* 左栏：编辑部定格检视画布 */}
        <div
          style={{
            borderRadius: 22,
            background: tokens.paperBg,
            border: `2.5px solid ${frozen ? tokens.accent : tokens.surfaceBorder}`,
            boxShadow: tokens.shadowLg,
            display: 'flex',
            flexDirection: 'column',
            opacity: cardIn,
            transform: `translateY(${((1 - cardIn) * 16).toFixed(2)}px)`,
            minHeight: 0,
          }}
        >
          {/* 顶部检视栏 + PAUSED 时间码徽章 */}
          <div
            style={{
              height: 62,
              background: tokens.windowBarBg,
              borderBottom: `1px solid ${tokens.surfaceBorder}`,
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              padding: '0 22px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
              flexShrink: 0,
            }}
          >
            <div
              style={{
                fontSize: 26,
                fontWeight: 800,
                lineHeight: 1.2,
                color: tokens.windowBarInk,
                fontFamily: tokens.monoFamily,
              }}
            >
              {frameLabel}
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '6px 16px',
                borderRadius: 10,
                background: frozen ? tokens.accent : tokens.darkPanelBg,
                color: frozen ? tokens.accentInk : tokens.darkPanelText,
                fontSize: 26,
                fontWeight: 900,
                lineHeight: 1.15,
                fontFamily: tokens.monoFamily,
                flexShrink: 0,
              }}
            >
              {frozen ? (
                <span aria-hidden="true" style={{ display: 'inline-flex', gap: 4 }}>
                  <span
                    style={{
                      width: 5,
                      height: 18,
                      borderRadius: 1.5,
                      background: tokens.accentInk,
                    }}
                  />
                  <span
                    style={{
                      width: 5,
                      height: 18,
                      borderRadius: 1.5,
                      background: tokens.accentInk,
                    }}
                  />
                </span>
              ) : (
                <span
                  aria-hidden="true"
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: '50%',
                    background: tokens.danger,
                  }}
                />
              )}
              <span>{frozen ? `PAUSED · ${timecodeLabel}` : `LIVE · ${timecodeLabel}`}</span>
            </div>
          </div>

          {/* 画布主体：可选图片或结构化视觉板 + 手绘圈注 SVG */}
          <div
            style={{
              position: 'relative',
              flex: 1,
              minHeight: 0,
              background: tokens.surfaceAltBg,
              borderBottomLeftRadius: 20,
              borderBottomRightRadius: 20,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            {imageSrc ? (
              <>
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    overflow: 'hidden',
                    borderBottomLeftRadius: 20,
                    borderBottomRightRadius: 20,
                  }}
                >
                  <Img
                    src={resolveAssetSrc(imageSrc)}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      display: 'block',
                      transform: `translateX(${preFreezeDrift.toFixed(2)}px) scale(1.04)`,
                    }}
                  />
                </div>
                <div
                  style={{
                    position: 'relative',
                    marginTop: 'auto',
                    padding: '18px 26px',
                    background: tokens.scrimStrong,
                    borderBottomLeftRadius: 20,
                    borderBottomRightRadius: 20,
                    fontSize: 30,
                    fontWeight: 800,
                    lineHeight: 1.32,
                    color: tokens.darkPanelText,
                  }}
                >
                  {headline}
                </div>
              </>
            ) : (
              <div
                style={{
                  position: 'relative',
                  flex: 1,
                  padding: '32px 38px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 20,
                  transform: `translateX(${(preFreezeDrift * 0.6).toFixed(2)}px)`,
                }}
              >
                <div aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div
                    style={{
                      height: 20,
                      width: '38%',
                      borderRadius: 6,
                      background: tokens.skeletonLine,
                    }}
                  />
                  <div
                    style={{
                      height: 16,
                      width: '84%',
                      borderRadius: 6,
                      background: tokens.skeletonSoft,
                    }}
                  />
                </div>

                <div
                  style={{
                    padding: '28px 32px',
                    borderRadius: 16,
                    background: tokens.paperBg,
                    border: `1.5px solid ${tokens.surfaceBorder}`,
                    boxShadow: tokens.shadowSm,
                    fontSize: 38,
                    fontWeight: 900,
                    lineHeight: 1.34,
                    color: tokens.paperInk,
                  }}
                >
                  {headline}
                </div>

                <div aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div
                    style={{
                      height: 16,
                      width: '76%',
                      borderRadius: 6,
                      background: tokens.skeletonSoft,
                    }}
                  />
                  <div
                    style={{
                      height: 16,
                      width: '54%',
                      borderRadius: 6,
                      background: tokens.skeletonHighlight,
                    }}
                  />
                </div>
              </div>
            )}

            {/* 取景框四角（定格后弹入） */}
            {bracketP > 0.01 && (
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 18,
                  pointerEvents: 'none',
                  opacity: bracketP,
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    width: 28,
                    height: 28,
                    borderLeft: `4px solid ${tokens.accent}`,
                    borderTop: `4px solid ${tokens.accent}`,
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: 0,
                    width: 28,
                    height: 28,
                    borderRight: `4px solid ${tokens.accent}`,
                    borderTop: `4px solid ${tokens.accent}`,
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    bottom: 0,
                    width: 28,
                    height: 28,
                    borderLeft: `4px solid ${tokens.accent}`,
                    borderBottom: `4px solid ${tokens.accent}`,
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    right: 0,
                    bottom: 0,
                    width: 28,
                    height: 28,
                    borderRight: `4px solid ${tokens.accent}`,
                    borderBottom: `4px solid ${tokens.accent}`,
                  }}
                />
              </div>
            )}

            {/* 手绘圆圈标注 SVG */}
            {ringP > 0.01 && (
              <svg
                aria-hidden="true"
                viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  overflow: 'visible',
                  pointerEvents: 'none',
                }}
              >
                <path
                  d={ringPath}
                  fill="none"
                  stroke={tokens.darkPanelBg}
                  strokeWidth={14}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeOpacity={0.28}
                  pathLength={1}
                  strokeDasharray="1 1"
                  strokeDashoffset={1 - ringP}
                  transform={`rotate(-4 ${cx.toFixed(1)} ${cy.toFixed(1)})`}
                />
                <path
                  d={ringPath}
                  fill="none"
                  stroke={tokens.accent}
                  strokeWidth={9}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  pathLength={1}
                  strokeDasharray="1 1"
                  strokeDashoffset={1 - ringP}
                  transform={`rotate(-4 ${cx.toFixed(1)} ${cy.toFixed(1)})`}
                />
              </svg>
            )}

            {/* 定格快门微闪 */}
            {flashP > 0.01 && (
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 0,
                  borderBottomLeftRadius: 20,
                  borderBottomRightRadius: 20,
                  background: tokens.maskWhite,
                  opacity: 0.45 * flashP,
                  pointerEvents: 'none',
                }}
              />
            )}
          </div>
        </div>

        {/* 右栏：深色定格批注卡 */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            minHeight: 0,
          }}
        >
          <div
            style={{
              borderRadius: 22,
              background: tokens.darkPanelAltBg,
              border: `2.5px solid ${tokens.accent}`,
              boxShadow: tokens.shadowLg,
              padding: '36px 34px',
              display: 'flex',
              flexDirection: 'column',
              gap: 20,
              opacity: calloutP,
              transform: `translateX(${((1 - calloutP) * 26).toFixed(2)}px) scale(${(
                0.96 +
                0.04 * calloutP
              ).toFixed(4)})`,
            }}
          >
            <div
              style={{
                alignSelf: 'flex-start',
                padding: '6px 16px',
                borderRadius: 10,
                background: tokens.accent,
                color: tokens.accentInk,
                fontSize: 26,
                fontWeight: 900,
                lineHeight: 1.2,
                fontFamily: tokens.monoFamily,
              }}
            >
              FREEZE · NOTE
            </div>

            <div
              style={{
                fontSize: 38,
                fontWeight: 900,
                lineHeight: 1.28,
                color: tokens.darkPanelText,
              }}
            >
              {annotationTitle}
            </div>

            <div
              aria-hidden="true"
              style={{
                height: 2,
                width: '100%',
                background: tokens.darkPanelBorder,
              }}
            />

            <div
              style={{
                fontSize: 28,
                fontWeight: 600,
                lineHeight: 1.48,
                color: tokens.darkPanelMuted,
              }}
            >
              {annotationDetail}
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

FreezeAnnotateShot.displayName = 'FreezeAnnotateShot';
