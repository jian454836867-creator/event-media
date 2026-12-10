#!/usr/bin/env python3
"""smoke-render-demos.py — demo 渲染冒烟测试。

堵住"能编译不能运行"的漏洞：现有 CI 只做 tsc 编译，不验证 demo 能否
真的渲染。本脚本扫描所有带时长导出（`_DURATION` / `_DUR`）的 demo，
自动生成一个临时 Root 注册全部，然后逐个渲染首帧，断言输出文件非空、
渲染不崩。

用法（从仓库根）：
    python3 assets/scripts/smoke-render-demos.py [--subset a,b,c] [--list]

前置条件：
    - template/ 已 `npm install`（remotion 4.0.484）
    - demos/ 用到的 @remotion/motion-blur 已装到 template（CI 里临时装）
    - 需要纹理的 demo：demos/_textures/ 的文件已复制到
      template/public/textures/live/（脚本会自动复制缺失的）
    - 需要素材 mp4 的 demo（如 clipcard-looping）：跳过并报告，不失败

退出码：全通过 0；任一 demo 渲染失败 1（列出失败清单）。
"""

import argparse
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
TEMPLATE = ROOT / 'template'
TEMPLATE_SRC = TEMPLATE / 'src'
TEXTURES_SRC = ROOT / 'demos' / '_textures'
TEXTURES_DST = TEMPLATE / 'public' / 'textures' / 'live'
DUR_PAT = re.compile(r'export const (\w+_DURATION|\w+_DUR)\s*=')

# ClipCardLooping 需要 1s 测试视频素材，脚本会在运行时用 ffmpeg 动态生成到 template/public/clips/sample.mp4
MATERIAL_REQUIRED = set()


def ensure_sample_clip():
    """用 ffmpeg 动态生成 2 秒 30fps 测试 MP4，确保 ClipCardLooping 不被跳过。"""
    clip_path = TEMPLATE / 'public' / 'clips' / 'clipcard-demo.mp4'
    if clip_path.exists() and clip_path.stat().st_size > 0:
        return False
    clip_path.parent.mkdir(parents=True, exist_ok=True)
    exe = 'ffmpeg.exe' if os.name == 'nt' else 'ffmpeg'
    ff = next(
        (str(p) for p in (ROOT / '.local-tools' / 'ffmpeg-full' / exe, ROOT / '.local-tools' / 'bin' / exe) if p.is_file()),
        'ffmpeg',
    )
    r = subprocess.run(
        [ff, '-y', '-f', 'lavfi', '-i', 'color=c=0x1e293b:s=320x320:r=30:d=2',
         '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
         '-shortest', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac', str(clip_path)],
        stdin=subprocess.DEVNULL,
        capture_output=True, text=True,
    )
    return r.returncode == 0 and clip_path.exists()


def find_demos():
    """返回 [(路径, 时长导出名, 组件名)], 按路径排序。"""
    out = []
    for f in sorted((ROOT / 'demos').rglob('*.tsx')):
        if f.name.startswith('._'):
            continue
        # 下架镜头只为工作台旧工程保留，不重新成为当前镜头库的样片。
        if '_legacy' in f.relative_to(ROOT / 'demos').parts:
            continue
        src = f.read_text(encoding='utf-8')
        m = DUR_PAT.search(src)
        if not m:
            continue
        durname = m.group(1)
        dur_val_m = re.search(rf'export const {re.escape(durname)}\s*=\s*(\d+)', src)
        dur_val = int(dur_val_m.group(1)) if dur_val_m else 90
        stem = f.stem
        # 组件导出必须真实存在（`export const <stem>` 且是组件而非常量）。
        # 正则精确匹配，避免文件名出现在注释/字符串里造成的误判。
        if not re.search(rf'export const {re.escape(stem)}\s*:\s*React\.FC\s*=', src):
            continue
        out.append((f, durname, stem, dur_val))
    return out


def write_smoke_root(demos):
    """生成 template/src/smoke-root.tsx 注册所有 demo。"""
    lines = ["import { Composition, registerRoot } from 'remotion';"]
    regs = []
    for f, durname, stem, _dur in demos:
        rel = os.path.relpath(f, TEMPLATE_SRC).replace('.tsx', '')
        lines.append(f"import {{ {stem}, {durname} }} from '{rel}';")
        regs.append(
            f'  <Composition id="{stem}" component={{{stem}}} '
            f'durationInFrames={{{durname}}} fps={{30}} width={{1920}} '
            f'height={{1080}} />'
        )
    lines.append('export const Root: React.FC = () => (<>')
    lines += regs
    lines.append('</>);')
    lines.append('registerRoot(Root);')
    (TEMPLATE_SRC / 'smoke-root.tsx').write_text('\n'.join(lines) + '\n', encoding='utf-8')


def ensure_textures():
    """把 demos/_textures 的图片纹理复制到 template/public/textures/live。
    只复制图片（.png/.jpg/.webp），跳过 layout.json 等数据文件——它们是
    import 进 TS 的，不是运行时纹理。"""
    if not TEXTURES_SRC.exists():
        return 0
    os.makedirs(TEXTURES_DST, exist_ok=True)
    IMG_EXT = {'.png', '.jpg', '.jpeg', '.webp'}
    copied = 0
    for f in TEXTURES_SRC.iterdir():
        if f.name.startswith('._'):
            continue
        if f.is_file() and f.suffix.lower() in IMG_EXT and not (TEXTURES_DST / f.name).exists():
            shutil.copy2(f, TEXTURES_DST / f.name)
            copied += 1
    return copied


def resolve_frames(duration, spec='start,mid,tail'):
    last = max(0, duration - 1)
    mid = max(0, duration // 2)
    mapping = {'start': 0, 'mid': mid, 'tail': last}
    picks = []
    for token in (t.strip() for t in spec.split(',') if t.strip()):
        if token in mapping:
            picks.append(mapping[token])
        else:
            picks.append(min(last, max(0, int(token))))
    return sorted(set(picks)) or [0]


def bundle_smoke_root(bundle_dir):
    """一次性打包 smoke-root.tsx，避免每个 demo 重复 webpack 打包并在出错时打印完整报错。"""
    r = subprocess.run(
        ['npx', 'remotion', 'bundle', 'src/smoke-root.tsx', '--out-dir', str(bundle_dir)],
        cwd=TEMPLATE,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
    )
    if r.returncode != 0:
        msg = (r.stderr or r.stdout or '').strip()
        return False, msg[:2000]
    return True, None


def render_batch_single_browser(bundle_dir, run_list, out_dir, frames_spec='start,mid,tail', concurrency=8):
    """
    单浏览器实例并发冒烟渲染：启动一次 Chromium（openBrowser）+ 多 Tab 并发 renderStill，
    将 474 次冷启动 Node + Chromium（~20 分钟）压缩至数秒，大幅提升回归速度。
    """
    tasks = []
    for _f, _durname, stem, dur in run_list:
        tasks.append({'stem': stem, 'dur': dur, 'frames': resolve_frames(dur, frames_spec)})

    runner_js = """
import { openBrowser, renderStill, selectComposition } from '@remotion/renderer';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const bundleDir = process.argv[2];
const outDir = process.argv[3];
const tasksFile = process.argv[4];
const requestedConc = Number(process.argv[5] || 0);
const cpus = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
const concurrency = Math.max(1, Math.min(requestedConc || Math.max(4, cpus - 2), 12));
const tasks = JSON.parse(fs.readFileSync(tasksFile, 'utf8'));

const browser = await openBrowser('chrome', { chromiumOptions: { gl: 'angle' } });
const failed = [];
let idx = 0;

async function worker() {
  while (idx < tasks.length) {
    const task = tasks[idx++];
    try {
      const comp = await selectComposition({ serveUrl: bundleDir, id: task.stem, puppeteerInstance: browser });
      for (const frame of task.frames) {
        const outPath = path.join(outDir, `${task.stem}.f${frame}.jpg`);
        await renderStill({
          composition: comp,
          serveUrl: bundleDir,
          output: outPath,
          frame,
          imageFormat: 'jpeg',
          jpegQuality: 85,
          puppeteerInstance: browser,
        });
        if (!fs.existsSync(outPath) || fs.statSync(outPath).size === 0) {
          throw new Error(`frame=${frame}: rendered but empty output`);
        }
      }
      console.log(`  ✓ ${task.stem} (dur=${task.dur}f)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log(`  ✗ ${task.stem}: ${msg.slice(0, 600)}`);
      failed.push(task.stem);
    }
  }
}

try {
  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, () => worker()));
} finally {
  await browser.close({ silent: true });
}
fs.writeFileSync(path.join(outDir, 'failed.json'), JSON.stringify(failed));
process.exit(failed.length ? 1 : 0);
"""
    tasks_file = out_dir / 'smoke_tasks.json'
    runner_file = out_dir / 'smoke_runner.mjs'
    tasks_file.write_text(__import__('json').dumps(tasks), encoding='utf-8')
    runner_file.write_text(runner_js, encoding='utf-8')
    r = subprocess.run(
        ['node', str(runner_file), str(bundle_dir), str(out_dir), str(tasks_file), str(concurrency)],
        cwd=TEMPLATE,
        stdin=subprocess.DEVNULL,
    )
    failed_file = out_dir / 'failed.json'
    if failed_file.exists():
        return __import__('json').loads(failed_file.read_text(encoding='utf-8'))
    return [stem for _, _, stem, _ in run_list] if r.returncode != 0 else []


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--subset', help='逗号分隔的组件名, 只渲染这些')
    ap.add_argument('--frames', default='start,mid,tail', help='抽检帧规格（默认 start,mid,tail，也可用 start 或数字帧）')
    ap.add_argument('--concurrency', type=int, default=8, help='单浏览器并发 Tab 数（默认 8）')
    ap.add_argument('--list', action='store_true', help='只列出可渲染 demo')
    args = ap.parse_args()

    demos = find_demos()
    if args.list:
        for _, _, stem, _dur in demos:
            print(stem)
        return 0

    if args.subset:
        wanted = set(args.subset.split(','))
        available = {s for _, _, s, _ in demos}
        unknown = wanted - available
        if unknown:
            print(f'error: subset 含未找到的 demo: {sorted(unknown)}')
            return 1
        demos = [(f, d, s, dur) for f, d, s, dur in demos if s in wanted]

    # 过滤需要素材的 demo
    skip = [(f, d, s, dur) for f, d, s, dur in demos if s in MATERIAL_REQUIRED]
    run = [(f, d, s, dur) for f, d, s, dur in demos if s not in MATERIAL_REQUIRED]

    print(f'扫描到 {len(demos)} 个带时长导出的 demo; '
          f'跳过(需素材) {len(skip)}; 将以单浏览器 {args.concurrency} 并发渲染 {len(run)} 个')
    if skip:
        print(f'  跳过: {", ".join(s for _, _, s, _ in skip)}')

    write_smoke_root(run)
    ensure_textures()
    created_clip = ensure_sample_clip()

    try:
        with tempfile.TemporaryDirectory() as tmp:
            out_dir = Path(tmp)
            bundle_dir = out_dir / 'bundle'
            ok, err = bundle_smoke_root(bundle_dir)
            if not ok:
                print(f'打包 smoke-root.tsx 失败:\n{err}')
                return 1
            failed = render_batch_single_browser(bundle_dir, run, out_dir, frames_spec=args.frames, concurrency=args.concurrency)
    finally:
        smoke_root = TEMPLATE_SRC / 'smoke-root.tsx'
        if smoke_root.exists():
            smoke_root.unlink()
        if created_clip:
            clip_path = TEMPLATE / 'public' / 'clips' / 'clipcard-demo.mp4'
            if clip_path.exists():
                clip_path.unlink()
            clips_dir = TEMPLATE / 'public' / 'clips'
            if clips_dir.exists() and not any(p for p in clips_dir.iterdir() if not p.name.startswith('._')):
                shutil.rmtree(clips_dir, ignore_errors=True)

    # 清理生成的 smoke-root
    (TEMPLATE_SRC / 'smoke-root.tsx').unlink(missing_ok=True)

    if failed:
        print(f'\n失败 {len(failed)} 个: {failed}')
        return 1
    print(f'\n全部 {len(run)} 个 demo 首帧渲染通过 ✓')
    return 0


if __name__ == '__main__':
    sys.exit(main())
