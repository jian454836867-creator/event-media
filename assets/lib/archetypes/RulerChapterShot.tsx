import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface RulerChapterShotProps extends BaseArchetypeProps {
  /** 全片章节名称列表（3-4 个） */
  readonly chapters: readonly string[];
  /** 当前所在章节索引（0-based） */
  readonly activeIndex: number;
  /** 本章核心导语 */
  readonly summary: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 35：顶部剪辑时间标尺章节卡（RulerChapterShot）
 * 复刻 motionlib/cutdesk.js ruler：品牌标尺「事件 · SHIJIAN」+ 黄色入出点 + 播放头推进 + 章节主卡
 */
export const RulerChapterShot: React.FC<RulerChapterShotProps> = (props) => {
  const { shotId, theme, chapters, activeIndex, summary } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const p = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const n = Math.max(1, chapters.length);
  const clampedIdx = Math.max(0, Math.min(n - 1, activeIndex));
  const playheadPct = ((clampedIdx + 0.5) / n) * 100;

  return (
    <ArchetypeStage {...props} component="RulerChapterShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={96}>
        <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', gap: 28, opacity: p }}>
          {/* 顶部剪辑时间标尺 */}
          <div
            style={{
              borderRadius: 18,
              background: tokens.darkPanelBg,
              border: `1.5px solid ${tokens.darkPanelBorder}`,
              padding: '20px 28px',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 26, fontWeight: 900, color: tokens.accent, fontFamily: tokens.monoFamily }}>
                事件 · SHIJIAN TIMELINE
              </span>
              <span style={{ fontSize: 26, fontWeight: 800, color: tokens.darkPanelMuted, fontFamily: tokens.monoFamily }}>
                {`CH 0${clampedIdx + 1} / 0${n}`}
              </span>
            </div>
            <div
              style={{
                position: 'relative',
                display: 'grid',
                gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`,
                gap: 12,
              }}
            >
              {chapters.map((ch, idx) => (
                <div
                  key={`rc-${idx}`}
                  style={{
                    borderRadius: 10,
                    padding: '12px 16px',
                    background: idx === clampedIdx ? tokens.accent : `color-mix(in srgb, ${tokens.darkPanelText} 8%, transparent)`,
                    color: idx === clampedIdx ? tokens.accentInk : tokens.darkPanelText,
                    fontSize: 28,
                    fontWeight: 900,
                    textAlign: 'center',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {ch}
                </div>
              ))}
            </div>
            <div aria-hidden="true" style={{ position: 'relative', height: 6, borderRadius: 3, background: tokens.darkPanelBorder }}>
              <div style={{ width: `${playheadPct.toFixed(1)}%`, height: '100%', borderRadius: 3, background: tokens.accent }} />
            </div>
          </div>

          {/* 当前章节主卡 */}
          <div
            style={{
              flex: 1,
              borderRadius: 24,
              background: tokens.paperBg,
              border: `2.5px solid ${tokens.accent}`,
              padding: '44px 56px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              gap: 18,
            }}
          >
            <div style={{ fontSize: 56, fontWeight: 900, color: tokens.paperInk }}>
              {chapters[clampedIdx]}
            </div>
            <div style={{ fontSize: 34, fontWeight: 700, color: tokens.paperInkMuted, lineHeight: 1.45 }}>
              {summary}
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

RulerChapterShot.displayName = 'RulerChapterShot';
