# 剪映工程导出：成片 → 可编辑的剪映草稿（`jianying-export.md`）

把 Remotion 时间线导出为剪映专业版草稿（Mac 11.2 实测 `jianying-export/mac_draft.py`；Windows `windows_draft.py` 首次用前先跑 `smoke_test.py`）。用户明确要求“导出剪映工程”时执行。剪映打开明文草稿后会加密保存（**单向转换**），后续修改一律改导出脚本幂等重装。

## 1. 分层原则与干净底片（`plate`）渲染
- **分层**：镜头内程序动效烘焙进底片（按镜头 `source_timerange` 切段，可在剪映变速/重排）；底部口播字幕进剪映原生文本轨；旁白 / SFX / BGM 进独立音频轨。
- **渲染无字幕、无音频的 `plate` 底片**（复用工作台内置 Remotion 二进制，禁裸跑 `npx`）：
```tsx
// 字幕与音频顶层根据 getInputProps() 网关屏蔽
const { plate } = getInputProps() as { plate?: boolean };
if (plate) return null;
```
```bash
./workbench/node_modules/.bin/remotion render "项目输出/<编号>/工程/src/index.ts" Main out/plate.mp4 \
  --props='{"bgm":false,"plate":true}'
```

## 2. 时间线提取与微秒边界铁律
- `f2us = lambda f: round(f * 1_000_000 / FPS)`。
- **微秒无隙铁律**：相邻段必须用 `Timerange(f2us(f0), f2us(f1) - f2us(f0))`（起止各自取整再相减），禁止对时长单独取整触发 `pyJianYingDraft` 的 `SegmentOverlap`。
- **SFX 对齐**：剪映按轨道位置直接播放，**不带** Remotion 侧 `OUTPUT_AUDIO_OFFSET` 渲染编码偏移，仅扣除音源自身峰值滞后帧；同轨重叠音频须按贪心算法自动分道（`SFX1..SFXn`）。

## 3. 建轨与字幕坐标换算（`pyJianYingDraft 0.3.x`）
```python
import pyJianYingDraft as draft
folder = draft.DraftFolder(STAGING)
script = folder.create_draft(NAME, 1920, 1080, fps=FPS, allow_replace=True)
for t_type, t_name in [(draft.TrackType.video, "底片"), (draft.TrackType.audio, "旁白"),
                       (draft.TrackType.audio, "BGM"), (draft.TrackType.text, "字幕")]:
    script.append_track(draft.TrackSpec(t_type, name=t_name))

plate = draft.VideoMaterial(PLATE)
for _name, f0, f1 in SHOTS:
    rng = draft.Timerange(f2us(f0), f2us(f1) - f2us(f0))
    script.add_segment(draft.VideoSegment(plate, rng, source_timerange=rng), "底片")
# SFX 按 start 排序贪心分配不重叠的 SFX1..k 轨道；字幕按 f0..f1 写入 TextSegment
script.save()
```
- **字幕换算**：`TextStyle(size)` ≈ 1080p 画布高度百分比（CSS 字号 `÷ 10.8`，如 `46px → 4.26`）；`ClipSettings(transform_y=t)` 满足 `屏幕 y = 540 × (1 − t)`（底部字幕区 `t ≈ -0.82`）。

## 4. 安装与验收
```python
import mac_draft  # Windows 用 windows_draft.install(draft_dir, DRAFT_NAME)
info = mac_draft.macify(draft_dir, DRAFT_NAME)  # 处理 draft_info.json、materials 登记与 Resources 媒体打包
mac_draft.install(draft_dir, DRAFT_NAME, info)
```
- **安装前提**：先让用户彻底退出剪映（`Cmd+Q`）；新机器若无明文老草稿提取设备指纹，按报错提示传 `donor_draft`。
- **验收与隐私**：校验 `draft_info.json` 媒体路径全部位于草稿目录内且 `exists`；Mac 草稿 `platform` 含本机硬件标识，**切勿直接外发草稿目录**。
