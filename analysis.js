/* Liked Lanes audio analysis: turns a short audio clip into a note chart.
   Runs in the browser with no libraries.
   Steps: resample to 22 kHz mono -> short-time FFT -> spectral flux (onsets)
   -> tempo by autocorrelation + beat phase by comb search -> pick onsets per
   difficulty, snap them to the beat grid, give each a lane from its pitch and
   brightness, and turn sustained notes into holds. */
(() => {
'use strict';
const SR = 22050, N = 1024, HOP = 256, FPS = SR / HOP;   // ~86 frames a second

// ---- FFT (iterative radix-2, real input via complex arrays) ----
const bitrev = new Uint16Array(N), cosT = new Float32Array(N / 2), sinT = new Float32Array(N / 2), hann = new Float32Array(N);
for (let i = 0, bits = Math.log2(N); i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); bitrev[i] = r; hann[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N); }
for (let i = 0; i < N / 2; i++) { cosT[i] = Math.cos(2 * Math.PI * i / N); sinT[i] = -Math.sin(2 * Math.PI * i / N); }
function fftMag(x, out, re, im) {
  for (let i = 0; i < N; i++) { re[bitrev[i]] = x[i] * hann[i]; im[bitrev[i]] = 0; }
  for (let size = 2; size <= N; size <<= 1) {
    const half = size >> 1, step = N / size;
    for (let i = 0; i < N; i += size) for (let j = 0, k = 0; j < half; j++, k += step) {
      const a = i + j, b = a + half;
      const tr = re[b] * cosT[k] - im[b] * sinT[k], ti = re[b] * sinT[k] + im[b] * cosT[k];
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
    }
  }
  for (let k = 0; k < N / 2; k++) out[k] = Math.hypot(re[k], im[k]);
}

const pct = (arr, p) => { const s = Float32Array.from(arr).sort(); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))]; };
const hzBin = hz => Math.round(hz / (SR / N));

async function decode(arrayBuffer) {
  // decoding with a 22.05 kHz offline context resamples for us
  const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, SR, SR);
  const buf = await new Promise((res, rej) => { const p = ctx.decodeAudioData(arrayBuffer, res, rej); if (p && p.then) p.then(res, rej); });
  return buf;
}
function mono(buf) {
  const n = buf.length, out = new Float32Array(n);
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[i] / buf.numberOfChannels; }
  if (buf.sampleRate === SR) return out;
  // fallback linear resample if the browser kept the file's own rate
  const r = buf.sampleRate / SR, m = Math.floor(n / r), o = new Float32Array(m);
  for (let i = 0; i < m; i++) { const x = i * r, j = Math.floor(x), f = x - j; o[i] = out[j] * (1 - f) + (out[j + 1] || 0) * f; }
  return o;
}

function analyze(audioBuffer) { return analyzeSamples(mono(audioBuffer)); }
// x: mono samples at 22.05 kHz
function analyzeSamples(x) {
  const frames = Math.max(0, Math.floor((x.length - N) / HOP));
  const nb = N / 2;
  const lowHi = hzBin(180), midHi = hzBin(3500), pLo = hzBin(90), pHi = hzBin(1100);
  const re = new Float32Array(N), im = new Float32Array(N), mag = new Float32Array(nb);
  let prev = new Float32Array(nb), cur = new Float32Array(nb);
  const nov = new Float32Array(frames), low = new Float32Array(frames), mid = new Float32Array(frames), high = new Float32Array(frames);
  const bright = new Float32Array(frames), pitch = new Float32Array(frames), midE = new Float32Array(frames), rms = new Float32Array(frames);
  const win = new Float32Array(N);
  for (let f = 0; f < frames; f++) {
    const o = f * HOP; let e = 0;
    for (let i = 0; i < N; i++) { win[i] = x[o + i]; e += x[o + i] * x[o + i]; }
    rms[f] = Math.sqrt(e / N);
    fftMag(win, mag, re, im);
    let fl = 0, fm = 0, fh = 0, cw = 0, cs = 0, me = 0, pk = 0, pkb = 0;
    for (let k = 1; k < nb; k++) {
      const v = Math.log1p(100 * mag[k]); cur[k] = v;
      const d = v - prev[k];
      if (d > 0) { if (k <= lowHi) fl += d; else if (k <= midHi) fm += d; else fh += d; cw += d * Math.log2(k); cs += d; }
      if (k > lowHi && k <= midHi) me += mag[k];
      if (k >= pLo && k <= pHi && mag[k] > pk) { pk = mag[k]; pkb = k; }
    }
    low[f] = fl; mid[f] = fm; high[f] = fh; nov[f] = fl + fm + fh;
    bright[f] = cs > 0 ? cw / cs : 0; pitch[f] = pkb ? Math.log2(pkb) : 0; midE[f] = me;
    const t = prev; prev = cur; cur = t;
  }
  if (frames < FPS * 4) throw new Error('clip too short');
  nov[0] = nov[1] = 0;

  // normalise novelty and smooth lightly
  const nmax = pct(nov, 0.995) || 1;
  const sm = new Float32Array(frames);
  for (let f = 1; f < frames - 1; f++) sm[f] = Math.min(1.5, (0.25 * nov[f - 1] + 0.5 * nov[f] + 0.25 * nov[f + 1]) / nmax);

  // ---- tempo: autocorrelation of the mean-removed novelty, weighted toward ~120 BPM ----
  const mean = sm.reduce((a, b) => a + b, 0) / frames;
  const z = sm.map(v => v - mean);
  const minLag = Math.floor(FPS * 60 / 200), maxLag = Math.ceil(FPS * 60 / 65);
  const ac = new Float32Array(maxLag + 2);
  for (let L = minLag - 1; L <= maxLag + 1; L++) { let s = 0; for (let i = 0; i + L < frames; i++) s += z[i] * z[i + L]; ac[L] = s / (frames - L); }
  let bestL = minLag, bestS = -Infinity;
  for (let L = minLag; L <= maxLag; L++) {
    const bpm = 60 * FPS / L;
    // add the octave neighbours: a true beat period also correlates at 2x
    const s = (ac[L] + 0.5 * (ac[2 * L] || 0)) * Math.exp(-0.5 * (Math.log2(bpm / 118) / 0.7) ** 2);
    if (s > bestS && ac[L] >= ac[L - 1] && ac[L] >= ac[L + 1]) { bestS = s; bestL = L; }
  }
  // parabolic refinement of the peak
  const a = ac[bestL - 1], b = ac[bestL], c = ac[bestL + 1], den = a - 2 * b + c;
  const lag = bestL + (den ? 0.5 * (a - c) / den : 0);
  const period = lag / FPS * 1000;               // ms per beat

  // ---- beat phase: comb over candidate offsets ----
  let bestP = 0, bestPS = -1;
  for (let p = 0; p < lag; p++) {
    let s = 0;
    for (let t = p; t < frames; t += lag) { const i = Math.round(t); s += Math.max(sm[i] || 0, 0.7 * (sm[i - 1] || 0), 0.7 * (sm[i + 1] || 0)); }
    if (s > bestPS) { bestPS = s; bestP = p; }
  }
  const phase = bestP / FPS * 1000 + (N / 2) / SR * 1000 * 0;   // ms of the first beat

  // ---- onset peaks with an adaptive threshold ----
  const W = Math.round(FPS * 0.35), onsets = [];
  let lastF = -99;
  for (let f = 2; f < frames - 2; f++) {
    const v = sm[f];
    if (v < sm[f - 1] || v < sm[f + 1] || v < sm[f - 2] || v < sm[f + 2]) continue;
    let s = 0, n = 0; for (let i = Math.max(0, f - W); i < Math.min(frames, f + W); i++) { s += sm[i]; n++; }
    if (v < s / n * 1.05 + 0.025) continue;
    if (f - lastF < FPS * 0.05) continue;
    lastF = f;
    // sustain: how long mid-band energy stays near its level just after the onset
    const ref = midE[Math.min(frames - 1, f + 3)];
    let g = f + 3; while (g < frames - 1 && midE[g] > ref * 0.62 && sm[g] < v * 0.75) g++;
    const tot = low[f] + mid[f] + high[f] || 1;
    onsets.push({
      t: (f * HOP + N / 2) / SR * 1000, s: v,
      low: low[f] / tot, high: high[f] / tot,
      bright: bright[f], pitch: pitch[Math.min(frames - 1, f + 2)],
      sus: (g - f) / FPS * 1000,
    });
  }
  // energy curve for visuals (0..1, 30 per second)
  const emax = pct(rms, 0.98) || 1, energy = [];
  for (let f = 0; f < frames; f += Math.round(FPS / 30)) energy.push(Math.min(1, rms[f] / emax));
  const fit = refine(onsets, period, ((phase % period) + period) % period);
  return { bpm: 60000 / fit.period, period: fit.period, phase: fit.phase, onsets, energy, duration: x.length / SR * 1000 };
}

// Sharpen the tempo: fit a straight line through the strong onsets that sit on
// the beat grid, and snap to a whole BPM when it is that close (most songs are
// produced at one). The grid is kept where it was in the middle of the audio.
// A full-length level needs this: 0.1% tempo error drifts ~200 ms over a song.
function refine(onsets, period, phase) {
  let P = period, ph = phase;
  if (onsets.length < 16) return { period: P, phase: ph };
  const cut = pct(onsets.map(o => o.s), 0.4), strong = onsets.filter(o => o.s >= cut);
  const fitPts = () => strong.map(o => { const k = Math.round((o.t - ph) / P); return [k, o.t - ph - k * P]; }).filter(([, r]) => Math.abs(r) < P * 0.12);
  for (let it = 0; it < 3; it++) {
    const pts = fitPts(); if (pts.length < 12) break;
    const n = pts.length, mk = pts.reduce((a, p) => a + p[0], 0) / n, mr = pts.reduce((a, p) => a + p[1], 0) / n;
    const sxx = pts.reduce((a, p) => a + (p[0] - mk) ** 2, 0); if (sxx < 1) break;
    const slope = pts.reduce((a, p) => a + (p[0] - mk) * (p[1] - mr), 0) / sxx;
    if (Math.abs(slope) > P * 0.01) break;
    ph -= slope * mk; P += slope;           // same grid position at the centre beat mk
  }
  const bpm = 60000 / P, whole = Math.round(bpm);
  if (Math.abs(bpm - whole) < 0.2) { const kc = (onsets[onsets.length - 1].t - ph) / P / 2, nP = 60000 / whole; ph += kc * (P - nP); P = nP; }
  return { period: P, phase: ((ph % P) + P) % P };
}

// ---- chart from analysis ----
const LEVELS = {
  // perBeat: target note density; gap: minimum spacing in beats
  easy:   { lanes: 3, snap: 0.5,  gap: 0.98, perBeat: 0.5,  holdBeats: 2,   holdMax: 0.12, chord: 0 },
  normal: { lanes: 3, snap: 0.5,  gap: 0.48, perBeat: 0.95, holdBeats: 1.5, holdMax: 0.12, chord: 0.03 },
  hard:   { lanes: 4, snap: 0.25, gap: 0.24, perBeat: 1.6,  holdBeats: 1.5, holdMax: 0.1,  chord: 0.08 },
};
function chart(an, diff, startMs) {
  const L = LEVELS[diff], P = an.period, ph = an.phase;
  const minGap = Math.max(L.gap * P, diff === 'hard' ? 105 : diff === 'normal' ? 190 : 380);
  const sub = P * L.snap;
  // snap each onset to the grid (drop ones that land too far from it: usually noise or swing)
  let cand = an.onsets.filter(o => o.t >= startMs).map(o => {
    const k = Math.round((o.t - ph) / sub), tt = ph + k * sub;
    return { ...o, t: tt, off: Math.abs(o.t - tt), beat: k * L.snap };
  }).filter(o => o.off < sub * 0.45);
  // strongest first, keeping the top share; strong beats get a small bonus
  for (const o of cand) o.score = o.s * (o.beat % 1 === 0 ? 1.15 : 1) * (o.beat % 2 === 0 ? 1.05 : 1);
  const sorted = [...cand].sort((a, b) => b.score - a.score);
  const span = Math.max(1, (an.duration - startMs) / P);
  const target = Math.round(span * L.perBeat);
  const picked = [];
  const taken = t => picked.some(p => Math.abs(p.t - t) < minGap - 1);
  for (const o of sorted) { if (picked.length >= target) break; if (!taken(o.t)) picked.push(o); }
  picked.sort((a, b) => a.t - b.t);
  // fill long silences on the beat so the player is never idle for more than 2 bars
  for (let i = 0; i + 1 < picked.length; i++) {
    const gap = picked[i + 1].t - picked[i].t;
    if (gap > P * 8) { const k0 = Math.ceil((picked[i].t + P * 2 - ph) / P), k1 = Math.floor((picked[i + 1].t - P - ph) / P); for (let k = k0; k <= k1; k += 2) picked.push({ t: ph + k * P, beat: k, s: 0, low: 0.5, high: 0.1, bright: 0, pitch: 0, sus: 0, fill: true }); picked.sort((a, b) => a.t - b.t); }
  }
  if (!picked.length) return [];

  // lane from a "height" feature: melody pitch for tonal hits, brightness for drums
  const h = picked.map(o => (o.low > 0.55 ? -1 : 0) + (o.high > 0.5 ? 1 : 0) + 0.6 * o.pitch + 0.4 * o.bright);
  const sortedH = [...h].sort((a, b) => a - b);
  const q = v => { let lo = 0, hi = sortedH.length; while (lo < hi) { const m = (lo + hi) >> 1; if (sortedH[m] < v) lo = m + 1; else hi = m; } return lo / sortedH.length; };
  const notes = [];
  let prevLane = -1, prevT = -1e9, prevH = 0, run = 0, holds = 0;
  const chordMin = L.chord ? pct(picked.map(p => p.s), 1 - L.chord) : Infinity;
  picked.forEach((o, i) => {
    let lane = Math.min(L.lanes - 1, Math.floor(q(h[i]) * L.lanes));
    if (o.fill) lane = prevLane < 0 ? 1 : (prevLane + 1) % L.lanes;
    const fast = o.t - prevT < Math.max(P * 0.55, 260);
    // follow the melody's direction, and keep quick notes off the same lane so thumbs can alternate
    if (prevLane >= 0 && fast) {
      if (lane === prevLane) lane = h[i] >= prevH ? prevLane + 1 : prevLane - 1;
      if (lane < 0) lane = 1; if (lane >= L.lanes) lane = L.lanes - 2;
    }
    run = lane === prevLane ? run + 1 : 0;
    if (run >= 3) { lane = (lane + 1) % L.lanes; run = 0; }
    const n = { time: o.t, lane, len: 0 };
    // holds on sustained notes
    const next = picked[i + 1];
    const room = next ? next.t - o.t : Infinity;
    if (o.sus >= P * L.holdBeats && room > P * L.holdBeats && holds < picked.length * L.holdMax) {
      holds++;
      const len = Math.min(o.sus, room - P * 0.5, P * 3);
      n.len = Math.max(0, Math.round(len / (P * 0.25)) * P * 0.25);
    }
    notes.push(n);
    // chords on big hits that are on the beat
    if (L.chord && o.beat % 1 === 0 && o.s >= chordMin && !n.len) {
      notes.push({ time: o.t, lane: (lane + Math.floor(L.lanes / 2)) % L.lanes, len: 0 });
    }
    prevLane = lane; prevT = o.t; prevH = h[i];
  });
  // make sure every level has some holds. On Hard (two thumbs, four lanes) a
  // hold may run while the other thumb keeps tapping on the other side.
  const wantHolds = Math.round(notes.length * L.holdMax * 0.7);
  if (holds < wantHolds) {
    const half = l => L.lanes === 4 ? (l < 2 ? 0 : 1) : 0, sameTime = (a, b) => Math.abs(a.time - b.time) < 2;
    const cands = [];
    notes.forEach((n, i) => {
      if (n.len || notes.some(m => m !== n && sameTime(m, n))) return;   // skip chords
      let free = Infinity;
      for (let k = i + 1; k < notes.length; k++) { const m = notes[k]; if (L.lanes !== 4 || half(m.lane) === half(n.lane)) { free = m.time - n.time; break; } }
      const len = Math.min(P * 2, free - P * 0.5);
      if (len >= P * 0.95) cands.push({ n, len });
    });
    cands.sort((a, b) => b.len - a.len);
    let added = 0;
    for (const c of cands) {
      if (holds + added >= wantHolds) break;
      if (notes.some(m => m.len && Math.abs(m.time - c.n.time) < P * 3)) continue;   // spread them out
      c.n.len = Math.round(c.len / (P * 0.25)) * P * 0.25; added++;
    }
  }
  // a held lane can't take another note until it is released
  const busy = new Array(4).fill(-1);
  return notes.filter(n => { if (n.time <= busy[n.lane]) return false; if (n.len) busy[n.lane] = n.time + n.len + 60; return true; });
}

// ---- a whole-song level from a short clip (arranger v2) ----
// Only 30 s of the song can be heard, and nobody knows which 30 s, nor where the
// bars start. So the arranger keeps to what holds everywhere in a song: its
// beat grid, and its groove within one beat (are the off-beats and 16ths busy?).
// From the clip it takes:
//   groove  - how strongly each quarter of a beat is hit, averaged over the clip
//   contour - the rise and fall of the melody, beat by beat, for the lanes
// and lays them over the whole length: steady, repeatable patterns that always
// sit on the song's pulse, building a little through the song, with holds.
// Returns notes in beats from the song's first beat.
function stretch(an, diff, songMs, lanes) {
  const P = an.period, ph = an.phase, L = LEVELS[diff];
  const slot = [0, 0, 0, 0], cnt = [0, 0, 0, 0], beatPitch = new Map();
  for (const o of an.onsets) {
    const q = (o.t - ph) / P * 4, k = Math.round(q);
    if (Math.abs(q - k) > 0.3) continue;
    const sl = ((k % 4) + 4) % 4; slot[sl] += o.s; cnt[sl]++;
    const b = Math.floor(k / 4);
    if (o.pitch && (!beatPitch.has(b) || beatPitch.get(b).s < o.s)) beatPitch.set(b, { p: 0.7 * o.pitch + 0.3 * o.bright, s: o.s });
  }
  const beats = Math.max(1, an.duration / P);
  const g = slot.map(v => v / beats);                        // average hit strength per slot
  const g0 = Math.max(g[0], 1e-6), off8 = g[2] / g0, off16 = Math.max(g[1], g[3]) / g0;
  // melody contour: pitch per beat, as lane positions 0..1
  const pit = [...beatPitch.entries()].sort((a, b) => a[0] - b[0]).map(e => e[1].p);
  const sorted = [...pit].sort((a, b) => a - b);
  const rank = v => { let lo = 0, hi = sorted.length; while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < v) lo = m + 1; else hi = m; } return sorted.length ? lo / sorted.length : 0.5; };
  const contour = pit.length >= 8 ? pit.map(rank) : [0.2, 0.5, 0.8, 0.5, 0.2, 0.8, 0.5, 0.2];
  const total = Math.floor((songMs - ph - 2500) / P);
  if (total < 8) return [];
  // which sub-beats get notes, per difficulty and section energy (0 calm, 1 main, 2 lift)
  const busy8 = off8 > 0.35, busy16 = off16 > 0.4;
  const pattern = (lvl, beat) => {
    const odd = beat % 2;
    if (diff === 'easy') return lvl === 0 ? (beat % 4 === 0 ? [0] : []) : lvl === 1 ? (odd ? [] : [0]) : [0];
    if (diff === 'normal') return lvl === 0 ? (odd ? [] : [0]) : lvl === 1 ? (busy8 && beat % 4 === 3 ? [0, 0.5] : [0]) : (busy8 && odd ? [0, 0.5] : [0]);
    // hard
    if (lvl === 0) return busy8 ? [0, 0.5] : [0];
    if (lvl === 1) return busy16 && beat % 4 === 3 ? [0, 0.5, 0.75] : [0, 0.5];
    return busy16 ? (odd ? [0, 0.25, 0.5, 0.75] : [0, 0.5]) : [0, 0.5];
  };
  // section plan in 16-beat phrases: calm intro, main, a lift every so often, calm bridge, outro
  const phrases = Math.ceil(total / 16), plan = [];
  for (let p = 0; p < phrases; p++) {
    const f = p / Math.max(1, phrases - 1);
    plan.push(p === 0 || p === phrases - 1 ? 0 : (f > 0.55 && f < 0.65) ? 0 : (p % 4 === 3 || p % 4 === 0 && p > 3) ? 2 : 1);
  }
  const out = [];
  let prevLane = Math.floor(lanes / 2), prevT = -9, hand = 0, ci = 0;
  for (let b = 0; b < total; b++) {
    const p = Math.floor(b / 16), lvl = plan[p], inPh = b % 16;
    // one hold per phrase on beat 12: long on Easy/Normal, while the other side keeps going on Hard
    if (inPh === 12 && lvl > 0 && b + 3 < total) {
      const lane = diff === 'hard' ? (hand ? lanes - 1 : 0) : Math.round(contour[b % contour.length] * (lanes - 1));
      out.push({ beat: b, lane, len: diff === 'easy' ? 3 : 2, hold: true });
      if (diff !== 'hard') { b += 2; prevLane = lane; prevT = b; continue; }
    }
    for (const sub of pattern(lvl, b)) {
      const t = b + sub;
      const c = contour[ci++ % contour.length];
      let lane = Math.min(lanes - 1, Math.floor(c * lanes));
      const fast = t - prevT < 0.75;
      if (fast && lane === prevLane) lane = (lane + (c > 0.5 ? -1 : 1) + lanes) % lanes;    // no fast same-lane repeats
      if (fast && Math.abs(lane - prevLane) > 2) lane = prevLane + Math.sign(lane - prevLane) * 2;
      // on Hard, keep fast runs alternating thumbs (left half / right half)
      if (diff === 'hard' && t - prevT <= 0.5) { const want = prevLane < lanes / 2 ? 1 : 0; if ((lane < lanes / 2 ? 0 : 1) !== want) lane = want ? lanes - 1 - (lane % 2) : lane % 2; }
      out.push({ beat: t, lane, len: 0 });
      prevLane = lane; prevT = t; hand = lane < lanes / 2 ? 0 : 1;
    }
    // a chord to mark each lift phrase
    if (lvl === 2 && inPh === 0 && L.chord) out.push({ beat: b, lane: (prevLane + Math.floor(lanes / 2)) % lanes, len: 0 });
  }
  // nothing may land on a lane that is being held
  out.sort((a, b) => a.beat - b.beat);
  const busy = new Array(8).fill(-1), res = [];
  const halfBusy = [-1, -1], half = l => l < lanes / 2 ? 0 : 1;
  for (const n of out) { if (n.beat <= busy[n.lane]) continue; if (lanes === 4 && !n.len && n.beat > halfBusy[half(n.lane)] - n.len && n.beat <= halfBusy[half(n.lane)]) continue; if (n.len && lanes === 4) halfBusy[half(n.lane)] = n.beat + n.len + 0.25; if (res.some(m => m.beat === n.beat && m.lane === n.lane)) continue; if (n.len) busy[n.lane] = n.beat + n.len + 0.25; const last = res[res.length - 1];
    if (last && !n.len && n.beat - last.beat > 0 && n.beat - last.beat < 0.75 && n.lane === last.lane) { const alt = [n.lane + 1, n.lane - 1].find(l => l >= 0 && l < lanes && n.beat > busy[l]); if (alt === undefined) continue; n.lane = alt; }
    res.push({ beat: n.beat, lane: n.lane, len: n.len }); }
  return res;
}

window.LLAnalysis = { decode, analyze, analyzeSamples, chart, stretch, LEVELS, SR };
})();
