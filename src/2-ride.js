/* ---------- 4. playing ----------
   Notes come down three lanes; tap a lane when the note sits in its ring, keep
   the finger down on a long one. The place you glide through is only a view:
   it moves twelve metres a bar and changes with the parts of the song. */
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
    this.notes = []; this.first = 0; this.score = 0; this.combo = 0; this.maxCombo = 0; this.mult = 1; this.lanes = 3;
    this.counts = { perfect: 0, great: 0, good: 0, miss: 0 }; this.touch = new Map(); this.dt = []; this.seen = store.get('seen31', { tap: 0, hold: 0 });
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
    if (!w) { $('loading').classList.add('hidden'); await dialog('3D is not available here', 'This phone or browser can\'t draw the game (it needs WebGL 2). Try updating iOS or Chrome.'); return quit(); }
    this.w = w; w.resize(); await chartsReady; if (this.state === 'done') return;
    const mc = chartFor(this.track); let lv, parts, per, ph;
    if (mc) { this.shift = chartShift(buffer, mc.ref); lv = unpackChart(mc.levels[this.diff]); parts = mc.parts; per = mc.period; ph = mc.phase; }
    else { const m = this.track.demo ? (DEMO.map || (DEMO.map = TTGroove.build(TTGroove.hear(an, LLAnalysis.gridT, LLAnalysis.beatAt)))) : TTGroove.build(TTGroove.hear(an, LLAnalysis.gridT, LLAnalysis.beatAt)); lv = m[this.diff]; parts = m.parts; per = an.period; ph = an.phase; }
    this.duration = buffer.duration * 1000; this.energy = an.energy || null; this.period = 60000 / per >= 152 ? per * 2 : per; this.phase = ph + this.shift;
    // twelve metres go by every bar, so arches and lamps pass in time
    const p0 = parts.length > 1 ? parts[1][0] : ph; this.v = TTWorld.L / (4 * this.period); this.t0 = p0 + this.shift; this.pos = t => (t - this.t0) * this.v;
    w.setSections(plan(parts, await songPalette(this.track), hashStr(this.track.id || 'demo'), t => this.pos(t + this.shift)));
    this.notes = lv.filter(n => !n[3]).map(([time, lane, len]) => ({ time: time + this.shift, lane, len: len || 0, state: 0 }));
    this.notes.forEach((n, i) => { const m = this.notes[i + 1]; if (m && m.time === n.time && m.lane !== n.lane) n.pair = true; });
    this.total = this.notes.length; w.fade = 0; w.hurt = 0; w.fx.length = 0; w.press = [0, 0, 0]; w.fl = [0, 0, 0]; this.lastPerf = performance.now();
    this.clock = new ClipClock(buffer); await this.clock.start(); this.state = 'play'; $('loading').classList.add('hidden'); $('hudR').classList.remove('off');
    const it = $('intro'); it.classList.remove('hidden', 'play'); void it.offsetWidth; it.classList.add('play'); this.raf = requestAnimationFrame(this.frame);
  }
  t() { return this.clock ? this.clock.now() - settings.offset : -LEAD_IN; }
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
  say(text, cls) { const e = $('call'); if (this.sayT !== text) { this.sayT = text; e.textContent = text; } e.className = 'c-' + cls; e.style.animation = 'none'; void e.offsetWidth; e.style.animation = ''; }
  hint(t) { if (this.hintT === t) return; this.hintT = t; const e = $('hint'); e.textContent = t || ''; e.classList.toggle('on', !!t); }
  paintHud(all) {
    if (all || this.score !== this._s) { this._s = this.score; $('score').textContent = this.score.toLocaleString(); }
    if (all || this.combo !== this._c) { this._c = this.combo; $('combo').textContent = this.combo > 1 ? this.combo : ''; }
    if (all || this.mult !== this._m) { this._m = this.mult; $('mult').textContent = '×' + this.mult; $('mult').classList.toggle('hot', this.mult > 1); }
  }
  // ---- clock ----
  async pause() { if (this.state !== 'play') return; this.state = 'paused'; for (const id of [...this.touch.keys()]) this.touch.delete(id); await this.clock.pause(); cancelAnimationFrame(this.raf); $('pauseMenu').classList.remove('hidden'); }
  // come back in two beats early, so there is time to get your thumbs down
  async resume() { $('pauseMenu').classList.add('hidden'); const back = this.clock.now(); if (back > 1500) this.clock.seek(back - Math.min(1600, this.period * 3)); else await this.clock.resume(); for (const n of this.notes) if (n.state === 1) n.state = 0; this.state = 'play'; this.lastPerf = performance.now(); this.raf = requestAnimationFrame(this.frame); }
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
  frame = () => {
    if (this.state === 'done' || this.state === 'paused') return; this.raf = requestAnimationFrame(this.frame);
    const pn = performance.now(), dt = Math.min(0.05, Math.max(0.001, (pn - this.lastPerf) / 1000)); this.govern(pn - this.lastPerf); this.lastPerf = pn;
    const now = this.t(); if (this.state === 'play') this.rules(now); if (this.state === 'done') return;
    this.see(now, dt); this.w.draw(); this.paintHud();
    const pw = Math.round(Math.max(0, Math.min(1000, 1000 * now / (this.duration || 1)))); if (pw !== this._pw) { this._pw = pw; $('progress').firstChild.style.transform = `scaleX(${pw / 1000})`; }
  };
  see(now, dt) {
    const w = this.w, A = this.cfg.approach, list = []; let hint = '';
    for (let i = this.first; i < this.notes.length; i++) {
      const n = this.notes[i], u = (n.time - now) / A; if (u > 1.03) break; if (n.hit) continue; const e = (n.time + n.len - now) / A; if (e < -0.3) continue; const dead = !!(n.missed || n.broke), on = n.state === 1;
      list.push({ l: n.lane, u: on ? 0 : n.broke ? Math.min(u, -0.02) : u, u1: n.len ? e : undefined, on, dead, pair: n.pair && !dead });
      if (!hint && !dead && u < 0.75 && u > -0.05) { if (n.len && this.seen.hold < 3) hint = 'Hold it until the end'; else if (this.seen.tap < 6) hint = 'Tap when a note fills its ring'; }
    }
    list.reverse(); this.hint(this.auto ? '' : hint); const press = [false, false, false]; for (const T_ of this.touch.values()) press[T_.lane] = true;
    const b = ((now - this.phase) / this.period % 1 + 1) % 1, beat = Math.pow(1 - b, 2.4), e = this.energy ? this.energy[Math.max(0, Math.min(this.energy.length - 1, Math.round(now * 0.03)))] || 0 : 0.6, kb = Math.ceil((now - this.phase) / this.period);
    const inn = Math.max(0, Math.min(1, (now + LEAD_IN) / 1100)), end = Math.max(0, Math.min(1, (this.duration - 200 - now) / 900)); w.fade = Math.min(inn, end); w.blur = settings.shake ? 0.8 : 0;
    w.ride(dt, { s: this.pos(now), beat: beat * (0.35 + 0.65 * e), energy: e, track: { notes: list, tb: [(this.phase + kb * this.period - now) / A, this.period / A, ((kb % 4) + 4) % 4], roll: (now / A * 2.4) % 1000, press, show: Math.max(0, Math.min(1, (now + LEAD_IN - 500) / 900)), hot: (this.mult - 1) / 3 } });
  }
  // keep it smooth: lower the picture size when frames run late, raise it again slowly when there is room
  govern(ms) {
    if (ms > 120 || this.noGov) return; this.dt.push(ms); if (this.dt.length < 50) return; const a = [...this.dt].sort((x, y) => x - y), med = a[25], p80 = a[40]; this.dt.length = 0; const w = this.w, G = this.gov = this.gov || { bad: 0, good: 0, tries: 0, ref: 0 };
    if (med > 20.5 || p80 > 24) { G.good = 0; if (++G.bad < 2) return; G.bad = 0; if (G.tries >= 2 && med > 31 && med > G.ref * 0.9) { w.setScale(Math.min(1, G.s0)); w.noRefl = false; store.set('gov30', { s: w.scale, nr: false }); this.noGov = true; return; }   // capped at 30 by Low Power Mode: a smaller picture won't help
      if (!G.tries) { G.s0 = w.scale; G.ref = med; } G.tries++; if (w.scale > 0.62) w.setScale(w.scale * 0.87); else if (!w.noRefl) w.noRefl = true; else if (w.scale > 0.46) w.setScale(w.scale * 0.88); store.set('gov30', { s: w.scale, nr: !!w.noRefl }); }
    else { G.bad = 0; if (med < 17.4 && w.scale < 1 && ++G.good > 14 && G.tries < 2) { G.good = 0; w.setScale(Math.min(1, w.scale * 1.07)); store.set('gov30', { s: w.scale, nr: !!w.noRefl }); } }
  }
}
