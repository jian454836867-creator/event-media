import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault, VectorIcon } from './bento';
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
 * 受控叙事母版：Optical Bento 3.0 实时搜索与网格筛选收敛（SearchFilterShot）
 * 顶部黑钛检索控制台 + 下方非命中项在 PaperChamber 柔和退景、命中项以 TitaniumVault 立体拔高锁定。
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

  const threeCols = items.length > 4;
  const gridColumns = threeCols ? 'repeat(3, minmax(0, 1fr))' : 'repeat(2, minmax(0, 1fr))';
  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;

  return (
    <ArchetypeStage {...props} component="SearchFilterShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          style={{
            width: '90%',
            maxWidth: 1420,
            height: 'auto',
            maxHeight: '100%',
            flexDirection: 'column',
          }}
        >
          {/* 顶部黑钛检索控制台 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={isFiltered ? tokens.accent : tokens.info}
            topBeamGlow={isFiltered ? tokens.accentGlow : tokens.infoGlow}
            glowColor={isFiltered ? tokens.accentSoft : tokens.infoSoft}
            borderColor={isFiltered ? tokens.accent : tokens.vaultBorder}
            borderRadius={20}
            style={{
              flexShrink: 0,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 24px',
              gap: 18,
              opacity: barIn,
              transform: `translateY(${((1 - barIn) * 14).toFixed(2)}px)`,
            }}
          >
            <div
              style={{
                flex: 1,
                minWidth: 0,
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: '8px 18px',
                borderRadius: 13,
                background: tokens.darkPanelBg,
                border: `1px solid ${tokens.vaultWellBorder}`,
              }}
            >
              <VectorIcon
                name="search"
                color={isFiltered ? tokens.accent : tokens.darkPanelMuted}
                size={26}
              />

              <div
                style={{
                  fontSize: 30,
                  fontWeight: 800,
                  lineHeight: 1.25,
                  color: tokens.darkPanelText,
                  fontFamily: tokens.monoFamily,
                  display: 'flex',
                  alignItems: 'center',
                  minHeight: 38,
                  minWidth: 0,
                  wordBreak: 'break-word',
                }}
              >
                <span>{visibleQuery}</span>
                {showCaret && (
                  <span
                    aria-hidden="true"
                    style={{
                      display: 'inline-block',
                      width: 4,
                      height: 32,
                      marginLeft: 6,
                      borderRadius: 2,
                      background: tokens.accent,
                      boxShadow: `0 0 10px ${tokens.accentGlow}`,
                      flexShrink: 0,
                    }}
                  />
                )}
              </div>
            </div>

            <BentoPill
              tokens={tokens}
              text={isFiltered ? `${matchedCount} MATCHED` : `${items.length} ITEMS`}
              bg={isFiltered ? tokens.accent : tokens.vaultWellBg}
              fg={isFiltered ? tokens.accentInk : tokens.darkPanelMuted}
              borderColor={isFiltered ? tokens.accent : tokens.vaultWellBorder}
              ledColor={isFiltered ? tokens.accentInk : tokens.info}
              mono
            />
          </TitaniumVault>

          {/* 候选卡片网格 */}
          <div
            style={{
              minHeight: 0,
              minWidth: 0,
              display: 'grid',
              gridTemplateColumns: gridColumns,
              gridAutoRows: 'auto',
              gap: 12,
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

              const cardOpacity = enterP * (1 - 0.62 * dimP);
              const translateY = (1 - enterP) * 14 - highlightP * 3;
              const titleFontSize = threeCols || item.title.length > 18 ? 29 : 32;

              if (isMatched && isFiltered) {
                return (
                  <TitaniumVault
                    key={`${item.title}-${idx}`}
                    tokens={tokens}
                    topBeamColor={tokens.accent}
                    topBeamGlow={tokens.accentGlow}
                    glowColor={tokens.accentSoft}
                    borderColor={tokens.accent}
                    borderRadius={20}
                    style={{
                      padding: '16px 22px',
                      justifyContent: 'flex-start',
                      gap: 10,
                      opacity: cardOpacity,
                      transform: `translateY(${translateY.toFixed(2)}px)`,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div
                        style={{
                          padding: '4px 12px',
                          borderRadius: 9,
                          background: tokens.vaultWellBg,
                          border: `1px solid ${tokens.vaultWellBorder}`,
                          color: tokens.textSecondary,
                          fontSize: 26,
                          fontWeight: 800,
                          lineHeight: 1.2,
                          fontFamily: tokens.monoFamily,
                        }}
                      >
                        {item.tag}
                      </div>

                      <div
                        style={{
                          padding: '4px 13px',
                          borderRadius: 9,
                          background: tokens.accent,
                          color: tokens.accentInk,
                          fontSize: 26,
                          fontWeight: 900,
                          lineHeight: 1.2,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          opacity: highlightP,
                        }}
                      >
                        <VectorIcon name="target" color={tokens.accentInk} size={21} />
                        <span>{resultBadge}</span>
                      </div>
                    </div>

                    <div
                      style={{
                        fontSize: titleFontSize,
                        fontWeight: 900,
                        lineHeight: 1.26,
                        color: tokens.darkPanelText,
                        wordBreak: 'break-word',
                      }}
                    >
                      {item.title}
                    </div>

                    {item.detail ? (
                      <div
                        style={{
                          fontSize: 26,
                          fontWeight: 600,
                          lineHeight: 1.32,
                          color: tokens.textSecondary,
                          opacity: 0.4 + 0.6 * highlightP,
                          wordBreak: 'break-word',
                        }}
                      >
                        {item.detail}
                      </div>
                    ) : (
                      <div
                        aria-hidden="true"
                        style={{
                          height: 6,
                          width: '64%',
                          borderRadius: 999,
                          background: tokens.accent,
                        }}
                      />
                    )}
                  </TitaniumVault>
                );
              }

              return (
                <PaperChamber
                  key={`${item.title}-${idx}`}
                  tokens={tokens}
                  dots={!isFiltered}
                  borderRadius={20}
                  style={{
                    padding: '16px 22px',
                    justifyContent: 'flex-start',
                    gap: 10,
                    opacity: cardOpacity,
                    transform: `translateY(${translateY.toFixed(2)}px)`,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div
                      style={{
                        padding: '4px 12px',
                        borderRadius: 9,
                        background: tokens.recessedWellBg,
                        border: `1px solid ${tokens.surfaceBorder}`,
                        color: paperMuted,
                        fontSize: 26,
                        fontWeight: 700,
                        lineHeight: 1.2,
                        fontFamily: tokens.monoFamily,
                      }}
                    >
                      {item.tag}
                    </div>
                  </div>

                  <div
                    style={{
                      fontSize: titleFontSize,
                      fontWeight: 900,
                      lineHeight: 1.26,
                      color: paperInk,
                      wordBreak: 'break-word',
                    }}
                  >
                    {item.title}
                  </div>

                  {item.detail ? (
                    <div
                      style={{
                        fontSize: 26,
                        fontWeight: 600,
                        lineHeight: 1.32,
                        color: paperMuted,
                        wordBreak: 'break-word',
                      }}
                    >
                      {item.detail}
                    </div>
                  ) : (
                    <div
                      aria-hidden="true"
                      style={{
                        height: 6,
                        width: '42%',
                        borderRadius: 999,
                        background: tokens.skeletonSoft,
                      }}
                    />
                  )}
                </PaperChamber>
              );
            })}
          </div>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

SearchFilterShot.displayName = 'SearchFilterShot';
