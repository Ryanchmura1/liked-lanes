# TapTap v30: how it is put together
- `src/1..4-*.js` joined = `app.js` (build.sh). `world.js` draws, `groove.js` makes beat maps, `index.src.html` is the page (build.sh fills in the arcade parts). build.sh has this machine's paths in it.
- `art/world.bin`: `kit.js` + `mods.js` (places, 12 m each) + `bake.js` (light per vertex). Run `node bake.js 48` (needs three@0.128, three-mesh-bvh@0.5.0).
- `art/surf-*.webp`: `glbtex.py` + `bake.py`. Brick, concrete, plaster, stone, wood and mosaic are Poly Haven scans (CC0), taken from the npm package fitout-assets; steel, asphalt and grime are made in bake.py. Fonts: Anton, Barlow (OFL).
- Beat maps: `tools/melody/v30`: slots.py (stems -> 16ths), feat.py, mk.js (groove.js in node), charts30.py -> charts-30.json. Weights come from Ryan's take.
- `tools/tests30`: t3 plays with timing noise, t4 updates a v24 install and tries every screen, t5 speed governor, t6 checks all 58 maps.

## v31: tap notes in the v30 places
Enemies, guns, armor and walls are gone (v30 is the previous commit). `world.js` has a second small scene, the track: dark glass, three lanes, notes, landing rings, hit effects, with its own projection (`TRK`, `resize()` sets where the strike line is). `src/2-ride.js` is tap and hold only. `groove.js` no longer makes walls, so those beats have notes again. Tests: `tools/tests31` (t3b plays with timing noise, t4b updates from v30 or v24, t5 speed governor, t6 all 58 maps, s31 pictures).
