// Vegetação da mata do Ingá: árvores de dossel, palmeiras, bambu, samambaias,
// guaimbés, taboas. Cada tipo é uma malha; a floresta inteira é instanciada.
import { Mesh } from './mesh.js';
import { M, F } from './textures.js';
import { add, sub, mul, mad, cross, dot, norm, len, lerp, mix3, rng, TAU, PI, clamp, smooth, qaxis, qrot, noise2 } from './math.js';

const UP = [0, 1, 0];
// cartão de folhas preso em p, crescendo na direção d; curva de leve no meio
function card(g, p, d, side, L, W, o) {
  const n0 = norm(cross(side, d)), bend = o.bend ?? 0.22, C = o.center, st = g.n, u0 = o.u0 ?? 0, u1 = o.u1 ?? 1;
  const rows = o.rows || 2;
  for (let j = 0; j <= rows; j++) {
    const t = j / rows, q = mad(mad(p, d, L * t), n0, -bend * L * t * t);
    for (const s of [-1, 1]) {
      const w = mad(q, side, s * W * 0.5); let n = n0;
      if (C) { const out = norm(sub(w, C)); n = norm(add(mul(out, 0.75), mul(n0, dot(n0, out) > 0 ? 0.35 : -0.35))); } else if (o.nup) n = norm(add(mul(n0, 0.35), mul(UP, o.nup)));
      const a = o.ao ? o.ao(w, t) : 1; g.v(w, n, s < 0 ? u0 : u1, (o.v0 ?? 0) + t * (o.vh ?? 1), a, clamp((o.sway ?? 0.4) * (0.35 + 0.65 * t), 0, 1));
    }
  }
  for (let j = 0; j < rows; j++) { const a = st + j * 2; g.q(a, a + 1, a + 3, a + 2); }
}
const leafMat = (g, l, c = [1, 1, 1], tr = 0.8, r = 1) => g.mat({ l, c, r, m: tr, us: 1 });

// ---------- árvore de dossel ----------
export function canopyTree(o) {
  const { seed, h, r0, R, leaf, bark = M.BARK, cards = 260, size = 1.7, lod = 0, tint = [1, 1, 1], btr = 1, open = 0.5, vines = 0, barkTint = [1, 1, 1] } = o;
  const q = rng(seed), W = new Mesh(), G = new Mesh(); W.mat({ l: bark, c: barkTint }); leafMat(G, leaf, tint);
  const trunk = [], bh = h * open, ph = q() * TAU, lean = [(q() - 0.5) * 0.12, 0, (q() - 0.5) * 0.12]; const N = lod ? 5 : 11;
  for (let i = 0; i <= N; i++) { const t = i / N, y = -0.35 + t * (bh + 0.35); trunk.push([lean[0] * y + Math.sin(y * 0.55 + ph) * 0.10 * t * 2, y, lean[2] * y + Math.cos(y * 0.47 + ph) * 0.10 * t * 2]); }
  const nb = 4 + (seed % 3), sg = lod ? 6 : 14;
  W.tube(trunk, t => r0 * (1 - 0.42 * t) * (1 + 0.55 * Math.exp(-Math.max(0, t * bh) * 1.7)), sg, { rm: r0, bump: lod ? null : (a, t) => { const y = t * bh, f = Math.exp(-y * 1.05) * btr; return f * 0.85 * Math.pow(Math.max(0, Math.cos((a * nb + ph) * 0.5) ** 2), 3) + (noise2(a * 3 / 1 + 5, y * 1.3) - 0.5) * 0.10; }, smooth: !lod, ao: t => clamp(0.55 + t * 3, 0, 1) });
  const top = trunk[N], C = [top[0], h * 0.80, top[2]], tips = [];
  const branch = (p, d, L, r, dep) => {
    const pts = [p], n = lod ? 3 : 5; let c = p, dd = d; for (let i = 1; i <= n; i++) { dd = norm(add(add(dd, mul(UP, 0.10 + dep * 0.02)), [(q() - 0.5) * 0.34, (q() - 0.5) * 0.18, (q() - 0.5) * 0.34])); c = mad(c, dd, L / n); pts.push(c); }
    if (!(lod && dep > 1)) W.tube(pts, t => r * (1 - 0.72 * t), lod ? 4 : dep ? 5 : 8, { rm: r, ao: () => 0.75 });
    for (let i = Math.max(1, n - 2); i <= n; i++) tips.push([pts[i], dd, dep]);
    if (dep < 2) { const k = dep ? 3 : 4; for (let i = 0; i < k; i++) { const t = 0.35 + 0.6 * i / k, j = Math.min(n - 1, Math.floor(t * n)), a = q() * TAU, sd = norm(add(mul(dd, 0.75), [Math.cos(a) * 0.85, 0.20 + q() * 0.35, Math.sin(a) * 0.85])); branch(pts[j], sd, L * (0.52 + q() * 0.18), r * 0.52, dep + 1); } }
  };
  const nm = 5 + (seed % 3); for (let i = 0; i < nm; i++) { const a = ph + i / nm * TAU + (q() - 0.5) * 0.5, y = N - (i % 3 === 2 ? 2 : i % 2), el = 0.35 + q() * 0.7; branch(trunk[Math.max(1, y)], norm([Math.cos(a), el, Math.sin(a)]), R * (0.72 + q() * 0.3), r0 * (0.34 + q() * 0.1), 0); }
  branch(top, norm([(q() - 0.5) * 0.5, 1, (q() - 0.5) * 0.5]), h * 0.26, r0 * 0.42, 0);
  const ao = p => { const e = Math.hypot((p[0] - C[0]) / R, (p[1] - C[1]) / (h * 0.30), (p[2] - C[2]) / R); return clamp(0.24 + 0.76 * smooth(0.25, 1.05, e) - 0.22 * smooth(0, -h * 0.2, p[1] - C[1]), 0.15, 1); };
  for (let i = 0; i < cards; i++) {
    const [p, d] = tips[i % tips.length], a = q() * TAU, out = norm(sub(p, C)); const pp = add(p, [(q() - 0.5) * size * 0.75, (q() - 0.5) * size * 0.55, (q() - 0.5) * size * 0.75]);
    const dir = norm(add(add(mul(out, 0.7), mul(d, 0.4)), [Math.cos(a) * 0.75, (q() - 0.45) * 0.9, Math.sin(a) * 0.75])); const side = norm(cross(dir, norm([q() - 0.5, 0.9, q() - 0.5]))); const s = size * (0.75 + q() * 0.5); const k = 0.86 + q() * 0.28; G.set({ c: [tint[0] * k, tint[1] * k, tint[2] * (k * 0.96)] });
    card(G, mad(pp, dir, -s * 0.35), dir, side, s, s, { center: C, ao, sway: 0.55, bend: 0.18 + q() * 0.15 });
  }
  if (vines && !lod) { G.set({ l: F.VINE, c: [0.9, 0.95, 0.9] }); for (let i = 0; i < vines; i++) { const [p] = q.pick(tips), a = q() * TAU, L = 2.2 + q() * 2.6; card(G, add(p, [0, 0.1, 0]), [0, -1, 0], [Math.cos(a), 0, Math.sin(a)], L, 1.3, { v0: 1, vh: -1, sway: 0.7, bend: 0.03, ao: () => 0.8, rows: 3 }); } }
  return { wood: W, leaves: G, trunk: r0, h, R };
}

// ---------- palmeira jerivá ----------
export function palm(o) {
  const { seed, h, lod = 0, fronds = 15, L = 3.1 } = o, q = rng(seed), W = new Mesh(), G = new Mesh(); const r = 0.15, pts = [], a0 = q() * TAU, cv = 0.25 + q() * 0.5, N = lod ? 5 : 16;
  for (let i = 0; i <= N; i++) { const t = i / N; pts.push([Math.cos(a0) * cv * t * t, -0.3 + t * (h + 0.3), Math.sin(a0) * cv * t * t]); }
  W.mat({ l: M.BARK2, c: [0.86, 0.84, 0.8] }).tube(pts, t => r * (1 + 0.5 * Math.exp(-t * h * 2.2)) * (lod ? 1 : 1 + 0.06 * Math.sin(t * h * 34)), lod ? 6 : 12, { rm: r });
  const T = pts[N]; W.mat({ l: M.BARK, c: [0.75, 0.7, 0.55] }).tube([T, add(T, [0, 0.35, 0]), add(T, [0, 0.7, 0])], [r * 1.25, r * 1.5, r * 0.5], 8);
  leafMat(G, F.PALM, [1, 1, 1], 0.75); const S = lod ? 3 : 7, top = add(T, [0, 0.55, 0]);
  for (let f = 0; f < fronds; f++) {
    const a = a0 + f * 2.39996, e = 1.25 - 1.55 * f / fronds + (q() - 0.5) * 0.15, l = L * (0.85 + q() * 0.3), o2 = [Math.cos(a), 0, Math.sin(a)], sd = [-Math.sin(a), 0, Math.cos(a)]; let p = top, el = e; const st = G.n; const k = 0.85 + q() * 0.25; G.set({ c: f > fronds - 3 ? [1.05, 0.86, 0.55] : [k, k, k] });
    for (let j = 0; j <= S; j++) { const t = j / S, d = [o2[0] * Math.cos(el), Math.sin(el), o2[2] * Math.cos(el)], n = norm(cross(sd, d)); const up = n[1] < 0 ? mul(n, -1) : n, w = 0.62; for (const s of [-1, 0, 1]) G.v(add(mad(p, sd, s * w), mul(up, s ? -0.16 : 0)), norm(add(up, mul(sd, s * 0.4))), 0.5 + s * 0.5, t * 0.99, clamp(0.5 + t * 0.6, 0, 1), 0.15 + t * 0.8); p = mad(p, d, l / S); el -= 1.75 / S * (0.55 + t); }
    for (let j = 0; j < S; j++) for (let c = 0; c < 2; c++) { const b = st + j * 3 + c; G.q(b, b + 1, b + 4, b + 3); }
  }
  return { wood: W, leaves: G, trunk: r, h: h + 1.5, R: L * 0.8 };
}

// ---------- touceira de bambu ----------
export function bamboo(o) {
  const { seed, h = 8, n = 18, R = 0.9, lod = 0 } = o, q = rng(seed), W = new Mesh(), G = new Mesh(); leafMat(G, F.BAMBOO, [1, 1, 1], 0.85);
  for (let i = 0; i < n; i++) {
    const a = q() * TAU, d = Math.sqrt(q()) * R, b = [Math.cos(a) * d, -0.2, Math.sin(a) * d], hh = h * (0.7 + q() * 0.35), ln = 0.10 + q() * 0.22, pts = [], N = lod ? 4 : 9, g = 0.8 + q() * 0.3; for (let k = 0; k <= N; k++) { const t = k / N; pts.push([b[0] + Math.cos(a) * ln * hh * t * t * 1.2, -0.2 + hh * t * (1 - 0.08 * t), b[2] + Math.sin(a) * ln * hh * t * t * 1.2]); }
    W.mat({ l: M.POLY, c: [0.60 * g, 0.62 * g, 0.28 * g], r: 0.7 }).tube(pts, t => 0.032 * (1 - 0.75 * t) * (1 + (lod ? 0 : 0.12 * Math.pow(Math.abs(Math.sin(t * hh * 7)), 30))), lod ? 3 : 6, { rm: 0.03, w: t => t * 0.5 });
    const m = lod ? 4 : 11; for (let k = 0; k < m; k++) { const t = 0.32 + 0.66 * k / m, j = Math.min(N - 1, Math.floor(t * N)), p = mix3(pts[j], pts[j + 1], t * N - j), an = q() * TAU, dir = norm([Math.cos(an), 0.15 + q() * 0.4, Math.sin(an)]), s = (lod ? 1.7 : 1.05) * (0.8 + q() * 0.4); card(G, p, dir, norm(cross(dir, UP)), s, s, { nup: 0.8, sway: 0.8, bend: 0.35, ao: () => 0.55 + 0.45 * t }); }
  }
  return { wood: W, leaves: G, trunk: R, h, R: 2.2 };
}

// ---------- sub-bosque ----------
export function shrub(o) {
  const { seed, leaf, n = 16, H = 1.2, R = 0.8, size = 1.0, tint = [1, 1, 1], upr = 0.5, tr = 0.8 } = o, q = rng(seed), G = new Mesh(); leafMat(G, leaf, tint, tr); const C = [0, H * 0.35, 0];
  for (let i = 0; i < n; i++) { const a = i * 2.39996 + q() * 0.5, t = (i + 0.5) / n, el = lerp(1.35, upr * 0.5, Math.sqrt(t)), dir = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)], k = 0.82 + q() * 0.32; G.set({ c: tint.map(x => x * k) }); const s = size * (0.8 + q() * 0.45); card(G, [Math.cos(a) * R * 0.22 * t, H * 0.02 + q() * H * 0.28 * (1 - t), Math.sin(a) * R * 0.22 * t], dir, [-Math.sin(a), 0, Math.cos(a)], s, s, { center: C, sway: 0.5, bend: 0.28, ao: (w, v) => clamp(0.32 + 0.75 * v, 0, 1) }); }
  return G;
}
// cartões cruzados saindo do chão (capim, taboa, samambaia)
export function tuft(o) {
  const { seed, leaf, n = 3, H = 0.5, W = 0.6, lean = 0.12, tint = [1, 1, 1], sway = 0.6, rows = 2, nup = 0.9, spread = 0 } = o, q = rng(seed), G = new Mesh(); leafMat(G, leaf, tint, 0.85);
  for (let i = 0; i < n; i++) { const a = i / n * PI + q() * 0.6, sd = [Math.cos(a), 0, Math.sin(a)], f = [-Math.sin(a), 0, Math.cos(a)], s = 0.85 + q() * 0.3; const k = 0.88 + q() * 0.24; G.set({ c: tint.map(x => x * k) }); card(G, [(q() - 0.5) * spread, -0.03, (q() - 0.5) * spread], norm(add(UP, mul(f, (q() - 0.5) * 2 * lean))), sd, H * s, W * s, { nup, sway, bend: (q() - 0.5) * 0.35, rows, ao: (w, v) => clamp(0.25 + 1.1 * v, 0, 1) }); }
  return G;
}
// bola de topiaria do jardim japonês
export function topiary(o) {
  const { seed, balls, n = 46, lod = 0 } = o, q = rng(seed), G = new Mesh(), W = new Mesh(); W.mat({ l: M.BARK, c: [0.8, 0.75, 0.7] });
  leafMat(G, F.SHRUB, [0.86, 1, 0.8], 0.6); let py = -0.1; for (const [y, r] of balls) { W.cyl([0, py, 0], [0, y, 0], 0.05, 0.035, 6, { cap: false }); py = y; const m = lod ? n >> 2 : n, sz = (lod ? 1.5 : 0.95) * r;
    for (let i = 0; i < m; i++) { const z = 1 - 2 * (i + 0.5) / m, a = i * 2.39996, s = Math.sqrt(1 - z * z), d = [s * Math.cos(a), z, s * Math.sin(a)], sd = norm(cross(d, [q() - 0.5, q() - 0.5, q() - 0.5])), t = norm(cross(sd, d)); const c = add([0, y, 0], mul(d, r * 0.86)), k = 0.85 + q() * 0.25; G.set({ c: [0.86 * k, k, 0.8 * k] }); card(G, mad(c, t, -sz * 0.6), norm(add(t, mul(d, 0.15))), sd, sz * 1.2, sz * 1.2, { center: [0, y, 0], sway: 0.12, bend: 0.30, ao: w => clamp(0.55 + 0.45 * (w[1] - y) / r, 0.25, 1) }); } }
  return { wood: W, leaves: G };
}
// folhas soltas no chão: um punhado por instância
export function litter(seed, n = 26, R = 1.0) {
  const q = rng(seed), G = new Mesh(); leafMat(G, F.SINGLE, [1, 1, 1], 0.35, 0.85);
  for (let i = 0; i < n; i++) { const a = q() * TAU, d = Math.sqrt(q()) * R, y = 0.012 + q() * 0.03, yw = q() * TAU, s = 0.075 + q() * 0.085, sd = [Math.cos(yw), (q() - 0.5) * 0.5, Math.sin(yw)], dr = norm(cross(UP, sd)), c = q.int(0, 15), u = (c % 4) / 4, v = Math.floor(c / 4) / 4; const p = [Math.cos(a) * d, y, Math.sin(a) * d], st = G.n, cu = (q() - 0.3) * 0.5; const e = mad(p, sd, s);
    for (const [pt, uu] of [[p, u], [add(mad(p, sd, s * 0.5), [0, cu * s, 0]), u + 0.125], [e, u + 0.25]]) for (const k of [-1, 1]) G.v(mad(pt, dr, k * s * 0.42), norm([dr[0] * k * 0.3, 1, dr[2] * k * 0.3]), uu, v + (k * 0.5 + 0.5) * 0.25, 0.95, 0);
    G.q(st, st + 2, st + 3, st + 1); G.q(st + 2, st + 4, st + 5, st + 3); }
  return G;
}
// árvore distante: dois cartões cruzados com o retrato da árvore
export function impostor(layer, W, H, y0) {
  const G = new Mesh(); leafMat(G, layer, [1, 1, 1], 0.6); for (const a of [0, PI / 2]) { const s = [Math.cos(a), 0, Math.sin(a)], st = G.n; for (const [y, v] of [[y0, 0], [y0 + H, 1]]) for (const k of [-1, 1]) G.v([s[0] * k * W / 2, y, s[2] * k * W / 2], norm([s[0] * k * 0.6, 0.35 + v * 0.5, s[2] * k * 0.6]), k * 0.5 + 0.5, v, 0.45 + 0.55 * v, v * 0.3); G.q(st, st + 1, st + 3, st + 2); }
  return G;
}
void qaxis; void qrot; void len; void lerp;
