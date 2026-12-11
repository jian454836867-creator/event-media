/**
 * 高质感视觉母版共享主题 Token 系统（themeTokens.ts）
 * - 默认主力：light-ui「编辑部浅色 UI」（深灰 #1D1D1F 品牌字墙「事件 / SHIJIAN」+ 纯白/浅灰编辑部 UI 卡片 + #FFCC00 明黄高亮 + 原版 Inter / JetBrains Mono / Instrument Serif 字体）
 * - 同时保留 4 套可切皮肤：cut-desk / renzhi / xuge / zhangfei
 * - 所有编辑部母版与原语只能从本文件取色，严禁在组件内硬编码 #hex 或 rgba()
 */

export type ArchetypeThemePreset = 'light-ui' | 'cut-desk' | 'renzhi' | 'xuge' | 'zhangfei';

export interface ArchetypeThemeTokens {
  readonly preset: ArchetypeThemePreset;
  readonly isLight: boolean;
  /** 前景内容卡是否采用浅色编辑部白卡表面（light-ui / xuge / zhangfei 为 true） */
  readonly preferLightSurface: boolean;
  readonly canvasBg: string;
  readonly wallInkPrimary: string;
  readonly wallInkOutline: string;
  readonly stageGlowA: string;
  readonly stageGlowB: string;
  readonly gridLine: string;
  readonly surfaceBg: string;
  readonly surfaceAltBg: string;
  readonly surfaceBorder: string;
  readonly windowBarBg: string;
  readonly windowBarInk: string;
  readonly paperBg: string;
  readonly paperInk: string;
  readonly paperInkMuted: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly textMuted: string;
  readonly accent: string;
  readonly accentInk: string;
  readonly accentSoft: string;
  readonly info: string;
  readonly infoSoft: string;
  readonly positive: string;
  readonly positiveSoft: string;
  readonly warn: string;
  readonly warnSoft: string;
  readonly danger: string;
  readonly dangerSoft: string;
  readonly stampColor: string;
  /** 深色面板 / 观察屏 / 机身外框 / 标尺底条语义色 */
  readonly darkPanelBg: string;
  readonly darkPanelAltBg: string;
  readonly darkPanelBorder: string;
  readonly darkPanelText: string;
  readonly darkPanelMuted: string;
  /** 阴影与遮罩层级 */
  readonly shadowLg: string;
  readonly shadowMd: string;
  readonly shadowSm: string;
  readonly scrimStrong: string;
  readonly scrimSoft: string;
  readonly vignetteCenter: string;
  readonly vignetteEdge: string;
  /** 文档骨架 / 交通灯 / 胶带 / 坐标轴 / 特效通道 */
  readonly skeletonLine: string;
  readonly skeletonSoft: string;
  readonly skeletonHighlight: string;
  readonly dotRed: string;
  readonly dotYellow: string;
  readonly dotGreen: string;
  readonly tapeBg: string;
  readonly tapeBorder: string;
  readonly chartAxis: string;
  readonly chartGrid: string;
  readonly glitchCyan: string;
  readonly glitchRed: string;
  readonly leakWarm: string;
  readonly leakGlow: string;
  readonly maskWhite: string;
  readonly fontFamily: string;
  readonly latinFamily: string;
  readonly serifFamily: string;
  readonly monoFamily: string;
}

const FONT_SANS = '"Inter", "Noto Sans SC", "PingFang SC", "Hiragino Sans GB", -apple-system, sans-serif';
const FONT_LATIN = '"Inter", "SF Pro Display", system-ui, sans-serif';
const FONT_SERIF = '"Instrument Serif", Georgia, serif';
const FONT_MONO = '"JetBrains Mono", "SF Mono", Menlo, Monaco, monospace';

const SHARED_FONTS = {
  fontFamily: FONT_SANS,
  latinFamily: FONT_LATIN,
  serifFamily: FONT_SERIF,
  monoFamily: FONT_MONO,
} as const;

export const ARCHETYPE_THEME_PRESETS: Record<ArchetypeThemePreset, ArchetypeThemeTokens> = {
  'light-ui': {
    preset: 'light-ui',
    isLight: false,
    preferLightSurface: true,
    canvasBg: '#1D1D1F',
    wallInkPrimary: '#29292C',
    wallInkOutline: '#2E2E31',
    stageGlowA: 'rgba(255, 204, 0, 0.08)',
    stageGlowB: 'rgba(10, 132, 255, 0.08)',
    gridLine: 'rgba(255, 255, 255, 0.06)',
    surfaceBg: '#FFFFFF',
    surfaceAltBg: '#F6F6F8',
    surfaceBorder: 'rgba(0, 0, 0, 0.09)',
    windowBarBg: '#ECECEF',
    windowBarInk: 'rgba(0, 0, 0, 0.56)',
    paperBg: '#FFFFFF',
    paperInk: '#1D1D1F',
    paperInkMuted: '#6E6E73',
    textPrimary: '#F5F5F7',
    textSecondary: '#A1A1A6',
    textMuted: '#86868B',
    accent: '#FFCC00',
    accentInk: '#1D1D1F',
    accentSoft: 'rgba(255, 204, 0, 0.20)',
    info: '#0A84FF',
    infoSoft: 'rgba(10, 132, 255, 0.14)',
    positive: '#1F9D55',
    positiveSoft: 'rgba(31, 157, 85, 0.14)',
    warn: '#FF9500',
    warnSoft: 'rgba(255, 149, 0, 0.16)',
    danger: '#FF3B30',
    dangerSoft: 'rgba(255, 59, 48, 0.14)',
    stampColor: '#FF3B30',
    darkPanelBg: '#141519',
    darkPanelAltBg: '#1E2028',
    darkPanelBorder: 'rgba(255, 255, 255, 0.12)',
    darkPanelText: '#F5F5F7',
    darkPanelMuted: '#A1A1A6',
    shadowLg: '0 24px 60px rgba(0, 0, 0, 0.38)',
    shadowMd: '0 14px 36px rgba(0, 0, 0, 0.26)',
    shadowSm: '0 6px 18px rgba(0, 0, 0, 0.16)',
    scrimStrong: 'rgba(15, 16, 20, 0.78)',
    scrimSoft: 'rgba(15, 16, 20, 0.42)',
    vignetteCenter: 'rgba(255, 255, 255, 0.04)',
    vignetteEdge: 'rgba(0, 0, 0, 0.55)',
    skeletonLine: '#D1D5DB',
    skeletonSoft: '#E5E7EB',
    skeletonHighlight: '#FEF9C3',
    dotRed: '#FF5F56',
    dotYellow: '#FFBD2E',
    dotGreen: '#27C93F',
    tapeBg: 'rgba(255, 204, 0, 0.28)',
    tapeBorder: 'rgba(255, 204, 0, 0.48)',
    chartAxis: 'rgba(29, 29, 31, 0.22)',
    chartGrid: 'rgba(29, 29, 31, 0.08)',
    glitchCyan: '#00E5FF',
    glitchRed: '#FF2D55',
    leakWarm: 'rgba(255, 149, 0, 0.42)',
    leakGlow: 'rgba(255, 204, 0, 0.26)',
    maskWhite: '#FFFFFF',
    ...SHARED_FONTS,
  },
  'cut-desk': {
    preset: 'cut-desk',
    isLight: false,
    preferLightSurface: false,
    canvasBg: '#0B0B0D',
    wallInkPrimary: '#1A1A1E',
    wallInkOutline: '#232329',
    stageGlowA: 'rgba(250, 204, 21, 0.14)',
    stageGlowB: 'rgba(255, 255, 255, 0.06)',
    gridLine: 'rgba(255, 255, 255, 0.07)',
    surfaceBg: 'rgba(22, 23, 28, 0.94)',
    surfaceAltBg: 'rgba(30, 32, 39, 0.96)',
    surfaceBorder: 'rgba(255, 255, 255, 0.14)',
    windowBarBg: '#23252D',
    windowBarInk: 'rgba(255, 255, 255, 0.65)',
    paperBg: '#F6F3EB',
    paperInk: '#141518',
    paperInkMuted: '#525760',
    textPrimary: '#F7F7F5',
    textSecondary: '#D4D4D8',
    textMuted: '#9CA3AF',
    accent: '#FACC15',
    accentInk: '#111214',
    accentSoft: 'rgba(250, 204, 21, 0.16)',
    info: '#38BDF8',
    infoSoft: 'rgba(56, 189, 248, 0.16)',
    positive: '#22C55E',
    positiveSoft: 'rgba(34, 197, 94, 0.16)',
    warn: '#F59E0B',
    warnSoft: 'rgba(245, 158, 11, 0.18)',
    danger: '#EF4444',
    dangerSoft: 'rgba(239, 68, 68, 0.18)',
    stampColor: '#DC2626',
    darkPanelBg: '#121318',
    darkPanelAltBg: '#1D1F27',
    darkPanelBorder: 'rgba(255, 255, 255, 0.14)',
    darkPanelText: '#F7F7F5',
    darkPanelMuted: '#9CA3AF',
    shadowLg: '0 24px 60px rgba(0, 0, 0, 0.56)',
    shadowMd: '0 14px 36px rgba(0, 0, 0, 0.42)',
    shadowSm: '0 6px 18px rgba(0, 0, 0, 0.30)',
    scrimStrong: 'rgba(9, 10, 13, 0.84)',
    scrimSoft: 'rgba(9, 10, 13, 0.50)',
    vignetteCenter: 'rgba(255, 255, 255, 0.03)',
    vignetteEdge: 'rgba(0, 0, 0, 0.68)',
    skeletonLine: 'rgba(255, 255, 255, 0.22)',
    skeletonSoft: 'rgba(255, 255, 255, 0.10)',
    skeletonHighlight: 'rgba(250, 204, 21, 0.22)',
    dotRed: '#EF4444',
    dotYellow: '#FACC15',
    dotGreen: '#22C55E',
    tapeBg: 'rgba(250, 204, 21, 0.24)',
    tapeBorder: 'rgba(250, 204, 21, 0.45)',
    chartAxis: 'rgba(255, 255, 255, 0.26)',
    chartGrid: 'rgba(255, 255, 255, 0.09)',
    glitchCyan: '#38BDF8',
    glitchRed: '#EF4444',
    leakWarm: 'rgba(245, 158, 11, 0.38)',
    leakGlow: 'rgba(250, 204, 21, 0.22)',
    maskWhite: '#FFFFFF',
    ...SHARED_FONTS,
  },
  renzhi: {
    preset: 'renzhi',
    isLight: false,
    preferLightSurface: false,
    canvasBg: '#0E0B09',
    wallInkPrimary: '#1D1814',
    wallInkOutline: '#28211B',
    stageGlowA: 'rgba(229, 184, 105, 0.16)',
    stageGlowB: 'rgba(180, 120, 60, 0.10)',
    gridLine: 'rgba(245, 239, 230, 0.07)',
    surfaceBg: 'rgba(24, 20, 16, 0.94)',
    surfaceAltBg: 'rgba(35, 29, 23, 0.96)',
    surfaceBorder: 'rgba(229, 184, 105, 0.30)',
    windowBarBg: '#26201A',
    windowBarInk: 'rgba(245, 239, 230, 0.65)',
    paperBg: '#F5EFE6',
    paperInk: '#1A1612',
    paperInkMuted: '#5C5349',
    textPrimary: '#F5EFE6',
    textSecondary: '#D6C8B4',
    textMuted: '#A39480',
    accent: '#E5B869',
    accentInk: '#18120B',
    accentSoft: 'rgba(229, 184, 105, 0.16)',
    info: '#60A5FA',
    infoSoft: 'rgba(96, 165, 250, 0.16)',
    positive: '#34D399',
    positiveSoft: 'rgba(52, 211, 153, 0.16)',
    warn: '#F59E0B',
    warnSoft: 'rgba(245, 158, 11, 0.18)',
    danger: '#F87171',
    dangerSoft: 'rgba(248, 113, 113, 0.18)',
    stampColor: '#D97706',
    darkPanelBg: '#16120E',
    darkPanelAltBg: '#221C16',
    darkPanelBorder: 'rgba(229, 184, 105, 0.24)',
    darkPanelText: '#F5EFE6',
    darkPanelMuted: '#A39480',
    shadowLg: '0 24px 60px rgba(0, 0, 0, 0.58)',
    shadowMd: '0 14px 36px rgba(0, 0, 0, 0.44)',
    shadowSm: '0 6px 18px rgba(0, 0, 0, 0.32)',
    scrimStrong: 'rgba(14, 11, 9, 0.84)',
    scrimSoft: 'rgba(14, 11, 9, 0.50)',
    vignetteCenter: 'rgba(229, 184, 105, 0.04)',
    vignetteEdge: 'rgba(0, 0, 0, 0.68)',
    skeletonLine: 'rgba(245, 239, 230, 0.22)',
    skeletonSoft: 'rgba(245, 239, 230, 0.10)',
    skeletonHighlight: 'rgba(229, 184, 105, 0.22)',
    dotRed: '#F87171',
    dotYellow: '#E5B869',
    dotGreen: '#34D399',
    tapeBg: 'rgba(229, 184, 105, 0.26)',
    tapeBorder: 'rgba(229, 184, 105, 0.46)',
    chartAxis: 'rgba(245, 239, 230, 0.26)',
    chartGrid: 'rgba(245, 239, 230, 0.09)',
    glitchCyan: '#60A5FA',
    glitchRed: '#F87171',
    leakWarm: 'rgba(217, 119, 6, 0.42)',
    leakGlow: 'rgba(229, 184, 105, 0.26)',
    maskWhite: '#FFFFFF',
    ...SHARED_FONTS,
  },
  xuge: {
    preset: 'xuge',
    isLight: false,
    preferLightSurface: true,
    canvasBg: '#0A1020',
    wallInkPrimary: '#141D35',
    wallInkOutline: '#1E2A4A',
    stageGlowA: 'rgba(47, 107, 255, 0.22)',
    stageGlowB: 'rgba(250, 204, 21, 0.12)',
    gridLine: 'rgba(148, 163, 184, 0.09)',
    surfaceBg: '#F8FAFC',
    surfaceAltBg: '#EEF2F7',
    surfaceBorder: 'rgba(15, 23, 42, 0.12)',
    windowBarBg: '#E6ECF5',
    windowBarInk: 'rgba(15, 23, 42, 0.58)',
    paperBg: '#F8FAFC',
    paperInk: '#111827',
    paperInkMuted: '#4B5563',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    accent: '#2F6BFF',
    accentInk: '#FFFFFF',
    accentSoft: 'rgba(47, 107, 255, 0.16)',
    info: '#2F6BFF',
    infoSoft: 'rgba(47, 107, 255, 0.14)',
    positive: '#16A34A',
    positiveSoft: 'rgba(22, 163, 74, 0.16)',
    warn: '#F59E0B',
    warnSoft: 'rgba(245, 158, 11, 0.16)',
    danger: '#E5484D',
    dangerSoft: 'rgba(229, 72, 77, 0.18)',
    stampColor: '#16A34A',
    darkPanelBg: '#0F172A',
    darkPanelAltBg: '#1E293B',
    darkPanelBorder: 'rgba(148, 163, 184, 0.22)',
    darkPanelText: '#F8FAFC',
    darkPanelMuted: '#94A3B8',
    shadowLg: '0 24px 60px rgba(2, 6, 23, 0.45)',
    shadowMd: '0 14px 36px rgba(2, 6, 23, 0.32)',
    shadowSm: '0 6px 18px rgba(2, 6, 23, 0.20)',
    scrimStrong: 'rgba(10, 16, 32, 0.80)',
    scrimSoft: 'rgba(10, 16, 32, 0.45)',
    vignetteCenter: 'rgba(47, 107, 255, 0.05)',
    vignetteEdge: 'rgba(2, 6, 23, 0.62)',
    skeletonLine: '#CBD5E1',
    skeletonSoft: '#E2E8F0',
    skeletonHighlight: '#DBEAFE',
    dotRed: '#E5484D',
    dotYellow: '#F59E0B',
    dotGreen: '#16A34A',
    tapeBg: 'rgba(47, 107, 255, 0.20)',
    tapeBorder: 'rgba(47, 107, 255, 0.42)',
    chartAxis: 'rgba(15, 23, 42, 0.24)',
    chartGrid: 'rgba(15, 23, 42, 0.08)',
    glitchCyan: '#38BDF8',
    glitchRed: '#E5484D',
    leakWarm: 'rgba(47, 107, 255, 0.36)',
    leakGlow: 'rgba(56, 189, 248, 0.24)',
    maskWhite: '#FFFFFF',
    ...SHARED_FONTS,
  },
  zhangfei: {
    preset: 'zhangfei',
    isLight: false,
    preferLightSurface: true,
    canvasBg: '#0C0C0E',
    wallInkPrimary: '#1A1A1E',
    wallInkOutline: '#242429',
    stageGlowA: 'rgba(245, 158, 11, 0.10)',
    stageGlowB: 'rgba(59, 130, 246, 0.08)',
    gridLine: 'rgba(255, 255, 255, 0.06)',
    surfaceBg: '#FFFFFF',
    surfaceAltBg: '#F4F6FA',
    surfaceBorder: 'rgba(15, 23, 42, 0.12)',
    windowBarBg: '#ECEEF2',
    windowBarInk: 'rgba(15, 23, 42, 0.58)',
    paperBg: '#FFFFFF',
    paperInk: '#111827',
    paperInkMuted: '#4B5563',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    accent: '#F59E0B',
    accentInk: '#111214',
    accentSoft: 'rgba(245, 158, 11, 0.16)',
    info: '#2563EB',
    infoSoft: 'rgba(37, 99, 235, 0.14)',
    positive: '#16A34A',
    positiveSoft: 'rgba(22, 163, 74, 0.14)',
    warn: '#F59E0B',
    warnSoft: 'rgba(245, 158, 11, 0.16)',
    danger: '#EF4444',
    dangerSoft: 'rgba(239, 68, 68, 0.14)',
    stampColor: '#DC2626',
    darkPanelBg: '#121318',
    darkPanelAltBg: '#1C1E26',
    darkPanelBorder: 'rgba(255, 255, 255, 0.12)',
    darkPanelText: '#F8FAFC',
    darkPanelMuted: '#94A3B8',
    shadowLg: '0 24px 60px rgba(0, 0, 0, 0.42)',
    shadowMd: '0 14px 36px rgba(0, 0, 0, 0.28)',
    shadowSm: '0 6px 18px rgba(0, 0, 0, 0.18)',
    scrimStrong: 'rgba(12, 12, 14, 0.80)',
    scrimSoft: 'rgba(12, 12, 14, 0.45)',
    vignetteCenter: 'rgba(255, 255, 255, 0.04)',
    vignetteEdge: 'rgba(0, 0, 0, 0.58)',
    skeletonLine: '#CBD5E1',
    skeletonSoft: '#E2E8F0',
    skeletonHighlight: '#FEF3C7',
    dotRed: '#EF4444',
    dotYellow: '#F59E0B',
    dotGreen: '#16A34A',
    tapeBg: 'rgba(245, 158, 11, 0.26)',
    tapeBorder: 'rgba(245, 158, 11, 0.46)',
    chartAxis: 'rgba(15, 23, 42, 0.22)',
    chartGrid: 'rgba(15, 23, 42, 0.08)',
    glitchCyan: '#38BDF8',
    glitchRed: '#EF4444',
    leakWarm: 'rgba(245, 158, 11, 0.38)',
    leakGlow: 'rgba(251, 191, 36, 0.24)',
    maskWhite: '#FFFFFF',
    ...SHARED_FONTS,
  },
};

export function resolveArchetypeTheme(
  input?: ArchetypeThemePreset | Partial<ArchetypeThemeTokens>,
): ArchetypeThemeTokens {
  if (!input) return ARCHETYPE_THEME_PRESETS['light-ui'];
  if (typeof input === 'string') {
    return ARCHETYPE_THEME_PRESETS[input] ?? ARCHETYPE_THEME_PRESETS['light-ui'];
  }
  const base =
    ARCHETYPE_THEME_PRESETS[input.preset ?? 'light-ui'] ?? ARCHETYPE_THEME_PRESETS['light-ui'];
  return { ...base, ...input };
}
