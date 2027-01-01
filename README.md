# Learn SLOOP

Interactive lessons for [SLOOP 2.8.5](https://github.com/isod89/sloop-fm1) on the M-VAVE FM-1. Play a virtual
FM-1 in the browser, or connect a real one over USB: the lessons follow what you do on it. No musical knowledge needed. All 24 lessons and five challenges are ready.

## Use it

Open <https://marktsui01.github.io/learn-sloop-fm1/> in Chrome or Edge on a computer. To use it offline, download
`dist/learn-sloop.html` and open that: it is the whole site in one file.

To connect an FM-1: close the SLOOP editor and other music apps, plug the FM-1 in with a USB data cable, press
**Connect my FM-1**, and allow MIDI devices. Nothing is installed on it, and the page only sends commands that read.
From lesson 3 on, you change the loop on the FM-1 yourself, so the page offers a backup first. The backup is in the
format of SLOOP's own editor, which restores it (Song & sections, Restore from a file).

The virtual FM-1 keeps its song in the browser. SLOOP saves it by itself, but only while it is stopped.

If the browser will not allow MIDI for a file, serve the folder instead and open <http://localhost:8000>:

    python3 -m http.server 8000

## How it is made

| | |
| --- | --- |
| `js/lessons.js` | the lessons: text, highlighted controls, and what counts as done |
| `LESSONS.md` | the plan: a course that teaches music from zero, and what is built so far |
| `js/session.js`, `js/protocol.js` | follow an FM-1 over MIDI (SLOOP's editor protocol) |
| `js/virtual.js`, `vendor/` | the emulated FM-1, which runs the unmodified firmware in `firmware/` |
| `js/panel.js`, `js/app.js` | the front panel and the page |
| `clips/`, `tools/clips.mjs` | the listening examples, and how they are recorded from SLOOP itself (needs ffmpeg) |
| `emulator/` | the change made to fm1-emu (a USB cable for the browser build) and how to rebuild it |

`node build.mjs` makes the single file. Tests (they need Playwright with Chromium): `node tests/checks.mjs`, and
`node tests/browser.cjs` with `a`, `b`, `c`, `d`, `e`, `f`, `g`, `h`, `i`, `j`, `k`, `l`, `m`, `n`, `o`, `q`, `r`, `real` or `real2` to `real9`, which play the lessons.

## Licence

GPL-3.0-only (`LICENSE`). SLOOP by isod89, based on Felucca by Leo Kuroshita / Hügelton Instruments: GPL-3.0-only, with
the notices in `licenses/SLOOP-LICENSING.md`; its source is [tag v2.8.5](https://github.com/isod89/sloop-fm1/tree/v2.8.5).
fm1-emu by Joakim Eriksson: MIT. If you publish this site, keep these notices and offer this source with it.

Not affiliated with M-VAVE or with the authors of these projects.
