/* TapTap beat maps. Turns "how hard does each kind of sound hit on every 16th"
   into something to play. The weights come from Ryan's own take of "lose
   control" (2026-12-29): he plays the groove - kick, snare and the lead's
   attacks, on beats and 8ths - in short figures that repeat, with doubles on
   the big hits. So: score every 16th, find the parts of the song that are the
   same, give each part one two-bar figure, and play that figure every time the
   part returns. Used by the game for added songs and by node for charts.
   Input  f: { n, per, dur, t[n+1], X[n][kick,snare,hat,voc,oth,bass], E[n][drums,bass,other,vocals,all], pitch[n], sus[n], lock, ons? }
   Output { easy|normal|hard|expert: [[ms, lane, holdMs, kind]], parts: [[ms, part, energy]] }
   kind 0 = target, 1 = dodge (lane then says where the wall is: 0 left, 1 overhead, 2 right) */
(function (root) {
'use strict';
const WT = [0.64, 0.36, 0.15, 0.35, 0.71, 0.15];
//             targets/second at full energy, smallest gap in 16ths, odd 16ths allowed per bar, doubles, bars between dodges
const DIFF = {
  easy:   { rate: 1.05, gap: 4, odd: 0, dbl: 0,    dodge: 16 },
  normal: { rate: 1.65, gap: 2, odd: 0, dbl: 0.07, dodge: 8 },
  hard:   { rate: 2.35, gap: 2, odd: 1, dbl: 0.15, dodge: 8 },
  expert: { rate: 3.15, gap: 1, odd: 4, dbl: 0.22, dodge: 4 },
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

function figure(c, D, bar, prev, seed) {
  // which 16ths: the strongest, never closer than the thumbs like
  const want = Math.max(D.gap === 4 ? 2 : 3, Math.round(D.rate * bar / 1000 * (0.55 + 0.45 * c.energy)));
  const gap = Math.max(D.gap, bar / 16 < 104 ? 2 : 1), on = [];
  for (const b of [0, 16]) {
    const o = Array.from({ length: 16 }, (_, i) => b + i).sort((x, y) => c.prof[y] - c.prof[x]); let n = 0, odd = 0;
    const cap = D.gap === 1 ? 16 : 16 / D.gap;
    for (const q of o) {
      if (n >= Math.min(want, cap)) break;
      const isOdd = q % 2 === 1; if (isOdd && (odd >= D.odd || bar / 16 < 104)) continue;
      const g = isOdd || on.some(p => p % 2 === 1 && Math.abs(p - q) < 2) ? 1 : gap;
      if (on.some(p => { const d = Math.min(Math.abs(p - q), 32 - Math.abs(p - q)); return d < g; })) continue;
      on.push(q); n++; if (isOdd) odd++;
    }
  }
  on.sort((a, b) => a - b);
  // doubles: the hardest drum hits on the beat, both outer lanes, with the middle lane answering
  const dbl = new Set(); const nd = Math.round(on.length * D.dbl * (c.energy > 0.72 ? 1.35 : c.energy > 0.5 ? 0.6 : 0));
  on.filter(q => q % 4 === 0).sort((a, b) => (c.kick[b] + c.sn[b] + c.prof[b] * 0.4) - (c.kick[a] + c.sn[a] + c.prof[a] * 0.4)).slice(0, nd).forEach(q => dbl.add(q));
  // lanes: low sounds left, high right, following the tune where there is one
  const u = q => c.P[q] ? Math.max(0, Math.min(1, (c.P[q] - c.lo) / (c.hi - c.lo))) : Math.max(0, Math.min(1, 0.5 + 0.45 * (c.sn[q] + 0.5 * c.hat[q] - c.kick[q] * 1.1)));
  let beam = [{ c: 0, l: [] }];
  on.forEach((q, i) => {
    const nx = [];
    for (const s of beam) for (let l = 0; l < 3; l++) {
      let k = s.c + 0.55 * Math.abs(l / 2 - u(q));
      if (i) {
        const g = q - on[i - 1], a = s.l[i - 1]; let run = 1; while (i - run >= 0 && s.l[i - run] === l) run++;
        if (a === l) k += (g <= 1 ? 1.1 : g === 2 ? 0.16 : 0.05) + (run === 4 ? 0.5 : run > 4 ? 1.3 : 0);
        if (Math.abs(a - l) === 2 && g <= 1) k += 0.5;
        if (c.P[q] && c.P[on[i - 1]] && Math.abs(c.P[q] - c.P[on[i - 1]]) > 0.6 && Math.sign(l - a) !== Math.sign(c.P[q] - c.P[on[i - 1]])) k += 0.3;
      }
      const h = on.indexOf(q - 8); if (h >= 0) k += s.l[h] === l ? -0.3 : 0;
      const w = on.indexOf(q - 16); if (w >= 0) k += s.l[w] === l ? -0.45 : 0.05;
      if (dbl.size && !dbl.has(q) && [...dbl].some(d => Math.abs(d - q) <= 2)) k += l === 1 ? -0.7 : 0;
      nx.push({ c: k + ((seed * 7 + q * 3 + l * 5) % 11) * 0.006, l: [...s.l, l] });
    }
    nx.sort((a, b) => a.c - b.c); beam = nx.slice(0, 160);
  });
  let L = beam[0].l;
  if (prev && prev.join() === L.join()) L = L.map(l => 2 - l);     // a new part should not look like the last one
  const spread = new Set(L).size; if (spread === 1 && L.length > 3) L = L.map((l, i) => on[i] % 8 < 4 ? l : (l + 1) % 3);
  return { on, L, dbl };
}

function build(f) {
  if (f.lock < 0.15 && f.ons) return loose(f);
  const g = prepare(f), out = { parts: [] };
  g.parts.forEach((p, u) => { if (!u || g.parts[u - 1] !== p) out.parts.push([Math.max(0, Math.round(g.T(u * 64))), p, Math.round(g.cl[p].energy * 100) / 100]); });
  for (const d of Object.keys(DIFF)) {
    const D = DIFF[d], figs = []; let prev = null;
    g.cl.forEach((c, i) => { figs[i] = figure(c, D, g.bar, prev, i); prev = figs[i].L; });
    let ev = [];
    for (let k = 0; k < g.N; k++) {
      const u = k >> 6, F = figs[g.parts[u]], i = F.on.indexOf(k % 32); if (i < 0) continue;
      const near = Math.max(g.E[k][4], g.E[Math.min(g.N - 1, k + 1)][4]); if (near < 0.07) continue;     // the song has stopped
      // where this pass of the part leaves a hole, leave it too
      let hit = 0; for (let j = 0; j < 6; j++) hit = Math.max(hit, g.Y[k][j] * (j === 2 ? 0.6 : 1)); if (hit < 0.16 && k % 16) continue;
      ev.push({ k, l: F.L[i], d: F.dbl.has(k % 32) });
    }
    // dodges sit on the first beat of a new part and on a steady cycle, with room around them
    const dodges = [], every = D.dodge * 16; let nd = 0;
    for (let k = 64; k < g.N - 32; k += 16) {
      const u = k >> 6, fresh = k % 64 === 0 && g.parts[u] !== g.parts[u - 1];
      if (!(fresh || k % every === every - 64 % every || k % every === 0) || g.cl[g.parts[u]].energy < 0.45 || g.E[k][4] < 0.1) continue;
      if (dodges.length && k - dodges[dodges.length - 1].k < Math.min(64, every)) continue;
      dodges.push({ k, dir: [0, 2, 1, 2, 0, 1][nd++ % 6] });
      if (d === 'expert' && nd % 2 === 0) dodges.push({ k: k + 8, dir: [2, 0, 0, 0, 2, 2][(nd - 1) % 6] });
    }
    const roomA = d === 'easy' ? 4 : 3, roomB = d === 'easy' ? 4 : d === 'normal' ? 3 : 2;
    ev = ev.filter(e => !dodges.some(q => e.k > q.k - roomA - 0.5 && e.k < q.k + roomB + 0.5));
    // holds: a sustained sound with nothing else to do until the next target
    let holds = 0; const notes = [];
    ev.forEach((e, i) => {
      const nk = Math.min(i + 1 < ev.length ? ev[i + 1].k : g.N, ...dodges.filter(q => q.k > e.k).map(q => q.k)), room = nk - e.k, t = g.T(e.k);
      let len = 0; const calm = g.E[e.k][0] < 0.12;
      if (!e.d && room >= 4 && g.sus[e.k] >= (calm ? 2.5 : 3.5) && holds < 0.12 * (i + 8)) { const q = Math.min(room - 2, Math.round(Math.max(3, g.sus[e.k])), 12); if (q >= 2) { len = Math.round(g.T(e.k + q) - t); if (len < 380) len = 0; } }
      if (len) holds++;
      if (e.d) notes.push([Math.round(t), 0, 0, 0], [Math.round(t), 2, 0, 0]); else notes.push([Math.round(t), e.l, len, 0]);
    });
    for (const q of dodges) notes.push([Math.round(g.T(q.k)), q.dir, 0, 1]);
    out[d] = notes.filter(n => n[0] > 1900 && n[0] < f.dur - 1300).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  }
  return out;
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
    out[d] = N.filter(n => n[0] > 1900 && n[0] < f.dur - 1300);
  }
  return out;
}
root.TTGroove = { build, prepare, DIFF };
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
  return { n, per: an.period, dur: an.duration, lock: 0.6, t, X, E, pitch, sus };
};
})(typeof window !== 'undefined' ? window : globalThis);
