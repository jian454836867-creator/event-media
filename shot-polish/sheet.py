#!/usr/bin/env python3
"""sheet.py <video.mp4> <out.jpg> [n=8] — 最多均匀取 n 帧拼 4 列联系表，并打印所取帧号。"""
import os, shutil, subprocess, sys
from pathlib import Path

def resolve_media_tool(name: str) -> str:
    env_key = 'FFPROBE_PATH' if name == 'ffprobe' else 'FFMPEG_PATH'
    if os.environ.get(env_key):
        return os.environ[env_key]
    repo = Path(__file__).resolve().parent.parent
    for cand in (
        repo / '.local-tools' / 'ffmpeg-full' / name,
        repo / '.local-tools' / 'bin' / name,
    ):
        if cand.is_file() and os.access(cand, os.X_OK):
            return str(cand)
    return shutil.which(name) or name

FFMPEG = resolve_media_tool('ffmpeg')
FFPROBE = resolve_media_tool('ffprobe')

src, dst = sys.argv[1], sys.argv[2]
n = int(sys.argv[3]) if len(sys.argv) > 3 else 8
tot = int(subprocess.check_output([FFPROBE, '-v', 'error', '-count_frames', '-select_streams', 'v:0',
    '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', src]).decode().strip().strip(','))
n = min(n, tot)
picks = [(2 * k + 1) * tot // (2 * n) for k in range(n)]
sel = '+'.join(f'eq(n\\,{p})' for p in picks)
# A single output image needs no video sync mode (the flags vary by FFmpeg version).
subprocess.check_call([FFMPEG, '-v', 'error', '-y', '-i', src, '-vf',
    f"select='{sel}',scale=480:-1,tile=4x{(n + 3) // 4}", '-frames:v', '1', dst])
print(f'{tot} frames; sheet frames {",".join(map(str, picks))}')
