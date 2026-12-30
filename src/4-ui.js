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
const gl = $('gl'), pt = e => [e.clientX - gl.getBoundingClientRect().left];
gl.addEventListener('pointerdown', e => { e.preventDefault(); if (game instanceof Ride) game.press(pt(e)[0], e.pointerId); });
for (const k of ['pointerup', 'pointercancel']) addEventListener(k, e => { if (game instanceof Ride) game.release(e.pointerId); });
gl.addEventListener('touchstart', e => e.preventDefault(), { passive: false }); gl.addEventListener('contextmenu', e => e.preventDefault());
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
addEventListener('resize', () => { if (world) { world.resize(); if (!game) paint(); } if (game && !(game instanceof Ride)) resize(); });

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
  $('editBtn').textContent = editing || picking ? 'Done' : 'Select'; $('library').classList.toggle('sel', editing);
  $('allBtn').classList.toggle('hidden', !editing); $('pickBar').classList.toggle('hidden', !editing); if (!editing) marked.clear(); for (const id of marked) if (!songs.some(s => s.id === id)) marked.delete(id);
  const n = marked.size, all = shown(); $('delBtn').disabled = !n; $('delBtn').textContent = n ? `Delete ${n} song${n === 1 ? '' : 's'}` : 'Pick the songs to delete'; $('allBtn').textContent = n && all.every(s => marked.has(s.id)) ? 'Select none' : 'Select all'; if (editing) $('libStatus').textContent = n + ' selected';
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
  const blob = await audioOf(s).catch(() => null); if (preview.id !== s.id || !blob) { if (!blob) stopPreview(); return; }
  if (!preview.audio) { preview.audio = new Audio(); preview.audio.addEventListener('ended', stopPreview); }
  preview.url = URL.createObjectURL(blob); preview.audio.src = preview.url;
  preview.audio.addEventListener('loadedmetadata', () => { if (preview.audio.duration > 60) preview.audio.currentTime = preview.audio.duration * 0.3; }, { once: true });
  preview.audio.play().catch(stopPreview);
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
function trackRow(s, best) {
  const li = document.createElement('li'), b = document.createElement('button'); b.className = 'row'; const img = document.createElement('img'); img.alt = ''; img.loading = 'lazy'; cover(img, s);
  const t = document.createElement('span'); t.className = 't'; const n = document.createElement('b'); n.textContent = s.title; const a = document.createElement('i'); a.textContent = s.artist; t.append(n, a); b.append(img, t); const r = document.createElement('span'); r.className = 'r';
  if (editing) { const c = document.createElement('span'); c.className = 'tick2'; b.prepend(c); const on = marked.has(s.id); b.setAttribute('role', 'checkbox'); b.setAttribute('aria-checked', on); b.setAttribute('aria-label', s.title); r.textContent = s.dur ? fmtT(s.dur) : ''; b.onclick = () => { marked.has(s.id) ? marked.delete(s.id) : marked.add(s.id); b.setAttribute('aria-checked', marked.has(s.id)); renderSegs(); }; }
  else if (s.lv !== LV) { li.className = 'locked'; r.textContent = s.err ? 'Can\'t read' : build.cur === s.id ? 'Listening' : 'In line'; b.disabled = true; }
  else if (picking) { r.textContent = 'Record'; b.onclick = () => { picking = false; record(s); }; }
  else { const g = bestOf(best, s), q = ratesOf(s); if (g) { a.textContent = ''; const e = document.createElement('u'); e.textContent = g.grade + ' on ' + DIFF[g.d].label; a.append(e, s.artist); } if (q) { const v = q[LEVELS.indexOf(diff)], w = bandOf(v); const e = document.createElement('em'), m = document.createElement('small'); e.textContent = v; m.textContent = w[1]; r.append(e, m, meter(v)); } else r.textContent = s.bpm ? s.bpm + ' BPM' : ''; b.onclick = () => openSheet(s); b.setAttribute('aria-label', `${s.title}, ${s.artist}`); hold(b, () => { editing = true; marked.add(s.id); renderTracks(); }); }
  b.append(r); li.append(b); return li;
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
  sheetSong = s; cover($('shCover'), s); $('shT').textContent = s.title; $('shA').textContent = s.artist + (s.dur ? ' · ' + fmtT(s.dur) : ''); $('shPrev').disabled = !!s.demo; $('shDel').classList.toggle('hidden', !!s.demo);
  const best = store.get('best', {}), box = $('shD'), rt = ratesOf(s); box.textContent = '';
  for (const d of ['easy', 'normal', 'hard', 'expert']) { const b = document.createElement('button'), r = best[s.id + '|' + d], ok = okBest(d, r); b.className = 'dif' + (d === diff ? ' on' : ''); const n = document.createElement('b'), i = document.createElement('i'); n.textContent = DIFF[d].label; i.textContent = ok ? 'Best ' + r.grade + ', ' + r.score.toLocaleString() : DIFF[d].sub; b.append(n, i); if (rt) { const v = rt[LEVELS.indexOf(d)], w = bandOf(v), m = document.createElement('span'), e = document.createElement('em'), q = document.createElement('small'); m.className = 'hard'; e.textContent = v; q.textContent = w[1]; m.append(e, q, meter(v)); b.append(m); b.setAttribute('aria-label', `${DIFF[d].label}, difficulty ${v} of 20, ${w[1]}`); } b.onclick = () => play(s, d); box.append(b); }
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
  const grade = c.miss === 0 && acc > 0.985 && judged > 8 ? 'S+' : acc >= 0.93 ? 'S' : acc >= 0.84 ? 'A' : acc >= 0.72 ? 'B' : acc >= 0.58 ? 'C' : 'D';
  $('grade').textContent = grade; const cut = gm.pct < 0.9; $('resHead').textContent = cut ? DIFF[gm.diff].label + ', ended early' : DIFF[gm.diff].label; $('resTitle').textContent = gm.track.title; $('resArtist').textContent = gm.track.artist;
  const st = [['Score', gm.score.toLocaleString()], ['Perfect', Math.round(100 * c.perfect / judged) + '%'], ['Best streak', gm.maxCombo], ['Missed', c.miss]], box = $('resStats'); box.textContent = '';
  for (const [k, v] of st) { const d = document.createElement('div'), b = document.createElement('b'), s = document.createElement('span'); b.textContent = v; s.textContent = k; d.append(b, s); box.append(d); }
  const best = store.get('best', {}), key = gm.track.id + '|' + gm.diff, prev = okBest(gm.diff, best[key]) ? best[key] : null; let line = '';
  if (cut) line = 'Play to the end to save a score.'; else if (!gm.score) line = 'No notes hit.'; else if (!prev || gm.score > prev.score) { best[key] = { score: gm.score, grade, v: 35 }; store.set('best', best); line = prev ? 'New best. It was ' + prev.score.toLocaleString() + '.' : 'First score on this level.'; } else line = 'Best: ' + prev.score.toLocaleString() + ' (' + prev.grade + ')';
  $('resBest').textContent = line; const sec = world && world.cur; if (sec) still = [world.env, world.seed, sec.k | 0]; game = null; showScreen('results');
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
$('restartBtn').onclick = () => { $('pauseMenu').classList.add('hidden'); if (game && game.rec) { const g = game; g.keep(false).then(() => record(g.track)); audioCtx(); return; } if (game && game.take) { startGame(new Game(game.track, 'normal', game.take, game.auto)); return; } if (lastPlayed) play(lastPlayed, diff); };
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
$('gearBtn').onclick = () => { settingsBack = 'library'; renderStorage(); showScreen('settings'); };
$('settingsDone').onclick = () => { showScreen(settingsBack); renderTracks(); };
$('rebuildBtn').onclick = () => { songs.forEach(s => { if (!s.own) s.lv = 0; s.err = false; }); saveSongs(); showScreen('library'); renderTracks(); queueBuild(); };
$('ownBtn').onclick = async () => { await chartsReady; if (!addOwn(true)) { dialog('They are all here', 'The built-in songs are at the end of your list.'); return; } showScreen('library'); renderTracks(); renderStatus(); };
$('clearBtn').onclick = async () => { if (!songs.length || !await dialog('Delete all songs?', 'They leave the game, with their scores. The music files you added them from stay where they are.', 'Delete')) return; deleteSongs(songs.map(s => s.id)); renderStorage(); };
showOffset();

// Pick up new versions by itself: Safari and home-screen apps can hold on to
// an old page, so compare with version.json and reload onto a fresh URL.
const VERSION = 35;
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
emptyBin(); showScreen('library'); renderTracks(); queueBuild(); setTimeout(getWorld, 60); chartsReady.then(() => { rated.clear(); if (addOwn()) renderStatus(); if (!$('library').classList.contains('hidden')) renderTracks(); setTimeout(rateRest, 400); });

// a small hook for automated tests
window.__ll = { plan, unpackChart, get charts() { return charts; }, LV, VERSION, idb, store, packLevel, readID3, fromName, addFiles, get songs() { return songs; }, get game() { return game; }, get world() { return world; }, play, chartFor, chartShift, record, takeCode, openTake, openSheet, showResults, paint, quit, DEMO, Ride, startGame, stageHome, ratesOf, rateRest, deleteSongs, emptyBin, set still(v) { still = v; } };
})();
