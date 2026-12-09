#!/usr/bin/env bash
# tsc-demos.sh [demos 下相对路径或目录…] — 用工作台 node_modules 按 CI 同口径（strict）增量类型检查 demo。
# 不给参数 = 全部 demos（自动复用内置 APFS 持久化 .tsbuildinfo 增量缓存）。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WB="$ROOT/workbench"
CACHE_BASE="${EVENT_MEDIA_CACHE_DIR:-$HOME/.cache/event-media-v3}"
if ! mkdir -p "$CACHE_BASE/tsc-demos" 2>/dev/null; then
  CACHE_BASE="/tmp/event-media-v3-cache"
  mkdir -p "$CACHE_BASE/tsc-demos"
fi
targets=("$@"); [ ${#targets[@]} -eq 0 ] && targets=(.)
IS_FULL=0
if [ $# -eq 0 ]; then
  IS_FULL=1
  DIR="$CACHE_BASE/tsc-demos"
else
  DIR="$CACHE_BASE/tsc-demos-sub-$$"
  mkdir -p "$DIR"
  trap 'rm -rf "$DIR"' EXIT
fi
files=()
for t in "${targets[@]}"; do
  t="${t#demos/}"
  while IFS= read -r f; do files+=("\"$f\""); done < <(find "$ROOT/demos/$t" -name '*.tsx' ! -name '._*' | sort)
done
list=$(IFS=,; echo "${files[*]}")
INC_LINE=""
if [ "$IS_FULL" -eq 1 ]; then
  INC_LINE="\"incremental\": true, \"tsBuildInfoFile\": \"$DIR/demos.tsbuildinfo\","
fi
cat > "$DIR/tsconfig.json" <<JSON
{
  "compilerOptions": {
    "noEmit": true,
    "strict": true,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "jsx": "react-jsx",
    "target": "es2022",
    "module": "esnext",
    "moduleResolution": "bundler",
    "lib": ["dom", "es2022"],
    "resolveJsonModule": true,
    "types": [],
    $INC_LINE
    "baseUrl": "$WB",
    "typeRoots": ["$WB/node_modules/@types"],
    "paths": {
      "react": ["$WB/node_modules/@types/react"],
      "react/*": ["$WB/node_modules/@types/react/*"],
      "react-dom": ["$WB/node_modules/@types/react-dom"],
      "react-dom/*": ["$WB/node_modules/@types/react-dom/*"],
      "three": ["$WB/node_modules/@types/three"],
      "*": ["$WB/node_modules/@types/*", "$WB/node_modules/*"]
    }
  },
  "files": [$list]
}
JSON
"$WB/node_modules/.bin/tsc" -p "$DIR/tsconfig.json" && echo "tsc OK (${#files[@]} files)"
