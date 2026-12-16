import React from 'react';
import type { ArchetypeThemeTokens } from '../themeTokens';

export type BentoIconName =
  | 'up'
  | 'down'
  | 'check'
  | 'cross'
  | 'clock'
  | 'alert'
  | 'search'
  | 'shield'
  | 'doc'
  | 'mic'
  | 'arrowRight'
  | 'target'
  | 'bolt'
  | 'bank'
  | 'layers';

export const VectorIcon: React.FC<{
  readonly name: BentoIconName;
  readonly color?: string;
  readonly size?: number;
}> = ({ name, color = 'currentColor', size = 26 }) => (
  <svg
    aria-hidden="true"
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    style={{ flexShrink: 0, display: 'inline-block', verticalAlign: 'middle' }}
  >
    {name === 'up' && (
      <path d="M7 17L17 7M17 7H9M17 7V15" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    )}
    {name === 'down' && (
      <path d="M7 7L17 17M17 17H9M17 17V9" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    )}
    {name === 'check' && (
      <path d="M5 12.5L10 17.5L19 7.5" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    )}
    {name === 'cross' && <path d="M7 7L17 17M17 7L7 17" strokeWidth="2.5" strokeLinecap="round" />}
    {name === 'clock' && (
      <>
        <circle cx="12" cy="12" r="8.5" strokeWidth="2.2" />
        <path d="M12 7.5V12L15 14" strokeWidth="2.2" strokeLinecap="round" />
      </>
    )}
    {name === 'alert' && (
      <>
        <path d="M12 4L21 19.5H3L12 4Z" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M12 10V14M12 17H12.01" strokeWidth="2.4" strokeLinecap="round" />
      </>
    )}
    {name === 'search' && (
      <>
        <circle cx="11" cy="11" r="6.5" strokeWidth="2.4" />
        <path d="M16 16L20.5 20.5" strokeWidth="2.4" strokeLinecap="round" />
      </>
    )}
    {name === 'shield' && (
      <>
        <path d="M12 3L19 6V11.5C19 16.2 16 19.8 12 21C8 19.8 5 16.2 5 11.5V6L12 3Z" strokeWidth="2.2" />
        <path d="M9 12L11 14L15.5 9.5" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </>
    )}
    {name === 'doc' && (
      <>
        <path d="M7 3.5H14.5L18.5 7.5V20.5H7V3.5Z" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M14 3.5V8H18.5M10 12H15.5M10 15.5H14" strokeWidth="2" strokeLinecap="round" />
      </>
    )}
    {name === 'mic' && (
      <>
        <rect x="9" y="3.5" width="6" height="10.5" rx="3" strokeWidth="2.2" />
        <path d="M6 11.5A6 6 0 0 0 18 11.5M12 17.5V21" strokeWidth="2.2" strokeLinecap="round" />
      </>
    )}
    {name === 'arrowRight' && (
      <path d="M4 12H20M20 12L13.5 5.5M20 12L13.5 18.5" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    )}
    {name === 'target' && (
      <>
        <circle cx="12" cy="12" r="8" strokeWidth="2" />
        <circle cx="12" cy="12" r="3" strokeWidth="2" />
        <path d="M12 2V5M12 19V22M2 12H5M19 12H22" strokeWidth="2" strokeLinecap="round" />
      </>
    )}
    {name === 'bolt' && (
      <path d="M13 3L5.5 13.5H12L11 21L18.5 10.5H12L13 3Z" strokeWidth="2.2" strokeLinejoin="round" />
    )}
    {name === 'bank' && (
      <path
        d="M3 9.5L12 4L21 9.5H3ZM5 10V18M9.5 10V18M14.5 10V18M19 10V18M3 19.5H21"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    )}
    {name === 'layers' && (
      <path
        d="M12 3L21 8L12 13L3 8L12 3ZM3 13L12 18L21 13M3 17.5L12 22.5L21 17.5"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    )}
  </svg>
);

export interface BentoChassisProps {
  readonly tokens: ArchetypeThemeTokens;
  readonly children: React.ReactNode;
  readonly style?: React.CSSProperties;
  readonly padding?: number | string;
  readonly gap?: number;
  readonly borderRadius?: number;
}

/**
 * Optical Bento 3.0 烟熏光学玻璃外框（带 1px 镜面顶沿高光与三阶环境景深阴影）
 */
export const BentoChassis: React.FC<BentoChassisProps> = ({
  tokens,
  children,
  style,
  padding = 10,
  gap = 12,
  borderRadius = 30,
}) => (
  <div
    style={{
      width: '100%',
      height: '100%',
      borderRadius,
      padding,
      background: tokens.chassisBg,
      border: `1px solid ${tokens.chassisBorder}`,
      boxShadow: tokens.chassisShadow,
      backdropFilter: 'blur(16px)',
      display: 'flex',
      gap,
      boxSizing: 'border-box',
      minWidth: 0,
      minHeight: 0,
      ...style,
    }}
  >
    {children}
  </div>
);

export interface TitaniumVaultProps {
  readonly tokens: ArchetypeThemeTokens;
  readonly children: React.ReactNode;
  readonly glowColor?: string;
  readonly borderColor?: string;
  readonly topBeamColor?: string;
  readonly topBeamGlow?: string;
  readonly watermark?: string;
  readonly borderRadius?: number;
  readonly style?: React.CSSProperties;
}

/**
 * Optical Bento 3.0 阳极黑钛焦点金库暗舱（内置顶部径向聚光、可选激光顶刃与安全裁切衬线暗纹）
 */
export const TitaniumVault: React.FC<TitaniumVaultProps> = ({
  tokens,
  children,
  glowColor,
  borderColor,
  topBeamColor,
  topBeamGlow,
  watermark,
  borderRadius = 22,
  style,
}) => {
  const glow = glowColor ?? tokens.accentSoft;
  return (
    <div
      style={{
        position: 'relative',
        borderRadius,
        background: `radial-gradient(92% 82% at 18% 0%, ${glow} 0%, transparent 68%), ${tokens.vaultGradient}`,
        color: tokens.darkPanelText,
        border: `${borderColor ? '1.5px' : '1px'} solid ${borderColor ?? tokens.vaultBorder}`,
        boxShadow: tokens.vaultShadow,
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        minWidth: 0,
        minHeight: 0,
        overflow: 'hidden',
        ...style,
      }}
    >
      {topBeamColor && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            left: 28,
            right: 28,
            height: 3,
            borderRadius: 2,
            background: topBeamColor,
            boxShadow: `0 0 18px ${topBeamGlow ?? tokens.accentGlow}`,
            pointerEvents: 'none',
          }}
        />
      )}
      {watermark && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            overflow: 'hidden',
            pointerEvents: 'none',
          }}
        >
          <span
            style={{
              position: 'absolute',
              right: 18,
              bottom: -14,
              fontFamily: tokens.serifFamily,
              fontStyle: 'italic',
              fontSize: 210,
              fontWeight: 400,
              lineHeight: 0.9,
              color: tokens.vaultWatermark,
              whiteSpace: 'nowrap',
              userSelect: 'none',
            }}
          >
            {watermark}
          </span>
        </div>
      )}
      {children}
    </div>
  );
};

export interface PaperChamberProps {
  readonly tokens: ArchetypeThemeTokens;
  readonly children: React.ReactNode;
  readonly dots?: boolean;
  readonly borderColor?: string;
  readonly borderRadius?: number;
  readonly style?: React.CSSProperties;
}

/**
 * Optical Bento 3.0 光学白纸 / 提亮岩板副舱（带 1px 顶部高光倒角与可选精密点阵衬底）
 */
export const PaperChamber: React.FC<PaperChamberProps> = ({
  tokens,
  children,
  dots = false,
  borderColor,
  borderRadius = 22,
  style,
}) => {
  const ink = tokens.preferLightSurface ? tokens.paperInk : tokens.textPrimary;
  return (
    <div
      style={{
        position: 'relative',
        borderRadius,
        background: tokens.paperGradient,
        color: ink,
        border: `${borderColor ? '1.5px' : '1px'} solid ${borderColor ?? tokens.surfaceBorder}`,
        boxShadow: tokens.paperShadow,
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        minWidth: 0,
        minHeight: 0,
        overflow: 'hidden',
        ...style,
      }}
    >
      {dots && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `radial-gradient(${tokens.dotMatrixInk} 1.1px, transparent 1.1px)`,
            backgroundSize: '20px 20px',
            pointerEvents: 'none',
          }}
        />
      )}
      {children}
    </div>
  );
};

export interface BentoPillProps {
  readonly text: string;
  readonly bg: string;
  readonly fg: string;
  readonly borderColor?: string;
  readonly ledColor?: string;
  readonly ledGlow?: string;
  readonly icon?: BentoIconName;
  readonly mono?: boolean;
  readonly tokens: ArchetypeThemeTokens;
  readonly style?: React.CSSProperties;
}

/**
 * Optical Bento 3.0 语义胶囊标签（锁定字高 >= 26px，符合 HyperFrames 字高红线）
 */
export const BentoPill: React.FC<BentoPillProps> = ({
  text,
  bg,
  fg,
  borderColor,
  ledColor,
  ledGlow,
  icon,
  mono = false,
  tokens,
  style,
}) => (
  <span
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 9,
      padding: '6px 16px',
      borderRadius: 999,
      background: bg,
      color: fg,
      border: `1px solid ${borderColor ?? 'transparent'}`,
      fontFamily: mono ? tokens.monoFamily : tokens.fontFamily,
      fontSize: 26,
      fontWeight: 800,
      lineHeight: 1.15,
      whiteSpace: 'nowrap',
      flexShrink: 0,
      ...style,
    }}
  >
    {ledColor && (
      <span
        aria-hidden="true"
        style={{
          width: 8,
          height: 8,
          borderRadius: 999,
          background: ledColor,
          boxShadow: ledGlow ? `0 0 10px ${ledGlow}` : undefined,
          flexShrink: 0,
        }}
      />
    )}
    {icon && <VectorIcon name={icon} color={fg} size={23} />}
    {text}
  </span>
);
