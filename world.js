/* TapTap: the place you ride through, drawn the way 1993 did it. Plain WebGL 2,
   no library. The picture is about 195 x 420 dots (Doom was 320 x 200) and the
   browser blows it up. Walls are flat, 64 dot textures, light comes in steps.
   One small buffer per song, about 14 draw calls a frame, no off-screen passes,
   and next to nothing is allocated while playing. */
(function () {
'use strict';
const { L, DOOR, X, Kit, ENV, gate, door, KINDS } = window.TTPlaces, VIEW = 7, FAR = VIEW * L, VAR = 3, NAMES = Object.keys(ENV);
const rgb = (h, o, i) => { o[i] = (h >> 16 & 255) / 255; o[i + 1] = (h >> 8 & 255) / 255; o[i + 2] = (h & 255) / 255; };
const rng = s => { let a = s >>> 0 || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

const BEND = `uniform vec4 uJ; uniform vec4 uC; uniform vec2 uB;
vec4 put(vec3 p){ float d = p.z; p.x += uB.x*d*abs(d); p.y += uB.y*d*d; vec2 q = vec2(p.x - uC.x, p.y - uC.y); q = vec2(q.x*uC.w - q.y*uC.z, q.x*uC.z + q.y*uC.w); return vec4(q.x*uJ.x, q.y*uJ.y + uJ.z*d, d*1.004 - .2, d); }`;
// uO: where a piece stands (along, up, across). uR: how far it is turned (cos, sin), about which axis, how tall
const VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=1) in vec2 aU; layout(location=2) in vec3 aM;
uniform vec4 uO; uniform vec4 uR; out vec2 vU; out vec2 vL; flat out vec2 vT; ${BEND}
void main(){ vec3 a = aP; a.y *= uR.w; mat2 m = mat2(uR.x, uR.y, -uR.y, uR.x); if (uR.z < .5) a.xy = m*a.xy; else if (uR.z < 1.5) a.xz = m*a.xz; else a.yz = m*a.yz; vec3 p = vec3(a.x + uO.z, a.y + uO.y, a.z + uO.x);
  vU = aU; vT = aM.xz; vL = vec2(aM.y, p.z); gl_Position = put(p); }`;
const FS = `#version 300 es
precision mediump float; precision mediump sampler2DArray; in vec2 vU; in vec2 vL; flat in vec2 vT; out vec4 o; uniform sampler2DArray uA; uniform vec4 uF, uTi, uX; uniform vec2 uPt;
void main(){ vec2 u = vU; float k = vT.y; if (k > 4.5) u.y -= uX.y*1.1; else if (k > 2.5 && k < 3.5) u += vec2(uX.y*.05, sin(uX.y*.6)*.08); else if (k > 1.5 && k < 2.5) u.x = uX.z > .5 ? 1. - u.x : u.x; vec4 t = texture(uA, vec3(u, vT.x)); float g = t.a; if ((k > 1.5 && k < 2.5) || (k > 3.5 && k < 4.5)) { if (t.a < .5) discard; if (k > 3.) g = 0.; }
  float d = vL.y, l = vL.x*uTi.w - d*uF.w*.35 + uPt.x*max(0., 1. - d*.055); l = max(l, .06); l = floor(l*14. + .5)/14.; g *= (k > .5 && k < 1.5 ? .55 + .6*uX.x : 1.); vec3 c = t.rgb*mix(uTi.rgb*l, vec3(1.), clamp(g, 0., 1.)); if (k > .5 && k < 1.5) c *= .8 + .45*uX.x;
  float e = dot(c, vec3(.3, .59, .11)), rd = smoothstep(.12, .35, c.r - max(c.g, c.b)); c = mix(vec3(e)*vec3(.98, 1., 1.04), c, max(uPt.y, rd));
  float f = clamp(d*uF.w*(1. - .55*g), 0., 1.); f = floor(f*f*12. + .5)/12.; o = vec4(mix(c, uF.rgb, f)*uX.w, 1.); }`;
const SV = `#version 300 es
precision highp float; layout(location=0) in vec2 aP; uniform vec4 uJ, uC; out vec2 v; void main(){ vec2 q = vec2(aP.x/uJ.x, (aP.y - uJ.z)/uJ.y); v = vec2(q.x*uC.w + q.y*uC.z, -q.x*uC.z + q.y*uC.w); gl_Position = vec4(aP, .9999, 1.); }`;
// uS1: sun across, up, size, kind (1 sun, 2 crescent, 3 striped, 4 ringed planet)
const SF = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D uS; uniform vec3 uZ, uH, uM, uSc; uniform vec4 uX, uF, uS1; uniform vec3 uR;
void main(){ float y0 = v.y - uR.z, a = atan(v.x)*.42 + uR.y, y = clamp(1. - atan(y0)*1.02, .008, .992); vec3 s = texture(uS, vec2(a, (uR.x + y)/8.)).rgb; vec3 c = mix(uZ, uH, s.r); if (s.b > .3) c += s.b*.7*step(s.g, .9);
  if (uS1.w > .5) { vec2 q = vec2(v.x - uS1.x, y0 - uS1.y); float r = length(q)/uS1.z; float in_ = step(r, 1.); if (uS1.w > 1.5 && uS1.w < 2.5) in_ *= step(1., length(q - vec2(.42, .16)*uS1.z)/uS1.z); if (uS1.w > 2.5 && uS1.w < 3.5) in_ *= step(.32 - .28*clamp(-q.y/uS1.z + .2, 0., 1.), abs(fract(q.y/uS1.z*4.) - .5)); vec3 sc = uSc; if (uS1.w > 2.5 && uS1.w < 3.5) sc = mix(vec3(1., .2, .55), uSc, clamp(q.y/uS1.z*.5 + .5, 0., 1.)); if (uS1.w > 3.5) { sc *= (.35 + .65*step(q.x*.7 - q.y*.5, uS1.z*.25))*(.82 + .18*step(.5, fract(q.y/uS1.z*2.6 + q.x*1.2))); float ring = length(vec2(q.x*.94 + q.y*.34, (q.y*.94 - q.x*.34)*3.6))/uS1.z; if (ring > 1.35 && ring < 1.9 && (q.y*.94 - q.x*.34 < 0. || r > 1.)) { sc = uSc*.8 + .2; in_ = 1.; } }
    else if (uS1.w < 2.5) c += uSc*(.30*step(r, 1.35) + .16*step(r, 1.9) + .10*step(r, 2.7))*(1. - in_)*step(uS1.w, 2.5); c = mix(c, sc, in_*step(s.r, uS1.w > 2.5 ? 2. : .93)); }
  if (s.g > .05) c = mix(c, uM*(.5 + s.g*.6) + (s.b > .5 ? vec3(.8, .65, .35) : vec3(0.)), .94); if (y0 < 0.) c = uF.rgb; o = vec4(c*uX.w, 1.); }`;
// weather: one buffer of little squares that never changes; the phone moves them
const AV = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=1) in vec2 aQ; uniform vec4 uV, uW; uniform vec3 uK1, uK2; uniform float uTm; out vec3 vC; ${BEND}
void main(){ vec3 b = vec3(26., 13., 34.); vec3 p = fract(aP + vec3(uV.x, uV.y, -uV.z)/b)*b; p.x += sin(uTm*1.7 + aP.x*40.)*uV.w - 13.; p.y -= 2.; p.z += 1.2; p.xy += aQ*uW.x*vec2(1., uW.y); vC = mix(uK1, uK2, step(.5, fract(aP.x*13. + aP.y*7.)))*uW.z*(1. - .5*p.z/36.); gl_Position = put(p); }`;
const AF = `#version 300 es
precision mediump float; in vec3 vC; out vec4 o; void main(){ o = vec4(vC, 1.); }`;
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
const AIR = 170, ONE = new Float32Array([1, 0, 0, 1]);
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
    const img = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = base + src; }); [this.iT, this.iS] = await Promise.all([img('art/tiles-33.png'), img('art/sky-33.png')]);
    this.init(); this.build('hell', 1); this.ready = true; this.resize();
  }
  init() {
    const gl = this.gl, prog = (v, f, names) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); } gl.linkProgram(p); const r = { p }; for (const n of names) r[n] = gl.getUniformLocation(p, n); return r; };
    this.pw = prog(VS, FS, ['uJ', 'uC', 'uO', 'uR', 'uB', 'uA', 'uF', 'uTi', 'uX', 'uPt']); this.ps = prog(SV, SF, ['uJ', 'uC', 'uS', 'uZ', 'uH', 'uM', 'uSc', 'uS1', 'uX', 'uF', 'uR']); this.pa = prog(AV, AF, ['uJ', 'uC', 'uB', 'uV', 'uW', 'uK1', 'uK2', 'uTm']); this.pt_ = prog(TV, TF, ['uA']);
    const px = im => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); return x.getImageData(0, 0, im.width, im.height).data; };
    // tiles.png: colour on the left, what glows on the right
    { const d = px(this.iT), n = this.iT.height / 64, o = new Uint8Array(64 * 64 * 4 * n); for (let y = 0; y < 64 * n; y++) for (let x = 0; x < 64; x++) { const i = (y * 128 + x) * 4, j = (y * 64 + x) * 4; o[j] = d[i]; o[j + 1] = d[i + 1]; o[j + 2] = d[i + 2]; o[j + 3] = d[i + 256]; }
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 64, 64, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, o); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST); }
    { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1024, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px(this.iS).buffer)); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
    const vao = (b, list, st) => { const a = gl.createVertexArray(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b); list.forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, st * 4, o * 4); }); return a; };
    this.bw = gl.createBuffer(); this.vw = vao(this.bw, [[3, 0], [2, 3], [3, 5]], 8); this.bs = gl.createBuffer(); this.vs = vao(this.bs, [[2, 0]], 2); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); { const r = rng(5), d = new Float32Array(AIR * 6 * 5); for (let i = 0; i < AIR; i++) { const p = [r(), r(), r()]; [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach((q, j) => d.set([...p, ...q], (i * 6 + j) * 5)); } this.ba = gl.createBuffer(); this.va = vao(this.ba, [[3, 0], [2, 3]], 5); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); } this.bt = gl.createBuffer(); this.vt = vao(this.bt, [[4, 0], [4, 4], [3, 8]], TS); gl.bufferData(gl.ARRAY_BUFFER, this.buf.byteLength, gl.DYNAMIC_DRAW); gl.bindVertexArray(null);
    gl.disable(gl.CULL_FACE); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthFunc(gl.LEQUAL); this.env = null;
  }
  // put one world together: four kinds of room, three versions of each, what stands between them, and what moves
  build(env, seed) {
    if (!ENV[env]) env = 'hell'; if (this.env === env && this.seed === seed) return; const E = ENV[env], r = rng(seed ^ 0x9e37), T = { ...E }, gl = this.gl; this.env = env; this.seed = seed; this.E = E;
    T.wall = (E.w || ['cob'])[r() * (E.w || ['']).length | 0]; T.odd = r() * 3 | 0; T.fence = r() < .5; T.open = T.open || r() < .4; const day = [null, ...E.day][r() * 3 | 0];
    const all = [], parts = this.parts = {}; let at = 0; const put = (n, f) => { const k = new Kit(); f(k); const c = k.v.length / 8; parts[n] = [at, c]; at += c; all.push(k.v); };
    for (let q = 0; q < 4; q++) for (let i = 0; i < VAR; i++) put(KINDS[q] + i, k => E.rooms[q](k, T, r)); if (E.arch) put('gate', E.arch); else { put('gate', k => gate(k, T)); put('door', k => door(k, T)); } (E.act || []).forEach((a, i) => put('act' + i, a.build));
    const d = new Float32Array(at * 8); let o = 0; for (const v of all) { d.set(v, o); o += v.length; } gl.bindBuffer(gl.ARRAY_BUFFER, this.bw); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); this.verts = at; this.acts = (E.act || []).map((a, i) => [a, parts['act' + i]]);
    const F = () => new Float32Array(3), c = this.col = { z: F(), h: F(), m: F(), sc: F(), k1: F(), k2: F(), f: new Float32Array(4), t: new Float32Array(4) }; rgb(day ? day[0] : E.sky[1], c.z, 0); rgb(day ? day[1] : E.sky[2], c.h, 0); rgb(E.sky[3], c.m, 0); rgb(E.fog, c.f, 0); rgb(day ? day[2] : E.tint, c.t, 0); if (day) for (let i = 0; i < 3; i++) c.f[i] = c.f[i] * .45 + (c.z[i] * .4 + c.h[i] * .5) * .55; c.f[3] = (E.dens || 1) / FAR; this.row = E.sky[0]; this.spin = r();
    if (E.sun) rgb(E.sun.col, c.sc, 0); rgb(E.air.c1, c.k1, 0); rgb(E.air.c2, c.k2, 0); this.turn = r() * 1000; this.fast = E.road[3]; this.o = { x: 0, y: 0, z: 0, r: 0, ax: 0, sy: 1 }; this.R = new Float32Array(4); this.wet = 1; this.air = [0, 0, 0];
    this.at_ = KINDS.map(k => Array.from({ length: VAR }, (_, i) => parts[k + i])); this.roof = KINDS.map((k, i) => E.roof.includes(i) ? 0 : 1);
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
    const E = this.E, R = E.road, w = this.sway, h = w ? 1 : .5, q0 = S.s + this.turn, k = this.fast;   // the road turns, climbs and leans in this world's own way
    b[0] = .0011 * R[0] * h * (Math.sin(q0 * .021 / k) + .6 * Math.sin(q0 * .047 / k + 1)); b[1] = .00055 * R[1] * h * (Math.sin(q0 * .026 / k + 2) + .4 * Math.sin(q0 * .061 / k));
    const st = S.s / L / k * 6.28318; c[0] = Math.sin(st) * .10 * w; c[1] = 1.72 + Math.abs(Math.cos(st)) * .09 * w - this.kick * .02; const ro = -b[0] * 34 * R[2] * h + Math.sin(st) * .004 * w; c[2] = Math.sin(ro); c[3] = Math.cos(ro); this.yaw = (this.yaw || 0) + b[0] * dt * 60 * .06;
    const A = E.air, up = this.roof[sec.k | 0]; this.wet += (up - this.wet) * Math.min(1, dt * 2); this.air[0] += A.vx * dt; this.air[1] += A.vy * dt; this.air[2] = S.s; for (let i = 0; i < 2; i++) this.air[i] %= i ? 13 : 26;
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
    if (this.lost) return; const gl = this.gl, P = this.pw, C = this.col, A = this.parts, S = this.s, E = this.E, D = E.sun, bt = this.X[0]; let calls = 0, vs = 0; gl.viewport(0, 0, this.W, this.H); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    gl.useProgram(P.p); gl.bindVertexArray(this.vw); gl.uniform1i(P.uA, 0); gl.uniform4fv(P.uJ, this.J); gl.uniform4fv(P.uC, this.cam); gl.uniform2fv(P.uB, this.bend); gl.uniform4fv(P.uF, C.f); gl.uniform4fv(P.uTi, this.light); gl.uniform4fv(P.uX, this.X); gl.uniform2f(P.uPt, this.pf, E.sat === undefined ? 1 : E.sat); gl.uniform4fv(P.uR, ONE);
    const i0 = Math.floor((S - .5) / L); for (let i = i0; i <= i0 + VIEW; i++) { const q = this.at(i * L + L / 2), h = (Math.imul(i ^ 0x5bd1, 2654435761) >>> 0) % VAR, a = this.at_[q.k | 0][h]; gl.uniform4f(P.uO, i * L - S, 0, 0, 0); gl.drawArrays(gl.TRIANGLES, a[0], a[1]); calls++; vs += a[1]; }
    // between the parts of the song: an arch, or a wall whose door slides up as you come near
    for (let i = 1; i < this.sections.length; i++) { const d = Math.round(this.sections[i].s / L) * L - S; if (d < -1 || d > FAR) continue; gl.uniform4f(P.uO, d, 0, 0, 0); gl.drawArrays(gl.TRIANGLES, A.gate[0], A.gate[1]); const up = A.door ? Math.max(0, Math.min(1, (24 - d) / 14)) : 1; if (up < 1) { gl.uniform4f(P.uO, d, Math.round(up * 24) / 24 * DOOR[1], 0, 0); gl.drawArrays(gl.TRIANGLES, A.door[0], A.door[1]); calls++; } calls++; vs += A.gate[1]; }
    // what moves
    const o = this.o, R = this.R, t = this.time; for (let j = 0; j < this.acts.length; j++) { const a = this.acts[j][0], g = this.acts[j][1], span = a.n * a.every; for (let i = 0; i < a.n; i++) { let d = (i * a.every + a.v * t - S) % span; if (d < 0) d += span; d -= 9; if (d > FAR || d < -8) continue; o.x = o.y = o.z = o.r = o.ax = 0; o.sy = 1; a.f(o, i, t, bt); R[0] = Math.cos(o.r); R[1] = Math.sin(o.r); R[2] = o.ax; R[3] = o.sy; gl.uniform4fv(P.uR, R); gl.uniform4f(P.uO, d + o.z, o.y, o.x, 0); gl.drawArrays(gl.TRIANGLES, g[0], g[1]); calls++; vs += g[1]; } }
    if (this.wet > .02) { const K = this.pa, a = E.air, n = Math.round(a.n * this.wet) * 6; gl.useProgram(K.p); gl.bindVertexArray(this.va); gl.uniform4fv(K.uJ, this.J); gl.uniform4fv(K.uC, this.cam); gl.uniform2fv(K.uB, this.bend); gl.uniform4f(K.uV, this.air[0], this.air[1], this.air[2], a.sway); gl.uniform4f(K.uW, a.size, a.tall, this.fade, 0); gl.uniform3fv(K.uK1, C.k1); gl.uniform3fv(K.uK2, C.k2); gl.uniform1f(K.uTm, t); gl.drawArrays(gl.TRIANGLES, 0, n); calls++; vs += n; }
    const K = this.ps, yw = this.yaw || 0, hy = this.bend[1] * 26; gl.useProgram(K.p); gl.bindVertexArray(this.vs); gl.uniform1i(K.uS, 1); gl.uniform4fv(K.uJ, this.J); gl.uniform4fv(K.uC, this.cam); gl.uniform3fv(K.uZ, C.z); gl.uniform3fv(K.uH, C.h); gl.uniform3fv(K.uM, C.m); gl.uniform3fv(K.uSc, C.sc); gl.uniform4f(K.uS1, D ? D.az - this.bend[0] * 40 : 0, D ? D.el : 0, D ? D.size : 1, D ? D.style : 0); gl.uniform4fv(K.uX, this.X); gl.uniform4fv(K.uF, C.f); gl.uniform3f(K.uR, this.row, this.spin + yw * .3 + this.bend[0] * 17, hy); gl.drawArrays(gl.TRIANGLES, 0, 3); calls++;
    if (this.n) { gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.useProgram(this.pt_.p); gl.uniform1i(this.pt_.uA, 0); gl.bindVertexArray(this.vt); gl.bindBuffer(gl.ARRAY_BUFFER, this.bt); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.buf, 0, this.n * TS); gl.drawArrays(gl.TRIANGLES, 0, this.n); calls++; vs += this.n; }
    this.calls = calls; this.tris = vs / 3;
  }
}
World.L = L; World.ENV = NAMES; World.KINDS = KINDS; window.TTWorld = World;
})();
