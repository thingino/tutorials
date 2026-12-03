# Making a tutorial

Every tutorial plays in one player, `lib/live.js`. The player owns everything around the
frame: the caption, the subtitles, the bar, the language menu, the title card, and how all
of it fits a screen. A tutorial only supplies what goes on inside the frame, as data and as
pages. So a new tutorial looks and behaves like the others without trying, and a change to
the layout is made once, in `lib/live.js`, for all of them.

Before a push, build and check:

```sh
python3 build.py
npm install && npx playwright install chromium   # once
node tools/check.mjs          # or --quick to skip playing every scene through
```

`tools/check.mjs` opens every scene at five window sizes and on a phone. It fails on:

- a page error;
- a page that scrolls;
- a frame smaller than the window allows;
- a language that does not switch;
- a narration line cut short.

It saves a screenshot of each in `_check/`, so you can see the result.

## A set

A set is a folder of tutorials on one subject, in `tutorials/`, like `tutorials/backpack/`. Each set keeps everything of its own inside it, its sync script (`sync.sh`, refreshing a copied page) included, so the root holds only what all sets share. It holds:

| | |
|---|---|
| `set.json` | Its title, short name, a description for the front page, the text of the back link, its scenes in order, the files its frame pages need, and optionally `prepare` |
| `index.html` | The set's own page. It must link every scene (`href="<scene>.html"`) |
| `scenes/<scene>.json` | One file a scene |
| `sim/` | The pages shown in the frame, and the stand-ins behind them |
| `narration/` | What is said, and its audio and translations (below) |
| `"subtitles": "on"` | Optional, in `set.json`: its scenes start with subtitles on, in the viewer's language (English when theirs is not covered). Off by default |
| `prepare.py` | Only if the set needs more than copying files: the backpack's patches the firmware's pages so they talk to a stand-in (`prepare(here, out)`) |

The build finds every folder with a `set.json`, builds each one the same way, and lists them
on the front page. It refuses a scene that is not in `set.json` or not linked from the
set's page.

## A scene

```json
{ "page": "Flash With a Clip", "title": "Flash with a clip", "sub": "for a camera that will not start at all",
  "steps": [ { "src": "sim/clip-anim.html", "actions": [ { "caption": ["Title", "One more sentence."] }, … ] } ] }
```

Each step loads a page into the frame and runs its actions in order: a caption, a wait, a
click, typing, choosing, a file, waiting for something on the page, or a call into the
page. The full list is at the top of `lib/live.js`.

- **Captions.** Each caption is a title and a sentence or two. It is numbered and gets a
  marker on the bar. Keep captions short: on a phone, two lines of title and three of text
  is the most that fits.
- **Real pages.** Where the real page of the thing being taught can run in a browser,
  show it. Load a stand-in ahead of its own script that answers its requests the way the
  device would (`tutorials/backpack/sim/backpack-shim.js`). A paused viewer can click around in it.
- **Seeking.** A seek reloads the step's page and runs its actions without waiting. A page
  that waits on its own (a stand-in, a fake terminal) must skip its waits while
  `window.SIM_FAST` is set.
- **Files.** `{ "file": css, "name", "size" }` hands the page a blank file of that size;
  with `"url"` (and `"mime"`) it hands over that file's real bytes, from beside the page.
- **Size.** The frame is 16:9 on a wide screen and a tall rectangle on a phone, and a page
  is loaded at the frame's real size. Make frame pages responsive. A page meant for a phone
  takes `"frame": "phone"`.

## A drawn animation

Make it a page in `sim/`, written with [Motion](https://motion.dev) (`lib/motion.js`, loaded
as `../lib/motion.js`): sequences of what moves and when, which can start from any time.
`tutorials/backpack/sim/clip-anim.html` is the one to copy. The player needs four things from it:

| | |
|---|---|
| `window.run(n, fromMs, needMs)` | Play part n and resolve when it ends. `fromMs` is where a seek lands inside it. `needMs`, sent when the scene asks for `"stretch": true`, is how long the part's narration lasts, if the part should slow to match |
| `window.setPaused(p)` | Hold still while the viewer has paused |
| `window.SEEKS = true` | Says `run` can start part-way |
| `window.SIM_FAST` | Set by the player while seeking: land on the part's last frame at once |

Lay it out for both shapes of frame, as `clip-anim.html` does: panels side by side above
720 px wide and one at a time below. Use the player's font (`../lib/fonts/`). Draw no
captions or titles in the animation: the player shows them, in the viewer's language.

`tutorials/backpack/sim/hookup-anim.html` is older and draws each moment from its time alone, with
`lib/anim.js`. It works the same way from the player's side, but new animations should use
Motion.

## Narration

A set can be silent: with no `narration/<scene>.json`, its scenes play on captions alone,
and each caption is followed by a `wait` long enough to read it (about 15 characters a
second). Their captions can still be translated: `narration/i18n/en.json` then holds
`captions` alone.

`narration/<scene>.json` holds `{ "lines": [...] }`, one line per caption, in order. Each
line is read while its caption is on screen, and that part of the scene lasts until the
line has been said. Add `"draft": true` while the words are being agreed: a draft is
neither voiced nor built.

Write lines to be heard. Spell numbers and letters out where the voice should say them
("GPIO nine", "D plus"). Write product words normally ("thingino", "UART"), and add how
the voice should say them to `"say"` in `voice.json`, once for every scene.

Then voice them:

```sh
python3 tools/voice.py --check     # what would be voiced, and what it costs
python3 tools/voice.py             # voice the lines that changed
python3 tools/voice.py --prune     # drop audio no line uses any more
```

The audio is committed, so building never needs a key.

## Translations

The voice stays English. Captions, subtitles and the player's words come in the 15
languages of webflash.thingino.com, from `narration/i18n/`:

| | |
|---|---|
| `en.json` | For each scene, its captions (exactly as in the scene) and its lines as subtitles: written to be read, so "GPIO9" and "3.3 V", not "GPIO nine" |
| `<code>.json` | The same, translated. Labels of the pages in the frame stay English, as the pages do |
| `ui.json` | The player's words and each scene's title card, per language |

The build refuses a translation whose lists do not line up with the English. A scene a
language does not cover yet is shown without that language. When an English caption or
line changes, change `en.json` with it, and the translations after.
