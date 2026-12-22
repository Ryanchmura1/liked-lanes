# Liked Lanes

A thumb-tapping rhythm game for iPhone. Every level is built from one of your own music files: the game listens to the whole song silently on your device, finds the beat and the hits, and plays the song itself so the notes stay locked to it.

Play: https://ryanchmura1.github.io/liked-lanes/

## Add your songs
1. Get the songs onto your iPhone: AirDrop them from your Mac (they land in Files > Downloads), or put the folder in iCloud Drive.
2. Open the game, tap **Add songs**, open the folder, tap **Select**, **Select All**, **Open**.
3. Levels build silently, one song at a time. Rows turn on as each is ready.

On a computer you can also pick a whole folder or drag songs onto the window.

Songs stay in the browser's storage on that device (IndexedDB). Nothing is uploaded, and no music is kept in this repository. Safari and a home-screen icon keep separate storage, so add songs in the one you play from.

## How levels are made
`analysis.js`: short-time FFT, spectral-flux onsets, tempo by autocorrelation, then a beat grid that follows the song through its whole length. Notes are picked from the real hits, busier where the music is louder, with lanes from pitch and brightness and holds on sustained sounds. Every difficulty has 3 lanes; Hard and Expert add more notes, Expert catching nearly every hit down to 16ths.

## Tuning
Settings: **Timing offset** (raise it if notes feel early; Bluetooth headphones often need about +150 ms) and tap sounds. Desktop testing: F J K.

## Melody levels
`charts.json` holds levels transcribed ahead of time from the separated vocals and lead instruments of Ryan's songs (see `tools/melody`). A song that matches one always plays it instead of the automatic level, including songs added earlier; the list marks it "Melody".

## Record a track
"Write the track yourself" plays a song with no notes and saves what you tap (`Recorder` in app.js). **Copy my take** gives a text code; `tools/melody/take.py` turns it back into timed taps on the same time base as `charts.json`.

## Ready-made levels
`levels.json` holds levels already built for Ryan's songs: notes and timing only, no audio. A file added on a new device that matches one (same file name and size, or same title and artist) is playable at once instead of being built. To regenerate it after a change to the level format (`LV` in app.js): serve this folder locally and run `node tools/build-levels.mjs <folder of songs>`.
