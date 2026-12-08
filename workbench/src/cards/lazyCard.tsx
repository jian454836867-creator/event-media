import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cancelRender, continueRender, delayRender } from "remotion";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

/**
 * 按需懒加载动效卡片组件（Vite / Webpack / Remotion CLI / SSR 全兼容）：
 * - 首屏加载时 0 网络请求、0 模块解析开销，仅在卡片真正挂载（上轨、点击预览、悬停预览或渲染导出）时动态 import；
 * - 返回标准函数组件（typeof === "function"），保持注册表与旧工程回归测试契约不变；
 * - 在 Remotion 渲染与 Player 中通过同步 useLayoutEffect 持有 delayRender 句柄，
 *   待子组件首次提交（含子级 <Img> / <ThreeCanvas> 自身的 delayRender 注册）完成后再 continueRender，确保首帧绝不空白；
 * - 若缩略图在加载完成前卸载，自动释放 delayRender 句柄，避免悬挂超时。
 */
export function lazyDemoComponent<TModule extends Record<string, unknown>>(
  loader: () => Promise<TModule>,
  exportName: string,
): React.ComponentType<Record<string, unknown>> {
  let cached: React.ComponentType<Record<string, unknown>> | null = null;
  let inflight: Promise<React.ComponentType<Record<string, unknown>>> | null = null;

  const ensureLoaded = () => {
    if (cached) return Promise.resolve(cached);
    if (!inflight) {
      inflight = loader()
        .then((mod) => {
          const fn = mod[exportName] as React.ComponentType<Record<string, unknown>> | undefined;
          if (typeof fn !== "function") {
            throw new Error(`Lazy demo export "${exportName}" is not a React component`);
          }
          cached = fn;
          return fn;
        })
        .catch((err) => {
          inflight = null;
          throw err;
        });
    }
    return inflight;
  };

  const LazyDemoWrapper: React.FC<Record<string, unknown>> = (props) => {
    const [Comp, setComp] = useState<React.ComponentType<Record<string, unknown>> | null>(() => cached);
    const handleRef = useRef<number | null>(null);

    const releaseHandle = () => {
      if (handleRef.current !== null) {
        const h = handleRef.current;
        handleRef.current = null;
        continueRender(h);
      }
    };

    useIsomorphicLayoutEffect(() => {
      if (Comp) {
        // 子组件 useLayoutEffect 已先于父组件执行完毕，安全释放懒加载句柄
        releaseHandle();
        return;
      }
      if (cached) {
        setComp(() => cached);
        return;
      }
      let active = true;
      if (handleRef.current === null) {
        handleRef.current = delayRender(`lazy-demo:${exportName}`);
      }
      ensureLoaded()
        .then((Loaded) => {
          if (active) setComp(() => Loaded);
          else releaseHandle();
        })
        .catch((err) => {
          if (handleRef.current !== null) {
            handleRef.current = null;
            cancelRender(err instanceof Error ? err : new Error(String(err)));
          }
        });
      return () => {
        active = false;
      };
    }, [Comp]);

    useIsomorphicLayoutEffect(() => {
      return () => {
        releaseHandle();
      };
    }, []);

    return Comp ? <Comp {...props} /> : null;
  };

  LazyDemoWrapper.displayName = `LazyDemo(${exportName})`;
  return LazyDemoWrapper;
}
