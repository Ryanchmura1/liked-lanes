/* TapTap: the place you ride through. three.js r128, WebGL2.
   One long corridor made of twelve-metre pieces with light baked in ahead of
   time (art/world.bin) and scanned surfaces (art/surf-*.webp). Everything that
   moves is instanced, so a frame is about 25 draw calls. On top of it lies the
   track: a pane of dark glass with three lanes that the notes come down. It has
   its own projection, so the strike line is at the same place on every screen. */
(function () {
'use strict';
const T = window.THREE, L = 12, FAR = 104;
const C = h => { const c = [h >> 16 & 255, h >> 8 & 255, h & 255].map(v => Math.pow(v / 255, 2.2)); return new T.Vector3(c[0], c[1], c[2]); };
// dark air, bright air, key light, lamps, accent (targets), paint
const PAL = {
  sodium: [0x161c2e, 0xc96a2c, 0xffb873, 0xff9a40, 0x22e2ff, 0x8a3a22], violet: [0x150f38, 0x6b45cf, 0xb9a2ff, 0xff86c4, 0xffd338, 0x46358f],
  teal: [0x05222a, 0x1f8c94, 0xa6f7ef, 0xffca86, 0xff3a57, 0x1c5e63], rose: [0x1e1436, 0xc9446a, 0xffbdb4, 0xff7a80, 0x58ffd2, 0x8a2a48],
  acid: [0x0b1f22, 0x7b9c2c, 0xecffa6, 0xffee9c, 0xff48cf, 0x47611d], steel: [0x0a1530, 0x3b68b6, 0xc2daff, 0xffb368, 0xff5526, 0x2b4777],
  blood: [0x1c1020, 0xc23a30, 0xffc4a8, 0xff7a40, 0xd8f0ff, 0x7a1612], bone: [0x17181c, 0x888d97, 0xffffff, 0xffe2bd, 0xff2a2a, 0x54575e],
};
const HUE = { sodium: 26, rose: 345, violet: 258, steel: 215, teal: 184, acid: 74, blood: 2 };
const NEXT = { sodium: ['steel', 'rose'], violet: ['teal', 'rose'], teal: ['violet', 'sodium'], rose: ['violet', 'steel'], acid: ['teal', 'bone'], steel: ['sodium', 'violet'], blood: ['bone', 'steel'], bone: ['blood', 'teal'] };
const pal = n => PAL[n].map(C);

const PLACE = `
uniform float uS, uMirror; uniform vec2 uBend; uniform vec3 uCam; uniform mat3 uRot; uniform mat4 uProj;
vec3 rel(vec3 w){ float d = w.z - uS; if (uMirror > .5) w.y = -w.y; return vec3(w.x + uBend.x*d*abs(d), w.y + uBend.y*d*d, d); }
vec4 place(vec3 r){ vec3 v = uRot * vec3(r.x - uCam.x, r.y - uCam.y, -r.z); return uProj * vec4(v, 1.); }`;
const FOG = `
uniform vec3 uP[6]; uniform vec3 uKey; uniform float uDens, uGlow, uTime, uBeat;
vec3 air(vec3 dir){ float k = max(dot(dir, normalize(uKey*vec3(1.,1.,1.))), 0.), f = max(dir.z, 0.); vec3 c = mix(uP[0], uP[1], smoothstep(-.35, .75, f*.9 + dir.y*.35)); return c*(.30 + uGlow*.22) + uP[2]*(pow(k, 6.)*.10 + pow(k, 50.)*.35)*uGlow; }
vec3 fog(vec3 c, vec3 r, vec3 eye){ vec3 d = r - eye; float l = length(d); float f = 1. - exp(-l*uDens*(1.25 - .5*smoothstep(0., 9., r.y))); f = max(f, smoothstep(${(FAR - 26).toFixed(1)}, ${(FAR - 6).toFixed(1)}, r.z)); return mix(c, air(d/l), f); }`;

const WV = `precision highp float; precision highp int;
in vec3 position; in vec3 normal; in vec2 uv; in vec4 aM; in vec4 aB; in vec4 aD; in vec4 aI; in float aP;
${PLACE}
out vec3 vR; out vec3 vN; out vec2 vU; out vec4 vB; out vec4 vD; flat out vec4 vM; out vec3 vW; flat out float vP;
void main(){ vec3 p = position/512.; p.x = p.x*aI.w + aI.y; p.y += aI.z; vec3 w = vec3(p.xy, p.z + aI.x); vec3 r = rel(w); vR = r; vW = w; vN = normal*vec3(aI.w, uMirror > .5 ? -1. : 1., 1.); vU = uv/1024.; vB = aB; vD = vec4(aD.xyz*vec3(aI.w, uMirror > .5 ? -1. : 1., 1.), aD.w); vM = aM; vP = aP; gl_Position = place(r); }`;
const WF = low => `precision highp float; precision highp sampler2DArray; precision mediump int;
in vec3 vR; in vec3 vN; in vec2 vU; in vec4 vB; in vec4 vD; flat in vec4 vM; in vec3 vW; flat in float vP; out vec4 o;
uniform sampler2DArray uA, uN; uniform sampler2D uRefl; uniform vec2 uRes; uniform vec3 uCam; uniform float uMirror, uLampK, uAccK; uniform vec4 uHit[3];
${FOG}
void main(){
  ${low ? 'if (vW.y < .03) discard;' : ''}
  float L = floor(vM.x*255.+.5), tint = floor(vM.y*255.+.5), wet = vM.z; vec3 ng = normalize(vN);
  vec3 a = pow(texture(uA, vec3(vU, L)).rgb, vec3(2.2)); vec3 n = ng; float rough = .6;
  vec3 g = texture(uA, vec3(abs(ng.y) > .6 ? vW.xz*.083 : vec2(vW.z, vW.y)*.083 + ng.x*.1, 9.)).rgb;
  ${low ? '' : `vec3 t = texture(uN, vec3(vU, L)).xyz; rough = mix(t.z, vM.w, .45); vec2 nx = t.xy*2.-1.;
  vec3 dp1 = dFdx(vR), dp2 = dFdy(vR); vec2 du1 = dFdx(vU), du2 = dFdy(vU); vec3 p2 = cross(dp2, ng), p1 = cross(ng, dp1); vec3 Tg = p2*du1.x + p1*du2.x, Bt = p2*du1.y + p1*du2.y; float iv = inversesqrt(max(max(dot(Tg,Tg), dot(Bt,Bt)), 1e-12));
  float puddle = wet*smoothstep(.30, .62, g.r*.6 + g.g*.45 + (wet > .9 ? .1 : 0.)); nx *= 1. - .92*puddle; n = normalize(ng*sqrt(max(.05, 1. - dot(nx,nx))) + (Tg*nx.x - Bt*nx.y)*iv);`}
  float lum = dot(a, vec3(.33)), em = vD.w;
  if (tint == 1.) a *= .34; else if (tint == 2.) a = mix(a*.8, uP[5]*(.25 + lum*2.4), .72); else if (tint == 4.) a = mix(a*.6, uP[4]*(.15 + lum*1.7), smoothstep(.75, .35, g.b)*.8); else if (tint == 5.) a = a*.30 + .006; else if (tint == 6.) { a = vec3(.012); rough = .06; } else if (tint == 7.) a *= 1.35;
  if (tint == 3.) { float m = smoothstep(.62, .95, g.g*.55 + g.r*.35 + .50*exp(-vW.y*.55) + max(ng.y, 0.)*.18); a = mix(a, vec3(.075,.10,.028)*(.5 + g.b*1.1), m*.85); rough = mix(rough, .95, m); }
  a *= mix(.45, 1.12, smoothstep(.1, .75, g.g*.6 + g.b*.4)); a *= mix(.6, 1., smoothstep(-.1, 1.4, vW.y + g.b*.5));
  ${low ? 'float puddle = 0.;' : 'a *= 1. - .55*max(puddle, wet*.45); rough = mix(rough*(1. - wet*.4), .04, puddle);'}
  vec3 eye = vec3(uCam.xy, 0.), V = normalize(eye - vR), D = normalize(vD.xyz + 1e-4), key = normalize(uKey);
  float lA = vB.y*vB.y*4., lB = vB.z*vB.z*4., ao = vB.x*vB.x;
  float w = (dot(n, D)*.5 + .55)/(dot(ng, D)*.5 + .55); w *= w;
  float flick = .92 + .08*sin(vP*40. + uTime*3.);
  vec3 lampC = uP[3]*uLampK*flick, accC = uP[4]*uAccK*(.55 + .75*uBeat), keyC = uP[2]*uGlow*3.1;
  float smoke = .7 + .5*texture(uA, vec3(vW.yz*.05 + uTime*.012, 9.)).g, kd = vB.w*smoke;
  vec3 amb = mix(uP[0]*1.15, uP[1]*.62, n.y*.5 + .5)*(ao*1.05 + .05);
  vec3 dif = amb + (lampC*lA + accC*lB)*w + keyC*kd*max(dot(n, key), 0.);
  vec3 sp = vec3(0.); float gl = 1. - rough;
  ${low ? '' : `vec3 H = normalize(V + D), Hk = normalize(V + key), R = reflect(-V, n); float e = mix(6., 170., gl*gl), nrm = .04 + .5*gl*gl;
  sp = (lampC*lA*1.3 + accC*lB*1.3)*pow(max(dot(n,H),0.), e)*nrm*2.2 + keyC*kd*pow(max(dot(n,Hk),0.), e)*nrm*2.;
  float fr = pow(1. - max(dot(n,V),0.), 5.), F = (.04 + .5*fr)*gl + (tint == 6. ? .25 : 0.); sp += air(normalize(R + vec3(0,0,.001)))*F*(.25 + ao)*.8;
  if (wet > .02 && ng.y > .8) { vec2 q = gl_FragCoord.xy/uRes, j = n.xz*vec2(.05, .04); vec3 rf = (texture(uRefl, q + j).rgb*2. + texture(uRefl, q + j + vec2(0., .012)).rgb + texture(uRefl, q + j - vec2(0., .012)).rgb)*.25; sp += rf*mix(.10, .85, puddle)*wet*(.22 + .78*fr + .25*puddle); }`}
  vec3 pt = vec3(0.); for (int i = 0; i < 3; i++) if (uHit[i].w > .01) { vec3 q = uHit[i].xyz - vR; float l2 = dot(q,q); pt += uP[4]*uHit[i].w*max(dot(n, q*inversesqrt(l2))*.8 + .2, 0.)/(1. + l2*.35); }
  vec3 c = a*(dif + pt*5.) + sp;
  if (em > .01) { vec2 u = vU; vec3 k = uP[3]*mix(vec3(1.), uP[2], .25); float fr2 = L == 3. ? .75 + .5*a.r : 1.; c = k*em*3.4*fr2*flick; } else if (em < -.01) c = mix(uP[4], vec3(1.), .12)*-em*(2.2 + 2.6*uBeat);
  o = vec4(fog(c, vR, eye), 1.);
}`;

/* light you can see: shafts, cones, halos */
const GV = `precision highp float; in vec3 position; in vec4 aG; in vec4 aI; ${PLACE}
out vec4 vG; out vec3 vR; out vec3 vW; void main(){ vec3 w = vec3(position.xy, position.z + aI.x); vec3 r = rel(w); vR = r; vW = w; vG = aG; gl_Position = place(r); }`;
const GF = `precision highp float; precision highp sampler2DArray; in vec4 vG; in vec3 vR; in vec3 vW; out vec4 o; uniform sampler2DArray uA; uniform vec3 uCam; uniform float uLampK, uAccK; ${FOG}
void main(){ float ch = floor(vG.w), st = fract(vG.w)*2., kind = floor(vG.z + .5); vec2 u = vG.xy; float a;
  if (kind > 1.5) { vec2 q = u*2.-1.; a = pow(max(1. - length(q), 0.), 2.6); } else { float x = abs(u.x*2.-1.); a = (1. - smoothstep(.0, 1., x))*(kind > .5 ? pow(1. - u.y, 1.6) : smoothstep(0., .06, u.y)*pow(1. - u.y, .9)); a *= .55 + .7*texture(uA, vec3(vW.yz*.09 + vec2(uTime*.02, vW.x*.1 - uTime*.013), 9.)).g; }
  vec3 c = ch < .5 ? uP[2]*uGlow : ch < 1.5 ? uP[3]*uLampK : uP[4]*uAccK*(.6 + .8*uBeat); float d = vR.z; a *= st*smoothstep(.6, 4.5, d)*exp(-d*uDens*.75);
  o = vec4(c*a*1.15, 1.); }`;

/* sky and far haze */
const SV = `precision highp float; in vec3 position; out vec2 v; void main(){ v = position.xy; gl_Position = vec4(position.xy, .99999, 1.); }`;
const SF = `precision highp float; precision highp sampler2DArray; in vec2 v; out vec4 o; uniform sampler2DArray uA; uniform mat3 uRot; uniform vec2 uTan; uniform float uSky, uS, uMirror; ${FOG}
void main(){ vec3 d = normalize(transpose(uRot)*vec3(v*uTan, -1.)); d.z = -d.z; if (uMirror > .5) d.y = -d.y; vec3 c = air(d); vec3 k = normalize(uKey); float m = dot(d, k);
  float cl = texture(uA, vec3(d.xy/(.35 + abs(d.z))*.22 + vec2(uTime*.0012, 0.), 9.)).r*.6 + texture(uA, vec3(d.xy/(.35 + abs(d.z))*.6, 9.)).g*.4; float disc = smoothstep(.9925, .9937, m);
  vec3 s = c*(.55 + .8*smoothstep(.35, .8, cl)) + uP[2]*disc*3.2*(.75 + .35*texture(uA, vec3(d.xy*3., 9.)).g); o = vec4(mix(c, s, uSky), 1.); }`;

/* the track. Its own space: x in lanes (-1.5..1.5), y up in lane widths, z = 0
   at the strike line and 1 where notes appear. A plain perspective whose
   vanishing point and strike line are given in screen terms. */
const TRK = `
uniform vec4 uT; uniform vec4 uTd; uniform vec3 uP[6];
vec4 trk(vec3 p){ float z = 1. + p.z*uTd.x; return vec4(p.x*uT.x, uT.y*z - uT.z + p.y*uT.w, 1.02*z - .75, z); }
vec3 lane(float l){ vec3 c = l < .5 ? uP[4] : l < 1.5 ? mix(uP[2], vec3(1.), .55) : uP[3]*vec3(1.1, .95, .75); return c/max(max(c.r, c.g), max(c.b, .2)); }`;
const TV = `precision highp float; in vec3 position; ${TRK} out vec2 v; void main(){ v = vec2(position.x*1.56, mix(-.32, 1.02, position.y*.5 + .5)); gl_Position = trk(vec3(v.x, 0., v.y)); }`;
const TF = `precision highp float; precision highp sampler2DArray; in vec2 v; out vec4 o; uniform sampler2DArray uA; uniform sampler2D uRefl; uniform vec2 uRes; uniform vec4 uTb; uniform vec3 uPress, uFlash; uniform float uBeat, uGlow, uNoR, uIn, uHotk; ${TRK}
float ln(float d, float w){ float a = fwidth(d) + 1e-5; return smoothstep(w + a, w - a*.2, abs(d))*min(1., (w*2. + a)/(a*2.)); }
void main(){ float x = v.x, u = v.y, ax = abs(x); vec3 g = texture(uA, vec3(x*.31, u*2.4 + uTb.w, 9.)).rgb; float fade = smoothstep(1., .62, u)*smoothstep(-.32, -.12, u);
  float l = clamp(floor(x + 1.5), 0., 2.); vec3 lc = lane(l); float pr = l < .5 ? uPress.x : l < 1.5 ? uPress.y : uPress.z, fl = l < .5 ? uFlash.x : l < 1.5 ? uFlash.y : uFlash.z;
  vec3 c = uP[0]*.10 + vec3(.004) + uP[1]*.025*g.b; float a = mix(.42, .72, smoothstep(1., .0, u));
  if (uNoR < .5) { vec3 r = texture(uRefl, gl_FragCoord.xy/uRes + vec2((g.r - .5)*.03, .05 + (g.g - .5)*.03)).rgb; c += min(r, vec3(2.))*(.10 + .16*g.g)*smoothstep(-.1, .8, u); }
  float in_ = step(ax, 1.5), cx = fract(x + 1.5) - .5; c += lc*in_*((pr*.30 + fl*.55)*smoothstep(.75, -.05, u) + .012 + .010*uBeat)*(1.1 - 1.2*cx*cx); a += in_*pr*.05;
  float k = (u - uTb.x)/uTb.y, kn = floor(k + .5), bar = 1. - step(.5, mod(kn + uTb.z + 400., 4.)); float bl = ln((k - kn)*uTb.y, mix(.0010, .0022, bar))*in_; c += mix(uP[1], vec3(1.), .5)*bl*mix(.16, .55, bar)*(.5 + .5*fade);
  float dv = ln(ax - .5, .007); c += mix(uP[2], vec3(1.), .4)*dv*.13;
  float rail = smoothstep(.035, .0, abs(ax - 1.525)); vec3 rc = mix(uP[4], uP[3], uHotk*.0 + .0); c += rc*rail*(.35 + 1.0*uBeat*(.4 + uHotk)) + rc*exp(-abs(ax - 1.5)*16.)*in_*(.05 + .10*uBeat);
  c += vec3(1.)*ln(u, .0016)*in_*.30; c += lc*exp(-abs(u)*26.)*in_*(.05 + .07*uBeat);
  a *= smoothstep(1.56, 1.54, ax); float f = fade*uIn; o = vec4(c*f*smoothstep(1.56, 1.54, ax), min(a, .92)*f); }`;
/* flat pieces lying on (or standing up from) the track */
const SPV = `precision highp float; in vec3 position; in vec4 iP; in vec4 iA; ${TRK} out vec2 v; flat out vec4 vA; flat out vec4 vP; void main(){ v = position.xy; vA = iA; vP = iP; float u = mix(iP.y, iP.z, v.y*.5 + .5); vec3 p = vec3(iP.x + v.x*iP.w, .012, u); if (iA.x > 4.5) p = vec3(iP.x + v.x*iP.w, (v.y*.5 + .5)*iP.z, iP.y); gl_Position = trk(p); gl_Position.z -= .01*gl_Position.w; }`;
const SPF = `precision highp float; precision highp sampler2DArray; in vec2 v; flat in vec4 vA; flat in vec4 vP; out vec4 o; uniform float uTime, uBeat, uIn; uniform sampler2DArray uA; ${TRK}
void main(){ float k = vA.x, t = vA.z, al = vA.y*uIn, l = length(v); vec3 lc = vA.w > 2.5 ? vec3(1.) : lane(vA.w), c = lc; float a = 0., solid = 0.;
  if (k < .5) { a = pow(max(1. - l, 0.), 2.)*.9; }
  else if (k < 1.5) { float R = mix(.42, .94, 1. - (1. - t)*(1. - t)); a = smoothstep(.09, .0, abs(l - R))*(1. - t) + pow(max(1. - l, 0.), 2.)*(1. - t)*(1. - t)*1.3; c = mix(lc, vec3(1.), .6*(1. - t))*2.; }
  else if (k < 2.5) { float x = abs(v.x), w = fwidth(v.x); float e = smoothstep(1., 1. - .22 - w, x)*smoothstep(.62, .80, x), m = 1. - smoothstep(.80, .95, x); float run = .5 + .5*sin((v.y*.5 + .5)*(vP.z - vP.y)*60. - uTime*9.); a = e*1.0 + m*(.34 + .22*t*run); c = mix(lc, vec3(1.), .15 + .35*t)*(.75 + 1.1*t); solid = .6; }
  else if (k < 3.5) { float y = abs(v.y); a = smoothstep(1., .55, y)*.95; c = mix(lc, vec3(1.), .45)*1.15; solid = .5; }
  else if (k < 5.5) { float x = abs(v.x); a = pow(max(1. - x, 0.), 1.7)*pow(max(1. - (v.y*.5 + .5), 0.), 1.5)*(1. - t)*.9; c = mix(lc, vec3(1.), .25)*1.7; }
  a *= al*(k > 4.5 ? 1. : smoothstep(1.02, .84, vP.y)); o = vec4(c*a, a*solid); }`;
/* notes and the three rings they land in: turned shapes, lit by the place */
const NV = `precision highp float; in vec3 position; in vec3 normal; in float aZ; in vec4 iP; in vec4 iA; ${TRK} uniform vec2 uBeatK; out vec3 vN; out vec3 vO; flat out float vZ; flat out vec4 vA; out float vU; void main(){ vec3 p = position*iP.w; vO = position; vN = normal; vZ = aZ; vA = iA; float u = iP.z + p.z*uTd.y; vU = u; gl_Position = trk(vec3(iP.x + p.x, iP.y + p.y, u)); }`;
const NF = `precision highp float; precision highp sampler2DArray; in vec3 vN; in vec3 vO; flat in float vZ; flat in vec4 vA; in float vU; out vec4 o; uniform sampler2DArray uA; uniform vec3 uKey; uniform float uGlow, uBeat, uIn; ${TRK}
vec3 env(vec3 r){ float h = r.y*.5 + .5; return mix(uP[0]*.7, mix(uP[1], uP[2], .35)*1.3, smoothstep(.42, .95, h)) + uP[2]*pow(max(dot(r, normalize(uKey)), 0.), 14.)*2.4*(.4 + uGlow); }
void main(){ vec3 n = normalize(vN), V = normalize(vec3(-vO.x*.12, .46, -.88)); vec3 lc = vA.x > 2.5 ? vec3(.5) : lane(vA.x); vec3 g = texture(uA, vec3(vO.xz*.8 + vA.x*.3, 9.)).rgb, m = texture(uA, vec3(vO.xz*.9, 7.)).rgb; float f = pow(1. - max(dot(n, V), 0.), 3.); vec3 R = reflect(-V, n), e = env(R); float dl = max(dot(n, normalize(vec3(uKey.x, max(uKey.y, .5), -.5))), 0.); vec3 c;
  float wear = smoothstep(.62, .85, g.b*.7 + m.r*.4);
  if (vZ < .5) c = mix(vec3(.035), lc*.10, .6)*(.6 + dl*1.6) + e*(.16 + f*.6)*(.5 + .6*m.r);                       // metal body
  else if (vZ < 1.5) c = mix(lc, vec3(1.), .55)*(1.5 + .5*uBeat);                                                     // light
  else if (vZ < 2.5) { c = lc*(.34 + .50*dl + .10*uBeat)*mix(1., .72, wear) + e*(.10 + .55*f); c = mix(c, vec3(.8)*dl + e*.4, wear*.12); }  // enamel
  else { float p = vA.y, q = vA.z; c = lc*(.30 + .55*p + 1.8*q + .10*uBeat) + e*(.10 + .3*f); }                      // landing ring
  if (vA.w > .5) c = vec3(dot(c, vec3(.33)))*.45 + .01; float far = smoothstep(.72, 1.02, vU); c = mix(c, uP[1]*.35 + uP[0]*.4, far*.75); o = vec4(c*(.35 + .65*uIn), 1.); }`;
/* splinters and sparks off a hit note */
const PV = `precision highp float; in vec3 position; in vec4 i0; in vec4 i1; in vec4 i2; uniform float uNow; ${TRK}
out vec3 vC; void main(){ float t = uNow - i0.w, k = t/i2.x; vC = vec3(0.); if (k < 0. || k > 1.) { gl_Position = vec4(2.,2.,2.,1.); return; } float s = i2.y*(1. - k*k); vec3 v = i1.xyz; float dr = (1. - exp(-t*2.6))/2.6; vec3 c = i0.xyz + v*dr; c.y = max(.02, c.y - 4.2*t*t); vec3 d = normalize(vec3(v.xy*exp(-t*2.6) + vec2(0., -8.4*t), .001)); vec2 sd = vec2(-d.y, d.x); vec3 p = vec3(d.xy*position.y*mix(1.6, 5., i2.z) + sd*position.x*mix(1., .5, i2.z), 0.)*s; vC = mix(lane(i2.w), vec3(1.), .25 + .4*i2.z)*mix(1.1, 3.2, i2.z)*(1. - k*.7); gl_Position = trk(vec3(c.x + p.x, c.y + p.y, c.z*uTd.y)); }`;
const PF = `precision highp float; in vec3 vC; out vec4 o; void main(){ o = vec4(vC, 1.); }`;

/* after the picture is drawn: glow, light streaks, motion blur, colour */
const QV = `precision highp float; in vec3 position; out vec2 v; void main(){ v = position.xy*.5+.5; gl_Position = vec4(position.xy, 0., 1.); }`;
const BF = `precision highp float; in vec2 v; out vec4 o; uniform sampler2D uT; uniform vec2 uPx, uSun; uniform float uRay; vec3 br(vec2 u){ vec3 c = min(texture(uT, u).rgb, vec3(9.)); float l = max(max(c.r,c.g),c.b); return c*smoothstep(.75, 1.9, l); }
void main(){ vec3 c = (br(v + uPx*vec2(.5,.5)) + br(v + uPx*vec2(-.5,.5)) + br(v + uPx*vec2(.5,-.5)) + br(v + uPx*vec2(-.5,-.5)))*.25; if (uRay > .01) { vec2 d = (uSun - v)*.085; vec2 q = v; vec3 r = vec3(0.); float w = 1.; for (int i = 0; i < 9; i++) { q += d; vec3 s = min(texture(uT, clamp(q, .002, .998)).rgb, vec3(4.)); r += s*smoothstep(.8, 2.4, max(max(s.r,s.g),s.b))*w; w *= .86; } c += r*.026*uRay; } o = vec4(c, 1.); }`;
const UF = `precision highp float; in vec2 v; out vec4 o; uniform sampler2D uT; uniform vec2 uD; void main(){ vec3 c = texture(uT, v).rgb*.227; c += (texture(uT, v + uD*1.385).rgb + texture(uT, v - uD*1.385).rgb)*.316; c += (texture(uT, v + uD*3.231).rgb + texture(uT, v - uD*3.231).rgb)*.0703; o = vec4(c, 1.); }`;
const CF = `precision highp float; in vec2 v; out vec4 o; uniform sampler2D uT, uB1, uB2; uniform vec2 uPx, uVan; uniform vec4 uTrk; uniform vec3 uP[6]; uniform float uBlur, uHurt, uSeed, uExp, uAsp, uFade, uKick;
vec3 aces(vec3 x){ return clamp((x*(2.51*x + .03))/(x*(2.43*x + .59) + .14), 0., 1.); }
void main(){ vec2 d = v - uVan; float r = length(d*vec2(uAsp, 1.)); float n = fract(52.98*fract(dot(gl_FragCoord.xy, vec2(.06711, .00584)) + uSeed)); vec2 st = d*uBlur*smoothstep(.10, .75, r/max(1., uAsp))*.035/max(1., uAsp*.8); float tk = 0.; { vec2 p = v*2. - 1.; float z = uTrk.z/max(uTrk.y - p.y, .01); tk = uTrk.w*step(p.y, uTrk.y)*smoothstep(1.12, 1.0, abs(p.x)*z/uTrk.x)*smoothstep(4.4, 3.4, z); } st *= 1. - tk; vec3 c = vec3(0.); float ca = (1. - tk)*.0016*r + uHurt*.006 + uKick*.0018;
  for (int i = 0; i < 6; i++) { float k = (float(i) + n)/6. - .5; vec2 q = v + st*k; vec3 s = texture(uT, q).rgb; if (i == 1) s.r = texture(uT, q + d*ca).r; if (i == 4) s.b = texture(uT, q - d*ca).b; c += s; } c /= 6.;
  vec3 e = texture(uT, v + uPx*vec2(.75, .75)).rgb + texture(uT, v - uPx*vec2(.75, .75)).rgb; c = mix(c, e*.5, .16);
  c += texture(uB1, v).rgb*.36 + texture(uB2, v).rgb*.40; c *= uExp; c = aces(c*.92); float l = dot(c, vec3(.3,.59,.11)); c = mix(vec3(l), c, 1.12); vec3 sh = pow(uP[0], vec3(.4545)); c = mix(c, c*c*(3. - 2.*c), .28); c += sh*.05*(1. - l); c *= mix(vec3(1.), mix(vec3(1.), pow(uP[2], vec3(.4545)), .35), l);
  c *= 1. - .42*smoothstep(.35, .95, r)*(1. - .8*tk); c = mix(c, vec3(l*.9 + .12, l*.12, l*.1)*1.2, uHurt*smoothstep(.1, .75, r)*.8); c = pow(max(c, 0.), vec3(.4545)); c += (n - .5)*.018; o = vec4(c*uFade, 1.); }`;

// a turned shape: [radius, height, zone] from the outside in; one zone per band
function lathe(prof, seg) {
  const P = [], N = [], Z = [];
  for (let i = 0; i + 1 < prof.length; i++) {
    const [r0, y0, z] = prof[i], [r1, y1] = prof[i + 1], l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = (r0 - r1) / l;
    for (let k = 0; k < seg; k++) { const a = k / seg * 6.28318, b = (k + 1) / seg * 6.28318, v = (r, y, t) => { P.push(Math.cos(t) * r, y, Math.sin(t) * r); N.push(Math.cos(t) * nr, ny, Math.sin(t) * nr); Z.push(z); }; v(r0, y0, a); v(r1, y1, a); v(r1, y1, b); v(r0, y0, a); v(r1, y1, b); v(r0, y0, b); }
  }
  const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(N), 3)); g.setAttribute('aZ', new T.BufferAttribute(new Float32Array(Z), 1)); return g;
}
const NOTE = [[.385, 0, 0], [.405, .035, 0], [.405, .105, 0], [.375, .150, 0], [.345, .158, 1], [.300, .158, 0], [.288, .140, 2], [.20, .162, 2], [.0, .170, 2]];
const RING = [[.465, 0, 0], [.465, .035, 0], [.450, .055, 3], [.415, .055, 0], [.405, .03, 0], [.405, 0, 0]];

class World {
  constructor(canvas) {
    this.cv = canvas;
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false }); r.autoClear = false; r.setPixelRatio(1);
    if (!r.capabilities.isWebGL2) throw new Error('webgl2');
    const gl = r.getContext(); this.half = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.cam = new T.PerspectiveCamera(72, 1, .1, 160); this.scene = new T.Scene(); this.track = new T.Scene(); this.post = new T.Scene(); this.ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const U = this.U = { uS: 0, uMirror: 0, uBend: new T.Vector2(), uCam: new T.Vector3(0, 1.62, 0), uRot: new T.Matrix3(), uProj: new T.Matrix4(), uP: pal('steel'), uKey: new T.Vector3(.4, .7, .5), uDens: .022, uGlow: 1, uTime: 0, uBeat: 0, uA: null, uN: null, uRefl: null, uRes: new T.Vector2(1, 1), uLampK: 1, uAccK: 1, uHit: [new T.Vector4(), new T.Vector4(), new T.Vector4()], uSky: 1, uTan: new T.Vector2(1, 1), uNow: 0, uT: new T.Vector4(.6, .4, 1, .3), uTd: new T.Vector4(3, .04, 0, 0), uTb: new T.Vector4(0, .3, 0, 0), uPress: new T.Vector3(), uFlash: new T.Vector3(), uNoR: 0, uIn: 1, uHotk: 0 };
    for (const k in U) U[k] = { value: U[k] };
    this.scale = 1; this.kick = 0; this.hurt = 0; this.blur = 1; this.fade = 1; this.time = 0; this.hitI = 0; this.partI = 0; this.press = [0, 0, 0]; this.fl = [0, 0, 0]; this.fx = [];
    this.sections = [{ s: -1e9, bio: 'alley', pal: 'steel', e: .6 }];
  }
  mat(vs, fs, o = {}) { const m = new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms: { ...this.U, ...(o.u || {}) }, side: o.side === undefined ? T.DoubleSide : o.side, depthTest: o.dt !== false, depthWrite: !o.add && o.dw !== false && o.dt !== false, transparent: !!(o.add || o.blend), blending: o.add ? T.AdditiveBlending : o.blend ? T.CustomBlending : T.NoBlending }); if (o.add) { m.blending = T.CustomBlending; m.blendEquation = T.AddEquation; m.blendSrc = T.OneFactor; m.blendDst = T.OneFactor; } if (o.blend) { m.blendEquation = T.AddEquation; m.blendSrc = T.OneFactor; m.blendDst = T.OneMinusSrcAlphaFactor; } return m; }
  async load(base = '') {
    const img = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = base + src; });
    const [bin, ia, inn] = await Promise.all([fetch(base + 'art/world.bin').then(r => { if (!r.ok) throw new Error('art'); return r.arrayBuffer(); }), img('art/surf-a.webp'), img('art/surf-n.webp')]);
    const arr = im => { const w = 512, n = im.height / w, c = document.createElement('canvas'); c.width = w; c.height = w; const x = c.getContext('2d', { willReadFrequently: true }), d = new Uint8Array(w * w * 4 * n); for (let i = 0; i < n; i++) { x.clearRect(0, 0, w, w); x.drawImage(im, 0, -i * w); d.set(x.getImageData(0, 0, w, w).data, i * w * w * 4); } const t = new T.DataTexture2DArray(d, w, w, n); t.format = T.RGBAFormat; t.type = T.UnsignedByteType; t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(4, this.r.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t; };
    this.U.uA.value = arr(ia); this.U.uN.value = arr(inn);
    const dv = new DataView(bin), jl = dv.getUint32(4, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 8, jl))), o0 = 8 + jl; this.keys = J.key;
    const wm = this.wm = this.mat(WV, WF(false), { side: T.BackSide }), wl = this.wl = this.mat(WV, WF(true), { side: T.FrontSide }), gm = this.mat(GV, GF, { add: 1 });
    this.mods = {}; const at = (C_, o, n) => new C_(bin.slice(o0 + o, o0 + o + n * C_.BYTES_PER_ELEMENT));
    for (const [n, m] of Object.entries(J.mods)) {
      if (n === 'slab' || n === 'beam') continue;      // walls of v30
      const g = new T.InstancedBufferGeometry(), max = 12, inst = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4), ip = new T.InstancedBufferAttribute(new Float32Array(max), 1); inst.setUsage(T.DynamicDrawUsage); ip.setUsage(T.DynamicDrawUsage);
      const a = (k, C_, s, norm) => g.setAttribute(k, new T.BufferAttribute(at(C_, m[{ position: 'P', normal: 'N', uv: 'U', aM: 'M', aB: 'B', aD: 'D' }[k]], m.nv * s), s, norm));
      a('position', Int16Array, 4); a('normal', Int8Array, 4, true); a('uv', Uint16Array, 2); a('aM', Uint8Array, 4, true); a('aB', Uint8Array, 4, true); a('aD', Int8Array, 4, true);
      g.setIndex(new T.BufferAttribute(at(Uint16Array, m.I, m.ni), 1)); g.setAttribute('aI', inst); g.setAttribute('aP', ip); g.instanceCount = 0;
      const mesh = new T.Mesh(g, wm); mesh.frustumCulled = false; mesh.renderOrder = 1; this.scene.add(mesh); const e = this.mods[n] = { g, inst, ip, mesh, n: 0 };
      if (m.ng) { const G = at(Float32Array, m.G, m.ng * 15), gg = new T.InstancedBufferGeometry(), P = new Float32Array(m.ng * 12), Q = new Float32Array(m.ng * 16), I = []; for (let i = 0; i < m.ng; i++) { P.set(G.subarray(i * 15, i * 15 + 12), i * 12); for (let c = 0; c < 4; c++) Q.set([c === 1 || c === 2 ? 1 : 0, c > 1 ? 1 : 0, G[i * 15 + 14], G[i * 15 + 13] + Math.min(.49, G[i * 15 + 12] / 2)], i * 16 + c * 4); I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); } gg.setAttribute('position', new T.BufferAttribute(P, 3)); gg.setAttribute('aG', new T.BufferAttribute(Q, 4)); gg.setIndex(I); gg.setAttribute('aI', inst); gg.instanceCount = 0; const gl = new T.Mesh(gg, gm); gl.frustumCulled = false; gl.renderOrder = 20; this.scene.add(gl); e.gg = gg; e.gl = gl; }
    }
    const tri = new T.BufferGeometry(); tri.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.tri = tri;
    this.sky = new T.Mesh(tri, this.mat(SV, SF, { dt: true, dw: false })); this.sky.frustumCulled = false; this.sky.renderOrder = 10; this.scene.add(this.sky);
    // the track, the flat pieces on it, landing rings, notes, splinters
    const add = (g, m, o) => { const q = new T.Mesh(g, m); q.frustumCulled = false; q.renderOrder = o; this.track.add(q); return q; };
    const inst = (g, n, keys) => { const r = { g, n: 0, max: n }; for (const k of keys) { const a = new T.InstancedBufferAttribute(new Float32Array(n * 4).fill(-99), 4); a.setUsage(T.DynamicDrawUsage); g.setAttribute(k, a); r[k] = a; } g.instanceCount = 0; return r; };
    const quad = () => { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
    { const q = quad(), g = new T.BufferGeometry(); g.setAttribute('position', q.attributes.position); g.setIndex(q.index); add(g, this.mat(TV, TF, { blend: 1, dt: false }), 0); }
    this.flat = inst(quad(), 48, ['iP', 'iA']); add(this.flat.g, this.mat(SPV, SPF, { blend: 1, dw: false }), 1);
    const nm = this.mat(NV, NF); nm.transparent = true; /* solid, but drawn after the glass */ this.pads = inst(lathe(RING, 40), 3, ['iP', 'iA']); add(this.pads.g, nm, 2); this.pucks = inst(lathe(NOTE, 36), 40, ['iP', 'iA']); add(this.pucks.g, nm, 3);
    this.up = inst(quad(), 24, ['iP', 'iA']); add(this.up.g, this.mat(SPV, SPF, { blend: 1, dt: false }), 5);
    this.PN = 300; const pg = inst(quad(), this.PN, ['i0', 'i1', 'i2']); pg.g.instanceCount = this.PN; this.part = [pg.i0, pg.i1, pg.i2]; add(pg.g, this.mat(PV, PF, { dt: false }), 6);
    // picture passes
    this.qm = new T.Mesh(tri, null); this.qm.frustumCulled = false; this.post.add(this.qm);
    const n1 = () => ({ value: null }); this.pb = { uT: n1(), uPx: { value: new T.Vector2() }, uSun: { value: new T.Vector2(.5, .5) }, uRay: { value: 0 } }; this.pu = { uT: n1(), uD: { value: new T.Vector2() } }; this.pc = { uT: n1(), uB1: n1(), uB2: n1(), uPx: { value: new T.Vector2() }, uVan: { value: new T.Vector2(.5, .55) }, uP: this.U.uP, uBlur: { value: 1 }, uHurt: { value: 0 }, uSeed: { value: 0 }, uExp: { value: 1.15 }, uAsp: { value: 1 }, uFade: { value: 1 }, uKick: { value: 0 }, uTrk: { value: new T.Vector4() } };
    const pm = (f, u) => new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: QV, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false, blending: T.NoBlending }); this.mb = pm(BF, this.pb); this.mu = pm(UF, this.pu); this.mc = pm(CF, this.pc);
    this.ready = true; this.resize();
  }
  rt(w, h, depth) { const t = new T.WebGLRenderTarget(Math.max(4, w | 0), Math.max(4, h | 0), { type: this.half ? T.HalfFloatType : T.UnsignedByteType, format: T.RGBAFormat, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: !!depth, stencilBuffer: false, generateMipmaps: false }); return t; }
  resize() {
    if (!this.ready) return; const w = this.cv.clientWidth || innerWidth, h = this.cv.clientHeight || innerHeight, d = Math.min(window.devicePixelRatio || 1, 2) * this.scale;
    this.w = w; this.h = h; this.r.setSize(Math.round(w * d), Math.round(h * d), false); const W = this.W = Math.round(w * d), H = this.H = Math.round(h * d);
    for (const t of [this.main, this.refl, this.b1, this.b1b, this.b2, this.b2b]) if (t) t.dispose();
    this.main = this.rt(W, H, true); this.refl = this.rt(W * .3, H * .3, true); this.b1 = this.rt(W / 4, H / 4); this.b1b = this.rt(W / 4, H / 4); this.b2 = this.rt(W / 10, H / 10); this.b2b = this.rt(W / 10, H / 10);
    this.U.uRes.value.set(W, H); const wide = w / h; this.wide = wide > 1; this.cam.fov = wide > 1 ? 47 : 70; this.cam.aspect = wide; this.cam.updateProjectionMatrix(); this.U.uProj.value.copy(this.cam.projectionMatrix); const t = Math.tan(this.cam.fov * Math.PI / 360); this.U.uTan.value.set(t * wide, t); this.tan = t;
    // the track: as wide as the screen on a phone held upright, never wider than thumbs reach
    const lw = Math.min(w / 3 * .965, h > w ? 170 : 150), hit = h - Math.max(104, Math.min(170, h * (wide > 1 ? .2 : .165))), van = h * (wide > 1 ? .20 : .235), n = v => 1 - v / h * 2, H_ = (hit - van) / lw;
    this.geo = { lw, hit, left: w / 2 - lw * 1.5 }; const f = wide > 1 ? 2.6 : 3; this.U.uT.value.set(lw / w * 2, n(van), (hit - van) / h * 2, lw / h * 2); this.U.uTd.value.set(f, 1 / (H_ * 2.1 * f), 0, 0);
  }
  setScale(s) { if (Math.abs(s - this.scale) < .01) return; this.scale = s; this.resize(); }
  // sections: [{ s, bio, pal, e }] sorted by s
  setSections(list) { this.sections = list; this.cur = null; }
  at(s) { let r = this.sections[0]; for (const q of this.sections) { if (q.s <= s) r = q; else break; } return r; }
  project(x, y, s) { const U = this.U, d = s - U.uS.value, b = U.uBend.value, v = new T.Vector3(x + b.x * d * Math.abs(d) - U.uCam.value.x, y + b.y * d * d - U.uCam.value.y, -d).applyMatrix3(U.uRot.value), e = this.tan; if (v.z > -.05) return null; return [(v.x / (-v.z * e * this.cam.aspect) * .5 + .5) * this.w, (.5 - v.y / (-v.z * e) * .5) * this.h]; }
  // a note was hit (big: a hold finished). lane 0..2
  hit(l, big, j) {
    const P = this.part, now = this.time, R = (a, b) => a + Math.random() * (b - a), n = big ? 30 : j === 'perfect' ? 17 : 10; this.fl[l] = 1; this.fx.push({ l, at: now, big }); if (this.fx.length > 12) this.fx.shift();
    for (let i = 0; i < n; i++) { const k = this.partI = (this.partI + 1) % this.PN, sp = i % 3 ? 1 : 0, a = R(.25, 2.9), v = R(1.2, big ? 6.2 : 4.6); P[0].setXYZW(k, l - 1 + Math.cos(a) * .28, .12, R(-.2, .2), now); P[1].setXYZW(k, Math.cos(a) * v * .8, Math.sin(a) * v + .6, R(-1, 1), 0); P[2].setXYZW(k, sp ? R(.22, .45) : R(.4, .75), sp ? R(.012, .022) : R(.02, .045), sp, l); }
    P.forEach(a => { a.needsUpdate = true; }); this.kick = Math.min(1.2, this.kick + (big ? .8 : .35)); const h = this.U.uHit.value[this.hitI = (this.hitI + 1) % 3], s = this.U.uS.value + 5; h.set((l - 1) * 2.2, 1.3, 5, big ? 4.5 : 2.2); h._s = s;
  }
  spark(l) { const P = this.part, R = (a, b) => a + Math.random() * (b - a); for (let i = 0; i < 4; i++) { const k = this.partI = (this.partI + 1) % this.PN; P[0].setXYZW(k, l - 1 + R(-.2, .2), .1, 0, this.time); P[1].setXYZW(k, R(-2, 2), R(1.5, 4.5), 0, 0); P[2].setXYZW(k, R(.2, .35), R(.010, .018), 1, l); } P.forEach(a => { a.needsUpdate = true; }); }
  // S: { s, beat 0..1, energy, track: null or { notes, tb: [next line, spacing, number], roll, press, show, hot } }
  ride(dt, S) {
    const U = this.U, t = this.time += dt, k = (r) => 1 - Math.exp(-dt * r); U.uTime.value = t; U.uNow.value = t; U.uS.value = S.s; U.uBeat.value = S.beat;
    // place and colours glide from one part of the song to the next
    const sec = this.at(S.s + 1.5), P = pal(sec.pal), ease = this.cur ? k(2.6) : 1; this.cur = sec; U.uP.value.forEach((c, i) => c.lerp(P[i], ease));
    const key = this.keys[sec.bio] || [0, .25, 1]; U.uKey.value.lerp(new T.Vector3(...key), ease); const st = { alley: [.021, .62, 1, 1, 1], metro: [.026, .75, 0, 1.15, 1], nave: [.015, .62, 1, .8, .9], works: [.022, .50, 0, 1.1, 1], bridge: [.013, 1.0, 1, 1, 1] }[sec.bio];
    const f = (u, v) => { U[u].value += (v - U[u].value) * ease; }; f('uDens', st[0]); f('uGlow', st[1] * (.7 + .45 * sec.e)); f('uSky', st[2]); f('uLampK', st[3] * (.75 + .4 * sec.e)); f('uAccK', st[4] * (.5 + .8 * sec.e));
    U.uBend.value.set(.0011 * Math.sin(S.s * .0091) + .0007 * Math.sin(S.s * .0213 + 1), sec.bio === 'bridge' ? -.0004 : .00045 * Math.sin(S.s * .0067));
    // camera: breathes with the ride and nods a little when you hit
    this.kick *= Math.exp(-dt * 11); this.hurt *= Math.exp(-dt * 3.2); const bob = S.beat * .018, tr = S.track;
    U.uCam.value.set(Math.sin(t * .35) * .16, (tr ? 1.95 : 1.62) + Math.sin(t * .6) * .04 - bob, 0);
    const e = new T.Euler((tr ? (this.wide ? -.10 : -.15) : this.wide ? -.02 : -.035) + this.kick * .006, -U.uBend.value.x * 9, Math.sin(t * .3) * .008 - U.uBend.value.x * 8); const m4 = new T.Matrix4().makeRotationFromEuler(e); m4.transpose(); U.uRot.value.setFromMatrix4(m4);
    // pieces of corridor in view
    for (const m of Object.values(this.mods)) m.n = 0; const i0 = Math.floor((S.s - 2) / L), n = Math.ceil(FAR / L); const add = (m, s, x, y, w, p) => { if (m.n < 12) { m.inst.setXYZW(m.n, s, x, y, w); m.ip.setX(m.n, p); m.n++; } };
    for (let i = i0; i <= i0 + n; i++) { const q = this.at(i * L + L / 2 + .01), h = (Math.imul(i ^ 0x5bd1, 2654435761) >>> 0) / 4294967296; add(this.mods[q.bio + (h < .5 ? 0 : 1)], i * L, 0, 0, 1, h); }
    for (const q of this.sections) { const s = Math.round(q.s / L) * L; if (q !== this.sections[0] && s > S.s - 3 && s < S.s + FAR) add(this.mods.gate, s, 0, 0, 1, .5); }
    for (const m of Object.values(this.mods)) { m.mesh.visible = m.n > 0; m.g.instanceCount = m.n; if (m.n) { m.inst.needsUpdate = true; m.ip.needsUpdate = true; } if (m.gl) { m.gl.visible = m.n > 0; m.gg.instanceCount = m.n; } }
    // the track
    this.track.visible = !!tr; if (tr) {
      const put = (b, p, a) => { if (b.n >= b.max) return; b.iP.setXYZW(b.n, ...p); b.iA.setXYZW(b.n, ...a); b.n++; }, zu = U.uTd.value.y, F = this.flat, Q = this.pucks, A = this.pads, V = this.up; F.n = Q.n = A.n = V.n = 0;
      U.uTb.value.set(tr.tb[0], tr.tb[1], tr.tb[2], tr.roll); U.uIn.value = tr.show; U.uNoR.value = this.noRefl ? 1 : 0; U.uHotk.value = tr.hot || 0;
      for (let l = 0; l < 3; l++) { this.press[l] += ((tr.press[l] ? 1 : 0) - this.press[l]) * k(tr.press[l] ? 60 : 14); this.fl[l] *= Math.exp(-dt * 9); put(A, [l - 1, -.01 - this.press[l] * .02, 0, 1 - this.press[l] * .04], [l, this.press[l], this.fl[l], 0]); }
      U.uPress.value.set(...this.press); U.uFlash.value.set(...this.fl);
      for (const n of tr.notes) {   // { l, u, u1 (end of a hold), on, dead, pair }
        const x = n.l - 1, sc = Math.min(1, Math.max(.01, (1.03 - n.u) / .10)); if (n.u1 !== undefined && n.u1 > n.u) put(F, [x, Math.max(-.3, n.u), Math.min(1.02, n.u1), .27], [2, n.dead ? .3 : 1, n.on ? 1 : 0, n.dead ? 3 : n.l]);
        if (n.pair) put(F, [0, n.u - .055 * zu, n.u + .055 * zu, 1], [3, n.dead ? .15 : .8 * sc, 0, 3]); if (!n.dead) put(F, [x, n.u - .66 * zu, n.u + .66 * zu, .66], [0, .55 * sc, 0, n.l]); put(Q, [x, n.on ? .02 : 0, n.u, sc * (n.on ? 1.05 + .03 * Math.sin(t * 40) : 1)], [n.l, 0, 0, n.dead ? 1 : 0]);
      }
      this.fx = this.fx.filter(f => t - f.at < .42); for (const f of this.fx) { const a = (t - f.at) / .42, r = f.big ? 1.25 : .95; put(F, [f.l - 1, -r * zu, r * zu, r], [1, 1, a, f.l]); put(V, [f.l - 1, 0, f.big ? 2.6 : 1.7, .40], [5, .75, Math.min(1, a * 1.5), f.l]); }
      for (const b of [F, Q, A, V]) { b.g.instanceCount = b.n; b.iP.needsUpdate = b.iA.needsUpdate = true; }
    }
    for (const h of U.uHit.value) { h.w *= Math.exp(-dt * 7); if (h._s !== undefined) h.z = h._s - S.s; }
  }
  draw(toScreen = true) {
    const r = this.r, U = this.U, pass = (m, u, t) => { this.qm.material = m; r.setRenderTarget(t); r.render(this.post, this.ortho); };
    const sm = this.scene; if (!this.noRefl) { U.uMirror.value = 1; U.uRefl.value = null; const vis = []; for (const m of Object.values(this.mods)) { vis.push([m.mesh, m.mesh.material]); m.mesh.material = this.wl; if (m.gl) m.gl.visible = false; m.nn = m.n; m.g.instanceCount = Math.min(m.n, 6); } r.setRenderTarget(this.refl); r.clear(); r.render(sm, this.cam); for (const [m, a] of vis) m.material = a; for (const m of Object.values(this.mods)) { if (m.gl) m.gl.visible = m.n > 0; m.g.instanceCount = m.n; } }
    U.uMirror.value = 0; U.uRefl.value = this.refl.texture; r.setRenderTarget(this.main); r.clear(); r.render(sm, this.cam); if (this.track.visible) { r.clearDepth(); r.render(this.track, this.cam); }
    const far = this.project(0, 2.2, U.uS.value + 60) || [this.w / 2, this.h / 2], van = [far[0] / this.w, 1 - far[1] / this.h]; const kd = new T.Vector3(U.uKey.value.x, U.uKey.value.y, -Math.max(.05, U.uKey.value.z)).normalize().applyMatrix3(U.uRot.value); let sx = van[0], sy = van[1]; if (kd.z < -.1) { sx = kd.x / (-kd.z * U.uTan.value.x) * .5 + .5; sy = kd.y / (-kd.z * U.uTan.value.y) * .5 + .5; }
    this.pb.uT.value = this.main.texture; this.pb.uPx.value.set(4 / this.W, 4 / this.H); this.pb.uSun.value.set(Math.max(-.6, Math.min(1.6, sx)), Math.max(-.3, Math.min(1.5, sy))); this.pb.uRay.value = U.uGlow.value; pass(this.mb, 0, this.b1);
    const bl = (a, b, w, h) => { this.pu.uT.value = a.texture; this.pu.uD.value.set(1 / w, 0); pass(this.mu, 0, b); this.pu.uT.value = b.texture; this.pu.uD.value.set(0, 1 / h); pass(this.mu, 0, a); };
    bl(this.b1, this.b1b, this.b1.width, this.b1.height); this.pu.uT.value = this.b1.texture; this.pu.uD.value.set(1.2 / this.b2.width, 0); pass(this.mu, 0, this.b2); bl(this.b2, this.b2b, this.b2.width, this.b2.height); bl(this.b2, this.b2b, this.b2.width / 2, this.b2.height / 2);
    const c = this.pc; c.uT.value = this.main.texture; c.uB1.value = this.b1.texture; c.uB2.value = this.b2.texture; c.uPx.value.set(1 / this.W, 1 / this.H); c.uVan.value.set(...van); c.uBlur.value = this.blur; c.uHurt.value = this.hurt; c.uSeed.value = Math.random(); c.uAsp.value = this.w / this.h; c.uFade.value = this.fade; c.uKick.value = this.kick; { const q = U.uT.value; c.uTrk.value.set(q.x * 1.56, q.y, q.z, this.track.visible ? 1 : 0); } pass(this.mc, 0, null);
  }
}
World.PAL = PAL; World.HUE = HUE; World.NEXT = NEXT; World.L = L; window.TTWorld = World;
})();
