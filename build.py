#!/usr/bin/env python3
"""Builds the tutorial site into _site: python3 build.py

The tutorials are not videos. A scene plays on live pages, worked by lib/live.js with a
drawn pointer and captions, with drawn animations among them. docs/authoring.md says how
to make one.

A set of tutorials is a folder in tutorials/ with a set.json: its title, its scenes in order, the files
its pages need, and optionally a prepare.py for anything more (the backpack patches the
firmware's own pages). Every set is built the same way, and the front page lists them all.
The build refuses what would show up broken: a scene not in set.json or not linked from
the set's page, narration or a translation that does not line up with the captions."""
import html, importlib.util, json, os, shutil

ROOT = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.join(ROOT, "_site")

# Captions and subtitles come in the languages of webflash.thingino.com, named as there.
LANGUAGES = {"en": "English", "es": "Español", "fr": "Français", "de": "Deutsch", "it": "Italiano",
             "nl": "Nederlands", "pl": "Polski", "pt": "Português", "tr": "Türkçe", "uk": "Українська",
             "ru": "Русский", "ar": "العربية", "zh-CN": "中文", "ja": "日本語", "ko": "한국어"}
# What every set gets in its lib/: the player, the animation helpers and the font.
LIB = {"live.js": "live.js", "anim.js": "anim.js", "motion.js": "vendor/motion/motion.js",
       "fonts/montserrat-400.woff2": "fonts/montserrat-400.woff2",
       "fonts/montserrat-600.woff2": "fonts/montserrat-600.woff2"}

PAGE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="data:,">
<title>{title}</title>
<style>
  @font-face {{ font-family: Montserrat; font-weight: 400; src: url(lib/fonts/montserrat-400.woff2) format("woff2"); }}
  @font-face {{ font-family: Montserrat; font-weight: 600; src: url(lib/fonts/montserrat-600.woff2) format("woff2"); }}
  :root {{ color-scheme: dark; }}
  html, body {{ margin: 0; background: #0d1210; color: #f3f5f1; }}
  .back {{ position: fixed; left: 16px; top: 10px; font: 600 14px Montserrat, sans-serif; color: #8f9a92; text-decoration: none; z-index: 5; }}
  .back:hover {{ color: #f3f5f1; }}
</style>
</head>
<body>
<a class="back" href="./">&larr; {back}</a>
<div id="stage"></div>
<script src="lib/live.js"></script>
<script>LIVE.scene({scene});</script>
</body>
</html>
"""


def read(*p):
    return open(os.path.join(*p), encoding="utf-8").read()


def load(*p):
    return json.loads(read(*p))


def build_set(name):
    here, out = os.path.join(ROOT, "tutorials", name), os.path.join(SITE, name)
    cfg = load(here, "set.json")
    def put(src, rel):
        os.makedirs(os.path.dirname(os.path.join(out, rel)), exist_ok=True)
        shutil.copy(src, os.path.join(out, rel))
    for rel, src in LIB.items():
        put(os.path.join(ROOT, "lib", src), "lib/" + rel)
    for rel in cfg.get("files", []):
        put(os.path.join(here, rel), rel)
    if cfg.get("prepare"):
        spec = importlib.util.spec_from_file_location(name + "_prepare", os.path.join(here, cfg["prepare"]))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        mod.prepare(here, out)

    # Translations: narration/i18n/<code>.json in the shape of en.json (the English
    # subtitles), and ui.json for the player's own words. A scene a language does not cover
    # yet goes without it.
    i18n = os.path.join(here, "narration", "i18n")
    en = load(i18n, "en.json") if os.path.exists(os.path.join(i18n, "en.json")) else {}
    ui = load(i18n, "ui.json") if os.path.exists(os.path.join(i18n, "ui.json")) else {}
    text = {}
    for code in LANGUAGES:
        if not os.path.exists(os.path.join(i18n, code + ".json")):
            continue
        t = load(i18n, code + ".json")
        for sc in t:
            assert sc in en, f"{name}/narration/i18n/{code}.json: {sc} is not in en.json"
            for k in ("captions", "lines"):          # a silent set has captions alone
                if k in en[sc] or k in t[sc]:
                    assert len(t[sc].get(k, [])) == len(en[sc].get(k, [])), f"{name}/narration/i18n/{code}.json: {sc} {k}: {len(t[sc].get(k, []))}, English has {len(en[sc].get(k, []))}"
        text[code] = t

    on_disk = sorted(f[:-5] for f in os.listdir(os.path.join(here, "scenes")) if f.endswith(".json"))
    assert sorted(cfg["scenes"]) == on_disk, f"{name}/set.json lists {cfg['scenes']}, scenes/ has {on_disk}"
    # Each scene's neighbours in the set, for the player's previous and next buttons.
    order = cfg["scenes"]
    titles = {sc: load(here, "scenes", sc + ".json")["title"] for sc in order}
    for sc in cfg["scenes"]:
        scene = load(here, "scenes", sc + ".json")
        scene["id"] = sc
        at = order.index(sc)
        for key, other in (("prev", order[at - 1] if at > 0 else None), ("next", order[at + 1] if at + 1 < len(order) else None)):
            if other:
                scene[key] = {"id": other, "href": other + ".html", "title": titles[other]}
        if cfg.get("subtitles"):                 # "on": the set's scenes start with subtitles on
            scene["subtitles"] = cfg["subtitles"]
        captions = [a["caption"] for st in scene["steps"] for a in st["actions"] if "caption" in a]
        # Its narration, once voiced (tools/voice.py): one line a caption.
        base = os.path.join(here, "narration", sc)
        if os.path.exists(base + ".audio.json") and not load(base + ".json").get("draft"):
            clips = load(base + ".audio.json")
            assert len(clips) == len(captions), f"{name}/{sc}: {len(clips)} narration lines for {len(captions)} captions"
            for c in clips:
                put(os.path.join(here, "narration", c["file"]), "narration/" + c["file"])
            scene["narration"] = [{"file": "narration/" + c["file"], "seconds": c["seconds"]} for c in clips]
        # Its captions in other languages, voiced or not (a silent set has captions alone).
        if sc in en and (scene.get("narration") or not os.path.exists(base + ".json")):
            assert en[sc]["captions"] == captions, f"{name}/narration/i18n/en.json: {sc}'s captions differ from scenes/{sc}.json"
            have = [c for c in text if sc in text[c]]
            scene["i18n"] = {"names": {c: LANGUAGES[c] for c in have},
                             "text": {c: text[c][sc] for c in have},
                             "ui": {c: ui[c] for c in ui if c in have}}
        with open(os.path.join(out, sc + ".html"), "w", encoding="utf-8") as f:
            f.write(PAGE.format(title=html.escape(f"{scene['page']} · {cfg['short']}"), back=html.escape(cfg["back"]),
                                scene=json.dumps(scene, ensure_ascii=False).replace("</", "<\\/")))

    # The set's own page lists its scenes: each one linked, nothing linked that is not there.
    page = read(here, "index.html")
    for sc in cfg["scenes"]:
        assert f'href="{sc}.html"' in page, f"{name}/index.html does not link {sc}.html"
    with open(os.path.join(out, "index.html"), "w", encoding="utf-8") as f:
        f.write(page)
    return cfg


shutil.rmtree(SITE, ignore_errors=True)
os.makedirs(SITE)
open(os.path.join(SITE, ".nojekyll"), "w").close()
sets = [d for d in sorted(os.listdir(os.path.join(ROOT, "tutorials"))) if os.path.exists(os.path.join(ROOT, "tutorials", d, "set.json"))]
items = []
for name in sets:
    cfg = build_set(name)
    items.append(f'    <li><a href="{name}/"><span class="t">{html.escape(cfg["title"])}</span>'
                 f'<span class="d">{html.escape(cfg["description"])}</span></a></li>')
front = read(ROOT, "index.html")
assert "<!-- SETS -->" in front
with open(os.path.join(SITE, "index.html"), "w", encoding="utf-8") as f:
    f.write(front.replace("    <!-- SETS -->", "\n".join(items)))

size = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(SITE) for f in fs)
print(f"_site: {len(sets)} set(s), {size // 1024} KB")
