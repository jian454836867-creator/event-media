import { CATALOG } from "@lib/catalog/catalog.ts";
import { renderCatalogSample, type SampleRenderOverrides } from "@lib/catalog/samples";
import { CATALOG_GROUP_MAP } from "@lib/catalog/types.ts";
import type { ArchetypeThemePreset } from "@lib/themeTokens";
import type { CardDef, PropField } from "./types";

const THEME_OPTIONS = [
  { value: "light-ui", label: "编辑部浅色 UI（默认）" },
  { value: "cut-desk", label: "剪辑台暖黑 · cut-desk" },
  { value: "renzhi", label: "认知暗金 · renzhi" },
  { value: "xuge", label: "深蓝极光 · xuge" },
  { value: "zhangfei", label: "信息台字墙 · zhangfei" },
];

const commonSchema = (
  defaultEyebrow: string,
  defaultTitle: string,
  defaultSource = "公开资料与财报整理",
): PropField[] => [
  { type: "select", key: "theme", label: "视觉皮肤", default: "light-ui", options: THEME_OPTIONS },
  { type: "text", key: "eyebrow", label: "眉头标签", default: defaultEyebrow },
  { type: "text", key: "title", label: "主标题", default: defaultTitle },
  { type: "text", key: "wallPrimary", label: "背景字墙中文", default: "事件" },
  { type: "text", key: "wallSecondary", label: "背景字墙英文", default: "SHIJIAN" },
  { type: "text", key: "source", label: "底部信源", default: defaultSource },
];

const transitionSchema = (): PropField[] => [
  { type: "select", key: "theme", label: "视觉皮肤", default: "light-ui", options: THEME_OPTIONS },
];

function formatSummary(useWhen: string, norms: readonly string[], taboos: readonly string[]): string {
  const normText = norms[0] ? `｜【规范】${norms[0]}` : "";
  const tabooText = taboos[0] ? `｜【禁忌】${taboos[0]}` : "";
  return `【适用】${useWhen}${normText}${tabooText}`;
}

function toOverrides(raw: Record<string, unknown>, id: string): SampleRenderOverrides {
  return {
    shotId: `WB_${id.replace(/[^a-zA-Z0-9]/g, "_").toUpperCase()}`,
    theme: (typeof raw.theme === "string" ? raw.theme : "light-ui") as ArchetypeThemePreset,
    eyebrow: typeof raw.eyebrow === "string" ? raw.eyebrow : undefined,
    title: typeof raw.title === "string" ? raw.title : undefined,
    wallPrimary: typeof raw.wallPrimary === "string" ? raw.wallPrimary : undefined,
    wallSecondary: typeof raw.wallSecondary === "string" ? raw.wallSecondary : undefined,
    source: typeof raw.source === "string" ? raw.source : undefined,
    duration: typeof raw.duration === "number" ? raw.duration : undefined,
  };
}

/**
 * 由 assets/lib/catalog/catalog.ts（SSOT）自动派生全部工作台编辑部卡片与分组
 * 全部走实时 Player 预览（不挂静态预渲染 preview），支持 5 套皮肤与属性面板实时切换。
 */
export const ARCHETYPE_CARDS: CardDef[] = CATALOG.map((entry) => {
  const groupMeta = CATALOG_GROUP_MAP[entry.group];
  const isTransition = entry.kind === "transition";
  const defaultFrames = isTransition ? 24 : 150;
  return {
    id: `arch-${entry.id}`,
    name: entry.nameZh,
    nameEn: entry.nameEn,
    category: groupMeta.labelZh,
    trackKind: isTransition ? "transition" : "shot",
    themeKey: "archetype",
    durationInFrames: defaultFrames,
    durationProp: "duration",
    accent: groupMeta.accent,
    summary: formatSummary(entry.useWhen, entry.norms, entry.taboos),
    schema: isTransition
      ? transitionSchema()
      : commonSchema(entry.defaultEyebrow, entry.defaultTitle, entry.defaultSource ?? ""),
    component: (rawProps) => renderCatalogSample(entry.component, toOverrides(rawProps, entry.id)),
  };
});
