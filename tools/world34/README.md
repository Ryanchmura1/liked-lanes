# v34: notes on the track, six art styles, 29 worlds
- The note track is part of the road (`put()` in `world.js`): same bends, hills and speed (`pace`), visible to 37 m and fading from 21 m (`FADE`). The camera turns so the hit rings stay put.
- `places.js`: each world has a `look`: dots, toy, neon, ink, print, pastel. All looks but dots draw at screen size x up to 1.6. If frames are slow `res` steps down, and it steps back when that doesn't help (power saving mode).
- New worlds: club, mall, stereo, blossom. A song's world is in `charts-34.json` (from `tools/melody/v34/env34.json`).
- Difficulty 1 to 20 comes from the notes alone: `strain()` and `rate()` in `groove.js`.
- Tests: `tools/tests34`. `perfw.mjs [.vNN] [pixel ratio]` times every world. On a software renderer the new looks cost 33 to 50 ms at ratio 3 (v33: 4 to 5), because they fill about 8 times the pixels. Not measured on a real phone.
