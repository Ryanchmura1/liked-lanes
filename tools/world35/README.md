# v35: graphics, black and white menus, deleting songs, built-in songs
- `world.js`: sun shadow map, mirror pass at half size for wet floors, 4x smoothed scene, bloom, then one last step per art style. Dots stays pixelated on purpose. `tex35.py` draws `art/fine-35.webp` (all looks but dots).
- Speed guard: `TIERS` in `world.js` (sharpness, effects), remembered in `ll_tier35`; pixel ratio is capped at 1.8. On a software renderer it is much slower than v34; not measured on a real phone.
- Menus: one variable font (Archivo), only black, white and greys. Covers and the picture behind the menus are shown in grey.
- Deleting: `deleteSongs`, `undoDelete`, `emptyBin` in `src/1-core.js`. Files go after 8 seconds or at the next start.
- Built-in songs: `songs/*.mp3`, five originals made for the No Notes game (see `tools/melody/v35`). Entries with `own` in `charts-35.json`. Downloaded when first played, then kept in IndexedDB. The store key `own` lists what was offered, so a deleted one stays away. Keep `songs/` out of the service worker's precache. No song added by a player may ever ship.
- Tests: `tools/tests35` (`own35.mjs` built-in songs, `slow35.mjs` speed guard and deleting, `t4b.mjs vNN port` updating from an old build).
