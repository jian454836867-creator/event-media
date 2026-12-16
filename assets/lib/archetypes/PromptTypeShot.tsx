import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
import { BentoChassis, BentoPill, TitaniumVault, VectorIcon } from './bento';
import type { BaseArchetypeProps } from './types';

export interface PromptTypeShotProps extends BaseArchetypeProps {
  /** 窗口文件名（如 "analysis-brief.md"） */
  readonly fileName: string;
  /** 指令正文（逐字流式打出） */
  readonly promptText: string;
  /** 打完并触发发送高亮的帧号（默认 44） */
  readonly sendFrame?: number;
  /** 发送按钮文案（默认 "发送执行"） */
  readonly sendLabel?: string;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 受控叙事母版 33：Optical Bento 3.0 全黑钛取证终端控制台（PromptTypeShot）
 */
export const PromptTypeShot: React.FC<PromptTypeShotProps> = (props) => {
  const { shotId, theme, fileName, promptText, sendFrame = 44, sendLabel = '发送执行' } = props;
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const cardP = interpolate(frame, [0, 12], [0, 1], CLAMP_OUT);
  const typeP = interpolate(frame, [6, Math.max(20, sendFrame - 6)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const chars = [...promptText];
  const visibleText = chars.slice(0, Math.max(1, Math.round(chars.length * typeP))).join('');
  const sent = frame >= sendFrame;

  const promptFontSize = chars.length > 90 ? 31 : chars.length > 58 ? 35 : 40;

  const paperStatusText = `CHARS · ${String(visibleText.length).padStart(2, '0')} · UTF-8`;

  return (
    <ArchetypeStage {...props} component="PromptTypeShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={96}>
        <BentoChassis
          tokens={tokens}
          style={{
            width: '86%',
            maxWidth: 1240,
            height: 'auto',
            maxHeight: '100%',
            opacity: cardP,
            transform: `translateY(${((1 - cardP) * 16).toFixed(2)}px)`,
          }}
        >
          <TitaniumVault
            tokens={tokens}
            topBeamColor={sent ? tokens.accent : tokens.info}
            topBeamGlow={sent ? tokens.accentGlow : tokens.infoGlow}
            glowColor={sent ? tokens.accentSoft : tokens.infoSoft}
            borderColor={sent ? tokens.accent : tokens.vaultBorder}
            watermark="CMD"
            style={{
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* 终端窗口状态栏 */}
            <div
              style={{
                minHeight: 62,
                padding: '10px 28px',
                background: tokens.vaultWellBg,
                borderBottom: `1px solid ${tokens.vaultWellBorder}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                flexShrink: 0,
                boxSizing: 'border-box',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                <div aria-hidden="true" style={{ display: 'flex', gap: 9, flexShrink: 0 }}>
                  <span style={{ width: 13, height: 13, borderRadius: '50%', background: tokens.dotRed }} />
                  <span style={{ width: 13, height: 13, borderRadius: '50%', background: tokens.dotYellow }} />
                  <span style={{ width: 13, height: 13, borderRadius: '50%', background: tokens.dotGreen }} />
                </div>
                <VectorIcon name="doc" color={tokens.info} size={23} />
                <span
                  style={{
                    fontSize: 26,
                    fontWeight: 800,
                    lineHeight: 1.25,
                    color: tokens.darkPanelText,
                    fontFamily: tokens.monoFamily,
                    minWidth: 0,
                    wordBreak: 'break-word',
                  }}
                >
                  {fileName}
                </span>
              </div>

              <BentoPill
                tokens={tokens}
                text={sent ? 'EXECUTED' : 'PROMPT · BRIEF'}
                bg={tokens.darkPanelBg}
                fg={sent ? tokens.positive : tokens.info}
                borderColor={sent ? tokens.positive : tokens.vaultWellBorder}
                ledColor={sent ? tokens.positive : tokens.info}
                ledGlow={sent ? tokens.positiveGlow : tokens.infoGlow}
                mono
              />
            </div>

            {/* 深凹代码输入槽 */}
            <div
              style={{
                minHeight: 112,
                margin: '20px 28px 16px',
                borderRadius: 18,
                background: tokens.darkPanelBg,
                border: `1.5px solid ${sent ? tokens.accent : tokens.vaultWellBorder}`,
                boxShadow: tokens.recessedWellShadow,
                padding: '26px 34px',
                display: 'flex',
                alignItems: 'center',
                gap: 18,
                boxSizing: 'border-box',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  fontSize: promptFontSize,
                  fontWeight: 900,
                  lineHeight: 1.4,
                  color: tokens.accent,
                  fontFamily: tokens.monoFamily,
                  flexShrink: 0,
                }}
              >
                &gt;
              </span>

              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: promptFontSize,
                  fontWeight: 800,
                  lineHeight: 1.4,
                  color: tokens.darkPanelText,
                  wordBreak: 'break-word',
                }}
              >
                {visibleText}
                {!sent && (
                  <span
                    aria-hidden="true"
                    style={{
                      display: 'inline-block',
                      width: 14,
                      height: Math.round(promptFontSize * 0.92),
                      marginLeft: 8,
                      borderRadius: 3,
                      background: tokens.accent,
                      boxShadow: `0 0 14px ${tokens.accentGlow}`,
                      verticalAlign: 'text-bottom',
                    }}
                  />
                )}
              </div>
            </div>

            {/* 底部控制台触发栏 */}
            <div
              style={{
                padding: '4px 28px 22px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 20,
                flexShrink: 0,
              }}
            >
              <div
                aria-hidden="true"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  fontSize: 26,
                  fontWeight: 700,
                  color: tokens.darkPanelMuted,
                  fontFamily: tokens.monoFamily,
                }}
              >
                <span>{paperStatusText}</span>
              </div>

              <div
                style={{
                  padding: '12px 30px',
                  borderRadius: 14,
                  background: sent ? tokens.accent : tokens.vaultWellBg,
                  color: sent ? tokens.accentInk : tokens.darkPanelText,
                  border: `1.5px solid ${sent ? tokens.accent : tokens.vaultWellBorder}`,
                  boxShadow: sent ? `0 0 26px ${tokens.accentGlow}` : 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 12,
                  fontSize: 28,
                  fontWeight: 900,
                  lineHeight: 1.2,
                }}
              >
                <VectorIcon
                  name={sent ? 'check' : 'arrowRight'}
                  color={sent ? tokens.accentInk : tokens.accent}
                  size={25}
                />
                <span>{sendLabel}</span>
              </div>
            </div>
          </TitaniumVault>
        </BentoChassis>
      </ShotFrame>
    </ArchetypeStage>
  );
};

PromptTypeShot.displayName = 'PromptTypeShot';
