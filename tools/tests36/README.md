v36: adding in bulk (zip, folder, any number of files), preview from the list, slide to delete.
- `openZip` and `addFiles` in `src/1-core.js`. A song is skipped when the file (name and size) or the same title and artist is there. Songs deleted on purpose are remembered in the store key `gone` and left out of bulk adds.
- `listen.js` is a worker: added songs are analysed beside the page. Songs with a ready-made map skip that. Adding and listening wait while a level is played.
- `bulk36.mjs` needs `/tmp/z/all.zip` with 200 songs, `touch36.mjs` sends real touch events, `t4b.mjs vNN port` updates from an old build.
