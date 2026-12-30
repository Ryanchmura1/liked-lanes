# v33: Expert
- Expert = Hard's notes, unchanged, plus extras (`detail()` in `groove.js`). An extra is only allowed on a real hit in the recording, at the time that hit sounds. Easy, Normal and Hard are the same as v32 (`same.py`).
- `hits.py` finds the hits per instrument, `addhits.py` adds them to the song data. Songs added on the phone get theirs in `hear()`.
- `learn33.py` learns which hits a person would add from six songs with human charts. `extra.py` and `audit.py` measure it. Extras on a clear hit: 99.7% (v32: 93.6%). Extras a person also plays: 72.5% (v32: 67.5%, each song judged by the other five). Overall match with human charts is about the same: .712 (v32: .718).
- Tried and dropped: following one instrument completely (match fell to .517).
