import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { PageCam, type CamKey } from './PageCam';
import { SourceCredit } from './SourceCredit';

export interface EvidenceFocusBox {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  matchedText?: string;
}

/** 单条荧光笔划重点动作（可配多条，每条独立绑定 cue() 帧号实现“说到哪划到哪”） */
export interface EvidenceHighlight {
  /** 要扫过的具体证据行坐标（capture.mjs 1440px CSS 坐标系） */
  box: EvidenceFocusBox;
  /** 口播念到这一句的本地触发帧（由 cue() 提供） */
  at: number;
  /** 荧光笔从左向右扫过的帧数（默认 22f） */
  duration?: number;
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
  /** 镜头总帧数（默认 180f = 6s @ 30fps） */
  duration?: number;
  /** 单条 focusBox 模式下荧光笔扫出的起始帧（可由 cue() 传入，默认第 16 帧） */
  highlightStartFrame?: number;
  /** 荧光笔从左向右扫过的耗时帧数（默认 24 帧） */
  highlightDurationFrames?: number;
  /** 四周暗角强度 0..1（默认 0.78） */
  vignetteStrength?: number;
  /** 景深虚化强度（默认 2.6，0 关闭） */
  dofStrength?: number;
  /** 左上角信源角标文案（如 "Frontiers in Nutrition"） */
  source?: string;
  /** 可选日期（如 "2022"） */
  date?: string;
  /** 可选标签（如 "一手论文" | "国家标准" | "官方通报"） */
  tag?: string;
}

const CLAMP = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/**
 * 大画幅特写 2.5D 证据镜头组件（纯荧光黄笔触版）：
 * - 超近景特写聚焦具体 1~2 行证据句（避免展示整篇密密麻麻的大论文）
 * - 微斜 3D 视角 + 景深虚化（DOF）+ 四周柔和暗角平滑推近
 * - 纯荧光黄半透明笔触（multiply 正片叠底，无红框）随口播从左向右扫过具体证据
 * - 支持多条 highlights 接力划线，真正做到「说到哪里、划到哪里」
 */
export const EvidenceShot: React.FC<EvidenceShotProps> = ({
  src,
  pageW = 1440,
  pageH,
  focusBox = null,
  highlights,
  duration = 180,
  highlightStartFrame = 16,
  highlightDurationFrames = 24,
  vignetteStrength = 0.78,
  dofStrength = 2.6,
  source,
  date,
  tag = '原件取证',
}) => {
  const frame = useCurrentFrame();
  if (!src) return null;

  // PageCam 内部画布基准宽度为 1920px，将采集坐标等比映射到 1920px 空间
  const scaleTo1920 = 1920 / Math.max(320, pageW);
  const scaledPageH = Math.max(1080, Math.round(pageH * scaleTo1920));

  const mapBox = (b: EvidenceFocusBox) => ({
    x: b.x * scaleTo1920,
    y: b.y * scaleTo1920,
    w: Math.max(180, b.w * scaleTo1920),
    h: Math.max(36, b.h * scaleTo1920),
    cx: b.cx * scaleTo1920,
    cy: b.cy * scaleTo1920,
  });

  const primaryRaw = focusBox ?? highlights?.[0]?.box ?? null;
  const box = primaryRaw
    ? mapBox(primaryRaw)
    : {
        x: 260,
        y: Math.round(scaledPageH * 0.34),
        w: 1400,
        h: 96,
        cx: 960,
        cy: Math.round(scaledPageH * 0.34) + 48,
      };

  // 特写放大：按聚焦区域真实宽度自适应缩放（确保宽幅 arXiv/报告正文左右零裁边，同时保证可读特写感）
  const idealEndZoom = Math.min(1.92, Math.max(1.12, (1920 * 0.85) / Math.max(680, box.w)));
  const startZoom = Math.min(1.18, idealEndZoom * 0.96);
  const endZoomFinal = idealEndZoom + 0.04;
  const minEndCx = Math.min(960, Math.ceil(960 / endZoomFinal));
  const minStartCx = Math.min(960, Math.ceil(960 / startZoom));
  const endCx = Math.max(minEndCx, Math.min(1920 - minEndCx, box.cx));
  const startCx = Math.max(minStartCx, Math.min(1920 - minStartCx, 960 + (endCx - 960) * 0.6));
  const startCy = Math.max(400, Math.min(scaledPageH - 400, box.cy - 40));
  const endCy = Math.max(300, Math.min(scaledPageH - 300, box.cy));

  const pushEndFrame = Math.min(Math.max(34, Math.round(duration * 0.42)), Math.max(35, duration - 14));
  const keys: CamKey[] = [
    {
      frame: 0,
      cx: startCx,
      cy: startCy,
      zoom: startZoom,
      rotX: 8.0,
      rotY: -4.8,
      rotZ: -1.0,
      persp: 1500,
    },
    {
      frame: pushEndFrame,
      cx: endCx,
      cy: endCy,
      zoom: idealEndZoom,
      rotX: 3.4,
      rotY: -1.4,
      rotZ: -0.3,
      persp: 1500,
    },
    {
      frame: Math.max(pushEndFrame + 1, duration),
      cx: endCx,
      cy: endCy - 10,
      zoom: endZoomFinal,
      rotX: 2.6,
      rotY: -0.9,
      rotZ: -0.15,
      persp: 1500,
    },
  ];

  // 组装需要扫过的荧光黄笔触列表（支持多段随口播接力划线）
  const strokeList: { rect: ReturnType<typeof mapBox>; at: number; dur: number }[] =
    highlights && highlights.length > 0
      ? highlights.map((h) => ({
          rect: mapBox(h.box),
          at: h.at,
          dur: Math.max(6, h.duration ?? highlightDurationFrames),
        }))
      : primaryRaw
        ? [{ rect: box, at: highlightStartFrame, dur: Math.max(6, highlightDurationFrames) }]
        : [];

  // 入场/出场平滑淡入淡出
  const fadeIn = interpolate(frame, [0, 10], [0, 1], { ...CLAMP, easing: Easing.out(Easing.quad) });
  const fadeOut = 1 - interpolate(frame, [Math.max(12, duration - 10), duration], [0, 1], {
    ...CLAMP,
    easing: Easing.in(Easing.quad),
  });
  const masterOpacity = Math.min(fadeIn, fadeOut);
  const vStrength = Math.max(0, Math.min(1, vignetteStrength));
  const padX = 12;
  const padY = 6;

  return (
    <AbsoluteFill style={{ background: '#0b0d11', opacity: masterOpacity, zIndex: 60 }}>
      <PageCam
        src={src}
        pageH={scaledPageH}
        keys={keys}
        dof={dofStrength > 0 ? { focusY: endCy, strength: dofStrength } : undefined}
        saturate={0.95}
      >
        {/* 与 3D 网页严格共面的纯荧光黄笔触（multiply 正片叠底，文字锐利清晰、无红框） */}
        {strokeList.map((st, idx) => {
          const sweep = interpolate(frame, [st.at, st.at + st.dur], [0, 1], {
            ...CLAMP,
            easing: Easing.out(Easing.cubic),
          });
          if (sweep <= 0.005) return null;
          return (
            <div
              key={idx}
              style={{
                position: 'absolute',
                left: st.rect.x - padX,
                top: st.rect.y - padY,
                width: st.rect.w + padX * 2,
                height: st.rect.h + padY * 2,
                borderRadius: 4,
                background:
                  'linear-gradient(92deg, rgba(255, 232, 42, 0.58) 0%, rgba(255, 220, 18, 0.52) 86%, rgba(255, 242, 95, 0.68) 100%)',
                mixBlendMode: 'multiply',
                transform: 'skewX(-4deg)',
                clipPath: `inset(0 ${((1 - sweep) * 100).toFixed(2)}% 0 0)`,
                pointerEvents: 'none',
              }}
            />
          );
        })}
      </PageCam>

      {/* 四周暗角压边（柔和聚焦中心证据行，减轻白底刺眼感） */}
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

      {/* 左上角信源角标 */}
      {source && <SourceCredit source={source} date={date} tag={tag} duration={duration} />}
    </AbsoluteFill>
  );
};
