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
