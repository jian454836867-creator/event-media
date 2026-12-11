import type { CardDef } from "./types";
import { textBasicCard } from "./text-basic";
import { titleCardCard } from "./inkpress/title-card";
import { captionStripCard } from "./inkpress/caption-strip";
import { flashCutCard } from "./inkpress/flash-cut";
import { audioClipCard, imageClipCard, videoClipCard } from "./media-cards";
import { BG_CARDS } from "./background-cards";
import { ARCHETYPE_CARDS } from "./archetypeCards";
import { PROJECT_CARDS } from "./projectCards";
import { LEGACY_CARDS } from "./legacyCards";
import { buildCardRegistry } from "./buildRegistry";

/** 注册表（同 id 先到先得）：
 *  - 编辑部动效系统：由 assets/lib/catalog/catalog.ts（SSOT）自动派生全部受控母版、过场、转场与原语
 *  - 工作台基础卡：通用文字 / Ink Press 字卡 / 解说条 / 闪白转场（全部编辑部 token 化）
 *  - 媒体卡：音频 / 视频 / 图片（成片工程 public/ 与仓库音效库都走它们）
 *  - 背景卡
 *  - 成片单元卡：已链接成片工程 workbench.ts 清单里的镜头 / 转场 / 字幕 / 叠加层
 *  - 旧工程兼容卡（含已下架 demo）：只进入 CARDS 查找表，不进入素材库 / Studio 的 CARD_LIST */
const ALL: CardDef[] = [
  ...ARCHETYPE_CARDS,
  textBasicCard,
  titleCardCard,
  captionStripCard,
  flashCutCard,
  audioClipCard,
  videoClipCard,
  imageClipCard,
  ...BG_CARDS,
  ...PROJECT_CARDS,
];

const registry = buildCardRegistry(ALL, LEGACY_CARDS);
export const CARD_LIST: CardDef[] = registry.cardList;
export const CARDS: Record<string, CardDef> = registry.cards;
