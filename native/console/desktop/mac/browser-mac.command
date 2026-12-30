#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.cargo/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
unset NODE_OPTIONS NODE_PATH NODE_DEBUG CARGO_BUILD_TARGET || true
export CARGO_TARGET_DIR="$PWD/.mac-build"
export CARGO_NET_OFFLINE=true
cargo build --manifest-path crates/sim/Cargo.toml --locked --offline --release --bin gardenctl
exec node browser-mac.mjs
