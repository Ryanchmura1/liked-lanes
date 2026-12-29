// small geometry kit for the ride. x right, y up, z = along the ride (forward).
class Kit {
  constructor(seed) { this.P = []; this.N = []; this.U = []; this.M = []; this.E = []; this.I = []; this.lamps = []; this.glow = []; this.sd = seed >>> 0; }
  r(a = 1, b) { this.sd = (this.sd * 1664525 + 1013904223) >>> 0; const v = this.sd / 4294967296; return b === undefined ? v * a : a + v * (b - a); }
  pick(...a) { return a[Math.floor(this.r(a.length))]; }
  vtx(p, n, u, o) { this.P.push(...p); this.N.push(...n); this.U.push(...u); this.M.push(o.L, o.tint || 0, Math.round((o.wet || 0) * 255), Math.round((o.rough === undefined ? 0.5 : o.rough) * 255)); this.E.push(o.em || 0); return this.P.length / 3 - 1; }
  // planar patch: a origin, eu/ev edge vectors, normal = eu x ev
  quad(a, eu, ev, o) {
    const lu = Math.hypot(...eu), lv = Math.hypot(...ev); if (lu < 1e-4 || lv < 1e-4) return;
    const n = [eu[1] * ev[2] - eu[2] * ev[1], eu[2] * ev[0] - eu[0] * ev[2], eu[0] * ev[1] - eu[1] * ev[0]], l = Math.hypot(...n); n[0] /= l; n[1] /= l; n[2] /= l;
    const c = o.cell || (a[1] > 6 ? 2.4 : 1.2), nu = o.em ? 1 : Math.min(12, Math.max(1, Math.round(lu / c))), nv = o.em ? 1 : Math.min(12, Math.max(1, Math.round(lv / c))), sc = o.uv || 1.7;
    // texture lies along the world axes so neighbouring pieces line up
    const ax = Math.abs(n[0]) > .7 ? 0 : Math.abs(n[1]) > .7 ? 1 : 2, uvOf = p => { let u, v; if (ax === 0) { u = p[2]; v = p[1]; } else if (ax === 1) { u = p[0]; v = p[2]; } else { u = p[0]; v = p[1]; } if (o.rot) [u, v] = [v, u]; return [u / sc + (o.uo || 0) + 20, v / sc + (o.vo || 0) + 20]; };
    const base = this.P.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = [0, 1, 2].map(k => a[k] + eu[k] * i / nu + ev[k] * j / nv); this.vtx(p, n, o.fit ? [i / nu, j / nv] : uvOf(p), o); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = base + j * (nu + 1) + i; this.I.push(q, q + 1, q + nu + 2, q, q + nu + 2, q + nu + 1); }
  }
  // box by centre-bottom: x,z centre, y bottom. skip: string of faces x X y Y z Z to leave out
  box(x, y, z, w, h, d, o) {
    const x0 = x - w / 2, x1 = x + w / 2, y0 = y, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2, s = o.skip || '';
    const b = o.bev && Math.min(w, h, d) > 3 * o.bev ? o.bev : 0;
    if (!s.includes('X')) this.quad([x1, y0 + b, z0 + b], [0, h - 2 * b, 0], [0, 0, d - 2 * b], o);
    if (!s.includes('x')) this.quad([x0, y0 + b, z0 + b], [0, 0, d - 2 * b], [0, h - 2 * b, 0], o);
    if (!s.includes('Y')) this.quad([x0 + b, y1, z0 + b], [0, 0, d - 2 * b], [w - 2 * b, 0, 0], o);
    if (!s.includes('y')) this.quad([x0 + b, y0, z0 + b], [w - 2 * b, 0, 0], [0, 0, d - 2 * b], o);
    if (!s.includes('Z')) this.quad([x0 + b, y0 + b, z1], [w - 2 * b, 0, 0], [0, h - 2 * b, 0], o);
    if (!s.includes('z')) this.quad([x0 + b, y0 + b, z0], [0, h - 2 * b, 0], [w - 2 * b, 0, 0], o);
    if (b) {
      const O = { ...o, cell: 9 }, X = [x0, x1], Y = [y0, y1], Z = [z0, z1], q = (a, u, v) => { const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], m = [a[0] + u[0] / 2 + v[0] / 2 - x, a[1] + u[1] / 2 + v[1] / 2 - (y + h / 2), a[2] + u[2] / 2 + v[2] / 2 - z]; if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] > 0) this.quad(a, u, v, O); else this.quad(a, v, u, O); };
      for (const i of [0, 1]) for (const j of [0, 1]) {
        const sx = i ? -1 : 1, sy = j ? -1 : 1;
        q([X[i], Y[j] + sy * b, z0 + b], [sx * b, -sy * b, 0], [0, 0, d - 2 * b]);
        q([X[i], y0 + b, Z[j] + sy * b], [sx * b, 0, -sy * b], [0, h - 2 * b, 0]);
        q([x0 + b, Y[i], Z[j] + sy * b], [0, sx * b, -sy * b], [w - 2 * b, 0, 0]);
      }
    }
  }
  cyl(a, b, r, seg, o) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d), t = d.map(v => v / L);
    const h = Math.abs(t[1]) > .9 ? [1, 0, 0] : [0, 1, 0]; let u = [t[1] * h[2] - t[2] * h[1], t[2] * h[0] - t[0] * h[2], t[0] * h[1] - t[1] * h[0]]; const ul = Math.hypot(...u); u = u.map(v => v / ul);
    const v = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]], nl = Math.max(1, Math.round(L / (o.cell || 2))), r2 = o.r2 === undefined ? r : o.r2, base = this.P.length / 3, sc = o.uv || 1.7;
    for (let j = 0; j <= nl; j++) for (let i = 0; i <= seg; i++) { const A = i / seg * 2 * Math.PI, ca = Math.cos(A), sa = Math.sin(A), n = [0, 1, 2].map(k => u[k] * ca + v[k] * sa), rr = r + (r2 - r) * j / nl; this.vtx([0, 1, 2].map(k => a[k] + d[k] * j / nl + n[k] * rr), n, [i / seg * Math.max(1, Math.round(2 * Math.PI * r / sc * 2) / 2), j / nl * L / sc + 5], o); }
    for (let j = 0; j < nl; j++) for (let i = 0; i < seg; i++) { const q = base + j * (seg + 1) + i; this.I.push(q, q + 1, q + seg + 2, q, q + seg + 2, q + seg + 1); }
    if (o.cap) for (const [c, s] of [[a, -1], [b, 1]]) { const n = t.map(k => k * s), rr = s < 0 ? r : r2, c0 = this.vtx(c, n, [.5, .5], o); for (let i = 0; i <= seg; i++) { const A = i / seg * 2 * Math.PI; this.vtx([0, 1, 2].map(k => c[k] + (u[k] * Math.cos(A) + v[k] * Math.sin(A)) * rr), n, [.5 + Math.cos(A) * r / sc, .5 + Math.sin(A) * r / sc], o); } for (let i = 0; i < seg; i++) s > 0 ? this.I.push(c0, c0 + 1 + i, c0 + 2 + i) : this.I.push(c0, c0 + 2 + i, c0 + 1 + i); }
  }
  // a rectangular bar swept along points in the x-y plane (arches, ribs). w = thickness outward, d = along z
  sweep(pts, z, w, d, o) {
    for (let i = 0; i + 1 < pts.length; i++) {
      const nrm = k => { const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty); return [-ty / l, tx / l]; };
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1], na = nrm(i), nb = nrm(i + 1), sg = o.flip ? -1 : 1;
      const ai = [ax, ay], bi = [bx, by], ao = [ax + na[0] * w * sg, ay + na[1] * w * sg], bo = [bx + nb[0] * w * sg, by + nb[1] * w * sg], z0 = z - d / 2;
      const put = (p, q, r, s, n) => { const b0 = this.P.length / 3, sc = o.uv || 1.7; for (const c of [p, q, r, s]) this.vtx(c, n, Math.abs(n[2]) > .5 ? [c[0] / sc, c[1] / sc] : [c[2] / sc, (Math.abs(n[0]) > .6 ? c[1] : c[0]) / sc], o); const A = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], B = [r[0] - p[0], r[1] - p[1], r[2] - p[2]], g = (A[1] * B[2] - A[2] * B[1]) * n[0] + (A[2] * B[0] - A[0] * B[2]) * n[1] + (A[0] * B[1] - A[1] * B[0]) * n[2]; g > 0 ? this.I.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3) : this.I.push(b0, b0 + 2, b0 + 1, b0, b0 + 3, b0 + 2); };
      const nm = [-(na[0] + nb[0]) / 2 * sg, -(na[1] + nb[1]) / 2 * sg, 0], nl = Math.hypot(...nm).valueOf() || 1; nm[0] /= nl; nm[1] /= nl;
      put([...ai, z0], [...ai, z0 + d], [...bi, z0 + d], [...bi, z0], nm);
      if (!o.inner) { put([...ai, z0], [...ao, z0], [...bo, z0], [...bi, z0], [0, 0, -1]); put([...ai, z0 + d], [...ao, z0 + d], [...bo, z0 + d], [...bi, z0 + d], [0, 0, 1]); }
      if (o.outer) put([...ao, z0], [...ao, z0 + d], [...bo, z0 + d], [...bo, z0], [-nm[0], -nm[1], 0]);
    }
  }
  // sheet following points in x-y, extruded along z; normals point to the inside
  vault(pts, z0, z1, o) {
    const nz = Math.max(1, Math.round((z1 - z0) / (o.cell || 1.5))), base = this.P.length / 3; let run = 0;
    pts.forEach((p, k) => { const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty), n = [ty / l * (o.flip ? -1 : 1), -tx / l * (o.flip ? -1 : 1), 0]; if (k) run += Math.hypot(p[0] - pts[k - 1][0], p[1] - pts[k - 1][1]); for (let j = 0; j <= nz; j++) { const z = z0 + (z1 - z0) * j / nz; this.vtx([p[0], p[1], z], n, [z / (o.uv || 1.7), run / (o.uv || 1.7)], o); } });
    const s = nz + 1; for (let k = 0; k + 1 < pts.length; k++) for (let j = 0; j < nz; j++) { const q = base + k * s + j; o.flip ? this.I.push(q, q + 1, q + s + 1, q, q + s + 1, q + s) : this.I.push(q, q + s + 1, q + 1, q, q + s, q + s + 1); }
  }
  lamp(x, y, z, i, ch = 0) { this.lamps.push([x, y, z, i, ch]); }
  // see-through light: 4 corners, strength, channel (0 key, 1 lamp, 2 accent), kind (0 shaft, 1 cone, 2 halo)
  sheet(a, b, c, d, s, ch, kind) { this.glow.push([a, b, c, d, s, ch, kind]); }
  cone(x, y, z, r0, r1, h, s, ch) { for (const A of [0.3, 1.35, 2.4]) { const c = Math.cos(A), q = Math.sin(A); this.sheet([x - c * r0, y, z - q * r0], [x + c * r0, y, z + q * r0], [x + c * r1, y - h, z + q * r1], [x - c * r1, y - h, z - q * r1], s, ch, 1); } }
  halo(x, y, z, r, s, ch) { this.sheet([x - r, y - r, z], [x + r, y - r, z], [x + r, y + r, z], [x - r, y + r, z], s, ch, 2); }
}
module.exports = Kit;
