# YTM без мата (YouTube Music profanity filter)

[Русский](README.md) · **English**

[![License: GPL v3](https://img.shields.io/badge/license-GPL--3.0--or--later-blue.svg)](LICENSE)

A Chrome/Chromium extension that removes swearing from songs right inside [YouTube Music](https://music.youtube.com). Instead of muting everything, it **cuts the vocals** for the duration of the word, so the music keeps playing. It was built for listening to the Russian punk band Grazhdanskaya Oborona at home with kids around, but works with any music: Russian *mat* and English profanity.

<p align="center">
  <img src="docs/popup-en-light.png" width="300" alt="Popup: Eminem — Without Me, 7 spots, vocals centred">
  &nbsp;&nbsp;
  <img src="docs/popup-en-dark.png" width="300" alt="Popup, dark theme: Grazhdanskaya Oborona — Lobotomiya, 4 spots">
</p>

## Features

- **Finds profanity in the lyrics.** The extension looks up time-synced lyrics (LRC) and cuts the matching word.
- **Vocal cut instead of silence**, so the music does not stop. Plain silence is available too.
- **Russian profanity** is matched by root plus prefix ("похуй", "заебал", "долбоёб") without touching innocent words ("себя", "небо", "хлеб", "мудрый", "плен"). Mixed Latin/Cyrillic spellings ("xуй") and asterisks ("п*зда", "бл*") are handled.
- **English profanity** has its own toggle.
- **Milder rude words** have their own toggle too (off by default).
- **Five lyrics sources.** If no timed lyrics exist but the plain text contains profanity, the track is skipped (configurable).
- **Toolbar badge:** number of spots, ✓ clean, ? no lyrics, ! profanity without timings, » skipped.
- **Popup:** masked list of spots (safe for kids to look at) with click-to-seek, per-track lyrics offset, and a "▶ 4 s" button to preview the vocal cut on the current song.
- **English and Russian UI.** Follows the browser language by default; switch "auto / RU / EN" in the popup header.

## Install

1. Clone this repository (`git clone https://github.com/Marker284/ytm-clean`) or download the ZIP.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and pick the `ytm-clean` folder.
4. Reload the music.youtube.com tab and **click anywhere on the page once**. Browsers don't let audio processing start without a user gesture; until then the extension falls back to plain silence.

After updating the extension, reload the YouTube Music tab.

## How it works

```mermaid
flowchart LR
  A[Track in YTM<br>mediaSession] --> B{Timed lyrics?<br>LRCLIB, NetEase}
  B -- yes --> C[Find profanity<br>per word]
  C --> D[Cut windows<br>by syllables]
  D --> E[Web Audio:<br>dry ⇄ vocal cut]
  B -- no --> F{Profanity in plain lyrics?<br>YTM, Genius, lyrics.ovh}
  F -- yes --> G[Skip track]
  F -- no --> H[Play as is]
```

### Where the word is
LRC only gives the start time of each line. The word's position inside the line is estimated from syllable counts between two extremes: the line sung fast, or stretched over the whole gap until the next line. Everything in between is cut, plus a small margin. Word-level timestamps (enhanced LRC) are used when present.

Because of this, the cut is wider than the word itself, about 2.5 s on average. If a word still slips through, the popup has a per-track lyrics offset.

### Vocal cut (`lib/vocalcut.js`)
The video's audio runs through two paths: untouched, and vocal-cut. During a word the two crossfade in ~12 ms. The YouTube Music player and its volume are never touched.

The cut method is chosen automatically from the live correlation between the left and right channels in the vocal band (180–6500 Hz):

| Correlation | Meaning | What we do |
|---|---|---|
| ≥ 0.6 | vocals centred, instruments spread (typical modern mix) | remove the vocal band from mid (L+R), keep side (L−R) intact; the music barely changes |
| < 0.6 | mono, old recordings, out-of-phase channels (some Grazhdanskaya Oborona releases) | cut the vocal band everywhere (−24 dB); bass and highs remain |

Checked with speech recognition (faster-whisper) on the profane fragment:

| Track | Original | Vocal cut |
|---|---|---|
| Grazhdanskaya Oborona — Polnyi pizdets | "…полный пизд" | "упал." |
| Eminem — Without Me | "lips, fuck that, come" | "on in there Come on" |

Flipping one channel's polarity for out-of-phase recordings was tried as well, but the word stayed intelligible, so that approach was dropped.

### Lyrics sources (`lib/sources.js`)

| Source | Timings | Used for |
|---|---|---|
| [LRCLIB](https://lrclib.net) | per line | primary; preferred when durations match (±4 s) |
| NetEase Cloud Music | per line | fallback with timings |
| YouTube Music | none | the track's own lyrics, requested by the page itself like opening the Lyrics tab |
| Genius | none | profanity check only |
| lyrics.ovh | none | profanity check only |

Musixmatch is not included: it hands automated clients an empty token, and we chose not to work around its protection.

Found lyrics are cached for 30 days, misses for one day. The ↻ button in the popup clears the cache.

## Limitations

- Desktop browser only (Chrome, Chromium, Brave, Vivaldi). Mobile and TV apps are not covered.
- Without timed lyrics the word can't be cut; the track can only be skipped.
- The cut is wider than the word, so neighbouring words may disappear with it.
- On mono recordings the music sounds muffled for those seconds.

## Privacy

Only the artist and track title leave your machine, sent to LRCLIB, NetEase, Genius and lyrics.ovh. Your account and listening history are not sent anywhere. Settings live in `chrome.storage`.

## Development

```
background.js      lyrics lookup across sources, cache, badge
content.js         track detection, timings, Web Audio, skipping
popup.html / .js   popup
lib/profanity.js   profanity matching (ru/en), masking
lib/timing.js      LRC parsing, cut windows
lib/vocalcut.js    vocal cut and correlation metering
lib/sources.js     LRCLIB, NetEase, Genius, lyrics.ovh
lib/i18n.js        UI strings (ru/en)
_locales/          extension name and description (ru/en)
test/              node tests
```

Tests:

```sh
node test/words.test.js && node test/timing.test.js
```

## License

[GPL-3.0-or-later](LICENSE) © 2026 Marker284. You may use, modify and redistribute it; modified versions must also be released under the GPL with source code.
