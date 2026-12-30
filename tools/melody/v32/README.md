# v32: levels learned from human charts
Six freely available songs with human charts were used: Springtime, Goin' Under and MechaTribe Assault (StepMania 5.0.9), Bang Bang Mystery Man, Defy The Machine and This Week I've Been... (Frets on Fire 1.2.451). They are not stored here.
1. The v31 method charted all six from the audio alone, sealed with checksums, before any real chart was opened.
2. Four were compared (`human.py` reads the charts, `cmpref.py`, `learn.py`, `fit.py`). People vary how busy bars are, rarely repeat a bar exactly, run across the lanes, use few doubles and more holds.
3. `groove.js` was rebuilt from that and sealed. Only then were the last two songs (MechaTribe, This Week I've Been...) opened: 6 of their 8 charts matched better than before, the two easiest slightly worse (`final.py`).
Those two are now seen, so a new fair test needs new songs. Weak spot left: too few holds on Hard and Expert.
Rebuild: `mk.js` for each song, then `charts30.py`.
