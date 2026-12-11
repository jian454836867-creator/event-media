import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export type ScanLockVariant = 'bracket' | 'scanline' | 'reticle';

export interface ScanLockBlockSpec {
  /** 条款编号或短标签（如 "§ 4.2"、"CLAUSE 03"） */
  readonly label: string;
  /** 条款正文内容 */
  readonly text: string;
  /** 是否为被扫描锁定的目标条款 */
  readonly flagged?: boolean;
}

export interface ScanLockShotProps extends BaseArchetypeProps {
  /** 扫描锁定视觉样式（默认 'scanline'） */
  readonly variant?: ScanLockVariant;
  /** 文档窗口标题（如 "用户服务协议 · 修订版"） */
  readonly docTitle: string;
  /** 文档条款块（建议 3–4 条） */
  readonly blocks: readonly ScanLockBlockSpec[];
  /** 锁定后显示在目标条款旁的标记徽章文案（如 "免责陷阱"、"核心变更"） */
  readonly stampLabel: string;
  /** 扫描锁定触发帧（默认 Math.min(Math.round(duration * 0.36), duration - 105)） */
  readonly lockFrame?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const CLAMP_IN_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.inOut(Easing.cubic),
} as const;

/**
 * 受控叙事母版：文档扫描锁定（ScanLockShot）
 * 融合 ReticleLockOn / ScanBracketSweep / ScanlineAnnotateFocus：
 * 编辑部浅色文档窗口展示 3–4 条条款，扫描线/角标框/准星自上而下扫过并在 lockFrame 阻尼定格于 flagged 条款。
 */
export const ScanLockShot: React.FC<ScanLockShotProps> = (props) => {
  const {
    shotId,
    duration,
    theme,
    variant = 'scanline',
    docTitle,
    blocks,
    stampLabel,
  } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const defaultLockFrame = Math.max(
    18,
    Math.min(Math.round(duration * 0.36), duration - 105),
  );
  const lockFrame = props.lockFrame ?? defaultLockFrame;

  const blockCount = Math.max(1, blocks.length);
  const flaggedIdxRaw = blocks.findIndex((b) => b.flagged);
  const targetIndex =
    flaggedIdxRaw >= 0 ? flaggedIdxRaw : Math.min(1, blockCount - 1);

  const winP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);

  // 扫描阶段（8 -> lockFrame）与锁定阶段（lockFrame -> lockFrame + 14）
  const scanStart = Math.min(8, Math.max(0, lockFrame - 10));
  const sweepP = interpolate(frame, [scanStart, Math.max(scanStart + 1, lockFrame)], [0, 1], CLAMP_IN_OUT);
  const lockP = interpolate(frame, [lockFrame, lockFrame + 10], [0, 1], CLAMP_OUT);
  const stampP = interpolate(frame, [lockFrame + 2, lockFrame + 12], [0, 1], CLAMP_OUT);

  // 阻尼过冲：仅在 lockFrame .. lockFrame + 14 内衰减，14 帧后严格归零无抖动
  const lockAge = Math.max(0, frame - lockFrame);
  const damp = lockAge < 14 ? 1 - lockAge / 14 : 0;
  const overshootPct =
    lockAge > 0 && lockAge < 14
      ? Math.sin((lockAge / 14) * Math.PI * 1.5) * 2.2 * damp * damp
      : 0;

  const slotHeightPct = 100 / blockCount;
  const targetTopPct = targetIndex * slotHeightPct;
  const targetCenterPct = targetTopPct + slotHeightPct * 0.5;

  const currentTopPct = Math.max(
    0,
    Math.min(100 - slotHeightPct, sweepP * targetTopPct + overshootPct),
  );
  const currentCenterPct = Math.max(
    4,
    Math.min(96, 6 + sweepP * (targetCenterPct - 6) + overshootPct),
  );

  const isLocked = frame >= lockFrame;
  const dimOpacity = interpolate(frame, [lockFrame, lockFrame + 10], [1, 0.44], CLAMP_OUT);
  const scanColor = isLocked ? tokens.stampColor : tokens.accent;

  // 准星仅在装饰 SVG 上做入场收敛，绝不缩放文本容器
  const reticleScale =
    frame < lockFrame
      ? 1.18
      : 1 + (1 - lockP) * 0.18 - overshootPct * 0.015;
  const reticleRotateDeg = interpolate(
    frame,
    [scanStart, Math.max(scanStart + 1, lockFrame)],
    [-24, 0],
    CLAMP_OUT,
  );

  return (
    <ArchetypeStage {...props} component="ScanLockShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={120}>
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: 20,
            background: tokens.paperBg,
            border: `1.5px solid ${tokens.surfaceBorder}`,
            boxShadow: tokens.shadowLg,
            display: 'flex',
            flexDirection: 'column',
            boxSizing: 'border-box',
            opacity: winP,
            transform: `translateY(${((1 - winP) * 16).toFixed(2)}px)`,
          }}
        >
          {/* 文档窗口顶栏 */}
          <div
            style={{
              height: 58,
              background: tokens.windowBarBg,
              borderBottom: `1px solid ${tokens.surfaceBorder}`,
              borderTopLeftRadius: 19,
              borderTopRightRadius: 19,
              padding: '0 26px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 20,
              flexShrink: 0,
            }}
          >
            <div aria-hidden="true" style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
              <span style={{ width: 14, height: 14, borderRadius: '50%', background: tokens.dotRed }} />
              <span style={{ width: 14, height: 14, borderRadius: '50%', background: tokens.dotYellow }} />
              <span style={{ width: 14, height: 14, borderRadius: '50%', background: tokens.dotGreen }} />
            </div>

            <div
              style={{
                fontSize: 26,
                fontWeight: 800,
                color: tokens.paperInk,
                fontFamily: tokens.monoFamily,
                whiteSpace: 'nowrap',
              }}
            >
              {docTitle}
            </div>

            <div
              style={{
                padding: '4px 14px',
                borderRadius: 999,
                background: isLocked
                  ? `color-mix(in srgb, ${tokens.stampColor} 16%, transparent)`
                  : `color-mix(in srgb, ${tokens.accent} 22%, transparent)`,
                color: isLocked ? tokens.stampColor : tokens.paperInk,
                fontSize: 26,
                fontWeight: 800,
                fontFamily: tokens.monoFamily,
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              {isLocked ? 'LOCKED' : 'SCAN'}
            </div>
          </div>

          {/* 条款主体区 + 扫描覆盖层 */}
          <div
            style={{
              position: 'relative',
              flex: 1,
              minHeight: 0,
              padding: '22px 34px',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div
              style={{
                position: 'relative',
                flex: 1,
                minHeight: 0,
                display: 'grid',
                gridTemplateRows: `repeat(${blockCount}, minmax(0, 1fr))`,
                gap: 16,
              }}
            >
              {blocks.map((block, idx) => {
                const isTarget = idx === targetIndex;
                const rowIn = interpolate(frame, [4 + idx * 3, 14 + idx * 3], [0, 1], CLAMP_OUT);
                const rowOpacity = rowIn * (isTarget ? 1 : dimOpacity);
                const activeHighlight = isTarget ? lockP : 0;

                return (
                  <div
                    key={`clause-${idx}`}
                    style={{
                      position: 'relative',
                      minHeight: 0,
                      borderRadius: 16,
                      background:
                        activeHighlight > 0.02
                          ? `color-mix(in srgb, ${tokens.accent} ${(activeHighlight * 16).toFixed(1)}%, ${tokens.surfaceAltBg})`
                          : tokens.surfaceAltBg,
                      border:
                        activeHighlight > 0.02
                          ? `3px solid ${tokens.accent}`
                          : `1.5px solid ${tokens.surfaceBorder}`,
                      boxShadow: activeHighlight > 0.5 ? tokens.shadowMd : 'none',
                      padding: '14px 26px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 24,
                      boxSizing: 'border-box',
                      opacity: rowOpacity,
                    }}
                  >
                    {/* 左侧条款编号 + 正文 */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 20,
                        flex: 1,
                        minWidth: 0,
                      }}
                    >
                      <div
                        style={{
                          padding: '6px 14px',
                          borderRadius: 10,
                          background:
                            isTarget && isLocked
                              ? tokens.accent
                              : `color-mix(in srgb, ${tokens.paperInk} 8%, transparent)`,
                          color: isTarget && isLocked ? tokens.accentInk : tokens.paperInk,
                          fontSize: 26,
                          fontWeight: 900,
                          fontFamily: tokens.monoFamily,
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}
                      >
                        {block.label}
                      </div>

                      <div
                        style={{
                          fontSize: 30,
                          fontWeight: isTarget && isLocked ? 800 : 600,
                          lineHeight: 1.32,
                          color: tokens.paperInk,
                          minWidth: 0,
                        }}
                      >
                        {block.text}
                      </div>
                    </div>

                    {/* 目标条款锁定徽章 */}
                    {isTarget && (
                      <div
                        style={{
                          padding: '8px 20px',
                          borderRadius: 10,
                          border: `2.5px solid ${tokens.stampColor}`,
                          background: `color-mix(in srgb, ${tokens.stampColor} 12%, ${tokens.paperBg})`,
                          color: tokens.stampColor,
                          fontSize: 26,
                          fontWeight: 900,
                          fontFamily: tokens.monoFamily,
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                          opacity: stampP,
                          transform: `translateX(${((1 - stampP) * 16).toFixed(2)}px)`,
                        }}
                      >
                        {stampLabel}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* 变体 1：Scanline 水平扫描光束 */}
              {variant === 'scanline' && (
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: -10,
                    right: -10,
                    top: `${currentCenterPct.toFixed(2)}%`,
                    height: 4,
                    marginTop: -2,
                    background: scanColor,
                    boxShadow: `0 0 18px ${scanColor}`,
                    opacity: isLocked ? interpolate(frame, [lockFrame, lockFrame + 16], [1, 0], CLAMP_OUT) : 0.95,
                    pointerEvents: 'none',
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      bottom: 4,
                      height: 44,
                      background: `linear-gradient(to top, color-mix(in srgb, ${scanColor} 26%, transparent), transparent)`,
                    }}
                  />
                </div>
              )}

              {/* 变体 2：Bracket 四角 L 型锁定框 */}
              {variant === 'bracket' && (
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: -8,
                    right: -8,
                    top: `${currentTopPct.toFixed(2)}%`,
                    height: `calc(${slotHeightPct.toFixed(2)}% - 12px)`,
                    pointerEvents: 'none',
                  }}
                >
                  <svg
                    viewBox="0 0 1000 160"
                    preserveAspectRatio="none"
                    width="100%"
                    height="100%"
                    style={{ overflow: 'visible', display: 'block' }}
                  >
                    <g
                      fill="none"
                      stroke={scanColor}
                      strokeWidth="6"
                      strokeLinecap="square"
                      vectorEffect="non-scaling-stroke"
                    >
                      <path d="M 0 28 L 0 0 L 28 0" />
                      <path d="M 972 0 L 1000 0 L 1000 28" />
                      <path d="M 0 132 L 0 160 L 28 160" />
                      <path d="M 972 160 L 1000 160 L 1000 132" />
                    </g>
                  </svg>
                </div>
              )}

              {/* 变体 3：Reticle 精密十字准星锁定 */}
              {variant === 'reticle' && (
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    top: `${currentCenterPct.toFixed(2)}%`,
                    height: 0,
                    pointerEvents: 'none',
                  }}
                >
                  {/* 水平细准线 */}
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      top: -1,
                      height: 2,
                      background: `color-mix(in srgb, ${scanColor} 45%, transparent)`,
                    }}
                  />
                  {/* 右中精密准星环 */}
                  <svg
                    viewBox="0 0 100 100"
                    width="88"
                    height="88"
                    style={{
                      position: 'absolute',
                      right: 220,
                      top: -44,
                      overflow: 'visible',
                      transform: `scale(${reticleScale.toFixed(3)}) rotate(${reticleRotateDeg.toFixed(2)}deg)`,
                    }}
                  >
                    <circle
                      cx="50"
                      cy="50"
                      r="34"
                      fill="none"
                      stroke={scanColor}
                      strokeWidth="3.5"
                      strokeDasharray="16 10"
                    />
                    <circle cx="50" cy="50" r="6" fill={scanColor} />
                    <line x1="50" y1="4" x2="50" y2="20" stroke={scanColor} strokeWidth="3.5" />
                    <line x1="50" y1="80" x2="50" y2="96" stroke={scanColor} strokeWidth="3.5" />
                    <line x1="4" y1="50" x2="20" y2="50" stroke={scanColor} strokeWidth="3.5" />
                    <line x1="80" y1="50" x2="96" y2="50" stroke={scanColor} strokeWidth="3.5" />
                  </svg>
                </div>
              )}
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

ScanLockShot.displayName = 'ScanLockShot';
