# The looks (v39)
Seven new looks for the part where notes are played; menus are untouched. `src/2a-looks.js` picks one per song, `src/2-ride.js` talks to them with the same calls as `world.js`.
- hell (Hellforge), chip (Mainframe), slip (Slipstream), tour (Grand Tour), hole (Event Horizon), keys (All Keys), and `mix`, which cuts between all six on the song's sections.
- Order: every look once, then a look and one of the 29 old worlds in turn. Nothing returns until all of its kind were seen (store key `looks39`). Among the unseen, genre tag, the hand-picked `env` in charts-35.json and tempo decide.
- `looks/src/engine.js` three.js 0.188, one renderer on its own canvas `#gl3`; everything is bent along the road in the vertex shader. `kit.js` buttons, notes, `moments()` = where scenes change. `index.js` the class the game uses, speed guard (`ll_tier39`), lost contexts.
- 1 metre of the old game = 4.6 units here. S.s0 is the place on the road, S.beatAt(j) where a beat lies.
- slip: the whole road is laid out before the song, and buildings go only where neither road, camera nor the view between them comes through. `node looks/tools/clear.mjs` checks this on every charted song.
- tour: worlds change exactly on a section start. `land()` is the ground out to the hills, the same sum in JS and GLSL.
- hole: light bending is traced once at load (768x768), only the disc moves live.
- Models: Blender scripts and full-size bakes are in slop-arcade/wip/taptap-looks (shared folder). `looks/tools/pack.mjs` turns glb + exr into art/*.bin, *.webp, *.json with two levels of detail.
- Build: `NM=<folder with esbuild and three> bash looks/build.sh`, then `bash build.sh OUT`. `bash looks/dev.sh /tmp/site` for a local copy. Change the number in the file name (looks-NN.js) and LOOKV with every release; art files that change need new names too.
- Not measured on a real iPhone. Here: 45 to 75 draw calls, 30k to 400k triangles, under 1 ms of JS a frame. If one is slow, start with TIERS in index.js.

## Order and release
- After the first round of all seven, a new look and an old world take turns (`nextLook` in `src/2a-looks.js`).
- Blender scripts: `looks/tools/bl`. Bakes and full-size pictures: project files, `slop-arcade/wip/taptap-looks/source3`.
- `tools/fall.mjs`: no connection falls back to an old world, and the mix through to results. `tools/update.mjs`: a page on the old version moves to this one and keeps its data.
