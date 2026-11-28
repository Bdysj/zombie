#!/bin/zsh
set -e
GAME_PROJECT_ROOT="${0:A:h}"
cd "$GAME_PROJECT_ROOT"
exec node "$GAME_PROJECT_ROOT/tools/serve_game.mjs" --open
