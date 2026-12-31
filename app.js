/* TapTap: a three-lane tapping game, built from your own music files.
   Plain script, no build step. Sections:
   1. helpers + storage      2. your songs: tags, import, silent level building
   3. clock + demo song      4. playing (tap and hold)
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
const settings = { offset: store.get('offset', 0), taps: store.get('hitSounds', false), shake: store.get('shake', true) };
// v18: Spotify is gone; clear what it left behind, once
if (!store.get('v18', false)) {
  for (const k of ['tok', 'clientId', 'clips', 'quick', 'listened', 'files', 'saved', 'genres', 'bpm', 'best', 'lvlv', 'learn', 'micBlocked', 'buildDevice', 'playMode2', 'groupBy', 'verifier']) store.del(k);
  try { indexedDB.deleteDatabase('liked-lanes'); } catch {}
  store.set('v18', true);
}
const DIFF = {
  easy:   { approach: 1650, pace: 0.0050, label: 'Easy',   lanes: 3, sub: 'Beats only' },
  normal: { approach: 1400, pace: 0.0058, label: 'Normal', lanes: 3, sub: 'The groove' },
  hard:   { approach: 1200, pace: 0.0068, label: 'Hard',   lanes: 3, sub: 'Longer runs' },
  expert: { approach: 1050, pace: 0.0078, label: 'Expert', lanes: 3, sub: 'Every hit' },
};
const theme = () => ({ name: 'Midnight', colors: ['#ffffff', '#cccccc', '#999999', '#e0e0e0'], ink: '#d8d8d8' });   // the recording screen
const WIN = { perfect: 55, great: 105, good: 165 };   // ms either side
const PTS = { perfect: 300, great: 200, good: 100 };
const LEAD_IN = 2600;                                  // ms before the song starts
const LV = 2;                                          // level format; bump to rebuild every level

function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const fmtT = ms => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

// one button, or with "yes" a real question: resolves to true or false
function dialog(title, text, yes) {
  $('dlgOk').textContent = yes || 'OK'; $('dlgNo').classList.toggle('hidden', !yes);
  $('dlgTitle').textContent = title;
  $('dlgText').textContent = text;
  $('dialog').classList.remove('hidden');
  return new Promise(res => { const end = v => () => { $('dialog').classList.add('hidden'); res(v); }; $('dlgOk').onclick = end(true); $('dlgNo').onclick = end(false); });
}

// IndexedDB: a: audio file, l: level, c: cover picture. Falls back to memory
// where storage is blocked (inside Claude), so the game still works there.
const idb = (() => {
  let dbp = null; const mem = new Map();
  const open = () => dbp || (dbp = new Promise((ok, no) => { const r = indexedDB.open('liked-lanes-songs', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
  const run = (mode, fn) => open().then(db => new Promise((ok, no) => { const tx = db.transaction('kv', mode); const req = fn(tx.objectStore('kv')); tx.oncomplete = () => ok(req && req.result); tx.onerror = tx.onabort = () => no(tx.error || (req && req.error)); }));
  return {
    get: k => run('readonly', st => st.get(k)).then(v => v === undefined ? mem.get(k) : v).catch(() => mem.get(k)),
    set: (k, v) => run('readwrite', st => st.put(v, k)).catch(() => { mem.set(k, v); }),
    put: (k, v) => run('readwrite', st => st.put(v, k)),   // tells when the phone is full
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

// Pictures in music files can be 3000 pixels wide. The list and the song page need
// a few hundred, and 200 big ones would fill a phone's memory.
async function shrink(blob) {
  try {
    const im = await createImageBitmap(blob), k = 360 / Math.min(im.width, im.height); if (k >= 1 && blob.size < 9e4) return blob;
    const c = document.createElement('canvas'), q = Math.min(1, k); c.width = Math.round(im.width * q); c.height = Math.round(im.height * q); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); im.close && im.close();
    return await new Promise(ok => c.toBlob(b => ok(b && b.size < blob.size ? b : blob), 'image/jpeg', 0.84));
  } catch { return blob; }
}
// cover pictures as object URLs, made once
const coverURL = new Map();
async function coverOf(s) {
  if (!s.cover) return '';
  if (coverURL.has(s.id)) return coverURL.get(s.id);
  let b = await idb.get('c:' + s.id); if (b && b.size > 9e4) { b = await shrink(b); await idb.set('c:' + s.id, b); } const u = b ? URL.createObjectURL(b) : '';
  coverURL.set(s.id, u); return u;
}

const ON_KEYS = ['t', 's', 'low', 'high', 'bright', 'pitch', 'sus'];
const packLevel = l => ({ ...l, onsets: l.onsets.map(o => ON_KEYS.map(k => o[k])) });

// Beat maps made ahead of time for Ryan's songs (tools/melody: separated drums,
// bass, voice and instruments -> groove.js). Notes only, no audio. A song that
// matches one uses it, also when it was added long ago; every other song gets
// its map from the same rules, fed by what the phone heard in the file.
let charts = [];
const chartsReady = fetch('charts-35.json').then(r => r.ok ? r.json() : null)
  .then(j => { if (j && j.format === 2) charts = j.songs; }).catch(() => {});
const chartFor = s => s.demo ? null : charts.find(c => c.id === s.id) || charts.find(c => c.size === s.size) ||
  charts.find(c => norm(c.title) === norm(s.title) && norm(c.artist) === norm(s.artist) && Math.abs(c.dur - s.dur) < 1500) || null;
// Songs that come with the game: made for the Slop Arcade games, so they are free
// to ship. The page only holds their maps; the music is fetched the first time a
// song is played and kept, like any added song. One that was deleted stays away.
function addOwn(again) {
  const had = again ? [] : store.get('own', []); let n = 0;
  for (const c of charts) if (c.own && !had.includes(c.id) && !byId(c.id)) { songs.push({ id: c.id, own: c.own, title: c.title, artist: c.artist, album: '', genre: '', dur: c.dur, bpm: c.bpm, added: 0, cover: false, lv: LV, file: '', size: 0 }); n++; }
  store.set('own', [...new Set([...store.get('own', []), ...charts.filter(c => c.own).map(c => c.id)])]); if (n) saveSongs(); return n;
}
async function audioOf(s) {
  let b = await idb.get('a:' + s.id); if (b || !s.own) return b;
  const r = await fetch(s.own); if (!r.ok) throw new Error('offline'); b = await r.blob(); if (b.size < 1e5) throw new Error('offline');
  if (byId(s.id)) { try { await idb.set('a:' + s.id, b); s.size = b.size; saveSongs(); } catch {} } return b;
}
const beatsOf = async s => { const l = !s.own && await idb.get('l:' + s.id); if (l) return l; await chartsReady; const c = chartFor(s); return c && { bpm: c.bpm, period: c.period, phase: c.phase, energy: c.energy ? c.energy.map(v => v / 99) : null, onsets: [] }; };
// how loud the song is, 30 times a second, for the lights
function loudness(buf) { const x = buf.getChannelData(0), w = buf.sampleRate / 30, n = Math.floor(x.length / w), e = new Array(n); for (let i = 0; i < n; i++) { let m = 0, k = 0; for (let j = Math.floor(i * w), z = j + w; j < z; j += 8) { m += x[j] * x[j]; k++; } e[i] = Math.sqrt(m / k); } const top = [...e].sort((a, b) => a - b)[Math.floor(n * 0.98)] || 1; return e.map(v => Math.min(1, v / top)); }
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
/* Adding: any number of files, whole folders, or zip files with songs in them. One
   song at a time is copied in and saved, so stopping halfway loses nothing: add the
   same zip again and only the missing ones go in. */
const isZip = f => /\.zip$/i.test(f.name) || /zip/.test(f.type || '');
const MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', aif: 'audio/aiff', aiff: 'audio/aiff', caf: 'audio/x-caf' };
const bytesOf = async (f, a, b) => new DataView(await f.slice(a, b).arrayBuffer());
// the songs inside a zip, read from its table of contents; nothing is unpacked yet
async function openZip(f) {
  const n = f.size, t0 = Math.max(0, n - 65557), tail = await bytesOf(f, t0, n); let e = tail.byteLength - 22;
  while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('zip');
  let count = tail.getUint16(e + 10, true), size = tail.getUint32(e + 12, true), at = tail.getUint32(e + 16, true);
  if (count === 0xffff || size === 0xffffffff || at === 0xffffffff) {   // over 4 GB
    if (e < 20 || tail.getUint32(e - 20, true) !== 0x07064b50) throw new Error('zip');
    const p = Number(tail.getBigUint64(e - 12, true)), h = await bytesOf(f, p, p + 56); if (h.getUint32(0, true) !== 0x06064b50) throw new Error('zip');
    count = Number(h.getBigUint64(32, true)); size = Number(h.getBigUint64(40, true)); at = Number(h.getBigUint64(48, true));
  }
  if (at + size > n) throw new Error('zip');
  const d = await bytesOf(f, at, at + size), out = []; let p = 0;
  for (let i = 0; i < count && p + 46 <= d.byteLength && d.getUint32(p, true) === 0x02014b50; i++) {
    const flag = d.getUint16(p + 8, true), how = d.getUint16(p + 10, true), nl = d.getUint16(p + 28, true), xl = d.getUint16(p + 30, true), cl = d.getUint16(p + 32, true);
    let cs = d.getUint32(p + 20, true), us = d.getUint32(p + 24, true), off = d.getUint32(p + 42, true); const raw = new Uint8Array(d.buffer, p + 46, nl);
    for (let q = p + 46 + nl; q + 4 <= p + 46 + nl + xl;) { const id = d.getUint16(q, true), l = d.getUint16(q + 2, true); if (id === 1) { let z = q + 4; const big = () => { const v = Number(d.getBigUint64(z, true)); z += 8; return v; }; if (us === 0xffffffff) us = big(); if (cs === 0xffffffff) cs = big(); if (off === 0xffffffff) off = big(); } q += 4 + l; }
    let name; try { name = new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch { name = new TextDecoder('latin1').decode(raw); }
    p += 46 + nl + xl + cl; const base = name.split('/').pop();
    if (/(^|\/)__MACOSX\//.test(name) || base[0] === '.' || !AUDIO_RE.test(base) || flag & 1 || (how && how !== 8)) continue;
    out.push({ name: base, size: us, get: async () => {
      const h = await bytesOf(f, off, off + 30); if (h.getUint32(0, true) !== 0x04034b50) throw new Error('zip');
      const from = off + 30 + h.getUint16(26, true) + h.getUint16(28, true), part = f.slice(from, from + cs), type = MIME[base.split('.').pop().toLowerCase()] || '';
      const buf = how ? await new Response(part.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer() : await part.arrayBuffer();
      if (buf.byteLength !== us) throw new Error('zip'); return new Blob([buf], { type });
    } });
  }
  return out;
}
const idOf = (name, size) => 's' + hashStr(name + '|' + size).toString(36);
// a Mac and a phone can write the same accent in two ways
const idsOf = (name, size) => [...new Set([name, name.normalize('NFC'), name.normalize('NFD')])].map(n => idOf(n, size));
// the same song from another file; not for songs without an artist
const keyOf = s => { const c = v => (v || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim(), a = c(s.artist); return a && a !== 'unknown artist' ? c(s.title) + '|' + a : ''; };
/* Is this song here already, under another file name, with other tags or none? First
   what it is called (without "official video", "feat. ..." and the like; live, remix,
   edit, sped up and so on stay, they are other songs), then how long it is, and where
   the names leave a doubt, how it sounds. */
const NOISE = /\b(official|music|lyrics?|audio|video|visuali[sz]er|hd|hq|4k|mv|version originale|free download|out now|prod(uced)? by .*)\b/g;
function nameOf(title) {
  let t = (title || '').normalize('NFKC').toLowerCase().replace(/\.(mp3|m4a|aac|wav|flac|ogg|opus|aiff?)$/, '').replace(/[’`´]/g, "'").replace(/_/g, ' ');
  t = t.replace(/[([{]([^)\]}]*)[)\]}]/g, (m, a) => { a = a.trim(); return /^(feat|ft|featuring|with|w\/)\b/.test(a) || /^\d{1,2}$/.test(a) || !a.replace(NOISE, '').replace(/[^\p{L}\p{N}]/gu, '') ? ' ' : ' ' + a + ' '; }).replace(/\s(feat\.?|ft\.?|featuring)\s.*$/, '').replace(/\s+copy( \d+)?$/, '');
  return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/'/g, '').replace(/[^\p{L}\p{N}#$]+/gu, ' ').trim();
}
const KIND = /\b(live|remix|mix|edit|vip|bootleg|instrumental|a ?cappella|acoustic|demo|clean|explicit|extended|radio|sped up|slowed|nightcore|reverb|remaster(ed)?|cover|karaoke|version|part|pt)\b/g, kindOf = t => (t.match(KIND) || []).sort().join();
const whoOf = a => { const l = (a || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s*(?:,|;|\/|&|\+| x | and | vs\.? | feat\.? | ft\.? | featuring | with )\s*/).map(v => v.replace(/[^\p{L}\p{N}$]+/gu, ' ').replace(/ (topic|vevo|official)$/, '').trim()).filter(Boolean); return l.length === 1 && /^unknown( artist)?$/.test(l[0]) ? [] : l; };
let quick = true;           // false once the phone won't tell a length without decoding
async function lengthOf(blob) {
  if (quick) { const a = new Audio(), u = URL.createObjectURL(blob); a.preload = 'metadata'; const d = await new Promise(ok => { const t = setTimeout(() => ok(0), 2500); a.onloadedmetadata = () => { clearTimeout(t); ok(isFinite(a.duration) ? a.duration * 1000 : 0); }; a.onerror = () => { clearTimeout(t); ok(-1); }; a.src = u; a.load(); }); a.removeAttribute('src'); a.load(); URL.revokeObjectURL(u); if (d > 0) return d; if (!d) quick = false; }
  try { return (await LLAnalysis.decode(await blob.arrayBuffer())).duration * 1000; } catch { return 0; }
}
// loudness every 20 ms; the same recording gives the same curve, also from another file or at another volume
async function curveOf(blob) { const x = LLAnalysis.mono(await LLAnalysis.decode(await blob.arrayBuffer())), n = Math.floor(x.length / 441), c = new Float32Array(n); for (let i = 0; i < n; i++) { let m = 0; for (let j = i * 441; j < i * 441 + 441; j += 3) m += x[j] * x[j]; c[i] = Math.log(m + 1e-3); } return c; }
function sameCurve(a, b) {
  let top = 0; for (let d = -75; d <= 75; d++) { const i0 = Math.max(0, -d), n = Math.min(a.length - i0, b.length - i0 - d); let sa = 0, sb = 0, ab = 0, aa = 0, bb = 0, k = 0; for (let i = i0; i < i0 + n; i += 2) { const p = a[i], q = b[i + d]; sa += p; sb += q; ab += p * q; aa += p * p; bb += q * q; k++; } const c = (ab - sa * sb / k) / Math.sqrt((aa - sa * sa / k) * (bb - sb * sb / k) || 1); if (c > top) top = c; }
  return top;
}
async function twinOf(s, blob) {
  const t = nameOf(s.title), who = whoOf(s.artist); let len = 0, curve = null;
  for (const o of [...songs]) {
    if (o.own || o.id === s.id) continue; const w = whoOf(o.artist), same = !!t && nameOf(o.title) === t, one = who.some(v => w.includes(v)), blank = !who.length || !w.length; if (!same && !one && !blank) continue;
    if (!same && t && nameOf(o.title) && !blank && kindOf(t) !== kindOf(nameOf(o.title))) continue;
    if (!len) { len = await lengthOf(blob); if (!len) return null; } let ob = null;
    if (!o.dur) { ob = await idb.get('a:' + o.id); if (!ob) continue; o.dur = Math.round(await lengthOf(ob)); if (!o.dur) continue; }
    const off = Math.abs(o.dur - len); if (off > (same ? 3000 : 1500)) continue; if (same && one) return o;
    try { ob = ob || await idb.get('a:' + o.id); if (!ob) continue; curve = curve || await curveOf(blob); if (sameCurve(curve, await curveOf(ob)) > 0.93) return o; } catch {}
  }
  return null;
}
const adding = { busy: false, q: [], n: 0, at: 0 };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
async function addFiles(files, again) {
  files = [...files]; const list = [], bad = [];
  if (files.some(isZip)) { $('libStatus').textContent = 'Opening the zip'; }
  for (const f of files) { if (isZip(f)) { try { list.push(...await openZip(f)); } catch (e) { bad.push(f.name); } } else if (isAudio(f) && f.name[0] !== '.') list.push({ name: f.name, size: f.size, get: f.wrapped ? f.wrapped.get : async () => f }); }
  if (!list.length) { renderStatus(); dialog(bad.length ? 'Couldn\'t open that zip' : 'No songs found', bad.length ? 'It may still be downloading, or be damaged. Try making it again.' : 'Pick a zip, a folder or music files like MP3 or M4A.'); return; }
  adding.q.push(...list); adding.n += list.length; if (adding.busy) return;
  adding.busy = true; awake(); await chartsReady; let added = 0, dup = 0, broken = 0, full = false, drawn = 0; const left = [], bulk = !again && list.length > 3, gone = store.get('gone', []), goneId = new Set(gone.map(g => g[0])), goneKey = new Set(gone.map(g => g[1]).filter(Boolean)), have = new Set(songs.map(s => s.id)), back = new Set();
  const draw = now => { if (game && game.state !== 'done') return; if (now || performance.now() - drawn > 1500) { renderTracks(); drawn = performance.now(); } else renderStatus(); };
  while (adding.q.length) {
    while (game && game.state !== 'done') await sleep(500);
    const e = adding.q.shift(); adding.at++; const ids = idsOf(e.name, e.size), id = ids[0];
    if (ids.some(i => have.has(i) || byId(i))) { dup++; continue; }
    if (bulk && ids.some(i => goneId.has(i))) { left.push(e); continue; }
    renderStatus();
    try {
      const f = await e.get(); let tags = null;
      try { const head = new Uint8Array(await f.slice(0, 10).arrayBuffer()); if (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) { const sz = (head[6] & 127) << 21 | (head[7] & 127) << 14 | (head[8] & 127) << 7 | (head[9] & 127); tags = readID3(new Uint8Array(await f.slice(0, 10 + sz).arrayBuffer())); } } catch {}
      const fn = fromName(e.name.normalize('NFC')), t = tags || {};
      const s = { id, title: t.title || fn.title, artist: (t.artist || fn.artist || 'Unknown artist').replace(/\s*\/\s*/g, ', '), album: t.album || '', genre: t.genre || '', dur: 0, bpm: 0, added: Date.now() + added, cover: false, lv: 0, file: e.name, size: e.size }, k = keyOf(s);
      if (await twinOf(s, f)) { dup++; continue; } if (bulk && k && goneKey.has(k)) { left.push(e); continue; }
      try { await idb.put('a:' + id, f); } catch (x) { if (x && /quota|space/i.test(x.name + x.message)) { full = true; adding.q.unshift(e); break; } await idb.set('a:' + id, f); }
      if (t.pic) { await idb.set('c:' + id, await shrink(t.pic)); s.cover = true; }
      songs.unshift(s); have.add(id); back.add(id); if (k) back.add(k); added++; ready(s); saveSongs(); draw(); queueBuild();
    } catch { broken++; }
  }
  const rest = adding.q.length; adding.q.length = 0; adding.n = adding.at = 0; adding.busy = false;
  if (back.size) store.set('gone', store.get('gone', []).filter(g => !back.has(g[0]) && !back.has(g[1])));
  draw(true); renderStatus(); queueBuild(); awake();
  if (full) { dialog('This phone is full', `${plural(added, 'song')} went in and ${rest} did not fit. Free up some space, then add the same files again: only the missing ones go in.`); return; }
  if (left.length && !added) { if (await dialog(left.length === 1 ? 'You deleted this song before' : `You deleted these ${left.length} songs before`, 'Do you want to add them again?', 'Add them')) addList(left); return; }
  if (list.length > 3) {
    const say = []; if (dup) say.push(dup === 1 ? '1 was already in TapTap, so it was skipped.' : `${dup} were already in TapTap, so they were skipped.`); if (left.length) say.push(`${left.length} you deleted before ${left.length === 1 ? 'was' : 'were'} left out. Pick one on its own to get it back.`);
    if (broken) say.push(`${plural(broken, 'file')} couldn't be read.`); if (bad.length) say.push(`${plural(bad.length, 'zip')} couldn't be opened.`); if (songs.some(needsBuild)) say.push('New levels are being made now. Keep TapTap open until the list is ready.');
    dialog(added ? `Added ${plural(added, 'song')}` : 'No new songs', say.join(' ')); return;
  }
  const say = [added ? `Added ${plural(added, 'song')}` : 'Nothing new']; if (dup) say.push(`${dup} already here`); if (left.length) say.push(`${left.length} you deleted left out`); if (broken) say.push(`${broken} couldn't be read`); if (bad.length) say.push(`${plural(bad.length, 'zip')} couldn't be opened`);
  if (say.length > 1) toast(say.join(', '));
}
const addList = list => { adding.q.length = 0; addFiles(list.map(e => ({ name: e.name, size: e.size, type: 'audio/x', wrapped: e })), true); };
// keep the screen on while songs are being added and listened to
let lock = null;
async function awake() { const on = adding.busy || build.busy; try { if (on && !lock && navigator.wakeLock && !document.hidden) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } else if (!on && lock) { const l = lock; lock = null; await l.release(); } } catch { lock = null; } }
document.addEventListener('visibilitychange', () => { if (!document.hidden) awake(); });
/* Deleting: the songs leave the list at once and can come back for a few seconds.
   The files, levels and scores go when that time is up, or the next time the app opens. */
const bin = { list: null, timer: 0 };
function deleteSongs(ids) {
  const set = new Set(ids), out = songs.map((s, i) => [i, s]).filter(q => set.has(q[1].id)); if (!out.length) return; if (set.has(preview.id)) stopPreview();
  bin.list = [...(bin.list || []), out];       // several in a row come back with one undo
  songs = songs.filter(s => !set.has(s.id)); store.set('trash', [...new Set([...store.get('trash', []), ...set])]); saveSongs();
  if (out.length < 10) store.set('gone', [...store.get('gone', []), ...out.filter(q => !q[1].own).map(q => [q[1].id, keyOf(q[1])])].slice(-2000));   // stays away when a whole folder is added again
  renderTracks(); clearTimeout(bin.timer);
  const n = bin.list.reduce((a, l) => a + l.length, 0); toast(n === 1 ? `Deleted "${out[0][1].title}"` : `Deleted ${n} songs`, undoDelete); bin.timer = setTimeout(emptyBin, 8000);
}
function undoDelete() {
  if (!bin.list) return; clearTimeout(bin.timer); const back = new Set();
  for (const out of bin.list.reverse()) for (const [i, s] of out) if (!byId(s.id)) { songs.splice(Math.min(i, songs.length), 0, s); back.add(s.id); }
  bin.list = null; store.set('trash', []); store.set('gone', store.get('gone', []).filter(g => !back.has(g[0]))); saveSongs(); renderTracks(); queueBuild();
}
async function emptyBin() {
  clearTimeout(bin.timer); bin.list = null; const gone = store.get('trash', []).filter(id => !songs.some(s => s.id === id)); if (!gone.length) { store.set('trash', []); return; } toast('');
  const best = store.get('best', {}); for (const k of Object.keys(best)) if (gone.includes(k.split('|')[0])) delete best[k]; store.set('best', best);
  for (const id of gone) { if (songs.some(s => s.id === id)) continue; const u = coverURL.get(id); if (u) URL.revokeObjectURL(u); coverURL.delete(id); for (const k of ['a:', 'l:', 'c:', 'r:']) await idb.del(k + id); }
  store.set('trash', store.get('trash', []).filter(id => !gone.includes(id)));
}
let toasted = 0;
function toast(text, undo) { const e = $('toast'); clearTimeout(toasted); e.classList.toggle('on', !!text); if (!text) return; e.firstChild.textContent = text; e.classList.toggle('plain', !undo); if (!undo) toasted = setTimeout(() => e.classList.remove('on'), 6000); e.lastChild.onclick = () => { e.classList.remove('on'); undo(); }; }

// Silent level building: one song at a time. The listening runs beside the page, so
// the list stays smooth, and it waits while a level is being played. Songs with a
// ready-made map need none of it.
const build = { busy: false, cur: null, next: null };
const needsBuild = s => s.lv !== LV && !s.err && !s.own;
function ready(s) { const c = chartFor(s); if (!c) return false; s.lv = LV; s.bpm = c.bpm; s.dur = c.dur; return true; }
let ear = null;
function listen(x) {      // samples in, the level data and its difficulty out
  return new Promise((ok, no) => {
    if (ear === false) return no(); if (!ear) ear = new Worker('listen-36.js');
    ear.onmessage = e => e.data ? ok(e.data) : no(); ear.onerror = () => { ear = false; no(); }; ear.postMessage(x, [x.buffer]);
  });
}
async function queueBuild() {
  if (build.busy) return; build.busy = true; await chartsReady; let any = false;
  for (const s of songs) if (needsBuild(s) && ready(s)) any = true; if (any) { saveSongs(); if (!(game && game.state !== 'done')) renderTracks(); }
  renderStatus(); awake(); let s;
  while ((s = songs.find(q => q.id === build.next && needsBuild(q)) || songs.find(needsBuild))) {
    while (game && game.state !== 'done') await sleep(600);
    if (!byId(s.id)) continue;
    build.cur = s.id; redraw(s); renderStatus();
    try {
      const blob = await idb.get('a:' + s.id); if (!blob) throw new Error('missing');
      const buf = await LLAnalysis.decode(await blob.arrayBuffer()), x = LLAnalysis.mono(buf); let an, rate;
      try { ({ an, rate } = await listen(new Float32Array(x))); } catch (e) { if (e) console.warn(e); await sleep(20); an = LLAnalysis.analyzeSamples(x); }
      const r1 = v => Math.round(v * 10) / 10, r3 = v => Math.round(v * 1000) / 1000;
      await idb.set('l:' + s.id, { lv: LV, bpm: an.bpm, period: an.period, phase: an.phase, warp: an.warp, duration: an.duration,
        energy: an.energy.map(r3), onsets: an.onsets.map(o => ({ t: r1(o.t), s: r3(o.s), low: r3(o.low), high: r3(o.high), bright: r3(o.bright), pitch: r3(o.pitch), sus: Math.round(o.sus) })) });
      s.lv = LV; s.bpm = Math.round(an.bpm); s.dur = Math.round(an.duration); if (rate) s.rate = [RV, ...rate];
    } catch (e) { s.err = true; }
    saveSongs(); build.cur = null; redraw(s); renderStatus();
    await sleep(30);
  }
  build.busy = false; awake(); if (!(game && game.state !== 'done')) renderTracks(); rateRest();
}
function renderStatus() {
  const n = songs.length, ready = songs.filter(s => s.lv === LV).length;
  const wait = build.busy && ready < n; $('prepBar').classList.toggle('hidden', !wait && !adding.busy);
  $('prepBar').firstChild.style.width = (adding.busy ? adding.at / Math.max(1, adding.n) * 100 : n ? ready / n * 100 : 0) + '%';
  if (!editing) $('libStatus').textContent = adding.busy ? `Adding ${adding.at} of ${adding.n}` : !n ? '' : wait ? `Listening to your songs. ${ready} of ${n} ready` : `${n} song${n === 1 ? '' : 's'}` + (songs.some(s => s.err) ? `, ${songs.filter(s => s.err).length} couldn't be read` : '');
  $('empty').classList.toggle('hidden', songs.some(s => !s.own)); $('tracks')[n ? 'after' : 'before']($('empty'));
  for (const id of ['libTools', 'editBtn', 'demoBtn2']) $(id).classList.toggle('hidden', n === 0); $('demoBtn').classList.toggle('hidden', n > 0);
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


/* ---------- which look a song gets ----------
   Seven new looks and the 29 worlds from before. First every new look comes by once. From then on a new look and
   an old world take turns. Nothing comes back until all of its kind have been seen; among those left, the one that
   suits the song best is picked: by its genre tag, by the place chosen for it by hand, and by its tempo. */
const LOOKS = ['hell', 'chip', 'slip', 'tour', 'hole', 'keys', 'mix'], LOOKV = 39;
const SUITS = {
  hell: ['hell church manor sewer meat', /metal|hardcore|punk|phonk|horror|dark|trap|drill|industrial|rock/],
  chip: ['grid base stereo clock', /techno|electro|idm|glitch|dubstep|bass|drum|jungle|breaks|digital/],
  slip: ['city metro noir club mall', /house|garage|trance|synth|dance|electronic|edm|rave|uk/],
  tour: ['beach ice fair candy farm rainbow jungle desert', /pop|funk|disco|reggae|latin|afro|country|surf|hyper/],
  hole: ['orbit sky reef church', /ambient|space|drone|classical|soul|r&b|lo-?fi|chill|psych|score/],
  keys: ['toys stereo palace blossom mall candy', /indie|alternative|jazz|piano|hip.?hop|rap|electropop|bedroom/],
};
const suits = (k, s, env) => { const q = SUITS[k]; if (!q) return .55; const g = (s.genre || '').toLowerCase(), b = s.bpm || 0; return (q[0].split(' ').includes(env) ? 1 : 0) + (g && q[1].test(g) ? 1.2 : 0) + (b ? k === 'hell' && b > 145 || k === 'hole' && b < 100 || k === 'slip' && b > 120 && b < 135 ? .25 : 0 : 0); };
// what comes next, without using it up yet: { look } or { env }
function nextLook(s) {
  const c = store.get('looks39', { seen: [], old: [], n: 0 }), own = placeOf(s), left = (all, seen) => { const l = all.filter(k => !seen.includes(k)); return l.length ? l : all.filter(k => k !== seen[seen.length - 1]); };
  if (c.n < LOOKS.length || c.n % 2) { let best = null, bw = -1; for (const k of left(LOOKS, c.seen)) { const w = !c.n && k === 'mix' ? -.5 : suits(k, s, own[0]) + Math.random() * .7; if (w > bw) { bw = w; best = k; } } return { look: best }; }
  const l = left(TTWorld.ENV, c.old); return { env: l.includes(own[0]) || ['lose control', 'ghost'].includes(norm(s.title)) ? own[0] : l[Math.random() * l.length | 0] };
}
function usedLook(p) { const c = store.get('looks39', { seen: [], old: [], n: 0 }), k = p.look ? 'seen' : 'old', all = p.look ? LOOKS : TTWorld.ENV, v = p.look || p.env; if (all.every(x => c[k].includes(x))) c[k] = c[k].slice(-1); c[k] = c[k].filter(x => x !== v); c[k].push(v); c.n++; store.set('looks39', c); }
let looks = null, looksP = null;
const getLooks = () => looksP || (looksP = import('./looks-' + LOOKV + '.js').then(m => looks = new m.default($('gl3'), 'looks/')).catch(e => { console.warn('looks', e); looksP = null; return null; }));
/* ---------- 4. playing ----------
   Notes come down three lanes; tap a lane when the note sits in its ring, keep
   the finger down on a long one. The place you glide through is only a view:
   it moves twelve metres a bar and changes with the parts of the song. */
let game = null;
let world = null, worldP = null;
// the 3D world is made once and kept
function getWorld() {
  return worldP || (worldP = (async () => {
    try { const w = new TTWorld($('gl')); w.onback = () => { if (!game) paint(); }; await w.load(''); world = w; paint(); return w; }
    catch (e) { console.warn('3D', e); worldP = null; return null; }
  })());
}
// which of the two pictures is on: the ride (3D) or the recording board (2D)
function stage(three, look) { $('gl').classList.toggle('hidden', !three || !!look); $('gl3').classList.toggle('hidden', !three || !look); $('cv').classList.toggle('hidden', three); $('game').classList.toggle('flat', !three); }

/* tap sounds (off unless switched on), made once from noise and a falling tone */
const snd = {
  ok: false,
  make(c) {
    if (this.ok) return; this.ok = true; const sr = c.sampleRate, buf = (sec, f) => { const b = c.createBuffer(1, Math.round(sec * sr), sr), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = f(i / sr); return b; }, n = () => Math.random() * 2 - 1;
    this.tap = [0, 1, 2].map(i => buf(0.09, t => (Math.sin(6.283 * (330 + 110 * i) * t) * Math.exp(-t * 60) * 0.7 + n() * Math.exp(-t * 420) * 0.5)));
    this.done = buf(0.3, t => (Math.sin(6.283 * 880 * t) + Math.sin(6.283 * 1320 * t) * 0.6) * Math.exp(-t * 16) * 0.3);
  },
  play(b, vol, pan) { if (!actx || !settings.taps) return; try { const s = actx.createBufferSource(), g = actx.createGain(); s.buffer = b; g.gain.value = vol; s.connect(g); if (actx.createStereoPanner) { const p = actx.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(actx.destination); } else g.connect(actx.destination); s.start(); } catch {} },
};

// every song has its own place: picked by hand for the known ones, by the song's own number for the rest
const placeOf = s => { const c = !s.demo && chartFor(s), E = TTWorld.ENV; return [(c && c.env) || E[hashStr((s.title || '') + '|' + (s.artist || '')) % E.length], hashStr((s.title || '') + (s.artist || '') + 'x')]; };
// one room per part of the song; quiet parts are open or tall, and the same part always looks the same
function plan(parts, seed, toS) {
  const K = TTWorld.KINDS, loud = [K.indexOf('hall'), K.indexOf('pit')], calm = [K.indexOf('court'), K.indexOf('grand')], tl = seed % 2, tc = (seed >>> 3) % 2, seen = new Map(); let nl = 0, nc = 0;
  const out = [];
  parts.forEach(([t, id, e], i) => {
    if (!seen.has(id)) { const n = seen.size, mix = e < 0.62 || (e > 0.95 && n % 3 === 2); seen.set(id, mix ? calm[(tc + nc++) % 2] : loud[(tl + nl++) % 2]); }
    const k = seen.get(id), p = out[out.length - 1]; if (p && p.k === k) { p.e = Math.max(p.e, e); return; }
    const s = i ? Math.round(toS(t) / TTWorld.L) * TTWorld.L : -1e9; if (p && s - p.s < TTWorld.L * 2.5 && i > 1) return; out.push({ s, k, e });
  });
  return out;
}
const unpackChart = f => { let t = 0; const L = []; for (let i = 0; i < f.length; i += 3) { t += f[i]; L.push([t, f[i + 1] & 3, f[i + 2], f[i + 1] >> 2]); } return L; };

class Ride {
  constructor(track, diff, auto, pick) {
    this.skin = pick || nextLook(track); this.track = track; this.diff = diff; this.cfg = DIFF[diff]; this.auto = !!auto; this.shift = 0; this.state = 'loading';
    this.notes = []; this.first = 0; this.score = 0; this.combo = 0; this.maxCombo = 0; this.mult = 1; this.lanes = 3;
    this.counts = { perfect: 0, great: 0, good: 0, miss: 0 }; this.touch = new Map(); this.sm = null; this.list = Array.from({ length: 72 }, () => ({})); this.tr = { n: 0, notes: this.list, tb0: 0, tb1: 0, tb2: 0, roll: 0, press: [false, false, false], show: 0 }; this.S = { s: 0, beat: 0, energy: 0, track: this.tr }; this.seen = store.get('seen31', { tap: 0, hold: 0 });
  }
  async start() {
    showScreen('game'); stage(true, this.skin.look); $('hudR').classList.add('off'); this.paintHud(true);
    $('introT').textContent = this.track.title; $('introA').textContent = this.track.artist; $('introD').textContent = this.cfg.label;
    $('loading').classList.remove('hidden'); $('loadText').textContent = 'Loading';
    let buffer, an, w; const k3 = this.skin.look;
    try {
      const c = audioCtx(); snd.make(c);
      const [ww, pack] = await Promise.all([k3 ? getLooks().then(async l => { if (!l) return null; await l.prepare(k3); return l; }).catch(e => { console.warn('look', e); return null; }) : getWorld(), (async () => {
        if (this.track.demo) { await renderDemo(); return [DEMO.clipBuffer, DEMO.an || (DEMO.an = LLAnalysis.analyze(DEMO.clipBuffer))]; }
        const [blob, lvl] = await Promise.all([audioOf(this.track), beatsOf(this.track)]); if (!blob || !lvl) throw new Error('missing');
        const bytes = await blob.arrayBuffer(); return [await new Promise((ok, no) => { const p = c.decodeAudioData(bytes, ok, no); if (p && p.then) p.then(ok, no); }), lvl];
      })()]); w = ww; [buffer, an] = pack;
    } catch (e) { $('loading').classList.add('hidden'); if (this.state === 'done') return; await dialog('Couldn\'t load this song', this.track.own ? 'It downloads the first time you play it, so you need to be online once.' : 'Try adding the file again.'); return quit(); }
    if (this.state === 'done') return;
    if (!w && k3) { this.skin = { env: placeOf(this.track)[0] }; stage(true); w = await getWorld(); if (this.state === 'done') return; }   // a look that can't load (no connection) gives way to an old world
    if (!w) { $('loading').classList.add('hidden'); await dialog('3D is not available here', 'This phone or browser can\'t draw the game (it needs WebGL 2). Try updating iOS or Chrome.'); return quit(); }
    this.w = w; w.resize(); await chartsReady; if (this.state === 'done') return;
    const mc = chartFor(this.track); let lv, parts, per, ph;
    if (mc) { this.shift = chartShift(buffer, mc.ref); lv = unpackChart(mc.levels[this.diff]); parts = mc.parts; per = mc.period; ph = mc.phase; }
    else { const m = this.track.demo ? (DEMO.map || (DEMO.map = TTGroove.build(TTGroove.hear(an, LLAnalysis.gridT, LLAnalysis.beatAt)))) : TTGroove.build(TTGroove.hear(an, LLAnalysis.gridT, LLAnalysis.beatAt)); lv = m[this.diff]; parts = m.parts; per = an.period; ph = an.phase; }
    this.duration = buffer.duration * 1000; this.energy = an.energy || loudness(buffer); this.period = 60000 / per >= 152 ? per * 2 : per; this.phase = ph + this.shift;
    // twelve metres go by every bar, so arches and lamps pass in time
    const seed = placeOf(this.track)[1], env = this.skin.env; if (!w.looks) w.build(env, seed); const p0 = parts.length > 1 ? parts[1][0] : ph; 
    // the road and the notes on it move at one speed: as fast as the level wants, and so that a bar is a round number of rooms
    { const bar = 4 * this.period, want = this.cfg.pace * bar / TTWorld.L, q = [0.5, 0.75, 1, 1.5, 2].sort((a, b) => Math.abs(Math.log(a / want)) - Math.abs(Math.log(b / want)))[0]; this.v = q * TTWorld.L / bar; } w.pace(this.v); this.segs = mc && mc.beats ? mc.beats : [[ph, per]]; this.t0 = p0 + this.shift; this.pos = t => (t - this.t0) * this.v;
    if (!w.looks) w.setSections(plan(parts, seed, t => this.pos(t + this.shift)));
    else { w.sway = settings.shake ? 1 : 0; const lk = this.skin.look; try { await w.show(lk, { parts: parts.map(p => [p[0] + this.shift, p[1], p[2]]), pos: t => this.pos(t), end: this.duration, bar: 4 * this.period, seed }); } catch (e) { console.warn('look', e); this.skin = { env: placeOf(this.track)[0] }; stage(true); w = this.w = await getWorld(); w.resize(); w.pace(this.v); w.build(this.skin.env, seed); w.setSections(plan(parts, seed, t => this.pos(t + this.shift))); } if (this.state === 'done') return; }
    if (!this.auto) usedLook(this.skin);
    this.notes = lv.filter(n => !n[3]).map(([time, lane, len]) => ({ time: time + this.shift, lane, len: len || 0, state: 0 }));
    this.notes.forEach((n, i) => { const m = this.notes[i + 1]; if (m && m.time === n.time && m.lane !== n.lane) n.pair = true; });
    this.total = this.notes.length; w.fade = 0; w.hurt = 0; w.press = [0, 0, 0]; w.fl = [0, 0, 0]; this.lastPerf = performance.now();
    this.clock = new ClipClock(buffer); await this.clock.start(); this.state = 'play'; $('loading').classList.add('hidden'); $('hudR').classList.remove('off');
    const it = $('intro'); it.classList.remove('hidden', 'play'); void it.offsetWidth; it.classList.add('play'); this.raf = requestAnimationFrame(this.frame);
  }
  /* The song clock on a phone moves in small uneven steps, and notes placed by it
     shiver. So time runs on the screen's own even clock and is pulled gently
     toward the song; only a real jump (a pause, a hiccup) makes it leap. */
  t(ts) {
    if (!this.clock) return -LEAD_IN; const p = performance.now(), a = this.clock.now(); let q = this.sm;
    if (!q) q = this.sm = { p, v: a, off: 0 };
    if (ts !== undefined) { const at = Math.min(p, Math.max(p - 60, ts)), v = q.v + (at - q.p), err = a - (p - at) - v; if (Math.abs(err) > 90) { q.v = a - (p - at); } else q.v = v + err * (Math.abs(err) > 30 ? 0.15 : 0.03); q.p = at; }
    return q.v + (p - q.p) * (ts === undefined ? 1 : 0) - settings.offset;
  }
  // ---- tapping ----
  // the lane under the finger; on Easy and Normal a finger near a line counts for both sides of it
  laneAt(x) { const g = this.w.geo, f = (x - g.left) / g.lw, l = Math.max(0, Math.min(2, Math.floor(f))), o = Math.round(f); return [l, o > 0 && o < 3 && Math.abs(f - o) < 0.2 ? (o === l ? l - 1 : l + 1) : -1]; }
  pick(lane, now) {
    let best = null, bd = WIN.good + 1;
    for (let i = this.first; i < this.notes.length; i++) { const n = this.notes[i], d = n.time - now; if (d > WIN.good) break; if (n.state || n.lane !== lane) continue; if (Math.abs(d) < bd) { bd = Math.abs(d); best = n; } }
    return best;
  }
  press(x, id) { if (this.state !== 'play' || this.auto) return; const [l, near] = this.laneAt(x); this.tap(l, id, this.t(), near); }
  tap(lane, id, now, near = -1) {
    const easy = this.diff === 'easy' || this.diff === 'normal'; let n = this.pick(lane, now); if (!n && near >= 0 && easy) { n = this.pick(near, now); if (n) lane = near; }
    const T_ = { lane, hold: null }; this.touch.set(id, T_); snd.play(snd.tap && snd.tap[lane], n ? 0.4 : 0.15, (lane - 1) * 0.4);
    if (!n) { if (!easy && this.combo) { const d = this.notes[this.first]; if (d && d.time - now < 1500) { this.combo = 0; this.mult = 1; this.say('NO NOTE', 'mid'); } } return; }   // tapping an empty lane ends the streak
    const err = now - n.time, d = Math.abs(err), j = d <= WIN.perfect ? 'perfect' : d <= WIN.great ? 'great' : 'good';
    if (n.len) { n.state = 1; n.tick = now; T_.hold = n; this.w.fl[lane] = 1; } else { n.state = 2; n.hit = true; } this.w.hit(lane, false, j); this.award(j, err, n);
  }
  release(id) {
    const T_ = this.touch.get(id); if (!T_) return; this.touch.delete(id); const n = T_.hold; if (!n || n.state !== 1) return;
    if (this.t() < n.time + n.len - 140) { n.state = 2; n.broke = true; this.say('LET GO', 'bad'); this.counts.miss++; this.lose(); } else this.holdDone(n);
  }
  holdDone(n) { if (n.state !== 1) return; n.state = 2; n.hit = true; this.w.hit(n.lane, true); snd.play(snd.done, 0.3, (n.lane - 1) * 0.4); this.score += 200 * this.mult; for (const T_ of this.touch.values()) if (T_.hold === n) T_.hold = null; if (this.seen.hold < 9) this.seen.hold++; }
  // ---- score ----
  award(j, err) {
    this.counts[j]++; this.combo++; this.maxCombo = Math.max(this.maxCombo, this.combo); this.mult = Math.min(4, 1 + Math.floor(this.combo / 10)); this.score += PTS[j] * this.mult;
    this.say(j === 'perfect' ? 'PERFECT' : err < 0 ? 'EARLY' : 'LATE', j === 'perfect' ? 'top' : 'mid'); if (this.seen.tap < 12) this.seen.tap++;
  }
  lose() { this.combo = 0; this.mult = 1; }
  say(text, cls) { const e = $('call'); if (this.sayT !== text) { this.sayT = text; e.textContent = text; } this.sayN = !this.sayN; e.className = 'c-' + cls + (this.sayN ? ' again' : ''); }
  hint(t) { if (this.hintT === t) return; this.hintT = t; const e = $('hint'); e.textContent = t || ''; e.classList.toggle('on', !!t); }
  paintHud(all) {
    if (all || this.score !== this._s) { this._s = this.score; $('score').textContent = this.score.toLocaleString(); }
    if (all || this.combo !== this._c) { this._c = this.combo; $('combo').textContent = this.combo; $('multRing').style.strokeDashoffset = this.combo >= 30 ? 0 : 100 - this.combo % 10 * 10; }
    if (all || this.mult !== this._m) { this._m = this.mult; $('mult').textContent = '×' + this.mult; $('mult').parentNode.classList.toggle('full', this.mult > 3); }
  }
  // ---- clock ----
  async pause() { if (this.state !== 'play') return; this.state = 'paused'; for (const id of [...this.touch.keys()]) this.touch.delete(id); await this.clock.pause(); cancelAnimationFrame(this.raf); $('pauseMenu').classList.remove('hidden'); }
  // come back in two beats early, so there is time to get your thumbs down
  async resume() { $('pauseMenu').classList.add('hidden'); this.sm = null; const back = this.clock.now(); if (back > 1500) this.clock.seek(back - Math.min(1600, this.period * 3)); else await this.clock.resume(); for (const n of this.notes) if (n.state === 1) n.state = 0; this.state = 'play'; this.lastPerf = performance.now(); this.raf = requestAnimationFrame(this.frame); }
  destroy() { this.state = 'done'; cancelAnimationFrame(this.raf); if (this.clock) this.clock.stop(); $('loading').classList.add('hidden'); $('intro').classList.add('hidden'); }
  async finish() { if (this.state === 'done') return; const was = this.state; this.state = 'done'; cancelAnimationFrame(this.raf); if (this.clock && was !== 'loading') this.clock.stop(); $('intro').classList.add('hidden'); this.hint(''); store.set('seen31', this.seen); this.pct = this.duration ? Math.max(0, Math.min(1, this.t() / this.duration)) : 0; showResults(this); }

  // the computer plays perfectly (tests and pictures)
  play_(now) { for (let i = this.first; i < this.notes.length; i++) { const n = this.notes[i]; if (n.time > now) break; if (n.state === 0) this.tap(n.lane, 'a' + n.lane, n.time); } for (const [id, T_] of this.touch) if (!T_.hold) { T_.k = (T_.k || 0) + 1; if (T_.k > 5) this.touch.delete(id); } }
  rules(now) {
    if (this.auto) this.play_(now);
    while (this.first < this.notes.length && this.notes[this.first].state >= 2 && this.notes[this.first].time + this.notes[this.first].len < now - 700) this.first++;
    for (let i = this.first; i < this.notes.length; i++) {
      const n = this.notes[i]; if (n.time > now) break;
      if (n.state === 0 && now - n.time > WIN.good) { n.state = 2; n.missed = true; this.counts.miss++; this.say('MISS', 'bad'); this.lose(); }
      if (n.state === 1) { if (now >= n.time + n.len) this.holdDone(n); else if (now - n.tick > this.period / 4) { n.tick += this.period / 4; this.w.spark(n.lane); this.score += 10 * this.mult; } }
    }
    const last = this.notes[this.notes.length - 1]; if ((last && now > last.time + last.len + 2600) || now > this.duration - 250 || (this.clock && this.clock.ended)) this.finish();
  }
  frame = ts => {
    if (this.state === 'done' || this.state === 'paused') return; this.raf = requestAnimationFrame(this.frame);
    const pn = ts === undefined ? performance.now() : ts, dt = Math.min(0.05, Math.max(0.001, (pn - this.lastPerf) / 1000)); this.lastPerf = pn;
    const now = this.t(pn); if (this.state === 'play') this.rules(now); if (this.state === 'done') return;
    this.see(now, dt); this.w.draw(); this.paintHud();
    const pw = Math.round(Math.max(0, Math.min(200, 200 * now / (this.duration || 1)))); if (pw !== this._pw) { this._pw = pw; $('progress').firstChild.style.transform = `scaleX(${pw / 200})`; }
  };
  // fills the same few objects every frame, so there is no litter for the phone to clean up mid-song
  see(now, dt) {
    const w = this.w, A = 37 / this.v, list = this.list, tr = this.tr, S = this.S; let hint = '', k = 0;
    let last = this.first; while (last < this.notes.length && this.notes[last].time - now <= A) last++;
    for (let i = last - 1; i >= this.first && k < list.length; i--) {   // far ones first
      const n = this.notes[i], u = n.time - now, e = n.time + n.len - now; if (n.hit || e < -330) continue; const dead = !!(n.missed || n.broke), on = n.state === 1, o = list[k++];
      o.l = n.lane; o.u = on ? 0 : n.broke ? Math.min(u, -20) : u; o.u1 = n.len ? e : -9e9; o.on = on; o.dead = dead; o.pair = !!n.pair && !dead;
      if (!dead && u < 900 && u > -60) { if (n.len && this.seen.hold < 3) hint = 'Hold it until the end'; else if (this.seen.tap < 6) hint = 'Tap when a note fills its ring'; }
    }
    this.hint(this.auto ? '' : hint); const pr = tr.press; pr[0] = pr[1] = pr[2] = false; this.touch.forEach(T_ => { pr[T_.lane] = true; });
    let sg = this.segs[0]; for (const q of this.segs) if (q[0] + this.shift <= now + 1) sg = q; const ph = sg[0] + this.shift, bp = 60000 / sg[1] >= 152 ? sg[1] * 2 : sg[1], b = ((now - ph) / bp % 1 + 1) % 1, beat = Math.pow(1 - b, 2.4), e = this.energy ? this.energy[Math.max(0, Math.min(this.energy.length - 1, Math.round(now * 0.03)))] || 0 : 0.6, kb = Math.ceil((now - ph) / bp);
    w.fade = Math.min(Math.max(0, Math.min(1, (now + LEAD_IN) / 1100)), Math.max(0, Math.min(1, (this.duration - 200 - now) / 900))); w.sway = settings.shake ? 1 : 0;
    tr.n = k; tr.tb0 = ph + kb * bp - now; tr.tb1 = bp; tr.tb2 = ((kb % 4) + 4) % 4; tr.show = Math.max(0, Math.min(1, (now + LEAD_IN - 500) / 900)) * w.fade; S.s = this.pos(now); S.now = now; S.kb = kb; S.beat = beat * (0.35 + 0.65 * e); S.energy = e; w.ride(dt, S);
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
        const [blob, lvl] = await Promise.all([audioOf(this.track), beatsOf(this.track)]);
        if (!blob || !lvl) throw new Error('missing');
        an = lvl;
        const bytes = await blob.arrayBuffer();
        buffer = await new Promise((ok, no) => { const p = c.decodeAudioData(bytes, ok, no); if (p && p.then) p.then(ok, no); });
      }
    } catch (e) { $('loading').classList.add('hidden'); if (this.state === 'done') return; await dialog('Couldn\'t load this song', this.track.own ? 'It downloads the first time you play it, so you need to be online once.' : 'Try adding the file again.'); return quit(); }
    if (this.state === 'done') return;
    this.period = an.period; this.phase = an.phase; this.bpm = an.bpm; this.energy = an.energy || loudness(buffer);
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
  $('finishBtn').textContent = g.rec ? 'Finish and save my take' : g.take ? 'Stop' : 'End the song';
  await g.start();
}
const record = s => startGame(new Recorder(s));
let picking = false, sheetSong = null;

// input for the game
const gl = $('gl'), pt = e => [e.clientX - e.currentTarget.getBoundingClientRect().left];
for (const c of [gl, $('gl3')]) { c.addEventListener('pointerdown', e => { e.preventDefault(); if (game instanceof Ride) game.press(pt(e)[0], e.pointerId); });
for (const k of ['pointerup', 'pointercancel']) addEventListener(k, e => { if (game instanceof Ride) game.release(e.pointerId); });
  c.addEventListener('touchstart', e => e.preventDefault(), { passive: false }); c.addEventListener('contextmenu', e => e.preventDefault()); }
// input for the recording board: each touch picks the lane under it
const touchLane = new Map();
function laneAt(clientX) { const g = LLRender.geom(W, H, game.lanes), x = clientX - cv.getBoundingClientRect().left; return Math.max(0, Math.min(g.lanes - 1, Math.floor((x - g.left) / g.laneW))); }
cv.addEventListener('pointerdown', e => { e.preventDefault(); if (!game || game instanceof Ride) return; const l = laneAt(e.clientX); touchLane.set(e.pointerId, l); game.press(l, e.pointerId); });
const up = e => { if (!game || game instanceof Ride) return; const l = touchLane.get(e.pointerId); if (l == null) return; touchLane.delete(e.pointerId); game.release(e.pointerId, l); };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
// keyboard: F J K (or 1 2 3) tap left, middle, right
const KEYS = { f: 0, j: 1, k: 2, 1: 0, 2: 1, 3: 2 };
addEventListener('keydown', e => {
  if (!game || e.repeat) return; if (e.key === 'Escape') { game.state === 'paused' ? game.resume() : game.pause(); return; }
  const l = KEYS[e.key.toLowerCase()]; if (game instanceof Ride) { if (game.state !== 'play') return; if (l != null) game.tap(l, 'k' + l, game.t()); } else if (l != null) game.press(l, 'k' + e.key);
});
addEventListener('keyup', e => { if (!game) return; const l = KEYS[e.key.toLowerCase()]; if (l == null) return; game instanceof Ride ? game.release('k' + l) : game.release('k' + e.key, l); });
document.addEventListener('visibilitychange', () => { if (document.hidden && game && game.state === 'play') game.pause(); });
addEventListener('resize', () => { if (world) { world.resize(); if (!game) paint(); } if (looks && game instanceof Ride && game.w === looks) looks.resize(); if (game && !(game instanceof Ride)) resize(); });

const SCREENS = ['library', 'game', 'results', 'settings', 'take'];
function showScreen(id) { SCREENS.forEach(s => $(s).classList.toggle('hidden', s !== id)); $('back').classList.toggle('hidden', id === 'game'); $('back').classList.toggle('dark', id === 'settings'); if (id !== 'game') paint(); }
// the picture behind the menus: one still of the world, no work for the phone while you scroll
let still = null;
function paint() {
  if (!world || (game && game.state !== 'done')) return; const E = ['rainbow', 'candy', 'blossom', 'city', 'reef', 'club', 'desert', 'sky', 'stereo', 'fair', 'jungle', 'mall', 'noir', 'hell'], d = new Date().getDate(), q = still || [E[d % E.length], d];
  const c = $('gl'), host = $('back'); c.classList.remove('hidden'); host.appendChild(c); world.resize(); world.fade = 1; world.build(q[0], q[1]); world.setSections([{ s: -1e9, k: q[2] === undefined ? 3 : q[2], e: .8 }]);
  world.ride(0.016, { s: 5 + 12 * 7, beat: .5 }); world.draw();
}
const stageHome = () => { $('stage').appendChild($('gl')); };

let diff = store.get('diff', 'normal'); if (!DIFF[diff]) diff = 'normal';
let groupBy = store.get('groupBy2', 'recent');
let query = '', editing = false, lastPlayed = null; const marked = new Set(), shown = () => { const q = norm(query); return songs.filter(s => !q || norm(s.title + ' ' + s.artist + ' ' + s.album).includes(q)); };
const tempoOf = s => !s.bpm ? 'Getting ready' : s.bpm < 95 ? 'Chill, under 95 BPM' : s.bpm < 125 ? 'Groove, 95 to 125 BPM' : s.bpm < 150 ? 'Fast, 125 to 150 BPM' : 'Frantic, over 150 BPM';
const artistKey = s => { const a = (s.artist || '?').replace(/^\$/, 'S').trim(); const c = a[0].toUpperCase(); return /[A-Z]/.test(c) ? c : '#'; };
function renderSegs() {
  document.querySelectorAll('#groupSeg button').forEach(b => { b.classList.toggle('on', b.dataset.g === groupBy); b.setAttribute('aria-checked', b.dataset.g === groupBy); });
  $('editBtn').textContent = editing || picking ? 'Done' : 'Select'; $('library').classList.toggle('sel', editing); $('toast').classList.toggle('up', editing);
  $('allBtn').classList.toggle('hidden', !editing); $('pickBar').classList.toggle('hidden', !editing); if (!editing) marked.clear(); for (const id of marked) if (!songs.some(s => s.id === id)) marked.delete(id);
  const n = marked.size, all = shown(); $('delBtn').disabled = !n; $('delBtn').textContent = n ? `Delete ${n} song${n === 1 ? '' : 's'}` : 'Pick the songs to delete'; $('allBtn').textContent = n && all.every(s => marked.has(s.id)) ? 'Select none' : 'Select all'; if (editing) $('libStatus').textContent = n + ' selected';
}

// hear a song: tap its picture in the list or on its page
const preview = { audio: null, id: null, url: '' };
const QUIET = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
function showPreview() {
  const on = !!sheetSong && preview.id === sheetSong.id; $('shPrev').classList.toggle('on', on); $('shPrev').setAttribute('aria-label', on ? 'Stop' : 'Hear the song');
  for (const e of document.querySelectorAll('#tracks .art')) { const o = e.dataset.id === preview.id; e.classList.toggle('on', o); e.setAttribute('aria-pressed', o); if (!o) e.style.removeProperty('--p'); }
}
function stopPreview() {
  if (preview.audio) preview.audio.pause(); preview.id = null;
  if (preview.url) { URL.revokeObjectURL(preview.url); preview.url = ''; }
  showPreview();
}
async function togglePreview(s) {
  if (preview.id === s.id) { stopPreview(); return; } stopPreview(); preview.id = s.id; showPreview(); setAudioSession('playback');
  if (!preview.audio) {
    const a = preview.audio = new Audio(); a.addEventListener('ended', () => { if (preview.url) stopPreview(); });
    a.addEventListener('loadedmetadata', () => { if (preview.url && a.duration > 60) a.currentTime = a.duration * 0.3; });
    a.addEventListener('timeupdate', () => { if (preview.url && a.duration) for (const e of document.querySelectorAll('#tracks .art.on')) e.style.setProperty('--p', a.currentTime / a.duration); });
    a.src = QUIET; a.play().catch(() => {});      // started inside the tap, so the phone lets it play the song a moment later
  }
  const blob = await audioOf(s).catch(() => null); if (preview.id !== s.id) return; if (!blob) { stopPreview(); if (s.own) toast('You need to be online the first time'); return; }
  preview.url = URL.createObjectURL(blob); preview.audio.src = preview.url; const u = preview.url;
  preview.audio.play().catch(() => { if (preview.url === u) stopPreview(); });
}
const NOTE = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#ffffff66" stroke-width="1.4"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>');
// covers for the built-in songs: a few plain shapes each
const EMBLEM = { butter: '<rect x="22" y="26" width="56" height="56" rx="12"/><path d="M34 38h22l10 12-10 10H34z" fill="#111"/>', sheep: '<circle cx="50" cy="50" r="30"/><circle cx="64" cy="42" r="28" fill="#111"/><path d="M18 78h64" stroke="#fff" stroke-width="5"/>', radio: '<path d="M16 50h12l8-24 12 50 12-38 8 24 4-12h12" fill="none" stroke="#fff" stroke-width="6" stroke-linejoin="round"/>', ropes: '<path d="M14 34Q50 96 86 34M14 66Q50 4 86 66" fill="none" stroke="#fff" stroke-width="6"/>', pigeon: '<path d="M20 28h60v36H46L32 78V64H20z"/><path d="M34 46h32" stroke="#111" stroke-width="6" stroke-dasharray="6 7"/>', zoom: '<path d="M52 10 24 56h20l-6 34 38-50H54z"/>', catnip: '<path d="M50 88V46M50 60C24 60 20 36 24 24c18 2 26 14 26 30C50 38 58 26 76 24c4 14 0 36-26 36" fill="none" stroke="#fff" stroke-width="6" stroke-linejoin="round"/>' };
const emblem = s => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#111"/><g fill="#fff">${EMBLEM[s.id.slice(4)] || ''}</g></svg>`);
const cover = (img, s) => { img.src = NOTE; img.className = 'nocover'; if (s.own) { img.src = emblem(s); img.className = ''; } else if (s.cover) coverOf(s).then(u => { if (u) { img.src = u; img.className = ''; } }); };
// 34 only added notes where there were none, so earlier scores stay (they are simply easier to beat)
const okBest = (d, b) => !!b && b.v >= (d === 'expert' ? 33 : 32);
const bestOf = (best, s) => { let g = null; for (const d of ['easy', 'normal', 'hard', 'expert']) { const b = best[s.id + '|' + d]; if (okBest(d, b)) g = { d, ...b }; } return g; };
// how hard each level of a song is, 1 to 20, from its notes. Ready for Ryan's songs; worked out once for others
const LEVELS = ['easy', 'normal', 'hard', 'expert'], RV = 34, HARDNESS = [[4, 'Chill'], [8, 'Steady'], [12, 'Tough'], [16, 'Wild'], [20, 'Brutal']], bandOf = n => HARDNESS.find(b => n <= b[0]);
// five bars, filled as far as the song is hard
const meter = v => { const e = document.createElement('span'); e.className = 'meter'; for (let i = 0; i < 5; i++) { const b = document.createElement('i'), f = Math.max(0, Math.min(1, (v - i * 4) / 4)); b.style.setProperty('--f', f); e.append(b); } return e; };
const rated = new Map();
function ratesOf(s) {
  if (rated.has(s.id)) return rated.get(s.id); const c = !s.demo && chartFor(s); let r = null;
  if (c) r = LEVELS.map(d => TTGroove.rate(unpackChart(c.levels[d]))); else if (s.rate && s.rate[0] === RV) r = s.rate.slice(1);
  if (r) rated.set(s.id, r); return r;
}
let rating = false;
async function rateRest() {
  if (rating) return; rating = true; let n = 0;
  try { for (const s of [...songs]) { if (s.own || s.lv !== LV || ratesOf(s) || (game && game.state !== 'done')) continue; const an = await idb.get('l:' + s.id); if (!an) continue; await new Promise(ok => setTimeout(ok, 30)); const m = TTGroove.build(TTGroove.hear(an, LLAnalysis.gridT, LLAnalysis.beatAt)); s.rate = [RV, ...LEVELS.map(d => TTGroove.rate(m[d]))]; n++; } } catch (e) { console.warn(e); }
  rating = false; if (n) { saveSongs(); if (!$('library').classList.contains('hidden')) renderTracks(); if (sheetSong && !$('sheet').classList.contains('hidden')) openSheet(sheetSong); }
}
// keep a finger on a song to start selecting
function hold(b, f) { let t = 0, x = 0, y = 0; const no = () => clearTimeout(t); b.addEventListener('pointerdown', e => { x = e.clientX; y = e.clientY; no(); t = setTimeout(() => { b.onclick = null; f(); }, 520); }); b.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - x, e.clientY - y) > 9) no(); }); for (const k of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(k, no); b.addEventListener('contextmenu', e => e.preventDefault()); }
const PLAYSTOP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="p" d="M9 6.5v11l9-5.5z"/><path class="s" d="M7.5 7.5h9v9h-9z"/></svg>';
// one row anew, without touching the other two hundred
function redraw(s) { if ($('library').classList.contains('hidden')) return; const o = [...$('tracks').children].find(e => e.dataset.id === s.id); if (o && !o.classList.contains('drag') && !o.classList.contains('out')) o.replaceWith(trackRow(s, store.get('best', {}))); }
// slide a song to the left and it is gone (with an undo)
(() => {
  const ul = $('tracks'); let d = null, done = 0;
  const move = x => { d.x = Math.min(0, x); d.s.style.transform = `translateX(${d.x}px)`; d.li.classList.toggle('sure', -d.x > d.w * 0.4); };
  ul.addEventListener('pointerdown', e => { if (editing || picking || d || e.button) return; const li = e.target.closest('.item'), s = li && li.querySelector('.slide'); if (s && !li.classList.contains('out')) d = { li, s, id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, w: li.offsetWidth, on: false, at: [[e.timeStamp, e.clientX]] }; });
  ul.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return; const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    if (!d.on) { if (Math.abs(dy) > 9 && Math.abs(dy) > Math.abs(dx) || dx > 12) { d = null; return; } if (dx > -11 || -dx < 1.2 * Math.abs(dy)) return; d.on = true; d.li.classList.add('drag'); try { ul.setPointerCapture(d.id); } catch {} }
    d.at.push([e.timeStamp, e.clientX]); if (d.at.length > 5) d.at.shift(); move(dx + 11);
  });
  const end = e => {
    if (!d || e.pointerId !== d.id) return; const q = d; d = null; if (!q.on) return; done = performance.now(); const a = q.at[0], z = q.at[q.at.length - 1], v = (z[1] - a[1]) / Math.max(1, z[0] - a[0]);
    q.li.classList.remove('drag'); const go = e.type === 'pointerup' && (-q.x > q.w * 0.4 && v < 0.35 || q.x < -50 && v < -0.55);
    if (!go) { q.s.style.transform = ''; q.li.classList.remove('sure'); return; }
    q.li.classList.add('sure', 'out'); q.s.style.transform = 'translateX(-105%)'; q.li.style.height = q.li.offsetHeight + 'px'; void q.li.offsetWidth; q.li.style.height = '0px'; setTimeout(() => deleteSongs([q.li.dataset.id]), 260);
  };
  for (const k of ['pointerup', 'pointercancel']) addEventListener(k, end);
  ul.addEventListener('click', e => { if (performance.now() - done < 350) { e.stopPropagation(); e.preventDefault(); } }, true);
})();
function trackRow(s, best) {
  const li = document.createElement('li'), b = document.createElement('button'); li.className = 'item'; li.dataset.id = s.id; b.className = 'row'; const img = document.createElement('img'); img.alt = ''; img.loading = 'lazy'; cover(img, s);
  const t = document.createElement('span'); t.className = 't'; const n = document.createElement('b'); n.textContent = s.title; const a = document.createElement('i'); a.textContent = s.artist; t.append(n, a); if (editing) b.append(img, t); else b.append(t); const r = document.createElement('span'); r.className = 'r';
  if (editing) { const c = document.createElement('span'); c.className = 'tick2'; b.prepend(c); const on = marked.has(s.id); b.setAttribute('role', 'checkbox'); b.setAttribute('aria-checked', on); b.setAttribute('aria-label', s.title); r.textContent = s.dur ? fmtT(s.dur) : ''; b.onclick = () => { marked.has(s.id) ? marked.delete(s.id) : marked.add(s.id); b.setAttribute('aria-checked', marked.has(s.id)); renderSegs(); }; }
  else if (s.lv !== LV) { li.classList.add('locked'); r.textContent = s.err ? 'Can\'t read' : build.cur === s.id ? 'Listening' : build.next === s.id ? 'Next' : 'In line'; b.disabled = !!s.err || build.cur === s.id; b.onclick = () => { const was = byId(build.next); build.next = s.id; if (was) redraw(was); redraw(s); }; }
  else if (picking) { r.textContent = 'Record'; b.onclick = () => { picking = false; record(s); }; }
  else { const g = bestOf(best, s), q = ratesOf(s); if (g) { a.textContent = ''; const e = document.createElement('u'); e.textContent = g.grade + ' on ' + DIFF[g.d].label; a.append(e, s.artist); } if (q) { const v = q[LEVELS.indexOf(diff)], w = bandOf(v); const e = document.createElement('em'), m = document.createElement('small'); e.textContent = v; m.textContent = w[1]; r.append(e, m, meter(v)); } else r.textContent = s.bpm ? s.bpm + ' BPM' : ''; b.onclick = () => openSheet(s); b.setAttribute('aria-label', `${s.title}, ${s.artist}`); hold(b, () => { editing = true; marked.add(s.id); renderTracks(); }); }
  b.append(r); if (editing) { li.append(b); return li; }
  const sl = document.createElement('div'), p = document.createElement('button'); sl.className = 'slide'; p.className = 'art' + (preview.id === s.id ? ' on' : ''); p.dataset.id = s.id; p.setAttribute('aria-label', 'Hear ' + s.title); p.setAttribute('aria-pressed', preview.id === s.id);
  p.append(img); p.insertAdjacentHTML('beforeend', PLAYSTOP); p.onclick = () => togglePreview(s); sl.append(p, b); li.append(sl); return li;
}
const levelOf = s => { const q = ratesOf(s); return q ? q[LEVELS.indexOf(diff)] : 99; };
function renderTracks() {
  $('levelSeg').classList.toggle('hidden', !songs.length); document.querySelectorAll('#levelSeg button').forEach(b => { b.classList.toggle('on', b.dataset.d === diff); b.setAttribute('aria-checked', b.dataset.d === diff); });
  const ul = $('tracks'), best = store.get('best', {}), q = norm(query), list = shown(); ul.textContent = '';
  if (q && !list.length) { const li = document.createElement('li'); li.className = 'sec'; li.textContent = 'No songs match'; ul.append(li); }
  const sorted = groupBy === 'artist' ? [...list].sort((x, y) => x.artist.localeCompare(y.artist) || x.title.localeCompare(y.title)) : groupBy === 'tempo' ? [...list].sort((x, y) => (x.bpm || 999) - (y.bpm || 999)) : groupBy === 'hard' ? [...list].sort((x, y) => levelOf(x) - levelOf(y)) : list;
  const groupFn = groupBy === 'artist' ? artistKey : groupBy === 'tempo' ? tempoOf : groupBy === 'hard' ? (s => { const v = levelOf(s); return v > 20 ? 'Not rated yet' : bandOf(v)[1]; }) : null; let last = null;
  for (const s of sorted) { if (groupFn) { const k = groupFn(s); if (k !== last) { last = k; const h = document.createElement('li'); h.className = 'sec'; h.textContent = k; ul.append(h); } } ul.append(trackRow(s, best)); }
  renderStatus(); renderSegs();
}

function openSheet(s) {
  sheetSong = s; cover($('shCover'), s); showPreview(); $('shT').textContent = s.title; $('shA').textContent = s.artist + (s.dur ? ' · ' + fmtT(s.dur) : ''); $('shPrev').disabled = !!s.demo; $('shDel').classList.toggle('hidden', !!s.demo);
  const best = store.get('best', {}), box = $('shD'), rt = ratesOf(s); box.textContent = '';
  for (const d of ['easy', 'normal', 'hard', 'expert']) { const b = document.createElement('button'), r = best[s.id + '|' + d], ok = okBest(d, r); b.className = 'dif' + (d === diff ? ' on' : ''); const n = document.createElement('b'), i = document.createElement('i'); n.textContent = DIFF[d].label; i.textContent = ok ? 'Best ' + r.grade + ', ' + r.score.toLocaleString() : DIFF[d].sub; b.append(n, i); if (rt) { const v = rt[LEVELS.indexOf(d)], w = bandOf(v), m = document.createElement('span'), e = document.createElement('em'), q = document.createElement('small'); m.className = 'hard'; e.textContent = v; q.textContent = w[1]; m.append(e, q, meter(v)); b.append(m); b.setAttribute('aria-label', `${DIFF[d].label}, difficulty ${v} of 20, ${w[1]}`); } b.onclick = () => play(s, d); box.append(b); }
  $('sheet').classList.remove('hidden');
}
const closeSheet = () => { stopPreview(); sheetSong = null; $('sheet').classList.add('hidden'); };

async function play(track, d, pick) {
  closeSheet(); if (d) { diff = d; store.set('diff', d); }
  audioCtx(); setAudioSession('playback');       // unlock audio inside the tap
  stageHome(); await startGame(new Ride(track, diff, false, pick));
}
function quit() {
  if (game && game.rec) game.keep(false);
  if (game) game.destroy(); game = null; ['pauseMenu', 'loading'].forEach(id => $(id).classList.add('hidden')); showScreen('library'); renderTracks();
}
function showResults(gm) {
  const c = gm.counts, judged = c.perfect + c.great + c.good + c.miss || 1, acc = (c.perfect + c.great * 0.75 + c.good * 0.4) / judged;
  const grade = c.miss === 0 && acc > 0.985 && judged > 8 ? 'S+' : acc >= 0.93 ? 'S' : acc >= 0.84 ? 'A' : acc >= 0.72 ? 'B' : acc >= 0.58 ? 'C' : 'D';
  $('grade').textContent = grade; const cut = gm.pct < 0.9; $('resHead').textContent = cut ? DIFF[gm.diff].label + ', ended early' : DIFF[gm.diff].label; $('resTitle').textContent = gm.track.title; $('resArtist').textContent = gm.track.artist;
  const st = [['Score', gm.score.toLocaleString()], ['Perfect', Math.round(100 * c.perfect / judged) + '%'], ['Best streak', gm.maxCombo], ['Missed', c.miss]], box = $('resStats'); box.textContent = '';
  for (const [k, v] of st) { const d = document.createElement('div'), b = document.createElement('b'), s = document.createElement('span'); b.textContent = v; s.textContent = k; d.append(b, s); box.append(d); }
  const best = store.get('best', {}), key = gm.track.id + '|' + gm.diff, prev = okBest(gm.diff, best[key]) ? best[key] : null; let line = '';
  if (cut) line = 'Play to the end to save a score.'; else if (!gm.score) line = 'No notes hit.'; else if (!prev || gm.score > prev.score) { best[key] = { score: gm.score, grade, v: 35 }; store.set('best', best); line = prev ? 'New best. It was ' + prev.score.toLocaleString() + '.' : 'First score on this level.'; } else line = 'Best: ' + prev.score.toLocaleString() + ' (' + prev.grade + ')';
  $('resBest').textContent = line; const sec = world && world.cur; if (sec) still = [world.env, world.seed, sec.k | 0]; game = null; showScreen('results');
}

// wiring
const closeAdd = () => $('addSheet').classList.add('hidden');
$('addBtn').onclick = $('addBtn2').onclick = () => { stopPreview(); $('addSheet').classList.remove('hidden'); };
$('addSheet').onclick = e => { if (e.target === $('addSheet')) closeAdd(); }; $('addX').onclick = closeAdd;
$('pickBtn').onclick = () => { closeAdd(); $('fileIn').click(); }; $('folderBtn').onclick = () => { closeAdd(); $('folderIn').click(); };
for (const id of ['fileIn', 'folderIn']) $(id).onchange = e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) addFiles(fs); };
addEventListener('dragover', e => { if ($('library').classList.contains('hidden')) return; e.preventDefault(); document.body.classList.add('dropping'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
addEventListener('drop', async e => {
  if ($('library').classList.contains('hidden')) return; e.preventDefault(); document.body.classList.remove('dropping');
  const out = [], walk = async en => { if (!en) return; if (en.isFile) out.push(await new Promise(ok => en.file(ok, () => ok(null)))); else if (en.isDirectory) { const r = en.createReader(); let batch; do { batch = await new Promise(ok => r.readEntries(ok, () => ok([]))); for (const c of batch) await walk(c); } while (batch.length); } };
  const items = [...(e.dataTransfer.items || [])]; if (items.length && items[0].webkitGetAsEntry) for (const it of items) await walk(it.webkitGetAsEntry()); else out.push(...e.dataTransfer.files); addFiles(out.filter(Boolean));
});
$('demoBtn').onclick = $('demoBtn2').onclick = () => openSheet(DEMO);
$('levelSeg').onclick = e => { const d = e.target.dataset && e.target.dataset.d; if (!d) return; diff = d; store.set('diff', d); renderTracks(); };
$('groupSeg').onclick = e => { const g = e.target.dataset && e.target.dataset.g; if (!g) return; groupBy = g; store.set('groupBy2', g); renderTracks(); };
$('editBtn').onclick = () => { if (picking) picking = false; else editing = !editing; renderTracks(); };
$('search').addEventListener('input', e => { query = e.target.value; renderTracks(); });
$('search').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
$('allBtn').onclick = () => { const all = shown(), on = all.every(s => marked.has(s.id)); for (const s of all) on ? marked.delete(s.id) : marked.add(s.id); renderTracks(); };
$('delBtn').onclick = async () => { const ids = [...marked], n = ids.length; if (n > 9 && !await dialog(`Delete ${n} songs?`, 'They leave the game, with their scores. The music files you added them from stay where they are.', 'Delete')) return; editing = false; deleteSongs(ids); };
$('shDel').onclick = () => { const s = sheetSong; closeSheet(); if (s) deleteSongs([s.id]); };
$('sheet').onclick = e => { if (e.target === $('sheet')) closeSheet(); }; $('shX').onclick = closeSheet; $('shPrev').onclick = () => sheetSong && togglePreview(sheetSong);
$('pauseBtn').onclick = () => game && game.pause(); $('resumeBtn').onclick = () => game && game.resume();
$('restartBtn').onclick = () => { $('pauseMenu').classList.add('hidden'); if (game && game.rec) { const g = game; g.keep(false).then(() => record(g.track)); audioCtx(); return; } if (game && game.take) { startGame(new Game(game.track, 'normal', game.take, game.auto)); return; } if (lastPlayed) play(lastPlayed, diff, game && game.skin); };   // starting over keeps the look; going again brings a new one
$('back10Btn').onclick = () => game && game.rec && game.back10();
$('takeCopy').onclick = copyTake; $('takeWatch').onclick = () => startGame(new Game(takeSong, 'normal', takeCur, true)); $('takePlay').onclick = () => startGame(new Game(takeSong, 'normal', takeCur)); $('takeAgain').onclick = () => record(takeSong); $('takeDone').onclick = quit;
$('quitBtn').onclick = quit; $('finishBtn').onclick = () => { $('pauseMenu').classList.add('hidden'); game && game.finish(); };
$('againBtn').onclick = () => lastPlayed && play(lastPlayed, diff); $('backBtn').onclick = quit;
$('recBtn').onclick = () => { picking = true; editing = false; showScreen('library'); renderTracks(); };

const showOffset = () => { $('offset').value = settings.offset; $('offsetVal').textContent = (settings.offset > 0 ? '+' : '') + settings.offset + ' ms'; };
$('offset').oninput = e => { settings.offset = +e.target.value; store.set('offset', settings.offset); showOffset(); };
for (const [k, key] of [['taps', 'hitSounds'], ['shake', 'shake']]) { $(k).checked = settings[k]; $(k).onchange = e => { settings[k] = e.target.checked; store.set(key, settings[k]); }; }
let settingsBack = 'library';
function renderStorage() { const mb = songs.reduce((a, s) => a + (s.size || 0), 0) / 1048576; $('storeNote').textContent = `${songs.length} song${songs.length === 1 ? '' : 's'}, ${mb.toFixed(0)} MB on this device. Your music never leaves it.`; }
$('gearBtn').onclick = () => { stopPreview(); settingsBack = 'library'; renderStorage(); showScreen('settings'); };
$('settingsDone').onclick = () => { showScreen(settingsBack); renderTracks(); };
$('rebuildBtn').onclick = () => { songs.forEach(s => { if (!s.own) s.lv = 0; s.err = false; }); saveSongs(); showScreen('library'); renderTracks(); queueBuild(); };
$('ownBtn').onclick = async () => { await chartsReady; if (!addOwn(true)) { dialog('They are all here', 'The built-in songs are at the end of your list.'); return; } showScreen('library'); renderTracks(); renderStatus(); };
$('clearBtn').onclick = async () => { if (!songs.length || !await dialog('Delete all songs?', 'They leave the game, with their scores. The music files you added them from stay where they are.', 'Delete')) return; deleteSongs(songs.map(s => s.id)); renderStorage(); };
showOffset();

// Pick up new versions by itself: Safari and home-screen apps can hold on to
// an old page, so compare with version.json and reload onto a fresh URL.
const VERSION = 39;
async function checkVersion() {
  // also inside Slop Arcade, where the phone often resumes the old page instead of loading it again
  if ((EMBED && window.top !== window) || build.busy || adding.busy || bin.list || (game && game.state !== 'done')) return;
  try { const j = await (await fetch('version.json?t=' + Date.now(), { cache: 'no-store' })).json(); if (j.v > VERSION) location.replace(location.pathname + '?v=' + j.v); } catch {}
}
checkVersion();
document.addEventListener('visibilitychange', () => { if (document.hidden) stopPreview(); else checkVersion(); });

// iPhones can hand over a whole folder since iOS 18.4
{ const m = /(?:iPhone|iPad|iPod).*? OS (\d+)_(\d+)/.exec(navigator.userAgent); $('folderBtn').classList.toggle('hidden', !('webkitdirectory' in document.createElement('input')) || !!m && +m[1] + m[2] / 100 < 18.04); }
for (const e of document.querySelectorAll('.isPhone')) e.classList.toggle('hidden', !/iPhone|iPad|iPod|Android/.test(navigator.userAgent));
for (const e of document.querySelectorAll('.isComputer')) e.classList.toggle('hidden', /iPhone|iPad|iPod|Android/.test(navigator.userAgent));
emptyBin(); showScreen('library'); renderTracks(); queueBuild(); setTimeout(getWorld, 60); chartsReady.then(() => { rated.clear(); if (addOwn()) renderStatus(); if (!$('library').classList.contains('hidden')) renderTracks(); setTimeout(rateRest, 400); });

// a small hook for automated tests
window.__ll = { plan, unpackChart, get charts() { return charts; }, LV, VERSION, idb, store, packLevel, readID3, fromName, addFiles, get songs() { return songs; }, get game() { return game; }, get world() { return world; }, get looks() { return looks; }, getLooks, nextLook, usedLook, LOOKS, placeOf, play, chartFor, chartShift, record, takeCode, openTake, openSheet, showResults, paint, quit, DEMO, Ride, startGame, stageHome, ratesOf, rateRest, deleteSongs, emptyBin, openZip, adding, nameOf, whoOf, twinOf, curveOf, sameCurve, build, preview, set still(v) { still = v; } };
})();
