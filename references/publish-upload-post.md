# 海外社交平台直发（Upload-Post：TikTok / IG / YouTube / LinkedIn / X…）

> **边界声明**：本工具**独立于国内 8 平台交付包（`交付包/`）**，**仅在用户主动要求将已渲染 MP4 直发海外社交平台时启用**，不纳入常规无头归档收尾流程。发布公开且不可逆，执行前**必须先让用户确认文案、平台清单与隐私设置**。

脚本 `publish/upload_post.py` 基于 Python 标准库调用 [Upload-Post](https://upload-post.com) API，一次分发至 TikTok、Instagram（Reels/Stories）、YouTube（含 Shorts）、LinkedIn、Facebook、X、Threads、Pinterest、Bluesky（仅用户配置 API Key 后联网）。

## 1. 环境变量前置（缺一则停下告知用户，不尝试发布）
```bash
export UPLOAD_POST_API_KEY=...
export UPLOAD_POST_USER=<profile 名>
```

## 2. 素材与参数准备
- **视频与画幅**：默认用带 BGM 成片。TikTok / Reels / Shorts 需 `9:16` 竖屏；若成片为 `16:9` 横屏，如实告知会加黑边或裁切，建议发 YouTube / LinkedIn / X / Facebook 或另渲竖屏版。
- **文案与声明**：`--title` 在 TikTok/IG/X/Threads 即正文（含 YouTube 时 `<= 100` 字符）；长描述传 `--description`；若含 AI 画面或 AI 配音建议询问用户开启 `--ai-generated`。

## 3. 先 `--dry-run` 校验，确认后再正式发布（严禁重跑）
```bash
python3 publish/upload_post.py --video 成片/render.mp4 --title "<文案>" \
  --description "<长描述>" --platforms tiktok,instagram,youtube --dry-run --json-out
```
确认 `authOk: true` 且 `missingPlatforms` 已告知用户后，去掉 `--dry-run` 正式执行一次：
- **每条正式发布命令只跑一次**：除 `400/401/403/422` 受理前拒绝外，遇 5xx/超时/断网/`status: "unknown"`（退出码 2）**严禁重跑发布命令**（否则生成新 `request_id` 导致重复发帖），一律改用状态查询：
  `python3 publish/upload_post.py --status <requestId或定时jobId> --json-out`

## 4. 关键参数与结果速查
- **常用参数**：`--platforms`、`--schedule <ISO> --timezone Asia/Shanghai`、`--first-comment`、`--thumbnail`、`--youtube-privacy private|unlisted|public`、`--tags`、`--tiktok-privacy` / `--tiktok-draft`、`--instagram-story`、`--facebook-page-id`、`--linkedin-page-id`、`--pinterest-board`。
- **结果汇报**：逐平台报 `completed + url`、`skipped`（未绑账号）、`failed`（附 `error`）、TikTok `inbox: true`（进了 App 草稿箱）或 `unknown`（附 `requestId` 与 `statusCommand`）。
- **离线单测**：`python3 -m unittest publish/test_upload_post.py -v`
