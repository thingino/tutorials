# thingino tutorials

Short tutorials that play in the browser: https://thingino.github.io/tutorials/

They are not videos. A scene either plays on live pages (the real page of the thing being
taught, running on a simulated device, worked by a drawn pointer with captions) or is a
drawn animation. Pause a live scene and the page in the frame is yours to click around in.

## Sets

- `tutorials/backpack/`: the [thingino backpack](https://github.com/thingino/thingino-backpack). Setting
  it up, the hookup to a camera, flashing with a clip, and a tour of its page.
- `tutorials/image-builder/`: the [thingino image builder](https://image-builder.thingino.com/).
  Building an image for a camera, what to do when a build fails, and its settings.
- `tutorials/webflash/`: the [thingino web flasher](https://webflash.thingino.com/). Flashing a camera
  over USB, a prebuilt release, pre-configuring Wi-Fi and SSH, flashing through a backpack,
  its settings, and the Windows driver.
- `tutorials/buildscope/`: [buildscope](https://buildscope.thingino.com/), without narration. A
  release's cameras, one build tab by tab, what changed between releases, your own build,
  and its settings.

## Building

```sh
python3 build.py        # into _site/
npx http-server _site   # or any server that answers range requests
```

Building needs Python 3 and nothing else. To preview, use a server that serves part of a
file when asked, as GitHub Pages does: narration seeks within its audio, and
`python3 -m http.server` restarts a line from the top instead. A push to `main` builds and
publishes the site (`.github/workflows/pages.yml`).

## Making one

`docs/authoring.md`: sets, scenes, drawn animations, running a real web app with a stand-in,
narration, translations, the conventions, and a step-by-step for a new set. In short,
`lib/live.js` is the one player every tutorial plays in, a scene is a JSON list of steps,
and a set is a folder with a `set.json` that `build.py` builds like every other.

Before a push, check the built site the way a viewer sees it:

```sh
npm install && npx playwright install chromium   # once
node tools/check.mjs
```

## Credits and licences

The site's own code is under the GNU General Public License, version 2 (`LICENSE`), as the
backpack firmware whose pages it runs. `tutorials/backpack/vendor/backpack-ui` holds those pages;
`tutorials/backpack/sync.sh` refreshes them from a thingino-backpack checkout. The image builder's
page is in `tutorials/image-builder/vendor/image-builder-ui`, refreshed by its `sync.sh`
from a thingino-image-builder checkout. The web flasher's page is built into
`tutorials/webflash/vendor/webflash-ui` by its `sync.sh` from a thingino-dfu checkout (GPL-2);
`tutorials/webflash/sim/flasher-shim.js` stands in for its WebAssembly library and the camera.
buildscope's viewer (MIT) is built into `tutorials/buildscope/vendor/buildscope-ui` by
its `sync.sh` from a buildscope checkout; its scenes read a snapshot of two thingino
releases (`tutorials/buildscope/sim/make-snapshot.py`).

- The install step shows the [Adafruit WebSerial ESPTool](https://github.com/adafruit/Adafruit_WebSerial_ESPTool)
  by Melissa LeBlanc-Williams for Adafruit Industries, MIT licence
  (`tutorials/backpack/vendor/espflash/LICENSE.md`), with its header and footer cropped and its
  flashing library replaced by one that only prints.
- The image builder's page uses [Bootstrap](https://getbootstrap.com/) and
  [Bootstrap Icons](https://icons.getbootstrap.com/), MIT licence (in the headers of the
  files in `tutorials/image-builder/vendor/image-builder-ui/vendor`).
- Pre-configure in the web flasher runs `mkfs.jffs2` from
  [mtd-utils](http://www.linux-mtd.infradead.org/), GPL-2, built to WebAssembly by thingino-dfu
  (`tutorials/webflash/vendor/webflash-ui/wasm`).
- Animations use [Motion](https://motion.dev), MIT licence (`lib/vendor/motion/LICENSE.md`).
- Montserrat is under the SIL Open Font License 1.1 (`lib/fonts/OFL.txt`).
- The narration is voiced with [ElevenLabs](https://elevenlabs.io/).

## Narration

What a tutorial says is plain text, one file a scene: `tutorials/<set>/narration/<scene>.json`. Edit a
line there like any other text. Write words as they are spelled (`thingino`, `UART`,
`bootrom`); `voice.json` holds the voice, the model, and how to spell for the voice the
words it gets wrong.

The audio of every line is committed in `tutorials/<set>/narration/audio/`, so building the site
needs no key. After changing a line, its audio has to be made again:

    python3 tools/voice.py --check     # what would be voiced, and how many characters
    python3 tools/voice.py             # voice it (needs ffmpeg and ELEVENLABS_API_KEY)
    python3 tools/voice.py --prune     # and drop audio no line uses any more

Only changed lines are voiced, and a change re-voices its whole line. Without a key, send
the text change alone: a maintainer voices it.

## Translations

The voice is English; the captions, the player's words and subtitles of the voice come in
the languages of webflash.thingino.com. Each is a file in `tutorials/<set>/narration/i18n/`:
`<code>.json` holds a scene's captions and subtitles in the shape of `en.json` (the English
subtitles, written as read rather than as spoken: "GPIO9", not "GPIO nine"), and `ui.json`
the player's buttons and the scenes' titles. The build refuses a file whose lists do not
line up with the English.

The translations were made by machine. Corrections from people who speak the language are
welcome: edit the file. Labels of the pages shown in the tutorials stay English, since the
pages do. When a caption or a line changes in English, its translations need the change too.

