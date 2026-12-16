# Freesound 音效选材（本机 CC0 金库优先 + 按需联网自动沉淀）

音效选材优先从本机常驻库 `assets/audio/sfx-vault/` 离线秒取（0 联网、自带许可与峰值数据）；仅当本机库缺少特定剧情拟音时才显式开网调用 [Freesound](https://freesound.org)，且 `get` 下载后自动沉淀回 `sfx-vault` 永久复用。钉帧、侧链与输出偏移见 [sound-design.md](sound-design.md)。

## 1. 本机金库优先检索（首选 · 0.05s 离线）
```bash
python3 assets/scripts/sfx-source.py vault                 # 列出本机库全部 CC0 音效
python3 assets/scripts/sfx-source.py vault "paper"         # 按关键词检索本机库
python3 assets/scripts/sfx-source.py get fs:878248 --out-dir "项目输出/<编号>/工程/public/audio/sfx"
```
遵守 `aesthetic-rules.md` S1 与 `sound-design.md`：`investigation` 模式默认禁用 `impact / punch / tick / typewriter / boom / slam / page-turn` 与高频电子提示音。

## 2. 按需联网搜索与下载（首次即显式开网）
仅允许 `cc0`（默认）或 `--license by`（CC0 + CC BY，拒绝 BY-NC / Sampling+ / 未知许可）：
```bash
python3 assets/scripts/sfx-source.py search "soft ambient whoosh" --max-duration 2 --limit 5
python3 assets/scripts/sfx-source.py get fs:12345 --license by --out-dir "项目输出/<编号>/工程/public/audio/sfx"
```
落盘产物：
- `fs-<id>.mp3`：Freesound 高质量 MP3 预览（非无损原 WAV）；
- `audio-manifest.json`：来源、作者、许可 URL、SHA-256 及 `ffprobe/ffmpeg` 解码测得的时长、sample peak、10ms RMS 能量峰与 `-40dB` 活动区间；
- `FREESOUND-CREDITS.md`：工程署名清单（含 CC BY 条目时须同步写入发布说明）。

## 3. 二次裁剪分析与时间线接入
若对音频做了裁剪或归一化，运行 `python3 assets/scripts/sfx-source.py analyze <处理后文件>` 更新 `audio-manifest.json` 的哈希、峰值时刻与 `changes`。随后按相对帧（`SHOTS.x.from + offset`）接入中央 SFX 表与 `src/workbench.ts`，扣除音源峰值滞后帧与 `OUTPUT_AUDIO_OFFSET`。
