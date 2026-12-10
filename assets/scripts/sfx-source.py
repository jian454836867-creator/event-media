#!/usr/bin/env python3
"""Find Freesound SFX and freeze licensed MP3 previews in a video project.

Python standard library; get/analyze also require ffmpeg and ffprobe.
No API key, global cache, login, or proxy configuration changes.
"""

import argparse
import array
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import datetime, timezone
try:
    import fcntl
except ImportError:  # pragma: no cover - Windows fallback
    fcntl = None
import hashlib
from html.parser import HTMLParser
import json
import math
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import unquote, urlencode, urljoin, urlparse
from urllib.request import Request, urlopen


SITE = "https://freesound.org"
MANIFEST = "audio-manifest.json"
SANDBOX_NETWORK_BLOCKED_EXIT_CODE = 78


def _is_sandbox_network_error(error):
    cur = error
    seen = set()
    while cur is not None and id(cur) not in seen:
        seen.add(id(cur))
        if isinstance(cur, socket.gaierror):
            return True
        msg = str(cur)
        if re.search(
            r"(?:ENOTFOUND|EAI_AGAIN|ENETUNREACH|ECONNREFUSED|nodename nor servname|Temporary failure in name resolution|Name or service not known)",
            msg,
            re.IGNORECASE,
        ):
            return True
        cur = getattr(cur, "reason", None) or getattr(cur, "__cause__", None) or getattr(cur, "__context__", None)
    return False
CREDITS = "FREESOUND-CREDITS.md"
MAX_BYTES = 32 * 1024 * 1024
VOID = set("area base br col embed hr img input link meta param source track wbr".split())
REPO_ROOT = Path(__file__).resolve().parent.parent.parent
DEFAULT_VAULT = Path(os.environ.get("EVENT_MEDIA_SFX_VAULT") or (Path(__file__).resolve().parent.parent / "audio" / "sfx-vault"))
_VAULT_THREAD_LOCK = threading.Lock()


class Node:
    def __init__(self, tag="root", attrs=()):
        self.tag, self.attrs, self.children = tag, dict(attrs), []

    def nodes(self):
        yield self
        for child in self.children:
            if isinstance(child, Node):
                yield from child.nodes()

    def text(self):
        return " ".join(c.text() if isinstance(c, Node) else c for c in self.children).strip()

    def has_class(self, name):
        return name in self.attrs.get("class", "").split()


class Document(HTMLParser):
    def __init__(self, content):
        super().__init__(convert_charrefs=True)
        self.root = Node()
        self.stack = [self.root]
        self.feed(content)
        self.close()

    def handle_starttag(self, tag, attrs):
        node = Node(tag, attrs)
        self.stack[-1].children.append(node)
        if tag not in VOID:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i].tag == tag:
                del self.stack[i:]
                break

    def handle_data(self, data):
        if self.stack and self.stack[-1].tag in ("script", "style"):
            return
        self.stack[-1].children.append(data)


def request(url):
    req = Request(url, headers={"User-Agent": "video-shotcraft/1.0 (Freesound SFX sourcing)"})
    with urlopen(req, timeout=30) as response:
        data = response.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise ValueError("Response exceeds 32 MiB; select a shorter sound or download the original manually")
        return data, response.geturl(), response.headers.get_content_type()


def web_page(url):
    data, final_url, content_type = request(url)
    if urlparse(final_url).hostname != "freesound.org" or content_type != "text/html":
        raise ValueError("Expected a Freesound HTML page")
    return Document(data.decode("utf-8")), final_url


def sound_id(value):
    value = value.removeprefix("fs:")
    if not re.fullmatch(r"[1-9][0-9]*", value):
        raise ValueError(f"Invalid Freesound ID: {value!r}; use fs:12345")
    return value


def license_code(url):
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or parsed.hostname not in {"creativecommons.org", "www.creativecommons.org"}:
        return None
    path = parsed.path.rstrip("/")
    if path == "/publicdomain/zero/1.0":
        return "CC0-1.0"
    match = re.fullmatch(r"/licenses/by/(1\.0|2\.0|2\.5|3\.0|4\.0)", path)
    return f"CC-BY-{match[1]}" if match else None


def check_license(code, policy):
    if code == "CC0-1.0" or (policy == "by" and code and code.startswith("CC-BY-")):
        return
    raise ValueError(f"License {code or 'unknown'} is outside --license {policy}; CC BY requires --license by")


def player_data(node, page_author=None):
    attrs = node.attrs
    sid = sound_id(attrs["data-sound-id"])
    title, author = attrs.get("data-title"), page_author or attrs.get("data-username")
    duration = float(attrs["data-duration"])
    if not title or not author or not math.isfinite(duration) or duration <= 0:
        raise ValueError(f"Incomplete Freesound metadata for fs:{sid}")
    preview = attrs.get("data-mp3", "")
    parsed = urlparse(preview)
    if (parsed.scheme != "https" or parsed.hostname != "cdn.freesound.org"
            or not re.fullmatch(rf"/previews/[0-9]+/{sid}_[0-9]+-(lq|hq)\.mp3", parsed.path)):
        raise ValueError(f"Missing or unexpected preview URL for fs:{sid}")
    return {"id": f"fs:{sid}", "title": title, "author": author,
            "duration_seconds": duration, "preview_url": preview.replace("-lq.mp3", "-hq.mp3"),
            "downloads": int(attrs.get("data-num-downloads") or 0)}


def stats(nodes):
    rating, count = None, None
    for node in nodes:
        label = node.attrs.get("aria-label", "")
        if label.startswith("Average rating of "):
            rating = float(label.removeprefix("Average rating of "))
        if node.has_class("bw-rating__count"):
            found = re.search(r"\(([0-9]+)(?: ratings?)?\)", node.text())
            if found:
                count = int(found[1])
    return {"rating": rating, "rating_count": count}


def parse_search(doc):
    rows = []
    for block in doc.root.nodes():
        if not block.has_class("bw-search__result"):
            continue
        nodes = list(block.nodes())
        player = next((n for n in nodes if n.attrs.get("data-sound-id")), None)
        if player is None:
            raise ValueError("Freesound search markup changed: result has no sound metadata")
        row = player_data(player)
        links = [urljoin(SITE, n.attrs.get("href", "")) for n in nodes if n.tag == "a"]
        row["page_url"] = next((u for u in links if u.endswith(f"/sounds/{sound_id(row['id'])}/")), None)
        row["license_label"] = next((n.attrs["title"][9:] for n in nodes
                                     if n.attrs.get("title", "").startswith("License: ")), "unknown")
        desc = next((n for n in nodes if any(c.startswith("max-h-60px")
                     for c in n.attrs.get("class", "").split())), None)
        row["description"] = " ".join((desc.attrs.get("title") or desc.text()).split()) if desc else ""
        row.update(stats(nodes))
        rows.append(row)
    if rows and all(r.get("license_label") == "unknown" for r in rows):
        raise ValueError("Freesound search markup changed: unable to parse license labels")
    if not rows and not re.search(r"no (?:sounds|results)|0 sounds|couldn't find|did not match", doc.root.text(), re.I):
        raise ValueError("No recognizable search results; check Freesound availability or update the parser")
    return rows


def search(args):
    labels = {"Creative Commons 0"} | ({"Attribution"} if args.license == "by" else set())
    filters = ['license:("Creative Commons 0" OR "Attribution")' if args.license == "by"
               else 'license:"Creative Commons 0"']
    filters.append(f"duration:[{args.min_duration} TO {args.max_duration if args.max_duration is not None else '*'}]")
    found = {}
    for page in range(1, args.pages + 1):
        query = urlencode({"q": args.query, "f": " ".join(filters), "page": page, "s": "Automatic by relevance"})
        doc, _ = web_page(f"{SITE}/search/?{query}")
        for row in parse_search(doc):
            # Enforce locally too; never trust a server-side filter alone.
            if row["license_label"] not in labels or row["duration_seconds"] < args.min_duration:
                continue
            if args.max_duration is not None and row["duration_seconds"] > args.max_duration:
                continue
            found.setdefault(row["id"], row)
    result = {"provider": "freesound", "query": args.query, "license_policy": args.license,
              "ordering": "relevance; popularity is supporting evidence only",
              "results": list(found.values())[:args.limit]}
    emit(result, args.output)
    return 0


def detail(sid):
    doc, final_url = web_page(f"{SITE}/s/{sid}/")
    nodes = list(doc.root.nodes())
    player = next((n for n in nodes if n.attrs.get("data-sound-id") == sid and n.attrs.get("data-mp3")), None)
    canonical = re.fullmatch(rf"/people/([^/]+)/sounds/{sid}/", urlparse(final_url).path)
    if player is None or canonical is None:
        raise ValueError(f"Missing canonical sound page for fs:{sid}")
    # Large players omit data-username; the canonical page supplies the creator.
    row = player_data(player, unquote(canonical[1]))
    row["page_url"] = final_url
    licenses = {n.attrs["href"] for n in nodes if n.tag == "a"
                and urlparse(n.attrs.get("href", "")).hostname in {"creativecommons.org", "www.creativecommons.org"}}
    if len(licenses) != 1:
        raise ValueError(f"Missing or ambiguous license on fs:{sid}")
    row["license_url"] = licenses.pop()
    row["license"] = license_code(row["license_url"])
    row["description"] = next((n.attrs.get("content", "") for n in nodes
                               if n.attrs.get("name") == "twitter:description"), "")
    row.update(stats(nodes))
    return row


def resolve_audio_tool(name):
    exe = f"{name}.exe" if os.name == "nt" else name
    for candidate in (
        REPO_ROOT / ".local-tools" / "ffmpeg-full" / exe,
        REPO_ROOT / ".local-tools" / "bin" / exe,
    ):
        if candidate.is_file() and os.access(candidate, os.X_OK):
            return str(candidate)
    return shutil.which(name)


def require_audio_tools():
    ffmpeg_bin = resolve_audio_tool("ffmpeg")
    ffprobe_bin = resolve_audio_tool("ffprobe")
    if not (ffmpeg_bin and ffprobe_bin):
        raise ValueError("get/analyze require ffmpeg and ffprobe (in .local-tools or on PATH)")
    return ffmpeg_bin, ffprobe_bin


def analyze(path):
    ffmpeg_bin, ffprobe_bin = require_audio_tools()
    path = Path(path).resolve()
    probe = subprocess.run([ffprobe_bin, "-v", "error", "-select_streams", "a:0", "-show_entries",
                            "stream=codec_name,sample_rate,channels:format=duration", "-of", "json", str(path)],
                           capture_output=True, text=True, check=True)
    info = json.loads(probe.stdout)
    stream = info["streams"][0]
    channels = int(stream["channels"])
    if not 1 <= channels <= 8:
        raise ValueError("Expected an audio file with 1–8 channels")
    rate, window = 48000, 0.01
    block_size = int(rate * window) * channels * 4
    energies, peak, squares, samples = [], 0.0, 0.0, 0
    # Preserve channels: downmixing first can hide opposite-polarity peaks.
    with tempfile.TemporaryFile() as errors:
        with subprocess.Popen([ffmpeg_bin, "-v", "error", "-i", str(path), "-map", "0:a:0", "-ar", str(rate),
                               "-f", "f32le", "-acodec", "pcm_f32le", "pipe:1"],
                              stdout=subprocess.PIPE, stderr=errors) as process:
            while True:
                raw = process.stdout.read(block_size)
                if not raw:
                    break
                values = array.array("f")
                values.frombytes(raw)
                if sys.byteorder != "little":
                    values.byteswap()
                energy = sum(v * v for v in values)
                energies.append(math.sqrt(energy / len(values)))
                peak = max(peak, max(abs(v) for v in values))
                squares += energy
                samples += len(values)
            if process.wait() != 0:
                errors.seek(0)
                raise ValueError(errors.read().decode("utf-8", errors="replace"))
    if not samples or not peak:
        raise ValueError("Audio is empty or silent")
    loudest = max(energies)
    active = [i for i, e in enumerate(energies) if e >= loudest * 0.01]
    duration = samples / (rate * channels)
    return {"codec": stream["codec_name"], "sample_rate": int(stream["sample_rate"]), "channels": channels,
            "duration_seconds": round(duration, 6), "sample_peak_dbfs": round(20 * math.log10(peak), 3),
            "rms_dbfs": round(20 * math.log10(math.sqrt(squares / samples)), 3),
            "energy_window_seconds": window,
            "energy_peak_seconds": round(min(duration, (energies.index(loudest) + 0.5) * window), 6),
            "active_start_seconds": round(active[0] * window, 6),
            "active_end_seconds": round(min(duration, (active[-1] + 1) * window), 6),
            "activity_threshold_db_below_peak_rms": -40}


def write_json(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as tmp:
        json.dump(data, tmp, ensure_ascii=False, indent=2, allow_nan=False)
        tmp.write("\n")
        tmp.flush()
        tmp_name = tmp.name
    os.replace(tmp_name, path)


def emit(data, output=None):
    if output:
        write_json(output, data)
    print(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False))


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def write_credits(out, rows):
    # Plain text inside a fence keeps uploaded titles from becoming Markdown links/instructions.
    lines = ["# Freesound audio credits", "", "Generated from audio-manifest.json; preserve with the video.", "",
             "CC BY entries require attribution in the published video's credits/description.", "",
             "Downloaded files are lossy MP3 previews, not uploader originals.", ""]
    for row in rows:
        lines += ["~~~text", f"{row['file']} — {row['title']} by {row['author']}".replace("~", "\\~"),
                  row["page_url"], f"{row['license']}: {row['license_url']}",
                  "Edits: " + ("; ".join(row.get("changes", [])) or "None recorded; update if edited."), "~~~", ""]
    target = Path(out) / CREDITS
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=target.parent, delete=False) as tmp:
        tmp.write("\n".join(lines))
        tmp.flush()
        tmp_name = tmp.name
    os.replace(tmp_name, target)


@contextmanager
def _vault_lock(vault_dir, shared=False):
    vault_path = Path(vault_dir)
    vault_path.mkdir(parents=True, exist_ok=True)
    lock_file = vault_path / ".vault.lock"
    with _VAULT_THREAD_LOCK:
        with lock_file.open("a+", encoding="utf-8") as fh:
            if fcntl is not None:
                fcntl.flock(fh.fileno(), fcntl.LOCK_SH if shared else fcntl.LOCK_EX)
            try:
                yield
            finally:
                if fcntl is not None:
                    fcntl.flock(fh.fileno(), fcntl.LOCK_UN)


def _load_vault_assets_unlocked(vault_dir):
    manifest_path = Path(vault_dir) / MANIFEST
    if not manifest_path.exists():
        return []
    try:
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
        return data.get("assets", []) if isinstance(data.get("assets"), list) else []
    except (OSError, ValueError):
        return []


def load_vault_assets(vault_dir):
    vault_path = Path(vault_dir)
    if not (vault_path / MANIFEST).exists():
        return []
    try:
        with _vault_lock(vault_path, shared=True):
            return _load_vault_assets_unlocked(vault_path)
    except OSError:
        return _load_vault_assets_unlocked(vault_path)


def save_to_vault(vault_dir, src_file, row):
    if not vault_dir:
        return
    try:
        vault_path = Path(vault_dir)
        with _vault_lock(vault_path, shared=False):
            vault_file = vault_path / row["file"]
            if not vault_file.exists():
                with tempfile.NamedTemporaryFile(dir=vault_path, suffix=".tmp", delete=False) as tmp:
                    tmp_path = Path(tmp.name)
                try:
                    shutil.copy2(src_file, tmp_path)
                    os.replace(tmp_path, vault_file)
                except BaseException:
                    tmp_path.unlink(missing_ok=True)
                    raise
            manifest_path = vault_path / MANIFEST
            assets = _load_vault_assets_unlocked(vault_path)
            clean_row = {k: v for k, v in row.items() if k != "from_vault"}
            assets = [r for r in assets if r.get("id") != clean_row.get("id")] + [clean_row]
            write_json(manifest_path, {"version": 1, "assets": assets})
            write_credits(vault_path, assets)
    except OSError:
        pass


def lookup_vault(sid, policy, vault_dir):
    if not vault_dir:
        return None, None
    target_id = f"fs:{sid}"
    for row in load_vault_assets(vault_dir):
        if row.get("id") != target_id:
            continue
        src = vault_dir / str(row.get("file") or f"fs-{sid}.mp3")
        if not src.exists():
            continue
        if row.get("sha256") and digest(src) != row.get("sha256"):
            continue
        check_license(row.get("license"), policy)
        return src, row
    return None, None


def download_one(sid, out, policy, existing, vault_dir=None):
    dst = out / f"fs-{sid}.mp3"
    # 优先命中本机常驻 SFX 库（零联网、零重复 ffmpeg 分析、保留完整许可与峰值元数据）
    if vault_dir and vault_dir.resolve() != out.resolve():
        vault_src, vault_row = lookup_vault(sid, policy, vault_dir)
        if vault_src and vault_row:
            old = next((r for r in existing if r["id"] == vault_row["id"]), None)
            if dst.exists():
                if old is None or old.get("file") != dst.name or digest(dst) != old.get("sha256"):
                    raise ValueError(f"Refusing to overwrite untracked/modified file: {dst}")
                return {**vault_row, "from_vault": True}
            shutil.copy2(vault_src, dst)
            return {**vault_row, "from_vault": True}

    row = detail(sid)  # Refresh the actual license, even when search/cache metadata is stale.
    require_audio_tools()
    check_license(row["license"], policy)
    old = next((r for r in existing if r["id"] == row["id"]), None)
    if dst.exists():
        if old is None or old.get("file") != dst.name or digest(dst) != old.get("sha256"):
            raise ValueError(f"Refusing to overwrite untracked/modified file: {dst}")
        updated = {**old, **row, "analysis": analyze(dst), "license_checked_at": datetime.now(timezone.utc).isoformat()}
        save_to_vault(vault_dir, dst, updated)
        return updated
    payload, final_url, mime = request(row["preview_url"])
    if urlparse(final_url).hostname != "cdn.freesound.org" or mime not in {"audio/mpeg", "audio/mp3", "application/octet-stream"}:
        raise ValueError("Expected a Freesound MP3 preview, not an HTML error page")
    with tempfile.NamedTemporaryFile(dir=out, suffix=".mp3", delete=False) as tmp:
        tmp.write(payload)
        tmp_path = Path(tmp.name)
    try:
        measurements = analyze(tmp_path)  # Decode successfully before admitting the file.
        if measurements["codec"] != "mp3":
            raise ValueError("Preview is not MP3 audio")
        row.update({"provider": "freesound", "file": dst.name, "sha256": digest(tmp_path),
                    "download_url": final_url, "download_kind": "mp3-preview-hq", "is_preview": True,
                    "downloaded_at": datetime.now(timezone.utc).isoformat(),
                    "license_checked_at": datetime.now(timezone.utc).isoformat(), "changes": [], "analysis": measurements})
        # Exclusive creation: another process/user's file is never replaced.
        with dst.open("xb") as target:
            target.write(payload)
        save_to_vault(vault_dir, dst, row)
        return row
    finally:
        tmp_path.unlink(missing_ok=True)


def search_vault(args):
    vault_dir = Path(args.vault_dir).resolve() if getattr(args, "vault_dir", None) else DEFAULT_VAULT
    assets = load_vault_assets(vault_dir)
    q = (args.query or "").strip().lower()
    tokens = [t for t in re.split(r"[\s,，、/+_-]+", q) if t]
    matched = []
    for row in assets:
        if args.license == "cc0" and row.get("license") != "CC0-1.0":
            continue
        hay = " ".join([
            str(row.get("id") or ""),
            str(row.get("title") or ""),
            str(row.get("description") or ""),
            str(row.get("author") or ""),
            " ".join(row.get("tags") or []),
            str(row.get("category") or ""),
        ]).lower()
        if not tokens or all(tok in hay for tok in tokens):
            matched.append({
                "id": row.get("id"),
                "file": row.get("file"),
                "title": row.get("title"),
                "author": row.get("author"),
                "license": row.get("license"),
                "duration_seconds": (row.get("analysis") or {}).get("duration_seconds") or row.get("duration_seconds"),
                "energy_peak_seconds": (row.get("analysis") or {}).get("energy_peak_seconds"),
                "page_url": row.get("page_url"),
            })
    emit({"vault_dir": str(vault_dir), "query": args.query or "", "count": len(matched), "candidates": matched[: args.limit]}, getattr(args, "output", None))
    return 0


def get(args):
    ids = list(dict.fromkeys(sound_id(value) for value in args.ids))
    out = Path(args.out_dir).resolve()
    out.mkdir(parents=True, exist_ok=True)
    lock = out / ".freesound-download.lock"
    handle = None
    for attempt in range(2):
        try:
            handle = lock.open("x")
            handle.write(f"{os.getpid()}:{int(time.time())}\n")
            handle.flush()
            break
        except FileExistsError:
            stale = False
            try:
                st = lock.stat()
                if (time.time() - st.st_mtime) > 600:
                    stale = True
                else:
                    parts = lock.read_text(encoding="utf-8").strip().split(":")
                    if parts and parts[0].isdigit():
                        lock_pid = int(parts[0])
                        if lock_pid > 1:
                            try:
                                os.kill(lock_pid, 0)
                            except OSError:
                                stale = True
            except OSError:
                stale = False
            if stale and attempt == 0:
                lock.unlink(missing_ok=True)
                continue
            raise ValueError(f"Download already active in {out}; remove {lock.name} only if a previous run crashed")
    try:
        with handle:
            return get_locked(args, ids, out)
    finally:
        lock.unlink(missing_ok=True)


def get_locked(args, ids, out):
    manifest_path = out / MANIFEST
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {"version": 1, "assets": []}
    if manifest.get("version") != 1 or not isinstance(manifest.get("assets"), list):
        raise ValueError("Unsupported audio manifest; use a separate output directory")
    existing = manifest["assets"]

    vault_dir = None if getattr(args, "no_vault", False) else (Path(args.vault_dir).resolve() if getattr(args, "vault_dir", None) else DEFAULT_VAULT)

    def run(sid):
        try:
            return {"ok": True, "asset": download_one(sid, out, args.license, existing, vault_dir=vault_dir)}
        except (OSError, ValueError, KeyError, IndexError, subprocess.SubprocessError) as error:
            return {"ok": False, "id": f"fs:{sid}", "error": str(error), "sandbox_blocked": _is_sandbox_network_error(error)}

    results = []
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        for result in pool.map(run, ids):
            results.append(result)
            if result["ok"]:
                row = result["asset"]
                manifest["assets"] = [r for r in manifest["assets"] if r["id"] != row["id"]] + [row]
                write_json(manifest_path, manifest)
                write_credits(out, manifest["assets"])
    emit({"out_dir": str(out), "results": results})
    if all(r["ok"] for r in results):
        return 0
    if any(r.get("sandbox_blocked") for r in results) and not any(r["ok"] for r in results):
        return SANDBOX_NETWORK_BLOCKED_EXIT_CODE
    return 1


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    find = commands.add_parser("search", help="Search public Freesound pages; emit JSON candidates")
    find.add_argument("query")
    find.add_argument("--license", choices=("cc0", "by"), default="cc0", help="by permits CC0 + CC BY")
    find.add_argument("--min-duration", type=float, default=0)
    find.add_argument("--max-duration", type=float)
    find.add_argument("--limit", type=int, default=8)
    find.add_argument("--pages", type=int, choices=range(1, 4), default=1)
    find.add_argument("--output", help="Optional project-local JSON path")
    fetch = commands.add_parser("get", help="Download IDs (local vault first), verify licenses/audio, save manifest and credits")
    fetch.add_argument("ids", nargs="+")
    fetch.add_argument("--out-dir", required=True, help="Video project's public/audio/sfx directory")
    fetch.add_argument("--license", choices=("cc0", "by"), default="cc0")
    fetch.add_argument("--workers", type=int, choices=range(1, 5), default=3)
    fetch.add_argument("--vault-dir", help="Override local SFX vault directory")
    fetch.add_argument("--no-vault", action="store_true", help="Bypass local SFX vault and fetch directly from Freesound")
    vault_cmd = commands.add_parser("vault", help="Search pre-downloaded local CC0 SFX vault (instant, offline)")
    vault_cmd.add_argument("query", nargs="?", default="", help="Optional keyword filter")
    vault_cmd.add_argument("--license", choices=("cc0", "by"), default="cc0")
    vault_cmd.add_argument("--limit", type=int, default=30)
    vault_cmd.add_argument("--vault-dir", help="Override local SFX vault directory")
    vault_cmd.add_argument("--output", help="Optional JSON output path")
    measure = commands.add_parser("analyze", help="Measure decoded audio (10 ms RMS peak; not LUFS/true peak)")
    measure.add_argument("file")
    measure.add_argument("--output")
    args = parser.parse_args(argv)
    try:
        if args.command == "vault":
            return search_vault(args)
        if args.command == "search":
            if not 1 <= args.limit <= 45 or not math.isfinite(args.min_duration) or args.min_duration < 0:
                raise ValueError("Use --limit 1–45 and a nonnegative finite --min-duration")
            if args.max_duration is not None and (not math.isfinite(args.max_duration) or args.max_duration <= args.min_duration):
                raise ValueError("--max-duration must be finite and greater than --min-duration")
            return search(args)
        if args.command == "get":
            return get(args)
        emit(analyze(args.file), args.output)
        return 0
    except (OSError, ValueError, KeyError, IndexError, subprocess.SubprocessError) as error:
        if _is_sandbox_network_error(error):
            print(f"sfx-source: [SANDBOX_NETWORK_BLOCKED] {error}", file=sys.stderr)
            return SANDBOX_NETWORK_BLOCKED_EXIT_CODE
        print(f"sfx-source: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
