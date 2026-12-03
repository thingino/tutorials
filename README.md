# thingino tutorials

Short tutorials that play in the browser: https://thingino.github.io/tutorials/

They are not videos. A scene either plays on live pages (the real page of the thing being
taught, running on a simulated device, worked by a drawn pointer with captions) or is a
drawn animation. Pause a live scene and the page in the frame is yours to click around in.

## Sets

- `backpack/`: the [thingino backpack](https://github.com/thingino/thingino-backpack). Setting
  it up, the hookup to a camera, flashing with a clip, and a tour of its page.

## Building

```sh
python3 build.py        # into _site/
npx http-server _site   # or any server that answers range requests
```

Building needs Python 3 and nothing else. To preview, use a server that serves part of a
file when asked, as GitHub Pages does: narration seeks within its audio, and
`python3 -m http.server` restarts a line from the top instead. A push to `main` builds and publishes the site
(`.github/workflows/pages.yml`).

## How a set is made

- The layout is an ordinary responsive page, not a fixed canvas: the frame takes the width
  there is and the page in it is loaded at that size, so a phone gets each page's own
  narrow layout. Captions and the bar are text of the page. A drawn animation is built from
  panels that sit side by side when there is room and show one at a time when there is not.
- `lib/live.js` plays a scene on live pages. A scene is a JSON file of steps
  (`backpack/scenes/*.json`): each step loads a page into a frame and runs actions on it
  (click, type, choose, wait, a caption). The actions are listed at the top of `lib/live.js`.
- The pages are the real ones, with a stand-in for the hardware loaded ahead of their own
  script: `backpack/sim/backpack-shim.js` answers the backpack page's requests the way the
  firmware would, and plays a captured camera boot into its terminal.
- The hookup's drawing (`backpack/sim/hookup-anim.html`, with `lib/anim.js`) draws any
  moment from its time alone. Its `run(n, from, need)` plays step n, slowed to last `need`
  ms when the step's narration is longer.
- A drawn animation inside a live scene (`backpack/sim/clip-anim.html`) is written as
  [Motion](https://motion.dev) sequences: lists of what moves and when, which can be started
  from any time. Its `run(n, from)` and `setPaused()` are what `lib/live.js` calls.
- `backpack/vendor/backpack-ui` holds the firmware's pages; `./sync-backpack.sh` refreshes
  them from a thingino-backpack checkout.

## Credits and licences

The site's own code is under the GNU General Public License, version 2 (`LICENSE`), as the
backpack firmware whose pages it runs.

- The install step shows the [Adafruit WebSerial ESPTool](https://github.com/adafruit/Adafruit_WebSerial_ESPTool)
  by Melissa LeBlanc-Williams for Adafruit Industries, MIT licence
  (`backpack/vendor/espflash/LICENSE.md`), with its header and footer cropped and its
  flashing library replaced by one that only prints.
- Animations use [Motion](https://motion.dev), MIT licence (`backpack/vendor/motion/LICENSE.md`).
- Montserrat is under the SIL Open Font License 1.1 (`backpack/vendor/backpack-ui/fonts/OFL.txt`).
- The narration is voiced with [ElevenLabs](https://elevenlabs.io/).

## Narration

What a tutorial says is plain text, one file a scene: `<set>/narration/<scene>.json`. Edit a
line there like any other text. Write words as they are spelled (`thingino`, `UART`,
`bootrom`); `voice.json` holds the voice, the model, and how to spell for the voice the
words it gets wrong.

The audio of every line is committed in `<set>/narration/audio/`, so building the site
needs no key. After changing a line, its audio has to be made again:

    python3 tools/voice.py --check     # what would be voiced, and how many characters
    python3 tools/voice.py             # voice it (needs ffmpeg and ELEVENLABS_API_KEY)
    python3 tools/voice.py --prune     # and drop audio no line uses any more

Only changed lines are voiced, and a change re-voices its whole line. Without a key, send
the text change alone: a maintainer voices it.

## Translations

The voice is English; the captions, the player's words and subtitles of the voice come in
the languages of webflash.thingino.com. Each is a file in `<set>/narration/i18n/`:
`<code>.json` holds a scene's captions and subtitles in the shape of `en.json` (the English
subtitles, written as read rather than as spoken: "GPIO9", not "GPIO nine"), and `ui.json`
the player's buttons and the scenes' titles. The build refuses a file whose lists do not
line up with the English.

The translations were made by machine. Corrections from people who speak the language are
welcome: edit the file. Labels of the pages shown in the tutorials stay English, since the
pages do. When a caption or a line changes in English, its translations need the change too.

