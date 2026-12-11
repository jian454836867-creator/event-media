import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export type TextSwapMode = 'expand' | 'retype';

export interface TextSwapShotProps extends BaseArchetypeProps {
  /** 替换前的短文案 */
  readonly beforeText: string;
  /** 替换后的长文案 */
  readonly afterText: string;
  /** 切换触发帧（默认 24） */
  readonly swapFrame?: number;
  /** 底部适配说明 */
  readonly note?: string;
  /** 动效模式：'expand' 为原版容器扩宽替换，'retype' 为打字机误删重打（默认 'expand'） */
  readonly mode?: TextSwapMode;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const CLAMP_LINEAR = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
} as const;

/**
 * 受控叙事母版 37：文案替换自适应演示（TextSwapShot）
 * - mode='expand'（默认）：短词替换为长句 → 容器弹性扩宽并自动安全换行
 * - mode='retype'：打字机打出旧词 → 短暂停顿闪烁光标 → 退格清空 → 果断重打新词并落定强调色高亮药丸
 */
export const TextSwapShot: React.FC<TextSwapShotProps> = (props) => {
  const {
    shotId,
    duration,
    theme,
    beforeText,
    afterText,
    swapFrame = 24,
    note = '自动扩宽 · 绝不压字出框',
    mode = 'expand',
  } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  if (mode === 'retype') {
    const beforeChars = Array.from(beforeText);
    const afterChars = Array.from(afterText);

    const t1Start = 2;
    const t1Dur = Math.max(8, Math.min(beforeChars.length * 2, Math.max(10, swapFrame - 10)));
    const pauseStart = t1Start + t1Dur;
    const deleteStart = Math.max(swapFrame, pauseStart + 12);
    const delDur = Math.max(8, Math.min(Math.ceil(beforeChars.length * 1.5), 18));
    const deleteEnd = deleteStart + delDur;
    const retypeStart = deleteEnd + 3;
    const maxType2Budget = Math.max(12, duration - retypeStart - 30);
    const t2Dur = Math.max(10, Math.min(Math.ceil(afterChars.length * 1.8), maxType2Budget));
    const retypeEnd = retypeStart + t2Dur;

    const typedBefore = Math.round(
      interpolate(frame, [t1Start, pauseStart], [0, beforeChars.length], CLAMP_LINEAR),
    );
    const deletedBefore = Math.round(
      interpolate(frame, [deleteStart, deleteEnd], [0, beforeChars.length], CLAMP_LINEAR),
    );
    const typedAfter = Math.round(
      interpolate(frame, [retypeStart, retypeEnd], [0, afterChars.length], CLAMP_LINEAR),
    );

    const inRetypePhase = frame >= retypeStart;
    const shownText = inRetypePhase
      ? afterChars.slice(0, typedAfter).join('')
      : beforeChars.slice(0, Math.max(0, typedBefore - deletedBefore)).join('');

    // 光标：停顿犹豫段按 4f 半周期闪烁；打字/退格/重打及完稿后静态常亮（完稿后零无限闪烁）
    const isPausing = frame >= pauseStart && frame < deleteStart;
    const caretVisible = !isPausing || Math.floor((frame - pauseStart) / 4) % 2 === 0;

    // 完稿后强调色高亮药丸扫入定格
    const pillP = interpolate(frame, [retypeEnd, retypeEnd + 12], [0, 1], CLAMP_OUT);
    const textFontSize = Math.max(beforeChars.length, afterChars.length) > 18 ? 46 : 54;

    return (
      <ArchetypeStage {...props} component="TextSwapShot" contractProps={props}>
        <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={96}>
          <div
            style={{
              width: '100%',
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 28,
            }}
          >
            <div
              style={{
                width: '84%',
                borderRadius: 24,
                background: tokens.paperBg,
                border: `4px solid ${inRetypePhase ? tokens.accent : tokens.info}`,
                boxShadow: tokens.shadowLg,
                padding: '48px 52px',
                boxSizing: 'border-box',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 204,
              }}
            >
              <div
                style={{
                  position: 'relative',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexWrap: 'wrap',
                  padding: '12px 26px',
                  borderRadius: 16,
                  background:
                    pillP > 0.01
                      ? `color-mix(in srgb, ${tokens.accentSoft} ${Math.round(pillP * 100)}%, transparent)`
                      : 'transparent',
                  border:
                    pillP > 0.01
                      ? `2px solid color-mix(in srgb, ${tokens.accent} ${Math.round(pillP * 100)}%, transparent)`
                      : '2px solid transparent',
                  textAlign: 'center',
                }}
              >
                <span
                  style={{
                    fontSize: textFontSize,
                    fontWeight: 900,
                    color: tokens.paperInk,
                    lineHeight: 1.32,
                  }}
                >
                  {shownText || '\u00A0'}
                </span>
                {caretVisible && (
                  <span
                    aria-hidden="true"
                    style={{
                      display: 'inline-block',
                      width: 6,
                      height: Math.round(textFontSize * 0.96),
                      marginLeft: 8,
                      borderRadius: 3,
                      background: inRetypePhase ? tokens.accent : tokens.info,
                      flexShrink: 0,
                    }}
                  />
                )}
              </div>
            </div>

            <div
              style={{
                padding: '10px 28px',
                borderRadius: 999,
                background: tokens.darkPanelAltBg,
                border: `1.5px solid ${tokens.accent}`,
                color: tokens.accent,
                fontSize: 28,
                fontWeight: 800,
              }}
            >
              {note}
            </div>
          </div>
        </ShotFrame>
      </ArchetypeStage>
    );
  }

  const p = interpolate(frame, [swapFrame, swapFrame + 18], [0, 1], CLAMP_OUT);
  const widthPct = interpolate(p, [0, 1], [46, 82]);
  const showAfter = frame >= swapFrame + 4;

  return (
    <ArchetypeStage {...props} component="TextSwapShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={96}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 28,
          }}
        >
          <div
            style={{
              width: `${widthPct.toFixed(1)}%`,
              borderRadius: 24,
              background: tokens.paperBg,
              border: `4px solid ${showAfter ? tokens.accent : tokens.info}`,
              boxShadow: tokens.shadowLg,
              padding: '48px 52px',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: 58, fontWeight: 900, color: tokens.paperInk, lineHeight: 1.3 }}>
              {showAfter ? afterText : beforeText}
            </div>
          </div>

          <div
            style={{
              padding: '10px 28px',
              borderRadius: 999,
              background: tokens.darkPanelAltBg,
              border: `1.5px solid ${tokens.accent}`,
              color: tokens.accent,
              fontSize: 28,
              fontWeight: 800,
            }}
          >
            {note}
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

TextSwapShot.displayName = 'TextSwapShot';
