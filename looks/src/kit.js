// Real push buttons, the notes made to match them, and how a song is split into scenes.
import * as E from './engine.js';
export * from './engine.js';
const { T, V, C, U, std, phy, bas, glow, mesh, box, lathe, hitK, clamp, ctex, mergeGeometries } = E;
// a key cap: tapered, soft edges, dished top. seg: how fine
export function keycap(w, h, d = w, taper = .8, dish = .07, r = .16, seg = 4, ds = 10) {
  const g = E.box(w, h, d, r, seg), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / h + .5, k = 1 - (1 - taper) * Math.pow(clamp(y), 1.15); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals();
  const tw = (w - 2 * r) * taper, td = (d - 2 * r) * taper, t = new T.PlaneGeometry(tw, td, ds, ds).rotateX(-Math.PI / 2), q = t.attributes.position; for (let i = 0; i < q.count; i++) { const a = q.getX(i) / tw * 2, b = q.getZ(i) / td * 2; q.setY(i, h / 2 + .004 - dish * (1 - a * a) * (1 - b * b) * .6); } t.computeVertexNormals();
  const clean = x => { for (const k in x.attributes) if (!['position', 'normal', 'uv'].includes(k)) x.deleteAttribute(k); return x.index ? x.toNonIndexed() : x; }, o = mergeGeometries([clean(g), clean(t)]); o.translate(0, h / 2, 0); return o;
}
export const glyphT = (k, px = 256) => ctex(px, px, (g, w) => {
  g.clearRect(0, 0, w, w); g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = w * .085; g.lineCap = g.lineJoin = 'round'; const c = w / 2, line = a => { g.beginPath(); a.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * w, y * w)); };
  if (k.startsWith('bar')) { const n = +k[3], q = w * .085, gp = w * .19; for (let i = 0; i < n; i++) { const x = c + (i - (n - 1) / 2) * gp; g.lineWidth = q; g.beginPath(); g.moveTo(x, c - w * .16); g.lineTo(x, c + w * .16); g.stroke(); } }
  if (k === 'tri') { line([[.5, .26], [.75, .67], [.25, .67]]); g.closePath(); g.stroke(); }
  if (k === 'dia') { line([[.5, .23], [.77, .5], [.5, .77], [.23, .5]]); g.closePath(); g.stroke(); }
  if (k === 'ring') { g.beginPath(); g.arc(c, c, w * .23, 0, 7); g.stroke(); }
  if (k === 'pow') { g.beginPath(); g.arc(c, c + w * .02, w * .23, -Math.PI * .5 + .6, Math.PI * 1.5 - .6); g.stroke(); line([[.5, .22], [.5, .48]]); g.stroke(); }
  if (k.startsWith('ch')) { g.translate(c, c); g.rotate({ chl: Math.PI, chu: -Math.PI / 2, chr: 0 }[k]); for (const o of [-.12, .08]) { line([[o, -.2], [o + .17, 0], [o, .2]]); g.stroke(); } }
  if (k === 'star') { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = w * (i % 2 ? .13 : .29); g[i ? 'lineTo' : 'moveTo'](c + Math.cos(a) * r, c + Math.sin(a) * r); } g.closePath(); g.fill(); }
  if (k.startsWith('rune')) { g.lineCap = 'butt'; g.lineJoin = 'miter'; g.lineWidth = w * .09; for (const a of { rune1: [[[.5, .2], [.5, .8]], [[.28, .32], [.5, .52], [.72, .32]]], rune2: [[[.5, .2], [.74, .5], [.5, .8], [.26, .5], [.5, .2], [.6, .33]], [[.5, .42], [.5, .6]]], rune3: [[[.3, .24], [.7, .24], [.34, .76], [.72, .76]], [[.36, .5], [.68, .5]]] }[k]) { line(a); g.stroke(); } }
  if (k === 'sq') g.strokeRect(c - w * .2, c - w * .2, w * .4, w * .4);
}, { clamp: 1 });
const shapes = {
  key: w => ({ base: [[E.box(w * 1.13, .34, w * 1.13, .12, 3), { color: '#1a212d', metalness: .95, roughness: .24 }, -.14], [E.box(w * 1.03, .1, w * 1.03, .05, 2), { color: '#020306', roughness: .7 }, 0]], cap: keycap(w * .98, .62, w * .98, .8, .1, .13), capM: { metalness: .05, roughness: .22, clearcoat: 1, clearcoatRoughness: .08 }, top: .625, gl: .82, ring: 'sq' }),
  dome: w => ({ base: [[lathe([[w * .4, -.2], [w * .62, -.2], [w * .62, .02], [w * .6, .12], [w * .55, .17], [w * .5, .17], [w * .47, .1], [w * .46, -.1]], 56), { color: '#e8ecf2', metalness: 1, roughness: .12 }, 0]], cap: lathe([[0, .62], [w * .12, .615], [w * .24, .585], [w * .34, .52], [w * .41, .42], [w * .44, .3], [w * .445, 0]].reverse(), 48), capM: { metalness: 0, roughness: .08, clearcoat: 1, clearcoatRoughness: .03 }, top: .63, gl: .55, ring: 'ci' }),
  disc: w => ({ base: [[lathe([[w * .44, -.15], [w * .6, -.15], [w * .62, -.1], [w * .62, .06], [w * .58, .12], [w * .5, .12], [w * .47, .05], [w * .47, -.15]], 56), { color: '#c4ccd8', metalness: 1, roughness: .18 }, 0]], cap: lathe([[0, .27], [w * .3, .27], [w * .34, .285], [w * .4, .3], [w * .43, .28], [w * .445, .22], [w * .445, 0]].reverse(), 48), capM: { metalness: .1, roughness: .16, clearcoat: 1 }, top: .285, gl: .6, ring: 'ci' }),
};
const grad = stops => ctex(64, 64, g => { const d = g.createRadialGradient(32, 32, stops[0][0] * 32, 32, 32, 32); for (const [a, c] of stops) d.addColorStop((a - stops[0][0]) / (1 - stops[0][0]), c); g.clearRect(0, 0, 64, 64); g.fillStyle = d; g.fillRect(0, 0, 64, 64); }, { clamp: 1 });
export function pads({ x, col, kind = 'key', w = 1.8, glyph = ['bar1', 'bar2', 'bar3'], noteK = .92, emis = [.22, 1.5], glyphK = [1.6, 5], noteE = .5, noteG = 3, travel = .3, baseM = {}, capM = {}, custom = null, splash = 1, glCol = null, darkCap = 0 }) {
  const gradT = grad([[0, '#fff'], [.25, '#9a9a9a'], [.6, '#262626'], [1, '#000']]), blobT = grad([[.25, 'rgba(0,0,0,.9)'], [1, 'rgba(0,0,0,0)']]);
  const sh = custom ? custom(w) : shapes[kind](w), K = new T.Group(); E.scene.add(K); const o = [], G = glyph.map(k => glyphT(k)), gc = [0, 1, 2].map(l => C(glCol ? glCol[l] : '#fff'));
  const ringT = ctex(256, 256, g => { g.strokeStyle = '#fff'; g.lineWidth = 9; g.shadowColor = '#fff'; g.shadowBlur = 16; if (sh.ring === 'sq') { g.lineJoin = 'round'; g.strokeRect(30, 30, 196, 196); } else { g.beginPath(); g.arc(128, 128, 100, 0, 7); g.stroke(); } }, { clamp: 1 });
  const face = l => darkCap ? C(col[l]).lerp(C('#0b0d12'), darkCap) : C(col[l]);
  for (let l = 0; l < 3; l++) {
    const g = new T.Group(); g.position.x = x[l]; K.add(g); const c = C(col[l]); for (const [a, b, yy] of sh.base) { const m = mesh(a, std({ ...b, ...baseM }, { bend: false, pad: 0 }), g); m.position.y = yy; }
    const cm = phy({ color: face(l), emissive: c, ...sh.capM, ...capM }, { bend: false, pad: 0 }), cap = mesh(sh.cap, cm, g), gm = bas({ map: G[l], transparent: true, depthWrite: false, color: gc[l].clone() }, { bend: false }), gl = mesh(new T.PlaneGeometry(w * sh.gl * .8, w * sh.gl * .8).rotateX(-Math.PI / 2), gm, g); gl.renderOrder = 5;
    const hm = glow({ map: gradT, color: c }, { bend: false, fog: 0 }), h = mesh(new T.PlaneGeometry(w * 2.7, w * 2.7).rotateX(-Math.PI / 2), hm, g); h.position.y = .02; h.renderOrder = 3; const rm = glow({ map: ringT, color: c }, { bend: false, fog: 0 }), r = mesh(new T.PlaneGeometry(w * 1.45, w * 1.45).rotateX(-Math.PI / 2), rm, g); r.renderOrder = 6; r.position.y = .2;
    const bm = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: 2, uniforms: { c: { value: c.clone() }, k: { value: 0 } }, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 v;uniform vec3 c;uniform float k;void main(){float x=1.-abs(v.x-.5)*2.;gl_FragColor=vec4(mix(c,vec3(1.),pow(x,6.)*.6)*k*pow(1.-v.y,2.2)*smoothstep(0.,.7,x)*smoothstep(0.,.06,v.y),1.);}' }), b = mesh(new T.PlaneGeometry(w * .95, 4.6), bm, g); b.position.y = 2.4; b.renderOrder = 7;
    o.push({ lk: 1 - .5 * (c.r * .3 + c.g * .59 + c.b * .11), g, cap, cm, gl, gm, h, hm, r, rm, b, bm, c, down: 0 });
  }
  return { o, K, sh, note(l) { return [{ g: new T.PlaneGeometry(w * 1.5, w * 1.7).rotateX(-Math.PI / 2), m: bas({ map: blobT, transparent: true, depthWrite: false, color: '#000', opacity: .75 }), y: .015 }, { g: sh.cap.clone().scale(noteK, noteK, noteK), m: phy({ color: face(l), emissive: C(col[l]), emissiveIntensity: noteE, ...sh.capM, ...capM }), y: .04 }, { g: new T.PlaneGeometry(w * sh.gl * .8 * noteK, w * sh.gl * .8 * noteK).rotateX(-Math.PI / 2), m: bas({ map: G[l], transparent: true, color: gc[l].clone().multiplyScalar(noteG), depthWrite: false }), y: .05 + sh.top * noteK + .01 }]; },
    set(S) { for (let l = 0; l < 3; l++) { const a = o[l], L = S.lanes[l], k = hitK(L, 170), dn = L.down * travel; a.cap.position.y = -dn; a.gl.position.y = sh.top + .012 - dn; a.cm.emissiveIntensity = emis[0] + (emis[1] * a.lk - emis[0]) * Math.max(k, L.down * .25) + S.pulse * .06; a.gm.color.copy(gc[l]).multiplyScalar(glyphK[0] + (glyphK[1] - glyphK[0]) * k);
      a.hm.color.copy(a.c).multiplyScalar((.3 + 1.6 * k) * a.lk); const q = clamp(L.since / 330), rs = L.held ? 1.05 + .05 * Math.sin(S.t * .03) : 1 + q * .95; a.r.scale.set(rs, 1, rs); a.rm.color.copy(a.c).multiplyScalar(L.held ? 2.2 : L.since < 330 ? 3.2 * (1 - q) * (1 - q) : 0); a.r.visible = L.held || L.since < 330; const bk = L.held ? 1.5 : L.since < 9e8 ? 1.9 * Math.exp(-L.since / 120) : 0; a.bm.uniforms.k.value = bk * a.lk; a.b.visible = bk > .01;
      U.padP.value[l].set(x[l], 1.1, -.4); U.padC.value[l].set(a.c.r, a.c.g, a.c.b).multiplyScalar((.25 + (L.held ? 1.6 : L.since < 9e8 ? 3 * Math.exp(-L.since / 150) : 0)) * splash * a.lk); } } };
}

/* ---- the big moments of a song ----
   parts: [{ s, t, id, e }], s in road units, t in ms, e how loud. Picks the changes worth a new scene: a jump
   in loudness or a part not heard before, never too close together. A song without clear parts changes every 16 bars. */
export function moments(parts, { bar, end, min = 15000, most = 52000, bars = 16, max = 99 }) {
  const c = []; const seen = new Set(parts.length ? [parts[0].id] : []); for (let i = 1; i < parts.length; i++) { const a = parts[i - 1], b = parts[i], fresh = !seen.has(b.id); seen.add(b.id); if (b.t - parts[0].t < Math.min(12000, min * .8) || b.t > end - 9000) continue; c.push({ ...b, w: Math.abs(b.e - a.e) * 2 + (b.e > a.e ? .25 : 0) + (fresh ? .3 : .15) }); }
  const pick = []; for (const a of c.slice().sort((x, y) => y.w - x.w)) if (pick.length < max && pick.every(b => Math.abs(b.t - a.t) >= min)) pick.push(a); pick.sort((a, b) => a.t - b.t);
  const eAt = t => { let e = .7; for (const p of parts) if (p.t <= t + 50) e = p.e; return e; }, out = [], from0 = parts.length ? parts[0] : { t: 0, s: 0 }; let last = from0;
  for (const m of [...pick, { t: end, s: null, stop: 1 }]) { let gap = m.t - last.t; const step = bars * bar; while (gap > most && out.length < max && m.t - (last.t + step) > min) { last = { t: last.t + step, s: null, e: eAt(last.t + step), id: -1 }; out.push(last); gap = m.t - last.t; } if (!m.stop) { out.push(m); last = m; } }
  return out;
}
// two sides that take turns, so that the loudest stretch gets side 1
export function turns(ms, parts, end) { let k = 0, w = 0; for (let i = -1; i < ms.length; i++) { const a = i < 0 ? 0 : ms[i].t, b = i + 1 < ms.length ? ms[i + 1].t : end; let e = 0, n = 0; for (const p of parts) if (p.t >= a - 50 && p.t < b - 50) { e += p.e; n++; } if (!n) e = i < 0 ? .5 : ms[i].e, n = 1; w += ((i + 1) % 2 ? 1 : -1) * (e / n - .7) * (b - a); } if (w < 0) k = 1; return [{ s: -1e9, t: -1e9, k }, ...ms.map((m, i) => ({ s: m.s, t: m.t, e: m.e, k: (i + 1 + k) % 2 }))]; }
export const at = (list, s) => { let r = 0; for (let i = 1; i < list.length; i++) if (list[i].s <= s) r = i; return r; };
