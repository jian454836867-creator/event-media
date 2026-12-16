# 动效工作台接入与归档规范（`workbench.md`）

工作台位于 `workbench/`（默认地址 `http://localhost:5198`），提供「新建选题」「素材库（76 项编辑部受控母版/转场实时预览与 5 套皮肤切换）」「成片库」「封面与发布包（抖音默认 `9:16` 竖屏、小红书 `3:4`、视频号 `3:4 / 9:16`、B站/公众号/头条/知乎/YouTube `16:9`）」「导出库」五大模块。

## 1. 预检与无头归档闭环（默认交付终点）
```bash
node tools/qa/deliver-prep.mjs "项目输出/<编号>" --bundle
# 独立终审（或已修镜头 scope: "incremental" 增量复核）落盘 文案/review/final-review.json 后：
node workbench/scripts/open.mjs "项目输出/<编号>/工程" --deliver --no-open --title "选题名称"
```
`open.mjs --deliver` 调用 `tools/qa/archive-gate.mjs`（`mode: 'deliver'`）核验唯一机器预检主凭证 `deliver-prep.json`（含最新 `toolVersion`、三域哈希、逐文件台账摘要及关联 `hf-layout-report.json`）与 `final-review.json` 均新鲜通过，随后无头归档进「成片库」并以退出码 `0` 退出。

## 2. `工程/src/workbench.ts` 标准清单协议
在 `工程/src/workbench.ts` 导出 `workbenchManifest`，使用 `withNarration()` 接入 `narration.generated.json`：
- **时间线与 1:N 子分镜**：`1920x1080 @ 30fps`，旁白轨保持母分镜连贯录音，镜头轨按 `SUBSHOT_MAP` 展开独立子分镜（`S03-A`, `S03-B`, ...）；
- **音频与皮肤**：`bgm` 与 `sfx` 从中央注册表派生（`ducking.ts` 自动侧链避让旁白，支持导出库同步出带 BGM / 无 BGM 两版）；支持实时切换 `light-ui / cut-desk / renzhi / xuge / zhangfei` 5 套编辑部皮肤与 `buildArchetypeSchema()` 可调字段。

## 3. 导出与渲染后自动 QA
用户在「导出库」触发渲染后，支持 1080P / 4K 硬件加速批量导出，渲染完成自动运行 `tools/qa/post-render-qa.mjs` 输出 `*.qa.json` 与 `*.contact.jpg`。
