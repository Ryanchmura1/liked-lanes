/* Liked Lanes renderer: three looks for the play field.
   glow  - dark glass lanes, glossy orbs, soft bloom
   depth - a 3D highway running to a vanishing point, shaded gems, stage lights
   lcd   - an old pocket MP3 player: one ink colour, chunky pixels, scanlines
   Input always uses the same columns at the hit line, whatever the look. */
(() => {
'use strict';
const LEAD_IN = 2600;

function geom(W, H, lanes) {
  const laneW = Math.min(W / lanes, 150), left = (W - laneW * lanes) / 2;
  const hitY = H - Math.max(110, Math.min(170, H * 0.17)), topY = H * 0.1;
  return { lanes, laneW, left, hitY, topY, padR: Math.min(laneW * 0.36, 56), W, H };
}
const laneCx = (g, l) => g.left + g.laneW * (l + 0.5);

function rrect(ctx, x, y, w, h, r) { r = Math.max(0, Math.min(r, w / 2, h / 2)); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; }
function shade(hex, k) { const n = parseInt(hex.slice(1), 16); const f = v => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)))); return `rgb(${f(n >> 16 & 255)},${f(n >> 8 & 255)},${f(n & 255)})`; }

// shared per-frame values
function pulse(gm, now) {
  let beat = 0, energy = 0.45;
  if (gm.period) { const ph = ((now - gm.phase) % gm.period + gm.period) % gm.period / gm.period; beat = Math.pow(1 - ph, 3); }
  if (gm.energy && now > 0) energy = gm.energy[Math.min(gm.energy.length - 1, Math.floor(now / 1000 * 30))] || 0;
  return { beat, energy };
}
function visibleNotes(gm, now, A) {
  const vis = [];
  for (const n of gm.notes) {
    const tt = gm.noteTime(n);
    if (tt - now > A + 100) break;
    if (n.state === 2 || tt + n.len < now - 200) continue;
    vis.push(n);
  }
  return vis;
}
function stepFx(gm) {
  const pn = performance.now();
  gm.rings = gm.rings.filter(r => pn - r.at < 380);
  for (const f of gm.fx) { f.x += f.vx; f.y += f.vy; f.vy += 0.22; f.life -= 0.035; }
  gm.fx = gm.fx.filter(f => f.life > 0);
  return pn;
}
const JCOL = { perfect: '#fff27a', great: '#7fe9ff', good: '#c9a8ff', miss: '#ff5a6e' };

function texts(ctx, g, gm, now, font, mono) {
  const pn = performance.now(), jd = gm.judge, age = jd ? pn - jd.at : 9e9, W = g.W, H = g.H;
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  if (age < 550) {
    const k = 1 + Math.max(0, 0.2 - age / 1000);
    ctx.globalAlpha = 1 - age / 550;
    ctx.font = `700 ${Math.round(30 * k)}px ${font}`;
    ctx.fillStyle = mono || JCOL[jd.text] || JCOL.miss;
    const jy = g.hitY - g.padR - 70;
    ctx.fillText(jd.text.toUpperCase(), W / 2, jy);
    if (jd.sub) { ctx.font = `600 15px ${font}`; ctx.fillStyle = mono || 'rgba(255,255,255,0.75)'; ctx.fillText(jd.sub, W / 2, jy + 22); }
    ctx.globalAlpha = 1;
  }
  if (gm.combo >= 5) {
    ctx.globalAlpha = 0.16; ctx.fillStyle = mono || '#fff'; ctx.font = `700 ${Math.round(Math.min(110, W * 0.26))}px ${font}`;
    ctx.fillText(gm.combo, W / 2, H * 0.42);
    ctx.globalAlpha = 0.55; ctx.font = `700 16px ${font}`;
    ctx.fillText(`COMBO  x${gm.mult}`, W / 2, H * 0.42 + 26);
    ctx.globalAlpha = 1;
  }
  if (gm.mode === 'clip' && gm.state === 'play' && now < 0) {
    const s = Math.min(3, Math.ceil(-now / (LEAD_IN / 3))), f = (-now % (LEAD_IN / 3)) / (LEAD_IN / 3);
    ctx.globalAlpha = Math.min(1, f * 2); ctx.fillStyle = mono || '#fff';
    ctx.font = `700 ${Math.round(90 + 30 * f)}px ${font}`;
    ctx.fillText(s, W / 2, H * 0.4);
    ctx.globalAlpha = 1;
  }
}

/* ---------------- glow ---------------- */
function drawGlow(ctx, g, gm, now, C) {
  const A = gm.cfg.approach, { beat, energy } = pulse(gm, now), W = g.W, H = g.H;
  const yAt = dt => g.hitY - (dt / A) * (g.hitY - g.topY);
  const bg = ctx.createRadialGradient(W / 2, g.hitY, 10, W / 2, g.hitY, H);
  bg.addColorStop(0, hexA(C[0], 0.10 + 0.20 * energy + 0.06 * beat)); bg.addColorStop(0.55, hexA(C[C.length - 1], 0.05 + 0.08 * energy)); bg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  for (let l = 0; l < g.lanes; l++) {
    const x = g.left + g.laneW * l, held = gm.pressed[l];
    const lg = ctx.createLinearGradient(0, g.topY, 0, H);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.75, held ? hexA(C[l], 0.25) : 'rgba(255,255,255,0.035)'); lg.addColorStop(1, held ? hexA(C[l], 0.12) : 'rgba(255,255,255,0.015)');
    ctx.fillStyle = lg; rrect(ctx, x + 4, g.topY - 40, g.laneW - 8, H, 18); ctx.fill();
  }
  if (gm.period && gm.state !== 'countin') {
    const b0 = Math.ceil((now - gm.phase) / gm.period), b1 = Math.floor((now + A - gm.phase) / gm.period);
    for (let b = b0; b <= b1; b++) { const y = yAt(gm.phase + b * gm.period - now); ctx.fillStyle = `rgba(255,255,255,${b % 4 === 0 ? 0.10 : 0.035})`; ctx.fillRect(g.left + 8, y, g.laneW * g.lanes - 16, b % 4 === 0 ? 2 : 1); }
  }
  for (let l = 0; l < g.lanes; l++) {
    const x = laneCx(g, l), held = gm.pressed[l], r = g.padR * (1 + 0.05 * beat), since = performance.now() - gm.pressAt[l];
    const pg = ctx.createRadialGradient(x, g.hitY - r * 0.4, r * 0.1, x, g.hitY, r);
    pg.addColorStop(0, held ? hexA(C[l], 0.55) : 'rgba(255,255,255,0.10)'); pg.addColorStop(1, held ? hexA(C[l], 0.15) : 'rgba(255,255,255,0.02)');
    ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(x, g.hitY, r, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.shadowColor = C[l]; ctx.shadowBlur = held ? 30 : 10 + 10 * beat; ctx.lineWidth = held ? 5 : 3; ctx.strokeStyle = C[l];
    ctx.beginPath(); ctx.arc(x, g.hitY, r, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    if (since < 140) { ctx.fillStyle = `rgba(255,255,255,${0.22 * (1 - since / 140)})`; ctx.beginPath(); ctx.arc(x, g.hitY, r * 0.92, 0, Math.PI * 2); ctx.fill(); }
  }
  const vis = visibleNotes(gm, now, A);
  for (let i = vis.length - 1; i >= 0; i--) {
    const n = vis[i], tt = gm.noteTime(n), x = laneCx(g, n.lane), c = C[n.lane], r = g.padR * 0.76;
    if (n.len) {
      const y1 = n.state === 1 ? g.hitY : Math.min(g.hitY + 60, yAt(tt - now)), y2 = Math.max(g.topY - 40, yAt(tt + n.len - now));
      ctx.save(); ctx.shadowColor = c; ctx.shadowBlur = n.state === 1 ? 24 : 10;
      const tg = ctx.createLinearGradient(x - r * 0.4, 0, x + r * 0.4, 0); tg.addColorStop(0, shade(c, -0.35)); tg.addColorStop(0.5, shade(c, 0.25)); tg.addColorStop(1, shade(c, -0.35));
      ctx.fillStyle = tg; ctx.globalAlpha = n.state === 1 ? 1 : 0.7; rrect(ctx, x - r * 0.4, y2, r * 0.8, Math.max(0, y1 - y2), r * 0.4); ctx.fill(); ctx.restore();
      if (n.state === 1) continue;
    }
    const y = yAt(tt - now); if (y > g.H + r) continue;
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(x, y + r * 0.9, r * 0.8, r * 0.22, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.shadowColor = c; ctx.shadowBlur = 20;
    const og = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r);
    og.addColorStop(0, '#ffffff'); og.addColorStop(0.25, shade(c, 0.35)); og.addColorStop(0.75, c); og.addColorStop(1, shade(c, -0.45));
    ctx.fillStyle = og; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.ellipse(x - r * 0.25, y - r * 0.45, r * 0.38, r * 0.16, -0.4, 0, Math.PI * 2); ctx.fill();
  }
  const pn = stepFx(gm);
  for (const rg of gm.rings) { const k = (pn - rg.at) / 380; ctx.globalAlpha = 1 - k; ctx.lineWidth = 4 * (1 - k) + 1; ctx.strokeStyle = rg.j === 'perfect' ? '#fff' : C[rg.lane]; ctx.beginPath(); ctx.arc(laneCx(g, rg.lane), g.hitY, g.padR * (1 + k * 1.1), 0, Math.PI * 2); ctx.stroke(); }
  for (const f of gm.fx) { ctx.globalAlpha = Math.max(0, f.life); ctx.fillStyle = C[f.lane] || '#fff'; ctx.beginPath(); ctx.arc(laneCx(g, f.lane) + f.x, g.hitY + f.y, 2.5, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = 1;
  texts(ctx, g, gm, now, '"Chakra Petch", sans-serif');
}

/* ---------------- depth (3D highway) ---------------- */
function drawDepth(ctx, g, gm, now, C) {
  const A = gm.cfg.approach, { beat, energy } = pulse(gm, now), W = g.W, H = g.H;
  const vpY = H * 0.06, K = 2.6, bottomHalf = g.laneW * g.lanes / 2 * 1.04;
  // z: 0 at the hit line, 1 at the far end; perspective y and scale
  const P = z => { const d = 1 + K * z, s = 1 / d, s1 = 1 / (1 + K); const y = vpY + (g.hitY - vpY) * (s - s1 * 0.85) / (1 - s1 * 0.85); return { y, s: (y - vpY) / (g.hitY - vpY) }; };
  const X = (lanePos, s) => W / 2 + (lanePos / g.lanes - 0.5) * 2 * bottomHalf * s;   // lanePos in lanes (0..lanes)
  // stage: horizon glow and light beams that swell with the music
  const hz = ctx.createRadialGradient(W / 2, vpY + 20, 5, W / 2, vpY + 20, W * 0.9);
  hz.addColorStop(0, hexA(C[0], 0.35 + 0.35 * energy)); hz.addColorStop(0.35, hexA(C[C.length - 1], 0.12 + 0.1 * energy)); hz.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hz; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 4; i++) {
    const a = -0.9 + i * 0.6 + Math.sin(performance.now() / 1800 + i) * 0.15;
    ctx.save(); ctx.translate(W / 2, vpY); ctx.rotate(a);
    const lb = ctx.createLinearGradient(0, 0, 0, H); lb.addColorStop(0, hexA(C[i % C.length], 0.18 * (0.4 + energy))); lb.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lb; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(6, 0); ctx.lineTo(90, H); ctx.lineTo(-90, H); ctx.fill(); ctx.restore();
  }
  // road surface
  const far = P(1.12), near = { y: H, s: (H - vpY) / (g.hitY - vpY) };
  ctx.beginPath(); ctx.moveTo(X(0, far.s), far.y); ctx.lineTo(X(g.lanes, far.s), far.y); ctx.lineTo(X(g.lanes, near.s), near.y); ctx.lineTo(X(0, near.s), near.y); ctx.closePath();
  const road = ctx.createLinearGradient(0, far.y, 0, H); road.addColorStop(0, 'rgba(10,10,22,0.2)'); road.addColorStop(0.6, 'rgba(14,12,30,0.92)'); road.addColorStop(1, 'rgba(6,6,14,0.98)');
  ctx.fillStyle = road; ctx.fill();
  // held-lane light on the road
  for (let l = 0; l < g.lanes; l++) if (gm.pressed[l]) {
    const a = P(0.7);
    ctx.beginPath(); ctx.moveTo(X(l, a.s), a.y); ctx.lineTo(X(l + 1, a.s), a.y); ctx.lineTo(X(l + 1, 1), g.hitY); ctx.lineTo(X(l, 1), g.hitY); ctx.closePath();
    const lg = ctx.createLinearGradient(0, a.y, 0, g.hitY); lg.addColorStop(0, 'rgba(0,0,0,0)'); lg.addColorStop(1, hexA(C[l], 0.35)); ctx.fillStyle = lg; ctx.fill();
  }
  // rails and lane lines
  for (let i = 0; i <= g.lanes; i++) {
    const edge = i === 0 || i === g.lanes;
    ctx.strokeStyle = edge ? hexA(C[i === 0 ? 0 : g.lanes - 1], 0.8) : 'rgba(255,255,255,0.10)'; ctx.lineWidth = edge ? 3 : 1;
    if (edge) { ctx.save(); ctx.shadowColor = C[i === 0 ? 0 : g.lanes - 1]; ctx.shadowBlur = 12; }
    ctx.beginPath(); ctx.moveTo(X(i, far.s), far.y); ctx.lineTo(X(i, near.s), near.y); ctx.stroke();
    if (edge) ctx.restore();
  }
  // beat bars rushing toward you
  if (gm.period && gm.state !== 'countin') {
    const b0 = Math.ceil((now - gm.phase) / gm.period), b1 = Math.floor((now + A * 1.1 - gm.phase) / gm.period);
    for (let b = b0; b <= b1; b++) { const q = P((gm.phase + b * gm.period - now) / A); ctx.fillStyle = `rgba(255,255,255,${(b % 4 === 0 ? 0.16 : 0.05) * Math.min(1, q.s * 1.5)})`; ctx.fillRect(X(0, q.s), q.y, X(g.lanes, q.s) - X(0, q.s), Math.max(1, (b % 4 === 0 ? 3 : 1.5) * q.s)); }
  }
  // pads: 3D discs
  for (let l = 0; l < g.lanes; l++) {
    const x = X(l + 0.5, 1), held = gm.pressed[l], rx = g.padR * (1 + 0.05 * beat), ry = rx * 0.42, press = held ? 3 : 0;
    ctx.fillStyle = shade(C[l], -0.65); ctx.beginPath(); ctx.ellipse(x, g.hitY + 8, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    const tg = ctx.createLinearGradient(0, g.hitY - ry, 0, g.hitY + ry); tg.addColorStop(0, held ? shade(C[l], 0.3) : 'rgba(255,255,255,0.18)'); tg.addColorStop(1, held ? C[l] : 'rgba(255,255,255,0.04)');
    ctx.fillStyle = tg; ctx.beginPath(); ctx.ellipse(x, g.hitY + press, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.shadowColor = C[l]; ctx.shadowBlur = held ? 28 : 8 + 10 * beat; ctx.strokeStyle = C[l]; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, g.hitY + press, rx, ry, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }
  // gems
  const vis = visibleNotes(gm, now, A);
  for (let i = vis.length - 1; i >= 0; i--) {
    const n = vis[i], tt = gm.noteTime(n), c = C[n.lane];
    if (n.len) {
      const za = n.state === 1 ? 0 : Math.max(-0.05, (tt - now) / A), zb = Math.min(1.1, (tt + n.len - now) / A);
      if (zb > za) {
        const a = P(za), b = P(zb), w = 0.17;
        ctx.beginPath(); ctx.moveTo(X(n.lane + 0.5 - w, a.s), a.y); ctx.lineTo(X(n.lane + 0.5 + w, a.s), a.y); ctx.lineTo(X(n.lane + 0.5 + w, b.s), b.y); ctx.lineTo(X(n.lane + 0.5 - w, b.s), b.y); ctx.closePath();
        const tg = ctx.createLinearGradient(0, b.y, 0, a.y); tg.addColorStop(0, hexA(c, 0.25)); tg.addColorStop(1, hexA(c, n.state === 1 ? 0.95 : 0.7));
        ctx.save(); ctx.shadowColor = c; ctx.shadowBlur = 14; ctx.fillStyle = tg; ctx.fill(); ctx.restore();
      }
      if (n.state === 1) continue;
    }
    const z = (tt - now) / A; if (z < -0.12) continue;
    const q = P(z), x = X(n.lane + 0.5, q.s), r = g.padR * 0.8 * q.s, lift = r * 0.55;
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.ellipse(x, q.y, r * 0.95, r * 0.35, 0, 0, Math.PI * 2); ctx.fill();
    // a faceted gem: body, top facet, rim light
    const cy = q.y - lift;
    const body = ctx.createLinearGradient(0, cy - r, 0, cy + r * 0.6); body.addColorStop(0, shade(c, 0.45)); body.addColorStop(0.5, c); body.addColorStop(1, shade(c, -0.55));
    ctx.save(); ctx.shadowColor = c; ctx.shadowBlur = 18 * q.s;
    ctx.fillStyle = body; ctx.beginPath(); ctx.moveTo(x, cy - r); ctx.lineTo(x + r, cy - r * 0.15); ctx.lineTo(x + r * 0.6, cy + r * 0.55); ctx.lineTo(x - r * 0.6, cy + r * 0.55); ctx.lineTo(x - r, cy - r * 0.15); ctx.closePath(); ctx.fill(); ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.moveTo(x, cy - r); ctx.lineTo(x + r * 0.5, cy - r * 0.15); ctx.lineTo(x, cy + r * 0.1); ctx.lineTo(x - r * 0.5, cy - r * 0.15); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x - r, cy - r * 0.15); ctx.lineTo(x + r, cy - r * 0.15); ctx.stroke();
  }
  const pn = stepFx(gm);
  for (const rg of gm.rings) { const k = (pn - rg.at) / 380, x = X(rg.lane + 0.5, 1); ctx.globalAlpha = 1 - k; ctx.lineWidth = 3; ctx.strokeStyle = rg.j === 'perfect' ? '#fff' : C[rg.lane]; ctx.beginPath(); ctx.ellipse(x, g.hitY, g.padR * (1 + k), g.padR * 0.42 * (1 + k), 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = hexA(C[rg.lane], 0.35 * (1 - k)); ctx.fillRect(x - g.laneW * 0.35, g.hitY - 160 * (1 - k * 0.3), g.laneW * 0.7, 160 * (1 - k * 0.3)); }
  for (const f of gm.fx) { ctx.globalAlpha = Math.max(0, f.life); ctx.fillStyle = C[f.lane] || '#fff'; ctx.fillRect(X(f.lane + 0.5, 1) + f.x * 1.2, g.hitY + f.y * 1.4 - 10, 3, 3); }
  ctx.globalAlpha = 1;
  texts(ctx, g, gm, now, '"Chakra Petch", sans-serif');
}

/* ---------------- lcd (pocket MP3 player) ---------------- */
function drawLcd(ctx, g, gm, now, C, ink) {
  const A = gm.cfg.approach, { beat } = pulse(gm, now), W = g.W, H = g.H;
  const px = Math.max(3, Math.round(W / 100));          // one LCD pixel
  const snap = v => Math.round(v / px) * px;
  const yAt = dt => g.hitY - (dt / A) * (g.hitY - g.topY);
  // ghost pixels: the unlit LCD grid
  ctx.fillStyle = hexA(ink, 0.05);
  for (let y = snap(g.topY - 30); y < H; y += px * 2) for (let x = snap(g.left); x < g.left + g.laneW * g.lanes; x += px * 2) ctx.fillRect(x, y, px - 1, px - 1);
  const lit = a => hexA(ink, a);
  // lane frame
  for (let i = 0; i <= g.lanes; i++) { ctx.fillStyle = lit(i === 0 || i === g.lanes ? 0.7 : 0.18); ctx.fillRect(snap(g.left + g.laneW * i) - (i === g.lanes ? px : 0), snap(g.topY - 30), px, H); }
  if (gm.period && gm.state !== 'countin') {
    const b0 = Math.ceil((now - gm.phase) / gm.period), b1 = Math.floor((now + A - gm.phase) / gm.period);
    for (let b = b0; b <= b1; b++) { const y = snap(yAt(gm.phase + b * gm.period - now)); if (b % 4) continue; for (let x = snap(g.left); x < g.left + g.laneW * g.lanes; x += px * 3) { ctx.fillStyle = lit(0.25); ctx.fillRect(x, y, px, px); } }
  }
  // pads: bracket targets
  for (let l = 0; l < g.lanes; l++) {
    const x = snap(laneCx(g, l)), y = snap(g.hitY), s = snap(g.padR * 0.9 + (beat > 0.7 ? px : 0)), held = gm.pressed[l];
    ctx.fillStyle = lit(held ? 1 : 0.75);
    const arm = px * 3;
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { ctx.fillRect(x + dx * s - (dx > 0 ? px : 0), y + dy * s - (dy > 0 ? px : 0), px, -dy * arm); ctx.fillRect(x + dx * s - (dx > 0 ? px : 0), y + dy * s - (dy > 0 ? px : 0), -dx * arm, px); }
    if (held) { ctx.fillStyle = lit(0.25); ctx.fillRect(x - s + px, y - s + px, s * 2 - px * 2, s * 2 - px * 2); }
  }
  // notes: chunky blocks, one ink colour; lanes told apart by shape
  const vis = visibleNotes(gm, now, A);
  for (const n of vis) {
    const tt = gm.noteTime(n), x = snap(laneCx(g, n.lane)), s = snap(g.padR * 0.62);
    if (n.len) {
      const y1 = n.state === 1 ? g.hitY : yAt(tt - now), y2 = Math.max(g.topY - 30, yAt(tt + n.len - now));
      for (let y = snap(y2); y < y1; y += px * 2) { ctx.fillStyle = lit(n.state === 1 ? 0.9 : 0.6); ctx.fillRect(x - px * 2, y, px * 4, px); }
      if (n.state === 1) continue;
    }
    const y = snap(yAt(tt - now));
    ctx.fillStyle = lit(1);
    ctx.fillRect(x - s, y - s * 0.5, s * 2, s);
    ctx.fillStyle = shade(ink, -0.85); ctx.fillRect(x - s + px, y - s * 0.5 + px, s * 2 - px * 2, s - px * 2);
    ctx.fillStyle = lit(0.5); ctx.fillRect(x - s + px * 2, y - s * 0.5 + px * 2, s * 2 - px * 4, s - px * 4);
    ctx.fillStyle = lit(1); for (let k = 0; k <= n.lane; k++) ctx.fillRect(x - (n.lane * px * 1.5) + k * px * 3 - px / 2, y - px / 2, px, px);
  }
  const pn = stepFx(gm);
  for (const rg of gm.rings) { const k = (pn - rg.at) / 380, x = snap(laneCx(g, rg.lane)), s = snap(g.padR * (1 + k)); ctx.fillStyle = lit(1 - k); ctx.fillRect(x - s, snap(g.hitY) - s, s * 2, px); ctx.fillRect(x - s, snap(g.hitY) + s, s * 2, px); ctx.fillRect(x - s, snap(g.hitY) - s, px, s * 2); ctx.fillRect(x + s, snap(g.hitY) - s, px, s * 2 + px); }
  for (const f of gm.fx) { ctx.fillStyle = lit(Math.max(0, f.life)); ctx.fillRect(snap(laneCx(g, f.lane) + f.x * 1.5), snap(g.hitY + f.y * 1.5), px, px); }
  texts(ctx, g, gm, now, '"VT323", monospace', ink);
}

function draw(ctx, W, H, gm, now, theme, skin) {
  const g = geom(W, H, gm.lanes);
  ctx.clearRect(0, 0, W, H);
  const C = theme.colors.slice(0, gm.lanes);
  if (skin === 'depth') drawDepth(ctx, g, gm, now, C);
  else if (skin === 'lcd') drawLcd(ctx, g, gm, now, C, theme.ink);
  else drawGlow(ctx, g, gm, now, C);
}
window.LLRender = { draw, geom };
})();
