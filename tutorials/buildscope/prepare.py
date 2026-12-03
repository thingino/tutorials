"""The buildscope set's own build steps, run by build.py: prepare(here, out).

Its scenes run buildscope's own viewer (vendor/buildscope-ui, built by sync-buildscope.sh)
with sim/buildscope-shim.js in place of its release proxy, answering from the snapshot in
sim/fleet/ (sim/make-snapshot.py)."""
import json, os, shutil


def prepare(here, out):
    dst = os.path.join(out, "sim/buildscope")
    shutil.copytree(os.path.join(here, "vendor/buildscope-ui"), dst)
    shutil.copytree(os.path.join(here, "sim/fleet"), os.path.join(out, "sim/fleet"))
    tags = sorted(os.listdir(os.path.join(here, "sim/fleet")), reverse=True)
    open(os.path.join(out, "sim/buildscope-tags.js"), "w").write("window.BUILDSCOPE_TAGS = " + json.dumps(tags) + ";\n")
    p = os.path.join(dst, "index.html")
    page = open(p, encoding="utf-8").read()
    assert "<head>" in page
    page = page.replace("<head>", '<head>\n    <script src="../buildscope-tags.js"></script>\n    <script src="../buildscope-shim.js"></script>', 1)
    open(p, "w", encoding="utf-8").write(page)
