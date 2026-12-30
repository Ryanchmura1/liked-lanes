/* TapTap: the place you ride through, drawn the way 1993 did it. Plain WebGL 2,
   no library. The picture is about 195 x 420 dots (Doom was 320 x 200) and the
   browser blows it up. Walls are flat, 64 dot textures, light comes in steps.
   One small buffer per song, about 14 draw calls a frame, no off-screen passes,
   and next to nothing is allocated while playing. */
(function () {
'use strict';
const L = 12, VIEW = 7, FAR = VIEW * L, DOOR = [2.5, 3.7];
// tile numbers in art/tiles.png
const X = { red: 0, tan: 1, slab: 2, conc: 3, sand: 4, wood: 5, tar: 6, rust: 7, tile: 8, tech: 9, comp: 10, grate: 11, lava: 12, slime: 13, skull: 14, flesh: 15, glass: 16, ice: 17, dune: 18, grass: 19, cob: 20, marb: 21, win: 22, neon: 23, fire: 24, lamp: 25, haz: 26, leaf: 27, door: 28, rug: 29, grid: 30, snow: 31 };
/* The places. w walls (one is picked per song), a accent wall, f path, g ground,
   c ceiling, p pillars, q liquid, lit lamp kind, sky [row, top, horizon, shapes],
   fog, tint [light colour], day: other skies and lights so two songs in one place still differ */
const ENV = {
  hell: { w: ['cob', 'skull', 'red'], a: 'skull', f: 'cob', g: 'cob', c: 'cob', p: 'skull', q: 'lava', lit: 'fire', door: 'door', sky: [0, 0x2a0406, 0xff5a1e, 0x3a0a08], fog: 0x3a0a06, tint: 0xffc49a, day: [[0x1a0212, 0xff3a5a, 0xffa0a0], [0x241200, 0xffb030, 0xffdc9a]] },
  base: { w: ['tech', 'slab', 'rust'], a: 'comp', f: 'grate', g: 'conc', c: 'slab', p: 'haz', q: 'slime', lit: 'lamp', door: 'haz', sky: [3, 0x04060c, 0x20405a, 0x9a4a30], fog: 0x0a1210, tint: 0xe6f0e0, day: [[0x0c0404, 0x7a2a18, 0xffd0b0], [0x02060c, 0x187a8a, 0xc0f0ff]] },
  city: { w: ['win', 'tan', 'red'], a: 'neon', f: 'tar', g: 'tar', c: 'conc', p: 'win', q: 'tar', lit: 'neon', door: 'rust', sky: [1, 0x0a0820, 0x8a2a6a, 0x0a0a18], fog: 0x140a24, tint: 0xd8d0ff, day: [[0x04101e, 0x2060a0, 0xc8e0ff], [0x1c0a10, 0xff7a3a, 0xffd8b8]] },
  church: { w: ['cob', 'sand', 'marb'], a: 'glass', f: 'rug', g: 'cob', c: 'cob', p: 'cob', q: 'cob', lit: 'fire', door: 'door', sky: [2, 0x10122a, 0x5a5a90, 0], fog: 0x0c0a16, tint: 0xe8d8c8, day: [[0x1c0c1c, 0xa04a5a, 0xffd0c0], [0x0a1a1e, 0x4a8a8a, 0xd0f0e8]] },
  ice: { w: ['ice', 'snow'], a: 'ice', f: 'snow', g: 'snow', c: 'ice', p: 'ice', q: 'ice', lit: 'none', door: 'ice', sky: [0, 0x1a3a6a, 0xbfe6ff, 0x7a9ac0], fog: 0x3a6a92, tint: 0xf0f8ff, day: [[0x0a0c30, 0x7a5ad0, 0xd8d0ff], [0x06262c, 0x3ad0a0, 0xd0ffe8]] },
  desert: { w: ['sand', 'tan'], a: 'sand', f: 'dune', g: 'dune', c: 'sand', p: 'sand', q: 'dune', lit: 'fire', door: 'door', sky: [0, 0x3a7ac0, 0xffd890, 0xb06a40], fog: 0xc08a50, tint: 0xfff0d0, day: [[0x3a1040, 0xff7040, 0xffc8a0], [0x060a24, 0x3a4a90, 0xb8c8ff]] },
  jungle: { w: ['leaf', 'cob', 'tan'], a: 'leaf', f: 'grass', g: 'grass', c: 'leaf', p: 'cob', q: 'slime', lit: 'fire', door: 'door', sky: [4, 0x2a6a8a, 0xd8f0a0, 0x1e4a20], fog: 0x24482a, tint: 0xf4ffd8, day: [[0x1a1c4a, 0xff9a6a, 0xffe0c0], [0x04141c, 0x1e6a5a, 0xb8ffd8]] },
  sewer: { w: ['red', 'tan', 'conc'], a: 'rust', f: 'conc', g: 'conc', c: 'red', p: 'rust', q: 'slime', lit: 'lamp', door: 'rust', sky: [2, 0x0a1a08, 0x7aa030, 0], fog: 0x0c1a08, tint: 0xe0f0b0, day: [[0x081418, 0x3a8a7a, 0xc0ffe0], [0x1a1404, 0xb09020, 0xfff0b0]] },
  metro: { w: ['tile', 'slab', 'tan'], a: 'haz', f: 'conc', g: 'conc', c: 'conc', p: 'tile', q: 'tar', lit: 'lamp', door: 'slab', sky: [1, 0x060c18, 0x3a5a7a, 0x060810], fog: 0x0a0c10, tint: 0xf4fbff, day: [[0x140c04, 0xc07a2a, 0xffe8c0], [0x04140c, 0x2a8a5a, 0xd8ffe8]] },
  orbit: { w: ['slab', 'comp', 'tech'], a: 'comp', f: 'grate', g: 'grate', c: 'slab', p: 'slab', q: 'none', lit: 'lamp', door: 'haz', sky: [3, 0x010108, 0x14204a, 0xe0843a], fog: 0x04060e, tint: 0xdcecff, day: [[0x08010c, 0x5a1a6a, 0xf0d0ff], [0x010808, 0x0a5a50, 0xc8fff0]] },
  crypt: { w: ['skull', 'cob', 'conc'], a: 'skull', f: 'cob', g: 'cob', c: 'cob', p: 'skull', q: 'slime', lit: 'fire', door: 'door', sky: [4, 0x080c1c, 0x4a6aa0, 0x080a14], fog: 0x070a14, tint: 0xb8c8f0, day: [[0x0a0410, 0x6a3a8a, 0xe0c0ff], [0x0a1008, 0x5a7a4a, 0xd8f0c0]] },
  meat: { w: ['flesh', 'skull'], a: 'flesh', f: 'flesh', g: 'flesh', c: 'flesh', p: 'skull', q: 'lava', lit: 'fire', door: 'flesh', sky: [2, 0x2a0410, 0xd04a4a, 0], fog: 0x2c060c, tint: 0xffd0c0, day: [[0x14042a, 0x9a3ad0, 0xf0c0ff], [0x1c1204, 0xd0902a, 0xffe8b0]] },
  grid: { w: ['grid', 'comp'], a: 'neon', f: 'grid', g: 'grid', c: 'grid', p: 'grid', q: 'grid', lit: 'neon', door: 'grid', sky: [0, 0x0a0420, 0xff3aa0, 0x1a0a40], fog: 0x12042a, tint: 0xffd8ff, day: [[0x02081e, 0x2ac0ff, 0xc8e8ff], [0x1e0808, 0xff9a2a, 0xffe0c0]] },
  manor: { w: ['wood', 'red', 'door'], a: 'glass', f: 'rug', g: 'wood', c: 'wood', p: 'wood', q: 'grass', lit: 'fire', door: 'door', sky: [4, 0x0a1230, 0x6a6aa8, 0x0a0c1a], fog: 0x0e0a10, tint: 0xffd8a8, day: [[0x20101c, 0xff8a5a, 0xffd8c0], [0x081c1c, 0x5aa08a, 0xe0ffe8]] },
  palace: { w: ['marb', 'slab', 'sand'], a: 'glass', f: 'rug', g: 'marb', c: 'slab', p: 'marb', q: 'ice', lit: 'fire', door: 'door', sky: [2, 0x3a6ac0, 0xf0e0f0, 0], fog: 0x50688a, tint: 0xfff8e8, day: [[0x4a2060, 0xffa090, 0xffd8d0], [0x0a1440, 0x6a7ad0, 0xd0d8ff]] },
};
const NAMES = Object.keys(ENV), KINDS = ['hall', 'pit', 'court', 'grand'], VAR = 3;
const rgb = (h, o, i) => { o[i] = (h >> 16 & 255) / 255; o[i + 1] = (h >> 8 & 255) / 255; o[i + 2] = (h & 255) / 255; };
const rng = s => { let a = s >>> 0 || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

/* ---- building with flat pieces: x across, y up, z along the ride ----
   each corner: x y z u v tile light mode (0 plain, 1 beat light, 2 flame, 3 flowing) */
class Kit {
  constructor() { this.v = []; }
  q(a, b, c, d, ua, ub, uc, ud, t, l, m = 0) { for (const [p, u] of [[a, ua], [b, ub], [c, uc], [a, ua], [c, uc], [d, ud]]) this.v.push(p[0], p[1], p[2], u[0], u[1], t, l, m); }
  // a wall along the ride at x; s dots scale (2 m to a tile)
  wx(x, z0, z1, y0, y1, t, l, m, s = 2) { const a = z0 / s, b = z1 / s, c = -y0 / s, d = -y1 / s; this.q([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], [a, c], [b, c], [b, d], [a, d], t, l, m); }
  wz(z, x0, x1, y0, y1, t, l, m, s = 2) { const a = x0 / s, b = x1 / s, c = -y0 / s, d = -y1 / s; this.q([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [a, c], [b, c], [b, d], [a, d], t, l, m); }
  // one tile fitted to the piece
  fit(z, x0, x1, y0, y1, t, l, m) { this.q([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 1], [1, 1], [1, 0], [0, 0], t, l, m); }
  fitx(x, z0, z1, y0, y1, t, l, m) { this.q([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], [0, 1], [1, 1], [1, 0], [0, 0], t, l, m); }
  fl(x0, x1, z0, z1, y, t, l, m, s = 2) { this.q([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [x0 / s, z0 / s], [x1 / s, z0 / s], [x1 / s, z1 / s], [x0 / s, z1 / s], t, l, m); }
  box(x0, x1, y0, y1, z0, z1, t, l, m, s) { this.wz(z0, x0, x1, y0, y1, t, l, m, s); if (x0 > 0) this.wx(x0, z0, z1, y0, y1, t, l * .72, m, s); if (x1 < 0) this.wx(x1, z0, z1, y0, y1, t, l * .72, m, s); if (y1 < 2) this.fl(x0, x1, z0, z1, y1, t, l * 1.15, m, s); if (y0 > 1.4) this.fl(x0, x1, z0, z1, y0, t, l * .5, m, s); }
  spike(x, z, r, y0, y1, t, l) { for (const [a, b, k] of [[[-r, -r], [r, -r], 1], [[-r, r], [-r, -r], .7], [[r, -r], [r, r], .7]]) this.q([x + a[0], y0, z + a[1]], [x + b[0], y0, z + b[1]], [x, y1, z], [x, y1, z], [0, 1], [r, 1], [r / 2, 0], [r / 2, 0], t, l * k); }
  fire(x, y, z, s = 1) { this.fit(z, x - .45 * s, x + .45 * s, y, y + 1.3 * s, X.fire, 1, 2); }
}
// the light a lamp gives off is painted on as brighter pieces around it, sector by sector
function lampAt(k, T, side, x, z, y) {
  if (T.lit === 'fire') { const b = .22; k.box(side * x - b, side * x + b, y - .9, y - .15, z - b, z + b, X.rust, .8); k.fire(side * x, y - .2, z, .8); }
  else if (T.lit === 'neon') k.fitx(side * (x + .02), z - .9, z + .9, y - .7, y + 1.1, X.neon, 1, 1);
  else if (T.lit === 'lamp') k.fitx(side * (x + .02), z - .7, z + .7, y - .4, y + .7, X.lamp, 1);
}
// small landmarks that belong to one place only
const PROP = {
  hell: (k, x, z, r) => { k.box(x - .5, x + .5, -3, 1.2 + r() * 2.2, z - .5, z + .5, X.skull, .8); k.fire(x, 1.2 + r() * .3, z - .55, 1.1); },
  base: (k, x, z, r) => { const h = 1 + (r() * 2 | 0) * .9; k.box(x - .7, x + .7, -3, h, z - .7, z + .7, r() < .5 ? X.haz : X.rust, .85); },
  city: (k, x, z, r) => { const h = 5 + r() * 9; k.box(x - 1.5, x + 1.5, -3, h, z - 1.6, z + 1.6, X.win, .9, 0, 2.6); if (r() < .6) k.fit(z - 1.68, x - .8, x + .8, 2.6, 4.2, X.neon, 1, 1); },
  church: (k, x, z) => { k.box(x - .4, x + .4, -3, 5.5, z - .4, z + .4, X.cob, .8); k.box(x - .65, x + .65, 5.5, 6, z - .65, z + .65, X.cob, .9); k.fire(x, 1.9, z - .5, .7); },
  ice: (k, x, z, r) => { k.spike(x, z, .8, -1, 2 + r() * 4, X.ice, 1); k.spike(x + .9 * Math.sign(x), z + .8, .5, -1, 1 + r() * 2, X.ice, .85); },
  desert: (k, x, z, r) => { if (r() < .5) { k.box(x - .45, x + .45, -1, 5, z - .45, z + .45, X.sand, 1); k.spike(x, z, .45, 5, 5.8, X.sand, 1.1); } else k.spike(x + 2 * Math.sign(x), z, 2.6, -1, 4.4, X.sand, 1); },
  jungle: (k, x, z, r) => { const h = 3 + r() * 2; k.box(x - .28, x + .28, -3, h, z - .28, z + .28, X.wood, .7); k.box(x - 1.3, x + 1.3, h, h + 1.6, z - 1.2, z + 1.2, X.leaf, 1); k.box(x - .8, x + .8, h + 1.6, h + 2.6, z - .8, z + .8, X.leaf, 1.15); },
  sewer: (k, x, z) => { k.box(x - .5, x + .5, -3, 9, z - .5, z + .5, X.rust, .8); k.box(x - .62, x + .62, 2.2, 2.6, z - .62, z + .62, X.haz, .9); },
  metro: (k, x, z) => { k.box(x - .4, x + .4, -3, 9, z - .4, z + .4, X.tile, .9); k.fit(z - .42, x - .4, x + .4, 2.2, 3, X.lamp, 1); },
  orbit: (k, x, z, r) => { const y = r() * 4; k.box(x - .7, x + .7, y - .7, y + .7, z - .7, z + .7, X.comp, .9); k.box(x - .1, x + .1, -6, 9, z - .1, z + .1, X.slab, .6); },
  crypt: (k, x, z, r) => { if (r() < .6) { k.box(x - .55, x + .55, -3, 1.3, z - .15, z + .15, X.conc, .85); k.box(x - .9, x + .9, -3, .25, z - .3, z + 1.6, X.cob, .8); } else { k.box(x - .35, x + .35, -3, 2.2, z - .35, z + .35, X.skull, .9); k.fire(x, 2.1, z, .9); } },
  meat: (k, x, z, r) => { k.spike(x, z, .7, -3, 2.5 + r() * 3, X.flesh, 1.05); k.spike(x - .7 * Math.sign(x), z + .9, .4, -3, 1.6, X.skull, 1); },
  grid: (k, x, z, r) => { const y = 1 + r() * 3.4, s = .6 + r() * .5; k.box(x - s, x + s, y - s, y + s, z - s, z + s, X.grid, 1, 1, s * 2); k.fl(x - s, x + s, z - s, z + s, .02, X.grid, 1, 1); },
  manor: (k, x, z, r) => { k.box(x - .3, x + .3, -3, 6, z - .3, z + .3, X.wood, .75); if (r() < .6) k.fire(x - .4 * Math.sign(x), 2, z - .3, .7); },
  palace: (k, x, z) => { k.box(x - .7, x + .7, -3, .5, z - .7, z + .7, X.slab, 1); k.box(x - .45, x + .45, .5, 6, z - .45, z + .45, X.marb, 1); k.box(x - .7, x + .7, 6, 6.6, z - .7, z + .7, X.slab, 1); },
};
const ROOM = {
  // close walls, a ceiling, niches and lamps
  hall(k, T, r, prop) {
    const W = 3.5, H = 4.6, w = X[T.wall];
    for (let i = 0; i < 3; i++) {
      const z0 = i * 4, z1 = z0 + 4, lit = (i + T.odd) % 3 === 1, b = lit ? 1 : .56;
      k.fl(-W - 1.4, W + 1.4, z0, z1, 0, X[T.f], b); k.fl(-W - 1.4, W + 1.4, z0, z1, H, X[T.c], b * .62);
      for (const s of [-1, 1]) {
        const c = r(); k.box(s > 0 ? W - .35 : -W - .6, s > 0 ? W + .6 : -W + .35, 0, H, z0, z0 + .7, X[T.p], b * .95);
        if (lit) { k.wx(s * W, z0 + .7, z1, 0, H, w, 1); lampAt(k, T, s, W - (T.lit === 'fire' ? .3 : .04), z0 + 2.3, 2.5); }
        else if (c < .5) { const D = W + 1.4; k.wx(s * D, z0 + .7, z1, 0, 3, X[T.a], .7); k.wx(s * W, z0 + .7, z1, 3, H, w, b); k.wz(z1, s > 0 ? W : -D, s > 0 ? D : -W, 0, 3, w, b * .7); }
        else k.wx(s * W, z0 + .7, z1, 0, H, w, b);
      }
    }
    if (T.lit === 'lamp') k.fl(-1.1, 1.1, 5, 7, H - .02, X.lamp, 1); else k.box(-W, W, H - .7, H, 0, .8, X[T.p], .7);
  },
  // a causeway over whatever this place has below
  pit(k, T, r, prop) {
    const W = 2.7, D = -2.4, F = 9.5, w = X[T.wall], q = T.q;
    if (q !== 'none') k.fl(-F - 3, F + 3, 0, L, D, X[q], .95, 3, 4);
    for (let i = 0; i < 3; i++) { const b = i === 1 ? 1 : .7; k.fl(-W, W, i * 4, i * 4 + 4, 0, X[T.f], b); for (const s of [-1, 1]) k.box(s > 0 ? W - .3 : -W, s > 0 ? W : -W + .3, 0, .35, i * 4 + 1, i * 4 + 3, X[T.p], b); }
    if (!T.open) for (const s of [-1, 1]) { const h = 5 + (r() * 3 | 0) * 1.5; k.wx(s * F, 0, 6, D, h, w, .55); k.wx(s * F, 6, L, D, h + 1.5, w, .7); }
    prop(k, 5.2, 3, r); prop(k, -5.2, 7 + r() * 2, r); if (r() < .6) prop(k, 7.6, 9, r); if (r() < .5) prop(k, -7.6, 2, r);
  },
  // open ground under the sky
  court(k, T, r, prop) {
    const F = 11, w = X[T.wall]; k.fl(-2.6, 2.6, 0, L, 0, X[T.f], 1); for (const s of [-1, 1]) { k.fl(s > 0 ? 2.6 : -F - 14, s > 0 ? F + 14 : -2.6, 0, L, -.02, X[T.g], .85); }
    if (T.fence) for (const s of [-1, 1]) for (let i = 0; i < 2; i++) { const h = 2 + (r() * 3 | 0) * .8; k.wx(s * 8.5, i * 6, i * 6 + 6, 0, h, w, .8); }
    prop(k, 4.6, 2.2, r); prop(k, -4.6, 5 + r() * 2, r); prop(k, 6.8, 8.6, r); prop(k, -7, 10, r);
  },
  // tall, with columns and something bright high up
  grand(k, T, r, prop) {
    const W = 5.4, H = 10, w = X[T.wall];
    for (let i = 0; i < 3; i++) { const b = i === 1 ? 1 : .6; k.fl(-2.4, 2.4, i * 4, i * 4 + 4, 0, X[T.f], b); for (const s of [-1, 1]) { k.fl(s > 0 ? 2.4 : -W, s > 0 ? W : -2.4, i * 4, i * 4 + 4, -.01, X[T.g], b * .9); k.wx(s * W, i * 4, i * 4 + 4, 0, H, w, b * .8); } }
    k.fl(-W, W, 0, L, H, X[T.c], .35); for (const s of [-1, 1]) { k.box(s > 0 ? 3.5 : -4.3, s > 0 ? 4.3 : -3.5, 0, H, 0, .8, X[T.p], .9); if (T.a === 'glass' || T.a === 'comp' || T.a === 'neon') k.fitx(s * (W - .03), 4.4, 7.6, 2.4, 7.4, X[T.a], 1, 1); else { k.wx(s * (W - .03), 4, 8, 2.5, 6.5, X[T.a], .95); lampAt(k, T, s, W - .3, 6, 2.2); } }
    k.box(-W, W, 7.4, 8.4, 0, .8, X[T.p], .65); if (T.lit === 'lamp') { k.box(-2, 2, 6.6, 6.8, 5, 7, X.slab, .7); k.fl(-1.8, 1.8, 5.1, 6.9, 6.58, X.lamp, 1); }
  },
};
function gate(k, T) { const w = X[T.wall], [a, h] = DOOR; k.wz(0, -26, -a, -4, 11, w, .75); k.wz(0, a, 26, -4, 11, w, .75); k.wz(0, -a, a, h, 11, w, .8); for (const s of [-1, 1]) { k.box(s > 0 ? a - .1 : -a - .5, s > 0 ? a + .5 : -a + .1, -4, h + .4, -.25, .6, X[T.p], 1); } k.wz(-.27, -a - .5, a + .5, h, h + .6, X[T.p], 1); k.fl(-a, a, -.2, .8, h, X[T.p], .4); }
function door(k, T) { const [a, h] = DOOR; k.fit(.3, -a, 0, 0, h, X[T.door], .95); k.fit(.3, 0, a, 0, h, X[T.door], .95); }

const VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=1) in vec2 aU; layout(location=2) in vec3 aM;
uniform vec4 uJ; uniform vec4 uC; uniform vec4 uO; uniform vec2 uB; out vec2 vU; out vec3 vL; flat out vec2 vT;
void main(){ float d = aP.z + uO.x; vec3 p = vec3(aP.x + uB.x*d*abs(d), aP.y + uO.y + uB.y*d*d, d); vec2 q = vec2(p.x - uC.x, p.y - uC.y); q = vec2(q.x*uC.w - q.y*uC.z, q.x*uC.z + q.y*uC.w);
  vU = aU; vT = aM.xz; vL = vec3(aM.y, d, abs(aP.x)); gl_Position = vec4(q.x*uJ.x, q.y*uJ.y + uJ.z*d, d*1.004 - .2, d); }`;
const FS = `#version 300 es
precision mediump float; precision mediump sampler2DArray; in vec2 vU; in vec3 vL; flat in vec2 vT; out vec4 o; uniform sampler2DArray uA; uniform vec4 uF, uTi; uniform vec4 uX; uniform vec3 uPt;
void main(){ vec2 u = vU; if (vT.y > 2.5) u += vec2(uX.y*.05, sin(uX.y*.6)*.08); else if (vT.y > 1.5) u.x = uX.z > .5 ? 1. - u.x : u.x; vec4 t = texture(uA, vec3(u, vT.x)); if (vT.y > 1.5 && vT.y < 2.5 && t.a < .5) discard;
  float d = vL.y, l = vL.x*uTi.w - d*uF.w*.55 + uPt.x*max(0., 1. - d*.055); l = max(l, .06); l = floor(l*14. + .5)/14.; float g = t.a*(vT.y > .5 && vT.y < 1.5 ? .55 + .6*uX.x : 1.); vec3 c = t.rgb*mix(uTi.rgb*l, vec3(1.), clamp(g, 0., 1.)); if (vT.y > .5 && vT.y < 1.5) c *= .8 + .45*uX.x;
  float f = clamp(d*uF.w*(1. - .55*g), 0., 1.); f = floor(f*f*12. + .5)/12.; o = vec4(mix(c, uF.rgb, f)*uX.w, 1.); }`;
const SV = `#version 300 es
precision highp float; layout(location=0) in vec2 aP; uniform vec4 uJ; out vec2 v; void main(){ v = vec2(aP.x/uJ.x, (aP.y - uJ.z)/uJ.y); gl_Position = vec4(aP, .9999, 1.); }`;
const SF = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D uS; uniform vec3 uZ, uH, uM; uniform vec4 uX, uF; uniform vec2 uR;
void main(){ float a = atan(v.x)*.42 + uR.y, y = clamp(1. - atan(v.y)*1.02, .008, .992); vec3 s = texture(uS, vec2(a, (uR.x + y)/5.)).rgb; vec3 c = mix(uZ, uH, s.r); if (s.b > .3) c += s.b*.7*step(s.g, .9)*1. ; if (s.g > .05) c = mix(c, uM*(.5 + s.g*.6) + (s.b > .5 ? vec3(.8,.65,.35) : vec3(0.)), .94); if (v.y < 0.) c = uF.rgb; o = vec4(c*uX.w, 1.); }`;
// the track and everything on it: corners already in screen space, colour, and a texture if there is one
const TV = `#version 300 es
precision highp float; layout(location=0) in vec4 aP; layout(location=1) in vec4 aC; layout(location=2) in vec3 aU; out vec4 vC; out vec3 vU; void main(){ vC = aC; vU = aU; gl_Position = aP; }`;
const TF = `#version 300 es
precision mediump float; precision mediump sampler2DArray; in vec4 vC; in vec3 vU; out vec4 o; uniform sampler2DArray uA; void main(){ vec3 c = vC.rgb; if (vU.z > -.5) c *= texture(uA, vU).rgb*2.; o = vec4(c*vC.a, vC.a); }`;

// the three key cards
const F3 = (...a) => new Float32Array(a), LANE = [F3(.93, .16, .12), F3(1, .78, .12), F3(.20, .47, 1)], WHITE = F3(1, 1, 1), GREY = F3(.30, .29, .28);
const SEG = 8, RIM = []; for (let i = 0; i <= SEG; i++) { const a = (i + .5) / SEG * Math.PI * 2; RIM.push([Math.cos(a), Math.sin(a)]); }
const FACE = []; for (let i = 0; i < SEG; i++) { const a = (i + 1) / SEG * Math.PI * 2; FACE.push([Math.cos(a), Math.sin(a)]); }
const FARC = new Uint8Array([0, 0, 1, 0, 1, 1]), RIGHT = new Uint8Array([0, 1, 1, 0, 1, 0]);
const ringOf = (r0, r1) => { const o = []; for (let i = 0; i < SEG; i++) { const p = RIM[i], q = RIM[i + 1], v = (a, r) => o.push(a[0] * r, 0, a[1] * r, 1, 0); v(p, r0); v(p, r1); v(q, r1); v(p, r0); v(q, r1); v(q, r0); } return new Float32Array(o); };
// eight-sided block: dark sides, a rim lit from the upper left, a bright top with a white bar
const puckOf = bar => { const o = [], R0 = .44, R1 = .33, h = .17, y1 = h * 1.35, v = (a, r, y, l, w = 0) => o.push(a[0] * r, y, a[1] * r, l, w); for (let i = 0; i < SEG; i++) { const p = RIM[i], q = RIM[i + 1], f = FACE[i]; if (f[1] > .2) continue; const l = .30 - f[0] * .10; v(p, R0, 0, l); v(q, R0, 0, l); v(q, R0, h, l); v(p, R0, 0, l); v(q, R0, h, l); v(p, R0, h, l); } for (let i = 0; i < SEG; i++) { const p = RIM[i], q = RIM[i + 1], f = FACE[i], l = .66 - f[0] * .16 + f[1] * .20; v(p, R0, h, l); v(q, R0, h, l); v(q, R1, y1, l); v(p, R0, h, l); v(q, R1, y1, l); v(p, R1, y1, l); v([0, 0], 0, y1, 1); v(p, R1, y1, 1); v(q, R1, y1, 1); } if (bar) for (const [x, z] of [[-.2, -.075], [.2, -.075], [.2, .075], [-.2, -.075], [.2, .075], [-.2, .075]]) o.push(x, h * 1.36, z, 1, 1); return new Float32Array(o); };
const PUCK = puckOf(true), PUCKD = puckOf(false), DISC = ringOf(0, .49), RIMR = ringOf(.40, .49), IN = ringOf(0, .40), DOT = ringOf(0, .12), OPEN = ringOf(.90, 1), CARD = new Float32Array([-1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, -1, 0, 0, 1, 0, 1, 1, 0, 1, 0, -1, 1, 0, 1, 0]);
const MAXV = 9000, TS = 11, PN = 120, NF = 10;

class World {
  constructor(canvas) {
    this.cv = canvas; const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance', desynchronized: false }); if (!gl) throw new Error('webgl2');
    canvas.style.imageRendering = 'pixelated';
    this.time = 0; this.fade = 1; this.hurt = 0; this.kick = 0; this.sway = 1; this.press = [0, 0, 0]; this.fl = [0, 0, 0]; this.J = new Float32Array(4); this.cam = new Float32Array(4); this.bend = new Float32Array(2); this.X = new Float32Array(4); this.light = new Float32Array(4); this.flash = 0; this.s = 0;
    this.buf = new Float32Array(MAXV * TS); this.n = 0; this.pt = new Float32Array(PN * 10); this.pi = 0; this.fxA = new Float32Array(NF * 3).fill(-99); this.fxI = 0; this.sections = [{ s: -1e9, kind: 'hall', e: .6 }];
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { this.init(); this.build(this.env || 'hell', this.seed || 1); this.lost = false; this.resize(); if (this.onback) this.onback(); });
  }
  async load(base = '') {
    const img = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = base + src; }); [this.iT, this.iS] = await Promise.all([img('art/tiles-32.png'), img('art/sky-32.png')]);
    this.init(); this.build('hell', 1); this.ready = true; this.resize();
  }
  init() {
    const gl = this.gl, prog = (v, f, names) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); } gl.linkProgram(p); const r = { p }; for (const n of names) r[n] = gl.getUniformLocation(p, n); return r; };
    this.pw = prog(VS, FS, ['uJ', 'uC', 'uO', 'uB', 'uA', 'uF', 'uTi', 'uX', 'uPt']); this.ps = prog(SV, SF, ['uJ', 'uS', 'uZ', 'uH', 'uM', 'uX', 'uF', 'uR']); this.pt_ = prog(TV, TF, ['uA']);
    const px = im => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); return x.getImageData(0, 0, im.width, im.height).data; };
    // tiles.png: colour on the left, what glows on the right
    { const d = px(this.iT), n = this.iT.height / 64, o = new Uint8Array(64 * 64 * 4 * n); for (let y = 0; y < 64 * n; y++) for (let x = 0; x < 64; x++) { const i = (y * 128 + x) * 4, j = (y * 64 + x) * 4; o[j] = d[i]; o[j + 1] = d[i + 1]; o[j + 2] = d[i + 2]; o[j + 3] = d[i + 256]; }
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 64, 64, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, o); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST); }
    { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 640, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px(this.iS).buffer)); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
    const vao = (b, list, st) => { const a = gl.createVertexArray(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b); list.forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, st * 4, o * 4); }); return a; };
    this.bw = gl.createBuffer(); this.vw = vao(this.bw, [[3, 0], [2, 3], [3, 5]], 8); this.bs = gl.createBuffer(); this.vs = vao(this.bs, [[2, 0]], 2); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); this.bt = gl.createBuffer(); this.vt = vao(this.bt, [[4, 0], [4, 4], [3, 8]], TS); gl.bufferData(gl.ARRAY_BUFFER, this.buf.byteLength, gl.DYNAMIC_DRAW); gl.bindVertexArray(null);
    gl.disable(gl.CULL_FACE); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthFunc(gl.LEQUAL); this.env = null;
  }
  // put one place together: four kinds of room, three versions of each, the gate and its door
  build(env, seed) {
    if (!ENV[env]) env = 'hell'; if (this.env === env && this.seed === seed) return; const E = ENV[env], r = rng(seed ^ 0x9e37), T = { ...E }, gl = this.gl; this.env = env; this.seed = seed;
    T.wall = E.w[r() * E.w.length | 0]; T.odd = r() * 3 | 0; T.fence = r() < .5 && env !== 'grid' && env !== 'orbit'; T.open = env === 'orbit' || env === 'city' || r() < .4; const day = [null, ...E.day][r() * 3 | 0];
    const all = [], parts = this.parts = {}; let at = 0; const put = (n, f) => { const k = new Kit(); f(k); const c = k.v.length / 8; parts[n] = [at, c]; at += c; all.push(k.v); };
    for (const kind of KINDS) for (let i = 0; i < VAR; i++) put(kind + i, k => ROOM[kind](k, T, r, PROP[env])); put('gate', k => gate(k, T)); put('door', k => door(k, T));
    const d = new Float32Array(at * 8); let o = 0; for (const v of all) { d.set(v, o); o += v.length; } gl.bindBuffer(gl.ARRAY_BUFFER, this.bw); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); this.verts = at;
    const c = this.col = { z: new Float32Array(3), h: new Float32Array(3), m: new Float32Array(3), f: new Float32Array(4), t: new Float32Array(4) }; rgb(day ? day[0] : E.sky[1], c.z, 0); rgb(day ? day[1] : E.sky[2], c.h, 0); rgb(E.sky[3], c.m, 0); rgb(E.fog, c.f, 0); rgb(day ? day[2] : E.tint, c.t, 0); if (day) for (let i = 0; i < 3; i++) c.f[i] = c.f[i] * .5 + (c.z[i] * .6 + c.h[i] * .25) * .5; c.f[3] = 1 / FAR; this.row = E.sky[0]; this.spin = r();
    this.at_ = KINDS.map(k => Array.from({ length: VAR }, (_, i) => parts[k + i]));
  }
  resize() {
    if (!this.ready) return; const w = this.w = this.cv.clientWidth || innerWidth, h = this.h = this.cv.clientHeight || innerHeight, wide = this.wide = w > h, dot = this.dot = Math.max(2, Math.round(Math.min(w, h) / 270)); const W = Math.ceil(w / dot), H = Math.ceil(h / dot); if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; } this.W = W; this.H = H;
    // the track: as wide as the screen on a phone held upright, never wider than thumbs reach
    const lw = Math.min(w / 3 * .965, wide ? 150 : 170), hit = h - Math.max(104, Math.min(170, h * (wide ? .2 : .165))), van = h * (wide ? .27 : .315), H_ = (hit - van) / lw, f = wide ? 2.6 : 3.2; this.geo = { lw, hit, left: w / 2 - lw * 1.5 };
    this.Tx = lw / w * 2; this.Ty = 1 - van / h * 2; this.Tz = (hit - van) / h * 2; this.Tw = lw / h * 2; this.Tf = f; this.zu = 1 / (H_ * 2.1 * f); const fx = wide ? 1.05 : 1.95; this.J[0] = fx; this.J[1] = fx * w / h; this.J[2] = this.Ty; this.J[3] = 0;
  }
  setSections(list) { this.sections = list; this.cur = null; }
  at(s) { let r = this.sections[0]; for (let i = 0; i < this.sections.length; i++) { if (this.sections[i].s <= s) r = this.sections[i]; else break; } return r; }
  // ---- the track is written into one buffer, back to front. Shapes are ready-made
  // lists of corners, so writing them is plain number work and leaves no litter ----
  // corners: across, up, along, light, white?   place: x, u, height; size sx sy sz
  stamp(M, x, u, y, sx, sy, sz, c, k, a) {
    const b = this.buf, m = M.length / 5; if (this.n + m > MAXV) return; let i = this.n * TS; this.n += m; const Tx = this.Tx, Ty = this.Ty, Tz = this.Tz, Tw = this.Tw, Tf = this.Tf, r = c[0], g = c[1], q = c[2];
    for (let o = 0, e = M.length; o < e; o += 5, i += TS) { const z = 1 + (u + M[o + 2] * sz) * Tf, l = M[o + 3] * k, w = M[o + 4] > .5; b[i] = (x + M[o] * sx) * Tx; b[i + 1] = Ty * z - Tz + (y + M[o + 1] * sy) * Tw; b[i + 2] = 0; b[i + 3] = z; b[i + 4] = w ? k : r * l; b[i + 5] = w ? k : g * l; b[i + 6] = w ? k : q * l; b[i + 7] = a; b[i + 8] = 0; b[i + 9] = 0; b[i + 10] = -1; }
  }
  // a flat piece lying on the track, from u0 to u1
  strip(x0, x1, u0, u1, y, c, k0, k1, a0, a1, t = -1, v0 = 0, v1 = 0) {
    if (u0 < -.29) u0 = -.29; if (this.n + 6 > MAXV) return; const b = this.buf, za = 1 + u0 * this.Tf, zb = 1 + u1 * this.Tf, Y = y * this.Tw, ya = this.Ty * za - this.Tz + Y, yb = this.Ty * zb - this.Tz + Y, Tx = this.Tx, r = c[0], g = c[1], q = c[2]; let i = this.n * TS; this.n += 6;
    for (let j = 0; j < 6; j++, i += TS) { const far = FARC[j] === 1, x = RIGHT[j] === 1 ? x1 : x0, k = far ? k1 : k0; b[i] = x * Tx; b[i + 1] = far ? yb : ya; b[i + 2] = 0; b[i + 3] = far ? zb : za; b[i + 4] = r * k; b[i + 5] = g * k; b[i + 6] = q * k; b[i + 7] = far ? a1 : a0; b[i + 8] = x; b[i + 9] = far ? v1 : v0; b[i + 10] = t; }
  }
  ring(x, u, M, y, c, k, a, s = 1) { this.stamp(M, x, u, y, s, 1, s * this.zu, c, k, a); }
  puck(x, u, y, s, c, dead) { this.stamp(dead ? PUCKD : PUCK, x, u, y, s, s, s * this.zu, c, dead ? .5 : 1, 1); }
  // a note was hit (big: a hold finished). lane 0..2
  hit(l, big, j) { const n = big ? 12 : j === 'perfect' ? 7 : 4; this.fl[l] = 1; this.kick = Math.min(1, this.kick + .4); this.flash = Math.max(this.flash, big ? .5 : .3); const i = this.fxI = (this.fxI + 1) % NF; this.fxA[i * 3] = l; this.fxA[i * 3 + 1] = this.time; this.fxA[i * 3 + 2] = big ? 1 : 0; for (let k = 0; k < n; k++) this.chip(l, big ? 1.35 : 1); }
  chip(l, v) { const i = this.pi = (this.pi + 1) % PN, p = this.pt, o = i * 10, a = .3 + Math.random() * 2.5, s = (1.4 + Math.random() * 3.2) * v; p[o] = l - 1 + Math.cos(a) * .25; p[o + 1] = .15; p[o + 2] = (Math.random() - .5) * .3; p[o + 3] = Math.cos(a) * s * .7; p[o + 4] = Math.sin(a) * s + .8; p[o + 5] = Math.random() * 1.5 - .5; p[o + 6] = this.time; p[o + 7] = .35 + Math.random() * .3; p[o + 8] = .025 + Math.random() * .045; p[o + 9] = Math.random() < .3 ? 3 : l; }
  spark(l) { this.chip(l, .8); this.chip(l, 1); }
  // S: { s, beat 0..1, energy, track: null or { n, notes, tb0, tb1, tb2, roll, press, show, hot } }
  ride(dt, S) {
    const t = this.time += dt, sec = this.at(S.s + 1.5), c = this.cam, b = this.bend, tr = S.track; this.cur = sec; this.s = S.s; this.kick *= Math.exp(-dt * 11); this.flash *= Math.exp(-dt * 8); this.hurt *= Math.exp(-dt * 5);
    b[0] = .0010 * Math.sin(S.s * .0091) + .0006 * Math.sin(S.s * .0213 + 1); b[1] = .0003 * Math.sin(S.s * .0067);
    // the walking bob of the old shooters, one step to a beat pair
    const w = this.sway, st = S.s / L * 6.28318; c[0] = Math.sin(st) * .10 * w; c[1] = 1.72 + Math.abs(Math.cos(st)) * .09 * w - this.kick * .02; const ro = -b[0] * 7 + Math.sin(st) * .004 * w; c[2] = Math.sin(ro); c[3] = Math.cos(ro);
    this.X[0] = S.beat; this.X[1] = t; this.X[2] = Math.floor(t * 7) % 2; this.X[3] = this.fade; const q = this.light, e = this.col.t; q[0] = e[0]; q[1] = e[1]; q[2] = e[2]; q[3] = (.80 + .22 * (sec.e || .6)) * (1 + .07 * S.beat); this.pf = this.flash + S.beat * .05;
    this.n = 0; if (tr) this.lay(tr, S.beat, dt);
  }
  lay(tr, beat, dt) {
    const Z = this.zu, sh = tr.show, t = this.time, back = 1.0;
    // the boards, darker toward the back, one per lane
    for (let l = 0; l < 3; l++) { const c = LANE[l]; this.press[l] += ((tr.press[l] ? 1 : 0) - this.press[l]) * (1 - Math.exp(-dt * (tr.press[l] ? 60 : 16))); this.fl[l] *= Math.exp(-dt * 9); const x0 = l - 1.5, x1 = l - .5, v = tr.roll * 2.2; for (let i = 0; i < 4; i++) { const u0 = -.29 + i * 1.29 / 4, u1 = u0 + 1.29 / 4, k0 = .30 - i * .035, k1 = k0 - .035; this.strip(x0, x1, u0, u1, 0, WHITE, k0, k1, sh * (i > 2 ? .85 : .88), sh * (i > 2 ? .45 : .88 - .0), X.grate, u0 * 9 + v, u1 * 9 + v); } const g = this.press[l] * .30 + this.fl[l] * .55; if (g > .02) this.strip(x0, x1, -.29, .55, .001, c, .9, .9, g * sh, 0); }
    // beat lines, heavier on the first beat of a bar
    if (tr.tb1 > .01) for (let u = tr.tb0, k = tr.tb2; u < 1; u += tr.tb1, k++) { const bar = k % 4 === 0, h = (bar ? .07 : .03) * Z; this.strip(-1.5, 1.5, u - h, u + h, .001, WHITE, bar ? .75 : .42, bar ? .6 : .34, sh * (1 - u * .6), sh * (1 - u * .6)); }
    for (let l = 0; l < 2; l++) this.strip(l - .5 - .012, l - .5 + .012, -.29, back, .002, WHITE, .5, .3, sh * .8, sh * .2);
    for (let q = -1; q < 2; q += 2) { const a = q * 1.5, b = q * 1.575, k = .55 + .45 * beat; this.strip(Math.min(a, b), Math.max(a, b), -.29, back, .003, WHITE, k * .8, k * .5, sh, sh * .3); }
    // where notes land
    for (let l = 0; l < 3; l++) { const c = LANE[l], p = this.press[l], f = this.fl[l]; this.ring(l - 1, 0, DISC, .003, GREY, .35, sh); this.ring(l - 1, 0, RIMR, .004, c, .62 + .38 * p + .15 * beat, sh); if (p > .1 || f > .1) this.ring(l - 1, 0, IN, .004, c, .9, Math.min(1, p * .45 + f * .6) * sh); else this.ring(l - 1, 0, DOT, .004, c, .5, sh); }
    for (let i = 0; i < tr.n; i++) { const n = tr.notes[i], x = n.l - 1, c = n.dead ? GREY : LANE[n.l]; if (n.u1 > n.u) { const a = n.u, z = Math.min(1.02, n.u1); this.strip(x - .23, x + .23, a, z, .004, c, n.on ? .55 : .34, n.on ? .55 : .34, sh, sh); this.strip(x - .15, x + .15, a, z, .005, c, n.on ? 1.25 : .85, n.on ? 1.25 : .7, sh, sh); if (!n.dead) { const g = .09, o = n.on ? (t * 1.4) % g : 0; let m = 0; for (let u = n.u1 - o; u > a && m < 14; u -= g, m++) if (u < 1) this.strip(x - .15, x + .15, u - .012, u, .006, WHITE, .9, .9, sh * .55, sh * .55); } } if (n.pair) this.strip(-1, 1, n.u - .07 * Z, n.u + .07 * Z, .05, WHITE, .8, .8, .5 * sh, .5 * sh); }
    for (let i = 0; i < tr.n; i++) { const n = tr.notes[i], s = Math.min(1, Math.max(.02, (1.03 - n.u) / .08)); this.puck(n.l - 1, n.u, n.on ? .02 + .02 * Math.sin(t * 40) : 0, s, n.dead ? GREY : LANE[n.l], n.dead); }
    // hits: a flat ring that opens, a column of light in three steps, and chips
    for (let i = 0; i < NF; i++) { const a = (t - this.fxA[i * 3 + 1]) / .32; if (a < 0 || a >= 1) continue; const l = this.fxA[i * 3], x = l - 1, g = this.fxA[i * 3 + 2], q = Math.floor(a * 5) / 5, r = .5 + q * (g ? .75 : .45); this.ring(x, 0, OPEN, .01, WHITE, 1, 1 - q, r + .1); const h = (g ? 2 : 1.3) * (1 - q), w = .34 * (1 - q); this.stamp(CARD, x, 0, 0, w, h, 1, LANE[l], 1.15, .35 * (1 - q)); this.stamp(CARD, x, 0, 0, w * .45, h * .8, 1, WHITE, 1, .5 * (1 - q)); }
    const p = this.pt; for (let i = 0; i < PN; i++) { const o = i * 10, a = t - p[o + 6], k = a / p[o + 7]; if (!(a >= 0) || k >= 1 || !p[o + 7]) continue; const s = p[o + 8] * (1 - k * .5), x = p[o] + p[o + 3] * a, y = Math.max(0, p[o + 1] + p[o + 4] * a - 5 * a * a), u = p[o + 2] * Z + p[o + 5] * a * Z, c = p[o + 9] > 2.5 ? WHITE : LANE[p[o + 9]]; this.stamp(CARD, x, u, y, s, s * 2, 1, c, 1.1, 1); }
  }
  draw() {
    if (this.lost) return; const gl = this.gl, P = this.pw, C = this.col, A = this.parts, S = this.s; let calls = 0, vs = 0; gl.viewport(0, 0, this.W, this.H); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    gl.useProgram(P.p); gl.bindVertexArray(this.vw); gl.uniform1i(P.uA, 0); gl.uniform4fv(P.uJ, this.J); gl.uniform4fv(P.uC, this.cam); gl.uniform2fv(P.uB, this.bend); gl.uniform4fv(P.uF, C.f); gl.uniform4fv(P.uTi, this.light); gl.uniform4fv(P.uX, this.X); gl.uniform3f(P.uPt, this.pf, 0, 0);
    const i0 = Math.floor((S - .5) / L); for (let i = i0; i <= i0 + VIEW; i++) { const q = this.at(i * L + L / 2), h = (Math.imul(i ^ 0x5bd1, 2654435761) >>> 0) % VAR, a = this.at_[q.k | 0][h]; gl.uniform4f(P.uO, i * L - S, 0, 0, 0); gl.drawArrays(gl.TRIANGLES, a[0], a[1]); calls++; vs += a[1]; }
    // doors slide up as you come near
    for (let i = 1; i < this.sections.length; i++) { const d = Math.round(this.sections[i].s / L) * L - S; if (d < -1 || d > FAR) continue; gl.uniform4f(P.uO, d, 0, 0, 0); gl.drawArrays(gl.TRIANGLES, A.gate[0], A.gate[1]); const up = Math.max(0, Math.min(1, (24 - d) / 14)); if (up < 1) { gl.uniform4f(P.uO, d, Math.round(up * 24) / 24 * DOOR[1], 0, 0); gl.drawArrays(gl.TRIANGLES, A.door[0], A.door[1]); calls++; } calls++; vs += A.gate[1]; }
    const K = this.ps; gl.useProgram(K.p); gl.bindVertexArray(this.vs); gl.uniform1i(K.uS, 1); gl.uniform4fv(K.uJ, this.J); gl.uniform3fv(K.uZ, C.z); gl.uniform3fv(K.uH, C.h); gl.uniform3fv(K.uM, C.m); gl.uniform4fv(K.uX, this.X); gl.uniform4fv(K.uF, C.f); gl.uniform2f(K.uR, this.row, this.spin + this.bend[0] * 60); gl.drawArrays(gl.TRIANGLES, 0, 3); calls++;
    if (this.n) { gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.useProgram(this.pt_.p); gl.uniform1i(this.pt_.uA, 0); gl.bindVertexArray(this.vt); gl.bindBuffer(gl.ARRAY_BUFFER, this.bt); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.buf, 0, this.n * TS); gl.drawArrays(gl.TRIANGLES, 0, this.n); calls++; vs += this.n; }
    this.calls = calls; this.tris = vs / 3;
  }
}
World.L = L; World.ENV = NAMES; World.KINDS = KINDS; window.TTWorld = World;
})();
