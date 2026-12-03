"""The image builder set's own build steps, run by build.py: prepare(here, out).

Its scenes run the image builder's own page (vendor/image-builder-ui, see
sync-image-builder.sh) with a stand-in for the API behind it (sim/builder-shim.js), which
offers the live service's camera lists (sim/defconfigs.json)."""
import os, shutil


def prepare(here, out):
    src, dst = os.path.join(here, "vendor/image-builder-ui"), os.path.join(out, "sim/builder")
    shutil.copytree(src, dst)
    page = open(os.path.join(dst, "index.html"), encoding="utf-8").read()
    # No service worker: it would cache the tutorial's pages under the builder's rules.
    page = page.replace('  <script src="sw-register.js"></script>\n', "", 1)
    assert "sw-register" not in page and "<head>" in page
    page = page.replace("<head>", '<head>\n  <script src="../builder-data.js"></script>\n  <script src="../builder-shim.js"></script>', 1)
    open(os.path.join(dst, "index.html"), "w", encoding="utf-8").write(page)
    data = open(os.path.join(here, "sim/defconfigs.json"), encoding="utf-8").read().strip()
    open(os.path.join(out, "sim/builder-data.js"), "w", encoding="utf-8").write("window.BUILDER_DATA = " + data + ";\n")
