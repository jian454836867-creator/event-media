import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface DocPillItemSpec {
  readonly index: string;
  readonly title: string;
  readonly detail: string;
  readonly revealFrame: number;
}

export interface DocPillsShotProps extends BaseArchetypeProps {
  /** 左侧纸面文档标题 */
  readonly docTitle: string;
  /** 可选左侧纸面顶部徽章（如 "BRIEF · P.01"） */
  readonly docBadge?: string;
  /** 左侧纸面核心摘录正文 */
  readonly docExcerpt: string;
  /** 右侧逐张发出的 3 张编辑部结论药丸卡 */
  readonly pills: readonly DocPillItemSpec[];
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

const CLAMP_OUT_BACK = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.back(1.35)),
} as const;

/**
 * 受控叙事母版：左侧纸面文档驻留 + 右侧三张结论药丸逐张发牌（DocPillsShot）
 * 左侧编辑部纸卡平稳停靠左栏（38% 宽），右侧 62% 宽按 revealFrame 以 out-back 弹性逐张发出 3 张结论卡，
 * 最新发出的药丸卡以强调色左轨高亮。
 */
export const DocPillsShot: React.FC<DocPillsShotProps> = (props) => {
  const { shotId, theme, docTitle, docBadge, docExcerpt, pills } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);
  const isLightCard = tokens.preferLightSurface;

  const visiblePills = pills.slice(0, 3);

  let activeIdx = -1;
  visiblePills.forEach((pill, idx) => {
    if (frame >= pill.revealFrame) {
      activeIdx = idx;
    }
  });

  // 左侧文档卡平稳停靠左栏（0 -> 16f）
  const parkP = interpolate(frame, [0, 16], [0, 1], CLAMP_OUT);
  const docTranslateX = (1 - parkP) * 56;
  const docScale = 0.96 + 0.04 * parkP;

  const pillSurfaceBg = isLightCard ? tokens.surfaceBg : tokens.surfaceAltBg;
  const pillInk = isLightCard ? tokens.paperInk : tokens.textPrimary;
  const pillInkMuted = isLightCard ? tokens.paperInkMuted : tokens.textSecondary;

  return (
    <ArchetypeStage {...props} component="DocPillsShot" contractProps={props}>
      <ShotFrame
        shotId={shotId}
        layout="split-2col"
        columns="38fr 62fr"
        top={168}
        bottom={180}
        padX={80}
        gap={32}
      >
        {/* 左栏 38%：编辑部纸面文档卡 */}
        <div
          style={{
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            minWidth: 0,
            minHeight: 0,
          }}
        >
          <div
            style={{
              width: '100%',
              borderRadius: 22,
              background: tokens.paperBg,
              color: tokens.paperInk,
              border: `1.5px solid ${tokens.surfaceBorder}`,
              boxShadow: tokens.shadowLg,
              padding: '32px 34px 30px',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              gap: 20,
              opacity: parkP,
              transform: `translateX(${docTranslateX.toFixed(2)}px) scale(${docScale.toFixed(4)})`,
              transformOrigin: 'left center',
            }}
          >
            {/* 顶部胶带式微标 + 徽章行 */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
                paddingBottom: 16,
                borderBottom: `2.5px solid ${tokens.paperInk}`,
              }}
            >
              {docBadge ? (
                <div
                  style={{
                    padding: '6px 18px',
                    borderRadius: 999,
                    background: tokens.accent,
                    color: tokens.accentInk,
                    fontSize: 26,
                    fontWeight: 900,
                    fontFamily: tokens.monoFamily,
                    lineHeight: 1.2,
                  }}
                >
                  {docBadge}
                </div>
              ) : (
                <div
                  aria-hidden="true"
                  style={{
                    width: 64,
                    height: 10,
                    borderRadius: 999,
                    background: tokens.accent,
                  }}
                />
              )}

              {/* 三段式进度指示点（随右侧药丸发出同步点亮） */}
              <div
                aria-hidden="true"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  flexShrink: 0,
                }}
              >
                {visiblePills.map((_, idx) => {
                  const isLit = idx <= activeIdx;
                  const isCurrent = idx === activeIdx;
                  return (
                    <div
                      key={`doc-dot-${idx}`}
                      style={{
                        width: isCurrent ? 28 : 12,
                        height: 12,
                        borderRadius: 999,
                        background: isLit ? tokens.accent : tokens.skeletonLine,
                      }}
                    />
                  );
                })}
              </div>
            </div>

            {/* 文档标题 */}
            <div
              style={{
                fontSize: 34,
                fontWeight: 900,
                lineHeight: 1.28,
                color: tokens.paperInk,
              }}
            >
              {docTitle}
            </div>

            {/* 核心摘录区：带强调色左标与柔和底色 */}
            <div
              style={{
                borderLeft: `5px solid ${tokens.accent}`,
                background: tokens.accentSoft,
                borderRadius: '0 14px 14px 0',
                padding: '18px 20px',
                fontSize: 27,
                fontWeight: 600,
                lineHeight: 1.48,
                color: tokens.paperInk,
              }}
            >
              {docExcerpt}
            </div>

            {/* 底部纯装饰纸面排版参考线 */}
            <div
              aria-hidden="true"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                paddingTop: 6,
              }}
            >
              <div style={{ width: '92%', height: 8, borderRadius: 4, background: tokens.skeletonSoft }} />
              <div style={{ width: '76%', height: 8, borderRadius: 4, background: tokens.skeletonSoft }} />
            </div>
          </div>
        </div>

        {/* 右栏 62%：三张结论药丸卡逐张发牌 */}
        <div
          style={{
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 22,
            minWidth: 0,
            minHeight: 0,
          }}
        >
          {visiblePills.map((pill, idx) => {
            const dealP = interpolate(
              frame,
              [pill.revealFrame, pill.revealFrame + 14],
              [0, 1],
              CLAMP_OUT_BACK,
            );
            const opacityP = interpolate(
              frame,
              [pill.revealFrame, pill.revealFrame + 8],
              [0, 1],
              CLAMP_OUT,
            );
            const isActive = idx === activeIdx;
            const isPast = activeIdx >= 0 && idx < activeIdx;

            const tx = (1 - dealP) * 44;
            const ty = (1 - dealP) * 14;
            const sc = Math.min(1.04, 0.96 + 0.04 * dealP);

            return (
              <div
                key={`pill-${idx}`}
                style={{
                  borderRadius: 22,
                  background: pillSurfaceBg,
                  border: isActive
                    ? `2.5px solid ${tokens.accent}`
                    : `1.5px solid ${tokens.surfaceBorder}`,
                  boxShadow: isActive ? tokens.shadowLg : tokens.shadowSm,
                  padding: '22px 28px 22px 20px',
                  boxSizing: 'border-box',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 22,
                  opacity: opacityP * (isPast ? 0.86 : 1),
                  transform: `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${sc.toFixed(4)})`,
                  transformOrigin: 'left center',
                }}
              >
                {/* 左侧强调色高亮条 */}
                <div
                  aria-hidden="true"
                  style={{
                    width: 10,
                    alignSelf: 'stretch',
                    minHeight: 72,
                    borderRadius: 999,
                    background: isActive ? tokens.accent : tokens.surfaceBorder,
                    flexShrink: 0,
                  }}
                />

                {/* 序号胶囊 */}
                <div
                  style={{
                    minWidth: 68,
                    height: 60,
                    padding: '0 14px',
                    borderRadius: 14,
                    background: isActive
                      ? tokens.accent
                      : isLightCard
                        ? tokens.windowBarBg
                        : tokens.darkPanelAltBg,
                    color: isActive ? tokens.accentInk : pillInk,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 28,
                    fontWeight: 900,
                    fontFamily: tokens.monoFamily,
                    fontVariantNumeric: 'tabular-nums',
                    flexShrink: 0,
                  }}
                >
                  {pill.index}
                </div>

                {/* 标题与细节文案 */}
                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div
                    style={{
                      fontSize: 34,
                      fontWeight: 900,
                      lineHeight: 1.25,
                      color: pillInk,
                    }}
                  >
                    {pill.title}
                  </div>
                  <div
                    style={{
                      fontSize: 27,
                      fontWeight: 600,
                      lineHeight: 1.38,
                      color: pillInkMuted,
                    }}
                  >
                    {pill.detail}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

DocPillsShot.displayName = 'DocPillsShot';
