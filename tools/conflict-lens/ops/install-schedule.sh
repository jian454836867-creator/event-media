#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
WORKDIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PLIST_SRC="$WORKDIR/ops/com.conflictlens.daily.plist"
PLIST_DST="$HOME/Library/LaunchAgents/com.conflictlens.daily.plist"

chmod +x "$WORKDIR/ops/run-daily.sh"
mkdir -p "$HOME/Library/LaunchAgents" "$WORKDIR/output/logs"

if [[ "${1:-install}" == "uninstall" ]]; then
  launchctl unload "$PLIST_DST" 2>/dev/null || true
  rm -f "$PLIST_DST"
  echo "已卸载 ConflictLens 每日定时任务。"
  exit 0
fi

sed "s|/Users/mr-jian/event-media-v3/tools/conflict-lens|$WORKDIR|g" "$PLIST_SRC" > "$PLIST_DST"
launchctl unload "$PLIST_DST" 2>/dev/null || true
launchctl load "$PLIST_DST"
echo "已按当前实际路径 ($WORKDIR) 安装并激活 ConflictLens 每日 07:30 定时流水线 -> $PLIST_DST"
