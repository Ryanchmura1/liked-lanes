/* TapTap: a rhythm shooter on rails, built from your own music files.
   Plain script, no build step. Sections:
   1. helpers + storage      2. your songs: tags, import, silent level building
   3. clock + demo song      4. the ride (shoot, hold, dodge)
   5. recording a take       6. screens / UI wiring
   Songs stay on this device (IndexedDB). analysis.js listens to added songs,
   groove.js turns what it hears into beat maps, world.js draws. */
(() => {
'use strict';

/* ---------- 1. helpers + storage ---------- */
const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('ll_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ll_' + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem('ll_' + k); } catch {} },
};
const EMBED = !!window.LL_EMBED;          // running inside Claude
const settings = { offset: store.get('offset', 0), gun: store.get('gun', 'auto'), safe: store.get('safe', false), shake: store.get('shake', true) };
// v18: Spotify is gone; clear what it left behind, once
if (!store.get('v18', false)) {
  for (const k of ['tok', 'clientId', 'clips', 'quick', 'listened', 'files', 'saved', 'genres', 'bpm', 'best', 'lvlv', 'learn', 'micBlocked', 'buildDevice', 'playMode2', 'groupBy', 'verifier']) store.del(k);
  try { indexedDB.deleteDatabase('liked-lanes'); } catch {}
  store.set('v18', true);
}
const DIFF = {
  easy:   { approach: 1650, label: 'Easy',   lanes: 3, sub: 'Can\'t lose' },
  normal: { approach: 1450, label: 'Normal', lanes: 3, sub: 'Can\'t lose' },
  hard:   { approach: 1250, label: 'Hard',   lanes: 3, sub: 'Armor matters' },
  expert: { approach: 1100, label: 'Expert', lanes: 3, sub: 'Armor matters' },
};
const theme = () => ({ name: 'Midnight', colors: ['#dfe3ff', '#aab4ff', '#7f8cff', '#c4cbff'], ink: '#b8c0ff' });   // the recording screen
const WIN = { perfect: 55, great: 105, good: 165 };   // ms either side
const PTS = { perfect: 300, great: 200, good: 100 };
const LEAD_IN = 2600;                                  // ms before the song starts
const LV = 2;                                          // level format; bump to rebuild every level

function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const fmtT = ms => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

function dialog(title, text) {
  $('dlgTitle').textContent = title;
  $('dlgText').textContent = text;
  $('dialog').classList.remove('hidden');
  return new Promise(res => { $('dlgOk').onclick = () => { $('dialog').classList.add('hidden'); res(); }; });
}

// IndexedDB: a: audio file, l: level, c: cover picture. Falls back to memory
// where storage is blocked (inside Claude), so the game still works there.
const idb = (() => {
  let dbp = null; const mem = new Map();
  const open = () => dbp || (dbp = new Promise((ok, no) => { const r = indexedDB.open('liked-lanes-songs', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
  const run = (mode, fn) => open().then(db => new Promise((ok, no) => { const tx = db.transaction('kv', mode); const req = fn(tx.objectStore('kv')); tx.oncomplete = () => ok(req && req.result); tx.onerror = () => no(tx.error); }));
  return {
    get: k => run('readonly', st => st.get(k)).then(v => v === undefined ? mem.get(k) : v).catch(() => mem.get(k)),
    set: (k, v) => run('readwrite', st => st.put(v, k)).catch(() => { mem.set(k, v); }),
    del: k => { mem.delete(k); return run('readwrite', st => st.delete(k)).catch(() => {}); },
  };
})();
try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch {}

/* ---------- 2. your songs ----------
   Each song: { id, title, artist, album, genre, dur, bpm, added, cover, lv, err }.
   The list lives in localStorage; audio, level and cover in IndexedDB. */
let songs = store.get('songs', []);
const saveSongs = () => store.set('songs', songs);
const byId = id => songs.find(s => s.id === id);

// ID3v2 tags (MP3): title, artist, album, genre and the cover picture
function readID3(u8) {
  if (u8.length < 10 || u8[0] !== 0x49 || u8[1] !== 0x44 || u8[2] !== 0x33) return null;
  const ver = u8[3], flags = u8[5];
  const syncsafe = (a, i) => (a[i] & 127) << 21 | (a[i + 1] & 127) << 14 | (a[i + 2] & 127) << 7 | (a[i + 3] & 127);
  const size = syncsafe(u8, 6), end = Math.min(u8.length, 10 + size);
  let p = 10;
  if (flags & 0x40) p += ver === 4 ? syncsafe(u8, 10) : ((u8[10] << 24 | u8[11] << 16 | u8[12] << 8 | u8[13]) + 4);
  const out = {};
  const text = (b) => {
    const enc = b[0], d = b.subarray(1);
    let s;
    if (enc === 1 || enc === 2) {
      let le = enc === 1, o = 0;
      if (enc === 1 && d[0] === 0xFE && d[1] === 0xFF) { le = false; o = 2; } else if (enc === 1 && d[0] === 0xFF && d[1] === 0xFE) { o = 2; }
      s = new TextDecoder(le ? 'utf-16le' : 'utf-16be').decode(d.subarray(o, o + ((d.length - o) & ~1)));
    } else s = new TextDecoder(enc === 3 ? 'utf-8' : 'latin1').decode(d);
    return s.replace(/\0+$/, '').split('\0').filter(Boolean).join('/').trim();
  };
  while (p + 10 <= end) {
    const id = String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], u8[p + 3]);
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const fs = ver === 4 ? syncsafe(u8, p + 4) : (u8[p + 4] << 24 | u8[p + 5] << 16 | u8[p + 6] << 8 | u8[p + 7]) >>> 0;
    const body = u8.subarray(p + 10, Math.min(end, p + 10 + fs));
    if (id === 'TIT2') out.title = text(body);
    else if (id === 'TPE1') out.artist = text(body);
    else if (id === 'TALB') out.album = text(body);
    else if (id === 'TCON') out.genre = text(body).replace(/^\((\d+)\)/, '');
    else if (id === 'APIC' && !out.pic) {
      const enc = body[0]; let i = 1; while (i < body.length && body[i]) i++;
      const mime = new TextDecoder('latin1').decode(body.subarray(1, i)) || 'image/jpeg'; i += 2;   // picture type
      if (enc === 1 || enc === 2) { while (i + 1 < body.length && (body[i] || body[i + 1])) i += 2; i += 2; } else { while (i < body.length && body[i]) i++; i++; }
      if (i < body.length) out.pic = new Blob([body.slice(i)], { type: /^image\//.test(mime) ? mime : 'image/jpeg' });
    }
    p += 10 + fs;
  }
  return out;
}
// "Artist - Title.mp3", with "01 " track numbers dropped
function fromName(name) {
  const base = name.replace(/\.[^.]+$/, '').replace(/^\d{1,3}[\s.\-_]+/, '').replace(/_/g, ' ').trim();
  const i = base.indexOf(' - ');
  return i > 0 ? { artist: base.slice(0, i).trim(), title: base.slice(i + 3).trim() } : { title: base };
}

// cover pictures as object URLs, made once
const coverURL = new Map();
async function coverOf(s) {
  if (!s.cover) return '';
  if (coverURL.has(s.id)) return coverURL.get(s.id);
  const b = await idb.get('c:' + s.id); const u = b ? URL.createObjectURL(b) : '';
  coverURL.set(s.id, u); return u;
}

// Levels built ahead of time for Ryan's own songs (notes only, no audio):
// a file added on a new device that matches one is ready at once.
let hosted = null;
const loadHosted = () => hosted || (hosted = (EMBED ? Promise.resolve(null) : fetch('levels.json?v=' + VERSION_HOSTED).then(r => r.ok ? r.json() : null)).then(j => (j && j.lv === LV ? j.songs : [])).catch(() => []));
const VERSION_HOSTED = 21;
const ON_KEYS = ['t', 's', 'low', 'high', 'bright', 'pitch', 'sus'];
const packLevel = l => ({ ...l, onsets: l.onsets.map(o => ON_KEYS.map(k => o[k])) });
const unpackLevel = l => ({ ...l, onsets: l.onsets.map(a => Object.fromEntries(ON_KEYS.map((k, i) => [k, a[i]]))) });
async function hostedFor(s) {
  const list = await loadHosted();
  return list.find(h => h.id === s.id) || list.find(h => h.size === s.size && Math.abs(h.size) > 0) || list.find(h => norm(h.title) === norm(s.title) && norm(h.artist) === norm(s.artist)) || null;
}

// Beat maps made ahead of time for Ryan's songs (tools/melody: separated drums,
// bass, voice and instruments -> groove.js). Notes only, no audio. A song that
// matches one uses it, also when it was added long ago; every other song gets
// its map from the same rules, fed by what the phone heard in the file.
let charts = [];
const chartsReady = fetch('charts-30.json').then(r => r.ok ? r.json() : null)
  .then(j => { if (j && j.format === 2) charts = j.songs; }).catch(() => {});
const chartFor = s => s.demo ? null : charts.find(c => c.id === s.id) || charts.find(c => c.size === s.size) ||
  charts.find(c => norm(c.title) === norm(s.title) && norm(c.artist) === norm(s.artist) && Math.abs(c.dur - s.dur) < 1500) || null;
// Browsers trim the silent start of an MP3 differently (up to ~50 ms). Each
// chart carries the loudness outline (1 ms steps) of a stretch with sharp
// attacks; find where this device's decoding has it and return the shift in ms.
function chartShift(buffer, ref) {
  if (!ref) return 0;
  const R = 120, sr = buffer.sampleRate, n = ref.env.length, x = buffer.getChannelData(0), y = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : x;
  const env = new Float32Array(n + 2 * R);
  for (let i = 0; i < env.length; i++) {
    const a = Math.round((ref.t + i - R) * sr / 1000), b = Math.round((ref.t + i - R + 1) * sr / 1000);
    let m = 0; for (let k = Math.max(0, a); k < b && k < x.length; k++) m += Math.abs(x[k] + y[k]) / 2;
    env[i] = m / Math.max(1, b - a);
  }
  let best = -1, at = 0; const mr = ref.env.reduce((a, v) => a + v, 0) / n;
  for (let d = 0; d <= 2 * R; d++) {
    let mean = 0; for (let i = 0; i < n; i++) mean += env[i + d]; mean /= n;
    let xy = 0, xx = 0, yy = 0;
    for (let i = 0; i < n; i++) { const a = env[i + d] - mean, b = ref.env[i] - mr; xy += a * b; xx += a * a; yy += b * b; }
    const c = xy / (Math.sqrt(xx * yy) || 1); if (c > best) { best = c; at = d - R; }
  }
  return best > 0.6 ? at : 0;
}

const AUDIO_RE = /\.(mp3|m4a|aac|wav|flac|ogg|oga|opus|aif|aiff|caf|mp4)$/i;
const isAudio = f => (f.type && f.type.startsWith('audio/')) || AUDIO_RE.test(f.name);
async function addFiles(files) {
  files = [...files].filter(isAudio);
  if (!files.length) { dialog('No songs found', 'Pick music files like MP3 or M4A.'); return; }
  let added = 0, dup = 0;
  for (const f of files) {
    const id = 's' + hashStr(f.name + '|' + f.size).toString(36);
    if (byId(id)) { dup++; continue; }
    let tags = null;
    try { const head = new Uint8Array(await f.slice(0, 10).arrayBuffer()); if (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) { const sz = (head[6] & 127) << 21 | (head[7] & 127) << 14 | (head[8] & 127) << 7 | (head[9] & 127); tags = readID3(new Uint8Array(await f.slice(0, 10 + sz).arrayBuffer())); } } catch {}
    const fn = fromName(f.name), t = tags || {};
    const s = { id, title: t.title || fn.title, artist: (t.artist || fn.artist || 'Unknown artist').replace(/\s*\/\s*/g, ', '), album: t.album || '', genre: t.genre || '', dur: 0, bpm: 0, added: Date.now() + added, cover: false, lv: 0, file: f.name, size: f.size };
    try {
      await idb.set('a:' + id, f);
      if (t.pic) { await idb.set('c:' + id, t.pic); s.cover = true; }
      const h = await hostedFor(s);
      if (h) { await idb.set('l:' + id, { lv: LV, ...unpackLevel(h.level) }); s.lv = LV; s.bpm = h.bpm; s.dur = h.dur; }
    } catch { continue; }
    songs.unshift(s); added++;
  }
  saveSongs(); renderTracks(); queueBuild();
  if (dup && !added) $('libStatus').textContent = 'Those songs are already in your list.';
}
async function removeSong(id) {
  songs = songs.filter(s => s.id !== id); saveSongs();
  for (const k of ['a:', 'l:', 'c:', 'r:']) await idb.del(k + id);
  const u = coverURL.get(id); if (u) URL.revokeObjectURL(u); coverURL.delete(id);
  const best = store.get('best', {}); for (const k of Object.keys(best)) if (k.startsWith(id + '|')) delete best[k]; store.set('best', best);
  renderTracks();
}

// Silent level building: one song at a time, decoded and analyzed here.
// Nothing is played. Rows stay grey until their level is ready.
const build = { busy: false, cur: null };
const needsBuild = s => s.lv !== LV && !s.err;
async function queueBuild() {
  if (build.busy) return; build.busy = true;
  renderStatus();
  let s;
  while ((s = songs.find(needsBuild))) {
    build.cur = s.id; renderTracks(); renderStatus();
    try {
      // a ready-made level for this song? then nothing to build
      const h = await hostedFor(s);
      if (h) { await idb.set('l:' + s.id, { lv: LV, ...unpackLevel(h.level) }); s.lv = LV; s.bpm = h.bpm; s.dur = h.dur; throw 'done'; }
      const blob = await idb.get('a:' + s.id);
      if (!blob) throw new Error('missing');
      const buf = await LLAnalysis.decode(await blob.arrayBuffer());
      await sleep(20);
      const an = LLAnalysis.analyze(buf);
      const r1 = v => Math.round(v * 10) / 10, r3 = v => Math.round(v * 1000) / 1000;
      await idb.set('l:' + s.id, { lv: LV, bpm: an.bpm, period: an.period, phase: an.phase, warp: an.warp, duration: an.duration,
        energy: an.energy.map(r3), onsets: an.onsets.map(o => ({ t: r1(o.t), s: r3(o.s), low: r3(o.low), high: r3(o.high), bright: r3(o.bright), pitch: r3(o.pitch), sus: Math.round(o.sus) })) });
      s.lv = LV; s.bpm = Math.round(an.bpm); s.dur = Math.round(an.duration);
    } catch (e) { if (e !== 'done') s.err = true; }
    saveSongs(); build.cur = null; renderTracks(); renderStatus();
    await sleep(60);
  }
  build.busy = false; renderStatus();
}
function renderStatus() {
  const n = songs.length, ready = songs.filter(s => s.lv === LV).length;
  $('prepBar').classList.toggle('hidden', !build.busy);
  $('prepBar').firstChild.style.width = (n ? ready / n * 100 : 0) + '%';
  $('libStatus').textContent = !n ? '' : build.busy ? `Listening to your songs. ${ready} of ${n} ready` : `${n} song${n === 1 ? '' : 's'}` + (songs.some(s => s.err) ? `, ${songs.filter(s => s.err).length} couldn't be read` : '');
  $('empty').classList.toggle('hidden', n > 0);
  for (const id of ['libTools', 'editBtn', 'demoBtn2']) $(id).classList.toggle('hidden', n === 0);
  if (!n && editing) { editing = false; renderSegs(); }
}

/* ---------- 3. clock + demo song ---------- */
let actx;
function audioCtx() {
  if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
  if (actx.state === 'suspended') actx.resume();
  return actx;
}
function setAudioSession(type) { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch {} }

// The game plays the song itself, so time comes from the audio clock: notes can't drift.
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
  seek(ms) {
    if (this.src) { this.src.onended = null; try { this.src.stop(); } catch {} }
    this.src = actx.createBufferSource(); this.src.buffer = this.buffer; this.src.connect(this.gain);
    this.src.onended = () => { this.ended = true; };
    const at = actx.currentTime + 0.05;
    this.t0 = at - ms / 1000; this.src.start(at, ms / 1000);
    this.ended = false; this.paused = false; actx.resume();
  }
  stop() {
    if (!this.src) return;
    try { const t = actx.currentTime; this.gain.gain.setValueAtTime(this.gain.gain.value, t); this.gain.gain.linearRampToValueAtTime(0, t + 0.4); this.src.stop(t + 0.45); } catch {}
    this.src = null;
    if (actx.state === 'suspended') actx.resume();
  }
  lock() {}
}

// Demo: a synthesized song rendered offline, then analyzed like any clip.
const DEMO = { id: 'demo', title: 'Neon Drive', artist: 'Built-in demo', demo: true };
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


/* ---------- 4. the ride ----------
   You are carried forward at a steady speed tied to the beat. Every target has
   a time, a lane (left, middle, right) and stands exactly where it will be
   DIST metres ahead of you at that time. Left thumb, right thumb: a tap fires
   at the next target in that third of the screen, so aiming is never fiddly. */
const DIST = 6.4;
let game = null;
let world = null, worldP = null;
// the 3D world is made once and kept
function getWorld() {
  return worldP || (worldP = (async () => {
    try { const w = new TTWorld($('gl')); const g = store.get('gov30', null); if (g && g.s) w.scale = g.s; w.noRefl = !!(g && g.nr); await w.load(''); world = w; paint(); return w; }
    catch (e) { console.warn('3D', e); worldP = null; return null; }
  })());
}
// which of the two pictures is on: the ride (3D) or the recording board (2D)
function stage(three) { $('gl').classList.toggle('hidden', !three); $('cv').classList.toggle('hidden', three); $('game').classList.toggle('flat', !three); }

/* gun and impact sounds, made once from noise and a falling tone */
const snd = {
  ok: false,
  make(c) {
    if (this.ok) return; this.ok = true; const sr = c.sampleRate, buf = (sec, f) => { const b = c.createBuffer(1, Math.round(sec * sr), sr), d = b.getChannelData(0); let ph = 0, lp = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = f(t, dp => (ph += dp / sr * 2 * Math.PI, Math.sin(ph)), (x, a) => (lp += (x - lp) * a)); } return b; }, n = () => Math.random() * 2 - 1;
    const sat = x => Math.tanh(x * 1.6);
    this.shot = [0, 1, 2].map(i => buf(0.26, (t, s, l) => sat(l(n(), 0.55 - 0.08 * i) * Math.exp(-t * 46) * 1.5 + s(62 + 190 * Math.exp(-t * 42)) * Math.exp(-t * 19) * 0.95 + n() * Math.exp(-t * 260) * 0.8) * 0.75));
    this.kill = [0, 1, 2].map(i => buf(0.34, (t) => (Math.sin(t * 6.283 * (2100 + 330 * i)) * 0.35 + Math.sin(t * 6.283 * (3170 + 410 * i)) * 0.25 + n() * 0.5 * Math.exp(-t * 40)) * Math.exp(-t * 17) * 0.34));
    this.tick_ = buf(0.05, t => n() * Math.exp(-t * 160) * 0.5);
    this.hurt = buf(0.5, (t, s, l) => sat(s(70 * Math.exp(-t * 5) + 32) * Math.exp(-t * 8) + l(n(), 0.12) * Math.exp(-t * 14)) * 0.9);
    this.wind = buf(0.42, (t, s, l) => l(n(), 0.05 + 0.25 * Math.sin(Math.min(1, t / 0.42) * Math.PI)) * Math.sin(Math.min(1, t / 0.42) * Math.PI) ** 2 * 0.8);
  },
  on() { if (settings.gun === 'on') return true; if (settings.gun === 'off') return false; return !(actx && ((actx.outputLatency || 0) + (actx.baseLatency || 0)) > 0.13); },
  play(b, vol = 1, pan = 0) { if (!actx || !this.on()) return; try { const s = actx.createBufferSource(), g = actx.createGain(); s.buffer = Array.isArray(b) ? b[Math.floor(Math.random() * b.length)] : b; s.playbackRate.value = 0.96 + Math.random() * 0.08; g.gain.value = vol; s.connect(g); if (actx.createStereoPanner) { const p = actx.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(actx.destination); } else g.connect(actx.destination); s.start(); } catch {} },
};

// the world's colours come from the album cover
async function songPalette(s) {
  const names = Object.keys(TTWorld.HUE), fall = names[hashStr(s.id || s.title) % names.length];
  try {
    const u = await coverOf(s); if (!u) return fall; const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = c.height = 24; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 24, 24); const d = x.getImageData(0, 0, 24, 24).data, bins = new Float32Array(36); let tot = 0;
    for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2], M = Math.max(r, g, b), m = Math.min(r, g, b), k = M - m; if (k < 22 || M < 36) continue; let h = M === r ? ((g - b) / k + 6) % 6 : M === g ? (b - r) / k + 2 : (r - g) / k + 4; const w = k / 255 * (0.4 + M / 425); bins[Math.floor(h * 6) % 36] += w; tot += w; }
    if (tot < 14) return 'bone'; let bi = 0, bv = 0; for (let i = 0; i < 36; i++) { const v = bins[i] + 0.6 * (bins[(i + 1) % 36] + bins[(i + 35) % 36]); if (v > bv) { bv = v; bi = i; } }
    const hue = bi * 10 + 5; let best = fall, bd = 1e9; for (const [n, h] of Object.entries(TTWorld.HUE)) { const q = Math.abs(((hue - h) % 360 + 540) % 360 - 180); if (q < bd) { bd = q; best = n; } } return best;
  } catch { return fall; }
}
// one place per part of the song; quiet parts get open or tall places, and the same part always looks the same
function plan(parts, palette, seed, toS) {
  const loud = ['alley', 'works', 'metro'], calm = ['bridge', 'nave'], tl = seed % 3, tc = (seed >>> 3) % 2, seen = new Map(); let nl = 0, nc = 0;
  const pals = [palette, ...TTWorld.NEXT[palette]], out = [];
  parts.forEach(([t, id, e], i) => {
    if (!seen.has(id)) { const n = seen.size, mix = e < 0.62 || (e > 0.95 && n % 3 === 2); const bio = mix ? calm[(tc + nc++) % 2] : loud[(tl + nl++) % 3]; seen.set(id, { bio, pal: pals[n % 3] }); }
    const q = seen.get(id), p = out[out.length - 1]; let bio = q.bio; if (p && p.bio === bio && p.pal === q.pal) { p.e = Math.max(p.e, e); return; }
    const s = i ? Math.round(toS(t) / TTWorld.L) * TTWorld.L : -1e9; if (p && s - p.s < TTWorld.L * 2.5 && i > 1) return; out.push({ s, bio, pal: q.pal, e });
  });
  return out;
}
const unpackChart = f => { let t = 0; const L = []; for (let i = 0; i < f.length; i += 3) { t += f[i]; L.push([t, f[i + 1] & 3, f[i + 2], f[i + 1] >> 2]); } return L; };

class Ride {
  constructor(track, diff, auto) {
    this.track = track; this.diff = diff; this.cfg = DIFF[diff]; this.auto = !!auto; this.shift = 0; this.state = 'loading';
    this.notes = []; this.first = 0; this.score = 0; this.combo = 0; this.maxCombo = 0; this.mult = 1; this.maxArmor = this.armor = diff === 'hard' ? 6 : diff === 'expert' ? 5 : 4;
    this.counts = { perfect: 0, great: 0, good: 0, miss: 0 }; this.dodged = 0; this.hits = 0; this.touch = new Map(); this.lean = 0; this.duck = 0; this.leanTo = 0; this.duckTo = 0; this.until = 0; this.heldKeys = new Set();
    this.lastSide = 1; this.kills = 0; this.dt = []; this.seen = store.get('seen30', { tap: 0, hold: 0, dodge: 0 });
  }
  async start() {
    showScreen('game'); stage(true); $('hudR').classList.add('off'); this.paintHud(true);
    $('introT').textContent = this.track.title; $('introA').textContent = this.track.artist; $('introD').textContent = this.cfg.label;
    $('loading').classList.remove('hidden'); $('loadText').textContent = 'Loading';
    let buffer, an, w;
    try {
      const c = audioCtx(); snd.make(c);
      const [ww, pack] = await Promise.all([getWorld(), (async () => {
        if (this.track.demo) { await renderDemo(); return [DEMO.clipBuffer, DEMO.an || (DEMO.an = LLAnalysis.analyze(DEMO.clipBuffer))]; }
        const [blob, lvl] = await Promise.all([idb.get('a:' + this.track.id), idb.get('l:' + this.track.id)]); if (!blob || !lvl) throw new Error('missing');
        const bytes = await blob.arrayBuffer(); return [await new Promise((ok, no) => { const p = c.decodeAudioData(bytes, ok, no); if (p && p.then) p.then(ok, no); }), lvl];
      })()]); w = ww; [buffer, an] = pack;
    } catch (e) { $('loading').classList.add('hidden'); if (this.state === 'done') return; await dialog('Couldn\'t load this song', 'Try adding the file again.'); return quit(); }
    if (this.state === 'done') return;
    if (!w) { $('loading').classList.add('hidden'); await dialog('3D is not available here', 'This phone or browser can\'t draw the ride (it needs WebGL 2). Try updating iOS or Chrome.'); return quit(); }
    this.w = w; w.resize(); await chartsReady; if (this.state === 'done') return;
    const mc = chartFor(this.track); let lv, parts, per, ph;
    if (mc) { this.shift = chartShift(buffer, mc.ref); lv = unpackChart(mc.levels[this.diff]); parts = mc.parts; per = mc.period; ph = mc.phase; }
    else { const m = this.track.demo ? (DEMO.map || (DEMO.map = TTGroove.build(TTGroove.hear(an, LLAnalysis.gridT, LLAnalysis.beatAt)))) : TTGroove.build(TTGroove.hear(an, LLAnalysis.gridT, LLAnalysis.beatAt)); lv = m[this.diff]; parts = m.parts; per = an.period; ph = an.phase; }
    this.duration = buffer.duration * 1000; this.energy = an.energy || null; this.period = 60000 / per >= 152 ? per * 2 : per; this.phase = ph + this.shift;
    // twelve metres go by every two beats, so arches and lamps pass in time
    const p0 = parts.length > 1 ? parts[1][0] : ph; this.v = TTWorld.L / (2 * this.period); this.t0 = p0 + this.shift; this.pos = t => (t - this.t0) * this.v;
    w.setSections(plan(parts, await songPalette(this.track), hashStr(this.track.id || 'demo'), t => this.pos(t + this.shift)));
    let r = hashStr(this.track.title + this.diff); const rnd = () => (r = Math.imul(r ^ r >>> 15, 0x2c1b3c6d) + 0x3c6ef372 >>> 0) / 4294967296;
    this.notes = lv.map(([time, lane, len, kind]) => { const t = time + this.shift, a = rnd(), b = rnd(); return { time: t, lane, len: len || 0, kind, state: 0, s: this.pos(t) + (kind ? 0 : DIST), dx: (a - 0.5) * 0.5, seed: b, way: a < 0.45 ? 0 : a < 0.72 ? 1 : 2, die: 0, flash: 0 }; });
    for (const n of this.notes) if (n.len) n.way = 0;
    this.targets = this.notes.filter(n => !n.kind); this.total = this.notes.length; w.fade = 0; w.hurt = 0; w.lean = w.duck = 0; this.lastPerf = performance.now(); this.i0 = 0;
    this.clock = new ClipClock(buffer); await this.clock.start(); this.state = 'play'; $('loading').classList.add('hidden'); $('hudR').classList.remove('off');
    const it = $('intro'); it.classList.remove('hidden', 'play'); void it.offsetWidth; it.classList.add('play'); this.raf = requestAnimationFrame(this.frame);
  }
  t() { return this.clock ? this.clock.now() - settings.offset : -LEAD_IN; }
  laneX(l) { return (l - 1) * this.w.laneX; }
  // ---- shooting ----
  pick(lane, now) {
    let best = null, bs = 1e9; const easy = this.diff === 'easy' || this.diff === 'normal';
    for (let i = this.first; i < this.notes.length; i++) { const n = this.notes[i], d = n.time - now; if (d > 300) break; if (n.state || n.kind || d < -WIN.good) continue; const other = n.lane !== lane; if (other && (Math.abs(d) > (easy ? WIN.great : 70) || Math.abs(n.lane - lane) > 1)) continue; const sc = Math.abs(d) + (other ? 220 : 0) + (d > 0 ? 0 : -20); if (sc < bs) { bs = sc; best = n; } }
    return best;
  }
  dodgeNear(now) { for (let i = this.first; i < this.notes.length; i++) { const n = this.notes[i], d = n.time - now; if (d > 650) break; if (n.kind && !n.state && d > -140) return n; } return null; }
  press(x, y, id) {
    if (this.state !== 'play' || this.auto) return; const now = this.t(), W = this.w.w, lane = x < W * 0.36 ? 0 : x > W * 0.64 ? 2 : 1, T_ = { x, y, at: performance.now(), swiped: false, hold: null }; this.touch.set(id, T_);
    this.fire(lane, now, T_, x < W / 2 ? -1 : 1);
  }
  fire(lane, now, touch, side) {
    const n = this.pick(lane, now); if (lane === 1 && !touch.key) side = touch.x < this.w.w / 2 ? -1 : 1; if (lane !== 1) side = lane - 1;
    if (!n) { if (this.dodgeNear(now)) return; const s = this.pos(now) + 26; this.w.shoot(side, this.laneX(lane) * 1.6, 2.2, s, this.w.time); this.w.sparks(this.laneX(lane) * 1.6, 2.2, s, this.w.time); snd.play(snd.shot, 0.16, side * 0.4); return; }
    const err = now - n.time, d = Math.abs(err), j = d <= WIN.perfect ? 'perfect' : d <= WIN.great ? 'great' : d <= WIN.good ? 'good' : 'early';
    this.shootAt(n, side); if (n.len) { n.state = 1; n.side = side; n.tick = now; touch.hold = n; this.award(j, err, n); } else { this.kill(n); this.award(j, err, n); }
  }
  shootAt(n, side, soft) { const x = this.laneX(n.lane) + n.dx * 0.6, y = n.len ? 1.5 : 1.32; this.w.shoot(side, x, y, n.s, this.w.time); snd.play(snd.shot, soft ? 0.22 : 0.42, side * 0.35); this.lastSide = side; }
  kill(n) { n.state = 2; n.die = 0.001; this.kills++; this.w.burst(this.laneX(n.lane) + n.dx * 0.6, 1.25, n.s, !!n.len, this.w.time); snd.play(snd.kill, 0.3, (n.lane - 1) * 0.4); }
  release(id) {
    const T_ = this.touch.get(id); if (!T_) return; this.touch.delete(id); const n = T_.hold; if (!n || n.state !== 1) return;
    if (this.t() < n.time + n.len - 140) { n.state = 2; n.broke = true; this.say('LET GO', 'bad'); this.counts.miss++; this.lose(false); } else this.holdDone(n);
  }
  holdDone(n) { if (n.state !== 1) return; this.kill(n); this.score += 250 * this.mult; this.up(2); this.say('DOWN', 'top'); for (const T_ of this.touch.values()) if (T_.hold === n) T_.hold = null; }
  // ---- dodging ----
  move(x, y, id) {
    const T_ = this.touch.get(id); if (!T_ || T_.swiped || this.state !== 'play') return; const dx = x - T_.x, dy = y - T_.y, th = Math.max(20, this.w.w * 0.055); if (Math.max(Math.abs(dx), dy) < th || performance.now() - T_.at > 420) return;
    T_.swiped = true; if (T_.hold) return;
    const n = this.dodgeNear(this.t()), low = n && n.lane === 1 ? 2.2 : n ? 0.6 : 1; this.dodge(dy * low > Math.abs(dx) ? 1 : dx > 0 ? 2 : 0);   // a slanted swipe leans towards what the wall needs
  }
  // dir: where you go. 0 left, 1 down, 2 right
  dodge(dir) {
    if (this.state !== 'play') return; const now = this.t(); this.leanTo = dir === 1 ? 0 : dir - 1; this.duckTo = dir === 1 ? 1 : 0; this.move_ = { dir, at: now }; const n = this.dodgeNear(now); this.until = now + 420; if (n) this.until = Math.max(this.until, n.time + 170); snd.play(snd.wind, 0.35, this.leanTo * 0.5);
  }
  safe(n) { const m = this.move_; if (!m || n.time - m.at > 720 || n.time - m.at < -150) return false; return n.lane === 1 ? m.dir === 1 : n.lane === 0 ? m.dir === 2 : m.dir === 0; }
  // ---- score ----
  up(n) { this.combo += n; this.maxCombo = Math.max(this.maxCombo, this.combo); this.mult = Math.min(8, 1 + Math.floor(this.combo / 12)); if (this.combo % 20 < n && this.armor < this.maxArmor) { this.armor++; this.say('ARMOR UP', 'top'); } }
  award(j, err, n) {
    const pts = { perfect: 300, great: 200, good: 100, early: 50 }[j]; this.counts[j === 'early' ? 'good' : j]++; this.hits++; this.score += pts * this.mult;
    if (j === 'early') { this.combo = Math.max(0, this.combo); this.say('TOO SOON', 'mid'); } else { this.up(1); this.say(j === 'perfect' ? 'ON BEAT' : err < 0 ? 'EARLY' : 'LATE', j === 'perfect' ? 'top' : 'mid'); }
    if (this.seen.tap < 12) { this.seen.tap++; }
  }
  lose(hurt) {
    this.combo = 0; this.mult = 1; if (!hurt) return; if (settings.shake) this.w.shake = 1; this.w.hurt = 1; snd.play(snd.hurt, 0.5); const at = this.t(); if (at - (this.hurtAt || -1e9) < 900) return; this.hurtAt = at; if (this.armor > 0) this.armor--;
    if (this.armor <= 0 && !settings.safe && !this.auto && (this.diff === 'hard' || this.diff === 'expert')) this.down(); 
  }
  say(text, cls) { const e = $('call'); if (this.sayT !== text) { this.sayT = text; e.textContent = text; } e.className = 'c-' + cls; e.style.animation = 'none'; void e.offsetWidth; e.style.animation = ''; }
  async down() { if (this.state !== 'play') return; this.state = 'down'; this.failed = true; this.downAt = performance.now(); this.say('SHOT DOWN', 'bad'); try { const c = this.clock, t = actx.currentTime; c.src.playbackRate.linearRampToValueAtTime(0.35, t + 1.1); c.gain.gain.linearRampToValueAtTime(0.0001, t + 1.3); } catch {} setTimeout(() => this.finish(), 1500); }
  hint(t) { if (this.hintT === t) return; this.hintT = t; const e = $('hint'); e.textContent = t || ''; e.classList.toggle('on', !!t); }
  paintHud(all) {
    if (all || this.score !== this._s) { this._s = this.score; $('score').textContent = this.score.toLocaleString(); }
    if (all || this.combo !== this._c) { this._c = this.combo; $('combo').textContent = this.combo > 1 ? this.combo : ''; }
    if (all || this.mult !== this._m) { this._m = this.mult; $('mult').textContent = '×' + this.mult; $('mult').classList.toggle('hot', this.mult > 1); }
    if (all || this.armor !== this._a) { this._a = this.armor; [...$('armor').children].forEach((c, i) => { c.classList.toggle('on', i < this.armor); c.classList.toggle('hidden', i >= this.maxArmor); }); }
  }
  // ---- clock ----
  async pause() { if (this.state !== 'play') return; this.state = 'paused'; for (const id of [...this.touch.keys()]) this.touch.delete(id); await this.clock.pause(); cancelAnimationFrame(this.raf); $('pauseMenu').classList.remove('hidden'); }
  // come back in two beats early, so there is time to get your thumbs down
  async resume() { $('pauseMenu').classList.add('hidden'); const back = this.clock.now(); if (back > 1500) this.clock.seek(back - Math.min(1600, this.period * 3)); else await this.clock.resume(); for (const n of this.notes) if (n.state === 1) { n.state = 0; } this.state = 'play'; this.lastPerf = performance.now(); this.raf = requestAnimationFrame(this.frame); }
  destroy() { this.state = 'done'; cancelAnimationFrame(this.raf); if (this.clock) this.clock.stop(); $('loading').classList.add('hidden'); $('intro').classList.add('hidden'); }
  async finish() { if (this.state === 'done') return; const was = this.state; this.state = 'done'; cancelAnimationFrame(this.raf); if (this.clock && was !== 'loading') this.clock.stop(); $('intro').classList.add('hidden'); this.hint(''); store.set('seen30', this.seen); this.pct = this.duration ? Math.max(0, Math.min(1, this.t() / this.duration)) : 0; showResults(this); }

  // the computer plays perfectly (tests and pictures)
  play_(now) {
    for (let i = this.first; i < this.notes.length; i++) { const n = this.notes[i]; if (n.time > now + (n.kind ? 260 : 0)) break; if (n.kind) { if (!n.did) { n.did = 1; this.dodge(n.lane === 1 ? 1 : n.lane === 0 ? 2 : 0); } } else if (n.state === 0) this.fire(n.lane, n.time, { x: n.lane ? 1e4 : 0, key: 1, hold: null }, n.lane === 1 ? (this.lastSide = -this.lastSide) : n.lane - 1); }
  }
  rules(now) {
    if (this.auto) this.play_(now);
    while (this.first < this.notes.length && this.notes[this.first].state >= 2 && !(this.notes[this.first].die > 0 && this.notes[this.first].die < 1)) this.first++;
    for (let i = this.first; i < this.notes.length; i++) {
      const n = this.notes[i]; if (n.time - now > 0) break;
      if (n.kind) { if (n.state) continue; if (this.safe(n)) { if (now >= n.time) { n.state = 3; this.dodged++; this.score += 200 * this.mult; this.counts.perfect++; this.hits++; this.up(1); this.say('CLEAN', 'top'); if (this.seen.dodge < 9) this.seen.dodge++; } } else if (now > n.time + 130) { n.state = 3; this.counts.miss++; this.say('HIT', 'bad'); this.w.burst(0, 1.4, this.pos(now) + 1.6, true, this.w.time); this.lose(true); } continue; }
      if (n.state === 0 && now - n.time > WIN.good) { n.state = 2; n.missed = true; this.counts.miss++; this.say('MISSED', 'bad'); this.lose(true); }
      if (n.state === 1) { if (now >= n.time + n.len) this.holdDone(n); else if (now - n.tick > this.period / 4) { n.tick += this.period / 4; n.flash = 1; this.shootAt(n, n.side, true); this.w.sparks(this.laneX(n.lane), 1.3 + Math.random() * 0.3, n.s - 0.3, this.w.time); this.score += 10 * this.mult; } }
    }
    const last = this.notes[this.notes.length - 1]; if ((last && now > last.time + last.len + 2600) || now > this.duration - 250 || (this.clock && this.clock.ended)) this.finish();
  }
  frame = () => {
    if (this.state === 'done' || this.state === 'paused') return; this.raf = requestAnimationFrame(this.frame);
    const pn = performance.now(), dt = Math.min(0.05, Math.max(0.001, (pn - this.lastPerf) / 1000)); this.govern(pn - this.lastPerf); this.lastPerf = pn;
    const now = this.t(); if (this.state === 'play') this.rules(now); if (this.state === 'done') return;
    this.see(now, dt); this.w.draw(); this.paintHud();
    const pw = Math.round(Math.max(0, Math.min(1000, 1000 * now / (this.duration || 1)))); if (pw !== this._pw) { this._pw = pw; $('progress').firstChild.style.transform = `scaleX(${pw / 1000})`; }
  };
  see(now, dt) {
    const w = this.w, A = this.cfg.approach, s = this.pos(now), men = [], rings = [], obst = []; let hint = '';
    for (let i = this.first; i < this.notes.length; i++) {
      const n = this.notes[i], d = n.time - now; if (d > 3600) break;
      if (n.kind) { obst.push({ s: n.s, dir: n.lane, y: 0 }); if (d > 0 && d < 1500 && this.seen.dodge < 5 && !n.did) hint = n.lane === 1 ? 'Swipe down' : n.lane === 0 ? 'Swipe right' : 'Swipe left'; continue; }
      if (d > A * 1.18) continue; if (n.die > 0) { n.die += dt * 3.4; if (n.die >= 1) continue; } if (n.state === 2 && !n.die && n.s < s + 0.4) continue;
      const k = Math.max(0, Math.min(1, (A * 1.18 - d) / (A * 0.5))), X = this.laneX(n.lane) + n.dx; let x = X, y = 0, air = 0, aim = Math.max(0, Math.min(1, (A * 0.62 - d) / (A * 0.22))), walk = now * 0.011 + n.seed * 9, yaw = 0; const side = n.lane === 1 ? (n.seed < 0.5 ? -1 : 1) : n.lane - 1;
      if (k < 1) { const q = 1 - (1 - k) * (1 - k); if (n.way === 0) { y = (1 - q) * (1 - q) * 6.5; air = Math.min(1, (1 - q) * 2.2); } else if (n.way === 1) { x = X + side * (1 - q) * 3.4; y = Math.sin(q * Math.PI) * 0.9 * (1 - q); air = (1 - q) * 0.6; yaw = -side * (1 - q) * 1.2; } else { x = X + side * (1 - k) * 1.5; yaw = -side * (1 - k) * 0.7; } }
      if (n.way === 2 && k >= 1 && aim < 1) walk = now * 0.013 + n.seed * 9; const px = X - w.lean * 1.9; yaw += Math.atan2(-px, Math.max(1.5, n.s - s)) * -1 * aim; n.flash = Math.max(0, n.flash - dt * 9); const heavy = !!n.len;
      let zs = n.s; if (n.state === 1) zs = Math.max(n.s, s + DIST * 1.08); n.sv = zs; if (n.state === 1) n.s = zs;
      men.push({ x, y, s: zs, walk, aim, air, die: n.die, seed: n.seed, heavy, flash: n.flash, yaw, scale: heavy ? 1.28 : 1.2 });
      if (!n.die && !n.missed && !n.broke && (n.state === 0 || n.state === 1)) { const q = d / (this.period * 1.15); if (n.state === 1) rings.push({ x, y: y + 1.55, s: zs - 0.4, t: 0, a: 1, heavy: true, hold: Math.max(0, Math.min(1, (now - n.time) / n.len)), r: 1.7 }); else if (q < 1) rings.push({ x, y: y + (heavy ? 1.6 : 1.42), s: zs - 0.3, t: q, a: Math.min(1, (1 - q) * 3), heavy, r: heavy ? 1.85 : 1.6 }); if (d < 900 && d > -100 && !hint) { if (heavy && this.seen.hold < 3) hint = 'Hold until it drops'; else if (this.seen.tap < 6) hint = 'Tap when the ring closes'; } }
      if (heavy && n.state === 1 && now > n.time + n.len * 0.8 && !n.sh) { n.sh = 1; this.seen.hold++; }
    }
    if (now > this.until) { this.leanTo = 0; this.duckTo = 0; } this.hint(this.auto ? '' : hint);
    const b = ((now - this.phase) / this.period % 1 + 1) % 1, beat = Math.pow(1 - b, 2.4); const e = this.energy ? this.energy[Math.max(0, Math.min(this.energy.length - 1, Math.round(now * 0.03)))] || 0 : 0.6;
    const life = this.state === 'down' ? Math.max(0, 1 - (performance.now() - this.downAt) / 1500) : 1, inn = Math.max(0, Math.min(1, (now + LEAD_IN) / 1100)), end = Math.max(0, Math.min(1, (this.duration - 200 - now) / 900)); w.fade = Math.min(inn, end, 0.15 + 0.85 * life); w.blur = settings.shake ? 1 : 0.25;
    w.ride(dt, { s, beat: beat * (0.35 + 0.65 * e), energy: e, men, rings, obst, guns: true, now: w.time + dt, lean: this.leanTo, duck: this.duckTo });
  }
  // keep it smooth: lower the picture size when frames run late, raise it again slowly when there is room
  govern(ms) {
    if (ms > 120 || this.noGov) return; this.dt.push(ms); if (this.dt.length < 50) return; const a = [...this.dt].sort((x, y) => x - y), med = a[25], p80 = a[40]; this.dt.length = 0; const w = this.w, G = this.gov = this.gov || { bad: 0, good: 0, tries: 0, ref: 0 };
    if (med > 20.5 || p80 > 24) { G.good = 0; if (++G.bad < 2) return; G.bad = 0; if (G.tries >= 2 && med > 31 && med > G.ref * 0.9) { w.setScale(Math.min(1, G.s0)); w.noRefl = false; store.set('gov30', { s: w.scale, nr: false }); this.noGov = true; return; }   // capped at 30 by Low Power Mode: a smaller picture won't help
      if (!G.tries) { G.s0 = w.scale; G.ref = med; } G.tries++; if (w.scale > 0.62) w.setScale(w.scale * 0.87); else if (!w.noRefl) w.noRefl = true; else if (w.scale > 0.46) w.setScale(w.scale * 0.88); store.set('gov30', { s: w.scale, nr: !!w.noRefl }); }
    else { G.bad = 0; if (med < 17.4 && w.scale < 1 && ++G.good > 14 && G.tries < 2) { G.good = 0; w.setScale(Math.min(1, w.scale * 1.07)); store.set('gov30', { s: w.scale, nr: !!w.noRefl }); } }
  }
}
/* ---------- 5. recording a take ----------
   The song plays on a flat three-lane board and you tap it the way it should
   feel. Kept from the first version of the game (drawn by render.js). */
const cv = $('cv'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() { DPR = Math.min(window.devicePixelRatio || 1, 2); /* 3x screens: over twice the pixels, no visible gain */ W = cv.clientWidth; H = cv.clientHeight; cv.width = W * DPR; cv.height = H * DPR; ctx.setTransform(DPR, 0, 0, DPR, 0, 0); }
addEventListener('resize', resize);



function tick(freq) {
  if (!actx) return;
  const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
  o.type = 'triangle'; o.frequency.value = freq; g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
  o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.1);
}

class Game {
  constructor(track, diff, take, auto) {
    this.take = take || null; this.auto = !!auto; this.shift = 0;
    this.track = track; this.diff = diff; this.cfg = DIFF[diff]; this.mode = 'clip';   // the game plays the audio (render.js shows the count-in)
    this.lanes = this.cfg.lanes;
    this.notes = []; this.state = 'loading';
    this.score = 0; this.combo = 0; this.maxCombo = 0; this.mult = 1;
    this.counts = { perfect: 0, great: 0, good: 0, miss: 0 };
    this.held = new Map(); this.pressed = new Array(this.lanes).fill(0); this.pressAt = new Array(this.lanes).fill(-1e9);
    this.fx = []; this.rings = []; this.judge = null; this.correction = 0;
    this.period = 0; this.phase = 0; this.energy = null; this.first = 0;
    this.progEl = $('progress').firstChild; this.scoreEl = $('score');
  }
  async start() {
    showScreen('game'); stage(false); resize();
    this.raf = requestAnimationFrame(this.frame);
    $('loading').classList.remove('hidden'); $('loadText').textContent = 'Loading your song…';
    let buffer, an;
    try {
      const c = audioCtx();
      if (this.track.demo) { await renderDemo(); buffer = DEMO.clipBuffer; an = DEMO.an || (DEMO.an = LLAnalysis.analyze(buffer)); }
      else {
        const [blob, lvl] = await Promise.all([idb.get('a:' + this.track.id), idb.get('l:' + this.track.id)]);
        if (!blob || !lvl) throw new Error('missing');
        an = lvl;
        const bytes = await blob.arrayBuffer();
        buffer = await new Promise((ok, no) => { const p = c.decodeAudioData(bytes, ok, no); if (p && p.then) p.then(ok, no); });
      }
    } catch (e) { $('loading').classList.add('hidden'); if (this.state === 'done') return; await dialog('Couldn\'t load this song', 'Try adding the file again.'); return quit(); }
    if (this.state === 'done') return;
    this.period = an.period; this.phase = an.phase; this.bpm = an.bpm; this.energy = an.energy || null;
    await chartsReady;
    const mc = chartFor(this.track);
    if (mc) this.shift = chartShift(buffer, mc.ref);
    if (mc) { this.period = mc.period; this.phase = mc.phase + this.shift; this.bpm = mc.bpm; }
    if (this.take) this.notes = this.take.taps.map(([time, lane, len]) => ({ time: time + this.shift, lane, len: len >= HOLD_MS ? len : 0, state: 0 }));
    if (this.rec) this.notes = [];
    this.total = this.notes.length; this.duration = buffer.duration * 1000;
    this.clock = new ClipClock(buffer);
    $('loading').classList.add('hidden');
    await this.clock.start(); this.state = 'play';
  }
  t() { return this.clock ? this.clock.now() - settings.offset : -LEAD_IN; }
  noteTime(n) { return n.time + this.correction; }
  press(lane, id) {
    if (this.auto) return;
    this.pressed[lane] = 1; this.pressAt[lane] = performance.now();
    if (this.state !== 'play') return;
    const now = this.t();
    let best = null, bd = 1e9;
    for (let i = this.first; i < this.notes.length; i++) {
      const n = this.notes[i];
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
  async pause() {
    if (this.state !== 'play') return;
    this.prevState = this.state; this.state = 'paused';
    if (this.clock) await this.clock.pause();
    $('pauseMenu').classList.remove('hidden');
  }
  async resume() { $('pauseMenu').classList.add('hidden'); if (this.clock) await this.clock.resume(); this.state = this.prevState; }
  async finish() {
    if (this.state === 'done') return;
    this.state = 'done';
    cancelAnimationFrame(this.raf);
    if (this.clock) await this.clock.stop();
    if (this.take) { game = null; openTake(this.track); return; }
    showResults(this);
  }
  // watching a take: the notes play themselves, with a tick on each
  autoHit(now) {
    for (let i = this.first; i < this.notes.length; i++) {
      const n = this.notes[i]; if (n.time > now) break;
      if (n.state) continue;
      n.state = n.len ? 1 : 2; this.pressAt[n.lane] = performance.now(); this.rings.push({ lane: n.lane, at: performance.now(), j: 'perfect' }); tick(660 + 110 * n.lane);
    }
  }
  destroy() { this.state = 'done'; cancelAnimationFrame(this.raf); if (this.clock) this.clock.stop(); $('loading').classList.add('hidden'); }

  frame = () => {
    if (this.state === 'done') return;
    this.raf = requestAnimationFrame(this.frame);
    const now = this.t();
    if (this.state === 'play') {
      if (this.auto) this.autoHit(now);
      while (this.first < this.notes.length && this.notes[this.first].state === 2) this.first++;
      for (let i = this.first; i < this.notes.length; i++) {
        const n = this.notes[i], tt = this.noteTime(n);
        if (tt - now > WIN.good) break;
        if (n.state === 0 && now - tt > WIN.good) { n.state = 2; this.breakCombo(); }
        if (n.state === 1 && now >= tt + n.len) { n.state = 2; this.score += 100 * this.mult; this.combo++; this.maxCombo = Math.max(this.maxCombo, this.combo); this.rings.push({ lane: n.lane, at: performance.now(), j: 'perfect' }); }
      }
      const last = this.notes[this.notes.length - 1];
      if ((last && now > this.noteTime(last) + last.len + 1800) || (this.duration && now > this.duration - 300) || (this.clock && this.clock.ended)) this.finish();
    }
    // touch the page only when something shows a change (layout work on a busy frame causes stutter)
    const pw = this.duration ? Math.round(Math.max(0, Math.min(1000, 1000 * now / this.duration))) : 0;
    if (pw !== this._pw) { this._pw = pw; this.progEl.style.transform = `scaleX(${pw / 1000})`; }
    if (this.score !== this._shown) { this._shown = this.score; this.scoreEl.textContent = this.rec ? this.score + (this.score === 1 ? ' tap' : ' taps') : this.score.toLocaleString(); }
    draw(this, now);
  };
}

/* ---------- recording: play the song and write the track by tapping ----------
   A take is what was tapped: [ms, lane, ms held] on the same time base as
   charts.json. Takes stay on this device ('r:' + song id) until they are copied
   out as a short text code (takeCode; tools/melody/take.py reads it). */
const HOLD_MS = 380;                     // a press longer than this is meant as a hold
class Recorder extends Game {
  constructor(track) { super(track, 'normal'); this.rec = true; this.taps = []; this.down = new Map(); this.scoreEl.textContent = '0 taps'; this._shown = 0; }
  press(lane, id) {
    this.pressed[lane] = 1; this.pressAt[lane] = performance.now();
    if (this.state !== 'play') return;
    const now = this.t(); if (now < 0) return;
    const tap = { t: now, l: lane, len: 0 };
    this.taps.push(tap); this.down.set(id, tap); this.score = this.taps.length;
    this.rings.push({ lane, at: performance.now(), j: 'perfect' });
  }
  release(id, lane) { this.pressed[lane] = 0; const tap = this.down.get(id); if (!tap) return; this.down.delete(id); tap.len = Math.max(0, this.t() - tap.t); }
  letGo() { const now = this.t(); for (const tap of this.down.values()) tap.len = Math.max(0, now - tap.t); this.down.clear(); this.pressed.fill(0); }
  async pause() { if (this.state !== 'play') return; this.letGo(); await super.pause(); }
  // take back the last 10 seconds and tap them again
  back10() {
    const to = Math.max(0, this.clock.now() - 10000);
    this.taps = this.taps.filter(x => x.t < to - settings.offset); this.score = this.taps.length;
    $('pauseMenu').classList.add('hidden'); this.clock.seek(to); this.state = 'play';
  }
  async keep(done) {
    if (this.kept || this.taps.length < 10) return false;
    this.kept = true; this.letGo();
    const take = { at: Date.now(), done: !!done, dur: Math.round(this.duration), offset: settings.offset, lat: Math.round(this.clock.outLat()),
      taps: this.taps.sort((a, b) => a.t - b.t).map(x => [Math.max(0, Math.round(x.t - this.shift)), x.l, Math.round(x.len)]) };
    const list = (await idb.get('r:' + this.track.id)) || [];
    list.push(take); await idb.set('r:' + this.track.id, list.slice(-8));
    return true;
  }
  async finish() {
    if (this.state === 'done') return;
    this.letGo(); this.state = 'done'; cancelAnimationFrame(this.raf);
    const kept = await this.keep(true);
    if (this.clock) this.clock.stop();
    if (game === this) game = null;
    if (kept) openTake(this.track); else quit();
  }
}
// text code: letters and digits only, so it survives being pasted into a chat
const B62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const b62 = (v, n) => { let o = ''; for (let i = 0; i < n; i++) { o = B62[v % 62] + o; v = Math.floor(v / 62); } return o; };
function takeCode(s, k) {
  let last = 0, d = '';
  for (const [t, l, len] of k.taps) { d += b62(Math.min(238327, t - last), 3) + b62(l * 1281 + Math.min(1280, Math.round(len / 10)), 2); last = t; }
  const head = [s.id, k.taps.length, k.dur, k.offset + 1000, k.lat, k.done ? 1 : 0].join('x');
  return 'TAPTAKE1 ' + head + ' ' + hashStr(head + d).toString(36) + ' ' + d.replace(/(.{60})/g, '$1 ').trim() + ' END';
}
let takeSong = null, takeCur = null;
async function openTake(s) {
  const list = (await idb.get('r:' + s.id)) || []; if (!list.length) { quit(); return; }
  takeSong = s; takeCur = list[list.length - 1];
  $('takeSong').textContent = s.title + ' · ' + s.artist;
  const holds = takeCur.taps.filter(x => x[2] >= HOLD_MS).length;
  $('takeInfo').textContent = `${takeCur.taps.length} taps, ${holds} hold${holds === 1 ? '' : 's'}, up to ${fmtT(takeCur.taps[takeCur.taps.length - 1][0])} of ${fmtT(takeCur.dur)}. Saved on this phone.`;
  $('takeCopy').textContent = 'Copy my take'; $('takeHelp').textContent = 'Then paste it into the chat with Claude and send it.';
  $('takeText').classList.add('hidden'); $('takeText').value = takeCode(s, takeCur);
  showScreen('take');
}
async function copyTake() {
  const box = $('takeText'); let ok = false;
  try { await navigator.clipboard.writeText(box.value); ok = true; } catch {}
  if (!ok) { box.classList.remove('hidden'); box.focus(); box.setSelectionRange(0, box.value.length); try { ok = document.execCommand('copy'); } catch {} }
  $('takeCopy').textContent = ok ? 'Copied' : 'Copy my take';
  $('takeHelp').textContent = ok ? 'Now paste it into the chat with Claude and send it.' : 'Copying was blocked. Hold on the text below, then Select All and Copy.';
}

function draw(gm, now) { LLRender.draw(ctx, W, H, gm, now, theme(), 'depth'); }
/* ---------- 6. screens ---------- */
async function startGame(g) {
  stopPreview(); audioCtx(); setAudioSession('playback');
  if (game) game.destroy();
  lastPlayed = g.track; game = g; touchLane.clear(); $('pauseMenu').classList.add('hidden');
  $('back10Btn').classList.toggle('hidden', !g.rec);
  $('finishBtn').textContent = g.rec ? 'Finish and save my take' : g.take ? 'Stop' : 'End the ride';
  await g.start();
}
const record = s => startGame(new Recorder(s));
let picking = false, sheetSong = null;

// input for the ride
const gl = $('gl'), pt = e => { const r = gl.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
gl.addEventListener('pointerdown', e => { e.preventDefault(); if (game instanceof Ride) game.press(...pt(e), e.pointerId); });
gl.addEventListener('pointermove', e => { if (!(game instanceof Ride) || !game.touch.has(e.pointerId)) return; const l = e.getCoalescedEvents ? e.getCoalescedEvents() : []; for (const q of l.length ? l : [e]) game.move(...pt(q), e.pointerId); });
for (const k of ['pointerup', 'pointercancel']) addEventListener(k, e => { if (game instanceof Ride) game.release(e.pointerId); });
gl.addEventListener('touchstart', e => e.preventDefault(), { passive: false }); gl.addEventListener('contextmenu', e => e.preventDefault());
// input for the recording board: each touch picks the lane under it
const touchLane = new Map();
function laneAt(clientX) { const g = LLRender.geom(W, H, game.lanes), x = clientX - cv.getBoundingClientRect().left; return Math.max(0, Math.min(g.lanes - 1, Math.floor((x - g.left) / g.laneW))); }
cv.addEventListener('pointerdown', e => { e.preventDefault(); if (!game || game instanceof Ride) return; const l = laneAt(e.clientX); touchLane.set(e.pointerId, l); game.press(l, e.pointerId); });
const up = e => { if (!game || game instanceof Ride) return; const l = touchLane.get(e.pointerId); if (l == null) return; touchLane.delete(e.pointerId); game.release(e.pointerId, l); };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
// keyboard: F J K (or 1 2 3) fire left, middle, right; arrows dodge
const KEYS = { f: 0, j: 1, k: 2, 1: 0, 2: 1, 3: 2 }, ARROW = { ArrowLeft: 0, ArrowDown: 1, ArrowRight: 2 };
addEventListener('keydown', e => {
  if (!game || e.repeat) return; if (e.key === 'Escape') { game.state === 'paused' ? game.resume() : game.pause(); return; }
  const l = KEYS[e.key.toLowerCase()]; if (game instanceof Ride) { if (game.state !== 'play') return; if (ARROW[e.key] !== undefined) game.dodge(ARROW[e.key]); else if (l != null) { const T_ = { x: 0, key: 1, hold: null, swiped: true }; game.touch.set('k' + l, T_); game.fire(l, game.t(), T_, l === 1 ? -game.lastSide : l - 1); } } else if (l != null) game.press(l, 'k' + e.key);
});
addEventListener('keyup', e => { if (!game) return; const l = KEYS[e.key.toLowerCase()]; if (l == null) return; game instanceof Ride ? game.release('k' + l) : game.release('k' + e.key, l); });
document.addEventListener('visibilitychange', () => { if (document.hidden && game && game.state === 'play') game.pause(); });
addEventListener('resize', () => { if (world) { world.resize(); if (!game) paint(); } if (game && !(game instanceof Ride)) resize(); });

const SCREENS = ['library', 'game', 'results', 'settings', 'take'];
function showScreen(id) { SCREENS.forEach(s => $(s).classList.toggle('hidden', s !== id)); $('back').classList.toggle('hidden', id === 'game'); $('back').classList.toggle('dark', id === 'settings'); if (id !== 'game') paint(); }
// the picture behind the menus: one still of the world, no work for the phone while you scroll
let still = null;
function paint() {
  if (!world || (game && game.state !== 'done')) return; const s = still || { bio: ['alley', 'nave', 'bridge', 'metro'][new Date().getDate() % 4], pal: ['steel', 'sodium', 'violet', 'teal'][new Date().getDate() % 4] };
  const c = $('gl'), host = $('back'); c.classList.remove('hidden'); host.appendChild(c); world.resize(); world.fade = 1; world.blur = 0; world.lean = world.duck = 0; world.setSections([{ s: -1e9, bio: s.bio, pal: s.pal, e: .8 }]); const X = world.laneX;
  world.cur = null; for (let i = 0; i < 2; i++) world.ride(0.016, { s: 5 + 12 * 7, beat: .5, now: world.time, guns: false, men: s.men === false ? [] : [{ x: X * .35, y: 0, s: 89 + 5.2, walk: 1.2, aim: 1, air: 0, die: 0, seed: .3, scale: 1.2 }, { x: -X * 1.25, y: 0, s: 89 + 9, walk: 2.2, aim: .9, air: 0, die: 0, seed: .8, scale: 1.2 }, { x: X * 1.9, y: 0, s: 89 + 13, walk: 3, aim: .3, air: 0, die: 0, seed: .5, heavy: 1, scale: 1.3 }] }); world.draw();
}
const stageHome = () => { $('stage').appendChild($('gl')); };

let diff = store.get('diff', 'normal'); if (!DIFF[diff]) diff = 'normal';
let groupBy = store.get('groupBy2', 'recent');
let query = '', editing = false, lastPlayed = null;
const tempoOf = s => !s.bpm ? 'Getting ready' : s.bpm < 95 ? 'Chill, under 95 BPM' : s.bpm < 125 ? 'Groove, 95 to 125 BPM' : s.bpm < 150 ? 'Fast, 125 to 150 BPM' : 'Frantic, over 150 BPM';
const artistKey = s => { const a = (s.artist || '?').replace(/^\$/, 'S').trim(); const c = a[0].toUpperCase(); return /[A-Z]/.test(c) ? c : '#'; };
function renderSegs() {
  document.querySelectorAll('#groupSeg button').forEach(b => { b.classList.toggle('on', b.dataset.g === groupBy); b.setAttribute('aria-checked', b.dataset.g === groupBy); });
  $('editBtn').textContent = editing || picking ? 'Done' : 'Edit list';
}

// hear a song from its sheet
const preview = { audio: null, id: null, url: '' };
function stopPreview() {
  if (preview.audio) preview.audio.pause(); preview.id = null;
  if (preview.url) { URL.revokeObjectURL(preview.url); preview.url = ''; }
  $('shPrev').classList.remove('on'); $('shPrev').setAttribute('aria-label', 'Hear the song');
}
async function togglePreview(s) {
  if (preview.id === s.id) { stopPreview(); return; } stopPreview(); preview.id = s.id; $('shPrev').classList.add('on'); $('shPrev').setAttribute('aria-label', 'Stop');
  const blob = await idb.get('a:' + s.id); if (preview.id !== s.id || !blob) { if (!blob) stopPreview(); return; }
  if (!preview.audio) { preview.audio = new Audio(); preview.audio.addEventListener('ended', stopPreview); }
  preview.url = URL.createObjectURL(blob); preview.audio.src = preview.url;
  preview.audio.addEventListener('loadedmetadata', () => { if (preview.audio.duration > 60) preview.audio.currentTime = preview.audio.duration * 0.3; }, { once: true });
  preview.audio.play().catch(stopPreview);
}
const NOTE = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#ffffff66" stroke-width="1.4"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>');
const cover = (img, s) => { img.src = NOTE; img.className = 'nocover'; if (s.cover) coverOf(s).then(u => { if (u) { img.src = u; img.className = ''; } }); };
const bestOf = (best, s) => { let g = null; for (const d of ['easy', 'normal', 'hard', 'expert']) { const b = best[s.id + '|' + d]; if (b && b.v === 30) g = { d, ...b }; } return g; };
function trackRow(s, best) {
  const li = document.createElement('li'), b = document.createElement('button'); b.className = 'row'; const img = document.createElement('img'); img.alt = ''; img.loading = 'lazy'; cover(img, s);
  const t = document.createElement('span'); t.className = 't'; const n = document.createElement('b'); n.textContent = s.title; const a = document.createElement('i'); a.textContent = s.artist; t.append(n, a); b.append(img, t); const r = document.createElement('span'); r.className = 'r';
  if (editing) { r.className += ' rm'; r.textContent = 'Remove'; b.setAttribute('aria-label', 'Remove ' + s.title); b.onclick = () => removeSong(s.id); }
  else if (s.lv !== LV) { li.className = 'locked'; r.textContent = s.err ? 'Can\'t read' : build.cur === s.id ? 'Listening' : 'In line'; b.disabled = true; }
  else if (picking) { r.textContent = 'Record'; b.onclick = () => { picking = false; record(s); }; }
  else { const g = bestOf(best, s); if (g) { r.innerHTML = '<em></em><small></small>'; r.firstChild.textContent = g.grade; r.lastChild.textContent = DIFF[g.d].label; } else r.textContent = s.bpm ? s.bpm + ' BPM' : ''; b.onclick = () => openSheet(s); b.setAttribute('aria-label', `${s.title}, ${s.artist}`); }
  b.append(r); li.append(b); return li;
}
function renderTracks() {
  const ul = $('tracks'), best = store.get('best', {}), q = norm(query), list = songs.filter(s => !q || norm(s.title + ' ' + s.artist + ' ' + s.album).includes(q)); ul.textContent = '';
  if (q && !list.length) { const li = document.createElement('li'); li.className = 'sec'; li.textContent = 'No songs match'; ul.append(li); }
  const sorted = groupBy === 'artist' ? [...list].sort((x, y) => x.artist.localeCompare(y.artist) || x.title.localeCompare(y.title)) : groupBy === 'tempo' ? [...list].sort((x, y) => (x.bpm || 999) - (y.bpm || 999)) : list;
  const groupFn = groupBy === 'artist' ? artistKey : groupBy === 'tempo' ? tempoOf : null; let last = null;
  for (const s of sorted) { if (groupFn) { const k = groupFn(s); if (k !== last) { last = k; const h = document.createElement('li'); h.className = 'sec'; h.textContent = k; ul.append(h); } } ul.append(trackRow(s, best)); }
  renderStatus(); renderSegs();
}

function openSheet(s) {
  sheetSong = s; cover($('shCover'), s); $('shT').textContent = s.title; $('shA').textContent = s.artist + (s.dur ? ' · ' + fmtT(s.dur) : ''); $('shPrev').classList.toggle('hidden', !!s.demo);
  const best = store.get('best', {}), box = $('shD'); box.textContent = '';
  for (const d of ['easy', 'normal', 'hard', 'expert']) { const b = document.createElement('button'), r = best[s.id + '|' + d], ok = r && r.v === 30; b.className = 'dif' + (d === diff ? ' on' : ''); const n = document.createElement('b'), i = document.createElement('i'); n.textContent = DIFF[d].label; i.textContent = ok ? r.grade + ' · ' + r.score.toLocaleString() : DIFF[d].sub; b.append(n, i); b.onclick = () => play(s, d); box.append(b); }
  $('sheet').classList.remove('hidden');
}
const closeSheet = () => { stopPreview(); $('sheet').classList.add('hidden'); };

async function play(track, d) {
  closeSheet(); if (d) { diff = d; store.set('diff', d); }
  audioCtx(); setAudioSession('playback');       // unlock audio inside the tap
  stageHome(); await startGame(new Ride(track, diff));
}
function quit() {
  if (game && game.rec) game.keep(false);
  if (game) game.destroy(); game = null; ['pauseMenu', 'loading'].forEach(id => $(id).classList.add('hidden')); showScreen('library'); renderTracks();
}
function showResults(gm) {
  const c = gm.counts, judged = c.perfect + c.great + c.good + c.miss || 1, acc = (c.perfect + c.great * 0.75 + c.good * 0.4) / judged;
  const grade = gm.failed ? 'F' : c.miss === 0 && acc > 0.985 && judged > 8 ? 'S+' : acc >= 0.93 ? 'S' : acc >= 0.84 ? 'A' : acc >= 0.72 ? 'B' : acc >= 0.58 ? 'C' : 'D';
  $('grade').textContent = gm.failed ? Math.round(gm.pct * 100) + '%' : grade; $('grade').classList.toggle('fail', !!gm.failed); const cut = !gm.failed && gm.pct < 0.9; $('resHead').textContent = gm.failed ? 'You made it' : cut ? DIFF[gm.diff].label + ', ended early' : DIFF[gm.diff].label; $('resTitle').textContent = gm.track.title; $('resArtist').textContent = gm.track.artist;
  const st = [['Score', gm.score.toLocaleString()], ['On beat', Math.round(100 * c.perfect / judged) + '%'], ['Best streak', gm.maxCombo], ['Missed', c.miss]], box = $('resStats'); box.textContent = '';
  for (const [k, v] of st) { const d = document.createElement('div'), b = document.createElement('b'), s = document.createElement('span'); b.textContent = v; s.textContent = k; d.append(b, s); box.append(d); }
  const best = store.get('best', {}), key = gm.track.id + '|' + gm.diff, prev = best[key] && best[key].v === 30 ? best[key] : null; let line = '';
  if (gm.failed) line = 'Hard and Expert end when your armor is gone. A streak of 20 earns a plate back.'; else if (cut) line = 'Ride to the end to save a score.'; else if (!prev || gm.score > prev.score) { best[key] = { score: gm.score, grade, v: 30 }; store.set('best', best); line = prev ? 'New best. It was ' + prev.score.toLocaleString() + '.' : 'First clear.'; } else line = 'Best: ' + prev.score.toLocaleString() + ' (' + prev.grade + ')';
  $('resBest').textContent = line; const sec = world && world.cur; if (sec) still = { bio: sec.bio, pal: sec.pal }; game = null; showScreen('results');
}

// wiring
const pickFiles = () => $('fileIn').click();
$('addBtn').onclick = $('addBtn2').onclick = pickFiles;
$('folderBtn').onclick = () => $('folderIn').click();
for (const id of ['fileIn', 'folderIn']) $(id).onchange = e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) addFiles(fs); };
addEventListener('dragover', e => { if ($('library').classList.contains('hidden')) return; e.preventDefault(); document.body.classList.add('dropping'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
addEventListener('drop', async e => {
  if ($('library').classList.contains('hidden')) return; e.preventDefault(); document.body.classList.remove('dropping');
  const out = [], walk = async en => { if (!en) return; if (en.isFile) out.push(await new Promise(ok => en.file(ok, () => ok(null)))); else if (en.isDirectory) { const r = en.createReader(); let batch; do { batch = await new Promise(ok => r.readEntries(ok, () => ok([]))); for (const c of batch) await walk(c); } while (batch.length); } };
  const items = [...(e.dataTransfer.items || [])]; if (items.length && items[0].webkitGetAsEntry) for (const it of items) await walk(it.webkitGetAsEntry()); else out.push(...e.dataTransfer.files); addFiles(out.filter(Boolean));
});
$('demoBtn').onclick = $('demoBtn2').onclick = () => openSheet(DEMO);
$('groupSeg').onclick = e => { const g = e.target.dataset && e.target.dataset.g; if (!g) return; groupBy = g; store.set('groupBy2', g); renderTracks(); };
$('editBtn').onclick = () => { if (picking) picking = false; else editing = !editing; renderTracks(); };
$('search').addEventListener('input', e => { query = e.target.value; renderTracks(); });
$('search').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
$('sheet').onclick = e => { if (e.target === $('sheet')) closeSheet(); }; $('shX').onclick = closeSheet; $('shPrev').onclick = () => sheetSong && togglePreview(sheetSong);
$('pauseBtn').onclick = () => game && game.pause(); $('resumeBtn').onclick = () => game && game.resume();
$('restartBtn').onclick = () => { $('pauseMenu').classList.add('hidden'); if (game && game.rec) { const g = game; g.keep(false).then(() => record(g.track)); audioCtx(); return; } if (game && game.take) { startGame(new Game(game.track, 'normal', game.take, game.auto)); return; } if (lastPlayed) play(lastPlayed, diff); };
$('back10Btn').onclick = () => game && game.rec && game.back10();
$('takeCopy').onclick = copyTake; $('takeWatch').onclick = () => startGame(new Game(takeSong, 'normal', takeCur, true)); $('takePlay').onclick = () => startGame(new Game(takeSong, 'normal', takeCur)); $('takeAgain').onclick = () => record(takeSong); $('takeDone').onclick = quit;
$('quitBtn').onclick = quit; $('finishBtn').onclick = () => { $('pauseMenu').classList.add('hidden'); game && game.finish(); };
$('againBtn').onclick = () => lastPlayed && play(lastPlayed, diff); $('backBtn').onclick = quit;
$('recBtn').onclick = () => { picking = true; editing = false; showScreen('library'); renderTracks(); };

const showOffset = () => { $('offset').value = settings.offset; $('offsetVal').textContent = (settings.offset > 0 ? '+' : '') + settings.offset + ' ms'; };
$('offset').oninput = e => { settings.offset = +e.target.value; store.set('offset', settings.offset); showOffset(); };
const showGun = () => document.querySelectorAll('#gunSeg button').forEach(b => { b.classList.toggle('on', b.dataset.v === settings.gun); b.setAttribute('aria-checked', b.dataset.v === settings.gun); });
$('gunSeg').onclick = e => { const v = e.target.dataset && e.target.dataset.v; if (!v) return; settings.gun = v; store.set('gun', v); showGun(); };
for (const k of ['safe', 'shake']) { $(k).checked = settings[k]; $(k).onchange = e => { settings[k] = e.target.checked; store.set(k, settings[k]); }; }
let settingsBack = 'library';
function renderStorage() { const mb = songs.reduce((a, s) => a + (s.size || 0), 0) / 1048576; $('storeNote').textContent = `${songs.length} song${songs.length === 1 ? '' : 's'}, ${mb.toFixed(0)} MB on this device. Your music never leaves it.`; }
$('gearBtn').onclick = () => { settingsBack = 'library'; renderStorage(); showScreen('settings'); };
$('settingsDone').onclick = () => { showScreen(settingsBack); renderTracks(); };
$('rebuildBtn').onclick = () => { songs.forEach(s => { s.lv = 0; s.err = false; }); saveSongs(); showScreen('library'); renderTracks(); queueBuild(); };
$('clearBtn').onclick = async () => { if (!confirm('Remove all songs from the game? Your music files elsewhere are not touched.')) return; for (const s of [...songs]) await removeSong(s.id); renderStorage(); };
showOffset(); showGun();

// Pick up new versions by itself: Safari and home-screen apps can hold on to
// an old page, so compare with version.json and reload onto a fresh URL.
const VERSION = 30;
async function checkVersion() {
  // also inside Slop Arcade, where the phone often resumes the old page instead of loading it again
  if ((EMBED && window.top !== window) || build.busy || (game && game.state !== 'done')) return;
  try { const j = await (await fetch('version.json?t=' + Date.now(), { cache: 'no-store' })).json(); if (j.v > VERSION) location.replace(location.pathname + '?v=' + j.v); } catch {}
}
checkVersion();
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });

if (!('webkitdirectory' in document.createElement('input')) || /iPhone|iPad|iPod/.test(navigator.userAgent)) $('folderBtn').classList.add('hidden');
$('isPhone').classList.toggle('hidden', !/iPhone|iPad|iPod|Android/.test(navigator.userAgent));
$('isComputer').classList.toggle('hidden', /iPhone|iPad|iPod|Android/.test(navigator.userAgent));
showScreen('library'); renderTracks(); queueBuild(); setTimeout(getWorld, 60);

// a small hook for automated tests
window.__ll = { plan, unpackChart, get charts() { return charts; }, LV, VERSION, idb, store, packLevel, readID3, fromName, addFiles, get songs() { return songs; }, get game() { return game; }, get world() { return world; }, play, chartFor, chartShift, record, takeCode, openTake, openSheet, showResults, paint, quit, DEMO, Ride, startGame, stageHome, set still(v) { still = v; } };
})();
