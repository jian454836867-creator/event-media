---
name: remotion-fast-qa
description: >-
  Use this skill when building, verifying, or debugging Remotion video episodes in
  event-media-v3: fast single-browser batch still rendering, EvidenceShot coordinate
  calibration, pre-review citation consistency auditing, and clean delivery.
---

# Remotion 高速批量验帧与送审前自检手册

## 0. 写分镜前的 10 秒前置体检（杜绝后期返工与多轮打回）
1. **实拍帧数 `ffprobe` 盘点**：编码前先核查所有视频帧数与首尾是否有角标/水印/黑边，长于片段的必套 `<Sequence>` + 交叉淡入循环（优先使用仓库内置 `.local-tools/bin/ffprobe` 或 `.local-tools/ffmpeg-full/ffprobe`，并用 `find` 避免 zsh 在 `raw/` 或 `broll/` 缺目录/空目录时触发 `no matches found` 报错）：
   ```bash
   FFPROBE="$( [ -x .local-tools/bin/ffprobe ] && echo .local-tools/bin/ffprobe || command -v ffprobe )"
   for dir in "项目输出/<TOPIC_ID>/工程/public/raw" "项目输出/<TOPIC_ID>/工程/public/broll"; do
     [ -d "$dir" ] || continue
     find "$dir" -maxdepth 1 -type f -name "*.mp4" ! -name "._*" | sort | while IFS= read -r f; do
       echo "$(basename "$f"): $("$FFPROBE" -v error -select_streams v:0 -show_entries stream=nb_frames,duration -of default=nw=1:nk=1 "$f" | tr '\n' ' ')"
     done
   done
   ```
2. **`cueMap.ts` 关键词零漏查验**：注意 `cueMap.ts` 对齐的是 `tts_text`（数字多为中文基数词，如 `三百七十二`），所有拟用的 `cue()` 查询词先跑一次匹配确认 **`MISS = 0`** 再进 `Shot*.tsx` 编写；`CinematicHook` 传 `staticFile(...)`，`EvidenceShot` / `PureEvidenceVideo` / `LoopingBgVideo` 内部均幂等解析相对路径。
3. **局部原件裁条像素换算**：如需在看板内嵌 `manifest.json` 局部放大图，先按 `scaleRatio = 目标容器宽 / pageW` 换算 `top = 留白 - 行y * scaleRatio` 与高亮坐标，严禁凭手感估百分比。

## 1. 工程初始化、编译与无交互打包（零 `npx`）
1. 一键初始化零依赖 `工程/` 骨架与白名单 `src/lib/`（自动剔除 `FlatPanel.tsx`、`helpers/camera.tsx` 与 `helpers/__tests__/`）：
   ```bash
   node workbench/scripts/init-episode.mjs "项目输出/<TOPIC_ID>"
   ```
2. 执行单集统一编译与交付前门禁（直接复用底座 `workbench/node_modules/.bin/tsc`，自动落盘 `文案/review/verify-episode.json` 供归档门禁校核）+ 可选无交互打包校验（未加 `--no-stills` 时自动复用静帧阶段的同一次 bundle，不重复打包）：
   ```bash
   node tools/qa/verify-episode.mjs --topic "项目输出/<TOPIC_ID>" --bundle
   ```
3. **90 帧 `OUTPUT_AUDIO_OFFSET` 三探针实测**（首次更换 Remotion 版本 / 音频格式时运行）：用 `renderMedia` 导出含 `f=15,45,75` 三点脉冲音效的极小 320×180 MP4，转 48kHz f32le WAV 做互相关，实测 AAC priming 帧偏置（如 Remotion `4.0.484 / aac / 48kHz / mp4` 下为 `+2048 samples = +1.280f @30fps`）。

## 2. 单 Chromium 实例 16 秒批量渲染全片静帧
禁止在循环中反复冷启单帧渲染。统一运行内置脚本 `node tools/qa/sample-stills.mjs --topic "项目输出/<TOPIC_ID>" --frames ...`（或 `--spec frames.json`），其内置单浏览器实例、缺 `build/` 或源码更新时自动零依赖打包，并每次先清空 `工程/out/qa/`：
- **3D 翻转过渡采样公式（防 `rotY = 90°` 0px 死点）**：过渡态统一取 `at + Math.round(dur * 0.7)`（约 `35°` 立体斜透视），定格态取 `at + dur + 6`，**严禁取 `at + Math.round(dur * 0.5)`**。
- 覆盖全部镜头峰值帧 + 所有 `EvidenceShot` 高亮帧 + 结尾公式/Outro 帧（约 20 帧耗时 15–20s）。

## 3. EvidenceShot 原件取证 3 步校准
1. 读取 `素材/evidence/manifest.json` 确认 `pageW`、`pageH`、`focusBox.{x,w,cx}` 以及词/行级 `anchorBoxes[]`（含精确 `x/y/w/h` 与 `bgLuminance`），**直接采用 `anchorBoxes` 坐标，严禁肉眼估算行高**。
2. 宽幅正文（如 arXiv `w = 1101`）确保 `EvidenceShot.tsx` 采用自适应缩放 `Math.max(1.12, (1920 * 0.85) / Math.max(680, box.w))` 并夹紧 `endCx`，多锚点纵向跨度 `> 460px` 时自动跟摇，深底（`bgLuminance < 0.38`）自动切明暗双模笔触。
3. `EvidenceShot.tsx` 已内置尾部 `16f` 安全退场夹紧；仍须核对每个 `Sequence` 的起止帧与 `cueMap.ts` 对应论点区间一致，避免口播切换主题后原件仍滞留屏幕。

## 4. 派发独立终审 Subagent 前的一键自查
1. 对照 `文案/research-dossier.json` 与 `文案/script.json` 逐项核对 `工程/src/shots/`、`素材/asset-coverage.json`、`交付包/` 中的论文编号、样本人群与机构名。
2. **送审前静态防呆扫雷**：`pre-deliver-qa.mjs` 已自动拦截 `<EvidenceShot>`/`<SourceCredit>` 缺 `duration`、`Date.now()`/`Math.random()`/`new Date()`、`preserve-3d` 挂 `filter`/`opacity`、`manifest.json` 越界坐标、未入档案的 arXiv/DOI 编号、母分镜实测 `> 28s` 与 `SourceCredit` 超宽；调试期间可加 `--no-sheet` 跳过拼图（正常跑也已支持 mtime 智能缓存）。
3. 运行 `node workbench/scripts/cover-package.mjs --validate "项目输出/<TOPIC_ID>/交付包/package.json"` 与 `node tools/qa/pre-deliver-qa.mjs "项目输出/<TOPIC_ID>"`（确认 `ok: true, blockers: []`）。
4. 仅在全量静帧时间戳晚于最后一次 `.tsx` 编辑、且肉眼逐张查完高风险帧（首尾/证据高亮/翻牌/左右对比卡/底栏）无遮挡无裁切后，再派发独立终审 `subagent`（终审通过后须落盘 `文案/review/final-review.json` 供归档门禁核验），争取 1 轮直过。
5. **防重复终审硬上限**：要求终审报告区分 `[P0 阻断]` 与 `[P2 建议]`，**严禁因 P2 建议返工**；终审**最多 2 轮封顶**，第 2 轮只对修过的镜头做增量复核，P0 清零即刻归档；源码零改动时严禁重复派发终审。
