const Kit = require('./kit'); const L = 12;
const BR = 0, WB = 1, CO = 2, PL = 3, ST = 4, WD = 5, AS = 6, ME = 7, MO = 8;
// tints: 0 as photographed, 1 dark paint, 2 colour of the world (paint), 3 moss creeps up, 4 accent paint, 5 blackened metal, 6 glass, 7 pale
const floor = (k, w, o) => { k.quad([-w, 0, 0], [0, 0, L], [2 * w, 0, 0], { cell: 1.1, ...o }); };
const pipe = (k, x, y, r = .07, o = {}) => { k.cyl([x, y, 0], [x, y, L], r, 7, { L: ME, tint: 5, rough: .35, ...o }); for (let z = 1.5; z < L; z += 3) k.box(x, y - r * 1.3, z, r * 2.7, r * 2.6, .1, { L: ME, tint: 5 }); };
const crate = (k, x, y, z, s) => { k.box(x, y, z, s, s, s, { L: WD, bev: .03, uv: 1.1 }); for (const e of [-1, 1]) { k.box(x + e * (s / 2 - .05), y, z - s / 2 - .015, .1, s, .04, { L: WD, tint: 1 }); k.box(x, y + (e > 0 ? s - .1 : 0), z - s / 2 - .015, s, .1, .04, { L: WD, tint: 1 }); } };
const drum = (k, x, z, y = 0) => { k.cyl([x, y, z], [x, y + .92, z], .3, 12, { L: ME, tint: k.pick(2, 4, 5), rough: .4, cap: 1 }); for (const h of [.02, .3, .6, .88]) k.cyl([x, y + h, z], [x, y + h + .04, z], .325, 12, { L: ME, tint: 5 }); };

function alley(v) {
  const k = new Kit(11 + v * 77), W = 5.2;
  floor(k, W, { L: AS, wet: 1, rough: .5, uv: 3.2 });
  for (const s of [-1, 1]) { // pavement and kerb
    k.box(s * (W - .55), 0, 6, 1.1, .16, L, { L: CO, bev: .03, wet: .55, skip: 'zZy', uv: 2.4, cell: 1 });
    const wall = s * W, m = (v + (s > 0)) % 2 ? BR : WB, H = 15;
    // facade built round its windows
    const cols = [2.0, 6.0, 10.0], ww = 1.35, wh = 2.1, sill = [1.35, 5.3, 9.3], F = (y0, y1, z0, z1) => { if (y1 - y0 > .01 && z1 - z0 > .01) s > 0 ? k.quad([wall, y0, z0], [0, 0, z1 - z0], [0, y1 - y0, 0], { L: m, tint: 3 }) : k.quad([wall, y0, z0], [0, y1 - y0, 0], [0, 0, z1 - z0], { L: m, tint: 3 }); };
    let y = 0; for (const b of sill) { F(y, b, 0, L); let z = 0; for (const c of cols) { F(b, b + wh, z, c - ww / 2); z = c + ww / 2; } F(b, b + wh, z, L); y = b + wh; } F(y, H, 0, L);
    sill.forEach((b, fl) => cols.forEach((c, ci) => {
      const dep = .28, x1 = wall + s * dep, lit = k.r() < (fl ? .42 : .25), door = fl === 0 && ci === (v ? 0 : 1);
      // reveals, sill, lintel
      k.box(wall + s * dep / 2, b - .001, c - ww / 2 - .001, dep, wh, .004, { L: m, tint: 1, skip: 'xXyYz' }); k.box(wall + s * dep / 2, b, c + ww / 2, dep, wh, .004, { L: m, tint: 1, skip: 'xXyYZ' });
      k.box(wall - s * .03, b - .16, c, .3, .16, ww + .3, { L: CO, bev: .02, tint: 7 }); k.box(wall - s * .01, b + wh, c, .2, .3, ww + .4, { L: CO, bev: .02, tint: 7 });
      const g = { L: PL, tint: 6, rough: .08, em: lit ? k.r(.35, .8) : 0, fit: 1 };
      s > 0 ? k.quad([x1, b, c - ww / 2], [0, 0, ww], [0, wh, 0], g) : k.quad([x1, b, c - ww / 2], [0, wh, 0], [0, 0, ww], g);
      for (const q of [-1, 0, 1]) k.box(x1 - s * .04, b, c + q * (ww / 2 - .03), .07, wh, .07, { L: WD, tint: 1 }); for (const q of [0, .55, .97]) k.box(x1 - s * .04, b + q * wh, c, .07, .07, ww, { L: WD, tint: 1 });
      if (lit) { k.lamp(wall - s * .35, b + wh * .5, c, 1.1, 0); if (fl < 2) k.sheet([wall, b + wh, c - ww / 2], [wall, b + wh, c + ww / 2], [wall - s * 2.6, b - 1.5, c + ww * .9], [wall - s * 2.6, b - 1.5, c - ww * .9], .28, 1, 0); }
      if (!lit && k.r() < .4) { k.box(wall - s * .32, b, c, .6, .5, .8, { L: ME, bev: .03, tint: 7 }); k.cyl([wall - s * .63, b + .25, c], [wall - s * .6, b + .25, c], .18, 10, { L: ME, tint: 5, cap: 1 }); }
    }));
    for (const yy of [4.35, 8.4, 12.6]) { k.box(wall - s * .1, yy, 6, .24, .2, L, { L: CO, bev: .04, tint: 7, skip: 'zZ' }); k.box(wall - s * .05, yy - .14, 6, .12, .14, L, { L: CO, tint: 7, skip: 'zZ' }); }
    k.cyl([wall - s * .14, .16, s > 0 ? 4 : 8], [wall - s * .14, 14, s > 0 ? 4 : 8], .075, 8, { L: ME, tint: 5 }); for (let q = 1; q < 13; q += 2.4) k.box(wall - s * .12, q, s > 0 ? 4 : 8, .2, .08, .24, { L: ME, tint: 5 });
  }
  // fire escape on one side
  const s = v ? -1 : 1, X = s * (W - .62);
  for (const y of [4.6, 8.7]) {
    k.box(X, y, 6, 1.15, .06, 5.4, { L: ME, tint: 5, uv: .9 }); for (const z of [3.4, 4.7, 6, 7.3, 8.6]) k.box(X - s * .55, y, z, .045, 1.05, .045, { L: ME, tint: 5 });
    for (const q of [.5, 1.02]) k.box(X - s * .55, y + q, 6, .045, .045, 5.3, { L: ME, tint: 5 }); for (const z of [3.4, 8.6]) { k.box(X, y + 1.02, z, 1.1, .045, .045, { L: ME, tint: 5 }); k.cyl([X + s * .6, y - 1, z], [X - s * .5, y, z], .03, 5, { L: ME, tint: 5 }); }
  }
  for (let i = 0; i < 11; i++) k.box(X - s * .1, 4.75 + i * .36, 4 + i * .36, .62, .05, .28, { L: ME, tint: 5 }); for (const q of [-.42, .22]) k.cyl([X + q * s, 4.66, 3.9], [X + q * s, 8.6, 7.85], .035, 5, { L: ME, tint: 5 });
  // blade sign, lit in the accent colour
  const sy = 5.0, sz = v ? 9.6 : 1.1, sx = -s * (W - .75); k.box(sx, sy, sz, 1.1, 3.1, .26, { L: ME, tint: 5, bev: .04 });
  for (const f of [-1, 1]) for (let i = 0; i < 4; i++) { const z = sz + f * .145, y = sy + .22 + i * .72; const g = k.pick(0, 1, 2, 3); const B = (x, yy, w, h) => k.box(sx + x, y + yy, z, w, h, .035, { L: PL, em: -1, skip: f > 0 ? 'z' : 'Z' }); if (g === 0) { B(-.25, 0, .09, .52); B(.25, 0, .09, .52); B(0, .43, .5, .09); } else if (g === 1) { B(0, 0, .6, .09); B(0, .22, .6, .09); B(0, .44, .6, .09); } else if (g === 2) { B(-.25, 0, .09, .52); B(.05, 0, .5, .09); B(.05, .43, .5, .09); } else { B(0, 0, .09, .52); B(0, .43, .6, .09); } }
  k.lamp(sx, sy + 1.4, sz - .8, 5, 1); k.lamp(sx, sy + 1.4, sz + .8, 5, 1); k.halo(sx, sy + 1.5, sz, 2.1, .3, 2);
  // hanging lamp over the road, wires
  const lz = v ? 3 : 8.5; k.cyl([-W, 7.0, lz], [0, 6.35, lz], .018, 4, { L: ME, tint: 5 }); k.cyl([0, 6.35, lz], [W, 7.0, lz], .018, 4, { L: ME, tint: 5 }); k.cyl([0, 6.35, lz], [0, 6.0, lz], .05, 6, { L: ME, tint: 5 }); k.cyl([0, 6.05, lz], [0, 5.8, lz], .08, 12, { L: ME, tint: 5, r2: .42 }); k.cyl([0, 5.78, lz], [0, 5.74, lz], .3, 12, { L: PL, em: 1, cap: 1 });
  k.lamp(0, 5.5, lz, 11, 0); k.cone(0, 5.75, lz, .32, 2.7, 5.7, .5, 1); k.halo(0, 5.7, lz, 1.2, .8, 1);
  for (let i = 0; i < 4; i++) { const z = 1 + i * 3.1, y = 10 + k.r(2); let p = [-W, y, z]; for (let j = 1; j <= 6; j++) { const t = j / 6, q = [-W + 2 * W * t, y - Math.sin(t * Math.PI) * 1.1, z + t * 1.3]; k.cyl(p, q, .02, 4, { L: ME, tint: 5, cell: 9 }); p = q; } }
  // things against the walls
  const q = -s; k.box(q * 4.55, .16, 5.6, 1.05, 1.15, 1.9, { L: ME, bev: .05, tint: 2 }); k.box(q * 4.5, 1.3, 5.6, 1.12, .07, 1.98, { L: ME, tint: 5 }); drum(k, s * 4.6, 10.6, .16); drum(k, s * 4.75, 9.85, .16); crate(k, s * 4.5, .16, 1.0, .85); crate(k, s * 4.62, 1.01, 1.02, .6); crate(k, q * 4.6, .16, 8.7, .7);
  k.box(q * 1.2, .005, 10.5, .8, .012, .8, { L: ME, tint: 5, uv: .8 });
  return k;
}
function metro(v) {
  const k = new Kit(301 + v * 91), W = 5.4, pts = [], H = 3.0, R = 5.4;
  floor(k, 3.4, { L: CO, wet: .7, rough: .4, uv: 2.6 });
  for (const s of [-1, 1]) {
    // platforms with a yellow lip
    k.box(s * 4.45, 0, 6, 2.0, .95, L, { L: PL, bev: .04, skip: 'yzZ', wet: .35, uv: 2.2, cell: 1 }); k.box(s * 3.52, .951, 6, .17, .012, L, { L: PL, tint: 4, skip: 'yzZ' });
    // rails
    k.box(s * .95, 0, 6, .16, .05, L, { L: ME, tint: 5, skip: 'yzZ' }); k.box(s * .95, .05, 6, .07, .12, L, { L: ME, rough: .15, tint: 7, skip: 'yzZ' });
    for (const z of [3, 9]) { k.box(s * 4.05, .95, z, .5, 3.35, .5, { L: ME, bev: .07, tint: 2 }); k.box(s * 4.05, .95, z, .72, .28, .72, { L: CO, bev: .05 }); k.box(s * 4.05, 4.1, z, .9, .22, .9, { L: ME, bev: .05, tint: 2 }); k.box(s * 4.05, 2.55, z - .27, .34, .2, .03, { L: PL, em: -.55 }); }
    k.box(s * 4.05, 4.3, 6, .34, .42, L, { L: ME, tint: 5, skip: 'zZ' });
    // bench, posters
    const b = v ? 6 : (s > 0 ? 6 : 0.9); if (b === 6) { k.box(s * 4.9, 1.35, b, .5, .08, 2.6, { L: WD, bev: .02 }); k.box(s * 5.12, 1.55, b, .07, .5, 2.6, { L: WD, bev: .02 }); for (const z of [-1, 1]) k.box(s * 4.9, .95, b + z, .42, .4, .08, { L: ME, tint: 5 }); }
    for (const z of [1.2, 6, 10.8]) { const e = k.r() < .5; k.box(s * 5.34, 2.05, z, .08, 1.5, 2.0, { L: ME, tint: 5 }); k.box(s * 5.29, 2.13, z, .02, 1.34, 1.84, { L: PL, tint: e ? 0 : 1, em: e ? (k.r() < .5 ? -.5 : .5) : 0, fit: 1 }); if (e) k.lamp(s * 4.9, 2.7, z, 1.6, 0); }
  }
  for (let z = .5; z < L; z += 1) k.box(0, .001, z, 2.7, .045, .3, { L: WD, tint: 1, uv: 1.2 });
  for (let i = 0; i <= 26; i++) { const a = Math.PI - i / 26 * Math.PI; pts.push([Math.cos(a) * R, H + Math.sin(a) * 3.1]); }
  const low = pts.length; const wall = [[-R, .9], [-R, 1.9], ...pts, [R, 1.9], [R, .9]];
  k.vault(wall, 0, L, { L: MO, uv: 1.9, rough: .25, cell: 1.2, tint: 0 });
  for (const z of [0, 3, 6, 9]) k.sweep(pts.map(([x, y]) => [x * .985, y * .99]), z + .001, -.16, z % 6 ? .3 : .55, { L: z % 6 ? ME : CO, tint: z % 6 ? 2 : 7 });
  // strip lights: two rows, one flickers in the shader through its own channel
  for (const s of [-1, 1]) for (const z of [1.5, 4.5, 7.5, 10.5]) { k.box(s * 2.0, 5.42, z, .34, .1, 2.0, { L: ME, tint: 7, bev: .02 }); k.box(s * 2.0, 5.38, z, .16, .05, 1.9, { L: PL, em: 1 }); k.lamp(s * 2.0, 5.1, z, 3.6, 0); k.sheet([s * 2 - .1, 5.4, z - .9], [s * 2 - .1, 5.4, z + .9], [s * 2 - 1.3, 1, z + 1.3], [s * 2 - 1.3, 1, z - 1.3], .13, 1, 1); k.sheet([s * 2 + .1, 5.4, z - .9], [s * 2 + .1, 5.4, z + .9], [s * 2 + 1.3, 1, z + 1.3], [s * 2 + 1.3, 1, z - 1.3], .13, 1, 1); }
  for (const x of [-.5, -.3, -.12, .2, .45]) k.cyl([x, 5.86 - Math.abs(x) * .1, 0], [x, 5.86 - Math.abs(x) * .1, L], .045 + .03 * (x === .2), 6, { L: ME, tint: 5 });
  for (let z = 1.5; z < L; z += 3) k.box(0, 5.74, z, 1.4, .05, .12, { L: ME, tint: 5 });
  // hanging sign across the track
  const z = v ? 7.6 : 1.8; k.box(0, 4.55, z, 2.6, .62, .16, { L: ME, tint: 5, bev: .03 }); for (const s of [-1, 1]) k.box(s * 1.1, 5.1, z, .05, .7, .05, { L: ME, tint: 5 }); k.box(0, 4.66, z - .09, 2.3, .4, .02, { L: PL, em: -.8 }); k.lamp(0, 4.6, z - .9, 3.5, 1); k.halo(0, 4.86, z - .2, 1.4, .35, 2);
  if (v) { crate(k, -4.8, .95, 9.9, .7); drum(k, 4.85, 1.6, .95); }
  return k;
}
function nave(v) {
  const k = new Kit(700 + v * 53), W = 6.2;
  floor(k, W, { L: ST, wet: .85, rough: .3, uv: 2.6, tint: 0 });
  for (const s of [-1, 1]) {
    for (const z of [0, 6]) { // clustered piers carrying the ribs
      const X = s * 4.75, zz = z + .001; k.box(X, 0, zz, 1.5, .5, 1.5, { L: ST, bev: .08, tint: 3 }); k.box(X, .5, zz, 1.25, .22, 1.25, { L: ST, bev: .06, tint: 3 });
      k.cyl([X, .7, zz], [X, 6.1, zz], .44, 14, { L: ST, tint: 3, cell: 1 }); for (const [a, b] of [[.45, .45], [-.45, .45], [.45, -.45], [-.45, -.45]]) k.cyl([X + a * .92, .7, zz + b * .92], [X + a * .92, 6.1, zz + b * .92], .13, 8, { L: ST, tint: 3, cell: 1.6 });
      k.cyl([X, 6.05, zz], [X, 6.55, zz], .5, 14, { L: ST, r2: .82 }); k.box(X, 6.5, zz, 1.6, .25, 1.6, { L: ST, bev: .06 });
    }
    // outer wall with tall windows
    const X = s * W, open = 1.15; for (const c of [3, 9]) {
      const Q = (y0, y1, z0, z1, o = {}) => s > 0 ? k.quad([X, y0, z0], [0, 0, z1 - z0], [0, y1 - y0, 0], { L: ST, tint: 3, ...o }) : k.quad([X, y0, z0], [0, y1 - y0, 0], [0, 0, z1 - z0], { L: ST, tint: 3, ...o });
      Q(0, 2.1, c - 3, c + 3); Q(2.1, 11, c - 3, c - open); Q(2.1, 11, c + open, c + 3); Q(8.9, 11, c - open, c + open);
      // pointed head: stepped stone
      for (let i = 0; i < 5; i++) { const y = 7.2 + i * .34, w = open * (1 - Math.cos(Math.asin(Math.min(1, (i + .5) / 5)))); if (w > .02) { k.box(X + s * .25, y, c - open + w / 2, .5, .35, w, { L: ST }); k.box(X + s * .25, y, c + open - w / 2, .5, .35, w, { L: ST }); } }
      for (const e of [-1, 1]) k.box(X + s * .28, 2.1, c + e * open, .56, 6.9, .1, { L: ST, bev: .02 }); k.box(X + s * .1, 1.95, c, .8, .18, 2 * open + .3, { L: ST, bev: .04, tint: 3 });
      for (const e of [-.38, .38]) k.box(X + s * .42, 2.1, c + e, .09, 6.6, .09, { L: ST }); for (const y of [3.6, 5.1, 6.6]) k.box(X + s * .42, y, c, .06, .06, 2 * open, { L: ME, tint: 5 });
      // glass glows towards the key light
      const g = { L: PL, em: s > 0 ? .5 : .22, cell: 9 }; s > 0 ? k.quad([X + .5, 2.1, c - open], [0, 0, 2 * open], [0, 6.8, 0], g) : k.quad([X - .5, 2.1, c - open], [0, 6.8, 0], [0, 0, 2 * open], g);
      if (s > 0) { k.lamp(X - .8, 5, c, 7, 0); for (const e of [-.76, 0, .76]) k.sheet([X, 8.3, c + e - .3], [X, 2.2, c + e - .3], [X - 8.2, -2.2, c + e - 2.3], [X - 8.2, 2.6, c + e - 2.3], .26, 0, 0), k.sheet([X, 8.3, c + e + .3], [X, 2.2, c + e + .3], [X - 8.2, -2.2, c + e - 1.7], [X - 8.2, 2.6, c + e - 1.7], .2, 0, 0); } else k.lamp(X + .8, 5, c, 2, 0);
    }
  }
  // ribs and vault
  const arc = n => { const p = []; for (let i = 0; i <= n; i++) { const t = i / n; const a = t * 1.12; p.push([-4.75 + (1 - Math.cos(a)) * 8.4, 6.7 + Math.sin(a) * 5.0]); } const e = p[p.length - 1][0], q = p.map(([x, y]) => [-4.75 + (x + 4.75) * 4.75 / (e + 4.75), y]); return [...q, ...q.slice(0, -1).reverse().map(([x, y]) => [-x, y])]; };
  for (const z of [0, 6]) k.sweep(arc(9), z + .001, .5, .62, { L: ST }); k.vault(arc(9).map(([x, y]) => [x * 1.02, y + .42]), 0, L, { L: PL, uv: 3, cell: 1.5, tint: 7 });
  for (const s of [-1, 1]) k.quad(s > 0 ? [4.7, 7, 0] : [-6.3, 7, 0], [0, 0, L], [1.6, 0, 0], { L: PL, tint: 1 });
  // side aisle roof seen from below + clerestory string course
  for (const s of [-1, 1]) k.box(s * 4.85, 6.72, 6, .5, .3, L, { L: ST, bev: .06, skip: 'zZ' });
  // braziers and broken stone
  for (const [s, z] of v ? [[-1, 3], [1, 9]] : [[-1, 9], [1, 3]]) { const x = s * 4.35; k.cyl([x, 0, z], [x, 1.05, z], .1, 8, { L: ME, tint: 5 }); k.cyl([x, 0, z], [x, .12, z], .34, 10, { L: ME, tint: 5, r2: .12 }); k.cyl([x, 1.02, z], [x, 1.36, z], .14, 12, { L: ME, tint: 5, r2: .42 }); k.cyl([x, 1.33, z], [x, 1.35, z], .36, 12, { L: PL, em: -1, cap: 1 }); k.lamp(x - s * .3, 1.9, z, 5, 1); k.halo(x, 1.65, z, 1.5, .7, 2); }
  for (let i = 0; i < 5; i++) { const s = k.pick(-1, 1), z = k.pick(1.8, 4.3, 7.8, 10.2) + k.r(-.3, .3), h = k.r(.25, .6); k.box(s * k.r(4.6, 5.5), 0, z, k.r(.5, .95), h, k.r(.4, .8), { L: ST, bev: .06, tint: 3 }); }
  return k;
}
function works(v) {
  const k = new Kit(1300 + v * 29), W = 5.6, H = 8.4;
  floor(k, W, { L: ME, wet: .75, rough: .4, uv: 2.4, tint: 5 });
  for (const s of [-1, 1]) {
    const X = s * W, Q = (y0, y1, o) => s > 0 ? k.quad([X, y0, 0], [0, 0, L], [0, y1 - y0, 0], o) : k.quad([X, y0, 0], [0, y1 - y0, 0], [0, 0, L], o);
    Q(0, 3.1, { L: CO, tint: 3 }); Q(3.1, H, { L: ME, tint: 2, uv: 2.4 });
    for (const z of [0, 4, 8]) { const x = X - s * .3, zz = z + .001; k.box(x, 0, zz, .1, H, .5, { L: ME, tint: 5 }); for (const e of [-1, 1]) k.box(x, 0, zz + e * .25, .5, H, .07, { L: ME, tint: 5, rough: .4 }); k.box(X - s * .5, 0, zz, .95, .4, .95, { L: CO, bev: .06 }); }
    // catwalk
    k.box(X - s * .75, 3.55, 6, 1.4, .08, L, { L: ME, tint: 5, uv: .8, skip: 'zZ' }); for (const q of [.55, 1.05]) k.cyl([X - s * 1.42, 3.6 + q, 0], [X - s * 1.42, 3.6 + q, L], .025, 5, { L: ME, tint: 4 }); for (let z = 1; z < L; z += 2) k.box(X - s * 1.42, 3.6, z, .05, 1.05, .05, { L: ME, tint: 4 });
    pipe(k, X - s * .28, 2.6, .16, { tint: 2 }); pipe(k, X - s * .2, 2.1, .08); pipe(k, X - s * .3, 7.4, .24, { tint: 7 });
    // furnace mouths
    for (const z of [2, 6, 10]) { if ((z / 2 + v + (s > 0)) % 2 === 0 || z === 6) { k.box(X - s * .12, .55, z, .3, 1.5, 1.7, { L: ME, tint: 5, bev: .05 }); k.box(X - s * .26, .75, z, .06, 1.05, 1.2, { L: PL, em: .95, fit: 1 }); for (const q of [-.4, -.13, .13, .4]) k.box(X - s * .32, .72, z + q, .07, 1.12, .07, { L: ME, tint: 5 }); k.lamp(X - s * .9, 1.2, z, 4.6, 0); k.halo(X - s * .5, 1.25, z, 1.25, .5, 1); } else { k.box(X - s * .3, .4, z, .5, 1.5, 1.2, { L: ME, tint: 2, bev: .05 }); k.box(X - s * .57, 1.35, z, .03, .28, .7, { L: PL, em: -.7 }); for (const q of [-.35, 0, .35]) k.cyl([X - s * .3, 1.9, z + q], [X - s * .3, 3.6, z + q], .06, 6, { L: ME, tint: 5 }); } }
  }
  // roof: beams, grating with light coming through
  for (const z of [0, 4, 8]) { k.box(0, H - .35, z + .001, 2 * W, .1, .5, { L: ME, tint: 5 }); k.box(0, H - .9, z + .001, 2 * W, .6, .09, { L: ME, tint: 5, uv: 1.2 }); k.box(0, H - .95, z + .001, 2 * W, .08, .4, { L: ME, tint: 5 }); }
  for (const s of [-1, 1]) k.box(s * 3.9, H, 6, 3.4, .1, L, { L: CO, skip: 'YzZ' }); for (let i = 0; i < 9; i++) k.box(-2 + i * .5, H, 6, .1, .14, L, { L: ME, tint: 5, skip: 'zZ', cell: 3 });
  for (const z of [2, 6, 10]) { for (const x of [-1.3, 0, 1.3]) k.sheet([x - .45, H, z - .9], [x + .45, H, z + .9], [x + .8, .1, z + 1.4], [x - .8, .1, z - 1.4], .34, 0, 0), k.sheet([x + .45, H, z - .9], [x - .45, H, z + .9], [x - .8, .1, z + 1.4], [x + .8, .1, z - 1.4], .3, 0, 0); k.lamp(0, H + .3, z, 10, 0); }
  // hoist rail, hook, valves
  k.box(0, H - 1.35, 6, .3, .34, L, { L: ME, tint: 4, skip: 'zZ' }); const hz = v ? 9.5 : 3.2; k.box(0, H - 1.95, hz, .7, .6, .9, { L: ME, tint: 4, bev: .06 }); k.cyl([0, H - 2, hz], [0, 5.2, hz], .03, 5, { L: ME, tint: 5 }); k.box(0, 4.95, hz, .26, .32, .14, { L: ME, tint: 5, bev: .03 });
  k.box(-1.9, H - 1.2, 7.7, .5, .24, .5, { L: ME, tint: 5 }); k.cyl([-1.9, H - 1.24, 7.7], [-1.9, H - 1.2, 7.7], .2, 10, { L: PL, em: -1, cap: 1 }); k.lamp(-1.9, H - 1.7, 7.7, 4, 1); k.halo(-1.9, H - 1.25, 7.7, .9, .6, 2);
  const s = v ? 1 : -1; drum(k, s * 4.5, 4.9); drum(k, s * 4.55, 7.2); crate(k, -s * 4.5, 0, 4.2, .9);
  for (const x of [-1.9, 1.9]) k.box(x, .004, 6, .1, .015, L, { L: PL, tint: 7, uv: .9, skip: 'yzZ' }); for (let z = 1; z < L; z += 2) k.box(0, .003, z, 1.4, .03, .9, { L: ME, tint: 5, uv: .8, bev: .01 });
  return k;
}
function bridge(v) {
  const k = new Kit(2100 + v * 37), W = 5.0;
  floor(k, W, { L: AS, wet: 1, rough: .5, uv: 3.2 }); for (const z of [1.5, 4.5, 7.5, 10.5]) k.box(0, .002, z, .16, .01, 1.5, { L: PL, tint: 7, skip: 'y', uv: .6 });
  for (const s of [-1, 1]) {
    k.box(s * 4.6, 0, 6, 1.0, .3, L, { L: CO, bev: .05, wet: .5, skip: 'yzZ', cell: 1 }); k.box(s * 5.35, -.8, 6, .5, 1.0, L, { L: ME, tint: 5, skip: 'zZ' });
    for (let z = .75; z < L; z += 1.5) k.box(s * 5.0, .3, z, .09, 1.05, .09, { L: ME, tint: 2 }); for (const y of [.55, .85, 1.3]) k.box(s * 5.0, y, 6, .06, y > 1 ? .1 : .05, L, { L: ME, tint: 2, skip: 'zZ' });
    // main cable swoops down to mid span; hangers
    let p = null; for (let i = 0; i <= 12; i++) { const z = i, t = (z - 6) / 6, y = 3.2 + 9.2 * t * t, q = [s * 5.35, y, z]; if (p) k.cyl(p, q, .13, 8, { L: ME, tint: 2, cell: 9 }); p = q; if (i % 1 === 0 && i > 0 && i < 12) k.cyl([s * 5.35, .1, z], [s * 5.35, y, z], .025, 4, { L: ME, tint: 5, cell: 3 }); }
    // tower legs with lattice
    for (const e of [-.55, .55]) k.box(s * 5.35, -1, .001 + e, .5, 14, .28, { L: ME, tint: 2, bev: .04 }); for (let y = 0; y < 12; y += 1.6) { k.cyl([s * 5.35, y, -.5], [s * 5.35, y + 1.6, .5], .05, 5, { L: ME, tint: 2 }); k.cyl([s * 5.35, y, .5], [s * 5.35, y + 1.6, -.5], .05, 5, { L: ME, tint: 2 }); }
    k.box(s * 5.0, .3, .001, 1.3, .8, 1.9, { L: CO, bev: .08, tint: 3 });
    const z = v ? 9 : 3; for (const zz of [z]) { k.cyl([s * 4.75, .3, zz], [s * 4.75, 4.6, zz], .07, 8, { L: ME, tint: 5 }); k.cyl([s * 4.75, 4.6, zz], [s * 3.6, 4.9, zz], .05, 6, { L: ME, tint: 5 }); k.box(s * 3.55, 4.8, zz, .7, .12, .26, { L: ME, tint: 5, bev: .02 }); k.box(s * 3.55, 4.77, zz, .55, .04, .2, { L: PL, em: 1 }); k.lamp(s * 3.55, 4.5, zz, 8, 0); k.cone(s * 3.55, 4.75, zz, .25, 2.1, 4.7, .42, 1); k.halo(s * 3.55, 4.75, zz, 1, .7, 1); }
  }
  for (const y of [6.6, 11.6]) { k.box(0, y, .001, 10.4, .7, .9, { L: ME, tint: 2, bev: .06 }); k.box(0, y - .06, .001, 10.2, .06, .3, { L: PL, em: y < 7 ? -1 : 0, tint: 5 }); } k.lamp(-2.5, 6.2, -.3, 4, 1); k.lamp(2.5, 6.2, -.3, 4, 1); k.lamp(-2.5, 6.2, .5, 4, 1); k.lamp(2.5, 6.2, .5, 4, 1);
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) k.cyl([s * (4.8 - i * .8), 7.3, 0], [s * (4.4 - i * .8), 11.6, 0], .05, 5, { L: ME, tint: 2 });
  // skyline on both sides, far below and beyond
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const x = s * k.r(15, 44), w = k.r(4, 8), h = k.r(8, 30), z = k.r(1, 11), y = -26; const o = { L: k.pick(CO, BR), tint: 1, cell: 12, uv: 5 }; k.box(x, y, z, w, 26 + h, k.r(3.5, 6), { ...o, skip: 'y' }); for (let j = 0; j < 26; j++) { const yy = -6 + k.r(h + 4); if (k.r() < .8) k.box(x - s * w / 2 - s * .03, yy, z + k.r(-1.6, 1.6), .05, .5, k.r(.3, 1.4), { L: PL, em: k.r() < .85 ? .7 : -.7, skip: 'yYzZ' + (s > 0 ? 'X' : 'x') }); if (k.r() < .55) k.box(x + k.r(-w / 2 + .8, w / 2 - .8), yy + .2, z - 3, k.r(.3, 1.3), .5, .05, { L: PL, em: k.r() < .85 ? .7 : -.7, skip: 'yYZxX' }); } }
  if (v) { crate(k, 4.4, .3, 6.5, .7); drum(k, -4.4, 5.4, .3); } else { k.box(-4.4, .3, 8.2, .6, .75, 1.4, { L: CO, bev: .08, tint: 4 }); }
  return k;
}
// gate that marks a new part of the song
function gate() {
  const k = new Kit(5), W = 6.4; for (const s of [-1, 1]) { k.box(s * 5.0, -1, 0, 2.2, 13, 1.6, { L: CO, bev: .12, tint: 1 }); k.box(s * 3.86, .4, 0, .06, 7.2, .5, { L: PL, em: -1 }); k.box(s * 3.8, 0, -.7, .3, 8, .22, { L: ME, tint: 5, bev: .04 }); k.box(s * 3.8, 0, .7, .3, 8, .22, { L: ME, tint: 5, bev: .04 }); k.box(s * 8.5, -1, 0, 5, 14, 1.2, { L: ME, tint: 5, uv: 2.4 }); }
  k.box(0, 7.6, 0, 9, 6, 1.6, { L: CO, bev: .12, tint: 1 }); k.box(0, 7.54, 0, 7.6, .06, .5, { L: PL, em: -1 }); for (let i = -3; i <= 3; i++) k.box(i * 1.05, 8.2, -.86, .7, .7, .1, { L: ME, tint: 4, bev: .03 }); k.halo(0, 7.5, -.4, 4.5, .4, 2); return k;
}
// things to dodge. slab blocks the left half (the game mirrors it for the right), beam leaves room underneath
function slab() {
  const k = new Kit(9); for (const x of [-5.0, -2.35, .32]) k.box(x, 0, 0, .3, 4.6, .42, { L: ME, tint: 5, bev: .05, rough: .3 });
  for (const y of [.12, 1.55, 3.0, 4.35]) k.box(-2.34, y, 0, 5.1, .2, .26, { L: ME, tint: 4, bev: .04 }); for (let i = 0; i < 11; i++) if (i !== 5) k.box(-4.66 + i * .465, .3, 0, .07, 4.1, .1, { L: ME, tint: 5, cell: 2 });
  k.box(.32, .1, -.24, .12, 4.4, .05, { L: PL, em: -1 }); for (const c of [-3.7, -1.05]) for (let i = 0; i < 2; i++) for (const e of [-1, 1]) for (let j = 0; j < 5; j++) k.box(c - .55 + i * .7 + j * .11, 2.27 + e * (.52 - j * .115), -.2, .15, .15, .08, { L: PL, em: -1, skip: 'Z' });
  return k;
}
function beam() {
  const k = new Kit(10); k.box(0, 1.28, 0, 11.4, 1.5, .5, { L: ME, tint: 5, bev: .07, rough: .3 }); k.box(0, 1.2, -.05, 11.2, .08, .4, { L: ME, tint: 4 }); k.box(0, 1.3, -.28, 11, .1, .05, { L: PL, em: -1 }); k.box(0, 2.62, -.28, 11, .06, .05, { L: PL, em: -1 });
  for (const c of [-3, 0, 3]) for (const y of [2.25, 1.85]) for (const e of [-1, 1]) for (let j = 0; j < 5; j++) k.box(c + e * (.52 - j * .115), y - .2 + (4 - j) * .07 - .02, -.29, .15, .1, .06, { L: PL, em: -1, skip: 'Z' });
  for (const s of [-1, 1]) { k.cyl([s * 2.6, 2.7, 0], [s * 2.6, 9, 0], .05, 6, { L: ME, tint: 5 }); k.box(s * 5.4, 0, 0, .5, 5, .7, { L: ME, tint: 5, bev: .06 }); } return k;
}
module.exports = { L, list: { alley0: alley(0), alley1: alley(1), metro0: metro(0), metro1: metro(1), nave0: nave(0), nave1: nave(1), works0: works(0), works1: works(1), bridge0: bridge(0), bridge1: bridge(1), gate: gate(), slab: slab(), beam: beam() },
  key: { alley: [.42, .72, .55], metro: null, nave: [.80, .56, .20], works: [.10, .97, .2], bridge: [.30, .30, .90], gate: null, slab: [.3, .7, -.6], beam: [.3, .5, -.8] } };
if (require.main === module) for (const [n, k] of Object.entries(module.exports.list)) console.log(n, 'verts', k.P.length / 3, 'tris', k.I.length / 3, 'lamps', k.lamps.length, 'glow', k.glow.length);
