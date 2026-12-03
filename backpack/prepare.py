"""The backpack set's own build steps, run by build.py: prepare(here, out).

Its scenes run the firmware's own status and portal pages (vendor/backpack-ui, see
sync-backpack.sh) with stand-ins for the device behind them (sim/*-shim.js), and Adafruit's
WebSerial ESPTool (vendor/espflash) with its header and footer cropped and a flasher that
only prints."""
import os, re, shutil


def prepare(here, out):
    read = lambda *p: open(os.path.join(here, *p), encoding="utf-8").read()
    def write(rel, text):
        os.makedirs(os.path.dirname(os.path.join(out, rel)), exist_ok=True)
        open(os.path.join(out, rel), "w", encoding="utf-8").write(text)
    def copy(frm, rel):
        os.makedirs(os.path.dirname(os.path.join(out, rel)), exist_ok=True)
        shutil.copy(os.path.join(here, frm), os.path.join(out, rel))

    # The firmware's pages, each with its stand-in loaded first. The firmware serves the
    # fonts from its root; here they sit beside the page.
    def with_shim(page, tags):
        assert "<head>" in page
        return page.replace("<head>", "<head>\n" + tags, 1)
    status = read("vendor/backpack-ui/status.html").replace("url(/montserrat-", "url(montserrat-")
    write("sim/backpack.html", with_shim(status, '<script src="boot.js"></script>\n<script src="backpack-shim.js"></script>'))
    write("sim/portal.html", with_shim(read("vendor/backpack-ui/portal.html"), '<script src="portal-shim.js"></script>'))
    write("sim/boot.js", "window.SIM_BOOT = " + read("sim/boot.json").strip() + ";\n")
    for f in ("montserrat-400.woff2", "montserrat-600.woff2"):
        copy("vendor/backpack-ui/fonts/" + f, "sim/" + f)

    # Adafruit's flasher: only the tool shows, and nothing is fetched from elsewhere.
    page = read("vendor/espflash/index.html")
    page = re.sub(r"<script>\s*// Redirect to HTTPS.*?</script>", "", page, flags=re.S)
    page = re.sub(r'<script src="https://cdn\.jsdelivr\.net[^"]*"></script>', "", page)
    page = re.sub(r'<link rel="stylesheet" href="https://use\.typekit\.net[^"]*" />', "", page)
    page = re.sub(r'<img src="assets/adafruit-logo\.svg"[^>]*>', "", page)
    page = page.replace('<script type="module"', '<link rel="stylesheet" href="narrow.css" />\n    <script src="serial-fake.js"></script>\n    <script type="module"', 1)
    assert "typekit" not in page and "jsdelivr" not in page and "serial-fake" in page
    write("sim/espflash/index.html", page)
    js, n = re.subn(r'from "https://unpkg\.com/esptool-js@[^"]+"', 'from "../esptool-fake.js"', read("vendor/espflash/js/script.js"))
    assert n == 1
    write("sim/espflash/js/script.js", js)
    for f in os.listdir(os.path.join(here, "vendor/espflash/css")):
        copy("vendor/espflash/css/" + f, "sim/espflash/css/" + f)
    copy("sim/esptool-fake.js", "sim/espflash/esptool-fake.js")
    copy("sim/espflash-narrow.css", "sim/espflash/narrow.css")
    copy("sim/serial-fake.js", "sim/espflash/serial-fake.js")
