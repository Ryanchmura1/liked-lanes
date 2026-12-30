/* TapTap beat maps. Turns "how hard does each kind of sound hit on every 16th"
   into something to play. How it decides was learned from charts people made
   (StepMania and Frets on Fire, see tools/melody/v32): before looking at them
   the old version was run on the same songs, and it chose good beats but laid
   them out like a machine. What people do instead, and this now does too:
   - the number of notes follows the song, it is not the same in every bar
   - the rhythm of a part comes back, the lanes mostly change
   - runs go across the lanes; the same lane twice is rare and means something
   - doubles are accents, and about one note in ten is held
   Used by the game for added songs and by node for charts.
   Input  f: { n, per, dur, t[n+1], X[n][kick,snare,hat,voc,oth,bass], E[n][drums,bass,other,vocals,all], pitch[n], sus[n], lock, ons? }
   Output { easy|normal|hard|expert: [[ms, lane, holdMs, 0]], parts: [[ms, part, energy]] } */
(function (root) {
'use strict';
const WT = [0.64, 0.36, 0.15, 0.35, 0.71, 0.15];
// weights fitted to the human charts: kick, snare, hat, lead, bass; the same spot in the bars around; place in the bar (1, 3, 2+4, 8ths, 16ths)
const HW = [0.52, 0.55, 0.40, 0.80, 0.62], HR = [0.23, 0.39, 0.30, 0.59, 0.45], HM = [0.63, 0.23, -0.12, -0.02, -0.73];
//           notes a second, smallest gap in ms and in 16ths, pull towards the beat, doubles, holds
const DIFF = {
  easy:   { rate: 1.20, ms: 400, gap: 2, beat: 2.0, dbl: 0,    hold: 0.12, odd: -9 },
  normal: { rate: 2.15, ms: 230, gap: 2, beat: 1.0, dbl: 0.04, hold: 0.12, odd: -9 },
  hard:   { rate: 3.20, ms: 150, gap: 1, beat: 0.25, dbl: 0.07, hold: 0.10, odd: -0.5 },
  expert: { rate: 4.40, ms: 105, gap: 1, beat: 0.0, dbl: 0.09, hold: 0.08, odd: 0 },
};
const pct = (a, p) => { const s = Float64Array.from(a).sort(); return s.length ? s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))] : 0; };
const mean = a => { let s = 0; for (const v of a) s += v; return a.length ? s / a.length : 0; };
function corr(a, b) { const ma = mean(a), mb = mean(b); let x = 0, y = 0, z = 0; for (let i = 0; i < a.length; i++) { const p = a[i] - ma, q = b[i] - mb; x += p * q; y += p * p; z += q * q; } return x / (Math.sqrt(y * z) || 1); }

function prepare(f) {
  // fast songs are felt at half speed: work in 16ths of the felt beat
  const st = 60000 / f.per >= 152 ? 2 : 1;
  let off = 0;
  if (st === 2) { let a = 0, b = 0; for (let i = 0; i + 8 < f.n; i += 32) { a += f.X[i][0] + f.X[i][1] * 0.3 + (f.X[i + 16] ? -f.X[i + 16][1] * 0.3 : 0); b += f.X[i + 8] ? f.X[i + 8][0] : 0; } if (b > a * 1.25) off = 8; }
  const N = Math.floor((f.n - off) / st), at = k => off + k * st;
  const X = Array.from({ length: N }, (_, k) => f.X[at(k)]), E = Array.from({ length: N }, (_, k) => f.E[at(k)]);
  const pitch = Array.from({ length: N }, (_, k) => f.pitch[at(k)] || 0), sus = Array.from({ length: N }, (_, k) => (f.sus[at(k)] || 0) / st);
  const S = new Float64Array(N), Y = Array.from({ length: N }, () => new Float64Array(6));
  for (let j = 0; j < 6; j++) {
    const col = X.map(x => x[j]), g = pct(col, 0.92); let ref = 1;
    for (let k = 0; k < N; k++) { if (k % 16 === 0) ref = Math.max(pct(col.slice(Math.max(0, k - 48), k + 64), 0.92), 0.4 * g, 0.08); Y[k][j] = Math.min(1.3, col[k] / ref); }
  }
  for (let k = 0; k < N; k++) {
    let s = 0; for (let j = 0; j < 6; j++) s += WT[j] * Y[k][j];
    S[k] = s + (k % 4 === 0 ? 0.41 : k % 4 === 2 ? 0.06 : -0.47) + (k % 16 === 0 ? 0.3 : 0);
  }
  const T = k => { const i = Math.max(0, Math.min(f.n, at(k))); return f.t[i]; };
  // the song's parts: four-bar units that look alike get the same name
  const U = Math.max(1, Math.ceil(N / 64)), vec = [], parts = [], cl = [];
  for (let u = 0; u < U; u++) {
    const v = [], lv = [0, 0, 0, 0, 0]; let c = 0;
    for (let p = 0; p < 16; p++) for (let j = 0; j < 6; j++) { let s = 0, m = 0; for (let k = u * 64 + p; k < Math.min(N, u * 64 + 64); k += 16) { s += X[k][j]; m++; } v.push(m ? s / m : 0); }
    for (let k = u * 64; k < Math.min(N, u * 64 + 64); k++) { for (let j = 0; j < 5; j++) lv[j] += E[k][j]; c++; }
    for (let j = 0; j < 5; j++) lv[j] /= c || 1;
    vec.push({ v, lv });
  }
  for (let u = 0; u < U; u++) {
    let best = -1, bs = 0.6;
    cl.forEach((c, i) => { const a = c.us.map(q => { const L = vec[q].lv, M = vec[u].lv; let d = 0; for (let j = 0; j < 5; j++) d += Math.abs(L[j] - M[j]); return corr(vec[q].v, vec[u].v) - d * 0.55; }); const m = mean(a); if (m > bs) { bs = m; best = i; } });
    if (best < 0) { best = cl.length; cl.push({ us: [] }); }
    cl[best].us.push(u); parts.push(best);
  }
  const el = cl.map(c => mean(c.us.map(u => vec[u].lv[4]))), emax = Math.max(...el) || 1;
  cl.forEach((c, i) => {
    c.energy = el[i] / emax; c.drums = mean(c.us.map(u => vec[u].lv[0]));
    const prof = new Float64Array(32), cnt = new Float64Array(32), kick = new Float64Array(32), sn = new Float64Array(32), hat = new Float64Array(32), P = Array.from({ length: 32 }, () => []);
    for (const u of c.us) for (let k = u * 64; k < Math.min(N, u * 64 + 64); k++) { const q = k % 32; prof[q] += S[k]; cnt[q]++; kick[q] += Y[k][0]; sn[q] += Y[k][1]; hat[q] += Y[k][2]; if (pitch[k]) P[q].push(pitch[k]); }
    for (let q = 0; q < 32; q++) { const m = cnt[q] || 1; prof[q] /= m; kick[q] /= m; sn[q] /= m; hat[q] /= m; }
    const a = prof.slice(0, 16), b = prof.slice(16);
    if (corr(a, b) > 0.55) for (let q = 0; q < 16; q++) { const m = (a[q] + b[q]) / 2; prof[q] = m; prof[q + 16] = q < 12 ? m : m * 0.4 + b[q] * 0.6; }
    Object.assign(c, { prof, kick, sn, hat, P: P.map(x => x.length ? pct(x, 0.5) : 0) });
    const ps = c.P.filter(Boolean); c.lo = pct(ps, 0.1); c.hi = Math.max(c.lo + 4, pct(ps, 0.9));
  });
  return { st, N, T, X, E, S, Y, pitch, sus, parts, cl, bar: f.per * st * 4 };
}

// how much a person would want a note on each 16th
function wish(g) {
  const { N, Y, E, X, pitch, parts, cl } = g, S = new Float64Array(N), lead = y => Math.max(y[3], y[4]), five = y => [y[0], y[1], y[2], lead(y), y[5]];
  for (let k = 0; k < N; k++) {
    let v = five(Y[k]).reduce((a, x, j) => a + x * HW[j], 0) * 1.6, c = 0; const r = [0, 0, 0, 0, 0];
    for (const d of [-32, -16, 16, 32]) if (Y[k + d]) { five(Y[k + d]).forEach((x, j) => { r[j] += x; }); c++; }
    r.forEach((x, j) => { v += x / (c || 1) * HR[j]; }); const m = k % 16;
    v += HM[m === 0 ? 0 : m === 8 ? 1 : m % 4 === 0 ? 2 : m % 2 === 0 ? 3 : 4] + (pitch[k] ? 0.55 : 0) + Math.min(1.2, E[k][4]) * 0.6;
    if (Math.max(...Y[k]) < 0.16) v -= 2.2; if (Math.max(E[k][4], E[Math.min(N - 1, k + 1)][4]) < 0.07) v = -9; S[k] = v;
  }
  // a part keeps its rhythm: lean on what the same spot does each time the part is played
  const prof = cl.map(c => { const p = new Float64Array(32), n = new Float64Array(32); for (const u of c.us) for (let k = u * 64; k < Math.min(N, u * 64 + 64); k++) if (S[k] > -8) { p[k % 32] += S[k]; n[k % 32]++; } return p.map((v, i) => v / (n[i] || 1)); });
  for (let k = 0; k < N; k++) if (S[k] > -8) S[k] = 0.6 * S[k] + 0.4 * prof[parts[k >> 6]][k % 32];
  return S;
}
// the set of spots with the highest total wish, never closer than the thumbs like; the bar to clear is set so that the whole song gets the wanted amount
function choose(g, S, D) {
  const N = g.N, slot = g.bar / 16, gap = Math.max(D.gap, Math.ceil(D.ms / slot - 0.12)), V = new Float64Array(N), secs = N * slot / 1000;
  for (let k = 0; k < N; k++) V[k] = S[k] + (k % 4 === 0 ? D.beat : k % 2 === 0 ? 0 : D.odd);
  let live = 0; for (let k = 0; k < N; k++) if (g.E[k][4] > 0.2) live++;
  const want = D.rate * live * slot / 1000 * Math.pow(Math.max(0.7, Math.min(1.35, 500 / (slot * 4))), 0.35); let lo = -4, hi = 9, best = [];
  for (let it = 0; it < 22; it++) {
    const th = (lo + hi) / 2, A = new Float64Array(N + 1), take = new Uint8Array(N);
    for (let k = 0; k < N; k++) { const w = V[k] - th, b = w > 0 ? w + A[Math.max(0, k + 1 - gap)] : -1; if (b > A[k]) { A[k + 1] = b; take[k] = 1; } else A[k + 1] = A[k]; }
    const on = []; for (let k = N - 1; k >= 0;) if (take[k]) { on.push(k); k -= gap; } else k--; on.reverse(); best = on; if (on.length > want) lo = th; else hi = th;
  }
  // no long hole while the music plays
  const out = []; let last = -32; for (const k of [...best, N]) { while (k - last > 24) { let b = -1; for (let q = last + 12; q <= Math.min(last + 20, k - gap - 1); q += 2) if (S[q] > -2 && (b < 0 || V[q] > V[b])) b = q; if (b < 0) { last += 16; continue; } out.push(b); last = b; } if (k < N) { out.push(k); last = k; } }
  return out;
}
function rnd(a) { a = Math.imul(a ^ a >>> 15, 0x2c1b3c6d); a = Math.imul(a ^ a >>> 12, 0x297a2d39); return ((a ^ a >>> 15) >>> 0) / 4294967296; }
function lanes(g, on, D, dbl, seed) {
  // each two-bar phrase looks back at the last one with the same rhythm: the same lanes, then the mirror, then something new
  const ph = [], seen = new Map(); on.forEach((k, i) => { const p = k >> 5; (ph[p] = ph[p] || { a: i, q: [] }).q.push(k & 31); });
  const goal = new Int8Array(on.length).fill(-1), L = new Int8Array(on.length), slot = g.bar / 16;
  let beam = [{ c: 0, l: null, a: -1, b: -1, run: 0, up: null, n: [0, 0, 0] }];
  const ks = Object.keys(ph).map(Number);
  for (const pi of ks) {
    const P = ph[pi], key = g.parts[pi >> 1] + ':' + P.q.join(), prev = seen.get(key), turn = prev ? prev.n : 0;
    for (let j = 0; j < P.q.length; j++) {
      const i = P.a + j, k = on[i], nx = []; let want = -1; if (prev) { const w = prev.L[j]; want = turn % 4 === 2 ? 2 - w : turn % 4 === 3 ? -1 : w; }
      const g0 = i ? k - on[i - 1] : 99, ms = g0 * slot, p0 = i ? g.pitch[on[i - 1]] : 0, p1 = g.pitch[k], same = p0 && p1 && Math.abs(p0 - p1) < 0.6, dir = p0 && p1 && !same && g0 <= 8 ? Math.sign(p1 - p0) : 0;
      for (const s of beam) for (let l = 0; l < 3; l++) {
        let c = s.c + rnd(seed * 7919 + pi * 131 + j * 17 + l) * 0.55;
        if (s.a >= 0) {
          if (l === s.a) c += ms < 170 ? 3 : same && ms > 220 ? 0.15 + 0.5 * s.run : 1.1 + s.run; else if (s.b === l) c += 0.2; else if (s.b >= 0 && s.b !== s.a) c -= 0.06;
          if (dir) c += Math.sign(l - s.a) === dir ? -0.32 : 0.12; if (Math.abs(l - s.a) === 2 && ms < 140) c += 0.25;
        }
        if (want >= 0) c += want === l ? -0.9 : 0.2;
        if (dbl.has(k)) c += 0; else if (i && dbl.has(on[i - 1]) && ms < 420) c += l === 1 ? -0.8 : 0.2; if (i + 1 < on.length && dbl.has(on[i + 1]) && (on[i + 1] - k) * slot < 420) c += l === 1 ? -0.8 : 0.2;
        const n = s.n.slice(); n[l]++; const m = Math.min(...n), M = Math.max(...n); c += 0.02 * Math.max(0, M - m - 4);
        nx.push({ c, l: { p: s.l, v: l }, a: l, b: s.a, run: l === s.a ? s.run + 1 : 0, n });
      }
      nx.sort((x, y) => x.c - y.c); beam = nx.slice(0, 48);
    }
    // settle the phrase, so the next one can answer it
    let w = beam[0].l; for (let j = P.q.length - 1; j >= 0; j--) { L[P.a + j] = w.v; w = w.p; }
    beam = [beam[0]]; beam[0].n = beam[0].n.map(x => x * 0.5); seen.set(key, { L: Array.from(L.slice(P.a, P.a + P.q.length)), n: turn + 1 });
  }
  return L;
}

function build(f) {
  if (f.lock < 0.15 && f.ons) return loose(f);
  const g = prepare(f), out = { parts: [] }, S = wish(g), slot = g.bar / 16;
  g.parts.forEach((p, u) => { if (!u || g.parts[u - 1] !== p) out.parts.push([Math.max(0, Math.round(g.T(u * 64))), p, Math.round(g.cl[p].energy * 100) / 100]); });
  let di = 0;
  for (const d of Object.keys(DIFF)) {
    if (d === 'expert' && f.hits && f.hits.length > 60) { out[d] = fill(detail(g, f, S, out.hard), d, f); continue; }
    const D = DIFF[d], on = choose(g, S, D).filter(k => { const t = g.T(k); return t > 1900 && t < f.dur - 1300; }), M = on.length; di++;
    // doubles: the hardest hits, first of all where a new part starts
    const hit = k => g.Y[k][0] + g.Y[k][1] + 0.5 * g.Y[k][2] + (k % 16 === 0 ? 0.6 : k % 8 === 0 ? 0.2 : 0) + (k % 64 === 0 && k && g.parts[k >> 6] !== g.parts[(k >> 6) - 1] ? 1.5 : k % 128 === 0 ? 0.5 : 0) + (g.cl[g.parts[k >> 6]].energy - 0.7), dbl = new Set();
    on.map((k, i) => [k, i]).filter(([k, i]) => k % 4 === 0 && g.cl[g.parts[k >> 6]].energy > 0.5 && (!i || (k - on[i - 1]) * slot > 215) && (i + 1 >= M || (on[i + 1] - k) * slot > 215)).sort((a, b) => hit(b[0]) - hit(a[0])).some(([k]) => { if (dbl.size >= D.dbl * M) return true; if (![...dbl].some(q => Math.abs(q - k) < 8)) dbl.add(k); return false; });
    // holds: sounds that ring on, spread over the song
    const len = new Float64Array(M), cand = []; on.forEach((k, i) => { if (dbl.has(k)) return; const room = (i + 1 < M ? on[i + 1] : g.N) - k, rest = Math.max(1, Math.round(150 / slot)); let q = Math.min(room - rest, Math.round(Math.max(g.sus[k], 2)), 14); if (q * slot < 280 || g.sus[k] < 1.0) return; let e = 0; for (let j = k; j < k + q && j < g.N; j++) e += g.E[j][4]; if (e / q < 0.12) return; cand.push([i, q, Math.min(q * slot, 1600) / 1000 + 0.35 * Math.min(4, g.sus[k]) + (g.E[k][0] < 0.12 ? 0.5 : 0)]); });
    const near = []; cand.sort((a, b) => b[2] - a[2]).some(([i, q]) => { if (near.length >= D.hold * M) return true; if (near.filter(j => Math.abs(j - i) < 8).length < 3) { near.push(i); len[i] = q; } return false; });
    const L = lanes(g, on, D, dbl, di), notes = [];
    on.forEach((k, i) => { const t = Math.round(g.T(k)); if (dbl.has(k)) notes.push([t, 0, 0, 0], [t, 2, 0, 0]); else notes.push([t, L[i], len[i] ? Math.round(g.T(k + len[i]) - g.T(k)) : 0, 0]); });
    out[d] = fill(notes, d, f);
  }
  return out;
}

/* Expert: Hard, plus the hits a person would add. Weighed on six human charts
   (each song judged by weights from the other five): people add a note where
   several instruments hit at once, where the same spot hits in the bars around
   it, and where there is room to fill a run evenly. Loudness alone, or sticking
   to one instrument, says much less. A note is only ever added on a hit that is
   really there, at the moment it sounds. f.hits: [[ms, band, strength]] */
const XW = [0.362, 1.252, 1.587, 0.092, 0.704, -3.573], XCUT = 0.4, XMAX = 0.28;      // wish, strongest hit, repeats, instruments together, fills a run evenly; start
function detail(g, f, S, hard) {
  const slot = g.bar / 16, N = g.N, H = f.hits, times = [], byT = new Map(); for (const n of hard) { if (!byT.has(n[0])) { byT.set(n[0], []); times.push(n[0]); } byT.get(n[0]).push(n); }
  const busy = hard.filter(n => n[2]).map(n => [n[0] - 60, n[0] + n[2] + 130]), top = Y => Math.max(...Y), V = new Float64Array(N).fill(-99), at = new Float64Array(N); let hi = 0, ti = 0;
  for (let k = 1; k < N - 1; k++) {
    const t = g.T(k); while (ti < times.length && times[ti] < t) ti++; const a = ti ? t - times[ti - 1] : 1000, b = ti < times.length ? times[ti] - t : 1000; if (Math.min(a, b) < Math.max(92, slot * 0.8) || t < 1900 || t > f.dur - 1300 || S[k] < -8) continue;
    while (hi < H.length && H[hi][0] < t - 38) hi++; const v = [0, 0, 0, 0, 0, 0]; let w = 0, m = 0; for (let q = hi; q < H.length && H[q][0] <= t + 38; q++) { const h = H[q]; v[h[1]] = Math.max(v[h[1]], h[2]); const z = h[2] * h[2]; w += z; m += z * h[0]; }
    const mx = top(v); if (mx < 0.22 || busy.some(q => t > q[0] && t < q[1])) continue; let r = 0, c = 0; for (const d of [-32, -16, 16, 32]) if (g.Y[k + d]) { r += top(g.Y[k + d]); c++; }
    at[k] = Math.abs(m / w - t) < 7 ? t : m / w; { const lo = ti ? times[ti - 1] + 95 : 0, hi_ = ti < times.length ? times[ti] - 95 : 1e12; at[k] = lo > hi_ ? t : Math.max(lo, Math.min(hi_, at[k])); if (Math.abs(at[k] - t) > 38) { at[k] = t; continue; } } V[k] = XW[0] * S[k] + XW[1] * mx + XW[2] * r / (c || 1) + XW[3] * v.filter(x => x > 0.2).length + XW[4] * (Math.abs(a - b) < 30 ? 1 : 0) + XW[5];
  }
  // the same part of the song gets the same additions wherever the sound is there each time
  const sum = new Map(); for (let k = 0; k < N; k++) if (V[k] > -90) { const q = g.parts[k >> 6] * 32 + k % 32, e = sum.get(q) || [0, 0]; e[0] += V[k]; e[1]++; sum.set(q, e); }
  const list = []; for (let k = 0; k < N; k++) if (V[k] > -90) { const e = sum.get(g.parts[k >> 6] * 32 + k % 32); list.push([k, 0.65 * V[k] + 0.35 * e[0] / e[1]]); }
  list.sort((a, b) => b[1] - a[1]); const X = [], gap = Math.max(1, Math.ceil(98 / slot - 0.12)), used = new Uint8Array(N + 1), want = times.length * XMAX, all = times.slice();
  for (const [k, v] of list) { if (X.length >= want || (v < XCUT && X.length > times.length * 0.1)) break; let ok = true; for (let q = Math.max(0, k - gap + 1); q < k + gap && q < N; q++) if (used[q]) ok = false; if (!ok) continue; let c = 0, m = 1e9; for (const t of all) { const e = Math.abs(t - at[k]); if (e < 1000) c++; if (e < m) m = e; } if (c > 14 || m < 92) continue; used[k] = 1; X.push([at[k]]); all.push(at[k]); }
  // Hard's notes keep their lanes; the new ones go to the free lane next to them, up or down with the tune
  const seq = times.map(t => ({ t, h: byT.get(t) })).concat(X.map(h => ({ t: Math.round(h[0]), x: h }))).sort((a, b) => a.t - b.t); let D = null; const back = [];
  const pit = t => { let k = Math.round((t - g.T(0)) / slot); k = Math.max(0, Math.min(g.N - 1, k)); while (k > 0 && g.T(k) > t + slot / 2) k--; while (k < g.N - 1 && g.T(k) < t - slot / 2) k++; return g.pitch[k] || 0; };
  seq.forEach((n, i) => {
    const c = [0, 0, 0], bp = [0, 0, 0], p = seq[i - 1], gap = p ? n.t - p.t : 999, a = p ? pit(p.t) : 0, b = pit(n.t), dir = a && b && gap < 500 ? Math.sign(b - a) : 0;
    for (let l = 0; l < 3; l++) { let own = n.h ? (n.h.length > 1 ? (l === 1 ? 0 : 0) : n.h[0][1] === l ? 0 : 50) : rnd(i * 31 + l) * 0.2, best = 1e9; if (D) for (let m = 0; m < 3; m++) { let q = D[m]; const two = p.h && p.h.length > 1, now = n.h && n.h.length > 1; if (two) q += l !== 1 && gap < 300 ? (gap < 200 ? 5 : 1.2) : 0; else if (now) q += m !== 1 && gap < 300 ? (gap < 200 ? 5 : 1.2) : 0; else { if (m === l) q += gap < 200 ? 4 : 1.2; if (dir) q += Math.sign(l - m) === dir ? -0.3 : 0.1; } if (q < best) { best = q; bp[l] = m; } } else best = 0; c[l] = best + own; }
    D = c; back.push(bp);
  });
  let l = D ? D.indexOf(Math.min(...D)) : 0; const notes = []; for (let i = seq.length - 1; i >= 0; i--) { const n = seq[i]; if (n.h) for (const h of [...n.h].reverse()) notes.push(h.slice()); else notes.push([n.t, l, 0, 0]); l = back[i][l]; }
  // no room for a free lane there (a double on one side, the middle on the other): leave it out
  notes.reverse(); const own = new Set(times); return notes.filter((n, i) => own.has(n[0]) || !notes.some((q, j) => j !== i && Math.abs(j - i) < 4 && q[1] === n[1] && Math.abs(q[0] - n[0]) < 135));
}

/* No dead stretches. The bar grid misses quiet parts and parts that float off the
   beat (a piano intro, an outro): the song goes on and nothing falls. There, the
   notes come from the hits themselves, judged against how loud it is right there,
   at the moment they sound and on the pulse the part has of its own. Notes that
   were there already are never touched. */
//               a hole is longer than, notes about every, never closer than (ms)
const FILL = { easy: [2600, 1050, 560], normal: [1900, 640, 330], hard: [1450, 430, 210], expert: [1250, 360, 180] };
function eventsOf(f) {
  if (f.ev) return f.ev; const H = f.hits || [], E = [], en = t => { let a = 0, b = f.n - 1; while (a < b) { const m = a + b + 1 >> 1; if (f.t[m] <= t) a = m; else b = m - 1; } return a; };
  for (const [t, b, v] of H) { const p = E[E.length - 1], w = v * [1, 1, 0.45, 1, 1.1, 0.75][b]; if (p && t - p.t0 < 42) { if (w > p.m) { p.m = w; p.t = t; p.b = b; } p.v += w * 0.4; } else E.push({ t0: t, t, m: w, v: w * 0.6, b, k: 0 }); }
  for (const e of E) { e.v += e.m * 0.4; e.k = en(e.t); }
  // loud or soft is a matter of what is around it
  let a = 0, b = 0; for (const e of E) { while (E[a].t < e.t - 5000) a++; while (b < E.length && E[b].t < e.t + 5000) b++; e.r = Math.min(1.4, e.v / Math.max(0.07, pct(E.slice(a, b).map(q => q.v), 0.85))); }
  if (f.lock < 0.3) return f.ev = E;
  // there is a beat: soft hits are felt on it, so they go to the nearest 16th; a clear hit that sits elsewhere stays where it sounds
  const at = new Map(); for (const e of E) { while (e.k + 1 < f.n && f.t[e.k + 1] - e.t < e.t - f.t[e.k]) e.k++; const d = Math.abs(e.t - f.t[e.k]); if (d < 26 || e.r < 0.95) { e.t = f.t[e.k]; e.s = e.k; e.g = e.k % 4 === 0 ? 0.4 : e.k % 2 === 0 ? 0.22 : -0.3; } else { e.s = -1; e.g = -0.1; } const key = e.s < 0 ? 'x' + e.t : e.s, o = at.get(key); if (!o || o.r < e.r) at.set(key, o ? { ...e, r: Math.min(1.4, e.r + o.r * 0.2) } : e); }
  return f.ev = [...at.values()].sort((x, y) => x.t - y.t);
}
// the pulse of a stretch: the step after which hits keep coming back
function pulseOf(E, per) {
  let best = 0, bs = 0; const T = E.map(e => e.t); if (T.length < 6) return 0;
  for (let p = 170; p <= 720; p += 4) { let s = 0, w = 0; for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length && T[j] - T[i] < p * 4.5; j++) { const q = (T[j] - T[i]) / p, d = Math.abs(q - Math.round(q)) * p; if (Math.round(q) > 0) { const z = E[i].r * E[j].r; s += z * (d < 26 ? 1 : 0); w += z; } } const v = (w ? s / w : 0) / Math.min(1, 52 / p * 1.0) * Math.exp(-Math.pow(Math.log(p / 400), 2) * 0.8); if (v > bs) { bs = v; best = p; } }
  return best;
}
function fill(notes, d, f) {
  const [hole, step, close] = FILL[d], E = eventsOf(f); if (!E.length) return notes; const last = f.dur - 1300, out = notes.slice(), ends = [[1500, 1500]]; for (const n of notes) ends.push([n[0], n[0] + n[2]]); ends.push([last + step, last + step]); let far = ends[0][1];
  for (let i = 1; i < ends.length; i++) {
    const from = far, to = ends[i][0]; far = Math.max(far, ends[i][1]); if (to - from < hole) continue;
    // long holes are done in pieces of about ten seconds, each with its own pulse
    const all = E.filter(e => e.t > from + step * 0.8 && e.t < to - step * 0.8 && e.r > 0.28 && f.E[e.k][4] > 0.028); if (all.length < 3) continue; let prev = null;
    for (let a = all[0].t; a < to; a += 10000) {
      const Q = all.filter(e => e.t >= a && e.t < a + 10000 && (!prev || e.t - prev.t >= close)); if (!Q.length) continue; const pu = pulseOf(all.filter(e => e.t > a - 3000 && e.t < a + 13000), f.per);
      // best chain: clear hits, about as many as the level wants, stepping with the pulse
      const S = Q.map(() => 0), B = Q.map(() => -1); let top = 0;
      const go = (dt, r, x0, y0) => { let c = r * 1.15 - 0.25 + (y0.g || 0); const x = dt / step; c -= x < 1 ? (1 - x) * 0.7 : Math.min(3, x - 1) * 0.55; if (y0.s >= 0 && x0.s >= 0) { const q = y0.s - x0.s; c += q % 4 === 0 ? 0.25 : q % 2 === 0 ? 0.15 : -0.2; } else if (pu) { const q = dt / pu, e = Math.abs(q - Math.round(q)) * pu; c += e < 32 ? 0.45 : e < 60 ? 0 : -0.35; } return c; };
      Q.forEach((e, j) => { S[j] = prev ? go(e.t - prev.t, e.r, prev, e) : e.r; for (let m = j - 1; m >= 0; m--) { const dt = e.t - Q[m].t; if (dt < close) continue; if (dt > 5000) break; const c = S[m] + go(dt, e.r, Q[m], e); if (c > S[j]) { S[j] = c; B[j] = m; } } if (S[j] >= S[top]) top = j; });
      const got = []; for (let j = top; j >= 0; j = B[j]) got.push(Q[j]); got.reverse(); for (const e of got) { e.p = prev; out.push([Math.round(e.t), -1, 0, 0, e]); prev = e; }
    }
  }
  if (out.length === notes.length) return notes; out.sort((x, y) => x[0] - y[0]);
  // lanes: up and down with the tune, never the same one twice in a row; a note that rings on alone is held
  let l = 1, l2 = -1, held = 0; const res = []; out.forEach((n, i) => {
    if (n.length < 5) { if (n[1] !== l) l2 = l; l = n[1]; held++; res.push(n); return; }
    const e = n[4], p = out[i - 1], q = out[i + 1], pa = p && p[4] ? f.pitch[p[4].k] : 0, pb = f.pitch[e.k], dir = pa && pb && Math.abs(pa - pb) > 0.5 ? Math.sign(pb - pa) : 0, no = new Set([l]); if (q && q.length < 5 && q[0] - n[0] < 500) no.add(q[1]); if (p && out[i - 2] && out[i - 2][0] === p[0]) no.add(out[i - 2][1]);
    let o = [0, 1, 2].filter(v => !no.has(v)); if (!o.length) o = [0, 1, 2].filter(v => v !== l); o.sort((x, y) => { const c = v => (dir && Math.sign(v - l) === dir ? -1 : 0) + (v === l2 ? 0.45 : 0) + rnd(i * 13 + v * 7 + 5) * 0.3; return c(x) - c(y); }); l2 = l; l = o[0];
    const room = (q ? q[0] : f.dur) - n[0]; let len = 0; if (held++ > 4 && room > 640 && (e.b >= 3) ) { let t = 0; while (t < Math.min(room - 230, 2200) && e.k + 1 < f.n) { let k = e.k; while (k < f.n - 1 && f.t[k] < e.t + t) k++; if (f.E[k][4] < 0.45 * f.E[Math.min(f.n - 1, e.k + 1)][4]) break; t += 60; } if (t > 380) { len = Math.round(t); held = 0; } }
    res.push([n[0], l, len, 0]);
  }); return res;
}

// a song with no steady beat (a voice and a piano, say): follow the lead's own attacks
function loose(f) {
  const out = { parts: [[0, 0, 0.6]] }, O = f.ons;               // [ms, pitch, ms long, strength]
  for (const [d, gap] of [['easy', 900], ['normal', 600], ['hard', 420], ['expert', 280]]) {
    const pick = []; 
    for (const o of [...O].sort((a, b) => (b[3] + Math.min(1, b[2] / 900)) - (a[3] + Math.min(1, a[2] / 900)))) if (!pick.some(p => Math.abs(p[0] - o[0]) < gap)) pick.push(o);
    pick.sort((a, b) => a[0] - b[0]); let l = 1, run = 0;
    const N = []; pick.forEach((o, i) => {
      const p = pick[i - 1]; if (p) { const dp = o[1] && p[1] ? Math.sign(o[1] - p[1]) : 0; let q = Math.max(0, Math.min(2, l + dp)); if (q === l && dp) q = l === 1 ? 1 + dp : 1; if (!dp && ++run > 2) { q = (l + 1) % 3; run = 0; } l = q; }
      const room = (pick[i + 1] ? pick[i + 1][0] : f.dur) - o[0], len = o[2] > 550 && room > 900 ? Math.round(Math.min(o[2], room - 350, 2600)) : 0; N.push([Math.round(o[0]), l, len, 0]);
    });
    out[d] = fill(N.filter(n => n[0] > 1900 && n[0] < f.dur - 1300), d, f);
  }
  return out;
}
/* How hard is it to play? 1 to 20, from the notes alone: how fast they come in the
   busiest stretches, the same thumb twice in a row, doubles and holds. */
function strain(L) {
  const T = [], n = L.length; if (n < 2) return 0; let pt = -9999, last = -9999; const lane = [-9999, -9999, -9999];
  for (let i = 0; i < n; i++) { const [t, l, h] = L[i]; let v; if (t === last) v = 0.55; else { const d = Math.max(80, t - pt); v = 1 + Math.max(0, (260 - d) / 190); pt = t; } const same = t - lane[l]; if (same < 340) v += (340 - same) / 230; if (h) v += 0.35; lane[l] = t; last = t; T.push([t, v]); }
  const W = []; let a = 0, s = 0; const end = T[n - 1][0]; let b = 0; for (let t = T[0][0]; t < end; t += 1000) { while (b < n && T[b][0] < t + 5000) s += T[b++][1]; while (a < b && T[a][0] < t) s -= T[a++][1]; W.push(s / 5); }
  W.sort((x, y) => y - x); const k = Math.max(1, Math.round(W.length * 0.25)), top = mean(W.slice(0, k)); return 0.75 * top + 0.25 * mean(W);
}
const rate = L => Math.max(1, Math.min(20, Math.round(2.7 * strain(L) - 1.7)));
root.TTGroove = { build, prepare, DIFF, strain, rate };
})(typeof window !== 'undefined' ? window : globalThis);
/* what the phone heard in an added song (analysis.js) -> the input of build() */
(function (root) {
'use strict';
root.TTGroove.hear = function (an, gridT, beatAt) {
  const n = Math.max(64, Math.floor(beatAt(an, an.duration) * 4)), t = [], X = [], E = [], pitch = new Array(n).fill(0), sus = new Array(n).fill(0), best = new Array(n).fill(0);
  for (let k = 0; k <= n; k++) t.push(gridT(an, k / 4));
  const en = ms => (an.energy && an.energy[Math.max(0, Math.min(an.energy.length - 1, Math.round(ms * 0.03)))]) || 0;
  for (let k = 0; k < n; k++) { X.push([0, 0, 0, 0, 0, 0]); const e = (en(t[k]) + en(t[k] + 60)) / 2; E.push([e * 0.8, e * 0.6, e * 0.7, 0, e]); }
  for (const o of an.onsets) {
    const k = Math.round(beatAt(an, o.t) * 4); if (k < 0 || k >= n || Math.abs(o.t - t[k]) > an.period * 0.11) continue;
    const mid = Math.max(0, 1 - o.low - o.high), x = X[k], put = (j, v) => { x[j] = Math.max(x[j], Math.min(1, v)); };
    put(0, o.low > 0.3 ? o.s * o.low * 1.7 : 0); put(1, o.s * Math.min(o.high, 0.5) * 2 * (o.low < 0.35 ? 1 : 0.5) * (mid > 0.2 ? 1 : 0.5)); put(2, o.low < 0.2 ? o.s * o.high : 0); put(4, o.s * mid * 1.3); put(5, o.s * o.low * 0.8);
    if (mid > 0.35 && o.s > best[k]) { best[k] = o.s; pitch[k] = o.pitch * 12; sus[k] = o.sus / (an.period / 4); }
  }
  const hits = an.onsets.filter(o => o.s > 0.12).map(o => { const mid = Math.max(0, 1 - o.low - o.high); return [o.t, o.low > 0.4 ? 0 : o.high > 0.55 ? 2 : mid > 0.45 ? 4 : 1, Math.min(1.2, o.s)]; });
  return { hits, n, per: an.period, dur: an.duration, lock: 0.6, t, X, E, pitch, sus };
};
})(typeof window !== 'undefined' ? window : globalThis);
