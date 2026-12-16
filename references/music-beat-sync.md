# music-beat-sync — BGM 节奏分析与卡点方法论

**启用条件**：仅当用户在阶段 0 **显式指定强节奏 BGM 要求卡拍**时启用（未指定时在阶段 6 选情绪底色 BGM，按口播内容节奏排时间线，不强行卡点）。
**铁律**：音乐网格验收通过前不排分镜；分析全程用**浮点秒**，仅在进 Remotion `beatF(n)` 最后一步取整换帧。

## 1. 节拍网格最小二乘测定（勿信 `beat_track` 标量 tempo）
用 `uv run --with librosa --with scipy --python 3.11` 拟合等距直线 $t_i = t_0 + i \cdot T$（复杂人声编曲先用 `librosa.effects.hpss` 或 Demucs `--two-stems=drums` 分离打击轨再测）：
```python
import numpy as np, librosa
y, sr = librosa.load("bgm.mp3", sr=None, mono=True)
_, beats = librosa.beat.beat_track(y=y, sr=sr, tightness=400, units="time")
i = np.arange(len(beats))
(T, t0), *_ = np.linalg.lstsq(np.vstack([i, np.ones_like(i)]).T, beats, rcond=None)
bpm, residual = 60.0 / T, beats - (t0 + i * T)
print(f"BPM={bpm:.2f} t0={t0:.4f}s T={T:.5f}s 残差±{np.abs(residual).max()*1000:.0f}ms")
```
- 残差 `<= ±15ms` 说明等距网格可信；残差大则按变速点分段拟合。
- **半倍/双倍必查**：对 `0.5x / 1x / 2x` 候选按 §3 鼓点瞬态覆盖率打分定夺，不靠听感猜。

## 2. 鼓点三分类与 RMS 能量结构
| 类别 | 频段 | 驱动职责 |
|---|---|---|
| `kick` | `40–160 Hz` | 候选重音池（全片仅挑 2–3 个最强 hit 做整画面冲击，其余只做切点时机参照） |
| `snare` | `150–500 Hz` + `1–3 kHz` | 构图切换 / 内容步进切点 |
| `hihat` | `6–14 kHz` | 元素微动密度上限参考 |

```python
from scipy.signal import butter, sosfilt
def band_env(y, sr, lo, hi):
    sos = butter(4, [lo, hi], btype="band", fs=sr, output="sos")
    env = librosa.onset.onset_strength(y=sosfilt(sos, y), sr=sr)
    return env, librosa.times_like(env, sr=sr)
```
结合 `librosa.feature.rms` 输出**音乐结构表**（高能段/静默呼吸位）与**最强 hit 拍号清单**（半拍钉点必须有包络数据支撑）。

## 3. 网格四项验收与留档产物
| 指标 | 门槛 |
|---|---|
| `match`（命中真实瞬态比例） | `>= 98%` |
| `mean_abs_ms`（平均绝对对齐误差） | `< 10ms` |
| `drift`（全曲累计线性漂移） | `< 5ms` |
| 首拍有效性（第 0 拍落真实音乐攻击） | 必须 |

留档 `analysis/beat_data.json`（`bpm, t0, T, beats[], hits[{t,s,k}], rms[], sections[]`，全浮点秒）与 `analysis/grid_drift.json`。

## 4. 用拍号 `beatF(n)` 编排时间线（源真值与渲染偏移分离）
```ts
export const FPS = 30;
export const SOURCE_BEAT0 = 0.2244;        // beat_data.json 源 t0，永不掺渲染偏移
export const BEAT_INT = 0.45465;           // 拍周期 T（秒）
export const OUTPUT_AUDIO_OFFSET_SEC = 0;  // 渲后回测实测编码偏移（§5）
export const beatT = (n: number) => SOURCE_BEAT0 + OUTPUT_AUDIO_OFFSET_SEC + n * BEAT_INT;
export const beatF = (n: number) => Math.round(beatT(n) * FPS);
export const localBeat = (shot: { from: number }, n: number) => beatF(n) - shot.from;
```
- **绑定与克制规则**：密集规则切点用 `beatF(n)`，孤立重音与结尾定格钉真实瞬态；素材/SFX 按**内部能量峰值**对齐（`起始 = 目标拍 − (峰值 − 裁剪偏移)`）；卡点默认落在主角元素层，整画面级冲击全片 `<= 3` 处且间隔 `>= 16` 拍（对齐 `aesthetic-rules.md` R3）。

## 5. 按需渲后回测（仅当启用强节奏 BGM 卡点且已在导出库渲染 MP4 后执行；默认无头归档阶段不预渲染整片 MP4）
- **区分两类误差**：① **音频真值误差**（设计秒值 vs 真实瞬态，平均 `< 5ms`、90% `±15ms` 内）；② **视觉量化误差**（30fps 最近帧取整上限 `±16.7ms`，勿声称 30fps `< 5ms` 视觉精度）。
- **抽渲出音轨复测**：`ffmpeg -i 成片/render.mp4 -vn -acodec pcm_s16le /tmp/render-audio.wav`，重跑网格拟合对比设计切点帧号（`<= 3f` 合格、`<= 1.5f` 理想、`> 3f` 必修）。
- **系统性同向偏移**：若全表一致偏移 `+N` 帧（如 AAC priming 典型 `≈ 1.28f`），用原曲与渲出音轨做交叉相关量出偏移秒数填入 `OUTPUT_AUDIO_OFFSET_SEC` 一次归位，严禁污染 `SOURCE_BEAT0` 或逐点手改拍号。
