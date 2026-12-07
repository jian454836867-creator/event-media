#!/usr/bin/env bash
# Download the motion-preview MP4s from the gallery-media release into
# gallery/media/ for local preview. Uses SHOTCRAFT_MEDIA_REPO when set,
# otherwise falls back to upstream Vincentwei1021/video-shotcraft.
set -euo pipefail
cd "$(dirname "$0")"
MEDIA_REPO="${SHOTCRAFT_MEDIA_REPO:-Vincentwei1021/video-shotcraft}"
python3 assemble-media.py media --repo "$MEDIA_REPO"
echo "done: $(ls media/*.mp4 | wc -l | tr -d ' ') clips in gallery/media/"

# Showcase 用户投稿（存 showcase-media release，同样不进 git）。
if gh release view showcase-media --repo "$MEDIA_REPO" >/dev/null 2>&1; then
  mkdir -p showcase-media
  gh release download showcase-media \
    --repo "$MEDIA_REPO" \
    --dir showcase-media \
    --clobber
  if [ -f showcase-media/showcase.json ]; then
    mv showcase-media/showcase.json api/showcase.json
  fi
  echo "done: $(ls showcase-media/*.mp4 2>/dev/null | wc -l | tr -d ' ') showcase clips"
else
  printf '{"items": []}\n' > api/showcase.json
  echo "no showcase-media release yet: wrote empty api/showcase.json"
fi
