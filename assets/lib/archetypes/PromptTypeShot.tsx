import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { ShotFrame } from '../ShotFrame';
import { resolveArchetypeTheme } from '../themeTokens';
import { ArchetypeStage } from './ArchetypeStage';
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
 * 受控叙事母版 33：指令流式打字窗口（PromptTypeShot）
 * 复刻 motionlib/prompt.js：编辑部浅色窗口 + 流式打字 + 触发发送按钮亮起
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

  return (
    <ArchetypeStage {...props} component="PromptTypeShot" contractProps={props}>
      <ShotFrame shotId={shotId} layout="single" top={168} bottom={180} padX={130}>
        <div
          style={{
            width: '100%',
            height: '86%',
            borderRadius: 24,
            background: tokens.paperBg,
            border: `2px solid ${sent ? tokens.accent : tokens.surfaceBorder}`,
            boxShadow: tokens.shadowLg,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            opacity: cardP,
          }}
        >
          <div
            style={{
              height: 56,
              background: tokens.windowBarBg,
              borderBottom: `1px solid ${tokens.surfaceBorder}`,
              padding: '0 24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexShrink: 0,
            }}
          >
            <div style={{ fontSize: 26, fontWeight: 800, color: tokens.windowBarInk, fontFamily: tokens.monoFamily }}>
              {fileName}
            </div>
            <div style={{ fontSize: 26, fontWeight: 800, color: tokens.info, fontFamily: tokens.monoFamily }}>
              PROMPT · BRIEF
            </div>
          </div>

          <div
            style={{
              flex: 1,
              padding: '40px 48px',
              fontSize: 42,
              fontWeight: 800,
              lineHeight: 1.5,
              color: tokens.paperInk,
              overflow: 'hidden',
            }}
          >
            {visibleText}
            <span style={{ color: tokens.accent, fontWeight: 900 }}>{sent ? '' : '▎'}</span>
          </div>

          <div
            style={{
              padding: '20px 44px',
              borderTop: `1px solid ${tokens.surfaceBorder}`,
              display: 'flex',
              justifyContent: 'flex-end',
              flexShrink: 0,
            }}
          >
            <div
              style={{
                padding: '12px 32px',
                borderRadius: 14,
                background: sent ? tokens.accent : tokens.darkPanelBg,
                color: sent ? tokens.accentInk : tokens.darkPanelText,
                fontSize: 28,
                fontWeight: 900,
              }}
            >
              {sent ? `✓ ${sendLabel}` : `${sendLabel} ↵`}
            </div>
          </div>
        </div>
      </ShotFrame>
    </ArchetypeStage>
  );
};

PromptTypeShot.displayName = 'PromptTypeShot';
