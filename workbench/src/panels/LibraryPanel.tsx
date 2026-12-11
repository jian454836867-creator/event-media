import React, { useEffect, useRef, useState } from "react";
import { Player } from "@remotion/player";
import type { CardDef } from "../cards/types";
import { cardFps, cardSize } from "../cards/types";
import { themedProps } from '../theme';
import { CATALOG_GROUPS } from "@lib/catalog/types.ts";
import { CARD_LIST } from "../cards/registry";
import { MANIFEST } from "../cards/projectCards";
import { useStore } from "../store";
import { sfxUsage } from "../projectImport";
import { BGM_LIB, MEDIA_ITEMS, type MediaItem } from "../mediaManifest";
import { clearDragPayload, setDragPayload } from "../dnd";
import { FilmLibrary } from "./FilmLibrary";
import { ThemePanel } from './ThemePanel';
import { cardName, cardSummary, useT, useTx } from "../i18n";

const TABS = [
  { id: "media", key: "lib.tab.media" },
  { id: "cards", key: "lib.tab.cards" },
  { id: "sfx", key: "lib.tab.sfx" },
  { id: "themes", key: "lib.tab.themes" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const encodeMediaPath = (p: string) => p.split("/").map((seg) => encodeURIComponent(seg)).join("/");

/** 不进动效库的分类：成片单元只在素材 tab；媒体走素材 / 音效 tab；预设幕底卡不进素材库
 *  （已有工程里的幕底 clip 仍由注册表渲染） */
const NON_MOTION_CATS = new Set(["成片单元", "音频", "素材", "背景"]);



/** 按需悬停激活的素材缩略视频：平时仅加载静态首帧，悬停满 120ms 且主预览暂停时才播放，杜绝后台抢占硬件解码器 */
const LazyLoopVideo: React.FC<{ src: string }> = ({ src }) => {
  const ref = useRef<HTMLVideoElement>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const [visible, setVisible] = useState(false);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([en]) => setVisible(en.isIntersecting), {
      rootMargin: "100px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // 主预览器一点播放立即冻结左侧素材缩略视频
  useEffect(() => {
    return useStore.subscribe((state, prev) => {
      if (state.playing && !prev.playing) {
        ref.current?.pause();
      }
    });
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (visible && hovered && !useStore.getState().playing) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [visible, hovered]);

  useEffect(
    () => () => {
      if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
    },
    [],
  );

  return (
    <video
      ref={ref}
      className="lib-thumb"
      src={visible ? src : undefined}
      muted
      loop
      playsInline
      preload="metadata"
      onPointerEnter={() => {
        if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = window.setTimeout(() => setHovered(true), 120);
      }}
      onPointerLeave={() => {
        if (hoverTimerRef.current !== null) {
          window.clearTimeout(hoverTimerRef.current);
          hoverTimerRef.current = null;
        }
        setHovered(false);
      }}
    />
  );
};

/** 没有预渲染视频的卡：首屏默认仅渲染零开销静态占位缩略图，鼠标悬停停驻（120ms）才按需挂载实时 Player 预览，
 *  移开后立即卸载释放 1080p DOM / WebGL 资源，彻底消除首屏同时挂载多路 1080p Player 的性能开销。 */
const LazyCardLoop: React.FC<{ card: CardDef }> = ({ card }) => {
  const themeId = useStore(s => s.project.themeId);
  const themeColors = useStore(s => s.project.themeColors);
  const archetypeTheme = useStore(s => s.project.archetypeTheme);
  const ref = useRef<HTMLDivElement>(null);
  const { width, height } = cardSize(card);
  const [active, setActive] = useState(false);
  const total = Math.max(2, card.durationInFrames);
  const poster = Math.min(total - 1, Math.round(total * 0.45));
  useEffect(() => {
    const cell = ref.current?.closest(".lib-cell");
    if (!cell) return;
    let timer: number | undefined;
    const on = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setActive(true), 120);
    };
    const off = () => {
      window.clearTimeout(timer);
      setActive(false);
    };
    cell.addEventListener("pointerenter", on);
    cell.addEventListener("pointerleave", off);
    return () => {
      window.clearTimeout(timer);
      cell.removeEventListener("pointerenter", on);
      cell.removeEventListener("pointerleave", off);
    };
  }, []);
  return (
    <div ref={ref} className="lib-thumb" style={{ position: "relative" }}>
      {active ? (
        <Player
          component={card.component}
          inputProps={themedProps(MANIFEST, card, themeId, {}, themeColors, archetypeTheme)}
          durationInFrames={total}
          compositionWidth={width}
          compositionHeight={height}
          fps={cardFps(card)}
          initialFrame={poster}
          autoPlay
          loop
          controls={false}
          initiallyMuted
          numberOfSharedAudioTags={0}
          style={{ width: "100%", height: "100%", pointerEvents: "none" }}
          acknowledgeRemotionLicense
        />
      ) : (
        <div className="lib-thumb-idle">
          <span className="lib-thumb-accent" style={{ background: card.accent ?? "#0a84ff" }} />
          <span className="lib-thumb-play" aria-hidden="true">▶</span>
          <span className="lib-thumb-hint">{width}×{height}</span>
        </div>
      )}
    </div>
  );
};

const groupBy = <T,>(items: T[], key: (t: T) => string) => {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    const g = m.get(k);
    if (g) g.push(it);
    else m.set(k, [it]);
  }
  return [...m.entries()];
};

/** 网格单元通用外壳：点击=中屏预览，拖拽=上轨（定义在模块顶层避免父组件重渲染时卸载重建 DOM 打断拖拽） */
const Cell: React.FC<{
  name: string;
  meta?: string;
  title?: string;
  onClick: () => void;
  onDelete?: () => void;
  payload: Parameters<typeof setDragPayload>[1];
  children: React.ReactNode;
}> = ({ name, meta, title, onClick, onDelete, payload, children }) => {
  const t = useT();
  return (
    <div
      className="lib-cell"
      draggable={true}
      onDragStart={(e) => setDragPayload(e, payload)}
      onDragEnd={clearDragPayload}
      onClick={onClick}
      title={`${name}${title ? `\n${title}` : ""}\n${t("lib.cellHint")}`}
    >
      {children}
      {onDelete && (
        <button
          type="button"
          className="lib-cell-del"
          title="删除本地素材"
          aria-label={`删除 ${name}`}
          draggable={false}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onDelete();
          }}
        >
          ×
        </button>
      )}
      <div className="lib-cell-name">{name}</div>
      {meta && <div className="lib-cell-meta dim">{meta}</div>}
    </div>
  );
};

/** 动效卡网格单元 */
const CardCell: React.FC<{ card: CardDef }> = ({ card }) => {
  const t = useT();
  const setPreview = useStore((s) => s.setPreview);
  return (
    <Cell
      name={cardName(card)}
      meta={`${(card.durationInFrames / cardFps(card)).toFixed(1)}s${card.schema.length > 0 ? t("lib.tunable") : ""}`}
      title={cardSummary(card)}
      onClick={() => setPreview({ kind: "card", cardId: card.id })}
      payload={{ cardId: card.id }}
    >
      {card.preview ? <LazyLoopVideo src={`/${card.preview}`} /> : <LazyCardLoop card={card} />}
    </Cell>
  );
};

/** 音效等无画面素材的列表行 */
const Row: React.FC<{
  dot: string;
  name: string;
  meta?: string;
  onClick: () => void;
  onDelete?: () => void;
  payload: Parameters<typeof setDragPayload>[1];
}> = ({ dot, name, meta, onClick, onDelete, payload }) => {
  const t = useT();
  return (
    <div
      className="lib-card"
      draggable={true}
      onDragStart={(e) => setDragPayload(e, payload)}
      onDragEnd={clearDragPayload}
      onClick={onClick}
      title={`${name} · ${t("lib.cellHint")}`}
    >
      <span className="lib-dot" style={{ background: dot }} />
      <span className="lib-name">{name}</span>
      {meta && <span className="lib-dur">{meta}</span>}
      {onDelete && (
        <button
          type="button"
          className="lib-cell-del"
          title="删除本地素材"
          aria-label={`删除 ${name}`}
          draggable={false}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onDelete();
          }}
        >
          ×
        </button>
      )}
    </div>
  );
};

export const LibraryPanel: React.FC = () => {
  const t = useT();
  const tx = useTx();
  const setPreview = useStore((s) => s.setPreview);
  const [tab, setTab] = useState<TabId>("media");
  // 折叠分组默认收起，点击标题展开
  const [openCats, setOpenCats] = useState<Set<string>>(new Set());
  const toggleCat = (cat: string) =>
    setOpenCats((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });

  /** 可折叠分组标题 */
  const Group: React.FC<{ id: string; label: string; count: number; children: React.ReactNode; defaultOpen?: boolean }> =
    ({ id, label, count, children, defaultOpen }) => {
      const open = defaultOpen ? !openCats.has(id) : openCats.has(id);
      return (
        <div>
          <button className="lib-cat-toggle" onClick={() => toggleCat(id)}>
            <span className={`caret${open ? " open" : ""}`}>▸</span>
            {label}
            <span className="dim" style={{ marginLeft: "auto" }}>{count}</span>
          </button>
          {open && children}
        </div>
      );
    };

  const lockedFilmId = useStore((s) => s.lockedFilmId);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [extraMedia, setExtraMedia] = useState<MediaItem[]>([]);
  const [deletedFiles, setDeletedFiles] = useState<Set<string>>(() => new Set());
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  const allMedia = React.useMemo(() => {
    const map = new Map<string, MediaItem>();
    for (const m of MEDIA_ITEMS) {
      if (!deletedFiles.has(m.file)) map.set(m.file, m);
    }
    for (const m of extraMedia) {
      if (!deletedFiles.has(m.file)) map.set(m.file, m);
    }
    return [...map.values()];
  }, [extraMedia, deletedFiles]);

  const handleDeleteImported = async (m: MediaItem) => {
    try {
      const res = await fetch(`/api/films/import-media?name=${encodeURIComponent(m.name)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setImportMsg({ text: `删除失败：${m.name}`, isError: true });
        return;
      }
      setDeletedFiles((prev) => {
        const next = new Set(prev);
        next.add(m.file);
        return next;
      });
      setExtraMedia((prev) => prev.filter((item) => item.file !== m.file));
      setImportMsg(null);
    } catch {
      setImportMsg({ text: `删除失败，请确认工作台服务正常运行`, isError: true });
    }
  };

  const handleImportFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || importing) return;
    const files = Array.from(fileList);
    setImporting(true);
    setImportMsg(null);
    const added: MediaItem[] = [];
    const failed: string[] = [];
    try {
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const reindex = i === files.length - 1 ? "1" : "0";
        const res = await fetch(`/api/films/import-media?name=${encodeURIComponent(f.name)}&reindex=${reindex}`, {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: f,
        });
        if (res.ok) {
          const data = (await res.json()) as { item?: MediaItem };
          if (data.item) added.push(data.item);
        } else {
          failed.push(f.name);
        }
      }
      if (added.length > 0) {
        setDeletedFiles((prev) => {
          const next = new Set(prev);
          for (const item of added) next.delete(item.file);
          return next;
        });
        setExtraMedia((prev) => [...prev, ...added]);
        setImportMsg(failed.length ? { text: `${failed.length} 个文件格式不支持`, isError: true } : null);
      } else {
        setImportMsg({ text: "导入失败：仅支持常见图片、视频、音频格式", isError: true });
      }
    } catch {
      setImportMsg({ text: "导入失败，请确认工作台服务正常运行", isError: true });
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const motionCards = CARD_LIST.filter((c) => !NON_MOTION_CATS.has(c.category));
  const projectCards = lockedFilmId ? CARD_LIST.filter((c) => c.category === "成片单元") : [];
  const usage = sfxUsage(MANIFEST);
  const projectAudio = allMedia.filter((m) => m.kind === "audio" && (lockedFilmId || m.dir === "imported"));
  const projectVisual = allMedia.filter(
    (m) =>
      m.kind !== "audio" &&
      (lockedFilmId || m.dir === "imported") &&
      m.dir !== "textures/live" &&
      !m.file.startsWith("textures/live/") &&
      !m.file.startsWith("legacy-textures/"),
  );

  // 动效库：严格按目录 SSOT 分组顺序展示，末尾为「工作台基础」
  const motionGroups = [...CATALOG_GROUPS.map((g) => g.labelZh), "工作台基础"]
    .map((cat) => ({ cat, cards: motionCards.filter((c) => c.category === cat) }))
    .filter((g) => g.cards.length > 0);

  const audioPayload = (file: string, label: string, volume: number, duration: number, audioRole?: "bgm" | "voiceover") =>
    ({ cardId: "audio-clip", props: { file, volume }, label, duration, audioRole }) as const;
  const inferAudioRole = (file: string): "bgm" | "voiceover" | undefined => {
    const lower = file.toLowerCase();
    if (lower.startsWith("narration/") || lower.includes("/narration/")) return "voiceover";
    if (lower.startsWith("bgmlib/") || lower.includes("bgm")) return "bgm";
    return undefined;
  };

  return (
    <div className="library">
      <div className="lib-tabs">
        {TABS.map((tb) => (
          <button
            key={tb.id}
            className={`lib-tab${tab === tb.id ? " on" : ""}`}
            aria-pressed={tab === tb.id}
            onClick={() => {
              setTab(tb.id);
            }}
          >
            {t(tb.key)}
          </button>
        ))}
      </div>

      <div className="library-list">
        {tab === 'themes' && <ThemePanel />}
        {tab === "media" && (
          <>
            <div className="local-import">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="video/*,image/*,audio/*,.mp4,.webm,.mov,.png,.jpg,.jpeg,.webp,.gif,.svg,.wav,.mp3,.m4a,.aac,.ogg,.flac"
                style={{ display: "none" }}
                onChange={(e) => void handleImportFiles(e.target.files)}
              />
              <button
                type="button"
                className="btn local-import-btn"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
              >
                {importing ? "正在导入素材..." : "+ 导入本地素材"}
              </button>
              {importMsg && (
                <div className={`local-import-msg${importMsg.isError ? " err" : ""}`}>
                  {importMsg.text}
                </div>
              )}
            </div>

            <FilmLibrary />

            {!lockedFilmId && (
              <p className="dim" style={{ padding: "8px 10px", fontSize: 12, lineHeight: 1.5 }}>
                等待选题加载，请在上方「成片库」导入正片。
              </p>
            )}
            {lockedFilmId && projectCards.length === 0 && (
              <p className="dim" style={{ padding: "8px 10px", fontSize: 12, lineHeight: 1.5 }}>
                当前未接入带 <code>src/workbench.ts</code> 的成片工程。可运行 <code>node workbench/scripts/open.mjs &lt;工程目录&gt; --deliver</code> 归档至成片库，或直接从「动效」/「音效」拖拽搭片。
              </p>
            )}

            {projectCards.length > 0 && (
              <Group id="media:units" label={t("lib.filmUnits")} count={projectCards.length}>
                <div className="lib-grid">
                  {projectCards.map((card) => (
                    <Cell
                      key={card.id}
                      name={cardName(card)}
                      meta={`${(card.durationInFrames / cardFps(card)).toFixed(1)}s${card.schema.length ? t("lib.tunable") : ""}`}
                      onClick={() => setPreview({ kind: "card", cardId: card.id })}
                      payload={{ cardId: card.id }}
                    >
                      <LazyCardLoop card={card} />
                    </Cell>
                  ))}
                </div>
              </Group>
            )}

            {groupBy(projectVisual, (m) => m.dir || "/").map(([dir, items]) => (
              <Group
                key={dir}
                id={`media:${dir}`}
                label={dir === "imported" ? "本地导入素材" : dir}
                count={items.length}
                defaultOpen={dir === "imported"}
              >
                <div className="lib-grid">
                  {items.map((m) => (
                    <Cell
                      key={m.file}
                      name={m.name}
                      meta={m.kind === "video" ? t("lib.video") : t("lib.image")}
                      onClick={() => setPreview({ kind: m.kind, file: m.file, label: m.name })}
                      onDelete={m.dir === "imported" ? () => void handleDeleteImported(m) : undefined}
                      payload={
                        m.kind === "video"
                          ? { cardId: "video-clip", props: { file: m.file }, label: m.name, duration: 150 }
                          : { cardId: "image-clip", props: { file: m.file }, label: m.name, duration: 90 }
                      }
                    >
                      {m.kind === "video" ? (
                        <LazyLoopVideo src={`/${encodeMediaPath(m.file)}`} />
                      ) : (
                        <img className="lib-thumb" src={`/${encodeMediaPath(m.file)}`} loading="lazy" decoding="async" />
                      )}
                    </Cell>
                  ))}
                </div>
              </Group>
            ))}
          </>
        )}

        {tab === "cards" &&
          motionGroups.map((g) => (
            <Group
              key={g.cat}
              id={`cat:${g.cat}`}
              label={tx(g.cat)}
              count={g.cards.length}
              defaultOpen={g.cat === "编辑部母版" || g.cat === "工作台基础"}
            >
              <div className="lib-grid">
                {g.cards.map((card) => (
                  <CardCell key={card.id} card={card} />
                ))}
              </div>
            </Group>
          ))}

        {tab === "sfx" && (
          <>
            <div className="lib-foot">
              <a href={'https://freesound.org/search/?f=license%3A%22Creative%20Commons%200%22'} target="_blank" rel="noopener noreferrer">
                {t("lib.freesound")}
              </a>
              <p className="dim">{t("lib.freesoundHint")}</p>
            </div>
            {projectAudio.length > 0 && (
              <Group id="sfx:proj" label={t("lib.projectAudio")} count={projectAudio.length} defaultOpen>
                {projectAudio.map((m) => (
                  <Row
                    key={m.file}
                    dot="#ff9f0a"
                    name={m.name}
                    meta={usage.has(m.file) ? t("lib.usedIn", { n: usage.get(m.file) ?? 0 }) : t("lib.unused")}
                    onClick={() => setPreview({ kind: "audio", file: m.file, label: m.name })}
                    onDelete={m.dir === "imported" ? () => void handleDeleteImported(m) : undefined}
                    payload={audioPayload(m.file, m.name.replace(/\.[^.]+$/, ""), inferAudioRole(m.file) === "voiceover" ? 1 : 0.4, 90, inferAudioRole(m.file))}
                  />
                ))}
              </Group>
            )}
            {BGM_LIB.length > 0 && (
              <Group id="sfx:bgm" label={t("lib.bgm")} count={BGM_LIB.length}>
                {BGM_LIB.map((b) => (
                  <Row
                    key={b.file}
                    dot="#bf5af2"
                    name={b.name}
                    onClick={() => setPreview({ kind: "audio", file: b.file, label: b.name })}
                    payload={audioPayload(b.file, b.name, 0.35, 900, "bgm")}
                  />
                ))}
              </Group>
            )}
          </>
        )}
      </div>
    </div>
  );
};
