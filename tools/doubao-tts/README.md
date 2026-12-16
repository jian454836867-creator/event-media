# 豆包配音

合成引擎来自 `event-media-v2/core/audio/tts_doubao_engine.py`。这个目录包含豆包 3.0 请求、中文数字读法、发音词表，以及原引擎的批量剧本合成和词级对齐命令。

## 加载已合成的旁白

在工作台之外完成合成和逐字对齐。生成阶段只读锁定 1.05×（`defaultSpeedPct = 5`，以 `tools/shared/script-lint-rules.json -> defaultContractLock` 为单一事实源，已废除 CLI 与分镜级语速/音色覆盖渠道；`turn`/`climax` 按角色契约自动微缓 `-2%`，`payoff`/`bookend` 自动微缓 `-3%`）。分镜用最终音频的实际时长定起止帧。

将 WAV 放在成片工程的 `public/narration/`，在 `src/workbench.ts` 的 `WORKBENCH` 中列出已定好的旁白片段：

```ts
voiceover: [
  { from: 90, duration: 120, src: "narration/02-search.wav", volume: 1 },
],
```

`from` 和 `duration` 使用工程帧，和镜头使用同一时间基准。打开工作台后使用「导入成片」加载工程，旁白进入独立音轨，按原速度播放。工作台字幕从工程的 `captions` 清单加载。批量配音后可用[旁白时间轴工具](../narration/README.md)自动生成时间和字幕。若原 Remotion 合成也要带旁白，同样从这份时间表放置音频。移动工程时，随 JSON 复制其引用的 WAV 与其他素材。

## 配置与命令行

本机配置在同目录的 `.env`（由 Git 忽略，参考 `.env.example`）。可在 `.env` 中配置语音控制台的 `DOUBAO_API_KEY`，或使用 `VOLC_TTS_APP_ID` 和 `VOLC_TTS_ACCESS_TOKEN`。音色与基准语速由 `tools/shared/script-lint-rules.json -> defaultContractLock` 只读死锁，禁止通过命令行参数覆盖。

从项目根目录执行以下命令直接跑批量配音（常规流水线无需单独执行 `--test-connection` 探测步；首次调用直接开启联网权限即可合成并复用缓存）。需要 Python 3 和 FFmpeg（脚本自动探测本机 `.local-tools/bin/ffmpeg`）。

```sh
python3 tools/doubao-tts/tts_doubao_engine.py --episode-dir 项目输出/<选题编号>/文案
```

基准语速锁定为 `+5%`（即 1.05×），段间遵循三级换气梯度（同幕换母分镜补足至 `0.50s`、跨幕切章 `0.90s`、句内 `[beat]` `1.0–1.8s`），可选 `--emit-voice-full` 额外输出整轨试听 `voice_full.wav`。完整参数见 `python3 tools/doubao-tts/tts_doubao_engine.py --help`。

## 按期审音与热词表

每期有独立目录，里面放定稿 `script.json`。例如下面一段的字幕保留原字，送给豆包的读音由热词表处理。

```json
{
  "segments": [
    {"id": "S01", "display_text": "单于率队出发。", "tts_text": "单于率队出发。"}
  ]
}
```

1. 从项目根目录运行 `node tools/doubao-tts/hotwords.mjs scan <本期目录>`。生成当期 `pronunciation.json`，记录全局词表命中、规则候选、镜头 ID 和原句。规则扫描可提示常见易错字和英文词，审校者仍须逐段核对人名、地名、多音字、专业名词和缩写。
2. 逐段审校口播后，在 `entries` 记录需修正的 `term`、`spoken`、原因 `reason` 和镜头 `shot_id`。确认可直读的候选放到 `cleared_terms`，可以记录形如 `{"term":"某词","reason":"读音已确认"}` 的说明。记录实际审校人 `audited_by`（`codex`、`human` 或兼容 v2 的 `antigravity_llm`）、审校段数 `reviewed_segments` 和全部已审镜头 ID `reviewed_segment_ids`。
3. 运行 `node tools/doubao-tts/hotwords.mjs verify-pronunciation <本期目录>`。未处理的候选和漏审的镜头会拦截批量合成，读法冲突按全局词表处理。相同读音在两个独立分期审校通过后自动进入全局词表。同一期重复校验只计一次，读音不一致的词保留在各期并记录冲突。
4. 运行 `node tools/doubao-tts/hotwords.mjs check <本期目录>` 可检查签章。定稿剧本、全局词表或已审词条有变化时，需要重新复核。剧本或全局词表变更后重跑扫描会保留仍出现在口播中的词条供复核，并重置审校状态。
5. **配音前飞书人工审稿硬门禁**：v2 剧本在调用付费豆包 TTS 之前，必须先运行 `node tools/feishu-review/review-script.mjs <选题根目录>`（读取仓库根 `key.txt` 飞书凭证）推送至飞书等待用户回复同意，自动生成绑定 `spoken_text_hash` 与 HMAC 签名的 `文案/review/feishu-script-approval.json`；任何后续改稿都会使旧签章自动失效并阻断合成。
6. 批量合成默认按 1.05×（`+5%`）基准及角色微动态执行。引擎从核验通过的快照读取剧本与词表，在合成前把目标读法应用到送给豆包的文本，原字幕保持原字。输出分镜 WAV、整期 WAV、对齐 JSON 与含合成后声学节律统计（`rhythm`）的 `audio_qa_report.json`。每段对齐报告的 `timing_source` 区分豆包返回的时间和按字符估算的回退数据。

新合成的音频和缓存默认写入本期选题的 `cache/`。旧版跨期 PCM 缓存可供读取，命中后会复制到本期缓存。

```sh
. scripts/local/env.sh
python3 tools/doubao-tts/tts_doubao_engine.py --episode-dir <本期目录>
```

全局表默认位于 `master_pronunciation.json`，跨期计数在本机忽略文件 `.pronunciation_usage_stats.json`。这两个文件各自支持 `EVENT_MEDIA_MASTER_PRON_PATH` 和 `EVENT_MEDIA_PRON_STATS_PATH` 覆盖，便于隔离不同系列。批量引擎会使用 Node.js 校验审校结果，并直接对最终交付的 48kHz 单段 `{shot_id}.wav` 执行响度与真峰值（`<= -1.0 dBTP`）质检。
