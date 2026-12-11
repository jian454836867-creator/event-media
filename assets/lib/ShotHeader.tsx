import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { resolveArchetypeTheme, type ArchetypeThemePreset, type ArchetypeThemeTokens } from './themeTokens';

export interface ShotHeaderProps {
  /** 可选眉头药丸标签（建议 <= 18 字符，如 "CHECKLIST · 三条铁律"） */
  eyebrow?: string;
  /** 主标题（建议 <= 22 中文字符，字高锁定 >= 44px） */
  title: string;
  /** 可选副标题/补充说明（字号 >= 28px，满足手机可读红线） */
  subtitle?: string;
  /** 主题预设或局部覆盖 Token */
  theme?: ArchetypeThemePreset | Partial<ArchetypeThemeTokens>;
  /** 顶部偏移（默认 44px，避开画幅顶缘且不与下方 ShotFrame top=168 碰撞） */
  top?: number;
  /** 左侧偏移（默认 76px，与 ShotFrame padX 对齐） */
  left?: number;
}

const CLAMP_OUT = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
  easing: Easing.out(Easing.cubic),
} as const;

/**
 * 调查纪实统一眉头组件（ShotHeader）：
 * - 右侧硬留白 right: 220px，物理避让右上角常驻 ChannelBadge（「事件」）
 * - 底部受控于 y <= 156px，与下方 ShotFrame(top >= 168) 永不重叠
 * - 字高全部 >= 28px（主标题 46px），通过 HyperFrames DOM 几何红线
 */
export const ShotHeader: React.FC<ShotHeaderProps> = ({
  eyebrow,
  title,
  subtitle,
  theme,
  top = 54,
  left = 76,
}) => {
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const p = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const ty = (1 - p) * 14;

  return (
    <div
      data-hf-header="true"
      style={{
        position: 'absolute',
        top,
        left,
        right: 220,
        zIndex: 40,
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        opacity: p,
        transform: `translateY(${ty.toFixed(2)}px)`,
        fontFamily: tokens.fontFamily,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
        <div
          aria-hidden="true"
          style={{
            width: 6,
            height: 44,
            borderRadius: 3,
            background: tokens.accent,
            flexShrink: 0,
          }}
        />
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            flexWrap: 'nowrap',
            minWidth: 0,
            overflow: 'hidden',
          }}
        >
          {eyebrow && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '5px 12px',
                borderRadius: 6,
                background: tokens.accentSoft,
                border: `1px solid ${tokens.accent}`,
                color: tokens.accent,
                fontSize: 26,
                fontWeight: 700,
                letterSpacing: '0.04em',
                lineHeight: 1.1,
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              {eyebrow}
            </span>
          )}
          <div
            style={{
              fontSize: 46,
              fontWeight: 800,
              lineHeight: 1.15,
              color: tokens.textPrimary,
              letterSpacing: '-0.01em',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {title}
          </div>
        </div>
      </div>
      {subtitle && (
        <div
          style={{
            paddingLeft: 20,
            fontSize: 28,
            fontWeight: 500,
            lineHeight: 1.25,
            color: tokens.textSecondary,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {subtitle}
        </div>
      )}
    </div>
  );
};

ShotHeader.displayName = 'ShotHeader';
