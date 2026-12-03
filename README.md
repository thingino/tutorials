# thingino tutorials

Short tutorials for [thingino](https://thingino.com/) and its tools, that play in the
browser: **https://thingino.github.io/tutorials/**

They are not videos. Where a tutorial shows a screen, it is the real page of the thing being
taught, running against a simulated device or service, worked by a drawn pointer with
captions. Pause it and the page is yours to click around in. Where there is nothing to show
on a screen, a drawn animation explains it: wiring a board, clipping onto a flash chip.
Captions come in 15 languages, most tutorials are narrated, and every page works on a phone.

## The tutorials

| Set | What it covers |
|---|---|
| [backpack](https://thingino.github.io/tutorials/backpack/) | The [thingino backpack](https://github.com/thingino/thingino-backpack): setting it up, the hookup to a camera, flashing with a clip, and a tour of its page |
| [image-builder](https://thingino.github.io/tutorials/image-builder/) | The [image builder](https://image-builder.thingino.com/): building an image for a camera, a build that fails, and the settings |
| [webflash](https://thingino.github.io/tutorials/webflash/) | The [web flasher](https://webflash.thingino.com/): flashing over USB, a prebuilt release, pre-configuring Wi-Fi and SSH, flashing through a backpack, the settings, and the Windows driver |
| [buildscope](https://thingino.github.io/tutorials/buildscope/) | [buildscope](https://buildscope.thingino.com/), silent: a release's cameras, one build tab by tab, what changed between releases, and your own build |

Each set is a folder in [`tutorials/`](tutorials).

## How it works

Every tutorial plays in one player, [`lib/live.js`](lib/live.js), which owns the layout, the
captions and subtitles, narration, languages and the play bar. A tutorial supplies only what
goes in the frame: its scenes, as JSON lists of steps, and its pages. A real page runs as
the project ships it, with a small stand-in loaded ahead of it for the device or service
behind it.

```
build.py          builds every set into _site/
lib/              the player, the animation helpers, the font
tools/            check.mjs (checks the built site), voice.py (narration)
tutorials/<set>/  set.json, scenes/, sim/ (stand-ins), vendor/ (pages copied in), narration/
docs/             how to make a tutorial
```

## Building

```sh
python3 build.py        # into _site/
npx http-server _site   # or any server that answers range requests
```

Building needs Python 3 and nothing else. To preview, use a server that serves part of a
file when asked, as GitHub Pages does: narration seeks within its audio, and
`python3 -m http.server` restarts a line from the top instead. A push to `main` builds and
publishes the site (`.github/workflows/pages.yml`).

Before a push, check the built site the way a viewer sees it:

```sh
npm install && npx playwright install chromium   # once
node tools/check.mjs
```

## Making a tutorial

[docs/authoring.md](docs/authoring.md) covers everything: a set's layout, scenes, drawn
animations, running a real web app with a stand-in, narration, translations, the
conventions, and a step-by-step for a new set. Corrections to the translations, from people
who speak the language, are welcome.

## Licence

MIT: [LICENSE](LICENSE). The pages and tools of other projects copied in keep their own
licences; [CREDITS.md](CREDITS.md) lists each, where it comes from, and how it is used.
