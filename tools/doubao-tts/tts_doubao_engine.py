#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Doubao TTS 3.0 Expressive Speech Synthesis & 60fps Word-Alignment Engine (event-media-v2)

Capabilities:
1. Volcengine Doubao Seed-TTS 3.0 streaming synthesis (`POST {base_url}/{voice_id}/streaming`)
   with expressive role & director `voice_direction` instructions.
2. Equal-length homophone lexicon mapping (`config/master_pronunciation.json` + episode `pronunciation.json`)
   affecting spoken synthesis only while keeping written `display_text` untouched.
3. Deterministic SHA-1 per-sentence PCM + word-alignment caching.
4. Sample-invariant per-segment `-16.0 LUFS` static gain + tanh soft ceiling (zero word-alignment drift).
5. Full-track two-pass linear `-14.0 LUFS` (`loudnorm=...:linear=true`) static normalization (`<= -1.0 dBTP`).
6. 60fps episode-global & shot-local word timestamp alignment + pre-render audio QA report (`review/audio_qa_report.json`).
7. `--test-connection` real handshake probe for studio settings health check.
"""
from __future__ import annotations

import argparse
import array
import base64
import hashlib
import json
import math
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

PROJECT_ROOT = Path(__file__).resolve().parent
CONFIG_DIR = PROJECT_ROOT
# Shared caches from older runs are read-only. New audio belongs to the episode.
LEGACY_TTS_CACHE = Path(os.environ.get("EVENT_MEDIA_TTS_CACHE_DIR") or (PROJECT_ROOT / "cache" / "tts_pcm")).resolve()

TTS_NUMBER_NORM_VERSION = "zh-cardinal-v2"
TTS_PRESYNTH_VERSION = "v3.0-zh-numnorm"

FPS = 60
SANDBOX_NETWORK_BLOCKED_EXIT_CODE = 78


class SandboxNetworkBlockedError(RuntimeError):
    """Raised on DNS / offline sandbox network errors to fail fast with exit code 78."""


def _is_sandbox_network_error(exc: BaseException) -> bool:
    reason = getattr(exc, "reason", None)
    if isinstance(reason, socket.gaierror):
        return True
    msg = f"{exc} {reason or ''}".lower()
    return any(
        token in msg
        for token in (
            "nodename nor servname",
            "temporary failure in name resolution",
            "name or service not known",
            "enotfound",
            "eai_again",
            "network is unreachable",
            "operation not permitted",
            "err_internet_disconnected",
        )
    )
DEFAULT_SR = 24000
DEFAULT_BASE_URL = "https://voice.cn-beijing.volces.com/api/v3/text-to-speech"
DEFAULT_MODEL = "doubao-seed-tts-3.0"
DEFAULT_VOICE_ID = "multi_male_youyoujunzi_v3_uranus_bigtts"
DEFAULT_SPEED_PCT = 12  # V3 episode narration default speed (1.12x)
DEFAULT_SEGMENT_GAP_S = 0.5  # 段间呼吸停顿统一 0.5s（非开场段）
SEG_TARGET_LUFS = -16.0
SEG_SAMPLE_CEILING_DBFS = -4.0  # Guards 24k->48k inter-sample overshoot to stay <= -1.3 dBTP
FULL_TARGET_LUFS = -14.0
FULL_TP_TARGET_DBTP = -1.6
MAX_PER_SHOT_SPEED_DELTA = 4  # 单段语速相对全片基准最大允许微调 ±4%，杜绝忽快忽慢

EXPRESSIVE_BASE_INSTRUCTIONS = [
    "全片保持一贯平稳的语速、音高基线与音量能量，严禁段间忽快忽慢、忽高忽低或戏剧化大起大落",
    "像一位面对镜头娓娓道来的深度调查与科普创作者，不端播音腔，自然吐字、克制沉稳，关键数字与转折词自然轻落重音，英文缩写与专有名词发音准确清晰",
]

ROLE_PRESETS = {
    "hook": {
        "gap_before_s": 0.0,
        "instructions": ["开场直接切入核心事实与悬念，保持与全片一致的平稳语速和音高基线"],
    },
    "setup": {
        "gap_before_s": DEFAULT_SEGMENT_GAP_S,
        "instructions": ["平静清晰地交代背景与事实，保持平稳语速与均匀音量"],
    },
    "turn": {
        "gap_before_s": DEFAULT_SEGMENT_GAP_S,
        "instructions": ["转折处语气克制沉稳，在反转关键词处轻微落重音，不刻意压低嗓音或拖慢语速"],
    },
    "tension": {
        "gap_before_s": DEFAULT_SEGMENT_GAP_S,
        "instructions": ["条理清晰地推进事实与数据对撞，保持冷静克制的叙事力度，音量与语速维持稳态"],
    },
    "causal_step": {
        "gap_before_s": DEFAULT_SEGMENT_GAP_S,
        "instructions": ["条理分明地拆解因果链条，关键机制词吐字清晰，保持与前后段一致的语速节奏"],
    },
    "explain": {
        "gap_before_s": DEFAULT_SEGMENT_GAP_S,
        "instructions": ["自然流畅地拆解核心原理，比喻自然平实，术语与数字清晰笃定"],
    },
    "climax": {
        "gap_before_s": DEFAULT_SEGMENT_GAP_S,
        "instructions": ["核心结论揭晓处沉稳有力、句句清晰，保持平稳语速与一致的音量基线"],
    },
    "payoff": {
        "gap_before_s": DEFAULT_SEGMENT_GAP_S,
        "instructions": ["收束核心判断，语调沉静笃定、平稳收口，不突然拔高或急停"],
    },
    "bookend": {
        "gap_before_s": DEFAULT_SEGMENT_GAP_S,
        "instructions": ["终章平实收尾，克制而有余韵，句尾自然舒缓落音"],
    },
}


_SCRIPT_LINT_SSOT_PATH = Path(__file__).resolve().parent.parent / "shared" / "script-lint-rules.json"
_SCRIPT_LINT_SSOT = json.loads(_SCRIPT_LINT_SSOT_PATH.read_text(encoding="utf-8"))

PRE_TTS_OPENING_BLACKLIST = [
    (
        str(r.get("shortId") or r["id"]),
        str(r["label"]),
        re.compile(str(r["pattern"])),
    )
    for r in _SCRIPT_LINT_SSOT["openingBlacklist"]
]

PRE_TTS_SPOKEN_STYLE_RULES = [
    (
        str(r["id"]),
        str(r["label"]),
        re.compile(str(r["pattern"])),
    )
    for r in _SCRIPT_LINT_SSOT["spokenScriptStyleRules"]
]

PRE_TTS_MAX_CLAUSE_CHARS = int(_SCRIPT_LINT_SSOT.get("maxClauseVisualChars", 22))
PRE_TTS_ASCII_WEIGHT = float(_SCRIPT_LINT_SSOT.get("asciiVisualWeight", 0.55))
PRE_TTS_MAX_SHOT_NET_CHARS = int(_SCRIPT_LINT_SSOT.get("parentShotMaxNetChars", 148))
PRE_TTS_OPENING_NET_CHARS = int(_SCRIPT_LINT_SSOT.get("openingCheckNetChars", 195))
PRE_TTS_LISTENABILITY = dict(_SCRIPT_LINT_SSOT.get("listenability") or {})
PARENT_SHOT_MAX_DURATION_SEC = float(_SCRIPT_LINT_SSOT.get("parentShotMaxDurationSec", 28.0))
PARENT_SHOT_DURATION_TOLERANCE_SEC = float(_SCRIPT_LINT_SSOT.get("parentShotDurationToleranceSec", 0.05))
_UNGROUPED_4DIGIT_RE = re.compile(r"(?<![0-9.,A-Za-z\-/:])\d{4,}(?![0-9.,])")
_CLAUSE_SPLIT_RE = re.compile(r"(?:[。！？!?；;，、：\n]|(?<!\d),(?!\d))+")
_PUNCT_STRIP_RE = re.compile(r"[\s，。！？；：、,.!?;:（）()【】《》“”\"'‘’—…·\-]+")


def measure_caption_visual_chars(text: str) -> int:
    """与 Node.js pre-deliver-qa.mjs 同源的字幕等效视觉宽度（CJK/全角计 1，ASCII/Latin-1 计 0.55，向上取整）。"""
    units = 0.0
    for ch in str(text or "").strip():
        units += PRE_TTS_ASCII_WEIGHT if ord(ch) <= 0xFF else 1.0
    return int(math.ceil(units - 1e-9)) if units > 0 else 0


def _node_subprocess_env() -> dict[str, str]:
    env = dict(os.environ)
    extra = ["/opt/homebrew/bin", "/usr/local/bin"]
    cur = env.get("PATH", "")
    parts = [p for p in cur.split(os.pathsep) if p]
    for p in extra:
        if p not in parts:
            parts.append(p)
    env["PATH"] = os.pathsep.join(parts)
    return env


def _resolve_node_bin(env: dict[str, str]) -> str:
    return shutil.which("node", path=env.get("PATH")) or "node"


def _atomic_write_bytes(target: Path, data: bytes) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(f".{target.name}.{os.getpid()}.{uuid.uuid4().hex[:8]}.tmp")
    try:
        tmp.write_bytes(data)
        os.replace(tmp, target)
    except Exception:
        tmp.unlink(missing_ok=True)
        raise


def _atomic_write_text(target: Path, text: str) -> None:
    _atomic_write_bytes(target, text.encode("utf-8"))


def _atomic_copy_file(src: Path, dst: Path) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_name(f".{dst.name}.{os.getpid()}.{uuid.uuid4().hex[:8]}.tmp")
    try:
        shutil.copyfile(src, tmp)
        os.replace(tmp, dst)
    except Exception:
        tmp.unlink(missing_ok=True)
        raise


def _resolve_episode_profile(episode_dir: Path, explicit_profile: str | None = None) -> str:
    """全仓库单轨化：所有选题一律执行 investigation 深度调查前置门禁。"""
    return "investigation"


def lint_script_before_tts(
    prepared_specs: list[dict],
    *,
    max_clause_chars: int = PRE_TTS_MAX_CLAUSE_CHARS,
    max_shot_net_chars: int = PRE_TTS_MAX_SHOT_NET_CHARS,
    profile: str = "investigation",
    schema_version: int | None = None,
) -> list[str]:
    """0 费用配音前置机审硬门禁：在发起任何一次豆包 API 请求前拦截超长分句、超 28s 母分镜字数、未加逗号的 >=4 位数字、口播人设禁用词与前 30 秒黑名单。"""
    errors: list[str] = []
    opening_acc = ""
    opening_net_chars = 0

    for i, spec in enumerate(prepared_specs):
        shot_id = str(spec.get("shot_id") or f"S{i + 1:02d}")
        display_text = str(spec.get("display_text") or "").strip()
        tts_text = str(spec.get("cleaned_tts") or display_text).strip()
        shot_net_chars = len(_PUNCT_STRIP_RE.sub("", display_text))

        if opening_net_chars < PRE_TTS_OPENING_NET_CHARS:
            opening_acc += (" " if opening_acc else "") + display_text
            opening_net_chars += shot_net_chars

        # 0) 母分镜合成前净字数上限预检（按豆包实测约 5.27 字/秒，超过 148 净字极易突破 28s 硬上限）
        if max_shot_net_chars > 0 and shot_net_chars > max_shot_net_chars:
            est_sec = shot_net_chars / 5.25
            errors.append(
                f"[{shot_id}] 母分镜净字数 {shot_net_chars} 字 > {max_shot_net_chars} 字上限（预估约 {est_sec:.1f}s > {PARENT_SHOT_MAX_DURATION_SEC:.0f}s）→ 请在 script.json 中拆分为两个母分镜"
            )

        # 1) 单条未断句分句等效视觉宽 <= 22 字硬检（CJK 计 1、ASCII 计 0.55，与 pre-deliver-qa.mjs 同源）
        clauses = [c.strip() for c in _CLAUSE_SPLIT_RE.split(display_text) if c.strip()]
        for clause in clauses:
            stripped_clause = re.sub(r"[\s“”\"'‘’《》【】（）()]", "", clause)
            visual_len = measure_caption_visual_chars(stripped_clause)
            if visual_len > max_clause_chars:
                errors.append(
                    f"[{shot_id}] 单句超长（等效视觉宽 {visual_len} 字 > {max_clause_chars} 字）：「{clause}」→ 请在约第 14–18 字处加逗号或句号断句"
                )

        # 2) >=4 位数量/统计数字漏千分位逗号检查（豁免年份如 2026年 与国标/编号如 GB 38031）
        for m in _UNGROUPED_4DIGIT_RE.finditer(tts_text):
            num_str = m.group(0)
            after = tts_text[m.end() : m.end() + 4]
            before = tts_text[max(0, m.start() - 8) : m.start()]
            # 豁免年份（1900-2099 后接 年/./- 或 4 位年份区间）及国标/专利/型号编号
            if len(num_str) == 4 and num_str.startswith(("19", "20")) and (
                after.startswith(("年", " ", "-", "/", ".")) or after == ""
            ):
                continue
            if re.search(r"(?:GB|ISO|IEC|arXiv|NBER|SSRN|DOI|第|号|款型|标准)\s*$", before, re.I):
                continue
            grouped = f"{int(num_str):,}"
            errors.append(
                f"[{shot_id}] ≥4 位数字缺少英文千分位逗号：「{num_str}」→ 请在 tts_text 改写为「{grouped}」（防止豆包逐位读数字）"
            )

        # 3) 口播人设禁用词与不可读符号前置拦截（与 investigation-rules.mjs 同源）
        if profile == "investigation":
            for code, label, pat in PRE_TTS_SPOKEN_STYLE_RULES:
                m = pat.search(display_text)
                if m:
                    errors.append(f"[{shot_id}][口播人设红线 {code}] {label}（命中：「{m.group(0)}」）")

    # 4) 前 30 秒 6 条开场黑名单拦截（仅在 investigation 模式下启用）
    if profile == "investigation":
        for code, label, pat in PRE_TTS_OPENING_BLACKLIST:
            m = pat.search(opening_acc)
            if m:
                errors.append(f"[开场 30s 黑名单 {code}] {label}（命中：「{m.group(0)}」）")

        # 5) 听感门禁（LS01–LS12）：防止电报结巴体、劈断句、百分比轰炸、模板复读、论文报幕腔、开场裸日期及篇章模具化
        listen_res = lint_script_listenability(prepared_specs, schema_version=schema_version)
        errors.extend(listen_res["errors"])

    return errors


def lint_script_listenability(prepared_specs: list[dict], *, schema_version: int | None = None) -> dict:
    """
    0 费用口播听感门禁（LS01–LS12，单一事实源 tools/shared/script-lint-rules.json）。
    注意：本函数保留缺失 schema_version 默认按 1 的兜底，但所有入口调用方（CLI / 合成引擎）
    必须先经过 resolve_script_schema_via_node（对应 Node resolveScriptSchema）校验版本号与历史白名单。
    - schema_version >= 2 (v2)：LS08–LS12 硬阻断；
    - 无版本号或 < 2 (v1)：LS08–LS11 降级为告警，LS12 跳过并输出 legacy_schema_v1 警告。
    返回 {"errors": [...], "warnings": [...], "metrics": {...}}。
    """
    cfg = PRE_TTS_LISTENABILITY
    errors: list[str] = []
    warnings: list[str] = []

    resolved_schema = schema_version
    if resolved_schema is None:
        for spec in prepared_specs:
            if isinstance(spec, dict) and spec.get("_schema_version") is not None:
                resolved_schema = int(spec["_schema_version"])
                break
    if resolved_schema is None:
        resolved_schema = 1
    is_v2 = resolved_schema >= 2

    entries: list[dict] = []
    texts: list[tuple[str, str]] = []
    opening_acc = ""
    opening_net_chars = 0
    for i, spec in enumerate(prepared_specs):
        shot_id = str(spec.get("shot_id") or f"S{i + 1:02d}")
        display_text = str(spec.get("display_text") or spec.get("text") or "").strip()
        if not display_text:
            continue
        seg_raw = spec.get("seg") if isinstance(spec.get("seg"), dict) else spec
        fact_ids = seg_raw.get("fact_ids") if isinstance(seg_raw, dict) else None
        fact_exempt = seg_raw.get("fact_exempt") if isinstance(seg_raw, dict) else None
        entries.append({
            "shot_id": shot_id,
            "text": display_text,
            "fact_ids": fact_ids if isinstance(fact_ids, list) else None,
            "fact_exempt": str(fact_exempt).strip() if fact_exempt not in (None, "") else "",
        })
        texts.append((shot_id, display_text))
        if opening_net_chars < PRE_TTS_OPENING_NET_CHARS:
            opening_acc += (" " if opening_acc else "") + display_text
            opening_net_chars += len(_PUNCT_STRIP_RE.sub("", display_text))

    full_text = "\n".join(t for _, t in texts)
    total_net_chars = len(_PUNCT_STRIP_RE.sub("", full_text))

    # LS01: 逗号占比（口播呼吸感）
    comma_count = full_text.count("，")
    period_like_count = len(re.findall(r"[。！？]", full_text))
    denom = comma_count + period_like_count
    comma_ratio = round(comma_count / denom, 3) if denom > 0 else 1.0
    min_net = int(cfg.get("minNetCharsForCommaRatio", 200))
    min_block = float(cfg.get("minCommaRatioBlock", 0.40))
    min_warn = float(cfg.get("minCommaRatioWarn", 0.55))
    if total_net_chars >= min_net and denom > 0:
        if comma_ratio < min_block:
            errors.append(
                f"[听感红线 LS01_COMMA_RATIO] 全片逗号占比 {comma_ratio:.2f}（，={comma_count} / 句末={period_like_count}）< {min_block:.2f} 阻断线，存在严重电报结巴腔（豆包遇句号会降调停顿，请恢复自然逗号气口）"
            )
        elif comma_ratio < min_warn:
            warnings.append(
                f"[听感提示 LS01_COMMA_RATIO] 全片逗号占比 {comma_ratio:.2f}（，={comma_count} / 句末={period_like_count}）< {min_warn:.2f} 建议线，可适当把连贯短句改回逗号"
            )

    # LS02: 句号劈在半句中间（动宾/介词/主谓硬砍）
    mid_patterns = [re.compile(p) for p in cfg.get("midClausePeriodPatterns", [])]
    mid_hits: list[str] = []
    for shot_id, txt in texts:
        for pat in mid_patterns:
            for m in pat.finditer(txt):
                ctx_start = max(0, m.start() - 6)
                ctx_end = min(len(txt), m.end() + 8)
                mid_hits.append(f"{shot_id}:「{txt[ctx_start:ctx_end]}」")
    mid_block_n = int(cfg.get("midClausePeriodBlockCount", 3))
    if len(mid_hits) >= mid_block_n:
        errors.append(
            f"[听感红线 LS02_MIDCLAUSE_PERIOD] 检测到 {len(mid_hits)} 处句号劈断半句（阻断线 ≥ {mid_block_n}）：{' / '.join(mid_hits[:5])}"
        )
    elif mid_hits:
        warnings.append(
            f"[听感提示 LS02_MIDCLAUSE_PERIOD] 检测到 {len(mid_hits)} 处疑似句号劈断半句：{' / '.join(mid_hits)}"
        )

    # LS03: 单个母分镜百分比密度上限（防研报报菜名）
    max_pct_block = int(cfg.get("maxPctPerSegmentBlock", 4))
    max_pct_warn = int(cfg.get("maxPctPerSegmentWarn", 3))
    max_pct_seen = 0
    for shot_id, txt in texts:
        pcts = re.findall(r"\d+(?:\.\d+)?%", txt)
        if len(pcts) > max_pct_seen:
            max_pct_seen = len(pcts)
        if len(pcts) > max_pct_block:
            errors.append(
                f"[{shot_id}][听感红线 LS03_PCT_PER_SEGMENT] 单段塞入 {len(pcts)} 个百分比（上限 {max_pct_block}）：{', '.join(pcts)} → 请优先改算单台/单人人民币或时间实账"
            )
        elif len(pcts) > max_pct_warn:
            warnings.append(
                f"[{shot_id}][听感提示 LS03_PCT_PER_SEGMENT] 单段含 {len(pcts)} 个百分比（建议 ≤ {max_pct_warn}）：{', '.join(pcts)}"
            )

    # LS04: 人设口头禅原句复读检测
    persona_phrases = list(cfg.get("personaTemplatePhrases", []))
    max_same_block = int(cfg.get("maxSamePersonaPhraseBlock", 1))
    max_total_block = int(cfg.get("maxTotalPersonaPhraseBlock", 3))
    max_total_warn = int(cfg.get("maxTotalPersonaPhraseWarn", 2))
    phrase_counts: dict[str, int] = {}
    total_persona_hits = 0
    for ph in persona_phrases:
        cnt = full_text.count(ph)
        if cnt > 0:
            phrase_counts[ph] = cnt
            total_persona_hits += cnt
    dup_phrases = [f"「{ph}」×{cnt}" for ph, cnt in phrase_counts.items() if cnt > max_same_block]
    if dup_phrases:
        errors.append(
            f"[听感红线 LS04_PERSONA_TEMPLATE] 人设模板口头禅重复照搬（单句上限 {max_same_block} 次）：{'、'.join(dup_phrases)}"
        )
    if total_persona_hits > max_total_block:
        errors.append(
            f"[听感红线 LS04_PERSONA_TEMPLATE] 全片人设模板句累计命中 {total_persona_hits} 次（上限 {max_total_block} 次）：{phrase_counts}"
        )
    elif total_persona_hits >= max_total_warn:
        warnings.append(
            f"[听感提示 LS04_PERSONA_TEMPLATE] 全片人设模板句累计命中 {total_persona_hits} 次（建议自然改写）：{phrase_counts}"
        )

    # LS05: 学术论文报幕腔 / 预印本平台当机构念
    cit_patterns = [re.compile(p, re.I) for p in cfg.get("citationPreamblePatterns", [])]
    cit_hits: list[str] = []
    for shot_id, txt in texts:
        for pat in cit_patterns:
            for m in pat.finditer(txt):
                cit_hits.append(f"{shot_id}:「{m.group(0)}」")
    cit_block_n = int(cfg.get("citationPreambleBlockCount", 2))
    if len(cit_hits) >= cit_block_n:
        errors.append(
            f"[听感红线 LS05_CITATION_PREAMBLE] 检测到 {len(cit_hits)} 处学术论文报幕腔/平台误当机构（阻断线 ≥ {cit_block_n}）：{' / '.join(cit_hits[:5])}"
        )
    elif cit_hits:
        warnings.append(
            f"[听感提示 LS05_CITATION_PREAMBLE] 检测到 {len(cit_hits)} 处学术论文报幕腔：{' / '.join(cit_hits)}"
        )

    # LS06: 口播英文缩写警告（BOM / ASP / YoY 等）
    acronyms = list(cfg.get("spokenAcronymWarnList", []))
    acronym_hits: list[str] = []
    if acronyms:
        acr_re = re.compile(r"(?<![A-Za-z])(" + "|".join(re.escape(a) for a in acronyms) + r")(?![A-Za-z])")
        for shot_id, txt in texts:
            for m in acr_re.finditer(txt):
                acronym_hits.append(f"{shot_id}:{m.group(1)}")
    if acronym_hits:
        warnings.append(
            f"[听感提示 LS06_SPOKEN_ACRONYM] 口播出现难懂英文缩写（建议译为中文大白话）：{'、'.join(acronym_hits[:8])}"
        )

    # LS07: 开场 30 秒裸念绝对日期（缺少相对时间锚点）
    bare_date_pat_str = str(cfg.get("bareDateOpeningPattern", "")).strip()
    rel_anchors = list(cfg.get("relativeTimeAnchors", []))
    bare_date_hits: list[str] = []
    if bare_date_pat_str and opening_acc:
        bare_date_re = re.compile(bare_date_pat_str)
        op_clauses = [c.strip() for c in _CLAUSE_SPLIT_RE.split(opening_acc) if c.strip()]
        for idx, cl in enumerate(op_clauses):
            m = bare_date_re.search(cl)
            if not m:
                continue
            window = (op_clauses[idx - 1] if idx > 0 else "") + " " + cl
            if not any(anchor in window for anchor in rel_anchors):
                bare_date_hits.append(f"「{cl}」")
    if bare_date_hits:
        errors.append(
            f"[听感红线 LS07_BARE_DATE_OPENING] 开场 30 秒裸念绝对日期、缺少相对时间方位词（如“就在下周/上周/昨天”）：{' / '.join(bare_date_hits[:3])}"
        )

    def _push_v2_block_or_warn(msg: str) -> None:
        if is_v2:
            errors.append(msg)
        else:
            warnings.append(msg.replace("[听感红线 ", "[听感提示(v1降级) "))

    # LS08: 设问密度与段首前 4 字窗口复读
    total_segs = len(entries)
    q_min_segs = int(cfg.get("questionSegRatioMinSegments", 6))
    q_warn = float(cfg.get("questionSegRatioWarn", 0.25))
    q_block = float(cfg.get("questionSegRatioBlock", 0.34))
    question_seg_count = sum(1 for e in entries if re.search(r"[？?]", e["text"]))
    question_seg_ratio = round(question_seg_count / total_segs, 3) if total_segs > 0 else 0.0
    if total_segs >= q_min_segs:
        if question_seg_ratio > q_block:
            _push_v2_block_or_warn(
                f"[听感红线 LS08_QUESTION_RATIO] 全片含问号段占比 {question_seg_ratio:.2f}（{question_seg_count}/{total_segs}）> {q_block:.2f} 阻断线，设问过多易显套路化"
            )
        elif question_seg_ratio > q_warn:
            warnings.append(
                f"[听感提示 LS08_QUESTION_RATIO] 全片含问号段占比 {question_seg_ratio:.2f}（{question_seg_count}/{total_segs}）> {q_warn:.2f} 告警线"
            )

    opener_len = int(cfg.get("openerPrefixLen", 4))
    opener_win = int(cfg.get("openerRepeatWindow", 4))
    opener_warn = int(cfg.get("openerRepeatWarn", 2))
    opener_block = int(cfg.get("openerRepeatBlock", 3))
    prefixes = [_PUNCT_STRIP_RE.sub("", e["text"])[:opener_len] for e in entries]
    opener_repeats: list[str] = []
    for i in range(len(prefixes)):
        if len(prefixes[i]) < opener_len:
            continue
        for j in range(i + 1, min(len(prefixes), i + opener_win + 1)):
            if prefixes[i] == prefixes[j]:
                opener_repeats.append(f"{entries[i]['shot_id']}/{entries[j]['shot_id']}:「{prefixes[i]}」")
    if len(opener_repeats) >= opener_block:
        _push_v2_block_or_warn(
            f"[听感红线 LS08_OPENER_REPEAT] 相邻 {opener_win} 段内段首前 {opener_len} 字重复 {len(opener_repeats)} 次（阻断线 ≥ {opener_block}）：{' / '.join(opener_repeats[:5])}"
        )
    elif len(opener_repeats) >= opener_warn:
        warnings.append(
            f"[听感提示 LS08_OPENER_REPEAT] 相邻 {opener_win} 段内段首前 {opener_len} 字重复 {len(opener_repeats)} 次：{' / '.join(opener_repeats)}"
        )

    # LS09: 段长变速（打破匀速模具）
    pacing_min_segs = int(cfg.get("pacingMinSegments", 8))
    pacing_cv_block = float(cfg.get("pacingCvBlock", 0.12))
    pacing_min_short_block = int(cfg.get("pacingMinShortCharsBlock", 95))
    pacing_cv_warn = float(cfg.get("pacingCvWarn", 0.16))
    seg_net_lengths = [len(_PUNCT_STRIP_RE.sub("", e["text"])) for e in entries]
    mean_seg_len = (sum(seg_net_lengths) / total_segs) if total_segs > 0 else 0.0
    var_seg_len = (sum((v - mean_seg_len) ** 2 for v in seg_net_lengths) / total_segs) if total_segs > 0 else 0.0
    pacing_cv = round((math.sqrt(var_seg_len) / mean_seg_len), 3) if mean_seg_len > 0 else 0.0
    min_seg_net_chars = min(seg_net_lengths) if seg_net_lengths else 0
    if total_segs >= pacing_min_segs:
        if pacing_cv < pacing_cv_block and min_seg_net_chars > pacing_min_short_block:
            _push_v2_block_or_warn(
                f"[听感红线 LS09_PACING_VARIANCE] 段长变异系数 cv={pacing_cv:.3f} < {pacing_cv_block} 且最短段 {min_seg_net_chars} 净字 > {pacing_min_short_block}，存在明显匀速模具感（请安排 2–4 段 56–75 字短段）"
            )
        elif pacing_cv < pacing_cv_warn:
            warnings.append(
                f"[听感提示 LS09_PACING_VARIANCE] 段长变异系数 cv={pacing_cv:.3f} < {pacing_cv_warn}（最短段 {min_seg_net_chars} 净字），建议拉开长短段变速"
            )

    # LS10: 同一机构冠名复读（静态词表 + 后缀正则）与直译词
    inst_list = [str(x) for x in cfg.get("institutions", []) if x]
    inst_suffix_str = str(cfg.get("institutionSuffixPattern", "")).strip()
    inst_suffix_re = re.compile(inst_suffix_str) if inst_suffix_str else None
    inst_counts: dict[str, int] = {}
    sorted_insts = sorted(inst_list, key=len, reverse=True)
    for e in entries:
        masked = e["text"]
        if inst_suffix_re is not None:
            def _repl_suffix(m: re.Match) -> str:
                txt = m.group(0)
                canonical = next((nm for nm in sorted_insts if nm in txt), txt)
                inst_counts[canonical] = inst_counts.get(canonical, 0) + 1
                return " " * len(txt)
            masked = inst_suffix_re.sub(_repl_suffix, masked)
        for nm in sorted_insts:
            esc = re.escape(nm)
            is_ascii = bool(re.fullmatch(r"[A-Za-z0-9&.\s]+", nm))
            pat = re.compile(rf"(?<![A-Za-z0-9]){esc}(?![A-Za-z0-9])") if is_ascii else re.compile(esc)
            def _repl_name(m: re.Match, _nm: str = nm) -> str:
                inst_counts[_nm] = inst_counts.get(_nm, 0) + 1
                return " " * len(m.group(0))
            masked = pat.sub(_repl_name, masked)

    inst_warn = int(cfg.get("institutionRepeatWarn", 4))
    inst_block = int(cfg.get("institutionRepeatBlock", 5))
    max_inst_count = 0
    max_inst_name = ""
    for nm, cnt in inst_counts.items():
        if cnt > max_inst_count:
            max_inst_count = cnt
            max_inst_name = nm
        if cnt >= inst_block:
            _push_v2_block_or_warn(
                f"[听感红线 LS10_INSTITUTION_REPEAT] 机构「{nm}」全片冠名复读 {cnt} 次（阻断线 ≥ {inst_block}），二次提及请改用代称"
            )
        elif cnt >= inst_warn:
            warnings.append(
                f"[听感提示 LS10_INSTITUTION_REPEAT] 机构「{nm}」全片出现 {cnt} 次（告警线 ≥ {inst_warn}），建议二次指代降重"
            )

    trans_patterns = [re.compile(p) for p in cfg.get("translationesePatterns", [])]
    trans_hits: list[str] = []
    for e in entries:
        for pat in trans_patterns:
            for m in pat.finditer(e["text"]):
                trans_hits.append(f"{e['shot_id']}:「{m.group(0)}」")
    if trans_hits:
        _push_v2_block_or_warn(
            f"[听感红线 LS10_TRANSLATIONESE] 检测到 {len(trans_hits)} 处直译/公文腔表达：{' / '.join(trans_hits[:5])}"
        )

    # LS11: 外币失锚
    weak_curr_str = str(cfg.get("foreignCurrencyWeakPattern", "")).strip()
    strong_curr_str = str(cfg.get("foreignCurrencyStrongPattern", "")).strip()
    weak_curr_re = re.compile(weak_curr_str) if weak_curr_str else None
    strong_curr_re = re.compile(strong_curr_str) if strong_curr_str else None
    rmb_anchor_res = [re.compile(p) for p in cfg.get("rmbAnchorTerms", [])]
    weak_curr_hits: list[str] = []
    strong_curr_hits: list[str] = []
    for i, e in enumerate(entries):
        win_text = e["text"] + ("\n" + entries[i + 1]["text"] if i + 1 < len(entries) else "")
        if any(r.search(win_text) for r in rmb_anchor_res):
            continue
        if weak_curr_re is not None:
            for m in weak_curr_re.finditer(e["text"]):
                weak_curr_hits.append(f"{e['shot_id']}:「{m.group(0)}」")
        if strong_curr_re is not None:
            for m in strong_curr_re.finditer(e["text"]):
                strong_curr_hits.append(f"{e['shot_id']}:「{m.group(0)}」")
    if weak_curr_hits:
        _push_v2_block_or_warn(
            f"[听感红线 LS11_FOREIGN_CURRENCY_UNANCHORED] 弱体感外币缺少人民币折算锚点：{' / '.join(weak_curr_hits[:5])}"
        )
    if strong_curr_hits:
        warnings.append(
            f"[听感提示 LS11_FOREIGN_CURRENCY_UNANCHORED] 美元/欧元/英镑金额未在本段或下段折算人民币：{' / '.join(strong_curr_hits[:5])}"
        )

    # LS12: 事实增益（仅 v2）
    ls12_violations = 0
    if not is_v2:
        warnings.append(
            "[听感提示 legacy_schema_v1] script.json 未声明 schema_version: 2，LS08–LS11 已降级为告警且跳过 LS12 事实增益校验"
        )
    else:
        allowed_exempt = set(cfg.get("factExemptAllowed", ["hook", "bookend", "beat"]))
        beat_max_count = int(cfg.get("beatMaxCount", 1))
        beat_max_net_chars = int(cfg.get("beatMaxNetChars", 55))
        beat_count = 0
        def _extract_nums(txt: str) -> set[str]:
            return {n.replace(",", "") for n in re.findall(r"\d+(?:[.,]\d+)?", txt)}
        for i, e in enumerate(entries):
            fids = e["fact_ids"]
            exempt = e["fact_exempt"]
            net_len = seg_net_lengths[i]
            if not isinstance(fids, list):
                errors.append(f"[{e['shot_id']}][听感红线 LS12_FACT_GAIN] v2 分镜缺少必填数组 fact_ids")
                ls12_violations += 1
                continue
            if exempt and exempt not in allowed_exempt:
                errors.append(f"[{e['shot_id']}][听感红线 LS12_FACT_GAIN] 非法 fact_exempt={exempt!r}（仅允许 hook/bookend/beat）")
                ls12_violations += 1
            if exempt == "hook" and i != 0:
                errors.append(f"[{e['shot_id']}][听感红线 LS12_FACT_GAIN] fact_exempt='hook' 仅允许用于首段")
                ls12_violations += 1
            if exempt == "bookend" and i != len(entries) - 1:
                errors.append(f"[{e['shot_id']}][听感红线 LS12_FACT_GAIN] fact_exempt='bookend' 仅允许用于末段")
                ls12_violations += 1
            if len(fids) == 0:
                if exempt not in allowed_exempt:
                    errors.append(
                        f"[{e['shot_id']}][听感红线 LS12_FACT_GAIN] fact_ids 为空且无合法 fact_exempt（需 hook/bookend/beat）"
                    )
                    ls12_violations += 1
                elif exempt == "beat":
                    beat_count += 1
                    if beat_count > beat_max_count:
                        errors.append(
                            f"[{e['shot_id']}][听感红线 LS12_FACT_GAIN] fact_exempt='beat' 全片超过上限 {beat_max_count} 段"
                        )
                        ls12_violations += 1
                    if net_len > beat_max_net_chars:
                        errors.append(
                            f"[{e['shot_id']}][听感红线 LS12_FACT_GAIN] fact_exempt='beat' 净字数 {net_len} > {beat_max_net_chars} 上限"
                        )
                        ls12_violations += 1
            elif i > 0 and isinstance(entries[i - 1]["fact_ids"], list) and len(entries[i - 1]["fact_ids"]) > 0:
                prev_key = "|".join(sorted(set(entries[i - 1]["fact_ids"])))
                cur_key = "|".join(sorted(set(fids)))
                if prev_key == cur_key:
                    prev_nums = _extract_nums(entries[i - 1]["text"])
                    cur_nums = _extract_nums(e["text"])
                    if not any(n not in prev_nums for n in cur_nums):
                        errors.append(
                            f"[{e['shot_id']}][听感红线 LS12_FACT_GAIN] 与上一段 {entries[i - 1]['shot_id']} 的 fact_ids 完全相同（{cur_key}）且无新增阿拉伯数字，存在水词复述"
                        )
                        ls12_violations += 1

    return {
        "errors": errors,
        "warnings": warnings,
        "metrics": {
            "schemaVersion": resolved_schema,
            "totalNetChars": total_net_chars,
            "commaCount": comma_count,
            "periodLikeCount": period_like_count,
            "commaRatio": comma_ratio,
            "midClausePeriodCount": len(mid_hits),
            "maxPctPerSegment": max_pct_seen,
            "personaTemplateHits": total_persona_hits,
            "citationPreambleCount": len(cit_hits),
            "spokenAcronymCount": len(acronym_hits),
            "bareDateOpeningCount": len(bare_date_hits),
            "questionSegCount": question_seg_count,
            "questionSegRatio": question_seg_ratio,
            "openerRepeatCount": len(opener_repeats),
            "pacingCv": pacing_cv,
            "minSegNetChars": min_seg_net_chars,
            "maxInstitutionCount": max_inst_count,
            "maxInstitutionName": max_inst_name,
            "translationeseCount": len(trans_hits),
            "weakCurrencyUnanchoredCount": len(weak_curr_hits),
            "strongCurrencyUnanchoredCount": len(strong_curr_hits),
            "ls12Violations": ls12_violations,
        },
    }


def apply_natural_edge_envelope(
    pcm_bytes: bytes,
    *,
    sr: int = DEFAULT_SR,
    fade_in_ms: float = 15.0,
    fade_out_ms: float = 55.0,
    tail_pad_ms: float = 90.0,
) -> bytes:
    """Apply smooth half-cosine fade-in/fade-out and short tail cushion to prevent abrupt cutoff between shots."""
    if not pcm_bytes or len(pcm_bytes) < 4:
        return pcm_bytes
    samples = array.array("h")
    samples.frombytes(pcm_bytes[: len(pcm_bytes) - (len(pcm_bytes) % 2)])
    n = len(samples)
    if n == 0:
        return pcm_bytes
    fi = min(n // 4, max(0, int(round(sr * fade_in_ms / 1000.0))))
    fo = min(n // 2, max(0, int(round(sr * fade_out_ms / 1000.0))))
    for i in range(fi):
        gain = 0.5 - 0.5 * math.cos(math.pi * (i / float(fi)))
        samples[i] = int(round(samples[i] * gain))
    for i in range(fo):
        idx = n - fo + i
        gain = 0.5 + 0.5 * math.cos(math.pi * (i / float(fo)))
        samples[idx] = int(round(samples[idx] * gain))
    pad_samples = max(0, int(round(sr * tail_pad_ms / 1000.0)))
    if pad_samples > 0:
        samples.extend([0] * pad_samples)
    return samples.tobytes()


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    env_file = PROJECT_ROOT / ".env"
    if env_file.is_file():
        for raw_line in env_file.read_text(encoding="utf-8-sig").splitlines():
            line = raw_line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip().strip('"').strip("'")
    for k, v in os.environ.items():
        if v:
            env[k] = v
    return env


def load_studio_settings() -> dict:
    p = CONFIG_DIR / "studio_settings.json"
    if p.is_file():
        try:
            return json.loads(p.read_text(encoding="utf-8-sig"))
        except Exception:
            return {}
    return {}


def _extract_lexicon_pairs(raw: object) -> dict[str, str]:
    out: dict[str, str] = {}
    if isinstance(raw, dict):
        # Support nested structures (both dict & list) for all standard container keys
        for nested_key in ("lexicon", "mappings", "words", "polyphones", "terms", "entries", "items", "rules"):
            sub = raw.get(nested_key)
            if isinstance(sub, (dict, list)):
                out.update(_extract_lexicon_pairs(sub))
        for k, v in raw.items():
            if k.startswith("_") or k in ("lexicon", "mappings", "words", "polyphones", "terms", "entries", "items", "rules", "episode_id", "generated_at", "notes", "audited_by", "verified_at", "cleared_terms", "conflicts_resolved", "promoted_to_system"):
                continue
            if isinstance(k, str) and isinstance(v, str) and k.strip() and v.strip():
                out[k.strip()] = v.strip()
            elif isinstance(k, str) and isinstance(v, dict):
                spoken = v.get("spoken") or v.get("homophone") or v.get("replacement") or v.get("phonetic") or v.get("tts")
                if isinstance(spoken, str) and k.strip() and spoken.strip():
                    out[k.strip()] = spoken.strip()
    elif isinstance(raw, list):
        for item in raw:
            if isinstance(item, dict):
                src = item.get("src") or item.get("word") or item.get("term") or item.get("original") or item.get("source")
                dst = item.get("spoken") or item.get("homophone") or item.get("replacement") or item.get("target") or item.get("tts")
                if isinstance(src, str) and isinstance(dst, str) and src.strip() and dst.strip():
                    out[src.strip()] = dst.strip()
    return out


def load_lexicon(episode_dir: Path, pron_file_override: Path | None = None) -> dict[str, str]:
    """Load episode pronunciation first, then system master_pronunciation.json LAST so system lexicon is ALWAYS the authoritative anchor on any conflict."""
    merged: dict[str, str] = {}
    ep_p = pron_file_override if pron_file_override is not None else (episode_dir / "pronunciation.json")
    env_master = os.environ.get("EVENT_MEDIA_MASTER_PRON_PATH")
    master_p = Path(env_master).resolve() if env_master else (CONFIG_DIR / "master_pronunciation.json")

    for p in (ep_p, master_p):
        if p.is_file():
            try:
                raw = json.loads(p.read_text(encoding="utf-8-sig"))
                merged.update(_extract_lexicon_pairs(raw))
            except Exception as exc:
                print(f"[TTS Warning] 解析发音词表 {p.name} 异常: {exc}", file=sys.stderr)
    return merged


def apply_lexicon(text: str, lex: dict[str, str]) -> tuple[str, list[dict]]:
    """Apply longest-match homophone substitutions to TTS text only, tracking equal-length status & spans."""
    out, hits, _ = apply_lexicon_with_spans(text, lex, [])
    return out, hits


def apply_lexicon_with_spans(
    text: str,
    lex: dict[str, str],
    norm_records: list[dict],
) -> tuple[str, list[dict], list[dict]]:
    """Apply longest-match homophone substitutions while keeping normalized number spoken spans exact."""
    hits: list[dict] = []
    out = text
    records = [
        {
            **rec,
            "spoken_span": list(rec["spoken_span"]) if rec.get("spoken_span") else None,
        }
        for rec in (norm_records or [])
    ]

    for src in sorted(lex.keys(), key=len, reverse=True):
        dst = lex[src]
        if not src or not dst or src == dst:
            continue
        cnt = 0
        search_pos = 0
        while True:
            idx = out.find(src, search_pos)
            if idx < 0:
                break
            src_end = idx + len(src)
            # Protect converted Chinese numeral spans from accidental partial lexicon corruption
            overlaps_num = any(
                rec.get("spoken_span")
                and idx < rec["spoken_span"][1]
                and src_end > rec["spoken_span"][0]
                for rec in records
            )
            if overlaps_num:
                search_pos = src_end
                continue

            out = out[:idx] + dst + out[src_end:]
            delta = len(dst) - len(src)
            if delta != 0:
                for rec in records:
                    sp = rec.get("spoken_span")
                    if sp and sp[0] >= src_end:
                        sp[0] += delta
                        sp[1] += delta
            cnt += 1
            search_pos = idx + len(dst)

        if cnt > 0:
            hits.append({
                "src": src,
                "spoken": dst,
                "count": cnt,
                "equal_length": len(src) == len(dst),
            })
    return out, hits, records


_CN_DIGITS = "零一二三四五六七八九"
_HAN_CHAR_RE = re.compile(r"[\u4e00-\u9fff]")
_CJK_TOKEN_STOP_CHARS = set("，。！？；：、（）《》「」『』“”‘’【】〔〕—…·")
_GROUPED_NUM_CANDIDATE_RE = re.compile(
    r"(?P<sign>[-\u2212])?"
    r"(?P<num>[1-9][0-9]{0,2}(?:,[0-9]{3})+)"
    r"(?P<frac>\.[0-9]+)?"
    r"(?P<pct>\s?[%％‰])?"
)
_UNIT_TAIL_RE = re.compile(
    r"^\s*("
    r"百万欧元|百万美元|千万欧元|千万美元|亿欧元|亿美元|百万英镑|百万日元|千万日元|"
    r"百万元|千万元|万亿|亿元|万元|亿|万|千|百|"
    r"人年|美元|欧元|日元|英镑|港元|人民币|元|小时|分钟|个月|秒|天|年|周|岁|"
    r"平方公里|平方米|立方米|公里|千米|厘米|毫米|微米|纳米|千瓦时|千瓦|兆瓦|千克|毫克|摄氏度|赫兹|字节|"
    r"倍|人|位|名|份|篇|页|行|条|项|次|个|家|座|套|台|辆|件|例|户|吨|米|克|样本|像素|帧|"
    r"kWh|MHz|GHz|kHz|Hz|dBTP|dB|LUFS|GB|MB|KB|TB|km|cm|mm|kg|ms|USD|EUR|RMB|CNY|[mkgs]"
    r")(?=$|[^A-Za-z0-9_])"
)
_VERSION_PREFIX_RE = re.compile(
    r"(?:version|ver\.?|release|build|rev\.?|版本号?|修订版)\s*(?:为|是)?\s*[:：=#.\-]?\s*$",
    re.I,
)
_FILENAME_PREFIX_RE = re.compile(
    r"(?:文件名|文件路径|路径|file(?:name)?|path)\s*(?:为|是)?\s*[:：=]?\s*$",
    re.I,
)
_ID_PREFIX_RE = re.compile(
    r"(?:[\u4e00-\u9fff]{0,2}(?:编号|序号|工号|学号|单号|订单号|发票号|合同号|批号|序列号|凭证号|专利号|"
    r"流水号|型号|货号|票号|题号|案号|标准号|文件号|项目号|账号|卡号|房号|门牌号|档案号|样本号|样品号|"
    r"代号|证号|刊号|卷号|期号|款号|版号)|"
    r"代码|编码|电话|手机|邮编|传真|QQ|SKU|SN|"
    r"ID|No\.?|NO\.?|Ref\.?|Serial|Code|ISBN|ISSN)\s*(?:为|是)?\s*[:：=#\-]?\s*$",
    re.I,
)
_ID_SUFFIX_RE = re.compile(
    r"^\s*号(?=$|[\s，。！？；：、,.!?;:）)》」”的]|码|牌|楼|室|院|厅|线|馆|栋|座|区|库|站|房|位|窗|门|口|台|机|车|船|舰|令|"
    r"文件|文档|样本|样品|选手|工位|展位|专利|标准|案件|订单|合同|提案|方案|测试|实验|记录|条目|房间|车厢|座位|席位|展厅|病房)"
)
_YEAR_PREFIX_RE = re.compile(r"(?:公元前?|年份|year)\s*(?:为|是)?\s*[:：]?\s*$|年\s*[:：]\s*$", re.I)
_YEAR_MONTH_SUFFIX_RE = re.compile(r"^\s*年\s*[0-9]{1,2}\s*月")
_EXT_OR_PATH_TOKEN_RE = re.compile(r"(?:https?://|file://|[/\\_])|\.[A-Za-z][A-Za-z0-9]{0,7}(?:$|[?#])", re.I)


def _four_digit_to_zh(n: int, is_top: bool = True, before_big_unit: bool = False) -> str:
    """Convert an integer 1..9999 into natural Mandarin Chinese cardinal digits."""
    if n <= 0 or n >= 10000:
        raise ValueError(f"Expected 1..9999, got {n}")
    d3 = n // 1000
    d2 = (n // 100) % 10
    d1 = (n // 10) % 10
    d0 = n % 10
    digits = [d3, d2, d1, d0]
    units = ["千", "百", "十", ""]

    # Leading 10..19 omits "一" at the top of a standalone number ("十万", "十五"),
    # but keeps "一十" after higher places ("一千零一十", "十万零一十五").
    if is_top and d3 == 0 and d2 == 0 and d1 == 1:
        return "十" + ("" if d0 == 0 else _CN_DIGITS[d0])

    first_nz = next(i for i, d in enumerate(digits) if d != 0)
    last_nz = max(i for i, d in enumerate(digits) if d != 0)
    out: list[str] = []
    need_zero = False

    for idx in range(first_nz, last_nz + 1):
        d = digits[idx]
        if d == 0:
            need_zero = True
            continue
        if need_zero:
            out.append("零")
            need_zero = False
        if d == 2:
            if idx == 0:
                ch = "两"
            elif idx == 1:
                ch = "两" if d3 == 0 else "二"
            elif idx == 2:
                ch = "二"
            else:
                ch = "两" if (before_big_unit and d3 == 0 and d2 == 0 and d1 == 0) else "二"
        else:
            ch = _CN_DIGITS[d]
        out.append(ch + units[idx])
    return "".join(out)


def _int_to_zh_rec(n: int, is_top: bool = True, before_big_unit: bool = False) -> str:
    if n == 0:
        return "零"
    if n >= 100_000_000:
        yi = n // 100_000_000
        rem = n % 100_000_000
        yi_str = _int_to_zh_rec(yi, is_top=is_top, before_big_unit=True) + "亿"
        if rem == 0:
            return yi_str
        if rem < 10_000_000:
            return yi_str + "零" + _int_to_zh_rec(rem, is_top=False, before_big_unit=False)
        return yi_str + _int_to_zh_rec(rem, is_top=False, before_big_unit=False)
    if n >= 10_000:
        wan = n // 10_000
        rem = n % 10_000
        wan_str = _four_digit_to_zh(wan, is_top=is_top, before_big_unit=True) + "万"
        if rem == 0:
            return wan_str
        if rem < 1_000:
            return wan_str + "零" + _four_digit_to_zh(rem, is_top=False, before_big_unit=False)
        return wan_str + _four_digit_to_zh(rem, is_top=False, before_big_unit=False)
    return _four_digit_to_zh(n, is_top=is_top, before_big_unit=before_big_unit)


def int_to_chinese_cardinal(n: int) -> str:
    """Convert any non-negative integer into natural Mandarin Chinese cardinal words."""
    if n < 0:
        return "负" + _int_to_zh_rec(-n, is_top=True, before_big_unit=False)
    return _int_to_zh_rec(n, is_top=True, before_big_unit=False)


def decimal_to_chinese_cardinal(
    int_str: str,
    frac_str: str | None = None,
    is_negative: bool = False,
    pct_symbol: str | None = None,
) -> str:
    """Convert parsed integer + optional digit-by-digit decimal + sign + %/‰ into Chinese speech."""
    core_zh = int_to_chinese_cardinal(int(int_str))
    if frac_str:
        frac_zh = "点" + "".join(_CN_DIGITS[int(ch)] for ch in frac_str)
        core_zh += frac_zh
    if pct_symbol:
        sym = pct_symbol.strip()
        prefix = "千分之" if sym == "‰" else "百分之"
        core_zh = prefix + core_zh
    if is_negative:
        core_zh = "负" + core_zh
    return core_zh


def _is_han_char(ch: str) -> bool:
    return bool(ch and _HAN_CHAR_RE.match(ch))


def _is_foreign_word_char(ch: str) -> bool:
    """True for ASCII letters/digits or non-Han Unicode alphanumeric chars (distinct from Chinese Han context)."""
    return bool(ch and ch.isalnum() and not _is_han_char(ch))


def _is_token_boundary_char(ch: str) -> bool:
    """Stop contiguous path/URL/filename scanning on whitespace, Han characters, or CJK punctuation."""
    return bool(ch.isspace() or _is_han_char(ch) or ch in _CJK_TOKEN_STOP_CHARS)


def _contiguous_non_ws_token(text: str, start: int, end: int) -> str:
    left = start
    while left > 0 and not _is_token_boundary_char(text[left - 1]):
        left -= 1
    right = end
    while right < len(text) and not _is_token_boundary_char(text[right]):
        right += 1
    return text[left:right]


def normalize_tts_grouped_numbers(text: str) -> tuple[str, list[dict]]:
    """
    Recognize valid comma-grouped numbers with context/unit guards and convert them into
    Chinese natural cardinal words for Doubao TTS synthesis only.

    - Valid: 15,000 人年 / 12,690 美元 / 1,847.1 百万欧元 / -1,250.5% / multiple numbers.
    - Never misconverted: years, version numbers, filenames/paths, IDs/codes,
      Chinese-comma or space-separated digits, malformed digit groups, or ordinary clause commas.
    """
    s = str(text or "")
    if not s or "," not in s:
        return s, []

    accepted: list[dict] = []
    prev_raw_end = -1

    for m in _GROUPED_NUM_CANDIDATE_RE.finditer(s):
        raw_sign = m.group("sign") or ""
        num_str = m.group("num")
        frac_group = m.group("frac") or ""
        pct_group = m.group("pct") or ""

        raw_start = m.start()
        num_start = m.start("num")
        num_end = m.end("frac") if frac_group else m.end("num")
        raw_end = m.end()

        is_negative = False
        eff_start = num_start

        if raw_sign:
            prev_before_sign = s[raw_start - 1] if raw_start > 0 else ""
            if raw_sign == "-" and (_is_foreign_word_char(prev_before_sign) or prev_before_sign == "_"):
                # Allow range like `10,000-15,000` only if immediately preceded by an accepted grouped number;
                # reject IDs/codes like `EV-12,690` or `005-12,690`, while allowing tight CJK prefix like `亏损-15,000人年`.
                if raw_start == prev_raw_end:
                    is_negative = False
                    eff_start = num_start
                else:
                    continue
            elif prev_before_sign in {"/", "\\", "#", "@", "."}:
                continue
            elif prev_before_sign == "," and raw_start >= 2 and s[raw_start - 2].isdigit():
                continue
            else:
                is_negative = True
                eff_start = raw_start

        prev_ch = s[eff_start - 1] if eff_start > 0 else ""
        if not is_negative and prev_ch:
            if prev_ch == "-" and eff_start - 1 != prev_raw_end:
                continue
            if prev_ch in {".", "_", "/", "\\", "#", "@"} or _is_foreign_word_char(prev_ch):
                continue
            if prev_ch in {":", ","} and eff_start >= 2 and s[eff_start - 2].isdigit():
                continue

        after_num = s[num_end:]
        if after_num:
            nxt = after_num[0]
            if nxt.isdigit():
                continue
            if nxt == "," and len(after_num) > 1 and after_num[1].isdigit():
                continue
            if nxt == "." and len(after_num) > 1 and (
                _is_foreign_word_char(after_num[1]) or after_num[1] == "_"
            ):
                continue
            if nxt in {"_", "\\", "#", "@"}:
                continue
            if nxt == ":" and len(after_num) > 1 and (
                _is_foreign_word_char(after_num[1]) or after_num[1] == "_"
            ):
                continue
            if nxt == "/" and re.match(r"^/[A-Za-z0-9_.-]", after_num):
                continue
            if nxt == "-" and len(after_num) > 1 and (
                _is_foreign_word_char(after_num[1]) or after_num[1] == "_"
            ):
                # Allow `10,000-15,000` only when right side starts another valid grouped number
                if not re.match(r"^-[1-9][0-9]{0,2}(?:,[0-9]{3})+(?:\.[0-9]+)?(?=$|[^A-Za-z0-9_.,])", after_num):
                    continue
            if nxt.isalpha() and nxt.isascii():
                ascii_tail = re.match(r"^[A-Za-z0-9_.-]+", after_num)
                if ascii_tail:
                    tail_tok = ascii_tail.group(0)
                    if "_" in tail_tok or any(c.isdigit() for c in tail_tok) or re.search(r"\.[A-Za-z0-9_]", tail_tok):
                        continue
                # Reject ASCII identifiers/codes glued directly after the number unless it is a recognized ASCII unit
                if not pct_group and not _UNIT_TAIL_RE.match(after_num):
                    continue

        # Check contiguous ASCII/path token (bounded by whitespace/CJK) for filename / URL / path signatures
        whole_tok = _contiguous_non_ws_token(s, eff_start, num_end)
        if _EXT_OR_PATH_TOKEN_RE.search(whole_tok):
            # Allow `15,000/人年` or `12,690/篇` where `/` is followed by CJK unit
            is_cjk_per_unit = bool(
                re.match(r"^[-\u2212]?[1-9][0-9]{0,2}(?:,[0-9]{3})+(?:\.[0-9]+)?/$", whole_tok)
                and re.match(r"^/[\u4e00-\u9fff]+", after_num)
            )
            if not is_cjk_per_unit:
                continue

        # Clause-level semantic context guards (version / filename / ID / calendar year)
        clause_before = re.split(r"[，。！？；;!?\n]", s[:eff_start])[-1]
        if _VERSION_PREFIX_RE.search(clause_before):
            continue
        if _FILENAME_PREFIX_RE.search(clause_before):
            continue
        if _ID_PREFIX_RE.search(clause_before):
            continue
        if not pct_group and (
            _ID_SUFFIX_RE.match(after_num)
            or (re.search(r"第\s*$", clause_before) and re.match(r"^\s*号", after_num))
            or (re.search(r"第\s*$", clause_before) and re.match(r"^-[1-9][0-9]{0,2}(?:,[0-9]{3})+\s*号", after_num))
        ):
            continue

        int_clean = num_str.replace(",", "")
        frac_clean = frac_group[1:] if frac_group else None
        int_val = int(int_clean)
        if frac_clean is None and not pct_group and not is_negative and 1000 <= int_val <= 2999:
            if _YEAR_PREFIX_RE.search(clause_before) or _YEAR_MONTH_SUFFIX_RE.match(after_num):
                continue

        # Unit recognition
        unit = ""
        if pct_group:
            unit = pct_group.strip()
        else:
            unit_m = _UNIT_TAIL_RE.match(s[raw_end:])
            if unit_m:
                unit = unit_m.group(1)

        spoken_token = decimal_to_chinese_cardinal(
            int_clean,
            frac_clean,
            is_negative=is_negative,
            pct_symbol=pct_group.strip() if pct_group else None,
        )

        num_value: int | float = float(f"{'-' if is_negative else ''}{int_clean}.{frac_clean}") if frac_clean else (
            -int_val if is_negative else int_val
        )
        if pct_group:
            ctx_kind = "percent"
        elif is_negative:
            ctx_kind = "negative_quantity"
        elif frac_clean is not None:
            ctx_kind = "decimal_quantity"
        else:
            ctx_kind = "quantity"

        accepted.append({
            "index": len(accepted),
            "source_token": s[eff_start:raw_end],
            "core_number_token": s[num_start:num_end],
            "spoken_token": spoken_token,
            "numeric_value": num_value,
            "is_negative": is_negative,
            "is_percent": bool(pct_group),
            "percent_symbol": pct_group.strip() if pct_group else "",
            "unit": unit,
            "context_kind": ctx_kind,
            "source_span": [eff_start, raw_end],
        })
        prev_raw_end = raw_end

    if not accepted:
        return s, []

    # Rebuild normalized text while cleanly stripping pure CJK-to-number padding spaces
    # (e.g. "相当于 15,000 人年" -> "相当于一万五千人年") without gluing separate numbers ("1,200 15,000")
    out_parts: list[str] = []
    out_len = 0
    pos = 0

    for idx, rec in enumerate(accepted):
        eff_start, raw_end = rec["source_span"]
        gap = s[pos:eff_start]
        if gap:
            # Strip trailing padding spaces in gap only when preceded by a real CJK Han character
            # (never stripping between two adjacent converted numbers like "1,200 15,000").
            gap_no_sp = gap.rstrip(" \t")
            if len(gap_no_sp) < len(gap) and gap_no_sp and _is_han_char(gap_no_sp[-1]):
                gap = gap_no_sp
            out_parts.append(gap)
            out_len += len(gap)

        spk_start = out_len
        spoken_tok = rec["spoken_token"]
        out_parts.append(spoken_tok)
        out_len += len(spoken_tok)
        rec["spoken_span"] = [spk_start, out_len]

        pos = raw_end
        # Strip spaces right after the converted number if directly followed by a CJK Han character
        next_start = accepted[idx + 1]["source_span"][0] if idx + 1 < len(accepted) else len(s)
        probe = pos
        while probe < next_start and s[probe] in (" ", "\t"):
            probe += 1
        if probe > pos and probe < next_start and _is_han_char(s[probe]):
            pos = probe

    if pos < len(s):
        out_parts.append(s[pos:])

    return "".join(out_parts), accepted


def prepare_tts_spoken_text(raw_text: str, lexicon: dict[str, str] | None = None) -> dict:
    """Full shared Doubao TTS text preparation: clean tags -> grouped numbers -> lexicon."""
    cleaned_tts = clean_tts_input(raw_text)
    normalized_tts, norm_records = normalize_tts_grouped_numbers(cleaned_tts)
    spoken_text, hits, updated_records = apply_lexicon_with_spans(
        normalized_tts,
        lexicon or {},
        norm_records,
    )
    return {
        "cleaned_text": cleaned_tts,
        "normalized_text": normalized_tts,
        "spoken_text": spoken_text,
        "lexicon_hits": hits,
        "number_mappings": updated_records,
    }


def _find_display_span(
    display_text: str,
    source_token: str,
    core_token: str,
    cursor: int,
    unit: str = "",
    source_span: list[int] | None = None,
    cleaned_text: str = "",
) -> tuple[list[int] | None, int]:
    if not display_text:
        return None, cursor

    src_st = int(source_span[0]) if source_span and len(source_span) == 2 else -1
    src_ed = int(source_span[1]) if source_span and len(source_span) == 2 else -1
    left_ctx = cleaned_text[max(0, src_st - 6):src_st] if cleaned_text and src_st >= 0 else ""
    right_ctx = cleaned_text[src_ed:src_ed + 6] if cleaned_text and src_ed >= 0 else ""

    for needle in (source_token, core_token):
        if not needle:
            continue
        candidates: list[int] = []
        pos = cursor
        while True:
            idx = display_text.find(needle, pos)
            if idx < 0:
                break
            candidates.append(idx)
            pos = idx + 1
        if not candidates and cursor > 0:
            pos = 0
            while True:
                idx = display_text.find(needle, pos)
                if idx < 0:
                    break
                candidates.append(idx)
                pos = idx + 1
        if not candidates:
            continue
        if len(candidates) == 1:
            idx = candidates[0]
            end = idx + len(needle)
            return [idx, end], end

        best_idx = candidates[0]
        best_score = -10**9
        for idx in candidates:
            end = idx + len(needle)
            score = 0
            if idx == src_st:
                score += 4
            if left_ctx:
                cand_left = display_text[max(0, idx - len(left_ctx)):idx]
                for k in range(1, min(len(left_ctx), len(cand_left)) + 1):
                    if left_ctx[-k] == cand_left[-k]:
                        score += 2
                    else:
                        break
            if right_ctx:
                cand_right = display_text[end:end + len(right_ctx)]
                for k in range(min(len(right_ctx), len(cand_right))):
                    if right_ctx[k] == cand_right[k]:
                        score += 2
                    else:
                        break
            if unit:
                tail = display_text[end:].lstrip()
                if tail.startswith(unit):
                    score += 6
            clause_left = re.split(r"[，。！？；;!?\n]", display_text[:idx])[-1]
            if (
                _ID_PREFIX_RE.search(clause_left)
                or _VERSION_PREFIX_RE.search(clause_left)
                or _FILENAME_PREFIX_RE.search(clause_left)
                or _ID_SUFFIX_RE.match(display_text[end:])
                or (re.search(r"第\s*$", clause_left) and re.match(r"^\s*号", display_text[end:]))
            ):
                score -= 20
            if score > best_score:
                best_score = score
                best_idx = idx

        end = best_idx + len(needle)
        return [best_idx, end], end
    return None, cursor


def map_words_to_number_alignments(
    words: list[dict],
    spoken_text: str,
    norm_records: list[dict],
    display_text: str = "",
    cleaned_text: str = "",
) -> list[dict]:
    """
    Map Chinese word-level alignment entries (`words`) back to original grouped-number spans
    in `text` and `display_text`, annotating matching words and producing `number_alignments[]`.
    """
    if not norm_records:
        return []

    non_ws: list[tuple[int, str]] = [
        (orig_i, ch) for orig_i, ch in enumerate(spoken_text) if not ch.isspace()
    ]
    compact_str = "".join(ch for _, ch in non_ws)
    compact_cursor = 0

    word_spans: list[tuple[int, int] | None] = [None] * len(words)
    clean_toks = ["".join(str(w.get("word") or "").split()) for w in words]
    for w_idx, tok in enumerate(clean_toks):
        if not tok:
            continue
        found = -1
        if compact_str.startswith(tok, compact_cursor):
            found = compact_cursor
        else:
            # Allow skipping a few punctuation characters immediately ahead
            near_limit = min(len(compact_str), compact_cursor + 6)
            found = compact_str.find(tok, compact_cursor, near_limit)
            if found < 0:
                far_limit = min(len(compact_str), compact_cursor + 48)
                cand = compact_str.find(tok, compact_cursor, far_limit)
                if cand >= 0:
                    # Confirm larger jump using next word token when current token is 1 char
                    if len(tok) >= 2:
                        found = cand
                    elif w_idx + 1 < len(clean_toks) and clean_toks[w_idx + 1]:
                        nxt_tok = clean_toks[w_idx + 1]
                        nxt_pos = compact_str.find(nxt_tok, cand + len(tok), min(len(compact_str), cand + len(tok) + 6))
                        if nxt_pos >= 0:
                            found = cand
        if found >= 0:
            c_end = found + len(tok)
            w_spk_start = non_ws[found][0]
            w_spk_end = non_ws[c_end - 1][0] + 1
            word_spans[w_idx] = (w_spk_start, w_spk_end)
            compact_cursor = c_end

    disp_cursor = 0
    number_alignments: list[dict] = []

    for rec in norm_records:
        spk_span = rec.get("spoken_span") or [0, 0]
        spk_st, spk_ed = int(spk_span[0]), int(spk_span[1])
        disp_span, disp_cursor = _find_display_span(
            display_text,
            rec.get("source_token", ""),
            rec.get("core_number_token", ""),
            disp_cursor,
            unit=rec.get("unit", ""),
            source_span=rec.get("source_span"),
            cleaned_text=cleaned_text,
        )

        matched_indices: list[int] = []
        for w_idx, wsp in enumerate(word_spans):
            if wsp is None:
                continue
            if wsp[0] < spk_ed and wsp[1] > spk_st:
                matched_indices.append(w_idx)

        if matched_indices:
            first_i = min(matched_indices)
            last_i = max(matched_indices)
            for idx in range(first_i, last_i + 1):
                words[idx]["source_number"] = rec["source_token"]
                words[idx]["source_span"] = rec["source_span"]
                if disp_span is not None:
                    words[idx]["display_span"] = disp_span
                words[idx]["spoken_number_span"] = spk_span

            first_w = words[first_i]
            last_w = words[last_i]
            num_start_s = float(first_w["start_s"])
            num_end_s = max(num_start_s, float(last_w["end_s"]))
            num_start_f = int(first_w["start_frame"])
            num_end_f = max(num_start_f + 1, int(last_w["end_frame"]))
            num_local_st_f = int(first_w["local_start_frame"])
            num_local_ed_f = max(num_local_st_f + 1, int(last_w["local_end_frame"]))
            spoken_words = [str(words[i]["word"]) for i in range(first_i, last_i + 1)]
            word_range = [first_i, last_i]
        else:
            num_start_s = 0.0
            num_end_s = 0.0
            num_start_f = 0
            num_end_f = 0
            num_local_st_f = 0
            num_local_ed_f = 0
            spoken_words = []
            word_range = None

        number_alignments.append({
            "index": rec["index"],
            "source_token": rec["source_token"],
            "core_number_token": rec["core_number_token"],
            "spoken_token": rec["spoken_token"],
            "numeric_value": rec["numeric_value"],
            "is_negative": rec["is_negative"],
            "is_percent": rec["is_percent"],
            "unit": rec["unit"],
            "context_kind": rec["context_kind"],
            "source_span": rec["source_span"],
            "display_span": disp_span,
            "spoken_span": spk_span,
            "word_index_range": word_range,
            "spoken_words": spoken_words,
            "start_s": round(num_start_s, 4),
            "end_s": round(num_end_s, 4),
            "start_frame": num_start_f,
            "end_frame": num_end_f,
            "local_start_frame": num_local_st_f,
            "local_end_frame": num_local_ed_f,
        })

    return number_alignments


def clean_tts_input(raw_text: str) -> str:
    s = str(raw_text or "").strip()
    s = re.sub(r"<break\b[^>]*\/?>", "，", s, flags=re.I)
    s = re.sub(r"\[(?:pause|breath|sil|break)(?:=[^\]]*)?\]", "，", s, flags=re.I)
    s = re.sub(r"\|+", "，", s)
    s = re.sub(r"\s+", " ", s)
    return s.strip()


def resolve_tts_credentials(env: dict[str, str], settings: dict, args: argparse.Namespace) -> dict:
    tts_cfg = settings.get("tts") if isinstance(settings.get("tts"), dict) else {}
    api_key = (
        getattr(args, "api_key", None)
        or tts_cfg.get("api_key")
        or tts_cfg.get("apiKey")
        or env.get("DOUBAO_API_KEY")
        or env.get("VOLC_TTS_API_KEY")
        or env.get("TTS_API_KEY")
        or ""
    ).strip()
    app_id = (
        getattr(args, "app_id", None)
        or tts_cfg.get("app_id")
        or tts_cfg.get("appId")
        or env.get("VOLC_TTS_APP_ID")
        or ""
    ).strip()
    access_token = (
        getattr(args, "access_token", None)
        or tts_cfg.get("access_token")
        or tts_cfg.get("accessToken")
        or env.get("VOLC_TTS_ACCESS_TOKEN")
        or ""
    ).strip()
    voice_id = (
        getattr(args, "voice", None)
        or tts_cfg.get("voice_id")
        or tts_cfg.get("voiceId")
        or env.get("VOLC_VOICE_ID")
        or DEFAULT_VOICE_ID
    ).strip()
    env_base_url = (os.environ.get("EVENT_MEDIA_TTS_BASE_URL") or "").strip()
    base_url = (
        getattr(args, "base_url", None)
        or env_base_url
        or tts_cfg.get("endpoint")
        or tts_cfg.get("base_url")
        or env.get("DOUBAO_TTS_BASE_URL")
        or DEFAULT_BASE_URL
    ).strip().rstrip("/")
    # Normalize if user pasted full streaming URL in endpoint
    if base_url.endswith("/streaming"):
        base_url = base_url[: -len("/streaming")].rsplit("/", 1)[0]

    return {
        "api_key": api_key,
        "app_id": app_id,
        "access_token": access_token,
        "voice_id": voice_id,
        "base_url": base_url,
    }


def synth_doubao_v3(
    text: str,
    creds: dict,
    speed_pct: int = 0,
    instructions: list[str] | None = None,
    enable_subtitle: bool = True,
    sample_rate: int = DEFAULT_SR,
    timeout_s: int = 180,
) -> tuple[bytes, list[dict]]:
    api_key = creds["api_key"]
    app_id = creds["app_id"]
    access_token = creds["access_token"]
    voice_id = creds["voice_id"]
    base_url = creds["base_url"]

    if api_key.startswith("ark-"):
        raise RuntimeError("检测到 ark- 方舟密钥：豆包语音 3.0 接口需使用语音控制台 X-Api-Key (DOUBAO_API_KEY)，ark- 密钥会返回 401")

    headers = {
        "Content-Type": "application/json",
        "X-Request-Id": str(uuid.uuid4()),
    }
    if api_key:
        headers["X-Api-Key"] = api_key
    elif app_id and access_token:
        headers["X-Api-App-Id"] = app_id
        headers["X-Api-Access-Key"] = access_token
    else:
        raise RuntimeError("缺少豆包 TTS 凭证：请在 .env 或系统设置中配置 DOUBAO_API_KEY（或 VOLC_TTS_APP_ID + VOLC_TTS_ACCESS_TOKEN）")

    speed_ratio = max(0.6, min(1.5, 1.0 + (speed_pct / 100.0)))
    voice_settings: dict = {"speed": round(speed_ratio, 3)}
    if instructions:
        voice_settings["instructions"] = instructions

    # Normalize any valid grouped numbers right at the shared Doubao synthesis boundary too
    # (idempotent if already normalized upstream; never sends raw 15,000 to the engine).
    synth_text, _ = normalize_tts_grouped_numbers(text)

    payload = {
        "text": synth_text,
        "model_id": DEFAULT_MODEL,
        "output_format": {"format": "pcm", "sample_rate": sample_rate},
        "enable_subtitle": enable_subtitle,
        "voice_settings": voice_settings,
    }

    url = f"{base_url}/{voice_id}/streaming"
    req = urllib.request.Request(
        url,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        method="POST",
        headers=headers,
    )

    last_err: Exception | None = None
    for attempt in range(3):
        try:
            resp = urllib.request.urlopen(req, timeout=timeout_s)
            blob = bytearray()
            aligns: list[dict] = []
            buf = b""
            while True:
                chunk = resp.read(8192)
                if not chunk:
                    break
                buf += chunk
                while b"\n" in buf:
                    line, buf = buf.split(b"\n", 1)
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        ev = json.loads(line.decode("utf-8"))
                    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                        raise RuntimeError(f"豆包 TTS 流式 JSON 损坏: {exc}") from exc
                    ev_type = ev.get("event")
                    if ev_type == "audio" and ev.get("audio"):
                        blob.extend(base64.b64decode(ev["audio"]))
                    elif ev_type == "alignment":
                        aligns.append(ev)
                    elif ev_type == "error":
                        err_obj = ev.get("error") or {}
                        raise RuntimeError(f"豆包 TTS 流内错误 {err_obj.get('code')}: {err_obj.get('message')}")
            if buf.strip():
                try:
                    ev = json.loads(buf.decode("utf-8"))
                except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                    raise RuntimeError(f"豆包 TTS 流式尾缓冲损坏: {exc}") from exc
                if ev.get("event") == "audio" and ev.get("audio"):
                    blob.extend(base64.b64decode(ev["audio"]))
                elif ev.get("event") == "alignment":
                    aligns.append(ev)
                elif ev.get("event") == "error":
                    err_obj = ev.get("error") or {}
                    raise RuntimeError(f"豆包 TTS 流内错误 {err_obj.get('code')}: {err_obj.get('message')}")
            if not blob:
                raise RuntimeError("豆包 TTS 返回空音频流")
            if len(blob) % 2 == 1:
                raise RuntimeError(f"豆包 TTS 返回非偶数长度 PCM 流（{len(blob)} 字节）")
            if enable_subtitle:
                expected_chars = _norm_alnum(synth_text)
                got_chars = _norm_alnum("".join(str(w.get("word") or "") for ev in aligns for w in (ev.get("words") or [])))
                if expected_chars and len(got_chars) < max(1, int(len(expected_chars) * 0.75)):
                    raise RuntimeError(f"豆包 TTS 词级对齐不完整（{len(got_chars)}/{len(expected_chars)}）")
            return bytes(blob), aligns
        except urllib.error.HTTPError as http_err:
            err_body = http_err.read().decode("utf-8", "replace")[:400]
            last_err = RuntimeError(f"豆包 TTS HTTP {http_err.code}: {err_body}")
            if http_err.code in (401, 403, 400):
                raise last_err
            if attempt < 2:
                time.sleep(0.8 * (attempt + 1))
        except urllib.error.URLError as url_err:
            if _is_sandbox_network_error(url_err):
                raise SandboxNetworkBlockedError(
                    f"[SANDBOX_NETWORK_BLOCKED] 外网或 DNS 被沙盒拦截（{url_err}），请显式开启联网权限后重试"
                ) from url_err
            last_err = url_err
            if attempt < 2:
                time.sleep(0.8 * (attempt + 1))
        except Exception as exc:
            if _is_sandbox_network_error(exc):
                raise SandboxNetworkBlockedError(
                    f"[SANDBOX_NETWORK_BLOCKED] 外网或 DNS 被沙盒拦截（{exc}），请显式开启联网权限后重试"
                ) from exc
            last_err = exc
            if attempt < 2:
                time.sleep(0.8 * (attempt + 1))
    raise RuntimeError(str(last_err or "豆包 TTS 请求失败"))


def _resolve_ffmpeg_bin() -> str:
    local = PROJECT_ROOT.parent.parent / ".local-tools" / "bin" / ("ffmpeg.exe" if os.name == "nt" else "ffmpeg")
    return str(local) if local.is_file() else "ffmpeg"


def run_ffmpeg(*args: str) -> str:
    proc = subprocess.run(
        [_resolve_ffmpeg_bin(), "-hide_banner", "-nostdin", *args],
        capture_output=True,
        encoding="utf-8",
        errors="replace",
    )
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg 执行失败:\n{proc.stderr[-800:]}")
    return proc.stderr


def measure_loudnorm_wav(wav_path: Path, target_lufs: float = FULL_TARGET_LUFS, tp_target: float = FULL_TP_TARGET_DBTP) -> dict:
    log = run_ffmpeg(
        "-i", str(wav_path),
        "-af", f"loudnorm=I={target_lufs}:TP={tp_target}:LRA=11:print_format=json",
        "-f", "null", "-",
    )
    matches = re.findall(r"\{[^{}]*\"input_i\"[^{}]*\}", log, re.S)
    if not matches:
        raise RuntimeError(f"FFmpeg 未能解析响度 JSON: {wav_path}")
    return json.loads(matches[-1])


def _measure_pcm_rms_dbfs(pcm: bytes) -> tuple[float, float]:
    if not pcm or len(pcm) < 2:
        raise RuntimeError("PCM 音频为空，无法测量电平")
    samples = array.array("h")
    samples.frombytes(pcm[: len(pcm) - (len(pcm) % 2)])
    if sys.byteorder != "little":
        samples.byteswap()
    n = len(samples)
    sum_sq = sum(s * s for s in samples)
    peak = max(abs(s) for s in samples)
    if peak == 0 or sum_sq == 0:
        raise RuntimeError("PCM 音频为纯静音，无法测量响度")
    rms = math.sqrt(sum_sq / n) / 32768.0
    peak_lin = peak / 32768.0
    # Approximate LUFS from RMS for ultra-short (<400ms) utterances where EBU R128 gating returns -inf
    est_lufs = 20.0 * math.log10(rms) - 0.691
    peak_dbfs = 20.0 * math.log10(peak_lin)
    return est_lufs, peak_dbfs


def measure_pcm_lufs(pcm: bytes, sr: int = DEFAULT_SR) -> tuple[float, float]:
    with tempfile.NamedTemporaryFile(suffix=".pcm", delete=False) as tf:
        tf.write(pcm)
        raw_path = Path(tf.name)
    try:
        log = run_ffmpeg(
            "-f", "s16le", "-ar", str(sr), "-ac", "1", "-i", str(raw_path),
            "-af", f"loudnorm=I={SEG_TARGET_LUFS}:TP={FULL_TP_TARGET_DBTP}:LRA=11:print_format=json",
            "-f", "null", "-",
        )
        matches = re.findall(r"\{[^{}]*\"input_i\"[^{}]*\}", log, re.S)
        if not matches:
            return _measure_pcm_rms_dbfs(pcm)
        d = json.loads(matches[-1])
        in_i = float(d["input_i"])
        in_tp = float(d["input_tp"])
        if not math.isfinite(in_i):
            rms_lufs, peak_dbfs = _measure_pcm_rms_dbfs(pcm)
            return rms_lufs, (in_tp if math.isfinite(in_tp) else peak_dbfs)
        return in_i, (in_tp if math.isfinite(in_tp) else _measure_pcm_rms_dbfs(pcm)[1])
    finally:
        raw_path.unlink(missing_ok=True)


def static_gain_pcm_s16le(pcm: bytes, gain_db: float, ceiling_dbfs: float = SEG_SAMPLE_CEILING_DBFS) -> bytes:
    """Apply pure sample-invariant static linear gain + smooth tanh peak ceiling (zero sample count drift)."""
    if abs(gain_db) < 0.04 or not pcm:
        return pcm
    samples = array.array("h")
    samples.frombytes(pcm)
    gain_lin = 10.0 ** (gain_db / 20.0)
    ceiling = 32767.0 * (10.0 ** (ceiling_dbfs / 20.0))
    headroom = max(1.0, 32767.0 - ceiling)

    for idx in range(len(samples)):
        val = samples[idx] * gain_lin
        mag = abs(val)
        if mag > ceiling:
            val = math.copysign(ceiling + headroom * math.tanh((mag - ceiling) / headroom), val)
        if val > 32767.0:
            samples[idx] = 32767
        elif val < -32768.0:
            samples[idx] = -32768
        else:
            samples[idx] = int(round(val))
    return samples.tobytes()


def normalize_segment_pcm(pcm: bytes, target_lufs: float = SEG_TARGET_LUFS, sr: int = DEFAULT_SR) -> tuple[bytes, float, float, float]:
    before_i, before_tp = measure_pcm_lufs(pcm, sr)
    cur = pcm
    cur_i = before_i
    cur_tp = before_tp
    # 复用首轮测量值（消除此前对同一段未改 PCM 连续跑两遍 ffmpeg loudnorm 的冗余），
    # 利用线性增益对 EBU R128 的平移不变性通常 1 轮即收敛
    for attempt in range(3):
        delta = max(-18.0, min(18.0, target_lufs - cur_i))
        if abs(delta) < 0.25:
            break
        cur = static_gain_pcm_s16le(cur, delta, SEG_SAMPLE_CEILING_DBFS)
        cur_i, cur_tp = measure_pcm_lufs(cur, sr)
    return cur, before_i, cur_i, cur_tp


def write_pcm_to_48k_wav(pcm: bytes, wav_path: Path, sr: int = DEFAULT_SR, channels: int = 1) -> float:
    wav_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix=".pcm", delete=False) as tf:
        tf.write(pcm)
        raw_path = Path(tf.name)
    try:
        try:
            run_ffmpeg(
                "-loglevel", "error", "-y",
                "-f", "s16le", "-ar", str(sr), "-ac", "1", "-i", str(raw_path),
                "-af", "aresample=48000,alimiter=limit=0.794:attack=2:release=40:level=false",
                "-ar", "48000", "-ac", str(channels), "-c:a", "pcm_s16le",
                str(wav_path),
            )
        except RuntimeError as exc:
            if "alimiter" not in str(exc):
                raise
            # 便携版 FFmpeg 可能不含 alimiter 滤镜：降级为纯 48kHz 重采样（前置已有 soft ceiling 保护）
            run_ffmpeg(
                "-loglevel", "error", "-y",
                "-f", "s16le", "-ar", str(sr), "-ac", "1", "-i", str(raw_path),
                "-af", "aresample=48000",
                "-ar", "48000", "-ac", str(channels), "-c:a", "pcm_s16le",
                str(wav_path),
            )
    finally:
        raw_path.unlink(missing_ok=True)
    return len(pcm) / 2.0 / float(sr)


def finalize_full_track_two_pass_linear(full_pcm: bytes, wav_out: Path, sr: int = DEFAULT_SR, target_lufs: float = FULL_TARGET_LUFS) -> tuple[float, float, float]:
    """Two-pass linear loudnorm (`linear=true`) to -14.0 LUFS / <= -1.0 dBTP without dynamic pumping."""
    wav_out.parent.mkdir(parents=True, exist_ok=True)
    run_tag = f"{os.getpid()}.{uuid.uuid4().hex[:8]}"
    raw_wav = wav_out.with_name(f"{wav_out.stem}.{run_tag}.raw48k.wav")
    total_dur_s = write_pcm_to_48k_wav(full_pcm, raw_wav, sr=sr, channels=2)

    try:
        m = measure_loudnorm_wav(raw_wav, target_lufs=target_lufs, tp_target=FULL_TP_TARGET_DBTP)
        af = (
            f"loudnorm=I={target_lufs}:TP={FULL_TP_TARGET_DBTP}:LRA=11"
            f":measured_I={m['input_i']}:measured_TP={m['input_tp']}"
            f":measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}"
            f":offset={m['target_offset']}:linear=true"
        )
        run_ffmpeg(
            "-loglevel", "error", "-y",
            "-i", str(raw_wav),
            "-af", af,
            "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le",
            str(wav_out),
        )
    finally:
        raw_wav.unlink(missing_ok=True)

    # Static micro-trim if two-pass linear landed > 0.30 LU away due to limiter interaction
    limit_lin = 10.0 ** (-1.25 / 20.0)
    for _ in range(2):
        rep = measure_loudnorm_wav(wav_out, target_lufs=target_lufs, tp_target=FULL_TP_TARGET_DBTP)
        cur_i = float(rep["input_i"])
        cur_tp = float(rep["input_tp"])
        err = target_lufs - cur_i
        if abs(err) <= 0.30 and cur_tp <= -1.05:
            return total_dur_s, cur_i, cur_tp
        fix_wav = wav_out.with_name(f"{wav_out.stem}.{run_tag}.fix.wav")
        af_fix = f"volume={err:+.2f}dB,alimiter=limit={limit_lin:.6f}:attack=5:release=50:level=false"
        prefix = ("-loglevel", "error", "-y", "-i", str(wav_out))
        suffix = ("-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", str(fix_wav))
        try:
            try:
                run_ffmpeg(*prefix, "-af", af_fix, *suffix)
            except RuntimeError as exc:
                if "No such filter: 'alimiter'" not in str(exc):
                    raise
                # The bundled Remotion FFmpeg can lack alimiter. Cap the uniform
                # gain using the measured true peak and keep the final QA check.
                safe_gain = min(err, -1.25 - cur_tp)
                run_ffmpeg(*prefix, "-af", f"volume={safe_gain:+.2f}dB", *suffix)
            fix_wav.replace(wav_out)
        finally:
            fix_wav.unlink(missing_ok=True)

    final_rep = measure_loudnorm_wav(wav_out, target_lufs=target_lufs, tp_target=FULL_TP_TARGET_DBTP)
    return total_dur_s, float(final_rep["input_i"]), float(final_rep["input_tp"])


def _norm_alnum(s: str) -> str:
    return "".join(ch.lower() for ch in s if ch.isalnum())


def build_word_alignments(align_events: list[dict], cursor_s: float, dur_s: float, spoken_text: str) -> tuple[list[dict], str]:
    start_frame_global = round(cursor_s * FPS)
    dur_frames = max(1, round(dur_s * FPS))
    end_frame_global = start_frame_global + dur_frames

    words: list[dict] = []
    prev_st_s = cursor_s
    prev_st_f = start_frame_global
    for ev in align_events:
        for w in ev.get("words") or []:
            token = str(w.get("word") or "")
            if not token.strip():
                continue
            try:
                local_st_s = max(0.0, float(w["startTime"]))
                local_ed_s = min(dur_s, max(local_st_s + 0.01, float(w["endTime"])))
            except (KeyError, TypeError, ValueError):
                continue
            abs_st_s = max(prev_st_s, min(cursor_s + dur_s, cursor_s + local_st_s))
            abs_ed_s = max(abs_st_s, min(cursor_s + dur_s, cursor_s + local_ed_s))
            abs_st_f = max(prev_st_f, start_frame_global, min(end_frame_global - 1, round(abs_st_s * FPS)))
            abs_ed_f = max(abs_st_f + 1, min(end_frame_global, round(abs_ed_s * FPS)))
            prev_st_s = abs_st_s
            prev_st_f = abs_st_f
            words.append({
                "word": token,
                "start_s": round(abs_st_s, 4),
                "end_s": round(abs_ed_s, 4),
                "start_frame": abs_st_f,
                "end_frame": abs_ed_f,
                "local_start_frame": abs_st_f - start_frame_global,
                "local_end_frame": abs_ed_f - start_frame_global,
            })

    expected_chars = _norm_alnum(spoken_text)
    got_chars = _norm_alnum("".join(w["word"] for w in words))

    if words and len(got_chars) >= max(1, int(len(expected_chars) * 0.75)):
        return words, "service_word_alignment"

    # Proportional deterministic fallback if streaming alignment events were truncated
    chars = [ch for ch in spoken_text if ch.isalnum()]
    if not chars:
        chars = [spoken_text.strip() or "…"]
    n = len(chars)
    fallback_words: list[dict] = []
    for idx, ch in enumerate(chars):
        local_st_s = (dur_s * idx) / n
        local_ed_s = (dur_s * (idx + 1)) / n
        abs_st_s = cursor_s + local_st_s
        abs_ed_s = cursor_s + local_ed_s
        abs_st_f = max(start_frame_global, min(end_frame_global - 1, round(abs_st_s * FPS)))
        abs_ed_f = max(abs_st_f + 1, min(end_frame_global, round(abs_ed_s * FPS)))
        fallback_words.append({
            "word": ch,
            "start_s": round(abs_st_s, 4),
            "end_s": round(abs_ed_s, 4),
            "start_frame": abs_st_f,
            "end_frame": abs_ed_f,
            "local_start_frame": abs_st_f - start_frame_global,
            "local_end_frame": abs_ed_f - start_frame_global,
        })
    return fallback_words, "proportional_char_fallback"


def extract_segments_from_script(script_data: object) -> list[dict]:
    if isinstance(script_data, dict):
        arr = script_data.get("segments")
        if isinstance(arr, list) and arr:
            schema_ver = script_data.get("schema_version")
            if isinstance(schema_ver, (int, float)) and schema_ver >= 2:
                allowed_exempt = {"hook", "bookend", "beat"}
                total = len(arr)
                for idx, seg in enumerate(arr):
                    if not isinstance(seg, dict):
                        raise RuntimeError(f"script.json (v2) 第 {idx + 1} 段不是合法对象")
                    sid = str(seg.get("id") or seg.get("shot_id") or f"S{idx + 1:02d}")
                    fact_ids = seg.get("fact_ids")
                    if not isinstance(fact_ids, list) or any(not isinstance(x, str) or not x.strip() for x in fact_ids):
                        raise RuntimeError(f"script.json (v2) 分镜 {sid} 缺少有效的 fact_ids 字符串数组")
                    exempt = seg.get("fact_exempt")
                    if exempt not in (None, ""):
                        if str(exempt) not in allowed_exempt:
                            raise RuntimeError(f"script.json (v2) 分镜 {sid} 的 fact_exempt={exempt!r} 非法（仅允许 hook/bookend/beat）")
                        if exempt == "hook" and idx != 0:
                            raise RuntimeError(f"script.json (v2) 分镜 {sid} 的 fact_exempt='hook' 仅允许用于首段")
                        if exempt == "bookend" and idx != total - 1:
                            raise RuntimeError(f"script.json (v2) 分镜 {sid} 的 fact_exempt='bookend' 仅允许用于末段")
                    if len(fact_ids) == 0 and str(exempt or "") not in allowed_exempt:
                        raise RuntimeError(f"script.json (v2) 分镜 {sid} 的 fact_ids 为空时必须显式提供合法 fact_exempt (hook|bookend|beat)")
            return arr
    raise RuntimeError("script.json 必须包含非空的 segments 数组")


def resolve_role_key(seg: dict, idx: int, total: int) -> str:
    raw = str(seg.get("beat_role") or seg.get("tag") or seg.get("role") or "").strip().lower()
    if raw in ROLE_PRESETS:
        return raw
    if "hook" in raw or idx == 0:
        return "hook"
    if "turn" in raw or "twist" in raw or "reversal" in raw:
        return "turn"
    if "climax" in raw or "peak" in raw:
        return "climax"
    if "payoff" in raw or "bookend" in raw or "outro" in raw or idx == total - 1:
        return "payoff"
    if "tension" in raw or "cost" in raw or "conflict" in raw:
        return "tension"
    if "step" in raw or "causal" in raw:
        return "causal_step"
    return "explain"


def run_connection_test(creds: dict) -> int:
    t0 = time.perf_counter()
    try:
        pcm, aligns = synth_doubao_v3(
            "语音连接正常。",
            creds=creds,
            speed_pct=0,
            instructions=["自然平稳地朗读"],
            enable_subtitle=True,
            timeout_s=25,
        )
        latency_ms = round((time.perf_counter() - t0) * 1000)
        dur_s = round(len(pcm) / 2.0 / DEFAULT_SR, 2)
        res = {
            "ok": True,
            "provider": "tts",
            "latency_ms": latency_ms,
            "voice_id": creds["voice_id"],
            "sample_bytes": len(pcm),
            "duration_s": dur_s,
            "alignment_events": len(aligns),
            "detail": f"豆包 TTS 3.0 握手成功（音色 {creds['voice_id']}，返回 {dur_s}s PCM 音频，延迟 {latency_ms}ms）",
        }
        print(json.dumps(res, ensure_ascii=False))
        return 0
    except Exception as exc:
        latency_ms = round((time.perf_counter() - t0) * 1000)
        res = {
            "ok": False,
            "provider": "tts",
            "latency_ms": latency_ms,
            "voice_id": creds.get("voice_id", ""),
            "detail": str(exc),
            "error": str(exc),
        }
        print(json.dumps(res, ensure_ascii=False))
        return 1


def compute_spoken_text_hash_via_node(script_path: Path) -> str:
    """Delegate spoken_text_hash calculation to Node hotwords.mjs (D3=B, single source of truth)."""
    node_env = _node_subprocess_env()
    node_bin = _resolve_node_bin(node_env)
    proc = subprocess.run(
        [node_bin, str(PROJECT_ROOT / "hotwords.mjs"), "spoken-hash", str(script_path)],
        capture_output=True, encoding="utf-8", timeout=30, env=node_env,
    )
    try:
        result = json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"无法读取 spoken-hash 计算结果: {proc.stderr.strip()}") from exc
    if proc.returncode != 0 or not result.get("ok") or not result.get("spoken_text_hash"):
        raise RuntimeError("计算 spoken_text_hash 失败：" + str(result.get("error") or proc.stderr.strip()))
    return str(result["spoken_text_hash"])


def resolve_script_schema_via_node(episode_dir: Path, script_path: Path | None = None) -> int:
    """Delegate schema_version + legacy_v1_topic_ids resolution to Node hotwords.mjs (D5=A+whitelist)."""
    node_env = _node_subprocess_env()
    node_bin = _resolve_node_bin(node_env)
    cmd = [node_bin, str(PROJECT_ROOT / "hotwords.mjs"), "schema-check", str(episode_dir)]
    if script_path is not None:
        cmd.append(str(script_path))
    proc = subprocess.run(
        cmd,
        capture_output=True, encoding="utf-8", timeout=30, env=node_env,
    )
    try:
        result = json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"无法读取 schema-check 校验结果: {proc.stderr.strip()}") from exc
    if proc.returncode != 0 or not result.get("ok") or result.get("schema_version") is None:
        raise RuntimeError(str(result.get("error") or proc.stderr.strip() or "script.json 版本号校验失败"))
    return int(result["schema_version"])


def validate_ear_check_gate(
    episode_dir: Path,
    script_path: Path,
    script_raw: dict,
    *,
    schema_version: int | None = None,
) -> dict:
    """
    阶段 1.5 配音前盲听签章硬锁（仅 v2 硬阻断；v1 仅限 legacy_v1_topic_ids 白名单内单集降级）。
    严禁提供跳过参数（R7）。
    """
    schema_ver = (
        int(schema_version)
        if schema_version is not None
        else resolve_script_schema_via_node(episode_dir, script_path)
    )
    if schema_ver < 2:
        print("[警告 legacy_schema_v1] script.json 为 v1 存量格式，跳过盲听签章硬锁", file=sys.stderr)
        return {"ok": True, "legacy": True, "warning": "legacy_schema_v1"}

    ear_path = episode_dir / "review" / "script-ear-check.json"
    if not ear_path.is_file():
        raise RuntimeError(
            f"配音前盲听签章缺失（未发起任何豆包 API 调用，0 扣费）：缺少 {ear_path}。"
            "请先派独立盲听子代理按 references/script-ear-check.md 审查并签章。"
        )
    try:
        ear_doc = json.loads(ear_path.read_text(encoding="utf-8"))
    except Exception as exc:
        raise RuntimeError(f"盲听签章 JSON 损坏（{ear_path}）：{exc}") from exc

    verdict = str(ear_doc.get("verdict") or "").strip().upper()
    p0_count = ear_doc.get("p0_count")
    reviewer_id = str(ear_doc.get("reviewer_conversation_id") or "").strip()
    recorded_hash = str(ear_doc.get("spoken_text_hash") or "").strip()

    if verdict != "PASS":
        raise RuntimeError(f"配音前盲听未通过（verdict={verdict or 'missing'}），禁止发起豆包 TTS 合成")
    if not isinstance(p0_count, int) or p0_count != 0:
        raise RuntimeError(f"配音前盲听仍有未清零 P0（p0_count={p0_count!r}），禁止发起豆包 TTS 合成")
    if not reviewer_id:
        raise RuntimeError("盲听签章缺少 reviewer_conversation_id（无法审计独立子代理签章），禁止合成")

    current_hash = compute_spoken_text_hash_via_node(script_path)
    if recorded_hash != current_hash:
        raise RuntimeError(
            f"盲听签章已过期：script.json 口播文本已修改（当前 spoken_text_hash={current_hash} ≠ 签章={recorded_hash or 'missing'}），请重新盲听签章！"
        )
    return {"ok": True, "spoken_text_hash": current_hash, "reviewer_conversation_id": reviewer_id}


def load_reviewed_episode(episode_dir: Path, script_path: Path, pron_path: Path) -> dict:
    """Get the exact script and applied lexicon validated by the v2 audit gate."""
    node_env = _node_subprocess_env()
    node_bin = _resolve_node_bin(node_env)
    proc = subprocess.run(
        [node_bin, str(PROJECT_ROOT / "hotwords.mjs"), "snapshot",
         str(episode_dir), str(script_path), str(pron_path)],
        capture_output=True, encoding="utf-8", timeout=30, env=node_env,
    )
    try:
        result = json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        raise RuntimeError("无法读取热词审校结果") from exc
    if proc.returncode != 0 or not result.get("ok"):
        reasons = result.get("blockers") or [result.get("error") or "尚未通过当期热词审校"]
        raise RuntimeError("配音前热词审校未通过：" + "；".join(reasons))
    return result


def main() -> int:
    ap = argparse.ArgumentParser(description="Doubao TTS 3.0 Expressive Synthesis & Alignment Engine")
    ap.add_argument("--episode-dir", default=None, help="Episode directory under 项目输出/<episodeId>")
    ap.add_argument("--script", default=None, help="Path to script.json (or frozen snapshot)")
    ap.add_argument("--pron-file", default=None, help="Optional frozen pronunciation.json snapshot path")
    ap.add_argument("--out-dir", default=None, help="Output cache directory (defaults to <episode-dir>/cache)")
    ap.add_argument("--voice", default=None, help="Override Doubao 3.0 voice_id")
    ap.add_argument("--api-key", default=None, help="Override DOUBAO_API_KEY")
    ap.add_argument("--app-id", default=None, help="Override VOLC_TTS_APP_ID")
    ap.add_argument("--access-token", default=None, help="Override VOLC_TTS_ACCESS_TOKEN")
    ap.add_argument("--base-url", default=None, help="Override TTS endpoint")
    ap.add_argument("--shotcraft-project", type=Path, help="Generate narration tracks in this film project after QA")
    ap.add_argument("--shotcraft-fps", type=float, default=30, help="Target film fps for generated tracks")
    ap.add_argument("--speed-pct", type=int, default=DEFAULT_SPEED_PCT, help="Base synthesis speed percentage (default 12 = 1.12x)")
    ap.add_argument("--emit-voice-full", action="store_true", help="Also synthesize merged voice_full.wav (-14 LUFS) for listening review")
    ap.add_argument("--allow-estimated-alignment", action="store_true", help="Allow proportional char fallback when service word alignment is unavailable")
    ap.add_argument("--cache-only", action="store_true", help="Use cached PCM only; fail if missing")
    ap.add_argument("--profile", choices=["investigation"], default="investigation", help="Project profile for pre-TTS lint (investigation only)")
    ap.add_argument("--lint-only", action="store_true", help="Run zero-cost pre-TTS script & listenability lint only (no Doubao API calls)")
    ap.add_argument("--test-connection", action="store_true", help="Run minimal live TTS connectivity test")
    args = ap.parse_args()

    if args.lint_only:
        if not args.episode_dir and not args.script:
            raise SystemExit("必须提供 --episode-dir 或 --script")
        script_path = Path(args.script).resolve() if args.script else (Path(args.episode_dir).resolve() / "script.json")
        episode_dir = Path(args.episode_dir).resolve() if args.episode_dir else script_path.parent
        if not script_path.is_file():
            raise SystemExit(f"找不到剧本文件: {script_path}")
        script_raw = json.loads(script_path.read_text(encoding="utf-8"))
        try:
            schema_ver = resolve_script_schema_via_node(episode_dir, script_path)
        except RuntimeError as exc:
            print(json.dumps({
                "ok": False,
                "script": str(script_path),
                "errors": [str(exc)],
                "warnings": [],
            }, ensure_ascii=False, indent=2))
            return 2
        segments = extract_segments_from_script(script_raw)
        prepared_specs = [
            {
                "shot_id": str(seg.get("shot_id") or seg.get("id") or f"S{i + 1:02d}"),
                "display_text": str(seg.get("display_text") or seg.get("text") or "").strip(),
                "cleaned_tts": str(seg.get("tts_text") or seg.get("display_text") or seg.get("text") or "").strip(),
                "seg": seg,
                "_schema_version": schema_ver,
            }
            for i, seg in enumerate(segments)
        ]
        resolved_profile = _resolve_episode_profile(episode_dir, getattr(args, "profile", None))
        lint_errors = lint_script_before_tts(prepared_specs, profile=resolved_profile, schema_version=schema_ver)
        listen_res = lint_script_listenability(prepared_specs, schema_version=schema_ver)
        print(json.dumps({
            "ok": len(lint_errors) == 0,
            "script": str(script_path),
            "segmentCount": len(prepared_specs),
            "metrics": listen_res["metrics"],
            "errors": lint_errors,
            "warnings": listen_res["warnings"],
        }, ensure_ascii=False, indent=2))
        return 0 if not lint_errors else 2

    env = load_env()
    settings = load_studio_settings()
    creds = resolve_tts_credentials(env, settings, args)

    if args.test_connection:
        return run_connection_test(creds)

    if not args.episode_dir and not args.script:
        raise SystemExit("必须提供 --episode-dir 或 --script")

    script_path = Path(args.script).resolve() if args.script else (Path(args.episode_dir).resolve() / "script.json")
    episode_dir = Path(args.episode_dir).resolve() if args.episode_dir else script_path.parent
    out_dir = Path(args.out_dir).resolve() if args.out_dir else (episode_dir / "cache")

    if not script_path.is_file():
        raise SystemExit(f"找不到剧本文件: {script_path}")

    script_schema_ver = resolve_script_schema_via_node(episode_dir, script_path)
    pron_path = Path(args.pron_file).resolve() if args.pron_file else episode_dir / "pronunciation.json"
    reviewed = load_reviewed_episode(episode_dir, script_path, pron_path)
    lexicon = reviewed["lexicon"]
    script_raw = reviewed["script"]
    segments = extract_segments_from_script(script_raw)
    validate_ear_check_gate(episode_dir, script_path, script_raw, schema_version=script_schema_ver)

    ready_path = out_dir / "narration-ready.json"
    audio_dir = out_dir / "audio"
    ep_pcm_cache = audio_dir / "pcm_cache"
    audio_dir.mkdir(parents=True, exist_ok=True)
    ep_pcm_cache.mkdir(parents=True, exist_ok=True)

    lock_path = out_dir / ".tts-engine.lock"
    lock_fd = None
    for _ in range(40):
        try:
            lock_fd = os.open(str(lock_path), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            os.write(lock_fd, f"{os.getpid()}:{int(time.time())}\n".encode("utf-8"))
            os.close(lock_fd)
            lock_fd = None
            break
        except FileExistsError:
            try:
                raw_lock = lock_path.read_text(encoding="utf-8").strip()
                parts = raw_lock.split(":")
                lock_pid = int(parts[0]) if parts and parts[0].isdigit() else -1
                lock_ts = int(parts[1]) if len(parts) > 1 and parts[1].isdigit() else 0
                stale = (time.time() - lock_ts) > 1800
                if lock_pid > 1:
                    try:
                        os.kill(lock_pid, 0)
                    except OSError:
                        stale = True
                if stale:
                    lock_path.unlink(missing_ok=True)
                    continue
            except OSError:
                pass
            time.sleep(0.25)
    else:
        raise SystemExit(f"同一分期正在执行 TTS 合成，请稍后重试（锁文件：{lock_path}）")

    try:
        return _run_episode_synthesis(args, episode_dir, out_dir, ready_path, audio_dir, ep_pcm_cache, creds, settings, reviewed, lexicon, segments, script_schema_ver)
    finally:
        lock_path.unlink(missing_ok=True)


def _run_episode_synthesis(args, episode_dir, out_dir, ready_path, audio_dir, ep_pcm_cache, creds, settings, reviewed, lexicon, segments, script_schema_ver: int) -> int:
    ready_path.unlink(missing_ok=True)

    studio_lufs = float(
        (settings.get("studio") or {}).get("target_lufs", FULL_TARGET_LUFS)
        if isinstance(settings.get("studio"), dict)
        else FULL_TARGET_LUFS
    )

    # 阶段 1：预先解析所有分镜元数据与内容寻址缓存键
    prepared_specs: list[dict] = []
    for idx, seg in enumerate(segments):
        shot_id = str(seg.get("id") or seg.get("shot_id") or f"S{idx + 1:02d}").strip()
        role_key = resolve_role_key(seg, idx, len(segments))
        preset = ROLE_PRESETS[role_key]

        raw_tts_text = seg.get("tts_text") or seg.get("vo") or seg.get("text") or seg.get("display_text") or ""
        display_text = seg.get("display_text") or seg.get("text") or raw_tts_text
        prep = prepare_tts_spoken_text(raw_tts_text, lexicon)
        cleaned_tts = prep["cleaned_text"]
        if not cleaned_tts:
            raise RuntimeError(f"分镜 {shot_id} 的配音文本为空")

        gap_s = float(seg.get("gap_before_s")) if seg.get("gap_before_s") is not None else float(preset["gap_before_s"])
        gap_s = max(0.0, min(2.0, gap_s))
        if idx == 0:
            gap_s = 0.0

        spoken_text = prep["spoken_text"]
        voice_dir = str(seg.get("voice_direction") or "").strip()
        raw_speed_pct = int(seg["speed_pct"]) if seg.get("speed_pct") is not None else int(args.speed_pct)
        # 将单段语速夹紧在全片基准 ±4% 以内，防止个别段落脚本覆盖导致全片忽快忽慢
        speed_pct = max(
            int(args.speed_pct) - MAX_PER_SHOT_SPEED_DELTA,
            min(int(args.speed_pct) + MAX_PER_SHOT_SPEED_DELTA, raw_speed_pct),
        )

        instructions = list(EXPRESSIVE_BASE_INSTRUCTIONS) + list(preset["instructions"])
        if voice_dir:
            instructions.append(voice_dir)

        cache_payload = {
            "spoken": spoken_text,
            "voice": creds["voice_id"],
            "speed_pct": speed_pct,
            "instructions": instructions,
            "model": DEFAULT_MODEL,
            "sr": DEFAULT_SR,
            "v": TTS_PRESYNTH_VERSION,
            "num_norm_version": TTS_NUMBER_NORM_VERSION,
        }
        ck = hashlib.sha1(json.dumps(cache_payload, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()[:24]
        prepared_specs.append({
            "idx": idx,
            "seg": seg,
            "shot_id": shot_id,
            "role_key": role_key,
            "cleaned_tts": cleaned_tts,
            "display_text": display_text,
            "spoken_text": spoken_text,
            "hits": prep["lexicon_hits"],
            "norm_records": prep["number_mappings"],
            "gap_s": gap_s,
            "speed_pct": speed_pct,
            "instructions": instructions,
            "ck": ck,
        })

    # 0 费用配音前置硬门禁：在调用任何一次豆包 API 前拦截超长字幕、漏千分位数字、开场黑名单与 LS01–LS12
    resolved_profile = _resolve_episode_profile(episode_dir, getattr(args, "profile", None))
    lint_errors = lint_script_before_tts(prepared_specs, profile=resolved_profile, schema_version=script_schema_ver)
    if lint_errors:
        detail = "\n  - ".join(lint_errors)
        raise SystemExit(
            f"配音前置 0 费用硬门禁拦截（未发起任何豆包 API 调用，0 扣费），请先修正 script.json：\n  - {detail}"
        )

    # 阶段 2：并发执行 TTS 合成与 48kHz 成品级缓存命中/归一化（支持 8 路并发，缓存命中零 FFmpeg 子进程）
    def _process_one_segment(spec: dict) -> dict:
        shot_id = spec["shot_id"]
        ck = spec["ck"]
        ep_pcm_f = ep_pcm_cache / f"{ck}.pcm"
        ep_al_f = ep_pcm_cache / f"{ck}.align.json"
        ep_wav48_f = ep_pcm_cache / f"{ck}.48k.wav"
        ep_meta_f = ep_pcm_cache / f"{ck}.metrics.json"
        sh_pcm_f = LEGACY_TTS_CACHE / f"{ck}.pcm"
        sh_al_f = LEGACY_TTS_CACHE / f"{ck}.align.json"
        seg_wav_path = audio_dir / f"{shot_id}.wav"

        # 极速路径：命中已归一化 48kHz 成品级缓存，0 次 ffmpeg 子进程、0 次 Python 逐采样循环！
        if ep_wav48_f.is_file() and ep_meta_f.is_file() and ep_al_f.is_file() and (not args.emit_voice_full or ep_pcm_f.is_file()):
            try:
                cached_meta = json.loads(ep_meta_f.read_text(encoding="utf-8"))
                align_events = json.loads(ep_al_f.read_text(encoding="utf-8"))
                import shutil as _shutil
                _shutil.copyfile(ep_wav48_f, seg_wav_path)
                norm_pcm = ep_pcm_f.read_bytes() if args.emit_voice_full else b""
                return {
                    **spec,
                    "cache_hit": True,
                    "align_events": align_events,
                    "norm_pcm": norm_pcm,
                    "seg_dur_s": float(cached_meta["seg_dur_s"]),
                    "before_lufs": float(cached_meta["before_lufs"]),
                    "wav_48k_lufs": float(cached_meta["wav_48k_lufs"]),
                    "wav_48k_tp": float(cached_meta["wav_48k_tp"]),
                    "voice_levels_30fps": cached_meta.get("voice_levels_30fps"),
                    "voice_levels_60fps": cached_meta.get("voice_levels_60fps"),
                }
            except Exception:
                pass

        cache_hit = False
        if ep_pcm_f.is_file() and ep_al_f.is_file():
            pcm_raw = ep_pcm_f.read_bytes()
            align_events = json.loads(ep_al_f.read_text(encoding="utf-8"))
            cache_hit = True
        elif sh_pcm_f.is_file() and sh_al_f.is_file():
            pcm_raw = sh_pcm_f.read_bytes()
            align_events = json.loads(sh_al_f.read_text(encoding="utf-8"))
            _atomic_write_bytes(ep_pcm_f, pcm_raw)
            _atomic_write_text(ep_al_f, json.dumps(align_events, ensure_ascii=False))
            cache_hit = True
        elif args.cache_only:
            raise RuntimeError(f"--cache-only 模式下未命中分镜 {shot_id} 的语音缓存 ({ck})")
        else:
            pcm_raw, align_events = synth_doubao_v3(
                spec["spoken_text"],
                creds=creds,
                speed_pct=spec["speed_pct"],
                instructions=spec["instructions"],
                enable_subtitle=True,
                sample_rate=DEFAULT_SR,
            )

        is_last_seg = spec["idx"] == len(prepared_specs) - 1
        norm_pcm, before_lufs, after_lufs, after_tp = normalize_segment_pcm(pcm_raw, target_lufs=SEG_TARGET_LUFS, sr=DEFAULT_SR)
        # 末段使用更舒缓的尾音淡出与尾垫（90ms 淡出 + 220ms 自然余韵），防止结尾尾字被硬切
        norm_pcm = apply_natural_edge_envelope(
            norm_pcm,
            sr=DEFAULT_SR,
            fade_in_ms=15.0,
            fade_out_ms=90.0 if is_last_seg else 55.0,
            tail_pad_ms=220.0 if is_last_seg else 90.0,
        )
        seg_dur_s = len(norm_pcm) / 2.0 / float(DEFAULT_SR)
        write_pcm_to_48k_wav(norm_pcm, seg_wav_path, sr=DEFAULT_SR, channels=1)

        wav_48k_rep = measure_loudnorm_wav(seg_wav_path, target_lufs=SEG_TARGET_LUFS, tp_target=FULL_TP_TARGET_DBTP)
        wav_48k_lufs = float(wav_48k_rep["input_i"])
        wav_48k_tp = float(wav_48k_rep["input_tp"])
        if not math.isfinite(wav_48k_lufs):
            wav_48k_lufs = after_lufs
        if not math.isfinite(wav_48k_tp):
            wav_48k_tp = after_tp
        # 二次静态响度精修：若 48kHz 交付响度偏离目标超过 0.35 LU，在不越过 -1.25 dBTP 前提下补齐，消灭段间忽响忽轻
        if abs(wav_48k_lufs - SEG_TARGET_LUFS) > 0.35:
            fine_db = max(-3.0, min(3.0, SEG_TARGET_LUFS - wav_48k_lufs))
            headroom_db = -1.25 - wav_48k_tp
            if fine_db > headroom_db:
                fine_db = headroom_db
            if abs(fine_db) > 0.1:
                norm_pcm = static_gain_pcm_s16le(norm_pcm, fine_db, ceiling_dbfs=SEG_SAMPLE_CEILING_DBFS)
                write_pcm_to_48k_wav(norm_pcm, seg_wav_path, sr=DEFAULT_SR, channels=1)
                wav_48k_rep = measure_loudnorm_wav(seg_wav_path, target_lufs=SEG_TARGET_LUFS, tp_target=FULL_TP_TARGET_DBTP)
                wav_48k_lufs = float(wav_48k_rep["input_i"]) if math.isfinite(float(wav_48k_rep["input_i"])) else (wav_48k_lufs + fine_db)
                wav_48k_tp = float(wav_48k_rep["input_tp"]) if math.isfinite(float(wav_48k_rep["input_tp"])) else (wav_48k_tp + fine_db)
        if wav_48k_tp > -1.0:
            trim_db = -1.25 - wav_48k_tp
            norm_pcm = static_gain_pcm_s16le(norm_pcm, trim_db, ceiling_dbfs=SEG_SAMPLE_CEILING_DBFS)
            write_pcm_to_48k_wav(norm_pcm, seg_wav_path, sr=DEFAULT_SR, channels=1)
            wav_48k_rep = measure_loudnorm_wav(seg_wav_path, target_lufs=SEG_TARGET_LUFS, tp_target=FULL_TP_TARGET_DBTP)
            wav_48k_lufs = float(wav_48k_rep["input_i"]) if math.isfinite(float(wav_48k_rep["input_i"])) else (after_lufs + trim_db)
            wav_48k_tp = float(wav_48k_rep["input_tp"]) if math.isfinite(float(wav_48k_rep["input_tp"])) else -1.25

        # 写入成品级 48kHz 缓存（原子临时文件 + os.replace，避免 8 线程同文分镜写竞争）
        _, timing_check = build_word_alignments(align_events, 0.0, seg_dur_s, spec["spoken_text"])
        if timing_check == "service_word_alignment":
            if not cache_hit:
                _atomic_write_bytes(ep_pcm_f, pcm_raw)
                _atomic_write_text(ep_al_f, json.dumps(align_events, ensure_ascii=False))
            try:
                _atomic_copy_file(seg_wav_path, ep_wav48_f)
                _atomic_write_text(ep_meta_f, json.dumps({
                    "seg_dur_s": seg_dur_s,
                    "before_lufs": before_lufs,
                    "wav_48k_lufs": wav_48k_lufs,
                    "wav_48k_tp": wav_48k_tp,
                }, ensure_ascii=False))
            except OSError:
                pass

        return {
            **spec,
            "cache_hit": cache_hit,
            "align_events": align_events,
            "norm_pcm": norm_pcm if args.emit_voice_full else b"",
            "seg_dur_s": seg_dur_s,
            "before_lufs": before_lufs,
            "wav_48k_lufs": wav_48k_lufs,
            "wav_48k_tp": wav_48k_tp,
            "voice_levels_30fps": None,
            "voice_levels_60fps": None,
        }

    max_workers = max(1, min(int(os.environ.get("DOUBAO_TTS_CONCURRENCY", "8") or "8"), len(prepared_specs)))
    if max_workers > 1 and len(prepared_specs) > 1:
        with ThreadPoolExecutor(max_workers=max_workers) as pool:
            processed_results = list(pool.map(_process_one_segment, prepared_specs))
    else:
        processed_results = [_process_one_segment(s) for s in prepared_specs]

    # 阶段 3：严格按分镜顺序拼装确定性全局时间轴与词轴对齐
    cursor_s = 0.0
    full_pcm_chunks: list[bytes] = []
    segment_alignments: list[dict] = []

    for res in processed_results:
        shot_id = res["shot_id"]
        role_key = res["role_key"]
        seg = res["seg"]
        gap_s = res["gap_s"]
        if cursor_s > 0.0 and gap_s > 0.0:
            gap_samples = round(gap_s * DEFAULT_SR)
            if args.emit_voice_full:
                full_pcm_chunks.append(b"\x00\x00" * gap_samples)
            cursor_s += gap_samples / float(DEFAULT_SR)

        seg_dur_s = res["seg_dur_s"]
        spoken_text = res["spoken_text"]
        cleaned_tts = res["cleaned_tts"]
        display_text = res["display_text"]
        hits = res["hits"]
        norm_records = res["norm_records"]
        ck = res["ck"]
        cache_hit = res["cache_hit"]
        before_lufs = res["before_lufs"]
        wav_48k_lufs = res["wav_48k_lufs"]
        wav_48k_tp = res["wav_48k_tp"]
        align_events = res["align_events"]

        words, timing_source = build_word_alignments(align_events, cursor_s, seg_dur_s, spoken_text)
        if timing_source != "service_word_alignment":
            print(
                f"[WARN] 分镜 {shot_id} 缺少服务级词轴，已退化为 {timing_source}（不写入持久化缓存）",
                file=sys.stderr,
            )
            if not args.allow_estimated_alignment:
                raise RuntimeError(
                    f"分镜 {shot_id} 词级对齐退化为 {timing_source}，已阻止静默放行；"
                    f"请重试合成或显式传 --allow-estimated-alignment"
                )

        number_alignments = map_words_to_number_alignments(words, spoken_text, norm_records, display_text, cleaned_tts)
        start_frame = round(cursor_s * FPS)
        duration_frames = max(1, round((cursor_s + seg_dur_s) * FPS) - start_frame)

        alignment_doc = {
            "shot_id": shot_id,
            "tag": role_key,
            "beat_role": seg.get("beat_role") or role_key,
            "text": cleaned_tts,
            "display_text": display_text,
            "spoken_text": spoken_text,
            "spoken_char_count": len(spoken_text),
            "lexicon_hits": hits,
            "pronunciation_fingerprint": reviewed["script_fingerprint"],
            "episode_lexicon_hash": reviewed["episode_lexicon_hash"],
            "number_alignments": number_alignments,
            "presynth_version": TTS_PRESYNTH_VERSION,
            "num_norm_version": TTS_NUMBER_NORM_VERSION,
            "cache_key": ck,
            "cache_hit": cache_hit,
            "gap_before_s": round(gap_s, 4),
            "start_sample": round(cursor_s * DEFAULT_SR),
            "sample_rate": DEFAULT_SR,
            "start_s": round(cursor_s, 4),
            "duration_s": round(seg_dur_s, 4),
            "end_s": round(cursor_s + seg_dur_s, 4),
            "start_frame": start_frame,
            "duration_frames": duration_frames,
            "end_frame": start_frame + duration_frames,
            "timing_source": timing_source,
            "loudness_before_lufs": round(before_lufs, 2),
            "gain_db": round(wav_48k_lufs - before_lufs, 2),
            "loudness_after_lufs": round(wav_48k_lufs, 2),
            "true_peak_dbtp": round(wav_48k_tp, 2),
            "words": words,
        }
        (out_dir / f"alignment_{shot_id}.json").write_text(
            json.dumps(alignment_doc, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        segment_alignments.append(alignment_doc)
        if args.emit_voice_full:
            full_pcm_chunks.append(res["norm_pcm"])
        cursor_s += seg_dur_s

    total_dur_s = cursor_s
    voice_full_path = None
    final_lufs = None
    final_tp = None
    if args.emit_voice_full:
        voice_full_path = audio_dir / "voice_full.wav"
        total_dur_s, final_lufs, final_tp = finalize_full_track_two_pass_linear(
            b"".join(full_pcm_chunks),
            voice_full_path,
            sr=DEFAULT_SR,
            target_lufs=studio_lufs,
        )

    # Pre-render Audio QA checks (directly validating the delivered 48kHz per-segment WAVs)
    seg_lufs_vals = [a["loudness_after_lufs"] for a in segment_alignments if math.isfinite(a["loudness_after_lufs"])]
    lufs_spread = (max(seg_lufs_vals) - min(seg_lufs_vals)) if len(seg_lufs_vals) > 1 else 0.0
    max_seg_lufs_dev = max((abs(v - SEG_TARGET_LUFS) for v in seg_lufs_vals), default=0.0)
    max_seg_tp = max((a["true_peak_dbtp"] for a in segment_alignments), default=-99.0)
    service_aligned_count = sum(1 for a in segment_alignments if a["timing_source"] == "service_word_alignment")

    max_allowed_dur = PARENT_SHOT_MAX_DURATION_SEC + PARENT_SHOT_DURATION_TOLERANCE_SEC
    over_limit_shots = [
        f"{a['shot_id']}({a['duration_s']:.1f}s)"
        for a in segment_alignments
        if float(a.get("duration_s") or 0.0) > max_allowed_dur
    ]
    qa_checks = [
        {
            "name": "parent_shot_duration_limit",
            "expect": f"全部母分镜实测配音时长 <= {PARENT_SHOT_MAX_DURATION_SEC:.0f}s",
            "actual": "全部达标" if not over_limit_shots else f"超限：{', '.join(over_limit_shots)}",
            "pass": len(over_limit_shots) == 0,
        },
        {
            "name": "segment_alignments_complete",
            "expect": f"{len(segments)} 段全部具备服务级词轴",
            "actual": f"{service_aligned_count}/{len(segments)} 段",
            "pass": (
                len(segment_alignments) == len(segments)
                and all(len(a["words"]) > 0 for a in segment_alignments)
                and (args.allow_estimated_alignment or service_aligned_count == len(segments))
            ),
        },
        {
            "name": "segment_target_lufs_window",
            "expect": f"全部交付 48kHz 单段响度位于 {SEG_TARGET_LUFS:.1f} ± 0.8 LUFS",
            "actual": f"最大偏差 {max_seg_lufs_dev:.2f} LU",
            "pass": len(seg_lufs_vals) == len(segment_alignments) and max_seg_lufs_dev <= 0.8,
        },
        {
            "name": "segment_static_loudness_spread",
            "expect": "逐段交付 48kHz 响度极差 <= 1.2 LU",
            "actual": f"{lufs_spread:.2f} LU",
            "pass": lufs_spread <= 1.2,
        },
        {
            "name": "segment_delivered_true_peak",
            "expect": "全部交付 48kHz 单段真峰值 <= -1.0 dBTP",
            "actual": f"{max_seg_tp:.2f} dBTP",
            "pass": max_seg_tp <= -1.0,
        },
    ]
    if args.emit_voice_full and final_lufs is not None and final_tp is not None:
        qa_checks.extend([
            {
                "name": "voice_full_integrated_lufs",
                "expect": f"{studio_lufs:.1f} ± 1.0 LUFS",
                "actual": f"{final_lufs:.2f} LUFS",
                "pass": abs(final_lufs - studio_lufs) <= 1.0,
            },
            {
                "name": "voice_full_true_peak",
                "expect": "<= -1.0 dBTP",
                "actual": f"{final_tp:.2f} dBTP",
                "pass": final_tp <= -1.0,
            },
        ])
    qa_passed = all(c["pass"] for c in qa_checks)

    review_dir = episode_dir / "review"
    review_dir.mkdir(parents=True, exist_ok=True)
    qa_report = {
        "episode_id": episode_dir.name,
        "verdict": "PASS" if qa_passed else "FAIL",
        "passed": qa_passed,
        "voice_id": creds["voice_id"],
        "speed_pct": int(args.speed_pct),
        "presynth_version": TTS_PRESYNTH_VERSION,
        "num_norm_version": TTS_NUMBER_NORM_VERSION,
        "segment_count": len(segment_alignments),
        "duration_s": round(total_dur_s, 4),
        "total_frames": round(total_dur_s * FPS),
        "segment_target_lufs": SEG_TARGET_LUFS,
        "segment_lufs_spread": round(lufs_spread, 2),
        "segment_max_tp_dbtp": round(max_seg_tp, 2),
        "voice_full_lufs": round(final_lufs, 2) if final_lufs is not None else None,
        "voice_full_tp_dbtp": round(final_tp, 2) if final_tp is not None else None,
        "lexicon_total_entries": len(lexicon),
        "checks": qa_checks,
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    (review_dir / "audio_qa_report.json").write_text(json.dumps(qa_report, ensure_ascii=False, indent=2), encoding="utf-8")

    print(json.dumps({
        "ok": qa_passed,
        "voice_full": str(voice_full_path) if voice_full_path else None,
        "voice_id": creds["voice_id"],
        "speed_pct": int(args.speed_pct),
        "presynth_version": TTS_PRESYNTH_VERSION,
        "num_norm_version": TTS_NUMBER_NORM_VERSION,
        "duration_s": round(total_dur_s, 4),
        "total_frames": round(total_dur_s * FPS),
        "segment_lufs_spread": round(lufs_spread, 2),
        "segment_max_tp_dbtp": round(max_seg_tp, 2),
        "segments": len(segment_alignments),
    }, ensure_ascii=False))

    if not qa_passed:
        failed_names = ", ".join(c["name"] for c in qa_checks if not c["pass"])
        raise SystemExit(f"配音前置响度/词轴质检未通过: {failed_names}")
    receipt = {
        "scriptFingerprint": reviewed["script_fingerprint"],
        "lexiconHash": reviewed["episode_lexicon_hash"],
        "voiceId": creds["voice_id"],
        "speedPct": int(args.speed_pct),
        "segments": [
            {
                "id": item["shot_id"],
                "wavHash": hashlib.sha256((audio_dir / f"{item['shot_id']}.wav").read_bytes()).hexdigest(),
                "alignmentHash": hashlib.sha256((out_dir / f"alignment_{item['shot_id']}.json").read_bytes()).hexdigest(),
            }
            for item in segment_alignments
        ],
    }
    tmp_ready = out_dir / f".narration-ready-{uuid.uuid4().hex}.json"
    try:
        tmp_ready.write_text(json.dumps(receipt, ensure_ascii=False), encoding="utf-8")
        tmp_ready.replace(ready_path)
    finally:
        tmp_ready.unlink(missing_ok=True)

    if args.shotcraft_project:
        cli = PROJECT_ROOT.parent / "narration" / "prepare.mjs"
        node_env = _node_subprocess_env()
        node_bin = _resolve_node_bin(node_env)
        prepare_cmd = [
            node_bin, str(cli), str(episode_dir), str(args.shotcraft_project.resolve()),
            str(args.shotcraft_fps), str(out_dir),
        ]
        if args.allow_estimated_alignment:
            prepare_cmd.append("--allow-estimated-alignment")
        subprocess.run(prepare_cmd, check=True, env=node_env)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except SandboxNetworkBlockedError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(SANDBOX_NETWORK_BLOCKED_EXIT_CODE)
