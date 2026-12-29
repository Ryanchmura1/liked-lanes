# TapTap v30: how it is put together
- `src/1..4-*.js` joined = `app.js` (build.sh). `world.js` draws, `groove.js` makes beat maps, `index.src.html` is the page (build.sh fills in the arcade parts). build.sh has this machine's paths in it.
- `art/world.bin`: `kit.js` + `mods.js` (places, 12 m each) + `bake.js` (light per vertex). Run `node bake.js 48` (needs three@0.128, three-mesh-bvh@0.5.0).
- `art/surf-*.webp`: `glbtex.py` + `bake.py`. Brick, concrete, plaster, stone, wood and mosaic are Poly Haven scans (CC0), taken from the npm package fitout-assets; steel, asphalt and grime are made in bake.py. Fonts: Anton, Barlow (OFL).
- Beat maps: `tools/melody/v30`: slots.py (stems -> 16ths), feat.py, mk.js (groove.js in node), charts30.py -> charts-30.json. Weights come from Ryan's take.
- `tools/tests30`: t3 plays with timing noise, t4 updates a v24 install and tries every screen, t5 speed governor, t6 checks all 58 maps.
