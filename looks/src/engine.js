// The 3D looks. Every object lives in straight "track space" (x across, y up, z = -distance) and is bent
// along the road in the vertex shader. One renderer, one scene per look, HDR with glow and grading.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
export { T, RoundedBoxGeometry, mergeGeometries };
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, k) => a + (b - a) * k, ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const h1 = n => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
export const rng = s => { let a = s >>> 0 || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
export const V = (x, y, z) => new T.Vector3(x, y, z), C = (h, k = 1) => new T.Color(h).multiplyScalar(k);
export let R, scene = null; export const cam = new T.PerspectiveCamera(60, .46, .1, 1500);
export const setScene = s => { scene = s; };
export function start(canvas) { R = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance' }); R.toneMapping = T.NoToneMapping; R.outputColorSpace = T.LinearSRGBColorSpace; R.autoClear = false; R.info.autoReset = false; R.debug.checkShaderErrors = !!window.LOOK_DEBUG; return R; }

// ---- the bend: a texture of places and turns, one every ds units from `back` on
export const N = 640; const pd = new Float32Array(N * 2 * 4), ptex = new T.DataTexture(pd, N, 2, T.RGBAFormat, T.FloatType); ptex.needsUpdate = true;
// soft noise that repeats every 16, made once, instead of sums in every pixel
const noiseTex = (() => { const n = 512, o = new Uint8Array(n * n * 4), r = rng(77); const sum = new Float32Array(n * n), one = new Float32Array(n * n); let a = .5;
  for (let oct = 0, per = 16; oct < 5; oct++, per *= 2, a *= .5) { const g = Float32Array.from({ length: per * per }, r), c = n / per; for (let y = 0; y < n; y++) { const fy = y / c, iy = fy | 0; let v = fy - iy; v = v * v * (3 - 2 * v); const y0 = iy * per, y1 = (iy + 1) % per * per; for (let x = 0; x < n; x++) { const fx = x / c, ix = fx | 0; let u = fx - ix; u = u * u * (3 - 2 * u); const x1 = (ix + 1) % per, q = (g[y0 + ix] * (1 - u) + g[y0 + x1] * u) * (1 - v) + (g[y1 + ix] * (1 - u) + g[y1 + x1] * u) * v; sum[y * n + x] += a * q; if (!oct) one[y * n + x] = q; } } }
  for (let i = 0; i < n * n; i++) { o[i * 4] = sum[i] * 255; o[i * 4 + 1] = one[i] * 255; o[i * 4 + 3] = 255; } const t = new T.DataTexture(o, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; })();
export const U = { pt: { value: ptex }, pr: { value: V(-20, .6, 0) }, s0: { value: 0 }, tm: { value: 0 }, fogC: { value: C('#000') }, fogG: { value: C('#000') }, fogD: { value: V(0, 0, -1) }, fogK: { value: new T.Vector4(.01, 0, 0, 1) }, padP: { value: [V(-2, 0, 0), V(0, 0, 0), V(2, 0, 0)] }, padC: { value: [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)] }, pulse: { value: 0 }, nzT: { value: noiseTex } };
const q = new T.Quaternion(), dq = new T.Quaternion(), p = V(0, 0, 0), f = V(0, 0, 0), e3 = new T.Euler(), rate = [0, 0, 0];
const store = i => { let k = i * 4; pd[k] = p.x; pd[k + 1] = p.y; pd[k + 2] = p.z; k = (N + i) * 4; pd[k] = q.x; pd[k + 1] = q.y; pd[k + 2] = q.z; pd[k + 3] = q.w; };
// turn(u, out): how fast the road yaws, pitches and rolls, u units past the buttons
export function setPath(turn, s0, ds = .6, back = -20) {
  U.pr.value.set(back, ds, 0); U.s0.value = s0; const i0 = Math.round(-back / ds);
  for (let d = 1; d > -2; d -= 2) { q.identity(); p.set(0, 0, 0); store(i0); for (let i = i0 + d; i >= 0 && i < N; i += d) { turn((i - i0 - d * .5) * ds, rate); const h = ds * d * .5; e3.set(rate[1] * h, rate[0] * h, rate[2] * h); dq.setFromEuler(e3); q.multiply(dq); f.set(0, 0, -ds * d).applyQuaternion(q); p.add(f); q.multiply(dq).normalize(); store(i); } }
  ptex.needsUpdate = true;
}
// the same, from a road laid out beforehand: at(s, pos, quat). Returns nothing; P and Q get the place of the buttons
const p0 = V(0, 0, 0), qi = new T.Quaternion();
export function setRoute(at, s0, P, Q, ds = .6, back = -20) { U.pr.value.set(back, ds, 0); U.s0.value = s0; at(s0, P, Q); qi.copy(Q).invert(); p0.copy(P); for (let i = 0; i < N; i++) { at(s0 + back + i * ds, p, q); p.sub(p0).applyQuaternion(qi); q.premultiply(qi); store(i); } ptex.needsUpdate = true; }

const BEND = `uniform sampler2D pt;uniform vec3 pr;uniform float s0;varying vec3 vBW;varying float vU,vPX,vPY;
vec3 qr(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
vec4 bq_(float z){float x=clamp((-z-s0-pr.x)/pr.y,0.,${N - 2}.);float i=floor(x);vec4 a=texelFetch(pt,ivec2(int(i),1),0),b=texelFetch(pt,ivec2(int(i)+1,1),0);if(dot(a,b)<0.)b=-b;return normalize(mix(a,b,x-i));}
vec3 bend(vec3 w){float x0=(-w.z-s0-pr.x)/pr.y,x=clamp(x0,0.,${N - 2}.);float i=floor(x);vec3 a=texelFetch(pt,ivec2(int(i),0),0).xyz,b=texelFetch(pt,ivec2(int(i)+1,0),0).xyz;return mix(a,b,x-i)+qr(bq_(w.z),vec3(w.x,w.y,-(x0-x)*pr.y));}
`;
// far out to the sides the land follows a smoother line, or it would fold over itself on the inside of a bend
const WIDE = `vec3 bendW(vec3 w){float e=w.x-clamp(w.x,-40.,40.);vec4 a=bq_(w.z),b=bq_(w.z-60.),c=bq_(w.z+60.);b*=sign(dot(a,b)+1e-6);c*=sign(dot(a,c)+1e-6);return bend(vec3(w.x-e,w.yz))+qr(normalize(a+b+c),vec3(e,0.,0.));}
`;
const IDN = `varying vec3 vBW;varying float vU,vPX,vPY;`;
const FOGF = `uniform vec3 fogC,fogG,fogD;uniform vec4 fogK;uniform vec3 padP[3],padC[3];varying vec3 vBW;varying float vU,vPX,vPY;`;
export const NOISE = `uniform sampler2D nzT;float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float vn(vec2 p){return texture2D(nzT,p*.0625).g;}float fbm(vec2 p){return texture2D(nzT,p*.0625).r;}`;
export function patch(m, { bend = true, pad = 1, fog = 1, frag = '', fhead = '', vert = '', vhead = '', key = '', albedo = 'diffuseColor.rgb', map = '', rough = '', u = {} } = {}) {
  m.fog = false; m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, u); let v = s.vertexShader, g = s.fragmentShader; const I = 'mat4 _im=modelMatrix;\n#ifdef USE_INSTANCING\n_im=modelMatrix*instanceMatrix;\n#endif\n';
    v = v.replace('void main() {', (bend ? BEND + (bend === 2 ? WIDE : '') : IDN + 'uniform float s0;') + vhead + 'void main() {' + I);
    if (bend) v = v.replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\n{vec4 bq=bq_((_im*vec4(position,1.)).z);vec3 n=inverseTransformDirection(transformedNormal,viewMatrix);transformedNormal=normalize((viewMatrix*vec4(qr(bq,n),0.)).xyz);}');
    v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vert).replace('#include <project_vertex>', `vec4 _w=_im*vec4(transformed,1.);vU=-_w.z-s0;vPX=_w.x;vPY=_w.y;${bend === 2 ? 'vBW=bendW(_w.xyz);' : bend ? 'vBW=bend(_w.xyz);' : 'vBW=_w.xyz;'}vec4 mvPosition=viewMatrix*vec4(vBW,1.);gl_Position=projectionMatrix*mvPosition;`).replace('#include <worldpos_vertex>', 'vec4 worldPosition=vec4(vBW,1.);');
    g = g.replace('void main() {', FOGF + fhead + 'void main() {'); if (map) g = g.replace('#include <map_fragment>', map); if (rough) g = g.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + rough);
    g = g.replace('#include <opaque_fragment>', `${pad ? `for(int i=0;i<3;i++){vec3 d=vBW-padP[i];outgoingLight+=(${albedo}+.02)*padC[i]*${(pad).toFixed(2)}/(1.+dot(d,d)*.12);}` : ''}${frag}
#include <opaque_fragment>`).replace('#include <fog_fragment>', fog ? `{vec3 d=vBW-cameraPosition;float l=length(d);float k=1.-exp(-pow(l*fogK.x,1.5));k=max(k,(1.-exp(-l*.02))*clamp((fogK.y-vBW.y)*fogK.z,0.,1.));vec3 fc=mix(fogC,fogG,pow(max(dot(d/l,fogD),0.),fogK.w));${fog === 2 ? 'gl_FragColor.rgb*=1.-k;' : 'gl_FragColor.rgb=mix(gl_FragColor.rgb,fc,k);'}}` : '');
    s.vertexShader = v; s.fragmentShader = g;
  };
  const id = [bend, pad, fog, key || frag + vert + fhead + vhead, albedo, map, rough].join('|'); m.customProgramCacheKey = () => id; return m;
}
export const std = (o, x) => patch(new T.MeshStandardMaterial(o), x), phy = (o, x) => patch(new T.MeshPhysicalMaterial(o), x), bas = (o, x) => patch(new T.MeshBasicMaterial(o), { pad: 0, ...x });
export const glow = (o, x) => bas({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, ...o }, { fog: 2, ...x });
export function mesh(g, m, par = scene) { const o = new T.Mesh(g, m); o.frustumCulled = false; par && par.add(o); return o; }
export function inst(g, m, n, par = scene) { const o = new T.InstancedMesh(g, m, n); o.frustumCulled = false; o.instanceMatrix.setUsage(T.DynamicDrawUsage); o.count = 0; par && par.add(o); return o; }
const _m = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler(), _s = V(1, 1, 1), _p = V(0, 0, 0);
export function put(o, i, x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) {
  if (i >= o.instanceMatrix.count) return; const a = o.instanceMatrix.array, k = i * 16; if (i >= o.count) o.count = i + 1; o.instanceMatrix.needsUpdate = true;
  if (!rx && !ry && !rz) { a[k] = sx; a[k + 1] = a[k + 2] = a[k + 3] = a[k + 4] = 0; a[k + 5] = sy; a[k + 6] = a[k + 7] = a[k + 8] = a[k + 9] = 0; a[k + 10] = sz; a[k + 11] = 0; a[k + 12] = x; a[k + 13] = y; a[k + 14] = z; a[k + 15] = 1; return; }
  _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)); _m.toArray(a, k);
}
export function tint(o, i, c, k = 1) { if (i >= o.instanceMatrix.count) return; if (!o.instanceColor) { o.instanceColor = new T.InstancedBufferAttribute(new Float32Array(o.instanceMatrix.count * 3).fill(1), 3); o.instanceColor.setUsage(T.DynamicDrawUsage); } const a = o.instanceColor.array; a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k; o.instanceColor.needsUpdate = true; }
export function envFrom(fn, blur = .02) { const s = new T.Scene(); fn(s); const g = new T.PMREMGenerator(R); R.autoClear = true; const rt = g.fromScene(s, blur, .1, 500); R.autoClear = false; g.dispose(); s.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); scene.userData.rts.push(rt); return rt.texture; }
export const softbox = (s, c, k, x, y, z, w, h) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: C(c, k), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); return m; };
export const domeEnv = (s, top, mid, bot) => s.add(new T.Mesh(new T.SphereGeometry(200, 32, 24), new T.ShaderMaterial({ side: 1, uniforms: { a: { value: C(top) }, b: { value: C(mid) }, c: { value: C(bot) } }, vertexShader: 'varying vec3 v;void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 v;uniform vec3 a,b,c;void main(){float y=normalize(v).y;gl_FragColor=vec4(y>0.?mix(b,a,pow(y,.6)):mix(b,c,pow(-y,.5)),1.);}' })));
let base = 'looks/'; export const setBase = b => { base = b; };
export const aniso = () => Math.min(4, R.capabilities.getMaxAnisotropy());
const fetch_ = async u => { const r = await fetch(base + u); if (!r.ok) throw new Error(u + ' ' + r.status); return r; };
// pictures go up as plain images: Safari decodes those off the main thread too
export const tex = async (u, o = {}) => { const im = new Image(); im.src = base + u; await im.decode(); const t = new T.Texture(im); t.flipY = !o.raw; t.colorSpace = o.lin ? T.NoColorSpace : T.SRGBColorSpace; t.wrapS = t.wrapT = o.clamp || o.raw ? T.ClampToEdgeWrapping : T.RepeatWrapping; t.anisotropy = aniso(); if (o.ch) t.channel = o.ch; t.needsUpdate = true; scene.userData.texs.push(t); return t; };
export function norm(img, k = 3, n = 512) { const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, n, n); const d = g.getImageData(0, 0, n, n).data, l = new Float32Array(n * n), o = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) l[i] = (d[i * 4] * .3 + d[i * 4 + 1] * .6 + d[i * 4 + 2] * .1) / 255; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const xa = y * n + (x + n - 1) % n, xb = y * n + (x + 1) % n, ya = (y + n - 1) % n * n + x, yb = (y + 1) % n * n + x, a = (l[xa] - l[xb]) * k, b = (l[yb] - l[ya]) * k, w = Math.hypot(a, b, 1), i = ((n - 1 - y) * n + x) * 4; o[i] = (a / w * .5 + .5) * 255; o[i + 1] = (b / w * .5 + .5) * 255; o[i + 2] = (1 / w * .5 + .5) * 255; o[i + 3] = 255; } const t = new T.DataTexture(o, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = aniso(); t.needsUpdate = true; scene.userData.texs.push(t); return t; }
export const ctex = (w, h, fn, o = {}) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = o.lin ? T.NoColorSpace : T.SRGBColorSpace; t.wrapS = t.wrapT = o.clamp ? T.ClampToEdgeWrapping : T.RepeatWrapping; t.anisotropy = R ? aniso() : 1; if (scene) scene.userData.texs.push(t); return t; };
export const lathe = (pts, n = 40) => new T.LatheGeometry(pts.map(a => new T.Vector2(a[0], a[1])), n);
export const box = (w, h, d, r = .05, s = 2) => new RoundedBoxGeometry(w, h, d, s, r);

// ---- modules baked in Blender: small quantised files, two levels of detail
export async function pack(name) {
  const [buf, info] = await Promise.all([fetch_(`art/${name}.bin`).then(async r => { const raw = new Uint8Array(await r.arrayBuffer()); if (raw[0] !== 0x1f) return raw.buffer; if (window.DecompressionStream) return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); throw new Error('gzip'); }), fetch_(`art/${name}.json`).then(r => r.json())]);
  const n = new DataView(buf).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), o = 4 + n, out = {};
  for (const h of H) { const A = (K, at, len, k, nm) => new T.BufferAttribute(new K(buf.slice(o + at, o + at + len * K.BYTES_PER_ELEMENT)), k, nm), pos = A(Uint16Array, h.p, h.nv * 4, 4, true), nor = A(Int8Array, h.n, h.nv * 4, 4, true), l = A(Uint16Array, h.l, h.nv * 2, 2, true), ix = new (h.w === 2 ? Uint16Array : Uint32Array)(buf.slice(o + h.i, o + h.i + (h.ni + h.nf) * h.w));
    // positions as floats: the bend needs them where they are
    const P = new Float32Array(h.nv * 3), a = pos.array; for (let i = 0; i < h.nv; i++) for (let k = 0; k < 3; k++) P[i * 3 + k] = h.lo[k] + a[i * 4 + k] / 65535 * h.sz; const at = { position: new T.BufferAttribute(P, 3), normal: nor, uv1: l };
    if (h.u !== undefined) { const u = new Uint16Array(buf.slice(o + h.u, o + h.u + h.nv * 4)), F = new Float32Array(h.nv * 2); for (let i = 0; i < h.nv * 2; i++) F[i] = h.ul[i & 1] + u[i] / 65535 * h.us; at.uv = new T.BufferAttribute(F, 2); } if (h.c !== undefined) at.col = A(Uint8Array, h.c, h.nv * 4, 4, true);
    const mk = ix_ => { const g = new T.BufferGeometry(); for (const k in at) g.setAttribute(k, at[k]); g.setIndex(new T.BufferAttribute(ix_, 1)); return g; }; out[h.g] = [mk(ix.subarray(0, h.ni)), mk(ix.subarray(h.ni))]; }
  return { parts: out, mx: info.mx, lm: await tex(`art/${name}.webp`, { raw: 1, ch: 1 }) };
}
// put(i, z, sz, near): one copy of the module
export async function module_(name, mk, max = 10, li = 1) {
  const P = await pack(name), M = []; for (const k in P.parts) { const m = mk(k, P.lm, Math.PI * li * P.mx); if (!m) continue; M.push([inst(P.parts[k][0], m, 4), inst(P.parts[k][1], m, max)]); }
  return { M, clear() { for (const a of M) a[0].count = a[1].count = 0; }, put(x, y, z, near, sz = 1, s = 1) { for (const a of M) { const o = a[near && a[0].count < 4 ? 0 : 1]; put(o, o.count, x, y, z, s, s, s * sz); } } };
}

// ---- hits: sparks that fly from the last eight
const EV = { ev: { value: Array.from({ length: 8 }, () => new T.Vector4(0, -9, 0, 0)) }, evC: { value: Array.from({ length: 8 }, () => V(1, 1, 1)) } };
export function sparks({ n = 70, size = .05, len = .13, v = 9, g = 16, life = .65, up = 1, bright = 5 } = {}) {
  n = Math.round(n * .8); const M = n * 8, b = new T.InstancedBufferGeometry(), pl = new T.PlaneGeometry(1, 1); b.index = pl.index; b.setAttribute('position', pl.attributes.position); const a = new Float32Array(M * 4), r = rng(5); for (let i = 0; i < M; i++) a.set([Math.floor(i / n), r(), r(), r()], i * 4); b.setAttribute('a', new T.InstancedBufferAttribute(a, 4)); b.instanceCount = M;
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: 2, uniforms: { ...EV }, vertexShader: `attribute vec4 a;uniform vec4 ev[8];uniform vec3 evC[8];varying vec3 vc;varying vec2 q;vec3 P(vec3 o,vec3 d,float t){float k=(1.-exp(-t*2.2))/2.2;return o+d*k-vec3(0.,${g.toFixed(2)}*t*t*.5,0.);}
void main(){vec4 e=ev[int(a.x)];float L=${life.toFixed(2)}*(.35+.65*a.w),t=e.y;float an=a.y*6.283,sp=${v.toFixed(2)}*(.25+a.z);vec3 d=vec3(cos(an)*(.35+.65*a.w),(.5+a.z*1.4)*${up.toFixed(2)},sin(an)*.8)*sp;vec3 o=vec3(e.x+cos(an)*.7,.35,sin(an)*.7);vec3 A=P(o,d,t),B=P(o,d,max(0.,t-${len.toFixed(3)}*.35));vec4 a4=viewMatrix*vec4(A,1.),b4=viewMatrix*vec4(B,1.);vec2 dir=normalize(a4.xy/a4.z-b4.xy/b4.z+vec2(1.3e-5,1e-5));vec4 c=mix(b4,a4,position.y+.5);c.xy+=vec2(-dir.y,dir.x)*position.x*${size.toFixed(3)}*(1.-t/L);q=position.xy;vc=(t<0.||t>L||e.z<.5)?vec3(0.):mix(evC[int(a.x)],vec3(1.),.35*(1.-t/L))*${bright.toFixed(1)}*e.w*pow(1.-t/L,1.5);gl_Position=vc==vec3(0.)?vec4(2.,2.,2.,1.):projectionMatrix*c;}`, fragmentShader: 'varying vec3 vc;varying vec2 q;void main(){float k=clamp((1.-abs(q.x)*2.)*(q.y+.5),0.,1.);gl_FragColor=vec4(vc*k,1.);}' });
  const o = new T.Mesh(b, m); o.frustumCulled = false; o.renderOrder = 20; scene.add(o); return o;
}
export function setHits(S, xs, cols) { let any = false; for (let i = 0; i < 8; i++) { const h = S.hits[i], e = EV.ev.value[i], a = (S.t - h.t) / 1000; if (h.l >= 0 && a >= 0 && a < 1.2) { const c = cols[h.l]; e.set(xs[h.l], a, 1, h.k); EV.evC.value[i].set(c.r, c.g, c.b); any = true; } else e.set(0, -9, 0, 0); } return any; }
// ---- dust, embers, snow and speed streaks: a box of points round the camera that wraps
export function drift({ n = 400, box = [30, 20, 60], size = .05, vel = [0, 1, 0], len = 0, wob = .6, colA = '#fff', colB = '#fff', bright = 2, seed = 3, near = 1.5, soft = 1 }) {
  const b = new T.InstancedBufferGeometry(), pl = new T.PlaneGeometry(1, 1); b.index = pl.index; b.setAttribute('position', pl.attributes.position); const a = new Float32Array(n * 4), r = rng(seed); for (let i = 0; i < n * 4; i++) a[i] = r(); b.setAttribute('a', new T.InstancedBufferAttribute(a, 4)); b.instanceCount = n; const u = { B: { value: V(...box) }, vl: { value: V(...vel) }, A: { value: C(colA, bright) }, D: { value: C(colB, bright) }, k: { value: 1 }, tm: U.tm };
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: soft ? T.AdditiveBlending : T.NormalBlending, side: 2, uniforms: u, vertexShader: `attribute vec4 a;uniform vec3 B,vl,A,D;uniform float tm,k;varying vec4 vc;varying vec2 q;
void main(){vec3 p=a.xyz*B+vl*tm*(.6+.8*a.w)+${wob.toFixed(2)}*vec3(sin(tm*(1.+a.x)+a.y*40.),sin(tm*.8+a.z*50.),cos(tm*(.7+a.y)+a.x*60.));p=(fract(p/B)-vec3(.5,.35,1.))*B+vec3(0.,0.,6.);vec4 c=viewMatrix*vec4(p,1.);float s=${size.toFixed(4)}*(.35+a.w*a.w*1.4);vec2 dir=vec2(0.,1.);${len ? `vec4 e=viewMatrix*vec4(p-normalize(vl+vec3(1e-4))*${len.toFixed(2)}*(.5+a.w),1.);dir=normalize(e.xy/e.z-c.xy/c.z+vec2(1.3e-5,1e-5));c=mix(c,e,position.y+.5);c.xy+=vec2(-dir.y,dir.x)*position.x*s;` : 'c.xy+=position.xy*s;'}q=position.xy;float f=smoothstep(${near.toFixed(1)},${(near * 2.5).toFixed(1)},-c.z)*(1.-smoothstep(B.z*.6,B.z*.95,-c.z));vc=vec4(mix(A,D,a.x),f*k*(.5+.5*sin(tm*3.*a.y+a.z*30.)*${len ? '0.' : '1.'}));gl_Position=projectionMatrix*c;}`, fragmentShader: `varying vec4 vc;varying vec2 q;void main(){float r=${len ? 'clamp(1.-abs(q.x)*2.,0.,1.)' : 'smoothstep(.5,.05,length(q))'};gl_FragColor=${soft ? 'vec4(vc.rgb*r*vc.a,1.)' : 'vec4(vc.rgb,r*vc.a)'};}` });
  const o = new T.Mesh(b, m); o.frustumCulled = false; o.renderOrder = 15; scene.add(o); o.u = u; return o;
}
// ---- sky behind everything, drawn last so that only what shows is worked out; frag gives colour c from direction d
export function sky(frag, u = {}) { const m = new T.ShaderMaterial({ side: 1, depthWrite: false, uniforms: { rot: { value: new T.Matrix3() }, tm: U.tm, pulse: U.pulse, nzT: U.nzT, ...u }, vertexShader: 'varying vec3 v;uniform mat3 rot;void main(){v=rot*position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}', fragmentShader: 'varying vec3 v;uniform float tm,pulse;' + Object.keys(u).map(k => u[k].value && u[k].value.isTexture ? `uniform sampler2D ${k};` : u[k].value && (u[k].value.isColor || u[k].value.isVector3) ? `uniform vec3 ${k};` : `uniform float ${k};`).join('') + NOISE + 'void main(){vec3 d=normalize(v),c=vec3(0.);' + frag + 'gl_FragColor=vec4(max(c,0.),1.);}' }); const o = mesh(new T.SphereGeometry(400, 32, 20), m); o.renderOrder = 1; return o; }

// ---- the last steps: glow, grading
const HF = T.HalfFloatType, rt = (w, h, s = 0) => new T.WebGLRenderTarget(w, h, { type: HF, samples: s, depthBuffer: s >= 0 && s !== -1 && s !== undefined && s > 0 || s === -2, generateMipmaps: false });
let A0 = null, BL = [], fx = 2, RW = 1, RH = 1;
const qs = new T.Scene(), qc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), qm = new T.Mesh(new T.PlaneGeometry(2, 2)); qm.frustumCulled = false; qs.add(qm);
const fsm = (f, u, defines = {}) => new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: u, defines, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 v;' + f });
const dn = fsm('uniform sampler2D s;uniform vec2 px;uniform float th;void main(){vec3 c=vec3(0.);float w=0.;for(int i=0;i<5;i++){vec2 o=i==0?vec2(0.):vec2(i<3?-1.:1.,i==1||i==3?-1.:1.);vec3 a=clamp(texture2D(s,v+o*px).rgb,vec3(0.),vec3(40.));if(!(a.r+a.g+a.b<200.))a=vec3(0.);float k=i==0?2.:1.;if(th>0.)k/=1.+max(a.r,max(a.g,a.b))*.6;c+=a*k;w+=k;}c/=w;float l=max(c.r,max(c.g,c.b));if(th>0.)c*=smoothstep(th*.6,th*1.6,l);gl_FragColor=vec4(c,1.);}', { s: { value: null }, px: { value: new T.Vector2() }, th: { value: 0 } });
const up_ = fsm('uniform sampler2D s,b;uniform vec2 px;uniform float k;void main(){vec3 c=texture2D(s,v+vec2(-px.x,0.)).rgb+texture2D(s,v+vec2(px.x,0.)).rgb+texture2D(s,v+vec2(0.,px.y)).rgb+texture2D(s,v-vec2(0.,px.y)).rgb+2.*(texture2D(s,v+px*.5).rgb+texture2D(s,v-px*.5).rgb+texture2D(s,v+vec2(px.x,-px.y)*.5).rgb+texture2D(s,v+vec2(-px.x,px.y)*.5).rgb);gl_FragColor=vec4(texture2D(b,v).rgb+c/12.*k,1.);}', { s: { value: null }, b: { value: null }, px: { value: new T.Vector2() }, k: { value: 1 } });
const PP0 = { expo: 1, bloom: .5, th: 1, spread: .85, vig: .35, sat: 1.08, con: 1.06, grain: .012, rad: 0, flash: 0, fade: 1, cut: 0 };
export let PP = { ...PP0 }; export const setPP = o => { PP = o; }, newPP = o => ({ ...PP0, ...o });
const fin = fsm(`uniform sampler2D s,b;uniform float expo,bloom,vig,sat,con,grain,tm,rad,flash,fade,cut;uniform vec3 flashC;float hh(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5);}
vec3 aces(vec3 c){mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);c=a*c;c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);return clamp(b*c,0.,1.);}
void main(){vec2 w=v;vec3 c;
#ifdef FULL
if(cut>.01){float r=floor(w.y*26.),n=hh(vec2(r,floor(tm*30.)));w.x+=(n-.5)*.22*cut*step(.45,n);w=.5+(w-.5)*(1.-.10*cut);c=vec3(texture2D(s,w+vec2(.018*cut,0.)).r,texture2D(s,w).g,texture2D(s,w-vec2(.018*cut,0.)).b);}else
#endif
c=texture2D(s,w).rgb;
#ifdef FULL
if(rad>.02){vec2 d=w-vec2(.5,.7);float m=smoothstep(.1,.55,length(d))*smoothstep(.22,.45,v.y);for(int i=1;i<5;i++)c+=texture2D(s,w-d*float(i)*rad*m*.024).rgb;c*=.2;}
#endif
vec2 d=v-.5;float r2=dot(d*vec2(.8,1.),d*vec2(.8,1.));c=min(c,vec3(60.));c+=texture2D(b,w).rgb*bloom;c*=expo;c+=flash*flashC*(1.-r2);c*=1.-vig*smoothstep(.05,.5,r2)*1.4;c=aces(c*1.7);c=pow(c,vec3(1./2.2));float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,sat);c=(c-.5)*con+.5;c+=(hh(gl_FragCoord.xy+fract(tm)*61.)-.5)*(grain+.004);gl_FragColor=vec4(clamp(c*fade,0.,1.),1.);}`, { s: { value: null }, b: { value: null }, tm: U.tm, flashC: { value: C('#fff') }, ...Object.fromEntries(Object.keys(PP0).map(k => [k, { value: PP0[k] }])) }, { FULL: 1 });
export const flash = (k, c) => { PP.flash = k * .35; if (c) fin.uniforms.flashC.value.set(c); };
const pass = (m, t) => { qm.material = m; R.setRenderTarget(t); R.render(qs, qc); };
export function targets(w, h, level) { // level: 2 everything, 1 softer edges, 0 plain
  if (A0 && RW === w && RH === h && fx === level) return; if (A0) { A0.dispose(); BL.forEach(a => a.forEach(t => t.dispose())); } if (fx !== level) { fx = level; if (level) fin.defines.FULL = 1; else delete fin.defines.FULL; fin.needsUpdate = true; }
  RW = w; RH = h; R.setPixelRatio(1); R.setSize(w, h, false); A0 = new T.WebGLRenderTarget(w, h, { type: HF, samples: level > 1 ? 4 : level ? 2 : 0, depthBuffer: true, generateMipmaps: false }); BL = []; let bw = w >> 1, bh = h >> 1; for (let i = 0; i < (level ? 5 : 4); i++) { bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); BL.push([rt(bw, bh), rt(bw, bh)]); }
}
export const size = () => [RW, RH];
export function render() {
  R.info.reset(); R.setRenderTarget(A0); R.setClearColor(0, 1); R.clear(); R.render(scene, cam);
  let src = A0; for (let i = 0; i < BL.length; i++) { const a = BL[i][0], k = i ? 1 : 1.5; dn.uniforms.s.value = src.texture; dn.uniforms.px.value.set(k / src.width, k / src.height); dn.uniforms.th.value = i ? 0 : PP.th; pass(dn, a); src = a; }
  for (let i = BL.length - 2; i >= 0; i--) { const lo = i === BL.length - 2 ? BL[i + 1][0] : BL[i + 1][1]; up_.uniforms.s.value = lo.texture; up_.uniforms.b.value = BL[i][0].texture; up_.uniforms.px.value.set(1 / lo.width, 1 / lo.height); up_.uniforms.k.value = PP.spread; pass(up_, BL[i][1]); }
  for (const k in PP) if (fin.uniforms[k]) fin.uniforms[k].value = PP[k]; fin.uniforms.s.value = A0.texture; fin.uniforms.b.value = BL[0][1].texture; pass(fin, null);
}
export async function warm() { // everything a look needs, compiled and sent up before the song starts
  if (R.compileAsync) await R.compileAsync(scene, cam); const seen = new Set(); scene.traverse(o => { const m = o.material; if (m) for (const k of ['map', 'normalMap', 'lightMap', 'envMap']) if (m[k] && !seen.has(m[k])) { seen.add(m[k]); if (!m[k].isRenderTargetTexture) R.initTexture(m[k]); } }); for (const t of scene.userData.texs) if (!seen.has(t)) R.initTexture(t);
}
export function newScene() { const s = new T.Scene(); s.userData = { rts: [], texs: [] }; return s; }
export function drop(s) { s.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) for (const m of [].concat(o.material)) m.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.shadow && o.shadow.map) o.shadow.map.dispose(); }); for (const t of s.userData.texs) { t.dispose(); if (t.image && t.image.width && t.image.getContext) t.image.width = t.image.height = 0; } for (const r of s.userData.rts) r.dispose(); s.clear(); }

// ---- notes and long notes. mk(lane) gives the parts of a note: [{ g, m, y }]
export function lanes({ x, mk, hold, max = 26, y = 0, far = 70, grow = 14, tie = '#ffffff' }) {
  const L = [0, 1, 2].map(l => ({ parts: mk(l).map(a => ({ ...a, o: inst(a.g, a.m, max) })), h: (a => ({ ...a, o: inst(a.g, a.m, 6) }))(hold(l)) })), T_ = inst(new T.BoxGeometry(x[2] - x[0], .05, .16), bas({ color: C(tie, 1.1), transparent: true, opacity: .75, depthWrite: false }), 14);
  return { L, set(S, z0 = 0) { T_.count = 0; let c = 0; for (let l = 0; l < 3; l++) { const I = L[l], P = I.parts; for (let j = 0; j < P.length; j++) P[j].o.count = 0; I.h.o.count = 0; let i = 0, j = 0; for (let q = 0; q < S.nn; q++) { const n = S.notes[q]; if (n.l !== l) continue;
      const u = n.u * S.v, uu = n.on ? 0 : u; if (uu > far) continue; const k = n.dead ? Math.max(0, 1 + (n.u + 150) / 250) : 1, s = ss(far, far - grow, uu) * Math.min(1, k) * S.show; if (s <= .01) continue; const dy = n.dead ? -(1 - Math.min(1, k)) * 3 : 0;
      if (!n.on && i < max) { for (let a = 0; a < P.length; a++) put(P[a].o, i, x[l], y + (P[a].y || 0) + dy, -(z0 + uu), s); i++; }
      if (n.pair && l < 2 && uu > .5 && s > .5) { for (let r = 0; r < S.nn; r++) { const m = S.notes[r]; if (m.l > l && m.pair && Math.abs(m.u - n.u) < 2) { const w = (m.l - l) / 2; put(T_, c++, (x[l] + x[m.l]) / 2, y + .1, -(z0 + uu), w, 1, 1); break; } } }
      if (n.u1 > n.u && !n.dead && j < 6) { const e = Math.min(far, n.u1 * S.v); if (e > uu) put(I.h.o, j++, x[l], y + (I.h.y || 0), -(z0 + (uu + e) / 2), S.show, 1, e - uu); } } } } };
}
export const stripGeo = (w, h, n = 60) => new T.BoxGeometry(w, h, 1, 1, 1, n);
export const ribbon = (w, len, n = 300, wx = 1) => { const g = new T.PlaneGeometry(w, len, wx, n); g.rotateX(-Math.PI / 2); return g; };
export const hitK = (L, d = 260) => L.held ? 1 : L.since < 9e8 ? Math.exp(-L.since / d) : 0;

// ---- the camera: sees the three buttons exactly where the thumbs expect them, whatever the screen
export const X = [-2.15, 0, 2.15], HYP = 12; let view_ = { h: 7.2, d: 9.6, th: .33, fov: 60 };
export function fit(w, h, lw, hit, van) { let phi = .6, th = .3, F = lw * HYP / 2.15; for (let i = 0; i < 20; i++) { const a = Math.atan((hit - h / 2) / F); F = lw * HYP * Math.cos(a) / 2.15; th = Math.atan((h / 2 - van) / F); phi = a + th; } view_ = { h: HYP * Math.sin(phi), d: HYP * Math.cos(phi), th, fov: 2 * Math.atan(h / 2 / F) * 180 / Math.PI }; cam.aspect = w / h; cam.fov = view_.fov; cam.updateProjectionMatrix(); return view_; }
export function view(dx = 0, dy = 0, roll = 0) { const v = view_; cam.up.set(Math.sin(roll), Math.cos(roll), 0); cam.position.set(dx, v.h + dy, v.d); cam.lookAt(dx * .6, v.h + dy - Math.tan(v.th) * 20, v.d - 20); }
