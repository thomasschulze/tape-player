# Tape Player – a cassette card for Kiosk Satellite

A plugin for [Kiosk Satellite](https://github.com/jxlarrea/kiosk-satellite) that brings a music player card for its
native dashboards: a cassette that plays along with your music.

![A cassette with title and artist on its label, two turning reels and four buttons](docs/tape-player.gif)

## What the card does

| Part | Behavior |
| --- | --- |
| Label | Shows title and artist. Long text gets smaller, then is cut with "…". When nothing plays, the label is blank. A tap on it opens **Now Playing**. |
| Reels | Turn while music plays and stop where they are on pause. The less tape is on a reel, the faster it turns. They wobble a little together with their tape, like worn reels do. |
| Tape | Winds from the left reel to the right one as the track goes on, and winds back on a new track. When the length is unknown, as with a radio station, both reels stay half full. |
| Buttons | Previous, play or pause, next and the Music Library. A button the player has no use for is dimmed. The Music Library button only shows when the library can open on the kiosk. |

The card follows the player picked under **Settings > Media Player > Player**, like the built-in **Mini media player**
card. It shows no artwork and has no volume control.

## Settings

Each card has its own settings in the dashboard editor:

| Setting | Meaning |
| --- | --- |
| Label color | The color of the band, the arrow and the "C" of "C90". Orange by default. The "A" on the band is always black, so it is hard to read on a very dark color. |
| Music Library button | On by default. Without it the other three buttons move to the center. |

The card keeps the proportions of a cassette and fits itself into the room it has. It starts 12 columns wide and 5 rows
high.

## Installation

### Community Plugins (recommended)

Tape Player is listed in [Community Plugins](https://kiosksatellite.com/plugins/). Use the button below to open it in your Kiosk Satellite and install it.

[![Install in Kiosk Satellite](https://kiosksatellite.com/img/badges/plugin-add.svg)](https://kiosksatellite.com/redirect/plugin/?repository=thomasschulze/tape-player)

Or search for `Tape Player` in Kiosk Satellite under **Settings > Plugin Manager > Browse plugins**.

### Manual

1. Open **Settings > Plugin Manager** in Kiosk Satellite and turn on **Enable Plugins**.
2. Choose **Add plugin**, paste `https://github.com/thomasschulze/tape-player` and choose **Preview**.
3. Review the plugin, choose **Trust and install** and turn it on.

Then edit a native dashboard, choose **Add card** and pick **Tape Player** under **Controls**.

### As a ZIP (for testing)

Under **Plugin Manager > Developer Tools > Install from ZIP** you can install a ZIP you built yourself.

Needs Kiosk Satellite 2026.12.10 or newer and Android 7.0 (API 24) or newer.

## Privacy

The plugin has no code of its own. It is a drawing that Kiosk Satellite fills in with what its player reports. It sends
nothing and needs no network.

## Build and test

Node 22 or newer for the tests and Python 3.10 or newer for the package. Nothing has to be installed besides them.

```sh
node --test
python3 tools/build.py
```

To see the card without a kiosk, run `python3 -m http.server` in this folder and open
<http://localhost:8000/tools/preview.html>. Its controls stand in for the player.

| File | Job |
| --- | --- |
| `assets/cards/tape-player.json` | The card: its look and everything it does |
| `tools/card.mjs` | Works out what Kiosk Satellite draws for the card |
| `tools/preview.html` | Paints that in a browser |
| `tools/card.test.mjs`, `tools/tape-player.test.mjs` | Tests of the two |

[GLOSSARY.md](GLOSSARY.md) says what the parts are called. `assets/icon.png` and `docs/tape-player.gif` are pictures of the
preview.

## License

[Apache-2.0](LICENSE). The cassette is drawn entirely in code. This plugin is not affiliated with Kiosk Satellite.
