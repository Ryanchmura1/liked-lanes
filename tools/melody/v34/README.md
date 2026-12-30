# v34: fewer empty stretches
- `fill()` in `groove.js` adds notes only inside holes, only on hits that are in the recording. Easy, Normal and Hard keep every v33 note in all songs but "ghost". Expert's extras are chosen again.
- "ghost" changes tempo three times (117.2, 180, 178.6, 117.2). `ghostmap.py` gives it a beat map (`beats50.json`), then run `addhits.py 50`. `drift.py` found no other song that needs one.
- `gaps.py` lists the holes that still have hits in them, `filled.py` compares two versions, `remake.sh` rebuilds all songs.
- Holes with hits, all songs, v33 to v34 in seconds: easy 160 to 47, normal 258 to 53, hard 471 to 106, expert 519 to 142.
