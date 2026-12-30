# v32: the low poly look
- `world.js` draws everything with plain WebGL 2 (no three.js). The picture is about 195 x 420 dots and is blown up by the browser. About 14 draw calls, roughly 1,000 triangles, no off-screen passes.
- `ENV` holds 15 places. `ROOM` builds four kinds of room (hall, pit, court, grand), `PROP` the landmarks of each place. A song's number picks the wall, sky and layout, so songs in the same place still differ.
- `charts-32.json` names the place of each known song (`env`, from `tools/melody/v32/env32.json`). Other songs get one from their title and artist.
- `tex32.py` makes `art/tiles-32.png` (left colour, right glow) and `art/sky-32.png`. It needs v31's `art/surf-a.webp` (Poly Haven, CC0), which is in the git history. Font: Jersey 10 (SIL OFL 1.1).
- `Ride.t()` in `src/2-ride.js` runs notes on the screen's clock and pulls it gently toward the audio clock, because the audio clock moves in uneven steps on phones. `tools/tests32/clock.mjs` measures the difference.
