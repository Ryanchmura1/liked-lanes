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
