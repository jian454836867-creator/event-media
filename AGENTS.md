---
description: Guardrails for event-media-v3 video production to prevent citation drift, layout overlaps, stale QA stills, and slow/hanging Remotion builds.
---

# event-media-v3 选题制作硬约束

## 1. 单一事实源（SSOT）、出处锁死与三级分镜嵌套
- 编写分镜 `Shot*.tsx`、`SourceCredit`、`asset-coverage.json`、`交付包/` 时，**严禁凭记忆默写论文编号（arXiv / NBER / SSRN）、样本人群、研究机构与自查清单问题**。
- 所有数字、论文 ID、样本描述与条款必须直接对照 `文案/research-dossier.json`、`文案/locked-evidence.json`（立项固化的种子证据，下游 `research.mjs --topic-dir` 仅增量去重追加、严禁覆写丢失）、`文案/script.json`、`素材/evidence/manifest.json` 逐字对齐；打包前核对 `工程/src`、`素材`、`交付包` 与 `research-dossier.json` 零矛盾，且 `Shot*.tsx` 实际引用的媒体文件名必须与 `asset-coverage.json` 双向对账一致（已接入 `pre-deliver-qa.mjs` 阻断门禁）。
- **三级分镜嵌套架构（幕 → 母分镜配音段 → 视觉子分镜）**：
  - 母分镜（`S01..Sxx`，`10s–28s`，严禁超 `28s`）在 `文案/script.json` 整段一气呵成合成豆包配音；`< 9s` 不拆子镜（`S01` 开场快切除外），`9s–17s` 拆 `1–2` 个子镜，`18s–28s` 拆 `2–3` 个子镜。
  - 在 `cueMap.ts` 中统一用 `splitShotByCues(parentId, from, duration, specs)` 自动吸附句间停顿气口帧切分子镜，子镜内部一律用 `scopedCue(parentId, sub.localOffset, sub.duration)` 扣除偏移帧；`withNarration()` 已解锁 `1:N` 子分镜无缝覆盖校验（旁白轨保持整段录音，镜头轨展开为独立子镜）。
  - **四类子分镜纯粹性红线**：① `evidence_video`（`3.5s–7.0s`，`S01` 特例 `1.5s–2.5s`）必须使用 `assets/lib/PureEvidenceVideo.tsx`（`children?: never` 物理禁叠任何数据卡/数字动效/遮罩，`pre-deliver-qa.mjs` 静态拦截违规 import）；② `bridge_data`（`5.5s–14.0s`）必须使用 `assets/lib/LoopingBgVideo.tsx` 低干扰过桥衬底 + 前景数据卡，禁拿人物讲话/密集字幕新闻证据原片垫底；③ `evidence_doc`（`>= 8.0s`，相邻两张硬间隔 `>= 25s`）使用 `assets/lib/EvidenceShot.tsx`；④ `mechanism_canvas`（`6.0s–14.0s`）连续最多 2 个无视频画布/原件子镜，第 3 个必须切回视频类子镜换气。
- **口播写稿人设与语感红线**：撰写口播正文与 `文案/script.json` 前必须完整遵循 `references/scriptwriter-persona.md`（实战派主理人掏心窝子复盘口吻；碎句气口、数据体感化、硬核降维比喻；严禁括号补充说明、视觉序号、“一、二、三”、`。。。` 及“总而言之/综上所述/值得注意的是/不可否认/双刃剑/赋能/抓手/闭环/在……的背景下/不仅如此/让我们拭目以待”等绝对禁用词，已接入 `pre-deliver-qa.mjs` 机审）。
- **字幕断句与 TTS 核验口径**：`script.json` 遇英文专有名词或 `≥4` 位数字（如 `70,000 Wh`）须用句号 `。` 独立断句，保证 `narration.generated.json` 单条字幕等效视觉宽 `<= 22` 字（CJK 计 `1`、ASCII 计 `0.55`，由 `pre-deliver-qa.mjs` 机审阻断）；配音质检以 `review/audio_qa_report.json` 分镜 48kHz（`-16 LUFS / <= -1.0 dBTP`）为准，非必要 audition 不额外触发 `--emit-voice-full`。

## 2. 画面几何安全区与视觉底线
- **底部安全层级（1080p）**：单行字幕锁定 `bottom: 24, fontSize: 46`（占 `bottom 24–103`）；`SourceCredit` 锁定 `bottom: 114, maxWidth: 780`（占 `bottom 114–152`，内置 `750px..780px` 自适应微缩至 `17px` 与预览红框告警，静态超 `780px` 由 `pre-deliver-qa.mjs` 直接阻断）；主内容卡片/公式/边框底沿必须 `bottom >= 176`（严禁压角标或压字幕）。
- **频道角标不断档**：`S01–Sxx` 全片所有镜头/子分镜必须全部显示右上角 `事件` 角标；未使用 `CollageStage` / `PureEvidenceVideo` / `EvidenceShot` 的镜头必须显式渲染 `<ChannelBadge name="事件" />`。
- **动效与 3D 防遮挡**：入场后禁止无限正弦抖动（必须阻尼归零定格）；3D 阶梯/分层卡片必须保证 `stepY > cardHeight` 且使用高不透明度底面防透字；`short_sentence` 结论卡纯净读屏时长必须 `>= 4.0s`。
- **CSS 3D 与多状态叠加规范**：**严禁对 `transformStyle: 'preserve-3d'` 容器直接挂 `filter` 或半透明 `opacity`**（Chromium 会扁平化并剔除 180° 背面），遮光暗罩须放在卡面内部子层；**永久禁用 `before-after-slider-scrub` 滑杆拉帘对比模板**（极易裁字/透字/错位），前后对比一律改用左右并排独立卡片（`text-column-converge` / `TornPaperCard`）；收尾字标切换时背景公式须清零退出。
- **视频防冻帧与组件时长传参**：Remotion 4.0.484 `<OffthreadVideo>` 无 `loop`，二段视频切入**必须包裹在 `<Sequence from={cutFrame}>` 内**，短素材跨越长镜头**一律复用 `assets/lib/LoopingBgVideo.tsx`（按 `playable = clipDurationInFrames - startFrom` 交叉淡化续播），严禁手搓 `LoopingVideo`**；`<EvidenceShot>`（默认 `240f`）与 `<SourceCredit>`（默认 `150f`）**必须显式传入子分镜实际帧数 `duration`**。
- **EvidenceShot 取证与 `staticFile` 契约**：`focusBox` 与 `highlights` 必须直接采用 `素材/evidence/manifest.json`（`pageW=1440`）输出的 `anchorBoxes` 词/行级精确坐标与 `bgLuminance`，严禁凭感觉估算；`CinematicHook` 传 `staticFile(...)`，`EvidenceShot` / `PureEvidenceVideo` / `LoopingBgVideo` 内部均幂等解析相对路径；**全屏 `<EvidenceShot>` 严禁在左右两侧叠加 `position: 'absolute'` 摘要浮卡**；`EvidenceShot.tsx` 已内置多锚点纵向跟摇、明暗底色双模笔触与末条高亮 `<= duration - dur - 16` 尾部退场安全夹紧。
- **HyperFrames 静态 Flex 优先与防裁字/防糊字铁律**：`bridge_data` / `mechanism_canvas` 正文镜头统一使用 `assets/lib/ShotFrame.tsx`（锁死安全区与 Flex/Grid 槽位），**先排静态定格帧（Hero Frame），再挂 `VoiceReveal` 相对归零动效，严禁在主内容区手写 `position: 'absolute'; top: Npx` 堆叠卡片**；自定义 SVG 图表必须设 `overflow: 'visible'` 且右侧预留 `>= 90px` 标签安全区；文字容器严禁 `scale > 1.15` 放大拉远。

## 3. 工程效率、内置硬盘唯一定位与沙盒联网边界
- **内置硬盘唯一底座（无冷热存储分层）**：所有底座源码、组件、工具、依赖、本地缓存与 `项目输出/` 唯一口径全部固定在内置 APFS SSD `/Users/mr-jian/event-media-v3`（已废除冷热存储分层与外置硬盘挂载）；单集 `工程/` 永不安装独立 `node_modules`，统一通过 `verify-episode.mjs` 映射内置盘 `/Users/mr-jian/event-media-v3/workbench/node_modules` 完成类型检查与打包抽帧。
- **联网工序白名单与快速失败码 `78`**：凡调用 `tools/paper-research/research.mjs`、`tools/evidence-capture/capture.mjs`、`tools/broll-fetch/fetch.mjs`、`tools/doubao-tts/tts_doubao_engine.py`、`assets/scripts/sfx-source.py`（`search` / `get` 联网子命令，不含纯离线 `vault`），**首次执行即显式开启联网权限**，严禁先在离线沙盒盲跑再重试；常规流水线**废除独立的 `--test-connection` 探测步**；其余本地工序（`prepare.mjs`、`build-cues`、`verify-episode`、`sample-stills`、`pre-deliver-qa`）一律纯离线运行。
- **严禁裸跑 `npx tsc` / `npx remotion`**：统一执行 `node tools/qa/verify-episode.mjs --topic "<选题目录>"`（内置映射 `workbench/node_modules` 跑 `tsc --noEmit`、校验 `narration.workbench.ts` 母版哈希、`cue()`/`scopedCue()` 零漏词阻断门禁、可选 `--bundle` 打包检查、清理 `._*`），或先 `. scripts/local/env.sh` 注入内置盘 `workbench/node_modules/.bin`。
- **自动清理元数据残留**：`tools/qa/pre-deliver-qa.mjs`、`tools/qa/verify-episode.mjs` 与 `workbench/scripts/film-delivery.mjs` 已内置 `purgeJunkFiles()` 递归清除 `._*` 与 `.DS_Store`。
- **BGM 淡入淡出与实测音频偏移**：BGM 必须带首尾 `24f` `interpolate` 淡入淡出；`Main.tsx` `OUTPUT_AUDIO_OFFSET` 禁止拍脑袋填整数；SFX 有归一化/重采样处理时必须同步更新 `FREESOUND-CREDITS.md` 的 `Edits:` 字段。
- **一键初始化工程与白名单 `assets/lib/`**：阶段 5 统一运行 `node workbench/scripts/init-episode.mjs "项目输出/<编号>"` 生成零 `node_modules` 骨架并自动按白名单拷贝 `assets/lib/`（自动剔除依赖 `three` 的 `FlatPanel.tsx` / `helpers/camera.tsx` 与依赖 `vitest` 的 `helpers/__tests__/`）；随时可用 `node tools/qa/episode-status.mjs "项目输出/<编号>"` 诊断断点进度。
- **严禁 `ffmpeg` 直连远程 HTTPS**：一律先通过 `Node fetch` / `curl` / `tools/broll-fetch/fetch.mjs` 下载到本地，再由本地 `ffmpeg` 裁剪转码。
- **高速批渲与 3D 翻转采样红线**：多帧验证统一使用单 Chromium 实例（`verify-episode.mjs` 或 `sample-stills.mjs`，每次自动清空并重渲 `工程/out/qa/`）；3D 翻转镜头统一采样 `0.7 * dur` 立体斜态，**严禁踩 `0.5 * dur`（`rotY = 90°` 侧立不可见死点）**。
- **独立终审防重复硬红线**：终审报告必须区分 `[P0 阻断]` 与 `[P2 建议]`，仅 P0 触发返工；独立终审**最多 2 轮封顶**（第 2 轮仅对修改过的镜头做增量复核，P0 清零即强制归档）；上次 `PASS` 后若 `工程/src` 零改动，严禁重复派发终审子代理。
- **无头归档与前置 QA 硬联动**：运行 `node workbench/scripts/open.mjs <工程> --deliver --no-open --title "<选题名称>"` 时，脚本通过 `tools/qa/archive-gate.mjs` 自动校验三凭证：① `文案/review/pre-deliver-qa.json`（`ok: true` 且晚于源码及 `script.json`/`research-dossier.json`/`locked-evidence.json`/`asset-coverage.json`/`交付包/package.json`）、② `文案/review/verify-episode.json`（`ok: true`、未跳过静帧即禁 `--no-stills`、晚于源码）、③ `文案/review/final-review.json`（`verdict: "PASS"`、`p0Count: 0`、晚于源码；应急可用 `--skip-qa`），归档并刷新索引后直接以退出码 `0` 结束，不再拉起 dev server 或触发 5198 端口冲突。
