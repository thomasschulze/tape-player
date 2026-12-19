# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

A [Kiosk Satellite](https://github.com/jxlarrea/kiosk-satellite) plugin with one dashboard card: a cassette that follows the kiosk's music player. It ships no code, only a manifest and a declarative `vector` template that Kiosk Satellite draws. `tools/` is for development only.

Before you name anything in code, tests, docs or commits, read [GLOSSARY.md](GLOSSARY.md): it fixes the word for each part of the cassette and each player state, and lists the words to avoid.

## Commands

On Windows, `python3` is `python`.

```sh
node --test
node --test --test-name-pattern="turn counterclockwise" tools/tape-player.test.mjs   # one test
python3 tools/build.py     # package into dist/
python3 -m http.server     # preview: http://localhost:8000/tools/preview.html
```

To picture one state of the card, set the preview's controls in its address: the comment at the top of `tools/preview.html` says how. Beyond that comment: checkboxes are on only with `1`, the `#` of a color is `%23`, and `page=none` is a transparent background.

## Architecture

- `assets/cards/tape-player.json` is the single source of the card's look **and** behavior, so card logic goes there. `let` names each rule once, `channels` are the values that move (read as `anim.*`), `ops` is the drawing.
- `tools/card.mjs` imitates the part of Kiosk Satellite's renderer that the card uses. The preview and the tests are its two callers; the preview only paints and simulates a player.
- `tools/card.test.mjs` tests that renderer, `tools/tape-player.test.mjs` the card itself.

### `card.mjs` is faithful and strict

- **Faithful:** it does what Kiosk Satellite's `vector_view.dart` and `template_expr.dart` do (in its repository under `app/lib/ui/native_dashboard/`). The expression cases in `card.test.mjs` are Kiosk Satellite's own, so when one disagrees with the template, the template is wrong.
- **Strict:** where Kiosk Satellite silently draws nothing or reads null, it throws.
- Before the template uses a new operation, key or function, add it to `card.mjs` as Kiosk Satellite has it, with a test.
- Touch, font and size are confirmed only on a real kiosk, with the ZIP from `dist/`.

### Why the template looks the way it does

- **Three loops per reel:** a loop's `period` is fixed, so each reel sums one loop per third of the track to change speed. A stopped loop keeps its value, so the angle does not jump.
- **The `tape` channel** eases the progress. It sets the pack radii, with the tape area on both reels constant, and adds three turns to the reel angle, which spins the reels back on a new track.
- **The wobble:** each reel is drawn one unit beside the point it turns around, and `4 * sin(…)` makes its turning uneven. Its pack is in the same group, so both wobble together.
- **The label text** is measured by estimated letter widths in `let`, because vector text can neither measure nor shorten itself. `places` counts 83 letters, as that many of the narrowest no longer fit at the smallest size.

## Changes that touch several files

- **A card setting:** the manifest, the template (`config.*`), the control and the `config` object in `tools/preview.html`, and the Settings table in the README.
- **The look:** `assets/icon.png` and `docs/tape-player.gif` are pictures of the preview, remade by hand.
  - The GIF is 880 × 560 and has 60 frames of 40 ms: `?bare&page=none&height=560&position=162&at=0`, then `at=40` up to `at=2360`. Half way through the track both reels turn once in 2400 ms, so it loops without a jump.
  - The icon is 256 × 256 and transparent, with the title "Tape Player" and no artist.
- **A newer Kiosk Satellite feature:** `minAppVersion` in the manifest and the version in the README.
- **A file in `assets/`:** everything in there ships to users.

## Git

`main` takes changes only through pull requests. The user publishes versions with `/release`.
