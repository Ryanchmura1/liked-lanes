/* Liked Lanes: a rhythm game built from your Spotify likes.
   Plain script, no build step. Sections:
   1. helpers + storage     2. Spotify auth/API      3. song clips (Apple previews)
   4. beat-only charts      5. clocks (clip / Spotify / tap-along)
   6. game + input          7. rendering             8. screens / UI wiring
   Audio analysis lives in analysis.js (window.LLAnalysis). */
(() => {
'use strict';

/* ---------- 1. helpers + storage ---------- */
const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('ll_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ll_' + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem('ll_' + k); } catch {} },
};
// EMBED: running inside Claude, where the page can't reach Spotify or Apple.
const EMBED = !!window.LL_EMBED;
const REDIRECT = location.origin + location.pathname.replace(/index\.html$/, '');
const SCOPES = 'user-library-read user-read-playback-state user-modify-playback-state user-read-currently-playing';
const settings = { offset: store.get('offset', 0), hitSounds: store.get('hitSounds', false), learn: store.get('learn', true), theme: store.get('theme', 'midnight'), skin: store.get('skin', 'depth') };
// the 3D stage became the default look in v11: switch everyone over once
// v15: the calmer one-colour Midnight theme became the default; switch everyone once
if (!store.get('midnight', false)) { settings.theme = 'midnight'; store.set('theme', 'midnight'); store.set('midnight', true); }
if (!store.get('stage3d', false)) { settings.skin = 'depth'; store.set('skin', 'depth'); store.set('stage3d', true); }
const DIFF = {
  easy:   { approach: 1500, label: 'Easy',   lanes: 3 },
  normal: { approach: 1250, label: 'Normal', lanes: 3 },
  hard:   { approach: 1050, label: 'Hard',   lanes: 4 },
};
// colour themes; ink is the single colour used by the Pocket LCD style
const THEMES = {
  midnight: { name: 'Midnight', colors: ['#dfe3ff', '#aab4ff', '#7f8cff', '#c4cbff'], ink: '#b8c0ff' },
  neon:   { name: 'Neon',       colors: ['#ff3d7f', '#ffc23d', '#2ee6ff', '#a77bff'], ink: '#ff6fa3' },
  ocean:  { name: 'Ocean',      colors: ['#3df5ff', '#3d9bff', '#8a7bff', '#3dffc2'], ink: '#62d6ff' },
  ember:  { name: 'Ember',      colors: ['#ff5a36', '#ffb02e', '#ff2e63', '#ffd96b'], ink: '#ff8a3d' },
  mono:   { name: 'Mono white', colors: ['#f4f4f4', '#bdbdbd', '#8f8f8f', '#dedede'], ink: '#e8e8e8' },
  ice:    { name: 'Mono blue',  colors: ['#c9e6ff', '#7cbcff', '#3f8cff', '#a6d2ff'], ink: '#8fc8ff' },
  matrix: { name: 'Mono green', colors: ['#b6ffd0', '#5cf08f', '#22b35e', '#8dffb4'], ink: '#7dffa8' },
  amber:  { name: 'Mono amber', colors: ['#ffe0a3', '#ffbe55', '#e08a1e', '#ffd27a'], ink: '#ffb347' },
};
const SKINS = { depth: 'Stage 3D', glow: 'Glow', lcd: 'Pocket LCD' };
const theme = () => THEMES[settings.theme] || THEMES.neon;
const WIN = { perfect: 45, great: 90, good: 140 };   // ms either side
const PTS = { perfect: 300, great: 200, good: 100 };
const LEAD_IN = 2600;                                  // ms of countdown before a clip starts

function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rngFrom(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const median = a => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const artistsOf = tr => tr.artists.map(a => a.name).join(', ');

function dialog(title, text, showSpotifyLink) {
  $('dlgTitle').textContent = title;
  $('dlgText').textContent = text;
  $('dlgLink').classList.toggle('hidden', !showSpotifyLink);
  $('dialog').classList.remove('hidden');
  return new Promise(res => { $('dlgOk').onclick = () => { $('dialog').classList.add('hidden'); res(); }; });
}

/* ---------- 2. Spotify auth + API (PKCE, no server) ----------
   The refresh token is kept in this browser, so you sign in once. It is only
   thrown away if Spotify itself says it is no longer valid. */
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function randomStr(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return b64url(a).slice(0, n); }
const clientId = () => store.get('clientId', '2db5627480fb44c2b27c189919b18070');

async function login() {
  const id = $('clientId').value.trim();
  if (!/^[0-9a-f]{32}$/i.test(id)) { dialog('Check your Client ID', 'It should be 32 letters and numbers, copied from your app on developer.spotify.com.'); return; }
  store.set('clientId', id);
  const verifier = randomStr(64);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = randomStr(16);
  store.set('pkce', { verifier, state });
  const p = new URLSearchParams({ client_id: id, response_type: 'code', redirect_uri: REDIRECT, code_challenge_method: 'S256', code_challenge: challenge, scope: SCOPES, state });
  location.href = 'https://accounts.spotify.com/authorize?' + p;
}

class AuthError extends Error {}
async function tokenRequest(params) {
  let res;
  try { res = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params) }); }
  catch { throw new Error('No connection to Spotify'); }
  if (res.status === 400 || res.status === 401) throw new AuthError('Spotify sign-in expired');
  if (!res.ok) throw new Error('Spotify sign-in failed (' + res.status + ')');
  const j = await res.json();
  const old = store.get('tok', {});
  store.set('tok', { access: j.access_token, refresh: j.refresh_token || old.refresh, exp: Date.now() + (j.expires_in - 120) * 1000 });
}

async function handleRedirect() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return;
  history.replaceState(null, '', location.pathname);
  const pk = store.get('pkce');
  store.del('pkce');
  if (q.has('error')) { await dialog('Spotify said no', 'Login was cancelled or refused: ' + q.get('error')); return; }
  if (!pk || pk.state !== q.get('state')) { await dialog('Login expired', 'Please tap Connect Spotify again.'); return; }
  try { await tokenRequest({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: REDIRECT, client_id: clientId(), code_verifier: pk.verifier }); }
  catch (e) { await dialog('Login failed', e.message + '. Check the Redirect URI in your Spotify app matches exactly.'); }
}

let refreshing = null;
async function getToken() {
  const t = store.get('tok');
  if (!t) return null;
  if (Date.now() < t.exp) return t.access;
  if (!refreshing) refreshing = tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: clientId() })
    .catch(e => { if (e instanceof AuthError) store.del('tok'); throw e; })
    .finally(() => { refreshing = null; });
  try { await refreshing; } catch (e) { if (e instanceof AuthError) return null; throw e; }
  return store.get('tok').access;
}

async function api(path, opts = {}) {
  const token = await getToken();
  if (!token) { showScreen('setup'); throw new Error('Not signed in'); }
  const res = await fetch('https://api.spotify.com/v1' + path, { ...opts, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' } });
  if (res.status === 401) { const t = store.get('tok'); if (t) { t.exp = 0; store.set('tok', t); } }
  return res;
}
async function apiJson(path) { const r = await api(path); if (r.status === 204) return null; if (!r.ok) throw new Error('Spotify error ' + r.status); return r.json(); }

/* ---------- 3. song clips: Apple's free 30-second previews ----------
   Spotify doesn't let apps read its audio, so each song is matched to its
   iTunes preview by title, artist and length. The clip is analyzed in the
   browser and played by the game itself, so notes and music line up exactly. */
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\(.*?\)|\[.*?\]|\s-\s.*$|feat\..*$/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
function lev(a, b) { const m = a.length, n = b.length; if (!m || !n) return m || n; let prev = Array.from({ length: n + 1 }, (_, i) => i); for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; } return prev[n]; }
// 0..1: how well query q matches text, word by word, tolerating typos
function fuzzy(q, text) {
  const qw = norm(q).split(' ').filter(Boolean), tw = norm(text).split(' ').filter(Boolean);
  if (!qw.length || !tw.length) return 0;
  let sc = 0;
  for (const w of qw) { let b = 0; for (const t of tw) { const d = t.startsWith(w) ? 0 : lev(w, t.slice(0, Math.max(w.length, 1) + 1)); b = Math.max(b, 1 - d / Math.max(w.length, 3)); } sc += Math.max(0, b); }
  return sc / qw.length;
}

const clipCache = store.get('clips', {});   // spotify id -> { url, at } or { none: true, at }
let lastItunes = 0;
async function itunesSearch(term) {
  // Apple allows roughly 20 searches a minute; space them out
  const wait = lastItunes + 1500 - Date.now();
  if (wait > 0) await sleep(wait);
  lastItunes = Date.now();
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch('https://itunes.apple.com/search?entity=song&limit=10&term=' + encodeURIComponent(term));
      if (r.ok) return (await r.json()).results || [];
      if (r.status === 403 || r.status === 429) { await sleep(8000 * (attempt + 1)); continue; }
      return [];
    } catch { await sleep(3000); }
  }
  return [];
}
async function findClip(tr) {
  const c = clipCache[tr.id];
  if (c && (c.url || Date.now() - c.at < 3 * 864e5)) return c.url || null;
  const name = norm(tr.name), artist = tr.artists[0] ? tr.artists[0].name : '';
  const results = await itunesSearch(name + ' ' + norm(artist));
  let best = null, bs = 0;
  for (const r of results) {
    if (!r.previewUrl || !/^https:\/\//.test(r.previewUrl)) continue;
    let s = 0.6 * fuzzy(name, r.trackName || '') + 0.4 * fuzzy(artist, r.artistName || '');
    if (r.trackTimeMillis && tr.duration_ms) s -= Math.min(0.3, Math.abs(r.trackTimeMillis - tr.duration_ms) / 60000);
    if (s > bs) { bs = s; best = r; }
  }
  clipCache[tr.id] = best && bs >= 0.72 ? { url: best.previewUrl, at: Date.now() } : { none: true, at: Date.now() };
  store.set('clips', clipCache);
  return clipCache[tr.id].url || null;
}
const hasClip = tr => !!(clipCache[tr.id] && clipCache[tr.id].url);

// download + decode + analyze, remembered for this session
const loaded = new Map();
async function loadClip(tr) {
  if (loaded.has(tr.id)) return loaded.get(tr.id);
  const url = tr.clipBuffer ? null : await findClip(tr);
  if (!url && !tr.clipBuffer) throw new Error('No audio clip found for this song');
  const c = audioCtx();
  let playBuf, anBuf;
  if (tr.clipBuffer) { playBuf = tr.clipBuffer; anBuf = tr.clipBuffer; }
  else {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Could not download the clip (' + res.status + ')');
    const bytes = await res.arrayBuffer();
    [playBuf, anBuf] = await Promise.all([
      new Promise((ok, no) => { const p = c.decodeAudioData(bytes.slice(0), ok, no); if (p && p.then) p.then(ok, no); }),
      LLAnalysis.decode(bytes.slice(0)),
    ]);
  }
  const an = LLAnalysis.analyze(anBuf);
  const out = { buffer: playBuf, an };
  loaded.set(tr.id, out);
  if (tr.id !== 'demo' && !tr.clipBuffer && !quick.has(tr.id)) saveQuick(tr.id, an).catch(() => {});
  else { const bpm = store.get('bpm', {}); bpm[tr.id] = Math.round(an.bpm); store.set('bpm', bpm); }
  return out;
}

/* ---------- 3b. full-song levels from Listen mode, kept in IndexedDB ---------- */
const idb = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((ok, no) => { const r = indexedDB.open('liked-lanes', 1); r.onupgradeneeded = () => r.result.createObjectStore('levels'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
  const run = (mode, fn) => open().then(db => new Promise((ok, no) => { const tx = db.transaction('levels', mode); const req = fn(tx.objectStore('levels')); tx.oncomplete = () => ok(req && req.result); tx.onerror = () => no(tx.error); }));
  return { get: k => run('readonly', st => st.get(k)).catch(() => null), set: (k, v) => run('readwrite', st => st.put(v, k)), del: k => run('readwrite', st => st.delete(k)) };
})();
let listened = new Set(store.get('listened', []));
const fileIds = new Set(store.get('files', []));
const markListened = (id, on) => { if (on) listened.add(id); else listened.delete(id); store.set('listened', [...listened]); };

/* ---------- 4. beat-only charts (full-song and tap-along modes) ---------- */
const RHYTHMS = {
  easy: [[[0, 2], [0], [0, 2, 3]], [[0, 1, 2, 3], [0, 2, 3], [0, 1, 2]], [[0, 1, 2, 3], [0, 1, 2, 3], [0, 1, 2, 2.5, 3]]],
  normal: [[[0, 2], [0, 1, 2, 3], [0, 2, 3]], [[0, 1, 2, 3], [0, 1, 1.5, 2, 3], [0, 0.5, 1, 2, 3], [0, 1, 2, 2.5, 3]], [[0, 0.5, 1, 1.5, 2, 3], [0, 0.5, 1, 2, 2.5, 3, 3.5], [0, 1, 1.5, 2, 2.5, 3]]],
  hard: [[[0, 1, 2, 3], [0, 1, 1.5, 2, 3], [0, 0.5, 1, 2, 3]], [[0, 0.5, 1, 1.5, 2, 3], [0, 0.5, 1, 2, 2.5, 3, 3.5], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]], [[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], [0, 0.25, 0.5, 1, 1.5, 2, 2.25, 2.5, 3, 3.5], [0, 0.5, 0.75, 1, 1.5, 2, 2.5, 2.75, 3, 3.5]]],
};
function genChart(seed, diff, startBeat, endBeat, lanes) {
  const r = rngFrom(hashStr(seed + '|' + diff));
  const notes = []; let lastLane = 1, lastBeat = -9, sec = 0; const busy = {};
  for (let bar0 = startBeat; bar0 + 4 <= endBeat; bar0 += 16, sec++) {
    const inten = sec === 0 ? 0 : (sec % 4 === 3 || (sec % 4 === 0 && sec > 3)) ? 2 : (r() < 0.15 ? 0 : 1);
    let step = 0;
    for (let ph = 0; ph < 2; ph++) {
      const rhythm = pick(r, RHYTHMS[diff][inten]);
      for (let b = 0; b < 2; b++) {
        const barStart = bar0 + ph * 8 + b * 4;
        if (barStart + 4 > endBeat) break;
        let beats = rhythm.slice(), holdAt = -1;
        if (ph === 1 && b === 1 && r() < 0.35) { holdAt = 2; beats = beats.filter(x => x < 2).concat(2); }
        for (const off of beats) {
          if (holdAt >= 0 && off > holdAt) continue;
          const beat = barStart + off;
          let lane = [0, 1, 2, 1, 0, 2, 1, 2][step++ % 8] % lanes;
          if (r() < 0.3) lane = Math.floor(r() * lanes);
          let tries = 0;
          while (((lane === lastLane && beat - lastBeat < 0.5) || (busy[lane] || -1) >= beat) && tries++ < 6) lane = (lane + 1) % lanes;
          const len = off === holdAt ? 1.5 : 0;
          notes.push({ beat, lane, len }); if (len) busy[lane] = beat + len;
          lastLane = lane; lastBeat = beat;
        }
      }
    }
  }
  return notes.filter(n => n.beat + n.len < endBeat);
}

/* ---------- 5. clocks: song position in ms ---------- */
let actx;
function audioCtx() {
  if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
  if (actx.state === 'suspended') actx.resume();
  return actx;
}
function setAudioSession(type) { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch {} }

// Clip: the game plays the analyzed audio itself, so time comes from the audio clock.
class ClipClock {
  constructor(buffer) { this.buffer = buffer; this.locked = true; this.ended = false; this.paused = false; }
  outLat() { return ((actx.outputLatency || 0) + (actx.baseLatency || 0)) * 1000; }
  now() { return this.paused ? this.pausedAt : (actx.currentTime - this.t0) * 1000 - this.outLat(); }
  async start() {
    setAudioSession('playback');
    const c = audioCtx();
    this.gain = c.createGain(); this.gain.connect(c.destination);
    this.src = c.createBufferSource(); this.src.buffer = this.buffer; this.src.connect(this.gain);
    this.t0 = c.currentTime + LEAD_IN / 1000;
    this.src.start(this.t0);
    this.src.onended = () => { this.ended = true; };
    return true;
  }
  pause() { this.pausedAt = this.now(); this.paused = true; actx.suspend(); }
  resume() { actx.resume(); this.paused = false; }
  stop() {
    if (!this.src) return;
    try { const t = actx.currentTime; this.gain.gain.setValueAtTime(this.gain.gain.value, t); this.gain.gain.linearRampToValueAtTime(0, t + 0.4); this.src.stop(t + 0.45); } catch {}
    this.src = null;
    if (actx.state === 'suspended') actx.resume();
  }
  lock() {}
}

// Full song: playback happens in the Spotify app; position is estimated here
// and corrected from /me/player polls.
class SpotifyClock {
  constructor(track, follow, deviceId) { this.track = track; this.follow = follow; this.deviceId = deviceId; this.anchor = 0; this.paused = true; this.pausedAt = 0; this.locked = false; this.bias = 0; this.n = 0; this.stopped = false; this.ended = false; }
  // Start the song on the phone and make sure it really plays before the notes
  // move. If Spotify is asleep, show the wait panel; its button opens this very
  // song in Spotify, and the game takes over as soon as you come back.
  async start() {
    let dev = this.deviceId ? { id: this.deviceId } : pickDevice(await listDevices());
    let ok = dev ? await this.tryPlay(dev) : false;
    if (ok === 'fatal') return false;
    if (!ok) { ok = await this.waitForSpotify(); if (!ok) return false; }
    this.anchor = this.startAt; this.paused = false;
    this.loop();
    return true;
  }
  async tryPlay(dev) {
    const playIt = () => api('/me/player/play?device_id=' + encodeURIComponent(dev.id), { method: 'PUT', body: JSON.stringify({ uris: [this.track.uri], position_ms: 0 }) }).catch(() => ({ ok: false, status: 0 }));
    let r = await playIt();
    if (r.status === 404 || r.status === 502) {   // listed but asleep: hand playback to it, then try again
      try { await api('/me/player', { method: 'PUT', body: JSON.stringify({ device_ids: [dev.id], play: true }) }); } catch {}
      await sleep(700); r = await playIt();
    }
    if (r.status === 403) { await dialog('Could not start the song', 'Spotify only lets apps control playback for Premium accounts. Clip mode works without Premium.'); return 'fatal'; }
    if (!r.ok && r.status !== 202) return false;
    for (let i = 0; i < 10; i++) {             // confirm it is actually playing
      await sleep(500);
      const t0 = performance.now(); let st = null;
      try { const q = await api('/me/player'); if (q.status === 200) st = await q.json(); } catch {}
      if (st && st.is_playing && st.item && st.item.id === this.track.id) { this.startAt = (t0 + performance.now()) / 2 - st.progress_ms; return true; }
      if (i === 4) await playIt();
    }
    return false;
  }
  async waitForSpotify() {
    $('waitLink').href = 'spotify:track:' + this.track.id;
    $('waitDev').classList.remove('hidden');
    let cancelled = false; $('waitCancel').onclick = () => { cancelled = true; };
    try {
      while (!cancelled && !this.stopped) {
        await sleep(1200);
        if (document.hidden || cancelled) continue;
        const d = pickDevice(await listDevices());
        if (!d) continue;
        const ok = await this.tryPlay(d);
        if (ok === 'fatal') return false;
        if (ok) return true;
      }
      return false;
    } finally { $('waitDev').classList.add('hidden'); }
  }
  // Keeping in step with Spotify: poll its position often at first, then every
  // couple of seconds. Each reading is timed by its round trip; slow readings are
  // ignored, the rest are median-filtered, and small differences are eased in
  // (so notes never visibly jump) while big ones (a late start, a seek, a stall)
  // snap at once.
  async loop() { while (!this.stopped) { await this.poll(); await sleep(this.n < 10 ? 700 : 2000); } }
  now() {
    if (this.paused) return this.pausedAt;
    const pn = performance.now();
    if (this.slew && this.lastNow) { const step = Math.min(Math.abs(this.slew), (pn - this.lastNow) * 0.06) * Math.sign(this.slew); this.anchor -= step; this.slew -= step; }
    this.lastNow = pn;
    return pn - this.anchor;
  }
  async poll() {
    const t0 = performance.now(); let s;
    try { const r = await api('/me/player'); if (r.status !== 200) return; s = await r.json(); } catch { return; }
    const t1 = performance.now(), mid = (t0 + t1) / 2, rtt = t1 - t0;
    if (this.stopped) return;
    if (!s.item || s.item.id !== this.track.id) { if (this.n > 2) this.ended = true; return; }
    this.n++;
    if (!s.is_playing) { if (!this.paused) { this.pausedAt = s.progress_ms; this.paused = true; game && game.onExternalPause(); } return; }
    if (this.paused && game && game.state !== 'paused') { this.paused = false; this.slew = 0; this.anchor = mid - s.progress_ms; this.n = 0; this.offs = []; return; }
    const off = s.progress_ms - (mid - this.anchor) - (this.slew || 0);   // + means Spotify is ahead of us
    this.minRtt = Math.min(this.minRtt || 1e9, rtt);
    if (Math.abs(off) > 350) { this.anchor -= off; this.slew = 0; this.offs = []; return; }   // late start, seek or stall
    if (rtt > this.minRtt * 1.8 + 60) return;          // a slow reading can't be trusted
    (this.offs = this.offs || []).push(off); if (this.offs.length > 5) this.offs.shift();
    const m = median(this.offs);
    if (this.follow || !this.locked) { if (Math.abs(m) > 15) { this.slew = (this.slew || 0) + m * (this.offs.length < 3 ? 1 : 0.6); this.offs = this.offs.map(o => o - m); } }
    else if (Math.abs(m - this.bias) > 500) this.anchor -= m - this.bias;
  }
  lock() { this.locked = true; this.bias = 0; }
  async pause() { this.pausedAt = this.now(); this.paused = true; try { await api('/me/player/pause', { method: 'PUT' }); } catch {} }
  async resume() { try { await api('/me/player/play', { method: 'PUT' }); } catch {} this.anchor = performance.now() - this.pausedAt + 150; this.slew = 0; this.offs = []; this.n = 0; this.paused = false; }
  async stop(pauseSpotify) { this.stopped = true; if (pauseSpotify) try { await api('/me/player/pause', { method: 'PUT' }); } catch {} }
}
// Spotify only lists the phone as a speaker while its app is awake, so if
// nothing is there, wait on a panel (with a one-tap Open Spotify) and start
// the song by itself as soon as the phone shows up.
const pickDevice = ds => ds.find(d => d.type === 'Smartphone' && d.is_active) || ds.find(d => d.type === 'Smartphone') || ds.find(d => d.is_active) || ds[0];
async function listDevices() { try { const j = await apiJson('/me/player/devices'); return (j && j.devices) || []; } catch { return []; } }

// Tap-along: you start the song in Spotify yourself; the beat grid comes from your taps.
class ManualClock {
  constructor() { this.locked = false; this.ended = false; this.paused = false; this.pausedAt = 0; }
  now() { return this.paused ? this.pausedAt : performance.now() - this.anchor; }
  async start() { this.anchor = performance.now(); return true; }
  pause() { this.pausedAt = this.now(); this.paused = true; }
  resume() { this.anchor = performance.now() - this.pausedAt; this.paused = false; }
  stop() {}
  lock() { this.locked = true; }
}
function manualTrack(name) {
  const n = (name || '').trim();
  return { id: 'manual:' + (n.toLowerCase() || Date.now()), manual: true, name: n || 'Your Spotify song', artists: [{ name: 'Tap-along mode' }], duration_ms: 6 * 60000, album: { images: [] } };
}

// Demo: a synthesized song rendered offline, then analyzed like any clip.
const DEMO = { id: 'demo', name: 'Neon Drive', artists: [{ name: 'Liked Lanes demo' }], album: { images: [] }, duration_ms: 30000 };
async function renderDemo() {
  if (DEMO.clipBuffer) return;
  const bpm = 122, bars = 15, sr = 44100, len = Math.ceil((bars * 4 * 60 / bpm + 1.5) * sr);
  const oc = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, len, sr);
  const out = oc.createGain(); out.gain.value = 0.55; out.connect(oc.destination);
  scheduleDemoSong(oc, out, 0.05, bpm, bars);
  DEMO.clipBuffer = await new Promise((ok, no) => { oc.oncomplete = e => ok(e.renderedBuffer); const p = oc.startRendering(); if (p && p.then) p.then(ok, no); });
}
function scheduleDemoSong(c, out, t0, bpm, bars) {
  const sp = 60 / bpm;
  const noise = c.createBuffer(1, c.sampleRate * 0.3, c.sampleRate);
  const nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const env = (g, t, a, peak, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
  const kick = t => { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.15); env(g, t, 0.003, 1, 0.25); o.connect(g).connect(out); o.start(t); o.stop(t + 0.3); };
  const hit = (t, hp, vol, d) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = noise; f.type = 'highpass'; f.frequency.value = hp; env(g, t, 0.002, vol, d); s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + d + 0.05); };
  const tone = (t, freq, type, vol, d) => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = freq; env(g, t, 0.01, vol, d); o.connect(g).connect(out); o.start(t); o.stop(t + d + 0.05); };
  const prog = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  const lead = [0, 2, 4, 2, 0, 4, 7, 4];
  for (let bar = 0; bar < bars; bar++) {
    const chorus = bar >= 8, ch = prog[Math.floor(bar / 2) % 4];
    for (let b = 0; b < 4; b++) {
      const t = t0 + (bar * 4 + b) * sp;
      kick(t);
      if (b === 1 || b === 3) hit(t, 1200, 0.5, 0.18);
      hit(t + sp / 2, 7000, chorus ? 0.22 : 0.12, 0.04);
      tone(t, hz(ch[0] - 24), 'sawtooth', 0.16, sp * 0.45);
      if (chorus || bar % 2) tone(t + sp / 2, hz(ch[0] + 12 + lead[(bar * 4 + b) % 8]), 'square', 0.07, sp * (b === 3 ? 0.9 : 0.35));
    }
    ch.forEach(m => tone(t0 + bar * 4 * sp, hz(m), 'triangle', 0.06, sp * 3.8));
  }
}

/* ---------- 6. game ---------- */
const cv = $('cv'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() { DPR = Math.min(window.devicePixelRatio || 1, 3); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * DPR; cv.height = H * DPR; ctx.setTransform(DPR, 0, 0, DPR, 0, 0); }
addEventListener('resize', resize);

let game = null;


function tick(freq) {
  if (!actx) return;
  const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
  o.type = 'triangle'; o.frequency.value = freq; g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
  o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.1);
}

class Game {
  // mode: 'clip' (analyzed audio, played here), 'full' (Spotify playback, beat-only), 'tap' (tap-along)
  constructor(track, diff, mode) {
    this.track = track; this.diff = diff; this.mode = mode; this.cfg = DIFF[diff];
    this.lanes = this.cfg.lanes;
    this.notes = []; this.taps = []; this.state = 'loading';
    this.score = 0; this.combo = 0; this.maxCombo = 0; this.mult = 1;
    this.counts = { perfect: 0, great: 0, good: 0, miss: 0 };
    this.held = new Map(); this.pressed = new Array(this.lanes).fill(0); this.pressAt = new Array(this.lanes).fill(-1e9);
    this.fx = []; this.rings = []; this.judge = null; this.correction = 0;
    this.inApp = mode === 'clip' || mode === 'file';   // audio played by the game itself
    this.sounds = !this.inApp && settings.hitSounds;
    this.period = 0; this.phase = 0; this.energy = null;
  }
  async start() {
    $('songTitle').textContent = this.track.name + ' · ' + artistsOf(this.track);
    showScreen('game'); resize();
    this.raf = requestAnimationFrame(this.frame);
    if (this.mode === 'file') {
      $('loading').classList.remove('hidden'); $('loadText').textContent = 'Loading your song…';
      try {
        const bytes = await this.level.blob.arrayBuffer(), c = audioCtx();
        const buffer = await new Promise((ok, no) => { const p = c.decodeAudioData(bytes, ok, no); if (p && p.then) p.then(ok, no); });
        if (this.state === 'done') return;
        const an = this.level;
        this.period = an.period; this.phase = an.phase; this.bpm = an.bpm; this.energy = null;
        this.notes = LLAnalysis.chart(an, this.diff, 1800).map(n => ({ ...n, state: 0 }));
        this.total = this.notes.length; this.duration = buffer.duration * 1000;
        this.clock = new ClipClock(buffer);
      } catch (e) { $('loading').classList.add('hidden'); await dialog('Couldn\'t load your file', 'Add it again under Exact levels.'); return quit(); }
      $('loading').classList.add('hidden');
      await this.clock.start(); this.state = 'play';
      return;
    }
    if (this.mode === 'clip') {
      $('loading').classList.remove('hidden');
      $('loadText').textContent = 'Listening to the song…';
      try {
        if (this.track.id === 'demo') await renderDemo();
        const { buffer, an } = await loadClip(this.track);
        if (this.state === 'done') return;
        this.period = an.period; this.phase = an.phase; this.energy = an.energy; this.bpm = an.bpm;
        this.notes = LLAnalysis.chart(an, this.diff, 1200).map(n => ({ ...n, state: 0 }));
        this.total = this.notes.length;
        this.duration = an.duration;
        this.clock = new ClipClock(buffer);
      } catch (e) {
        $('loading').classList.add('hidden');
        await dialog('Couldn\'t build this level', e.message + '. Try another song, or Full song mode.');
        return quit();
      }
      $('loading').classList.add('hidden');
      await this.clock.start();
      this.state = 'play';
      return;
    }
    // full song with a level built in Listen mode: no tap-along needed
    if (this.mode === 'full' && this.level) {
      const an = this.level;
      this.period = an.period; this.phase = an.phase; this.energy = null; this.bpm = an.bpm;
      this.notes = LLAnalysis.chart(an, this.diff, 1800).map(n => ({ ...n, state: 0 }));
      this.total = this.notes.length; this.duration = this.track.duration_ms;
      this.clock = new SpotifyClock(this.track, true);
      if (this.sounds) { setAudioSession('ambient'); audioCtx(); }
      const ok = await this.clock.start(); if (!ok) return quit();
      this.state = 'play';
      return;
    }
    // full song without an exact level: read the 30s clip silently, then
    // stretch its patterns across the song once a few taps find the beat
    if (this.mode === 'full') {
      $('loading').classList.remove('hidden'); $('loadText').textContent = 'Reading the song…';
      try { this.auto = (quick.has(this.track.id) && await idb.get(quickKey(this.track.id))) || (await loadClip(this.track)).an; }
      catch (e) { $('loading').classList.add('hidden'); await dialog('Couldn\'t build this level', 'No preview of this song was found to read. Add it from your music files, or use Listen to build it.'); return quit(); }
      $('loading').classList.add('hidden');
      if (this.state === 'done') return;
      // straight into the song: the tempo is known; where the beat falls is learned
      // from the first few notes you hit, so there is no tapping screen
      const an = this.auto, P = an.period;
      this.period = P; this.phase = 0; this.bpm = an.bpm; this.energy = null; this.duration = this.track.duration_ms;
      const first = Math.ceil((this.cfg.approach + 1200) / P), warm = 12, end = Math.floor((this.duration - 2500) / P);
      const warmNotes = []; for (let b = first; b < first + warm; b++) warmNotes.push({ beat: b, lane: [1, 0, 1, 2, 1, 2, 1, 0][(b - first) % 8] % this.lanes, len: 0 });
      const rest = LLAnalysis.stretch(an, this.diff, this.duration, this.lanes).filter(n => n.beat >= first + warm + 1 && n.beat + n.len < end);
      this.notes = [...warmNotes, ...rest].map(n => ({ time: n.beat * P, len: n.len * P, lane: n.lane, state: 0 }));
      this.total = this.notes.length;
      this.clock = new SpotifyClock(this.track, true);
      if (this.sounds) { setAudioSession('ambient'); audioCtx(); }
      this.startSync();
      const ok = await this.clock.start(); if (!ok) return quit();
      this.state = 'play';
      startLearning(this);
      return;
    }
    // beat-only modes need the tap-along lock
    this.clock = this.mode === 'tap' ? new ManualClock() : new SpotifyClock(this.track);
    this.duration = this.track.duration_ms;
    if (this.sounds) { setAudioSession('ambient'); audioCtx(); }
    $('countTitle').textContent = this.mode === 'tap' ? 'Start your song in Spotify' : 'Starting your song…';
    $('countHint').textContent = 'Then tap anywhere on the beat 6 times.';
    $('countin').classList.remove('hidden');
    const bpm = store.get('bpm', {})[this.track.id];
    this.bpm = this.auto ? this.auto.bpm : bpm || 0;
    this.need = this.auto ? 4 : 6;
    $('countHint').textContent = 'Then tap anywhere on the beat ' + this.need + ' times.';
    const ok = await this.clock.start(); if (!ok) return quit();
    $('countTitle').textContent = 'Tap anywhere on the beat';
    this.state = 'countin';
  }
  // auto-sync: the first hits measure how far the beat grid is from the music
  startSync() { this.syncing = true; this.syncErr = []; $('syncTip').classList.remove('hidden'); }
  syncHit(err) {
    const P = this.period; this.syncErr.push(err);
    const e = this.syncErr.slice(-4);
    if (e.length < 3) return;
    // circular mean so -P/2 and +P/2 count as close
    const ang = e.map(x => x / P * 2 * Math.PI), sx = ang.reduce((a, v) => a + Math.cos(v), 0), sy = ang.reduce((a, v) => a + Math.sin(v), 0);
    const R = Math.hypot(sx, sy) / e.length;
    if (R < 0.85) return;                       // taps not consistent yet
    this.correction += Math.atan2(sy, sx) / (2 * Math.PI) * P;
    this.syncing = false; $('syncTip').classList.add('hidden');
    this.judge = { text: 'synced', sub: '', at: performance.now(), lane: -1 };
  }
  t() { return this.clock ? this.clock.now() - settings.offset : -LEAD_IN; }
  noteTime(n) { return n.time + this.correction; }
  // tap-along lock: fit tempo and phase to the player's taps (t: performance.now())
  countTap(t) {
    this.taps.push(t);
    $('ring').classList.remove('pulse'); void $('ring').offsetWidth; $('ring').classList.add('pulse');
    const taps = this.taps.slice(-8);
    if (taps.length < 2) return;
    const iv = taps.slice(1).map((x, i) => x - taps[i]);
    if (iv[iv.length - 1] > 1600) { this.taps = [t]; return; }
    const m = median(iv);
    $('countHint').textContent = `${taps.length}/${this.need} taps · ${Math.round(60000 / m)} BPM`;
    if (taps.length < this.need || iv.some(x => Math.abs(x - m) > m * 0.15)) return;
    let period = m;
    if (this.bpm) {
      const cands = [1, 2, 0.5].map(k => 60000 / (this.bpm * k));
      const best = cands.reduce((a, b) => Math.abs(b - m) < Math.abs(a - m) ? b : a);
      if (Math.abs(best - m) < m * 0.08) period = best;
      else if (this.auto) { this.taps = []; $('countHint').textContent = `That was ${Math.round(60000 / m)} BPM. This song is ${Math.round(this.bpm)}: try again with the kick drum.`; return; }
    } else {
      const n = taps.length, mx = (n - 1) / 2, my = taps.reduce((a, b) => a + b) / n;
      period = taps.reduce((a, x, i) => a + (i - mx) * (x - my), 0) / taps.reduce((a, _, i) => a + (i - mx) ** 2, 0);
    }
    const t0 = taps[0];
    let phase = taps.reduce((a, x) => a + (x - t0 - Math.round((x - t0) / period) * period), 0) / taps.length + t0;
    this.period = period; this.phase = phase; this.correction = 0;
    const last = Math.round((taps[taps.length - 1] - phase) / period);
    // taps are timed on the device clock, so Spotify sync corrections made
    // while tapping don't bend the beat; move the result onto the song clock now
    phase += this.t() - performance.now(); this.phase = phase;
    const startBeat = last + Math.max(4, Math.ceil((this.cfg.approach + 500) / period));
    const endBeat = Math.floor((this.duration - 2500 - phase) / period);
    // a clip's beat is the song's beat; taps at half or double time still line up
    const per = this.auto ? this.auto.period : period, k = period / per;
    const src = this.auto ? LLAnalysis.stretch(this.auto, this.diff, this.duration - phase, this.lanes).map(n => ({ ...n, beat: n.beat / k, len: n.len / k }))
      : genChart(this.track.id, this.diff, startBeat, endBeat, this.lanes);
    this.notes = src.filter(n => n.beat >= startBeat && n.beat + n.len < endBeat)
      .map(n => ({ time: phase + n.beat * period, len: n.len * period, lane: n.lane, state: 0 }));
    this.total = this.notes.length;
    this.clock.lock();
    this.state = 'play';
    $('countin').classList.add('hidden');
  }
  press(lane, id) {
    this.pressed[lane] = 1; this.pressAt[lane] = performance.now();
    if (this.state === 'countin') { this.countTap(performance.now()); return; }
    if (this.state !== 'play') return;
    const now = this.t();
    if (this.syncing) {
      let best = null, bd = 1e9;
      for (const n of this.notes) { if (n.state || n.lane !== lane) continue; const d = now - this.noteTime(n); if (d < -this.period * 0.5) break; if (Math.abs(d) < bd) { bd = Math.abs(d); best = n; } }
      if (!best || bd > this.period * 0.5) return;
      const err = now - this.noteTime(best);
      best.state = 2;
      if (bd <= WIN.good) this.award(bd <= WIN.perfect ? 'perfect' : bd <= WIN.great ? 'great' : 'good', lane, '');
      else this.rings.push({ lane, at: performance.now(), j: 'good' });
      this.syncHit(err);
      return;
    }
    let best = null, bd = 1e9;
    for (const n of this.notes) {
      if (n.state || n.lane !== lane) continue;
      const d = now - this.noteTime(n);
      if (d < -WIN.good) break;
      if (Math.abs(d) < bd) { bd = Math.abs(d); best = n; }
    }
    if (!best || bd > WIN.good) { this.breakCombo('miss', true); return; }   // tapping an empty lane breaks the combo
    const err = now - this.noteTime(best);
    const j = bd <= WIN.perfect ? 'perfect' : bd <= WIN.great ? 'great' : 'good';
    this.award(j, lane, j === 'perfect' ? '' : err < 0 ? 'early' : 'late');
    best.state = best.len ? 1 : 2;
    if (best.len) this.held.set(id, best);
    if (!this.inApp) { const k = this.counts.perfect + this.counts.great + this.counts.good < 24 ? 15 : 8; this.correction += Math.max(-k, Math.min(k, err * 0.15)); }
    if (this.sounds) tick(j === 'perfect' ? 880 : 660);
  }
  release(id, lane) {
    this.pressed[lane] = 0;
    const n = this.held.get(id); if (!n) return;
    this.held.delete(id);
    if (n.state !== 1) return;
    if (this.t() < this.noteTime(n) + n.len - WIN.great) { n.state = 2; this.breakCombo('hold broken'); }
  }
  award(j, lane, sub) {
    this.counts[j]++; this.combo++; this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.mult = Math.min(4, 1 + Math.floor(this.combo / 10));
    this.score += PTS[j] * this.mult;
    this.judge = { text: j, sub, at: performance.now(), lane };
    this.rings.push({ lane, at: performance.now(), j });
    const n = j === 'perfect' ? 16 : 9;
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = 2 + Math.random() * 5; this.fx.push({ lane, x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, life: 1 }); }
  }
  breakCombo(text, stray) { if (!stray) this.counts.miss++; this.combo = 0; this.mult = 1; this.judge = { text: text || 'miss', at: performance.now(), lane: -1 }; }
  onExternalPause() {
    // if Spotify stopped right after the mic opened, this phone won't play and record at once:
    // give up listening for good, and carry on with the song
    if (this.learning && performance.now() - this.learning.t0 < 6000) { stopLearning(this, false); store.set('micBlocked', true); this.clock.resume(); return; }
    if (this.state === 'play' || this.state === 'countin') this.pause(true);
  }
  async pause(external) {
    if (!['play', 'countin'].includes(this.state)) return;
    this.prevState = this.state; this.state = 'paused';
    if (this.learning) stopLearning(this, false);      // a pause breaks the recording's timeline
    if (!external && this.clock) await this.clock.pause();
    $('pauseMenu').classList.remove('hidden');
  }
  async resume() { $('pauseMenu').classList.add('hidden'); if (this.clock) await this.clock.resume(); this.state = this.prevState; }
  async finish() {
    if (this.state === 'done') return;
    $('syncTip').classList.add('hidden');
    this.state = 'done';
    cancelAnimationFrame(this.raf);
    const learnt = this.learning ? stopLearning(this, true) : null;
    if (this.clock) await this.clock.stop(true);
    showResults(this);
    if (learnt) learnt.then(ok => { if (ok) $('resBest').textContent += ' Exact level saved: next time every note follows the real song.'; });
  }
  destroy(pauseSpotify = true) { if (this.learning) stopLearning(this, false); $('syncTip').classList.add('hidden'); this.state = 'done'; cancelAnimationFrame(this.raf); if (this.clock) this.clock.stop(pauseSpotify); $('loading').classList.add('hidden'); }

  frame = () => {
    if (this.state === 'done') return;
    this.raf = requestAnimationFrame(this.frame);
    const now = this.t();
    if (this.state === 'play') {
      for (const n of this.notes) {
        const tt = this.noteTime(n);
        if (tt - now > WIN.good) break;
        if (this.syncing) { if (n.state === 0 && now - tt > this.period * 0.5) { n.state = 2; this.total--; n.skip = true; } continue; }
        if (n.state === 0 && now - tt > WIN.good) { n.state = 2; this.breakCombo(); }
        if (n.state === 1 && now >= tt + n.len) { n.state = 2; this.score += 100 * this.mult; this.combo++; this.maxCombo = Math.max(this.maxCombo, this.combo); this.rings.push({ lane: n.lane, at: performance.now(), j: 'perfect' }); }
      }
      const last = this.notes[this.notes.length - 1];
      if ((last && now > this.noteTime(last) + last.len + 1800) || (this.duration && now > this.duration - 300) || (this.clock && this.clock.ended)) this.finish();
    }
    $('progress').firstChild.style.width = this.duration ? Math.max(0, Math.min(100, 100 * now / this.duration)) + '%' : '0';
    $('score').textContent = this.score.toLocaleString();
    draw(this, now);
  };
}

/* ---------- 7. rendering ----------
   Straight lanes for thumbs: glowing orbs drop toward big tap pads at the
   bottom. The pads breathe with the beat and the whole field brightens with
   the music's loudness. */
function draw(gm, now) { LLRender.draw(ctx, W, H, gm, now, theme(), settings.skin); }

// input: each touch picks the lane under it
const touchLane = new Map();
function laneAt(clientX) {
  const g = LLRender.geom(W, H, game.lanes), x = clientX - cv.getBoundingClientRect().left;
  return Math.max(0, Math.min(g.lanes - 1, Math.floor((x - g.left) / g.laneW)));
}
cv.addEventListener('pointerdown', e => { e.preventDefault(); if (!game) return; const l = laneAt(e.clientX); touchLane.set(e.pointerId, l); game.press(l, e.pointerId); });
const up = e => { if (!game) return; const l = touchLane.get(e.pointerId); if (l == null) return; touchLane.delete(e.pointerId); game.release(e.pointerId, l); };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
const KEYS = { 3: { f: 0, j: 1, k: 2 }, 4: { d: 0, f: 1, j: 2, k: 3 } };   // desktop testing
addEventListener('keydown', e => { if (!game || e.repeat) return; const l = KEYS[game.lanes][e.key]; if (l != null) game.press(l, 'k' + e.key); });
addEventListener('keyup', e => { if (!game) return; const l = KEYS[game.lanes][e.key]; if (l != null) game.release('k' + e.key, l); });
document.addEventListener('visibilitychange', () => { if (document.hidden && game && game.inApp && game.state === 'play') game.pause(); });

/* ---------- 7b. Level builder (Listen mode) ----------
   Spotify's audio can't be read by apps, so the builder plays each liked song
   through Spotify once (best on a computer or speaker near the phone), listens
   with the microphone, analyzes the recording and saves the full-song level.
   It works through your likes one at a time; rows stay greyed until ready.
   Only the analysis is kept; the recording is thrown away. */
const builder = { running: false, deviceId: store.get('buildDevice', ''), status: {}, cur: null, mic: null, msg: '' };
const fmtT = ms => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

async function refreshDevices() {
  const sel = $('bdDevice'); sel.textContent = '';
  let devs = [];
  try { const j = await apiJson('/me/player/devices'); devs = (j && j.devices) || []; } catch {}
  if (!devs.length) { const o = document.createElement('option'); o.value = ''; o.textContent = 'Open Spotify on your computer or phone first'; sel.appendChild(o); }
  const pref = devs.find(d => d.id === builder.deviceId) || devs.find(d => d.type !== 'Smartphone') || devs[0];
  for (const d of devs) { const o = document.createElement('option'); o.value = d.id; o.textContent = d.name + ' (' + d.type.toLowerCase() + ')'; o.selected = pref && d.id === pref.id; sel.appendChild(o); }
  builder.deviceId = sel.value; store.set('buildDevice', builder.deviceId);
}
async function ensureMic() {
  if (builder.mic) return builder.mic;
  setAudioSession('play-and-record');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const c = audioCtx(), src = c.createMediaStreamSource(stream), proc = c.createScriptProcessor(4096, 1, 1), mute = c.createGain();
  mute.gain.value = 0;
  const step = Math.max(1, Math.floor(c.sampleRate / 22050));
  const mic = builder.mic = { stream, src, proc, mute, step, rate: c.sampleRate / step };
  proc.onaudioprocess = e => {
    const rec = builder.cur; if (!rec || rec.done) return;
    const d = e.inputBuffer.getChannelData(0), out = new Float32Array(Math.floor(d.length / step));
    let e2 = 0;
    for (let i = 0; i < out.length; i++) { let v = 0; for (let k = 0; k < step; k++) v += d[i * step + k]; out[i] = v / step; e2 += out[i] * out[i]; }
    rec.chunks.push(out); rec.n += out.length;
    const lvl = Math.sqrt(e2 / out.length); rec.level = Math.max(rec.level * 0.85, lvl); rec.peak = Math.max(rec.peak, lvl);
    if (!rec.clock.paused) rec.marks.push([rec.clock.now(), rec.n / mic.rate * 1000]);
  };
  src.connect(proc); proc.connect(mute); mute.connect(c.destination);
  return mic;
}
function closeMic() {
  const m = builder.mic; if (!m) return;
  try { m.proc.disconnect(); m.src.disconnect(); m.mute.disconnect(); } catch {}
  m.stream.getTracks().forEach(t => t.stop());
  builder.mic = null; setAudioSession('playback');
}
function setRow(id, st) { builder.status[id] = st; renderBuilder(); renderTracks(); }

// Turn a mic recording into a full-song level. marks pair song time with
// recording time, so the level lands exactly where the music was heard.
async function saveRecording(rec, tr, rate) {
  const all = new Float32Array(rec.n); let o = 0; for (const ch of rec.chunks) { all.set(ch, o); o += ch.length; }
  rec.chunks = [];
  const outLen = Math.floor(all.length / rate * LLAnalysis.SR), x = new Float32Array(outLen), r = rate / LLAnalysis.SR;
  for (let i = 0; i < outLen; i++) { const p = i * r, j = Math.floor(p), f = p - j; x[i] = all[j] * (1 - f) + (all[j + 1] || 0) * f; }
  await sleep(20);
  const an = LLAnalysis.analyzeSamples(x);
  const marks = rec.marks.filter(m => m[1] > 3000);
  const offset = marks.length ? median(marks.map(m => m[0] - m[1])) : 0;
  const level = { v: 1, src: 'mic', bpm: an.bpm, period: an.period, phase: ((an.phase + offset) % an.period + an.period) % an.period, duration: an.duration + offset,
    onsets: an.onsets.map(on => ({ ...on, t: on.t + offset })).filter(on => on.t > 0), at: Date.now() };
  await idb.set(tr.id, level);
  markListened(tr.id, true);
  const bpm = store.get('bpm', {}); bpm[tr.id] = Math.round(an.bpm); store.set('bpm', bpm);
}

// Learn while you play: the song is already coming out of the phone speaker,
// so the mic listens along and the whole song becomes an exact level for next time.
async function startLearning(gm) {
  if (!settings.learn || EMBED || store.get('micBlocked', false) || listened.has(gm.track.id) || builder.running) return;
  try { await ensureMic(); } catch { return; }
  if (game !== gm || gm.state === 'done') { closeMic(); return; }
  const rec = builder.cur = { track: gm.track, chunks: [], n: 0, marks: [], level: 0, peak: 0, done: false, clock: gm.clock, t0: performance.now() };
  gm.learning = rec;
  setTimeout(() => { if (gm.learning === rec && rec.peak < 0.004) stopLearning(gm, false); }, 20000);   // can't hear it (headphones?)
}
function stopLearning(gm, keep) {
  const rec = gm.learning; gm.learning = null; if (!rec) return null;
  rec.done = true; if (builder.cur === rec) builder.cur = null;
  const rate = builder.mic ? builder.mic.rate : 0;
  closeMic();
  const heard = rec.marks.length ? rec.marks[rec.marks.length - 1][0] - rec.marks[0][0] : 0;
  if (!keep || !rate || rec.peak < 0.004 || heard < gm.duration * 0.85) return null;
  return saveRecording(rec, gm.track, rate).then(() => { renderTracks(); return true; }).catch(() => false);
}
async function buildOne(tr) {
  const mic = builder.mic;
  const rec = builder.cur = { track: tr, chunks: [], n: 0, marks: [], level: 0, peak: 0, done: false, clock: new SpotifyClock(tr, true, builder.deviceId) };
  setRow(tr.id, 'building');
  if (!await rec.clock.start()) { rec.done = true; builder.cur = null; setRow(tr.id, 'queued'); return 'stop'; }
  const t0 = performance.now(); let pausedSince = 0, retried = false;
  while (builder.running) {
    await sleep(250);
    const pos = rec.clock.now();
    renderBuilder();
    if (pos >= tr.duration_ms - 1500 || rec.clock.ended) break;
    if (rec.clock.paused) {
      pausedSince = pausedSince || performance.now();
      if (performance.now() - pausedSince > 4000) {
        if (!retried) { retried = true; pausedSince = 0; try { await api('/me/player/play?device_id=' + encodeURIComponent(builder.deviceId), { method: 'PUT' }); } catch {} continue; }
        builder.msg = 'Spotify stopped playing. If you picked this phone, it pauses Spotify when the mic is on: pick your computer or a speaker.';
        rec.done = true; await rec.clock.stop(true); builder.cur = null; setRow(tr.id, 'queued'); return 'stop';
      }
    } else pausedSince = 0;
    if (performance.now() - t0 > 20000 && rec.peak < 0.004) {
      builder.msg = 'The mic can\'t hear the music. Turn the volume up and keep the phone near the speaker.';
      rec.done = true; await rec.clock.stop(true); builder.cur = null; setRow(tr.id, 'queued'); return 'stop';
    }
  }
  rec.done = true;
  await rec.clock.stop(true);
  builder.cur = null;
  if (!builder.running) { setRow(tr.id, 'queued'); return 'stop'; }
  try { await saveRecording(rec, tr, mic.rate); setRow(tr.id, 'ready'); } catch (e) { setRow(tr.id, 'failed'); }
  return 'ok';
}
async function startBuilder() {
  if (builder.running) return;
  if (!builder.deviceId) { await refreshDevices(); if (!builder.deviceId) { dialog('No Spotify speaker found', 'Open Spotify on your computer (best) or this phone and play anything for a second, then tap Start again.', true); return; } }
  try { await ensureMic(); }
  catch { dialog('Microphone needed', 'The builder listens to each song with the microphone. Allow the mic for this site in Safari, then try again.'); return; }
  builder.running = true; builder.msg = '';
  renderBuilder();
  while (builder.running) {
    const next = tracks.find(t => !listened.has(t.id) && builder.status[t.id] !== 'failed');
    if (!next) { builder.msg = 'All your loaded likes are built.'; break; }
    if (await buildOne(next) === 'stop') break;
    if (builder.running) await sleep(1500);
  }
  builder.running = false; closeMic(); renderBuilder();
}
function stopBuilder() { builder.running = false; renderBuilder(); }

// Exact levels from music files the player owns: decoded and analyzed here,
// silently, then matched to a liked song by title and length. Spotify still
// plays the song in the game; only the level is kept.
async function importFiles(files) {
  const note = $('fileNote'), ok = [], miss = [];
  let i = 0;
  for (const f of files) {
    note.textContent = `Reading ${f.name} (${++i} of ${files.length})…`;
    let buf;
    try { buf = await LLAnalysis.decode(await f.arrayBuffer()); } catch { miss.push(f.name + ' (couldn\'t open)'); continue; }
    const durMs = buf.duration * 1000;
    const name = f.name.replace(/\.[^.]+$/, '').replace(/^\d+[\s.\-_]+/, '').replace(/_/g, ' ');
    let best = null, bs = 0;
    for (const tr of [...tracks, ...searchResults]) {
      const sc = fuzzy(tr.name, name), dd = Math.abs(tr.duration_ms - durMs);
      const fit = (sc >= 0.8 && dd < 8000) || (sc >= 0.95 && dd < 30000) ? sc + (dd < 3000 ? 0.3 : 0.1) + 0.05 * fuzzy(artistsOf(tr), name) : 0;
      if (fit > bs) { bs = fit; best = tr; }
    }
    if (!best) { miss.push(f.name + ' (not in your loaded likes)'); continue; }
    await sleep(30);
    try {
      const an = LLAnalysis.analyze(buf);
      await idb.set(fileKey(best.id), f);
      await idb.set(best.id, { v: 1, src: 'file', bpm: an.bpm, period: an.period, phase: an.phase, duration: an.duration, onsets: an.onsets, at: Date.now() });
      markListened(best.id, true); fileIds.add(best.id); store.set('files', [...fileIds]);
      const bpm = store.get('bpm', {}); bpm[best.id] = Math.round(an.bpm); store.set('bpm', bpm);
      ok.push(best.name); renderTracks(); renderBuilder();
    } catch { miss.push(f.name + ' (couldn\'t analyze)'); }
  }
  note.textContent = (ok.length ? `Exact levels ready: ${ok.join(', ')}.` : 'No levels added.') + (miss.length ? ` Skipped: ${miss.join('; ')}.` : '');
}
function renderBuilder() {
  if (!$('builder')) return;
  const ready = tracks.filter(t => listened.has(t.id)).length;
  $('bdCount').textContent = `${ready} of ${tracks.length}`;
  $('bdToggle').textContent = builder.running ? 'Pause' : ready < tracks.length ? 'Start' : 'All built';
  $('bdToggle').disabled = !builder.running && ready >= tracks.length && tracks.length > 0;
  const rec = builder.cur;
  if (rec) {
    const pos = rec.clock.now();
    $('bdNow').textContent = `Listening: ${rec.track.name} · ${fmtT(pos)} / ${fmtT(rec.track.duration_ms)}`;
    $('bdBar').style.width = Math.min(100, pos / rec.track.duration_ms * 100) + '%';
    $('bdMeter').style.width = Math.min(100, rec.level * 900) + '%';
  } else {
    $('bdNow').textContent = builder.msg || (builder.running ? 'Starting the next song…' : 'Keep this screen open and the phone near the speaker.');
    $('bdBar').style.width = '0'; $('bdMeter').style.width = '0';
  }
  $('bdLive').classList.toggle('hidden', !rec);
}

/* ---------- 8. screens ---------- */
const SCREENS = ['setup', 'library', 'game', 'results', 'settings'];
function showScreen(id) { SCREENS.forEach(s => $(s).classList.toggle('hidden', s !== id)); }
function setBg(url) { $('bg').style.backgroundImage = url && /^https:\/\/i\.scdn\.co\//.test(url) ? `url("${url}")` : ''; }

let diff = store.get('diff', 'normal');
let playMode = store.get('playMode2', 'full');
let groupBy = store.get('groupBy', 'recent');
let tracks = [], likesOffset = 0, likesTotal = Infinity, lastPlayed = null, lastMode = 'clip';
const WANT = 20;
const meta = { genre: store.get('genres', {}) };

const BUCKETS = [['Hip-hop & rap', /hip hop|rap|trap|drill|grime/], ['R&B & soul', /r&b|soul|funk/], ['Electronic & dance', /edm|house|techno|electro|dubstep|trance|drum and bass|dnb|bass music|big room/],
  ['Latin', /latin|reggaeton|urbano|salsa|bachata|corrido/], ['Country', /country|americana/], ['Metal & hard rock', /metal|hardcore|punk/], ['Rock', /rock|grunge|emo/],
  ['Indie & alternative', /indie|alternative|alt /], ['Pop', /pop/], ['Jazz & blues', /jazz|blues/]];
function bucket(genres) { const g = (genres || []).join(' | '); if (!g) return null; for (const [name, re] of BUCKETS) if (re.test(g)) return name; return 'Other'; }
function genreOf(tr) { const a = tr.artists[0]; return (a && meta.genre[a.id]) || 'Genre unknown'; }
function tempoOf(tr) { const b = store.get('bpm', {})[tr.id]; if (!b) return 'Tempo found when you play'; return b < 95 ? 'Chill (under 95 BPM)' : b < 125 ? 'Groove (95–125 BPM)' : b < 150 ? 'Fast (125–150 BPM)' : 'Frantic (150+ BPM)'; }

function renderSegs() {
  if ($('builder')) $('builder').classList.toggle('hidden', playMode !== 'full');
  document.querySelectorAll('#groupSeg button').forEach(b => { b.classList.toggle('on', b.dataset.g === groupBy); b.setAttribute('aria-checked', b.dataset.g === groupBy); });
  document.querySelectorAll('#modeSeg button').forEach(b => { b.classList.toggle('on', b.dataset.m === playMode); b.setAttribute('aria-checked', b.dataset.m === playMode); });
  $('modeNote').textContent = playMode === 'clip' ? '30-second clips, played right here, notes built from the real audio.' : 'Plays on Spotify on your phone and syncs as you play. Songs added from your files play right here.';
}

function saveBtn(tr) {
  const b = document.createElement('button'); b.className = 'pill clipbtn save';
  const inLib = tracks.some(t => t.id === tr.id);
  b.textContent = inLib ? '✓ In library' : '+ Library'; b.disabled = inLib;
  b.addEventListener('click', e => { e.stopPropagation(); saveToLibrary(tr); });
  return b;
}
// Tap a cover to hear the song's 30s preview; tap again to pause.
const preview = { audio: null, id: null };
function stopPreview() { if (preview.audio) preview.audio.pause(); preview.id = null; document.querySelectorAll('.thumb.on').forEach(b => { b.classList.remove('on'); b.setAttribute('aria-label', b.dataset.label); }); }
async function togglePreview(tr, btn) {
  if (preview.id === tr.id) { stopPreview(); return; }
  stopPreview();
  preview.id = tr.id; btn.classList.add('on', 'wait'); btn.setAttribute('aria-label', 'Pause preview of ' + tr.name);
  const url = await findClip(tr).catch(() => null);
  btn.classList.remove('wait');
  if (preview.id !== tr.id) return;
  if (!url) { stopPreview(); btn.classList.add('none'); setTimeout(() => btn.classList.remove('none'), 1500); return; }
  if (!preview.audio) { preview.audio = new Audio(); preview.audio.addEventListener('ended', stopPreview); }
  preview.audio.src = url;
  preview.audio.play().catch(stopPreview);
}
function trackRow(tr, best, search) {
  const li = document.createElement('li');
  const img = document.createElement('img');
  const im = tr.album.images; img.alt = ''; img.loading = 'lazy';
  if (im.length) img.src = (im[im.length - 2] || im[0]).url;
  const thumb = document.createElement('button'); thumb.className = 'thumb' + (preview.id === tr.id ? ' on' : '');
  thumb.dataset.label = 'Play preview of ' + tr.name; thumb.setAttribute('aria-label', preview.id === tr.id ? 'Pause preview of ' + tr.name : thumb.dataset.label);
  const pp = document.createElement('span'); pp.className = 'pp'; thumb.append(img, pp);
  thumb.addEventListener('click', e => { e.stopPropagation(); togglePreview(tr, thumb); });
  const t = document.createElement('div'); t.className = 't';
  const n = document.createElement('div'); n.className = 'n'; n.textContent = tr.name;
  const a = document.createElement('div'); a.className = 'a';
  const bpm = store.get('bpm', {})[tr.id];
  a.textContent = artistsOf(tr) + (bpm ? ' · ' + bpm + ' BPM' : '');
  const pills = document.createElement('div'); pills.className = 'pills';
  const st = builder.status[tr.id], exact = listened.has(tr.id);
  const noClip = clipCache[tr.id] && clipCache[tr.id].none && !hasClip(tr);
  if (playMode === 'full' && !exact && !quick.has(tr.id)) {
    li.classList.add('locked');
    const now = prep.cur === tr.id || st === 'building';
    const badge = document.createElement('span'); badge.className = 'badge' + (now ? ' live' : '');
    const queued = prep.queue.some(q => q.id === tr.id);
    badge.textContent = now ? 'Preparing…' : noClip ? 'No preview to read: add your file' : queued ? 'In line…' : 'Not prepared';
    pills.append(badge);
    if (!now && !noClip) {
      const get = document.createElement('button'); get.className = 'pill clipbtn'; get.textContent = queued ? 'Do this next' : 'Get level';
      get.addEventListener('click', e => { e.stopPropagation(); queuePrep([tr], true); });
      pills.append(get);
    }
    if (search) pills.append(saveBtn(tr));
    t.append(n, a, pills); li.append(thumb, t);
    return li;
  }
  if (playMode === 'full' && exact) { const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = fileIds.has(tr.id) ? 'Plays in app' : 'Exact'; n.append(' ', tag); }
  for (const d of ['easy', 'normal', 'hard']) {
    const b = document.createElement('button'); b.className = 'pill ' + d;
    const g = (best[tr.id + '|' + d + '|' + playMode] || {}).grade;
    b.textContent = DIFF[d].label + (g ? ' · ' + g : '');
    b.setAttribute('aria-label', `Play ${tr.name} on ${DIFF[d].label}` + (g ? `, best ${g}` : ''));
    b.addEventListener('click', e => { e.stopPropagation(); play(tr, d); });
    pills.appendChild(b);
  }
  if (search) pills.append(saveBtn(tr));
  t.append(n, a, pills);
  li.append(thumb, t);
  return li;
}
const playable = tr => listened.has(tr.id) || !(clipCache[tr.id] && clipCache[tr.id].none && !hasClip(tr));
function renderList(ul, list, groupFn, search) {
  const best = store.get('best', {});
  list = list.filter(playable);
  ul.textContent = '';
  if (!groupFn) { list.forEach(tr => ul.appendChild(trackRow(tr, best, search))); return; }
  const groups = new Map();
  for (const tr of list) { const k = groupFn(tr); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(tr); }
  for (const [k, arr] of groups) {
    const h = document.createElement('li'); h.className = 'sec'; h.textContent = `${k} · ${arr.length}`;
    ul.appendChild(h);
    arr.forEach(tr => ul.appendChild(trackRow(tr, best)));
  }
}
function renderTracks() {
  renderList($('tracks'), tracks, groupBy === 'genre' ? genreOf : groupBy === 'tempo' ? tempoOf : null);
  if (searchResults.length) renderList($('searchList'), searchResults, null, true);
}

let metaBusy = false;
async function fillGenres() {
  if (metaBusy) return; metaBusy = true;
  try {
    for (const tr of tracks) {
      const a = tr.artists[0];
      if (a && a.id && meta.genre[a.id] === undefined) {
        try { const j = await apiJson('/artists/' + a.id); meta.genre[a.id] = bucket(j && j.genres) || 'Genre unknown'; } catch { meta.genre[a.id] = 'Genre unknown'; }
        store.set('genres', meta.genre);
        if (groupBy === 'genre') renderTracks();
      }
    }
  } finally { metaBusy = false; }
}

// Walk through your likes, newest first, keeping songs that have a playable clip, until there are 20 more.
// Silent preparer: as soon as the likes load, each song's preview is found,
// decoded and analyzed in the background (nothing is played), and the result
// is kept in IndexedDB so the song is ready on every later visit too.
let quick = new Set(store.get('quick', []));
// v16: rebuild every prepared song with the new arranger, and give songs that
// had no preview another try, so nothing old is left over
if (store.get('lvlv', 0) < 2) {
  quick = new Set(); store.set('quick', []);
  for (const k of Object.keys(clipCache)) if (clipCache[k].none) delete clipCache[k];
  store.set('clips', clipCache); store.set('lvlv', 2);
}
const prep = { queue: [], busy: false, cur: null };
const quickKey = id => 'q:' + id, fileKey = id => 'f:' + id;
async function saveQuick(id, an) {
  await idb.set(quickKey(id), { bpm: an.bpm, period: an.period, phase: an.phase, duration: an.duration, onsets: an.onsets });
  quick.add(id); store.set('quick', [...quick]);
  const bpm = store.get('bpm', {}); bpm[id] = Math.round(an.bpm); store.set('bpm', bpm);
}
function queuePrep(list, first) {
  for (const tr of list) {
    if (quick.has(tr.id) || prep.cur === tr.id) continue;
    const i = prep.queue.findIndex(t => t.id === tr.id);
    if (first) { if (i >= 0) prep.queue.splice(i, 1); prep.queue.unshift(tr); } else if (i < 0) prep.queue.push(tr);
  }
  runPrep(); renderTracks();
}
// songs added from search to the in-game library (kept on this device)
let saved = store.get('saved', []);
const slim = tr => ({ id: tr.id, uri: tr.uri, name: tr.name, duration_ms: tr.duration_ms, artists: tr.artists.map(a => ({ id: a.id, name: a.name })), album: { images: (tr.album.images || []).slice(-2) } });
function saveToLibrary(tr) {
  if (saved.some(t => t.id === tr.id)) return;
  saved.unshift(slim(tr)); store.set('saved', saved);
  if (!tracks.some(t => t.id === tr.id)) tracks.unshift(tr);
  queuePrep([tr], true);
}
async function runPrep() {
  if (prep.busy) return; prep.busy = true;
  while (prep.queue.length) {
    const tr = prep.queue.shift();
    if (quick.has(tr.id)) continue;
    prep.cur = tr.id; renderTracks(); renderPrep();
    try {
      const url = await findClip(tr);
      if (url) {
        const res = await fetch(url);
        if (res.ok) { const an = LLAnalysis.analyze(await LLAnalysis.decode(await res.arrayBuffer())); await saveQuick(tr.id, an); }
      }
    } catch {}
    prep.cur = null; renderTracks(); renderPrep();
    await sleep(50);
  }
  prep.busy = false; renderPrep();
}
function renderPrep() {
  if (playMode !== 'full' || !tracks.length) return;
  const ready = tracks.filter(t => quick.has(t.id) || listened.has(t.id)).length;
  const none = tracks.filter(t => !quick.has(t.id) && !listened.has(t.id) && clipCache[t.id] && clipCache[t.id].none).length;
  $('prepBar').classList.toggle('hidden', !prep.busy);
  $('prepBar').firstChild.style.width = (tracks.length ? ready / tracks.length * 100 : 0) + '%';
  $('libStatus').textContent = prep.busy ? `Preparing levels silently… ${ready} of ${tracks.length} ready` : `${ready} of ${tracks.length} songs ready` + (none ? ` (${none} had no preview to read)` : '') + '.';
}
let loadingLikes = false;
async function loadLikes(more) {
  if (loadingLikes) return; loadingLikes = true;
  if (!more) { tracks = saved.slice(); likesOffset = 0; likesTotal = Infinity; }
  const goal = tracks.length + WANT;
  $('moreBtn').classList.add('hidden');
  let skipped = 0;
  try {
    while (tracks.length < goal && likesOffset < likesTotal && likesOffset < 1000) {
      $('libStatus').textContent = `Finding songs with playable audio… ${tracks.length}/${goal}`;
      const j = await apiJson(`/me/tracks?limit=50&offset=${likesOffset}`);
      likesTotal = j.total;
      if (!j.items.length) break;
      for (const it of j.items) {
        if (tracks.length >= goal) break;
        likesOffset++;            // count only what was looked at, so "Load more" carries on from here
        const tr = it.track;
        if (!tr || !tr.id || tr.is_local || tracks.some(t => t.id === tr.id)) continue;
        // only songs that can actually be played: an exact level, a ready level, or a preview to read
        if (listened.has(tr.id) || quick.has(tr.id) || await findClip(tr)) {
          tracks.push(tr); renderTracks();
          $('libStatus').textContent = `Finding songs with playable audio… ${tracks.length}/${goal}`;
        } else skipped++;
      }
      if (j.items.length < 50) break;
      likesOffset = Math.min(likesOffset, likesTotal);
    }
    $('libStatus').textContent = tracks.length
      ? `Your ${tracks.length} most recent likes with playable audio${skipped ? ` (${skipped} skipped: no clip found)` : ''}.`
      : 'No liked songs with clips found. Try search, or Full song mode.';
    $('moreBtn').classList.toggle('hidden', likesOffset >= likesTotal);
    renderTracks();
    renderBuilder();
    fillGenres();
    queuePrep(tracks); renderPrep();
  } catch (e) { $('libStatus').textContent = 'Could not load your likes: ' + e.message; $('moreBtn').classList.remove('hidden'); }
  finally { loadingLikes = false; }
}

// rough search: your likes first (fuzzy), then Spotify's catalogue
let searchResults = [], searchSeq = 0, searchTimer = null;
const label = tr => tr.name + ' ' + tr.artists.map(a => a.name).join(' ');
async function runSearch(q) {
  const seq = ++searchSeq;
  q = q.trim();
  if (q.length < 2) { searchResults = []; $('searchBox').classList.add('hidden'); return; }
  $('searchBox').classList.remove('hidden'); $('searchHead').textContent = 'Searching…';
  const local = tracks.map(tr => ({ tr, s: fuzzy(q, label(tr)) })).filter(x => x.s > 0.6).sort((a, b) => b.s - a.s).map(x => x.tr);
  let remote = [];
  try {
    const j = await apiJson('/search?type=track&limit=10&q=' + encodeURIComponent(q));
    remote = (j && j.tracks && j.tracks.items || []).filter(t => t && t.id);
    if (!remote.length) {
      const words = norm(q).split(' ');
      for (const alt of [words.slice(0, -1).join(' '), ...words.filter(w => w.length > 3)]) {
        if (!alt) continue;
        const k = await apiJson('/search?type=track&limit=10&q=' + encodeURIComponent(alt));
        remote = (k && k.tracks && k.tracks.items || []).filter(t => t && t.id);
        if (remote.length) break;
      }
    }
  } catch (e) { if (seq === searchSeq) $('searchHead').textContent = 'Search failed: ' + e.message; }
  if (seq !== searchSeq) return;
  remote = remote.map((tr, i) => ({ tr, s: fuzzy(q, label(tr)) - i * 0.01 })).sort((a, b) => b.s - a.s).map(x => x.tr);
  const seen = new Set();
  searchResults = [...local, ...remote].filter(t => !seen.has(t.id) && seen.add(t.id)).slice(0, 10);
  const exact = searchResults[0] && fuzzy(q, label(searchResults[0])) > 0.95;
  $('searchHead').textContent = !searchResults.length ? 'Nothing found. Try the artist name too.' : exact ? 'Results' : 'Did you mean one of these?';
  renderList($('searchList'), searchResults, null, true);
}

async function play(track, d, mode) {
  stopPreview();
  if (d) { diff = d; store.set('diff', d); }
  if (builder.running) { stopBuilder(); builder.msg = 'Paused while you play. Tap Start under Exact levels to carry on.'; }
  audioCtx();                       // unlock audio inside the tap
  if (game) game.destroy(false);
  lastPlayed = track;
  lastMode = mode || (track.manual ? 'tap' : track.id === 'demo' ? 'clip' : playMode);
  const im = track.album.images; setBg(im.length ? im[0].url : '');
  let level = null;
  if (lastMode === 'file') lastMode = 'full';
  if (lastMode === 'full') {
    level = listened.has(track.id) ? await idb.get(track.id) : null;
    // a song added from your files plays right here, so the notes are locked to the audio
    if (level && level.src === 'file' && mode !== 'full') { const blob = await idb.get(fileKey(track.id)); if (blob) { lastMode = 'file'; level.blob = blob; } }
  }
  game = new Game(track, diff, lastMode);
  game.level = level;
  touchLane.clear();
  await game.start();
}
function quit() {
  if (game) game.destroy(); game = null;
  ['pauseMenu', 'countin', 'loading'].forEach(id => $(id).classList.add('hidden'));
  setBg('');
  const lib = store.get('tok') && !EMBED;
  showScreen(lib ? 'library' : 'setup'); if (lib) renderTracks();
}

function showResults(gm) {
  const c = gm.counts;
  const judged = c.perfect + c.great + c.good + c.miss || 1;
  const acc = (c.perfect + c.great * 0.7 + c.good * 0.4) / judged;
  const grade = c.miss === 0 && c.great + c.good === 0 && judged > 1 ? 'S+' : acc >= 0.95 ? 'S' : acc >= 0.88 ? 'A' : acc >= 0.78 ? 'B' : acc >= 0.65 ? 'C' : 'D';
  $('grade').textContent = grade;
  $('relisten').classList.toggle('hidden', !['full', 'file'].includes(gm.mode) || !gm.level);
  $('resTitle').textContent = gm.track.name;
  $('resArtist').textContent = artistsOf(gm.track) + ' · ' + DIFF[gm.diff].label + ' · ' + (gm.mode === 'clip' ? 'clip' : gm.mode === 'file' ? 'full song, your file' : gm.mode === 'full' ? 'full song' : 'tap-along');
  const st = [['Score', gm.score.toLocaleString()], ['Accuracy', (acc * 100).toFixed(1) + '%'], ['Max combo', gm.maxCombo], ['Perfect', c.perfect], ['Great', c.great], ['Good', c.good], ['Miss', c.miss]];
  st.splice(3, 0, st.splice(6, 1)[0]);   // score on its own row, then accuracy · combo · miss, then the judgements
  const box = $('resStats'); box.textContent = '';
  for (const [k, v] of st) { const d = document.createElement('div'); const b = document.createElement('b'); b.textContent = v; const s = document.createElement('span'); s.textContent = k; d.append(b, s); if (k === 'Score') d.className = 'big'; box.appendChild(d); }
  const best = store.get('best', {}), key = gm.track.id + '|' + gm.diff + '|' + gm.mode, prev = best[key];
  if (!prev || gm.score > prev.score) { best[key] = { score: gm.score, grade }; store.set('best', best); $('resBest').textContent = prev ? 'New best! Previous: ' + prev.score.toLocaleString() : 'First clear!'; }
  else $('resBest').textContent = 'Best: ' + prev.score.toLocaleString() + ' (' + prev.grade + ')';
  game = null;
  showScreen('results');
}

// wiring
$('redirectUri').textContent = REDIRECT;
$('clientId').value = clientId();
$('copyRedirect').onclick = async () => { try { await navigator.clipboard.writeText(REDIRECT); $('copyRedirect').textContent = 'Copied'; } catch { $('copyRedirect').textContent = 'Select it'; } };
$('connectBtn').onclick = login;
$('demoBtn').onclick = $('demoBtn2').onclick = () => play(DEMO, diff, 'clip');
$('moreBtn').onclick = () => loadLikes(true);
$('groupSeg').onclick = e => { const g = e.target.dataset && e.target.dataset.g; if (!g) return; groupBy = g; store.set('groupBy', g); renderSegs(); renderTracks(); };
$('modeSeg').onclick = e => { const m = e.target.dataset && e.target.dataset.m; if (!m || m === playMode) return; playMode = m; store.set('playMode2', m); renderSegs(); renderTracks(); renderPrep(); };
$('search').addEventListener('input', e => { clearTimeout(searchTimer); const v = e.target.value; searchTimer = setTimeout(() => runSearch(v), 350); });
$('search').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(searchTimer); runSearch(e.target.value); e.target.blur(); } });
$('clearSearch').onclick = () => { $('search').value = ''; runSearch(''); };
$('pauseBtn').onclick = () => game && game.pause();
$('resyncBtn').onclick = () => { if (!game) return; game.startSync(); game.resume(); };
$('resumeBtn').onclick = () => game && game.resume();
$('restartBtn').onclick = () => { $('pauseMenu').classList.add('hidden'); if (lastPlayed) play(lastPlayed, diff, lastMode); };
$('quitBtn').onclick = quit;
$('finishBtn').onclick = () => { $('pauseMenu').classList.add('hidden'); game && game.finish(); };
$('manualBtn').onclick = $('manualBtn2').onclick = e => play(manualTrack($(e.currentTarget.id === 'manualBtn' ? 'manualName' : 'manualName2').value), diff, 'tap');
$('againBtn').onclick = () => lastPlayed && play(lastPlayed, diff, lastMode);
$('backBtn').onclick = quit;
$('logoutBtn').onclick = () => { store.del('tok'); tracks = []; showScreen('setup'); };
$('offset').value = settings.offset; $('offsetVal').textContent = settings.offset + ' ms';
$('offset').oninput = e => { settings.offset = +e.target.value; store.set('offset', settings.offset); $('offsetVal').textContent = settings.offset + ' ms'; };
$('hitSounds').checked = settings.hitSounds;
$('learnMic').checked = settings.learn;
$('learnMic').onchange = e => { settings.learn = e.target.checked; store.set('learn', settings.learn); if (settings.learn) store.set('micBlocked', false); };
$('hitSounds').onchange = e => { settings.hitSounds = e.target.checked; store.set('hitSounds', settings.hitSounds); };
$('bdToggle').onclick = () => builder.running ? stopBuilder() : startBuilder();
$('bdDevice').onchange = e => { builder.deviceId = e.target.value; store.set('buildDevice', builder.deviceId); };
$('bdRefresh').onclick = refreshDevices;
$('fileIn').onchange = e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) importFiles(fs); };
$('relisten').onclick = async () => { if (!lastPlayed) return; await idb.del(lastPlayed.id); await idb.del(fileKey(lastPlayed.id)); markListened(lastPlayed.id, false); delete builder.status[lastPlayed.id]; quit(); builder.msg = 'Removed the exact level. Add the file again or tap Start to rebuild.'; renderBuilder(); };

// ---- settings: look, colours, mode, sign-in sharing ----
function applyLook() {
  const th = theme();
  document.body.classList.remove('skin-glow', 'skin-depth', 'skin-lcd');
  document.body.classList.add('skin-' + settings.skin);
  const r = document.documentElement.style;
  r.setProperty('--pink', th.colors[0]); r.setProperty('--amber', th.colors[1]); r.setProperty('--cyan', th.colors[2]); r.setProperty('--violet', th.colors[3]); r.setProperty('--ink-lcd', th.ink);
  const n = parseInt(th.colors[0].slice(1), 16), lum = (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
  r.setProperty('--on-accent', lum > 0.62 ? '#0b0b14' : '#fff');
  document.querySelectorAll('#skinPick button').forEach(b => b.classList.toggle('on', b.dataset.s === settings.skin));
  document.querySelectorAll('#themePick button').forEach(b => b.classList.toggle('on', b.dataset.t === settings.theme));
}
(() => {
  const sp = $('skinPick'), tp = $('themePick');
  for (const [k, name] of Object.entries(SKINS)) { const b = document.createElement('button'); b.dataset.s = k; b.className = 'skincard sk-' + k; const pv = document.createElement('i'); const lb = document.createElement('span'); lb.textContent = name; b.append(pv, lb); sp.appendChild(b); }
  for (const [k, th] of Object.entries(THEMES)) { const b = document.createElement('button'); b.dataset.t = k; b.className = 'swatch'; b.setAttribute('aria-label', th.name); b.style.background = `conic-gradient(${th.colors.join(',')},${th.colors[0]})`; const lb = document.createElement('span'); lb.textContent = th.name; b.appendChild(lb); tp.appendChild(b); }
  sp.onclick = e => { const b = e.target.closest('button'); if (!b) return; settings.skin = b.dataset.s; store.set('skin', settings.skin); applyLook(); };
  tp.onclick = e => { const b = e.target.closest('button'); if (!b) return; settings.theme = b.dataset.t; store.set('theme', settings.theme); applyLook(); };
})();
let settingsBack = 'library';
const openSettings = () => { settingsBack = document.querySelector('.screen:not(.hidden)')?.id || 'library'; $('shareRow').classList.toggle('hidden', !store.get('tok')); showScreen('settings'); };
$('gearBtn').onclick = $('gearBtn2').onclick = openSettings;
$('settingsDone').onclick = () => { showScreen(settingsBack === 'settings' ? 'library' : settingsBack); renderSegs(); renderTracks(); };
// Home-screen apps on iPhone keep their own storage, so a sign-in made in Safari can be carried over with a code.
$('copySignin').onclick = async () => {
  const t = store.get('tok'); if (!t) return;
  const code = 'LL1.' + btoa(JSON.stringify({ r: t.refresh, c: clientId() }));
  try { await navigator.clipboard.writeText(code); $('copySignin').textContent = 'Copied. Paste it in the home-screen app'; } catch { $('copySignin').textContent = 'Couldn\'t copy'; }
};
$('pasteSignin').onclick = async () => {
  let txt = '';
  try { txt = (await navigator.clipboard.readText()).trim(); } catch {}
  if (!txt.startsWith('LL1.')) { dialog('No sign-in code found', 'Open the game in Safari, go to Settings, tap "Copy sign-in for the home-screen app", then come back here and paste.'); return; }
  try {
    const j = JSON.parse(atob(txt.slice(4)));
    store.set('clientId', j.c); store.set('tok', { access: '', refresh: j.r, exp: 0 });
    if (!await getToken()) throw new Error('expired');
    showScreen('library'); loadLikes(false);
  } catch { store.del('tok'); dialog('That code didn\'t work', 'Sign in again in Safari and copy a fresh code.'); }
};
applyLook();
renderSegs();

// Pick up new versions by itself: Safari and home-screen apps can hold on to
// an old page, so compare with version.json and reload onto a fresh URL.
const VERSION = 17;
async function checkVersion() {
  if (EMBED || (game && game.state !== 'done')) return;
  try {
    const j = await (await fetch('version.json?t=' + Date.now(), { cache: 'no-store' })).json();
    if (j.v > VERSION && !location.search.includes('code=')) location.replace(location.pathname + '?v=' + j.v);
  } catch {}
}
checkVersion();
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });

(async () => {
  if (EMBED) { document.body.classList.add('embed'); showScreen('setup'); return; }
  await handleRedirect();
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  $('pasteRow').classList.toggle('hidden', !standalone);
  if (store.get('tok')) { showScreen('library'); loadLikes(false); refreshDevices(); }
  else showScreen('setup');
})();

// a small hook for automated tests
window.__ll = { genChart, fuzzy, findClip, get game() { return game; } };
})();
