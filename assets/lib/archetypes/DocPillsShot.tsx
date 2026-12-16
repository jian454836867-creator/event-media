import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, PaperChamber, TitaniumVault } from './bento';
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
 * 受控叙事母版：Optical Bento 3.0 左黑钛原件摘要压舱石 × 右三张光学纸编号阶梯要点卡（DocPillsShot）
 */
export const DocPillsShot: React.FC<DocPillsShotProps> = (props) => {
  const { shotId, theme, docTitle, docBadge, docExcerpt, pills } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const visiblePills = pills.slice(0, 3);

  let activeIdx = -1;
  visiblePills.forEach((pill, idx) => {
    if (frame >= pill.revealFrame) {
      activeIdx = idx;
    }
  });

  const parkP = interpolate(frame, [0, 16], [0, 1], CLAMP_OUT);
  const docTranslateX = (1 - parkP) * 42;

  const paperInk = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  const paperMuted = tokens.preferLightSurface ? tokens.paperInkMuted : tokens.textSecondary;
  const docTitleSize = docTitle.length > 22 ? 30 : 34;
  const excerptSize = docExcerpt.length > 68 ? 26 : 28;

  return (
    <ArchetypeStage {...props} component="DocPillsShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={72}>
        <BentoChassis
          tokens={tokens}
          style={{
            width: '90%',
            maxWidth: 1420,
            height: 'auto',
            maxHeight: '100%',
            alignItems: 'stretch',
          }}
        >
          {/* 左舱 40%：TitaniumVault 原件摘要压舱石 */}
          <TitaniumVault
            tokens={tokens}
            topBeamColor={tokens.accent}
            topBeamGlow={tokens.accentGlow}
            glowColor={tokens.accentSoft}
            borderColor={tokens.accent}
            watermark="DOC"
            style={{
              flex: '0.40 1 0%',
              padding: '26px 28px',
              justifyContent: 'center',
              gap: 18,
              opacity: parkP,
              transform: `translateX(${docTranslateX.toFixed(2)}px)`,
            }}
          >
            {/* 顶部徽章与三段进度指示 */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
                paddingBottom: 14,
                borderBottom: `1px solid ${tokens.vaultWellBorder}`,
                flexWrap: 'wrap',
              }}
            >
              {docBadge ? (
                <BentoPill
                  tokens={tokens}
                  icon="doc"
                  text={docBadge}
                  bg={tokens.accent}
                  fg={tokens.accentInk}
                  mono
                  style={{ whiteSpace: 'normal', flexShrink: 1 }}
                />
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

              <div
                aria-hidden="true"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 9,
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
                        width: isCurrent ? 28 : 11,
                        height: 11,
                        borderRadius: 999,
                        background: isLit ? tokens.accent : tokens.vaultWellBorder,
                        boxShadow: isCurrent ? `0 0 12px ${tokens.accentGlow}` : 'none',
                      }}
                    />
                  );
                })}
              </div>
            </div>

            {/* 原件标题 */}
            <div
              style={{
                fontSize: docTitleSize,
                fontWeight: 900,
                lineHeight: 1.28,
                color: tokens.darkPanelText,
                wordBreak: 'break-word',
              }}
            >
              {docTitle}
            </div>

            {/* 核心摘录暗槽 */}
            <div
              style={{
                minHeight: 0,
                display: 'flex',
                alignItems: 'center',
                borderLeft: `4px solid ${tokens.accent}`,
                background: tokens.vaultWellBg,
                borderTop: `1px solid ${tokens.vaultWellBorder}`,
                borderRight: `1px solid ${tokens.vaultWellBorder}`,
                borderBottom: `1px solid ${tokens.vaultWellBorder}`,
                borderRadius: '0 16px 16px 0',
                padding: '18px 20px',
                fontSize: excerptSize,
                fontWeight: 600,
                lineHeight: 1.4,
                color: tokens.textSecondary,
                wordBreak: 'break-word',
              }}
            >
              {docExcerpt}
            </div>
          </TitaniumVault>

          {/* 右侧 60%：三张 PaperChamber 编号阶梯要点卡 */}
          <div
            style={{
              flex: '0.60 1 0%',
              minWidth: 0,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              gap: 12,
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

              const tx = (1 - dealP) * 38;
              const ty = (1 - dealP) * 12;
              const pillTitleSize = pill.title.length > 22 ? 29 : 32;

              return (
                <PaperChamber
                  key={`pill-${idx}`}
                  tokens={tokens}
                  dots={isActive}
                  borderColor={isActive ? tokens.accent : tokens.surfaceBorder}
                  borderRadius={20}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    padding: '16px 24px 16px 18px',
                    gap: 18,
                    opacity: opacityP * (isPast ? 0.88 : 1),
                    transform: `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px)`,
                  }}
                >
                  {/* 左侧阶梯状态竖轨 */}
                  <div
                    aria-hidden="true"
                    style={{
                      width: 8,
                      alignSelf: 'stretch',
                      borderRadius: 999,
                      background: isActive ? tokens.accent : tokens.recessedWellBg,
                      boxShadow: isActive ? `0 0 12px ${tokens.accentGlow}` : 'none',
                      flexShrink: 0,
                    }}
                  />

                  {/* 编号徽章 */}
                  <div
                    style={{
                      minWidth: 64,
                      height: 58,
                      padding: '0 12px',
                      borderRadius: 14,
                      background: isActive ? tokens.darkPanelBg : tokens.recessedWellBg,
                      border: `1.5px solid ${isActive ? tokens.accent : tokens.surfaceBorder}`,
                      color: isActive ? tokens.accent : paperInk,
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

                  {/* 要点标题与拆解副文 */}
                  <div
                    style={{
                      flex: 1,
                      minWidth: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div
                      style={{
                        fontSize: pillTitleSize,
                        fontWeight: 900,
                        lineHeight: 1.24,
                        color: paperInk,
                        wordBreak: 'break-word',
                      }}
                    >
                      {pill.title}
                    </div>
                    <div
                      style={{
                        fontSize: 26,
                        fontWeight: 600,
                        lineHeight: 1.34,
                        color: paperMuted,
                        wordBreak: 'break-word',
                      }}
                    >
                      {pill.detail}
                    </div>
                  </div>
                </PaperChamber>
              );
            })}
          </div>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

DocPillsShot.displayName = 'DocPillsShot';
