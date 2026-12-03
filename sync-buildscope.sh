#!/bin/sh
# Builds buildscope's viewer into buildscope/vendor/buildscope-ui from a buildscope checkout,
# at whatever it has checked out (match what buildscope.thingino.com runs):
#   ./sync-buildscope.sh ../buildscope
# Needs cargo with the wasm32-unknown-unknown target, and node (npm ci runs in its viewer/
# when node_modules is missing). The viewer analyses everything in the browser itself;
# in the tutorials only its release snapshots come from sim/ instead of the proxy.
set -e
src=$(cd "${1:?path to a buildscope checkout}" && pwd)
dst=$(cd "$(dirname "$0")" && pwd)/buildscope/vendor/buildscope-ui
(cd "$src" && cargo build -q --release --locked --target wasm32-unknown-unknown -p buildscope-wasm)
(cd "$src/viewer" && { [ -d node_modules ] || npm ci; } && npm run -s build >/dev/null)
rm -rf "$dst"
mkdir -p "$(dirname "$dst")"
cp -r "$src/viewer/dist" "$dst"
chmod -R u+rwX,go+rX "$dst"
git -C "$src" log -1 --format='synced from %h %s'
