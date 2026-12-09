---
name: remotion-fast-qa
description: >-
  Use this skill when building, verifying, or debugging Remotion video episodes in
  event-media-v3: fast single-browser batch still rendering, EvidenceShot coordinate
  calibration, pre-review citation consistency auditing, and clean delivery.
---

# Remotion 高速批量验帧与送审前自检手册

## 0. 写分镜前的 10 秒前置体检（杜绝后期返工与多轮打回）
1. **实拍帧数 `ffprobe` 盘点**：编码前先核查所有视频帧数与首尾是否有角标/水印/黑边，长于片段的必套 `<Sequence>` + 交叉淡入循环：
   ```bash
   for f in "项目输出/<TOPIC_ID>/工程/public/raw/"*.mp4 "项目输出/<TOPIC_ID>/工程/public/broll/"*.mp4; do
     echo "$(basename "$f"): $(ffprobe -v error -select_streams v:0 -show_entries stream=nb_frames,duration -of default=nw=1:nk=1 "$f" | tr '\n' ' ')"
   done
   ```
2. **`cueMap.ts` 关键词零漏查验**：注意 `cueMap.ts` 对齐的是 `tts_text`（数字多为中文基数词，如 `三百七十二`），所有拟用的 `cue()` 查询词先跑一次匹配确认 **`MISS = 0`** 再进 `Shot*.tsx` 编写；`CinematicHook` 传 `staticFile(...)`，`EvidenceShot` 传裸路径。
3. **局部原件裁条像素换算**：如需在看板内嵌 `manifest.json` 局部放大图，先按 `scaleRatio = 目标容器宽 / pageW` 换算 `top = 留白 - 行y * scaleRatio` 与高亮坐标，严禁凭手感估百分比。

## 1. 工程编译与无交互打包
1. 清理外置盘隐藏文件并移除无依赖 helper：
   ```bash
   find "项目输出/<TOPIC_ID>" -name "._*" -delete
   rm -rf "项目输出/<TOPIC_ID>/工程/src/helpers/camera.tsx" "项目输出/<TOPIC_ID>/工程/src/helpers/__tests__"
   ```
2. 执行全量类型检查与非交互打包：
   ```bash
   cd "项目输出/<TOPIC_ID>/工程" && npx tsc --noEmit && npx remotion bundle src/index.ts < /dev/null && find ".." -name "._*" -delete
   ```
3. **90 帧 `OUTPUT_AUDIO_OFFSET` 三探针实测**（首次更换 Remotion 版本 / 音频格式时运行）：用 `renderMedia` 导出含 `f=15,45,75` 三点脉冲音效的极小 320×180 MP4，转 48kHz f32le WAV 做互相关，实测 AAC priming 帧偏置（如 Remotion `4.0.484 / aac / 48kHz / mp4` 下为 `+2048 samples = +1.280f @30fps`）。

## 2. 单 Chromium 实例 16 秒批量渲染全片静帧
不要在循环中反复调用 `npx remotion still`（每次冷启浏览器耗时约 10s）。改用临时脚本复用单个 `@remotion/renderer` 浏览器实例，每次运行先清空 `out/qa/` 杜绝过期静帧：
- 导入 `node_modules/@remotion/renderer/dist/index.js` 中的 `openBrowser`、`selectComposition`、`renderStill`。
- `fs.rmSync(outDir, { recursive: true, force: true })` 后重建 `out/qa/`。
- 覆盖全部镜头峰值帧 + 所有 `EvidenceShot` 高亮帧 + 结尾公式/Outro 帧（约 20 帧耗时 15–20s）。

## 3. EvidenceShot 原件取证 3 步校准
1. 读取 `素材/evidence/manifest.json` 确认 `pageW`、`pageH` 与正文列宽 `focusBox.{x,w,cx}`。
2. 宽幅正文（如 arXiv `w = 1101`）确保 `EvidenceShot.tsx` 采用自适应缩放 `Math.max(1.12, (1920 * 0.85) / Math.max(680, box.w))` 并夹紧 `endCx`，防止左右裁字。
3. 核对每个 `Sequence` 的起止帧与 `cueMap.ts` 对应论点区间一致，避免口播切换主题后原件仍滞留屏幕。

## 4. 派发独立终审 Subagent 前的一键自查
1. 对照 `文案/research-dossier.json` 与 `文案/script.json` 逐项核对 `工程/src/shots/`、`素材/asset-coverage.json`、`交付包/` 中的论文编号、样本人群与机构名。
2. **送审前静态防呆扫雷**：确认无错别字（对照字幕/文案 `rg` 核对）、无缺失 `duration` 的 `<EvidenceShot>`/`<SourceCredit>`、无 `preserve-3d` 节点挂 `filter`、`Shot*` 实拍未超源视频帧数、`SourceCredit` 字符串不过长导致 `...` 截断、已清理全盘 `._*`。
3. 运行 `node workbench/scripts/cover-package.mjs --validate` 与 `node tools/qa/pre-deliver-qa.mjs "项目输出/<TOPIC_ID>"`（确认 `ok: true, blockers: []`）。
4. 仅在全量静帧时间戳晚于最后一次 `.tsx` 编辑、且肉眼逐张查完高风险帧（首尾/证据高亮/翻牌/滑杆/底栏）无遮挡无裁切后，再派发独立终审 `subagent`，争取 1 轮直过。
5. **防重复终审硬上限**：要求终审报告区分 `[P0 阻断]` 与 `[P2 建议]`，**严禁因 P2 建议返工**；终审**最多 2 轮封顶**，第 2 轮只对修过的镜头做增量复核，P0 清零即刻归档；源码零改动时严禁重复派发终审。
