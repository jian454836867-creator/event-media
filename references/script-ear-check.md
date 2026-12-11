# 阶段 1.5：配音前独立盲听审查规范（Script Ear Check）

## 目的
在发起任何一次豆包 TTS 付费合成前，由**干净上下文的独立子代理**站在“闭眼听音频的普通观众”视角，对定稿口播做最后一次韵律、信息增量与口语自然度审查，避免“终审才发现水词/模具感 → 全链路重配音”的高额返工。

## 隔离红线（严格执行）
盲听子代理**只允许读取**以下三份文件，**严禁读取**分镜设计、镜头表、画面脚本或 `asset-coverage.json`：
1. `项目输出/<编号>/文案/vernacular-ledger.json`（阶段 0.5 口语转译台账）
2. `项目输出/<编号>/文案/script.json`（`schema_version: 2`）
3. `references/scriptwriter-persona.md`（实战派主理人口播人设规范）

## 审查清单（E1–E4）
仅 `[P0]` 阻断配音，`[P2]` 为可选优化建议、不阻断。最多 2 轮（第 2 轮仅复核改过的段落）。

- **E1 水词蓄力与空转段**：是否有整段没有新增事实/数字、纯粹靠情绪铺垫或复述上一段结论来凑时长/凑槽位的段落？若命中且非合法 `fact_exempt: "hook" | "bookend" | "beat"`，标 `[P0]`。
- **E2 尾句同构与起手复读**：是否连续 3 段以上以相同句式收尾（如段段“说到底就是……”/“这就意味着……”）或段首起手高频撞车？命中标 `[P0]`。
- **E3 直译腔、字母串与画面词泄露**：是否出现听不懂的英文缩写、国标/专利编号、外币无人民币锚点，或 `vernacular-ledger.json` 中 `visual_only_terms` 泄露到 `tts_text`？命中标 `[P0]`。
- **E4 比喻贴合与听感呼吸**：比喻是否自然贴合日常生活体感、是否存在生硬说教或拗口长从句？严重违和标 `[P0]`，轻微可优化标 `[P2]`。

## 签章落盘与哈希锁（D3=B）
1. 先获取当前 `script.json` 的口播文本哈希（只锁 `segments[].{id, display_text, tts_text}`，修改 `fact_ids` / `chapterTitle` 等元数据不会导致签章失效）：
   ```bash
   node tools/doubao-tts/hotwords.mjs spoken-hash "项目输出/<编号>/文案/script.json"
   ```
2. 将审查结果写入 `项目输出/<编号>/文案/review/script-ear-check.json`：
   ```json
   {
     "schema_version": 1,
     "verdict": "PASS",
     "round": 1,
     "p0_count": 0,
     "findings": [
       { "id": "E4", "segment_id": "S07", "severity": "P2", "note": "可选优化建议" }
     ],
     "spoken_text_hash": "<hotwords.mjs spoken-hash 输出值>",
     "reviewer_conversation_id": "<独立盲听子代理的 conversationId>",
     "reviewed_at": "2026-12-11T00:00:00Z"
   }
   ```
3. `tts_doubao_engine.py` 在发起任何一次豆包 API 调用前会强制校验 `script-ear-check.json` 存在、`verdict == "PASS"`、`p0_count == 0`、`reviewer_conversation_id` 非空且 `spoken_text_hash` 一致；任一不满足即 0 扣费非零退出（**无任何命令行跳过开关**）。
