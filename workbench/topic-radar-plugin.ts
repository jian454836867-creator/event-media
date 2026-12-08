import { spawn } from "node:child_process";
import { resolve } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { isAllowedOrigin } from "./export-library-plugin.ts";

const MAX_BODY_BYTES = 2 * 1024 * 1024;

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolveBody, rejectBody) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buf.length;
      if (size > MAX_BODY_BYTES) {
        req.destroy();
        rejectBody(new Error("请求体超过 2MB 限制"));
        return;
      }
      chunks.push(buf);
    });
    req.on("end", () => resolveBody(Buffer.concat(chunks).toString("utf8")));
    req.on("error", rejectBody);
  });
}

function sendJson(res: ServerResponse, status: number, data: unknown) {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}

async function parseJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const raw = await readBody(req);
  if (!raw.trim()) return {};
  const parsed = JSON.parse(raw);
  return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
}

function callRadarRpc(
  root: string,
  payload: { route: string; root: string; body?: Record<string, unknown>; query?: Record<string, string> },
): Promise<unknown> {
  return new Promise((resolveRpc, rejectRpc) => {
    const rpcScript = resolve(root, "..", "tools", "topic-radar", "rpc.mjs");
    const child = spawn(process.execPath, [rpcScript], {
      cwd: resolve(root, ".."),
      stdio: ["pipe", "pipe", "pipe"],
    });
    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    child.stdout.on("data", (c: Buffer) => outChunks.push(c));
    child.stderr.on("data", (c: Buffer) => errChunks.push(c));
    child.once("error", rejectRpc);
    child.once("close", () => {
      const out = Buffer.concat(outChunks).toString("utf8").trim();
      const err = Buffer.concat(errChunks).toString("utf8").trim();
      if (!out) {
        rejectRpc(new Error(err || "topic-radar RPC 无输出"));
        return;
      }
      try {
        const parsed = JSON.parse(out) as { ok?: boolean; data?: unknown; error?: string };
        if (parsed.ok) resolveRpc(parsed.data);
        else rejectRpc(new Error(parsed.error || err || "topic-radar RPC 执行失败"));
      } catch {
        rejectRpc(new Error(err || out.slice(0, 200)));
      }
    });
    child.stdin.end(JSON.stringify(payload));
  });
}

export function topicRadarPlugin(root: string): Plugin {
  return {
    name: "wb-topic-radar",
    configureServer(server) {
      server.middlewares.use("/api/topic-radar", (req, res) => {
        const parsed = new URL(req.url ?? "/", "http://localhost");
        const route = parsed.pathname;

        const handle = async () => {
          if (req.method === "GET" && (route === "/state" || route === "/api-config" || route === "/agent-status")) {
            const rpcRoute = route === "/api-config" ? "/api-config-get" : route;
            const query = Object.fromEntries(parsed.searchParams.entries());
            const data = await callRadarRpc(root, { route: rpcRoute, root, query });
            return sendJson(res, 200, data);
          }

          if (req.method !== "POST") {
            return sendJson(res, 405, { error: "仅支持 GET / POST 请求" });
          }

          if (!isAllowedOrigin(req)) {
            return sendJson(res, 403, { error: "非法请求来源" });
          }

          const body = await parseJsonBody(req);
          const data = await callRadarRpc(root, { route, root, body });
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
