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
const DIFF = {
  easy:   { approach: 1500, label: 'Easy',   lanes: 3 },
  normal: { approach: 1250, label: 'Normal', lanes: 3 },
  hard:   { approach: 1050, label: 'Hard',   lanes: 4 },
};
const LANE_COLORS = { 3: ['#ff3d7f', '#ffc23d', '#2ee6ff'], 4: ['#ff3d7f', '#ffc23d', '#2ee6ff', '#a77bff'] };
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
  const bpm = store.get('bpm', {}); bpm[tr.id] = Math.round(an.bpm); store.set('bpm', bpm);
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
  now() { return this.paused ? this.pausedAt : performance.now() - this.anchor; }
  async start() {
    const dev = this.deviceId ? { id: this.deviceId } : await findDevice();
    if (!dev) return false;
    const r = await api('/me/player/play?device_id=' + encodeURIComponent(dev.id), { method: 'PUT', body: JSON.stringify({ uris: [this.track.uri], position_ms: 0 }) });
    if (!r.ok && r.status !== 202) {
      const msg = r.status === 403 ? 'Spotify only lets apps control playback for Premium accounts. Clip mode works without Premium.' : 'Spotify could not start the song (' + r.status + '). Open the Spotify app, play anything for a second, then try again.';
      await dialog('Could not start the song', msg, true); return false;
    }
    this.anchor = performance.now() + 150; this.paused = false;
    this.loop();
    return true;
  }
  async loop() { while (!this.stopped) { await this.poll(); await sleep(this.n < 8 ? 900 : 2500); } }
  async poll() {
    const t0 = performance.now(); let s;
    try { const r = await api('/me/player'); if (r.status !== 200) return; s = await r.json(); } catch { return; }
    const mid = (t0 + performance.now()) / 2;
    if (this.stopped) return;
    if (!s.item || s.item.id !== this.track.id) { if (this.n > 2) this.ended = true; return; }
    this.n++;
    if (!s.is_playing) { if (!this.paused) { this.pausedAt = s.progress_ms; this.paused = true; game && game.onExternalPause(); } return; }
    if (this.paused && game && game.state !== 'paused') { this.paused = false; this.anchor = mid - s.progress_ms + this.bias; }
    const off = s.progress_ms - (mid - this.anchor);
    if (this.follow) this.anchor -= this.n < 3 ? off : Math.abs(off) > 400 ? off : off * 0.25;
    else if (!this.locked) this.anchor -= this.n < 3 ? off : off * 0.4;
    else if (Math.abs(off - this.bias) > 500) this.anchor -= off - this.bias;
  }
  lock() { this.locked = true; this.bias = 0; }
  async pause() { this.pausedAt = this.now(); this.paused = true; try { await api('/me/player/pause', { method: 'PUT' }); } catch {} }
  async resume() { try { await api('/me/player/play', { method: 'PUT' }); } catch {} this.anchor = performance.now() - this.pausedAt + 150; this.paused = false; }
  async stop(pauseSpotify) { this.stopped = true; if (pauseSpotify) try { await api('/me/player/pause', { method: 'PUT' }); } catch {} }
}
async function findDevice() {
  let j; try { j = await apiJson('/me/player/devices'); } catch { j = null; }
  const ds = (j && j.devices) || [];
  const dev = ds.find(d => d.is_active) || ds.find(d => d.type === 'Smartphone') || ds[0];
  if (!dev) await dialog('Open Spotify first', 'Spotify needs to be open on this phone so the game can play your song there. Open the Spotify app, play any song for a second, then come back and tap the song again.', true);
  return dev;
}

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
const settings = { offset: store.get('offset', 0), hitSounds: store.get('hitSounds', false) };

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
    this.lanes = this.cfg.lanes; this.colors = LANE_COLORS[this.lanes];
    this.notes = []; this.taps = []; this.state = 'loading';
    this.score = 0; this.combo = 0; this.maxCombo = 0; this.mult = 1;
    this.counts = { perfect: 0, great: 0, good: 0, miss: 0 };
    this.held = new Map(); this.pressed = new Array(this.lanes).fill(0); this.pressAt = new Array(this.lanes).fill(-1e9);
    this.fx = []; this.rings = []; this.judge = null; this.correction = 0;
    this.sounds = mode !== 'clip' && settings.hitSounds;
    this.period = 0; this.phase = 0; this.energy = null;
  }
  async start() {
    $('songTitle').textContent = this.track.name + ' · ' + artistsOf(this.track);
    showScreen('game'); resize();
    this.raf = requestAnimationFrame(this.frame);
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
    // beat-only modes need the tap-along lock
    this.clock = this.mode === 'tap' ? new ManualClock() : new SpotifyClock(this.track);
    this.duration = this.track.duration_ms;
    if (this.sounds) { setAudioSession('ambient'); audioCtx(); }
    $('countTitle').textContent = this.mode === 'tap' ? 'Start your song in Spotify' : 'Starting your song…';
    $('countHint').textContent = 'Then tap anywhere on the beat 6 times.';
    $('countin').classList.remove('hidden');
    const bpm = store.get('bpm', {})[this.track.id];
    this.bpm = bpm || 0;
    const ok = await this.clock.start(); if (!ok) return quit();
    $('countTitle').textContent = 'Tap anywhere on the beat';
    this.state = 'countin';
  }
  t() { return this.clock ? this.clock.now() - settings.offset : -LEAD_IN; }
  noteTime(n) { return n.time + this.correction; }
  // tap-along lock: fit tempo and phase to the player's taps
  countTap(t) {
    this.taps.push(t);
    $('ring').classList.remove('pulse'); void $('ring').offsetWidth; $('ring').classList.add('pulse');
    const taps = this.taps.slice(-8);
    if (taps.length < 2) return;
    const iv = taps.slice(1).map((x, i) => x - taps[i]);
    if (iv[iv.length - 1] > 1600) { this.taps = [t]; return; }
    const m = median(iv);
    $('countHint').textContent = `${taps.length}/6 taps · ${Math.round(60000 / m)} BPM`;
    if (taps.length < 6 || iv.some(x => Math.abs(x - m) > m * 0.15)) return;
    let period = m;
    if (this.bpm) {
      const cands = [1, 2, 0.5].map(k => 60000 / (this.bpm * k));
      const best = cands.reduce((a, b) => Math.abs(b - m) < Math.abs(a - m) ? b : a);
      if (Math.abs(best - m) < m * 0.08) period = best;
    } else {
      const n = taps.length, mx = (n - 1) / 2, my = taps.reduce((a, b) => a + b) / n;
      period = taps.reduce((a, x, i) => a + (i - mx) * (x - my), 0) / taps.reduce((a, _, i) => a + (i - mx) ** 2, 0);
    }
    const t0 = taps[0];
    const phase = taps.reduce((a, x) => a + (x - t0 - Math.round((x - t0) / period) * period), 0) / taps.length + t0;
    this.period = period; this.phase = phase; this.correction = 0;
    const last = Math.round((taps[taps.length - 1] - phase) / period);
    const startBeat = last + Math.max(4, Math.ceil((this.cfg.approach + 500) / period));
    const endBeat = Math.floor((this.duration - 2500 - phase) / period);
    this.notes = genChart(this.track.id, this.diff, startBeat, endBeat, this.lanes)
      .map(n => ({ time: phase + n.beat * period, len: n.len * period, lane: n.lane, state: 0 }));
    this.total = this.notes.length;
    this.clock.lock();
    this.state = 'play';
    $('countin').classList.add('hidden');
  }
  press(lane, id) {
    this.pressed[lane] = 1; this.pressAt[lane] = performance.now();
    if (this.state === 'countin') { this.countTap(this.t()); return; }
    if (this.state !== 'play') return;
    const now = this.t();
    let best = null, bd = 1e9;
    for (const n of this.notes) {
      if (n.state || n.lane !== lane) continue;
      const d = now - this.noteTime(n);
      if (d < -WIN.good) break;
      if (Math.abs(d) < bd) { bd = Math.abs(d); best = n; }
    }
    if (!best || bd > WIN.good) return;     // stray taps cost nothing
    const err = now - this.noteTime(best);
    const j = bd <= WIN.perfect ? 'perfect' : bd <= WIN.great ? 'great' : 'good';
    this.award(j, lane, j === 'perfect' ? '' : err < 0 ? 'early' : 'late');
    best.state = best.len ? 1 : 2;
    if (best.len) this.held.set(id, best);
    if (this.mode !== 'clip') { const k = this.counts.perfect + this.counts.great + this.counts.good < 24 ? 15 : 8; this.correction += Math.max(-k, Math.min(k, err * 0.15)); }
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
  breakCombo(text) { this.counts.miss++; this.combo = 0; this.mult = 1; this.judge = { text: text || 'miss', at: performance.now(), lane: -1 }; }
  onExternalPause() { if (this.state === 'play' || this.state === 'countin') this.pause(true); }
  async pause(external) {
    if (!['play', 'countin'].includes(this.state)) return;
    this.prevState = this.state; this.state = 'paused';
    if (!external && this.clock) await this.clock.pause();
    $('pauseMenu').classList.remove('hidden');
  }
  async resume() { $('pauseMenu').classList.add('hidden'); if (this.clock) await this.clock.resume(); this.state = this.prevState; }
  async finish() {
    if (this.state === 'done') return;
    this.state = 'done';
    cancelAnimationFrame(this.raf);
    if (this.clock) await this.clock.stop(true);
    showResults(this);
  }
  destroy(pauseSpotify = true) { this.state = 'done'; cancelAnimationFrame(this.raf); if (this.clock) this.clock.stop(pauseSpotify); $('loading').classList.add('hidden'); }

  frame = () => {
    if (this.state === 'done') return;
    this.raf = requestAnimationFrame(this.frame);
    const now = this.t();
    if (this.state === 'play') {
      for (const n of this.notes) {
        const tt = this.noteTime(n);
        if (tt - now > WIN.good) break;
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
function geom(gm) {
  const lanes = gm.lanes, laneW = Math.min(W / lanes, 150), left = (W - laneW * lanes) / 2;
  const hitY = H - Math.max(110, Math.min(170, H * 0.17)), topY = H * 0.1;
  return { lanes, laneW, left, hitY, topY, padR: Math.min(laneW * 0.36, 56) };
}
const laneCx = (g, l) => g.left + g.laneW * (l + 0.5);
const yAt = (g, dt, A) => g.hitY - (dt / A) * (g.hitY - g.topY);   // dt = ms until the note is due

function draw(gm, now) {
  const g = geom(gm), A = gm.cfg.approach, C = gm.colors;
  ctx.clearRect(0, 0, W, H);
  // beat + loudness
  let beatPulse = 0, energy = 0.5;
  if (gm.period) { const ph = ((now - gm.phase) % gm.period + gm.period) % gm.period / gm.period; beatPulse = Math.pow(1 - ph, 3); }
  if (gm.energy && now > 0) energy = gm.energy[Math.min(gm.energy.length - 1, Math.floor(now / 1000 * 30))] || 0;
  // backdrop glow from the bottom, brighter when the song is loud
  const glow = ctx.createRadialGradient(W / 2, g.hitY, 10, W / 2, g.hitY, H * 0.9);
  glow.addColorStop(0, `rgba(255,61,127,${0.10 + 0.22 * energy + 0.08 * beatPulse})`);
  glow.addColorStop(0.5, `rgba(80,40,200,${0.08 + 0.1 * energy})`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  // lanes: soft glass columns
  for (let l = 0; l < g.lanes; l++) {
    const x = g.left + g.laneW * l;
    const lg = ctx.createLinearGradient(0, g.topY, 0, H);
    const held = gm.pressed[l];
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.75, held ? C[l] + '40' : 'rgba(255,255,255,0.045)');
    lg.addColorStop(1, held ? C[l] + '22' : 'rgba(255,255,255,0.02)');
    ctx.fillStyle = lg; ctx.fillRect(x + 3, g.topY - 40, g.laneW - 6, H);
  }
  // beat lines sweeping down
  if (gm.period && gm.state !== 'countin') {
    const b0 = Math.ceil((now - gm.phase) / gm.period), b1 = Math.floor((now + A - gm.phase) / gm.period);
    for (let b = b0; b <= b1; b++) {
      const y = yAt(g, gm.phase + b * gm.period - now, A);
      ctx.fillStyle = `rgba(255,255,255,${b % 4 === 0 ? 0.12 : 0.04})`;
      ctx.fillRect(g.left + 6, y, g.laneW * g.lanes - 12, b % 4 === 0 ? 2 : 1);
    }
  }
  // hit line
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(g.left, g.hitY - 1, g.laneW * g.lanes, 2);
  // tap pads
  for (let l = 0; l < g.lanes; l++) {
    const x = laneCx(g, l), held = gm.pressed[l], r = g.padR * (1 + 0.06 * beatPulse);
    const since = performance.now() - gm.pressAt[l];
    ctx.save();
    ctx.shadowColor = C[l]; ctx.shadowBlur = held ? 34 : 14 + 10 * beatPulse;
    ctx.lineWidth = held ? 6 : 4; ctx.strokeStyle = C[l];
    ctx.beginPath(); ctx.arc(x, g.hitY, r, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = held ? C[l] + '55' : 'rgba(255,255,255,0.05)';
    ctx.beginPath(); ctx.arc(x, g.hitY, r - 6, 0, Math.PI * 2); ctx.fill();
    if (since < 140) { ctx.fillStyle = `rgba(255,255,255,${0.25 * (1 - since / 140)})`; ctx.beginPath(); ctx.arc(x, g.hitY, r * 0.9, 0, Math.PI * 2); ctx.fill(); }
  }
  // notes
  const vis = [];
  for (const n of gm.notes) {
    const tt = gm.noteTime(n);
    if (tt - now > A + 100) break;
    if (n.state === 2) continue;
    if (tt + n.len < now - 200) continue;
    vis.push(n);
  }
  for (let i = vis.length - 1; i >= 0; i--) {
    const n = vis[i], tt = gm.noteTime(n), x = laneCx(g, n.lane), c = C[n.lane];
    const r = g.padR * 0.78;
    if (n.len) {   // hold: a glowing tube to its end
      const y1 = n.state === 1 ? g.hitY : Math.min(g.hitY + 60, yAt(g, tt - now, A));
      const y2 = Math.max(g.topY - 40, yAt(g, tt + n.len - now, A));
      ctx.save(); ctx.shadowColor = c; ctx.shadowBlur = n.state === 1 ? 26 : 12;
      ctx.fillStyle = c + (n.state === 1 ? 'dd' : '88');
      rrect(x - r * 0.42, y2, r * 0.84, Math.max(0, y1 - y2), r * 0.42); ctx.fill(); ctx.restore();
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; rrect(x - r * 0.14, y2 + 6, r * 0.28, Math.max(0, y1 - y2 - 12), r * 0.14); ctx.fill();
      if (n.state === 1) continue;
    }
    const y = yAt(g, tt - now, A);
    if (y > H + r) continue;
    ctx.save();
    ctx.shadowColor = c; ctx.shadowBlur = 22;
    const og = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
    og.addColorStop(0, '#ffffff'); og.addColorStop(0.35, c); og.addColorStop(1, c + 'aa');
    ctx.fillStyle = og; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.arc(x, y, r * 0.62, 0, Math.PI * 2); ctx.stroke();
  }
  // hit rings + sparks
  const pn = performance.now();
  gm.rings = gm.rings.filter(rg => pn - rg.at < 380);
  for (const rg of gm.rings) {
    const k = (pn - rg.at) / 380, x = laneCx(g, rg.lane);
    ctx.globalAlpha = 1 - k; ctx.lineWidth = 4 * (1 - k) + 1; ctx.strokeStyle = rg.j === 'perfect' ? '#ffffff' : C[rg.lane];
    ctx.beginPath(); ctx.arc(x, g.hitY, g.padR * (1 + k * 1.1), 0, Math.PI * 2); ctx.stroke();
  }
  for (const f of gm.fx) {
    f.x += f.vx; f.y += f.vy; f.vy += 0.22; f.life -= 0.035;
    ctx.globalAlpha = Math.max(0, f.life); ctx.fillStyle = C[f.lane] || '#fff';
    ctx.beginPath(); ctx.arc(laneCx(g, f.lane) + f.x, g.hitY + f.y, 2.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  gm.fx = gm.fx.filter(f => f.life > 0);
  // judgment
  const jd = gm.judge, age = jd ? pn - jd.at : 9e9;
  ctx.textAlign = 'center';
  if (age < 550) {
    const k = 1 + Math.max(0, 0.2 - age / 1000);
    ctx.globalAlpha = 1 - age / 550;
    ctx.font = `700 ${Math.round(30 * k)}px "Chakra Petch", sans-serif`;
    ctx.fillStyle = { perfect: '#fff27a', great: '#2ee6ff', good: '#c9a8ff', miss: '#ff5a6e' }[jd.text] || '#ff5a6e';
    const jy = g.hitY - g.padR - 70;
    ctx.fillText(jd.text.toUpperCase(), W / 2, jy);
    if (jd.sub) { ctx.font = '600 14px Inter, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillText(jd.sub, W / 2, jy + 22); }
    ctx.globalAlpha = 1;
  }
  if (gm.combo >= 5) {
    ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.font = `700 ${Math.round(Math.min(110, W * 0.26))}px "Chakra Petch", sans-serif`;
    ctx.fillText(gm.combo, W / 2, H * 0.42);
    ctx.font = '700 16px "Chakra Petch", sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillText(`COMBO  ×${gm.mult}`, W / 2, H * 0.42 + 26);
  }
  // countdown before a clip starts
  if (gm.mode === 'clip' && gm.state === 'play' && now < 0) {
    const s = Math.ceil(-now / (LEAD_IN / 3));
    const f = (-now % (LEAD_IN / 3)) / (LEAD_IN / 3);
    ctx.globalAlpha = Math.min(1, f * 2); ctx.fillStyle = '#fff';
    ctx.font = `700 ${Math.round(90 + 30 * f)}px "Chakra Petch", sans-serif`;
    ctx.fillText(s > 3 ? 3 : s, W / 2, H * 0.4);
    ctx.globalAlpha = 1;
  }
}
function rrect(x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

// input: each touch picks the lane under it
const touchLane = new Map();
function laneAt(clientX) {
  const g = geom(game), x = clientX - cv.getBoundingClientRect().left;
  return Math.max(0, Math.min(g.lanes - 1, Math.floor((x - g.left) / g.laneW)));
}
cv.addEventListener('pointerdown', e => { e.preventDefault(); if (!game) return; const l = laneAt(e.clientX); touchLane.set(e.pointerId, l); game.press(l, e.pointerId); });
const up = e => { if (!game) return; const l = touchLane.get(e.pointerId); if (l == null) return; touchLane.delete(e.pointerId); game.release(e.pointerId, l); };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
const KEYS = { 3: { f: 0, j: 1, k: 2 }, 4: { d: 0, f: 1, j: 2, k: 3 } };   // desktop testing
addEventListener('keydown', e => { if (!game || e.repeat) return; const l = KEYS[game.lanes][e.key]; if (l != null) game.press(l, 'k' + e.key); });
addEventListener('keyup', e => { if (!game) return; const l = KEYS[game.lanes][e.key]; if (l != null) game.release('k' + e.key, l); });
document.addEventListener('visibilitychange', () => { if (document.hidden && game && game.mode === 'clip' && game.state === 'play') game.pause(); });

/* ---------- 7b. Listen mode ----------
   Spotify's audio can't be read by apps, so the game listens with the
   microphone while the song plays (on this phone's speaker, or better, on
   another speaker or computer), records it, and analyzes the recording like
   a clip. The recording is mapped onto the song's timeline using Spotify's
   playback position, then only the analysis is kept; the audio is discarded. */
const listen = { track: null, rec: null };
async function openListen(track) {
  listen.track = track;
  showScreen('listen');
  $('lsTitle').textContent = track.name;
  $('lsArtist').textContent = artistsOf(track);
  const im = track.album.images; $('lsArt').src = im.length ? im[0].url : 'icon-192.png';
  $('lsStatus').textContent = 'Play the song once while the game listens. Keep the room quiet and the volume up.';
  $('lsStart').classList.remove('hidden'); $('lsStop').classList.add('hidden'); $('lsPlay').classList.add('hidden'); $('lsTime').textContent = ''; $('lsBar').style.width = '0';
  const sel = $('lsDevice'); sel.textContent = '';
  let devs = [];
  try { const j = await apiJson('/me/player/devices'); devs = (j && j.devices) || []; } catch {}
  if (!devs.length) { const o = document.createElement('option'); o.value = ''; o.textContent = 'No Spotify device found: open Spotify, then reopen this'; sel.appendChild(o); }
  for (const d of devs) { const o = document.createElement('option'); o.value = d.id; o.textContent = d.name + ' (' + d.type.toLowerCase() + ')'; if (d.type !== 'Smartphone') o.selected = true; sel.appendChild(o); }
}
async function startListening() {
  const tr = listen.track, devId = $('lsDevice').value;
  if (!devId) { dialog('No speaker picked', 'Open the Spotify app on this phone or your computer so it shows up, then come back.', true); return; }
  let stream;
  try { setAudioSession('play-and-record'); stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
  catch (e) { dialog('Microphone needed', 'Listen mode needs the microphone to hear the song. Allow it in Safari\'s settings for this site, then try again.'); return; }
  const c = audioCtx();
  const src = c.createMediaStreamSource(stream);
  const proc = c.createScriptProcessor(4096, 1, 1);
  const mute = c.createGain(); mute.gain.value = 0;
  const step = Math.max(1, Math.floor(c.sampleRate / 22050));   // light decimation while recording
  const rec = listen.rec = { stream, src, proc, mute, chunks: [], n: 0, rate: c.sampleRate / step, marks: [], level: 0, clock: new SpotifyClock(tr, true, devId), stopped: false };
  proc.onaudioprocess = e => {
    if (rec.stopped) return;
    const d = e.inputBuffer.getChannelData(0), out = new Float32Array(Math.floor(d.length / step));
    let e2 = 0;
    for (let i = 0; i < out.length; i++) { let s = 0; for (let k = 0; k < step; k++) s += d[i * step + k]; out[i] = s / step; e2 += out[i] * out[i]; }
    rec.chunks.push(out); rec.n += out.length;
    rec.level = Math.max(rec.level * 0.85, Math.sqrt(e2 / out.length));   // smoothed peak
    if (!rec.clock.paused) rec.marks.push([rec.clock.now(), rec.n / rec.rate * 1000]);
  };
  src.connect(proc); proc.connect(mute); mute.connect(c.destination);
  $('lsStart').classList.add('hidden'); $('lsStop').classList.remove('hidden');
  $('lsStatus').textContent = 'Starting the song…';
  const ok = await rec.clock.start();
  if (!ok) { stopListening(false); return; }
  rec.started = performance.now();
  const dur = tr.duration_ms;
  const tickUI = () => {
    if (rec.stopped) return;
    const pos = rec.clock.now();
    const fmt = ms => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
    $('lsTime').textContent = fmt(pos) + ' / ' + fmt(dur);
    $('lsBar').style.width = Math.min(100, pos / dur * 100) + '%';
    $('lsMeter').style.width = Math.min(100, rec.level * 900) + '%';
    const quiet = performance.now() - rec.started > 4000 && rec.level < 0.004;
    $('lsStatus').textContent = rec.clock.paused ? 'Spotify paused. If your phone stopped the music when the mic turned on, pick your computer or a speaker above and start again.'
      : quiet ? 'It\'s very quiet. Turn the volume up, or play it on a nearby speaker.' : 'Listening… the level builds when the song ends.';
    if (pos >= dur - 1500 || rec.clock.ended) { stopListening(true); return; }
    requestAnimationFrame(tickUI);
  };
  tickUI();
}
async function stopListening(build) {
  const rec = listen.rec; if (!rec || rec.stopped) return;
  rec.stopped = true;
  try { rec.proc.disconnect(); rec.src.disconnect(); rec.mute.disconnect(); } catch {}
  rec.stream.getTracks().forEach(t => t.stop());
  setAudioSession('playback');
  await rec.clock.stop(true);
  $('lsStop').classList.add('hidden');
  if (!build || rec.n < rec.rate * 20) { $('lsStart').classList.remove('hidden'); $('lsStatus').textContent = build ? 'That was too short to build a level (needs 20 seconds or more).' : 'Stopped.'; return; }
  $('lsStatus').textContent = 'Building the full level from what it heard…';
  await sleep(30);
  try {
    // join and resample the recording to 22.05 kHz
    const all = new Float32Array(rec.n); let o = 0; for (const ch of rec.chunks) { all.set(ch, o); o += ch.length; }
    rec.chunks = [];
    const outLen = Math.floor(all.length / rec.rate * LLAnalysis.SR), x = new Float32Array(outLen), r = rec.rate / LLAnalysis.SR;
    for (let i = 0; i < outLen; i++) { const p = i * r, j = Math.floor(p), f = p - j; x[i] = all[j] * (1 - f) + (all[j + 1] || 0) * f; }
    const an = LLAnalysis.analyzeSamples(x);
    // recording time -> song time
    const marks = rec.marks.filter(m => m[1] > 3000);
    const offset = marks.length ? median(marks.map(m => m[0] - m[1])) : 0;
    const level = { v: 1, bpm: an.bpm, period: an.period, phase: ((an.phase + offset) % an.period + an.period) % an.period, duration: an.duration + offset,
      onsets: an.onsets.map(on => ({ ...on, t: on.t + offset })).filter(on => on.t > 0), at: Date.now() };
    await idb.set(listen.track.id, level);
    markListened(listen.track.id, true);
    const bpm = store.get('bpm', {}); bpm[listen.track.id] = Math.round(an.bpm); store.set('bpm', bpm);
    $('lsStatus').textContent = `Done: ${Math.round(an.bpm)} BPM, ${level.onsets.length} hits found. Your full level is ready.`;
    $('lsPlay').classList.remove('hidden');
  } catch (e) { $('lsStatus').textContent = 'Could not build the level: ' + e.message; $('lsStart').classList.remove('hidden'); }
}

/* ---------- 8. screens ---------- */
const SCREENS = ['setup', 'library', 'game', 'results', 'listen'];
function showScreen(id) { SCREENS.forEach(s => $(s).classList.toggle('hidden', s !== id)); }
function setBg(url) { $('bg').style.backgroundImage = url && /^https:\/\/i\.scdn\.co\//.test(url) ? `url("${url}")` : ''; }

let diff = store.get('diff', 'normal');
let playMode = store.get('playMode', 'clip');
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
  document.querySelectorAll('#groupSeg button').forEach(b => { b.classList.toggle('on', b.dataset.g === groupBy); b.setAttribute('aria-checked', b.dataset.g === groupBy); });
  document.querySelectorAll('#modeSeg button').forEach(b => { b.classList.toggle('on', b.dataset.m === playMode); b.setAttribute('aria-checked', b.dataset.m === playMode); });
  $('modeNote').textContent = playMode === 'clip' ? 'Notes are built from the real audio of a 30-second clip, played right here.' : 'Whole songs through Spotify (Premium). Each song is listened to once with the mic, then its full level is built from the real audio.';
}

function trackRow(tr, best) {
  const li = document.createElement('li');
  const img = document.createElement('img');
  const im = tr.album.images; img.alt = ''; img.loading = 'lazy';
  if (im.length) img.src = (im[im.length - 2] || im[0]).url;
  const t = document.createElement('div'); t.className = 't';
  const n = document.createElement('div'); n.className = 'n'; n.textContent = tr.name;
  const a = document.createElement('div'); a.className = 'a';
  const bpm = store.get('bpm', {})[tr.id];
  a.textContent = artistsOf(tr) + (bpm ? ' · ' + bpm + ' BPM' : '') + (playMode === 'full' ? (listened.has(tr.id) ? ' · full level ready' : ' · needs one listen') : '');
  const pills = document.createElement('div'); pills.className = 'pills';
  for (const d of ['easy', 'normal', 'hard']) {
    const b = document.createElement('button'); b.className = 'pill ' + d;
    const g = (best[tr.id + '|' + d + '|' + playMode] || {}).grade;
    b.textContent = DIFF[d].label + (g ? ' · ' + g : '');
    b.setAttribute('aria-label', `Play ${tr.name} on ${DIFF[d].label}` + (g ? `, best ${g}` : ''));
    b.addEventListener('click', e => { e.stopPropagation(); play(tr, d); });
    pills.appendChild(b);
  }
  t.append(n, a, pills);
  li.append(img, t);
  return li;
}
function renderList(ul, list, groupFn) {
  const best = store.get('best', {});
  ul.textContent = '';
  if (!groupFn) { list.forEach(tr => ul.appendChild(trackRow(tr, best))); return; }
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
  if (searchResults.length) renderList($('searchList'), searchResults, null);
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
let loadingLikes = false;
async function loadLikes(more) {
  if (loadingLikes) return; loadingLikes = true;
  if (!more) { tracks = []; likesOffset = 0; likesTotal = Infinity; }
  const goal = tracks.length + WANT;
  $('moreBtn').classList.add('hidden');
  let skipped = 0;
  try {
    while (tracks.length < goal && likesOffset < likesTotal && likesOffset < 1000) {
      $('libStatus').textContent = `Finding songs with playable audio… ${tracks.length}/${goal}`;
      const j = await apiJson(`/me/tracks?limit=50&offset=${likesOffset}`);
      likesTotal = j.total; likesOffset += j.items.length;
      if (!j.items.length) break;
      for (const it of j.items) {
        const tr = it.track;
        if (!tr || !tr.id || tr.is_local) continue;
        if (tracks.length >= goal) break;
        if (playMode === 'full' || await findClip(tr)) {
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
    fillGenres();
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
  renderList($('searchList'), searchResults, null);
}

async function play(track, d, mode) {
  if (d) { diff = d; store.set('diff', d); }
  audioCtx();                       // unlock audio inside the tap
  if (game) game.destroy(false);
  lastPlayed = track;
  lastMode = mode || (track.manual ? 'tap' : track.id === 'demo' ? 'clip' : playMode);
  const im = track.album.images; setBg(im.length ? im[0].url : '');
  let level = null;
  if (lastMode === 'full') {
    level = await idb.get(track.id);
    if (!level) { game = null; return openListen(track); }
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
  $('relisten').classList.toggle('hidden', gm.mode !== 'full' || !gm.level);
  $('resTitle').textContent = gm.track.name;
  $('resArtist').textContent = artistsOf(gm.track) + ' · ' + DIFF[gm.diff].label + ' · ' + (gm.mode === 'clip' ? 'clip' : gm.mode === 'full' ? 'full song' : 'tap-along');
  const st = [['Score', gm.score.toLocaleString()], ['Accuracy', (acc * 100).toFixed(1) + '%'], ['Max combo', gm.maxCombo], ['Perfect', c.perfect], ['Great', c.great], ['Good', c.good], ['Miss', c.miss], ['Notes', c.perfect + c.great + c.good + c.miss]];
  const box = $('resStats'); box.textContent = '';
  for (const [k, v] of st) { const d = document.createElement('div'); const b = document.createElement('b'); b.textContent = v; const s = document.createElement('span'); s.textContent = k; d.append(b, s); box.appendChild(d); }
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
$('modeSeg').onclick = e => { const m = e.target.dataset && e.target.dataset.m; if (!m || m === playMode) return; playMode = m; store.set('playMode', m); renderSegs(); renderTracks(); };
$('search').addEventListener('input', e => { clearTimeout(searchTimer); const v = e.target.value; searchTimer = setTimeout(() => runSearch(v), 350); });
$('search').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(searchTimer); runSearch(e.target.value); e.target.blur(); } });
$('clearSearch').onclick = () => { $('search').value = ''; runSearch(''); };
$('pauseBtn').onclick = () => game && game.pause();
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
$('hitSounds').onchange = e => { settings.hitSounds = e.target.checked; store.set('hitSounds', settings.hitSounds); };
$('lsStart').onclick = startListening;
$('lsStop').onclick = () => stopListening(true);
$('lsBack').onclick = () => { stopListening(false); $('lsPlay').classList.add('hidden'); quit(); };
$('lsPlay').onclick = () => { $('lsPlay').classList.add('hidden'); play(listen.track, diff, 'full'); };
$('relisten').onclick = async () => { if (lastPlayed) { await idb.del(lastPlayed.id); markListened(lastPlayed.id, false); openListen(lastPlayed); } };
renderSegs();

(async () => {
  if (EMBED) { document.body.classList.add('embed'); showScreen('setup'); return; }
  await handleRedirect();
  if (store.get('tok')) { showScreen('library'); loadLikes(false); }
  else showScreen('setup');
})();

// a small hook for automated tests
window.__ll = { genChart, fuzzy, findClip, get game() { return game; } };
})();
