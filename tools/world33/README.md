# v33: 25 worlds
- `build.sh` joins `places.js` (what each world is made of) and `world.js` (how it is drawn) into `world-33.js`.
- `places.js`: `ENV` has one entry per world: `rooms`, moving pieces (`act`), `road` = [curve, hills, lean, speed], weather (`air`), `sun`, `sky`, `fog`, `arch`. Every world needs `air`, use a count of 0 for none.
- A song's world is in `charts-33.json` (`env`, from `tools/melody/v33/env33.json`). Other songs get one from title and artist.
- `tex33.py` makes `art/tiles-33.png` and `art/sky-33.png` from the v32 pictures, which are in the git history.
- `tools/tests33/perfw.mjs` times every world: 4 to 6 ms a frame on a software renderer, v32 took 4 to 5.
