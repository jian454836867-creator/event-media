import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { resolveArchetypeTheme, type ArchetypeThemePreset, type ArchetypeThemeTokens } from './themeTokens';

export interface ShotHeaderProps {
  /** 可选眉头药丸标签（建议 <= 18 字符，如 "CHECKLIST · 三条铁律"） */
  eyebrow?: string;
  /** 主标题（建议 <= 22 中文字符，字高锁定 >= 44px） */
  title: string;
  /** 主题预设或局部覆盖 Token */
  theme?: ArchetypeThemePreset | Partial<ArchetypeThemeTokens>;
  /** 顶部偏移（默认 48px，避开画幅顶缘且与下方 ShotFrame top=168 留足呼吸距） */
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
 * 调查纪实统一眉头组件（ShotHeader · Optical Bento 3.0）：
 * - 烟熏玻璃脉冲灯眉头胶囊 + 高反差紧凑大标题 + 1px 光学地平分割线
 * - 右侧硬留白 right: 220px，物理避让右上角常驻 ChannelBadge（「事件」）
 * - 底部受控于 y <= 132px，与下方 ShotFrame(top >= 168) 永不重叠
 * - 字高全部 >= 26px（主标题 46px），通过 HyperFrames DOM 几何红线
 */
export const ShotHeader: React.FC<ShotHeaderProps> = ({
  eyebrow,
  title,
  theme,
  top = 48,
  left = 76,
}) => {
  const frame = useCurrentFrame();
  const tokens = resolveArchetypeTheme(theme);

  const p = interpolate(frame, [0, 14], [0, 1], CLAMP_OUT);
  const ruleP = interpolate(frame, [4, 20], [0, 1], CLAMP_OUT);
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
        gap: 12,
        opacity: p,
        transform: `translateY(${ty.toFixed(2)}px)`,
        fontFamily: tokens.fontFamily,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 18,
          flexWrap: 'nowrap',
          minWidth: 0,
          overflow: 'hidden',
        }}
      >
        {eyebrow ? (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              padding: '7px 18px',
              borderRadius: 999,
              background: tokens.mastheadPillBg,
              border: `1px solid ${tokens.mastheadPillBorder}`,
              boxShadow: tokens.shadowSm,
              backdropFilter: 'blur(12px)',
              color: tokens.accent,
              fontFamily: tokens.monoFamily,
              fontSize: 26,
              fontWeight: 800,
              letterSpacing: '0.06em',
              lineHeight: 1.1,
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 8,
                height: 8,
                borderRadius: 999,
                background: tokens.accent,
                boxShadow: `0 0 12px ${tokens.accentGlow}`,
                flexShrink: 0,
              }}
            />
            {eyebrow}
          </span>
        ) : (
          <div
            aria-hidden="true"
            style={{
              width: 8,
              height: 42,
              borderRadius: 4,
              background: tokens.accent,
              boxShadow: `0 0 14px ${tokens.accentGlow}`,
              flexShrink: 0,
            }}
          />
        )}
        <div
          style={{
            fontSize: 46,
            fontWeight: 900,
            lineHeight: 1.15,
            color: tokens.textPrimary,
            letterSpacing: '-0.02em',
            textShadow: tokens.shadowSm,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {title}
        </div>
      </div>

      {/* 1px 光学地平分割线（前段高光激光导条 + 后段渐隐细线） */}
      <div
        aria-hidden="true"
        style={{
          display: 'flex',
          alignItems: 'center',
          width: '100%',
          transformOrigin: 'left center',
          transform: `scaleX(${ruleP.toFixed(3)})`,
        }}
      >
        <div
          style={{
            width: 132,
            height: 2.5,
            borderRadius: 2,
            background: tokens.accent,
            boxShadow: `0 0 14px ${tokens.accentGlow}`,
            flexShrink: 0,
          }}
        />
        <div
          style={{
            flex: 1,
            height: 1,
            background: tokens.mastheadRule,
          }}
        />
      </div>
    </div>
  );
};

ShotHeader.displayName = 'ShotHeader';
