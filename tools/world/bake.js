// bakes light into the modules: per vertex sky visibility, lamp light, accent light, key-light visibility and main light direction
const THREE = require('three'), { MeshBVH } = require('three-mesh-bvh'), fs = require('fs'), M = require('./mods'); const L = M.L;
const RAYS = +process.argv[2] || 64, RANGE = 9;
const dirs = []; for (let i = 0; i < RAYS; i++) { const u = (i + .5) / RAYS, a = i * 2.399963; dirs.push([Math.sqrt(u) * Math.cos(a), Math.sqrt(u) * Math.sin(a), Math.sqrt(1 - u)]); }
const out = { L, mods: {} }, bufs = []; let off = 0; const add = b => { const p = (4 - off % 4) % 4; if (p) { bufs.push(Buffer.alloc(p)); off += p; } const o = off; bufs.push(Buffer.from(b.buffer, b.byteOffset, b.byteLength)); off += b.byteLength; return o; };
for (const [name, k] of Object.entries(M.list)) {
  if (process.argv[3] && !process.argv[3].split(',').includes(name)) continue; const t0 = Date.now(), nv = k.P.length / 3, open = name.startsWith('bridge'), rep = /\d$/.test(name), key = M.key[name.replace(/\d$/, '')];
  // occluders: solid faces only (glass and lamps let light through), with the neighbours on both sides
  const tri = []; for (let i = 0; i < k.I.length; i += 3) { const v = k.I.slice(i, i + 3); if (k.E[v[0]] || k.M[v[0] * 4 + 1] === 6) continue; tri.push(v); }
  const copies = rep ? [-1, 0, 1] : [0], pos = new Float32Array(tri.length * 9 * copies.length); let q = 0; for (const c of copies) for (const t of tri) for (const v of t) { pos[q++] = k.P[v * 3]; pos[q++] = k.P[v * 3 + 1]; pos[q++] = k.P[v * 3 + 2] + c * L; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const bvh = new MeshBVH(g), ray = new THREE.Ray();
  const hit = (o, d, max) => { ray.origin.set(...o); ray.direction.set(...d); const h = bvh.raycastFirst(ray, THREE.DoubleSide); return h && h.distance < max ? h.distance : 0; };
  const bake = new Uint8Array(nv * 4), dir = new Int8Array(nv * 4), memo = new Map(); let mx = 0;
  for (let v = 0; v < nv; v++) {
    const p = k.P.slice(v * 3, v * 3 + 3), n = k.N.slice(v * 3, v * 3 + 3), nl = Math.hypot(...n) || 1; n.forEach((_, i) => n[i] /= nl);
    const far = Math.abs(p[0]) > 12, id = p.map(x => x.toFixed(2)) + '|' + n.map(x => x.toFixed(1)); let r = memo.get(id);
    if (!r) {
      const o = p.map((x, i) => x + n[i] * .03); let ao = 0, D = [0, 0, 0];
      const up = Math.abs(n[1]) > .9 ? [1, 0, 0] : [0, 1, 0]; let a = [n[1] * up[2] - n[2] * up[1], n[2] * up[0] - n[0] * up[2], n[0] * up[1] - n[1] * up[0]]; const al = Math.hypot(...a); a = a.map(x => x / al); const b = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
      if (far) ao = 1; else { for (const d of dirs) { const w = [0, 1, 2].map(i => a[i] * d[0] + b[i] * d[1] + n[i] * d[2]), h = hit(o, w, RANGE); const s = h ? Math.pow(h / RANGE, .8) * .75 : 1; ao += s; for (let i = 0; i < 3; i++) D[i] += w[i] * s * .25 / RAYS; } ao /= RAYS; }
      const ch = [0, 0]; if (!far) for (const c of copies) for (const [lx, ly, lz, I, cc] of k.lamps) { const d = [lx - o[0], ly - o[1], lz + c * L - o[2]], l = Math.hypot(...d); if (l > 13) continue; const u = d.map(x => x / l), wrap = (u[0] * n[0] + u[1] * n[1] + u[2] * n[2] + .15) / 1.15; if (wrap <= 0) continue; const blocked = hit(o, u, l - .28); const E = I * wrap / (1.2 + l * l) * Math.pow(1 - l / 13, .5) * (blocked ? .07 : 1); ch[cc] += E; for (let i = 0; i < 3; i++) D[i] += u[i] * E * 1.6; }
      let kv = 0; if (key) { const kl = Math.hypot(...key), kd = key.map(x => x / kl); if (kd[0] * n[0] + kd[1] * n[1] + kd[2] * n[2] > -.05) for (const [jx, jy] of [[0, 0], [.03, .02], [-.03, .02], [.02, -.03], [-.02, -.03]]) { const u = [kd[0] + jx, kd[1] + jy, kd[2]]; if (far || !hit(o, u, 60)) kv += .2; } }
      const dl = Math.hypot(...D) || 1; r = [ao, ch[0], ch[1], kv, D.map(x => x / dl), Math.min(1, dl / (ao * .25 + (ch[0] + ch[1]) * 1.6 + .001))]; memo.set(id, r);
    }
    mx = Math.max(mx, r[1], r[2]); const E8 = x => Math.min(255, Math.round(255 * Math.sqrt(Math.min(1, x / 4))));
    bake.set([Math.round(255 * r[0]), E8(r[1]), E8(r[2]), Math.round(255 * Math.min(1, r[3]))], v * 4); dir.set([...r[4].map(x => Math.round(x * 127)), Math.round(127 * k.E[v])], v * 4);
  }
  const P = new Int16Array(nv * 4), N = new Int8Array(nv * 4), U = new Uint16Array(nv * 2), MM = new Uint8Array(k.M), I = new Uint16Array(k.I);
  let uo = [1e9, 1e9]; for (let v = 0; v < nv; v++) { uo[0] = Math.min(uo[0], k.U[v * 2]); uo[1] = Math.min(uo[1], k.U[v * 2 + 1]); } uo = uo.map(Math.floor);
  for (let v = 0; v < nv; v++) { for (let i = 0; i < 3; i++) { P[v * 4 + i] = Math.round(k.P[v * 3 + i] * 512); N[v * 4 + i] = Math.round(k.N[v * 3 + i] * 127); } U[v * 2] = Math.round((k.U[v * 2] - uo[0]) * 1024); U[v * 2 + 1] = Math.round((k.U[v * 2 + 1] - uo[1]) * 1024); }
  const G = new Float32Array(k.glow.length * 15); k.glow.forEach((s, i) => G.set([...s[0], ...s[1], ...s[2], ...s[3], s[4], s[5], s[6]], i * 15));
  out.mods[name] = { nv, ni: I.length, ng: k.glow.length, P: add(P), N: add(N), U: add(U), M: add(MM), B: add(bake), D: add(dir), I: add(I), G: add(G) };
  console.log(name, nv, 'max lamp', mx.toFixed(2), Date.now() - t0, 'ms');
}
const js = Buffer.from(JSON.stringify({ ...out, key: M.key })), h = Buffer.alloc(8); h.writeUInt32LE(0x31575454, 0); const pad = (4 - js.length % 4) % 4; h.writeUInt32LE(js.length + pad, 4);
fs.writeFileSync('/root/w/v30/art/world.bin', Buffer.concat([h, js, Buffer.alloc(pad, 32), ...bufs])); console.log('bytes', off);
