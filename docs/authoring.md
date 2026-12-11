# Making a tutorial

Every tutorial plays in one player, `lib/live.js`. The player owns everything around the
frame: the caption, the subtitles, the bar (with its speed menu and the previous and next
tutorial of the set), the language menu, the title card, and how all of it fits a screen. A tutorial only supplies what goes on inside the frame, as data and as
pages. So a new tutorial looks and behaves like the others without trying, and a change to
the layout is made once, in `lib/live.js`, for all of them.

Before a push, build and check:

```sh
python3 build.py
npm install && npx playwright install chromium   # once
node tools/check.mjs          # or --quick to skip playing every scene through
```

`tools/check.mjs` opens every scene at five window sizes and on a phone, then plays every
scene through in a French browser. It fails on:

- a page error, or an alert (pages report some failures in one);
- a page that scrolls;
- a frame smaller than the window allows;
- a language that does not switch;
- a scene that does not reach its end;
- a narration line cut short.

It saves a screenshot of each in `_check/`, so you can see the result. With every set it takes
over ten minutes; `node tools/check.mjs <set>/<scene> …` (for example `webflash/flash`)
checks only those. Passing it is the minimum: also look at the screenshots,
and at the scene playing, against what each caption says.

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
- **Speed.** The viewer's speed runs the scene's clock, the narration and the drawn
  animations (`SIM_SPEED`, below) faster together. A real app's page keeps its own pace; its
  stand-in already makes slow things quick (`?speed=`).
- **Previous and next.** The set's order in `set.json` gives each scene its neighbours: the
  bar's ◀ and ▶, and the next tutorial offered when one ends. Nothing to add per scene.
- **Seeking.** A seek reloads the step's page and runs its actions without waiting. A page
  that waits on its own (a stand-in, a fake terminal) must skip its waits while
  `window.SIM_FAST` is set.
- **Files.** `{ "file": css, "name", "size" }` hands the page a blank file of that size;
  with `"url"` (and `"mime"`) it hands over that file's real bytes, from beside the page.
- **Size.** The frame is 16:9 on a wide screen and a tall rectangle on a phone, and a page
  is loaded at the frame's real size. Make frame pages responsive. A page meant for a phone
  takes `"frame": "phone"`.
- **Waiting.** Prefer `waitFor` (until the page shows something) to a long `wait` for
  anything the page does itself: it still works when the page is slower or faster. Give it
  `est`, the time it usually takes, so the bar is right. Match on text the page always shows
  in English (see below), or better on an element's id.

## A real web app in the frame

Three sets run a real web app: the image builder, the web flasher and buildscope. Nothing in
the frame is redrawn; the app's own page runs, and only what it talks to is stood in for.
This is the way to teach any web app: what the viewer sees is what they will get.

**The page.** `sync.sh` in the set copies or builds the app's page from a checkout of its
repository into `vendor/`, at the version that is live, and the copy is committed. Record in
the commit which commit of the app it is. `prepare.py` copies it into the built site and
makes the few changes it needs, each guarded by an `assert` so that a change in the app
fails the build instead of quietly breaking a scene:

- the stand-in's `<script>` first in `<head>`, ahead of everything of the app's;
- the app's service worker left out (it would cache the tutorial under the app's rules);
- an absolute path made relative where the app assumes it is at a site's root.

**The stand-in** (`sim/*-shim.js`) replaces what is behind the page, and nothing more:

| What the app talks to | Stand in for it by |
|---|---|
| An HTTP API | Replacing `window.fetch` for its URLs; everything else goes to the real `fetch` |
| A device over WebUSB | A `navigator.usb` with fake devices, and a drawn copy of the browser's device picker |
| A WebAssembly library | Its factory function (e.g. `createTdfuModule`), answering the calls the page makes |
| A device's own protocol | Its real frames, from the device's source (`webflash`'s backpack daemon) |

What it answers comes from the real thing: log lines and messages copied from the source
that prints them, not paraphrased; real data saved as a snapshot (`sim/releases.json`,
`tutorials/buildscope/sim/fleet/`, with the script that makes it, so it can be refreshed);
names and numbers that exist (a real camera, a real release). Where the real work can run
in the browser, let it: the web flasher's Pre-configure really writes the Wi-Fi settings into
the image with the app's own tool.

Every stand-in also has to:

- **Start a fresh visit.** Clear what the app saves in the browser (its `localStorage`
  keys), so a scene never starts from an earlier run.
- **Keep the app in English.** Set the app's saved language to `en`. An app that follows the
  browser's language would otherwise show French labels to a French viewer, and a scene
  that waits for "Build ready" or clicks "map" would stall. The tutorial's captions are
  translated; the page in the frame is not.
- **Never let anything leave the page.** Turn a download into a drawn download notice, a
  file chooser into nothing (the scene hands the page its file), and keep every network
  request inside the site.
- **Be quick when told.** While `window.SIM_FAST` is set (the player is seeking), finish
  waits and transfers at once.
- **Take switches from the address**, so one stand-in serves every scene:
  `?fail` (the next build fails), `?known` (a device picked on an earlier visit),
  `?set=releases,verify` (settings already on), `?speed=60` (time passes faster).

A paused viewer can click anything in the page, so a stand-in should answer more than its
scenes use, or fail the way the real thing would.

## Conventions

- **Every claim is checked.** A caption or a line says only what the page shows or the
  source does: read the code that does it, and look at the screen while the scene plays.
  Numbers in a caption ("98.9% full", "+46 KiB") come from the data the scene shows.
- **Words.** Short, plain sentences, for a hobbyist. Name a button exactly as the page labels
  it, and keep that label in English in every language. Say "bootrom", not "mask ROM".
- **Copied pages.** Credit them and their licences in CREDITS.md, keep their licence files,
  and change them as little as possible (`prepare.py`, not edits to `vendor/`). A bug found
  in an app goes to that app's repository, not into the copy.
- **Nothing private.** No addresses, host names, tokens or paths from anyone's own network
  or machine, in files or in commit messages: this repository is public.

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
| `window.SIM_SPEED` | Set by the player: the viewer's speed (0.5 to 4). Multiply the time a part counts by it, and set a Motion sequence's `speed` to it |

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

The translations so far were made by machine (the README says so) and are open to
correction by people who speak the language. Whoever makes one, person or agent, works from
`en.json` and `ui.json`, and keeps to what the other sets already do in that language: read
the same language's file in another set first, for its words, its quotation marks and its
form of address. The page labels a set's captions name stay in English, quoted as that
language quotes them. Product names stay as they are: thingino, backpack, buildscope.

## A new set, step by step

1. `tutorials/<set>/` with `set.json`, `index.html` (copy another set's, and link every scene)
   and `scenes/`. The build lists the set on the front page from its `set.json`.
2. The pages for the frame: drawn animations in `sim/`, or a real app copied by `sync.sh`
   into `vendor/` and wired up in `prepare.py` with its stand-in (above).
3. The scenes, one caption per point, each caption followed by what it shows. Play each one
   (`python3 build.py`, then any server that answers range requests: `npx http-server _site`)
   and read every caption against the screen.
4. Narration, if the set has a voice: `narration/<scene>.json` with `"draft": true` until
   the words are agreed, then `python3 tools/voice.py`. A silent set skips this.
5. Translations: `narration/i18n/en.json` and `ui.json`, then a file per language (see
   Translations). The build checks they line up.
6. The README's table of sets, and CREDITS.md for anything it copies. The repository is MIT;
   a copied page keeps its own licence (a GPL-2 one is covered by `LICENSES/GPL-2.0.txt`).
7. `node tools/check.mjs`, and a look at `_check/`. Then commit.

