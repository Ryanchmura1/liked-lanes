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
