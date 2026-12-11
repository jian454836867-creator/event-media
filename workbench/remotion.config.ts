// Remotion CLI（Studio / 渲染导出）打包配置：与 vite.config.ts 的 @proj/@demos/@lib 策略保持一致。
// 未链接成片工程时自动落到 proj-stub 降级实现；symlinks:false 让符号链接按
// 虚拟路径解析，裸导入落回本工程 node_modules（避免 react/remotion 双实例）。
import { existsSync } from "node:fs";
import os from "node:os";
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
      "@lib": path.resolve(process.cwd(), "libsrc"),
    },
  },
}));

// 高吞吐渲染配置：JPEG q=94 消除 4K PNG zlib 磁盘风暴（画质超越 YUV420p 熵上限）、
// 启用硬件编解码（Apple Silicon VideoToolbox）、按真实核心数释放并发
const cpuCount = typeof os.availableParallelism === "function" ? os.availableParallelism() : os.cpus().length;
const defaultConcurrency = Math.max(4, Math.min(12, cpuCount - 2));
const envConcurrency = Number(process.env.SHOTCRAFT_RENDER_CONCURRENCY || 0);

Config.setVideoImageFormat("jpeg");
Config.setJpegQuality(94);
Config.setOverwriteOutput(true);
Config.setChromiumOpenGlRenderer("angle");
Config.setHardwareAcceleration("if-possible");
Config.setConcurrency(envConcurrency > 0 ? envConcurrency : defaultConcurrency);
