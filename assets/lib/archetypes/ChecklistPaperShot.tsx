import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { InkStamp, MarkerStroke } from './primitives';
import type { BaseArchetypeProps } from './types';

export interface ChecklistItemSpec {
  readonly text: string;
  readonly state: 'yes' | 'no' | 'pending';
  /** 勾/叉绘制触发帧 */
  readonly markFrame: number;
  /** 可选右侧步骤短标（如 "STEP 1"） */
  readonly meta?: string;
}

export interface ChecklistPaperShotProps extends BaseArchetypeProps {
  /** 纸面左上角编号/标题（如 "事实核查清单"） */
  readonly sheetTitle: string;
  /** 纸面右上角小标（如 "DOSSIER · P.01"） */
  readonly sheetTag?: string;
  /** 清单行（建议 3-4 行） */
  readonly items: readonly ChecklistItemSpec[];
  /** 可选右下角墨迹盖章 */
  readonly stamp?: {
    readonly text: string;
    readonly subtext?: string;
    readonly revealFrame: number;
    readonly tone?: 'positive' | 'danger' | 'accent';
  };
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 新受控叙事母版 9：胶带暖白核查稿纸 + 墨迹印章（ChecklistPaperShot）
 * 融合 motionlib/cutdesk.js sheet 与 xuge.js checklist：顶部半透明胶带 + 横格稿纸 + 逐行打勾/红叉划掉 + 印章砸下
 */
export const ChecklistPaperShot: React.FC<ChecklistPaperShotProps> = (props) => {
  const { shotId, theme, sheetTitle, sheetTag, items, stamp } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const paperP = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const stampColor =
    stamp?.tone === 'positive'
      ? tokens.positive
      : stamp?.tone === 'accent'
        ? tokens.accent
        : tokens.stampColor;

  return (
    <ArchetypeStage {...props} component="ChecklistPaperShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={180}>
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '96%',
            borderRadius: 16,
            background: tokens.paperBg,
            color: tokens.paperInk,
            boxShadow: tokens.shadowLg,
            padding: '32px 52px 26px',
            display: 'flex',
            flexDirection: 'column',
            boxSizing: 'border-box',
            opacity: paperP,
            transform: `translateY(${((1 - paperP) * 24).toFixed(2)}px)`,
            overflow: 'hidden',
          }}
        >
          {/* 顶部半透明胶带条 */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 0,
              left: '50%',
              transform: 'translateX(-50%)',
              width: 168,
              height: 22,
              background: tokens.tapeBg,
              borderBottom: `1px dashed ${tokens.tapeBorder}`,
            }}
          />

          {/* 稿纸页眉 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              paddingBottom: 18,
              borderBottom: `3px solid ${tokens.paperInk}`,
              flexShrink: 0,
            }}
          >
            <div style={{ fontSize: 40, fontWeight: 900, color: tokens.paperInk }}>{sheetTitle}</div>
            {sheetTag && (
              <div
                style={{
                  fontSize: 26,
                  fontWeight: 700,
                  color: tokens.paperInkMuted,
                  fontFamily: tokens.monoFamily,
                }}
              >
                {sheetTag}
              </div>
            )}
          </div>

          {/* 逐行核查项 */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-evenly', minHeight: 0 }}>
            {items.map((item, idx) => {
              const rowIn = interpolate(frame, [6 + idx * 5, 16 + idx * 5], [0, 1], CLAMP_OUT);
              const markP = interpolate(frame, [item.markFrame, item.markFrame + 12], [0, 1], CLAMP_OUT);
              const isNo = item.state === 'no';
              const isYes = item.state === 'yes';

              return (
                <div
                  key={`chk-${idx}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 20,
                    padding: '14px 0',
                    borderBottom: idx < items.length - 1 ? `1.5px solid ${tokens.infoSoft}` : 'none',
                    opacity: rowIn,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 22, minWidth: 0 }}>
                    {/* 勾选框 SVG */}
                    <svg aria-hidden="true" viewBox="0 0 44 44" width="42" height="42" style={{ flexShrink: 0 }}>
                      <rect
                        x="4"
                        y="4"
                        width="36"
                        height="36"
                        rx="8"
                        fill={tokens.paperBg}
                        stroke={tokens.paperInk}
                        strokeOpacity={0.42}
                        strokeWidth="2.5"
                      />
                      {isYes && markP > 0.02 && (
                        <path
                          d="M 11 23 L 19 31 L 34 13"
                          fill="none"
                          stroke={tokens.positive}
                          strokeWidth="5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeDasharray="44"
                          strokeDashoffset={(44 * (1 - markP)).toFixed(2)}
                        />
                      )}
                      {isNo && markP > 0.02 && (
                        <g stroke={tokens.danger} strokeWidth="5" strokeLinecap="round" opacity={markP}>
                          <line x1="13" y1="13" x2="31" y2="31" />
                          <line x1="31" y1="13" x2="13" y2="31" />
                        </g>
                      )}
                    </svg>

                    <div
                      style={{
                        fontSize: 32,
                        fontWeight: 800,
                        lineHeight: 1.35,
                        color: isNo && markP > 0.5 ? tokens.paperInkMuted : tokens.paperInk,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {isNo ? (
                        <MarkerStroke kind="strike" startFrame={item.markFrame} color={tokens.danger}>
                          {item.text}
                        </MarkerStroke>
                      ) : item.state === 'pending' ? (
                        <MarkerStroke
                          kind="highlight"
                          startFrame={item.markFrame}
                          color={tokens.accent}
                          textColorWhenHighlighted={tokens.accentInk}
                        >
                          {item.text}
                        </MarkerStroke>
                      ) : (
                        item.text
                      )}
                    </div>
                  </div>

                  {item.meta && (
                    <div
                      style={{
                        fontSize: 26,
                        fontWeight: 700,
                        color: tokens.paperInkMuted,
                        fontFamily: tokens.monoFamily,
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                      }}
                    >
                      {item.meta}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {stamp && (
            <div style={{ position: 'absolute', right: 44, bottom: 26 }}>
              <InkStamp
                text={stamp.text}
                subtext={stamp.subtext ?? 'VERIFIED'}
                startFrame={stamp.revealFrame}
                color={stampColor}
                size={180}
                rotateDeg={-12}
              />
            </div>
          )}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

ChecklistPaperShot.displayName = 'ChecklistPaperShot';
