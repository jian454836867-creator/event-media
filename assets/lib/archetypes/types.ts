import type { ArchetypeThemePreset, ArchetypeThemeTokens } from '../themeTokens';

export type InvestigationRole = 'bridge_data' | 'mechanism_canvas';

export interface ArchetypeHeaderSpec {
  /** 可选眉头药丸标签（建议 <= 18 字符） */
  readonly eyebrow?: string;
  /** 主标题（建议 <= 22 中文字符） */
  readonly title: string;
  /** 可选副标题（建议 <= 36 中文字符） */
  readonly subtitle?: string;
}

export interface ArchetypeSourceSpec {
  /** 出处名称，透传给 SourceCredit */
  readonly source: string;
  readonly date?: string;
  readonly tag?: string;
}

export interface ArchetypeBgSpec {
  readonly mode: 'looping_video' | 'canvas_solid' | 'canvas_grid';
  /** mode === 'looping_video' 时必填，相对 public/ 路径 */
  readonly videoSrc?: string;
  /** 原片总帧数（默认 180） */
  readonly clipDurationInFrames?: number;
  /** 原片起播裁切帧（默认 0） */
  readonly startFrom?: number;
  /** 压暗遮罩不透明度（默认 0.72，确保前景对比度） */
  readonly darkenOpacity?: number;
  /** 可选背景虚化（px，默认 2） */
  readonly blurPx?: number;
  /** 品牌字墙主词（默认 "事件"） */
  readonly wallPrimary?: string;
  /** 品牌字墙副词（默认 "SHIJIAN"） */
  readonly wallSecondary?: string;
}

export interface BaseArchetypeProps {
  /** 镜头 ID（如 "S04"），写入 data-hf-shot 供几何门禁精准定位 */
  readonly shotId: string;
  /** 镜头视觉角色：bridge_data 建议配 looping_video 背景，mechanism_canvas 使用编辑部品牌画布 */
  readonly role: InvestigationRole;
  /** 子分镜/镜头总帧数（必填，联动 SourceCredit 与阅读预算门禁） */
  readonly duration: number;
  readonly header: ArchetypeHeaderSpec;
  readonly background?: ArchetypeBgSpec;
  readonly source?: ArchetypeSourceSpec;
  readonly theme?: ArchetypeThemePreset | Partial<ArchetypeThemeTokens>;
  /** 右上角频道名（默认 "事件"） */
  readonly channelName?: string;
  /** 可选隐藏顶部 ShotHeader（用于全画幅大字核心句等特殊构图） */
  readonly hideHeader?: boolean;
}
