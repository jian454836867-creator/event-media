import { fileURLToPath } from "node:url";
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { filmManifestPath } from "./scripts/film-delivery.mjs";
import { filmLibraryPlugin, type ProjectRuntime } from "./film-library-plugin.ts";
import { exportLibraryPlugin } from "./export-library-plugin.ts";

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
  plugins: [react(), exportLibraryPlugin(root, runtime), filmLibraryPlugin(root, runtime)],
  // 5198：与 video-talkcraft 的工作台（5199）错开，两边可同时开
  server: {
    host: "::",
    port: 5198,
    strictPort: true,
    watch: { ignored: ["**/.film-library/**"] },
    fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/tools/doubao-tts/**"] },
  },
  resolve: {
    preserveSymlinks: true,
    alias: { "@proj": path.join(root, proj), "@demos": path.join(root, "demosrc") },
  },
  // 外部工程 / demo 源码经符号链接进来，依赖预构建要认得它们的裸导入
  optimizeDeps: { include: ["react", "react-dom", "remotion", "@remotion/motion-blur"] },
});
