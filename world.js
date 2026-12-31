/* TapTap: the place you ride through. Plain WebGL 2, no library. The same light
   shapes are drawn in one of six looks: big dots (1993), bright toy colours,
   glowing lines, black and white halftone, a four-colour print, soft pastel.
   The track lies on the ground: the same bends, hills and speed as the road,
   and it goes on until it fades.
   One frame: what the sun sees (shadows), the mirror picture for wet floors, the
   place itself with smooth edges, its glow, and a last step that adds it all up.
   fx says how much of that is on; a phone that can't keep up gets less. */
(function () {
'use strict';
const { L, DOOR, X, Kit, ENV, gate, door, KINDS } = window.TTPlaces, VIEW = 7, FAR = VIEW * L, VAR = 3, NAMES = Object.keys(ENV);
const rgb = (h, o, i) => { o[i] = (h >> 16 & 255) / 255; o[i + 1] = (h >> 8 & 255) / 255; o[i + 2] = (h & 255) / 255; };
const rng = s => { let a = s >>> 0 || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

const BEND = `uniform vec4 uJ; uniform vec4 uC; uniform vec2 uB;
vec4 put(vec3 p){ float d = p.z; p.x += uB.x*d*abs(d); p.y += uB.y*d*d; vec2 q = vec2(p.x - uC.x, p.y - uC.y); q = vec2(q.x*uC.w - q.y*uC.z, q.x*uC.z + q.y*uC.w); return vec4(q.x*uJ.x, q.y*uJ.y + uJ.z*d, d*1.004 - .2, d); }`;
// uO: where a piece stands (along, up, across). uR: how far it is turned (cos, sin), about which axis, how tall. uMi: -1 draws the mirror picture for wet floors
const PLACE = `layout(location=0) in vec3 aP; layout(location=1) in vec2 aU; layout(location=2) in vec3 aM; uniform vec4 uO; uniform vec4 uR; uniform mat4 uSh;
vec3 place(){ vec3 a = aP; a.y *= uR.w; mat2 m = mat2(uR.x, uR.y, -uR.y, uR.x); if (uR.z < .5) a.xy = m*a.xy; else if (uR.z < 1.5) a.xz = m*a.xz; else a.yz = m*a.yz; return vec3(a.x + uO.z, a.y + uO.y, a.z + uO.x); }`;
const VS = `#version 300 es
precision highp float; uniform float uMi; out vec2 vU; out vec2 vL; out vec3 vP; out vec3 vS; flat out vec2 vT; ${PLACE} ${BEND}
void main(){ vec3 p = place(); vU = aU; vT = aM.xz; vP = p; vL = vec2(aM.y, p.z); vS = (uSh*vec4(p, 1.)).xyz*.5 + .5; p.y *= uMi; gl_Position = put(p); }`;
// what the sun sees
const HV = `#version 300 es
precision highp float; out vec2 vU; flat out vec2 vT; ${PLACE}
void main(){ vU = aU; vT = aM.xz; gl_Position = uSh*vec4(place(), 1.); }`;
const HF = `#version 300 es
precision mediump float; precision mediump sampler2DArray; in vec2 vU; flat in vec2 vT; uniform sampler2DArray uA; void main(){ if (vT.y > 1.5 && vT.y < 2.5) discard; if (vT.y > 3.5 && vT.y < 4.5 && texture(uA, vec3(vU, vT.x)).a < .5) discard; }`;
// colour goes out in rgb; how much it glows in a. The ink and print looks send grey in rgb and "leave this red" in a; the last step turns that into dots and inks
const LUM = `const vec3 LU = vec3(.3, .59, .11);`;
const FS = `#version 300 es
precision highp float; precision mediump sampler2DArray; precision highp sampler2DShadow; in vec2 vU; in vec2 vL; in vec3 vP; in vec3 vS; flat in vec2 vT; out vec4 o; uniform sampler2DArray uA; uniform sampler2DShadow uSm; uniform sampler2D uRf; uniform vec4 uF, uTi, uX, uK; uniform vec2 uPt; uniform vec3 uSd, uZ, uH, uSn, uSc, uSs; uniform vec4 uRs; uniform vec3 uQ[4]; uniform float uMi; ${LUM}
float shade(vec3 n){ if (uSs.x < .01) return 1.; vec3 q = vS; float m = max(abs(q.x - .5), abs(q.y - .5)); if (m > .495 || q.z > 1.) return 1.; q.z -= .0016 + .0035*(1. - clamp(dot(n, uSd), 0., 1.)); vec2 e = vec2(uSs.y); float s = texture(uSm, q) + texture(uSm, q + vec3(e.x, e.y*.4, 0.)) + texture(uSm, q + vec3(-e.x*.4, e.y, 0.)) + texture(uSm, q + vec3(-e.x, -e.y*.4, 0.)) + texture(uSm, q + vec3(e.x*.4, -e.y, 0.)); return mix(1., s*.2, uSs.x*(1. - smoothstep(.42, .495, m))*(1. - smoothstep(30., 44., vL.y))); }
void main(){ if (uMi < 0. && vP.y < .04) discard;
  vec2 u = vU; float k = vT.y, look = uK.x; if (k > 4.5) u.y -= uX.y*1.1; else if (k > 2.5 && k < 3.5) u += vec2(uX.y*.05, sin(uX.y*.6)*.08); else if (k > 1.5 && k < 2.5) u.x = uX.z > .5 ? 1. - u.x : u.x;
  bool cut = (k > 1.5 && k < 2.5) || (k > 3.5 && k < 4.5); vec4 t = texture(uA, vec3(u, vT.x)); float g = t.a, d = vL.y; if (cut) { if (t.a < .5) discard; if (k > 3.) g = 0.; }
  if (look < .5) {                                                                      // big dots, light in steps
    float l = vL.x*uTi.w - d*uF.w*.35 + uPt.x*max(0., 1. - d*.055); l = max(l, .06); l = floor(l*14. + .5)/14.; g *= (k > .5 && k < 1.5 ? .55 + .6*uX.x : 1.); vec3 c = t.rgb*mix(uTi.rgb*l, vec3(1.), clamp(g, 0., 1.)); if (k > .5 && k < 1.5) c *= .8 + .45*uX.x;
    float f = clamp(d*uF.w*(1. - .55*g), 0., 1.); f = floor(f*f*12. + .5)/12.; o = vec4(mix(c, uF.rgb, f), clamp(g, 0., 1.)*(1. - f)*.9); return; }
  // every other look lights whole faces by the way they are turned
  vec3 px = dFdx(vP), py = dFdy(vP), n = cross(px, py); float nl = length(n); n = nl > 0. ? n/nl : vec3(0., 0., -1.); vec3 vw = vP - vec3(0., 1.72, 0.); float vl = length(vw); vw /= vl; if (dot(n, vw) > 0.) n = -n; vec3 fn = n;
  // grooves and bumps, read from the picture on the surface
  float gn = g, h = dot(t.rgb, LU); if (!cut && d < 22. && look < 1.5 || look > 4.5 && !cut && d < 22.) { vec3 r1 = cross(py, n), r2 = cross(n, px); float dt = dot(px, r1); vec3 gr = sign(dt)*(clamp(dFdx(h), -.25, .25)*r1 + clamp(dFdy(h), -.25, .25)*r2); n = normalize(abs(dt)*n - .035*(1. - d/22.)*(1. - g)*gr); }
  float key = clamp(dot(n, uSd), 0., 1.), top = clamp(n.y, 0., 1.), sh = shade(fn); key *= sh;
  float ao = abs(fn.y) < .5 ? mix(.62, 1., smoothstep(-.1, 1.7, vP.y)) : 1.; float beatg = k > .5 && k < 1.5 ? .55 + .6*uX.x : 1., f = clamp(d*uF.w*(1. - .4*g), 0., 1.); vec3 det = t.rgb, c; float a = 0.;
  float su = max(dot(normalize(vec3(vw.x, max(vw.y, 0.), vw.z)), uSn), 0.); vec3 fog = mix(uF.rgb, uSc, uSs.z*pow(su, 10.)*.55), sky = mix(vec3(1.), uZ/max(.2, max(uZ.r, max(uZ.g, uZ.b))), .42), gnd = mix(vec3(1.), uF.rgb/max(.2, max(uF.r, max(uF.g, uF.b))), .5); vec3 amb = mix(gnd*.62, sky, fn.y*.5 + .5); float rim = pow(1. - clamp(dot(-vw, fn), 0., 1.), 4.), sp = pow(clamp(dot(reflect(vw, n), uSd), 0., 1.), 24.)*sh;
  bool wet = uRs.z > .01 && fn.y > .9 && vP.y < .09 && vP.y > -.4 && uMi > 0.; vec3 rf = vec3(0.); float fr = 0.; if (wet) { vec2 q = gl_FragCoord.xy*uRs.xy + vec2(dFdx(h), dFdy(h))*.06 + vec2(sin(vP.x*9. + vP.z*5.), 0.)*.0012; rf = texture(uRf, q).rgb; fr = uRs.z*(.30 + .70*pow(1. - clamp(-vw.y, 0., 1.), 3.)); }
  if (look < 1.5) {                                                                     // toy: clean paint in the sun
    float e = dot(det, LU); det = max(vec3(0.), mix(vec3(e), det, 1.22)); c = det*(amb*.60*ao + uTi.rgb*(.72*key + .3*uPt.x))*mix(.86, 1.05, clamp(vL.x, 0., 1.2)); c += uTi.rgb*sp*.10 + sky*rim*.10*ao; c = mix(c, det*1.18*beatg, clamp(g, 0., 1.)); c = mix(c, fog, f*f); a = g*.75*beatg; }
  else if (look < 2.5) {                                                                // neon: dark surfaces, bright edges, wet floors
    vec2 w = fwidth(u) + 1e-5, q = abs(fract(u - .5) - .5)/w; float l = 1. - clamp(min(q.x, q.y)*.62 - .2, 0., 1.), hz = clamp(.34/max(w.x, w.y), 0., 1.); vec3 base = textureLod(uA, vec3(u, vT.x), 7.).rgb; float mxb = max(base.r, max(base.g, base.b)); vec3 b = base/max(.12, mxb); b = mix(b, uTi.rgb, .22); if (uK.z > .5) b = mix(b, uQ[1], step(mxb - min(base.r, min(base.g, base.b)), .32)*.85); if (uK.z < .5 && dot(base, vec3(.33)) < .16 && g < .2) b = mix(uF.rgb*3.4, b, .25);
    c = det*(uF.rgb*1.1 + .05 + .16*uTi.rgb*key + .05*b)*ao + uF.rgb*.22; float li = l*hz*(1. - clamp(g, 0., 1.)); if (k > .5 && k < 1.5) c += det*(.14 + .55*uX.x)*(1. - g); if (cut) c = det*1.1; c = mix(c, det*(.75 + .6*beatg), clamp(g, 0., 1.)*.95); c += b*rim*.10; if (wet) c = c*(1. - fr*.55) + rf*fr*1.05; c += b*li*(.80 + .40*uX.x)*(1. + uPt.x); c = mix(c, uF.rgb, f*f); a = max(li*.55, g*.85*beatg)*(1. - f*f); }
  else if (look < 3.5) {                                                                // ink: grey, and red that stays red
    float e = dot(det, LU); a = smoothstep(.12, .30, det.r - max(det.g, det.b))*step(.3, det.r)*(1. - f); e = (e*.8 + .10)*(.24 + 1.05*key + .16*top)*vL.x*1.5*ao + .12*uPt.x; e = mix(e, .97, clamp(g*1.2, 0., 1.)*min(1., beatg)); e = mix(e, dot(uF.rgb, vec3(.33)), f); c = vec3(e); }
  else if (look < 4.5) {                                                                // print: grey that will be cut into four inks
    float e = dot(det, LU); e = .06 + (e*.62 + .26)*(.34 + .86*key + .20*top)*(.60 + .45*vL.x)*mix(.8, 1., ao) + .10*uPt.x; e = mix(e, .97*min(1., beatg + .2), clamp(g, 0., 1.)); c = vec3(mix(e, .62, f*f*.92)); }
  else {                                                                                // pastel: chalky, long soft light, lilac shadows
    float e = dot(det, LU); det = mix(vec3(e), det, 1.06)*.84 + .18; vec3 cool = mix(uF.rgb, vec3(.60, .57, .92), .5)*1.04; float li = .18 + .66*key + .16*top*sh; c = det*mix(cool*ao, uTi.rgb*1.13, clamp(li + .2*uPt.x, 0., 1.)); c += sky*rim*.14; if (wet) c = mix(c, rf*1.02, fr*.85) + uTi.rgb*sp*.35; c = mix(c, det*1.2*beatg + .06, clamp(g, 0., 1.)); f = 1. - exp(-d*uF.w*2.0); c = mix(c, fog, f*(1. - .5*g)); a = g*.5*beatg; }
  o = vec4(clamp(c, 0., 1.), clamp(a, 0., 1.)); }`;
const SV = `#version 300 es
precision highp float; layout(location=0) in vec2 aP; uniform vec4 uJ, uC; out vec2 v; void main(){ vec2 q = vec2(aP.x/uJ.x, (aP.y - uJ.z)/uJ.y); v = vec2(q.x*uC.w + q.y*uC.z, -q.x*uC.z + q.y*uC.w); gl_Position = vec4(aP, .9999, 1.); }`;
// uS1: sun across, up, size, kind (1 sun, 2 crescent, 3 striped, 4 ringed planet)
const SF = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D uS, uS2; uniform vec3 uZ, uH, uM, uSc; uniform vec4 uX, uF, uS1, uK; uniform vec3 uR; ${LUM}
void main(){ float y0 = v.y - uR.z, a = atan(v.x)*.42 + uR.y, y = clamp(1. - atan(y0)*1.02, .008, .992); vec3 c; float gl = 0.;
  if (uK.x < .5) { vec3 s = texture(uS, vec2(a, (uR.x + y)/8.)).rgb; c = mix(uZ, uH, s.r); if (s.b > .3) c += s.b*.7*step(s.g, .9);
    if (uS1.w > .5) { vec2 q = vec2(v.x - uS1.x, y0 - uS1.y); float r = length(q)/uS1.z; float in_ = step(r, 1.); if (uS1.w > 1.5) in_ *= step(1., length(q - vec2(.42, .16)*uS1.z)/uS1.z); c += uSc*(.30*step(r, 1.35) + .16*step(r, 1.9) + .10*step(r, 2.7))*(1. - in_); in_ *= step(s.r, .93); c = mix(c, uSc, in_); gl = in_*.5; }
    if (s.g > .05) { c = mix(c, uM*(.5 + s.g*.6) + (s.b > .5 ? vec3(.8, .65, .35) : vec3(0.)), .94); gl = 0.; } }
  else { // painted once per song, sharp and in layers: r cloudiness, g haze, b stars, windows or clouds, a land
    vec4 s = texture(uS2, vec2(a, y)); float cl = step(4.5, uR.x)*step(uR.x, 6.5); c = mix(uZ, uH, clamp(pow(y, 1.8)*.92 + s.r*.55, 0., 1.)); c += (1. - cl)*s.b*(1. - s.a)*.85*(1. - y*.5);
    if (uS1.w > .5) { vec2 q = vec2(v.x - uS1.x, y0 - uS1.y); float r = length(q)/uS1.z, w = fwidth(r)*.9 + 1e-4, in_ = 1. - smoothstep(1. - w, 1. + w, r); vec3 sc = uSc; if (uS1.w > 1.5 && uS1.w < 2.5) in_ *= smoothstep(1. - w, 1. + w, length(q - vec2(.42, .16)*uS1.z)/uS1.z);
      if (uS1.w > 2.5 && uS1.w < 3.5) { float z = abs(fract(q.y/uS1.z*4.) - .5), th = .32 - .28*clamp(-q.y/uS1.z + .2, 0., 1.); in_ *= smoothstep(th - w*4., th + w*4., z); sc = mix(vec3(1., .2, .55), uSc, clamp(q.y/uS1.z*.5 + .5, 0., 1.)); }
      if (uS1.w < 3.5) c += uSc*(.42*exp(-max(r - 1., 0.)*1.5) + .16*exp(-max(r - 1., 0.)*.42))*(1. - in_);
      else { float lt = smoothstep(-.7, .8, -(q.x*.75 - q.y*.6)/uS1.z), bd = q.y/uS1.z*2.6 + q.x*1.2; sc = uSc*(.16 + .95*lt)*(.86 + .14*sin(bd*6.283) + .06*sin(bd*19.)); vec2 qq = vec2(q.x*.94 + q.y*.34, (q.y*.94 - q.x*.34)*3.6); float rg = length(qq)/uS1.z, m = smoothstep(1.32, 1.36, rg)*(1. - smoothstep(1.92, 1.96, rg)); if (m > 0. && (q.y*.94 - q.x*.34 < 0. || r > 1.)) { sc = mix(sc, (uSc*.75 + .22)*(.72 + .28*sin(rg*46.)), m); in_ = max(in_, m*.92); } }
      c = mix(c, sc, in_); gl = in_*(uS1.w > 3.5 ? .12 : .55); }
    if (cl > .5) { vec3 cc = mix(mix(uZ, uH, .72)*.93, mix(uH, vec3(1.), .62), s.r); c = mix(c, cc, s.b*.96); gl *= 1. - s.b; }
    vec3 hz = mix(uH, uF.rgb, .45), ld = mix(uM*(1. + .35*(1. - s.g)), hz, s.g*.72); if (uR.x > .5 && uR.x < 1.5) { ld += s.b*vec3(1., .80, .48)*(1. - s.g*.5); gl = mix(gl, s.b*.5, s.a); } else gl *= 1. - s.a; c = mix(c, ld, s.a); c = mix(c, uF.rgb, exp(-max(y0, 0.)*9.)*.55); }
  if (y0 < 0.) { c = uF.rgb; gl = 0.; } if (uK.x > 1.5 && uK.x < 2.5) c *= .92; else if (uK.x > 2.5 && uK.x < 4.5) { c = uK.x > 3.5 ? vec3(y0 < 0. ? .62 : .10 + .88*dot(c, LU)) : vec3(dot(c, LU)); gl = 0.; } o = vec4(c, gl); }`;
// the far sky, painted once when a song loads. uR: which kind, a number of its own
const KF = `#version 300 es
precision highp float; out vec4 o; uniform vec2 uR; float h1(float n){ return fract(sin(n*91.345 + uR.y*7.13)*47453.5453); } float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)) + uR.y*3.7)*43758.5453); }
float n1(float x, float f){ x *= f; float i = floor(x), t = x - i; t = t*t*(3. - 2.*t); return mix(h1(mod(i, f) + f*3.1), h1(mod(i + 1., f) + f*3.1), t); }
float n2(vec2 p, float f){ p *= vec2(f, f*.5); vec2 i = floor(p), t = p - i; t = t*t*(3. - 2.*t); float x1 = mod(i.x + 1., f); i.x = mod(i.x, f); return mix(mix(h2(i), h2(vec2(x1, i.y)), t.x), mix(h2(vec2(i.x, i.y + 1.)), h2(vec2(x1, i.y + 1.)), t.x), t.y); }
float fb(vec2 p, float f){ return n2(p, f)*.5 + n2(p, f*2.)*.27 + n2(p, f*4.)*.14 + n2(p, f*8.)*.09; }
float peak(float x, float f){ float s = 0., a = 1., w = 0.; for (int i = 0; i < 5; i++) { s += a*(1. - abs(n1(x, f)*2. - 1.)); w += a; a *= .48; f *= 2.; } return s/w; }
float hill(float x, float f){ return n1(x, f)*.6 + n1(x, f*2.)*.3 + n1(x, f*4.)*.1; }
void main(){ vec2 u = gl_FragCoord.xy/vec2(2048., 512.); float h = 1. - u.y, k = uR.x, w = .0025; vec4 c = vec4(0.);
  if (k < 4.5 || k > 6.5) { vec2 g = u*vec2(256., 64.), i = floor(g); float r = h2(i); if (r > .94) { vec2 q = fract(g) - .5 - (vec2(h2(i + 9.), h2(i + 5.)) - .5)*.6; float s = .05 + .13*pow(h2(i + 3.), 4.); c.b = (1. - smoothstep(s*.5, s*1.3, length(q)))*(.35 + .65*h2(i + 7.)); } }
  if (k < .5 || (k > 3.5 && k < 4.5) || (k > 5.5 && k < 6.5)) { if (k < 5.) c.r = max(0., fb(u, 6.) - .45)*.9*u.y;
    for (int j = 0; j < 3; j++) { float q = float(j), x = u.x + q*.37, top = k < .5 ? (.42 - q*.13)*(.42 + .75*peak(x, 5. + q*3.)) : k < 5. ? (.34 - q*.10)*(.55 + .5*hill(x, 6. + q*4.)) + (q > .5 ? .035*n1(x, 210.)*n1(x, 97.) : 0.) : (.40 - q*.11)*(.5 + .6*hill(x, 4. + q*3.)); float m = 1. - smoothstep(top - w, top + w, h);
      float hz = (2. - q)*.40 + .30*(1. - h/max(top, .01)); if (k < .5) hz -= .20*smoothstep(.45, .55, n2(vec2(u.x*1. + h*.5, h*2.), 40.))*smoothstep(0., top, h); c.g = mix(c.g, clamp(hz, 0., 1.), m); c.a = max(c.a, m); if (k < 5.) c.b *= 1. - m; } }
  if (k > .5 && k < 1.5) for (int j = 0; j < 3; j++) { float q = float(j), n = 26. + q*9., x = fract(u.x + q*.31)*n, i = floor(x), f = x - i, b = h1(i + q*50.), ht = (.62 - q*.16)*(.25 + .75*b*b) , cr = step(.65, h1(i + 7. + q*50.))*.03*step(abs(f - .5), .22); float m = (1. - smoothstep(ht + cr - .002, ht + cr + .002, h))*step(.02, f); if (m > .5) { c.a = 1.; c.g = (2. - q)*.32 + .25*(1. - h/ht); vec2 g = vec2(x*5., h*70.), gi = floor(g), gf = fract(g); c.b = step(.80 - q*.08, h2(gi + q*31.))*step(.22, gf.x)*step(gf.x, .78)*step(.3, gf.y)*step(gf.y, .8)*step(h, ht - .01); c.r = 0.; } }
  if (k > 1.5 && k < 2.5) { float e = fb(u + vec2(0., fb(u, 5.)*.12), 5.); c.r = smoothstep(.32, .75, e)*.9 - .15; c.b = 0.; }
  if (k > 6.5) { float e = fb(u + vec2(fb(u, 7.)*.05, fb(u, 6.)*.18), 5.); c.r = pow(smoothstep(.42, .82, e), 1.5)*1.1; }
  if (k > 4.5 && k < 6.5) { float cv = 0., li = 0.; for (int i = 0; i < 11; i++) { float q = float(i), cx = h1(q + 1.), cy = .24 + .52*h1(q + 21.), W = .035 + .05*h1(q + 41.)*(1.3 - cy); for (int j = 0; j < 7; j++) { float z = float(j) - 3., r = W*(.62 - .13*abs(z))*(.85 + .3*h1(q*7. + z)); vec2 p = vec2((fract(u.x - cx - z*W*.42 + .5) - .5)*4., 0.); p.y = h - cy - r*1.2; p.x /= 1.; float D = length(vec2(p.x, p.y))/(r*2.6); float m = (1. - smoothstep(1. - .012/r*.25, 1. + .012/r*.25, D))*smoothstep(cy - .004, cy + .004, h); if (m > 0.) { float l = clamp(.42 + (h - cy)/(W*3.0)*.75 - .15*D*D, 0., 1.); li = mix(li, max(l, li*step(.5, cv)), m); cv = max(cv, m); } } } if (k < 5.5 || c.a < .5) { c.b = cv; c.r = li; } }
  o = clamp(c, 0., 1.); }`;
// full-screen steps: pick out what glows, blur it, put it all together
const QV = `#version 300 es
precision highp float; layout(location=0) in vec2 aP; out vec2 v; void main(){ v = aP*.5 + .5; gl_Position = vec4(aP, 0., 1.); }`;
const BF = `#version 300 es
precision mediump float; in vec2 v; out vec4 o; uniform sampler2D uT; uniform vec3 uD; void main(){ if (uD.z > .5) { vec3 s = vec3(0.); for (int i = 0; i < 4; i++) { vec4 t = texture(uT, v + uD.xy*vec2(i < 2 ? -1. : 1., (i & 1) == 0 ? -1. : 1.)); s += t.rgb*(uD.z > 1.5 ? 1. : t.a*1.25); } o = vec4(s*.25, 1.); return; }
  o = vec4(texture(uT, v).rgb*.227 + (texture(uT, v + uD.xy*1.385).rgb + texture(uT, v - uD.xy*1.385).rgb)*.316 + (texture(uT, v + uD.xy*3.231).rgb + texture(uT, v - uD.xy*3.231).rgb)*.0703, 1.); }`;
const PF = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D uT, uB1, uB2; uniform vec4 uK, uG; uniform vec3 uQ[4]; ${LUM}
float hash(vec2 p){ p = fract(p*vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y)*p.x); }
void main(){ vec4 t = texture(uT, v); vec3 c = t.rgb; vec2 q = (v - .5)*vec2(1., 1.); float vg = 1. - uG.z*smoothstep(.10, .62, dot(q, q)*1.35);
  if (uK.x > 2.5 && uK.x < 3.5) { float e = clamp(c.r*mix(.82, 1., vg), 0., 1.); vec2 p = mat2(.7071, .7071, -.7071, .7071)*gl_FragCoord.xy/(4.4*uK.y), f = fract(p) - .5; float r = sqrt(clamp(1.04 - e*1.10, 0., 1.))*.74, w = .20/uK.y + .06; float k = smoothstep(r - w, r + w, length(f)); k = mix(k, 0., smoothstep(.07, .03, e)); k = mix(k, 1., smoothstep(.90, .95, e)); c = mix(uQ[0], uQ[3], k)*(1. - t.a) + uQ[2]*t.a*(.50 + .62*k); }
  else if (uK.x > 3.5 && uK.x < 4.5) { vec2 p = mat2(.8829, .4695, -.4695, .8829)*gl_FragCoord.xy*6.2832/(3.6*uK.y); float e = clamp(c.r*1.06*mix(.86, 1., vg) + (cos(p.x) + cos(p.y))*.018, 0., .999)*4., w = clamp(fwidth(c.r)*2.5, .03, .35); c = mix(mix(mix(uQ[0], uQ[1], smoothstep(1. - w, 1. + w, e)), uQ[2], smoothstep(2. - w, 2. + w, e)), uQ[3], smoothstep(3. - w, 3. + w, e)); c *= .975 + .05*hash(floor(gl_FragCoord.xy/(1.1*uK.y))); }
  else { vec3 b = texture(uB1, v).rgb*uG.x + texture(uB2, v).rgb*uG.y; c = c + b*(1. - c*.55); c = mix(c, c*c*(3. - 2.*c), uK.x < .5 ? .10 : uK.x > 4.5 ? .10 : .22)*vg; c += (hash(gl_FragCoord.xy) - .5)/255.*1.6; }
  o = vec4(c*uG.w, 1.); }`;
// weather: one buffer of little squares that never changes; the phone moves them
const AV = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=1) in vec2 aQ; uniform vec4 uV, uW; uniform vec3 uK1, uK2; uniform float uTm; uniform float uGr; out vec3 vC; ${BEND}
void main(){ vec3 b = vec3(26., 13., 34.); vec3 p = fract(aP + vec3(uV.x, uV.y, -uV.z)/b)*b; p.x += sin(uTm*1.7 + aP.x*40.)*uV.w - 13.; p.y -= 2.; p.z += 1.2; p.xy += aQ*uW.x*vec2(1., uW.y); vC = mix(uK1, uK2, step(.5, fract(aP.x*13. + aP.y*7.)))*uW.z*(1. - .28*p.z/36.); if (uGr > .5) vC = vec3(dot(vC, vec3(.3, .59, .11))*1.25); gl_Position = put(p); }`;
const AF = `#version 300 es
precision mediump float; in vec3 vC; out vec4 o; void main(){ o = vec4(vC, 0.); }`;
// the track and everything on it: corners already in screen space, colour, and a texture if there is one
const TV = `#version 300 es
precision highp float; layout(location=0) in vec4 aP; layout(location=1) in vec4 aC; layout(location=2) in vec3 aU; uniform vec2 uFd; out vec4 vC; out vec3 vU; ${BEND} void main(){ vC = aC; vC.a *= 1. - smoothstep(uFd.x, uFd.y, aP.z); vU = aU; gl_Position = put(aP.xyz); }`;
const TF = `#version 300 es
precision mediump float; precision mediump sampler2DArray; in vec4 vC; in vec3 vU; out vec4 o; uniform sampler2DArray uA; void main(){ vec3 c = vC.rgb; if (vU.z > -.5) c *= texture(uA, vU).rgb*2.; o = vec4(c*vC.a, vC.a); }`;

// the three key cards
// the three buttons, left to right, in each world's own colours (tools/world38 checks that they stay apart)
const LANES = {hell: [0xff3a1e, 0xffc629, 0xb45cff], base: [0x38e07c, 0xffa21f, 0x6fa8ff], sewer: [0xb4fa3a, 0x18a2ac, 0xff9440], crypt: [0x9a55ff, 0xf3e0a8, 0x4fb4ff], meat: [0xf03a5f, 0xffd2ae, 0x9a45e6], grid: [0xff2fa8, 0x2fe6ff, 0x8a5cff], orbit: [0x5f7dff, 0xffb347, 0x5cf2d0], metro: [0xff5a34, 0xffd84a, 0x1fb8b0], club: [0xff3da0, 0xb8ff3c, 0x6f5cff], rainbow: [0xff4f5e, 0xffe14d, 0x38a8ff], ice: [0x2a5cff, 0xb4f6ff, 0xea7cf0], mall: [0xff74ba, 0xa6f7e0, 0x5a5cff], palace: [0xe0284f, 0xffcf52, 0x24b8c8], manor: [0xd2364c, 0xffbe58, 0x86dcd8], church: [0x8a4bff, 0xffd05a, 0x48bfff], noir: [0xf0282e, 0xf5e6c4, 0x6890bc], city: [0xff5468, 0xffdc94, 0x9a4dff], jungle: [0xff8038, 0xffeb7a, 0x0f9a72], desert: [0xe64f28, 0xffdc8c, 0x1fb0b4], blossom: [0xea3f34, 0xffc2dc, 0x2f9a80], candy: [0xff4f98, 0xffe58a, 0x7468ff], beach: [0xff6650, 0xffdc4a, 0x14b4d6], reef: [0xff6e52, 0xa6f5dc, 0x8a5cff], toys: [0xe8382e, 0xffcb1f, 0x2f78ff], farm: [0xd8362a, 0xffd462, 0x4f8fe0], clock: [0xd8602c, 0xffd98a, 0x3fa89a], sky: [0xff7f4a, 0xfff0a4, 0x3f8fff], fair: [0xf03850, 0xffe39a, 0x16b0b8], stereo: [0xf0245c, 0xffb82e, 0x4cf09a]};
const F3 = (...a) => new Float32Array(a), LANE = [F3(.93, .16, .12), F3(1, .78, .12), F3(.20, .47, 1)], WHITE = F3(1, 1, 1), GREY = F3(.30, .29, .28);
const FARC = new Uint8Array([0, 0, 1, 0, 1, 1]), RIGHT = new Uint8Array([0, 1, 1, 0, 1, 0]);
const shapes = SEG => {
  const RIM = [], FACE = []; for (let i = 0; i <= SEG; i++) { const a = (i + .5) / SEG * Math.PI * 2; RIM.push([Math.cos(a), Math.sin(a)]); } for (let i = 0; i < SEG; i++) { const a = (i + 1) / SEG * Math.PI * 2; FACE.push([Math.cos(a), Math.sin(a)]); }
  const ringOf = (r0, r1) => { const o = []; for (let i = 0; i < SEG; i++) { const p = RIM[i], q = RIM[i + 1], v = (a, r) => o.push(a[0] * r, 0, a[1] * r, 1, 0); v(p, r0); v(p, r1); v(q, r1); v(p, r0); v(q, r1); v(q, r0); } return new Float32Array(o); };
  // a block: dark sides, a bevel lit from the upper left, a bright top with a white bar (big dots) or a white ring and a shine
  const puckOf = bar => { const o = [], big = SEG < 12, h = .17, y1 = h * 1.35, v = (a, r, y, l, w = 0) => o.push(a[0] * r, y, a[1] * r, l, w), band = (r0, y0, r1, y1_, f) => { for (let i = 0; i < SEG; i++) { const p = RIM[i], q = RIM[i + 1], a = f(p), b = f(q); v(p, r0, y0, a[0], a[1]); v(q, r0, y0, b[0], b[1]); v(q, r1, y1_, b[0], b[1]); v(p, r0, y0, a[0], a[1]); v(q, r1, y1_, b[0], b[1]); v(p, r1, y1_, a[0], a[1]); } };
    if (big) { const R0 = .44, R1 = .33; for (let i = 0; i < SEG; i++) { const p = RIM[i], q = RIM[i + 1], f = FACE[i]; if (f[1] > .2) continue; const l = .30 - f[0] * .10; v(p, R0, 0, l); v(q, R0, 0, l); v(q, R0, h, l); v(p, R0, 0, l); v(q, R0, h, l); v(p, R0, h, l); } for (let i = 0; i < SEG; i++) { const p = RIM[i], q = RIM[i + 1], f = FACE[i], l = .66 - f[0] * .16 + f[1] * .20; v(p, R0, h, l); v(q, R0, h, l); v(q, R1, y1, l); v(p, R0, h, l); v(q, R1, y1, l); v(p, R1, y1, l); v([0, 0], 0, y1, 1); v(p, R1, y1, 1); v(q, R1, y1, 1); }
      if (bar) for (const [x, z] of [[-.2, -.075], [.2, -.075], [.2, .075], [-.2, -.075], [.2, .075], [-.2, .075]]) o.push(x, h * 1.36, z, 1, 1); return new Float32Array(o); }
    for (let i = 0; i < SEG; i++) { const p = RIM[i], q = RIM[i + 1], f = FACE[i]; if (f[1] > .35) continue; const a = .20 - f[0] * .08, b = .42 - f[0] * .14; v(p, .45, 0, a); v(q, .45, 0, a); v(q, .455, h * .9, b); v(p, .45, 0, a); v(q, .455, h * .9, b); v(p, .455, h * .9, b); }
    const lit = k => p => [k - p[0] * .20 + p[1] * .26, 0]; band(.455, h * .9, .425, h * 1.2, lit(.86)); band(.425, h * 1.2, .375, y1, lit(1.02));
    band(.375, y1, .345, y1 * .97, () => [.62, 0]); if (bar) { band(.345, y1 * .97, .335, y1, () => [.95, 1]); band(.335, y1, .235, y1, () => [1, 1]); band(.235, y1, .225, y1 * .97, () => [.95, 1]); }
    const r2 = bar ? .225 : .345; for (let i = 0; i < SEG; i++) { const p = RIM[i], q = RIM[i + 1], g = a => .82 + a[1] * .22 - a[0] * .10; v([0, 0], 0, y1 * .97, 1.02); v(p, r2, y1 * .97, g(p)); v(q, r2, y1 * .97, g(q)); }
    if (bar) for (let i = 0; i < SEG; i++) { const p = RIM[i], q = RIM[i + 1], m = Math.atan2(p[1], -p[0]); if (m < .35 || m > 1.35) continue; const w = (a, r) => o.push(a[0] * r, h * 1.22, a[1] * r, 1, 1); w(p, .418); w(p, .44); w(q, .44); w(p, .418); w(q, .44); w(q, .418); }
    return new Float32Array(o); };
  return { PUCK: puckOf(true), PUCKD: puckOf(false), DISC: ringOf(0, .49), RIMR: ringOf(.40, .49), IN: ringOf(0, .40), DOT: ringOf(0, .12), OPEN: ringOf(.90, 1), SHAD: ringOf(0, .60), HALO: ringOf(.47, .56), THIN: ringOf(.44, .475) };
};
const ROUGH = shapes(8), ROUND = shapes(26), MIDS = shapes(12), CARD = new Float32Array([-1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, -1, 0, 0, 1, 0, 1, 1, 0, 1, 0, -1, 1, 0, 1, 0]);
// where the track is cut, so that it can bend: distance, in units of the way to the ring
const CUTS = [.07, .45, 1, 1.7, 2.6, 3.7, 5, 6.6, 8.5, 10.8, 13.6, 17, 21, 26], FADE = [21, 37];
// how wet the ground is
const WET = { grid: .62, orbit: .60, metro: .60, club: .85, rainbow: .30, ice: .62, mall: .60, palace: .30 };
const BLACK = F3(0, 0, 0), ZERO16 = new Float32Array(16), DROP = [0x8CE0, 0x8D00];
// each look: the near glow, the wide glow, how dark the corners are
const GLOW = [[.55, .75, .30], [.5, .6, .16], [.75, 1.05, .34], [0, 0, .5], [0, 0, .4], [.5, .6, .10]];
const GEM = F3(0, 0, 0, 1, 0, .8, .5, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, -.8, .5, 0, 1, 0);
const NAVY = F3(.16, .17, .24), TEAL = F3(.13, .20, .27), INKY = F3(.02, .02, .03);
// each look: the boards (colour, brightness, how solid), how solid the lines are
const LOOKS = { dots: 0, toy: 1, neon: 2, ink: 3, print: 4, pastel: 5 }, BOARD = [[WHITE, .30, .88, 1], [NAVY, 1, .84, 1], [INKY, 1, .62, 1.2], [INKY, 1, .92, 1.5], [INKY, 1, .80, 1.2], [TEAL, 1, .72, 1]];
const SM = 1536, CAM = 1.72, AIR = 170, ONE = new Float32Array([1, 0, 0, 1]);
// what to give up when the phone can't keep up: how sharp, and how much on top (2 everything, 1 no mirror floors, 0 plain)
const TIERS = [[1, 2], [.8, 2], [.75, 1], [.6, 1], [.5, 0]];
const MAXV = 32000, TS = 11, PN = 120, NF = 10;

class World {
  constructor(canvas) {
    this.cv = canvas; const gl = this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance', desynchronized: false }); if (!gl) throw new Error('webgl2');
    canvas.style.imageRendering = 'pixelated';
    this.time = 0; this.fade = 1; this.hurt = 0; this.kick = 0; this.sway = 1; this.press = [0, 0, 0]; this.fl = [0, 0, 0]; this.J = new Float32Array(4); this.cam = new Float32Array(4); this.bend = new Float32Array(2); this.X = new Float32Array(4); this.light = new Float32Array(4); this.flash = 0; this.s = 0; this.tier = 0; try { this.tier = Math.min(TIERS.length - 1, Math.max(0, (+localStorage.getItem('ll_tier35') || 0) - 1)); } catch {}
    this.buf = new Float32Array(MAXV * TS); this.n = 0; this.marks = new Float32Array(26); this.nm = 0; this.pt = new Float32Array(PN * 10); this.pi = 0; this.fxA = new Float32Array(NF * 3).fill(-99); this.fxI = 0; this.sections = [{ s: -1e9, kind: 'hall', e: .6 }];
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { this.init(); this.build(this.env || 'hell', this.seed || 1); this.lost = false; this.resize(); if (this.onback) this.onback(); });
  }
  async load(base = '') {
    const img = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = base + src; }); [this.iT, this.iS, this.iN] = await Promise.all([img('art/tiles-34.png'), img('art/sky-34.png'), img('art/fine-35.webp')]);
    this.init(); this.build('hell', 1); this.ready = true; this.resize();
  }
  init() {
    const gl = this.gl, prog = (v, f, names) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); } gl.linkProgram(p); const r = { p }; for (const n of names) r[n] = gl.getUniformLocation(p, n); return r; };
    this.pw = prog(VS, FS, ['uJ', 'uC', 'uO', 'uR', 'uB', 'uA', 'uF', 'uTi', 'uX', 'uPt', 'uSd', 'uK', 'uQ', 'uMi', 'uSh', 'uSm', 'uRf', 'uZ', 'uH', 'uSn', 'uSc', 'uSs', 'uRs']); this.ph = prog(HV, HF, ['uO', 'uR', 'uSh', 'uA']); this.ps = prog(SV, SF, ['uJ', 'uC', 'uS', 'uS2', 'uZ', 'uH', 'uM', 'uSc', 'uS1', 'uF', 'uR', 'uK']); this.pk = prog(QV, KF, ['uR']); this.pb = prog(QV, BF, ['uT', 'uD']); this.pp = prog(QV, PF, ['uT', 'uB1', 'uB2', 'uK', 'uG', 'uQ']); this.pa = prog(AV, AF, ['uJ', 'uC', 'uB', 'uV', 'uW', 'uK1', 'uK2', 'uTm', 'uGr']); this.pt_ = prog(TV, TF, ['uA', 'uJ', 'uC', 'uB', 'uFd']);
    { const f = (min, mag, wr) => { const q = gl.createSampler(); gl.samplerParameteri(q, gl.TEXTURE_MIN_FILTER, min); gl.samplerParameteri(q, gl.TEXTURE_MAG_FILTER, mag); gl.samplerParameteri(q, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.samplerParameteri(q, gl.TEXTURE_WRAP_T, wr); return q; }; this.soft = [f(gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.REPEAT), f(gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE)]; }
    const px = im => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); return x.getImageData(0, 0, im.width, im.height).data; };
    // tiles.png: colour on the left, what glows on the right
    { const d = px(this.iT), n = this.iT.height / 64, o = new Uint8Array(64 * 64 * 4 * n); for (let y = 0; y < 64 * n; y++) for (let x = 0; x < 64; x++) { const i = (y * 128 + x) * 4, j = (y * 64 + x) * 4; o[j] = d[i]; o[j + 1] = d[i + 1]; o[j + 2] = d[i + 2]; o[j + 3] = d[i + 256]; }
      const t = this.tA = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 64, 64, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, o); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST); }
    // fine-35.webp: 64 tiles of 256, colour above, glow or cut-out below
    { const K = 256, n = 64, t = this.tF = gl.createTexture(), c = document.createElement('canvas'); c.width = 16 * K; c.height = K; const x = c.getContext('2d', { willReadFrequently: true }); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 9, gl.RGBA8, K, K, n); const o = new Uint8Array(K * K * 4);
      for (let r = 0; r < 4; r++) { const get = y => { x.drawImage(this.iN, 0, y, 16 * K, K, 0, 0, 16 * K, K); return x.getImageData(0, 0, 16 * K, K).data; }, d = get(r * K), g = get((r + 4) * K); for (let i = 0; i < 16; i++) { for (let y = 0; y < K; y++) for (let q = 0, a = (y * 16 * K + i * K) * 4, b = y * K * 4; q < K; q++, a += 4, b += 4) { o[b] = d[a]; o[b + 1] = d[a + 1]; o[b + 2] = d[a + 2]; o[b + 3] = g[a]; } gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, r * 16 + i, K, K, 1, gl.RGBA, gl.UNSIGNED_BYTE, o); } }
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY); { const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.samplerParameterf(this.soft[0], e.TEXTURE_MAX_ANISOTROPY_EXT, 4); } }
    const tex = (w, h, inf, f, ty, fl) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, inf, w, h, 0, f, ty, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, fl); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, fl); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; }; this.tex = tex;
    gl.activeTexture(gl.TEXTURE2); { const t = this.tH = tex(SM, SM, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); this.fH = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fH); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); }
    gl.activeTexture(gl.TEXTURE3); this.black = tex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR); { const t = this.tK = tex(2048, 512, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); this.fK = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fK); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); } gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.T = null;
    { const t = this.tS = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1024, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px(this.iS).buffer)); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
    const vao = (b, list, st) => { const a = gl.createVertexArray(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b); list.forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, st * 4, o * 4); }); return a; };
    this.bw = gl.createBuffer(); this.vw = vao(this.bw, [[3, 0], [2, 3], [3, 5]], 8); this.bs = gl.createBuffer(); this.vs = vao(this.bs, [[2, 0]], 2); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); { const r = rng(5), d = new Float32Array(AIR * 6 * 5); for (let i = 0; i < AIR; i++) { const p = [r(), r(), r()]; [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach((q, j) => d.set([...p, ...q], (i * 6 + j) * 5)); } this.ba = gl.createBuffer(); this.va = vao(this.ba, [[3, 0], [2, 3]], 5); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); } this.bt = gl.createBuffer(); this.vt = vao(this.bt, [[4, 0], [4, 4], [3, 8]], TS); gl.bufferData(gl.ARRAY_BUFFER, this.buf.byteLength, gl.DYNAMIC_DRAW); gl.bindVertexArray(null);
    gl.disable(gl.CULL_FACE); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthFunc(gl.LEQUAL); this.env = null;
  }
  // put one world together: four kinds of room, three versions of each, what stands between them, and what moves
  build(env, seed) { (LANES[env] || LANES.toys).forEach((h, l) => { for (let i = 0; i < 3; i++) LANE[l][i] = (h >> 16 - 8 * i & 255) / 255; });
    if (!ENV[env]) env = 'hell'; if (this.env === env && this.seed === seed) return; const E = ENV[env], r = rng(seed ^ 0x9e37), T = { ...E }, gl = this.gl; this.env = env; this.seed = seed; this.E = E; this.look = LOOKS[E.look || 'dots']; this.form = this.look ? ROUND : ROUGH;
    T.wall = (E.w || ['cob'])[r() * (E.w || ['']).length | 0]; T.odd = r() * 3 | 0; T.fence = r() < .5; T.open = T.open || r() < .4; const day = [null, ...E.day][r() * 3 | 0];
    const all = [], parts = this.parts = {}; let at = 0; const put = (n, f) => { const k = new Kit(); f(k); const c = k.v.length / 8; parts[n] = [at, c]; at += c; all.push(k.v); };
    for (let q = 0; q < 4; q++) for (let i = 0; i < VAR; i++) put(KINDS[q] + i, k => E.rooms[q](k, T, r)); if (E.arch) put('gate', E.arch); else { put('gate', k => gate(k, T)); put('door', k => door(k, T)); } (E.act || []).forEach((a, i) => put('act' + i, a.build));
    const d = new Float32Array(at * 8); let o = 0; for (const v of all) { d.set(v, o); o += v.length; } gl.bindBuffer(gl.ARRAY_BUFFER, this.bw); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); this.verts = at; this.acts = (E.act || []).map((a, i) => [a, parts['act' + i]]);
    const F = () => new Float32Array(3), c = this.col = { z: F(), h: F(), m: F(), sc: F(), k1: F(), k2: F(), f: new Float32Array(4), t: new Float32Array(4) }; rgb(day ? day[0] : E.sky[1], c.z, 0); rgb(day ? day[1] : E.sky[2], c.h, 0); rgb(E.sky[3], c.m, 0); rgb(E.fog, c.f, 0); rgb(day ? day[2] : E.tint, c.t, 0); if (day) for (let i = 0; i < 3; i++) c.f[i] = c.f[i] * .45 + (c.z[i] * .4 + c.h[i] * .5) * .55; c.f[3] = (E.dens || 1) / FAR; this.row = E.sky[0]; this.spin = r();
    if (E.sun) rgb(E.sun.col, c.sc, 0); rgb(E.air.c1, c.k1, 0); rgb(E.air.c2, c.k2, 0); this.turn = r() * 1000; this.fast = E.road[3]; this.Q = new Float32Array(12); { const q = E.inks || [0x0a0a10, 0x55555f, 0xe0342a, 0xf4f1e8], w = q[0].length ? q[r() * q.length | 0] : q; w.forEach((h, i) => rgb(h, this.Q, i * 3)); this.shine = 0; if (E.glow) { rgb(E.glow[r() * E.glow.length | 0], this.Q, 3); this.shine = 1; } } { let a = E.sun ? E.sun.az * 2.2 : -.62; if (Math.abs(a) < .62) a = a < 0 || (!a && r() < .5) ? -.62 : .62; const n = Math.hypot(a, .78, -.42); this.Sd = new Float32Array([a / n, .78 / n, -.42 / n]); const z = E.sun ? E.sun : { az: 0, el: .3 }, m = Math.hypot(z.az, z.el, 1); this.Sn = new Float32Array([z.az / m, z.el / m, 1 / m]); } this.o = { x: 0, y: 0, z: 0, r: 0, ax: 0, sy: 1 }; this.R = new Float32Array(4); this.wet = 1; this.air = [0, 0, 0];
    this.slow = 0; this.wetK = this.look === 2 || this.look === 5 ? WET[env] || 0 : 0; this.sunny(); if (this.look) { gl.bindFramebuffer(gl.FRAMEBUFFER, this.fK); gl.viewport(0, 0, 2048, 512); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(this.pk.p); gl.uniform2f(this.pk.uR, E.sky[0] === 3 ? 7 : E.sky[0], (seed >>> 0) % 997 / 9.97); gl.bindVertexArray(this.vs); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
    this.resize();
    this.at_ = KINDS.map(k => Array.from({ length: VAR }, (_, i) => parts[k + i])); this.roof = KINDS.map((k, i) => E.roof.includes(i) ? 0 : 1);
  }
  resize() {
    if (!this.gl || !this.cv) return; const w = this.w = this.cv.clientWidth || innerWidth, h = this.h = this.cv.clientHeight || innerHeight, wide = this.wide = w > h;
    // big dots, or a sharp picture. The canvas itself is always sharp: the dots are blown up in the last step
    const dpr = window.devicePixelRatio || 1, T = TIERS[this.tier], full = Math.min(dpr, 1.8) * T[0], res = this.look ? full : 1 / Math.max(2, Math.round(Math.min(w, h) / 270)), W = Math.ceil(w * res), H = Math.ceil(h * res), CW = this.look ? W : Math.ceil(w * full), CH = this.look ? H : Math.ceil(h * full); this.dot = 1 / res; this.fx = T[1]; if (this.cv.width !== CW || this.cv.height !== CH) { this.cv.width = CW; this.cv.height = CH; } this.W = W; this.H = H; this.CW = CW; this.CH = CH; this.targets();
    // the track: as wide as the screen on a phone held upright, never wider than thumbs reach
    const lw = Math.min(w / 3 * .965, wide ? 150 : 170), hit = h - Math.max(104, Math.min(170, h * (wide ? .2 : .165))), van = h * (wide ? .27 : .315), H_ = (hit - van) / lw, fx = wide ? 1.05 : 1.95, fy = fx * w / h; this.geo = { lw, hit, left: w / 2 - lw * 1.5 };
    this.J[0] = fx; this.J[1] = fy; this.J[2] = 1 - van / h * 2; this.J[3] = 0;
    // the ring lies this far out on the ground; a lane is this wide there; a note this long
    const D0 = this.D0 = CAM * fy / ((hit - van) / h * 2); this.lx = lw / w * 2 * D0 / fx; this.ly = lw / h * 2 * D0 / fy; this.zl = D0 / (H_ * 2.1);
  }
  // the pictures a frame is made of
  targets() {
    const gl = this.gl, W = this.W, H = this.H, ms = this.look ? Math.min(4, gl.getParameter(gl.MAX_SAMPLES)) : 0, key = W + 'x' + H + 'x' + ms + this.look; if (!this.tex || this.key === key && this.T) return; this.key = key; const O = this.T;
    if (O) { for (const f of O.f) gl.deleteFramebuffer(f); for (const t of O.t) gl.deleteTexture(t); for (const r of O.r) gl.deleteRenderbuffer(r); }
    const T = this.T = { f: [], t: [], r: [] }, fb = () => { const f = gl.createFramebuffer(); T.f.push(f); gl.bindFramebuffer(gl.FRAMEBUFFER, f); return f; }, rb = (fmt, w, h, n, at) => { const r = gl.createRenderbuffer(); T.r.push(r); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, fmt, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); }, pic = (w, h) => { gl.activeTexture(gl.TEXTURE5); const t = this.tex(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR); T.t.push(t); const f = fb(); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h }; };
    T.ms = fb(); rb(gl.RGBA8, W, H, ms, gl.COLOR_ATTACHMENT0); rb(gl.DEPTH_COMPONENT24, W, H, ms, gl.DEPTH_ATTACHMENT); T.scene = pic(W, H); if (!this.look) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); }
    const d = this.look ? 4 : 1, w1 = Math.max(8, Math.round(W / d)), h1 = Math.max(8, Math.round(H / d)), w2 = Math.max(4, w1 >> 1), h2 = Math.max(4, h1 >> 1); T.a = pic(w1, h1); T.b = pic(w1, h1); T.c = pic(w2, h2); T.d = pic(w2, h2);
    if (this.wetK) { const w = Math.max(8, W >> 1), h = Math.max(8, H >> 1); T.mir = pic(w, h); rb(gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_ATTACHMENT); } gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  // the way the sun looks: a box around the road ahead, seen from its side
  sunny() {
    const l = this.Sd, x = [0, 0, 0], y = [0, 0, 0], nrm = v => { const n = Math.hypot(...v); return v.map(q => q / n); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], X_ = nrm(cross([l[0], l[1], l[2]], [0, 0, 1])), Y_ = cross([l[0], l[1], l[2]], X_), ax = [X_, Y_, [-l[0], -l[1], -l[2]]], lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9]; for (const px of [-11, 11]) for (const py of [-1.5, 6]) for (const pz of [-1, 38]) for (let i = 0; i < 3; i++) { const q = ax[i][0] * px + ax[i][1] * py + ax[i][2] * pz; lo[i] = Math.min(lo[i], q); hi[i] = Math.max(hi[i], q); } lo[2] -= 14; this.sun_ = { ax, lo, hi }; this.Mh = this.Mh || new Float32Array(16);
  }
  // moves with the road in whole dots, so that shadow edges don't crawl
  sunAt(s) { const { ax, lo, hi } = this.sun_, M = this.Mh; for (let i = 0; i < 3; i++) { const w = hi[i] - lo[i], k = 2 / w, st = w / SM, off = i < 2 ? (() => { const q = ax[i][2] * s; return q - Math.floor(q / st) * st; })() : 0; M[i] = ax[i][0] * k; M[4 + i] = ax[i][1] * k; M[8 + i] = ax[i][2] * k; M[12 + i] = -1 - lo[i] * k + off * k; } M[15] = 1; }
  // metres a millisecond, for the notes and the road alike
  pace(v) { this.v = v; }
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
  puck(x, m, y, s, c, dead) { const F = !this.look ? ROUGH : m > 7 ? MIDS : ROUND; this.stamp(dead ? F.PUCKD : F.PUCK, x, m, y, s, s, s * this.zl, c, dead ? .5 : 1, 1); }
  // a note was hit (big: a hold finished). lane 0..2
  hit(l, big, j) { const n = big ? 12 : j === 'perfect' ? 7 : 4; this.fl[l] = 1; this.kick = Math.min(1, this.kick + .4); this.flash = Math.max(this.flash, big ? .5 : .3); const i = this.fxI = (this.fxI + 1) % NF; this.fxA[i * 3] = l; this.fxA[i * 3 + 1] = this.time; this.fxA[i * 3 + 2] = big ? 1 : 0; for (let k = 0; k < n; k++) this.chip(l, big ? 1.35 : 1); }
  chip(l, v) { const i = this.pi = (this.pi + 1) % PN, p = this.pt, o = i * 10, a = .3 + Math.random() * 2.5, s = (1.4 + Math.random() * 3.2) * v; p[o] = l - 1 + Math.cos(a) * .25; p[o + 1] = .15; p[o + 2] = (Math.random() - .5) * .3; p[o + 3] = Math.cos(a) * s * .7; p[o + 4] = Math.sin(a) * s + .8; p[o + 5] = Math.random() * 1.5 - .5; p[o + 6] = this.time; p[o + 7] = .35 + Math.random() * .3; p[o + 8] = .025 + Math.random() * .045; p[o + 9] = Math.random() < .3 ? 3 : l; }
  spark(l) { this.chip(l, .8); this.chip(l, 1); }
  // S: { s, beat 0..1, energy, track: null or { n, notes, tb0, tb1, tb2, roll, press, show, hot } }
  ride(dt, S) {
    // too slow? give something up; if that doesn't help (a phone saving power runs at 30 a second whatever we do), go back and leave it
    if (!this.calm && dt < .049) { this.sum = (this.sum || 0) + dt; if (++this.slow >= 80) { const m = this.sum / this.slow, k = this.tier; this.sum = 0; this.slow = 0; if (this.was && m > this.was * .9) { this.miss = (this.miss || 0) + 1; if (this.miss > 1) { this.tier = Math.max(0, k - 2); this.calm = true; this.resize(); } else if (k < TIERS.length - 1) { this.tier = k + 1; this.resize(); } } else if (m > .0205 && k < TIERS.length - 1) { this.was = m; this.miss = 0; this.tier = k + 1; this.resize(); } else this.was = 0; if (this.tier !== k) try { localStorage.setItem('ll_tier35', this.tier); } catch {} } }
    const t = this.time += dt, sec = this.at(S.s + 1.5), c = this.cam, b = this.bend, tr = S.track; this.cur = sec; this.s = S.s; this.kick *= Math.exp(-dt * 11); this.flash *= Math.exp(-dt * 8); this.hurt *= Math.exp(-dt * 5);
    const E = this.E, R = E.road, w = this.sway, h = w ? 1 : .5, q0 = S.s + this.turn, k = this.fast;   // the road turns, climbs and leans in this world's own way
    b[0] = .0011 * (.35 + 1.1 * R[0]) * h * (Math.sin(q0 * .021 / k) + .6 * Math.sin(q0 * .047 / k + 1)); b[1] = .00055 * (.2 + R[1]) * h * (Math.sin(q0 * .026 / k + 2) + .4 * Math.sin(q0 * .061 / k));
    const D = this.D0, ro = -b[0] * 34 * R[2] * h; c[2] = Math.sin(ro); c[3] = Math.cos(ro); c[1] = CAM + b[1] * D * D - this.kick * .012 * w; c[0] = b[0] * D * D + (c[1] - b[1] * D * D) * c[2] / c[3]; this.yaw = (this.yaw || 0) + b[0] * dt * 60 * .06;
    const A = E.air, up = this.roof[sec.k | 0]; this.wet += (up - this.wet) * Math.min(1, dt * 2); this.air[0] += A.vx * dt; this.air[1] += A.vy * dt; this.air[2] = S.s; for (let i = 0; i < 2; i++) this.air[i] %= i ? 13 : 26;
    this.X[0] = S.beat; this.X[1] = t; this.X[2] = Math.floor(t * 7) % 2; this.X[3] = this.fade; const q = this.light, e = this.col.t; q[0] = e[0]; q[1] = e[1]; q[2] = e[2]; q[3] = (.80 + .22 * (sec.e || .6)) * (1 + .07 * S.beat); this.pf = this.flash + S.beat * .05;
    this.n = 0; if (tr) this.lay(tr, S.beat, dt);
  }
  // from here on, things on the track glow this much
  glow(g) { const m = this.marks, k = this.nm; if (k && m[k * 2 - 2] === this.n) { m[k * 2 - 1] = g; return; } if (k < 12) { m[k * 2] = this.n; m[k * 2 + 1] = g; this.nm = k + 1; } }
  lay(tr, beat, dt) {
    const Z = this.zl, sh = tr.show, t = this.time, v = this.v, F = this.form, E = FADE[1], N0 = -9, lk = this.look, B = BOARD[lk], roll = lk ? 0 : this.s % 1.4, sharp = lk > 0; this.nm = 0; this.glow(0);
    // the boards, one per lane, lying on the road and moving with it
    for (let l = 0; l < 3; l++) { const c = LANE[l], x0 = l - 1.5, x1 = l - .5; this.press[l] += ((tr.press[l] ? 1 : 0) - this.press[l]) * (1 - Math.exp(-dt * (tr.press[l] ? 60 : 16))); this.fl[l] *= Math.exp(-dt * 9);
      this.strip(x0, x1, N0, E, 0, B[0], B[1], B[1] * .8, sh * B[2], sh * B[2] * .92, lk ? -1 : X.grate, (roll - this.D0) / 1.4, 1 / 1.4);
      if (sharp) { this.strip(x0 + .06, x1 - .06, N0, 26, .0005, c, .16, .10, sh * .22, 0); } }
    if (sharp) for (let q = -1; q < 2; q += 2) this.strip(Math.min(q * 1.5, q * 1.72), Math.max(q * 1.5, q * 1.72), N0, E, 0, BLACK, 0, 0, sh * .30, sh * .22);
    // beat lines, heavier on the first beat of a bar
    if (tr.tb1 > 1) for (let q = tr.tb0, k = tr.tb2; q * v < E; q += tr.tb1, k++) { const m = q * v, bar = k % 4 === 0; if (m > 13 && !bar) continue; const h = (bar ? (sharp ? .085 : .16) : (sharp ? .03 : .07)) * Z * (1 + m * .06); this.strip(-1.5, 1.5, m - h, m + h, .001, WHITE, bar ? .8 : .42, bar ? .8 : .42, sh * (bar ? .85 : .6), sh * (bar ? .85 : .6)); }
    for (let l = 0; l < 2; l++) { const w = sharp ? .008 : .012; this.strip(l - .5 - w, l - .5 + w, N0, E, .002, WHITE, .5, .45, sh * .7, sh * .4); }
    // lanes light up under a finger and when a note is hit
    this.glow(.35); for (let l = 0; l < 3; l++) { const g = this.press[l] * .30 + this.fl[l] * .55; if (g > .02) this.strip(l - 1.5, l - .5, N0, 7, .001, LANE[l], .9, .9, g * sh, 0); }
    this.glow(.18 + .30 * beat); for (let q = -1; q < 2; q += 2) { const a = q * 1.5, b = q * (sharp ? 1.55 : 1.575), k = .62 + .38 * beat; this.strip(Math.min(a, b), Math.max(a, b), N0, E, .003, lk === 2 ? LANE[q < 0 ? 0 : 2] : WHITE, k * (lk === 2 ? 1.3 : .95), k * (lk === 2 ? 1.2 : .8), sh, sh); }
    // where notes land
    this.glow(.10); for (let l = 0; l < 3; l++) { const c = LANE[l], p = this.press[l], f = this.fl[l], x = l - 1;
      if (sharp) { this.ring(x, 0, F.SHAD, .003, BLACK, 0, .34 * sh); this.ring(x, 0, F.DISC, .0035, INKY, 1, .78 * sh); this.ring(x, 0, F.RIMR, .004, c, .80 + .30 * p + .16 * beat, sh, 1 + .03 * p); this.ring(x, 0, F.THIN, .0045, WHITE, 1, (.45 + .4 * p) * sh, 1 + .03 * p); } else { this.ring(x, 0, F.DISC, .003, GREY, .35, sh); this.ring(x, 0, F.RIMR, .004, c, .62 + .38 * p + .15 * beat, sh); }
      if (p > .1 || f > .1) this.ring(x, 0, F.IN, .004, c, .9, Math.min(1, p * .45 + f * .6) * sh); else this.ring(x, 0, F.DOT, .004, c, .5, sh); }
    // long notes, and what ties two notes together
    this.glow(.12); for (let i = 0; i < tr.n; i++) { const n = tr.notes[i], x = n.l - 1, c = n.dead ? GREY : LANE[n.l], a = n.u * v; if (n.u1 > n.u) { const z = Math.min(E, n.u1 * v); if (sharp) { this.strip(x - .27, x + .27, a, z, .0035, BLACK, 0, 0, .35 * sh, .3 * sh); this.strip(x - .21, x + .21, a, z, .004, c, n.on ? .75 : .42, n.on ? .75 : .42, sh, sh); this.strip(x - .165, x + .165, a, z, .005, c, n.on ? 1.35 : .95, n.on ? 1.3 : .80, sh, sh); this.strip(x - .10, x - .06, a, z, .006, WHITE, 1, 1, (n.on ? .8 : .30) * sh, .18 * sh); } else { this.strip(x - .23, x + .23, a, z, .004, c, n.on ? .55 : .34, n.on ? .55 : .34, sh, sh); this.strip(x - .15, x + .15, a, z, .005, c, n.on ? 1.25 : .85, n.on ? 1.25 : .7, sh, sh); }
        if (!n.dead) { const g = .62, o = n.on ? (t * 7) % g : 0; let m = 0; for (let q = n.u1 * v - o; q > a && m < 16; q -= g, m++) if (q < 16) this.strip(x - .15, x + .15, q - (sharp ? .035 : .07), q, .0065, WHITE, .9, .9, sh * .5, sh * .5); } } if (n.pair) { const w = sharp ? .045 : .07; this.strip(-1, 1, a - w * Z, a + w * Z, .05, WHITE, .9, .9, .6 * sh, .6 * sh); } }
    if (sharp) { this.glow(0); for (let i = 0; i < tr.n; i++) { const n = tr.notes[i], m = n.u * v; if (m < 24) this.ring(n.l - 1 - .05, m - .04 * Z, F.SHAD, .008, BLACK, 0, .42 * sh * Math.min(1, (24 - m) / 6)); } }
    this.glow(.16); for (let i = 0; i < tr.n; i++) { const n = tr.notes[i]; this.puck(n.l - 1, n.u * v, n.on ? .02 + .02 * Math.sin(t * 40) : 0, 1, n.dead ? GREY : LANE[n.l], n.dead); }
    // hits: a flat ring that opens, a column of light, and chips
    this.glow(.9); for (let i = 0; i < NF; i++) { const a = (t - this.fxA[i * 3 + 1]) / .32; if (a < 0 || a >= 1) continue; const l = this.fxA[i * 3], x = l - 1, g = this.fxA[i * 3 + 2], q = lk ? 1 - (1 - a) * (1 - a) : Math.floor(a * 5) / 5, r = .5 + q * (g ? .75 : .45); this.ring(x, 0, F.OPEN, .01, WHITE, 1, 1 - q, r + .1); if (sharp) { this.ring(x, 0, F.OPEN, .009, LANE[l], 1.2, (1 - q) * .8, r * 1.28 + .1); const h = (g ? 1.7 : 1.05) * (1 - a * .35), w = .42 * (1 - a * .5); this.beam(x, w, h, LANE[l], .55 * (1 - q)); this.beam(x, w * .42, h * .85, WHITE, .75 * (1 - q)); } else { const h = (g ? 2 : 1.3) * (1 - q), w = .34 * (1 - q); this.stamp(CARD, x, 0, 0, w, h, 1, LANE[l], 1.15, .35 * (1 - q)); this.stamp(CARD, x, 0, 0, w * .45, h * .8, 1, WHITE, 1, .5 * (1 - q)); } }
    const p = this.pt; for (let i = 0; i < PN; i++) { const o = i * 10, a = t - p[o + 6], k = a / p[o + 7]; if (!(a >= 0) || k >= 1 || !p[o + 7]) continue; const s = p[o + 8] * (1 - k * .5) * (sharp ? .8 : 1), x = p[o] + p[o + 3] * a, y = Math.max(0, p[o + 1] + p[o + 4] * a - 5 * a * a), m = p[o + 2] * Z + p[o + 5] * a * Z, c = p[o + 9] > 2.5 ? WHITE : LANE[p[o + 9]]; this.stamp(sharp ? GEM : CARD, x, m, y, s, s * 2, 1, c, 1.1, sharp ? 1 - k * k : 1); }
    this.glow(0);
  }
  // a column of light: strong at the foot and in the middle, nothing at the edges
  beam(x, w, h, c, a) { const b = this.buf, lx = this.lx, ly = this.ly, D = this.D0; for (let s = -1; s < 2; s += 2) { if (this.n + 6 > MAXV) return; for (let j = 0; j < 6; j++) { const out = j === 1 || j === 2 || j === 4, up = j === 2 || j > 3 ? 1 : 0; const i = (this.n + j) * TS; b[i] = (x + (out ? s * w : 0)) * lx; b[i + 1] = up * h * ly; b[i + 2] = D; b[i + 3] = 1; b[i + 4] = c[0]; b[i + 5] = c[1]; b[i + 6] = c[2]; b[i + 7] = up || out ? 0 : a; b[i + 8] = 0; b[i + 9] = 0; b[i + 10] = -1; } this.n += 6; } }
  // everything that stands along the road. how far ahead, and into which program
  pieces(P, far, back) {
    const gl = this.gl, A = this.parts, S = this.s, bt = this.X[0]; gl.uniform4fv(P.uR, ONE);
    const i0 = Math.floor((S - back) / L); for (let i = i0; i * L - S < far; i++) { const q = this.at(i * L + L / 2), h = (Math.imul(i ^ 0x5bd1, 2654435761) >>> 0) % VAR, a = this.at_[q.k | 0][h]; gl.uniform4f(P.uO, i * L - S, 0, 0, 0); gl.drawArrays(gl.TRIANGLES, a[0], a[1]); this.calls++; this.vs_ += a[1]; }
    // between the parts of the song: an arch, or a wall whose door slides up as you come near
    for (let i = 1; i < this.sections.length; i++) { const d = Math.round(this.sections[i].s / L) * L - S; if (d < -1 || d > far) continue; gl.uniform4f(P.uO, d, 0, 0, 0); gl.drawArrays(gl.TRIANGLES, A.gate[0], A.gate[1]); const up = A.door ? Math.max(0, Math.min(1, (50 - d) / 15)) : 1; if (up < 1) { gl.uniform4f(P.uO, d, Math.round(up * 24) / 24 * DOOR[1], 0, 0); gl.drawArrays(gl.TRIANGLES, A.door[0], A.door[1]); this.calls++; } this.calls++; this.vs_ += A.gate[1]; }
    // what moves
    const o = this.o, R = this.R, t = this.time; for (let j = 0; j < this.acts.length; j++) { const a = this.acts[j][0], g = this.acts[j][1], span = a.n * a.every; for (let i = 0; i < a.n; i++) { let d = (i * a.every + a.v * t - S) % span; if (d < 0) d += span; d -= 9; if (d > far || d < -8) continue; o.x = o.y = o.z = o.r = o.ax = 0; o.sy = 1; a.f(o, i, t, bt); R[0] = Math.cos(o.r); R[1] = Math.sin(o.r); R[2] = o.ax; R[3] = o.sy; gl.uniform4fv(P.uR, R); gl.uniform4f(P.uO, d + o.z, o.y, o.x, 0); gl.drawArrays(gl.TRIANGLES, g[0], g[1]); this.calls++; this.vs_ += g[1]; } }
  }
  track(split) {
    if (!this.n) return; const gl = this.gl, K = this.pt_, m = this.marks; gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.useProgram(K.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tA); gl.bindSampler(0, null); gl.uniform1i(K.uA, 0); gl.uniform4fv(K.uJ, this.J); gl.uniform4fv(K.uC, this.cam); gl.uniform2fv(K.uB, this.bend); gl.uniform2f(K.uFd, FADE[0], FADE[1]); gl.bindVertexArray(this.vt); gl.bindBuffer(gl.ARRAY_BUFFER, this.bt); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.buf, 0, this.n * TS); this.vs_ += this.n;
    if (!split) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLES, 0, this.n); this.calls++; return; }
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.CONSTANT_ALPHA, gl.ONE_MINUS_SRC_ALPHA); for (let i = 0; i < this.nm; i++) { const a = m[i * 2], b = i + 1 < this.nm ? m[i * 2 + 2] : this.n; if (b <= a) continue; gl.blendColor(0, 0, 0, m[i * 2 + 1]); gl.drawArrays(gl.TRIANGLES, a, b - a); this.calls++; }
  }
  sky() {
    const gl = this.gl, K = this.ps, C = this.col, D = this.E.sun, lk = this.look, yw = this.yaw || 0, hy = this.bend[1] * 26; gl.useProgram(K.p); gl.bindVertexArray(this.vs); gl.uniform1i(K.uS, 1); gl.uniform1i(K.uS2, 4); gl.uniform4f(K.uK, lk, 1, 0, 0); gl.uniform4fv(K.uJ, this.J); gl.uniform4fv(K.uC, this.cam); gl.uniform3fv(K.uZ, C.z); gl.uniform3fv(K.uH, C.h); gl.uniform3fv(K.uM, C.m); gl.uniform3fv(K.uSc, C.sc); gl.uniform4f(K.uS1, D ? D.az - this.bend[0] * 40 : 0, D ? D.el : 0, D ? D.size : 1, D ? D.style : 0); gl.uniform4fv(K.uF, C.f); gl.uniform3f(K.uR, this.row, this.spin + yw * .3 + this.bend[0] * 17, hy); gl.drawArrays(gl.TRIANGLES, 0, 3); this.calls++;
  }
  // one full-screen step
  pass(to, w, h) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); this.calls++; }
  draw() {
    if (this.lost) return; const gl = this.gl, P = this.pw, C = this.col, E = this.E, T = this.T, lk = this.look, fx = this.fx, inks = lk === 3 || lk === 4, bind = (u, t, k = gl.TEXTURE_2D) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(k, t); }; this.calls = 0; this.vs_ = 0;
    const shadow = lk && fx > 0, mirror = this.wetK && fx > 1 && T.mir; gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); bind(0, lk ? this.tF : this.tA, gl.TEXTURE_2D_ARRAY); bind(1, this.tS); bind(2, this.tH); bind(4, this.tK); bind(5, this.black); gl.bindSampler(0, lk ? this.soft[0] : null); gl.bindSampler(1, null); gl.bindVertexArray(this.vw);
    if (shadow) { this.sunAt(this.s); const H = this.ph; gl.useProgram(H.p); gl.uniform1i(H.uA, 0); gl.uniformMatrix4fv(H.uSh, false, this.Mh); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fH); gl.viewport(0, 0, SM, SM); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); this.pieces(H, 40, 6); gl.disable(gl.POLYGON_OFFSET_FILL); }
    gl.useProgram(P.p); gl.uniform1i(P.uA, 0); gl.uniform1i(P.uSm, 2); gl.uniform1i(P.uRf, 5); gl.uniform4fv(P.uJ, this.J); gl.uniform4fv(P.uC, this.cam); gl.uniform2fv(P.uB, this.bend); gl.uniform4fv(P.uF, C.f); gl.uniform4fv(P.uTi, this.light); gl.uniform4fv(P.uX, this.X); gl.uniform2f(P.uPt, this.pf, 1); gl.uniform3fv(P.uSd, this.Sd); gl.uniform4f(P.uK, lk, 1, this.shine, 0); gl.uniform3fv(P.uQ, this.Q); gl.uniform3fv(P.uZ, C.z); gl.uniform3fv(P.uH, C.h); gl.uniform3fv(P.uSn, this.Sn); gl.uniform3fv(P.uSc, C.sc); gl.uniformMatrix4fv(P.uSh, false, this.Mh || ZERO16); gl.uniform4f(P.uRs, 1 / this.W, 1 / this.H, mirror ? this.wetK : 0, 0);
    if (mirror) { const m = T.mir; gl.uniform3f(P.uSs, 0, 0, E.sun ? 1 : 0); gl.uniform1f(P.uMi, -1); gl.bindFramebuffer(gl.FRAMEBUFFER, m.f); gl.viewport(0, 0, m.w, m.h); gl.clearColor(C.z[0] * .35 + C.h[0] * .6, C.z[1] * .35 + C.h[1] * .6, C.z[2] * .35 + C.h[2] * .6, 0); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT); this.pieces(P, 44, .5); gl.clearColor(0, 0, 0, 0); bind(5, m.t); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.ms); gl.viewport(0, 0, this.W, this.H); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT); gl.uniform1f(P.uMi, 1); gl.uniform3f(P.uSs, shadow ? (lk === 2 ? .7 : 1) : 0, 1.4 / SM, E.sun ? 1 : 0); this.pieces(P, FAR, .5);
    if (this.wet > .02) { const K = this.pa, a = E.air, n = Math.round(a.n * this.wet) * 6; gl.useProgram(K.p); gl.bindVertexArray(this.va); gl.uniform4fv(K.uJ, this.J); gl.uniform4fv(K.uC, this.cam); gl.uniform2fv(K.uB, this.bend); gl.uniform4f(K.uV, this.air[0], this.air[1], this.air[2], a.sway); gl.uniform4f(K.uW, a.size, a.tall, 1, 0); gl.uniform3fv(K.uK1, C.k1); gl.uniform3fv(K.uK2, C.k2); gl.uniform1f(K.uTm, this.time); gl.uniform1f(K.uGr, inks ? 1 : 0); gl.drawArrays(gl.TRIANGLES, 0, n); this.calls++; this.vs_ += n; }
    this.sky(); if (!inks) this.track(true);
    // smooth the edges, then glow
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.scene.f); gl.blitFramebuffer(0, 0, this.W, this.H, 0, 0, this.W, this.H, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms); if (gl.invalidateFramebuffer) gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, DROP); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindVertexArray(this.vs); const bloom = !inks && fx > 0, B = this.pb; if (bloom) { gl.useProgram(B.p); gl.uniform1i(B.uT, 5); const { a, b, c, d, scene } = T; bind(5, scene.t); gl.uniform3f(B.uD, lk ? 1 / this.W : 0, lk ? 1 / this.H : 0, 1); this.pass(a.f, a.w, a.h); bind(5, a.t); gl.uniform3f(B.uD, 1 / a.w, 0, 0); this.pass(b.f, a.w, a.h); bind(5, b.t); gl.uniform3f(B.uD, 0, 1 / a.h, 0); this.pass(a.f, a.w, a.h); bind(5, a.t); gl.uniform3f(B.uD, .5 / a.w, .5 / a.h, 2); this.pass(d.f, d.w, d.h); for (let i = 1; i < 3; i++) { bind(5, d.t); gl.uniform3f(B.uD, i / d.w, 0, 0); this.pass(c.f, d.w, d.h); bind(5, c.t); gl.uniform3f(B.uD, 0, i / d.h, 0); this.pass(d.f, d.w, d.h); } }
    const G = this.pp; gl.useProgram(G.p); gl.uniform1i(G.uT, 5); gl.uniform1i(G.uB1, 6); gl.uniform1i(G.uB2, 7); bind(5, T.scene.t); bind(6, bloom ? T.a.t : this.black); bind(7, bloom ? T.d.t : this.black); gl.uniform4f(G.uK, lk, this.CW / this.w, 0, 0); const g = GLOW[lk]; gl.uniform4f(G.uG, g[0], g[1], g[2], this.fade); gl.uniform3fv(G.uQ, this.Q); this.pass(null, this.CW, this.CH);
    if (inks) this.track(false); this.tris = this.vs_ / 3;
  }
}
World.L = L; World.ENV = NAMES; World.KINDS = KINDS; window.TTWorld = World;
})();
