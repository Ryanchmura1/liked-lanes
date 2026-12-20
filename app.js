/* Liked Lanes: a rhythm game built from your Spotify likes.
   Plain script, no build step. Sections:
   1. helpers + storage   2. Spotify auth/API   3. tempo lookup (Deezer)
   4. chart generator     5. clocks (Spotify / demo synth)
   6. game loop + input + rendering   7. screens / UI wiring */
(() => {
'use strict';

/* ---------- 1. helpers + storage ---------- */
const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('ll_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ll_' + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem('ll_' + k); } catch {} },
};
// EMBED: running inside Claude, where the page can't reach Spotify's API.
const EMBED = !!window.LL_EMBED;
const REDIRECT = location.origin + location.pathname.replace(/index\.html$/, '');
const SCOPES = 'user-library-read user-read-playback-state user-modify-playback-state user-read-currently-playing';
const LANES = 4;
const COLORS = ['#ff3d7f', '#ffb020', '#20d5ff', '#9b6bff'];
const DIFF = {
  easy:   { approach: 1650, label: 'Easy' },
  normal: { approach: 1300, label: 'Normal' },
  hard:   { approach: 1050, label: 'Hard' },
};
const WIN = { perfect: 50, great: 100, good: 150 };   // ms either side
const PTS = { perfect: 300, great: 200, good: 100 };

function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rngFrom(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const median = a => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

function dialog(title, text, showSpotifyLink) {
  $('dlgTitle').textContent = title;
  $('dlgText').textContent = text;
  $('dlgLink').classList.toggle('hidden', !showSpotifyLink);
  $('dialog').classList.remove('hidden');
  return new Promise(res => { $('dlgOk').onclick = () => { $('dialog').classList.add('hidden'); res(); }; });
}

/* ---------- 2. Spotify auth + API (PKCE, no server) ---------- */
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function randomStr(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return b64url(a).slice(0, n); }

async function login() {
  const clientId = $('clientId').value.trim();
  if (!/^[0-9a-f]{32}$/i.test(clientId)) { dialog('Check your Client ID', 'It should be 32 letters and numbers, copied from your app on developer.spotify.com.'); return; }
  store.set('clientId', clientId);
  const verifier = randomStr(64);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = randomStr(16);
  store.set('pkce', { verifier, state });
  const p = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: REDIRECT, code_challenge_method: 'S256', code_challenge: challenge, scope: SCOPES, state });
  location.href = 'https://accounts.spotify.com/authorize?' + p;
}

async function tokenRequest(params) {
  const res = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params) });
  if (!res.ok) throw new Error('Spotify sign-in failed (' + res.status + ')');
  const j = await res.json();
  const old = store.get('tok', {});
  store.set('tok', { access: j.access_token, refresh: j.refresh_token || old.refresh, exp: Date.now() + (j.expires_in - 60) * 1000 });
}

async function handleRedirect() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return;
  history.replaceState(null, '', location.pathname);
  const pk = store.get('pkce');
  store.del('pkce');
  if (q.has('error')) { await dialog('Spotify said no', 'Login was cancelled or refused: ' + q.get('error')); return; }
  if (!pk || pk.state !== q.get('state')) { await dialog('Login expired', 'Please tap Connect Spotify again.'); return; }
  try {
    await tokenRequest({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: REDIRECT, client_id: store.get('clientId'), code_verifier: pk.verifier });
  } catch (e) { await dialog('Login failed', e.message + '. Check the Redirect URI in your Spotify app matches exactly.'); }
}

async function getToken() {
  const t = store.get('tok');
  if (!t) return null;
  if (Date.now() < t.exp) return t.access;
  try { await tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: store.get('clientId') }); }
  catch { store.del('tok'); return null; }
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

/* ---------- 3. tempo lookup: Deezer's public API by ISRC (JSONP, no key) ---------- */
let jsonpN = 0;
function jsonp(url) {
  return new Promise(res => {
    const cb = '__dz' + (++jsonpN);
    const s = document.createElement('script');
    const done = v => { delete window[cb]; s.remove(); clearTimeout(timer); res(v); };
    const timer = setTimeout(() => done(null), 6000);
    window[cb] = d => done(d);
    s.onerror = () => done(null);
    s.src = url + (url.includes('?') ? '&' : '?') + 'output=jsonp&callback=' + cb;
    document.head.appendChild(s);
  });
}
async function lookupBpm(track) {
  const cache = store.get('bpm', {});
  if (cache[track.id] !== undefined) return cache[track.id];
  let bpm = 0;
  const isrc = track.external_ids && track.external_ids.isrc;
  if (isrc) { const d = await jsonp('https://api.deezer.com/track/isrc:' + encodeURIComponent(isrc)); if (d && d.bpm > 40) bpm = d.bpm; }
  if (!bpm) {
    const q = `artist:"${track.artists[0].name}" track:"${track.name}"`;
    const s = await jsonp('https://api.deezer.com/search?limit=1&q=' + encodeURIComponent(q));
    if (s && s.data && s.data[0]) { const d = await jsonp('https://api.deezer.com/track/' + s.data[0].id); if (d && d.bpm > 40) bpm = d.bpm; }
  }
  cache[track.id] = bpm; store.set('bpm', cache);
  return bpm;
}

/* ---------- 4. chart generator ----------
   Beats are numbered from the beat the player locked onto (beat 0).
   Rhythms come from a per-difficulty library, arranged in 4-bar sections whose
   intensity rises and falls like verse / chorus / break, seeded by the track id
   so the same song always gives the same level. */
const RHYTHMS = {
  easy: [
    [[0, 2], [0], [0, 2, 3]],
    [[0, 1, 2, 3], [0, 2, 3], [0, 1, 2]],
    [[0, 1, 2, 3], [0, 1, 2, 3], [0, 1, 2, 2.5, 3]],
  ],
  normal: [
    [[0, 2], [0, 1, 2, 3], [0, 2, 3]],
    [[0, 1, 2, 3], [0, 1, 1.5, 2, 3], [0, 0.5, 1, 2, 3], [0, 1, 2, 2.5, 3]],
    [[0, 0.5, 1, 1.5, 2, 3], [0, 0.5, 1, 2, 2.5, 3, 3.5], [0, 1, 1.5, 2, 2.5, 3], [0, 0.5, 1, 1.5, 2, 2.5, 3]],
  ],
  hard: [
    [[0, 1, 2, 3], [0, 1, 1.5, 2, 3], [0, 0.5, 1, 2, 3]],
    [[0, 0.5, 1, 1.5, 2, 3], [0, 0.5, 1, 2, 2.5, 3, 3.5], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], [0, 1, 1.5, 2, 2.5, 3, 3.5]],
    [[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], [0, 0.25, 0.5, 1, 1.5, 2, 2.25, 2.5, 3, 3.5], [0, 0.5, 0.75, 1, 1.5, 2, 2.5, 2.75, 3, 3.5], [0, 0.5, 1, 1.25, 1.5, 2, 2.5, 3, 3.25, 3.5]],
  ],
};
const CHORD_P = { easy: [0, 0, 0], normal: [0, 0.08, 0.22], hard: [0, 0.2, 0.35] };
const HOLD_P = { easy: 0.3, normal: 0.4, hard: 0.4 };

function genChart(seed, diff, startBeat, endBeat) {
  const r = rngFrom(hashStr(seed + '|' + diff));
  const notes = [];
  let lastLane = 1, lastBeat = -9, sec = 0;
  const lanesBusy = {}; // lane -> beat until which a hold occupies it
  for (let bar0 = startBeat; bar0 + 4 <= endBeat; bar0 += 16, sec++) {
    // section intensity: intro low, every 4th section a "chorus", occasional break
    let inten = sec === 0 ? 0 : (sec % 4 === 3 || sec % 4 === 0 && sec > 3) ? 2 : (r() < 0.15 ? 0 : 1);
    const mode = pick(r, ['stairUp', 'stairDown', 'zigzag', 'random', 'random', 'pairs']);
    let step = 0;
    for (let ph = 0; ph < 2; ph++) {              // two 2-bar phrases per section
      const rhythm = pick(r, RHYTHMS[diff][inten]);
      for (let b = 0; b < 2; b++) {
        const barStart = bar0 + ph * 8 + b * 4;
        if (barStart + 4 > endBeat) break;
        // second bar of a phrase repeats the first, with a varied ending
        let beats = rhythm.slice();
        if (b === 1 && r() < 0.5) beats = beats.filter(x => x < 3).concat(pick(r, [[3], [3, 3.5], [3, 3.25, 3.5, 3.75].filter(x => diff === 'hard' || x % 0.5 === 0)]));
        const isLastBar = ph === 1 && b === 1;
        let holdAt = -1;
        if (isLastBar && r() < HOLD_P[diff]) { holdAt = 2; beats = beats.filter(x => x < 2).concat(2); }
        for (const off of beats) {
          if (holdAt >= 0 && off > holdAt) continue;
          const beat = barStart + off;
          let lane;
          switch (mode) {
            case 'stairUp': lane = step % LANES; break;
            case 'stairDown': lane = LANES - 1 - (step % LANES); break;
            case 'zigzag': lane = [0, 2, 1, 3, 2, 0, 3, 1][step % 8]; break;
            case 'pairs': lane = [0, 3, 1, 2][Math.floor(step / 2) % 4]; break;
            default: lane = Math.floor(r() * LANES);
          }
          step++;
          // never the same lane twice in quick succession, never into a held lane
          let tries = 0;
          while (((lane === lastLane && beat - lastBeat < 0.5) || (lanesBusy[lane] || -1) >= beat) && tries++ < 8) lane = (lane + 1 + Math.floor(r() * 3)) % LANES;
          const len = off === holdAt ? 1.5 : 0;
          notes.push({ beat, lane, len });
          if (len) lanesBusy[lane] = beat + len;
          // chords on strong beats
          if ((off === 0 || off === 2) && r() < CHORD_P[diff][inten] && !len) {
            let l2 = (lane + 1 + Math.floor(r() * 3)) % LANES;
            if ((lanesBusy[l2] || -1) < beat) notes.push({ beat, lane: l2, len: 0 });
          }
          lastLane = lane; lastBeat = beat;
        }
      }
    }
  }
  return notes.filter(n => n.beat + n.len < endBeat).sort((a, b) => a.beat - b.beat);
}

/* ---------- 5. clocks ----------
   A clock gives the song position in ms. The beat grid is phase + beat*period
   in that same time base, so any constant playback delay is absorbed by the
   tap-along lock, and small drift is absorbed by adaptive correction. */

// Spotify: playback happens in the Spotify app; we estimate position locally
// and correct it from /me/player polls.
class SpotifyClock {
  constructor(track) { this.track = track; this.anchor = 0; this.paused = true; this.pausedAt = 0; this.locked = false; this.bias = 0; this.pollOffset = 0; this.n = 0; this.stopped = false; this.ended = false; }
  now() { return this.paused ? this.pausedAt : performance.now() - this.anchor; }
  async start() {
    const dev = await findDevice();
    if (!dev) return false;
    this.device = dev.id;
    const r = await api('/me/player/play?device_id=' + encodeURIComponent(dev.id), { method: 'PUT', body: JSON.stringify({ uris: [this.track.uri], position_ms: 0 }) });
    if (!r.ok && r.status !== 202) {
      const msg = r.status === 403 ? 'Spotify only lets apps control playback for Premium accounts.' : 'Spotify could not start the song (' + r.status + '). Open the Spotify app, play anything for a second, then try again.';
      await dialog('Could not start the song', msg, true); return false;
    }
    this.anchor = performance.now() + 150; this.paused = false;   // first guess, polls refine it
    this.loop();
    return true;
  }
  async loop() {
    while (!this.stopped) {
      await this.poll();
      await new Promise(r => setTimeout(r, this.n < 8 ? 900 : 2500));
    }
  }
  async poll() {
    const t0 = performance.now();
    let s;
    try { const r = await api('/me/player'); if (r.status !== 200) return; s = await r.json(); } catch { return; }
    const t1 = performance.now(), mid = (t0 + t1) / 2;
    if (this.stopped) return;
    if (!s.item || s.item.id !== this.track.id) { if (this.n > 2) this.ended = true; return; }
    this.n++;
    if (!s.is_playing) { if (!this.paused) { this.pausedAt = s.progress_ms; this.paused = true; game && game.onExternalPause(); } return; }
    if (this.paused && game && game.state !== 'paused') { this.paused = false; this.anchor = mid - s.progress_ms + this.bias; }
    const local = mid - this.anchor;
    const off = s.progress_ms - local;
    if (!this.locked) { this.anchor -= this.n < 3 ? off : off * 0.4; }   // converge before the lock
    else if (Math.abs(off - this.bias) > 500) { this.anchor -= off - this.bias; }  // seek / resume / big jump
  }
  lock() { this.locked = true; this.bias = 0; }
  async pause() { this.pausedAt = this.now(); this.paused = true; try { await api('/me/player/pause', { method: 'PUT' }); } catch {} }
  async resume() {
    try { await api('/me/player/play', { method: 'PUT' }); } catch {}
    this.anchor = performance.now() - this.pausedAt + 150; this.paused = false;
  }
  async stop(pauseSpotify) { this.stopped = true; if (pauseSpotify) try { await api('/me/player/pause', { method: 'PUT' }); } catch {} }
}

async function findDevice() {
  let j;
  try { j = await apiJson('/me/player/devices'); } catch { j = null; }
  const ds = (j && j.devices) || [];
  const dev = ds.find(d => d.is_active) || ds.find(d => d.type === 'Smartphone') || ds[0];
  if (!dev) await dialog('Open Spotify first', 'Spotify needs to be open on this phone so the game can play your song there. Open the Spotify app, play any song for a second, then come back and tap the song again.', true);
  return dev;
}

// Tap-along mode: no Spotify API at all. You start the song in Spotify yourself;
// the beat grid comes purely from your taps, timed on this device's clock.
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

// Demo: a synthesized track with a known beat, so the game is playable
// without Spotify and timing can be checked exactly.
let actx;
function audioCtx() {
  if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
  if (actx.state === 'suspended') actx.resume();
  return actx;
}
function setAudioSession(type) { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch {} }

const DEMO = { id: 'demo', name: 'Neon Drive (demo)', artists: [{ name: 'Liked Lanes' }], bpm: 122, bars: 48, album: { images: [] } };
DEMO.duration_ms = Math.round(DEMO.bars * 4 * 60000 / DEMO.bpm) + 1500;

class DemoClock {
  constructor() { this.locked = true; this.ended = false; }
  now() { const c = actx; const lat = (c.outputLatency || c.baseLatency || 0) * 1000; return this.paused ? this.pausedAt : (c.currentTime - this.t0) * 1000 - lat; }
  async start() {
    setAudioSession('playback');
    const c = audioCtx();
    this.master = c.createGain(); this.master.gain.value = 0.55; this.master.connect(c.destination);
    this.t0 = c.currentTime + 0.3;
    this.paused = false;
    scheduleDemoSong(c, this.master, this.t0, DEMO.bpm, DEMO.bars);
    return true;
  }
  pause() { this.pausedAt = this.now(); this.paused = true; actx.suspend(); }
  resume() { actx.resume(); this.paused = false; }
  stop() { if (this.master) { this.master.disconnect(); this.master = null; } if (actx.state === 'suspended') actx.resume(); }
  lock() {}
}

function scheduleDemoSong(c, out, t0, bpm, bars) {
  const sp = 60 / bpm;
  const noise = c.createBuffer(1, c.sampleRate * 0.3, c.sampleRate);
  const nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const env = (g, t, a, peak, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
  const kick = t => { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.15); env(g, t, 0.003, 1, 0.25); o.connect(g).connect(out); o.start(t); o.stop(t + 0.3); };
  const hit = (t, hp, vol, d) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = noise; f.type = 'highpass'; f.frequency.value = hp; env(g, t, 0.002, vol, d); s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + d + 0.05); };
  const tone = (t, freq, type, vol, d) => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = freq; env(g, t, 0.01, vol, d); o.connect(g).connect(out); o.start(t); o.stop(t + d + 0.05); };
  const prog = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // Am F C G
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  for (let bar = 0; bar < bars; bar++) {
    const sec = Math.floor(bar / 8), chorus = sec % 2 === 1, intro = bar < 2;
    const ch = prog[Math.floor(bar / 2) % 4];
    for (let b = 0; b < 4; b++) {
      const t = t0 + (bar * 4 + b) * sp;
      if (!intro || b === 0) kick(t);
      if (!intro && (b === 1 || b === 3)) hit(t, 1200, 0.5, 0.18);
      hit(t, 7000, 0.18, 0.04); hit(t + sp / 2, 7000, chorus ? 0.22 : 0.12, 0.04);
      if (!intro) { tone(t, hz(ch[0] - 24), 'sawtooth', 0.18, sp * 0.45); tone(t + sp / 2, hz(ch[0] - 12), 'sawtooth', 0.12, sp * 0.3); }
      if (chorus) tone(t + sp * 0.5, hz(ch[(b + bar) % 3] + 12), 'square', 0.05, sp * 0.4);
    }
    const tb = t0 + bar * 4 * sp;
    if (bar % 2 === 0) ch.forEach(m => tone(tb, hz(m), 'triangle', 0.07, sp * 7.5));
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
  o.type = 'triangle'; o.frequency.value = freq; g.gain.setValueAtTime(0.15, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
  o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.1);
}

class Game {
  constructor(track, diff) {
    this.track = track; this.diff = diff; this.cfg = DIFF[diff];
    this.isDemo = track.id === 'demo';
    this.clock = this.isDemo ? new DemoClock() : track.manual ? new ManualClock() : new SpotifyClock(track);
    this.notes = []; this.taps = []; this.state = 'loading';
    this.score = 0; this.combo = 0; this.maxCombo = 0; this.mult = 1;
    this.counts = { perfect: 0, great: 0, good: 0, miss: 0 };
    this.held = new Map(); this.pressed = new Array(LANES).fill(0);
    this.fx = []; this.judge = null; this.correction = 0;
    this.sounds = this.isDemo || settings.hitSounds;
  }
  async start() {
    $('songTitle').textContent = this.track.name + ' · ' + this.track.artists.map(a => a.name).join(', ');
    showScreen('game'); resize();
    if (this.isDemo) {
      this.period = 60000 / DEMO.bpm; this.phase = 0;
      const ok = await this.clock.start(); if (!ok) return quit();
      this.buildChart(8); this.state = 'play';
    } else {
      if (this.sounds) { setAudioSession('ambient'); audioCtx(); }
      $('countTitle').textContent = 'Starting your song…'; $('countHint').textContent = 'Finding the tempo.';
      $('countin').classList.remove('hidden');
      this.bpm = this.track.manual ? 0 : await lookupBpm(this.track);
      const ok = await this.clock.start(); if (!ok) return quit();
      if (this.track.manual) $('countTitle').textContent = 'Start your song in Spotify, then tap on the beat'; else
      $('countTitle').textContent = 'Tap anywhere on the beat';
      $('countHint').textContent = 'Once the beat kicks in, tap along 6 times. The notes lock to your rhythm.';
      this.state = 'countin';
    }
    this.raf = requestAnimationFrame(this.frame);
  }
  t() { return this.clock.now() - settings.offset; }            // song time used for judging
  beatTime(b) { return this.phase + this.correction + b * this.period; }
  buildChart(startBeat) {
    const endBeat = Math.floor((this.track.duration_ms - 2500 - this.phase) / this.period);
    this.notes = genChart(this.track.id, this.diff, startBeat, endBeat).map(n => ({ ...n, state: 0 }));
    this.total = this.notes.length;
  }
  // tap-along lock: fit period and phase to the player's taps
  countTap(t) {
    this.taps.push(t);
    $('ring').classList.remove('pulse'); void $('ring').offsetWidth; $('ring').classList.add('pulse');
    const taps = this.taps.slice(-8);
    if (taps.length < 2) return;
    const iv = taps.slice(1).map((x, i) => x - taps[i]);
    // a long gap means they started over
    if (iv[iv.length - 1] > 1600) { this.taps = [t]; return; }
    const m = median(iv);
    $('countHint').textContent = `${taps.length}/6 taps · ${Math.round(60000 / m)} BPM`;
    if (taps.length < 6 || iv.some(x => Math.abs(x - m) > m * 0.15)) return;
    let period = m;
    if (this.bpm) {   // prefer the catalogue tempo (or its double/half) when it agrees with the taps
      const cands = [1, 2, 0.5].map(k => 60000 / (this.bpm * k));
      const best = cands.reduce((a, b) => Math.abs(b - m) < Math.abs(a - m) ? b : a);
      if (Math.abs(best - m) < m * 0.08) period = best;
    } else {          // least squares slope through the taps
      const n = taps.length, xs = taps.map((_, i) => i), mx = (n - 1) / 2, my = taps.reduce((a, b) => a + b) / n;
      period = xs.reduce((a, x, i) => a + (x - mx) * (taps[i] - my), 0) / xs.reduce((a, x) => a + (x - mx) ** 2, 0);
    }
    const t0 = taps[0];
    const phase = taps.reduce((a, x) => a + (x - t0 - Math.round((x - t0) / period) * period), 0) / taps.length + t0;
    this.period = period; this.phase = phase; this.correction = 0;
    const last = Math.round((taps[taps.length - 1] - phase) / period);
    this.buildChart(last + Math.max(4, Math.ceil((this.cfg.approach + 500) / period)));
    this.clock.lock();
    this.state = 'play';
    $('countin').classList.add('hidden');
  }
  press(lane, id) {
    this.pressed[lane] = 1;
    if (this.state === 'countin') { this.countTap(this.t()); return; }
    if (this.state !== 'play') return;
    const now = this.t();
    let best = null, bd = 1e9;
    for (const n of this.notes) {
      if (n.state || n.lane !== lane) continue;
      const d = now - this.beatTime(n.beat);
      if (d < -WIN.good) break;
      if (Math.abs(d) < bd) { bd = Math.abs(d); best = n; }
    }
    if (!best || bd > WIN.good) return;     // stray taps don't cost anything
    const err = now - this.beatTime(best.beat);
    const j = bd <= WIN.perfect ? 'perfect' : bd <= WIN.great ? 'great' : 'good';
    this.award(j, lane);
    best.state = best.len ? 1 : 2;
    if (best.len) this.held.set(id, best);
    // drift correction for Spotify playback: nudge the grid toward the player's timing
    if (!this.isDemo) this.correction += Math.max(-8, Math.min(8, err * 0.1));
    if (this.sounds) tick(j === 'perfect' ? 880 : 660);
  }
  release(id, lane) {
    this.pressed[lane] = 0;
    const n = this.held.get(id); if (!n) return;
    this.held.delete(id);
    if (n.state !== 1) return;
    const end = this.beatTime(n.beat + n.len);
    if (this.t() < end - WIN.great) { n.state = 2; this.breakCombo('hold broken'); }
  }
  award(j, lane) {
    this.counts[j]++; this.combo++; this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.mult = Math.min(4, 1 + Math.floor(this.combo / 10));
    this.score += PTS[j] * this.mult;
    this.judge = { text: j, at: performance.now(), lane };
    for (let i = 0; i < (j === 'perfect' ? 14 : 8); i++) this.fx.push({ lane, x: (Math.random() - 0.5) * 2, y: -Math.random() * 2, vx: (Math.random() - 0.5) * 3, vy: -2 - Math.random() * 4, life: 1, c: COLORS[lane] });
  }
  breakCombo(text) { this.counts.miss++; this.combo = 0; this.mult = 1; this.judge = { text: text || 'miss', at: performance.now(), lane: -1 }; }
  onExternalPause() { if (this.state === 'play' || this.state === 'countin') this.pause(true); }
  async pause(external) {
    if (this.state === 'paused' || this.state === 'done') return;
    this.prevState = this.state; this.state = 'paused';
    if (!external) await this.clock.pause();
    $('pauseMenu').classList.remove('hidden');
  }
  async resume() {
    $('pauseMenu').classList.add('hidden');
    await this.clock.resume();
    this.state = this.prevState;
  }
  async finish() {
    if (this.state === 'done') return;
    this.state = 'done';
    cancelAnimationFrame(this.raf);
    await this.clock.stop(true);
    showResults(this);
  }
  destroy(pauseSpotify = true) { this.state = 'done'; cancelAnimationFrame(this.raf); this.clock.stop(pauseSpotify); }

  frame = () => {
    if (this.state === 'done') return;
    this.raf = requestAnimationFrame(this.frame);
    const now = this.t();
    if (this.state === 'play') {
      for (const n of this.notes) {
        const tt = this.beatTime(n.beat);
        if (tt - now > WIN.good) break;
        if (n.state === 0 && now - tt > WIN.good) { n.state = 2; this.breakCombo(); }
        if (n.state === 1 && now >= this.beatTime(n.beat + n.len)) { n.state = 2; this.score += 100 * this.mult; this.combo++; this.maxCombo = Math.max(this.maxCombo, this.combo); }
      }
      const lastNote = this.notes[this.notes.length - 1];
      if ((lastNote && now > this.beatTime(lastNote.beat + lastNote.len) + 1500) || now > this.track.duration_ms - 500 || this.clock.ended) this.finish();
    }
    $('progress').firstChild.style.width = Math.min(100, 100 * this.clock.now() / this.track.duration_ms) + '%';
    $('score').textContent = this.score.toLocaleString();
    draw(this, now);
  };
}

/* rendering: a perspective highway, gems falling toward the hit line */
function geom() {
  const hitY = H - Math.max(120, H * 0.16), horizon = H * 0.08;
  const half = Math.min(W * 0.48, 260);
  return { hitY, horizon, half, cx: W / 2 };
}
// p = 1 at the hit line, 0 at spawn. Returns screen y and scale.
function proj(g, p) { const s = 1 / (1 + (1 - p) * 3); return { y: g.horizon + (g.hitY - g.horizon) * (s - 0.25) / 0.75, s }; }
function laneX(g, lane, s) { return g.cx + ((lane + 0.5) / LANES - 0.5) * 2 * g.half * s; }

function draw(gm, now) {
  const g = geom();
  ctx.clearRect(0, 0, W, H);
  // highway
  const top = proj(g, 0), bot = proj(g, 1.15);
  ctx.beginPath();
  ctx.moveTo(g.cx - g.half * top.s, top.y); ctx.lineTo(g.cx + g.half * top.s, top.y);
  ctx.lineTo(g.cx + g.half * bot.s, bot.y); ctx.lineTo(g.cx - g.half * bot.s, bot.y); ctx.closePath();
  const hg = ctx.createLinearGradient(0, top.y, 0, g.hitY);
  hg.addColorStop(0, 'rgba(20,10,50,0.2)'); hg.addColorStop(1, 'rgba(20,10,50,0.75)');
  ctx.fillStyle = hg; ctx.fill();
  // lane dividers
  ctx.lineWidth = 1;
  for (let i = 0; i <= LANES; i++) {
    const f = i / LANES - 0.5;
    ctx.strokeStyle = i === 0 || i === LANES ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.moveTo(g.cx + f * 2 * g.half * top.s, top.y); ctx.lineTo(g.cx + f * 2 * g.half * bot.s, bot.y); ctx.stroke();
  }
  const A = gm.cfg.approach;
  // beat lines scrolling with the music
  if (gm.period) {
    const b0 = Math.ceil((now - gm.phase - gm.correction) / gm.period), b1 = Math.floor((now + A - gm.phase - gm.correction) / gm.period);
    for (let b = b0; b <= b1; b++) {
      const p = 1 - (gm.beatTime(b) - now) / A; const q = proj(g, p);
      ctx.strokeStyle = b % 4 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.07)';
      ctx.beginPath(); ctx.moveTo(g.cx - g.half * q.s, q.y); ctx.lineTo(g.cx + g.half * q.s, q.y); ctx.stroke();
    }
  }
  // lane press glow + receptors
  for (let l = 0; l < LANES; l++) {
    const x = laneX(g, l, 1), w = g.half * 2 / LANES;
    if (gm.pressed[l]) {
      const gr = ctx.createLinearGradient(0, g.hitY - 220, 0, g.hitY);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, COLORS[l] + '55');
      ctx.fillStyle = gr; ctx.fillRect(x - w / 2, g.hitY - 220, w, 220);
    }
    ctx.lineWidth = 3; ctx.strokeStyle = COLORS[l];
    ctx.globalAlpha = gm.pressed[l] ? 1 : 0.55;
    ctx.beginPath(); ctx.arc(x, g.hitY, w * 0.32, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // notes (draw far ones first)
  const vis = [];
  for (const n of gm.notes) {
    const tt = gm.beatTime(n.beat);
    if (tt - now > A) break;
    const tEnd = gm.beatTime(n.beat + n.len);
    if (n.state === 2) continue;
    if (tEnd < now - 200) continue;
    vis.push(n);
  }
  for (let i = vis.length - 1; i >= 0; i--) {
    const n = vis[i], tt = gm.beatTime(n.beat), w = g.half * 2 / LANES;
    if (n.len) {   // hold tail
      const pa = Math.min(1, 1 - (tt - now) / A), pb = Math.max(0, 1 - (gm.beatTime(n.beat + n.len) - now) / A);
      const a = proj(g, n.state === 1 ? 1 : pa), b = proj(g, pb);
      ctx.fillStyle = COLORS[n.lane] + (n.state === 1 ? 'cc' : '77');
      const xa = laneX(g, n.lane, a.s), xb = laneX(g, n.lane, b.s);
      ctx.beginPath(); ctx.moveTo(xa - w * 0.14 * a.s, a.y); ctx.lineTo(xa + w * 0.14 * a.s, a.y); ctx.lineTo(xb + w * 0.14 * b.s, b.y); ctx.lineTo(xb - w * 0.14 * b.s, b.y); ctx.fill();
      if (n.state === 1) continue;
    }
    const p = 1 - (tt - now) / A; const q = proj(g, p);
    const x = laneX(g, n.lane, q.s), rw = w * 0.4 * q.s, rh = w * 0.17 * q.s;
    ctx.shadowColor = COLORS[n.lane]; ctx.shadowBlur = 16 * q.s;
    ctx.fillStyle = COLORS[n.lane];
    rrect(x - rw, q.y - rh, rw * 2, rh * 2, rh); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; rrect(x - rw * 0.7, q.y - rh * 0.55, rw * 1.4, rh * 0.5, rh * 0.25); ctx.fill();
  }
  // particles
  for (const f of gm.fx) {
    f.x += f.vx * 0.016 * 4; f.y += f.vy; f.vy += 0.25; f.life -= 0.03;
    ctx.globalAlpha = Math.max(0, f.life); ctx.fillStyle = f.c;
    ctx.fillRect(laneX(g, f.lane, 1) + f.x * 20, g.hitY + f.y, 4, 4);
  }
  ctx.globalAlpha = 1;
  gm.fx = gm.fx.filter(f => f.life > 0);
  // judgment + combo
  const jd = gm.judge, age = jd ? performance.now() - jd.at : 9e9;
  if (age < 500) {
    const k = 1 + Math.max(0, 0.25 - age / 1000);
    ctx.globalAlpha = 1 - age / 500;
    ctx.font = `700 ${Math.round(30 * k)}px "Chakra Petch", sans-serif`; ctx.textAlign = 'center';
    ctx.fillStyle = { perfect: '#ffe14d', great: '#20d5ff', good: '#b9f', miss: '#ff5060' }[jd.text] || '#ff5060';
    ctx.fillText(jd.text.toUpperCase(), W / 2, H * 0.42);
    ctx.globalAlpha = 1;
  }
  if (gm.combo >= 5) {
    ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '700 44px "Chakra Petch", sans-serif'; ctx.fillText(gm.combo, W / 2, H * 0.34);
    ctx.font = '600 13px Inter, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText(`combo · ×${gm.mult}`, W / 2, H * 0.34 + 20);
  }
}
function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

// input: each touch picks the lane under it (anywhere on screen, by column)
const touchLane = new Map();
function laneAt(clientX) {
  const g = geom(), x = clientX - cv.getBoundingClientRect().left;
  const f = (x - (g.cx - g.half)) / (2 * g.half);
  return Math.max(0, Math.min(LANES - 1, Math.floor(f * LANES)));
}
cv.addEventListener('pointerdown', e => {
  e.preventDefault(); if (!game) return;
  const l = laneAt(e.clientX); touchLane.set(e.pointerId, l); game.press(l, e.pointerId);
});
const up = e => { if (!game) return; const l = touchLane.get(e.pointerId); if (l == null) return; touchLane.delete(e.pointerId); game.release(e.pointerId, l); };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
// keyboard for desktop testing: D F J K
const KEYS = { d: 0, f: 1, j: 2, k: 3 };
addEventListener('keydown', e => { if (!game || e.repeat || !(e.key in KEYS)) return; game.press(KEYS[e.key], 'k' + e.key); });
addEventListener('keyup', e => { if (!game || !(e.key in KEYS)) return; game.release('k' + e.key, KEYS[e.key]); });
document.addEventListener('visibilitychange', () => { if (document.hidden && game && game.state === 'play' && game.isDemo) game.pause(); });

/* ---------- 7. screens ---------- */
const SCREENS = ['setup', 'library', 'game', 'results'];
function showScreen(id) { SCREENS.forEach(s => $(s).classList.toggle('hidden', s !== id)); }
function setBg(url) { $('bg').style.backgroundImage = url && /^https:\/\/i\.scdn\.co\//.test(url) ? `url("${url}")` : ''; }

let diff = store.get('diff', 'normal');
let tracks = [], nextUrl = null, lastPlayed = null;
let groupBy = store.get('groupBy', 'recent');
const meta = { genre: store.get('genres', {}), bpm: store.get('bpm', {}) };   // artistId -> genre, trackId -> bpm

// broad genre buckets from Spotify's artist genre tags
const BUCKETS = [['Hip-hop & rap', /hip hop|rap|trap|drill|grime/], ['R&B & soul', /r&b|soul|funk/], ['Electronic & dance', /edm|house|techno|electro|dubstep|trance|drum and bass|dnb|bass music|big room/],
  ['Latin', /latin|reggaeton|urbano|salsa|bachata|corrido/], ['Country', /country|americana/], ['Metal & hard rock', /metal|hardcore|punk/], ['Rock', /rock|grunge|emo/],
  ['Indie & alternative', /indie|alternative|alt /], ['Pop', /pop/], ['Jazz & blues', /jazz|blues/]];
function bucket(genres) { const g = (genres || []).join(' | '); if (!g) return null; for (const [name, re] of BUCKETS) if (re.test(g)) return name; return 'Other'; }
function genreOf(tr) { const a = tr.artists[0]; return (a && meta.genre[a.id]) || 'Genre unknown'; }
function tempoOf(tr) { const b = meta.bpm[tr.id]; if (b === undefined) return 'Finding tempo…'; if (!b) return 'Tempo set by your taps'; return b < 95 ? 'Chill (under 95 BPM)' : b < 125 ? 'Groove (95–125 BPM)' : b < 150 ? 'Fast (125–150 BPM)' : 'Frantic (150+ BPM)'; }

function renderDiff() { document.querySelectorAll('#groupSeg button').forEach(b => { b.classList.toggle('on', b.dataset.g === groupBy); b.setAttribute('aria-checked', b.dataset.g === groupBy); }); }

function trackRow(tr, best) {
  const li = document.createElement('li');
  const img = document.createElement('img');
  const im = tr.album.images; img.alt = ''; img.loading = 'lazy';
  if (im.length) img.src = (im[im.length - 2] || im[0]).url;
  const t = document.createElement('div'); t.className = 't';
  const n = document.createElement('div'); n.className = 'n'; n.textContent = tr.name;
  const a = document.createElement('div'); a.className = 'a';
  const bpm = meta.bpm[tr.id];
  a.textContent = tr.artists.map(x => x.name).join(', ') + (bpm ? ' · ' + Math.round(bpm) + ' BPM' : '');
  const pills = document.createElement('div'); pills.className = 'pills';
  for (const d of ['easy', 'normal', 'hard']) {
    const b = document.createElement('button'); b.className = 'pill ' + d;
    const g = (best[tr.id + '|' + d] || {}).grade;
    b.textContent = DIFF[d].label + (g ? ' · ' + g : '');
    b.setAttribute('aria-label', `Play ${tr.name} on ${DIFF[d].label}` + (g ? `, best ${g}` : ''));
    b.addEventListener('click', e => { e.stopPropagation(); play(tr, d); });
    pills.appendChild(b);
  }
  t.append(n, a, pills);
  li.append(img, t);
  li.addEventListener('click', () => play(tr, diff));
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

// genre + tempo info for the loaded likes, fetched in the background and cached
let metaBusy = false;
async function fillMeta() {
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
    for (const tr of tracks) {
      if (meta.bpm[tr.id] === undefined) { await lookupBpm(tr); meta.bpm = store.get('bpm', {}); renderTracks(); }
    }
  } finally { metaBusy = false; }
}

async function loadLikes(more) {
  $('libStatus').textContent = 'Loading your likes…';
  try {
    const j = await apiJson(more && nextUrl ? nextUrl.replace('https://api.spotify.com/v1', '') : '/me/tracks?limit=20');
    tracks = (more ? tracks : []).concat(j.items.map(i => i.track).filter(t => t && t.id && !t.is_local));
    nextUrl = j.next;
    $('libStatus').textContent = tracks.length ? `Your ${tracks.length} most recent likes. Pick Easy, Normal or Hard on any song.` : 'No liked songs yet. Like a few on Spotify, search above, or play the demo.';
    $('moreBtn').classList.toggle('hidden', !nextUrl);
    renderTracks();
    fillMeta();
  } catch (e) { $('libStatus').textContent = 'Could not load your likes: ' + e.message; }
}

// rough search: your likes first (fuzzy), then Spotify's catalogue
let searchResults = [], searchSeq = 0, searchTimer = null;
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\(.*?\)|\[.*?\]|feat\..*$/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
function lev(a, b) { const m = a.length, n = b.length; if (!m || !n) return m || n; let prev = Array.from({ length: n + 1 }, (_, i) => i); for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; } return prev[n]; }
// 0..1, how well query q matches text: whole-word typo-tolerant matching
function fuzzy(q, text) {
  const qw = norm(q).split(' ').filter(Boolean), tw = norm(text).split(' ').filter(Boolean);
  if (!qw.length || !tw.length) return 0;
  let sc = 0;
  for (const w of qw) { let b = 0; for (const t of tw) { const d = t.startsWith(w) ? 0 : lev(w, t.slice(0, Math.max(w.length, 1) + 1)); b = Math.max(b, 1 - d / Math.max(w.length, 3)); } sc += Math.max(0, b); }
  return sc / qw.length;
}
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
    if (!remote.length) {   // loosen: drop the last word, then try each long word alone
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
  // rerank Spotify's results by how closely they match what you typed
  remote = remote.map((tr, i) => ({ tr, s: fuzzy(q, label(tr)) - i * 0.01 })).sort((a, b) => b.s - a.s).map(x => x.tr);
  const seen = new Set();
  searchResults = [...local, ...remote].filter(t => !seen.has(t.id) && seen.add(t.id)).slice(0, 12);
  const exact = searchResults[0] && fuzzy(q, label(searchResults[0])) > 0.95;
  $('searchHead').textContent = !searchResults.length ? 'Nothing found. Try the artist name too.' : exact ? 'Results' : 'Did you mean one of these?';
  renderList($('searchList'), searchResults, null);
  searchResults.forEach(tr => { if (meta.bpm[tr.id] === undefined) lookupBpm(tr).then(() => { meta.bpm = store.get('bpm', {}); }); });
}

async function play(track, d) {
  if (d) { diff = d; store.set('diff', d); }
  if (game) game.destroy(false);
  lastPlayed = track;
  const im = track.album.images; setBg(im.length ? im[0].url : '');
  if (track.id === 'demo') audioCtx();       // must happen inside the tap
  game = new Game(track, diff);
  touchLane.clear();
  await game.start();
}
function quit() { if (game) game.destroy(); game = null; $('pauseMenu').classList.add('hidden'); $('countin').classList.add('hidden'); setBg(''); const lib = store.get('tok') && !EMBED; showScreen(lib ? 'library' : 'setup'); if (lib) renderTracks(); }

function showResults(gm) {
  const c = gm.counts;
  const total = c.perfect + c.great + c.good + c.miss || 1;
  const acc = (c.perfect + c.great * 0.7 + c.good * 0.4) / total;
  const grade = c.miss === 0 && c.great + c.good === 0 && total > 1 ? 'S+' : acc >= 0.95 ? 'S' : acc >= 0.88 ? 'A' : acc >= 0.78 ? 'B' : acc >= 0.65 ? 'C' : 'D';
  $('grade').textContent = grade;
  $('resTitle').textContent = gm.track.name;
  $('resArtist').textContent = gm.track.artists.map(a => a.name).join(', ') + ' · ' + DIFF[gm.diff].label;
  const st = [['Score', gm.score.toLocaleString()], ['Accuracy', (acc * 100).toFixed(1) + '%'], ['Max combo', gm.maxCombo], ['Perfect', c.perfect], ['Great', c.great], ['Good', c.good], ['Miss', c.miss], ['Notes', c.perfect + c.great + c.good + c.miss]];
  const box = $('resStats'); box.textContent = '';
  for (const [k, v] of st) { const d = document.createElement('div'); const b = document.createElement('b'); b.textContent = v; const s = document.createElement('span'); s.textContent = k; d.append(b, s); box.appendChild(d); }
  const best = store.get('best', {}), key = gm.track.id + '|' + gm.diff, prev = best[key];
  if (!prev || gm.score > prev.score) { best[key] = { score: gm.score, grade }; store.set('best', best); $('resBest').textContent = prev ? 'New best! Previous: ' + prev.score.toLocaleString() : 'First clear!'; }
  else $('resBest').textContent = 'Best: ' + prev.score.toLocaleString() + ' (' + prev.grade + ')';
  game = null;
  showScreen('results');
}

// wiring
$('redirectUri').textContent = REDIRECT;
$('clientId').value = store.get('clientId', '2db5627480fb44c2b27c189919b18070');
$('copyRedirect').onclick = async () => { try { await navigator.clipboard.writeText(REDIRECT); $('copyRedirect').textContent = 'Copied'; } catch { $('copyRedirect').textContent = 'Select it'; } };
$('connectBtn').onclick = login;
$('demoBtn').onclick = $('demoBtn2').onclick = () => play(DEMO);
$('moreBtn').onclick = () => loadLikes(true);
$('groupSeg').onclick = e => { const g = e.target.dataset && e.target.dataset.g; if (!g) return; groupBy = g; store.set('groupBy', g); renderDiff(); renderTracks(); };
$('search').addEventListener('input', e => { clearTimeout(searchTimer); const v = e.target.value; searchTimer = setTimeout(() => runSearch(v), 350); });
$('search').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(searchTimer); runSearch(e.target.value); e.target.blur(); } });
$('clearSearch').onclick = () => { $('search').value = ''; runSearch(''); };
$('pauseBtn').onclick = () => game && game.pause();
$('resumeBtn').onclick = () => game && game.resume();
$('restartBtn').onclick = () => { $('pauseMenu').classList.add('hidden'); if (lastPlayed) play(lastPlayed); };
$('quitBtn').onclick = quit;
$('finishBtn').onclick = () => { $('pauseMenu').classList.add('hidden'); game && game.finish(); };
$('manualBtn').onclick = $('manualBtn2').onclick = e => play(manualTrack($(e.currentTarget.id === 'manualBtn' ? 'manualName' : 'manualName2').value));
$('againBtn').onclick = () => lastPlayed && play(lastPlayed);
$('backBtn').onclick = quit;
$('logoutBtn').onclick = () => { store.del('tok'); tracks = []; showScreen('setup'); };
$('offset').value = settings.offset; $('offsetVal').textContent = settings.offset + ' ms';
$('offset').oninput = e => { settings.offset = +e.target.value; store.set('offset', settings.offset); $('offsetVal').textContent = settings.offset + ' ms'; };
$('hitSounds').checked = settings.hitSounds;
$('hitSounds').onchange = e => { settings.hitSounds = e.target.checked; store.set('hitSounds', settings.hitSounds); };
renderDiff();

(async () => {
  if (EMBED) { document.body.classList.add('embed'); showScreen('setup'); return; }
  await handleRedirect();
  if (store.get('tok')) { showScreen('library'); loadLikes(false); }
  else showScreen('setup');
})();

// expose a tiny hook for automated tests
window.__ll = { genChart, fuzzy, get game() { return game; } };
})();
