/* Liked Lanes: a rhythm game built from your own music files.
   Plain script, no build step. Sections:
   1. helpers + storage      2. your songs: tags, import, silent level building
   3. clock + demo song      4. game + input      5. screens / UI wiring
   Songs stay on this device (IndexedDB). Audio analysis lives in analysis.js. */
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
const settings = { offset: store.get('offset', 0), hitSounds: store.get('hitSounds', false), theme: store.get('theme', 'midnight'), skin: store.get('skin', 'depth') };
if (!store.get('midnight', false)) { settings.theme = 'midnight'; store.set('theme', 'midnight'); store.set('midnight', true); }
if (!store.get('stage3d', false)) { settings.skin = 'depth'; store.set('skin', 'depth'); store.set('stage3d', true); }
// v18: Spotify is gone; clear what it left behind, once
if (!store.get('v18', false)) {
  for (const k of ['tok', 'clientId', 'clips', 'quick', 'listened', 'files', 'saved', 'genres', 'bpm', 'best', 'lvlv', 'learn', 'micBlocked', 'buildDevice', 'playMode2', 'groupBy', 'verifier']) store.del(k);
  try { indexedDB.deleteDatabase('liked-lanes'); } catch {}
  store.set('v18', true);
}
const DIFF = {
  easy:   { approach: 1500, label: 'Easy',   lanes: 3 },
  normal: { approach: 1250, label: 'Normal', lanes: 3 },
  hard:   { approach: 1050, label: 'Hard',   lanes: 3 },
  expert: { approach: 950,  label: 'Expert', lanes: 3 },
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
const theme = () => THEMES[settings.theme] || THEMES.midnight;
const WIN = { perfect: 45, great: 90, good: 140 };   // ms either side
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

// Melody charts: levels transcribed ahead of time from the separated vocals and
// lead instruments of Ryan's songs (tools/melody). Notes only, no audio. A song
// that matches one plays it instead of the automatic level, also when it was
// added long ago; every other song keeps the automatic level.
const VERSION_CHARTS = 22;
let charts = [];
const chartsReady = fetch('charts.json?v=' + VERSION_CHARTS).then(r => r.ok ? r.json() : null)
  .then(j => { if (j && j.format === 1) charts = j.songs; }).catch(() => {});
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
  $('libStatus').textContent = !n ? '' : build.busy ? `Building levels silently… ${ready} of ${n} ready` : `${n} song${n === 1 ? '' : 's'}` + (songs.some(s => s.err) ? ` · ${songs.filter(s => s.err).length} couldn't be read` : '');
  $('empty').classList.toggle('hidden', n > 0);
  loadHosted().then(list => {
    const have = new Set(songs.map(x => norm(x.title) + '|' + norm(x.artist))), more = list.filter(h => !songs.some(x => x.id === h.id) && !have.has(norm(h.title) + '|' + norm(h.artist))).length;
    $('readyNote').classList.toggle('hidden', !more);
    $('readyNote').textContent = n ? `${more} more of your songs have levels ready. Tap + and pick them to add them.` : `${more} of your songs already have levels ready. Add the TapTapMusic folder and they're playable right away.`;
  });
  $('libTools').classList.toggle('hidden', n === 0); $('editBtn').classList.toggle('hidden', n === 0); $('demoBtn2').classList.toggle('hidden', n === 0);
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
const DEMO = { id: 'demo', title: 'Neon Drive', artist: 'Liked Lanes demo', demo: true };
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


/* ---------- 4. game ---------- */
const cv = $('cv'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() { DPR = Math.min(window.devicePixelRatio || 1, 2); /* 3x screens: over twice the pixels, no visible gain */ W = cv.clientWidth; H = cv.clientHeight; cv.width = W * DPR; cv.height = H * DPR; ctx.setTransform(DPR, 0, 0, DPR, 0, 0); }
addEventListener('resize', resize);

let game = null;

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
    $('songTitle').textContent = this.track.title + ' · ' + this.track.artist;
    showScreen('game'); resize();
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
    if (mc) {
      const shift = this.shift;
      this.period = mc.period; this.phase = mc.phase + shift; this.bpm = mc.bpm;
      this.notes = mc.levels[this.diff].map(([time, lane, len]) => ({ time: time + shift, lane, len: len || 0, state: 0 }));
    } else this.notes = LLAnalysis.chart(an, this.diff, 1800).map(n => ({ ...n, state: 0 }));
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
    if (settings.hitSounds) tick(j === 'perfect' ? 880 : 660);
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
    if (pw !== this._pw) { this._pw = pw; this.progEl.style.width = pw / 10 + '%'; }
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
  setBg(''); $('takeSong').textContent = s.title + ' · ' + s.artist;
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
async function startGame(g) {
  stopPreview(); audioCtx(); setAudioSession('playback');
  if (game) game.destroy();
  lastPlayed = g.track; setBg(''); game = g; touchLane.clear();
  $('back10Btn').classList.toggle('hidden', !g.rec);
  $('finishBtn').textContent = g.rec ? 'Finish and save my take' : g.take ? 'Stop' : 'End song and see score';
  await g.start();
}
const record = s => startGame(new Recorder(s));
const recSong = () => songs.find(s => norm(s.title) === 'lose control' && norm(s.artist).includes('joey cash'));
function renderRecCard() {
  const s = recSong(); $('recCard').classList.toggle('hidden', !songs.length);
  $('recBtn').textContent = s ? 'Record "' + s.title + '"' : 'Pick a song to record';
  $('recOther').classList.toggle('hidden', !s); $('recOther').textContent = picking ? 'Done' : 'Record another song';
  if (!s && picking) $('recBtn').textContent = 'Done';
}
let picking = false;

/* ---------- rendering + input ----------
   The look lives in render.js (Stage 3D, Glow, Pocket LCD). */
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
document.addEventListener('visibilitychange', () => { if (document.hidden && game && game.state === 'play') game.pause(); });

/* ---------- 5. screens ---------- */
const SCREENS = ['library', 'game', 'results', 'settings', 'take'];
function showScreen(id) { SCREENS.forEach(s => $(s).classList.toggle('hidden', s !== id)); }
function setBg(url) { $('bg').style.backgroundImage = url && /^blob:/.test(url) ? `url("${url}")` : ''; }

let diff = store.get('diff', 'normal');
let groupBy = store.get('groupBy2', 'recent');
let query = '', editing = false, lastPlayed = null;

const tempoOf = s => !s.bpm ? 'Building…' : s.bpm < 95 ? 'Chill (under 95 BPM)' : s.bpm < 125 ? 'Groove (95–125 BPM)' : s.bpm < 150 ? 'Fast (125–150 BPM)' : 'Frantic (150+ BPM)';
const artistKey = s => { const a = (s.artist || '?').replace(/^\$/, 'S').trim(); const c = a[0].toUpperCase(); return /[A-Z]/.test(c) ? c : '#'; };
function renderSegs() {
  document.querySelectorAll('#groupSeg button').forEach(b => { b.classList.toggle('on', b.dataset.g === groupBy); b.setAttribute('aria-checked', b.dataset.g === groupBy); });
  $('editBtn').textContent = editing ? 'Done' : 'Edit';
}

// Tap a cover to hear the song; tap again to pause.
const preview = { audio: null, id: null, url: '' };
function stopPreview() {
  if (preview.audio) preview.audio.pause(); preview.id = null;
  if (preview.url) { URL.revokeObjectURL(preview.url); preview.url = ''; }
  document.querySelectorAll('.thumb.on').forEach(b => { b.classList.remove('on'); b.setAttribute('aria-label', b.dataset.label); });
}
async function togglePreview(s, btn) {
  if (preview.id === s.id) { stopPreview(); return; }
  stopPreview();
  preview.id = s.id; btn.classList.add('on'); btn.setAttribute('aria-label', 'Pause ' + s.title);
  const blob = await idb.get('a:' + s.id);
  if (preview.id !== s.id || !blob) { if (!blob) stopPreview(); return; }
  if (!preview.audio) { preview.audio = new Audio(); preview.audio.addEventListener('ended', stopPreview); }
  preview.url = URL.createObjectURL(blob); preview.audio.src = preview.url;
  // start where the song has got going, not in the quiet intro
  preview.audio.addEventListener('loadedmetadata', () => { if (preview.audio.duration > 60) preview.audio.currentTime = preview.audio.duration * 0.3; }, { once: true });
  preview.audio.play().catch(stopPreview);
}
const NOTE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>';
function trackRow(s, best) {
  const li = document.createElement('li');
  const thumb = document.createElement('button'); thumb.className = 'thumb' + (preview.id === s.id ? ' on' : '');
  thumb.dataset.label = 'Play ' + s.title; thumb.setAttribute('aria-label', preview.id === s.id ? 'Pause ' + s.title : thumb.dataset.label);
  const img = document.createElement('img'); img.alt = '';
  if (s.cover) coverOf(s).then(u => { if (u) img.src = u; }); else { img.className = 'nocover'; img.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="%23ffffff55" stroke-width="1.5"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>').replace('%2523', '%23'); }
  const pp = document.createElement('span'); pp.className = 'pp'; thumb.append(img, pp);
  thumb.addEventListener('click', e => { e.stopPropagation(); togglePreview(s, thumb); });
  const t = document.createElement('div'); t.className = 't';
  const n = document.createElement('div'); n.className = 'n'; n.textContent = s.title;
  const a = document.createElement('div'); a.className = 'a';
  a.textContent = (chartFor(s) ? 'Melody · ' : '') + s.artist + (s.bpm ? ' · ' + s.bpm + ' BPM' : '') + (s.dur ? ' · ' + fmtT(s.dur) : '');
  const pills = document.createElement('div'); pills.className = 'pills';
  if (editing) {
    const rm = document.createElement('button'); rm.className = 'pill remove'; rm.textContent = 'Remove';
    rm.setAttribute('aria-label', 'Remove ' + s.title);
    rm.addEventListener('click', e => { e.stopPropagation(); removeSong(s.id); });
    pills.append(rm);
  } else if (s.lv !== LV) {
    li.classList.add('locked');
    const badge = document.createElement('span'); const now = build.cur === s.id;
    badge.className = 'badge' + (now ? ' live' : '');
    badge.textContent = s.err ? 'Couldn\'t read this file' : now ? 'Building level…' : 'In line…';
    pills.append(badge);
  } else if (picking) {
    const add = (label, fn) => { const b = document.createElement('button'); b.className = 'pill hard'; b.textContent = label; b.setAttribute('aria-label', label + ': ' + s.title); b.addEventListener('click', e => { e.stopPropagation(); fn(); }); pills.append(b); };
    add('Record', () => record(s));
    idb.get('r:' + s.id).then(l => { if (l && l.length) add('Last take', () => openTake(s)); });
  } else for (const d of ['easy', 'normal', 'hard', 'expert']) {
    const b = document.createElement('button'); b.className = 'pill ' + d;
    const g = (best[s.id + '|' + d] || {}).grade;
    b.textContent = DIFF[d].label + (g ? ' · ' + g : '');
    b.setAttribute('aria-label', `Play ${s.title} on ${DIFF[d].label}` + (g ? `, best ${g}` : ''));
    b.addEventListener('click', e => { e.stopPropagation(); play(s, d); });
    pills.appendChild(b);
  }
  t.append(n, a, pills);
  li.append(thumb, t);
  return li;
}
function renderTracks() {
  const ul = $('tracks'), best = store.get('best', {});
  const q = norm(query);
  let list = songs.filter(s => !q || norm(s.title + ' ' + s.artist + ' ' + s.album).includes(q));
  ul.textContent = '';
  if (q && !list.length) { const li = document.createElement('li'); li.className = 'sec'; li.textContent = 'No songs match'; ul.append(li); }
  const sorted = groupBy === 'artist' ? [...list].sort((x, y) => x.artist.localeCompare(y.artist) || x.title.localeCompare(y.title))
    : groupBy === 'tempo' ? [...list].sort((x, y) => (x.bpm || 999) - (y.bpm || 999)) : list;
  const groupFn = groupBy === 'artist' ? artistKey : groupBy === 'tempo' ? tempoOf : null;
  if (!groupFn) sorted.forEach(s => ul.appendChild(trackRow(s, best)));
  else {
    const groups = new Map();
    for (const s of sorted) { const k = groupFn(s); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
    for (const [k, arr] of groups) {
      const h = document.createElement('li'); h.className = 'sec'; h.textContent = `${k} · ${arr.length}`;
      ul.appendChild(h); arr.forEach(s => ul.appendChild(trackRow(s, best)));
    }
  }
  renderStatus(); renderRecCard();
}

async function play(track, d) {
  stopPreview();
  if (d) { diff = d; store.set('diff', d); }
  audioCtx();                       // unlock audio inside the tap
  setAudioSession('playback');
  if (game) game.destroy();
  lastPlayed = track;
  setBg(track.demo ? '' : await coverOf(track));
  game = new Game(track, diff);
  $('back10Btn').classList.add('hidden'); $('finishBtn').textContent = 'End song and see score';
  touchLane.clear();
  await game.start();
}
function quit() {
  if (game && game.rec) game.keep(false);
  if (game) game.destroy(); game = null;
  ['pauseMenu', 'loading'].forEach(id => $(id).classList.add('hidden'));
  setBg('');
  showScreen('library'); renderTracks();
}

function showResults(gm) {
  const c = gm.counts;
  const judged = c.perfect + c.great + c.good + c.miss || 1;
  const acc = (c.perfect + c.great * 0.7 + c.good * 0.4) / judged;
  const grade = c.miss === 0 && c.great + c.good === 0 && judged > 1 ? 'S+' : acc >= 0.95 ? 'S' : acc >= 0.88 ? 'A' : acc >= 0.78 ? 'B' : acc >= 0.65 ? 'C' : 'D';
  $('grade').textContent = grade;
  $('resTitle').textContent = gm.track.title;
  $('resArtist').textContent = gm.track.artist + ' · ' + DIFF[gm.diff].label;
  const st = [['Score', gm.score.toLocaleString()], ['Accuracy', (acc * 100).toFixed(1) + '%'], ['Max combo', gm.maxCombo], ['Perfect', c.perfect], ['Great', c.great], ['Good', c.good], ['Miss', c.miss]];
  st.splice(3, 0, st.splice(6, 1)[0]);   // score on its own row, then accuracy · combo · miss, then the judgements
  const box = $('resStats'); box.textContent = '';
  for (const [k, v] of st) { const d = document.createElement('div'); const b = document.createElement('b'); b.textContent = v; const s = document.createElement('span'); s.textContent = k; d.append(b, s); if (k === 'Score') d.className = 'big'; box.appendChild(d); }
  const best = store.get('best', {}), key = gm.track.id + '|' + gm.diff, prev = best[key];
  if (!prev || gm.score > prev.score) { best[key] = { score: gm.score, grade }; store.set('best', best); $('resBest').textContent = prev ? 'New best! Previous: ' + prev.score.toLocaleString() : 'First clear!'; }
  else $('resBest').textContent = 'Best: ' + prev.score.toLocaleString() + ' (' + prev.grade + ')';
  game = null;
  showScreen('results');
}

// wiring
const pickFiles = () => $('fileIn').click();
$('addBtn').onclick = $('addBtn2').onclick = pickFiles;
$('folderBtn').onclick = () => $('folderIn').click();
$('fileIn').onchange = e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) addFiles(fs); };
$('folderIn').onchange = e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) addFiles(fs); };
// drop files or a folder anywhere on the list (computer)
addEventListener('dragover', e => { if ($('library').classList.contains('hidden')) return; e.preventDefault(); document.body.classList.add('dropping'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
addEventListener('drop', async e => {
  if ($('library').classList.contains('hidden')) return;
  e.preventDefault(); document.body.classList.remove('dropping');
  const out = [], walk = async en => {
    if (!en) return;
    if (en.isFile) out.push(await new Promise(ok => en.file(ok, () => ok(null))));
    else if (en.isDirectory) { const r = en.createReader(); let batch; do { batch = await new Promise(ok => r.readEntries(ok, () => ok([]))); for (const c of batch) await walk(c); } while (batch.length); }
  };
  const items = [...(e.dataTransfer.items || [])];
  if (items.length && items[0].webkitGetAsEntry) for (const it of items) await walk(it.webkitGetAsEntry());
  else out.push(...e.dataTransfer.files);
  addFiles(out.filter(Boolean));
});
$('demoBtn').onclick = $('demoBtn2').onclick = () => play(DEMO, diff);
$('groupSeg').onclick = e => { const g = e.target.dataset && e.target.dataset.g; if (!g) return; groupBy = g; store.set('groupBy2', g); renderSegs(); renderTracks(); };
$('editBtn').onclick = () => { editing = !editing; renderSegs(); renderTracks(); };
$('search').addEventListener('input', e => { query = e.target.value; renderTracks(); });
$('search').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
$('pauseBtn').onclick = () => game && game.pause();
$('resumeBtn').onclick = () => game && game.resume();
$('restartBtn').onclick = () => { $('pauseMenu').classList.add('hidden'); if (game && game.rec) { const g = game; g.keep(false).then(() => record(g.track)); audioCtx(); return; } if (game && game.take) { startGame(new Game(game.track, 'normal', game.take, game.auto)); return; } if (lastPlayed) play(lastPlayed, diff); };
$('back10Btn').onclick = () => game && game.rec && game.back10();
$('recBtn').onclick = () => { const s = recSong(); if (s) record(s); else { picking = !picking; renderTracks(); } };
$('recOther').onclick = () => { picking = !picking; renderTracks(); };
$('takeCopy').onclick = copyTake;
$('takeWatch').onclick = () => startGame(new Game(takeSong, 'normal', takeCur, true));
$('takePlay').onclick = () => startGame(new Game(takeSong, 'normal', takeCur));
$('takeAgain').onclick = () => record(takeSong);
$('takeDone').onclick = quit;
$('quitBtn').onclick = quit;
$('finishBtn').onclick = () => { $('pauseMenu').classList.add('hidden'); game && game.finish(); };
$('againBtn').onclick = () => lastPlayed && play(lastPlayed, diff);
$('backBtn').onclick = quit;
$('offset').value = settings.offset; $('offsetVal').textContent = settings.offset + ' ms';
$('offset').oninput = e => { settings.offset = +e.target.value; store.set('offset', settings.offset); $('offsetVal').textContent = settings.offset + ' ms'; };
$('hitSounds').checked = settings.hitSounds;
$('hitSounds').onchange = e => { settings.hitSounds = e.target.checked; store.set('hitSounds', settings.hitSounds); };

// ---- settings: look and colours ----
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
async function renderStorage() {
  let mb = songs.reduce((a, s) => a + (s.size || 0), 0) / 1048576;
  $('storeNote').textContent = `${songs.length} song${songs.length === 1 ? '' : 's'} · ${mb.toFixed(0)} MB on this device. Your music never leaves it.`;
}
const openSettings = () => { settingsBack = document.querySelector('.screen:not(.hidden)')?.id || 'library'; renderStorage(); showScreen('settings'); };
$('gearBtn').onclick = openSettings;
$('settingsDone').onclick = () => { showScreen(settingsBack === 'settings' ? 'library' : settingsBack); renderSegs(); renderTracks(); };
$('rebuildBtn').onclick = () => { songs.forEach(s => { s.lv = 0; s.err = false; }); saveSongs(); showScreen('library'); renderTracks(); queueBuild(); };
$('clearBtn').onclick = async () => {
  if (!confirm('Remove all songs from the game? Your music files elsewhere are not touched.')) return;
  for (const s of [...songs]) await removeSong(s.id);
  renderStorage();
};
applyLook();
renderSegs();

// Pick up new versions by itself: Safari and home-screen apps can hold on to
// an old page, so compare with version.json and reload onto a fresh URL.
const VERSION = 24;
async function checkVersion() {
  // also inside Slop Arcade, where the phone often resumes the old page instead of loading it again
  if ((EMBED && window.top !== window) || build.busy || (game && game.state !== 'done')) return;
  try {
    const j = await (await fetch('version.json?t=' + Date.now(), { cache: 'no-store' })).json();
    if (j.v > VERSION) location.replace(location.pathname + '?v=' + j.v);
  } catch {}
}
checkVersion();
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });

if (EMBED) document.body.classList.add('embed');
if (!('webkitdirectory' in document.createElement('input')) || /iPhone|iPad|iPod/.test(navigator.userAgent)) $('folderBtn').classList.add('hidden');
$('isPhone').classList.toggle('hidden', !/iPhone|iPad|iPod|Android/.test(navigator.userAgent));
$('isComputer').classList.toggle('hidden', /iPhone|iPad|iPod|Android/.test(navigator.userAgent));
showScreen('library');
renderTracks();
chartsReady.then(renderTracks);
queueBuild();

// a small hook for automated tests
window.__ll = { LV, idb, packLevel, readID3, fromName, addFiles, get songs() { return songs; }, get game() { return game; }, play, chartFor, chartShift, record, takeCode, openTake };
})();
