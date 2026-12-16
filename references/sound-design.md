# sound-design — 深度调查与科普片声音设计

声音是时间线级资产：集中管理 SFX 钉帧表，场景组件不内嵌音频。优先从本机常驻 CC0 音效库 `assets/audio/sfx-vault/` 检索复用（`python3 assets/scripts/sfx-source.py vault`），缺项再联网 Freesound 下载并自动沉淀（操作见 [sfx-sourcing.md](sfx-sourcing.md)）。

## 1. 调查模式声音铁律（极简克制）
- **配乐避让**：BGM 首尾必须加 `24f` `interpolate` 淡入淡出，并受 `bgm` inputProp 控制（便于工作台一键导出带 BGM / 无 BGM 两版）。通过 `withNarration` 接入豆包旁白并在工作台渲染时，`ducking.ts` 已自动对 `bgm` 执行侧链压低，**禁止**在源码中再手写 `interpolate` 压低说话段 BGM（防双重降音）。
- **禁用 SFX 白名单**：`investigation` 模式默认禁用 `punch` / `tick` / `typewriter` / `impact` / `boom` / `slam` / `page-turn` / 廉价游戏提示音（已接入 `pre-deliver-qa.mjs` 拦截）。仅在关键转折或数据落点保留极少量低音量环境过渡或轻柔提示音（确需放行须在 `audio-manifest.json` 显式标 `"allowInInvestigation": true`）。
- **许可红线**：所有 SFX 必须为 `CC0` 或 `CC-BY`（附署名），随工程保留 `public/audio/sfx/audio-manifest.json` 与 `FREESOUND-CREDITS.md`（有归一化/重采样处理时同步更新 `Edits:` 字段）。

## 2. 对齐与时长规范
1. **画面锁定后再钉 SFX**：画面时间线变更后必须全表重对 SFX 相对帧号（写 `SHOTS.<shot>.from + offset` 或 `beatF(n)`，不写裸绝对帧号）。
2. **长样本显式截断**：`> 5s` 的动作样本必须显式设置 `durationInFrames`，避免拖尾跨镜；峰值低于 `-12dB` 的轻音素材先预处理或换素材，并在渲染产物验峰防削波。
3. **音画对齐双偏移公式（硬规则）**：
   ```text
   Sequence.from = 目标峰值帧 − 音源峰值滞后帧 − OUTPUT_AUDIO_OFFSET
   ```
   - `OUTPUT_AUDIO_OFFSET` 源于 AAC encoder priming（Remotion `4.0.484 / aac / 48kHz / mp4` 实测 `+2048 samples ≈ +1.280f @30fps`），按渲染管线实测记录，禁止拍脑袋填整数。
   - 音源自身峰值滞后逐文件以 `audio-manifest.json` 的 `analysis` 实测为准。
