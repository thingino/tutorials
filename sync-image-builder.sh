#!/bin/sh
# Refreshes the image builder's page in image-builder/vendor/image-builder-ui from a
# checkout of thingino-image-builder: ./sync-image-builder.sh ../thingino-image-builder
set -e
src=${1:?path to a thingino-image-builder checkout}/web
dst=$(dirname "$0")/image-builder/vendor/image-builder-ui
rm -rf "$dst"
mkdir -p "$dst/vendor/fonts"
cp "$src"/index.html "$src"/app.js "$src"/config.js "$src"/i18n.js "$src"/i18n-idx-*.js "$src"/privacy-modal.js "$src"/rtl.css "$src"/favicon.svg "$dst/"
cp "$src"/vendor/bootstrap.min.css "$src"/vendor/bootstrap-icons.min.css "$src"/vendor/bootstrap.bundle.min.js "$src"/vendor/montserrat.css "$dst/vendor/"
cp "$src"/vendor/fonts/* "$dst/vendor/fonts/"
echo "synced from $src"
