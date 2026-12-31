// The looks as the game sees them: the same calls as the old worlds (build, ride, draw, hit ...), drawn by three.js.
import * as E from './engine.js'; import { moments, at } from './kit.js';
import * as hell from './hell.js'; import * as chip from './chip.js'; import * as slip from './slip.js'; import * as tour from './tour.js'; import * as hole from './hole.js'; import * as keys from './keys.js';
const LOOKS = { hell, chip, slip, tour, hole, keys }, NAMES = Object.keys(LOOKS), SCALE = 4.6, TIERS = [[1, 2], [.8, 2], [.75, 1], [.6, 1], [.5, 0]], KEY = 'll_tier39', { clamp, ss } = E;
class Looks {
  constructor(canvas, base) { this.cv = canvas; this.looks = true; E.setBase(base || 'looks/'); E.start(canvas); this.live = {}; this.fl = [0, 0, 0]; this.press = [0, 0, 0]; this.fade = 1; this.sway = 1; this.hurt = 0; this.time = 0; this.slow = 0; this.tier = 0; try { this.tier = clamp(+localStorage.getItem(KEY) || 0, 0, TIERS.length - 1); } catch {}
    this.S = { t: 0, s0: 0, v: .03, bl: 17, bp0: 0, kb: 0, bpm: 500, beat: 0, b: 0, pulse: 0, energy: .6, loud: .6, drop: 0, dt: .016, sway: 1, prog: 0, show: 1, nn: 0, notes: [], lanes: [0, 1, 2].map(() => ({ since: 9e9, held: false, down: 0, t: -9e9 })), hits: Array.from({ length: 8 }, () => ({ l: -1, t: -9e9, k: 1 })), beatAt: j => this.S.s0 + this.S.bp0 + (j - this.S.kb) * this.S.bl }; this.hi = 0;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; }); canvas.addEventListener('webglcontextrestored', async () => { const n = this.name, g = this.g; for (const k in this.live) delete this.live[k]; E.targets(2, 2, 0); if (n) { await this.prepare(n); this.plan(g); } this.lost = false; this.resize(); }); }
  // load what a look needs, and let go of what it doesn't
  async prepare(name) {
    const want = name === 'mix' ? NAMES : [name]; for (const k in this.live) if (!want.includes(k)) { E.drop(this.live[k].scene); delete this.live[k]; }
    this.name = name; for (const k of want) { if (this.live[k]) continue; const s = E.newScene(); E.setScene(s); try { const l = await LOOKS[k].make(); this.live[k] = { scene: s, look: l }; } catch (e) { E.drop(s); throw e; } }
  }
  // the song: g = { parts: [[t, id, e]], pos(t) in metres, v, end, bar, seed }
  async show(name, g) { if (this.name !== name || !Object.keys(this.live).length) await this.prepare(name); this.plan(g); this.resize(); await this.warm(); }
  plan(g) {
    this.g = g; const pos = t => g.pos(t) * SCALE, parts = g.parts.map(([t, id, e]) => ({ t, id, e, s: pos(t) })), base = { bar: g.bar, end: g.end }, fill = l => { for (const m of l) if (m.s === null || m.s === undefined) m.s = pos(m.t); return l; }, song = { parts, end: g.end, len: pos(g.end), from: pos(0), seed: g.seed >>> 0, sway: this.sway, bar: g.bar }; this.parts = parts; this.song = song;
    this.moments = fill(moments(parts, base)); this.segs = null;
    if (this.name === 'mix') { const cuts = fill(moments(parts, { ...base, min: 11000, most: 22000, bars: 8 })), fine = fill(moments(parts, { ...base, min: 9000, most: 17000, bars: 8 })); let order = NAMES.slice(); const r = E.rng(song.seed + 5); for (let i = order.length - 1; i > 0; i--) { const j = r() * (i + 1) | 0;[order[i], order[j]] = [order[j], order[i]]; } this.segs = [{ s: -1e9, t: -1e9, k: order[0] }, ...cuts.map((m, i) => ({ s: m.s, t: m.t, e: m.e, k: order[(i + 1) % order.length] }))]; song.moments = fine; } else song.moments = this.moments;
    for (const k in this.live) this.live[k].look.plan(song); this.last = null; this.dropT = -9e9; this.li = -1;
  }
  use(k) { const l = this.live[k]; if (this.on !== l) { this.on = l; E.setScene(l.scene); E.setPP(l.look.PP); } return l; }
  // draw each look once while the loading screen is up, so nothing has to be made ready in the middle of a song
  async warm() { const S = this.S; this.reset(); S.s0 = 0; for (const k in this.live) { const at0 = this.segs ? this.segs.find(q => q.k === k) : null; S.t = at0 && at0.t > 0 ? at0.t + 30 : 0; S.s0 = at0 && at0.s > 0 ? at0.s + 1 : 0; S.nn = 3; S.notes = [0, 1, 2].map(l => ({ l, u: 400 + l * 300, u1: 900 + l * 300, on: false, dead: false, pair: l < 2 })); const l = this.use(k); l.look.draw(S); await E.warm(); E.render(); if (this.name === 'mix') await new Promise(ok => setTimeout(ok, 0)); } S.nn = 0; S.notes = []; this.reset(); }
  reset() { const S = this.S; for (const l of S.lanes) { l.since = 9e9; l.t = -9e9; l.held = false; l.down = 0; } for (const h of S.hits) { h.l = -1; h.t = -9e9; } this.slow = 0; this.sum = 0; this.calm = false; }
  build() { } setSections() { } pace(v) { this.v = v; }
  resize() {
    const w = this.w = this.cv.clientWidth || innerWidth, h = this.h = this.cv.clientHeight || innerHeight, wide = w > h, q = TIERS[this.tier], r = Math.min(window.devicePixelRatio || 1, 1.7) * q[0]; const lw = Math.min(w / 3 * .965, wide ? 150 : 170), hit = h - Math.max(104, Math.min(170, h * (wide ? .2 : .165))); this.geo = { lw, hit, left: w / 2 - lw * 1.5 }; E.fit(w, h, lw, hit, h * (wide ? .2 : .235)); E.targets(Math.ceil(w * r), Math.ceil(h * r), q[1]);
  }
  hit(l, big, j) { const S = this.S, L = S.lanes[l], h = S.hits[this.hi = (this.hi + 1) % 8]; L.t = S.t; h.l = l; h.t = S.t; h.k = big ? 1.4 : j === 'perfect' ? 1 : .55; }
  spark(l) { const S = this.S, h = S.hits[this.hi = (this.hi + 1) % 8]; h.l = l; h.t = S.t; h.k = .35; }
  ride(dt, G) {
    if (!this.calm && dt < .049) { this.sum = (this.sum || 0) + dt; if (++this.slow >= 80) { const m = this.sum / this.slow, k = this.tier; this.sum = 0; this.slow = 0; if (this.was && m > this.was * .9) { this.miss = (this.miss || 0) + 1; if (this.miss > 1) { this.tier = Math.max(0, k - 2); this.calm = true; this.resize(); } else if (k < TIERS.length - 1) { this.tier = k + 1; this.resize(); } } else if (m > .0205 && k < TIERS.length - 1) { this.was = m; this.miss = 0; this.tier = k + 1; this.resize(); } else this.was = 0; if (this.tier !== k) try { localStorage.setItem(KEY, this.tier); } catch {} } }
    const S = this.S, tr = G.track; this.time += dt; S.dt = dt; if (G.now < S.t - 400) for (const l of S.lanes) l.t = -9e9; S.t = G.now; S.v = this.v * SCALE; S.s0 = G.s * SCALE; S.bl = tr.tb1 * S.v; S.bp0 = tr.tb0 * S.v; S.kb = G.kb; S.beat = G.kb - 1; S.b = clamp(1 - tr.tb0 / tr.tb1); S.bpm = tr.tb1; S.pulse = G.beat; S.energy = G.energy; S.sway = this.sway; S.show = tr.show; S.prog = clamp(S.t / this.song.end); S.notes = tr.notes; S.nn = tr.n;
    for (let l = 0; l < 3; l++) { const L = S.lanes[l]; L.since = S.t - L.t; L.held = false; for (let i = 0; i < tr.n; i++) if (tr.notes[i].l === l && tr.notes[i].on) L.held = true; const p = tr.press[l] || L.held || L.since < 60 ? 1 : 0; L.down += (p - L.down) * (1 - Math.exp(-dt * (p ? 60 : 16))); }
    let e = .7; const P = this.parts; for (let i = 0; i < P.length; i++) if (P[i].t <= S.t) e = P[i].e; else break; S.loud += (clamp((e - .5) / .4) - S.loud) * Math.min(1, dt * 3); let d = -9e9; const M = this.moments; for (let i = 0; i < M.length && M[i].t <= S.t; i++) if (M[i].e > .8) d = M[i].t; S.drop = S.t - d < 4000 ? Math.exp(-(S.t - d) / 500) * (.4 + .6 * this.sway) : 0;
    let k = this.name, cut = 0; if (this.segs) { const i = at(this.segs, S.s0), a = this.segs[i], n = this.segs[i + 1]; k = a.k; if (i) cut = Math.exp(-(S.t - a.t) / 130); if (n) cut = Math.max(cut, ss(n.t - 260, n.t, S.t)); }
    const l = this.use(k); l.look.draw(S); const Q = l.look.PP; Q.fade = this.fade; Q.cut = cut * (this.sway ? 1 : 0); if (cut > .01) Q.flash = Math.max(Q.flash, .5 * cut * cut); this.cur = null; this.env = k;
  }
  draw() { if (!this.lost) E.render(); }
  get info() { return E.R.info.render; }
}
window.TTLooks = Looks; export default Looks; export const engine = E;
