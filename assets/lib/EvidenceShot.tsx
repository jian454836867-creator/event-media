import React, { useMemo } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { ChannelBadge } from './ChannelBadge';
import { PageCam, type CamKey } from './PageCam';
import { SourceCredit } from './SourceCredit';
import { resolveAssetSrc } from './helpers/resolveAssetSrc';
import {
  EVIDENCE_MAX_SINGLE_VIEW_SPAN_Y,
  analyzeEvidenceFocusSpan,
  clampHighlightTiming,
} from './helpers/subshotMetrics';

export interface EvidenceFocusBox {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  matchedText?: string;
  /** capture.mjs 采样的所在行背景相对亮度 0..1（< 0.38 判定为深色底横幅，自动切换亮黄描边高亮笔触） */
  bgLuminance?: number;
}

/** 单条荧光笔划重点动作（可配多条，每条独立绑定 cue() / scopedCue() 帧号实现“说到哪划到哪”） */
export interface EvidenceHighlight {
  /** 要扫过的具体证据行坐标（capture.mjs 1440px CSS 坐标系） */
  box: EvidenceFocusBox;
  /** 口播念到这一句的本地触发帧（由 cue() / scopedCue() 提供） */
  at: number;
  /** 荧光笔从左向右扫过的帧数（默认 22f） */
  duration?: number;
  /** 可选覆盖该条证据的背景相对亮度 0..1（默认读取 box.bgLuminance） */
  bgLuminance?: number;
}

export interface EvidenceShotProps {
  /** 工程 public/ 下的截图路径，例如 "evidence/F03.png" */
  src: string;
  /** 截图原始 CSS 宽度（capture.mjs 默认 1440） */
  pageW?: number;
  /** 截图原始 CSS 高度（来自 evidence/manifest.json） */
  pageH: number;
  /** 核心聚焦证据句坐标（镜头会拉大特写推近到这一行，不展示整篇密密麻麻大论文） */
  focusBox?: EvidenceFocusBox | null;
  /** 可选：多段随口播接力划重点（若传入则优先按每条 at 依次扫过；未传则对 focusBox 扫一次） */
  highlights?: readonly EvidenceHighlight[];
  /** 镜头总帧数（默认 240f = 8s @ 30fps，严格匹配 evidence_doc >= 8.0s 护栏） */
  duration?: number;
  /** 单条 focusBox 模式下荧光笔扫出的起始帧（可由 cue() 传入，默认第 16 帧） */
  highlightStartFrame?: number;
  /** 荧光笔从左向右扫过的耗时帧数（默认 24 帧） */
  highlightDurationFrames?: number;
  /** 四周暗角强度 0..1（默认 0.78） */
  vignetteStrength?: number;
  /** 景深虚化强度（默认 2.6，0 关闭） */
  dofStrength?: number;
  /** 左下角信源角标文案（如 "Frontiers in Nutrition"） */
  source?: string;
  /** 可选日期（如 "2022"） */
  date?: string;
  /** 可选标签（如 "一手论文" | "国家标准" | "官方通报"） */
  tag?: string;
  /** 右上角常驻频道角标（默认 "事件"，传空串可关闭以避免与外层 CollageStage 重复） */
  channelName?: string;
}

const CLAMP = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const CLAMP_OUT_QUAD = { ...CLAMP, easing: Easing.out(Easing.quad) } as const;
const CLAMP_IN_QUAD = { ...CLAMP, easing: Easing.in(Easing.quad) } as const;
const CLAMP_OUT_CUBIC = { ...CLAMP, easing: Easing.out(Easing.cubic) } as const;
/** 1920 映射坐标系下可单屏同框全包的最大纵向跨度（引用 subshotMetrics 单一事实源） */
const MAX_SINGLE_VIEW_SPAN_Y = EVIDENCE_MAX_SINGLE_VIEW_SPAN_Y;
const DARK_BG_LUMINANCE_THRESHOLD = 0.38;

/**
 * 大画幅特写 2.5D 证据镜头组件（升级版：多锚点智能跟摇 + 明暗双模笔触 + 尾部安全夹紧）：
 * - 多锚点视口覆盖/跟摇：自动计算全部 highlights[] 的纵向包围盒，同屏可容（<=460px）则居中全包，跨度过大则随激活帧平滑纵摇相机
 * - 明暗双模笔触：依 bgLuminance 自动在浅底切换 multiply 荧光黄、在深色横幅切换高透亮黄描边底框，杜绝正片叠底隐形
 * - 尾部安全夹紧：强制将末条高亮起扫帧夹紧在 <= duration - strokeDur - 16，预留 >=16f 清晰纯阅读期再进退场淡出
 */
export const EvidenceShot: React.FC<EvidenceShotProps> = ({
  src,
  pageW = 1440,
  pageH,
  focusBox = null,
  highlights,
  duration = 240,
  highlightStartFrame = 16,
  highlightDurationFrames = 24,
  vignetteStrength = 0.78,
  dofStrength = 2.6,
  source,
  date,
  tag = '原件取证',
  channelName = '事件',
}) => {
  const frame = useCurrentFrame();
  const resolvedSrc = resolveAssetSrc(src);
  const safeDur = Math.max(1, duration);

  const { scaledPageH, strokeList, keys } = useMemo(() => {
    // PageCam 内部画布基准宽度为 1920px，将采集坐标等比映射到 1920px 空间
    const scaleTo1920 = 1920 / Math.max(320, pageW);
    const nextScaledPageH = Math.max(1080, Math.round(pageH * scaleTo1920));

    const mapBox = (b: EvidenceFocusBox) => ({
      x: b.x * scaleTo1920,
      y: b.y * scaleTo1920,
      w: Math.max(180, b.w * scaleTo1920),
      h: Math.max(36, b.h * scaleTo1920),
      cx: b.cx * scaleTo1920,
      cy: b.cy * scaleTo1920,
      bgLuminance: typeof b.bgLuminance === 'number' && Number.isFinite(b.bgLuminance) ? b.bgLuminance : undefined,
    });

    // 组装并执行尾部安全夹紧（<= safeDur - strokeDur - 16）
    const mappedHighlights =
      highlights && highlights.length > 0
        ? highlights.map((h) => {
            const rawDur = Math.max(6, h.duration ?? highlightDurationFrames);
            const clamped = clampHighlightTiming({
              at: h.at,
              strokeDur: rawDur,
              shotDuration: safeDur,
              minTailReadFrames: 16,
            });
            const rect = mapBox(h.box);
            const bgLum =
              typeof h.bgLuminance === 'number' && Number.isFinite(h.bgLuminance)
                ? h.bgLuminance
                : (rect.bgLuminance ?? focusBox?.bgLuminance ?? 1.0);
            return {
              rect,
              at: clamped.at,
              dur: clamped.dur,
              bgLuminance: bgLum,
            };
          })
        : [];

    const focusAnalysis = analyzeEvidenceFocusSpan(
      focusBox,
      highlights ? highlights.map((h) => h.box) : [],
      pageW,
      MAX_SINGLE_VIEW_SPAN_Y,
    );
    const primaryRaw =
      (focusAnalysis.includeFocusInFraming ? focusBox : null) ??
      highlights?.[0]?.box ??
      focusBox ??
      null;
    const fallbackBox = primaryRaw
      ? mapBox(primaryRaw)
      : {
          x: 260,
          y: Math.round(nextScaledPageH * 0.34),
          w: 1400,
          h: 96,
          cx: 960,
          cy: Math.round(nextScaledPageH * 0.34) + 48,
          bgLuminance: 1.0,
        };

    const singleClamped = clampHighlightTiming({
      at: highlightStartFrame,
      strokeDur: Math.max(6, highlightDurationFrames),
      shotDuration: safeDur,
      minTailReadFrames: 16,
    });

    const nextStrokeList =
      mappedHighlights.length > 0
        ? mappedHighlights
        : primaryRaw
          ? [
              {
                rect: fallbackBox,
                at: singleClamped.at,
                dur: singleClamped.dur,
                bgLuminance: fallbackBox.bgLuminance ?? 1.0,
              },
            ]
          : [];

    const unionCandidates = [
      ...(focusBox && focusAnalysis.includeFocusInFraming ? [mapBox(focusBox)] : []),
      ...mappedHighlights.map((m) => m.rect),
    ];

    const unionSpanY =
      unionCandidates.length > 1
        ? Math.max(...unionCandidates.map((r) => r.y + r.h)) - Math.min(...unionCandidates.map((r) => r.y))
        : 0;

    const clampCamCenter = (cxRaw: number, cyRaw: number, zoomVal: number) => {
      const minCx = Math.min(960, Math.ceil(960 / zoomVal));
      const minCy = Math.min(nextScaledPageH / 2, Math.ceil(540 / zoomVal));
      return {
        cx: Math.max(minCx, Math.min(1920 - minCx, cxRaw)),
        cy: Math.max(minCy, Math.min(nextScaledPageH - minCy, cyRaw)),
      };
    };

    let nextKeys: CamKey[];

    // 模式 A：多条高亮纵向跨度 > 460px，启用按激活帧平滑纵摇跟拍相机（既保证字大锐利，又绝不视口外空扫）
    if (mappedHighlights.length > 1 && unionSpanY > MAX_SINGLE_VIEW_SPAN_Y) {
      const ordered = [...mappedHighlights].sort((a, b) => a.at - b.at);
      const maxItemW = Math.max(680, ...ordered.map((m) => m.rect.w));
      const maxItemH = Math.max(160, ...ordered.map((m) => m.rect.h));
      const panZoom = Math.min(1.88, Math.max(1.28, Math.min((1920 * 0.85) / maxItemW, (1080 * 0.56) / maxItemH)));
      const entryZoom = Math.min(1.22, Math.max(1.06, panZoom * 0.94));

      const firstCenter = clampCamCenter(ordered[0].rect.cx, ordered[0].rect.cy, panZoom);
      const entryCenter = clampCamCenter(
        960 + (firstCenter.cx - 960) * 0.6,
        ordered[0].rect.cy - 36,
        entryZoom,
      );

      const builtKeys: CamKey[] = [
        {
          frame: 0,
          cx: entryCenter.cx,
          cy: entryCenter.cy,
          zoom: entryZoom,
          rotX: 7.4,
          rotY: -4.2,
          rotZ: -0.9,
          persp: 1500,
        },
      ];

      let lastFrame = 0;
      const firstArrive = Math.max(1, Math.min(safeDur - 1, Math.max(ordered[0].at, 16)));
      builtKeys.push({
        frame: firstArrive,
        cx: firstCenter.cx,
        cy: firstCenter.cy,
        zoom: panZoom,
        rotX: 3.2,
        rotY: -1.3,
        rotZ: -0.25,
        persp: 1500,
      });
      lastFrame = firstArrive;

      for (let i = 1; i < ordered.length; i++) {
        const target = ordered[i];
        const c = clampCamCenter(target.rect.cx, target.rect.cy, panZoom);
        const prevC = clampCamCenter(ordered[i - 1].rect.cx, ordered[i - 1].rect.cy, panZoom);
        const panLead = 14;
        const holdUntil = Math.max(lastFrame + 1, target.at - panLead);
        if (holdUntil < safeDur - 2 && holdUntil > lastFrame) {
          builtKeys.push({
            frame: holdUntil,
            cx: prevC.cx,
            cy: prevC.cy,
            zoom: panZoom,
            rotX: 3.0,
            rotY: -1.1,
            rotZ: -0.2,
            persp: 1500,
          });
          lastFrame = holdUntil;
        }
        const arriveFrame = Math.min(safeDur - 1, Math.max(lastFrame + 1, target.at + 2));
        if (arriveFrame > lastFrame) {
          builtKeys.push({
            frame: arriveFrame,
            cx: c.cx,
            cy: c.cy,
            zoom: panZoom,
            rotX: 2.8,
            rotY: -1.0,
            rotZ: -0.18,
            persp: 1500,
          });
          lastFrame = arriveFrame;
        }
      }

      const lastTarget = ordered[ordered.length - 1];
      const endZoom = Math.min(1.92, panZoom + 0.03);
      const finalC = clampCamCenter(lastTarget.rect.cx, lastTarget.rect.cy - 8, endZoom);
      if (safeDur > lastFrame) {
        builtKeys.push({
          frame: safeDur,
          cx: finalC.cx,
          cy: finalC.cy,
          zoom: endZoom,
          rotX: 2.4,
          rotY: -0.8,
          rotZ: -0.12,
          persp: 1500,
        });
      }
      nextKeys = builtKeys;
    } else {
      // 模式 B：单锚点或同屏可容多锚点（纵向跨度 <= 460px），静态并集居中全包，稳重微推
      const box =
        unionCandidates.length > 1
          ? (() => {
              const minX = Math.min(...unionCandidates.map((r) => r.x));
              const minY = Math.min(...unionCandidates.map((r) => r.y));
              const maxX = Math.max(...unionCandidates.map((r) => r.x + r.w));
              const maxY = Math.max(...unionCandidates.map((r) => r.y + r.h));
              const w = Math.max(180, maxX - minX);
              const h = Math.max(36, maxY - minY);
              return { x: minX, y: minY, w, h, cx: minX + w / 2, cy: minY + h / 2 };
            })()
          : fallbackBox;

      const zoomByW = (1920 * 0.85) / Math.max(680, box.w);
      const zoomByH = (1080 * 0.62) / Math.max(220, box.h);
      const idealEndZoom = Math.min(1.92, Math.max(1.14, Math.min(zoomByW, zoomByH)));
      const startZoom = Math.min(1.18, Math.max(1.04, idealEndZoom * 0.96));
      const endZoomFinal = idealEndZoom + 0.04;

      const endC = clampCamCenter(box.cx, box.cy, endZoomFinal);
      const startC = clampCamCenter(960 + (endC.cx - 960) * 0.6, box.cy - 40, startZoom);
      const settleC = clampCamCenter(endC.cx, endC.cy - 10, endZoomFinal);

      const pushEndFrame =
        safeDur <= 2 ? 1 : Math.min(Math.max(1, Math.round(safeDur * 0.36)), safeDur - 1);
      nextKeys =
        safeDur <= 2
          ? [
              { frame: 0, cx: startC.cx, cy: startC.cy, zoom: startZoom, rotX: 8.0, rotY: -4.8, rotZ: -1.0, persp: 1500 },
              { frame: Math.max(1, safeDur), cx: endC.cx, cy: endC.cy, zoom: idealEndZoom, rotX: 3.4, rotY: -1.4, rotZ: -0.3, persp: 1500 },
            ]
          : [
              {
                frame: 0,
                cx: startC.cx,
                cy: startC.cy,
                zoom: startZoom,
                rotX: 8.0,
                rotY: -4.8,
                rotZ: -1.0,
                persp: 1500,
              },
              {
                frame: pushEndFrame,
                cx: endC.cx,
                cy: endC.cy,
                zoom: idealEndZoom,
                rotX: 3.4,
                rotY: -1.4,
                rotZ: -0.3,
                persp: 1500,
              },
              {
                frame: Math.max(pushEndFrame + 1, safeDur),
                cx: endC.cx,
                cy: settleC.cy,
                zoom: endZoomFinal,
                rotX: 2.6,
                rotY: -0.9,
                rotZ: -0.15,
                persp: 1500,
              },
            ];
    }

    return { scaledPageH: nextScaledPageH, strokeList: nextStrokeList, keys: nextKeys };
  }, [pageW, pageH, focusBox, highlights, safeDur, highlightStartFrame, highlightDurationFrames]);

  if (!resolvedSrc) return null;

  // 入场/出场平滑淡入淡出（严格保证输入区间单调递增）
  const fadeFrames = Math.min(10, Math.max(1, Math.floor(safeDur / 3)));
  const fadeIn = interpolate(frame, [0, fadeFrames], [0, 1], CLAMP_OUT_QUAD);
  const fadeOutStart = Math.max(fadeFrames, safeDur - fadeFrames);
  const fadeOut =
    fadeOutStart < safeDur
      ? 1 - interpolate(frame, [fadeOutStart, safeDur], [0, 1], CLAMP_IN_QUAD)
      : 1;
  const masterOpacity = Math.min(fadeIn, fadeOut);
  const vStrength = Math.max(0, Math.min(1, vignetteStrength));
  const padX = 12;
  const padY = 6;
  const dofScreenFocusY = 216;

  return (
    <AbsoluteFill style={{ background: '#0b0d11', opacity: masterOpacity, zIndex: 40 }}>
      <PageCam
        src={resolvedSrc}
        pageH={scaledPageH}
        keys={keys}
        dof={dofStrength > 0 ? { focusY: dofScreenFocusY, strength: dofStrength } : undefined}
        saturate={0.95}
      >
        {/* 与 3D 网页严格共面的明暗双模荧光笔触：浅底 multiply 荧光黄，深底高透亮黄描边底框 */}
        {strokeList.map((st, idx) => {
          const sweep = interpolate(frame, [st.at, st.at + st.dur], [0, 1], CLAMP_OUT_CUBIC);
          if (sweep <= 0.005) return null;
          const isDarkBg = st.bgLuminance < DARK_BG_LUMINANCE_THRESHOLD;
          return (
            <div
              key={idx}
              data-bg-mode={isDarkBg ? 'dark' : 'light'}
              style={{
                position: 'absolute',
                left: st.rect.x - padX,
                top: st.rect.y - padY,
                width: st.rect.w + padX * 2,
                height: st.rect.h + padY * 2,
                borderRadius: 4,
                background: isDarkBg
                  ? 'linear-gradient(92deg, rgba(250, 204, 21, 0.26) 0%, rgba(253, 224, 71, 0.18) 88%, rgba(254, 240, 138, 0.30) 100%)'
                  : 'linear-gradient(92deg, rgba(255, 232, 42, 0.58) 0%, rgba(255, 220, 18, 0.52) 86%, rgba(255, 242, 95, 0.68) 100%)',
                border: isDarkBg ? '1.5px solid rgba(253, 224, 71, 0.86)' : undefined,
                boxShadow: isDarkBg ? '0 0 16px rgba(250, 204, 21, 0.24)' : undefined,
                mixBlendMode: isDarkBg ? 'normal' : 'multiply',
                transform: 'skewX(-4deg)',
                clipPath: `inset(0 ${((1 - sweep) * 100).toFixed(2)}% 0 0)`,
                pointerEvents: 'none',
              }}
            />
          );
        })}
      </PageCam>

      {vStrength > 0 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background: `radial-gradient(ellipse 64% 52% at 50% 50%, rgba(0,0,0,0) 0%, rgba(0,0,0,0) 36%, rgba(0,0,0,${(vStrength * 0.58).toFixed(3)}) 76%, rgba(0,0,0,${(vStrength * 0.94).toFixed(3)}) 100%)`,
          }}
        />
      )}

      {channelName && <ChannelBadge name={channelName} />}
      {source && <SourceCredit source={source} date={date} tag={tag} placement="bottom-left" duration={safeDur} />}
    </AbsoluteFill>
  );
};
