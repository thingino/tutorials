"""The webflash set's own build steps, run by build.py: prepare(here, out).

Its scenes run webflash's own page (vendor/webflash-ui, built by sync-webflash.sh) with
sim/flasher-shim.js in place of the WebAssembly flashing library and the camera behind it,
and a snapshot of thingino's releases (sim/releases.json) for the release picker."""
import os, re, shutil


def prepare(here, out):
    dst = os.path.join(out, "sim/flasher")
    shutil.copytree(os.path.join(here, "vendor/webflash-ui"), dst)
    p = os.path.join(dst, "index.html")
    page = open(p, encoding="utf-8").read()
    # No service worker (it would cache the tutorial's pages under webflash's rules), and
    # the stand-in ahead of everything, in place of the library's script.
    page, n = re.subn(r"\s*<script>\s*// Network-first page shell.*?</script>", "", page, count=1, flags=re.S)
    assert n == 1, "webflash's service worker script moved"
    page, n = re.subn(r'\s*<script src="/wasm/tdfu\.js[^"]*"></script>', "", page, count=1)
    assert n == 1, "webflash's library script moved"
    page = page.replace("<head>", '<head>\n    <script src="../releases.js"></script>\n    <script src="../flasher-shim.js"></script>', 1)
    open(p, "w", encoding="utf-8").write(page)
    data = open(os.path.join(here, "sim/releases.json"), encoding="utf-8").read().strip()
    open(os.path.join(out, "sim/releases.js"), "w", encoding="utf-8").write("window.WEBFLASH_RELEASES = " + data + ";\n")
