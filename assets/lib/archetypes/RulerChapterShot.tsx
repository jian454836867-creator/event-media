import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, PaperChamber, TitaniumVault, VectorIcon } from './bento';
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
 * 受控叙事母版 35：顶部剪辑时间标尺章节卡（RulerChapterShot · Optical Bento 3.0）
 * 顶部 TitaniumVault 精密游标卡尺章节导航轨（激活项高亮胶囊 + 刻度线）+ 下方 PaperChamber 点阵左金脊导语主舱
 */
export const RulerChapterShot: React.FC<RulerChapterShotProps> = (props) => {
  const { shotId, theme, chapters, activeIndex, summary } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const p = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const n = Math.max(1, chapters.length);
  const clampedIdx = Math.max(0, Math.min(n - 1, activeIndex));
  const playheadPct = ((clampedIdx + 0.5) / n) * 100;

  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;
  const activeTitle = chapters[clampedIdx] ?? '';

  return (
    <ArchetypeStage {...props} component="RulerChapterShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={80}>
        <BentoChassis
          tokens={tokens}
          padding={14}
          gap={14}
          style={{
            width: '88%',
            maxWidth: 1360,
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
            opacity: p,
          }}
        >
          {/* 顶部 TitaniumVault 精密游标卡尺章节导航轨 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            borderRadius={22}
            style={{
              padding: '18px 26px',
              gap: 14,
              flexShrink: 0,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 14,
                minWidth: 0,
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  fontSize: 26,
                  fontWeight: 900,
                  color: tokens.accent,
                  fontFamily: tokens.monoFamily,
                  lineHeight: 1.15,
                }}
              >
                <VectorIcon name="clock" color={tokens.accent} size={23} />
                事件 · SHIJIAN TIMELINE
              </span>
              <span
                style={{
                  fontSize: 26,
                  fontWeight: 800,
                  color: tokens.darkPanelMuted,
                  fontFamily: tokens.monoFamily,
                  lineHeight: 1.15,
                }}
              >
                {`CH 0${clampedIdx + 1} / 0${n}`}
              </span>
            </div>

            {/* 章节胶囊阵列 */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`,
                gap: 12,
                minWidth: 0,
              }}
            >
              {chapters.map((ch, idx) => {
                const isActive = idx === clampedIdx;
                return (
                  <div
                    key={`rc-${idx}`}
                    style={{
                      borderRadius: 14,
                      padding: '10px 14px',
                      background: isActive ? tokens.accent : tokens.vaultWellBg,
                      border: `1px solid ${isActive ? tokens.accent : tokens.vaultWellBorder}`,
                      boxShadow: isActive ? `0 0 18px ${tokens.accentSoft}` : undefined,
                      color: isActive ? tokens.accentInk : tokens.textSecondary,
                      fontSize: 26,
                      fontWeight: 900,
                      lineHeight: 1.2,
                      textAlign: 'center',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minWidth: 0,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {ch}
                  </div>
                );
              })}
            </div>

            {/* 精密游标卡尺刻度线与游标指示针 */}
            <div
              aria-hidden="true"
              style={{
                position: 'relative',
                height: 18,
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
                paddingTop: 4,
              }}
            >
              {Array.from({ length: 33 }, (_, i) => {
                const isMajor = i % 4 === 0;
                return (
                  <span
                    key={`tick-${i}`}
                    style={{
                      width: isMajor ? 2 : 1,
                      height: isMajor ? 12 : 6,
                      background: isMajor ? tokens.registrationTick : tokens.vaultWellBorder,
                    }}
                  />
                );
              })}
              {/* 发光推进进度轨与游标菱针 */}
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  bottom: 0,
                  width: `${playheadPct.toFixed(1)}%`,
                  height: 3,
                  borderRadius: 999,
                  background: tokens.accent,
                  boxShadow: `0 0 12px ${tokens.accentGlow}`,
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  left: `${playheadPct.toFixed(1)}%`,
                  bottom: -1,
                  width: 12,
                  height: 12,
                  borderRadius: 999,
                  background: tokens.accent,
                  boxShadow: `0 0 14px ${tokens.accentGlow}`,
                  transform: 'translateX(-50%)',
                }}
              />
            </div>
          </TitaniumVault>

          {/* 下方 PaperChamber 点阵左金脊导语主舱 */}
          <PaperChamber
            tokens={tokens}
            dots
            borderColor={`color-mix(in srgb, ${tokens.accent} 52%, ${tokens.surfaceBorder})`}
            borderRadius={24}
            style={{
              padding: '28px 44px',
              justifyContent: 'center',
              gap: 14,
            }}
          >
            {/* 左侧金脊导条 */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: 0,
                top: 28,
                bottom: 28,
                width: 7,
                borderTopRightRadius: 6,
                borderBottomRightRadius: 6,
                background: tokens.accent,
                boxShadow: `0 0 14px ${tokens.accentGlow}`,
              }}
            />

            <div
              style={{
                fontSize: 48,
                fontWeight: 900,
                lineHeight: 1.22,
                color: paperInk,
                minWidth: 0,
                overflowWrap: 'anywhere',
              }}
            >
              {activeTitle}
            </div>

            <div
              style={{
                fontSize: 31,
                fontWeight: 700,
                color: paperMuted,
                lineHeight: 1.4,
                minWidth: 0,
                overflowWrap: 'anywhere',
              }}
            >
              {summary}
            </div>
          </PaperChamber>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

RulerChapterShot.displayName = 'RulerChapterShot';
