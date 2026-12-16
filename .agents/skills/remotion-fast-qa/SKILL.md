---
name: remotion-fast-qa
description: >-
  Use this skill when building, verifying, or debugging Remotion video episodes in
  event-media-v3: fast single-browser batch still rendering, EvidenceShot coordinate
  calibration, pre-review citation consistency auditing, and clean delivery.
---

# Remotion 高速批量验帧与交付实操手册

## 1. 写分镜前 10 秒速检
1. **实拍帧数盘点**（优先用仓库 `.local-tools/bin/ffprobe`）：
   ```bash
   FFPROBE="$( [ -x .local-tools/bin/ffprobe ] && echo .local-tools/bin/ffprobe || command -v ffprobe )"
   for dir in "项目输出/<TOPIC_ID>/工程/public/raw" "项目输出/<TOPIC_ID>/工程/public/broll"; do
     [ -d "$dir" ] || continue
     find "$dir" -maxdepth 1 -type f -name "*.mp4" ! -name "._*" | sort | while IFS= read -r f; do
       echo "$(basename "$f"): $("$FFPROBE" -v error -select_streams v:0 -show_entries stream=nb_frames,duration -of default=nw=1:nk=1 "$f" | tr '\n' ' ')"
     done
   done
   ```
2. **按需查母版 Props**：先看 `references/editorial-archetypes-index.md` 选定本集母版，再用 `node tools/docs/gen-catalog-docs.mjs --inspect CompA CompB ...` 一次读完所选组件契约与禁忌（全局 `header.title <= 26` 字；全工作流顶栏已移除 `header.subtitle`，严禁传小标题）。
   - **机制表意与语言边界**：① `IsoLayersShot` 仅限软件/协议/商业白盒分层 vs 封闭黑盒成品的抽象对比，严禁用于物理建筑、机械受力、生物解剖或崩溃因果链（改用 `FlowNodesShot`、`SplitPanelsShot` 或 20% 配额内的 `ShotFrame` 专属结构剖面 SVG）；② `FocusCalloutShot` 有原件图必传 `imageSrc`（竖长原件入横窗前先按 `~1.55:1` 无损裁出目标段落局部图防 `objectFit: cover` 裁字），无图走摘要面时必须写精炼中文核查摘要，严禁手填裸英文充当伪文档。
   - **布局探针与静态正则底线**：① 自定义 `ShotFrame` / SVG 机制图内所有文字节点字号底线 `>= 26px`（防 `HF_FONT_TOO_SMALL`）；② 曲线图母版（`DropCurveShot`/`DivergeCurveShot` 等）`yAxisLabel` 控短 `<= 4` 字（防与单位拼接顶出左安全边触发 `HF_SAFEZONE_COLLISION`）；③ 生成或手写 `Shot*.tsx` 属性对象时键名**严禁加引号**（写 `videoSrc: 'broll/...'`，勿写 `"videoSrc":`），防 `pre-deliver-qa.mjs` 正则漏检导致资产对账失败。
3. **关键产物路径速查**：
   - `工程/src/narration.generated.json`：`fps, total, shots[], chapters[], voiceover[], captions[]`
   - `工程/src/cueMap.ts`：导出 `splitShotByCues / scopedCue / beatWindow / holdWindow`
   - `素材/asset-coverage.json`：`segments[{id,parentShotId,shotRole,visualType,isEvidence,durationSec,componentFile,publicPath,sourceUrl,sourceNote}]`
   - `素材/evidence/manifest.json`：`items[{fact_id,pageW,pageH,focusBox,anchorBoxes[]}]`
4. **EvidenceShot 坐标、引文与图表真值速校**：
   - **原图首验必须在阶段 0/1 配音前完成，编码前二次复核坐标（防口播返工、空白页与 DPR 坐标偏差）**：阶段 0 `capture.mjs` 后及阶段 1 推飞书前就必须先用 `read_file` 核验全部 `evidence/Fxx.png`（剔除 `<100KB` 空白页并确保 `script.json` 口播与截图原文零矛盾）；阶段 5 写 `Shot*.tsx` 前再次复核：① 高亮区零 Cookie 横幅/登录框遮挡（若有遮挡，用 Chrome CDP `el.remove()` 清弹窗后重截并重测 DOM 坐标）；② 用 `ffprobe` 核实 PNG 实测像素与 `manifest.json` `pageW/pageH` 的 DPR 倍率（常见 2x/4x），确保 `focusBox` 完整覆盖整行锚点且左右留足安全边距不切尾字。
   - 使用 `evidence/Fxx.png` 前，核对 `research-dossier.json` 关键量化句无残缺（API 摘要为空时从核查原件回填定量 `quote`），并在 `manifest.json` 逐条检查所用 `anchorBoxes[].matchedText` 与 `y` 坐标是否落在实际数据段（警惕短数字误中页眉/出版日期，如 `"20"` 命中 `"2026"`）。
   - **严禁将远距 `focusBox` 与单行/单段 `highlights` 混用**：若高亮均落在同一小段内（跨度 `<= 460px`），必须将 `focusBox` 同步收窄/移至该段落外框，防止触发 Mode A 过度放大裁切行首字符。
   - **图表数值与引语母版零造假**：母版要求 `>= 2` 个点（如 `AxisRescaleShot`）而原件仅 1 个真值时，严禁编造占位点凑数，改用 `BarCompareShot` / `MatrixGridShot`；`QuoteCiteShot` / `VoiceprintShot` 必须逐字忠实翻译或摘录已锁入 `research-dossier.json` `quote` 的真实原话，严禁混入未入库意译金句或脱库行业常识（如未锁库的 GDP 占比、“腰斩”夸大折算）。

## 2. 实拍素材 3 步批处理
1. **批量下载与真实时长探查**：调 `tools/broll-fetch/fetch.mjs` 时，`--plan` **必须传相对 `--topic-dir` 的路径**（如 `--plan "素材/broll-plan.json"`，禁传重复前缀）。若 Node 访问 `cdn.pixabay.com` 触发 IPv6 超时，直接用 `curl -4` 将 Pixabay `medium` 1080p MP4 预取到 `~/.cache/event-media-v3/broll-raw/pixabay_<id>.mp4`，再重跑 `fetch.mjs` 走缓存完成标准化与 `manifest.json` 署名。独立下载 Wikimedia/候选片段时低并发 `<=2` 带 UA/Referer，Pixabay 排除 `animation/cartoon/illustration/vector/3d`，非交互脚本优先解析 `.local-tools/ffmpeg-full/ffmpeg` 或 `tools/shared/media-bin.mjs`；**先跑 `ffprobe -count_frames` 核实真实可解码帧数**（防容器头时长虚标或截断）。
2. **精确切分、脚本防错与全切片首帧验收**：拼接触图直接用 `ffmpeg` `tile` 滤镜（环境无 `PIL`），临时 Python 脚本优先用 heredoc `python3 - << 'PY'`（避开 `<3.12` f-string 反斜杠语法错）。出接触图筛除主持人同框/硬字幕/台标/黑边片段；**切分 WebM/OGV 必把 `-ss` 放在 `-i` 之后**，裁切铺满 `1920x1080 30fps` 后跑 `ffprobe` + `cropdetect` 并拼 **1 张全切片首帧审片图**目视确认，再写 `Shot*.tsx`。若底片用于 `LoopingBgVideo` 且自带高反差文字/表格，`darkenOpacity >= 0.90`、`blurPx >= 6`。
3. **台账与开源署名一次对齐**：
   - **`asset-coverage.json` 帧区间零估算**：必须直接导入单集 `工程/src/cueMap.ts` 的 `splitShotByCues` 实算每个子分镜的 `fromFrame / durationInFrames / durationSec`，严禁用 `parent.duration / n` 均分估算；
   - `evidence_doc` 的 `factId` / `sourceUrl` 必须直接由 `Shot*.tsx` 引用的 `evidence/Fxx.png` 文件名反推，严禁手抄错配；
   - `CinematicHook` 多切片镜头（如 `S01-A`）须在 `asset-coverage.json` 同步登记全部切片文件名（`publicPath` / `assetPath` / `file`）与完整 `sourceUrls` / `sourceCredits`；
   - 台账 `sourceUrl` 为 Wikimedia 时，`<PureEvidenceVideo source>` 必须包含 `Wikimedia`，含 `CC BY-SA` 许可时须在对应镜头（含 `bridge_data` 背景署名）及 `交付包/package.json` `disclaimer` 中同步写明完整许可号与作者。

## 3. 高效验帧闭环（防反复冷启全量抽帧）
1. **先 0 浏览器清零静态错误**：跑 `node tools/qa/verify-episode.mjs --topic "项目输出/<TOPIC_ID>" --no-stills` 秒级清零 TS 与 `cue()` 漏词（子镜关键卡用 `Math.min(c('...'), dur - 105)` 保 `>=3.5s` 读屏，收尾金句 `<= dur - 130` 保 `>=4.0s`）。
2. **首次全量抽帧（直接非沙盒，设 `NotificationTimeoutSeconds: 180`）**：
   ```bash
   node tools/qa/verify-episode.mjs --topic "项目输出/<TOPIC_ID>" --bundle
   ```
   单轮并发看完全部动效与原件静帧，**合并所有问题一次改完**。
3. **局部快验 + 收尾单次全量**：修改 1–3 个镜头后先用 `node tools/qa/sample-stills.mjs "项目输出/<TOPIC_ID>" --frames "S04-B:2464,S06-B:3860"`（~8 秒）确认，定稿后再跑 1 次全量 `--bundle` 刷新 `verify-episode.json` 与 `hf-layout-report.json`。
4. **3D 翻转、SVG 碰撞与原件目视重点**：3D 翻转采 `at + Math.round(dur * 0.7)` 避开 `0.5 * dur` 侧立死点；`HyperFramesLayoutProbe` 不查 `<svg>` 内部重叠与光栅原件裁字，目视重点核对 `DropCurveShot`、`BarCompareShot`、`FlowNodesShot`、`ChecklistPaperShot` 的标签与图形间隙、`EvidenceShot` 单行整句左右不裁字、`DivergeCurveShot` 绿升红降方向与 `yAxisLabel` 正向语义同向、`ChecklistPaperShot` 印章在 `0.7 * dur` 静帧可见且留屏 `>= 90f`（3s）；`QuoteCiteShot` 的 `speaker`/`roleTitle`/`citationTag` 同行展示须从紧控字防水平截断。

## 4. 送审前一键收尾与静态单测
- **声音时间轴越界自检**：编写 `工程/src/soundTimeline.ts` 时，每个 `syncFrame` / `offsetFrames` 必须校验 `< 对应子镜 durationInFrames`（尤其 `S01-A <= 75f` 切点声效），严禁偏移越界掉入下一镜。
- **8 平台交付包一次过清单**：① 标题上限（**主标题与 `altTitles` 同受约束**）：小红书 `20` 字、抖音/视频号/公众号/今日头条 `30` 字、B站/知乎 `40` 字、YouTube `100` 字；② **公众号必填 `summary`（摘要）与 `article`（`>= 120` 字正文）**；③ B站/YouTube `chapters` 标题映射为中文可读章节名（勿留 `act1`–`act6` 幕代号）。
- **送审收尾一键预检**：`工程/src` 下任何 `.ts/.tsx/.json`（含 `workbench.ts`）、视觉素材或核心台账改动后，统一跑 `node tools/qa/deliver-prep.mjs "项目输出/<TOPIC_ID>" --bundle` 一次刷新静帧、DOM 几何与静态 QA 主凭证 `deliver-prep.json`（纯局部快调仍可先用 `sample-stills.mjs` 或 `pre-deliver-qa.mjs --no-sheet` 诊断）。
- **改 `tools/qa/` 后的静态单测白名单（禁通配符）**：
  ```bash
  node --test tools/qa/tests/infra-guards.test.mjs tools/qa/tests/investigation-rules.test.mjs tools/qa/tests/workflow-audit-fixes.test.mjs
  ```
- **独立终审**：`deliver-prep` 全绿后派发干净上下文 Subagent 按 `references/final-review.md` 审检落盘 `文案/review/final-review.json`（仅 `[P0]` 返工；最多 2 轮全量终审，针对已修镜头的局部增量复核标 `"scope": "incremental"` 免计全量轮次），通过后无头归档。
