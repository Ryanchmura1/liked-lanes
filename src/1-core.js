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


