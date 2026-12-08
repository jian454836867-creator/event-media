// Remotion CLI（Studio / 渲染导出）打包配置：与 vite.config.ts 的 @proj/@demos 策略保持一致。
// 未链接成片工程时自动落到 proj-stub 降级实现；symlinks:false 让符号链接按
// 虚拟路径解析，裸导入落回本工程 node_modules（避免 react/remotion 双实例）。
import { existsSync } from "node:fs";
import path from "node:path";
import { Config } from "@remotion/cli/config";

const linked = ["workbench.ts", "workbench.tsx"].some((name) => existsSync(path.resolve("proj", name)));
const proj = process.env.SHOTCRAFT_RENDER_SOURCE_DIR ?? path.resolve(linked ? "proj" : "proj-stub");

Config.overrideWebpackConfig((c) => ({
  ...c,
  resolve: {
    ...c.resolve,
    symlinks: false,
    modules: [path.resolve("node_modules"), ...(c.resolve?.modules ?? ["node_modules"])],
    alias: {
      ...(c.resolve?.alias ?? {}),
      "@proj": proj,
      "@demos": path.resolve(process.cwd(), "demosrc"),
    },
  },
}));

// 与 template/remotion.config.ts 同口径：png 无损中间帧、ANGLE GL（three/WebGL 镜头要它）、并发 4
Config.setVideoImageFormat("png");
Config.setOverwriteOutput(true);
Config.setChromiumOpenGlRenderer("angle");
Config.setConcurrency(4);
