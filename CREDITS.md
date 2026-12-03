# Credits and licences

This repository's own code (the player in `lib/`, the build, the tools, the scenes, the
stand-ins in each set's `sim/`) is under the MIT licence: [LICENSE](LICENSE).

The tutorials show other projects' real pages and run their real tools. Those are copied in
as they are, each keeping its own licence, and listed here with where they come from.

## Pages and tools copied in

| What | Where in this repository | From | Licence |
|---|---|---|---|
| The thingino backpack's status and setup pages | `tutorials/backpack/vendor/backpack-ui` | [thingino-backpack](https://github.com/thingino/thingino-backpack), refreshed by `tutorials/backpack/sync.sh` | GPL-2.0, [LICENSES/GPL-2.0.txt](LICENSES/GPL-2.0.txt) |
| Adafruit WebSerial ESPTool, by Melissa LeBlanc-Williams for Adafruit Industries | `tutorials/backpack/vendor/espflash` | [adafruit/Adafruit_WebSerial_ESPTool](https://github.com/adafruit/Adafruit_WebSerial_ESPTool) | MIT, `tutorials/backpack/vendor/espflash/LICENSE.md` |
| The thingino image builder's page | `tutorials/image-builder/vendor/image-builder-ui` | [thingino-image-builder](https://github.com/thingino/thingino-image-builder), refreshed by `tutorials/image-builder/sync.sh` | the thingino project's |
| The thingino web flasher's page | `tutorials/webflash/vendor/webflash-ui` | [thingino-dfu](https://github.com/wltechblog/thingino-dfu), built by `tutorials/webflash/sync.sh` | GPL-2.0, [LICENSES/GPL-2.0.txt](LICENSES/GPL-2.0.txt) |
| `mkfs.jffs2`, from [mtd-utils](http://www.linux-mtd.infradead.org/), built to WebAssembly by thingino-dfu | `tutorials/webflash/vendor/webflash-ui/wasm` | thingino-dfu | GPL-2.0, [LICENSES/GPL-2.0.txt](LICENSES/GPL-2.0.txt) |
| buildscope's viewer | `tutorials/buildscope/vendor/buildscope-ui` | [buildscope](https://github.com/thingino/buildscope), built by `tutorials/buildscope/sync.sh` | MIT |

How each is changed for the tutorials:

- **The ESPTool** has its header and footer cropped, and its flashing library replaced by one
  that only prints, so nothing is ever written to a board.
- **The image builder, web flasher and buildscope pages** are unchanged, but for a stand-in
  loaded ahead of their own scripts (each set's `prepare.py`), which answers for the
  service, device or library behind them. The web flasher's page also has its service worker
  left out, and its path to `mkfs.jffs2` made relative.
- **The backpack's pages** get their stand-in the same way, and their fonts beside them.

## Libraries and fonts

- [Motion](https://motion.dev), for the drawn animations: MIT, `lib/vendor/motion/LICENSE.md`.
- [Bootstrap](https://getbootstrap.com/) and [Bootstrap Icons](https://icons.getbootstrap.com/),
  inside the image builder's and the web flasher's pages: MIT, in the headers of their files.
- Montserrat: SIL Open Font License 1.1, `lib/fonts/OFL.txt` (and
  `tutorials/backpack/vendor/backpack-ui/fonts/OFL.txt`).

## Data

- **Release snapshots**: the image names in `tutorials/webflash/sim/releases.json`, and the
  buildscope reports in `tutorials/buildscope/sim/fleet/`, come from
  [thingino-firmware](https://github.com/themactep/thingino-firmware)'s published releases.
- **Camera lists**: `tutorials/image-builder/sim/defconfigs.json` is the image builder's own,
  as its service publishes it.

## Narration

The narration is voiced with [ElevenLabs](https://elevenlabs.io/). Its translations, of the
captions and subtitles, were made by machine, and are open to correction.
