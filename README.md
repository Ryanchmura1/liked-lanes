# Liked Lanes: setup (about 10 minutes, once)

A 4-lane rhythm game for your iPhone. Each level is built from one of your recently liked Spotify songs. The song plays in the Spotify app; you tap the lanes in Safari.

## What you need
- Spotify **Premium** (Spotify only lets hobby apps control playback for Premium owners).
- The Spotify app on your iPhone.
- A free GitHub account (you already have GitHub Desktop).

## 1. Put the game online (GitHub Pages, free)
1. On github.com, create a **public** repository named `liked-lanes`.
2. On the empty repo page, click **uploading an existing file** and drag in every file from the `liked-lanes` zip (index.html, app.js, style.css, manifest.json, the three icons). Commit.
3. Repo **Settings → Pages**: Source "Deploy from a branch", branch `main`, folder `/ (root)`. Save.
4. After a minute your game is at `https://YOUR-USERNAME.github.io/liked-lanes/`.

## 2. Make a Spotify developer app
1. Go to https://developer.spotify.com/dashboard and log in, then **Create app**.
2. Name/description: anything. Redirect URI: `https://YOUR-USERNAME.github.io/liked-lanes/` (exactly, with the trailing slash; the game's setup screen shows the exact one with a Copy button).
3. Under "Which API/SDKs are you planning to use", tick **Web API**. Save.
4. Open the app's **Settings** and copy the **Client ID**.
5. If login later says your account isn't registered, add your Spotify email under the app's **User Management**.

## 3. Play
1. Open the game URL in **Safari** on your iPhone, paste the Client ID, tap **Connect Spotify**.
2. Open the Spotify app once and play any song for a second (so Spotify lists your phone as a speaker), then come back.
3. Pick a difficulty and tap a liked song. It starts playing in Spotify.
4. When the beat kicks in, **tap anywhere along with it 6 times**. The notes lock to your rhythm and start falling.
5. Tap the lane when a gem hits its ring. Long gems: hold until the tail ends.

Optional: Share → **Add to Home Screen** for a full-screen icon. If signing in from the home-screen icon doesn't work, sign in and play from Safari instead (iOS keeps home-screen apps' storage separate).

## How levels are made
Spotify stopped giving apps tempo/beat data in 2024, so the game looks up each song's tempo by its ISRC code on Deezer's free public API and uses your tap-along to lock the exact beat position. Note patterns are generated from the track id (same song = same level), with verse/chorus-style sections that get busier and calmer. While you play, it keeps nudging the grid toward your hits to absorb Spotify's timing drift.

## Tuning
Settings on the song list: **Timing offset** (raise it if notes feel early; Bluetooth headphones often need about +150 ms) and optional tap sounds.
Desktop testing: D F J K keys.
