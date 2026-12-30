// Aparelhos de mão. Origem no punho, frente em +z, topo em +y.
import { Mesh, FLAG_EMIS, earcut } from './mesh.js';
import { M } from './textures.js';
import { trs, qx, qz, qy, norm, TAU } from './math.js';
const poly = (g, c = [0.055, 0.057, 0.06], r = 0.9) => g.mat({ l: M.POLY, c, r, us: 3.4 }), steel = (g, c = [0.10, 0.10, 0.108], r = 0.8) => g.mat({ l: M.POLY, c: c.map(v => v * 0.62), r: r * 0.72, m: 0.42, us: 6 }); // aço oxidado: grão bem fino, sem mancha
const tilt = (g, x, y, z, a, f) => { g.push(trs([x, y, z], qx(a))); f(); g.pop(); };
const glow = (g, c, e) => g.mat({ l: M.POLY, c, f: FLAG_EMIS, e });
// peça recortada de lado: perfil [z, y], espessura w. O chanfro sai mais claro, como aresta gasta de uso.
function slab(g, pts, w, b = 0.003, x = 0, gasto = 1.45) {
  const n = pts.length; let A = 0; for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; A += p[0] * q[1] - q[0] * p[1]; } if (A < 0) pts = pts.slice().reverse();
  const E = pts.map((p, i) => { const q = pts[(i + 1) % n], d = [q[0] - p[0], q[1] - p[1]], l = Math.hypot(d[0], d[1]) || 1; return [d[1] / l, -d[0] / l]; });
  const I = pts.map((p, i) => { const a = E[(i + n - 1) % n], c = E[i], m = [a[0] + c[0], a[1] + c[1]], l = Math.hypot(m[0], m[1]) || 1, k = Math.min(2.2, 1 / Math.max(0.3, (m[0] * c[0] + m[1] * c[1]) / l)); return [p[0] - m[0] / l * b * k, p[1] - m[1] / l * b * k]; });
  const V = (X, p) => [x + X, p[1], p[0]], h = w / 2, c0 = g.cur.c, r0 = g.cur.r, cg = c0.map(v => Math.min(1, v * gasto + 0.010));
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, N = [0, E[i][1], E[i][0]]; g.quad(V(h - b, pts[i]), V(h - b, pts[j]), V(b - h, pts[j]), V(b - h, pts[i]), { n: N }); g.set({ c: cg, r: r0 * 0.95 }); g.quad(V(h, I[i]), V(h, I[j]), V(h - b, pts[j]), V(h - b, pts[i]), { n: norm([0.75, N[1], N[2]]) }); g.quad(V(b - h, pts[i]), V(b - h, pts[j]), V(-h, I[j]), V(-h, I[i]), { n: norm([-0.75, N[1], N[2]]) }); g.set({ c: c0, r: r0 }); }
  const T = earcut(I), s = g.ts; for (const d of [-1, 1]) { const st = g.n; for (const p of I) g.v(V(h * d, p), [d, 0, 0], p[0] * s, p[1] * s); for (let i = 0; i < T.length; i += 3) d < 0 ? g.tri(st + T[i], st + T[i + 1], st + T[i + 2]) : g.tri(st + T[i], st + T[i + 2], st + T[i + 1]); } return g;
}
// interferidor: punho emborrachado, corpo com tela atrás e uma antena em anel. Só manda um pulso que apaga aparelho por perto.
export function pulsador() {
  const g = new Mesh(); poly(g, [0.075, 0.085, 0.070], 0.95); slab(g, [[0.016, 0.014], [0.008, -0.042], [-0.010, -0.104], [-0.050, -0.098], [-0.040, -0.048], [-0.030, 0.014]], 0.0290, 0.0070); for (let i = 0; i < 7; i++) for (const s of [-1, 1]) g.box(s * 0.0147, -0.016 - i * 0.0115, -0.014 - i * 0.0036, 0.0014, 0.0040, 0.026, 0.0006);
  poly(g, [0.16, 0.18, 0.14], 0.8); g.box(0, 0.040, -0.006, 0.058, 0.054, 0.040, 0.0085); poly(g, [0.03, 0.03, 0.033], 0.7); g.box(0, 0.042, -0.0265, 0.046, 0.038, 0.0030, 0.0010); glow(g, [0.18, 0.85, 1.0], 0.55); g.box(0, 0.042, -0.0284, 0.038, 0.030, 0.0010, 0.0003); poly(g, [0.02, 0.05, 0.06], 0.8); for (let i = 0; i < 5; i++) g.box(-0.013 + i * 0.0065, 0.038 + Math.sin(i * 1.7) * 0.005, -0.0290, 0.0024, 0.010 + 0.010 * Math.abs(Math.sin(i * 2.1)), 0.0006, 0.0002);
  steel(g, [0.13, 0.13, 0.14], 0.7); g.cyl([0, 0.066, -0.004], [0, 0.082, -0.004], 0.0060, 0.0050, 12); const R = 0.046, P = []; for (let i = 0; i <= 20; i++) { const t = i / 20 * TAU - TAU / 4; P.push([Math.cos(t) * R, 0.082 + R + Math.sin(t) * R, -0.004]); } g.tube(P, 0.0048, 8); glow(g, [0.18, 0.85, 1.0], 0.8); g.cyl([0, 0.082 + R, -0.007], [0, 0.082 + R, -0.001], 0.0090, 0.0090, 14); steel(g, [0.13, 0.13, 0.14], 0.7); for (const s of [-1, 1]) g.cyl([s * 0.008, 0.082 + R, -0.004], [s * R, 0.082 + R, -0.004], 0.0022, 0.0022, 6); return g.build();
}
// rádio de mão dos vigias
export function radio() { const g = new Mesh(); poly(g, [0.045, 0.047, 0.050], 0.85); g.box(0, 0.004, 0.040, 0.054, 0.031, 0.108, 0.0060); g.set({ c: [0.02, 0.02, 0.022], r: 1 }); for (let i = 0; i < 5; i++) g.box(0, -0.0125, 0.030 + i * 0.0075, 0.034, 0.0016, 0.0028, 0.0004); g.cyl([0.0165, 0.004, 0.092], [0.0165, 0.004, 0.106], 0.0070, 0.0062, 12); g.cyl([0.0165, 0.004, 0.106], [0.0165, 0.004, 0.186], 0.0044, 0.0034, 10); g.cyl([-0.012, 0.004, 0.092], [-0.012, 0.004, 0.104], 0.0070, 0.0070, 12); glow(g, [1.0, 0.45, 0.10], 0.9); g.box(-0.018, -0.0125, 0.082, 0.0050, 0.0016, 0.0050, 0.0004); return g.build(); }
export function torch() { const g = new Mesh(); poly(g, [0.05, 0.05, 0.055], 0.7); g.cyl([0, 0, -0.055], [0, 0, 0.075], 0.0145, 0.0145, 18); for (let i = 0; i < 9; i++) g.cyl([0, 0, -0.040 + i * 0.010], [0, 0, -0.0355 + i * 0.010], 0.0152, 0.0152, 18, { cap: false }); g.cyl([0, 0, 0.075], [0, 0, 0.112], 0.0145, 0.0210, 20); g.cyl([0, 0, 0.112], [0, 0, 0.130], 0.0215, 0.0215, 20, { cap: false }); g.set({ c: [0.02, 0.02, 0.022] }); for (let i = 0; i < 6; i++) { const t = i / 6 * TAU; g.box(Math.cos(t) * 0.0212, Math.sin(t) * 0.0212, 0.121, 0.0036, 0.0036, 0.0120, 0.0008); } g.set({ c: [0.30, 0.05, 0.03] }); g.cyl([0, 0.0140, 0.052], [0, 0.0168, 0.052], 0.0050, 0.0050, 10); return g.build(); }
export function torchLens() { const g = new Mesh(); glow(g, [1, 0.98, 0.94], 1); g.cyl([0, 0, 0.124], [0, 0, 0.127], 0.0195, 0.0195, 14); return g.build(); }
export function lureMesh() { const g = new Mesh(); poly(g, [0.08, 0.09, 0.07], 0.9); g.cyl([0, -0.035, 0], [0, 0.035, 0], 0.030, 0.030, 18); for (const y of [-0.026, 0.022]) g.cyl([0, y, 0], [0, y + 0.004, 0], 0.0312, 0.0312, 18, { cap: false }); glow(g, [1.0, 0.55, 0.1], 0.8); g.cyl([0, 0.036, 0], [0, 0.040, 0], 0.012, 0.012, 10); return g.build(); }
export function intelMesh() { const g = new Mesh(); g.mat({ l: M.PLASTER, c: [0.62, 0.50, 0.33], r: 0.9 }); g.box(0, 0.010, 0, 0.23, 0.018, 0.31, 0.004); g.mat({ l: M.PLASTER, c: [0.92, 0.90, 0.84], r: 0.9 }); g.push(trs([0.01, 0.021, 0.004], qy(0.05))); g.box(0, 0, 0, 0.205, 0.004, 0.285, 0.001); g.pop(); poly(g, [0.65, 0.10, 0.08], 0.8); g.box(-0.05, 0.0245, 0.08, 0.07, 0.002, 0.03, 0.0005); return g.build(); }

// ---------- óculos de visão noturna: um tubo só, preso por um braço articulado ao suporte do capacete ----------
const torno = (g, P, seg = 26) => { for (let i = 0; i < P.length - 1; i++) g.lathe([P[i], P[i + 1]], seg); };
function serrilha(g, r0, r1, y0, y1, n) { // anel recartilhado, dente por dente
  const p = (k, y) => { const a = (Math.floor(k / 4) + [0, 0.22, 0.50, 0.72][((k % 4) + 4) % 4]) / n * TAU, r = [r0, r1, r1, r0][((k % 4) + 4) % 4]; return [Math.cos(a) * r, y, -Math.sin(a) * r]; };
  for (let k = 0; k < n * 4; k++) g.quad(p(k, y0), p(k + 1, y0), p(k + 1, y1), p(k, y1)); for (const [y, d] of [[y0, -1], [y1, 1]]) { const c = g.v([0, y, 0], [0, d, 0], 0, 0), q = g.n; for (let k = 0; k <= n * 4; k++) { const v = p(k, y); g.v(v, [0, d, 0], v[0] * g.ts, v[2] * g.ts); } for (let k = 0; k < n * 4; k++) d > 0 ? g.tri(c, q + k, q + k + 1) : g.tri(c, q + k + 1, q + k); }
}
// origem no meio do tubo, frente em +z, ocular em -z; o braço em J sobe até o pino do suporte
export const NV_PINO = [0.0325, 0.0597, -0.004];
export function monoculo() {
  const g = new Mesh(), corpo = [0.075, 0.080, 0.068], borr = [0.030, 0.030, 0.031]; g.push(trs([0, 0, 0], qx(TAU / 4)));
  poly(g, borr, 1.05); torno(g, [[0.0128, -0.0440], [0.0146, -0.0500], [0.0168, -0.0522], [0.0196, -0.0514], [0.0207, -0.0484], [0.0202, -0.0455], [0.0186, -0.0425], [0.0176, -0.0385], [0.0150, -0.0380]]); // copo de borracha da ocular
  serrilha(g, 0.0178, 0.0190, -0.0375, -0.0290, 26); poly(g, corpo, 0.80); torno(g, [[0.0150, -0.0285], [0.0174, -0.0285], [0.0180, -0.0275], [0.0180, -0.0020], [0.0186, -0.0005], [0.0186, 0.0060], [0.0176, 0.0080], [0.0176, 0.0185], [0.0150, 0.0190]], 30);
  poly(g, borr, 1.0); serrilha(g, 0.0212, 0.0227, 0.0195, 0.0375, 30); poly(g, corpo, 0.75); torno(g, [[0.0150, 0.0380], [0.0204, 0.0380], [0.0212, 0.0390], [0.0212, 0.0490], [0.0221, 0.0500], [0.0221, 0.0552], [0.0214, 0.0562], [0.0186, 0.0562], [0.0176, 0.0530]], 30);
  g.mat({ l: M.POLY, c: [0.030, 0.052, 0.050], r: 0.06, m: 0.55, us: 0.01 }); g.lathe([[0.0177, 0.0520], [0.0140, 0.0536], [0.0090, 0.0548], [0.0040, 0.0554], [0.0001, 0.0555]], 26); // lente da frente, tratada
  steel(g, [0.16, 0.16, 0.155], 0.7); for (let i = 0; i < 3; i++) { const a = 0.5 + i / 3 * TAU; g.cyl([Math.cos(a) * 0.0208, 0.0440, -Math.sin(a) * 0.0208], [Math.cos(a) * 0.0218, 0.0440, -Math.sin(a) * 0.0218], 0.0016, 0.0016, 8); }
  g.pop(); poly(g, corpo, 0.82); g.cyl([0.0205, -0.0085, -0.0250], [0.0205, -0.0085, 0.0085], 0.0092, 0.0092, 18); g.box(0.0150, -0.0040, -0.0082, 0.0120, 0.0150, 0.0320, 0.0025); poly(g, borr, 0.9); g.cyl([0.0205, -0.0085, 0.0085], [0.0205, -0.0085, 0.0150], 0.0098, 0.0092, 18); steel(g, [0.18, 0.18, 0.175], 0.7); g.box(0.0205, -0.0085, 0.0151, 0.0110, 0.0018, 0.0010, 0.0003); // pilha, com a fenda da moeda
  poly(g, borr, 0.9); g.cyl([-0.0170, 0.0020, -0.0060], [-0.0245, 0.0020, -0.0060], 0.0074, 0.0066, 14); g.set({ c: [0.62, 0.62, 0.58] }); g.box(-0.0248, 0.0050, -0.0060, 0.0008, 0.0050, 0.0012, 0.0002); g.box(0.0, 0.0232, 0.0285, 0.0010, 0.0010, 0.0080, 0.0002); g.set({ c: [0.44, 0.44, 0.40] }); g.box(-0.0096, 0.0160, -0.0150, 0.0100, 0.0010, 0.0130, 0.0002, {}); // botão de ganho, marca do foco e plaqueta
  poly(g, [0.060, 0.063, 0.056], 0.75); g.box(0, 0.0195, 0.0010, 0.0170, 0.0080, 0.0270, 0.0022); g.tube([[0, 0.0200, 0.0010], [0.0012, 0.0290, 0.0006], [0.0075, 0.0395, -0.0010], [0.0190, 0.0490, -0.0030], [0.0275, 0.0560, -0.0040], [0.0325, 0.0597, -0.0040]], 0.0060, 10, { sq: 0.72, cap: true }); steel(g, [0.13, 0.13, 0.13], 0.65); g.cyl([0.0265, 0.0597, -0.0040], [0.0385, 0.0597, -0.0040], 0.0060, 0.0060, 14); for (const z of [-0.0080, 0.0100]) g.cyl([0, 0.0232, z], [0, 0.0246, z], 0.0026, 0.0024, 8); return g.build();
}
// a luz fraca que sai da ocular e bate no olho; acende só com a visão ligada
export function ocular() { const g = new Mesh(); glow(g, [0.62, 0.90, 1.0], 1); g.push(trs([0, 0, 0], qx(TAU / 4))); g.lathe([[0.0001, -0.0436], [0.0129, -0.0442]], 18); g.pop(); return g.build(); }
// braço que liga o suporte do capacete ao tubo: origem no pino do capacete, ponta em +z
export const NV_BRACO = 0.046;
export function hasteNV() {
  const g = new Mesh(), L = NV_BRACO; poly(g, [0.066, 0.069, 0.060], 0.75); for (const s of [-1, 1]) { g.beam([s * 0.0086, 0, 0], [s * 0.0086, 0, L], 0.0036, 0.0116, 0.0011); for (const z of [0, L]) g.cyl([s * 0.0068, 0, z], [s * 0.0106, 0, z], 0.0066, 0.0062, 14); } g.box(0, 0, L * 0.5, 0.0150, 0.0050, 0.0120, 0.0010);
  steel(g, [0.20, 0.20, 0.20], 0.6); for (const z of [0, L]) g.cyl([-0.0118, 0, z], [0.0118, 0, z], 0.0032, 0.0032, 10); poly(g, [0.030, 0.030, 0.031], 0.9); g.cyl([-0.0106, 0, 0], [-0.0160, 0, 0], 0.0052, 0.0046, 12); g.box(0, 0, -0.0010, 0.0128, 0.0096, 0.0100, 0.0020); return g.build();
}
void qz; void tilt;
