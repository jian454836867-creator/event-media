#!/usr/bin/env bash
set -euo pipefail

export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
WORKDIR="$(cd "$SCRIPT_DIR/.." && pwd)"

if [[ ! -d "$WORKDIR/src" ]]; then
  echo "[ConflictLens ERROR] 项目目录未挂载或不可访问: $WORKDIR" >&2
  exit 1
fi

LOG_DIR="$WORKDIR/output/logs"
mkdir -p "$LOG_DIR"

STAMP="$(date +%Y-%m-%d)"
NOW_TS="$(date +"%Y-%m-%dT%H:%M:%S%z")"
cd "$WORKDIR"

echo "=== [$NOW_TS] Starting ConflictLens Daily Pipeline ===" >> "$LOG_DIR/daily-$STAMP.log"
node src/cli.ts daily >> "$LOG_DIR/daily-$STAMP.log" 2>&1
echo "=== [$(date +"%Y-%m-%dT%H:%M:%S%z")] Completed ConflictLens Daily Pipeline ===" >> "$LOG_DIR/daily-$STAMP.log"
