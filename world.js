/* TapTap: the place you ride through. Plain WebGL 2, no library. The same light
   shapes are drawn in one of six looks: big dots (1993), bright toy colours,
   glowing lines, black and white halftone, a four-colour print, soft pastel.
   The track lies on the ground: the same bends, hills and speed as the road,
   and it goes on until it fades. One small buffer per song, about 14 draw calls
   a frame, no off-screen passes, and next to nothing is allocated while playing. */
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
uniform vec4 uO; uniform vec4 uR; out vec2 vU; out vec2 vL; out vec3 vP; flat out vec2 vT; ${BEND}
void main(){ vec3 a = aP; a.y *= uR.w; mat2 m = mat2(uR.x, uR.y, -uR.y, uR.x); if (uR.z < .5) a.xy = m*a.xy; else if (uR.z < 1.5) a.xz = m*a.xz; else a.yz = m*a.yz; vec3 p = vec3(a.x + uO.z, a.y + uO.y, a.z + uO.x);
  vU = aU; vT = aM.xz; vP = p; vL = vec2(aM.y, p.z); gl_Position = put(p); }`;
// the last step of the ink and print looks, shared with the sky. uK: look, dots per picture unit, -, -
const INK = `uniform vec4 uK; uniform vec3 uQ[4];
float hash(vec2 p){ p = fract(p*vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y)*p.x); }
vec3 ink(vec3 c, float keep){ float e = dot(c, vec3(.3, .59, .11));
  if (uK.x > 2.5 && uK.x < 3.5) { vec2 q = mat2(.7071, .7071, -.7071, .7071)*gl_FragCoord.xy/(5.2*uK.y); vec2 f = fract(q) - .5; float r = sqrt(clamp(1.06 - e*1.12, 0., 1.))*.74, w = .16; float k = smoothstep(r - w, r + w, length(f)); k = e < .05 ? 0. : e > .93 ? 1. : k; return mix(uQ[0], uQ[3], k)*(1. - keep) + uQ[2]*keep*(.55 + .6*k); }
  if (uK.x > 3.5 && uK.x < 4.5) { float g = hash(floor(gl_FragCoord.xy/(1.25*uK.y))) - .5; e = clamp(e*1.08 + g*.07, 0., .999)*4.; return e < 1. ? uQ[0] : e < 2. ? uQ[1] : e < 3. ? uQ[2] : uQ[3]; }
  return c; }`;
const FS = `#version 300 es
precision highp float; precision mediump sampler2DArray; in vec2 vU; in vec2 vL; in vec3 vP; flat in vec2 vT; out vec4 o; uniform sampler2DArray uA; uniform vec4 uF, uTi, uX; uniform vec2 uPt; uniform vec3 uSd; ${INK}
void main(){ vec2 u = vU; float k = vT.y, look = uK.x; if (k > 4.5) u.y -= uX.y*1.1; else if (k > 2.5 && k < 3.5) u += vec2(uX.y*.05, sin(uX.y*.6)*.08); else if (k > 1.5 && k < 2.5) u.x = uX.z > .5 ? 1. - u.x : u.x;
  bool cut = (k > 1.5 && k < 2.5) || (k > 3.5 && k < 4.5); vec4 t = texture(uA, vec3(u, vT.x)); float g = t.a, d = vL.y; if (cut) { if (t.a < .5) discard; if (k > 3.) g = 0.; }
  if (look < .5) {                                                                      // big dots, light in steps
    float l = vL.x*uTi.w - d*uF.w*.35 + uPt.x*max(0., 1. - d*.055); l = max(l, .06); l = floor(l*14. + .5)/14.; g *= (k > .5 && k < 1.5 ? .55 + .6*uX.x : 1.); vec3 c = t.rgb*mix(uTi.rgb*l, vec3(1.), clamp(g, 0., 1.)); if (k > .5 && k < 1.5) c *= .8 + .45*uX.x;
    float f = clamp(d*uF.w*(1. - .55*g), 0., 1.); f = floor(f*f*12. + .5)/12.; o = vec4(mix(c, uF.rgb, f)*uX.w, 1.); return; }
  // every other look lights whole faces by the way they are turned
  vec3 n = cross(dFdx(vP), dFdy(vP)); float nl = length(n); n = nl > 0. ? n/nl : vec3(0., 0., -1.); if (dot(n, vP - vec3(0., 1.72, 0.)) > 0.) n = -n; vec3 m3 = n;
  float key = clamp(dot(m3, uSd), 0., 1.), top = clamp(m3.y, 0., 1.); vec4 flt = textureLod(uA, vec3(u, vT.x), 4.); vec3 base = cut ? t.rgb : flt.rgb, det = t.rgb; float beatg = k > .5 && k < 1.5 ? .55 + .6*uX.x : 1., f = clamp(d*uF.w*(1. - .4*g), 0., 1.); vec3 c; float keep = 0.;
  if (look < 1.5) {                                                                     // toy colours
    vec3 a = mix(base, det, cut ? 1. : .42); float e = dot(a, vec3(.3, .59, .11)); a = max(vec3(0.), mix(vec3(e), a, 1.38))*1.16; c = a*(mix(uF.rgb, vec3(1.), .45)*.62 + uTi.rgb*(.58*key + .10*top + .3*uPt.x))*mix(.82, 1.06, clamp(vL.x, 0., 1.2)); c = mix(c, a*1.15*beatg, clamp(g, 0., 1.)); c = mix(c, uF.rgb, f*f); }
  else if (look < 2.5) {                                                                // glowing lines
    vec2 w = fwidth(u) + 1e-5, q = abs(fract(u - .5) - .5)/w; float l = 1. - clamp(min(q.x, q.y)*.75, 0., 1.), hz = clamp(.34/max(w.x, w.y), 0., 1.), soft = exp(-min(q.x, q.y)*.16)*hz*.30; vec3 b = base/max(.12, max(base.r, max(base.g, base.b))); b = mix(b, uTi.rgb, .28); if (uK.z > .5) b = mix(b, uQ[1], step(max(base.r, max(base.g, base.b)) - min(base.r, min(base.g, base.b)), .32)*.85); if (uK.z < .5 && dot(base, vec3(.33)) < .16 && g < .2) b = mix(uF.rgb*3.4, b, .25);
    c = uF.rgb*.55*(.5 + .7*key) + base*.10 + b*(l*hz*(.75 + .45*uX.x) + soft)*(1. + uPt.x); if (k > .5 && k < 1.5) c += base*(.10 + .55*uX.x)*(1. - g); if (cut) c = t.rgb*1.2; c = mix(c, det*1.5*beatg, clamp(g, 0., 1.)*.9); c = mix(c, uF.rgb, f*f); }
  else if (look < 3.5) {                                                                // ink on paper
    float e = dot(mix(base, det, cut ? 1. : .55), vec3(.3, .59, .11)); keep = smoothstep(.14, .32, det.r - max(det.g, det.b))*step(.3, det.r); e = e*(.34 + .95*key + .25*top)*vL.x*1.55 + .12*uPt.x; e = mix(e, .96, clamp(g*1.2, 0., 1.)*min(1., beatg)); e = mix(e, dot(uF.rgb, vec3(.33)), f); c = vec3(e); keep *= 1. - f; }
  else if (look < 4.5) {                                                                // print
    float e = dot(mix(base, det, cut ? 1. : .22), vec3(.3, .59, .11)); e = .10 + (e*.75 + .16)*(.36 + .92*key + .22*top)*(.55 + .5*vL.x) + .10*uPt.x; e = mix(e, .97*min(1., beatg + .2), clamp(g, 0., 1.)); c = vec3(mix(e, uF.w*0. + .62, f*f*.92)); }
  else {                                                                                // pastel
    vec3 a = mix(base, det, cut ? 1. : .22); float e = dot(a, vec3(.3, .59, .11)); a = mix(vec3(e), a, 1.1); a = a*.86 + .20; vec3 sh = mix(uF.rgb, vec3(.62, .58, .92), .5); c = a*mix(sh*1.05, uTi.rgb*1.34, .22 + .74*key + .16*top + .2*uPt.x); c = mix(c, det*1.25*beatg + .1, clamp(g, 0., 1.)); f = 1. - exp(-d*uF.w*2.1); c = mix(c, uF.rgb, f*(1. - .5*g)); c += (hash(floor(gl_FragCoord.xy/uK.y)) - .5)*.025; }
  o = vec4(ink(c, keep)*uX.w, 1.); }`;
const SV = `#version 300 es
precision highp float; layout(location=0) in vec2 aP; uniform vec4 uJ, uC; out vec2 v; void main(){ vec2 q = vec2(aP.x/uJ.x, (aP.y - uJ.z)/uJ.y); v = vec2(q.x*uC.w + q.y*uC.z, -q.x*uC.z + q.y*uC.w); gl_Position = vec4(aP, .9999, 1.); }`;
// uS1: sun across, up, size, kind (1 sun, 2 crescent, 3 striped, 4 ringed planet)
const SF = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D uS; uniform vec3 uZ, uH, uM, uSc; uniform vec4 uX, uF, uS1; uniform vec3 uR; ${INK}
void main(){ float y0 = v.y - uR.z, a = atan(v.x)*.42 + uR.y, y = clamp(1. - atan(y0)*1.02, .008, .992); vec3 s = texture(uS, vec2(a, (uR.x + y)/8.)).rgb; vec3 c = mix(uZ, uH, s.r); if (s.b > .3) c += s.b*.7*step(s.g, .9);
  if (uS1.w > .5) { vec2 q = vec2(v.x - uS1.x, y0 - uS1.y); float r = length(q)/uS1.z; float in_ = step(r, 1.); if (uS1.w > 1.5 && uS1.w < 2.5) in_ *= step(1., length(q - vec2(.42, .16)*uS1.z)/uS1.z); if (uS1.w > 2.5 && uS1.w < 3.5) in_ *= step(.32 - .28*clamp(-q.y/uS1.z + .2, 0., 1.), abs(fract(q.y/uS1.z*4.) - .5)); vec3 sc = uSc; if (uS1.w > 2.5 && uS1.w < 3.5) sc = mix(vec3(1., .2, .55), uSc, clamp(q.y/uS1.z*.5 + .5, 0., 1.)); if (uS1.w > 3.5) { sc *= (.35 + .65*step(q.x*.7 - q.y*.5, uS1.z*.25))*(.82 + .18*step(.5, fract(q.y/uS1.z*2.6 + q.x*1.2))); float ring = length(vec2(q.x*.94 + q.y*.34, (q.y*.94 - q.x*.34)*3.6))/uS1.z; if (ring > 1.35 && ring < 1.9 && (q.y*.94 - q.x*.34 < 0. || r > 1.)) { sc = uSc*.8 + .2; in_ = 1.; } }
    else if (uS1.w < 2.5) c += uSc*(.30*step(r, 1.35) + .16*step(r, 1.9) + .10*step(r, 2.7))*(1. - in_)*step(uS1.w, 2.5); c = mix(c, sc, in_*step(s.r, uS1.w > 2.5 ? 2. : .93)); }
  if (s.g > .05) c = mix(c, uM*(.5 + s.g*.6) + (s.b > .5 ? vec3(.8, .65, .35) : vec3(0.)), .94); if (y0 < 0.) c = uF.rgb; if (uK.x > 1.5 && uK.x < 2.5) c *= .8; else if (uK.x > 3.5 && uK.x < 4.5) c = vec3(y0 < 0. ? .62 : .10 + .88*dot(c, vec3(.3, .59, .11))); o = vec4(ink(c, 0.)*uX.w, 1.); }`;
// weather: one buffer of little squares that never changes; the phone moves them
const AV = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=1) in vec2 aQ; uniform vec4 uV, uW; uniform vec3 uK1, uK2; uniform float uTm; out vec3 vC; ${BEND}
void main(){ vec3 b = vec3(26., 13., 34.); vec3 p = fract(aP + vec3(uV.x, uV.y, -uV.z)/b)*b; p.x += sin(uTm*1.7 + aP.x*40.)*uV.w - 13.; p.y -= 2.; p.z += 1.2; p.xy += aQ*uW.x*vec2(1., uW.y); vC = mix(uK1, uK2, step(.5, fract(aP.x*13. + aP.y*7.)))*uW.z*(1. - .5*p.z/36.); gl_Position = put(p); }`;
const AF = `#version 300 es
precision mediump float; in vec3 vC; out vec4 o; void main(){ o = vec4(vC, 1.); }`;
// the track and everything on it: corners already in screen space, colour, and a texture if there is one
const TV = `#version 300 es
precision highp float; layout(location=0) in vec4 aP; layout(location=1) in vec4 aC; layout(location=2) in vec3 aU; uniform vec2 uFd; out vec4 vC; out vec3 vU; ${BEND} void main(){ vC = aC; vC.a *= 1. - smoothstep(uFd.x, uFd.y, aP.z); vU = aU; gl_Position = put(aP.xyz); }`;
const TF = `#version 300 es
precision mediump float; precision mediump sampler2DArray; in vec4 vC; in vec3 vU; out vec4 o; uniform sampler2DArray uA; void main(){ vec3 c = vC.rgb; if (vU.z > -.5) c *= texture(uA, vU).rgb*2.; o = vec4(c*vC.a, vC.a); }`;

// the three key cards
const F3 = (...a) => new Float32Array(a), LANE = [F3(.93, .16, .12), F3(1, .78, .12), F3(.20, .47, 1)], WHITE = F3(1, 1, 1), GREY = F3(.30, .29, .28);
const FARC = new Uint8Array([0, 0, 1, 0, 1, 1]), RIGHT = new Uint8Array([0, 1, 1, 0, 1, 0]);
const shapes = SEG => {
  const RIM = [], FACE = []; for (let i = 0; i <= SEG; i++) { const a = (i + .5) / SEG * Math.PI * 2; RIM.push([Math.cos(a), Math.sin(a)]); } for (let i = 0; i < SEG; i++) { const a = (i + 1) / SEG * Math.PI * 2; FACE.push([Math.cos(a), Math.sin(a)]); }
  const ringOf = (r0, r1) => { const o = []; for (let i = 0; i < SEG; i++) { const p = RIM[i], q = RIM[i + 1], v = (a, r) => o.push(a[0] * r, 0, a[1] * r, 1, 0); v(p, r0); v(p, r1); v(q, r1); v(p, r0); v(q, r1); v(q, r0); } return new Float32Array(o); };
  // a block: dark sides, a rim lit from the upper left, a bright top with a white bar (or a white ring)
  const puckOf = bar => { const o = [], R0 = .44, R1 = .33, h = .17, y1 = h * 1.35, v = (a, r, y, l, w = 0) => o.push(a[0] * r, y, a[1] * r, l, w); for (let i = 0; i < SEG; i++) { const p = RIM[i], q = RIM[i + 1], f = FACE[i]; if (f[1] > .2) continue; const l = .30 - f[0] * .10; v(p, R0, 0, l); v(q, R0, 0, l); v(q, R0, h, l); v(p, R0, 0, l); v(q, R0, h, l); v(p, R0, h, l); } for (let i = 0; i < SEG; i++) { const p = RIM[i], q = RIM[i + 1], f = FACE[i], l = .66 - f[0] * .16 + f[1] * .20; v(p, R0, h, l); v(q, R0, h, l); v(q, R1, y1, l); v(p, R0, h, l); v(q, R1, y1, l); v(p, R1, y1, l); v([0, 0], 0, y1, 1); v(p, R1, y1, 1); v(q, R1, y1, 1); }
    if (bar && SEG < 12) for (const [x, z] of [[-.2, -.075], [.2, -.075], [.2, .075], [-.2, -.075], [.2, .075], [-.2, .075]]) o.push(x, h * 1.36, z, 1, 1); else if (bar) for (let i = 0; i < SEG; i++) { const p = RIM[i], q = RIM[i + 1], w = (a, r) => o.push(a[0] * r, h * 1.36, a[1] * r, 1, 1); w(p, .24); w(p, .33); w(q, .33); w(p, .24); w(q, .33); w(q, .24); } return new Float32Array(o); };
  return { PUCK: puckOf(true), PUCKD: puckOf(false), DISC: ringOf(0, .49), RIMR: ringOf(.40, .49), IN: ringOf(0, .40), DOT: ringOf(0, .12), OPEN: ringOf(.90, 1) };
};
const ROUGH = shapes(8), ROUND = shapes(18), CARD = new Float32Array([-1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, -1, 0, 0, 1, 0, 1, 1, 0, 1, 0, -1, 1, 0, 1, 0]);
// where the track is cut, so that it can bend: distance, in units of the way to the ring
const CUTS = [.07, .45, 1, 1.7, 2.6, 3.7, 5, 6.6, 8.5, 10.8, 13.6, 17, 21, 26], FADE = [21, 37];
const NAVY = F3(.16, .17, .24), TEAL = F3(.13, .20, .27), INKY = F3(.02, .02, .03);
// each look: the boards (colour, brightness, how solid), how solid the lines are
const LOOKS = { dots: 0, toy: 1, neon: 2, ink: 3, print: 4, pastel: 5 }, BOARD = [[WHITE, .30, .88, 1], [NAVY, 1, .84, 1], [INKY, 1, .62, 1.2], [INKY, 1, .92, 1.5], [INKY, 1, .80, 1.2], [TEAL, 1, .72, 1]];
const CAM = 1.72, AIR = 170, ONE = new Float32Array([1, 0, 0, 1]);
const MAXV = 16000, TS = 11, PN = 120, NF = 10;

class World {
  constructor(canvas) {
    this.cv = canvas; const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance', desynchronized: false }); if (!gl) throw new Error('webgl2');
    canvas.style.imageRendering = 'pixelated';
    this.time = 0; this.fade = 1; this.hurt = 0; this.kick = 0; this.sway = 1; this.press = [0, 0, 0]; this.fl = [0, 0, 0]; this.J = new Float32Array(4); this.cam = new Float32Array(4); this.bend = new Float32Array(2); this.X = new Float32Array(4); this.light = new Float32Array(4); this.flash = 0; this.s = 0;
    this.buf = new Float32Array(MAXV * TS); this.n = 0; this.pt = new Float32Array(PN * 10); this.pi = 0; this.fxA = new Float32Array(NF * 3).fill(-99); this.fxI = 0; this.sections = [{ s: -1e9, kind: 'hall', e: .6 }];
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { this.init(); this.build(this.env || 'hell', this.seed || 1); this.lost = false; this.resize(); if (this.onback) this.onback(); });
  }
  async load(base = '') {
    const img = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = base + src; }); [this.iT, this.iS] = await Promise.all([img('art/tiles-34.png'), img('art/sky-34.png')]);
    this.init(); this.build('hell', 1); this.ready = true; this.resize();
  }
  init() {
    const gl = this.gl, prog = (v, f, names) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); } gl.linkProgram(p); const r = { p }; for (const n of names) r[n] = gl.getUniformLocation(p, n); return r; };
    this.pw = prog(VS, FS, ['uJ', 'uC', 'uO', 'uR', 'uB', 'uA', 'uF', 'uTi', 'uX', 'uPt', 'uSd', 'uK', 'uQ']); this.ps = prog(SV, SF, ['uJ', 'uC', 'uS', 'uZ', 'uH', 'uM', 'uSc', 'uS1', 'uX', 'uF', 'uR', 'uK', 'uQ']); this.pa = prog(AV, AF, ['uJ', 'uC', 'uB', 'uV', 'uW', 'uK1', 'uK2', 'uTm']); this.pt_ = prog(TV, TF, ['uA', 'uJ', 'uC', 'uB', 'uFd']);
    { const f = (min, mag, wr) => { const q = gl.createSampler(); gl.samplerParameteri(q, gl.TEXTURE_MIN_FILTER, min); gl.samplerParameteri(q, gl.TEXTURE_MAG_FILTER, mag); gl.samplerParameteri(q, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.samplerParameteri(q, gl.TEXTURE_WRAP_T, wr); return q; }; this.soft = [f(gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.REPEAT), f(gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE)]; }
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
    if (!ENV[env]) env = 'hell'; if (this.env === env && this.seed === seed) return; const E = ENV[env], r = rng(seed ^ 0x9e37), T = { ...E }, gl = this.gl; this.env = env; this.seed = seed; this.E = E; this.look = LOOKS[E.look || 'dots']; this.form = this.look ? ROUND : ROUGH;
    T.wall = (E.w || ['cob'])[r() * (E.w || ['']).length | 0]; T.odd = r() * 3 | 0; T.fence = r() < .5; T.open = T.open || r() < .4; const day = [null, ...E.day][r() * 3 | 0];
    const all = [], parts = this.parts = {}; let at = 0; const put = (n, f) => { const k = new Kit(); f(k); const c = k.v.length / 8; parts[n] = [at, c]; at += c; all.push(k.v); };
    for (let q = 0; q < 4; q++) for (let i = 0; i < VAR; i++) put(KINDS[q] + i, k => E.rooms[q](k, T, r)); if (E.arch) put('gate', E.arch); else { put('gate', k => gate(k, T)); put('door', k => door(k, T)); } (E.act || []).forEach((a, i) => put('act' + i, a.build));
    const d = new Float32Array(at * 8); let o = 0; for (const v of all) { d.set(v, o); o += v.length; } gl.bindBuffer(gl.ARRAY_BUFFER, this.bw); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); this.verts = at; this.acts = (E.act || []).map((a, i) => [a, parts['act' + i]]);
    const F = () => new Float32Array(3), c = this.col = { z: F(), h: F(), m: F(), sc: F(), k1: F(), k2: F(), f: new Float32Array(4), t: new Float32Array(4) }; rgb(day ? day[0] : E.sky[1], c.z, 0); rgb(day ? day[1] : E.sky[2], c.h, 0); rgb(E.sky[3], c.m, 0); rgb(E.fog, c.f, 0); rgb(day ? day[2] : E.tint, c.t, 0); if (day) for (let i = 0; i < 3; i++) c.f[i] = c.f[i] * .45 + (c.z[i] * .4 + c.h[i] * .5) * .55; c.f[3] = (E.dens || 1) / FAR; this.row = E.sky[0]; this.spin = r();
    if (E.sun) rgb(E.sun.col, c.sc, 0); rgb(E.air.c1, c.k1, 0); rgb(E.air.c2, c.k2, 0); this.turn = r() * 1000; this.fast = E.road[3]; this.Q = new Float32Array(12); { const q = E.inks || [0x0a0a10, 0x55555f, 0xe0342a, 0xf4f1e8], w = q[0].length ? q[r() * q.length | 0] : q; w.forEach((h, i) => rgb(h, this.Q, i * 3)); this.glow = 0; if (E.glow) { rgb(E.glow[r() * E.glow.length | 0], this.Q, 3); this.glow = 1; } } { const a = E.sun ? E.sun.az * 2.2 : -.5, n = Math.hypot(a, .75, -.62); this.Sd = new Float32Array([a / n, .75 / n, -.62 / n]); } this.o = { x: 0, y: 0, z: 0, r: 0, ax: 0, sy: 1 }; this.R = new Float32Array(4); this.wet = 1; this.air = [0, 0, 0];
    this.slow = 0; this.resize();
    this.at_ = KINDS.map(k => Array.from({ length: VAR }, (_, i) => parts[k + i])); this.roof = KINDS.map((k, i) => E.roof.includes(i) ? 0 : 1);
  }
  resize() {
    if (!this.gl || !this.cv) return; const w = this.w = this.cv.clientWidth || innerWidth, h = this.h = this.cv.clientHeight || innerHeight, wide = this.wide = w > h;
    // big dots, or a sharp picture that steps down by itself on a phone that can't keep up
    const res = this.look ? Math.min(window.devicePixelRatio || 1, 1.6) * (this.res || 1) : 1 / Math.max(2, Math.round(Math.min(w, h) / 270)), W = Math.ceil(w * res), H = Math.ceil(h * res); this.dot = 1 / res; if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; } this.W = W; this.H = H; this.cv.style.imageRendering = this.look ? 'auto' : 'pixelated';
    // the track: as wide as the screen on a phone held upright, never wider than thumbs reach
    const lw = Math.min(w / 3 * .965, wide ? 150 : 170), hit = h - Math.max(104, Math.min(170, h * (wide ? .2 : .165))), van = h * (wide ? .27 : .315), H_ = (hit - van) / lw, fx = wide ? 1.05 : 1.95, fy = fx * w / h; this.geo = { lw, hit, left: w / 2 - lw * 1.5 };
    this.J[0] = fx; this.J[1] = fy; this.J[2] = 1 - van / h * 2; this.J[3] = 0;
    // the ring lies this far out on the ground; a lane is this wide there; a note this long
    const D0 = this.D0 = CAM * fy / ((hit - van) / h * 2); this.lx = lw / w * 2 * D0 / fx; this.ly = lw / h * 2 * D0 / fy; this.zl = D0 / (H_ * 2.1);
  }
  // metres a millisecond, for the notes and the road alike
  pace(v) { this.v = v; }
  // a strong colour of this world, for the bits of text on top
  tone() { const c = this.look === 3 || this.look === 4 ? this.Q.subarray(6, 9) : this.look === 2 && this.glow ? this.Q.subarray(3, 6) : this.look === 2 ? this.col.sc : this.col.k1, m = Math.max(c[0], c[1], c[2], .01); return m < .05 ? '#ffffff' : `rgb(${[0, 1, 2].map(i => Math.round(255 * Math.min(1, c[i] / m))).join()})`; }
  setSections(list) { this.sections = list; this.cur = null; }
  at(s) { let r = this.sections[0]; for (let i = 0; i < this.sections.length; i++) { if (this.sections[i].s <= s) r = this.sections[i]; else break; } return r; }
  // ---- the track is written into one buffer, back to front. Shapes are ready-made
  // lists of corners, so writing them is plain number work and leaves no litter ----
  // corners: across, up, along, light, white?   place: lane x, metres from the ring, height; size sx sy sz
  stamp(M, x, m, y, sx, sy, sz, c, k, a) {
    const b = this.buf, n = M.length / 5, D = this.D0 + m; if (this.n + n > MAXV) return; let i = this.n * TS; this.n += n; const lx = this.lx, ly = this.ly, r = c[0], g = c[1], q = c[2];
    for (let o = 0, e = M.length; o < e; o += 5, i += TS) { const l = M[o + 3] * k, w = M[o + 4] > .5; b[i] = (x + M[o] * sx) * lx; b[i + 1] = (y + M[o + 1] * sy) * ly; b[i + 2] = D + M[o + 2] * sz; b[i + 3] = 1; b[i + 4] = w ? k : r * l; b[i + 5] = w ? k : g * l; b[i + 6] = w ? k : q * l; b[i + 7] = a; b[i + 8] = 0; b[i + 9] = 0; b[i + 10] = -1; }
  }
  // a flat piece lying on the track from m0 to m1 metres past the ring, cut so that it follows the bends
  strip(x0, x1, m0, m1, y, c, k0, k1, a0, a1, t = -1, v0 = 0, vk = 0) {
    const D0 = this.D0, za = Math.max(CUTS[0] * D0, D0 + m0), zb = Math.min(CUTS[CUTS.length - 1] * D0, D0 + m1), len = zb - za; if (len <= 0) return; let z = za;
    for (let i = 1; i < CUTS.length && z < zb; i++) { const e = CUTS[i] * D0; if (e <= z) continue; const q = Math.min(e, zb), p = (z - za) / len, w = (q - za) / len; this.quad(x0, x1, z, q, y, c, k0 + (k1 - k0) * p, k0 + (k1 - k0) * w, a0 + (a1 - a0) * p, a0 + (a1 - a0) * w, t, v0 + z * vk, v0 + q * vk); z = q; }
  }
  quad(x0, x1, z0, z1, y, c, k0, k1, a0, a1, t, v0, v1) {
    if (this.n + 6 > MAXV) return; const b = this.buf, X0 = x0 * this.lx, X1 = x1 * this.lx, Y = y * this.ly, r = c[0], g = c[1], q = c[2]; let i = this.n * TS; this.n += 6;
    for (let j = 0; j < 6; j++, i += TS) { const far = FARC[j] === 1, R = RIGHT[j] === 1, k = far ? k1 : k0; b[i] = R ? X1 : X0; b[i + 1] = Y; b[i + 2] = far ? z1 : z0; b[i + 3] = 1; b[i + 4] = r * k; b[i + 5] = g * k; b[i + 6] = q * k; b[i + 7] = far ? a1 : a0; b[i + 8] = R ? x1 : x0; b[i + 9] = far ? v1 : v0; b[i + 10] = t; }
  }
  ring(x, m, M, y, c, k, a, s = 1) { this.stamp(M, x, m, y, s, 1, s * this.zl, c, k, a); }
  puck(x, m, y, s, c, dead) { const F = m > 9 ? ROUGH : this.form; this.stamp(dead ? F.PUCKD : F.PUCK, x, m, y, s, s, s * this.zl, c, dead ? .5 : 1, 1); }
  // a note was hit (big: a hold finished). lane 0..2
  hit(l, big, j) { const n = big ? 12 : j === 'perfect' ? 7 : 4; this.fl[l] = 1; this.kick = Math.min(1, this.kick + .4); this.flash = Math.max(this.flash, big ? .5 : .3); const i = this.fxI = (this.fxI + 1) % NF; this.fxA[i * 3] = l; this.fxA[i * 3 + 1] = this.time; this.fxA[i * 3 + 2] = big ? 1 : 0; for (let k = 0; k < n; k++) this.chip(l, big ? 1.35 : 1); }
  chip(l, v) { const i = this.pi = (this.pi + 1) % PN, p = this.pt, o = i * 10, a = .3 + Math.random() * 2.5, s = (1.4 + Math.random() * 3.2) * v; p[o] = l - 1 + Math.cos(a) * .25; p[o + 1] = .15; p[o + 2] = (Math.random() - .5) * .3; p[o + 3] = Math.cos(a) * s * .7; p[o + 4] = Math.sin(a) * s + .8; p[o + 5] = Math.random() * 1.5 - .5; p[o + 6] = this.time; p[o + 7] = .35 + Math.random() * .3; p[o + 8] = .025 + Math.random() * .045; p[o + 9] = Math.random() < .3 ? 3 : l; }
  spark(l) { this.chip(l, .8); this.chip(l, 1); }
  // S: { s, beat 0..1, energy, track: null or { n, notes, tb0, tb1, tb2, roll, press, show, hot } }
  ride(dt, S) {
    // too slow? draw a little less sharp; if that doesn't help (a phone saving power runs at 30 a second whatever we do), go back and leave it
    if (this.look && !this.calm && dt < .049) { this.sum = (this.sum || 0) + dt; if (++this.slow >= 100) { const m = this.sum / this.slow; this.sum = 0; this.slow = 0; const r0 = this.res || 1; if (this.was && m > this.was * .87) { this.res = Math.min(1, r0 + .25); this.calm = true; this.resize(); } else if (m > .0215 && r0 > .5) { this.was = m; this.res = r0 - .25; this.resize(); } else this.was = 0; } }
    const t = this.time += dt, sec = this.at(S.s + 1.5), c = this.cam, b = this.bend, tr = S.track; this.cur = sec; this.s = S.s; this.kick *= Math.exp(-dt * 11); this.flash *= Math.exp(-dt * 8); this.hurt *= Math.exp(-dt * 5);
    const E = this.E, R = E.road, w = this.sway, h = w ? 1 : .5, q0 = S.s + this.turn, k = this.fast;   // the road turns, climbs and leans in this world's own way
    b[0] = .0011 * (.35 + 1.1 * R[0]) * h * (Math.sin(q0 * .021 / k) + .6 * Math.sin(q0 * .047 / k + 1)); b[1] = .00055 * (.2 + R[1]) * h * (Math.sin(q0 * .026 / k + 2) + .4 * Math.sin(q0 * .061 / k));
    const D = this.D0, ro = -b[0] * 34 * R[2] * h; c[2] = Math.sin(ro); c[3] = Math.cos(ro); c[1] = CAM + b[1] * D * D - this.kick * .012 * w; c[0] = b[0] * D * D + (c[1] - b[1] * D * D) * c[2] / c[3]; this.yaw = (this.yaw || 0) + b[0] * dt * 60 * .06;
    const A = E.air, up = this.roof[sec.k | 0]; this.wet += (up - this.wet) * Math.min(1, dt * 2); this.air[0] += A.vx * dt; this.air[1] += A.vy * dt; this.air[2] = S.s; for (let i = 0; i < 2; i++) this.air[i] %= i ? 13 : 26;
    this.X[0] = S.beat; this.X[1] = t; this.X[2] = Math.floor(t * 7) % 2; this.X[3] = this.fade; const q = this.light, e = this.col.t; q[0] = e[0]; q[1] = e[1]; q[2] = e[2]; q[3] = (.80 + .22 * (sec.e || .6)) * (1 + .07 * S.beat); this.pf = this.flash + S.beat * .05;
    this.n = 0; if (tr) this.lay(tr, S.beat, dt);
  }
  lay(tr, beat, dt) {
    const Z = this.zl, sh = tr.show, t = this.time, v = this.v, F = this.form, E = FADE[1], N0 = -9, lk = this.look, B = BOARD[lk], ls = B[3], roll = lk ? 0 : this.s % 1.4;
    // the boards, one per lane, lying on the road and moving with it
    for (let l = 0; l < 3; l++) { const c = LANE[l]; this.press[l] += ((tr.press[l] ? 1 : 0) - this.press[l]) * (1 - Math.exp(-dt * (tr.press[l] ? 60 : 16))); this.fl[l] *= Math.exp(-dt * 9); const x0 = l - 1.5, x1 = l - .5; this.strip(x0, x1, N0, E, 0, B[0], B[1], B[1] * .8, sh * B[2], sh * B[2] * .92, lk ? -1 : X.grate, (roll - this.D0) / 1.4, 1 / 1.4); const g = this.press[l] * .30 + this.fl[l] * .55; if (g > .02) this.strip(x0, x1, N0, 7, .001, c, .9, .9, g * sh, 0); }
    // beat lines, heavier on the first beat of a bar
    if (tr.tb1 > 1) for (let q = tr.tb0, k = tr.tb2; q * v < E; q += tr.tb1, k++) { const m = q * v, bar = k % 4 === 0; if (m > 13 && !bar) continue; const h = (bar ? .16 : .07) * Z * (1 + m * .06); this.strip(-1.5, 1.5, m - h, m + h, .001, WHITE, bar ? .75 : .42, bar ? .75 : .42, sh * .85, sh * .85); }
    for (let l = 0; l < 2; l++) this.strip(l - .5 - .012 * ls, l - .5 + .012 * ls, N0, E, .002, WHITE, .5, .45, sh * .8, sh * .5);
    for (let q = -1; q < 2; q += 2) { const a = q * 1.5, b = q * 1.575, k = .55 + .45 * beat; this.strip(Math.min(a, b), Math.max(a, b), N0, E, .003, lk === 2 ? LANE[q < 0 ? 0 : 2] : WHITE, k * (lk === 2 ? 1.3 : .8), k * (lk === 2 ? 1.2 : .7), sh, sh); }
    // where notes land
    for (let l = 0; l < 3; l++) { const c = LANE[l], p = this.press[l], f = this.fl[l]; this.ring(l - 1, 0, F.DISC, .003, GREY, .35, sh); this.ring(l - 1, 0, F.RIMR, .004, c, .62 + .38 * p + .15 * beat, sh); if (p > .1 || f > .1) this.ring(l - 1, 0, F.IN, .004, c, .9, Math.min(1, p * .45 + f * .6) * sh); else this.ring(l - 1, 0, F.DOT, .004, c, .5, sh); }
    for (let i = 0; i < tr.n; i++) { const n = tr.notes[i], x = n.l - 1, c = n.dead ? GREY : LANE[n.l], a = n.u * v; if (n.u1 > n.u) { const z = Math.min(E, n.u1 * v); this.strip(x - .23, x + .23, a, z, .004, c, n.on ? .55 : .34, n.on ? .55 : .34, sh, sh); this.strip(x - .15, x + .15, a, z, .005, c, n.on ? 1.25 : .85, n.on ? 1.25 : .7, sh, sh); if (!n.dead) { const g = .62, o = n.on ? (t * 7) % g : 0; let m = 0; for (let q = n.u1 * v - o; q > a && m < 16; q -= g, m++) if (q < 16) this.strip(x - .15, x + .15, q - .07, q, .006, WHITE, .9, .9, sh * .55, sh * .55); } } if (n.pair) this.strip(-1, 1, a - .07 * Z, a + .07 * Z, .05, WHITE, .8, .8, .5 * sh, .5 * sh); }
    for (let i = 0; i < tr.n; i++) { const n = tr.notes[i]; this.puck(n.l - 1, n.u * v, n.on ? .02 + .02 * Math.sin(t * 40) : 0, 1, n.dead ? GREY : LANE[n.l], n.dead); }
    // hits: a flat ring that opens, a column of light in three steps, and chips
    for (let i = 0; i < NF; i++) { const a = (t - this.fxA[i * 3 + 1]) / .32; if (a < 0 || a >= 1) continue; const l = this.fxA[i * 3], x = l - 1, g = this.fxA[i * 3 + 2], q = lk ? a : Math.floor(a * 5) / 5, r = .5 + q * (g ? .75 : .45); this.ring(x, 0, F.OPEN, .01, WHITE, 1, 1 - q, r + .1); const h = (g ? 2 : 1.3) * (1 - q), w = .34 * (1 - q); this.stamp(CARD, x, 0, 0, w, h, 1, LANE[l], 1.15, .35 * (1 - q)); this.stamp(CARD, x, 0, 0, w * .45, h * .8, 1, WHITE, 1, .5 * (1 - q)); }
    const p = this.pt; for (let i = 0; i < PN; i++) { const o = i * 10, a = t - p[o + 6], k = a / p[o + 7]; if (!(a >= 0) || k >= 1 || !p[o + 7]) continue; const s = p[o + 8] * (1 - k * .5), x = p[o] + p[o + 3] * a, y = Math.max(0, p[o + 1] + p[o + 4] * a - 5 * a * a), m = p[o + 2] * Z + p[o + 5] * a * Z, c = p[o + 9] > 2.5 ? WHITE : LANE[p[o + 9]]; this.stamp(CARD, x, m, y, s, s * 2, 1, c, 1.1, 1); }
  }
  draw() {
    if (this.lost) return; const gl = this.gl, P = this.pw, C = this.col, A = this.parts, S = this.s, E = this.E, D = E.sun, bt = this.X[0]; let calls = 0, vs = 0; gl.viewport(0, 0, this.W, this.H); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    gl.useProgram(P.p); gl.bindVertexArray(this.vw); gl.uniform1i(P.uA, 0); gl.uniform4fv(P.uJ, this.J); gl.uniform4fv(P.uC, this.cam); gl.uniform2fv(P.uB, this.bend); gl.uniform4fv(P.uF, C.f); gl.uniform4fv(P.uTi, this.light); gl.uniform4fv(P.uX, this.X); gl.uniform2f(P.uPt, this.pf, E.sat === undefined ? 1 : E.sat); gl.uniform4fv(P.uR, ONE); const lk = this.look, kn = Math.max(1, this.W / this.w); gl.bindSampler(0, lk ? this.soft[0] : null); gl.bindSampler(1, lk ? this.soft[1] : null); gl.uniform3fv(P.uSd, this.Sd); gl.uniform4f(P.uK, lk, kn, this.glow, 0); gl.uniform3fv(P.uQ, this.Q);
    const i0 = Math.floor((S - .5) / L); for (let i = i0; i <= i0 + VIEW; i++) { const q = this.at(i * L + L / 2), h = (Math.imul(i ^ 0x5bd1, 2654435761) >>> 0) % VAR, a = this.at_[q.k | 0][h]; gl.uniform4f(P.uO, i * L - S, 0, 0, 0); gl.drawArrays(gl.TRIANGLES, a[0], a[1]); calls++; vs += a[1]; }
    // between the parts of the song: an arch, or a wall whose door slides up as you come near
    for (let i = 1; i < this.sections.length; i++) { const d = Math.round(this.sections[i].s / L) * L - S; if (d < -1 || d > FAR) continue; gl.uniform4f(P.uO, d, 0, 0, 0); gl.drawArrays(gl.TRIANGLES, A.gate[0], A.gate[1]); const up = A.door ? Math.max(0, Math.min(1, (50 - d) / 15)) : 1; if (up < 1) { gl.uniform4f(P.uO, d, Math.round(up * 24) / 24 * DOOR[1], 0, 0); gl.drawArrays(gl.TRIANGLES, A.door[0], A.door[1]); calls++; } calls++; vs += A.gate[1]; }
    // what moves
    const o = this.o, R = this.R, t = this.time; for (let j = 0; j < this.acts.length; j++) { const a = this.acts[j][0], g = this.acts[j][1], span = a.n * a.every; for (let i = 0; i < a.n; i++) { let d = (i * a.every + a.v * t - S) % span; if (d < 0) d += span; d -= 9; if (d > FAR || d < -8) continue; o.x = o.y = o.z = o.r = o.ax = 0; o.sy = 1; a.f(o, i, t, bt); R[0] = Math.cos(o.r); R[1] = Math.sin(o.r); R[2] = o.ax; R[3] = o.sy; gl.uniform4fv(P.uR, R); gl.uniform4f(P.uO, d + o.z, o.y, o.x, 0); gl.drawArrays(gl.TRIANGLES, g[0], g[1]); calls++; vs += g[1]; } }
    if (this.wet > .02) { const K = this.pa, a = E.air, n = Math.round(a.n * this.wet) * 6; gl.useProgram(K.p); gl.bindVertexArray(this.va); gl.uniform4fv(K.uJ, this.J); gl.uniform4fv(K.uC, this.cam); gl.uniform2fv(K.uB, this.bend); gl.uniform4f(K.uV, this.air[0], this.air[1], this.air[2], a.sway); gl.uniform4f(K.uW, a.size, a.tall, this.fade, 0); gl.uniform3fv(K.uK1, C.k1); gl.uniform3fv(K.uK2, C.k2); gl.uniform1f(K.uTm, t); gl.drawArrays(gl.TRIANGLES, 0, n); calls++; vs += n; }
    const K = this.ps, yw = this.yaw || 0, hy = this.bend[1] * 26; gl.useProgram(K.p); gl.bindVertexArray(this.vs); gl.uniform1i(K.uS, 1); gl.uniform4f(K.uK, lk, kn, 0, 0); gl.uniform3fv(K.uQ, this.Q); gl.uniform4fv(K.uJ, this.J); gl.uniform4fv(K.uC, this.cam); gl.uniform3fv(K.uZ, C.z); gl.uniform3fv(K.uH, C.h); gl.uniform3fv(K.uM, C.m); gl.uniform3fv(K.uSc, C.sc); gl.uniform4f(K.uS1, D ? D.az - this.bend[0] * 40 : 0, D ? D.el : 0, D ? D.size : 1, D ? D.style : 0); gl.uniform4fv(K.uX, this.X); gl.uniform4fv(K.uF, C.f); gl.uniform3f(K.uR, this.row, this.spin + yw * .3 + this.bend[0] * 17, hy); gl.drawArrays(gl.TRIANGLES, 0, 3); calls++;
    if (this.n) { gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.useProgram(this.pt_.p); gl.uniform1i(this.pt_.uA, 0); gl.uniform4fv(this.pt_.uJ, this.J); gl.uniform4fv(this.pt_.uC, this.cam); gl.uniform2fv(this.pt_.uB, this.bend); gl.uniform2f(this.pt_.uFd, FADE[0], FADE[1]); gl.bindVertexArray(this.vt); gl.bindBuffer(gl.ARRAY_BUFFER, this.bt); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.buf, 0, this.n * TS); gl.drawArrays(gl.TRIANGLES, 0, this.n); calls++; vs += this.n; }
    this.calls = calls; this.tris = vs / 3;
  }
}
World.L = L; World.ENV = NAMES; World.KINDS = KINDS; window.TTWorld = World;
})();
