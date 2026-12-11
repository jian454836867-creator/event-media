/**
 * 编辑部动效系统单一事实源（SSOT）类型定义
 * 纯 TypeScript 类型与常量，零 JSX / Remotion 运行时依赖，供源码、工作台、QA 门禁与文档生成器共用。
 */

export type CatalogKind = 'shot' | 'bridge' | 'transition' | 'primitive';

export type CatalogGroup =
  | 'data'
  | 'structure'
  | 'evidence'
  | 'voice'
  | 'camera'
  | 'rhythm'
  | 'chapter'
  | 'transition'
  | 'primitive';

export interface CatalogGroupMeta {
  readonly id: CatalogGroup;
  readonly labelZh: string;
  readonly labelEn: string;
  readonly accent: string;
}

export const CATALOG_GROUPS: readonly CatalogGroupMeta[] = [
  { id: 'data', labelZh: '编辑部 · 数据与趋势', labelEn: 'Editorial · Data & Trends', accent: '#FFCC00' },
  { id: 'structure', labelZh: '编辑部 · 剖析与结构', labelEn: 'Editorial · Analysis & Structure', accent: '#0A84FF' },
  { id: 'evidence', labelZh: '编辑部 · 证据与取证', labelEn: 'Editorial · Evidence & Proof', accent: '#1F9D55' },
  { id: 'voice', labelZh: '编辑部 · 引述与舆论', labelEn: 'Editorial · Quotes & Voices', accent: '#FF9500' },
  { id: 'camera', labelZh: '编辑部 · 运镜与空间', labelEn: 'Editorial · Camera & Space', accent: '#AF52DE' },
  { id: 'rhythm', labelZh: '编辑部 · 节奏与冲击', labelEn: 'Editorial · Rhythm & Impact', accent: '#FF3B30' },
  { id: 'chapter', labelZh: '编辑部 · 章节与收尾', labelEn: 'Editorial · Chapters & Outro', accent: '#FFD60A' },
  { id: 'transition', labelZh: '编辑部 · 转场', labelEn: 'Editorial · Transitions', accent: '#5AC8FA' },
  { id: 'primitive', labelZh: '编辑部 · 原语', labelEn: 'Editorial · Primitives', accent: '#A1A1A6' },
] as const;

export const CATALOG_GROUP_MAP: Readonly<Record<CatalogGroup, CatalogGroupMeta>> =
  Object.fromEntries(CATALOG_GROUPS.map((g) => [g.id, g])) as Record<CatalogGroup, CatalogGroupMeta>;

export type PropRule =
  | { readonly kind: 'maxChars'; readonly path: string; readonly max: number }
  | { readonly kind: 'minChars'; readonly path: string; readonly min: number }
  | { readonly kind: 'count'; readonly path: string; readonly min: number; readonly max: number }
  | { readonly kind: 'substringOf'; readonly path: string; readonly of: string }
  | { readonly kind: 'range'; readonly path: string; readonly min: number; readonly max: number }
  | { readonly kind: 'readBudget'; readonly path: string; readonly minHoldFrames: number }
  | { readonly kind: 'distinctSubstrings'; readonly a: string; readonly b: string; readonly container: string }
  | { readonly kind: 'indexInBounds'; readonly path: string; readonly arrayPath: string }
  | { readonly kind: 'arrayMembersOf'; readonly path: string; readonly of: string };

export interface CatalogEntry {
  /** 短 ID，如 'drop-curve'，工作台卡 ID 为 'arch-drop-curve' */
  readonly id: string;
  /** React 组件导出名，如 'DropCurveShot' */
  readonly component: string;
  readonly kind: CatalogKind;
  readonly group: CatalogGroup;
  readonly nameZh: string;
  readonly nameEn: string;
  /** 是否计入 8:2 门禁的「编辑部母版」分子 */
  readonly countsAsEditorial: boolean;
  /** 允许承担的分镜视觉角色 */
  readonly roles: readonly ('bridge_data' | 'mechanism_canvas')[];
  /** 建议时长区间（秒） */
  readonly durationSec: readonly [min: number, max: number];
  /** 适用范围（用于什么地方） */
  readonly useWhen: string;
  /** 使用方法（必填与可选 Props） */
  readonly howTo: string;
  /** 使用规范 */
  readonly norms: readonly string[];
  /** 禁忌 */
  readonly taboos: readonly string[];
  /** 备选组件名 */
  readonly alternatives: readonly string[];
  /** 机审 Props 契约规则 */
  readonly rules: readonly PropRule[];
  /** 工作台/门禁推荐抽样帧（避开 3D 翻转 0.5·dur 死点） */
  readonly sampleFrame: number;
  /** 默认工作台眉头标签 */
  readonly defaultEyebrow: string;
  /** 默认工作台主标题 */
  readonly defaultTitle: string;
  /** 默认工作台底部信源 */
  readonly defaultSource?: string;
  /** 合并来源的旧 demo stem（追溯用） */
  readonly mergedFrom?: readonly string[];
}

export interface ContractViolation {
  readonly component: string;
  readonly shotId: string;
  readonly rule: PropRule;
  readonly detail: string;
}
