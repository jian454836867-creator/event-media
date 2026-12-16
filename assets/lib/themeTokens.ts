/**
 * 高质感视觉母版共享主题 Token 系统（themeTokens.ts · Optical Bento 3.0）
 * - 默认主力：light-ui「编辑部浅色 UI」（深邃建筑感字墙舞台 + 烟熏光学玻璃外框 + 阳极黑钛焦点暗舱 × 光学白纸非对称 Bento 分舱）
 * - 同时提供 4 套可切皮肤：cut-desk / renzhi / xuge / zhangfei
 * - 所有编辑部母版与原语只能从本文件取色，严禁在组件内硬编码 #hex 或 rgba()
 */

export type ArchetypeThemePreset = 'light-ui' | 'cut-desk' | 'renzhi' | 'xuge' | 'zhangfei';

export interface ArchetypeThemeTokens {
  readonly preset: ArchetypeThemePreset;
  readonly isLight: boolean;
  /** 前景内容卡是否采用浅色编辑部白卡表面（light-ui / xuge / zhangfei 为 true） */
  readonly preferLightSurface: boolean;
  readonly canvasBg: string;
  readonly canvasGradient: string;
  readonly wallInkPrimary: string;
  readonly wallInkOutline: string;
  readonly stageGlowA: string;
  readonly stageGlowB: string;
  readonly registrationTick: string;
  readonly mastheadPillBg: string;
  readonly mastheadPillBorder: string;
  readonly mastheadRule: string;
  readonly gridLine: string;
  /** Optical Bento 3.0 烟熏玻璃外框 + 黑钛暗舱 + 光学纸舱层级 */
  readonly chassisBg: string;
  readonly chassisBorder: string;
  readonly chassisShadow: string;
  readonly vaultGradient: string;
  readonly vaultBorder: string;
  readonly vaultShadow: string;
  readonly vaultWellBg: string;
  readonly vaultWellBorder: string;
  readonly vaultWatermark: string;
  readonly heroNumGradient: string;
  readonly paperGradient: string;
  readonly paperShadow: string;
  readonly recessedWellBg: string;
  readonly recessedWellShadow: string;
  readonly dotMatrixInk: string;
  /** 语义辉光 */
  readonly accentGlow: string;
  readonly positiveGlow: string;
  readonly dangerGlow: string;
  readonly infoGlow: string;
  /** 基础表面与文字语义色（100% 向后兼容） */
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
    canvasBg: '#12141A',
    canvasGradient: 'linear-gradient(165deg, #1A1C24 0%, #101218 56%, #090A0E 100%)',
    wallInkPrimary: '#242731',
    wallInkOutline: '#2E323F',
    stageGlowA: 'rgba(255, 204, 0, 0.15)',
    stageGlowB: 'rgba(14, 165, 233, 0.12)',
    registrationTick: 'rgba(248, 250, 252, 0.24)',
    mastheadPillBg: 'rgba(12, 14, 20, 0.84)',
    mastheadPillBorder: 'rgba(255, 255, 255, 0.16)',
    mastheadRule: 'linear-gradient(90deg, rgba(255, 255, 255, 0.22) 0%, rgba(255, 255, 255, 0.03) 100%)',
    gridLine: 'rgba(255, 255, 255, 0.06)',
    chassisBg: 'linear-gradient(180deg, rgba(255, 255, 255, 0.11) 0%, rgba(255, 255, 255, 0.03) 100%)',
    chassisBorder: 'rgba(255, 255, 255, 0.16)',
    chassisShadow:
      'inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 4px 12px rgba(0, 0, 0, 0.28), 0 28px 56px -12px rgba(0, 0, 0, 0.62), 0 56px 104px -24px rgba(0, 0, 0, 0.72)',
    vaultGradient: 'linear-gradient(155deg, #171A24 0%, #0D0F16 100%)',
    vaultBorder: 'rgba(255, 255, 255, 0.13)',
    vaultShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.15), 0 18px 40px -10px rgba(0, 0, 0, 0.54)',
    vaultWellBg: 'rgba(255, 255, 255, 0.06)',
    vaultWellBorder: 'rgba(255, 255, 255, 0.11)',
    vaultWatermark: 'rgba(255, 255, 255, 0.048)',
    heroNumGradient: 'linear-gradient(180deg, #FFFFFF 22%, #CBD5E1 100%)',
    paperGradient: 'linear-gradient(180deg, #FFFFFF 0%, #F4F6FB 100%)',
    paperShadow: 'inset 0 1px 0 #FFFFFF, 0 10px 28px -8px rgba(0, 0, 0, 0.18)',
    recessedWellBg: 'rgba(15, 23, 42, 0.055)',
    recessedWellShadow: 'inset 0 2px 5px rgba(15, 23, 42, 0.08)',
    dotMatrixInk: 'rgba(15, 23, 42, 0.065)',
    accentGlow: 'rgba(255, 204, 0, 0.38)',
    positiveGlow: 'rgba(16, 185, 129, 0.34)',
    dangerGlow: 'rgba(244, 63, 94, 0.36)',
    infoGlow: 'rgba(14, 165, 233, 0.34)',
    surfaceBg: '#FFFFFF',
    surfaceAltBg: '#EFF2F8',
    surfaceBorder: 'rgba(15, 23, 42, 0.09)',
    windowBarBg: '#EAECEF',
    windowBarInk: 'rgba(15, 23, 42, 0.58)',
    paperBg: '#FFFFFF',
    paperInk: '#0F172A',
    paperInkMuted: '#5E6878',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    accent: '#FFCC00',
    accentInk: '#111318',
    accentSoft: 'rgba(255, 204, 0, 0.18)',
    info: '#0EA5E9',
    infoSoft: 'rgba(14, 165, 233, 0.14)',
    positive: '#10B981',
    positiveSoft: 'rgba(16, 185, 129, 0.14)',
    warn: '#F59E0B',
    warnSoft: 'rgba(245, 158, 11, 0.16)',
    danger: '#F43F5E',
    dangerSoft: 'rgba(244, 63, 94, 0.14)',
    stampColor: '#E11D48',
    darkPanelBg: '#13161F',
    darkPanelAltBg: '#1C202D',
    darkPanelBorder: 'rgba(255, 255, 255, 0.13)',
    darkPanelText: '#F8FAFC',
    darkPanelMuted: '#94A3B8',
    shadowLg: '0 28px 64px -12px rgba(0, 0, 0, 0.48), 0 4px 12px rgba(0, 0, 0, 0.20)',
    shadowMd: '0 16px 38px -8px rgba(0, 0, 0, 0.32)',
    shadowSm: '0 6px 18px rgba(0, 0, 0, 0.18)',
    scrimStrong: 'rgba(11, 13, 19, 0.82)',
    scrimSoft: 'rgba(11, 13, 19, 0.44)',
    vignetteCenter: 'rgba(255, 255, 255, 0.03)',
    vignetteEdge: 'rgba(0, 0, 0, 0.62)',
    skeletonLine: '#CBD5E1',
    skeletonSoft: '#E2E8F0',
    skeletonHighlight: '#FEF9C3',
    dotRed: '#FF5F56',
    dotYellow: '#FFBD2E',
    dotGreen: '#27C93F',
    tapeBg: 'rgba(255, 204, 0, 0.26)',
    tapeBorder: 'rgba(255, 204, 0, 0.46)',
    chartAxis: 'rgba(15, 23, 42, 0.24)',
    chartGrid: 'rgba(15, 23, 42, 0.08)',
    glitchCyan: '#00E5FF',
    glitchRed: '#FF2D55',
    leakWarm: 'rgba(251, 146, 60, 0.42)',
    leakGlow: 'rgba(255, 204, 0, 0.26)',
    maskWhite: '#FFFFFF',
    ...SHARED_FONTS,
  },
  'cut-desk': {
    preset: 'cut-desk',
    isLight: false,
    preferLightSurface: false,
    canvasBg: '#090A0E',
    canvasGradient: 'linear-gradient(165deg, #12141C 0%, #0A0B10 56%, #050608 100%)',
    wallInkPrimary: '#1A1D26',
    wallInkOutline: '#242834',
    stageGlowA: 'rgba(250, 204, 21, 0.18)',
    stageGlowB: 'rgba(56, 189, 248, 0.11)',
    registrationTick: 'rgba(248, 250, 252, 0.22)',
    mastheadPillBg: 'rgba(10, 12, 18, 0.86)',
    mastheadPillBorder: 'rgba(250, 204, 21, 0.24)',
    mastheadRule: 'linear-gradient(90deg, rgba(255, 255, 255, 0.20) 0%, rgba(255, 255, 255, 0.02) 100%)',
    gridLine: 'rgba(255, 255, 255, 0.07)',
    chassisBg: 'linear-gradient(180deg, rgba(255, 255, 255, 0.09) 0%, rgba(255, 255, 255, 0.02) 100%)',
    chassisBorder: 'rgba(255, 255, 255, 0.15)',
    chassisShadow:
      'inset 0 1px 0 rgba(255, 255, 255, 0.20), 0 4px 12px rgba(0, 0, 0, 0.36), 0 30px 64px -12px rgba(0, 0, 0, 0.72), 0 60px 112px -24px rgba(0, 0, 0, 0.82)',
    vaultGradient: 'linear-gradient(155deg, #131620 0%, #090B10 100%)',
    vaultBorder: 'rgba(250, 204, 21, 0.22)',
    vaultShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.13), 0 20px 44px -10px rgba(0, 0, 0, 0.65)',
    vaultWellBg: 'rgba(255, 255, 255, 0.06)',
    vaultWellBorder: 'rgba(255, 255, 255, 0.11)',
    vaultWatermark: 'rgba(255, 255, 255, 0.045)',
    heroNumGradient: 'linear-gradient(180deg, #FFFFFF 20%, #CBD5E1 100%)',
    paperGradient: 'linear-gradient(180deg, #1F2330 0%, #151822 100%)',
    paperShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 14px 32px -8px rgba(0, 0, 0, 0.48)',
    recessedWellBg: 'rgba(0, 0, 0, 0.36)',
    recessedWellShadow: 'inset 0 2px 6px rgba(0, 0, 0, 0.38)',
    dotMatrixInk: 'rgba(255, 255, 255, 0.055)',
    accentGlow: 'rgba(250, 204, 21, 0.38)',
    positiveGlow: 'rgba(34, 197, 94, 0.34)',
    dangerGlow: 'rgba(251, 113, 133, 0.36)',
    infoGlow: 'rgba(56, 189, 248, 0.34)',
    surfaceBg: 'rgba(27, 30, 41, 0.96)',
    surfaceAltBg: 'rgba(35, 39, 52, 0.98)',
    surfaceBorder: 'rgba(255, 255, 255, 0.13)',
    windowBarBg: '#232734',
    windowBarInk: 'rgba(255, 255, 255, 0.68)',
    paperBg: '#F6F3EB',
    paperInk: '#141518',
    paperInkMuted: '#525760',
    textPrimary: '#F8FAFC',
    textSecondary: '#D4D4D8',
    textMuted: '#94A3B8',
    accent: '#FACC15',
    accentInk: '#111214',
    accentSoft: 'rgba(250, 204, 21, 0.16)',
    info: '#38BDF8',
    infoSoft: 'rgba(56, 189, 248, 0.16)',
    positive: '#22C55E',
    positiveSoft: 'rgba(34, 197, 94, 0.16)',
    warn: '#F59E0B',
    warnSoft: 'rgba(245, 158, 11, 0.18)',
    danger: '#FB7185',
    dangerSoft: 'rgba(251, 113, 133, 0.18)',
    stampColor: '#E11D48',
    darkPanelBg: '#11131B',
    darkPanelAltBg: '#1B1F2B',
    darkPanelBorder: 'rgba(255, 255, 255, 0.14)',
    darkPanelText: '#F8FAFC',
    darkPanelMuted: '#94A3B8',
    shadowLg: '0 28px 64px -12px rgba(0, 0, 0, 0.65)',
    shadowMd: '0 16px 38px -8px rgba(0, 0, 0, 0.48)',
    shadowSm: '0 6px 18px rgba(0, 0, 0, 0.34)',
    scrimStrong: 'rgba(9, 10, 14, 0.86)',
    scrimSoft: 'rgba(9, 10, 14, 0.52)',
    vignetteCenter: 'rgba(255, 255, 255, 0.03)',
    vignetteEdge: 'rgba(0, 0, 0, 0.70)',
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
    glitchRed: '#FB7185',
    leakWarm: 'rgba(245, 158, 11, 0.38)',
    leakGlow: 'rgba(250, 204, 21, 0.22)',
    maskWhite: '#FFFFFF',
    ...SHARED_FONTS,
  },
  renzhi: {
    preset: 'renzhi',
    isLight: false,
    preferLightSurface: false,
    canvasBg: '#0E0B08',
    canvasGradient: 'linear-gradient(165deg, #18130E 0%, #0E0B08 56%, #070504 100%)',
    wallInkPrimary: '#221B14',
    wallInkOutline: '#30261C',
    stageGlowA: 'rgba(229, 184, 105, 0.20)',
    stageGlowB: 'rgba(217, 119, 6, 0.12)',
    registrationTick: 'rgba(250, 245, 238, 0.22)',
    mastheadPillBg: 'rgba(18, 14, 10, 0.86)',
    mastheadPillBorder: 'rgba(229, 184, 105, 0.30)',
    mastheadRule: 'linear-gradient(90deg, rgba(229, 184, 105, 0.26) 0%, rgba(229, 184, 105, 0.03) 100%)',
    gridLine: 'rgba(245, 239, 230, 0.07)',
    chassisBg: 'linear-gradient(180deg, rgba(245, 235, 220, 0.10) 0%, rgba(245, 235, 220, 0.02) 100%)',
    chassisBorder: 'rgba(229, 184, 105, 0.22)',
    chassisShadow:
      'inset 0 1px 0 rgba(255, 245, 230, 0.20), 0 4px 12px rgba(0, 0, 0, 0.36), 0 30px 64px -12px rgba(0, 0, 0, 0.72), 0 60px 112px -24px rgba(0, 0, 0, 0.82)',
    vaultGradient: 'linear-gradient(155deg, #19130E 0%, #0B0806 100%)',
    vaultBorder: 'rgba(229, 184, 105, 0.28)',
    vaultShadow: 'inset 0 1px 0 rgba(255, 245, 230, 0.13), 0 20px 44px -10px rgba(0, 0, 0, 0.65)',
    vaultWellBg: 'rgba(255, 245, 230, 0.06)',
    vaultWellBorder: 'rgba(229, 184, 105, 0.16)',
    vaultWatermark: 'rgba(250, 245, 238, 0.048)',
    heroNumGradient: 'linear-gradient(180deg, #FAF5EE 20%, #D6C8B4 100%)',
    paperGradient: 'linear-gradient(180deg, #272019 0%, #1A1510 100%)',
    paperShadow: 'inset 0 1px 0 rgba(255, 245, 230, 0.12), 0 14px 32px -8px rgba(0, 0, 0, 0.50)',
    recessedWellBg: 'rgba(0, 0, 0, 0.38)',
    recessedWellShadow: 'inset 0 2px 6px rgba(0, 0, 0, 0.40)',
    dotMatrixInk: 'rgba(229, 184, 105, 0.075)',
    accentGlow: 'rgba(229, 184, 105, 0.38)',
    positiveGlow: 'rgba(52, 211, 153, 0.32)',
    dangerGlow: 'rgba(248, 113, 113, 0.34)',
    infoGlow: 'rgba(96, 165, 250, 0.32)',
    surfaceBg: 'rgba(32, 26, 20, 0.96)',
    surfaceAltBg: 'rgba(42, 34, 26, 0.98)',
    surfaceBorder: 'rgba(229, 184, 105, 0.24)',
    windowBarBg: '#28211A',
    windowBarInk: 'rgba(245, 239, 230, 0.68)',
    paperBg: '#F5EFE6',
    paperInk: '#1A1612',
    paperInkMuted: '#5C5349',
    textPrimary: '#FAF5EE',
    textSecondary: '#D6C8B4',
    textMuted: '#B0A08C',
    accent: '#E5B869',
    accentInk: '#18120B',
    accentSoft: 'rgba(229, 184, 105, 0.18)',
    info: '#60A5FA',
    infoSoft: 'rgba(96, 165, 250, 0.16)',
    positive: '#34D399',
    positiveSoft: 'rgba(52, 211, 153, 0.16)',
    warn: '#F59E0B',
    warnSoft: 'rgba(245, 158, 11, 0.18)',
    danger: '#F87171',
    dangerSoft: 'rgba(248, 113, 113, 0.18)',
    stampColor: '#D97706',
    darkPanelBg: '#16120D',
    darkPanelAltBg: '#231C15',
    darkPanelBorder: 'rgba(229, 184, 105, 0.24)',
    darkPanelText: '#FAF5EE',
    darkPanelMuted: '#B0A08C',
    shadowLg: '0 28px 64px -12px rgba(0, 0, 0, 0.66)',
    shadowMd: '0 16px 38px -8px rgba(0, 0, 0, 0.50)',
    shadowSm: '0 6px 18px rgba(0, 0, 0, 0.34)',
    scrimStrong: 'rgba(14, 11, 8, 0.86)',
    scrimSoft: 'rgba(14, 11, 8, 0.52)',
    vignetteCenter: 'rgba(229, 184, 105, 0.04)',
    vignetteEdge: 'rgba(0, 0, 0, 0.70)',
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
    canvasBg: '#091022',
    canvasGradient: 'linear-gradient(165deg, #0F1933 0%, #091022 56%, #040812 100%)',
    wallInkPrimary: '#162444',
    wallInkOutline: '#213561',
    stageGlowA: 'rgba(59, 130, 246, 0.24)',
    stageGlowB: 'rgba(14, 165, 233, 0.16)',
    registrationTick: 'rgba(226, 232, 240, 0.24)',
    mastheadPillBg: 'rgba(8, 15, 32, 0.86)',
    mastheadPillBorder: 'rgba(96, 165, 250, 0.30)',
    mastheadRule: 'linear-gradient(90deg, rgba(148, 163, 184, 0.26) 0%, rgba(148, 163, 184, 0.03) 100%)',
    gridLine: 'rgba(148, 163, 184, 0.09)',
    chassisBg: 'linear-gradient(180deg, rgba(191, 219, 254, 0.13) 0%, rgba(191, 219, 254, 0.03) 100%)',
    chassisBorder: 'rgba(147, 197, 253, 0.22)',
    chassisShadow:
      'inset 0 1px 0 rgba(255, 255, 255, 0.26), 0 4px 12px rgba(2, 6, 23, 0.32), 0 28px 56px -12px rgba(2, 6, 23, 0.64), 0 56px 104px -24px rgba(2, 6, 23, 0.76)',
    vaultGradient: 'linear-gradient(155deg, #101D3B 0%, #081024 100%)',
    vaultBorder: 'rgba(96, 165, 250, 0.28)',
    vaultShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 18px 40px -10px rgba(2, 6, 23, 0.60)',
    vaultWellBg: 'rgba(255, 255, 255, 0.06)',
    vaultWellBorder: 'rgba(147, 197, 253, 0.15)',
    vaultWatermark: 'rgba(255, 255, 255, 0.05)',
    heroNumGradient: 'linear-gradient(180deg, #FFFFFF 22%, #BFDBFE 100%)',
    paperGradient: 'linear-gradient(180deg, #FFFFFF 0%, #EFF5FF 100%)',
    paperShadow: 'inset 0 1px 0 #FFFFFF, 0 10px 28px -8px rgba(2, 6, 23, 0.22)',
    recessedWellBg: 'rgba(15, 23, 42, 0.055)',
    recessedWellShadow: 'inset 0 2px 5px rgba(15, 23, 42, 0.08)',
    dotMatrixInk: 'rgba(15, 23, 42, 0.065)',
    accentGlow: 'rgba(59, 130, 246, 0.42)',
    positiveGlow: 'rgba(16, 185, 129, 0.34)',
    dangerGlow: 'rgba(244, 63, 94, 0.36)',
    infoGlow: 'rgba(14, 165, 233, 0.36)',
    surfaceBg: '#FFFFFF',
    surfaceAltBg: '#EBF2FC',
    surfaceBorder: 'rgba(15, 23, 42, 0.10)',
    windowBarBg: '#E5ECF6',
    windowBarInk: 'rgba(15, 23, 42, 0.58)',
    paperBg: '#FFFFFF',
    paperInk: '#0F172A',
    paperInkMuted: '#4E5E73',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    accent: '#2F6BFF',
    accentInk: '#FFFFFF',
    accentSoft: 'rgba(47, 107, 255, 0.16)',
    info: '#0284C7',
    infoSoft: 'rgba(2, 132, 199, 0.14)',
    positive: '#10B981',
    positiveSoft: 'rgba(16, 185, 129, 0.15)',
    warn: '#F59E0B',
    warnSoft: 'rgba(245, 158, 11, 0.16)',
    danger: '#E11D48',
    dangerSoft: 'rgba(225, 29, 72, 0.15)',
    stampColor: '#10B981',
    darkPanelBg: '#0E172E',
    darkPanelAltBg: '#172546',
    darkPanelBorder: 'rgba(147, 197, 253, 0.22)',
    darkPanelText: '#F8FAFC',
    darkPanelMuted: '#94A3B8',
    shadowLg: '0 28px 64px -12px rgba(2, 6, 23, 0.52)',
    shadowMd: '0 16px 38px -8px rgba(2, 6, 23, 0.36)',
    shadowSm: '0 6px 18px rgba(2, 6, 23, 0.22)',
    scrimStrong: 'rgba(8, 14, 30, 0.84)',
    scrimSoft: 'rgba(8, 14, 30, 0.46)',
    vignetteCenter: 'rgba(47, 107, 255, 0.05)',
    vignetteEdge: 'rgba(2, 6, 23, 0.65)',
    skeletonLine: '#CBD5E1',
    skeletonSoft: '#E2E8F0',
    skeletonHighlight: '#DBEAFE',
    dotRed: '#E11D48',
    dotYellow: '#F59E0B',
    dotGreen: '#10B981',
    tapeBg: 'rgba(47, 107, 255, 0.20)',
    tapeBorder: 'rgba(47, 107, 255, 0.42)',
    chartAxis: 'rgba(15, 23, 42, 0.24)',
    chartGrid: 'rgba(15, 23, 42, 0.08)',
    glitchCyan: '#38BDF8',
    glitchRed: '#E11D48',
    leakWarm: 'rgba(47, 107, 255, 0.36)',
    leakGlow: 'rgba(56, 189, 248, 0.24)',
    maskWhite: '#FFFFFF',
    ...SHARED_FONTS,
  },
  zhangfei: {
    preset: 'zhangfei',
    isLight: false,
    preferLightSurface: true,
    canvasBg: '#0E0F14',
    canvasGradient: 'linear-gradient(165deg, #171820 0%, #0E0F14 56%, #07080B 100%)',
    wallInkPrimary: '#20222C',
    wallInkOutline: '#2B2E3B',
    stageGlowA: 'rgba(245, 158, 11, 0.17)',
    stageGlowB: 'rgba(59, 130, 246, 0.11)',
    registrationTick: 'rgba(248, 250, 252, 0.23)',
    mastheadPillBg: 'rgba(11, 13, 18, 0.86)',
    mastheadPillBorder: 'rgba(245, 158, 11, 0.28)',
    mastheadRule: 'linear-gradient(90deg, rgba(255, 255, 255, 0.22) 0%, rgba(255, 255, 255, 0.03) 100%)',
    gridLine: 'rgba(255, 255, 255, 0.06)',
    chassisBg: 'linear-gradient(180deg, rgba(255, 255, 255, 0.11) 0%, rgba(255, 255, 255, 0.03) 100%)',
    chassisBorder: 'rgba(255, 255, 255, 0.16)',
    chassisShadow:
      'inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 4px 12px rgba(0, 0, 0, 0.28), 0 28px 56px -12px rgba(0, 0, 0, 0.62), 0 56px 104px -24px rgba(0, 0, 0, 0.74)',
    vaultGradient: 'linear-gradient(155deg, #171923 0%, #0B0D12 100%)',
    vaultBorder: 'rgba(245, 158, 11, 0.24)',
    vaultShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.15), 0 18px 40px -10px rgba(0, 0, 0, 0.56)',
    vaultWellBg: 'rgba(255, 255, 255, 0.06)',
    vaultWellBorder: 'rgba(255, 255, 255, 0.11)',
    vaultWatermark: 'rgba(255, 255, 255, 0.048)',
    heroNumGradient: 'linear-gradient(180deg, #FFFFFF 22%, #E2E8F0 100%)',
    paperGradient: 'linear-gradient(180deg, #FFFFFF 0%, #F4F6FA 100%)',
    paperShadow: 'inset 0 1px 0 #FFFFFF, 0 10px 28px -8px rgba(0, 0, 0, 0.18)',
    recessedWellBg: 'rgba(15, 23, 42, 0.055)',
    recessedWellShadow: 'inset 0 2px 5px rgba(15, 23, 42, 0.08)',
    dotMatrixInk: 'rgba(15, 23, 42, 0.065)',
    accentGlow: 'rgba(245, 158, 11, 0.38)',
    positiveGlow: 'rgba(16, 185, 129, 0.34)',
    dangerGlow: 'rgba(239, 68, 68, 0.36)',
    infoGlow: 'rgba(37, 99, 235, 0.34)',
    surfaceBg: '#FFFFFF',
    surfaceAltBg: '#F1F4F9',
    surfaceBorder: 'rgba(15, 23, 42, 0.10)',
    windowBarBg: '#EAECEF',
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
    positive: '#10B981',
    positiveSoft: 'rgba(16, 185, 129, 0.14)',
    warn: '#F59E0B',
    warnSoft: 'rgba(245, 158, 11, 0.16)',
    danger: '#EF4444',
    dangerSoft: 'rgba(239, 68, 68, 0.14)',
    stampColor: '#DC2626',
    darkPanelBg: '#12141B',
    darkPanelAltBg: '#1C1F29',
    darkPanelBorder: 'rgba(255, 255, 255, 0.13)',
    darkPanelText: '#F8FAFC',
    darkPanelMuted: '#94A3B8',
    shadowLg: '0 28px 64px -12px rgba(0, 0, 0, 0.48)',
    shadowMd: '0 16px 38px -8px rgba(0, 0, 0, 0.32)',
    shadowSm: '0 6px 18px rgba(0, 0, 0, 0.18)',
    scrimStrong: 'rgba(12, 13, 17, 0.82)',
    scrimSoft: 'rgba(12, 13, 17, 0.45)',
    vignetteCenter: 'rgba(255, 255, 255, 0.04)',
    vignetteEdge: 'rgba(0, 0, 0, 0.62)',
    skeletonLine: '#CBD5E1',
    skeletonSoft: '#E2E8F0',
    skeletonHighlight: '#FEF3C7',
    dotRed: '#EF4444',
    dotYellow: '#F59E0B',
    dotGreen: '#10B981',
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
