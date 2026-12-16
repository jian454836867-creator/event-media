# Shotcraft 旁白、字幕和背景音乐

这条流程接收已审校的剧本和豆包批量音频。工作台加载成品素材，配音生成仍在独立命令行完成。

## 批量配音与生成时间轴

先按[当期热词审校](../doubao-tts/README.md#按期审音与热词表)定稿。再从仓库根目录运行：

```sh
. scripts/local/env.sh
python3 tools/doubao-tts/tts_doubao_engine.py \
  --episode-dir /path/to/episode \
  --shotcraft-project /path/to/film
```

合成基准语速与帧率由 `tools/shared/script-lint-rules.json -> defaultContractLock` 只读死锁为 `1.05×`（`speed_pct = 5`、`fps = 30`、`outroHoldSec = 2.0`，已废除 CLI 覆盖与豁免参数）。引擎核对完成记录后，将最终 WAV 放进成片工程的 `public/narration/`，把 `narration.generated.json` 和 `narration.workbench.ts` 放进 `src/`。已经完成配音的分期可用 `node tools/narration/prepare.mjs /path/to/episode /path/to/film 30` 重新生成清单。没有完成记录的旧批次可先用原配置加 `--cache-only` 运行批量入口。

清单的 `shots` 提供锁定的 `id`、`from` 和 `duration`。按实际 WAV 长度和音频间隔计算后，只在输出时换算成目标帧率。段间停顿算入下一镜头，旁白与字幕从该段实际开口的位置开始。字幕显示定稿原字，匹配时间时才应用热词读音和数字读法。清单的 `estimated` 记录豆包时间缺失且使用估算词轴的镜头，需复核这些字幕。

## 导入与渲染

按 `shots` 的锁定帧位制作 Remotion 镜头，现有组件和编排方式照常使用。在成片工程的 `src/workbench.ts` 中用适配器组装清单：

```ts
import narrationPlan from "./narration.generated.json";
import { withNarration } from "./narration.workbench";
import { CaptionUnit } from "./CaptionUnit";

// existingFilm 用 narrationPlan 的 shots/fps/total，保留既有镜头组件和音效。
export const WORKBENCH = withNarration(existingFilm, narrationPlan, CaptionUnit);
```

`CaptionUnit` 是该工程已有或自定义的 React 字幕组件，接收 `text` 和 `duration`。适配器验证全部镜头的 ID、起止帧、帧率和全长。它用自动生成的旁白字幕替换原字幕清单，原背景音乐和音效照常导入。需要另外保留的画面文字可放在独立的叠加层。背景音乐请在清单的 `bgm` 中声明，旁白请通过适配器加入一次。新流程的成片从工作台导出。

```sh
node workbench/scripts/open.mjs /path/to/film --deliver
```

预览和导出共用一条由旁白波形计算的背景音乐降音曲线。旁白响起时压低 BGM，停顿时逐步恢复，旁白和音效继续用各自的音量。采用 60 ms 起音、650 ms 恢复的侧链压缩参数，在跨幕 `0.9s` 换挡与句末 `[beat]` 停顿处自然托起配乐呼吸，以逐帧音量曲线适配现有 Remotion。复制工程时一起保留 JSON 引用的 WAV 及 BGM 文件。

生成前会探测 WAV 的编码、实际时长和完整性，并核对其与审校通过的合成记录是否一致。工作台导出前会复查旁白和参与自动降音的背景音乐，缺失或音轨不可读时会指出相关文件。

本机环境脚本优先加载项目内的 FFmpeg / FFprobe 9.1。用同一环境运行旧版 FFmpeg 混音脚本时可使用原生 `sidechaincompress` 和 `alimiter`。工作台继续用同一条降音曲线做预览和导出。
