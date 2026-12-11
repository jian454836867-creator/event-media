import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import type { BaseArchetypeProps } from './types';

export interface SearchFilterCandidate {
  /** 候选条目主标题 */
  readonly title: string;
  /** 候选条目分类/属性标签 */
  readonly tag: string;
  /** 是否为筛选命中项 */
  readonly matched?: boolean;
  /** 可选命中补充说明（收敛时在命中卡内展开呈现） */
  readonly detail?: string;
}

export interface SearchFilterShotProps extends BaseArchetypeProps {
  /** 顶部搜索框逐字输入的检索关键词 */
  readonly query: string;
  /** 候选卡片列表（建议 4–6 项） */
  readonly candidates: readonly SearchFilterCandidate[];
  /** 筛选收敛并高亮命中项的帧号（默认 Math.min(Math.round(duration * 0.38), duration - 105)） */
  readonly matchFrame?: number;
  /** 命中卡片右上角徽章文案（默认 "命中目标"） */
  readonly resultBadge?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版：实时搜索与网格筛选收敛（SearchFilterShot）
 * 顶部编辑部搜索栏逐字输入关键词，下方 2×2 / 2×3 候选网格在 matchFrame 收敛：
 * 非命中项柔和退暗，命中项亮起强调描边、展示 resultBadge 与补充 detail。
 */
export const SearchFilterShot: React.FC<SearchFilterShotProps> = (props) => {
  const {
    shotId,
    duration,
    theme,
    query,
    candidates,
    matchFrame,
    resultBadge = '命中目标',
  } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const defaultMatchFrame = Math.min(Math.round(duration * 0.38), duration - 105);
  const resolvedMatchFrame = matchFrame ?? Math.max(20, defaultMatchFrame);

  const items = candidates.slice(0, 6);
  const hasExplicitMatch = items.some((item) => item.matched === true);
  const matchedCount = hasExplicitMatch
    ? items.filter((item) => item.matched === true).length
    : items.length;

  const barIn = interpolate(frame, [0, 10], [0, 1], CLAMP_OUT);
  const typeEnd = Math.max(14, resolvedMatchFrame - 4);
  const typeP = interpolate(frame, [4, typeEnd], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const queryChars = [...query];
  const typedCount = Math.round(queryChars.length * typeP);
  const visibleQuery = queryChars.slice(0, typedCount).join('');

  const filterP = interpolate(
    frame,
    [resolvedMatchFrame, resolvedMatchFrame + 16],
    [0, 1],
    CLAMP_OUT,
  );
  const isFiltered = frame >= resolvedMatchFrame;
  const showCaret = frame >= 4 && frame < resolvedMatchFrame + 8;

  const gridColumns = items.length <= 4 ? 'repeat(2, minmax(0, 1fr))' : 'repeat(3, minmax(0, 1fr))';

  return (
    <ArchetypeStage {...props} component="SearchFilterShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={84} gap={24}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            minHeight: 0,
          }}
        >
          {/* 顶部编辑部搜索栏 */}
          <div
            style={{
              flexShrink: 0,
              borderRadius: 20,
              background: tokens.paperBg,
              border: `2.5px solid ${isFiltered ? tokens.accent : tokens.surfaceBorder}`,
              boxShadow: isFiltered
                ? `${tokens.shadowMd}, 0 0 0 5px ${tokens.accentSoft}`
                : tokens.shadowMd,
              padding: '18px 28px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 20,
              opacity: barIn,
              transform: `translateY(${((1 - barIn) * 14).toFixed(2)}px)`,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 18,
                minWidth: 0,
                flex: 1,
              }}
            >
              <svg
                aria-hidden="true"
                width={32}
                height={32}
                viewBox="0 0 32 32"
                style={{ overflow: 'visible', flexShrink: 0 }}
              >
                <circle
                  cx={14}
                  cy={14}
                  r={9.5}
                  fill="none"
                  stroke={isFiltered ? tokens.accent : tokens.paperInkMuted}
                  strokeWidth={3}
                />
                <line
                  x1={21.5}
                  y1={21.5}
                  x2={28.5}
                  y2={28.5}
                  stroke={isFiltered ? tokens.accent : tokens.paperInkMuted}
                  strokeWidth={3.2}
                  strokeLinecap="round"
                />
              </svg>

              <div
                style={{
                  fontSize: 34,
                  fontWeight: 800,
                  lineHeight: 1.2,
                  color: tokens.paperInk,
                  fontFamily: tokens.monoFamily,
                  display: 'flex',
                  alignItems: 'center',
                  minHeight: 42,
                }}
              >
                <span>{visibleQuery}</span>
                {showCaret && (
                  <span
                    aria-hidden="true"
                    style={{
                      display: 'inline-block',
                      width: 4,
                      height: 36,
                      marginLeft: 4,
                      borderRadius: 2,
                      background: tokens.accent,
                    }}
                  />
                )}
              </div>
            </div>

            <div
              style={{
                flexShrink: 0,
                padding: '8px 20px',
                borderRadius: 12,
                background: isFiltered ? tokens.accent : tokens.surfaceAltBg,
                color: isFiltered ? tokens.accentInk : tokens.paperInkMuted,
                border: `1.5px solid ${isFiltered ? tokens.accent : tokens.surfaceBorder}`,
                fontSize: 26,
                fontWeight: 800,
                lineHeight: 1.2,
                fontFamily: tokens.monoFamily,
              }}
            >
              {isFiltered ? `${matchedCount} MATCHED` : `${items.length} ITEMS`}
            </div>
          </div>

          {/* 候选卡片网格 */}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: 'grid',
              gridTemplateColumns: gridColumns,
              gridAutoRows: 'minmax(0, 1fr)',
              gap: 16,
              alignItems: 'stretch',
            }}
          >
            {items.map((item, idx) => {
              const isMatched = hasExplicitMatch ? item.matched === true : false;
              const enterP = interpolate(frame, [4 + idx * 3, 16 + idx * 3], [0, 1], CLAMP_OUT);
              const dimP =
                hasExplicitMatch && !isMatched
                  ? interpolate(
                      frame,
                      [resolvedMatchFrame + idx * 2, resolvedMatchFrame + 14 + idx * 2],
                      [0, 1],
                      CLAMP_OUT,
                    )
                  : 0;
              const highlightP = isMatched ? filterP : 0;

              const cardOpacity = enterP * (1 - 0.72 * dimP);
              const translateY = (1 - enterP) * 14 - highlightP * 4;
              const scale = 1 - 0.02 * dimP + 0.01 * highlightP;

              const cardBg =
                highlightP > 0.05
                  ? `color-mix(in srgb, ${tokens.paperBg} 88%, ${tokens.accentSoft})`
                  : tokens.paperBg;

              return (
                <div
                  key={`${item.title}-${idx}`}
                  style={{
                    borderRadius: 20,
                    background: cardBg,
                    border: `${highlightP > 0.05 ? 3 : 1.5}px solid ${
                      highlightP > 0.05 ? tokens.accent : tokens.surfaceBorder
                    }`,
                    boxShadow:
                      highlightP > 0.05
                        ? `${tokens.shadowLg}, 0 0 0 6px ${tokens.accentSoft}`
                        : tokens.shadowSm,
                    padding: '16px 24px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 8,
                    opacity: cardOpacity,
                    transform: `translateY(${translateY.toFixed(2)}px) scale(${scale.toFixed(4)})`,
                    boxSizing: 'border-box',
                    minHeight: 0,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div
                      style={{
                        padding: '4px 14px',
                        borderRadius: 8,
                        background:
                          highlightP > 0.05 ? tokens.darkPanelBg : tokens.surfaceAltBg,
                        color:
                          highlightP > 0.05 ? tokens.darkPanelText : tokens.paperInkMuted,
                        fontSize: 28,
                        fontWeight: 700,
                        lineHeight: 1.25,
                        fontFamily: tokens.monoFamily,
                      }}
                    >
                      {item.tag}
                    </div>

                    {isMatched && highlightP > 0.02 && (
                      <div
                        style={{
                          padding: '4px 14px',
                          borderRadius: 8,
                          background: tokens.accent,
                          color: tokens.accentInk,
                          fontSize: 26,
                          fontWeight: 900,
                          lineHeight: 1.25,
                          opacity: highlightP,
                        }}
                      >
                        {resultBadge}
                      </div>
                    )}
                  </div>

                  <div
                    style={{
                      fontSize: 32,
                      fontWeight: 900,
                      lineHeight: 1.26,
                      color: tokens.paperInk,
                    }}
                  >
                    {item.title}
                  </div>

                  {item.detail ? (
                    <div
                      style={{
                        fontSize: 26,
                        fontWeight: 600,
                        lineHeight: 1.36,
                        color: tokens.paperInkMuted,
                        opacity: isMatched ? 0.35 + 0.65 * highlightP : 0.72,
                      }}
                    >
                      {item.detail}
                    </div>
                  ) : (
                    <div
                      aria-hidden="true"
                      style={{
                        height: 6,
                        width: isMatched ? '64%' : '42%',
                        borderRadius: 999,
                        background: highlightP > 0.05 ? tokens.accent : tokens.skeletonSoft,
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

SearchFilterShot.displayName = 'SearchFilterShot';
