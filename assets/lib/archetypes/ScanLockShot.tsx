import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault, VectorIcon } from './bento';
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
 * 受控叙事母版：Optical Bento 3.0 文档扫描锁定（ScanLockShot）
 * 非焦点条款在 PaperChamber 中柔和退景，被锁定的异常条款以 TitaniumVault 立体拔高锁定。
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

  const scanStart = Math.min(8, Math.max(0, lockFrame - 10));
  const sweepP = interpolate(frame, [scanStart, Math.max(scanStart + 1, lockFrame)], [0, 1], CLAMP_IN_OUT);
  const lockP = interpolate(frame, [lockFrame, lockFrame + 10], [0, 1], CLAMP_OUT);
  const stampP = interpolate(frame, [lockFrame + 2, lockFrame + 12], [0, 1], CLAMP_OUT);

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
  const dimOpacity = interpolate(frame, [lockFrame, lockFrame + 10], [1, 0.42], CLAMP_OUT);
  const scanColor = isLocked ? tokens.stampColor : tokens.accent;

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

  const dense = blockCount >= 4;
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;

  return (
    <ArchetypeStage {...props} component="ScanLockShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={80}>
        <BentoChassis
          tokens={tokens}
          style={{
            opacity: winP,
            transform: `translateY(${((1 - winP) * 16).toFixed(2)}px)`,
          }}
        >
          <PaperChamber
            tokens={tokens}
            dots
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* 文档窗口顶栏 */}
            <div
              style={{
                minHeight: 58,
                padding: '10px 26px',
                background: tokens.recessedWellBg,
                borderBottom: `1px solid ${tokens.surfaceBorder}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 20,
                flexShrink: 0,
                boxSizing: 'border-box',
              }}
            >
              <div aria-hidden="true" style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
                <span style={{ width: 13, height: 13, borderRadius: '50%', background: tokens.dotRed }} />
                <span style={{ width: 13, height: 13, borderRadius: '50%', background: tokens.dotYellow }} />
                <span style={{ width: 13, height: 13, borderRadius: '50%', background: tokens.dotGreen }} />
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  minWidth: 0,
                  flex: 1,
                  justifyContent: 'center',
                }}
              >
                <VectorIcon name="doc" color={tokens.info} size={23} />
                <span
                  style={{
                    fontSize: 26,
                    fontWeight: 800,
                    lineHeight: 1.25,
                    color: paperInk,
                    fontFamily: tokens.monoFamily,
                    minWidth: 0,
                    wordBreak: 'break-word',
                  }}
                >
                  {docTitle}
                </span>
              </div>

              <BentoPill
                tokens={tokens}
                text={isLocked ? 'LOCKED' : 'SCAN'}
                bg={isLocked ? tokens.dangerSoft : tokens.accentSoft}
                fg={isLocked ? tokens.stampColor : paperInk}
                borderColor={isLocked ? tokens.stampColor : tokens.accent}
                ledColor={isLocked ? tokens.stampColor : tokens.accent}
                ledGlow={isLocked ? tokens.dangerGlow : tokens.accentGlow}
                mono
              />
            </div>

            {/* 条款主体区 + 扫描覆盖层 */}
            <div
              style={{
                position: 'relative',
                flex: 1,
                minHeight: 0,
                padding: dense ? '14px 26px' : '20px 30px',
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
                  gap: dense ? 10 : 14,
                }}
              >
                {blocks.map((block, idx) => {
                  const isTarget = idx === targetIndex;
                  const rowIn = interpolate(frame, [4 + idx * 3, 14 + idx * 3], [0, 1], CLAMP_OUT);
                  const rowOpacity = rowIn * (isTarget ? 1 : dimOpacity);
                  const textSize = dense || block.text.length > 44 ? 27 : 30;

                  if (isTarget && isLocked) {
                    return (
                      <TitaniumVault
                        key={`clause-${idx}`}
                        tokens={tokens}
                        topBeamColor={tokens.accent}
                        topBeamGlow={tokens.accentGlow}
                        glowColor={tokens.dangerSoft}
                        borderColor={tokens.accent}
                        borderRadius={18}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: dense ? '10px 22px' : '14px 26px',
                          gap: 20,
                          opacity: rowOpacity,
                          transform: `translateY(${(-2 * lockP).toFixed(2)}px)`,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 18,
                            flex: 1,
                            minWidth: 0,
                          }}
                        >
                          <div
                            style={{
                              padding: '5px 14px',
                              borderRadius: 10,
                              background: tokens.accent,
                              color: tokens.accentInk,
                              fontSize: 26,
                              fontWeight: 900,
                              lineHeight: 1.2,
                              fontFamily: tokens.monoFamily,
                              flexShrink: 0,
                            }}
                          >
                            {block.label}
                          </div>

                          <div
                            style={{
                              fontSize: textSize,
                              fontWeight: 800,
                              lineHeight: 1.3,
                              color: tokens.darkPanelText,
                              minWidth: 0,
                              wordBreak: 'break-word',
                            }}
                          >
                            {block.text}
                          </div>
                        </div>

                        <BentoPill
                          tokens={tokens}
                          icon="alert"
                          text={stampLabel}
                          bg={tokens.dangerSoft}
                          fg={tokens.danger}
                          borderColor={tokens.danger}
                          mono
                          style={{
                            opacity: stampP,
                            transform: `translateX(${((1 - stampP) * 14).toFixed(2)}px)`,
                            whiteSpace: 'normal',
                            flexShrink: 0,
                            maxWidth: 320,
                          }}
                        />
                      </TitaniumVault>
                    );
                  }

                  return (
                    <div
                      key={`clause-${idx}`}
                      style={{
                        position: 'relative',
                        minHeight: 0,
                        minWidth: 0,
                        borderRadius: 16,
                        background: tokens.recessedWellBg,
                        boxShadow: tokens.recessedWellShadow,
                        border: `1.5px solid ${tokens.surfaceBorder}`,
                        padding: dense ? '10px 22px' : '14px 26px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 20,
                        boxSizing: 'border-box',
                        opacity: rowOpacity,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 18,
                          flex: 1,
                          minWidth: 0,
                        }}
                      >
                        <div
                          style={{
                            padding: '5px 14px',
                            borderRadius: 10,
                            background: tokens.surfaceBg,
                            border: `1px solid ${tokens.surfaceBorder}`,
                            color: paperInk,
                            fontSize: 26,
                            fontWeight: 900,
                            lineHeight: 1.2,
                            fontFamily: tokens.monoFamily,
                            flexShrink: 0,
                          }}
                        >
                          {block.label}
                        </div>

                        <div
                          style={{
                            fontSize: textSize,
                            fontWeight: 600,
                            lineHeight: 1.3,
                            color: paperInk,
                            minWidth: 0,
                            wordBreak: 'break-word',
                          }}
                        >
                          {block.text}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* 变体 1：Scanline 水平扫描光束 */}
                {variant === 'scanline' && (
                  <div
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: -8,
                      right: -8,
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
                      left: -6,
                      right: -6,
                      top: `${currentTopPct.toFixed(2)}%`,
                      height: `calc(${slotHeightPct.toFixed(2)}% - 10px)`,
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
          </PaperChamber>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

ScanLockShot.displayName = 'ScanLockShot';
