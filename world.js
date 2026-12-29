/* TapTap: the place you ride through. three.js r128, WebGL2.
   One long corridor made of twelve-metre pieces with light baked in ahead of
   time (art/world.bin) and scanned surfaces (art/surf-*.webp). Everything that
   moves is instanced, so a frame is about 25 draw calls. Collision is not done
   against any of this: the game only knows beats and lanes. */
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
uniform sampler2DArray uA, uN; uniform sampler2D uRefl; uniform vec2 uRes; uniform vec3 uCam; uniform float uMirror, uLampK, uAccK; uniform vec4 uHit[3]; uniform vec4 uMuz;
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
  { vec3 q = vec3(uMuz.xy + uCam.xy, uMuz.z) - vR; float l2 = dot(q,q); pt += uP[3]*uMuz.w*max(dot(n, q*inversesqrt(l2))*.7 + .3, 0.)/(1. + l2*.28); }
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

/* figures: joints are moved in the vertex shader */
const EV = `precision highp float; in vec3 position; in vec3 normal; in vec3 aL; in vec4 iP; in vec4 iA; in vec4 iB; ${PLACE}
out vec3 vR; out vec3 vN; out vec3 vO; out vec2 vE; flat out vec4 vA; flat out vec4 vBb;
mat3 rx(float a){ float c = cos(a), s = sin(a); return mat3(1,0,0, 0,c,s, 0,-s,c); } mat3 ry(float a){ float c = cos(a), s = sin(a); return mat3(c,0,-s, 0,1,0, s,0,c); } mat3 rz(float a){ float c = cos(a), s = sin(a); return mat3(c,s,0, -s,c,0, 0,0,1); }
void main(){ vec3 p = position, n = normal; float l = aL.x, walk = iA.x, aim = iA.y, land = iA.z, die = iA.w; float hv = iB.x; vO = position;
  float sw = sin(walk)*(1. - aim)*.75, air = land;
  #define J(P, M) { mat3 m_ = M; p = m_*(p - P) + P; n = m_*n; }
  if (l > 0.5 && l < 1.5 || l > 8.5 && l < 9.5) { if (l > 8.) J(vec3(-.12,.50,0.), rx(max(0., -sw)*1.1 + air*1.3 + aim*.10)) J(vec3(-.12,.94,0.), rx(sw - air*1.0 - aim*.22)) }
  else if (l > 1.5 && l < 2.5 || l > 9.5 && l < 10.5) { if (l > 10.0 - .5) J(vec3(.12,.50,0.), rx(max(0., sw)*1.1 + air*.9 + aim*.18)) J(vec3(.12,.94,0.), rx(-sw - air*.5 + aim*.30)) }
  else if (l > 2.5 && l < 3.5 || l > 10.5 && l < 11.5) { if (l > 10.) J(vec3(.27,1.18,0.), rx((1. - aim)*.9 + .06)) J(vec3(.27,1.47,0.), rx(mix(-sw*.8 + .15, 1.50, aim) + air*.6)*rz(aim*.10)) }
  else if (l > 3.5 && l < 4.5 || l > 11.5 && l < 12.5) { if (l > 11.6) J(vec3(-.27,1.18,0.), rx(.5 + aim*.55 + hv*.3)) J(vec3(-.27,1.47,0.), rx(mix(sw*.8 + .15, .75 + hv*.45, aim) + air*1.2)*rz(-aim*.35)) }
  else if (l > 4.5 && l < 5.5) { float f = max(0., .95 - p.y); p.z += f*(.10*sin(walk*.9 + p.x*6.) + .35*air + .10*sin(uS*.8 + p.y*5. + iB.z*9.)); p.x *= 1. + f*(.15 + .4*air); }
  if (l > 5.5 && l < 6.5) J(vec3(0.,1.60,0.), ry(sin(iB.z*20. + walk*.2)*.12)*rx(-.05*aim))
  p.y -= aim*.03; if (die > 0.) { J(vec3(0.,.2,0.), rx(-die*1.25)*ry(die*(iB.z - .5)*2.)) p.y += sin(min(die,1.)*3.14)*.4; p.z += die*1.6; }
  mat3 yw = ry(iP.w); p = yw*p; n = yw*n; p *= iB.w; vec3 r = rel(vec3(iP.x + p.x, iP.y + p.y, iP.z + p.z)); if (uMirror > .5) n.y = -n.y; vR = r; vN = n; vE = aL.yz; vA = iA; vBb = iB; gl_Position = place(r); }`;
const EF = `precision highp float; precision highp sampler2DArray; in vec3 vR; in vec3 vN; in vec3 vO; in vec2 vE; flat in vec4 vA; flat in vec4 vBb; out vec4 o; uniform sampler2DArray uA; uniform vec3 uCam; uniform vec4 uMuz; uniform float uMirror; ${FOG}
void main(){ if (uMirror > .5 && vR.y > 0.02) {} vec3 g = texture(uA, vec3(vO.xy*.9 + vO.z*.5, 9.)).rgb, m = texture(uA, vec3(vO.xy*1.1 + vO.z, 7.)).rgb; float die = vA.w; if (die > 0. && g.g*.6 + g.b*.4 < die*1.05) discard;
  vec3 n = normalize(vN), eye = vec3(uCam.xy, 0.), V = normalize(eye - vR); vec3 acc = mix(uP[4], uP[3]*vec3(1.2,.95,.5) + uP[4]*.25, vBb.x);
  float f = 1. - max(dot(n, V), 0.), up = n.y*.5 + .5; vec3 key = normalize(uKey);
  vec3 a = mix(vec3(.030), vec3(.15), vE.y)*(.6 + m.r); vec3 c = a*(uP[1]*1.4*up + uP[0] + uP[2]*uGlow*2.*max(dot(n, key), 0.) + uP[3]*uMuz.w*2.*max(dot(n,V),0.));
  c += (acc*.8 + uP[1]*.5)*pow(f, 1.7)*(1.1 + .7*uBeat) + uP[2]*uGlow*pow(f, 3.)*max(dot(n, key) + .5, 0.)*.9; c += air(reflect(-V, n))*vE.y*.35*(.3 + f);
  c = mix(c, mix(acc, vec3(1.), .25)*(2.6 + 1.8*uBeat + 2.*vBb.y), step(.5, vE.x)); c += acc*vBb.y*.35;
  if (die > 0.) c += acc*3.2*smoothstep(.10, 0., g.g*.6 + g.b*.4 - die*1.05);
  o = vec4(fog(c, vR, eye), 1.); }`;

/* timing rings drawn over everything, so a target is never hidden */
const RV = `precision highp float; in vec3 position; in vec4 iP; in vec4 iA; ${PLACE}
out vec2 v; flat out vec4 vA; void main(){ vec3 r = rel(iP.xyz); vec4 c = place(r); v = position.xy*iP.w; vec2 a = vec2(uProj[0][0], uProj[1][1]); c.xy += position.xy*iP.w*a; vA = iA; gl_Position = c; }`;
const RF = `precision highp float; in vec2 v; flat in vec4 vA; out vec4 o; uniform vec3 uP[6];
void main(){ float l = length(v), aa = fwidth(l)*1.2, t = vA.x, al = vA.y; vec3 acc = mix(uP[4], uP[3]*vec3(1.2,.95,.5), vA.z); float R = .52, near = smoothstep(.35, 0., abs(t));
  float base = smoothstep(.022 + aa, .022, abs(l - R)), rr = R + max(t, 0.)*1.15, close = smoothstep(.034 + aa, .034 - aa, abs(l - rr))*step(-.2, t); float dot_ = smoothstep(.05 + aa, .05, l)*.8;
  float ticks = 0.; vec2 q = abs(v); ticks = step(min(q.x, q.y), .014)*step(R - .02, l)*step(l, R + .13);
  vec3 c = mix(acc, vec3(1.), .25 + .75*near); float a = base*(.35 + .65*near) + close*(.55 + .45*near) + dot_*.35; 
  if (vA.w >= 0.) { float an = atan(v.x, v.y)/6.28318 + .5; a = smoothstep(.075 + aa, .075, abs(l - R))*(an < vA.w ? 1. : .22) + dot_; c = mix(acc, vec3(1.), an < vA.w ? .6 : 0.); }
   o = vec4(c*min(a, 1.)*al*1.5, min(a, 1.)*al*.85); }`;

/* fragments, sparks and tracers live on the graphics chip: written once when they start */
const PV = `precision highp float; in vec3 position; in vec4 i0; in vec4 i1; in vec4 i2; uniform float uNow; ${PLACE}
out vec3 vC; out vec3 vR; flat out float vK; out vec3 vN; uniform vec3 uP[6]; void main(){ float t = uNow - i0.w, life = i2.x, k = t/life; vC = vec3(0.); vK = i2.z; vR = vec3(0.); vN = vec3(0.); if (k < 0. || k > 1.) { gl_Position = vec4(2.,2.,2.,1.); return; }
  float s = i2.y*(1. - k*k); vec3 v = i1.xyz; float drag = (1. - exp(-t*2.2))/2.2; vec3 c = i0.xyz + v*drag; c.y -= 4.9*t*t*(i2.z < .5 ? 1. : .35); if (c.y < .04) c.y = .04; vec3 p = position;
  if (i2.z < .5) { float a = i1.w*t*9. + i1.w*20.; mat3 m = mat3(cos(a),0.,-sin(a), 0.,1.,0., sin(a),0.,cos(a))*mat3(1.,0.,0., 0.,cos(a*1.3),sin(a*1.3), 0.,-sin(a*1.3),cos(a*1.3)); p = m*(p*vec3(1.,1.7,.6))*s; vN = m*normalize(position); }
  else { vec3 d = normalize(v + vec3(0.,-9.8*t*.35,0.)); vec3 sd = normalize(cross(d, vec3(0.,0.,1.) + 1e-3)); p = (d*position.y*5. + sd*position.x*.5)*s; }
  vec3 r = rel(c + p); vR = r; vC = (i2.w < .5 ? uP[4] : i2.w < 1.5 ? uP[3] : vec3(1.))*(i2.z < .5 ? 1. : 5.*(1. - k)); gl_Position = place(r); }`;
const PF = `precision highp float; in vec3 vC; in vec3 vR; in vec3 vN; flat in float vK; out vec4 o; uniform vec3 uCam; ${FOG}
void main(){ vec3 c = vC; if (vK < .5) { vec3 n = normalize(vN), V = normalize(vec3(uCam.xy,0.) - vR); c = vC*(.10 + 1.1*pow(1. - abs(dot(n,V)), 2.)) + .02 + uP[1]*.4*(n.y*.5+.5) + uP[2]*pow(abs(n.x), 6.); } o = vec4(fog(c, vR, vec3(uCam.xy,0.)), 1.); }`;
const LV_ = `precision highp float; in vec3 position; in vec4 i0; in vec4 i1; uniform float uNow; ${PLACE} out vec2 v; flat out float vK; void main(){ float k = (uNow - i0.w)/.13; vK = k; v = position.xy; vec4 a = uProj*vec4(i1.xyz, 1.), b = place(rel(i0.xyz)); if (k < 0. || k > 1.) { gl_Position = vec4(2.,2.,2.,1.); return; } vec4 c = mix(a, b, clamp(position.y + k*.35, 0., 1.)); vec2 d = normalize(b.xy/b.w - a.xy/a.w + 1e-5); c.xy += vec2(-d.y, d.x*.5)*position.x*.055*(1. - k)*mix(1.6, .4, position.y)*c.w*.5; gl_Position = c; }`;
const LF = `precision highp float; in vec2 v; flat in float vK; out vec4 o; uniform vec3 uP[6]; void main(){ float a = pow(1. - abs(v.x), 1.5)*(1. - vK)*(.35 + .65*v.y); o = vec4(mix(uP[4], vec3(1.), .55)*a*3.5, 1.); }`;

/* the guns in your hands */
const HV = `precision highp float; in vec3 position; in vec3 normal; in vec3 aL; uniform mat4 uM; uniform mat4 uProj; uniform float uSlide; out vec3 vN; out vec3 vV; out vec3 vO; out vec2 vE; void main(){ vec3 p = position; if (aL.x > .5) p.z += uSlide; vO = position; vec4 q = uM*vec4(p, 1.); vN = mat3(uM)*normal; vV = q.xyz; vE = aL.yz; gl_Position = uProj*q; gl_Position.z = gl_Position.z*.05 - gl_Position.w*.94; }`;
const HF = `precision highp float; precision highp sampler2DArray; in vec3 vN; in vec3 vV; in vec3 vO; in vec2 vE; out vec4 o; uniform sampler2DArray uA; uniform float uHeat; uniform vec4 uMuz; ${FOG}
void main(){ vec3 n = normalize(vN), V = normalize(-vV); vec2 q = abs(n.x) > .6 ? vO.zy : vO.xz; float s = texture(uA, vec3(q*2.2, 9.)).b, e = texture(uA, vec3(q*5., 9.)).g; vec3 m = pow(texture(uA, vec3(q*1.7, vE.y > .5 ? 7. : 5.)).rgb, vec3(2.2));
  vec3 R = reflect(-V, n); R.z = -R.z; float f = pow(1. - max(dot(n,V),0.), 4.); vec3 a = vE.y > .5 ? vec3(.030 + .05*s*s) + dot(m, vec3(.06)) : vec3(.016,.015,.017)*(.6 + e); float up = n.y*.5+.5, wear = smoothstep(.72, .95, s*.7 + e*.35);
  vec3 c = a*(uP[1]*1.7*up + uP[0]*.8 + uP[2]*uGlow*1.6*max(dot(n, normalize(vec3(uKey.xy, .4))), 0.) + uP[3]*uMuz.w*1.6); c += air(R)*(vE.y > .5 ? .32 + .4*wear : .05)*(.25 + f*2.) + uP[2]*pow(max(dot(normalize(R), normalize(uKey)), 0.), 18.)*vE.y*.8;
  c = mix(c, mix(uP[4], vec3(1.), .15)*(1.5 + 1.4*uBeat + 5.*uHeat), step(.5, vE.x)); o = vec4(c, 1.); }`;
const MF = `precision highp float; in vec2 v; out vec4 o; uniform vec3 uP[6]; uniform float uA0, uSeed; void main(){ float l = length(v), a = atan(v.y, v.x); float st = pow(abs(cos(a*2.5 + uSeed)), 14.)*.9 + pow(abs(cos(a*3.5 - uSeed*2.)), 20.)*.6; float g = pow(max(1. - l, 0.), 2.2) + st*pow(max(1. - l, 0.), 1.1)*.9 + smoothstep(.22, .0, l)*1.5; o = vec4(mix(uP[3], vec3(1.), .5)*g*uA0*3.2, 1.); }`;
const MV = `precision highp float; in vec3 position; uniform vec4 uAt; uniform float uAsp; out vec2 v; void main(){ v = position.xy; gl_Position = vec4(uAt.xy + position.xy*uAt.z*vec2(1., uAsp), -.99, 1.); }`;

/* after the picture is drawn: glow, light streaks, motion blur, colour */
const QV = `precision highp float; in vec3 position; out vec2 v; void main(){ v = position.xy*.5+.5; gl_Position = vec4(position.xy, 0., 1.); }`;
const BF = `precision highp float; in vec2 v; out vec4 o; uniform sampler2D uT; uniform vec2 uPx, uSun; uniform float uRay; vec3 br(vec2 u){ vec3 c = min(texture(uT, u).rgb, vec3(9.)); float l = max(max(c.r,c.g),c.b); return c*smoothstep(.75, 1.9, l); }
void main(){ vec3 c = (br(v + uPx*vec2(.5,.5)) + br(v + uPx*vec2(-.5,.5)) + br(v + uPx*vec2(.5,-.5)) + br(v + uPx*vec2(-.5,-.5)))*.25; if (uRay > .01) { vec2 d = (uSun - v)*.085; vec2 q = v; vec3 r = vec3(0.); float w = 1.; for (int i = 0; i < 9; i++) { q += d; vec3 s = min(texture(uT, clamp(q, .002, .998)).rgb, vec3(4.)); r += s*smoothstep(.8, 2.4, max(max(s.r,s.g),s.b))*w; w *= .86; } c += r*.026*uRay; } o = vec4(c, 1.); }`;
const UF = `precision highp float; in vec2 v; out vec4 o; uniform sampler2D uT; uniform vec2 uD; void main(){ vec3 c = texture(uT, v).rgb*.227; c += (texture(uT, v + uD*1.385).rgb + texture(uT, v - uD*1.385).rgb)*.316; c += (texture(uT, v + uD*3.231).rgb + texture(uT, v - uD*3.231).rgb)*.0703; o = vec4(c, 1.); }`;
const CF = `precision highp float; in vec2 v; out vec4 o; uniform sampler2D uT, uB1, uB2; uniform vec2 uPx, uVan; uniform vec3 uP[6]; uniform float uBlur, uHurt, uSeed, uExp, uAsp, uFade, uKick;
vec3 aces(vec3 x){ return clamp((x*(2.51*x + .03))/(x*(2.43*x + .59) + .14), 0., 1.); }
void main(){ vec2 d = v - uVan; float r = length(d*vec2(uAsp, 1.)); float n = fract(52.98*fract(dot(gl_FragCoord.xy, vec2(.06711, .00584)) + uSeed)); vec2 st = d*uBlur*smoothstep(.10, .75, r/max(1., uAsp))*.035/max(1., uAsp*.8); vec3 c = vec3(0.); float ca = .0016*r + uHurt*.006 + uKick*.0018;
  for (int i = 0; i < 6; i++) { float k = (float(i) + n)/6. - .5; vec2 q = v + st*k; vec3 s = texture(uT, q).rgb; if (i == 1) s.r = texture(uT, q + d*ca).r; if (i == 4) s.b = texture(uT, q - d*ca).b; c += s; } c /= 6.;
  vec3 e = texture(uT, v + uPx*vec2(.75, .75)).rgb + texture(uT, v - uPx*vec2(.75, .75)).rgb; c = mix(c, e*.5, .16);
  c += texture(uB1, v).rgb*.36 + texture(uB2, v).rgb*.40; c *= uExp; c = aces(c*.92); float l = dot(c, vec3(.3,.59,.11)); c = mix(vec3(l), c, 1.12); vec3 sh = pow(uP[0], vec3(.4545)); c = mix(c, c*c*(3. - 2.*c), .28); c += sh*.05*(1. - l); c *= mix(vec3(1.), mix(vec3(1.), pow(uP[2], vec3(.4545)), .35), l);
  c *= 1. - .42*smoothstep(.35, .95, r); c = mix(c, vec3(l*.9 + .12, l*.12, l*.1)*1.2, uHurt*smoothstep(.1, .75, r)*.8); c = pow(max(c, 0.), vec3(.4545)); c += (n - .5)*.018; o = vec4(c*uFade, 1.); }`;

function boxes(list) {   // [x,y,z,w,h,d, joint, glow, metal, taperX, taperZ, rotX]; y is the bottom
  const P = [], N = [], A = [];
  for (const b of list) {
    const [x, y, z, w, h, d, j = 0, g = 0, m = 0, tx = 1, tz = 1, rx = 0] = b, v = (i, k, l) => { const f = k ? 1 : 0, sx = 1 + (tx - 1) * f, sz = 1 + (tz - 1) * f; let p = [i * w / 2 * sx, k ? h : 0, l * d / 2 * sz]; if (rx) { const c = Math.cos(rx), s = Math.sin(rx); p = [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c]; } return [x + p[0], y + p[1], z + p[2]]; };
    const F = [[v(-1, 0, -1), v(-1, 1, -1), v(1, 1, -1), v(1, 0, -1)], [v(1, 0, 1), v(1, 1, 1), v(-1, 1, 1), v(-1, 0, 1)], [v(-1, 0, 1), v(-1, 1, 1), v(-1, 1, -1), v(-1, 0, -1)], [v(1, 0, -1), v(1, 1, -1), v(1, 1, 1), v(1, 0, 1)], [v(-1, 1, -1), v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1)], [v(-1, 0, 1), v(-1, 0, -1), v(1, 0, -1), v(1, 0, 1)]];
    for (const f of F) { const u = [0, 1, 2].map(i => f[1][i] - f[0][i]), q = [0, 1, 2].map(i => f[3][i] - f[0][i]); let n = [u[1] * q[2] - u[2] * q[1], u[2] * q[0] - u[0] * q[2], u[0] * q[1] - u[1] * q[0]]; const l = Math.hypot(...n) || 1; n = n.map(c => c / l); const cen = [0, 1, 2].map(i => (f[0][i] + f[2][i]) / 2), mid = v(0, 0, 0), top = v(0, 1, 0); if (n.reduce((a, c, i) => a + c * (cen[i] - (mid[i] + top[i]) / 2), 0) < 0) { n = n.map(c => -c); f.reverse(); }
      for (const i of [0, 1, 2, 0, 2, 3]) { P.push(...f[i]); N.push(...n); A.push(j, g, m); } }
  }
  const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(N), 3)); g.setAttribute('aL', new T.BufferAttribute(new Float32Array(A), 3)); return g;
}
// gunman: hat, long coat, one arm raised. He faces -z, towards you.
const MAN = [
  [0, .88, 0, .36, .20, .23, 0, 0, 0], [0, 1.04, 0, .36, .50, .23, 0, 0, 0, 1.38, 1.15], [0, 1.08, -.125, .26, .36, .05, 0, 0, 1, 1.25], [0, 1.24, -.155, .055, .20, .03, 0, 1, 0], [-.115, 1.31, -.15, .10, .035, .03, 0, 1, 0], [.115, 1.31, -.15, .10, .035, .03, 0, 1, 0],
  [-.285, 1.42, 0, .19, .13, .23, 0, 0, 1, .75, .8], [.285, 1.42, 0, .19, .13, .23, 0, 0, 1, .75, .8], [0, 1.50, 0, .15, .12, .15, 0, 0, 0], [0, 1.46, .06, .40, .15, .14, 0, 0, 0, .8],
  [0, 1.58, 0, .19, .25, .22, 6, 0, 1, .9, .95], [0, 1.665, -.112, .175, .035, .02, 6, 1, 0], [0, 1.60, -.105, .11, .05, .04, 6, 0, 0], [0, 1.775, -.01, .46, .025, .48, 6, 0, 0], [0, 1.79, 0, .245, .15, .26, 6, 0, 0, .82, .82], [0, 1.80, 0, .255, .03, .27, 6, 1, 0],
  [-.12, .47, 0, .165, .47, .18, 1, 0, 0, 1.1, 1.1], [-.12, .07, 0, .125, .43, .14, 9, 0, 0, 1.25, 1.25], [-.12, .26, -.07, .11, .20, .04, 9, 0, 1], [-.12, 0, -.04, .13, .10, .27, 9, 0, 1, .9, .8],
  [.12, .47, 0, .165, .47, .18, 2, 0, 0, 1.1, 1.1], [.12, .07, 0, .125, .43, .14, 10, 0, 0, 1.25, 1.25], [.12, .26, -.07, .11, .20, .04, 10, 0, 1], [.12, 0, -.04, .13, .10, .27, 10, 0, 1, .9, .8],
  [.27, 1.16, 0, .115, .32, .13, 3, 0, 0, 1.2, 1.15], [.27, .88, 0, .10, .30, .11, 11, 0, 0, 1.12, 1.12], [.27, .80, 0, .08, .10, .09, 11, 0, 1], [.27, .56, .0, .05, .30, .08, 11, 0, 1], [.27, .555, 0, .035, .02, .045, 11, 1, 0], [.27, .76, -.08, .045, .06, .14, 11, 0, 1],
  [-.27, 1.16, 0, .115, .32, .13, 4, 0, 0, 1.2, 1.15], [-.27, .88, 0, .10, .30, .11, 12, 0, 0, 1.12, 1.12], [-.27, .80, 0, .08, .10, .09, 12, 0, 1],
  [-.155, .42, .02, .26, .56, .035, 5, 0, 0, .75], [.155, .42, .02, .26, .56, .035, 5, 0, 0, .75], [-.20, .46, 0, .035, .52, .26, 5, 0, 0, 1, .8], [.20, .46, 0, .035, .52, .26, 5, 0, 0, 1, .8], [0, .95, 0, .385, .05, .255, 0, 0, 1], [0, .945, -.13, .07, .06, .02, 0, 1, 0],
];
// the big one you have to keep shooting
const HEAVY = [
  [0, .84, 0, .44, .24, .32, 0, 0, 1], [0, 1.02, 0, .46, .58, .34, 0, 0, 1, 1.5, 1.25], [0, 1.06, -.21, .36, .42, .08, 0, 0, 1, 1.3], [0, 1.20, -.262, .17, .17, .03, 0, 1, 0], [-.23, 1.36, -.235, .13, .03, .04, 0, 1, 0], [.23, 1.36, -.235, .13, .03, .04, 0, 1, 0],
  [-.42, 1.38, 0, .30, .26, .38, 0, 0, 1, .7, .75], [.42, 1.38, 0, .30, .26, .38, 0, 0, 1, .7, .75], [-.42, 1.45, -.17, .20, .03, .05, 0, 1, 0], [.42, 1.45, -.17, .20, .03, .05, 0, 1, 0],
  [0, 1.58, -.02, .25, .25, .28, 6, 0, 1, .7, .8], [0, 1.665, -.155, .20, .045, .03, 6, 1, 0], [0, 1.52, 0, .34, .10, .32, 0, 0, 0],
  [-.15, .47, 0, .21, .47, .24, 1, 0, 1, 1.1, 1.1], [-.15, .05, 0, .18, .45, .21, 9, 0, 1, 1.1, 1.1], [-.15, .16, -.11, .14, .26, .06, 9, 0, 1], [-.15, 0, -.05, .20, .13, .34, 9, 0, 1, .85, .8],
  [.15, .47, 0, .21, .47, .24, 2, 0, 1, 1.1, 1.1], [.15, .05, 0, .18, .45, .21, 10, 0, 1, 1.1, 1.1], [.15, .16, -.11, .14, .26, .06, 10, 0, 1], [.15, 0, -.05, .20, .13, .34, 10, 0, 1, .85, .8],
  [.34, 1.14, 0, .16, .34, .18, 3, 0, 0, 1.2, 1.15], [.34, .84, 0, .17, .34, .19, 11, 0, 1], [.34, .42, 0, .15, .46, .17, 11, 0, 1], [.28, .36, 0, .045, .34, .05, 11, 0, 1], [.40, .36, 0, .045, .34, .05, 11, 0, 1], [.34, .345, 0, .10, .02, .10, 11, 1, 0],
  [-.34, 1.14, 0, .16, .34, .18, 4, 0, 0, 1.2, 1.15], [-.34, .84, 0, .17, .34, .19, 12, 0, 1], [-.34, .74, 0, .13, .12, .13, 12, 0, 1], [0, .55, .1, .40, .36, .05, 5, 0, 1, .9], [0, 1.1, .24, .36, .42, .16, 0, 0, 1, .9],
];
// pistol, about 22 cm. barrel points to -z. joint 1 = slide
const GUN = [
  [0, .018, -.02, .030, .034, .205, 1, 0, 1, .82, 1], [0, .050, -.02, .012, .006, .195, 1, 0, 1], [0, .054, .072, .024, .011, .012, 1, 0, 1], [0, .054, -.112, .006, .010, .012, 1, 1, 0], [-.0085, .0555, .0675, .004, .006, .004, 1, 1, 0], [.0085, .0555, .0675, .004, .006, .004, 1, 1, 0],
  ...[0, 1, 2, 3, 4].map(i => [0, .022, .045 + i * .0085, .0318, .024, .0035, 1, 0, 1]), [0, .026, -.035, .0315, .012, .05, 1, 0, 0],
  [0, .024, -.128, .017, .017, .022, 0, 0, 1], [0, -.006, -.022, .028, .025, .198, 0, 0, 1], [0, .001, -.075, .0295, .006, .08, 0, 1, 0], [0, -.022, -.085, .020, .017, .055, 0, 0, 1], [0, -.024, -.113, .013, .012, .004, 0, 1, 0],
  [0, -.118, .078, .030, .115, .050, 0, 0, 0, .95, 1.05, -.20], [0, -.108, .076, .033, .085, .034, 0, 0, 0, 1, 1, -.20], [0, -.128, .080, .032, .014, .056, 0, 0, 1, 1, 1, -.20], [0, -.045, .012, .010, .006, .060, 0, 0, 1], [0, -.043, -.017, .010, .036, .006, 0, 0, 1], [0, -.036, .022, .007, .030, .007, 0, 0, 1, 1, 1, .25],
  [0, -.02, .088, .026, .03, .03, 0, 0, 1],
  // glove
  [.004, -.110, .092, .047, .075, .052, 0, 0, 0, 1, 1, -.2], [-.021, -.040, .060, .013, .018, .062, 0, 0, 0], [.018, -.062, .044, .018, .017, .050, 0, 0, 0], [.014, -.082, .050, .034, .018, .050, 0, 0, 0], [.014, -.100, .056, .034, .017, .048, 0, 0, 0], [.004, -.165, .150, .062, .070, .105, 0, 0, 0, 1, 1, -.35], [.004, -.150, .135, .066, .018, .075, 0, 0, 1, 1, 1, -.35], [.004, -.225, .225, .070, .080, .16, 0, 0, 0, 1, 1, -.35],
];

class World {
  constructor(canvas) {
    this.cv = canvas;
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false }); r.autoClear = false; r.setPixelRatio(1);
    if (!r.capabilities.isWebGL2) throw new Error('webgl2');
    const gl = r.getContext(); this.half = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.cam = new T.PerspectiveCamera(72, 1, .1, 160); this.scene = new T.Scene(); this.over = new T.Scene(); this.hud = new T.Scene(); this.post = new T.Scene(); this.ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const U = this.U = { uS: 0, uMirror: 0, uBend: new T.Vector2(), uCam: new T.Vector3(0, 1.62, 0), uRot: new T.Matrix3(), uProj: new T.Matrix4(), uP: pal('steel'), uKey: new T.Vector3(.4, .7, .5), uDens: .022, uGlow: 1, uTime: 0, uBeat: 0, uA: null, uN: null, uRefl: null, uRes: new T.Vector2(1, 1), uLampK: 1, uAccK: 1, uHit: [new T.Vector4(), new T.Vector4(), new T.Vector4()], uMuz: new T.Vector4(0, 0, 1, 0), uSky: 1, uTan: new T.Vector2(1, 1), uNow: 0 };
    for (const k in U) U[k] = { value: U[k] };
    this.scale = 1; this.lean = 0; this.duck = 0; this.roll = 0; this.kick = 0; this.shake = 0; this.hurt = 0; this.blur = 1; this.fade = 1; this.time = 0; this.hitI = 0; this.partI = 0; this.traceI = 0;
    this.guns = [0, 1].map(i => ({ side: i ? 1 : -1, rec: 0, heat: 0, yaw: 0, pitch: 0, flash: 0, seed: 0, ty: 0, tp: 0 }));
    this.sections = [{ s: -1e9, bio: 'alley', pal: 'steel', e: .6 }]; this.obst = [];
  }
  mat(vs, fs, o = {}) { const m = new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms: { ...this.U, ...(o.u || {}) }, side: o.side === undefined ? T.DoubleSide : o.side, depthTest: o.dt !== false, depthWrite: !o.add && o.dw !== false && o.dt !== false, transparent: !!(o.add || o.blend), blending: o.add ? T.AdditiveBlending : o.blend ? T.CustomBlending : T.NoBlending }); if (o.add) { m.blending = T.CustomBlending; m.blendEquation = T.AddEquation; m.blendSrc = T.OneFactor; m.blendDst = T.OneFactor; } if (o.blend) { m.blendEquation = T.AddEquation; m.blendSrc = T.OneFactor; m.blendDst = T.OneMinusSrcAlphaFactor; } return m; }
  async load(base = '') {
    const img = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = base + src; });
    const [bin, ia, inn] = await Promise.all([fetch(base + 'art/world.bin').then(r => { if (!r.ok) throw new Error('art'); return r.arrayBuffer(); }), img('art/surf-a.webp'), img('art/surf-n.webp')]);
    const arr = im => { const w = 512, n = im.height / w, c = document.createElement('canvas'); c.width = w; c.height = w; const x = c.getContext('2d', { willReadFrequently: true }), d = new Uint8Array(w * w * 4 * n); for (let i = 0; i < n; i++) { x.clearRect(0, 0, w, w); x.drawImage(im, 0, -i * w); d.set(x.getImageData(0, 0, w, w).data, i * w * w * 4); } const t = new T.DataTexture2DArray(d, w, w, n); t.format = T.RGBAFormat; t.type = T.UnsignedByteType; t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(4, this.r.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t; };
    this.U.uA.value = arr(ia); this.U.uN.value = arr(inn);
    const dv = new DataView(bin), jl = dv.getUint32(4, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 8, jl))), o0 = 8 + jl; this.keys = J.key;
    const wm = this.wm = this.mat(WV, WF(false), { side: T.BackSide }), wl = this.wl = this.mat(WV, WF(true), { side: T.FrontSide }), gm = this.mat(GV, GF, { add: 1 });
    this.mods = {}; const at = (C_, o, n) => new C_(bin.slice(o0 + o, o0 + o + n * C_.BYTES_PER_ELEMENT)); this.sm = this.mat(WV, WF(false));
    for (const [n, m] of Object.entries(J.mods)) {
      const g = new T.InstancedBufferGeometry(), max = 12, inst = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4), ip = new T.InstancedBufferAttribute(new Float32Array(max), 1); inst.setUsage(T.DynamicDrawUsage); ip.setUsage(T.DynamicDrawUsage);
      const a = (k, C_, s, norm) => g.setAttribute(k, new T.BufferAttribute(at(C_, m[{ position: 'P', normal: 'N', uv: 'U', aM: 'M', aB: 'B', aD: 'D' }[k]], m.nv * s), s, norm));
      a('position', Int16Array, 4); a('normal', Int8Array, 4, true); a('uv', Uint16Array, 2); a('aM', Uint8Array, 4, true); a('aB', Uint8Array, 4, true); a('aD', Int8Array, 4, true);
      g.setIndex(new T.BufferAttribute(at(Uint16Array, m.I, m.ni), 1)); g.setAttribute('aI', inst); g.setAttribute('aP', ip); g.instanceCount = 0;
      const obst = n === 'slab' || n === 'beam', mesh = new T.Mesh(g, obst ? this.sm : wm); mesh.frustumCulled = false; mesh.renderOrder = 1; this.scene.add(mesh); const e = this.mods[n] = { g, inst, ip, mesh, n: 0 };
      if (m.ng) { const G = at(Float32Array, m.G, m.ng * 15), gg = new T.InstancedBufferGeometry(), P = new Float32Array(m.ng * 12), Q = new Float32Array(m.ng * 16), I = []; for (let i = 0; i < m.ng; i++) { P.set(G.subarray(i * 15, i * 15 + 12), i * 12); for (let c = 0; c < 4; c++) Q.set([c === 1 || c === 2 ? 1 : 0, c > 1 ? 1 : 0, G[i * 15 + 14], G[i * 15 + 13] + Math.min(.49, G[i * 15 + 12] / 2)], i * 16 + c * 4); I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); } gg.setAttribute('position', new T.BufferAttribute(P, 3)); gg.setAttribute('aG', new T.BufferAttribute(Q, 4)); gg.setIndex(I); gg.setAttribute('aI', inst); gg.instanceCount = 0; const gl = new T.Mesh(gg, gm); gl.frustumCulled = false; gl.renderOrder = 20; this.scene.add(gl); e.gg = gg; e.gl = gl; }
    }
    const tri = new T.BufferGeometry(); tri.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.tri = tri;
    this.sky = new T.Mesh(tri, this.mat(SV, SF, { dt: true, dw: false })); this.sky.frustumCulled = false; this.sky.renderOrder = 10; this.scene.add(this.sky);
    // figures
    const em = this.mat(EV, EF); this.men = [MAN, HEAVY].map(b => { const g = boxes(b), N = 24, at_ = {}; for (const k of ['iP', 'iA', 'iB']) { const a = new T.InstancedBufferAttribute(new Float32Array(N * 4), 4); a.setUsage(T.DynamicDrawUsage); g.setAttribute(k, a); at_[k] = a; } g.instanceCount = 0; const m = new T.Mesh(g, em); m.frustumCulled = false; m.renderOrder = 0; this.scene.add(m); return { g, m, ...at_, n: 0 }; });
    const quad = () => { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
    { const g = quad(), a = this.rP = new T.InstancedBufferAttribute(new Float32Array(24 * 4), 4), b = this.rA = new T.InstancedBufferAttribute(new Float32Array(24 * 4), 4); a.setUsage(T.DynamicDrawUsage); b.setUsage(T.DynamicDrawUsage); g.setAttribute('iP', a); g.setAttribute('iA', b); g.instanceCount = 0; const m = new T.Mesh(g, this.mat(RV, RF, { blend: 1, dt: false })); m.frustumCulled = false; m.renderOrder = 1; this.over.add(m); this.rings = g; }
    { const N = this.PN = 420, g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([1, 1, 1, -1, -1, 1, -1, 1, -1, 1, -1, -1]), 3)); g.setIndex([0, 1, 2, 0, 3, 1, 0, 2, 3, 1, 3, 2]); this.part = ['i0', 'i1', 'i2'].map(k => { const a = new T.InstancedBufferAttribute(new Float32Array(N * 4).fill(-99), 4); a.setUsage(T.DynamicDrawUsage); g.setAttribute(k, a); return a; }); g.instanceCount = N; const m = new T.Mesh(g, this.mat(PV, PF)); m.frustumCulled = false; m.renderOrder = 5; this.scene.add(m); }
    { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.tr = ['i0', 'i1'].map(k => { const a = new T.InstancedBufferAttribute(new Float32Array(10 * 4).fill(-99), 4); a.setUsage(T.DynamicDrawUsage); g.setAttribute(k, a); return a; }); g.instanceCount = 10; const m = new T.Mesh(g, this.mat(LV_, LF, { add: 1, dt: false })); m.frustumCulled = false; m.renderOrder = 2; this.over.add(m); }
    // guns
    const gg = boxes(GUN); delete gg.instanceCount; const plain = new T.BufferGeometry(); for (const k of ['position', 'normal', 'aL']) plain.setAttribute(k, gg.attributes[k]);
    for (const h of this.guns) { h.u = { uM: { value: new T.Matrix4() }, uSlide: { value: 0 }, uHeat: { value: 0 } }; h.mesh = new T.Mesh(plain, this.mat(HV, HF, { u: h.u })); h.mesh.frustumCulled = false; this.hud.add(h.mesh); h.fu = { uAt: { value: new T.Vector4() }, uAsp: { value: 1 }, uA0: { value: 0 }, uSeed: { value: 0 } }; h.fl = new T.Mesh(quad(), this.mat(MV, MF, { add: 1, dt: false, u: h.fu })); h.fl.frustumCulled = false; h.fl.renderOrder = 9; this.hud.add(h.fl); }
    // picture passes
    this.qm = new T.Mesh(tri, null); this.qm.frustumCulled = false; this.post.add(this.qm);
    const n1 = () => ({ value: null }); this.pb = { uT: n1(), uPx: { value: new T.Vector2() }, uSun: { value: new T.Vector2(.5, .5) }, uRay: { value: 0 } }; this.pu = { uT: n1(), uD: { value: new T.Vector2() } }; this.pc = { uT: n1(), uB1: n1(), uB2: n1(), uPx: { value: new T.Vector2() }, uVan: { value: new T.Vector2(.5, .55) }, uP: this.U.uP, uBlur: { value: 1 }, uHurt: { value: 0 }, uSeed: { value: 0 }, uExp: { value: 1.15 }, uAsp: { value: 1 }, uFade: { value: 1 }, uKick: { value: 0 } };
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
    // lanes sit at the same place on any screen
    this.laneX = Math.min(3.3, t * wide * 7 * (wide > 1 ? .5 : .59));
  }
  setScale(s) { if (Math.abs(s - this.scale) < .01) return; this.scale = s; this.resize(); }
  // sections: [{ s, bio, pal, e }] sorted by s
  setSections(list) { this.sections = list; this.cur = null; }
  at(s) { let r = this.sections[0]; for (const q of this.sections) { if (q.s <= s) r = q; else break; } return r; }
  project(x, y, s) { const U = this.U, d = s - U.uS.value, b = U.uBend.value, v = new T.Vector3(x + b.x * d * Math.abs(d) - U.uCam.value.x, y + b.y * d * d - U.uCam.value.y, -d).applyMatrix3(U.uRot.value), e = this.tan; if (v.z > -.05) return null; return [(v.x / (-v.z * e * this.cam.aspect) * .5 + .5) * this.w, (.5 - v.y / (-v.z * e) * .5) * this.h]; }
  burst(x, y, s, big, now) {
    const P = this.part, n = big ? 40 : 20, put = (a, b, c) => { const i = this.partI = (this.partI + 1) % this.PN; P[0].setXYZW(i, ...a); P[1].setXYZW(i, ...b); P[2].setXYZW(i, ...c); };
    const R = (a, b) => a + Math.random() * (b - a); for (let i = 0; i < n; i++) put([x + R(-.25, .25), y + R(-.6, .5), s + R(-.1, .1), now], [R(-3, 3), R(-.5, 4.5), R(-1, 6), R(-1, 1)], [R(.5, 1.0), R(.02, big ? .095 : .062), 0, 0]);
    for (let i = 0; i < (big ? 26 : 14); i++) { const a = R(0, 6.28), v = R(3, 9); put([x, y, s, now], [Math.cos(a) * v, Math.sin(a) * v, R(-2, 4), 0], [R(.18, .42), R(.02, .04), 1, i % 3 === 0 ? 2 : 0]); }
    P.forEach(a => { a.needsUpdate = true; }); const h = this.U.uHit.value[this.hitI = (this.hitI + 1) % 3]; h.set(x, y, s - this.U.uS.value, big ? 5 : 2.2); h._s = s;
  }
  sparks(x, y, s, now) { const P = this.part, R = (a, b) => a + Math.random() * (b - a); for (let i = 0; i < 9; i++) { const k = this.partI = (this.partI + 1) % this.PN; P[0].setXYZW(k, x, y, s, now); P[1].setXYZW(k, R(-4, 4), R(-1, 5), R(-5, 0), 0); P[2].setXYZW(k, R(.12, .3), R(.014, .026), 1, 1); } P.forEach(a => { a.needsUpdate = true; }); }
  // side -1 or 1; aim at a world point
  shoot(side, x, y, s, now) {
    const h = this.guns[side > 0 ? 1 : 0], p = this.project(x, y, s) || [this.w / 2, this.h / 2]; h.rec = 1; h.heat = 1; h.flash = 1; h.seed = Math.random() * 6; const nx = p[0] / this.w * 2 - 1, ny = 1 - p[1] / this.h * 2; h.ty = nx * .5 - h.side * .02; h.tp = ny * .42; this.kick = Math.min(1.4, this.kick + .5);
    const i = this.traceI = (this.traceI + 1) % 10, m = h.muz || [h.side * .2, -.2, -.5]; this.tr[0].setXYZW(i, x, y, s, now); this.tr[1].setXYZW(i, m[0], m[1], m[2], 0); this.tr.forEach(a => { a.needsUpdate = true; }); this.U.uMuz.value.set(m[0], m[1], -m[2] + .6, 2.6);
  }
  ride(dt, S) { // S: { s, beat 0..1, energy, men:[], rings:[], obst:[], guns: bool, now }
    const U = this.U, t = this.time += dt, k = (r) => 1 - Math.exp(-dt * r); U.uTime.value = t; U.uNow.value = S.now; U.uS.value = S.s; U.uBeat.value = S.beat;
    // place and colours glide from one part of the song to the next
    const sec = this.at(S.s + 1.5), P = pal(sec.pal), ease = this.cur ? k(2.6) : 1; this.cur = sec; U.uP.value.forEach((c, i) => c.lerp(P[i], ease));
    const key = this.keys[sec.bio] || [0, .25, 1]; U.uKey.value.lerp(new T.Vector3(...key), ease); const st = { alley: [.021, .62, 1, 1, 1], metro: [.026, .75, 0, 1.15, 1], nave: [.015, .62, 1, .8, .9], works: [.022, .50, 0, 1.1, 1], bridge: [.013, 1.0, 1, 1, 1] }[sec.bio];
    const f = (u, v) => { U[u].value += (v - U[u].value) * ease; }; f('uDens', st[0]); f('uGlow', st[1] * (.7 + .45 * sec.e)); f('uSky', st[2]); f('uLampK', st[3] * (.75 + .4 * sec.e)); f('uAccK', st[4] * (.5 + .8 * sec.e));
    U.uBend.value.set(.0011 * Math.sin(S.s * .0091) + .0007 * Math.sin(S.s * .0213 + 1), sec.bio === 'bridge' ? -.0004 : .00045 * Math.sin(S.s * .0067));
    // camera: breathes with the ride, leans when you dodge, jumps a little when you fire
    this.lean += ((S.lean || 0) - this.lean) * k(13); this.duck += ((S.duck || 0) - this.duck) * k(14); this.kick *= Math.exp(-dt * 11); this.shake *= Math.exp(-dt * 6); this.hurt *= Math.exp(-dt * 3.2);
    const bob = S.beat * .018, sh = this.shake * .09; U.uCam.value.set(this.lean * 1.95 + Math.sin(t * .7) * .05 + (Math.random() - .5) * sh, 1.62 - this.duck * .86 + Math.sin(t * 1.1) * .025 - bob + (Math.random() - .5) * sh, 0);
    const e = new T.Euler((this.wide ? -.02 : -.035) + this.kick * .012 + (Math.random() - .5) * sh * .3 - this.duck * .05, -this.lean * -.045 - U.uBend.value.x * 9, -this.lean * .085 + Math.sin(t * .5) * .006 + U.uBend.value.x * -14 * .6); const m4 = new T.Matrix4().makeRotationFromEuler(e); m4.transpose(); U.uRot.value.setFromMatrix4(m4);
    // pieces of corridor in view
    for (const m of Object.values(this.mods)) m.n = 0; const i0 = Math.floor((S.s - 2) / L), n = Math.ceil(FAR / L); const add = (m, s, x, y, w, p) => { if (m.n < 12) { m.inst.setXYZW(m.n, s, x, y, w); m.ip.setX(m.n, p); m.n++; } };
    for (let i = i0; i <= i0 + n; i++) { const q = this.at(i * L + L / 2 + .01), h = (Math.imul(i ^ 0x5bd1, 2654435761) >>> 0) / 4294967296; add(this.mods[q.bio + (h < .5 ? 0 : 1)], i * L, 0, 0, 1, h); }
    for (const q of this.sections) { const s = Math.round(q.s / L) * L; if (q !== this.sections[0] && s > S.s - 3 && s < S.s + FAR) add(this.mods.gate, s, 0, 0, 1, .5); }
    for (const o of S.obst || []) if (o.s > S.s - 2 && o.s < S.s + 70) add(this.mods[o.dir === 1 ? 'beam' : 'slab'], o.s, 0, o.dir === 1 ? (o.y || 0) : 0, o.dir === 2 ? -1 : 1, .5);
    for (const m of Object.values(this.mods)) { m.mesh.visible = m.n > 0; m.g.instanceCount = m.n; if (m.n) { m.inst.needsUpdate = true; m.ip.needsUpdate = true; } if (m.gl) { m.gl.visible = m.n > 0; m.gg.instanceCount = m.n; } }
    // figures and rings
    this.men.forEach(m => { m.n = 0; }); for (const q of S.men || []) { const m = this.men[q.heavy ? 1 : 0]; if (m.n >= 24) continue; m.iP.setXYZW(m.n, q.x, q.y, q.s, q.yaw || 0); m.iA.setXYZW(m.n, q.walk, q.aim, q.air, q.die); m.iB.setXYZW(m.n, q.heavy ? 1 : 0, q.flash || 0, q.seed, q.scale || 1); m.n++; }
    for (const m of this.men) { m.g.instanceCount = m.n; m.m.visible = m.n > 0; if (m.n) { m.iP.needsUpdate = m.iA.needsUpdate = m.iB.needsUpdate = true; } }
    let rn = 0; for (const q of S.rings || []) { if (rn >= 24) break; this.rP.setXYZW(rn, q.x, q.y, q.s, q.r || 1.45); this.rA.setXYZW(rn, q.t, q.a, q.heavy ? 1 : 0, q.hold === undefined ? -1 : q.hold); rn++; } this.rings.instanceCount = rn; this.rP.needsUpdate = this.rA.needsUpdate = true;
    for (const h of U.uHit.value) { h.w *= Math.exp(-dt * 7); if (h._s !== undefined) h.z = h._s - S.s; } U.uMuz.value.w *= Math.exp(-dt * 26);
    // guns
    const asp = this.w / this.h; for (const h of this.guns) { h.mesh.visible = h.fl.visible = !!S.guns; if (!S.guns) continue; h.rec *= Math.exp(-dt * 13); h.heat *= Math.exp(-dt * 6); h.flash *= Math.exp(-dt * 34); h.ty *= Math.exp(-dt * 1.6); h.tp *= Math.exp(-dt * 1.6); h.yaw += (h.ty - h.yaw) * k(22); h.pitch += (h.tp - h.pitch) * k(22);
      const hw = Math.min(this.tan * asp * .62, .36), x = h.side * hw * .72, y = -.245 - Math.sin(t * 1.3 + h.side) * .003 - bob * .25, z = -.60 + h.rec * .055, M = h.u.uM.value; M.makeRotationFromEuler(new T.Euler(h.pitch * .8 + h.rec * .32 + .05, -h.yaw * .9 + h.side * .10 - h.side * .02, -h.side * .10 + this.lean * .12, 'YXZ')); M.scale(new T.Vector3(h.side, 1, 1)); M.setPosition(x + this.lean * -.02, y, z); h.u.uSlide.value = Math.min(1, h.rec * 1.6) * .034; h.u.uHeat.value = h.heat * .5;
      const mz = new T.Vector3(0, .032, -.145).applyMatrix4(M); h.muz = [mz.x, mz.y, mz.z]; const q = new T.Vector3().copy(mz).applyMatrix4(this.cam.projectionMatrix); h.fu.uAt.value.set(q.x, q.y, .42 * (.7 + h.flash * .5) / Math.max(.6, asp * 1.4), 0); h.fu.uAsp.value = asp; h.fu.uA0.value = h.flash > .03 ? h.flash : 0; h.fu.uSeed.value = h.seed; h.fl.visible = h.flash > .03; }
  }
  draw(toScreen = true) {
    const r = this.r, U = this.U, pass = (m, u, t) => { this.qm.material = m; r.setRenderTarget(t); r.render(this.post, this.ortho); };
    const sm = this.scene; if (!this.noRefl) { U.uMirror.value = 1; U.uRefl.value = null; const vis = []; for (const m of Object.values(this.mods)) { vis.push([m.mesh, m.mesh.material]); m.mesh.material = this.wl; if (m.gl) m.gl.visible = false; m.nn = m.n; m.g.instanceCount = Math.min(m.n, 6); } r.setRenderTarget(this.refl); r.clear(); r.render(sm, this.cam); for (const [m, a] of vis) m.material = a; for (const m of Object.values(this.mods)) { if (m.gl) m.gl.visible = m.n > 0; m.g.instanceCount = m.n; } }
    U.uMirror.value = 0; U.uRefl.value = this.refl.texture; r.setRenderTarget(this.main); r.clear(); r.render(sm, this.cam); r.render(this.over, this.cam); r.render(this.hud, this.cam);
    const far = this.project(0, 2.2, U.uS.value + 60) || [this.w / 2, this.h / 2], van = [far[0] / this.w, 1 - far[1] / this.h]; const kd = new T.Vector3(U.uKey.value.x, U.uKey.value.y, -Math.max(.05, U.uKey.value.z)).normalize().applyMatrix3(U.uRot.value); let sx = van[0], sy = van[1]; if (kd.z < -.1) { sx = kd.x / (-kd.z * U.uTan.value.x) * .5 + .5; sy = kd.y / (-kd.z * U.uTan.value.y) * .5 + .5; }
    this.pb.uT.value = this.main.texture; this.pb.uPx.value.set(4 / this.W, 4 / this.H); this.pb.uSun.value.set(Math.max(-.6, Math.min(1.6, sx)), Math.max(-.3, Math.min(1.5, sy))); this.pb.uRay.value = U.uGlow.value; pass(this.mb, 0, this.b1);
    const bl = (a, b, w, h) => { this.pu.uT.value = a.texture; this.pu.uD.value.set(1 / w, 0); pass(this.mu, 0, b); this.pu.uT.value = b.texture; this.pu.uD.value.set(0, 1 / h); pass(this.mu, 0, a); };
    bl(this.b1, this.b1b, this.b1.width, this.b1.height); this.pu.uT.value = this.b1.texture; this.pu.uD.value.set(1.2 / this.b2.width, 0); pass(this.mu, 0, this.b2); bl(this.b2, this.b2b, this.b2.width, this.b2.height); bl(this.b2, this.b2b, this.b2.width / 2, this.b2.height / 2);
    const c = this.pc; c.uT.value = this.main.texture; c.uB1.value = this.b1.texture; c.uB2.value = this.b2.texture; c.uPx.value.set(1 / this.W, 1 / this.H); c.uVan.value.set(...van); c.uBlur.value = this.blur; c.uHurt.value = this.hurt; c.uSeed.value = Math.random(); c.uAsp.value = this.w / this.h; c.uFade.value = this.fade; c.uKick.value = this.kick; pass(this.mc, 0, null);
  }
}
World.PAL = PAL; World.HUE = HUE; World.NEXT = NEXT; World.L = L; window.TTWorld = World;
})();
