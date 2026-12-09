---
description: Guardrails for event-media-v3 video production to prevent citation drift, layout overlaps, stale QA stills, and slow/hanging Remotion builds.
---

# event-media-v3 选题制作硬约束

## 1. 单一事实源（SSOT）与出处锁死
- 编写分镜 `Shot*.tsx`、`SourceCredit`、`asset-coverage.json`、`交付包/` 时，**严禁凭记忆默写论文编号（arXiv / NBER / SSRN）、样本人群、研究机构与自查清单问题**。
- 所有数字、论文 ID、样本描述与条款必须直接对照 `文案/research-dossier.json`、`文案/script.json`、`素材/evidence/manifest.json` 逐字对齐。
- 打包前必须执行一轮出处核验：核对所有 `arXiv:` / `NBER` / 样本量字符串在 `工程/src`、`素材`、`交付包` 与 `research-dossier.json` 零矛盾。
- **字幕断句与 TTS 核验口径**：`script.json` 遇英文专有名词或 `≥4` 位数字（如 `70,000 Wh`）须用句号 `。` 独立断句，保证 `narration.generated.json` 每条原始长度 `<= 22` 字；配音质检以 `review/audio_qa_report.json` 分镜 48kHz（`-16 LUFS / <= -1.0 dBTP`）为准，非必要 audition 不额外触发 `--emit-voice-full`。

## 2. 画面几何安全区与视觉底线
- **底部安全层级（1080p）**：单行字幕锁定 `bottom: 24, fontSize: 46`（占 `bottom 24–103`）；`SourceCredit` 锁定 `bottom: 114, maxWidth: 780`（占 `bottom 114–152`）；主内容卡片/公式/边框底沿必须 `bottom >= 176`（严禁压角标或压字幕）。
- **频道角标不断档**：`S01–S14` 必须全部显示右上角 `事件` 角标；未使用 `CollageStage` 的镜头（如自定义 3D 聚光开场）必须显式渲染 `<ChannelBadge name="事件" />`。
- **动效与 3D 防遮挡**：入场后禁止无限正弦抖动（必须阻尼归零定格）；3D 阶梯/分层卡片必须保证 `stepY > cardHeight` 且使用高不透明度底面防透字；`short_sentence` 结论卡纯净读屏时长必须 `>= 4.0s`。
- **CSS 3D 与多状态叠加规范**：**严禁对 `transformStyle: 'preserve-3d'` 容器直接挂 `filter` 或半透明 `opacity`**（Chromium 会扁平化并剔除 180° 背面），遮光暗罩须放在卡面内部子层；**永久禁用 `before-after-slider-scrub` 滑杆拉帘对比模板**（极易裁字/透字/错位），前后对比一律改用左右并排独立卡片（`text-column-converge` / `TornPaperCard`）；收尾字标切换时背景公式须清零退出。
- **视频防冻帧与组件时长传参**：Remotion 4.0.484 `<OffthreadVideo>` 无 `loop`，二段视频切入**必须包裹在 `<Sequence from={cutFrame}>` 内**，短素材跨越长镜头**必须使用交叉淡入循环组件**；`<EvidenceShot>`（默认 `180f`）与 `<SourceCredit>`（默认 `150f`）**必须显式传入镜头实际帧数 `duration`**，并精简来源文字防止在 `maxWidth: 780` 下截断为 `...`。
- **EvidenceShot 取证与 `staticFile` 契约**：`focusBox` 与 `highlights`（含局部放大裁条）必须依 `素材/evidence/manifest.json`（`pageW=1440`）精确换算像素，严禁凭感觉估算；`CinematicHook` 传 `staticFile(...)`，`EvidenceShot` 传裸相对路径（其内部 `PageCam` 自调 `staticFile`）；**全屏 `<EvidenceShot>` 严禁在左右两侧叠加 `position: 'absolute'` 摘要浮卡**（防压黄色高亮正文），如需中文导读仅允许顶部单行窄导读条（`height <= 68, zIndex >= 65`）或标准 Flex 左右分栏；缩放底限按 `box.w` 自适应，停留窗口须在该证据对应口播结束前退场。
- **HyperFrames 静态 Flex 优先与防裁字/防糊字铁律**：正文镜头统一使用 `assets/lib/ShotFrame.tsx`（锁死安全区与 Flex/Grid 槽位），**先排静态定格帧（Hero Frame），再挂 `VoiceReveal` 相对归零动效，严禁在主内容区手写 `position: 'absolute'; top: Npx` 堆叠卡片**；自定义 SVG 图表必须设 `overflow: 'visible'` 且右侧预留 `>= 90px` 标签安全区；文字容器严禁 `scale > 1.15` 放大拉远（需大倍率拉远时先以大字号排版再 `scale(1 -> 0.6)` 缩小保锐利）。

## 3. 工程效率与外置盘防坑
- **清理 macOS AppleDouble 残留**：每次拷贝素材、`npx remotion bundle` 刚结束、`pre-deliver-qa` 后及 `--deliver` 归档后，均须执行 `find <目录> -name "._*" -delete`（防止 Chromium 报 `EncodingError` 或工作台扫入异常归档）。
- **BGM 淡入淡出与实测音频偏移**：BGM 必须带首尾 `24f` `interpolate` 淡入淡出；`Main.tsx` `OUTPUT_AUDIO_OFFSET` 禁止拍脑袋填整数，须附带同版本 Remotion/codec/sampleRate/container 实测依据，保持浮点运算并在 `syncFrame` 末尾单次 `Math.round`；SFX 有归一化/重采样处理时必须同步更新 `FREESOUND-CREDITS.md` 的 `Edits:` 字段。
- **按需拷贝 `assets/lib/` 与 `helpers/`**：向新工程拷贝组件时，**严禁带入依赖 `three` 的 `FlatPanel.tsx` 与 `helpers/camera.tsx`**，以及依赖 `vitest` 的 `helpers/__tests__/`。
- **严禁 `ffmpeg` 直连远程 HTTPS**：内置便携版 `ffmpeg` 不带系统 CA 证书，**严禁执行 `ffmpeg -i "https://..."` 直连网络 URL**；一律先通过 `Node fetch` / `curl` / `tools/broll-fetch/fetch.mjs` 下载到本地，再由本地 `ffmpeg` 裁剪转码。
- **非交互打包**：执行 `npx remotion bundle` 时必须追加 `< /dev/null`，避免卡死在 `.gitignore (Y/n)` 交互确认。
- **高速批渲与禁止过期静帧**：多帧验证一律使用单 Chromium 实例（`@remotion/renderer` `openBrowser` + `renderStill` 循环），每次代码改动后全量清空并重渲 `工程/out/qa/`，禁止新旧静帧混存送审。
- **独立终审防重复硬红线**：终审报告必须区分 `[P0 阻断]` 与 `[P2 建议]`，仅 P0 触发返工；独立终审**最多 2 轮封顶**（第 2 轮仅对修改过的镜头做增量复核，P0 清零即强制归档，严禁第 3 轮无休止微调）；上次 `PASS` 后若 `工程/src` 零改动，严禁重复派发终审子代理。
- **工作台端口判定**：运行 `node workbench/scripts/open.mjs <工程> --deliver --no-open` 时，只要输出 `已归档 ... → 成片库`，若后续仅因 `Port 5198 is already in use` 退出，说明现有工作台已在运行且归档已生效，无需重复归档。
