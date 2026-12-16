<div align="center">

# event-media (v3)

<p>
  <a href="./README_CN.md"><img src="https://img.shields.io/badge/%E4%B8%AD%E6%96%87-README__CN-16a34a?style=for-the-badge" alt="中文文档"></a>
  <a href="./README.md"><img src="https://img.shields.io/badge/English-Current-2563eb?style=for-the-badge" alt="English README"></a>
</p>

[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
[![Remotion](https://img.shields.io/badge/Remotion-4.0-2563eb)](template/package.json)
[![Workbench](https://img.shields.io/badge/Workbench-5198-10b981)](workbench/README.md)

</div>

## Overview

`event-media` is a private, end-to-end programmatic video production pipeline built on [Remotion](https://www.remotion.dev/), combining:

- **ConflictLens Topic & Scene IR Engine** (`tools/conflict-lens/`): 3-tier 39-source concurrent harvesting, comment rebuttal extraction, bilingual anti-Frankenstein clustering, 4D orthogonal veto, live negative taste firewall, and `T1–T4` editorial archetype `Scene IR` handoff integrated into Workbench (`新建选题`).
- **152+ Motion Shot Cards** (`demos/` & `references/shots/`): deterministic, code-driven UI/product motion recipes with strict TypeScript and smoke-render verification.
- **Doubao TTS 3.0 Narration & Word-Level Captions** (`tools/doubao-tts/`, `tools/narration/`): pre-TTS pronunciation audit gate, streaming word alignment, 48kHz per-segment loudness & `<= -1.0 dBTP` true-peak gating, and automatic BGM sidechain ducking.
- **Interactive Motion Workbench & 8-Platform Cover Studio** (`workbench/`, port `5198`): multi-track timeline editing, film library switching, per-topic final snapshots (`定稿.json` with automatic `subtitles.srt` sync), 8-platform Cover & Publish Pack Studio (hard title limits, WeChat `文章.md`, YouTube `subtitles.srt`), and serial batch export queue with automatic post-render QA (`tools/qa/`).
- **Topic-Centric Workspace** (`项目输出/<00XEV-YYYY-MM-DD-NN>/`): unified per-episode folders for scripts (`文案/`), assets (`素材/`), Remotion projects (`工程/`), archives (`交付/`), 8-platform publish packs (`交付包/`), and rendered MP4s (`成片/`).
- **Duration-Adaptive Narrative & Compliance** (`references/narrative-architectures.md`, `references/compliance.md`, `assets/lib/SourceCredit.tsx`): 30s to 10m+ narrative architectures and non-overlapping source credit badges.
- **Jianying Draft Export** (`jianying-export/`): macOS & Windows draft generation with matching SFX/caption timing.

## Quick Start

```bash
git clone https://github.com/jian454836867-creator/event-media.git
cd event-media
```

### 1. Create a New Topic
```bash
node workbench/scripts/new-topic.mjs "Episode Title"
```

### 2. Doubao TTS 3.0 Narration & Alignment
Configure `tools/doubao-tts/.env` (see [tools/doubao-tts/.env.example](tools/doubao-tts/.env.example)), then run:
```bash
node tools/doubao-tts/hotwords.mjs scan "项目输出/<TOPIC_ID>/文案"
node tools/doubao-tts/hotwords.mjs verify-pronunciation "项目输出/<TOPIC_ID>/文案"
python3 tools/doubao-tts/tts_doubao_engine.py --episode-dir "项目输出/<TOPIC_ID>/文案"
node tools/narration/prepare.mjs "项目输出/<TOPIC_ID>/文案" "项目输出/<TOPIC_ID>/工程" 30
```

### 3. Open in Workbench & Export
```bash
# Deliver project to Film Library and launch Workbench (:5198)
node workbench/scripts/open.mjs "项目输出/<TOPIC_ID>/工程" --deliver --title "Episode Title"
```

## Architecture & Docs

- Agent workflow & shot rules: [SKILL.md](SKILL.md)
- Production pipeline: [references/pipeline.md](references/pipeline.md)
- Workbench guide: [workbench/GUIDE.md](workbench/GUIDE.md)
- Editorial archetypes index: [references/editorial-archetypes-index.md](references/editorial-archetypes-index.md)
- Doubao TTS & Narration: [tools/doubao-tts/README.md](tools/doubao-tts/README.md) · [tools/narration/README.md](tools/narration/README.md)
- ConflictLens Topic Selection & Scene IR: [tools/conflict-lens/README.md](tools/conflict-lens/README.md)
- Academic Paper & Data Research: [tools/paper-research/README.md](tools/paper-research/README.md)
- Narrative Architectures & Compliance: [references/narrative-architectures.md](references/narrative-architectures.md) · [references/compliance.md](references/compliance.md)

## Quality & Regression Checks

```bash
npm --prefix workbench run typecheck
npm --prefix workbench run test:platform
npm --prefix workbench run test:themes
npm --prefix workbench run test:legacy
node --test tools/doubao-tts/tests/hotwords.test.mjs
node --test tools/narration/tests/integration.test.mjs
node --test tools/paper-research/tests/research.test.mjs
node --test workbench/scripts/test-cover-package.mjs
bash shot-polish/tsc-demos.sh
```

---

<sub>Licensed under [Apache-2.0](LICENSE). Derivative work based on `video-shotcraft`.</sub>
