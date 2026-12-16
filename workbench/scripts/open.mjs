#!/usr/bin/env node
// 打开工作台：链接成片工程 → 生成索引 → 起 dev server → 打开浏览器。
//
//   node scripts/open.mjs <成片工程目录> [--deliver] [--title <选题名>] [--port 5198] [--no-open] [--no-import]
//   node scripts/open.mjs                # 不给目录：沿用上次链接的工程
//
// 成片工程目录 = 含 package.json / remotion.config.ts 的那一层，源码在 <目录>/src（或 <目录>/remotion/src）。
// 工程要提供 src/workbench.ts 清单（结构见 references/workbench.md）才能拆解导入；没有清单也能打开，
// --deliver 在终检完成后将工程收入成片库，保留当前时间轴。
// 链接与 Windows 文件复制兜底都是机器本地产物，不进库。
//
// dev server 管理：本脚本起的 server 记 pid 到 .dev.pid。@proj 别名在 vite 配置加载时定死，
// 所以「给了工程目录 = 重新链接」必须重启 server——只重启身份核实过的自家进程；端口被别的
// server（如手动 npm run dev）占着时直接报错，不会假装"刷新即可"。
import { spawn, spawnSync } from "node:child_process";
import {
  closeSync, existsSync, openSync, readFileSync, readdirSync, realpathSync, statSync, unlinkSync, writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mediaToolEnv } from "../../tools/narration/audio-assets.mjs";
import { evaluateArchiveGate } from "../../tools/qa/archive-gate.mjs";
import { archiveFilm, filmManifestPath, linkFilmProject } from "./film-delivery.mjs";

const wb = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (k) => args.includes(`--${k}`);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const PORT = Number(opt("port", "5198"));
const positional = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && ["--port", "--title", "--reason"].includes(args[i - 1])));

const log = (s) => console.log(`[workbench] ${s}`);
const die = (s, code = 1) => { console.error(`[workbench] ${s}`); process.exit(code); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const verifyPreDeliverQaBeforeArchive = (projectDir, srcDir) => {
  const gate = evaluateArchiveGate(projectDir, srcDir, { mode: "deliver" });
  if (!gate.ok) {
    die(gate.error);
  }
};

const url = `http://localhost:${PORT}/`;
const alive = async () => { try { const r = await fetch(url, { signal: AbortSignal.timeout(1500) }); return r.ok; } catch { return false; } };
const toolEnv = mediaToolEnv(process.env);
const viteBin = join(wb, "node_modules", "vite", "bin", "vite.js");
const pidFile = join(wb, ".dev.pid");
const readPid = () => { try { const n = Number(readFileSync(pidFile, "utf8").trim()); return Number.isInteger(n) && n > 1 ? n : null; } catch { return null; } };
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
/** 进程身份核实：命令行必须是本工作台的 vite 且带同一端口——pid 会被系统复用，光"活着"不算 */
const isOurVite = (pid) => {
  // Windows 无 ps：用 PowerShell 查进程命令行
  const r = process.platform === "win32"
    ? spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`], { encoding: "utf8" })
    : spawnSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8" });
  if (r.status !== 0) return false;
  const cmd = r.stdout.trim();
  return cmd.includes(viteBin) && cmd.includes(`--port ${PORT}`);
};

let managed = null; // 自家 server 的 pid（身份核实过）
{
  const pid = readPid();
  if (pid !== null) {
    if (!pidAlive(pid)) { unlinkSync(pidFile); log(`.dev.pid 里的进程 ${pid} 已不在，清理`); }
    else if (!isOurVite(pid)) { unlinkSync(pidFile); log(`.dev.pid 里的进程 ${pid} 不是本工作台的 vite（pid 可能被复用），忽略并清理`); }
    else managed = pid;
  }
}

// —— 1. 定位成片工程（先校验端口冲突，避免修改 workbench/proj 后失败不回滚）——
const delivering = flag("deliver");
const relink = Boolean(positional[0]) && !delivering;
if (delivering && !positional[0]) die("用法：node scripts/open.mjs <成片工程目录> --deliver", 2);
if (relink && !managed && (await alive())) {
  die(
    `端口 ${PORT} 上有一个不是本脚本启动的 dev server（如手动 npm run dev）。` +
      `@proj 别名在它启动时已定死，刷新不会加载新工程——请先停掉它再重跑，或加 --port <其他端口>。`,
  );
}
let previousSrc = null;
let activeProjectDir = null;
try {
  previousSrc = realpathSync(join(wb, "proj"));
  const parentDir = resolve(previousSrc, "..");
  activeProjectDir = parentDir.endsWith("/remotion") ? resolve(parentDir, "..") : parentDir;
} catch { /* unlinked */ }
if (positional[0]) {
  const projectDir = resolve(positional[0]);
  activeProjectDir = projectDir;
  if (!existsSync(projectDir)) die(`工程目录不存在：${projectDir}`, 2);
  const candidates = [join(projectDir, "src"), join(projectDir, "remotion", "src")];
  const srcDir = candidates.find((d) => existsSync(d) && readdirSync(d).some((f) => /^(Root|index|entry|workbench)\.tsx?$/.test(f)));
  if (!srcDir) die(`在 ${projectDir} 下找不到 Remotion 源码目录（src/ 或 remotion/src/）`, 2);
  if (delivering) {
    if (flag("skip-qa")) {
      die(
        '--skip-qa 已废除（禁止无留痕跳过 QA 门禁）。请运行 node tools/qa/deliver-prep.mjs "<选题目录>" --bundle 修复门禁；确需应急归档请使用 --force-archive --reason "<不少于6字理由>"。',
        2,
      );
    }
    let archiveOpts = {};
    if (flag("force-archive")) {
      const reason = String(opt("reason", "") || "").trim();
      if (Array.from(reason).length < 6) {
        die('使用 --force-archive 必须同时提供不少于 6 个字的应急理由：--force-archive --reason "<具体原因>"', 2);
      }
      const gate = evaluateArchiveGate(projectDir, srcDir, { mode: "deliver" });
      log(`⚠ 已启用 --force-archive 应急留痕归档（理由：${reason}）`);
      archiveOpts = {
        gateOverridden: true,
        overrideReason: reason,
        gateError: gate.ok ? null : gate.error,
      };
    } else {
      verifyPreDeliverQaBeforeArchive(projectDir, srcDir);
    }
    const entry = archiveFilm(wb, projectDir, srcDir, opt("title", undefined), archiveOpts);
    log(`已归档 ${entry.title} → 成片库（${entry.id}）`);
  } else {
    linkFilmProject(wb, srcDir, log);
    if (!filmManifestPath(srcDir)) log("⚠ 工程没有 src/workbench.ts 清单");
  }
}

// —— 3. 依赖与索引 ——
if (!existsSync(join(wb, "node_modules"))) {
  log("首次使用，安装依赖…");
  // Windows 上 npm 是 npm.cmd，要经 shell 启动
  const r = process.platform === "win32"
    ? spawnSync("npm install --ignore-scripts", { cwd: wb, stdio: "inherit", shell: true, env: toolEnv })
    : spawnSync("npm", ["install", "--ignore-scripts"], { cwd: wb, stdio: "inherit", env: toolEnv });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
if (!delivering || !(await alive())) {
  const r = spawnSync(process.execPath, [join(wb, "scripts", "gen-index.mjs")], { cwd: wb, stdio: "inherit", env: toolEnv });
  if (r.status !== 0) {
    if (relink && previousSrc) {
      try { linkFilmProject(wb, previousSrc, log); } catch { /* best-effort rollback */ }
    }
    process.exit(r.status ?? 1);
  }
}

// —— 4. dev server ——
// 纯无头归档（--deliver --no-open 或 --archive-only）：归档与索引已完成，直接干净退出，不强起 dev server 避免端口占用伪失败
if (delivering && (flag("no-open") || flag("archive-only"))) {
  console.log(`\n归档已完成（无头模式，未启动/弹出工作台）。工作台地址：${url}\n`);
  process.exit(0);
}

if (relink) {
  // 重新链接：@proj 别名在 vite 配置加载时定死，只重启自家 server
  if (managed) {
    try { process.kill(managed); log(`重启 dev server（旧 pid ${managed}）`); } catch { /* 刚退出 */ }
    unlinkSync(pidFile);
    const t0 = Date.now();
    while ((await alive()) && Date.now() - t0 < 10_000) await sleep(300);
  }
  if (await alive()) {
    if (previousSrc) {
      try { linkFilmProject(wb, previousSrc, log); } catch { /* best-effort rollback */ }
    }
    die(
      `端口 ${PORT} 上有一个不是本脚本启动的 dev server（如手动 npm run dev）。` +
        `@proj 别名在它启动时已定死，刷新不会加载新工程——请先停掉它再重跑，或加 --port <其他端口>。`,
    );
  }
}

if (await alive()) {
  log(`dev server 已在 ${url} 运行`);
} else {
  const logFile = join(wb, ".dev.log");
  const fd = openSync(logFile, "a");
  let child;
  try {
    child = spawn(process.execPath, [viteBin, "--port", String(PORT), "--strictPort"], {
      cwd: wb, detached: true, stdio: ["ignore", fd, fd], env: toolEnv,
    });
  } finally {
    try { closeSync(fd); } catch { /* ignore */ }
  }
  child.unref();
  log(`启动 dev server（pid ${child.pid}，日志 ${logFile}）…`);
  const t0 = Date.now();
  while (!(await alive())) {
    if (Date.now() - t0 > 90_000) die(`dev server 90s 内没起来，看 ${logFile}`);
    if (!pidAlive(child.pid)) die(`dev server 启动即退出（端口 ${PORT} 被占？），看 ${logFile}`);
    await sleep(500);
  }
  writeFileSync(pidFile, String(child.pid));
  log(`dev server 就绪：${url}`);
}

// —— 4.5 后台非阻塞预热内置 SSD 预览代理（不阻塞工作台打开，未就绪文件透明回退原画）——
if (activeProjectDir && !(delivering && flag("no-open"))) {
  try {
    const proxyScript = join(wb, "scripts", "gen-preview-proxies.mjs");
    if (existsSync(proxyScript)) {
      spawn(process.execPath, [proxyScript, activeProjectDir], {
        cwd: wb,
        detached: true,
        stdio: "ignore",
        env: toolEnv,
      }).unref();
    }
  } catch {
    /* best-effort background warmup */
  }
}

// —— 5. 打开浏览器（交付模式等用户点击「导入成片」）——
const openUrl = url + (delivering || flag("no-import") ? "" : "?import=project");
if (!flag("no-open")) {
  const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "start" : "xdg-open";
  spawn(cmd, [openUrl], { stdio: "ignore", detached: true, shell: process.platform === "win32" }).unref();
}
console.log(`\n工作台：${openUrl}\n停止 dev server：kill $(cat ${pidFile})\n`);
