#!/bin/sh
# Refreshes the backpack's pages in vendor/backpack-ui (beside this script) from a
# checkout of thingino-backpack: tutorials/backpack/sync.sh ../thingino-backpack
set -e
src=${1:?path to a thingino-backpack checkout}/src
dst=$(dirname "$0")/vendor/backpack-ui
cp "$src/status.html" "$src/portal.html" "$dst/"
cp "$src/fonts/montserrat-400.woff2" "$src/fonts/montserrat-600.woff2" "$src/fonts/OFL.txt" "$dst/fonts/"
echo "synced from $src"
