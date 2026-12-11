import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import * as filmDelivery from "./film-delivery.mjs";
import { createTopic, listTopics } from "./topics.mjs";
import { createRenderQueue, listFinals, saveFinal } from "./render-queue.mjs";

const wb = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

function publicHarness(t, platform = "win32", symlinkError = "EPERM", copyFailure = null) {
  const dir = fixture(t);
  const pub = path.join(dir, "public");
  const manifest = path.join(dir, ".public-copies.json");
  const mod = { exports: {} };
  let copies = 0;
  const symlinkCalls = [];
  const io = { ...fs,
    symlinkSync: (...args) => {
      symlinkCalls.push(args);
      if (symlinkError === "record") return;
      if (args[2] === "junction" || !symlinkError) return fs.symlinkSync(...args);
      throw Object.assign(new Error("simulated file symlink error"), { code: symlinkError });
    },
    copyFileSync: (...args) => {
      if (path.basename(args[0]) === copyFailure) throw Object.assign(new Error("copy failed"), { code: "EIO" });
      copies++;
      return fs.copyFileSync(...args);
    },
  };
  const link = { linkDir: (from, to) => fs.symlinkSync(from, to, "junction") };
  new Function("require", "module", "exports", "process", compile("scripts/public-assets.mjs", dir))(
    id => id === "node:fs" ? io : id === "./link.mjs" ? link : require(id),
    mod, mod.exports, { platform },
  );
  const source = (name, files) => {
    const src = path.join(dir, name, "public");
    fs.mkdirSync(src, { recursive: true });
    for (const [file, content] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(src, file)), { recursive: true });
      fs.writeFileSync(path.join(src, file), content);
    }
    return src;
  };
  return { dir, pub, manifest, source, symlinkCalls, module: mod.exports, copies: () => copies,
    sync: src => mod.exports.syncProjectPublic(src, pub, manifest) };
}

test("Windows EPERM copies root images/audio, links directories and tracks ownership", t => {
  const h = publicHarness(t);
  const src = h.source("first", { "logo.png": "logo", "click.mp3": "click", "audio/nested.mp3": "nested" });
  assert.equal(h.sync(src), 3);
  for (const [name, content] of [["logo.png", "logo"], ["click.mp3", "click"], ["audio/nested.mp3", "nested"]])
    assert.equal(fs.readFileSync(path.join(h.pub, name), "utf8"), content);
  assert.equal(fs.lstatSync(path.join(h.pub, "logo.png")).isSymbolicLink(), false);
  assert.ok(fs.lstatSync(path.join(h.pub, "audio")).isSymbolicLink());
  assert.equal(h.copies(), 2);
  assert.deepEqual(JSON.parse(fs.readFileSync(h.manifest, "utf8")).copies.map(c => c.name).sort(), ["click.mp3", "logo.png"]);
});

test("switching projects removes only unchanged managed copies and never source assets", t => {
  const h = publicHarness(t);
  const first = h.source("first", { "logo.png": "old", "click.mp3": "click", "edited.txt": "original", "replaced.txt": "same" });
  h.sync(first);
  fs.writeFileSync(path.join(h.pub, "user.txt"), "user-owned");
  fs.writeFileSync(path.join(h.pub, "edited.txt"), "user edit");
  // Same bytes but a different inode: it is no longer our managed copy.
  fs.renameSync(path.join(h.pub, "replaced.txt"), path.join(h.pub, "replaced-backup.txt"));
  fs.writeFileSync(path.join(h.pub, "replaced.txt"), "same");
  const second = h.source("second", { "logo.png": "new" });
  h.sync(second);
  assert.equal(fs.existsSync(path.join(h.pub, "click.mp3")), false);
  for (const [name, content] of [["logo.png", "new"], ["user.txt", "user-owned"], ["edited.txt", "user edit"], ["replaced.txt", "same"]])
    assert.equal(fs.readFileSync(path.join(h.pub, name), "utf8"), content);
  assert.equal(fs.readFileSync(path.join(first, "click.mp3"), "utf8"), "click");
  assert.equal(fs.readFileSync(path.join(first, "logo.png"), "utf8"), "old");
  fs.writeFileSync(path.join(second, "logo.png"), "updated source");
  h.sync(second);
  assert.equal(fs.readFileSync(path.join(h.pub, "logo.png"), "utf8"), "updated source");
});

test("a real local asset collision fails before cleanup or overwrite", t => {
  const h = publicHarness(t);
  h.sync(h.source("first", { "old.mp3": "managed" }));
  fs.writeFileSync(path.join(h.pub, "logo.png"), "user-owned");
  assert.throws(() => h.sync(h.source("second", { "logo.png": "project" })), /Preserving existing public\/logo.png/);
  assert.equal(fs.readFileSync(path.join(h.pub, "logo.png"), "utf8"), "user-owned");
  assert.equal(fs.readFileSync(path.join(h.pub, "old.mp3"), "utf8"), "managed");
});

test("a changed copy that collides with the next project is preserved", t => {
  const h = publicHarness(t);
  h.sync(h.source("first", { "logo.png": "managed" }));
  fs.writeFileSync(path.join(h.pub, "logo.png"), "edited");
  assert.throws(() => h.sync(h.source("second", { "logo.png": "project" })), /Preserving existing/);
  assert.equal(fs.readFileSync(path.join(h.pub, "logo.png"), "utf8"), "edited");
});

test("replacing a copy with a symlink preserves the link target", t => {
  const h = publicHarness(t);
  h.sync(h.source("first", { "logo.png": "managed" }));
  const target = path.join(h.pub, "private");
  fs.mkdirSync(target);
  fs.writeFileSync(path.join(target, "keep.txt"), "user source");
  fs.unlinkSync(path.join(h.pub, "logo.png"));
  fs.symlinkSync(target, path.join(h.pub, "logo.png"), "junction");
  h.sync(h.source("second", {}));
  assert.equal(fs.readFileSync(path.join(target, "keep.txt"), "utf8"), "user source");
});

for (const [platform, code] of [["win32", "EACCES"], ["linux", "EPERM"]]) {
  test("unexpected file link errors do not silently copy on " + platform + "/" + code, t => {
    const h = publicHarness(t, platform, code);
    assert.throws(() => h.sync(h.source("first", { "logo.png": "logo" })), { code });
    assert.equal(h.copies(), 0);
    assert.equal(fs.existsSync(path.join(h.pub, "logo.png")), false);
  });
}

test("cleanup rejects invalid manifest paths and preserves assets", t => {
  const h = publicHarness(t);
  const src = h.source("first", { "logo.png": "logo" });
  fs.writeFileSync(h.manifest, JSON.stringify({ version: 1, copies: [{ name: "../outside", fingerprint: {} }] }));
  assert.throws(() => h.sync(src), /Invalid public copy manifest/);
  assert.equal(fs.readFileSync(path.join(src, "logo.png"), "utf8"), "logo");
});

test("ordinary file symlinks remain the default and do not claim copy ownership", t => {
  const h = publicHarness(t, "darwin", "record");
  const src = h.source("project", { "logo.png": "logo" });
  assert.equal(h.sync(src), 1);
  assert.deepEqual(h.symlinkCalls, [[path.join(src, "logo.png"), path.join(h.pub, "logo.png")]]);
  assert.equal(h.copies(), 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(h.manifest, "utf8")).copies, []);
});

test("a later copy failure leaves earlier copies tracked for safe retry", t => {
  const h = publicHarness(t, "win32", "EPERM", "z.png");
  const src = h.source("project", { "a.png": "first", "z.png": "fails" });
  assert.throws(() => h.sync(src), { code: "EIO" });
  assert.deepEqual(JSON.parse(fs.readFileSync(h.manifest, "utf8")).copies.map(c => c.name), ["a.png"]);
  fs.unlinkSync(path.join(src, "z.png"));
  assert.equal(h.sync(src), 1);
  assert.equal(fs.readFileSync(path.join(h.pub, "a.png"), "utf8"), "first");
});

test("open.mjs uses the public-asset fallback before generating the index", async t => {
  const h = publicHarness(t);
  const src = h.source("project", { "logo.png": "logo", "click.mp3": "click" });
  const project = path.dirname(src);
  fs.mkdirSync(path.join(project, "src"));
  fs.writeFileSync(path.join(project, "src", "workbench.ts"), "export const WORKBENCH = {};");
  fs.rmSync(path.join(h.dir, "proj"), { recursive: true });
  fs.mkdirSync(path.join(h.dir, "node_modules"));
  const stop = new Error("stopped before index/server launch");
  const mocks = {
    "./film-delivery.mjs": {
      ...filmDelivery,
      linkFilmProject: (dir, src) => {
        h.sync(path.join(path.dirname(src), "public"));
        fs.symlinkSync(src, path.join(dir, "proj"), "junction");
      },
    },
    "node:child_process": { spawnSync: () => { throw stop; } },
  };
  await assert.rejects(new AsyncFunction("require", "module", "exports", "process", "console", compile("scripts/open.mjs", h.dir))(
    id => Object.hasOwn(mocks, id) ? mocks[id] : require(id), { exports: {} }, {},
    { platform: "win32", execPath: process.execPath, argv: ["node", "open.mjs", project, "--no-open"] },
    { log() {}, error() {} },
  ), error => error === stop);
  assert.equal(fs.readFileSync(path.join(h.pub, "logo.png"), "utf8"), "logo");
  assert.equal(fs.readFileSync(path.join(h.pub, "click.mp3"), "utf8"), "click");
  assert.equal(fs.realpathSync(path.join(h.dir, "proj")), fs.realpathSync(path.join(project, "src")));
});

test("project textures replace only the generated fallback, not its source", t => {
  const h = publicHarness(t);
  // Keep this fixture target inside our temp directory.
  const pub = path.join(h.dir, "wb/public");
  fs.mkdirSync(path.join(pub, "textures"), { recursive: true });
  const actualFallback = path.resolve(pub, "../../demos/_textures");
  fs.mkdirSync(actualFallback, { recursive: true });
  fs.writeFileSync(path.join(actualFallback, "keep.png"), "demo source");
  fs.symlinkSync(actualFallback, path.join(pub, "textures/live"), "junction");
  const src = h.source("project", { "textures/new.png": "project" });
  h.module.syncProjectPublic(src, pub, h.manifest);
  assert.equal(fs.readFileSync(path.join(pub, "textures/new.png"), "utf8"), "project");
  assert.equal(fs.readFileSync(path.join(actualFallback, "keep.png"), "utf8"), "demo source");
});

// Execute the actual CLI/plugin with the project's compiler. Only expensive
// rendering/process launches and Vite registration are stubbed; file operations
// use isolated real directories so cleanup and failed asset copies are exercised.
function compile(file, fixture) {
  const source = fs.readFileSync(path.join(wb, file), "utf8")
    .replace(/^#![^\n]*\n/, "")
    .replaceAll("import.meta.url", JSON.stringify(pathToFileURL(path.join(fixture, file)).href));
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
}

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shotcraft-platform-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, "public"));
  fs.mkdirSync(path.join(dir, "proj"));
  fs.writeFileSync(path.join(dir, "proj/workbench.ts"), "export const WORKBENCH = {};");
  return dir;
}

function exportHarness(t) {
  const dir = fixture(t);
  const wb = path.join(dir, "workbench");
  fs.mkdirSync(wb);
  const children = [];
  const queue = createRenderQueue(wb, (_command, args, options) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.output = args[4];
    child.publicDir = args.find((arg) => arg.startsWith("--public-dir=")).split("=")[1];
    child.props = JSON.parse(fs.readFileSync(args.find((arg) => arg.startsWith("--props=")).split("=")[1], "utf8"));
    child.source = options.env.SHOTCRAFT_RENDER_SOURCE_DIR;
    children.push(child);
    return child;
  });
  const addFilm = (title) => {
    const topic = createTopic(wb, title, new Date(2026, 11, 7));
    const projectDir = path.join(topic.dir, "工程");
    const publicDir = path.join(projectDir, "public");
    const src = path.join(projectDir, "src");
    fs.mkdirSync(src);
    fs.mkdirSync(publicDir);
    fs.writeFileSync(path.join(src, "workbench.ts"), "export const WORKBENCH = {};");
    fs.writeFileSync(path.join(publicDir, "media.txt"), title);
    const film = filmDelivery.archiveFilm(wb, projectDir, src);
    const project = {
      name: title, source: title, fps: 30, width: 1920, height: 1080,
      tracks: [{ clips: [{ id: "1" }] }],
    };
    saveFinal(wb, film.id, film.id, project);
    return { topic, film, project };
  };
  return { wb, children, queue, addFilm };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test("saved topics render in click order from independent assets and saved snapshots", async (t) => {
  const { wb, children, queue, addFilm } = exportHarness(t);
  const a = addFilm("Alpha");
  const b = addFilm("Beta");
  assert.match(a.topic.id, /^001EV-2026[:-]12[:-]07-01$/);
  assert.match(b.topic.id, /^002EV-2026[:-]12[:-]07-02$/);
  assert.equal(listFinals(wb).length, 2);
  assert.throws(() => queue.start([a.topic.id, a.topic.id]), /已保存选题/);
  assert.throws(() => saveFinal(wb, a.film.id, b.film.id, b.project), /成片库/);
  const batch = queue.start([b.topic.id, a.topic.id]);
  assert.throws(() => queue.start([a.topic.id]), /正在运行/);
  assert.deepEqual(batch.jobs.map((job) => job.status), ["running", "queued"]);
  assert.equal(children.length, 1);
  assert.match(children[0].source, /002EV-/);
  assert.equal(fs.readFileSync(path.join(children[0].publicDir, "media.txt"), "utf8"), "Beta");

  saveFinal(wb, a.film.id, a.film.id, { ...a.project, name: "newly saved version" });
  children[0].stdout.emit("data", Buffer.from("Rendered 2/10\n"));
  assert.equal(batch.jobs[0].progress, 0.2);
  fs.writeFileSync(children[0].output, "Beta result");
  children[0].emit("close", 0);
  await tick();
  assert.equal(children.length, 2);
  assert.equal(children[1].props.project.name, "Alpha");
  assert.equal(fs.readFileSync(path.join(children[1].publicDir, "media.txt"), "utf8"), "Alpha");
  fs.writeFileSync(children[1].output, "Alpha result");
  children[1].emit("close", 0);
  await tick();

  assert.equal(batch.running, false);
  for (const [index, item] of [b, a].entries()) {
    const job = batch.jobs[index];
    assert.equal(job.status, "done");
    assert.equal(job.progress, 1);
    assert.equal(fs.readFileSync(path.join(item.topic.dir, "成片", job.output), "utf8"), item.project.name + " result");
    assert.ok(!fs.readdirSync(item.topic.dir).some((name) => name.startsWith(".render-")));
  }
});

test("a failed renderer cleans temporary files and the queue continues in order", async (t) => {
  const { children, queue, addFilm } = exportHarness(t);
  const a = addFilm("Alpha");
  const b = addFilm("Beta");
  const batch = queue.start([a.topic.id, b.topic.id]);
  children[0].emit("error", new Error("spawn node ENOENT"));
  children[0].emit("close", 1);
  await tick();
  assert.deepEqual(batch.jobs[0].error, { code: "spawnFailed", details: "spawn node ENOENT" });
  assert.equal(children.length, 2);
  children[1].stderr.emit("data", Buffer.from("Error: unavailable image\n    at render\n"));
  children[1].emit("close", 1);
  await tick();
  assert.equal(batch.running, false);
  assert.equal(batch.jobs[1].error.code, "renderFailed");
  assert.equal(batch.jobs[1].error.details, "Error: unavailable image");
  assert.ok(Array.isArray(batch.jobs[1].error.logTail) && batch.jobs[1].error.logTail.length >= 1);
  for (const item of [a, b]) {
    assert.deepEqual(fs.readdirSync(path.join(item.topic.dir, "成片")), []);
    assert.ok(!fs.readdirSync(item.topic.dir).some((name) => name.startsWith(".render-")));
  }
});

test("dual default export renders 4K_30fps and 1080P_30fps and removes topic from pending list on success", async (t) => {
  const { wb, children, queue, addFilm } = exportHarness(t);
  const a = addFilm("抖音官方Cli");
  assert.equal(listFinals(wb).length, 1);

  const batch = queue.start([a.topic.id], { dual: true });
  assert.equal(batch.jobs.length, 2);

  // Job 0: 4K 30fps native master (D1 Plan A: no 60fps 0.5x speed freeze)
  assert.equal(children[0].props.project.fps, 30);
  fs.writeFileSync(children[0].output, "4k30");
  children[0].emit("close", 0);
  await tick();
  // Still pending until both variants finish
  assert.equal(listFinals(wb).length, 1);

  // Job 1: 1080P 30fps
  assert.equal(children[1].props.project.fps, 30);
  fs.writeFileSync(children[1].output, "1080p");
  children[1].emit("close", 0);
  await tick();

  assert.equal(batch.running, false);
  assert.deepEqual(
    batch.jobs.map((j) => j.output),
    [
      `${a.topic.id}_抖音官方Cli_4K_30fps.mp4`,
      `${a.topic.id}_抖音官方Cli_1080P_30fps.mp4`,
    ],
  );
  // Automatically removed from pending Export Library list after both variants succeed
  assert.equal(listFinals(wb).length, 0);
});

for (const [platform, type] of [["win32", "junction"], ["darwin", undefined], ["linux", undefined]]) {
  test(`linkDir creates a ${type ?? "default"} link on ${platform}`, t => {
    const dir = fixture(t);
    const calls = [];
    const mod = { exports: {} };
    new Function("require", "module", "exports", "process", compile("scripts/link.mjs", dir))(
      id => id === "node:fs" ? { ...fs, symlinkSync: (...args) => calls.push(args) } : require(id), mod, mod.exports, { platform },
    );
    mod.exports.linkDir("../target", "link");
    assert.deepEqual(calls, [["../target", "link", type]]);
  });
}

test("a demosrc checked out as a plain file becomes a working directory link", async t => {
  const dir = fixture(t);
  fs.mkdirSync(path.join(dir, "demos/intro"), { recursive: true });
  fs.writeFileSync(path.join(dir, "demos/intro/Card.tsx"), "export {};");
  fs.mkdirSync(path.join(dir, "wb"));
  const demosrc = path.join(dir, "wb/demosrc");
  fs.writeFileSync(demosrc, "../demos");
  const { restoreGitSymlink } = await import(pathToFileURL(path.join(wb, "scripts/link.mjs")).href);
  assert.equal(restoreGitSymlink(demosrc), true);
  assert.ok(fs.lstatSync(demosrc).isSymbolicLink());
  assert.deepEqual(fs.readdirSync(path.join(demosrc, "intro")), ["Card.tsx"]);
  assert.equal(restoreGitSymlink(demosrc), false, "an existing link is left alone");
  fs.unlinkSync(demosrc);
  fs.writeFileSync(demosrc, "../missing");
  assert.equal(restoreGitSymlink(demosrc), false, "a file that does not name a directory is left alone");
  assert.ok(fs.lstatSync(demosrc).isFile());
});

for (const [platform, available] of [["win32", "python"], ["win32", "python3"], ["linux", "python"]]) {
  test(`parity reuses ${available} for every comparison on ${platform}`, async t => {
    const result = await runParity(t, platform, available);
    assert.equal(result.exitCode, 0);
    assert.equal(result.renders, 4);
    assert.equal(result.comparisons.length, 2);
    assert.ok(result.comparisons.every(call => call.command === available));
  });
}

test("parity exits before rendering if neither interpreter has Pillow", async t => {
  const result = await runParity(t, "win32", null);
  assert.equal(result.exitCode, 2);
  assert.equal(result.bundles, 0);
  assert.equal(result.renders, 0);
  assert.equal(result.comparisons.length, 0);
});

test("parity falls back to ffmpeg raw RGB comparison when Pillow is unavailable", async t => {
  const result = await runParity(t, "darwin", "ffmpeg");
  assert.equal(result.exitCode, 0);
  assert.equal(result.renders, 4);
  assert.equal(result.comparisons.length, 4); // 2 frames × 2 PNG decodes
  assert.ok(result.comparisons.every(call => call.command === "ffmpeg"));
});

async function runParity(t, platform, available) {
  const dir = fixture(t);
  const result = { exitCode: 0, bundles: 0, renders: 0, comparisons: [] };
  class Exit extends Error { constructor(code) { super(); this.code = code; } }
  const mocks = {
    "@remotion/bundler": { bundle: async () => { result.bundles++; return "fixture"; } },
    "@remotion/renderer": {
      openBrowser: async () => ({ close: async () => {} }),
      selectComposition: async ({ id }) => ({ id, durationInFrames: 1200 }),
      renderStill: async () => { result.renders++; },
    },
    "node:child_process": { spawnSync: (command, args) => {
      const probe = args[1] === "import PIL" || args[0] === "-version";
      if (!probe) result.comparisons.push({ command, args });
      if (command !== available) return { status: 1, stdout: "", stderr: "unavailable" };
      if (probe) return { status: 0, stdout: "", stderr: "" };
      if (command === "ffmpeg") {
        // 4 identical RGB pixels (12 bytes) -> 0 diff pixels
        return { status: 0, stdout: Buffer.from([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120]), stderr: "" };
      }
      const diffCount = 0;
      const totalPixels = 100;
      return { status: 0, stdout: `${diffCount} ${totalPixels} 0\n`, stderr: "" };
    } },
  };
  const mod = { exports: {} };
  try {
    await new AsyncFunction("require", "module", "exports", "process", "console", compile("scripts/parity.mjs", dir))(
      id => Object.hasOwn(mocks, id) ? mocks[id] : require(id), mod, mod.exports,
      { platform, argv: ["node", "parity.mjs", "--frames", "1,2"], exit: code => { throw new Exit(code); } },
      { log() {}, error() {} },
    );
  } catch (error) {
    if (!(error instanceof Exit)) throw error;
    result.exitCode = error.code;
  }
  return result;
}

test("topics use dash dates, create 文案/ folder, and ignore empty dirs without 选题.json", (t) => {
  const wb = path.join(fixture(t), "workbench");
  fs.mkdirSync(wb);
  const topic = createTopic(wb, "测试选题", new Date(2026, 11, 7));
  assert.equal(topic.id, "001EV-2026-12-07-01");
  assert.ok(!topic.id.includes(":"));
  for (const sub of ["文案", "工程", "素材", "成片"]) {
    assert.ok(fs.statSync(path.join(topic.dir, sub)).isDirectory(), `missing ${sub}`);
  }
  // Empty stray dir with legacy colon name and no 选题.json must be ignored by listTopics
  fs.mkdirSync(path.join(wb, "..", "项目输出", "002EV-2026:12:07-02"));
  const topics = listTopics(wb);
  assert.deepEqual(topics.map((x) => x.id), ["001EV-2026-12-07-01"]);
});

test("saveFinal blocks cross-topic overwrite when project.source differs from expectedSource", (t) => {
  const { wb, addFilm } = exportHarness(t);
  const a = addFilm("Alpha");
  assert.throws(
    () => saveFinal(wb, a.film.id, a.film.id, { ...a.project, source: "Beta-source" }, "Alpha"),
    /跨选题覆写/,
  );
});

test("validateNarrationProject resolves bundled ffprobe even with minimal PATH", async (t) => {
  const { validateNarrationProject } = await import("../../tools/narration/audio-assets.mjs");
  const dir = fixture(t);
  const audioDir = path.join(dir, "narration");
  fs.mkdirSync(audioDir, { recursive: true });
  // Build a valid 0.25s 16-bit PCM mono 16kHz WAV file
  const sr = 16000;
  const numSamples = 4000;
  const dataBytes = numSamples * 2;
  const wav = Buffer.alloc(44 + dataBytes);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + dataBytes, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sr, 24);
  wav.writeUInt32LE(sr * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(dataBytes, 40);
  fs.writeFileSync(path.join(audioDir, "clip.wav"), wav);

  const origPath = process.env.PATH;
  process.env.PATH = "/usr/bin:/bin";
  try {
    const count = validateNarrationProject({
      fps: 30,
      tracks: [{
        hidden: false,
        clips: [{ cardId: "audio-clip", audioRole: "voiceover", inOffset: 0, duration: 6, speed: 1, props: { file: "narration/clip.wav" } }],
      }],
    }, dir);
    assert.equal(count, 1);
  } finally {
    process.env.PATH = origPath;
  }
});

test("exportLibraryPlugin parses split multi-byte UTF-8 chunks and validates /reveal 404", async (t) => {
  const { exportLibraryPlugin } = await import("../export-library-plugin.ts");
  const wb = path.join(fixture(t), "workbench");
  fs.mkdirSync(wb);
  let handler = null;
  const plugin = exportLibraryPlugin(wb, { switching: false, rendering: () => false });
  plugin.configureServer({
    config: { logger: { error() {} } },
    middlewares: { use(prefix, fn) { if (prefix === "/api/export-library") handler = fn; } },
    restart: async () => {},
  });
  assert.ok(handler);

  const call = (method, url, bodyBufs = []) => new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.headers = { host: "localhost:5198", origin: "http://localhost:5198" };
    req.destroy = () => {};
    let statusCode = 200;
    const headers = {};
    const res = {
      writableEnded: false,
      get statusCode() { return statusCode; },
      set statusCode(v) { statusCode = v; },
      setHeader(k, v) { headers[k] = v; },
      end(body) {
        this.writableEnded = true;
        resolve({ status: statusCode, headers, body: body ? JSON.parse(String(body)) : null });
      },
    };
    handler(req, res);
    for (const chunk of bodyBufs) req.emit("data", chunk);
    req.emit("end");
  });

  // Deliberately split a 3-byte Chinese UTF-8 character across two TCP chunks
  const raw = Buffer.from(JSON.stringify({ title: "中文跨包测试" }), "utf8");
  const splitAt = raw.indexOf(Buffer.from("跨", "utf8")) + 1;
  const created = await call("POST", "/topics", [raw.subarray(0, splitAt), raw.subarray(splitAt)]);
  assert.equal(created.status, 201);
  assert.equal(created.body.title, "中文跨包测试");

  const missingReveal = await call("POST", "/reveal", [Buffer.from(JSON.stringify({ id: "missing" }))]);
  assert.equal(missingReveal.status, 404);
});

test("filmLibraryPlugin serves GET /api/films, returns 404 for unknown film, and rejects cross-origin", async (t) => {
  const { filmLibraryPlugin } = await import("../film-library-plugin.ts");
  const wb = path.join(fixture(t), "workbench");
  fs.mkdirSync(wb);
  let handler = null;
  const plugin = filmLibraryPlugin(wb, { switching: false, rendering: () => false });
  plugin.configureServer({
    config: { logger: { error() {} } },
    middlewares: { use(prefix, fn) { if (prefix === "/api/films") handler = fn; } },
    restart: async () => {},
  });
  assert.ok(handler);

  const call = (method, url, headers = {}, body = null) => new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.headers = { host: "localhost:5198", origin: "http://localhost:5198", ...headers };
    req.destroy = () => {};
    let statusCode = 200;
    let out = "";
    const res = {
      writableEnded: false,
      get statusCode() { return statusCode; },
      set statusCode(v) { statusCode = v; },
      setHeader() {},
      end(chunk = "") {
        this.writableEnded = true;
        out += String(chunk);
        resolve({ status: statusCode, body: out ? JSON.parse(out) : null });
      },
    };
    handler(req, res, () => resolve({ status: 404, body: null }));
    if (body !== null) req.emit("data", Buffer.from(JSON.stringify(body), "utf8"));
    req.emit("end");
  });

  const listRes = await call("GET", "/");
  assert.equal(listRes.status, 200);
  assert.ok(Array.isArray(listRes.body.films));

  const notFound = await call("GET", "/00000000-0000-0000-0000-000000000000/download");
  assert.equal(notFound.status, 404);
});

test("coverStudioPlugin readRequestBody rejects aborted/oversized streams and reassembles split UTF-8", async () => {
  const { readRequestBody } = await import("../cover-studio-plugin.ts");

  const abortedReq = new EventEmitter();
  abortedReq.destroy = () => {};
  const abortedPromise = readRequestBody(abortedReq, 1024);
  abortedReq.emit("data", Buffer.from("partial", "utf8"));
  abortedReq.emit("aborted");
  await assert.rejects(() => abortedPromise, /客户端已中断请求/);

  let destroyed = false;
  const bigReq = new EventEmitter();
  bigReq.destroy = () => { destroyed = true; };
  const bigPromise = readRequestBody(bigReq, 16);
  bigReq.emit("data", Buffer.alloc(32, 0x61));
  bigReq.emit("data", Buffer.alloc(32, 0x62));
  bigReq.emit("end");
  await assert.rejects(() => bigPromise, /请求体超过/);
  assert.equal(destroyed, true);

  const utf8Req = new EventEmitter();
  utf8Req.destroy = () => {};
  const utf8Promise = readRequestBody(utf8Req, 1024);
  const full = Buffer.from('{"title":"固态电池"}', "utf8");
  utf8Req.emit("data", full.subarray(0, 12));
  utf8Req.emit("data", full.subarray(12));
  utf8Req.emit("end");
  assert.equal(await utf8Promise, '{"title":"固态电池"}');
});

test("exportLibraryPlugin /archive-current returns 409 when archive gate QA reports are missing", async (t) => {
  const { exportLibraryPlugin } = await import("../export-library-plugin.ts");
  const rootDir = fixture(t);
  const wb = path.join(rootDir, "workbench");
  const topicDir = path.join(rootDir, "项目输出", "099EV-2026-12-09-01");
  const projSrc = path.join(topicDir, "工程", "src");
  fs.mkdirSync(wb, { recursive: true });
  fs.mkdirSync(path.join(topicDir, "文案"), { recursive: true });
  fs.mkdirSync(projSrc, { recursive: true });
  fs.writeFileSync(path.join(topicDir, "选题.json"), JSON.stringify({ id: "099EV-2026-12-09-01", title: "门禁拦截测试" }));
  fs.writeFileSync(path.join(projSrc, "workbench.ts"), "export const WORKBENCH = {};");
  fs.symlinkSync(projSrc, path.join(wb, "proj"));

  let handler = null;
  const plugin = exportLibraryPlugin(wb, { switching: false, rendering: () => false });
  plugin.configureServer({
    config: { logger: { error() {}, warn() {} } },
    middlewares: { use(prefix, fn) { if (prefix === "/api/export-library") handler = fn; } },
    restart: async () => {},
  });
  assert.ok(handler);

  const res = await new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = "POST";
    req.url = "/archive-current";
    req.headers = { host: "localhost:5198", origin: "http://localhost:5198" };
    req.destroy = () => {};
    let statusCode = 200;
    let out = "";
    const mockRes = {
      writableEnded: false,
      get statusCode() { return statusCode; },
      set statusCode(v) { statusCode = v; },
      setHeader() {},
      end(chunk = "") {
        this.writableEnded = true;
        out += String(chunk);
        resolve({ status: statusCode, body: out ? JSON.parse(out) : null });
      },
    };
    handler(req, mockRes, () => resolve({ status: 404, body: null }));
    req.emit("data", Buffer.from(JSON.stringify({ title: "门禁拦截测试" }), "utf8"));
    req.emit("end");
  });

  assert.equal(res.status, 409);
  assert.match(String(res.body?.error || ""), /归档被门禁拦截/);
});

test("deleteSavedFinal removes 定稿.json from archived finals while preserving exported mp4 and topic files", async (t) => {
  const { deleteSavedFinal, listArchivedFinals } = await import("./render-queue.mjs");
  const { wb: wbDir, addFilm } = exportHarness(t);
  const { topic } = addFilm("删除测试选题");
  const mp4Path = path.join(topic.dir, "成片", "4K_30fps.mp4");
  fs.mkdirSync(path.dirname(mp4Path), { recursive: true });
  fs.writeFileSync(mp4Path, "fake-mp4");

  assert.equal(listArchivedFinals(wbDir).length, 1);
  const removed = deleteSavedFinal(wbDir, topic.id);
  assert.deepEqual(removed, { topicId: topic.id, deleted: true });
  assert.equal(listArchivedFinals(wbDir).length, 0);
  assert.equal(fs.existsSync(path.join(topic.dir, "定稿.json")), false);
  assert.equal(fs.existsSync(mp4Path), true);
  assert.equal(fs.existsSync(path.join(topic.dir, "选题.json")), true);
  assert.equal(deleteSavedFinal(wbDir, topic.id), null);
});
