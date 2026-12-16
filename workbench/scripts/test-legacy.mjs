import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import ts from "typescript";

const wb = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(wb, "../demos/_legacy/manifest.json"), "utf8"));
const oldProject = {
  name: "Saved before the October library update", fps: 30, width: 1920, height: 1080,
  tracks: [{ id: "old-track", name: "My edited shots", clips: manifest.cards.map((card, i) => ({
    id: `old-${i}`, cardId: `demo:${card.stem}`, start: i * 20 + 7, duration: card.duration + 11,
    inOffset: 3, speed: 0.75, opacity: 0.8, scale: 1.1, x: 12, y: -4,
    props: { custom: "preserve my edits" }, label: `My ${card.stem}`,
  })) }],
};

// Evaluate the actual TS registry/store/composition with the project's compiler.
// Aliases use the same virtual paths as Vite/webpack; only browser storage and
// events are stubbed. No source-module mocks or install-time Git history needed.
const cache = new Map();
const storage = new Map([["shotcraft-workbench-project-v1", JSON.stringify(oldProject)]]);
let save;
const windowStub = { location: { search: "" }, addEventListener() {} };
const documentStub = {
  addEventListener() {},
  createElement() {
    return {
      getContext() {
        return { font: "", measureText: (s) => ({ width: String(s ?? "").length * 12 }) };
      },
    };
  },
};
const ASSET_EXT_RE = /\.(?:mp4|webm|mov|png|jpe?g|gif|svg|webp|ttf|otf|woff2?|mp3|wav)$/i;
const localStorageStub = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) };
const load = filename => {
  if (cache.has(filename)) return cache.get(filename).exports;
  const mod = { exports: {} };
  cache.set(filename, mod);
  if (filename.endsWith(".json")) {
    mod.exports = JSON.parse(fs.readFileSync(filename, "utf8"));
    return mod.exports;
  }
  const require = createRequire(filename);
  const resolve = spec => {
    if (spec.startsWith("@demos/")) return path.join(wb, "demosrc", spec.slice(7));
    if (spec.startsWith("@lib/")) return path.join(wb, "libsrc", spec.slice(5));
    if (spec.startsWith("@proj/")) return path.join(wb, "proj-stub", spec.slice(6));
    if (spec.startsWith(".")) return path.resolve(path.dirname(filename), spec);
    return null;
  };
  const localRequire = spec => {
    if (spec === "./projMeta") return { PROJ_LIBRARY_ID: null };
    if (spec.endsWith(".css")) return {};
    if (ASSET_EXT_RE.test(spec)) return spec;
    const base = resolve(spec);
    if (!base) return require(spec);
    const file = [
      base,
      base + ".ts",
      base + ".tsx",
      base + ".json",
      path.join(base, "index.ts"),
      path.join(base, "index.tsx"),
    ].find(f => fs.existsSync(f) && fs.statSync(f).isFile());
    if (!file) throw new Error(`Cannot resolve ${spec} from ${filename}`);
    return load(file);
  };
  const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  new Function("require", "module", "exports", "window", "document", "localStorage", "setTimeout", "clearTimeout", code)(
    localRequire, mod, mod.exports, windowStub, documentStub, localStorageStub,
    callback => { save = callback; return 1; }, () => {},
  );
  return mod.exports;
};

const { CARD_LIST, CARDS } = load(path.join(wb, "src/cards/registry.ts"));
const { buildCardRegistry } = load(path.join(wb, "src/cards/buildRegistry.ts"));
const { useStore } = load(path.join(wb, "src/store.ts"));
const { MainComposition } = load(path.join(wb, "src/preview/Composition.tsx"));

const { canPlaceClip } = load(path.join(wb, "src/track-policy.ts"));
const clipsById = (project) => project.tracks.flatMap(track => track.clips)
  .sort((a, b) => a.id.localeCompare(b.id));

function assertTypedMigration(actual, before) {
  assert.deepEqual(clipsById(actual), clipsById(before));
  assert.ok(actual.tracks.every(track => track.kind && track.clips.every(clip => canPlaceClip(track, clip))));
}

test("all 183 historical card IDs resolve, without returning to the motion library", () => {
  assert.equal(manifest.cards.length, 183);
  assert.equal(new Set(manifest.cards.map(c => c.stem)).size, 183);
  const visible = new Set(CARD_LIST.map(c => c.id));
  for (const card of manifest.cards) {
    const id = `demo:${card.stem}`;
    assert.equal(CARDS[id].durationInFrames, card.duration);
    assert.equal(CARDS[id].nameEn, card.nameEn);
    assert.ok(card.nameEn);
    assert.equal(typeof CARDS[id].component, "function");
    assert.ok(!visible.has(id), `${id} must not be offered for new projects`);
  }
  assert.equal(CARD_LIST.filter(c => c.id.startsWith("demo:")).length, 0);
  assert.ok(CARDS["demo:HitCounter"], "retired demos remain resolvable in CARDS");
  assert.ok(!visible.has("demo:BeforeAfterSliderScrub"), "disabled before-after-slider-scrub must stay excluded");
  assert.equal(CARDS["demo:CounterConfetti"].durationInFrames, 138);
});

test("old localStorage saves retain every clip and all timing/transform/property edits", () => {
  assertTypedMigration(useStore.getState().project, oldProject);
  assert.equal(storage.get("shotcraft-workbench-project-v1"), JSON.stringify(oldProject));
});

test("JSON import, undo and saving preserve retired clips without substitution", () => {
  const imported = JSON.parse(JSON.stringify(oldProject));
  imported.name = "Imported old project";
  imported.tracks[0].clips[0].speed = 1.25;
  useStore.getState().setProject(imported);
  assertTypedMigration(useStore.getState().project, imported);
  save();
  assertTypedMigration(JSON.parse(storage.get("shotcraft-workbench-project-v1")), imported);
  useStore.getState().undo();
  assertTypedMigration(useStore.getState().project, oldProject);
});

test("the shared preview/export composition renders every retired clip instead of dropping it", () => {
  const sequences = MainComposition({ project: oldProject }).props.children.flat();
  assert.equal(sequences.length, 183);
  sequences.forEach((sequence, i) => {
    assert.ok(sequence, oldProject.tracks[0].clips[i].cardId);
    assert.equal(sequence.props.from, oldProject.tracks[0].clips[i].start);
    assert.equal(sequence.props.durationInFrames, oldProject.tracks[0].clips[i].duration);
  });

  // Execute every retired card component via React renderToStaticMarkup to verify zero runtime crashes
  const wbRequire = createRequire(path.join(wb, "package.json"));
  const React = wbRequire("react");
  const { renderToStaticMarkup } = wbRequire("react-dom/server");
  const realRemotion = wbRequire("remotion");
  const renderCache = new Map();
  const loadForRender = (filename) => {
    if (renderCache.has(filename)) return renderCache.get(filename).exports;
    const mod = { exports: {} };
    renderCache.set(filename, mod);
    if (filename.endsWith(".json")) {
      mod.exports = JSON.parse(fs.readFileSync(filename, "utf8"));
      return mod.exports;
    }
    const req = createRequire(filename);
    const localReq = (spec) => {
      if (spec.endsWith(".css")) return {};
      if (ASSET_EXT_RE.test(spec)) return spec;
      if (spec === "@remotion/motion-blur") {
        const Passthrough = ({ children }) => React.createElement(React.Fragment, null, children);
        return { Trail: Passthrough, CameraMotionBlur: Passthrough, Loop: Passthrough };
      }
      if (spec === "remotion") {
        return {
          ...realRemotion,
          useCurrentFrame: () => 15,
          useVideoConfig: () => ({ fps: 30, width: 1920, height: 1080, durationInFrames: 90, id: "legacy-test" }),
          AbsoluteFill: ({ children, style, ...rest }) => React.createElement("div", { style, ...rest }, children),
          Sequence: ({ children }) => React.createElement(React.Fragment, null, children),
          Freeze: ({ children }) => React.createElement(React.Fragment, null, children),
          Img: ({ src, ...rest }) => React.createElement("img", { src, ...rest }),
          Audio: () => null,
          Video: () => null,
          OffthreadVideo: () => null,
          staticFile: (p) => `/public/${p}`,
          delayRender: () => 1,
          continueRender: () => {},
          getRemotionEnvironment: () => ({ isRendering: false, isStudio: false }),
        };
      }
      if (spec.startsWith("@demos/")) return loadForRender(resolveFile(path.join(wb, "demosrc", spec.slice(7)), filename));
      if (spec.startsWith(".")) return loadForRender(resolveFile(path.resolve(path.dirname(filename), spec), filename));
      return req(spec);
    };
    const resolveFile = (base, from) => {
      const f = [base, base + ".ts", base + ".tsx", base + ".json"].find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
      if (!f) throw new Error(`Cannot resolve ${base} from ${from}`);
      return f;
    };
    const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    new Function("require", "module", "exports", "window", "document", code)(
      localReq, mod, mod.exports, windowStub, documentStub,
    );
    return mod.exports;
  };
  let rendered = 0;
  for (const card of manifest.cards) {
    const file = path.join(wb, "demosrc/_legacy", card.path + ".tsx");
    const mod = loadForRender(file);
    const Comp = mod[card.stem];
    assert.equal(typeof Comp, "function", `missing exported component ${card.stem}`);
    const html = renderToStaticMarkup(React.createElement(Comp, {}));
    assert.ok(typeof html === "string" && html.length > 0, `empty render for ${card.stem}`);
    rendered++;
  }
  assert.equal(rendered, 183);
});

test("current definitions take precedence over compatibility IDs and duplicates", () => {
  const current = CARDS["demo:HitCounter"];
  const old = { ...CARDS["demo:CounterConfetti"], id: current.id };
  const registry = buildCardRegistry([current, old], [old, CARDS["demo:CounterConfetti"]]);
  assert.deepEqual(registry.cardList, [current]);
  assert.equal(registry.cards[current.id], current);
  assert.equal(registry.cards["demo:CounterConfetti"], CARDS["demo:CounterConfetti"]);
});

test("snapshot imports resolve locally and legacy textures use an isolated namespace", () => {
  const legacyDir = path.join(wb, "demosrc/_legacy");
  for (const card of manifest.cards) {
    const file = path.join(legacyDir, card.path + ".tsx");
    const src = fs.readFileSync(file, "utf8");
    assert.ok(!src.includes("textures/live/"), `${card.stem} must not read linked/new textures`);
    for (const match of src.matchAll(/from\s*['"]([^'"]+)['"]/g)) {
      if (!match[1].startsWith(".")) continue;
      const base = path.resolve(path.dirname(file), match[1]);
      assert.ok([base, base + ".ts", base + ".tsx", base + ".json"].some(f => fs.existsSync(f)), `${card.stem}: ${match[1]}`);
    }
  }
  const assets = path.join(wb, "public/legacy-textures");
  assert.equal(fs.realpathSync(assets), fs.realpathSync(path.join(legacyDir, "_textures")));
  assert.ok(fs.existsSync(path.join(assets, "agent-stream.jpg")));
  assert.ok(!fs.readFileSync(path.join(wb, "src/mediaManifest.ts"), "utf8").includes("legacy-textures/"));
});


test("clip placement rejects mismatched tracks without writing history", () => {
  const store = useStore.getState();
  store.addTrack("sfx");
  store.addTrack("sfx");
  store.addTrack("caption");
  store.addTrack("transition");
  const { project, past } = useStore.getState();
  const shot = project.tracks.find(track => track.kind === "shot");
  const caption = project.tracks.find(track => track.kind === "caption");
  const transition = project.tracks.find(track => track.kind === "transition");
  const [sfx, secondSfx] = project.tracks.filter(track => track.kind === "sfx");
  const sound = { props: { file: "audio/test.wav" } };

  for (const invalid of [shot, caption, transition]) {
    store.addClip("audio-clip", invalid.id, 50, sound);
    assert.equal(useStore.getState().project, project);
    assert.equal(useStore.getState().past, past);
  }
  store.addClip("audio-clip", sfx.id, 50, sound);
  const id = useStore.getState().selectedClipId;
  assert.ok(id);
  assert.equal(store.moveClipToTrack(id, transition.id), false);
  assert.ok(useStore.getState().project.tracks.find(track => track.id === sfx.id).clips.some(clip => clip.id === id));
  assert.equal(store.moveClipToTrack(id, secondSfx.id), true);
  assert.equal(useStore.getState().project.tracks.find(track => track.id === secondSfx.id).clips.find(clip => clip.id === id).start, 50);
});

test("shots and captions accept shared boundaries but reject new same-lane overlaps", () => {
  const store = useStore.getState();
  const { snapToLane } = load(path.join(wb, "src/track-policy.ts"));
  for (const [kind, cardId] of [["shot", "video-clip"], ["caption", "inkpress-caption"]]) {
    store.addTrack(kind);
    const lane = useStore.getState().project.tracks[0].id;
    store.addClip(cardId, lane, 10, { duration: 20 });
    const first = useStore.getState().selectedClipId;
    const before = useStore.getState();
    const firstClip = before.project.tracks[0].clips[0];
    const boundary = firstClip.start + firstClip.duration;
    assert.equal(snapToLane(before.project.tracks[0], { start: boundary - 1, duration: firstClip.duration }, 3), boundary);
    store.addClip(cardId, lane, boundary - 1, { duration: 20 });
    assert.equal(useStore.getState().project, before.project);
    store.addClip(cardId, lane, boundary, { duration: 20 });
    const second = useStore.getState().selectedClipId;
    const adjacent = useStore.getState();
    assert.equal(adjacent.project.tracks[0].clips.length, 2);
    assert.equal(store.moveClipToTrack(second, lane, boundary - 1), false);
    store.updateClip(first, { duration: firstClip.duration + 1 });
    store.duplicateClip(first);
    assert.equal(useStore.getState().project, adjacent.project);
    assert.equal(useStore.getState().past, adjacent.past);
  }
});

test("colliding SFX reuse a free lane or create one without shifting frames", () => {
  const store = useStore.getState();
  store.setProject({ ...store.project, tracks: [] });
  store.addTrack("sfx");
  const first = useStore.getState().project.tracks[0].id;
  store.addTrack("sfx");
  const free = useStore.getState().project.tracks[0].id;
  const sound = { props: { file: "audio/test.wav" }, duration: 30 };
  store.addClip("audio-clip", first, 40, sound);
  store.addClip("audio-clip", first, 42, sound);
  let tracks = useStore.getState().project.tracks;
  assert.equal(tracks.length, 2);
  assert.equal(tracks.find((track) => track.id === free).clips[0].start, 42);
  store.addClip("audio-clip", first, 84, sound);
  const moving = useStore.getState().selectedClipId;
  assert.equal(store.moveClipToTrack(moving, first, 43), true);
  tracks = useStore.getState().project.tracks;
  assert.equal(tracks.length, 3);
  assert.equal(tracks.find((track) => track.id !== first && track.id !== free).clips[0].start, 43);
  store.undo();
  tracks = useStore.getState().project.tracks;
  assert.equal(tracks.length, 2);
  assert.equal(tracks.find((track) => track.id === first).clips.find((clip) => clip.id === moving).start, 84);
});

test("rollSubShotBoundary atomically slides shared boundary within same parent shot and rejects cross-parent", () => {
  const store = useStore.getState();
  store.setProject({
    ...store.project,
    tracks: [
      {
        id: "t_shot",
        kind: "shot",
        name: "镜头",
        clips: [
          { id: "c_a", cardId: "video-clip", parentId: "S04", shotRole: "evidence_video", start: 0, duration: 150, inOffset: 0, speed: 1, opacity: 1, scale: 1, x: 0, y: 0, props: {} },
          { id: "c_b", cardId: "video-clip", parentId: "S04", shotRole: "bridge_data", start: 150, duration: 270, inOffset: 0, speed: 1, opacity: 1, scale: 1, x: 0, y: 0, props: {} },
          { id: "c_c", cardId: "video-clip", parentId: "S05", shotRole: "evidence_doc", start: 420, duration: 240, inOffset: 0, speed: 1, opacity: 1, scale: 1, x: 0, y: 0, props: {} },
        ],
      },
    ],
  });
  assert.equal(store.rollSubShotBoundary("c_a", "c_b", 30), true);
  const [a, b] = useStore.getState().project.tracks[0].clips;
  assert.equal(a.duration, 180);
  assert.equal(b.start, 180);
  assert.equal(b.duration, 240);
  assert.equal(a.duration + b.duration, 420);
  // 跨母分镜（S04 vs S05）必须拒绝联动
  assert.equal(store.rollSubShotBoundary("c_b", "c_c", 15), false);
});

test("rollSubShotBoundary supports bidirectional left/right rolling on imported scene sub-shots without polluting undo stack", () => {
  const store = useStore.getState();
  store.setProject({
    ...store.project,
    tracks: [
      {
        id: "t_scene",
        kind: "shot",
        name: "镜头",
        clips: [
          { id: "sub_a", cardId: "proj:shot:S04A", parentId: "S04", shotRole: "evidence_video", start: 0, duration: 150, inOffset: 0, speed: 1, opacity: 1, scale: 1, x: 0, y: 0, props: {} },
          { id: "sub_b", cardId: "proj:shot:S04B", parentId: "S04", shotRole: "bridge_data", start: 150, duration: 270, inOffset: 0, speed: 1, opacity: 1, scale: 1, x: 0, y: 0, props: {} },
          { id: "sub_c", cardId: "proj:shot:S05A", parentId: "S05", shotRole: "evidence_doc", start: 420, duration: 240, inOffset: 0, speed: 1, opacity: 1, scale: 1, x: 0, y: 0, props: {} },
        ],
      },
    ],
  });
  const pastBefore = useStore.getState().past.length;
  // 左移（deltaFrames = -15）：导入态 inOffset=0 必须成功且不锁死
  assert.equal(store.rollSubShotBoundary("sub_a", "sub_b", -15), true);
  let [a, b] = useStore.getState().project.tracks[0].clips;
  assert.equal(a.duration, 135);
  assert.equal(b.start, 135);
  assert.equal(b.duration, 285);
  assert.equal(b.inOffset, -15);
  assert.equal(a.duration + b.duration, 420);
  assert.equal(useStore.getState().past.length, pastBefore + 1);

  // 右移（deltaFrames = +15）：恢复切点且母分镜总长恒定
  assert.equal(store.rollSubShotBoundary("sub_a", "sub_b", 15), true);
  [a, b] = useStore.getState().project.tracks[0].clips;
  assert.equal(a.duration, 150);
  assert.equal(b.start, 150);
  assert.equal(b.duration, 270);
  assert.equal(b.inOffset, 0);
  assert.equal(a.duration + b.duration, 420);

  // 失败的联动（跨母分镜）绝不污染 past 撤销栈
  const pastBeforeFail = useStore.getState().past.length;
  assert.equal(store.rollSubShotBoundary("sub_b", "sub_c", -15), false);
  assert.equal(useStore.getState().past.length, pastBeforeFail);
});

test("manifestKey changes when sub-shot shotRole, parentId, or actId changes", () => {
  const { manifestKey } = load(path.join(wb, "src/cards/manifest.ts"));
  const Dummy = () => null;
  const make = (unitPatch) => ({
    name: "TestFilm",
    fps: 30,
    width: 1920,
    height: 1080,
    total: 300,
    shots: [
      { id: "S01-A", from: 0, duration: 150, component: Dummy, props: {}, ...unitPatch },
    ],
  });
  const baseKey = manifestKey(make({ parentId: "S01", shotRole: "evidence_video", actId: "A1" }));
  assert.notEqual(manifestKey(make({ parentId: "S01", shotRole: "bridge_data", actId: "A1" })), baseKey);
  assert.notEqual(manifestKey(make({ parentId: "S02", shotRole: "evidence_video", actId: "A1" })), baseKey);
  assert.notEqual(manifestKey(make({ parentId: "S01", shotRole: "evidence_video", actId: "A2" })), baseKey);
  const revA = manifestKey({ ...make({}), revision: "018ev-t3-v1", voiceover: [{ from: 0, duration: 90, src: "narration/S01-old.wav", volume: 1, label: "S01" }] });
  const revB = manifestKey({ ...make({}), revision: "018ev-t3-v1", voiceover: [{ from: 0, duration: 90, src: "narration/S01-new.wav", volume: 1, label: "S01" }] });
  assert.notEqual(revA, revB);
});

test("same-component sub-shots keep groupUnits dedup while preserving independent ClipData.sourceDuration", () => {
  const { groupUnits } = load(path.join(wb, "src/cards/manifest.ts"));
  const SharedComp = () => null;
  const manifestObj = {
    name: "SharedCompFilm",
    fps: 30,
    width: 1920,
    height: 1080,
    total: 390,
    shots: [
      { id: "S04-A", parentId: "S04", shotRole: "evidence_video", from: 0, duration: 120, component: SharedComp, props: { src: "a.mp4" } },
      { id: "S04-B", parentId: "S04", shotRole: "evidence_video", from: 120, duration: 270, component: SharedComp, props: { src: "b.mp4" } },
    ],
  };
  const grouped = groupUnits(manifestObj);
  const idA = grouped.get(manifestObj.shots[0]);
  const idB = grouped.get(manifestObj.shots[1]);
  // 严格保留 groupUnits 同组件去重为单张卡
  assert.equal(idA, idB);

  const projectImport = load(path.join(wb, "src/projectImport.ts"));
  // 通过 projectImport 内部 buildProjectFromManifest 验证导入出的 sourceDuration 各自独立
  const projectCardsMod = load(path.join(wb, "src/cards/projectCards.ts"));
  const origCardIdOfUnit = projectCardsMod.cardIdOfUnit;
  projectCardsMod.cardIdOfUnit = (u) => grouped.get(u);
  try {
    const imported = projectImport.buildProjectFromManifest(manifestObj);
    const shotTrack = imported.tracks.find((tr) => tr.kind === "shot");
    assert.ok(shotTrack);
    assert.equal(shotTrack.clips.length, 2);
    assert.equal(shotTrack.clips[0].cardId, shotTrack.clips[1].cardId);
    assert.equal(shotTrack.clips[0].sourceDuration, 120);
    assert.equal(shotTrack.clips[1].sourceDuration, 270);
  } finally {
    projectCardsMod.cardIdOfUnit = origCardIdOfUnit;
  }
});

test("trim snap targets the longest other visible track and respects bounds", () => {
  const { longestOtherTrackEnd, snapTrimDelta } = load(path.join(wb, "src/track-policy.ts"));
  const tracks = [
    { id: "shot-1", name: "镜头", kind: "shot", clips: [{ id: "s1", start: 0, duration: 600 }] },
    { id: "vo-1", name: "旁白", kind: "voiceover", clips: [{ id: "v1", start: 0, duration: 540 }] },
    { id: "bgm-1", name: "音乐", kind: "bgm", clips: [{ id: "b1", start: 0, duration: 900 }] },
    { id: "hid-1", name: "隐藏", kind: "overlay", hidden: true, clips: [{ id: "h1", start: 0, duration: 1500 }] },
  ];

  // BGM 本身最长（900），但吸附目标排除当前轨与隐藏轨，命中 shot-1 的 600
  assert.equal(longestOtherTrackEnd(tracks, "bgm-1"), 600);
  // 镜头轨排除自己后，最长的可见轨是 bgm-1（900）
  assert.equal(longestOtherTrackEnd(tracks, "shot-1"), 900);

  // 拉长右边缘接近 600（当前 end=400，rawDelta=195 -> 595，容差 10 -> 吸附到 600即 delta=200）
  assert.equal(
    snapTrimDelta({
      side: "right",
      clipStart: 0,
      clipDuration: 400,
      rawDelta: 195,
      minLeft: 0,
      maxRight: Infinity,
      minDur: 2,
      targetFrame: 600,
      tolerance: 10,
    }),
    200,
  );
  // 缩短右边缘从 900 往回拉接近 600（rawDelta=-294 -> 606，容差 10 -> 吸附到 600 即 delta=-300）
  assert.equal(
    snapTrimDelta({
      side: "right",
      clipStart: 0,
      clipDuration: 900,
      rawDelta: -294,
      minLeft: 0,
      maxRight: Infinity,
      minDur: 2,
      targetFrame: 600,
      tolerance: 10,
    }),
    -300,
  );
  // 超过容差时不吸附
  assert.equal(
    snapTrimDelta({
      side: "right",
      clipStart: 0,
      clipDuration: 400,
      rawDelta: 180,
      minLeft: 0,
      maxRight: Infinity,
      minDur: 2,
      targetFrame: 600,
      tolerance: 10,
    }),
    180,
  );
  // 受 maxRight 边界限制时，不得越界重叠下一段
  assert.equal(
    snapTrimDelta({
      side: "right",
      clipStart: 0,
      clipDuration: 400,
      rawDelta: 195,
      minLeft: 0,
      maxRight: 150,
      minDur: 2,
      targetFrame: 600,
      tolerance: 10,
    }),
    150,
  );
});

test("bgm and sfx clips link audio props across the same track by default regardless of track count", () => {
  const { useStore } = load(path.join(wb, "src/store.ts"));
  useStore.getState().setProject({
    fps: 30,
    width: 1920,
    height: 1080,
    tracks: [
      {
        id: "bgm-a",
        name: "音乐 1",
        kind: "bgm",
        clips: [
          { id: "ba1", cardId: "audio-clip", audioRole: "bgm", start: 0, duration: 300, inOffset: 0, speed: 1, x: 0, y: 0, scale: 1, opacity: 1, props: { file: "bgmlib/a.mp3", volume: 0.3, duckFloor: 0.45 } },
          { id: "ba2", cardId: "audio-clip", audioRole: "bgm", start: 300, duration: 300, inOffset: 0, speed: 1, x: 0, y: 0, scale: 1, opacity: 1, props: { file: "bgmlib/b.mp3", volume: 0.3, duckFloor: 0.45 } },
        ],
      },
      {
        id: "bgm-b",
        name: "音乐 2",
        kind: "bgm",
        clips: [
          { id: "bb1", cardId: "audio-clip", audioRole: "bgm", start: 0, duration: 300, inOffset: 0, speed: 1, x: 0, y: 0, scale: 1, opacity: 1, props: { file: "bgmlib/c.mp3", volume: 0.5, duckFloor: 0.6 } },
        ],
      },
      {
        id: "sfx-a",
        name: "音效 1",
        kind: "sfx",
        clips: [
          { id: "sa1", cardId: "audio-clip", start: 10, duration: 30, inOffset: 0, speed: 1, x: 0, y: 0, scale: 1, opacity: 1, props: { file: "sfx/hit1.mp3", volume: 0.7 } },
          { id: "sa2", cardId: "audio-clip", start: 120, duration: 30, inOffset: 0, speed: 1, x: 0, y: 0, scale: 1, opacity: 1, props: { file: "sfx/hit2.mp3", volume: 0.7 } },
        ],
      },
      {
        id: "sfx-b",
        name: "音效 2",
        kind: "sfx",
        clips: [
          { id: "sb1", cardId: "audio-clip", start: 10, duration: 30, inOffset: 0, speed: 1, x: 0, y: 0, scale: 1, opacity: 1, props: { file: "sfx/whoosh.mp3", volume: 0.9 } },
        ],
      },
    ],
  });

  // 同轨 BGM 音量、闪避与淡入淡出联动，不影响另一条 BGM 轨
  useStore.getState().updateClipProps("ba1", { volume: 0.18 });
  useStore.getState().updateClipProps("ba1", { duckFloor: 0.25 });
  useStore.getState().updateClipProps("ba1", { fadeInSec: 1.5 });
  useStore.getState().updateClipProps("ba1", { fadeOutSec: 2.0 });
  useStore.getState().updateClipProps("ba1", { file: "bgmlib/a2.mp3" });

  let tracks = useStore.getState().project.tracks;
  const bgmA = tracks.find((tr) => tr.id === "bgm-a");
  const bgmB = tracks.find((tr) => tr.id === "bgm-b");
  assert.equal(bgmA.clips[0].props.volume, 0.18);
  assert.equal(bgmA.clips[1].props.volume, 0.18);
  assert.equal(bgmA.clips[0].props.duckFloor, 0.25);
  assert.equal(bgmA.clips[1].props.duckFloor, 0.25);
  assert.equal(bgmA.clips[0].props.fadeInSec, 1.5);
  assert.equal(bgmA.clips[1].props.fadeInSec, 1.5);
  assert.equal(bgmA.clips[0].props.fadeOutSec, 2.0);
  assert.equal(bgmA.clips[1].props.fadeOutSec, 2.0);
  assert.equal(bgmA.clips[1].props.file, "bgmlib/b.mp3");
  assert.equal(bgmB.clips[0].props.volume, 0.5);
  assert.equal(bgmB.clips[0].props.duckFloor, 0.6);
  assert.equal(bgmB.clips[0].props.fadeInSec, undefined);
  assert.equal(bgmB.clips[0].props.fadeOutSec, undefined);

  // 同轨音效音量联动，不影响另一条音效轨
  useStore.getState().updateClipProps("sa1", { volume: 0.42 });
  tracks = useStore.getState().project.tracks;
  const sfxA = tracks.find((tr) => tr.id === "sfx-a");
  const sfxB = tracks.find((tr) => tr.id === "sfx-b");
  assert.equal(sfxA.clips[0].props.volume, 0.42);
  assert.equal(sfxA.clips[1].props.volume, 0.42);
  assert.equal(sfxB.clips[0].props.volume, 0.9);
});

test("computeBgmFadeGain ramps smoothly on fade-in/fade-out and supports zero fade", () => {
  const { computeBgmFadeGain } = load(path.join(wb, "src/preview/Composition.tsx"));
  // 100 帧 BGM，前 24 帧淡入，后 24 帧淡出
  assert.equal(computeBgmFadeGain(0, 100, 24, 24), 0);
  assert.equal(computeBgmFadeGain(12, 100, 24, 24), 0.5);
  assert.equal(computeBgmFadeGain(24, 100, 24, 24), 1);
  assert.equal(computeBgmFadeGain(50, 100, 24, 24), 1);
  assert.equal(computeBgmFadeGain(87, 100, 24, 24), 0.5);
  assert.equal(computeBgmFadeGain(99, 100, 24, 24), 0);
  // 关闭淡入淡出（0 帧）始终为 1
  assert.equal(computeBgmFadeGain(0, 100, 0, 0), 1);
  assert.equal(computeBgmFadeGain(99, 100, 0, 0), 1);
});
