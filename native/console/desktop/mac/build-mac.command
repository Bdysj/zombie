#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.cargo/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
unset NODE_OPTIONS NODE_PATH NODE_DEBUG CARGO_BUILD_TARGET || true
if [[ "$(uname -s)" != Darwin ]]; then echo "请在安装了命令行开发工具的 Mac 上运行。"; exit 1; fi
for tool in cargo rustc node clang codesign; do
  command -v "$tool" >/dev/null || { echo "缺少 $tool。需要 Node.js 22+、Rust 和 Xcode Command Line Tools。"; exit 1; }
done
NODE="$(node -p 'process.execPath')"
"$NODE" -e 'if(Number(process.versions.node.split(".")[0]) < 22) process.exit(1)' || { echo "需要 Node.js 22 或更新版本。"; exit 1; }
APP="$PWD/夜光花园管理中心.app"
[[ ! -e "$APP" && ! -L "$APP" ]] || { echo "同名应用已存在，请移走后重新构建，不会覆盖用户数据。"; exit 1; }
export CARGO_TARGET_DIR="$PWD/.mac-build"
export CARGO_NET_OFFLINE=true
export MACOSX_DEPLOYMENT_TARGET=13.0
cargo build --manifest-path crates/sim/Cargo.toml --release --locked --offline --bin gardenctl
STAGE="$(mktemp -d "$PWD/.garden-build.XXXXXXXX")/夜光花园管理中心.app"
RES="$STAGE/Contents/Resources"
BIN="$STAGE/Contents/MacOS"
mkdir -p "$BIN" "$RES"
clang -O2 -fobjc-arc -fblocks -mmacosx-version-min=13.0 -framework Cocoa -framework WebKit -framework UniformTypeIdentifiers main.m -o "$BIN/Garden"
cp Info.plist "$STAGE/Contents/Info.plist"
cp -R console/. "$RES/"
cp NightGarden.icns "$RES/"
cp -R data "$RES/data"
cp "$CARGO_TARGET_DIR/release/gardenctl" "$RES/gardenctl"
"$RES/gardenctl" factory > "$RES/garden.json"
"$RES/gardenctl" validate < "$RES/garden.json"
printf "%s\n" "$NODE" > "$RES/node-path.txt"
codesign --force --sign - "$RES/gardenctl"
codesign --force --sign - "$STAGE"
codesign --verify --strict "$STAGE"
mv -n "$STAGE" "$APP"
[[ ! -e "$STAGE" ]] || { echo "目标目录已被占用，成品仍在 $STAGE"; exit 1; }
echo "构建完成：$APP。请在 Finder 中打开。"
