import { readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { readRequestBody } from "./cover-studio-plugin.ts";
import { isAllowedOrigin } from "./export-library-plugin.ts";

const MAX_BODY_BYTES = 2 * 1024 * 1024;

function sendJson(res: ServerResponse, status: number, data: unknown) {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}

async function parseJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const raw = await readRequestBody(req, MAX_BODY_BYTES);
  if (!raw.trim()) return {};
  const parsed = JSON.parse(raw);
  return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
}

type RadarPayload = {
  route: string;
  root: string;
  body?: Record<string, unknown>;
  query?: Record<string, string>;
};

type WorkerResponse = {
  id: number;
  ok: boolean;
  data?: unknown;
  error?: string;
};

const WORKER_BOOTSTRAP = `
const { parentPort, workerData } = require("node:worker_threads");
let dispatchPromise = null;
function getDispatch() {
  if (!dispatchPromise) {
    dispatchPromise = import(workerData.moduleUrl).then((mod) => {
      if (typeof mod.dispatch !== "function") {
        throw new Error("topic-radar rpc.mjs 缺少 dispatch 导出");
      }
      return mod.dispatch;
    });
  }
  return dispatchPromise;
}
parentPort.on("message", async (msg) => {
  try {
    const dispatch = await getDispatch();
    const data = await dispatch(msg.payload);
    parentPort.postMessage({ id: msg.id, ok: true, data });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    parentPort.postMessage({ id: msg.id, ok: false, error: message });
  }
});
`;

/** 扫描 tools/topic-radar/*.mjs 的最新 mtime，任一后端模块修改即自动触发 Worker 整图重载 */
function computeRadarVersion(radarDir: string): string {
  try {
    const entries = readdirSync(radarDir);
    let maxMtime = 0;
    let count = 0;
    for (const name of entries) {
      if (!name.endsWith(".mjs")) continue;
      try {
        const st = statSync(resolve(radarDir, name));
        if (st.mtimeMs > maxMtime) maxMtime = st.mtimeMs;
        count += 1;
      } catch {
        // 忽略瞬间替换中的临时文件
      }
    }
    return `${count}:${maxMtime}`;
  } catch {
    return "0:0";
  }
}

class HotReloadRadarWorker {
  private worker: Worker | null = null;
  private version = "";
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

  private spawn(moduleUrl: string, version: string): Worker {
    const worker = new Worker(WORKER_BOOTSTRAP, {
      eval: true,
      workerData: { moduleUrl },
    });
    worker.on("message", (msg: WorkerResponse) => {
      const entry = this.pending.get(msg.id);
      if (!entry) return;
      this.pending.delete(msg.id);
      if (msg.ok) entry.resolve(msg.data);
      else entry.reject(new Error(msg.error || "topic-radar worker error"));
    });
    worker.on("error", (err) => {
      this.rejectAll(err instanceof Error ? err : new Error(String(err)));
      if (this.worker === worker) {
        this.worker = null;
        this.version = "";
      }
    });
    worker.on("exit", (code) => {
      if (this.worker === worker) {
        this.worker = null;
        this.version = "";
        if (code !== 0) {
          this.rejectAll(new Error(`topic-radar worker exited with code ${code}`));
        }
      }
    });
    this.worker = worker;
    this.version = version;
    return worker;
  }

  private rejectAll(err: Error) {
    for (const entry of this.pending.values()) entry.reject(err);
    this.pending.clear();
  }

  dispose() {
    const prev = this.worker;
    this.worker = null;
    this.version = "";
    if (prev) {
      this.rejectAll(new Error("topic-radar worker reloaded"));
      void prev.terminate();
    }
  }

  call(root: string, payload: RadarPayload): Promise<unknown> {
    const radarDir = resolve(root, "..", "tools", "topic-radar");
    const moduleUrl = pathToFileURL(resolve(radarDir, "rpc.mjs")).href;
    const latestVersion = computeRadarVersion(radarDir);

    if (!this.worker || this.version !== latestVersion) {
      const stale = this.worker;
      this.worker = null;
      this.version = "";
      if (stale) void stale.terminate();
      this.spawn(moduleUrl, latestVersion);
    }

    const activeWorker = this.worker!;
    const id = this.nextId++;
    return new Promise((resolvePromise, rejectPromise) => {
      this.pending.set(id, { resolve: resolvePromise, reject: rejectPromise });
      activeWorker.postMessage({ id, payload });
    });
  }
}

export function topicRadarPlugin(root: string): Plugin {
  const radarWorker = new HotReloadRadarWorker();

  return {
    name: "wb-topic-radar",
    configureServer(server) {
      server.httpServer?.once("close", () => {
        radarWorker.dispose();
      });

      server.middlewares.use("/api/topic-radar", (req, res) => {
        const parsed = new URL(req.url ?? "/", "http://localhost");
        const route = parsed.pathname;

        const handle = async () => {
          if (req.method === "GET" && (route === "/state" || route === "/api-config" || route === "/agent-status")) {
            const rpcRoute = route === "/api-config" ? "/api-config-get" : route;
            const query = Object.fromEntries(parsed.searchParams.entries());
            const data = await radarWorker.call(root, { route: rpcRoute, root, query });
            return sendJson(res, 200, data);
          }

          if (req.method !== "POST") {
            return sendJson(res, 405, { error: "仅支持 GET / POST 请求" });
          }

          if (!isAllowedOrigin(req)) {
            return sendJson(res, 403, { error: "非法请求来源" });
          }

          const body = await parseJsonBody(req);
          const data = await radarWorker.call(root, { route, root, body });
          return sendJson(res, 200, data);
        };

        void handle().catch((err) => {
          const message = err instanceof Error ? err.message : String(err);
          sendJson(res, 400, { error: message });
        });
      });
    },
  };
}
