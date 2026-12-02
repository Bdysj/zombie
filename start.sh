#!/usr/bin/env bash
set -e

CDPATH= cd -- "$(dirname "${BASH_SOURCE[0]}")"

if ! command -v node >/dev/null 2>&1; then
  printf '%s\n' '未找到 Node.js。请安装 Node.js 后重新打开终端。' >&2
  exit 1
fi

exec node "$PWD/tools/game_service.mjs" start "$@"
