// Construtor de malhas: caixas chanfradas, cilindros, tubos, revoluções, pedras...
// UV sempre em metros / tamanho da textura, para a escala ficar real.
import { gl, ATTR } from './gl.js';
import { TILE_M } from './textures.js';
import { v3, add, sub, mul, mad, cross, dot, norm, len, lerp, m4, mmul, mpoint, mdir, rng, TAU, PI, clamp, smooth, noise2, noise3 } from './math.js';

export const FLAG_TRI = 1, FLAG_EMIS = 2, FLAG_WETLESS = 4, FLAG_GLASS = 8;
const VB = 32; // bytes por vértice

export class Mesh {
  // eco: a mesma peça para ver de longe, sem chanfro, com menos gomos e sem prego, rebite e parafuso
  constructor(eco = 0) { this.eco = eco; this.P = []; this.N = []; this.U = []; this.A = []; this.C = []; this.I = []; this.n = 0; this.m = null; this.stack = []; this.mat({}); }
  // material atual: camada, tinta [r,g,b] 0..1 (sRGB), rugosidade, metal, brilho próprio
  mat(o) { this.cur = { l: 0, c: [1, 1, 1], r: 1, m: 0, e: 0, f: 0, ao: 1, w: 0, uo: 0, us: 1, ...o }; return this; }
  set(o) { Object.assign(this.cur, o); return this; }
  push(m) { this.stack.push(this.m); this.m = this.m ? mmul(this.m, m) : m; return this; }
  pop() { this.m = this.stack.pop(); return this; }
  v(p, n, u, v, ao, w) {
    const c = this.cur;
    if (this.m) { p = mpoint(this.m, p); n = norm(mdir(this.m, n)); }
    this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2], w ?? c.w);
    this.U.push(u * c.us + c.uo, v * c.us + c.uo * 0.7);
    this.A.push(c.l, clamp(c.r * 128, 0, 255), c.m * 255, c.f | 0);
    const e = c.e; this.C.push(c.c[0], c.c[1], c.c[2], e ? e : (ao ?? 1) * c.ao);
    return this.n++;
  }
  tri(a, b, c) { this.I.push(a, b, c); }
  q(a, b, c, d) { this.I.push(a, b, c, a, c, d); }
  get ts() { return 1 / TILE_M[this.cur.l]; }
  // quadrilátero plano a,b,c,d (anti-horário visto de frente)
  quad(a, b, c, d, o = {}) {
    if (this.eco && len(sub(b, a)) < 0.02 && len(sub(d, a)) < 0.02) return this;
    const n = o.n || norm(cross(sub(b, a), sub(d, a))), t = o.uv, s = this.ts, w = len(sub(b, a)) * s, h = len(sub(d, a)) * s;
    const u = t || [[0, 0], [w, 0], [w, h], [0, h]];
    this.q(this.v(a, n, ...u[0]), this.v(b, n, ...u[1]), this.v(c, n, ...u[2]), this.v(d, n, ...u[3])); return this;
  }
  // caixa com cantos chanfrados: normais interpolam no chanfro e pegam a luz como no real
  box(x, y, z, sx, sy, sz, b = 0.012, o = {}) {
    if (this.eco) { if (Math.max(sx, sy, sz) < 0.035) return this; b = 0; }
    const h = [sx / 2, sy / 2, sz / 2]; b = Math.min(b, h[0] * 0.9, h[1] * 0.9, h[2] * 0.9); const s = this.ts, id = {}, ro = o.rot || 0;
    for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
      const u = (ax + 1) % 3, w = (ax + 2) % 3, n = [0, 0, 0]; n[ax] = sg;
      for (const su of [-1, 1]) for (const sw of [-1, 1]) {
        const p = [0, 0, 0]; p[ax] = sg * h[ax]; p[u] = su * (h[u] - b); p[w] = sw * (h[w] - b);
        // eixo do veio: v acompanha o lado mais comprido da face
        let tu = p[u], tv = p[w]; if (ax === 0) { tu = p[2]; tv = p[1]; } else if (ax === 1) { tu = p[0]; tv = p[2]; } else { tu = p[0]; tv = p[1]; }
        if (o.grain !== undefined ? (o.grain === (ax === 0 ? 2 : 0)) : false) { const k = tu; tu = tv; tv = k; }
        id[ax + ',' + sg + ',' + su + ',' + sw] = this.v([x + p[0], y + p[1], z + p[2]], n, (tu + ro) * s, tv * s);
      }
      const g = (a, c) => id[ax + ',' + sg + ',' + a + ',' + c];
      sg > 0 ? this.q(g(-1, -1), g(1, -1), g(1, 1), g(-1, 1)) : this.q(g(-1, -1), g(-1, 1), g(1, 1), g(1, -1));
    }
    if (b > 0.0005) {
      for (let ax = 0; ax < 3; ax++) { const u = (ax + 1) % 3, w = (ax + 2) % 3; for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
        // aresta ao longo de ax, entre a face u(s1) e a face w(s2)
        const A = t => id[u + ',' + s1 + ',' + (s2) + ',' + t], B = t => id[w + ',' + s2 + ',' + t + ',' + (s1)];
        s1 * s2 > 0 ? this.q(A(-1), B(-1), B(1), A(1)) : this.q(A(-1), A(1), B(1), B(-1));
      } }
      for (const a of [-1, 1]) for (const c of [-1, 1]) for (const d of [-1, 1]) { const i = id['0,' + a + ',' + c + ',' + d], j = id['1,' + c + ',' + d + ',' + a], k = id['2,' + d + ',' + a + ',' + c]; a * c * d > 0 ? this.tri(i, j, k) : this.tri(i, k, j); }
    }
    return this;
  }
  // caixa entre dois pontos (viga), com largura w e altura h
  beam(a, b, w, h, bev = 0.008, up = [0, 1, 0]) {
    const z = norm(sub(b, a)); let x = cross(up, z); if (len(x) < 1e-4) x = [1, 0, 0]; x = norm(x); const y = cross(z, x), c = mul(add(a, b), 0.5), L = len(sub(b, a));
    const m = m4(); m.set([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, c[0], c[1], c[2], 1]);
    this.push(m).box(0, 0, 0, w, h, L, bev, { rot: a[0] * 0.37 + a[2] * 0.61 + a[1], grain: 2 }); return this.pop();
  }
  cyl(a, b, r0, r1 = r0, seg = 10, o = {}) {
    if (this.eco) { if (Math.max(r0, r1) < 0.016 && len(sub(b, a)) < 0.03) return this; seg = Math.max(5, Math.round(seg * 0.5)); }
    const z = norm(sub(b, a)); let x = Math.abs(z[1]) > 0.99 ? [1, 0, 0] : norm(cross([0, 1, 0], z)); const y = cross(z, x), L = len(sub(b, a)), s = this.ts, st = this.n;
    const per = Math.max(1, Math.round(TAU * Math.max(r0, r1) * s * (o.us || 1))), sl = (r0 - r1) / (L || 1);
    for (let j = 0; j <= 1; j++) for (let i = 0; i <= seg; i++) { const t = i / seg * TAU, c = Math.cos(t), k = Math.sin(t), d = [x[0] * c + y[0] * k, x[1] * c + y[1] * k, x[2] * c + y[2] * k], r = j ? r1 : r0; this.v(mad(j ? b : a, d, r), norm(mad(d, z, sl)), i / seg * per, j * L * s); }
    for (let i = 0; i < seg; i++) this.q(st + i, st + i + 1, st + seg + 2 + i, st + seg + 1 + i);
    if (o.cap !== false) for (const [p, r, d] of [[a, r0, -1], [b, r1, 1]]) { if (r < 0.001) continue; const c0 = this.v(p, mul(z, d), 0, 0), q = this.n; for (let i = 0; i <= seg; i++) { const t = i / seg * TAU, c = Math.cos(t), k = Math.sin(t); this.v([p[0] + (x[0] * c + y[0] * k) * r, p[1] + (x[1] * c + y[1] * k) * r, p[2] + (x[2] * c + y[2] * k) * r], mul(z, d), c * r * s, k * r * s); } for (let i = 0; i < seg; i++) d > 0 ? this.tri(c0, q + i, q + i + 1) : this.tri(c0, q + i + 1, q + i); }
    return this;
  }
  // tubo por uma lista de pontos; r pode ser número, lista ou função(t)
  tube(pts, r, seg = 8, o = {}) {
    if (this.eco) seg = Math.max(4, Math.round(seg * 0.5));
    const n = pts.length, s = this.ts, R = i => typeof r === 'function' ? r(i / (n - 1)) : r.length ? r[i] : r; let x = null, L = 0; const rm = o.rm || R(0), per = o.per || Math.max(1, Math.round(TAU * rm * s)), st = this.n, sq = o.sq || 1;
    for (let j = 0; j < n; j++) {
      const t = norm(sub(pts[Math.min(n - 1, j + 1)], pts[Math.max(0, j - 1)])); if (!x) { x = Math.abs(t[1]) > 0.95 ? [1, 0, 0] : cross([0, 1, 0], t); } x = norm(mad(x, t, -dot(x, t))); const y = cross(t, x); if (j) L += len(sub(pts[j], pts[j - 1])); const rr = R(j);
      for (let i = 0; i <= seg; i++) { const a = i / seg * TAU, c = Math.cos(a), k = Math.sin(a) * sq, d = [x[0] * c + y[0] * k, x[1] * c + y[1] * k, x[2] * c + y[2] * k]; let p = mad(pts[j], d, rr); if (o.bump) p = mad(p, d, o.bump(a, j / (n - 1), p) * rr); this.v(p, norm(d), i / seg * per, L * s, o.ao ? o.ao(j / (n - 1)) : 1, o.w ? o.w(j / (n - 1)) : undefined); }
    }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) { const a = st + j * (seg + 1) + i, b = a + seg + 1; this.q(a, a + 1, b + 1, b); }
    if (o.cap) for (const [j, d] of [[0, -1], [n - 1, 1]]) { const t = norm(sub(pts[Math.min(n - 1, j + 1)], pts[Math.max(0, j - 1)])), c = this.v(pts[j], mul(t, d), 0.5, 0.5), b = st + j * (seg + 1); const q = this.n; for (let i = 0; i <= seg; i++) { const k = b + i; this.P.push(this.P[k * 3], this.P[k * 3 + 1], this.P[k * 3 + 2]); const nn = this.m ? norm(mdir(this.m, mul(t, d))) : mul(t, d); this.N.push(nn[0], nn[1], nn[2], this.cur.w); this.U.push(this.U[k * 2] * 0.2, 0); this.A.push(...this.A.slice(k * 4, k * 4 + 4)); this.C.push(...this.C.slice(k * 4, k * 4 + 4)); this.n++; } for (let i = 0; i < seg; i++) d > 0 ? this.tri(c, q + i, q + i + 1) : this.tri(c, q + i + 1, q + i); }
    if (o.smooth) this.recalc(st, this.n, seg);
    return this;
  }
  // refaz normais de um trecho a partir dos triângulos
  recalc(s, e) {
    const acc = new Float64Array((e - s) * 3), key = new Map(), rep = new Int32Array(e - s);
    for (let i = s; i < e; i++) { const k = (this.P[i * 3] * 2e3 | 0) + '_' + (this.P[i * 3 + 1] * 2e3 | 0) + '_' + (this.P[i * 3 + 2] * 2e3 | 0); if (!key.has(k)) key.set(k, i - s); rep[i - s] = key.get(k); }
    for (let i = 0; i < this.I.length; i += 3) { const a = this.I[i], b = this.I[i + 1], c = this.I[i + 2]; if (a < s || a >= e) continue; const p = k => [this.P[k * 3], this.P[k * 3 + 1], this.P[k * 3 + 2]], n = cross(sub(p(b), p(a)), sub(p(c), p(a))); for (const k of [a, b, c]) { const r = rep[k - s] * 3; acc[r] += n[0]; acc[r + 1] += n[1]; acc[r + 2] += n[2]; } }
    for (let i = s; i < e; i++) { const r = rep[i - s] * 3, n = norm([acc[r], acc[r + 1], acc[r + 2]]); this.N[i * 4] = n[0]; this.N[i * 4 + 1] = n[1]; this.N[i * 4 + 2] = n[2]; }
    return this;
  }
  // revolução: perfil [[raio, altura], ...] em torno do eixo y
  lathe(prof, seg, x = 0, y = 0, z = 0) {
    if (this.eco) seg = Math.max(8, Math.round(seg * 0.5));
    const s = this.ts, st = this.n, n = prof.length; let L = 0; const per = Math.max(1, Math.round(TAU * Math.max(...prof.map(p => p[0])) * s));
    for (let j = 0; j < n; j++) { const a = prof[Math.max(0, j - 1)], b = prof[Math.min(n - 1, j + 1)], t = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...t) || 1; if (j) L += Math.hypot(prof[j][0] - prof[j - 1][0], prof[j][1] - prof[j - 1][1]); for (let i = 0; i <= seg; i++) { const k = i / seg * TAU, c = Math.cos(k), q = Math.sin(k); this.v([x + prof[j][0] * c, y + prof[j][1], z - prof[j][0] * q], [t[1] / l * c, -t[0] / l, -t[1] / l * q], i / seg * per, L * s); } }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) { const a = st + j * (seg + 1) + i, b = a + seg + 1; this.q(a, a + 1, b + 1, b); }
    return this;
  }
  ball(c, r, seg = 12, o = {}) {
    if (this.eco && !o.f) seg = Math.max(6, Math.round(seg * 0.5));
    const rr = r.length ? r : [r, r, r], st = this.n, R = Math.max(4, seg >> 1), s = this.ts, per = Math.max(1, Math.round(TAU * rr[0] * s));
    for (let j = 0; j <= R; j++) for (let i = 0; i <= seg; i++) { const a = j / R * PI, b = i / seg * TAU, d = [Math.sin(a) * Math.cos(b), Math.cos(a), -Math.sin(a) * Math.sin(b)]; let k = 1; if (o.f) k = o.f(d); this.v([c[0] + d[0] * rr[0] * k, c[1] + d[1] * rr[1] * k, c[2] + d[2] * rr[2] * k], norm([d[0] / rr[0], d[1] / rr[1], d[2] / rr[2]]), i / seg * per, -j / R * PI * rr[1] * s, o.ao ? o.ao(d) : 1); }
    for (let j = 0; j < R; j++) for (let i = 0; i < seg; i++) { const a = st + j * (seg + 1) + i, b = a + seg + 1; if (j) this.tri(a, b, a + 1); if (j < R - 1) this.tri(a + 1, b, b + 1); }
    if (o.f) this.recalc(st, this.n);
    return this;
  }
  rock(c, r, seed, seg = 12, rough = 0.28) {
    const q = rng(seed), o = [q() * 90, q() * 90, q() * 90], pl = []; for (let i = 0; i < 7; i++) { pl.push([norm([q() * 2 - 1, q() * 1.6 - 0.6, q() * 2 - 1]), 0.62 + q() * 0.28]); }
    this.set({ f: this.cur.f | FLAG_TRI });
    this.ball(c, r, seg, { f: d => { let k = 1 + (noise2(d[0] * 1.6 + o[0] + d[1], d[2] * 1.6 + o[1]) - 0.5) * rough * 2 + (noise2(d[0] * 4 + o[2], d[2] * 4 + d[1] * 4 + o[1]) - 0.5) * rough * 0.7; for (const [n, w] of pl) { const t = dot(d, n) * k; if (t > w) k *= lerp(1, w / t, 0.85); } return k; }, ao: d => clamp(0.62 + d[1] * 0.5, 0.35, 1) });
    this.set({ f: this.cur.f & ~FLAG_TRI }); return this;
  }
  // rocha esculpida: massa irregular cortada por planos de clivagem, com degraus de estrato e fendas.
  // Malha de cubo inflado (sem polos), oclusão nas reentrâncias gravada em cada vértice
  rocha(c, r, seed, n = 12, o = {}) {
    const q = rng(seed), f = [q() * 90, q() * 90, q() * 90], k0 = o.rough ?? 1, pl = [], st = this.n, map = new Map(), D = [], K = []; const an = [], sc = this.cur.f;
    for (let i = 0; i < (o.pl ?? 13); i++) pl.push([norm([q() * 2 - 1, q() * 1.8 - 0.7, q() * 2 - 1]), 0.50 + q() * 0.34]); const ax = norm([q() * 0.9 - 0.45, 1, q() * 0.9 - 0.45]), fr = 3.4 + q() * 2.6;
    const F = d => { const N = (e, u) => noise3(d[0] * e + f[0] + u, d[1] * e + f[1] - u, d[2] * e + f[2]) - 0.5; let k = 1 + N(1.25, 0) * 0.62 * k0 + N(2.7, 9) * 0.32 * k0; for (const [m, w] of pl) { const t = dot(d, m) * k; if (t > w) k *= lerp(1, w / t, 0.93); }
      const a = dot(d, ax) * k * fr + N(1.9, 17) * 2.2, b = a - Math.floor(a); k *= 1 + 0.050 * k0 * (smooth(0, 0.22, b) - smooth(0.72, 1, b)); const g = Math.abs(N(2.1, 31)); k *= 1 - 0.13 * k0 * Math.exp(-g * g * 1500); return k + N(6.5, 41) * 0.095 * k0 + N(13, 53) * 0.05 * k0; };
    const idx = (d) => { const l = Math.hypot(...d), e = [d[0] / l, d[1] / l, d[2] / l], key = e.map(x => Math.round(x * 4096)).join(); let i = map.get(key); if (i === undefined) { i = D.length; map.set(key, i); D.push(e); K.push(F(e)); an.push([]); } return i; }; const T = [];
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const P = (u, v) => { const x = Math.tan((u / n * 2 - 1) * PI / 4), y = Math.tan((v / n * 2 - 1) * PI / 4), d = [0, 0, 0]; d[a] = s; d[(a + 1) % 3] = x; d[(a + 2) % 3] = y * s; return idx(d); }; const A = P(i, j), B = P(i + 1, j), C = P(i + 1, j + 1), E = P(i, j + 1); (i + j) & 1 ? T.push(A, B, C, A, C, E) : T.push(A, B, E, B, C, E); }
    for (let i = 0; i < T.length; i += 3) for (let e = 0; e < 3; e++) { an[T[i + e]].push(T[i + (e + 1) % 3]); }
    this.set({ f: sc | FLAG_TRI }); D.forEach((d, i) => { let m = 0; for (const j of an[i]) m += K[j]; m /= Math.max(1, an[i].length); const cv = clamp(1 + (K[i] - m) * 11, 0.45, 1.18); this.v([c[0] + d[0] * r[0] * K[i], c[1] + d[1] * r[1] * K[i], c[2] + d[2] * r[2] * K[i]], d, 0, 0, clamp((0.70 + d[1] * 0.42) * cv, 0.22, 1)); });
    for (let i = 0; i < T.length; i += 3) this.tri(st + T[i], st + T[i + 1], st + T[i + 2]); this.recalc(st, this.n); this.set({ f: sc }); return this;
  }
  // polígono 2D (x,y) extrudado em z
  extrude(poly, z0, z1, o = {}) {
    const n = poly.length, s = this.ts, area = poly.reduce((a, p, i) => { const q = poly[(i + 1) % n]; return a + p[0] * q[1] - q[0] * p[1]; }, 0); if (area < 0) poly = poly.slice().reverse();
    for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n], d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d) || 1, m = [d[1] / l, -d[0] / l, 0]; this.quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1], { n: m }); }
    if (o.cap !== false) { const T = earcut(poly); for (const [z, d] of [[z0, -1], [z1, 1]]) { const st = this.n; for (const p of poly) this.v([p[0], p[1], z], [0, 0, d], p[0] * s, p[1] * s); for (let i = 0; i < T.length; i += 3) d > 0 ? this.tri(st + T[i], st + T[i + 1], st + T[i + 2]) : this.tri(st + T[i], st + T[i + 2], st + T[i + 1]); } }
    return this;
  }
  bounds() { const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (let i = 0; i < this.P.length; i += 3) for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k], this.P[i + k]); b[k] = Math.max(b[k], this.P[i + k]); } return [a, b]; }
  build(o = {}) {
    const n = this.n, buf = new ArrayBuffer(n * VB), f = new Float32Array(buf), i8 = new Int8Array(buf), u8 = new Uint8Array(buf);
    for (let i = 0; i < n; i++) {
      const w = i * 8, b = i * VB; f[w] = this.P[i * 3]; f[w + 1] = this.P[i * 3 + 1]; f[w + 2] = this.P[i * 3 + 2];
      for (let k = 0; k < 4; k++) { i8[b + 12 + k] = clamp(Math.round(this.N[i * 4 + k] * 127), -127, 127); u8[b + 24 + k] = this.A[i * 4 + k]; u8[b + 28 + k] = clamp(k < 3 ? this.C[i * 4 + k] * 255 : this.C[i * 4 + k] * 255, 0, 255); }
      f[w + 4] = this.U[i * 2]; f[w + 5] = this.U[i * 2 + 1];
    }
    const bd = n ? this.bounds() : [[0, 0, 0], [0, 0, 0]], m = upload(buf, new Uint32Array(this.I)); m.min = bd[0]; m.max = bd[1]; m.c = mul(add(bd[0], bd[1]), 0.5); m.r = len(sub(bd[1], bd[0])) / 2; m.tris = this.I.length / 3; Object.assign(m, o);
    this.P = this.N = this.U = this.A = this.C = this.I = null; return m;
  }
}

// triangulação simples por orelhas
export function earcut(p) {
  const idx = p.map((_, i) => i), o = []; const cr = (a, b, c) => (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]); let g = 0;
  while (idx.length > 3 && g++ < 5000) { let ok = false; for (let i = 0; i < idx.length; i++) { const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length]; if (cr(a, b, c) <= 1e-9) continue; if (idx.some(k => k !== a && k !== b && k !== c && cr(a, b, k) >= 0 && cr(b, c, k) >= 0 && cr(c, a, k) >= 0)) continue; o.push(a, b, c); idx.splice(i, 1); ok = true; break; } if (!ok) break; }
  if (idx.length === 3) o.push(...idx); return o;
}

// atributos de instância padrão = identidade
export function defaultInstance() { gl.vertexAttrib4f(5, 1, 0, 0, 0); gl.vertexAttrib4f(6, 0, 1, 0, 0); gl.vertexAttrib4f(7, 0, 0, 1, 0); gl.vertexAttrib4f(8, 1, 1, 1, 0); }

export function layoutStatic() {
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, VB, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, VB, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, VB, 16);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, false, VB, 24);
  gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, VB, 28);
}
export function upload(buf, idx) {
  const vb = gl.createBuffer(), ib = gl.createBuffer(), vao = gl.createVertexArray();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW); layoutStatic();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); gl.bindVertexArray(null);
  return { vao, vb, ib, count: idx.length };
}

// instâncias: o mesmo buffer dinâmico atende todos os conjuntos
export const ISTRIDE = 64;
export class InstanceSet {
  constructor(lods, items, o = {}) { // lods: [{mesh, dist}], items: [{m:Float32Array(16)|..., c:[r,g,b], s:seed}]
    this.lods = lods; this.n = items.length; this.data = new Float32Array(this.n * 16); this.pos = new Float32Array(this.n * 4); Object.assign(this, { shadow: true, reflect: true, foliage: false, maxDist: 1e9, ...o });
    items.forEach((it, i) => {
      const m = it.m, d = this.data, k = i * 16; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) d[k + r * 4 + c] = m[c * 4 + r];
      const c = it.c || [1, 1, 1]; d[k + 12] = c[0]; d[k + 13] = c[1]; d[k + 14] = c[2]; d[k + 15] = it.s ?? 0;
      const sc = Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10])), L = lods[0].mesh, w = mpoint(m, L.c); this.pos[i * 4] = w[0]; this.pos[i * 4 + 1] = w[1]; this.pos[i * 4 + 2] = w[2]; this.pos[i * 4 + 3] = L.r * sc;
    });
  }
}
void ATTR; void v3; void PI;
