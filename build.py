#!/usr/bin/env python3
"""Builds the tutorial site into _site: python3 build.py

The tutorials are not videos. A scene plays on live pages, worked by lib/live.js with a
drawn pointer and captions, or is a drawn animation played by lib/player.js. Each set of
tutorials is a folder; the site's front page (index.html) lists the sets.

backpack/: the thingino backpack. Its scenes run the firmware's own status and portal pages
(vendor/backpack-ui, see sync-backpack.sh) with stand-ins for the device behind them
(sim/*-shim.js), and Adafruit's WebSerial ESPTool (vendor/espflash) with its header and
footer cropped and a flasher that only prints."""
import json, os, re, shutil

root = os.path.dirname(os.path.abspath(__file__))
site = os.path.join(root, "_site")
shutil.rmtree(site, ignore_errors=True)
os.makedirs(site)
shutil.copy(os.path.join(root, "index.html"), os.path.join(site, "index.html"))
open(os.path.join(site, ".nojekyll"), "w").close()

# ---------- backpack ----------
here = os.path.join(root, "backpack")
src = os.path.join(here, "vendor/backpack-ui")
out = os.path.join(site, "backpack")
for d in ("lib", "sim/espflash/css", "sim/espflash/js"):
    os.makedirs(os.path.join(out, d))
read = lambda *p: open(os.path.join(*p), encoding="utf-8").read()
def write(rel, text):
    open(os.path.join(out, rel), "w", encoding="utf-8").write(text)
def copy(frm, rel):
    shutil.copy(os.path.join(here, frm), os.path.join(out, rel))

FONT_FACES = """  @font-face { font-family: Montserrat; font-weight: 400; src: url(sim/montserrat-400.woff2) format("woff2"); }
  @font-face { font-family: Montserrat; font-weight: 600; src: url(sim/montserrat-600.woff2) format("woff2"); }"""

# The firmware's pages, each with its stand-in loaded first. The firmware serves the
# fonts from its root; here they sit beside the page.
def with_shim(page, tags):
    assert "<head>" in page
    return page.replace("<head>", "<head>\n" + tags, 1)
status = read(src, "status.html").replace("url(/montserrat-", "url(montserrat-")
write("sim/backpack.html", with_shim(status, '<script src="boot.js"></script>\n<script src="backpack-shim.js"></script>'))
write("sim/portal.html", with_shim(read(src, "portal.html"), '<script src="portal-shim.js"></script>'))
write("sim/boot.js", "window.SIM_BOOT = " + read(here, "sim/boot.json").strip() + ";\n")
for f in ("montserrat-400.woff2", "montserrat-600.woff2"):
    shutil.copy(os.path.join(src, "fonts", f), os.path.join(out, "sim", f))
for f in ("backpack-shim.js", "portal-shim.js", "wifi.html", "terminal.html", "clip-anim.html"):
    copy("sim/" + f, "sim/" + f)

# Adafruit's flasher: only the tool shows, and nothing is fetched from elsewhere.
page = read(here, "vendor/espflash/index.html")
page = re.sub(r"<script>\s*// Redirect to HTTPS.*?</script>", "", page, flags=re.S)
page = re.sub(r'<script src="https://cdn\.jsdelivr\.net[^"]*"></script>', "", page)
page = re.sub(r'<link rel="stylesheet" href="https://use\.typekit\.net[^"]*" />', "", page)
page = re.sub(r'<img src="assets/adafruit-logo\.svg"[^>]*>', "", page)
page = page.replace('<script type="module"', '<link rel="stylesheet" href="narrow.css" />\n    <script src="serial-fake.js"></script>\n    <script type="module"', 1)
assert "typekit" not in page and "jsdelivr" not in page and "serial-fake" in page
write("sim/espflash/index.html", page)
js, n = re.subn(r'from "https://unpkg\.com/esptool-js@[^"]+"', 'from "../esptool-fake.js"', read(here, "vendor/espflash/js/script.js"))
assert n == 1
write("sim/espflash/js/script.js", js)
for f in os.listdir(os.path.join(here, "vendor/espflash/css")):
    copy("vendor/espflash/css/" + f, "sim/espflash/css/" + f)
copy("sim/esptool-fake.js", "sim/espflash/esptool-fake.js")
copy("sim/espflash-narrow.css", "sim/espflash/narrow.css")
copy("sim/serial-fake.js", "sim/espflash/serial-fake.js")
copy("vendor/motion/motion.js", "sim/motion.js")

for f in ("live.js", "anim.js", "player.js"):
    shutil.copy(os.path.join(root, "lib", f), os.path.join(out, "lib", f))

HEAD = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="data:,">
<title>TITLE · thingino backpack</title>
<style>
""" + FONT_FACES + """
  :root { color-scheme: dark; }
  html, body { margin: 0; background: #0d1210; color: #f3f5f1; }
  .back { position: fixed; left: 16px; top: 10px; font: 600 14px Montserrat, sans-serif; color: #8f9a92; text-decoration: none; z-index: 5; }
  .back:hover { color: #f3f5f1; }
</style>
"""
# Captions and subtitles in other languages: narration/i18n/<code>.json, each the shape of
# en.json (the English subtitles), and ui.json for the player's own words. The same
# languages as webflash.thingino.com, named as there.
NAMES = {"en": "English", "es": "Español", "fr": "Français", "de": "Deutsch", "it": "Italiano",
         "nl": "Nederlands", "pl": "Polski", "pt": "Português", "tr": "Türkçe", "uk": "Українська",
         "ru": "Русский", "ar": "العربية", "zh-CN": "中文", "ja": "日本語", "ko": "한국어"}
i18n_dir = os.path.join(here, "narration", "i18n")
UI = json.loads(read(i18n_dir, "ui.json"))
TEXT = {}
en = json.loads(read(i18n_dir, "en.json"))
for code in NAMES:
    path = os.path.join(i18n_dir, code + ".json")
    if not os.path.exists(path):
        continue
    t = json.loads(read(path))
    for sc, e in en.items():
        for k in ("captions", "lines"):
            assert len(t[sc][k]) == len(e[k]), f"i18n/{code}.json: {sc} {k}: {len(t[sc][k])}, English has {len(e[k])}"
    TEXT[code] = t

# The scenes on live pages.
for name in sorted(os.listdir(os.path.join(here, "scenes"))):
    scene = json.loads(read(here, "scenes", name))
    scene["id"] = name[:-5]
    # Its narration, once voiced (tools/voice.py): one line a caption.
    base = os.path.join(here, "narration", name[:-5])
    if os.path.exists(base + ".audio.json") and not json.loads(read(base + ".json")).get("draft"):
        clips = json.loads(read(base + ".audio.json"))
        captions = sum(1 for st in scene["steps"] for a in st["actions"] if "caption" in a)
        assert len(clips) == captions, f"{name}: {len(clips)} narration lines for {captions} captions"
        os.makedirs(os.path.join(out, "narration", "audio"), exist_ok=True)
        for c in clips:
            copy("narration/" + c["file"], "narration/" + c["file"])
        scene["narration"] = [{"file": "narration/" + c["file"], "seconds": c["seconds"]} for c in clips]
        sc = scene["id"]
        if sc in en:
            caps = [a["caption"] for st in scene["steps"] for a in st["actions"] if "caption" in a]
            assert en[sc]["captions"] == caps, f"i18n/en.json: {sc}'s captions differ from scenes/{name}: rebuild en.json"
            scene["i18n"] = {"names": {c: NAMES[c] for c in TEXT},
                             "text": {c: TEXT[c][sc] for c in TEXT},
                             "ui": {c: UI[c] for c in UI if c in TEXT}}
    write(name.replace(".json", ".html"), HEAD.replace("TITLE", scene["page"]) + f"""</head>
<body>
<a class="back" href="./">&larr; backpack tutorials</a>
<div id="stage"></div>
<script src="lib/live.js"></script>
<script>LIVE.scene({json.dumps(scene, ensure_ascii=False)});</script>
</body>
</html>
""")

# The hookup: a drawn animation with its narration, which player.js looks for in out/.
os.makedirs(os.path.join(out, "out"))
for f in ("hookup.mp3", "hookup.timing.json"):
    copy("hookup/" + f, "out/" + f)
s = read(here, "hookup/hookup.html")
style = s[s.index("<style>") + len("<style>"):s.index("</style>")]
style = re.sub(r"@font-face \{[^}]*\}", "", style)
body = s[s.index("<body>") + len("<body>"):s.index("</body>")]
body = body.replace('src="../lib/anim.js"', 'src="lib/anim.js"')
body, n = re.subn(r'<script src="\.\./lib/player\.js"[^>]*></script>', '<script src="lib/player.js" data-scene="hookup" data-play></script>', body)
assert n == 1 and "../" not in body
write("hookup.html", HEAD.replace("TITLE", "The hookup").replace("</style>\n", style + "</style>\n", 1) + "</head>\n<body>\n"
      '<a class="back" href="./">&larr; backpack tutorials</a>\n' + body + "</body>\n</html>\n")

write("index.html", read(here, "index.html"))

size = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(site) for f in fs)
print(f"_site: {size // 1024} KB")
