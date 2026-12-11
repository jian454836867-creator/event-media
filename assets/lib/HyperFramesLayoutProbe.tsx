import React, { useEffect } from 'react';
import {
  continueRender,
  delayRender,
  getInputProps,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

export const HF_AUDIT_LOG_PREFIX = '__HF_LAYOUT_AUDIT__:';

export type HfLayoutViolationCode =
  | 'HF_OVERFLOW_CLIPPED'
  | 'HF_SAFEZONE_COLLISION'
  | 'HF_FONT_TOO_SMALL'
  | 'HF_TEXT_OVERSCALE'
  | 'HF_SVG_CLIPPED'
  | 'HF_BLANK_OR_3D_COLLAPSE'
  | 'HF_PROPS_CONTRACT';

export interface HfLayoutViolation {
  code: HfLayoutViolationCode;
  severity: 'blocker' | 'warning';
  message: string;
  shotId?: string;
  frame: number;
  snippet?: string;
  deltaPx?: number;
  actualPx?: number;
}

export interface HfLayoutAuditPayload {
  frame: number;
  shotId?: string;
  canvasWidth: number;
  canvasHeight: number;
  hasShotFrame: boolean;
  blockers: HfLayoutViolation[];
  warnings: HfLayoutViolation[];
}

interface HfAuditInputProps {
  __hfAudit?: boolean;
  __hfAuditShotId?: string;
}

type AuditWindow = Window & {
  __hfAuditLastKey?: string;
};

function parseMatrixScale(transform: string): number {
  if (!transform || transform === 'none') return 1;
  const m2d = transform.match(/^matrix\(([^)]+)\)$/);
  if (m2d) {
    const parts = m2d[1].split(',').map((s) => Number.parseFloat(s.trim()));
    if (parts.length === 6 && parts.every(Number.isFinite)) {
      const sx = Math.hypot(parts[0], parts[1]);
      const sy = Math.hypot(parts[2], parts[3]);
      return Math.max(sx, sy);
    }
  }
  const m3d = transform.match(/^matrix3d\(([^)]+)\)$/);
  if (m3d) {
    const parts = m3d[1].split(',').map((s) => Number.parseFloat(s.trim()));
    if (parts.length === 16 && parts.every(Number.isFinite)) {
      const sx = Math.hypot(parts[0], parts[1], parts[2]);
      const sy = Math.hypot(parts[4], parts[5], parts[6]);
      return Math.max(sx, sy);
    }
  }
  return 1;
}

function getEffectiveOpacity(el: Element): number {
  let op = 1;
  let cur: Element | null = el;
  while (cur && cur instanceof HTMLElement) {
    const cs = window.getComputedStyle(cur);
    if (cs.display === 'none' || cs.visibility === 'hidden') return 0;
    const val = Number.parseFloat(cs.opacity);
    if (Number.isFinite(val)) op *= val;
    if (op < 0.05) return op;
    cur = cur.parentElement;
  }
  return op;
}

function getAncestralScale(el: Element, stopAt: Element | null): number {
  let scale = 1;
  let cur: Element | null = el;
  while (cur && cur !== stopAt && cur !== document.body && cur !== document.documentElement) {
    const cs = window.getComputedStyle(cur);
    scale *= parseMatrixScale(cs.transform);
    cur = cur.parentElement;
  }
  return scale;
}

function isInsideOverlayOrHidden(el: Element | null): boolean {
  let cur: Element | null = el;
  while (cur) {
    if (cur.getAttribute('data-hf-overlay')) return true;
    if (cur.getAttribute('data-hf-preview-warning') === 'true') return true;
    if (cur.getAttribute('aria-hidden') === 'true') return true;
    cur = cur.parentElement;
  }
  return false;
}

function rectIntersectionArea(
  a: { left: number; top: number; right: number; bottom: number },
  b: { left: number; top: number; right: number; bottom: number },
): number {
  const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return x * y;
}

function findCanvasRoot(canvasWidth: number, _canvasHeight: number): {
  rootEl: Element;
  originLeft: number;
  originTop: number;
  viewportScale: number;
} {
  const candidates = [
    document.querySelector('[data-remotion-canvas="true"]'),
    document.querySelector('#__remotion-root > div'),
    document.body.firstElementChild,
    document.body,
  ];
  for (const cand of candidates) {
    if (!cand) continue;
    const r = cand.getBoundingClientRect();
    if (r.width >= 100 && r.height >= 100) {
      return {
        rootEl: cand,
        originLeft: r.left,
        originTop: r.top,
        viewportScale: r.width / Math.max(1, canvasWidth),
      };
    }
  }
  return {
    rootEl: document.body,
    originLeft: 0,
    originTop: 0,
    viewportScale: window.innerWidth / Math.max(1, canvasWidth) || 1,
  };
}

function toLogicalRect(
  rect: DOMRect,
  originLeft: number,
  originTop: number,
  viewportScale: number,
) {
  const s = viewportScale > 0.01 ? viewportScale : 1;
  return {
    left: (rect.left - originLeft) / s,
    top: (rect.top - originTop) / s,
    right: (rect.right - originLeft) / s,
    bottom: (rect.bottom - originTop) / s,
    width: rect.width / s,
    height: rect.height / s,
  };
}

export function runHyperFramesDomAudit(
  frame: number,
  canvasWidth: number,
  canvasHeight: number,
  explicitShotId?: string,
): HfLayoutAuditPayload {
  const blockers: HfLayoutViolation[] = [];
  const warnings: HfLayoutViolation[] = [];

  const { rootEl, originLeft, originTop, viewportScale } = findCanvasRoot(
    canvasWidth,
    canvasHeight,
  );
  const frameRoots = Array.from(document.querySelectorAll('[data-hf-frame="root"]'));
  const resolvedShotId =
    explicitShotId ||
    frameRoots.find((el) => el.getAttribute('data-hf-shot'))?.getAttribute('data-hf-shot') ||
    undefined;

  const dedup = new Set<string>();
  const pushViolation = (v: HfLayoutViolation) => {
    const key = `${v.code}|${v.severity}|${v.snippet || ''}|${Math.round(v.deltaPx || v.actualPx || 0)}`;
    if (dedup.has(key)) return;
    dedup.add(key);
    if (v.severity === 'blocker') blockers.push(v);
    else warnings.push(v);
  };

  // 收集三大常驻 Overlay 逻辑包围盒
  const overlayBoxes: Array<{
    name: string;
    rect: ReturnType<typeof toLogicalRect>;
  }> = [];
  for (const el of Array.from(document.querySelectorAll('[data-hf-overlay]'))) {
    if (getEffectiveOpacity(el) < 0.05) continue;
    const raw = el.getBoundingClientRect();
    if (raw.width < 2 || raw.height < 2) continue;
    overlayBoxes.push({
      name: el.getAttribute('data-hf-overlay') || 'overlay',
      rect: toLogicalRect(raw, originLeft, originTop, viewportScale),
    });
  }

  // 1) 容器截断溢出断言 (HF_OVERFLOW_CLIPPED)
  const overflowContainers = new Set<Element>();
  for (const fr of frameRoots) {
    overflowContainers.add(fr);
    for (const child of Array.from(fr.querySelectorAll('*'))) {
      if (isInsideOverlayOrHidden(child)) continue;
      if (getEffectiveOpacity(child) < 0.05) continue;
      const cs = window.getComputedStyle(child);
      const clips =
        ['hidden', 'clip', 'auto', 'scroll'].includes(cs.overflowY) ||
        ['hidden', 'clip', 'auto', 'scroll'].includes(cs.overflowX);
      if (clips || child.hasAttribute('data-hf-slot')) {
        overflowContainers.add(child);
      }
    }
  }

  for (const container of overflowContainers) {
    if (!(container instanceof HTMLElement)) continue;
    if (getEffectiveOpacity(container) < 0.05) continue;
    const cs = window.getComputedStyle(container);
    const clipsY = ['hidden', 'clip', 'auto', 'scroll'].includes(cs.overflowY);
    const clipsX = ['hidden', 'clip', 'auto', 'scroll'].includes(cs.overflowX);
    if (!clipsY && !clipsX) continue;

    const overflowY = clipsY ? container.scrollHeight - container.clientHeight : 0;
    const overflowX = clipsX ? container.scrollWidth - container.clientWidth : 0;
    if (overflowY > 2 || overflowX > 2) {
      const cRect = container.getBoundingClientRect();
      let clippedSnippet = '';
      const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
      let tn = walker.nextNode();
      while (tn) {
        const txt = (tn.textContent || '').trim();
        if (txt) {
          const range = document.createRange();
          range.selectNodeContents(tn);
          const r = range.getBoundingClientRect();
          if (r.bottom > cRect.bottom + 2 || r.right > cRect.right + 2) {
            clippedSnippet = txt.slice(0, 24);
            break;
          }
        }
        tn = walker.nextNode();
      }
      if (!clippedSnippet) {
        clippedSnippet = (container.textContent || '').trim().slice(0, 24);
      }
      const deltaPx = Math.round(Math.max(overflowY, overflowX));
      pushViolation({
        code: 'HF_OVERFLOW_CLIPPED',
        severity: 'blocker',
        shotId: resolvedShotId,
        frame,
        snippet: clippedSnippet,
        deltaPx,
        message: `容器发生静默截断溢出（+${deltaPx}px，内容摘要："${clippedSnippet || '无文本'}"）`,
      });
    }
  }

  // 2) 底栏与四大禁区碰撞断言 (HF_SAFEZONE_COLLISION) + 3) 有效字高/缩放上限断言 (HF_FONT_TOO_SMALL / HF_TEXT_OVERSCALE)
  const safeBottomY = canvasHeight - 176; // 904px @ 1080p
  const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
  let textNode = walker.nextNode();
  while (textNode) {
    const rawText = (textNode.textContent || '').trim();
    const parentEl = textNode.parentElement;
    if (rawText && parentEl && !isInsideOverlayOrHidden(parentEl)) {
      if (getEffectiveOpacity(parentEl) >= 0.05) {
        const range = document.createRange();
        range.selectNodeContents(textNode);
        const rects = Array.from(range.getClientRects()).filter(
          (r) => r.width > 0.5 && r.height > 0.5,
        );
        if (rects.length > 0) {
          const union = rects.reduce(
            (acc, r) => ({
              left: Math.min(acc.left, r.left),
              top: Math.min(acc.top, r.top),
              right: Math.max(acc.right, r.right),
              bottom: Math.max(acc.bottom, r.bottom),
            }),
            {
              left: Infinity,
              top: Infinity,
              right: -Infinity,
              bottom: -Infinity,
            },
          );
          const logical = toLogicalRect(
            new DOMRect(
              union.left,
              union.top,
              union.right - union.left,
              union.bottom - union.top,
            ),
            originLeft,
            originTop,
            viewportScale,
          );
          const snippet = rawText.slice(0, 24);

          // 2a) 安全区越界
          if (logical.bottom > safeBottomY + 2) {
            const deltaPx = Math.round(logical.bottom - safeBottomY);
            pushViolation({
              code: 'HF_SAFEZONE_COLLISION',
              severity: 'blocker',
              shotId: resolvedShotId,
              frame,
              snippet,
              deltaPx,
              message: `正文侵入底栏安全禁区（bottom=${Math.round(logical.bottom)}px > ${safeBottomY}px，超出 +${deltaPx}px，文本："${snippet}"）`,
            });
          } else if (
            logical.top < 40 ||
            logical.left < 52 ||
            logical.right > canvasWidth - 52
          ) {
            pushViolation({
              code: 'HF_SAFEZONE_COLLISION',
              severity: 'blocker',
              shotId: resolvedShotId,
              frame,
              snippet,
              message: `正文超出画幅安全边距（rect=[${Math.round(logical.left)},${Math.round(logical.top)},${Math.round(logical.right)},${Math.round(logical.bottom)}]，文本："${snippet}"）`,
            });
          }

          // 2b) 与 Overlay AABB 碰撞
          for (const ov of overlayBoxes) {
            if (rectIntersectionArea(logical, ov.rect) > 4) {
              pushViolation({
                code: 'HF_SAFEZONE_COLLISION',
                severity: 'blocker',
                shotId: resolvedShotId,
                frame,
                snippet,
                message: `正文与常驻组件 [${ov.name}] 发生重叠碰撞（文本："${snippet}"）`,
              });
            }
          }

          // 3) 有效字高与文本容器缩放上限
          const cs = window.getComputedStyle(parentEl);
          const computedFontPx = Number.parseFloat(cs.fontSize);
          if (Number.isFinite(computedFontPx) && computedFontPx > 0) {
            const ancestralScale = getAncestralScale(parentEl, rootEl);
            const effectiveFontPx = computedFontPx * ancestralScale;
            const role = parentEl.closest('[data-hf-role]')?.getAttribute('data-hf-role');
            const minFont = role === 'axis-tick' ? 20 : 26;

            if (ancestralScale > 1.151) {
              pushViolation({
                code: 'HF_TEXT_OVERSCALE',
                severity: 'blocker',
                shotId: resolvedShotId,
                frame,
                snippet,
                actualPx: Number(ancestralScale.toFixed(2)),
                message: `文本容器缩放系数超限（scale=${ancestralScale.toFixed(2)} > 1.15，文本："${snippet}"）`,
              });
            }
            if (effectiveFontPx < minFont - 0.5) {
              pushViolation({
                code: 'HF_FONT_TOO_SMALL',
                severity: 'blocker',
                shotId: resolvedShotId,
                frame,
                snippet,
                actualPx: Number(effectiveFontPx.toFixed(1)),
                message: `有效渲染字高跌破红线（${effectiveFontPx.toFixed(1)}px < ${minFont}px，文本："${snippet}"）`,
              });
            } else if (role !== 'axis-tick' && effectiveFontPx < 31.5) {
              pushViolation({
                code: 'HF_FONT_TOO_SMALL',
                severity: 'warning',
                shotId: resolvedShotId,
                frame,
                snippet,
                actualPx: Number(effectiveFontPx.toFixed(1)),
                message: `有效字高偏小（${effectiveFontPx.toFixed(1)}px < 32px 手机舒适区，文本："${snippet}"）`,
              });
            }
          }
        }
      }
    }
    textNode = walker.nextNode();
  }

  // 4) SVG 视口贴边裁切断言 (HF_SVG_CLIPPED)
  for (const svg of Array.from(rootEl.querySelectorAll('svg'))) {
    if (isInsideOverlayOrHidden(svg)) continue;
    if (getEffectiveOpacity(svg) < 0.05) continue;
    const svgRaw = svg.getBoundingClientRect();
    if (svgRaw.width < 10 || svgRaw.height < 10) continue;
    const svgLogical = toLogicalRect(svgRaw, originLeft, originTop, viewportScale);
    const svgCs = window.getComputedStyle(svg);
    const svgClips = svgCs.overflow === 'hidden' || svgCs.overflowX === 'hidden' || svgCs.overflowY === 'hidden';

    for (const labelEl of Array.from(svg.querySelectorAll('text, foreignObject'))) {
      if (isInsideOverlayOrHidden(labelEl)) continue;
      if (getEffectiveOpacity(labelEl) < 0.05) continue;
      const lr = labelEl.getBoundingClientRect();
      if (lr.width < 1 || lr.height < 1) continue;
      const lLogical = toLogicalRect(lr, originLeft, originTop, viewportScale);
      const snippet = (labelEl.textContent || '').trim().slice(0, 24);

      if (lLogical.right > canvasWidth - 68) {
        const deltaPx = Math.round(lLogical.right - (canvasWidth - 68));
        pushViolation({
          code: 'HF_SVG_CLIPPED',
          severity: 'blocker',
          shotId: resolvedShotId,
          frame,
          snippet,
          deltaPx,
          message: `SVG 标签逼近画幅右缘（right=${Math.round(lLogical.right)}px > ${canvasWidth - 68}px，文本："${snippet}"）`,
        });
      } else if (
        svgClips &&
        (lLogical.right > svgLogical.right - 2 ||
          lLogical.left < svgLogical.left + 2 ||
          lLogical.bottom > svgLogical.bottom - 2 ||
          lLogical.top < svgLogical.top + 2)
      ) {
        pushViolation({
          code: 'HF_SVG_CLIPPED',
          severity: 'blocker',
          shotId: resolvedShotId,
          frame,
          snippet,
          message: `SVG 设 overflow:hidden 导致内部文字贴边或被裁（文本："${snippet}"，请设 overflow:visible 并预留标签缓冲）`,
        });
      }
    }
  }

  // 5) 空屏与 3D 翻转死点断言 (HF_BLANK_OR_3D_COLLAPSE)
  for (const fr of frameRoots) {
    if (getEffectiveOpacity(fr) < 0.05) continue;
    let visibleTextLen = 0;
    let visibleSvgCount = 0;

    const frWalker = document.createTreeWalker(fr, NodeFilter.SHOW_TEXT);
    let fn = frWalker.nextNode();
    while (fn) {
      const t = (fn.textContent || '').trim();
      const pe = fn.parentElement;
      if (t && pe && !isInsideOverlayOrHidden(pe) && getEffectiveOpacity(pe) >= 0.05) {
        const pr = pe.getBoundingClientRect();
        if (pr.width >= 8 && pr.height >= 8) {
          visibleTextLen += t.length;
        }
      }
      fn = frWalker.nextNode();
    }
    for (const svg of Array.from(fr.querySelectorAll('svg'))) {
      if (isInsideOverlayOrHidden(svg) || getEffectiveOpacity(svg) < 0.05) continue;
      const sr = svg.getBoundingClientRect();
      if (sr.width >= 16 && sr.height >= 16) visibleSvgCount += 1;
    }

    if (visibleTextLen === 0 && visibleSvgCount === 0) {
      pushViolation({
        code: 'HF_BLANK_OR_3D_COLLAPSE',
        severity: 'blocker',
        shotId: resolvedShotId,
        frame,
        message: 'ShotFrame 主内容区在采样帧完全空屏（无可见文字或 SVG 图形）',
      });
    }

    // 检查含文字卡片是否被 3D 翻转压成薄片（< 8px）
    for (const el of Array.from(fr.querySelectorAll('*'))) {
      if (!(el instanceof HTMLElement)) continue;
      if (isInsideOverlayOrHidden(el) || getEffectiveOpacity(el) < 0.05) continue;
      const txt = (el.textContent || '').trim();
      if (txt.length < 2) continue;
      const cs = window.getComputedStyle(el);
      if (cs.transform === 'none' && cs.transformStyle !== 'preserve-3d') continue;
      const r = el.getBoundingClientRect();
      const l = toLogicalRect(r, originLeft, originTop, viewportScale);
      if (l.width < 8 || l.height < 8) {
        pushViolation({
          code: 'HF_BLANK_OR_3D_COLLAPSE',
          severity: 'blocker',
          shotId: resolvedShotId,
          frame,
          snippet: txt.slice(0, 24),
          actualPx: Number(Math.min(l.width, l.height).toFixed(1)),
          message: `检测到 3D 翻转死点或合成坍塌（卡片渲染尺寸 ${l.width.toFixed(1)}×${l.height.toFixed(1)}px < 8px，文本："${txt.slice(0, 24)}"）`,
        });
      }
    }
  }

  // 6) 组件 Props 契约门禁 (HF_PROPS_CONTRACT)
  for (const el of Array.from(document.querySelectorAll('[data-hf-contract-violations]'))) {
    const raw = el.getAttribute('data-hf-contract-violations');
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as Array<{ shotId?: string; detail?: string; component?: string }>;
      if (!Array.isArray(parsed)) continue;
      for (const item of parsed) {
        const msg = item.detail || `${item.component || 'Archetype'} Props 契约校验失败`;
        pushViolation({
          code: 'HF_PROPS_CONTRACT',
          severity: 'blocker',
          shotId: item.shotId || resolvedShotId,
          frame,
          snippet: msg.slice(0, 32),
          message: `Props 契约违例：${msg}`,
        });
      }
    } catch {
      /* ignore malformed JSON */
    }
  }

  return {
    frame,
    shotId: resolvedShotId,
    canvasWidth,
    canvasHeight,
    hasShotFrame: frameRoots.length > 0,
    blockers,
    warnings,
  };
}

/**
 * 轻量渲染期 DOM 几何探针 Hook：
 * - 仅在 inputProps.__hfAudit === true 时激活，正常导出成片与工作台播放零开销
 * - 同一渲染帧内自动按 frame 去重，保证只执行一次全画布扫描并经 onBrowserLog 回传
 */
export function useHyperFramesAuditProbe(shotId?: string): void {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  let inputProps: HfAuditInputProps = {};
  try {
    inputProps = (getInputProps() as HfAuditInputProps) || {};
  } catch {
    inputProps = {};
  }
  const enabled = inputProps.__hfAudit === true;
  const targetShotId = shotId || inputProps.__hfAuditShotId;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const win = window as AuditWindow;
    const key = `${frame}:${targetShotId || ''}`;
    if (win.__hfAuditLastKey === key) return;
    win.__hfAuditLastKey = key;

    const handle = delayRender(`hf-layout-audit-f${frame}`);
    let cancelled = false;

    const run = async () => {
      try {
        if (document.fonts && typeof document.fonts.ready?.then === 'function') {
          await document.fonts.ready;
        }
      } catch {
        /* ignore */
      }
      requestAnimationFrame(() => {
        if (cancelled) return;
        try {
          const payload = runHyperFramesDomAudit(frame, width, height, targetShotId);
          // 通过 Remotion renderStill({ onBrowserLog }) 单次渲染同步回传结构化几何结果
          // eslint-disable-next-line no-console
          console.info(`${HF_AUDIT_LOG_PREFIX}${JSON.stringify(payload)}`);
        } catch (err) {
          // eslint-disable-next-line no-console
          console.info(
            `${HF_AUDIT_LOG_PREFIX}${JSON.stringify({
              frame,
              shotId: targetShotId,
              canvasWidth: width,
              canvasHeight: height,
              hasShotFrame: false,
              blockers: [
                {
                  code: 'HF_BLANK_OR_3D_COLLAPSE',
                  severity: 'blocker',
                  frame,
                  shotId: targetShotId,
                  message: `DOM 探针执行异常：${err instanceof Error ? err.message : String(err)}`,
                },
              ],
              warnings: [],
            })}`,
          );
        } finally {
          continueRender(handle);
        }
      });
    };

    void run();

    return () => {
      cancelled = true;
      try {
        continueRender(handle);
      } catch {
        /* ignore */
      }
    };
  }, [enabled, frame, width, height, targetShotId]);
}

export const HyperFramesLayoutProbe: React.FC<{ shotId?: string }> = ({ shotId }) => {
  useHyperFramesAuditProbe(shotId);
  return null;
};

HyperFramesLayoutProbe.displayName = 'HyperFramesLayoutProbe';
