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
5. Block-level `-16.0 ± 0.6 LUFS` static normalization (`<= -1.0 dBTP`) with segment dynamic window `[-17.5, -14.5] LUFS`.
6. 60fps episode-global & shot-local word timestamp alignment + pre-render audio QA report (`review/audio_qa_report.json`).
7. `--test-connection` real handshake probe for studio settings health check.
"""
from __future__ import annotations

import argparse
import array
import base64
import difflib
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
_SCRIPT_LINT_SSOT_PATH = Path(__file__).resolve().parent.parent / "shared" / "script-lint-rules.json"
_SCRIPT_LINT_SSOT = json.loads(_SCRIPT_LINT_SSOT_PATH.read_text(encoding="utf-8"))
_TTS_PACING_SSOT = dict(_SCRIPT_LINT_SSOT.get("ttsPacing") or {})
_DEFAULT_CONTRACT_LOCK = dict(_SCRIPT_LINT_SSOT.get("defaultContractLock") or {})

DEFAULT_SR = 24000
DEFAULT_BASE_URL = "https://voice.cn-beijing.volces.com/api/v3/text-to-speech"
DEFAULT_MODEL = "doubao-seed-tts-3.0"
DEFAULT_VOICE_ID = str(_DEFAULT_CONTRACT_LOCK.get("defaultVoiceId") or "multi_male_youyoujunzi_v3_uranus_bigtts")
DEFAULT_SPEED_PCT = int(_DEFAULT_CONTRACT_LOCK.get("defaultSpeedPct", _TTS_PACING_SSOT.get("defaultSpeedPct", 5)))  # V3 episode default speed (+5% = 1.05x)
DEFAULT_CONTRACT_FPS = int(_DEFAULT_CONTRACT_LOCK.get("defaultFps", 30))
LEGACY_CONTRACT_EXEMPT_IDS: set[str] = {
    str(x).strip() for x in (_DEFAULT_CONTRACT_LOCK.get("legacyExemptTopicIds") or []) if str(x).strip()
}
DEFAULT_SEGMENT_GAP_S = float(_TTS_PACING_SSOT.get("sameActSegmentGapSec", 0.5))  # 同幕段间呼吸停顿 0.50s
DEFAULT_CHAPTER_GAP_S = float(_TTS_PACING_SSOT.get("crossActChapterGapSec", 0.9))  # 跨幕/切章换挡停顿 0.90s
INTRA_BLOCK_MIN_BOUNDARY_GAP_S = float(_TTS_PACING_SSOT.get("intraBlockMinBoundaryGapSec", 0.5))
SEG_TARGET_LUFS = -16.0
SEG_SAMPLE_CEILING_DBFS = -4.0  # Guards 24k->48k inter-sample overshoot to stay <= -1.3 dBTP
FULL_TARGET_LUFS = -14.0
FULL_TP_TARGET_DBTP = -1.6
MAX_PER_SHOT_SPEED_DELTA = int(_TTS_PACING_SSOT.get("maxPerShotSpeedDeltaPct", 4))  # 单段语速相对全片基准最大微调 ±4%
ROLE_SPEED_DELTA_PCT: dict[str, int] = {
    str(k): int(v)
    for k, v in (
        _TTS_PACING_SSOT.get("roleSpeedDeltaPct")
        or {
            "hook": 0,
            "setup": 0,
            "explain": 0,
            "tension": 0,
            "causal_step": 0,
            "turn": -2,
            "climax": -2,
            "payoff": -3,
            "bookend": -3,
        }
    ).items()
}
STANDALONE_BLOCK_ROLES: set[str] = {
    str(r) for r in (_TTS_PACING_SSOT.get("standaloneBlockRoles") or ["turn", "climax", "payoff", "bookend"])
}

EXPRESSIVE_BASE_INSTRUCTIONS = [
    "全片保持统一稳定的音色厚度、音高基线与音量能量，避免段间突兀跳变或夸张戏剧腔",
    "像一位面对老朋友复盘真相的深度调查与科普主理人，不端播音腔，自然松弛吐字；关键数字、反差结论与转折词前自然留出气口并轻落重音，句尾从容收音不抢拍，英文缩写与专有名词发音准确清晰",
]

ROLE_PRESETS = {
    "hook": {
        "gap_before_s": 0.0,
        "instructions": ["开场直接切入反常现场与核心冲突，吐字干脆笃定，主问题尾音自然留出悬念气口"],
    },
    "setup": {
        "gap_before_s": DEFAULT_SEGMENT_GAP_S,
        "instructions": ["平静清晰地铺陈背景细节与基础事实，句间呼吸自然舒展"],
    },
    "turn": {
        "gap_before_s": DEFAULT_SEGMENT_GAP_S,
        "instructions": ["认知转折处语气克制沉稳，转折词前自然停顿半拍，在反转关键词处清晰落重音"],
    },
    "tension": {
        "gap_before_s": DEFAULT_SEGMENT_GAP_S,
        "instructions": ["条理清晰地推进事实与数据对撞，核心金额与倍率咬字扎实，留出听觉消化气口"],
    },
    "causal_step": {
        "gap_before_s": DEFAULT_SEGMENT_GAP_S,
        "instructions": ["层层递进拆解因果链条，关键机制词吐字清晰，逻辑转折气口分明"],
    },
    "explain": {
        "gap_before_s": DEFAULT_SEGMENT_GAP_S,
        "instructions": ["自然流畅地拆解核心原理，比喻自然平实，数字与结论清晰笃定"],
    },
    "climax": {
        "gap_before_s": DEFAULT_SEGMENT_GAP_S,
        "instructions": ["核心结论揭晓处沉稳有力、字字清晰落地，关键定性句前留足呼吸不抢拍"],
    },
    "payoff": {
        "gap_before_s": DEFAULT_SEGMENT_GAP_S,
        "instructions": ["收束全片核心判断，语调沉静笃定、从容收口，不急促截断"],
    },
    "bookend": {
        "gap_before_s": DEFAULT_SEGMENT_GAP_S,
        "instructions": ["终章平实陈述收尾，克制松弛而有余韵，句尾自然舒缓落音"],
    },
}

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
PRE_TTS_TIER_CONTRACTS = dict(_SCRIPT_LINT_SSOT.get("tierRhythmContracts") or {})
PRE_TTS_ACOUSTIC_CAL = dict(_SCRIPT_LINT_SSOT.get("acousticCalibration") or {})
PARENT_SHOT_MAX_DURATION_SEC = float(_SCRIPT_LINT_SSOT.get("parentShotMaxDurationSec", 28.0))
PARENT_SHOT_DURATION_TOLERANCE_SEC = float(_SCRIPT_LINT_SSOT.get("parentShotDurationToleranceSec", 0.05))
_UNGROUPED_4DIGIT_RE = re.compile(r"(?<![0-9.,A-Za-z\-/:])\d{4,}(?![0-9.,])")
_CLAUSE_SPLIT_RE = re.compile(r"(?:[。！？!?；;，、：\n]|(?<!\d),(?!\d))+")
_PUNCT_STRIP_RE = re.compile(r"[\s，。！？；：、,.!?;:（）()【】《》“”\"'‘’—…·\-]+")
_CONTROL_TAG_RE = re.compile(r"\[(breath|beat|pause|sil|break)(?:=(\d+)ms)?\]", re.I)


def _extract_seg_act_id(seg: object) -> str:
    if not isinstance(seg, dict):
        return ""
    return str(seg.get("actId") or seg.get("act") or seg.get("chapterId") or "").strip()


def resolve_effective_segment_gap_s(
    idx: int,
    explicit_gap: object,
    *,
    prev_act_id: str = "",
    cur_act_id: str = "",
    same_act_gap_s: float = DEFAULT_SEGMENT_GAP_S,
    cross_act_gap_s: float = DEFAULT_CHAPTER_GAP_S,
) -> float:
    """与 Node investigation-rules.mjs resolveEffectiveSegmentGapSec 100% 同源的三级切段气口解析。"""
    if idx <= 0:
        return 0.0
    p_act = str(prev_act_id or "").strip()
    c_act = str(cur_act_id or "").strip()
    act_changed = bool(p_act and c_act and p_act != c_act)
    if explicit_gap is None:
        return cross_act_gap_s if act_changed else same_act_gap_s
    val = max(0.0, min(2.0, float(explicit_gap)))
    if act_changed and abs(val - same_act_gap_s) < 1e-6:
        return cross_act_gap_s
    return val


def resolve_topic_id_for_contract(script_raw: object, episode_dir: Path | None = None) -> str:
    if isinstance(script_raw, dict):
        tid = str(script_raw.get("topic_id") or script_raw.get("topicId") or "").strip()
        if tid:
            return tid
    if episode_dir is not None:
        return episode_dir.parent.name if episode_dir.name == "文案" else episode_dir.name
    return ""


def is_legacy_contract_exempt(topic_id: str) -> bool:
    tid = str(topic_id or "").strip()
    return bool(tid and tid in LEGACY_CONTRACT_EXEMPT_IDS)


def _normalize_tier_short(raw: object) -> str:
    s = str(raw or "").strip().upper()
    m = re.match(r"^(T[1-4])\b|^T([1-4])_", s)
    if m:
        return m.group(1) or f"T{m.group(2)}"
    return s


def validate_default_contract_lock(
    script_raw: object,
    episode_dir: Path | None = None,
    schema_version: int | None = None,
) -> list[str]:
    if schema_version is not None and int(schema_version) < 2:
        return []
    topic_id = resolve_topic_id_for_contract(script_raw, episode_dir)
    if is_legacy_contract_exempt(topic_id):
        return []
    if not isinstance(script_raw, dict):
        return []

    errors: list[str] = []
    voice_cfg = script_raw.get("voice") if isinstance(script_raw.get("voice"), dict) else {}
    if voice_cfg.get("speed_pct") is not None and int(voice_cfg["speed_pct"]) != DEFAULT_SPEED_PCT:
        errors.append(
            f"[默认契约死锁 CONTRACT_SPEED_PCT_LOCKED] script.json 的 voice.speed_pct={voice_cfg['speed_pct']!r} 偏离只读默认值 {DEFAULT_SPEED_PCT}（未经用户显式指令严禁改语速）"
        )
    if script_raw.get("speed_pct") is not None and int(script_raw["speed_pct"]) != DEFAULT_SPEED_PCT:
        errors.append(
            f"[默认契约死锁 CONTRACT_SPEED_PCT_LOCKED] script.json 顶层 speed_pct={script_raw['speed_pct']!r} 偏离只读默认值 {DEFAULT_SPEED_PCT}"
        )
    if voice_cfg.get("voice_id") is not None and str(voice_cfg["voice_id"]).strip() != DEFAULT_VOICE_ID:
        errors.append(
            f"[默认契约死锁 CONTRACT_VOICE_ID_LOCKED] script.json 的 voice.voice_id=\"{voice_cfg['voice_id']}\" 偏离只读默认音色 \"{DEFAULT_VOICE_ID}\""
        )

    if episode_dir is not None:
        brief_path = episode_dir / "topic-brief.json"
        if brief_path.is_file():
            try:
                brief_doc = json.loads(brief_path.read_text(encoding="utf-8"))
                locked_tier = _normalize_tier_short(brief_doc.get("durationTier") or brief_doc.get("duration_tier"))
                script_tier = _normalize_tier_short(script_raw.get("duration_tier") or script_raw.get("durationTier"))
                if locked_tier and script_tier and script_tier != locked_tier:
                    errors.append(
                        f"[默认契约死锁 CONTRACT_TIER_DRIFT] script.json 的 duration_tier=\"{script_tier}\" 与立项 topic-brief.json 锁定的 \"{locked_tier}\" 不一致"
                    )
            except Exception:
                pass

    segs = script_raw.get("segments") if isinstance(script_raw.get("segments"), list) else script_raw.get("shots")
    if isinstance(segs, list):
        for i, seg in enumerate(segs):
            if not isinstance(seg, dict):
                continue
            sid = str(seg.get("id") or seg.get("shot_id") or f"S{i + 1:02d}")
            if seg.get("speed_pct") is not None:
                errors.append(
                    f"[{sid}][默认契约死锁 CONTRACT_SEGMENT_VOICE_OVERRIDE_LOCKED] 严禁在分镜级声明 speed_pct={seg['speed_pct']!r} 私调语速"
                )
            if str(seg.get("voice_direction") or "").strip():
                errors.append(
                    f"[{sid}][默认契约死锁 CONTRACT_SEGMENT_VOICE_OVERRIDE_LOCKED] 严禁在分镜级声明 voice_direction 私调语气"
                )
    return errors


def resolve_segment_speed_pct(seg: dict, role_key: str, base_speed_pct: int) -> int:
    """按只读基准语速 + SSOT 角色微动态偏移解析分镜语速（禁止分镜级 seg['speed_pct'] 私调）。"""
    _ = seg
    raw_sp = int(base_speed_pct) + int(ROLE_SPEED_DELTA_PCT.get(role_key, 0))
    return max(
        int(base_speed_pct) - MAX_PER_SHOT_SPEED_DELTA,
        min(int(base_speed_pct) + MAX_PER_SHOT_SPEED_DELTA, raw_sp),
    )


def resolve_base_speed_pct(script_raw: object, episode_dir: Path | None = None) -> int:
    topic_id = resolve_topic_id_for_contract(script_raw, episode_dir)
    if is_legacy_contract_exempt(topic_id) and isinstance(script_raw, dict):
        voice_cfg = script_raw.get("voice")
        if isinstance(voice_cfg, dict) and voice_cfg.get("speed_pct") is not None:
            return int(voice_cfg["speed_pct"])
        if script_raw.get("speed_pct") is not None:
            return int(script_raw["speed_pct"])
    return DEFAULT_SPEED_PCT


def resolve_episode_duration_tier(script_raw: object, episode_dir: Path | None = None) -> str | None:
    if isinstance(script_raw, dict):
        t = str(script_raw.get("durationTier") or script_raw.get("duration_tier") or "").strip().upper()
        if t:
            return t
    if episode_dir is not None:
        for cand in (episode_dir / "topic-brief.json", episode_dir.parent / "选题.json", episode_dir.parent / "meta.json"):
            if cand.is_file():
                try:
                    doc = json.loads(cand.read_text(encoding="utf-8"))
                    t = str(doc.get("durationTier") or doc.get("duration_tier") or "").strip().upper()
                    if t:
                        return t
                except Exception:
                    pass
    return None


def _strip_control_tags(text: str) -> str:
    return _CONTROL_TAG_RE.sub("", str(text or ""))


def _quantile_sorted(sorted_vals: list[int | float], q: float) -> float:
    if not sorted_vals:
        return 0.0
    pos = (len(sorted_vals) - 1) * q
    base = int(math.floor(pos))
    rest = pos - base
    if base + 1 < len(sorted_vals):
        return float(sorted_vals[base]) + rest * (float(sorted_vals[base + 1]) - float(sorted_vals[base]))
    return float(sorted_vals[base])


def extract_display_to_spoken_rewrites(display_text: str, final_spoken_text: str) -> list[dict]:
    """
    基于 difflib.SequenceMatcher 对比 display_text 与最终 spoken_text，
    提取确定性跨轨差分对齐项（必须传入 prep['spoken_text']，严禁传数字/热词展开前文本）。
    """
    d_str = str(display_text or "").strip()
    s_str = str(final_spoken_text or "").strip()
    if not d_str or not s_str or d_str == s_str:
        return []
    sm = difflib.SequenceMatcher(a=d_str, b=s_str, autojunk=False)
    rewrites: list[dict] = []
    seen: set[tuple[str, str]] = set()
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag != "replace":
            continue
        d_tok = d_str[i1:i2].strip()
        s_tok = s_str[j1:j2].strip()
        if not d_tok or not s_tok or d_tok == s_tok:
            continue
        key = (d_tok, s_tok)
        if key in seen:
            continue
        seen.add(key)
        rewrites.append({
            "display_span": [i1, i2],
            "display_token": d_tok,
            "spoken_span": [j1, j2],
            "spoken_token": s_tok,
        })
    return rewrites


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
    duration_tier: str | None = None,
) -> list[str]:
    """0 费用配音前置机审硬门禁：在发起任何一次豆包 API 请求前拦截超长分句、超 28s 母分镜字数、未加逗号的 >=4 位数字、口播人设禁用词与前 30 秒黑名单。"""
    errors: list[str] = []
    opening_acc = ""
    opening_net_chars = 0

    for i, spec in enumerate(prepared_specs):
        shot_id = str(spec.get("shot_id") or f"S{i + 1:02d}")
        seg_raw = spec.get("seg") if isinstance(spec.get("seg"), dict) else {}
        display_text = str(spec.get("display_text") or "").strip()
        raw_tts = str(spec.get("raw_tts_text") or seg_raw.get("tts_text") or spec.get("cleaned_tts") or display_text).strip()
        tts_text = _strip_control_tags(raw_tts).strip()
        shot_net_chars = len(_PUNCT_STRIP_RE.sub("", tts_text or display_text))

        if opening_net_chars < PRE_TTS_OPENING_NET_CHARS:
            both_txt = display_text if display_text == tts_text else f"{display_text}\n{tts_text}"
            opening_acc += (" " if opening_acc else "") + both_txt
            opening_net_chars += shot_net_chars

        # 0) 母分镜合成前净字数上限预检
        if max_shot_net_chars > 0 and shot_net_chars > max_shot_net_chars:
            est_cps = float(PRE_TTS_ACOUSTIC_CAL.get("speakingCharsPerSec", 5.6))
            est_sec = shot_net_chars / max(1.0, est_cps)
            errors.append(
                f"[{shot_id}] 母分镜净字数 {shot_net_chars} 字 > {max_shot_net_chars} 字上限（预估约 {est_sec:.1f}s > {PARENT_SHOT_MAX_DURATION_SEC:.0f}s）→ 请在 script.json 中拆分为两个母分镜"
            )

        # 1) 单条未断句分句等效视觉宽 <= 22 字硬检（只扫 display_text）
        clauses = [c.strip() for c in _CLAUSE_SPLIT_RE.split(display_text) if c.strip()]
        for clause in clauses:
            stripped_clause = re.sub(r"[\s“”\"'‘’《》【】（）()]", "", clause)
            visual_len = measure_caption_visual_chars(stripped_clause)
            if visual_len > max_clause_chars:
                errors.append(
                    f"[{shot_id}] 单句超长（等效视觉宽 {visual_len} 字 > {max_clause_chars} 字）：「{clause}」→ 请在约第 14–18 字处加逗号或句号断句"
                )

        # 2) >=4 位数量/统计数字漏千分位逗号检查（只扫 tts_text）
        for m in _UNGROUPED_4DIGIT_RE.finditer(tts_text):
            num_str = m.group(0)
            after = tts_text[m.end() : m.end() + 4]
            before = tts_text[max(0, m.start() - 8) : m.start()]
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

        # 3) 口播人设禁用词与不可读符号前置拦截（双轨分治：SP12_PAREN_ASIDE 只扫 tts_text，其余双轨并扫）
        if profile == "investigation":
            for code, label, pat in PRE_TTS_SPOKEN_STYLE_RULES:
                target_txt = tts_text if code == "SP12_PAREN_ASIDE" else f"{display_text}\n{tts_text}"
                m = pat.search(target_txt)
                if m:
                    errors.append(f"[{shot_id}][口播人设红线 {code}] {label}（命中：「{m.group(0)}」）")

    # 4) 前 30 秒 6 条开场黑名单拦截
    if profile == "investigation":
        for code, label, pat in PRE_TTS_OPENING_BLACKLIST:
            m = pat.search(opening_acc)
            if m:
                errors.append(f"[开场 30s 黑名单 {code}] {label}（命中：「{m.group(0)}」）")

        # 5) 听感与节律门禁（LS01–LS18）
        listen_res = lint_script_listenability(
            prepared_specs,
            schema_version=schema_version,
            duration_tier=duration_tier,
        )
        errors.extend(listen_res["errors"])

    return errors


def lint_script_listenability(
    prepared_specs: list[dict],
    *,
    schema_version: int | None = None,
    duration_tier: str | None = None,
) -> dict:
    """
    0 费用口播听感与节律门禁（LS01–LS18，单一事实源 tools/shared/script-lint-rules.json）。
    与 Node investigation-rules.mjs checkScriptListenability 100% 同源。
    """
    cfg = PRE_TTS_LISTENABILITY
    cal = PRE_TTS_ACOUSTIC_CAL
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

    raw_tier = str(duration_tier or "").strip().upper()
    if not raw_tier:
        for spec in prepared_specs:
            if isinstance(spec, dict) and spec.get("_duration_tier"):
                raw_tier = str(spec["_duration_tier"]).strip().upper()
                break
    tier_contract = PRE_TTS_TIER_CONTRACTS.get(raw_tier)

    entries: list[dict] = []
    opening_acc = ""
    opening_net_chars = 0
    for i, spec in enumerate(prepared_specs):
        shot_id = str(spec.get("shot_id") or f"S{i + 1:02d}")
        seg_raw = spec.get("seg") if isinstance(spec.get("seg"), dict) else spec
        display_text = str(spec.get("display_text") or seg_raw.get("display_text") or spec.get("text") or "").strip()
        raw_tts_text = str(
            spec.get("raw_tts_text")
            or seg_raw.get("tts_text")
            or spec.get("cleaned_tts")
            or display_text
        ).strip()
        tts_text = _strip_control_tags(raw_tts_text).strip()
        if not display_text and not tts_text:
            continue
        both_text = display_text if display_text == tts_text else f"{display_text}\n{tts_text}"
        fact_ids = seg_raw.get("fact_ids") if isinstance(seg_raw, dict) else None
        fact_exempt = seg_raw.get("fact_exempt") if isinstance(seg_raw, dict) else None
        altitude = seg_raw.get("altitude") if isinstance(seg_raw, dict) else None
        gap_before_raw = seg_raw.get("gap_before_s") if isinstance(seg_raw, dict) else None
        hold_after_raw = seg_raw.get("hold_after_s") if isinstance(seg_raw, dict) else 0
        entries.append({
            "shot_id": shot_id,
            "act_id": _extract_seg_act_id(seg_raw),
            "display_text": display_text,
            "raw_tts_text": raw_tts_text,
            "tts_text": tts_text,
            "both_text": both_text,
            "fact_ids": fact_ids if isinstance(fact_ids, list) else None,
            "fact_exempt": str(fact_exempt).strip() if fact_exempt not in (None, "") else "",
            "altitude": str(altitude).strip() if altitude not in (None, "") else "",
            "gap_before_s": float(gap_before_raw) if gap_before_raw is not None else None,
            "hold_after_s": float(hold_after_raw or 0.0),
        })
        if opening_net_chars < PRE_TTS_OPENING_NET_CHARS:
            opening_acc += (" " if opening_acc else "") + both_text
            opening_net_chars += len(_PUNCT_STRIP_RE.sub("", tts_text))

    full_tts_text = "\n".join(e["tts_text"] for e in entries)
    total_net_chars = len(_PUNCT_STRIP_RE.sub("", full_tts_text))

    def _push_v2_block_or_warn(msg: str) -> None:
        if is_v2:
            errors.append(msg)
        else:
            warnings.append(msg.replace("[听感红线 ", "[听感提示(v1降级) "))

    # 双轨读写分离静态检查
    breath_min = int(cfg.get("breathTagMinMs", 400))
    breath_max = int(cfg.get("breathTagMaxMs", 900))
    beat_min = int(cfg.get("beatTagMinMs", 1000))
    beat_max = int(cfg.get("beatTagMaxMs", 1800))
    max_breath_per_seg = int(cfg.get("maxBreathPerSegment", 1))
    max_beat_per_seg = int(cfg.get("maxBeatPerSegment", 2))
    visual_sym_res = [re.compile(p) for p in cfg.get("ttsVisualSymbolPatterns", [])]
    total_breath_count = 0
    total_breath_ms = 0
    total_beat_ms = 0
    hammer_beat_count = 0
    hammer_max_short = int(cal.get("hammerMaxShortClauseChars", 6))
    hammer_min_pause_ms = int(cal.get("hammerMinPauseMs", 1000))

    for i, e in enumerate(entries):
        if float(e.get("hold_after_s") or 0.0) > 0.0:
            _push_v2_block_or_warn(
                f"[{e['shot_id']}][听感红线 HOLD_AFTER_DISABLED] 严禁声明 hold_after_s={e['hold_after_s']}（段间已禁用无旁白纯视觉留白窗，请删除 hold_after_s，改用段内 [beat] 或末镜 outroHoldSec）"
            )
        if _CONTROL_TAG_RE.search(e["display_text"]):
            _push_v2_block_or_warn(
                f"[{e['shot_id']}][听感红线 DUAL_TRACK_CONTROL_TAG_IN_DISPLAY] display_text 严禁混入 [breath]/[beat] 控制标签"
            )
        for sym_re in visual_sym_res:
            m = sym_re.search(e["tts_text"])
            if m:
                _push_v2_block_or_warn(
                    f"[{e['shot_id']}][听感红线 DUAL_TRACK_TTS_VISUAL_SYMBOL] tts_text 含无法自然直读的视觉复合符号「{m.group(0)}」，请改写为口语汉字"
                )
                break

        seg_breath = 0
        seg_beat = 0
        for m in _CONTROL_TAG_RE.finditer(e["raw_tts_text"]):
            kind = m.group(1).lower()
            ms = int(m.group(2)) if m.group(2) else (600 if kind == "breath" else 1400)
            if kind == "breath":
                seg_breath += 1
                total_breath_count += 1
                total_breath_ms += ms
                if ms < breath_min or ms > breath_max:
                    _push_v2_block_or_warn(
                        f"[{e['shot_id']}][听感红线 CONTROL_TAG_RANGE] [breath={ms}ms] 超出合法区间 [{breath_min}, {breath_max}]ms"
                    )
            else:
                seg_beat += 1
                total_beat_ms += ms
                if ms < beat_min or ms > beat_max:
                    _push_v2_block_or_warn(
                        f"[{e['shot_id']}][听感红线 CONTROL_TAG_RANGE] [beat={ms}ms] 超出合法区间 [{beat_min}, {beat_max}]ms"
                    )
                trimmed_before = e["raw_tts_text"][: m.start()].rstrip()
                if trimmed_before and re.search(r"[，,、；;：:]$", trimmed_before):
                    warnings.append(
                        f"[{e['shot_id']}][听感提示 CONTROL_TAG_COMMA_BEAT] [beat={ms}ms] 前为悬停标点「{trimmed_before[-1]}」，建议置于句号/问号/叹号完整收音之后以保持自然降调"
                    )
                before_part = _strip_control_tags(e["raw_tts_text"][: m.start()])
                after_part = _strip_control_tags(e["raw_tts_text"][m.end() :])
                prev_cl = [_PUNCT_STRIP_RE.sub("", c) for c in _CLAUSE_SPLIT_RE.split(before_part) if _PUNCT_STRIP_RE.sub("", c)]
                next_cl = [_PUNCT_STRIP_RE.sub("", c) for c in _CLAUSE_SPLIT_RE.split(after_part) if _PUNCT_STRIP_RE.sub("", c)]
                prev_len = len(prev_cl[-1]) if prev_cl else 99
                next_len = len(next_cl[0]) if next_cl else 99
                if (
                    i + 1 < len(entries)
                    and trimmed_before
                    and re.search(r"[。！？.!?]$", trimmed_before)
                    and len(next_cl) == 1
                    and next_len <= 7
                ):
                    _push_v2_block_or_warn(
                        f"[{e['shot_id']}][听感红线 CONTROL_TAG_ISOLATED_TAIL] 段末短句（{next_len}字）后紧接切段停顿，严禁再在短句前叠加 [beat={ms}ms] 形成前后大空隙孤岛句"
                    )
                if ms >= hammer_min_pause_ms and (prev_len <= hammer_max_short or next_len <= hammer_max_short):
                    hammer_beat_count += 1

        if seg_breath > max_breath_per_seg:
            _push_v2_block_or_warn(
                f"[{e['shot_id']}][听感红线 CONTROL_TAG_BUDGET] 单段 [breath] 数量 {seg_breath} 超过上限 {max_breath_per_seg}"
            )
        if seg_beat > max_beat_per_seg:
            _push_v2_block_or_warn(
                f"[{e['shot_id']}][听感红线 CONTROL_TAG_BUDGET] 单段 [beat] 数量 {seg_beat} 超过上限 {max_beat_per_seg}"
            )

        next_eff_gap_s = (
            resolve_effective_segment_gap_s(
                i + 1,
                entries[i + 1]["gap_before_s"],
                prev_act_id=e["act_id"],
                cur_act_id=entries[i + 1]["act_id"],
            )
            if i + 1 < len(entries)
            else 0.0
        )
        if next_eff_gap_s * 1000.0 >= hammer_min_pause_ms:
            clauses = [_PUNCT_STRIP_RE.sub("", c) for c in _CLAUSE_SPLIT_RE.split(e["tts_text"]) if _PUNCT_STRIP_RE.sub("", c)]
            if clauses and len(clauses[-1]) <= hammer_max_short:
                hammer_beat_count += 1

    max_total_breath = max(3, int(math.ceil(len(entries) * 0.25)))
    if total_breath_count > max_total_breath:
        _push_v2_block_or_warn(
            f"[听感红线 CONTROL_TAG_BUDGET] 全片 [breath] 累计 {total_breath_count} 处超过上限 {max_total_breath}"
        )

    exact_large_warn_min = int(cfg.get("exactLargeNumberWarnMinCount", 2))
    exact_large_re = re.compile(r"(?<![0-9,])\d{2,3},\d{3}(?:,\d{3})*(?![0-9])")
    exact_large_hits: list[str] = []
    for e in entries:
        for m in exact_large_re.finditer(e["tts_text"]):
            tok = m.group(0)
            after_tok = e["tts_text"][m.end() : m.end() + 3]
            if re.match(r"^(?:元|块|万|亿)", after_tok):
                continue
            if tok.endswith(",000"):
                continue
            exact_large_hits.append(f"{e['shot_id']}:{tok}")
    if is_v2 and len(exact_large_hits) >= exact_large_warn_min:
        warnings.append(
            f"[听感提示 LS15_EXACT_LARGE_NUMBER] tts_text 含 {len(exact_large_hits)} 处 5 位以上精确非整大数（{'、'.join(exact_large_hits[:4])}），建议屏幕 display_text 留精确值、口播改用约数以留出气口"
        )

    # LS01: 逗号占比（软提示，只扫 tts_text）
    comma_count = full_tts_text.count("，")
    period_like_count = len(re.findall(r"[。！？]", full_tts_text))
    denom = comma_count + period_like_count
    comma_ratio = round(comma_count / denom, 3) if denom > 0 else 1.0
    min_net = int(cfg.get("minNetCharsForCommaRatio", 200))
    min_block = float(cfg.get("minCommaRatioBlock", 0.40))
    min_warn = float(cfg.get("minCommaRatioWarn", 0.55))
    if total_net_chars >= min_net and denom > 0:
        if comma_ratio < min_block:
            warnings.append(
                f"[听感提示 LS01_COMMA_RATIO] 全片逗号占比 {comma_ratio:.2f}（，={comma_count} / 句末={period_like_count}）偏低（< {min_block:.2f}），建议检查是否存在电报结巴腔"
            )
        elif comma_ratio < min_warn:
            warnings.append(
                f"[听感提示 LS01_COMMA_RATIO] 全片逗号占比 {comma_ratio:.2f}（，={comma_count} / 句末={period_like_count}）< {min_warn:.2f} 建议线，可适当把连贯短句改回逗号"
            )

    # LS02: 句号劈断半句（只扫 tts_text）
    mid_patterns = [re.compile(p) for p in cfg.get("midClausePeriodPatterns", [])]
    mid_hits: list[str] = []
    for e in entries:
        txt = e["tts_text"]
        for pat in mid_patterns:
            for m in pat.finditer(txt):
                ctx_start = max(0, m.start() - 6)
                ctx_end = min(len(txt), m.end() + 8)
                mid_hits.append(f"{e['shot_id']}:「{txt[ctx_start:ctx_end]}」")
    mid_block_n = int(cfg.get("midClausePeriodBlockCount", 3))
    if len(mid_hits) >= mid_block_n:
        errors.append(
            f"[听感红线 LS02_MIDCLAUSE_PERIOD] 检测到 {len(mid_hits)} 处句号劈断半句（阻断线 ≥ {mid_block_n}）：{' / '.join(mid_hits[:5])}"
        )
    elif mid_hits:
        warnings.append(
            f"[听感提示 LS02_MIDCLAUSE_PERIOD] 检测到 {len(mid_hits)} 处疑似句号劈断半句：{' / '.join(mid_hits)}"
        )

    # LS03: 单段百分比上限（只扫 tts_text，同时识别 % 与汉字「百分之…」）
    max_pct_block = int(cfg.get("maxPctPerSegmentBlock", 4))
    max_pct_warn = int(cfg.get("maxPctPerSegmentWarn", 3))
    max_pct_seen = 0
    pct_re = re.compile(r"(?:\d+(?:\.\d+)?%|百分之[零一二三四五六七八九十百千万两〇点\d]+)")
    for e in entries:
        pcts = pct_re.findall(e["tts_text"])
        if len(pcts) > max_pct_seen:
            max_pct_seen = len(pcts)
        if len(pcts) > max_pct_block:
            errors.append(
                f"[{e['shot_id']}][听感红线 LS03_PCT_PER_SEGMENT] 单段塞入 {len(pcts)} 个百分比（上限 {max_pct_block}）：{', '.join(pcts)} → 请优先改算单台/单人人民币或时间实账"
            )
        elif len(pcts) > max_pct_warn:
            warnings.append(
                f"[{e['shot_id']}][听感提示 LS03_PCT_PER_SEGMENT] 单段含 {len(pcts)} 个百分比（建议 ≤ {max_pct_warn}）：{', '.join(pcts)}"
            )

    # LS04: 人设模板句复读（双轨并扫）
    persona_phrases = list(cfg.get("personaTemplatePhrases", []))
    max_same_block = int(cfg.get("maxSamePersonaPhraseBlock", 1))
    max_total_block = int(cfg.get("maxTotalPersonaPhraseBlock", 3))
    max_total_warn = int(cfg.get("maxTotalPersonaPhraseWarn", 2))
    phrase_counts: dict[str, int] = {}
    total_persona_hits = 0
    for ph in persona_phrases:
        if not ph:
            continue
        cnt = sum(max(e["display_text"].count(ph), e["tts_text"].count(ph)) for e in entries)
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

    # LS05: 学术论文报幕腔（只扫 tts_text）
    cit_patterns = [re.compile(p, re.I) for p in cfg.get("citationPreamblePatterns", [])]
    cit_hits: list[str] = []
    for e in entries:
        for pat in cit_patterns:
            for m in pat.finditer(e["tts_text"]):
                cit_hits.append(f"{e['shot_id']}:「{m.group(0)}」")
    cit_block_n = int(cfg.get("citationPreambleBlockCount", 2))
    if len(cit_hits) >= cit_block_n:
        errors.append(
            f"[听感红线 LS05_CITATION_PREAMBLE] 检测到 {len(cit_hits)} 处学术论文报幕腔/平台误当机构（阻断线 ≥ {cit_block_n}）：{' / '.join(cit_hits[:5])}"
        )
    elif cit_hits:
        warnings.append(
            f"[听感提示 LS05_CITATION_PREAMBLE] 检测到 {len(cit_hits)} 处学术论文报幕腔：{' / '.join(cit_hits)}"
        )

    # LS06: 口播英文缩写警告（只扫 tts_text）
    acronyms = list(cfg.get("spokenAcronymWarnList", []))
    acronym_hits: list[str] = []
    if acronyms:
        acr_re = re.compile(r"(?<![A-Za-z])(" + "|".join(re.escape(a) for a in acronyms) + r")(?![A-Za-z])")
        for e in entries:
            for m in acr_re.finditer(e["tts_text"]):
                acronym_hits.append(f"{e['shot_id']}:{m.group(1)}")
    if acronym_hits:
        warnings.append(
            f"[听感提示 LS06_SPOKEN_ACRONYM] 口播出现难懂英文缩写（建议译为中文大白话）：{'、'.join(acronym_hits[:8])}"
        )

    # LS07: 开场 30 秒裸念绝对日期（双轨并扫）
    bare_date_pat_str = str(cfg.get("bareDateOpeningPattern", "")).strip()
    rel_anchors = list(cfg.get("relativeTimeAnchors", []))
    bare_date_hits: list[str] = []
    if bare_date_pat_str and opening_acc:
        bare_date_re = re.compile(bare_date_pat_str)
        op_clauses = [c.strip() for c in _CLAUSE_SPLIT_RE.split(opening_acc) if c.strip()]
        for idx, cl in enumerate(op_clauses):
            if not bare_date_re.search(cl):
                continue
            window = (op_clauses[idx - 1] if idx > 0 else "") + " " + cl
            if not any(anchor in window for anchor in rel_anchors):
                bare_date_hits.append(f"「{cl}」")
    if bare_date_hits:
        errors.append(
            f"[听感红线 LS07_BARE_DATE_OPENING] 开场 30 秒裸念绝对日期、缺少相对时间方位词（如“就在下周/上周/昨天”）：{' / '.join(bare_date_hits[:3])}"
        )

    # LS08: 段首前 4 字窗口复读（旧 LS08_QUESTION_RATIO 已由 LS16_TIER_QUESTION_QUOTA 彻底替换）
    total_segs = len(entries)
    opener_len = int(cfg.get("openerPrefixLen", 4))
    opener_win = int(cfg.get("openerRepeatWindow", 4))
    opener_warn = int(cfg.get("openerRepeatWarn", 2))
    opener_block = int(cfg.get("openerRepeatBlock", 3))
    prefixes = [_PUNCT_STRIP_RE.sub("", e["tts_text"])[:opener_len] for e in entries]
    opener_repeats: list[str] = []
    for i in range(len(prefixes)):
        if len(prefixes[i]) < opener_len:
            continue
        for j in range(i + 1, min(len(prefixes), i + opener_win + 1)):
            if prefixes[i] == prefixes[j]:
                opener_repeats.append(f"{entries[i]['shot_id']}/{entries[j]['shot_id']}:「{prefixes[i]}」")
    if len(opener_repeats) >= opener_warn:
        warnings.append(
            f"[听感提示 LS08_OPENER_REPEAT] 相邻 {opener_win} 段内段首前 {opener_len} 字重复 {len(opener_repeats)} 次：{' / '.join(opener_repeats[:5])}"
        )

    # LS09: 段长变速（软提示）
    pacing_min_segs = int(cfg.get("pacingMinSegments", 8))
    pacing_cv_block = float(cfg.get("pacingCvBlock", 0.12))
    pacing_min_short_block = int(cfg.get("pacingMinShortCharsBlock", 95))
    pacing_cv_warn = float(cfg.get("pacingCvWarn", 0.16))
    seg_net_lengths = [len(_PUNCT_STRIP_RE.sub("", e["tts_text"])) for e in entries]
    mean_seg_len = (sum(seg_net_lengths) / total_segs) if total_segs > 0 else 0.0
    var_seg_len = (sum((v - mean_seg_len) ** 2 for v in seg_net_lengths) / total_segs) if total_segs > 0 else 0.0
    pacing_cv = round((math.sqrt(var_seg_len) / mean_seg_len), 3) if mean_seg_len > 0 else 0.0
    min_seg_net_chars = min(seg_net_lengths) if seg_net_lengths else 0
    max_consec_long_warn = int(cfg.get("maxConsecutiveLongSegmentsWarn", 4))
    long_seg_threshold = int(cfg.get("longSegmentThresholdNetChars", 110))
    consec_long = 0
    max_consec_long_segs = 0
    for n in seg_net_lengths:
        if n >= long_seg_threshold:
            consec_long += 1
            if consec_long > max_consec_long_segs:
                max_consec_long_segs = consec_long
        else:
            consec_long = 0
    if total_segs >= pacing_min_segs:
        if pacing_cv < pacing_cv_block and min_seg_net_chars > pacing_min_short_block:
            warnings.append(
                f"[听感提示 LS09_PACING_VARIANCE] 段长变异系数 cv={pacing_cv:.3f} < {pacing_cv_block} 且最短段 {min_seg_net_chars} 净字 > {pacing_min_short_block}，建议穿插 2–4 段短段拉开变速"
            )
        elif pacing_cv < pacing_cv_warn:
            warnings.append(
                f"[听感提示 LS09_PACING_VARIANCE] 段长变异系数 cv={pacing_cv:.3f} < {pacing_cv_warn}（最短段 {min_seg_net_chars} 净字），建议拉开长短段变速"
            )
        elif total_segs >= 12 and max_consec_long_segs >= max_consec_long_warn:
            warnings.append(
                f"[听感提示 LS09_PACING_VARIANCE] 连续 {max_consec_long_segs} 段母分镜净字数 ≥ {long_seg_threshold} 字，建议穿插 48–75 字短促转折段打破长段高原"
            )

    # LS10: 同一机构冠名复读与直译词（只扫 tts_text）
    inst_list = [str(x) for x in cfg.get("institutions", []) if x]
    inst_suffix_str = str(cfg.get("institutionSuffixPattern", "")).strip()
    inst_suffix_re = re.compile(inst_suffix_str) if inst_suffix_str else None
    inst_counts: dict[str, int] = {}
    sorted_insts = sorted(inst_list, key=len, reverse=True)
    for e in entries:
        masked = e["tts_text"]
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
        if cnt >= inst_warn:
            warnings.append(
                f"[听感提示 LS10_INSTITUTION_REPEAT] 机构「{nm}」全片出现 {cnt} 次（建议二次提及改用代称降重）"
            )

    trans_patterns = [re.compile(p) for p in cfg.get("translationesePatterns", [])]
    trans_hits: list[str] = []
    for e in entries:
        for pat in trans_patterns:
            for m in pat.finditer(e["tts_text"]):
                trans_hits.append(f"{e['shot_id']}:「{m.group(0)}」")
    if trans_hits:
        _push_v2_block_or_warn(
            f"[听感红线 LS10_TRANSLATIONESE] 检测到 {len(trans_hits)} 处直译/公文腔表达：{' / '.join(trans_hits[:5])}"
        )

    # LS11: 外币失锚（只扫 tts_text）
    weak_curr_str = str(cfg.get("foreignCurrencyWeakPattern", "")).strip()
    strong_curr_str = str(cfg.get("foreignCurrencyStrongPattern", "")).strip()
    weak_curr_re = re.compile(weak_curr_str) if weak_curr_str else None
    strong_curr_re = re.compile(strong_curr_str) if strong_curr_str else None
    rmb_anchor_res = [re.compile(p) for p in cfg.get("rmbAnchorTerms", [])]
    weak_curr_hits: list[str] = []
    strong_curr_hits: list[str] = []
    for i, e in enumerate(entries):
        win_text = e["tts_text"] + ("\n" + entries[i + 1]["tts_text"] if i + 1 < len(entries) else "")
        if any(r.search(win_text) for r in rmb_anchor_res):
            continue
        if weak_curr_re is not None:
            for m in weak_curr_re.finditer(e["tts_text"]):
                weak_curr_hits.append(f"{e['shot_id']}:「{m.group(0)}」")
        if strong_curr_re is not None:
            for m in strong_curr_re.finditer(e["tts_text"]):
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
            "[听感提示 legacy_schema_v1] script.json 未声明 schema_version: 2，LS08–LS11/LS13/LS15/LS16 已降级为告警且跳过 LS12/LS14/LS17/LS18 校验"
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
                    prev_nums = _extract_nums(entries[i - 1]["both_text"])
                    cur_nums = _extract_nums(e["both_text"])
                    if not any(n not in prev_nums for n in cur_nums):
                        warnings.append(
                            f"[{e['shot_id']}][听感提示 LS12_FACT_GAIN] 与上一段 {entries[i - 1]['shot_id']} 的 fact_ids 相同（{cur_key}）且无新增阿拉伯数字，请确认提供了新机理或类比"
                        )

    # LS13: 收尾祈使打卡清单阻断
    closing_window = int(cfg.get("closingSegmentsWindow", 2))
    imp_patterns = [re.compile(p) for p in cfg.get("imperativeChecklistPatterns", [])]
    ls13_hits: list[str] = []
    if entries and imp_patterns:
        for e in entries[max(0, len(entries) - closing_window) :]:
            for pat in imp_patterns:
                m = pat.search(e["both_text"])
                if m:
                    ls13_hits.append(f"{e['shot_id']}:「{m.group(0)}」")
                    break
    if ls13_hits:
        _push_v2_block_or_warn(
            f"[听感红线 LS13_IMPERATIVE_CHECKLIST_ENDING] 收尾段出现祈使指令/编号打卡口诀，破坏调查员平视陈述语态：{' / '.join(ls13_hits)}"
        )

    # LS14: 认知海拔 40 秒交替律（软提示，仅 v2）
    max_consec_abs_segs = 0
    max_consec_abs_chars = 0
    if is_v2 and entries:
        req_concrete_open = cfg.get("requireConcreteOpening", True) is not False
        max_abs_segs = int(cfg.get("maxConsecutiveAbstractSegments", 2))
        max_abs_chars = int(cfg.get("maxConsecutiveAbstractNetChars", 220))
        has_alt = any(e["altitude"] in ("concrete", "abstract") for e in entries)
        if has_alt:
            if req_concrete_open and entries[0]["altitude"] and entries[0]["altitude"] != "concrete":
                warnings.append(
                    f"[{entries[0]['shot_id']}][听感提示 LS14_COGNITIVE_ALTITUDE_TUNNEL] 首段 altitude 建议为 \"concrete\"，优先从具象现场切入"
                )
            cur_segs = 0
            cur_chars = 0
            run_start_id = ""
            for i, e in enumerate(entries):
                if e["altitude"] == "abstract":
                    if cur_segs == 0:
                        run_start_id = e["shot_id"]
                    cur_segs += 1
                    cur_chars += seg_net_lengths[i]
                    if cur_segs > max_consec_abs_segs:
                        max_consec_abs_segs = cur_segs
                    if cur_chars > max_consec_abs_chars:
                        max_consec_abs_chars = cur_chars
                    if cur_segs > max_abs_segs or cur_chars > max_abs_chars:
                        warnings.append(
                            f"[{run_start_id}..{e['shot_id']}][听感提示 LS14_COGNITIVE_ALTITUDE_TUNNEL] 连续抽象段达 {cur_segs} 段 / {cur_chars} 净字（建议 ≤ {max_abs_segs} 段 / {max_abs_chars} 净字），建议穿插具象人事物或生活类比"
                        )
                else:
                    cur_segs = 0
                    cur_chars = 0

    # LS15: 句长呼吸预算（软提示，只扫 tts_text）
    clause_rhythm_min_segs = int(cfg.get("clauseRhythmMinSegments", 4))
    med_range = cfg.get("clauseMedianRange", [7.0, 14.0])
    clause_med_min, clause_med_max = float(med_range[0]), float(med_range[1])
    clause_p90_max = float(cfg.get("clauseP90Max", 20.0))
    tts_clause_hard_max = int(cfg.get("ttsClauseHardMaxChars", 24))
    clause_lens: list[int] = []
    over_hard_max: list[str] = []
    for e in entries:
        for part in [c.strip() for c in _CLAUSE_SPLIT_RE.split(e["tts_text"]) if c.strip()]:
            n = len(_PUNCT_STRIP_RE.sub("", part))
            if n <= 0:
                continue
            clause_lens.append(n)
            if n > tts_clause_hard_max:
                over_hard_max.append(f"{e['shot_id']}({n}字):「{part[:22]}」")
    sorted_clauses = sorted(clause_lens)
    clause_median = round(_quantile_sorted(sorted_clauses, 0.5), 1)
    clause_p90 = round(_quantile_sorted(sorted_clauses, 0.9), 1)
    clause_max = sorted_clauses[-1] if sorted_clauses else 0
    if total_segs >= clause_rhythm_min_segs and sorted_clauses:
        if over_hard_max:
            warnings.append(
                f"[听感提示 LS15_CLAUSE_RHYTHM_BUDGET] tts_text 存在超 {tts_clause_hard_max} 净字长子句（{len(over_hard_max)} 处）：{' / '.join(over_hard_max[:4])}"
            )
        if clause_p90 > clause_p90_max:
            warnings.append(
                f"[听感提示 LS15_CLAUSE_RHYTHM_BUDGET] 全片子句 P90={clause_p90} 净字 > {clause_p90_max} 建议值，可酌情拆分过长从句"
            )
        if clause_median < clause_med_min or clause_median > clause_med_max:
            warnings.append(
                f"[听感提示 LS15_CLAUSE_RHYTHM_BUDGET] 全片子句中位数={clause_median} 净字，偏离参考区间 [{clause_med_min}, {clause_med_max}]"
            )

    # LS16: 问号配额与伪设问提示（软提示）
    question_count = len(re.findall(r"[？?]", full_tts_text))
    pseudo_q_res = [re.compile(p) for p in cfg.get("pseudoQuestionPatterns", [])]
    pseudo_q_hits: list[str] = []
    for e in entries:
        for pat in pseudo_q_res:
            for m in pat.finditer(e["tts_text"]):
                pseudo_q_hits.append(f"{e['shot_id']}:「{m.group(0)}」")
    if pseudo_q_hits:
        warnings.append(
            f"[听感提示 LS16_TIER_QUESTION_QUOTA] 检测到过渡性伪设问（建议改为直接陈述或真换挡问句）：{' / '.join(pseudo_q_hits[:4])}"
        )
    if tier_contract and isinstance(tier_contract.get("questionQuota"), list):
        q_min, q_max = int(tier_contract["questionQuota"][0]), int(tier_contract["questionQuota"][1])
    else:
        q_min, q_max = 1, (4 if total_segs >= 12 else 3)
    if total_segs >= 6 or tier_contract:
        if question_count > q_max:
            warnings.append(
                f"[听感提示 LS16_TIER_QUESTION_QUOTA] 全片问号共 {question_count} 个 > {raw_tier or '默认'} 建议上限 {q_max} 个"
            )
        elif tier_contract and question_count < q_min:
            warnings.append(
                f"[听感提示 LS16_TIER_QUESTION_QUOTA] 全片问号共 {question_count} 个 < {raw_tier} 建议下限 {q_min} 个"
            )

    # LS17: 静音呼吸比与重锤配额（软提示，对齐 1.05x + 三级切段换气声学标定）
    silence_min_segs = int(cfg.get("silenceQuotaMinSegments", 6))
    comma_pause_s = float(cal.get("commaPauseSec", 0.095))
    sent_end_pause_s = float(cal.get("sentenceEndPauseSec", 0.445))
    speaking_cps = float(cal.get("speakingCharsPerSec", 5.6))
    same_act_gap_s = float(_TTS_PACING_SSOT.get("sameActSegmentGapSec", cal.get("defaultInterBlockGapSec", 0.5)))
    cross_act_gap_s = float(_TTS_PACING_SSOT.get("crossActChapterGapSec", cal.get("crossActChapterGapSec", 0.9)))
    hold_sec_sum = sum(max(0.0, float(e["hold_after_s"])) for e in entries)
    inter_seg_gap_est = sum(
        resolve_effective_segment_gap_s(
            idx,
            entries[idx]["gap_before_s"],
            prev_act_id=entries[idx - 1]["act_id"],
            cur_act_id=entries[idx]["act_id"],
            same_act_gap_s=same_act_gap_s,
            cross_act_gap_s=cross_act_gap_s,
        )
        for idx in range(1, len(entries))
    )
    est_pause_s = (
        comma_count * comma_pause_s
        + period_like_count * sent_end_pause_s
        + (total_beat_ms + total_breath_ms) / 1000.0
        + hold_sec_sum
        + inter_seg_gap_est
    )
    est_total_s = (total_net_chars / speaking_cps) + est_pause_s
    est_silence_ratio = round(est_pause_s / est_total_s, 4) if est_total_s > 0 else 0.0

    if is_v2 and tier_contract and total_segs >= silence_min_segs:
        sil_range = tier_contract.get("targetSilenceRatio", [0.14, 0.22])
        sil_min, sil_max = float(sil_range[0]), float(sil_range[1])
        if est_silence_ratio < sil_min or est_silence_ratio > sil_max:
            warnings.append(
                f"[听感提示 LS17_SILENCE_AND_HAMMER_QUOTA] {raw_tier} 预估静音呼吸占比 {est_silence_ratio * 100:.1f}% 偏离参考走廊 [{sil_min * 100:.0f}%, {sil_max * 100:.0f}%]"
            )
        h_quota = tier_contract.get("hammerBeatQuota", [0, 3])
        if int(h_quota[0]) > 0 and hammer_beat_count < int(h_quota[0]):
            warnings.append(
                f"[听感提示 LS17_SILENCE_AND_HAMMER_QUOTA] {raw_tier} 重锤短句停顿 {hammer_beat_count} 处 < 参考值 {int(h_quota[0])} 处"
            )

    # LS18: T4 防催眠提示（软提示）
    ls18_violations = 0
    if is_v2 and raw_tier == "T4" and total_segs > 0:
        max_run_chars = int((tier_contract or {}).get("circuitBreakerMaxNetChars", 550))
        cb_patterns = [re.compile(p) for p in cfg.get("t4CircuitBreakerPatterns", [])]
        run_chars = 0
        run_start_id = entries[0]["shot_id"]
        for i, e in enumerate(entries):
            has_reset = e["altitude"] == "concrete" or any(p.search(e["tts_text"]) for p in cb_patterns)
            if has_reset:
                run_chars = 0
                run_start_id = entries[min(i + 1, len(entries) - 1)]["shot_id"]
            else:
                if run_chars == 0:
                    run_start_id = e["shot_id"]
                run_chars += seg_net_lengths[i]
                if run_chars > max_run_chars:
                    warnings.append(
                        f"[{run_start_id}..{e['shot_id']}][听感提示 LS18_T4_CIRCUIT_BREAKER] T4 连续 {run_chars} 净字（>{max_run_chars}）无具象故事段或观众视角打断句式，建议穿插换气"
                    )
                    ls18_violations += 1
                    run_chars = 0

    return {
        "errors": errors,
        "warnings": warnings,
        "metrics": {
            "schemaVersion": resolved_schema,
            "durationTier": raw_tier or None,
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
            "questionCount": question_count,
            "pseudoQuestionCount": len(pseudo_q_hits),
            "openerRepeatCount": len(opener_repeats),
            "pacingCv": pacing_cv,
            "minSegNetChars": min_seg_net_chars,
            "maxInstitutionCount": max_inst_count,
            "maxInstitutionName": max_inst_name,
            "translationeseCount": len(trans_hits),
            "weakCurrencyUnanchoredCount": len(weak_curr_hits),
            "strongCurrencyUnanchoredCount": len(strong_curr_hits),
            "ls12Violations": ls12_violations,
            "ls13HitsCount": len(ls13_hits),
            "maxConsecutiveAbstractSegs": max_consec_abs_segs,
            "maxConsecutiveAbstractChars": max_consec_abs_chars,
            "clauseMedian": clause_median,
            "clauseP90": clause_p90,
            "clauseMax": clause_max,
            "estSilenceRatio": est_silence_ratio,
            "hammerBeatCount": hammer_beat_count,
            "ls18Violations": ls18_violations,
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


FRAME_GRID_SAMPLES_24K = 800  # 24000 Hz / 30 fps = 800 samples (also divisible by 60 fps = 400 samples)
STRONG_SENTENCE_END_RE = re.compile(r"[。！？!?]\s*$")


def split_text_by_control_tags(raw_tts_text: str) -> list[dict]:
    """
    将含 [beat=1500ms]/[breath=600ms] 的配音文本拆为有序子段列表，供 24kHz PCM 静音硬注入。
    当 >=1000ms 重锤停顿（beat）前以悬停逗号/顿号/分号结尾时，自动将该子段末尾标点闭合为句号「。」，
    防止豆包单独合成前半截时出现尾音悬空变调（不影响原字幕 display_text 与词元计数）。
    """
    src = str(raw_tts_text or "").strip()
    if not src or not _CONTROL_TAG_RE.search(src):
        return [{"text": src, "pause_after": None}]
    parts: list[dict] = []
    pos = 0
    for m in _CONTROL_TAG_RE.finditer(src):
        seg_txt = src[pos : m.start()].strip()
        kind = m.group(1).lower()
        ms = int(m.group(2)) if m.group(2) else (600 if kind == "breath" else 1400)
        if seg_txt:
            if kind != "breath" and ms >= 1000 and re.search(r"[，,、；;：:]\s*$", seg_txt):
                seg_txt = re.sub(r"[，,、；;：:]\s*$", "。", seg_txt)
            parts.append({"text": seg_txt, "pause_after": {"kind": kind, "ms": ms}})
        elif parts:
            prev = parts[-1]["pause_after"]
            total_ms = (prev["ms"] if prev else 0) + ms
            if kind != "breath" and total_ms >= 1000 and re.search(r"[，,、；;：:]\s*$", parts[-1]["text"]):
                parts[-1]["text"] = re.sub(r"[，,、；;：:]\s*$", "。", parts[-1]["text"])
            parts[-1]["pause_after"] = {"kind": kind, "ms": total_ms}
        pos = m.end()
    tail = src[pos:].strip()
    if tail:
        parts.append({"text": tail, "pause_after": None})
    return parts or [{"text": _strip_control_tags(src).strip(), "pause_after": None}]


def _apply_edge_fade_inplace(samples: array.array, *, sr: int, fade_in_ms: float = 0.0, fade_out_ms: float = 0.0) -> None:
    n = len(samples)
    if n == 0:
        return
    if fade_in_ms > 0.0:
        fi = min(n // 4, max(0, int(round(sr * fade_in_ms / 1000.0))))
        for i in range(fi):
            gain = 0.5 - 0.5 * math.cos(math.pi * (i / float(fi)))
            samples[i] = int(round(samples[i] * gain))
    if fade_out_ms > 0.0:
        fo = min(n // 2, max(0, int(round(sr * fade_out_ms / 1000.0))))
        for i in range(fo):
            gain = 0.5 + 0.5 * math.cos(math.pi * ((i + 1) / float(fo)))
            samples[n - fo + i] = int(round(samples[n - fo + i] * gain))


def _shift_align_event(ev: dict, delta_s: float, *, clamp_zero: bool = False) -> dict:
    """Shift top-level and nested Doubao `words[]` alignment timestamps by `delta_s` seconds."""
    ne = dict(ev)

    def _shift_val(raw) -> float:
        val = float(raw) + delta_s
        return round(max(0.0, val) if clamp_zero else val, 6)

    for key in ("start_time", "end_time", "startTime", "endTime"):
        if key in ne and ne[key] is not None:
            ne[key] = _shift_val(ne[key])

    words = ne.get("words")
    if isinstance(words, list) and words:
        shifted_words = []
        for w in words:
            if isinstance(w, dict):
                nw = dict(w)
                for key in ("startTime", "endTime", "start_time", "end_time"):
                    if key in nw and nw[key] is not None:
                        nw[key] = _shift_val(nw[key])
                shifted_words.append(nw)
            else:
                shifted_words.append(w)
        ne["words"] = shifted_words
    return ne


def _align_event_time_span(ev: dict) -> tuple[float, float] | None:
    """Extract `(start_s, end_s)` from either flat fields or nested Doubao `words[]`."""
    starts: list[float] = []
    ends: list[float] = []
    for key in ("start_time", "startTime"):
        if ev.get(key) is not None:
            starts.append(float(ev[key]))
    for key in ("end_time", "endTime"):
        if ev.get(key) is not None:
            ends.append(float(ev[key]))
    for w in ev.get("words") or []:
        if not isinstance(w, dict):
            continue
        for key in ("startTime", "start_time"):
            if w.get(key) is not None:
                starts.append(float(w[key]))
                break
        for key in ("endTime", "end_time"):
            if w.get(key) is not None:
                ends.append(float(w[key]))
                break
    if not starts or not ends:
        return None
    return min(starts), max(ends)


def stitch_pcm_with_control_pauses(
    parts: list[dict],
    *,
    sr: int = DEFAULT_SR,
    edge_fade_ms: float = 20.0,
) -> tuple[bytes, list[dict], list[dict]]:
    """
    在 24kHz 原生 PCM 层拼接多个子段并在切点注入向 800 采样帧网格取整的静音拍，
    同步精确顺延后续所有 align_events 时间戳并返回 pauses[] 列表。
    """
    stitched_chunks: list[bytes] = []
    merged_events: list[dict] = []
    pauses: list[dict] = []
    total_samples = 0

    for idx, part in enumerate(parts):
        raw_pcm = part.get("pcm") or b""
        evts = part.get("align_events") or []
        pause_after = part.get("pause_after")

        samples = array.array("h")
        samples.frombytes(raw_pcm[: len(raw_pcm) - (len(raw_pcm) % 2)])
        fi = edge_fade_ms if idx > 0 else 0.0
        fo = edge_fade_ms if pause_after else 0.0
        _apply_edge_fade_inplace(samples, sr=sr, fade_in_ms=fi, fade_out_ms=fo)

        offset_s = total_samples / float(sr)
        for ev in evts:
            merged_events.append(_shift_align_event(ev, offset_s, clamp_zero=False))

        stitched_chunks.append(samples.tobytes())
        total_samples += len(samples)

        if pause_after and int(pause_after.get("ms") or 0) > 0:
            req_ms = int(pause_after["ms"])
            grid_units = max(1, round(((req_ms / 1000.0) * sr) / float(FRAME_GRID_SAMPLES_24K)))
            sil_samples = grid_units * FRAME_GRID_SAMPLES_24K
            p_start_s = total_samples / float(sr)
            p_end_s = (total_samples + sil_samples) / float(sr)
            pauses.append({
                "kind": str(pause_after.get("kind") or "beat"),
                "local_start_s": round(p_start_s, 4),
                "local_end_s": round(p_end_s, 4),
                "duration_ms": round((sil_samples / float(sr)) * 1000.0),
                "injected_samples": sil_samples,
            })
            stitched_chunks.append(b"\x00\x00" * sil_samples)
            total_samples += sil_samples

    return b"".join(stitched_chunks), merged_events, pauses


def _deliver_48k_segment_wav(
    pcm_24k: bytes,
    wav_path: Path,
    *,
    target_lufs: float = SEG_TARGET_LUFS,
    fallback_lufs: float = SEG_TARGET_LUFS,
    fallback_tp: float = -1.25,
    refine_threshold_lu: float = 0.35,
    sr: int = DEFAULT_SR,
) -> tuple[bytes, float, float]:
    """将 24kHz PCM 写成 48kHz 单声道交付 WAV 并微调响度与真峰值，共用单一校验/限幅闭环。"""
    cur_pcm = pcm_24k
    write_pcm_to_48k_wav(cur_pcm, wav_path, sr=sr, channels=1)
    rep = measure_loudnorm_wav(wav_path, target_lufs=target_lufs, tp_target=FULL_TP_TARGET_DBTP)
    w_lufs = float(rep["input_i"]) if math.isfinite(float(rep["input_i"])) else fallback_lufs
    w_tp = float(rep["input_tp"]) if math.isfinite(float(rep["input_tp"])) else fallback_tp

    if abs(w_lufs - target_lufs) > refine_threshold_lu:
        fine_db = max(-3.0, min(3.0, target_lufs - w_lufs))
        headroom_db = -1.25 - w_tp
        if fine_db > headroom_db:
            # 48kHz 输出链路自带 alimiter=0.794 (-2dBFS)；若仍低于动态窗下限则允许轻微推限幅补齐
            fine_db = min(fine_db, max(headroom_db, 1.2 if w_lufs < (target_lufs - 1.1) else headroom_db))
        if abs(fine_db) > 0.1:
            cur_pcm = static_gain_pcm_s16le(cur_pcm, fine_db, ceiling_dbfs=SEG_SAMPLE_CEILING_DBFS)
            write_pcm_to_48k_wav(cur_pcm, wav_path, sr=sr, channels=1)
            rep = measure_loudnorm_wav(wav_path, target_lufs=target_lufs, tp_target=FULL_TP_TARGET_DBTP)
            w_lufs = float(rep["input_i"]) if math.isfinite(float(rep["input_i"])) else (w_lufs + fine_db)
            w_tp = float(rep["input_tp"]) if math.isfinite(float(rep["input_tp"])) else (w_tp + fine_db)

    for _ in range(3):
        if w_tp <= -1.0:
            break
        trim_db = min(-0.20, -1.30 - w_tp)
        cur_pcm = static_gain_pcm_s16le(cur_pcm, trim_db, ceiling_dbfs=SEG_SAMPLE_CEILING_DBFS)
        write_pcm_to_48k_wav(cur_pcm, wav_path, sr=sr, channels=1)
        rep = measure_loudnorm_wav(wav_path, target_lufs=target_lufs, tp_target=FULL_TP_TARGET_DBTP)
        w_lufs = float(rep["input_i"]) if math.isfinite(float(rep["input_i"])) else (w_lufs + trim_db)
        w_tp = float(rep["input_tp"]) if math.isfinite(float(rep["input_tp"])) else -1.25

    return cur_pcm, w_lufs, w_tp


def build_tts_blocks(
    prepared_specs: list[dict],
    *,
    source_spoken_text_hash: str = "",
    base_speed_pct: int = DEFAULT_SPEED_PCT,
    max_block_net_chars: int = 420,
) -> dict:
    """
    由定稿 script.json 的 prepared_specs 确定性派生独立大段配音稿（文案/cache/tts-blocks.json）。
    同幕相邻分镜合并为一气呵成的大段（250-420 净字），遇到跨幕、非句末收尾、特调 voice_direction/speed_pct、
    hold_after_s、显式 voice_block_break 或含段内 [beat]/[breath] 控制标签时自动断开。
    """
    blocks: list[dict] = []
    cur_specs: list[dict] = []

    def _spec_act(s: dict) -> str:
        seg = s.get("seg") or {}
        return str(seg.get("actId") or seg.get("act") or seg.get("chapterId") or "").strip()

    def _spec_has_custom_voice(s: dict) -> bool:
        seg = s.get("seg") or {}
        if str(seg.get("voice_direction") or "").strip():
            return True
        if int(s.get("speed_pct", base_speed_pct)) != int(base_speed_pct):
            return True
        if _CONTROL_TAG_RE.search(str(s.get("raw_tts_text") or seg.get("tts_text") or "")):
            return True
        return False

    def _flush_block() -> None:
        if not cur_specs:
            return
        block_idx = len(blocks) + 1
        role_counts: dict[str, int] = {}
        spans: list[list[int]] = []
        joined_parts: list[str] = []
        cursor = 0
        for s in cur_specs:
            rk = str(s.get("role_key") or "explain")
            role_counts[rk] = role_counts.get(rk, 0) + 1
            txt = str(s.get("spoken_text") or "")
            spans.append([cursor, cursor + len(txt)])
            joined_parts.append(txt)
            cursor += len(txt)
        dominant_role = max(role_counts.items(), key=lambda kv: kv[1])[0]
        first_spec = cur_specs[0]
        block_speed = int(first_spec.get("speed_pct", base_speed_pct))
        first_seg = first_spec.get("seg") or {}
        block_instructions = list(EXPRESSIVE_BASE_INSTRUCTIONS) + list(ROLE_PRESETS.get(dominant_role, ROLE_PRESETS["explain"])["instructions"])
        if len(cur_specs) == 1 and str(first_seg.get("voice_direction") or "").strip():
            block_instructions.append(str(first_seg["voice_direction"]).strip())
        gap_before = 0.0 if block_idx == 1 else float(first_spec.get("gap_s", DEFAULT_SEGMENT_GAP_S))
        blocks.append({
            "block_id": f"B{block_idx:02d}",
            "act_id": _spec_act(first_spec),
            "dominant_role": dominant_role,
            "speed_pct": block_speed,
            "instructions": block_instructions,
            "segment_ids": [str(s["shot_id"]) for s in cur_specs],
            "segment_char_spans": spans,
            "gap_before_s": round(gap_before, 4),
            "tts_text": "".join(joined_parts),
        })
        cur_specs.clear()

    for spec in prepared_specs:
        seg = spec.get("seg") or {}
        if not cur_specs:
            cur_specs.append(spec)
            continue

        prev = cur_specs[-1]
        prev_seg = prev.get("seg") or {}
        cur_net_total = sum(len(_PUNCT_STRIP_RE.sub("", str(x.get("spoken_text") or ""))) for x in cur_specs)
        next_net = len(_PUNCT_STRIP_RE.sub("", str(spec.get("spoken_text") or "")))

        must_break = (
            (_spec_act(spec) != _spec_act(prev))
            or bool(seg.get("voice_block_break"))
            or (str(prev.get("role_key") or "") in STANDALONE_BLOCK_ROLES)
            or (str(spec.get("role_key") or "") in STANDALONE_BLOCK_ROLES)
            or float(prev.get("hold_after_s") or prev_seg.get("hold_after_s") or 0.0) > 0.0
            or (seg.get("gap_before_s") is not None and float(seg.get("gap_before_s")) >= 1.0)
            or not STRONG_SENTENCE_END_RE.search(str(prev.get("spoken_text") or ""))
            or _spec_has_custom_voice(prev)
            or _spec_has_custom_voice(spec)
            or (cur_net_total + next_net > max_block_net_chars)
        )
        if must_break:
            _flush_block()
        cur_specs.append(spec)

    _flush_block()
    return {
        "schema_version": 1,
        "source_spoken_text_hash": source_spoken_text_hash,
        "blocks": blocks,
    }


def slice_block_pcm_by_word_cursor(
    block_pcm: bytes,
    block_align_events: list[dict],
    seg_spoken_texts: list[str],
    *,
    sr: int = DEFAULT_SR,
    is_last_block: bool = False,
    min_gap_s: float = 0.04,
) -> dict:
    """
    24kHz 原生 PCM 有序字符游标回切 + 800 采样帧网格对齐 + 分级防爆音包络。
    若相邻分镜间 gap < 40ms，拒绝硬切并返回 ok=False 供调用方触发单段重合成兜底。
    """
    n_segs = len(seg_spoken_texts)
    total_samples = len(block_pcm) // 2
    if n_segs <= 1:
        wav_pcm = apply_natural_edge_envelope(
            block_pcm,
            sr=sr,
            fade_in_ms=15.0,
            fade_out_ms=90.0 if is_last_block else 55.0,
            tail_pad_ms=220.0 if is_last_block else 90.0,
        )
        return {
            "ok": True,
            "cut_samples": [0, total_samples],
            "slices": [
                {
                    "raw_pcm": block_pcm[: total_samples * 2],
                    "wav_pcm": wav_pcm,
                    "align_events": list(block_align_events),
                    "start_sample": 0,
                    "end_sample": total_samples,
                }
            ],
        }

    compact_targets = [_PUNCT_STRIP_RE.sub("", t) for t in seg_spoken_texts]
    target_ends: list[int] = []
    acc = 0
    for ct in compact_targets:
        acc += len(ct)
        target_ends.append(acc)

    per_seg_events: list[list[dict]] = [[] for _ in range(n_segs)]
    per_seg_spans: list[list[tuple[float, float]]] = [[] for _ in range(n_segs)]
    char_cursor = 0
    seg_idx = 0
    for ev in block_align_events:
        nested_words = ev.get("words") if isinstance(ev.get("words"), list) else None
        if nested_words:
            seg_word_buckets: dict[int, list[dict]] = {}
            for w in nested_words:
                tok = str((w.get("word") if isinstance(w, dict) else w) or "")
                compact_tok = _PUNCT_STRIP_RE.sub("", tok)
                if compact_tok:
                    while seg_idx < n_segs - 1 and char_cursor >= target_ends[seg_idx]:
                        seg_idx += 1
                    char_cursor += len(compact_tok)
                seg_word_buckets.setdefault(seg_idx, []).append(dict(w) if isinstance(w, dict) else w)
                span_w = _align_event_time_span(w) if isinstance(w, dict) else None
                if span_w is not None:
                    per_seg_spans[seg_idx].append(span_w)
            for b_sidx, b_words in sorted(seg_word_buckets.items()):
                sub_ev = {
                    **ev,
                    "text": "".join(str((bw.get("word") if isinstance(bw, dict) else bw) or "") for bw in b_words),
                    "words": b_words,
                }
                per_seg_events[b_sidx].append(sub_ev)
        else:
            tok = str(ev.get("text") or ev.get("word") or "")
            compact_tok = _PUNCT_STRIP_RE.sub("", tok)
            if compact_tok:
                while seg_idx < n_segs - 1 and char_cursor >= target_ends[seg_idx]:
                    seg_idx += 1
                char_cursor += len(compact_tok)
            per_seg_events[seg_idx].append(dict(ev))
            span_ev = _align_event_time_span(ev)
            if span_ev is not None:
                per_seg_spans[seg_idx].append(span_ev)

    cut_samples = [0]
    boundary_natural_gaps: list[float] = []
    for i in range(n_segs - 1):
        prev_spans = per_seg_spans[i]
        next_spans = per_seg_spans[i + 1]
        if not prev_spans or not next_spans:
            return {"ok": False, "reason": "empty_segment_events", "boundary_index": i}
        prev_end = max(ed for _, ed in prev_spans)
        next_start = min(st for st, _ in next_spans)
        gap = next_start - prev_end
        if gap < min_gap_s:
            return {"ok": False, "reason": "gap_too_small", "boundary_index": i, "gap_s": round(gap, 4)}
        boundary_natural_gaps.append(round(gap, 4))
        cut_s = prev_end + gap * 0.45
        cut_sample = round((cut_s * sr) / float(FRAME_GRID_SAMPLES_24K)) * FRAME_GRID_SAMPLES_24K
        cut_sample = max(cut_samples[-1] + FRAME_GRID_SAMPLES_24K, min(total_samples - FRAME_GRID_SAMPLES_24K, cut_sample))
        cut_samples.append(cut_sample)
    cut_samples.append(total_samples)

    slices: list[dict] = []
    for i in range(n_segs):
        s0 = cut_samples[i]
        s1 = cut_samples[i + 1]
        raw_slice = block_pcm[s0 * 2 : s1 * 2]
        is_first = i == 0
        is_last = i == n_segs - 1
        fi_ms = 15.0 if is_first else 10.0
        if is_last:
            fo_ms = 90.0 if is_last_block else 55.0
            tail_ms = 220.0 if is_last_block else 90.0
        else:
            fo_ms = 10.0
            tail_ms = 0.0
        wav_pcm = apply_natural_edge_envelope(raw_slice, sr=sr, fade_in_ms=fi_ms, fade_out_ms=fo_ms, tail_pad_ms=tail_ms)

        offset_s = s0 / float(sr)
        local_evts = [_shift_align_event(ev, -offset_s, clamp_zero=True) for ev in per_seg_events[i]]
        slices.append({
            "raw_pcm": raw_slice,
            "wav_pcm": wav_pcm,
            "align_events": local_evts,
            "start_sample": s0,
            "end_sample": s1,
        })

    return {
        "ok": True,
        "cut_samples": cut_samples,
        "boundary_natural_gaps": boundary_natural_gaps,
        "slices": slices,
    }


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
    s = re.sub(r"<break\b[^>]*\/?>", "", s, flags=re.I)
    s = re.sub(r"\[(?:pause|breath|beat|sil|break)(?:=[^\]]*)?\]", "", s, flags=re.I)
    s = re.sub(r"\|+", "", s)
    s = re.sub(r"\s+", " ", s)
    return s.strip()


def resolve_tts_credentials(env: dict[str, str], settings: dict, args: argparse.Namespace | None = None) -> dict:
    _ = args
    tts_cfg = settings.get("tts") if isinstance(settings.get("tts"), dict) else {}
    api_key = (
        tts_cfg.get("api_key")
        or tts_cfg.get("apiKey")
        or env.get("DOUBAO_API_KEY")
        or env.get("VOLC_TTS_API_KEY")
        or env.get("TTS_API_KEY")
        or ""
    ).strip()
    app_id = (
        tts_cfg.get("app_id")
        or tts_cfg.get("appId")
        or env.get("VOLC_TTS_APP_ID")
        or ""
    ).strip()
    access_token = (
        tts_cfg.get("access_token")
        or tts_cfg.get("accessToken")
        or env.get("VOLC_TTS_ACCESS_TOKEN")
        or ""
    ).strip()
    voice_id = DEFAULT_VOICE_ID
    env_base_url = (os.environ.get("EVENT_MEDIA_TTS_BASE_URL") or "").strip()
    base_url = (
        env_base_url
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


def check_vernacular_ledger_via_node(episode_dir: Path) -> dict:
    """Delegate vernacular-ledger.json & claim invariants check to Node hotwords.mjs ledger-check (0-cost pre-TTS)."""
    node_env = _node_subprocess_env()
    node_bin = _resolve_node_bin(node_env)
    cmd = [node_bin, str(PROJECT_ROOT / "hotwords.mjs"), "ledger-check", str(episode_dir)]
    proc = subprocess.run(cmd, capture_output=True, encoding="utf-8", timeout=30, env=node_env)
    try:
        result = json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"无法读取 ledger-check 校验结果: {proc.stderr.strip()}") from exc
    return result


def validate_ear_check_gate(
    episode_dir: Path,
    script_path: Path,
    script_raw: dict,
    *,
    schema_version: int | None = None,
) -> dict:
    """
    配音前盲听签章（已降级为可选自检，不再阻断 TTS 合成；全流程独立审查统一收口至阶段 7 终审）。
    """
    ear_path = episode_dir / "review" / "script-ear-check.json"
    if not ear_path.is_file():
        return {"ok": True, "optional": True, "skipped": True}
    try:
        ear_doc = json.loads(ear_path.read_text(encoding="utf-8"))
    except Exception:
        return {"ok": True, "optional": True, "warning": "invalid_ear_check_json"}
    return {
        "ok": True,
        "optional": True,
        "verdict": str(ear_doc.get("verdict") or "").strip().upper(),
        "spoken_text_hash": str(ear_doc.get("spoken_text_hash") or "").strip(),
    }


def validate_feishu_script_approval_gate(
    episode_dir: Path,
    script_path: Path,
    script_raw: dict,
    *,
    schema_version: int | None = None,
) -> dict:
    """
    配音前飞书人工审稿硬门禁：
    v2 剧本（除历史豁免选题外）必须已通过飞书推送用户审阅并获得同意签章（文案/review/feishu-script-approval.json），
    且 spoken_text_hash 与当前 script.json 完全一致、HMAC 签名校验通过，否则 0 费用阻断任何豆包 TTS 合成。
    """
    resolved_ver = int(schema_version if schema_version is not None else (script_raw.get("schema_version") or 1))
    if resolved_ver < 2:
        return {"ok": True, "exempt": True, "reason": "legacy_schema_v1"}

    node_env = _node_subprocess_env()
    node_bin = _resolve_node_bin(node_env)
    review_cli = PROJECT_ROOT.parent / "feishu-review" / "review-script.mjs"
    proc = subprocess.run(
        [node_bin, str(review_cli), str(episode_dir), "--status"],
        capture_output=True,
        encoding="utf-8",
        timeout=20,
        env=node_env,
    )
    try:
        result = json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"无法读取飞书审稿签章校验结果: {(proc.stderr or proc.stdout).strip()}") from exc
    if proc.returncode != 0 or not result.get("ok"):
        err_msg = str(result.get("error") or "口播稿尚未通过飞书人工审阅").strip()
        raise RuntimeError(f"配音前飞书人工审稿未通过：{err_msg}")
    return result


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
    ap.add_argument("--shotcraft-project", type=Path, help="Generate narration tracks in this film project after QA")
    ap.add_argument("--emit-voice-full", action="store_true", help="Also synthesize merged voice_full.wav (-14 LUFS) for listening review")
    ap.add_argument("--cache-only", action="store_true", help="Use cached PCM only; fail if missing")
    ap.add_argument("--profile", choices=["investigation"], default="investigation", help="Project profile for pre-TTS lint (investigation only)")
    ap.add_argument("--lint-only", action="store_true", help="Run zero-cost pre-TTS script & listenability lint only (no Doubao API calls)")
    ap.add_argument("--emit-blocks-only", action="store_true", help="Deterministically derive and write 文案/cache/tts-blocks.json only (no Doubao API calls)")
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
        duration_tier = resolve_episode_duration_tier(script_raw, episode_dir)
        prepared_specs = [
            {
                "shot_id": str(seg.get("shot_id") or seg.get("id") or f"S{i + 1:02d}"),
                "display_text": str(seg.get("display_text") or seg.get("text") or "").strip(),
                "raw_tts_text": str(seg.get("tts_text") or seg.get("vo") or seg.get("display_text") or seg.get("text") or "").strip(),
                "cleaned_tts": str(seg.get("tts_text") or seg.get("display_text") or seg.get("text") or "").strip(),
                "seg": seg,
                "_schema_version": schema_ver,
                "_duration_tier": duration_tier,
            }
            for i, seg in enumerate(segments)
        ]
        resolved_profile = _resolve_episode_profile(episode_dir, getattr(args, "profile", None))
        lint_errors = lint_script_before_tts(
            prepared_specs,
            profile=resolved_profile,
            schema_version=schema_ver,
            duration_tier=duration_tier,
        )
        listen_res = lint_script_listenability(
            prepared_specs,
            schema_version=schema_ver,
            duration_tier=duration_tier,
        )
        contract_errors = validate_default_contract_lock(script_raw, episode_dir=episode_dir, schema_version=schema_ver)
        ledger_res = check_vernacular_ledger_via_node(episode_dir)
        all_errors = list(contract_errors) + list(lint_errors) + list(ledger_res.get("blockers") or [])
        all_warnings = list(listen_res["warnings"]) + list(ledger_res.get("warnings") or [])
        print(json.dumps({
            "ok": len(all_errors) == 0,
            "script": str(script_path),
            "segmentCount": len(prepared_specs),
            "metrics": listen_res["metrics"],
            "errors": all_errors,
            "warnings": all_warnings,
        }, ensure_ascii=False, indent=2))
        return 0 if not all_errors else 2

    if args.emit_blocks_only:
        if not args.episode_dir and not args.script:
            raise SystemExit("必须提供 --episode-dir 或 --script")
        script_path = Path(args.script).resolve() if args.script else (Path(args.episode_dir).resolve() / "script.json")
        episode_dir = Path(args.episode_dir).resolve() if args.episode_dir else script_path.parent
        out_dir = Path(args.out_dir).resolve() if args.out_dir else (episode_dir / "cache")
        if not script_path.is_file():
            raise SystemExit(f"找不到剧本文件: {script_path}")
        script_raw = json.loads(script_path.read_text(encoding="utf-8"))
        segments = extract_segments_from_script(script_raw)
        base_speed_pct = resolve_base_speed_pct(script_raw, episode_dir=episode_dir)
        spoken_hash = compute_spoken_text_hash_via_node(script_path)
        preview_specs = []
        for idx, seg in enumerate(segments):
            shot_id = str(seg.get("shot_id") or seg.get("id") or f"S{idx + 1:02d}")
            role_key = resolve_role_key(seg, idx, len(segments))
            preset = ROLE_PRESETS[role_key]
            raw_tts = str(seg.get("tts_text") or seg.get("vo") or seg.get("text") or seg.get("display_text") or "")
            prep = prepare_tts_spoken_text(raw_tts, {})
            prev_act = _extract_seg_act_id(segments[idx - 1]) if idx > 0 else ""
            cur_act = _extract_seg_act_id(seg)
            gap_s = resolve_effective_segment_gap_s(
                idx,
                seg.get("gap_before_s"),
                prev_act_id=prev_act,
                cur_act_id=cur_act,
                same_act_gap_s=float(preset["gap_before_s"]),
            )
            sp = resolve_segment_speed_pct(seg, role_key, base_speed_pct)
            preview_specs.append({
                "idx": idx,
                "seg": seg,
                "shot_id": shot_id,
                "role_key": role_key,
                "raw_tts_text": raw_tts,
                "spoken_text": prep["spoken_text"],
                "gap_s": gap_s,
                "hold_after_s": max(0.0, min(6.0, float(seg.get("hold_after_s") or 0.0))),
                "speed_pct": sp,
            })
        blocks_doc = build_tts_blocks(preview_specs, source_spoken_text_hash=spoken_hash, base_speed_pct=base_speed_pct)
        out_dir.mkdir(parents=True, exist_ok=True)
        blocks_path = out_dir / "tts-blocks.json"
        _atomic_write_text(blocks_path, json.dumps(blocks_doc, ensure_ascii=False, indent=2))
        print(json.dumps({"ok": True, "blocks_path": str(blocks_path), "block_count": len(blocks_doc["blocks"]), "blocks": blocks_doc["blocks"]}, ensure_ascii=False, indent=2))
        return 0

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
    validate_feishu_script_approval_gate(episode_dir, script_path, script_raw, schema_version=script_schema_ver)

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
        return _run_episode_synthesis(args, episode_dir, script_path, out_dir, ready_path, audio_dir, ep_pcm_cache, creds, settings, reviewed, lexicon, segments, script_schema_ver)
    finally:
        lock_path.unlink(missing_ok=True)


def _run_episode_synthesis(args, episode_dir, script_path, out_dir, ready_path, audio_dir, ep_pcm_cache, creds, settings, reviewed, lexicon, segments, script_schema_ver: int) -> int:
    ready_path.unlink(missing_ok=True)

    studio_lufs = float(
        (settings.get("studio") or {}).get("target_lufs", FULL_TARGET_LUFS)
        if isinstance(settings.get("studio"), dict)
        else FULL_TARGET_LUFS
    )

    script_raw_doc = reviewed.get("script") if isinstance(reviewed, dict) else {}
    base_speed_pct = resolve_base_speed_pct(script_raw_doc, episode_dir=episode_dir)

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

        prev_act = _extract_seg_act_id(segments[idx - 1]) if idx > 0 else ""
        cur_act = _extract_seg_act_id(seg)
        gap_s = resolve_effective_segment_gap_s(
            idx,
            seg.get("gap_before_s"),
            prev_act_id=prev_act,
            cur_act_id=cur_act,
            same_act_gap_s=float(preset["gap_before_s"]),
        )
        hold_after_s = max(0.0, min(6.0, float(seg.get("hold_after_s") or 0.0)))

        spoken_text = prep["spoken_text"]
        speed_pct = resolve_segment_speed_pct(seg, role_key, base_speed_pct)

        instructions = list(EXPRESSIVE_BASE_INSTRUCTIONS) + list(preset["instructions"])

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
            "raw_tts_text": raw_tts_text,
            "cleaned_tts": cleaned_tts,
            "display_text": display_text,
            "spoken_text": spoken_text,
            "hits": prep["lexicon_hits"],
            "norm_records": prep["number_mappings"],
            "gap_s": gap_s,
            "hold_after_s": hold_after_s,
            "speed_pct": speed_pct,
            "instructions": instructions,
            "ck": ck,
        })

    # 0 费用配音前置硬门禁：在调用任何一次豆包 API 前拦截超长字幕、漏千分位数字、开场黑名单、LS01–LS18 与台账不变量
    script_raw = reviewed.get("script") if isinstance(reviewed, dict) else {}
    resolved_profile = _resolve_episode_profile(episode_dir, getattr(args, "profile", None))
    duration_tier = resolve_episode_duration_tier(script_raw, episode_dir)
    lint_errors = validate_default_contract_lock(
        script_raw,
        episode_dir=episode_dir,
        schema_version=script_schema_ver,
    ) + lint_script_before_tts(
        prepared_specs,
        profile=resolved_profile,
        schema_version=script_schema_ver,
        duration_tier=duration_tier,
    )
    ledger_res = check_vernacular_ledger_via_node(episode_dir)
    if not ledger_res.get("ok", True):
        lint_errors.extend(ledger_res.get("blockers") or [])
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

        cache_hit = False
        pauses_local: list[dict] = []
        raw_tts_text_seg = str(spec.get("raw_tts_text") or "")
        control_parts = split_text_by_control_tags(raw_tts_text_seg)
        has_control_pauses = any(p.get("pause_after") for p in control_parts)

        # 极速路径：命中已归一化 48kHz 成品级缓存，0 次 ffmpeg 子进程、0 次 Python 逐采样循环！
        # 若含 [beat]/[breath] 控制标签，则必须确认 metrics.json 已保存有效的 pauses，否则走下方 0 费用子块重拼刷新词轴与停顿窗口
        if ep_wav48_f.is_file() and ep_meta_f.is_file() and ep_al_f.is_file() and (not args.emit_voice_full or ep_pcm_f.is_file()):
            try:
                cached_meta = json.loads(ep_meta_f.read_text(encoding="utf-8"))
                cached_pauses = cached_meta.get("pauses")
                pauses_valid = (not has_control_pauses) or (isinstance(cached_pauses, list) and len(cached_pauses) > 0)
                if pauses_valid:
                    align_events = json.loads(ep_al_f.read_text(encoding="utf-8"))
                    import shutil as _shutil
                    _shutil.copyfile(ep_wav48_f, seg_wav_path)
                    norm_pcm = ep_pcm_f.read_bytes() if args.emit_voice_full else b""
                    return {
                        **spec,
                        "cache_hit": True,
                        "align_events": align_events,
                        "pauses": cached_pauses if isinstance(cached_pauses, list) else [],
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

        if ep_pcm_f.is_file() and ep_al_f.is_file() and not has_control_pauses:
            pcm_raw = ep_pcm_f.read_bytes()
            align_events = json.loads(ep_al_f.read_text(encoding="utf-8"))
            cache_hit = True
        elif sh_pcm_f.is_file() and sh_al_f.is_file() and not has_control_pauses:
            pcm_raw = sh_pcm_f.read_bytes()
            align_events = json.loads(sh_al_f.read_text(encoding="utf-8"))
            _atomic_write_bytes(ep_pcm_f, pcm_raw)
            _atomic_write_text(ep_al_f, json.dumps(align_events, ensure_ascii=False))
            cache_hit = True
        elif has_control_pauses:
            stitched_parts: list[dict] = []
            for p_idx, part in enumerate(control_parts):
                p_prep = prepare_tts_spoken_text(part["text"], lexicon)
                p_spoken = p_prep["spoken_text"]
                p_ck = hashlib.sha1(json.dumps({
                    "spoken": p_spoken, "voice": creds["voice_id"], "speed_pct": spec["speed_pct"],
                    "instructions": spec["instructions"], "model": DEFAULT_MODEL, "sr": DEFAULT_SR,
                    "v": TTS_PRESYNTH_VERSION, "num_norm_version": TTS_NUMBER_NORM_VERSION,
                }, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()[:24]
                p_pcm_f = ep_pcm_cache / f"{p_ck}.pcm"
                p_al_f = ep_pcm_cache / f"{p_ck}.align.json"
                if p_pcm_f.is_file() and p_al_f.is_file():
                    p_pcm = p_pcm_f.read_bytes()
                    p_evts = json.loads(p_al_f.read_text(encoding="utf-8"))
                elif args.cache_only:
                    raise RuntimeError(f"--cache-only 模式下未命中分镜 {shot_id} 子块 #{p_idx} 的语音缓存 ({p_ck})")
                else:
                    p_pcm, p_evts = synth_doubao_v3(
                        p_spoken,
                        creds=creds,
                        speed_pct=spec["speed_pct"],
                        instructions=spec["instructions"],
                        enable_subtitle=True,
                        sample_rate=DEFAULT_SR,
                    )
                    _atomic_write_bytes(p_pcm_f, p_pcm)
                    _atomic_write_text(p_al_f, json.dumps(p_evts, ensure_ascii=False))
                stitched_parts.append({"pcm": p_pcm, "align_events": p_evts, "pause_after": part.get("pause_after")})
            pcm_raw, align_events, pauses_local = stitch_pcm_with_control_pauses(stitched_parts, sr=DEFAULT_SR)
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
        norm_pcm, wav_48k_lufs, wav_48k_tp = _deliver_48k_segment_wav(
            norm_pcm,
            seg_wav_path,
            target_lufs=SEG_TARGET_LUFS,
            fallback_lufs=after_lufs,
            fallback_tp=after_tp,
            refine_threshold_lu=0.35,
            sr=DEFAULT_SR,
        )

        # 写入成品级 48kHz 缓存（原子临时文件 + os.replace，避免 8 线程同文分镜写竞争）
        _, timing_check = build_word_alignments(align_events, 0.0, seg_dur_s, spec["spoken_text"])
        if timing_check == "service_word_alignment":
            if not cache_hit or has_control_pauses:
                _atomic_write_bytes(ep_pcm_f, pcm_raw)
                _atomic_write_text(ep_al_f, json.dumps(align_events, ensure_ascii=False))
            try:
                _atomic_copy_file(seg_wav_path, ep_wav48_f)
                _atomic_write_text(ep_meta_f, json.dumps({
                    "seg_dur_s": seg_dur_s,
                    "before_lufs": before_lufs,
                    "wav_48k_lufs": wav_48k_lufs,
                    "wav_48k_tp": wav_48k_tp,
                    "pauses": pauses_local,
                }, ensure_ascii=False))
            except OSError:
                pass

        return {
            **spec,
            "cache_hit": cache_hit,
            "align_events": align_events,
            "pauses": pauses_local,
            "norm_pcm": norm_pcm if args.emit_voice_full else b"",
            "seg_dur_s": seg_dur_s,
            "before_lufs": before_lufs,
            "wav_48k_lufs": wav_48k_lufs,
            "wav_48k_tp": wav_48k_tp,
            "voice_levels_30fps": None,
            "voice_levels_60fps": None,
        }

    # 确定性派生 文案/cache/tts-blocks.json，并优先按大段合成 + 24kHz 词轴回切
    source_spoken_hash = compute_spoken_text_hash_via_node(script_path)
    blocks_doc = build_tts_blocks(prepared_specs, source_spoken_text_hash=source_spoken_hash, base_speed_pct=base_speed_pct)
    _atomic_write_text(out_dir / "tts-blocks.json", json.dumps(blocks_doc, ensure_ascii=False, indent=2))
    spec_by_id = {s["shot_id"]: s for s in prepared_specs}
    voice_block_reports: list[dict] = []

    def _process_one_block(block_entry: tuple[int, dict]) -> tuple[list[dict], dict]:
        b_idx, block = block_entry
        b_ids = block["segment_ids"]
        is_last_block = b_idx == len(blocks_doc["blocks"]) - 1
        if len(b_ids) <= 1:
            res = _process_one_segment(spec_by_id[b_ids[0]])
            return [res], {
                "block_id": block["block_id"],
                "segment_ids": b_ids,
                "mode": "single",
                "lufs": round(res["wav_48k_lufs"], 2),
                "tp_dbtp": round(res["wav_48k_tp"], 2),
            }

        b_ck = hashlib.sha1(json.dumps({
            "spoken": block["tts_text"], "voice": creds["voice_id"], "speed_pct": block["speed_pct"],
            "instructions": block["instructions"], "model": DEFAULT_MODEL, "sr": DEFAULT_SR,
            "v": TTS_PRESYNTH_VERSION, "num_norm_version": TTS_NUMBER_NORM_VERSION, "kind": "voice_block",
        }, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()[:24]
        b_pcm_f = ep_pcm_cache / f"blk_{b_ck}.pcm"
        b_al_f = ep_pcm_cache / f"blk_{b_ck}.align.json"
        b_cache_hit = False
        if b_pcm_f.is_file() and b_al_f.is_file():
            b_pcm_raw = b_pcm_f.read_bytes()
            b_align_events = json.loads(b_al_f.read_text(encoding="utf-8"))
            b_cache_hit = True
        elif args.cache_only:
            raise RuntimeError(f"--cache-only 模式下未命中大段 {block['block_id']} 语音缓存 ({b_ck})")
        else:
            b_pcm_raw, b_align_events = synth_doubao_v3(
                block["tts_text"],
                creds=creds,
                speed_pct=block["speed_pct"],
                instructions=block["instructions"],
                enable_subtitle=True,
                sample_rate=DEFAULT_SR,
            )
            _atomic_write_bytes(b_pcm_f, b_pcm_raw)
            _atomic_write_text(b_al_f, json.dumps(b_align_events, ensure_ascii=False))

        b_norm_pcm, b_before_lufs, b_after_lufs, b_after_tp = normalize_segment_pcm(b_pcm_raw, target_lufs=SEG_TARGET_LUFS, sr=DEFAULT_SR)
        seg_specs = [spec_by_id[sid] for sid in b_ids]
        slice_res = slice_block_pcm_by_word_cursor(
            b_norm_pcm,
            b_align_events,
            [s["spoken_text"] for s in seg_specs],
            sr=DEFAULT_SR,
            is_last_block=is_last_block,
        )
        if not slice_res.get("ok"):
            # gap < 40ms 或词元粘连：严禁硬切，自动回退单段重合成兜底
            fallback_results = [_process_one_segment(s) for s in seg_specs]
            return fallback_results, {
                "block_id": block["block_id"],
                "segment_ids": b_ids,
                "mode": f"fallback_single:{slice_res.get('reason')}",
                "lufs": round(sum(r["wav_48k_lufs"] for r in fallback_results) / len(fallback_results), 2),
                "tp_dbtp": round(max(r["wav_48k_tp"] for r in fallback_results), 2),
            }

        out_results: list[dict] = []
        nat_gaps = slice_res.get("boundary_natural_gaps") or []
        for s_idx, (sp, sl) in enumerate(zip(seg_specs, slice_res["slices"])):
            seg_wav_path = audio_dir / f"{sp['shot_id']}.wav"
            wav_pcm, w_lufs, w_tp = _deliver_48k_segment_wav(
                sl["wav_pcm"],
                seg_wav_path,
                target_lufs=SEG_TARGET_LUFS,
                fallback_lufs=b_after_lufs,
                fallback_tp=b_after_tp,
                refine_threshold_lu=0.80,
                sr=DEFAULT_SR,
            )
            seg_dur_s = len(wav_pcm) / 2.0 / float(DEFAULT_SR)
            if s_idx == 0:
                eff_gap_s = float(sp["gap_s"])
            else:
                nat_gap_s = float(nat_gaps[s_idx - 1]) if (s_idx - 1) < len(nat_gaps) else 0.0
                target_gap_s = float(sp["gap_s"])
                eff_gap_s = round(max(0.0, target_gap_s - nat_gap_s), 4)
            out_results.append({
                **sp,
                "gap_s": eff_gap_s,
                "cache_hit": b_cache_hit,
                "align_events": sl["align_events"],
                "pauses": [],
                "norm_pcm": wav_pcm if args.emit_voice_full else b"",
                "seg_dur_s": seg_dur_s,
                "before_lufs": b_before_lufs,
                "wav_48k_lufs": w_lufs,
                "wav_48k_tp": w_tp,
                "voice_levels_30fps": None,
                "voice_levels_60fps": None,
                "mode": "block_sliced",
            })
        return out_results, {
            "block_id": block["block_id"],
            "segment_ids": b_ids,
            "mode": "block_sliced",
            "lufs": round(b_after_lufs, 2),
            "tp_dbtp": round(b_after_tp, 2),
        }

    indexed_blocks = list(enumerate(blocks_doc["blocks"]))
    max_workers = max(1, min(int(os.environ.get("DOUBAO_TTS_CONCURRENCY", "8") or "8"), len(indexed_blocks)))
    if max_workers > 1 and len(indexed_blocks) > 1:
        with ThreadPoolExecutor(max_workers=max_workers) as pool:
            block_outputs = list(pool.map(_process_one_block, indexed_blocks))
    else:
        block_outputs = [_process_one_block(b) for b in indexed_blocks]

    processed_results = []
    for seg_list, blk_rep in block_outputs:
        processed_results.extend(seg_list)
        voice_block_reports.append(blk_rep)

    # 阶段 3：严格按分镜顺序拼装确定性全局时间轴与词轴对齐
    cursor_s = 0.0
    prev_hold_s = 0.0
    full_pcm_chunks: list[bytes] = []
    segment_alignments: list[dict] = []

    for res in processed_results:
        shot_id = res["shot_id"]
        role_key = res["role_key"]
        seg = res["seg"]
        gap_s = res["gap_s"]
        hold_after_s = float(res.get("hold_after_s") or 0.0)
        hold_before_s = prev_hold_s if cursor_s > 0.0 else 0.0
        total_pre_gap_s = (gap_s + hold_before_s) if cursor_s > 0.0 else 0.0
        if total_pre_gap_s > 0.0:
            # 对齐至 800 采样帧网格（24kHz/30fps=800，天然整除 60fps）
            gap_samples = round((total_pre_gap_s * DEFAULT_SR) / 800.0) * 800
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
        local_pauses = res.get("pauses") or []

        words, timing_source = build_word_alignments(align_events, cursor_s, seg_dur_s, spoken_text)
        if timing_source != "service_word_alignment":
            print(
                f"[WARN] 分镜 {shot_id} 缺少服务级词轴，已退化为 {timing_source}（不写入持久化缓存）",
                file=sys.stderr,
            )
            raise RuntimeError(
                f"分镜 {shot_id} 词级对齐退化为 {timing_source}，默认契约死锁禁止跳过词级对齐，请重试合成"
            )

        number_alignments = map_words_to_number_alignments(words, spoken_text, norm_records, display_text, cleaned_tts)
        spoken_rewrites = extract_display_to_spoken_rewrites(display_text, spoken_text)
        abs_pauses = [
            {
                "kind": p.get("kind", "beat"),
                "start_s": round(cursor_s + float(p.get("local_start_s", 0.0)), 4),
                "end_s": round(cursor_s + float(p.get("local_end_s", 0.0)), 4),
                "duration_ms": int(p.get("duration_ms", 0)),
            }
            for p in local_pauses
        ]
        start_frame = round(cursor_s * FPS)
        duration_frames = max(1, round((cursor_s + seg_dur_s) * FPS) - start_frame)

        alignment_doc = {
            "shot_id": shot_id,
            "mode": res.get("mode") or "single",
            "tag": role_key,
            "beat_role": seg.get("beat_role") or role_key,
            "text": cleaned_tts,
            "display_text": display_text,
            "spoken_text": spoken_text,
            "spoken_char_count": len(spoken_text),
            "lexicon_hits": hits,
            "spoken_rewrites": spoken_rewrites,
            "pauses": abs_pauses,
            "pronunciation_fingerprint": reviewed["script_fingerprint"],
            "episode_lexicon_hash": reviewed["episode_lexicon_hash"],
            "number_alignments": number_alignments,
            "presynth_version": TTS_PRESYNTH_VERSION,
            "num_norm_version": TTS_NUMBER_NORM_VERSION,
            "cache_key": ck,
            "cache_hit": cache_hit,
            "gap_before_s": round(gap_s, 4),
            "hold_before_s": round(hold_before_s, 4),
            "hold_after_s": round(hold_after_s, 4),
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
        prev_hold_s = hold_after_s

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
    def _seg_lufs_in_window(aln: dict) -> bool:
        val = aln.get("loudness_after_lufs")
        if val is None or not math.isfinite(val):
            return False
        tp = float(aln.get("true_peak_dbtp", -99.0))
        has_long_pause = any(
            float(p.get("duration_ms") or 0) >= 1000 for p in (aln.get("pauses") or [])
        )
        is_block_sliced = str(aln.get("mode") or "") == "block_sliced"
        lower_bound = -18.5 if (has_long_pause or is_block_sliced or tp >= -1.25) else (SEG_TARGET_LUFS - 1.5)
        upper_bound = SEG_TARGET_LUFS + 1.5
        return lower_bound <= float(val) <= upper_bound

    lufs_window_ok = len(seg_lufs_vals) == len(segment_alignments) and all(
        _seg_lufs_in_window(a) for a in segment_alignments
    )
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
                and service_aligned_count == len(segments)
            ),
        },
        {
            "name": "segment_target_lufs_window",
            "expect": f"全部交付 48kHz 单段响度位于 {SEG_TARGET_LUFS:.1f} ± 1.5 LUFS（含长停顿/近峰值限幅段放宽下探至 -18.5 LUFS）",
            "actual": f"最大偏差 {max_seg_lufs_dev:.2f} LU",
            "pass": lufs_window_ok,
        },
        {
            "name": "voice_block_target_lufs_window",
            "expect": f"全部大段基准响度位于 {SEG_TARGET_LUFS:.1f} ± 0.6 LUFS 且极差 <= 1.0 LU",
            "actual": (
                f"最大偏差 {max((abs(b['lufs'] - SEG_TARGET_LUFS) for b in voice_block_reports), default=0.0):.2f} LU / "
                f"极差 {(max((b['lufs'] for b in voice_block_reports), default=SEG_TARGET_LUFS) - min((b['lufs'] for b in voice_block_reports), default=SEG_TARGET_LUFS)):.2f} LU"
            ),
            "pass": (
                all(abs(b["lufs"] - SEG_TARGET_LUFS) <= 0.6 for b in voice_block_reports)
                and (
                    (max(b["lufs"] for b in voice_block_reports) - min(b["lufs"] for b in voice_block_reports)) <= 1.0
                    if voice_block_reports else True
                )
            ),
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

    # 合成后真实声学节律统计（写入 audio_qa_report.json 供 pre-deliver-qa 实测复核）
    punct_tok_re = re.compile(r"^[\s，,。！？!?；;：:、…—\-“”‘’\"'（）()《》<>【】\[\]·]+$")
    content_word_spans: list[tuple[float, float]] = []
    total_net_chars_synth = 0
    for aln in segment_alignments:
        total_net_chars_synth += len(re.findall(r"[\u4e00-\u9fffA-Za-z0-9]", str(aln.get("text") or "")))
        for w in aln.get("words") or []:
            tok = str(w.get("word") or "").strip()
            if not tok or punct_tok_re.match(tok):
                continue
            content_word_spans.append((float(w.get("start_s") or 0.0), float(w.get("end_s") or 0.0)))
    voiced_sec = sum(max(0.0, ed - st) for st, ed in content_word_spans)
    word_gaps = [
        max(0.0, content_word_spans[k][0] - content_word_spans[k - 1][1])
        for k in range(1, len(content_word_spans))
    ]
    last_hold_s = float(segment_alignments[-1].get("hold_after_s") or 0.0) if segment_alignments else 0.0
    effective_voice_dur_s = total_dur_s + last_hold_s
    pause_ge_250_sec = sum(g for g in word_gaps if g >= 0.25) + last_hold_s
    rhythm_summary = {
        "duration_tier": duration_tier,
        "total_net_chars": total_net_chars_synth,
        "voiced_sec": round(voiced_sec, 2),
        "speaking_chars_per_min": round((total_net_chars_synth / voiced_sec) * 60.0, 1) if voiced_sec > 0 else 0.0,
        "effective_chars_per_min": round((total_net_chars_synth / effective_voice_dur_s) * 60.0, 1) if effective_voice_dur_s > 0 else 0.0,
        "pause_ge_250ms_sec": round(pause_ge_250_sec, 2),
        "pause_ge_250ms_ratio": round(pause_ge_250_sec / effective_voice_dur_s, 4) if effective_voice_dur_s > 0 else 0.0,
        "long_pauses_ge_1000ms": sum(1 for g in word_gaps if g >= 1.0),
    }

    review_dir = episode_dir / "review"
    review_dir.mkdir(parents=True, exist_ok=True)
    qa_report = {
        "episode_id": episode_dir.name,
        "verdict": "PASS" if qa_passed else "FAIL",
        "passed": qa_passed,
        "voice_id": creds["voice_id"],
        "speed_pct": int(base_speed_pct),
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
        "rhythm": rhythm_summary,
        "voice_blocks": voice_block_reports,
        "checks": qa_checks,
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    (review_dir / "audio_qa_report.json").write_text(json.dumps(qa_report, ensure_ascii=False, indent=2), encoding="utf-8")

    print(json.dumps({
        "ok": qa_passed,
        "voice_full": str(voice_full_path) if voice_full_path else None,
        "voice_id": creds["voice_id"],
        "speed_pct": int(base_speed_pct),
        "presynth_version": TTS_PRESYNTH_VERSION,
        "num_norm_version": TTS_NUMBER_NORM_VERSION,
        "duration_s": round(total_dur_s, 4),
        "total_frames": round(total_dur_s * FPS),
        "segment_lufs_spread": round(lufs_spread, 2),
        "segment_max_tp_dbtp": round(max_seg_tp, 2),
        "rhythm": rhythm_summary,
        "segments": len(segment_alignments),
    }, ensure_ascii=False))

    if not qa_passed:
        failed_names = ", ".join(c["name"] for c in qa_checks if not c["pass"])
        raise SystemExit(f"配音前置响度/词轴质检未通过: {failed_names}")
    receipt = {
        "scriptFingerprint": reviewed["script_fingerprint"],
        "lexiconHash": reviewed["episode_lexicon_hash"],
        "voiceId": creds["voice_id"],
        "speedPct": int(base_speed_pct),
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
            str(DEFAULT_CONTRACT_FPS), str(out_dir),
        ]
        subprocess.run(prepare_cmd, check=True, env=node_env)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except SandboxNetworkBlockedError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(SANDBOX_NETWORK_BLOCKED_EXIT_CODE)
