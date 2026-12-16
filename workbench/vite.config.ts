import { fileURLToPath } from "node:url";
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { filmManifestPath } from "./scripts/film-delivery.mjs";
import { filmLibraryPlugin, type ProjectRuntime } from "./film-library-plugin.ts";
import { exportLibraryPlugin } from "./export-library-plugin.ts";
import { coverStudioPlugin } from "./cover-studio-plugin.ts";
import { conflictLensPlugin } from "./conflict-lens-plugin.ts";
import { previewProxyPlugin } from "./preview-proxy-plugin.ts";

// @proj = 外部成片工程源码（本机经 workbench/proj 符号链接接入，不进库；scripts/open.mjs 负责链接）。
// 未链接时自动落到 proj-stub 降级实现：工程可构建可运行，素材 tab 显示接入提示。
// @demos = 仓库 demos/（相对符号链接 demosrc，进库）——158 张镜头卡的 demo 源码直接当动效库。
// preserveSymlinks 让两者按虚拟路径解析，其 'react'/'remotion' 裸导入
// 落到本工程 node_modules（避免双实例）；src/proj.d.ts 让 tsc 不检查外部源码。
const root = fileURLToPath(new URL(".", import.meta.url));
// 工程链接了但没写 src/workbench.ts 清单时也回退到 stub（工作台只 import @proj/workbench 这一个模块）
const proj = filmManifestPath(path.join(root, "proj")) ? "proj" : "proj-stub";

const runtimes = (globalThis as typeof globalThis & {
  shotcraftProjectRuntimes?: Map<string, ProjectRuntime>;
}).shotcraftProjectRuntimes ??= new Map();
const runtime: ProjectRuntime = runtimes.get(root) ?? { switching: false, rendering: () => false };
runtimes.set(root, runtime);
export default defineConfig({
  plugins: [react(), previewProxyPlugin(root), exportLibraryPlugin(root, runtime), filmLibraryPlugin(root, runtime), coverStudioPlugin(root), conflictLensPlugin(root)],
  // 5198：与 video-talkcraft 的工作台（5199）错开，两边可同时开
  server: {
    host: process.env.WORKBENCH_HOST || "127.0.0.1",
    port: 5198,
    strictPort: true,
    watch: { ignored: ["**/.film-library/**", "**/._*", "**/.DS_Store"] },
    fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/tools/doubao-tts/**", "**/.agy-bridge.json", "**/.*"] },
  },
  resolve: {
    preserveSymlinks: true,
    alias: {
      "@proj": path.join(root, proj),
      "@demos": path.join(root, "demosrc"),
      "@lib": path.join(root, "libsrc"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const norm = id.replaceAll("\\", "/");
          if (!norm.includes("node_modules")) return undefined;
          if (norm.includes("/three/") || norm.includes("/@react-three/")) return "vendor-three";
          if (norm.includes("/remotion/") || norm.includes("/@remotion/")) return "vendor-remotion";
          if (norm.includes("/react/") || norm.includes("/react-dom/") || norm.includes("/scheduler/")) return "vendor-react";
          if (norm.includes("/zod/") || norm.includes("/zustand/")) return "vendor-state";
          return undefined;
        },
      },
    },
  },
  // 外部工程 / demo 源码经符号链接进来，提前预构建全部重依赖，避免懒加载 3D / Player 时触发二次全页重载或请求瀑布
  optimizeDeps: {
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "react/jsx-runtime",
      "remotion",
      "@remotion/player",
      "@remotion/motion-blur",
      "@remotion/three",
      "@remotion/zod-types",
      "zustand",
      "zod",
      "three",
      "@react-three/fiber",
    ],
  },
});
