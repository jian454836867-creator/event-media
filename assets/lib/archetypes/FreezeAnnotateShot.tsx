import React from 'react';
import { Easing, Img, interpolate, useCurrentFrame } from 'remotion';
import { resolveAssetSrc } from '../helpers/resolveAssetSrc';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault, VectorIcon } from './bento';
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
 * 受控叙事母版：Optical Bento 3.0 电影级黑钛取景器画幅 + 双环光学锁定靶心 + 高反差悬浮批注分舱（FreezeAnnotateShot）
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

  const activeFrame = Math.min(frame, safeFreeze);
  const preFreezeDrift = interpolate(activeFrame, [0, safeFreeze], [-26, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const flashP = frozen
    ? 1 - interpolate(frame, [safeFreeze, safeFreeze + 5], [0, 1], CLAMP_OUT)
    : 0;

  const ringP = interpolate(frame, [safeFreeze + 3, safeFreeze + 17], [0, 1], CLAMP_OUT);
  const bracketP = interpolate(frame, [safeFreeze, safeFreeze + 10], [0, 1], CLAMP_OUT);
  const calloutP = interpolate(frame, [safeFreeze + 8, safeFreeze + 22], [0, 1], CLAMP_OUT);

  const clampedX = Math.min(82, Math.max(18, focusPct.x));
  const clampedY = Math.min(78, Math.max(22, focusPct.y));
  const cx = (clampedX / 100) * VIEW_W;
  const cy = (clampedY / 100) * VIEW_H;
  const ringPath = buildHandDrawnRingPath(cx, cy, 132, 92);

  const timecodeLabel = formatTimecode(activeFrame);
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;
  const headlineSize = headline.length > 28 ? 31 : 36;
  const noteTitleSize = annotationTitle.length > 22 ? 32 : 36;
  const noteDetailSize = annotationDetail.length > 58 ? 27 : 29;

  return (
    <ArchetypeStage {...props} component="FreezeAnnotateShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          style={{
            opacity: cardIn,
            transform: `translateY(${((1 - cardIn) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 左舱：电影级黑钛取景器画幅 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={frozen ? tokens.accent : undefined}
            topBeamGlow={tokens.accentGlow}
            glowColor={frozen ? tokens.accentSoft : tokens.infoSoft}
            borderColor={frozen ? tokens.accent : tokens.vaultBorder}
            style={{
              flex: '1.30 1 0%',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* 顶部取景器 HUD 状态栏 */}
            <div
              style={{
                minHeight: 58,
                padding: '10px 22px',
                background: tokens.vaultWellBg,
                borderBottom: `1px solid ${tokens.vaultWellBorder}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
                flexShrink: 0,
                boxSizing: 'border-box',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <VectorIcon name="target" color={frozen ? tokens.accent : tokens.info} size={24} />
                <span
                  style={{
                    fontSize: 26,
                    fontWeight: 800,
                    lineHeight: 1.2,
                    color: tokens.darkPanelText,
                    fontFamily: tokens.monoFamily,
                    minWidth: 0,
                    wordBreak: 'break-word',
                  }}
                >
                  {frameLabel}
                </span>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '5px 16px',
                  borderRadius: 10,
                  background: frozen ? tokens.accent : tokens.darkPanelBg,
                  color: frozen ? tokens.accentInk : tokens.darkPanelText,
                  border: `1px solid ${frozen ? tokens.accent : tokens.vaultWellBorder}`,
                  fontSize: 26,
                  fontWeight: 900,
                  lineHeight: 1.15,
                  fontFamily: tokens.monoFamily,
                  flexShrink: 0,
                }}
              >
                {frozen ? (
                  <span aria-hidden="true" style={{ display: 'inline-flex', gap: 4 }}>
                    <span style={{ width: 5, height: 17, borderRadius: 1.5, background: tokens.accentInk }} />
                    <span style={{ width: 5, height: 17, borderRadius: 1.5, background: tokens.accentInk }} />
                  </span>
                ) : (
                  <span
                    aria-hidden="true"
                    style={{
                      width: 11,
                      height: 11,
                      borderRadius: '50%',
                      background: tokens.danger,
                      boxShadow: `0 0 10px ${tokens.dangerGlow}`,
                    }}
                  />
                )}
                <span>{frozen ? `PAUSED · ${timecodeLabel}` : `LIVE · ${timecodeLabel}`}</span>
              </div>
            </div>

            {/* 取景器画布主体 + 双环光学锁定靶心 */}
            <div
              style={{
                position: 'relative',
                flex: 1,
                minHeight: 0,
                margin: 14,
                borderRadius: 16,
                background: tokens.darkPanelBg,
                border: `1px solid ${tokens.vaultWellBorder}`,
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              {imageSrc ? (
                <>
                  <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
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
                      padding: '16px 24px',
                      background: tokens.scrimStrong,
                      borderTop: `1px solid ${tokens.vaultWellBorder}`,
                      fontSize: 29,
                      fontWeight: 800,
                      lineHeight: 1.32,
                      color: tokens.darkPanelText,
                      wordBreak: 'break-word',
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
                    padding: '26px 32px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 16,
                    transform: `translateX(${(preFreezeDrift * 0.6).toFixed(2)}px)`,
                  }}
                >
                  <div aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ height: 18, width: '38%', borderRadius: 6, background: tokens.vaultWellBorder }} />
                    <div style={{ height: 14, width: '82%', borderRadius: 5, background: tokens.vaultWellBg }} />
                  </div>

                  <div
                    style={{
                      padding: '24px 28px',
                      borderRadius: 16,
                      background: tokens.vaultWellBg,
                      border: `1.5px solid ${tokens.vaultWellBorder}`,
                      fontSize: headlineSize,
                      fontWeight: 900,
                      lineHeight: 1.34,
                      color: tokens.darkPanelText,
                      wordBreak: 'break-word',
                    }}
                  >
                    {headline}
                  </div>

                  <div aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ height: 14, width: '74%', borderRadius: 5, background: tokens.vaultWellBg }} />
                    <div style={{ height: 14, width: '52%', borderRadius: 5, background: tokens.accentSoft }} />
                  </div>
                </div>
              )}

              {/* 取景框四角 L 标 */}
              {bracketP > 0.01 && (
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: 16,
                    pointerEvents: 'none',
                    opacity: bracketP,
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      top: 0,
                      width: 26,
                      height: 26,
                      borderLeft: `4px solid ${tokens.accent}`,
                      borderTop: `4px solid ${tokens.accent}`,
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      right: 0,
                      top: 0,
                      width: 26,
                      height: 26,
                      borderRight: `4px solid ${tokens.accent}`,
                      borderTop: `4px solid ${tokens.accent}`,
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      bottom: 0,
                      width: 26,
                      height: 26,
                      borderLeft: `4px solid ${tokens.accent}`,
                      borderBottom: `4px solid ${tokens.accent}`,
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      right: 0,
                      bottom: 0,
                      width: 26,
                      height: 26,
                      borderRight: `4px solid ${tokens.accent}`,
                      borderBottom: `4px solid ${tokens.accent}`,
                    }}
                  />
                </div>
              )}

              {/* 双环光学锁定靶心 + 手绘圈注 SVG */}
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
                  <circle
                    cx={cx.toFixed(1)}
                    cy={cy.toFixed(1)}
                    r={44}
                    fill="none"
                    stroke={tokens.info}
                    strokeWidth={2.5}
                    strokeDasharray="10 8"
                    opacity={ringP * 0.85}
                  />
                  <circle
                    cx={cx.toFixed(1)}
                    cy={cy.toFixed(1)}
                    r={10}
                    fill={tokens.accent}
                    opacity={ringP}
                  />
                  <path
                    d={ringPath}
                    fill="none"
                    stroke={tokens.scrimStrong}
                    strokeWidth={14}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    pathLength={1}
                    strokeDasharray="1 1"
                    strokeDashoffset={1 - ringP}
                    transform={`rotate(-4 ${cx.toFixed(1)} ${cy.toFixed(1)})`}
                  />
                  <path
                    d={ringPath}
                    fill="none"
                    stroke={tokens.accent}
                    strokeWidth={8.5}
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
                    background: tokens.maskWhite,
                    opacity: 0.42 * flashP,
                    pointerEvents: 'none',
                  }}
                />
              )}
            </div>
          </TitaniumVault>

          {/* 右舱：高反差悬浮批注 PaperChamber */}
          <PaperChamber
            tokens={tokens}
            dots
            borderColor={frozen ? tokens.accent : tokens.surfaceBorder}
            style={{
              flex: '0.90 1 0%',
              padding: '28px 30px',
              justifyContent: 'space-between',
              gap: 18,
              opacity: calloutP,
              transform: `translateX(${((1 - calloutP) * 24).toFixed(2)}px)`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <BentoPill
                tokens={tokens}
                text="FREEZE · NOTE"
                bg={tokens.accent}
                fg={tokens.accentInk}
                icon="target"
                mono
              />
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 16,
                flex: 1,
                minWidth: 0,
              }}
            >
              <div
                style={{
                  fontSize: noteTitleSize,
                  fontWeight: 900,
                  lineHeight: 1.28,
                  color: paperInk,
                  wordBreak: 'break-word',
                }}
              >
                {annotationTitle}
              </div>

              <div
                style={{
                  padding: '20px 22px',
                  borderRadius: 16,
                  background: tokens.recessedWellBg,
                  boxShadow: tokens.recessedWellShadow,
                  border: `1px solid ${tokens.surfaceBorder}`,
                  borderLeft: `4px solid ${tokens.accent}`,
                  fontSize: noteDetailSize,
                  fontWeight: 600,
                  lineHeight: 1.4,
                  color: paperMuted,
                  wordBreak: 'break-word',
                }}
              >
                {annotationDetail}
              </div>
            </div>
          </PaperChamber>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

FreezeAnnotateShot.displayName = 'FreezeAnnotateShot';
