#!/bin/sh
# Builds webflash's page into webflash/vendor/webflash-ui from a thingino-dfu checkout, at
# whatever it has checked out (match what webflash.thingino.com runs):
#   ./sync-webflash.sh ../thingino-dfu
# Needs node (it runs npm ci in the checkout's web/ when node_modules is missing). The
# WebAssembly flashing library, its loaders and the service worker are left out: in the
# tutorials, sim/flasher-shim.js stands in for the library and the camera behind it.
set -e
src=$(cd "${1:?path to a thingino-dfu checkout}/web" && pwd)
dst=$(cd "$(dirname "$0")" && pwd)/webflash/vendor/webflash-ui
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
(cd "$src" && { [ -d node_modules ] || npm ci; } && PAGES_BASE=./ npx vite build --outDir "$out" --emptyOutDir >/dev/null)
rm -rf "$out/firmware" "$out/sw.js" "$dst"
mkdir -p "$(dirname "$dst")"
cp -r "$out" "$dst"
git -C "$src" log -1 --format='synced from %h %s'
