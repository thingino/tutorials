#!/bin/sh
# Builds webflash's page into vendor/webflash-ui (beside this script) from a thingino-dfu
# checkout, at whatever it has checked out (match what webflash.thingino.com runs):
#   tutorials/webflash/sync.sh ../thingino-dfu
# Needs node (it runs npm ci in the checkout's web/ when node_modules is missing). The
# WebAssembly flashing library, its loaders and the service worker are left out: in the
# tutorials, sim/flasher-shim.js stands in for the library and the camera behind it.
# The JFFS2 tool that Pre-configure uses is kept, and runs for real.
set -e
src=$(cd "${1:?path to a thingino-dfu checkout}/web" && pwd)
dst=$(cd "$(dirname "$0")" && pwd)/vendor/webflash-ui
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
(cd "$src" && { [ -d node_modules ] || npm ci; } && PAGES_BASE=./ npx vite build --outDir "$out" --emptyOutDir >/dev/null)
rm -rf "$out/firmware" "$out/sw.js" "$dst"
# Pre-configure runs for real: it needs the JFFS2 tool (built into the checkout's
# public/wasm by build.sh, or else the live site's copy of the same build).
mkdir -p "$out/wasm"
for f in mkfs_jffs2_memfs.mjs mkfs_jffs2_memfs.wasm; do
  if [ -f "$src/public/wasm/$f" ]; then cp "$src/public/wasm/$f" "$out/wasm/"
  else curl -fsSL -A mozilla1.1 -o "$out/wasm/$f" "https://webflash.thingino.com/wasm/$f"; fi
done
mkdir -p "$(dirname "$dst")"
cp -r "$out" "$dst"
chmod -R u+rwX,go+rX "$dst"   # mktemp makes its directory private
git -C "$src" log -1 --format='synced from %h %s'
