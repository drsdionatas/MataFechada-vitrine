// Marcos reais do Parque do Ingá, modelados a partir de fotos:
// portal em arco, Locomotiva 608, torii, jardim japonês (reaberto em 2026),
// píer modular com cisnes, gruta. E o equipamento dos invasores.
import { Mesh, FLAG_EMIS, FLAG_TRI } from './mesh.js';
import { M, DECALS } from './textures.js';
import { SANTA } from './mesh_santa.js';
import { roda, rodaTrem } from './objetos.js';
import { add, sub, mul, mad, cross, norm, len, lerp, rng, TAU, PI, trs, qy, qx, qz, qmul, clamp, noise2 } from './math.js';

export const WOODC = [0.62, 0.36, 0.20], DARKWOOD = [0.40, 0.27, 0.18], RED = [0.80, 0.11, 0.07], LACQ = [0.72, 0.33, 0.13], GREEN = [0.10, 0.34, 0.20], IRON = [0.11, 0.115, 0.125], SILVER = [0.70, 0.71, 0.72], YEL = [0.86, 0.62, 0.14];
const at = (x, y, z, r = 0, s = 1) => trs([x, y, z], qy(r), s);
const wood = (g, c = WOODC, r = 0.85) => g.mat({ l: M.WOOD, c, r });
const paint = (g, c, r = 0.9, m = 0) => g.mat({ l: M.PAINT, c, r, m });
const metal = (g, c = [0.6, 0.6, 0.62], r = 0.8) => g.mat({ l: M.METAL, c, r, m: 1 });
const emis = (g, c, e) => g.mat({ l: M.POLY, c, e, f: FLAG_EMIS, r: 1 });

// placa com letreiro do atlas; o é {x,y,z,w,rot}
export function decal(D, name, x, y, z, w, ry = 0, rx = 0, h = 0) {
  const [u0, v0, u1, v1, asp] = DECALS[name], hh = h || w / asp; D.push(trs([x, y, z], qmul(qy(ry), qx(rx)))); D.mat({ l: 0 }); const n = [0, 0, 1], q = (a, b, u, v) => D.v([a, b, 0], n, u, v);
  D.q(q(-w / 2, -hh / 2, u0, v0), q(w / 2, -hh / 2, u1, v0), q(w / 2, hh / 2, u1, v1), q(-w / 2, hh / 2, u0, v1)); D.pop();
}
// água de telhado: beiral a->b embaixo, cumeeira d->c em cima
function roofQuad(g, a, b, c, d) { const s = g.ts, w0 = len(sub(b, a)), h = len(sub(mul(add(c, d), 0.5), mul(add(a, b), 0.5))), o0 = (w0 - len(sub(c, d))) / 2; const n = norm(cross(sub(b, a), sub(mul(add(c, d), 0.5), mul(add(a, b), 0.5)))); g.q(g.v(a, n, 0, 0), g.v(b, n, w0 * s, 0), g.v(c, n, (w0 - o0) * s, h * s), g.v(d, n, o0 * s, h * s)); }

// ---------- portal em arco da Avenida São Paulo ----------
export function arch(g, D) { // vão ao longo de z, olhando para -x
  const S = 9.6, H = 7.4, cs = [0.50, 0.24, 0.17];
  for (const dx of [-0.95, 0.95]) {
    const N = 26, P = t => { const a = lerp(-1, 1, t); return [dx, H * (1 - Math.pow(Math.abs(a), 2.15)) + 0.25, a * S]; };
    paint(g, cs, 1.0); for (let i = 0; i < N; i++) { const a = P(i / N), b = P((i + 1) / N); g.beam(mad(a, norm(sub(a, b)), 0.03), mad(b, norm(sub(b, a)), 0.03), 0.34, 0.78, 0.02, [1, 0, 0].map((_, k) => (k === 0 ? 0.0001 : k === 1 ? 1 : 0.0001))); }
    for (const s of [-1, 1]) { paint(g, [0.72, 0.16, 0.13]); g.box(dx, 0.62, s * (S - 0.22), 0.46, 0.34, 0.9, 0.02); g.mat({ l: M.CONCRETE, c: [0.5, 0.55, 0.62] }).box(dx, 0.2, s * (S + 0.05), 0.75, 0.9, 1.25, 0.05); }
  }
  paint(g, [0.56, 0.20, 0.14]).cyl([0, 3.55, -S - 1.4], [0, 3.55, S + 1.4], 0.21, 0.21, 14);
  metal(g, [0.62, 0.14, 0.12], 1.1); for (let i = -4; i <= 4; i++) for (const dx of [-0.95, 0.95]) { const z = i * 1.35 + (dx > 0 ? 0.6 : 0), y = H * (1 - Math.pow(Math.abs(z / S), 2.15)) - 0.1; if (y > 3.8) g.cyl([0, 3.6, z], [dx, y, z], 0.022, 0.022, 6, { cap: false }); }
  decal(D, 'ARCO', -0.30, 3.62, 0.2, 6.4, -PI / 2); decal(D, 'ARCO', 0.30, 3.62, 0.2, 6.4, PI / 2);
}
export function booth(g, D) { g.mat({ l: M.PLASTER, c: [0.13, 0.52, 0.34] }).box(0, 1.45, 0, 3.0, 2.9, 2.6, 0.02); wood(g, DARKWOOD).box(-1.52, 1.75, 0.2, 0.06, 1.0, 1.6, 0.01); g.mat({ l: M.POLY, c: [0.05, 0.06, 0.07], r: 0.18 }).box(-1.55, 1.75, 0.2, 0.04, 0.86, 1.46, 0.005); g.mat({ l: M.CONCRETE, c: [0.8, 0.8, 0.8] }).box(0, 2.96, 0, 3.4, 0.14, 3.0, 0.02); decal(D, 'BILHETE', -1.51, 1.7, 1.12, 0.42, -PI / 2); }
// gradil verde do entorno
export function fencePanel(g, L = 2.5, H = 2.2) { paint(g, GREEN, 0.9); g.box(0, H / 2, -L / 2, 0.07, H + 0.2, 0.07, 0.006); for (let i = 0; i < 19; i++) g.cyl([0, 0.08, -L / 2 + (i + 0.5) * L / 19], [0, H, -L / 2 + (i + 0.5) * L / 19], 0.0065, 0.0065, 4, { cap: false }); for (const y of [0.12, 0.8, 1.5, H - 0.05]) g.box(0, y, 0, 0.03, 0.035, L, 0.003); }

// ---------- Locomotiva 608, Baldwin ----------
export function loco(g, D) { // frente em +x, trilho em y=0
  const blk = () => paint(g, IRON, 0.62), sil = () => paint(g, SILVER, 0.72, 0.6), red = () => paint(g, [0.66, 0.05, 0.05], 0.72), yel = () => paint(g, YEL, 0.8), stl = () => metal(g, [0.55, 0.55, 0.57], 0.75);
  const Y = 1.98, X = (x, y, z) => [x, y, z];
  // caldeira e caixa de fumaça
  blk().cyl(X(-2.7, Y, 0), X(3.55, Y, 0), 0.72, 0.70, 32); sil().cyl(X(3.55, Y, 0), X(5.35, Y, 0), 0.735, 0.735, 32);
  yel(); for (const x of [-2.4, -1.35, -0.1, 1.15, 2.55, 3.42]) g.cyl(X(x, Y, 0), X(x + 0.09, Y, 0), 0.728, 0.728, 32, { cap: false });
  sil(); g.cyl(X(5.35, Y, 0), X(5.42, Y, 0), 0.76, 0.76, 32); g.cyl(X(5.42, Y, 0), X(5.50, Y, 0), 0.60, 0.55, 32); g.cyl(X(5.5, Y, 0), X(5.55, Y, 0), 0.20, 0.17, 20); stl(); for (let i = 0; i < 22; i++) { const a = i / 22 * TAU; g.ball(X(5.43, Y + Math.sin(a) * 0.68, Math.cos(a) * 0.68), 0.026, 6); } for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; g.box(5.47, Y + Math.sin(a) * 0.57, Math.cos(a) * 0.57, 0.06, 0.07, 0.05, 0.01); }
  decal(D, 'N608', 5.565, Y, 0, 0.36, PI / 2);
  // chaminé, domos, sino, farol
  sil(); g.lathe([[0.36, 0], [0.27, 0.12], [0.235, 0.3], [0.25, 0.85], [0.285, 0.95], [0.285, 1.0], [0.2, 1.0]], 24, 4.6, Y + 0.66, 0);
  blk(); g.lathe([[0.50, 0], [0.43, 0.07], [0.41, 0.2], [0.41, 0.42], [0.34, 0.56], [0.16, 0.63], [0.0, 0.64]], 24, 2.35, Y + 0.60, 0); g.lathe([[0.48, 0], [0.41, 0.07], [0.39, 0.16], [0.39, 0.32], [0.30, 0.45], [0.12, 0.5], [0.0, 0.5]], 24, 0.55, Y + 0.62, 0);
  yel(); for (const [x, r, h] of [[2.35, 0.418, 0.24], [2.35, 0.418, 0.40], [0.55, 0.398, 0.16], [0.55, 0.398, 0.30]]) g.cyl(X(x, Y + 0.6 + h, 0), X(x, Y + 0.635 + h, 0), r, r, 24, { cap: false });
  metal(g, [0.62, 0.36, 0.20], 0.7); g.lathe([[0.19, 0], [0.16, 0.05], [0.12, 0.18], [0.09, 0.25], [0.02, 0.27]], 16, 3.55, Y + 0.82, 0); g.cyl(X(-0.55, Y + 0.62, 0.1), X(-0.55, Y + 1.12, 0.1), 0.055, 0.045, 10);
  sil(); g.box(5.12, Y + 0.78, 0, 0.62, 0.05, 0.5, 0.01); g.box(5.05, Y + 1.04, 0, 0.36, 0.42, 0.42, 0.03); g.cyl(X(5.2, Y + 1.04, 0), X(5.46, Y + 1.04, 0), 0.235, 0.25, 20, { cap: false }); g.mat({ l: M.POLY, c: [0.75, 0.75, 0.7], r: 0.15 }).cyl(X(5.40, Y + 1.04, 0), X(5.42, Y + 1.04, 0), 0.235, 0.235, 20);
  // passadiço, corrimão e tubos vermelhos
  blk(); for (const s of [-1, 1]) {
    g.box(1.2, 1.56, s * 0.94, 7.7, 0.045, 0.42, 0.006); g.box(4.95, 1.42, s * 0.88, 0.55, 0.36, 0.4, 0.02);
    red(); g.tube([X(-2.8, 2.52, s * 0.62), X(-1, 2.56, s * 0.66), X(4.2, 2.58, s * 0.70), X(4.95, 2.62, s * 0.72), X(5.25, 2.5, s * 0.74), X(5.38, 2.2, s * 0.74), X(5.40, 1.95, s * 0.72)], 0.026, 8); stl(); for (let i = 0; i < 7; i++) g.cyl(X(-2.4 + i * 1.1, Y + 0.50, s * 0.50), X(-2.4 + i * 1.1, 2.57, s * 0.68), 0.014, 0.014, 5, { cap: false });
    red(); for (const [dy, dz] of [[0, 0], [-0.09, 0.05], [-0.18, 0]]) g.tube([X(-2.9, 1.40 + dy, s * (1.02 + dz)), X(1.8, 1.46 + dy, s * (1.03 + dz)), X(3.0, 1.46 + dy, s * (1.05 + dz)), X(3.45, 1.32 + dy, s * (1.10 + dz)), X(4.35, 1.02 + dy * 0.6, s * (1.14 + dz))], 0.030, 8);
    sil(); g.tube([X(2.0, 2.45, s * 0.60), X(2.15, 2.2, s * 0.82), X(2.45, 1.7, s * 0.95), X(3.1, 1.25, s * 0.98)], 0.045, 8); g.tube([X(5.0, 1.7, s * 0.72), X(5.35, 1.3, s * 0.78), X(5.85, 0.95, s * 0.80)], 0.035, 8);
    // cilindros
    blk(); g.cyl(X(3.55, 0.80, s * 0.98), X(4.75, 0.80, s * 0.98), 0.33, 0.33, 24); g.cyl(X(3.6, 1.30, s * 0.94), X(4.7, 1.30, s * 0.94), 0.225, 0.225, 20); g.box(4.15, 1.06, s * 0.93, 1.0, 0.5, 0.42, 0.05); yel(); g.box(4.15, 1.05, s * 1.145, 0.86, 0.52, 0.012, 0.004); blk(); g.box(4.15, 1.05, s * 1.148, 0.80, 0.46, 0.014, 0.004);
    sil(); g.cyl(X(4.75, 0.80, s * 0.98), X(4.82, 0.80, s * 0.98), 0.335, 0.31, 24); g.cyl(X(4.70, 1.30, s * 0.94), X(4.80, 1.30, s * 0.94), 0.23, 0.17, 20);
    // rodas motrizes
    for (const x of [-1.35, 0.05, 1.45, 2.85]) { rodaTrem(g, x, 0.56, s * 0.49, 0.56, 0.14, s, [0.66, 0.05, 0.05], { raios: 14, n: 36 }); red(); g.box(x, 0.36, s * 0.53, 0.52, 0.24, 0.08, 0.03); }
    stl(); g.box(0.75, 0.40, s * 0.66, 4.5, 0.12, 0.05, 0.012); g.beam(X(1.45, 0.40, s * 0.74), X(3.5, 0.78, s * 0.86), 0.05, 0.13, 0.01); g.cyl(X(3.2, 0.80, s * 0.98), X(3.6, 0.80, s * 0.98), 0.04, 0.04, 8); for (const x of [-1.35, 0.05, 1.45, 2.85]) g.cyl(X(x, 0.40, s * 0.6), X(x, 0.40, s * 0.78), 0.085, 0.075, 12);
    red(); g.box(2.65, 0.92, s * 0.92, 0.10, 0.95, 0.12, 0.02); g.box(3.1, 0.98, s * 0.95, 0.9, 0.09, 0.09, 0.01); g.beam(X(2.0, 1.12, s * 0.86), X(3.4, 1.28, s * 0.90), 0.05, 0.07); g.tube([X(2.05, 1.5, s * 0.86), X(1.95, 1.2, s * 0.88), X(1.99, 0.88, s * 0.88)], 0.035, 6);
    // rodas-guia
    for (const [x, r] of [[5.15, 0.36], [-3.1, 0.40]]) rodaTrem(g, x, r, s * 0.485, r, 0.135, s, [0.10, 0.105, 0.115]);
    // fornalha rebitada
    sil(); g.box(-2.15, 1.18, s * 0.62, 1.3, 0.85, 0.12, 0.03); for (let i = 0; i < 40; i++) g.ball(X(-2.68 + (i % 8) * 0.155, 0.86 + Math.floor(i / 8) * 0.16, s * 0.685), 0.018, 5);
  }
  blk(); g.box(1.0, 0.98, 0, 8.4, 0.22, 0.62, 0.03); g.box(5.65, 0.98, 0, 0.28, 0.42, 2.2, 0.03); g.box(5.4, 1.28, 0, 0.7, 0.05, 1.9, 0.01); red(); for (const s of [-1, 1]) { g.cyl(X(5.75, 1.18, s * 0.72), X(5.75, 1.52, s * 0.72), 0.07, 0.06, 12); g.cyl(X(5.75, 1.52, s * 0.72), X(5.75, 1.6, s * 0.72), 0.09, 0.05, 12); g.cyl(X(5.62, 1.36, s * 0.72), X(5.9, 1.36, s * 0.72), 0.045, 0.045, 10); }
  // limpa-trilhos
  sil(); for (let i = -7; i <= 7; i++) { const z = i / 7; g.beam(X(5.85, 0.72, z * 0.95), X(5.95 + 0.55 * (1 - Math.abs(z)), 0.16, z * 1.0), 0.05, 0.05); } blk(); for (const s of [-1, 1]) g.beam(X(6.5, 0.14, 0), X(5.95, 0.14, s * 1.02), 0.07, 0.10); g.box(5.85, 0.76, 0, 0.12, 0.12, 2.0, 0.02);
  // cabine
  blk(); for (const s of [-1, 1]) { g.box(-3.55, 1.62, s * 1.12, 1.6, 0.95, 0.04, 0.01); g.box(-4.28, 2.6, s * 1.12, 0.14, 1.05, 0.04, 0.01); g.box(-2.82, 2.6, s * 1.12, 0.14, 1.05, 0.04, 0.01); red(); g.box(-3.55, 2.62, s * 1.10, 0.05, 0.95, 0.03, 0.005); g.box(-3.55, 2.13, s * 1.13, 1.34, 0.05, 0.05, 0.005); g.box(-3.55, 3.07, s * 1.13, 1.34, 0.05, 0.05, 0.005); yel(); g.box(-3.55, 1.62, s * 1.142, 1.40, 0.78, 0.006, 0.002); blk(); g.box(-3.55, 1.62, s * 1.145, 1.34, 0.72, 0.008, 0.002); decal(D, 'L608', -3.55, 1.62, s * 1.156, 0.72, s > 0 ? 0 : PI); }
  blk(); g.box(-2.76, 2.0, 0, 0.05, 1.9, 2.2, 0.01); red(); g.box(-2.80, 2.0, 0, 0.03, 1.8, 2.1, 0.01); blk(); g.push(at(-3.6, 3.13, 0)); g.extrude([[-1.32, 0.0], [-0.8, 0.20], [0, 0.30], [0.8, 0.20], [1.32, 0.0], [1.32, 0.05], [0.8, 0.255], [0, 0.355], [-0.8, 0.255], [-1.32, 0.05]].map(p => p), -0.98, 0.98); g.pop();
  // tênder
  paint(g, [0.045, 0.10, 0.07], 0.72); g.box(-7.6, 1.82, 0, 5.3, 1.5, 2.1, 0.05); yel(); for (const s of [-1, 1]) { g.box(-7.6, 2.46, s * 1.052, 5.0, 0.03, 0.008, 0.002); g.box(-7.6, 1.20, s * 1.052, 5.0, 0.03, 0.008, 0.002); for (const x of [-10.1, -5.1]) g.box(x, 1.83, s * 1.052, 0.03, 1.28, 0.008, 0.002); } g.mat({ l: M.ROCK, c: [0.16, 0.15, 0.15], f: FLAG_TRI }); const q = rng(3); for (let i = 0; i < 26; i++) g.rock(X(-9.8 + q() * 3.6, 2.56 + q() * 0.12, (q() - 0.5) * 1.6), [0.24, 0.17, 0.22], i, 7);
  red(); g.box(-7.6, 0.98, 0, 5.5, 0.20, 1.9, 0.03); for (const bx of [-9.4, -5.9]) for (const dx of [-0.55, 0.55]) for (const s of [-1, 1]) rodaTrem(g, bx + dx, 0.40, s * 0.485, 0.40, 0.135, s, [0.66, 0.05, 0.05]); blk(); for (const bx of [-9.4, -5.9]) for (const s of [-1, 1]) g.box(bx, 0.48, s * 0.66, 1.7, 0.26, 0.12, 0.03);
}
export function rails(g, L) { g.mat({ l: M.GRAVEL, c: [0.55, 0.52, 0.5] }).box(0, -0.16, 0, L, 0.22, 2.6, 0.08); wood(g, [0.34, 0.27, 0.22], 1.1); for (let i = 0; i < L / 0.62; i++) g.box(-L / 2 + 0.3 + i * 0.62, -0.05, 0, 0.22, 0.12, 1.9, 0.012, { grain: 0 }); metal(g, [0.34, 0.27, 0.24], 1.0); for (const s of [-1, 1]) { g.box(0, 0.0, s * 0.5, L, 0.03, 0.10, 0.004); g.box(0, -0.02, s * 0.5, L, 0.09, 0.028, 0.004); g.box(0, 0.0, s * 0.5, L, 0.035, 0.062, 0.008); } }

// ---------- estação-abrigo da locomotiva ----------
export function shelter(g, D, L = 23, W = 7.4) { // comprimento em x; sul (+z) aberto
  const H = 3.7, R = 5.7, tw = [0.50, 0.33, 0.21];
  wood(g, tw, 1.05); const np = 6; for (let i = 0; i < np; i++) { const x = -L / 2 + 0.5 + i * (L - 1) / (np - 1); for (const s of [-1, 1]) { g.box(x, H / 2, s * (W / 2 - 0.25), 0.26, H, 0.26, 0.02); g.beam([x, H - 0.95, s * (W / 2 - 0.25)], [x, H + 0.05, s * (W / 2 - 1.3)], 0.12, 0.14); }
    g.beam([x, H, -W / 2 - 0.5], [x, H, W / 2 + 0.5], 0.18, 0.26); g.beam([x, H + 0.05, -W / 2 - 0.6], [x, R, 0], 0.14, 0.2); g.beam([x, R, 0], [x, H + 0.05, W / 2 + 0.6], 0.14, 0.2); g.box(x, (H + R) / 2, 0, 0.18, R - H, 0.18, 0.015); for (const s of [-1, 1]) g.beam([x, H + 0.1, s * 0.15], [x, H + 1.05, s * W * 0.24], 0.11, 0.12); }
  for (const s of [-1, 1]) { g.box(0, H + 0.13, s * (W / 2 - 0.25), L, 0.24, 0.2, 0.015); for (const t of [0.12, 0.38, 0.64, 0.9]) { const z = s * (W / 2 + 0.6) * (1 - t), y = H + 0.12 + (R - H) * t; g.box(0, y, z, L + 0.8, 0.08, 0.1, 0.008); } for (let i = 0; i < 34; i++) { const x = -L / 2 - 0.3 + i * (L + 0.6) / 33; g.beam([x, H + 0.16, s * (W / 2 + 0.75)], [x, R + 0.10, 0], 0.05, 0.05, 0.004); } }
  g.box(0, R + 0.05, 0, L + 0.8, 0.16, 0.12, 0.01);
  g.mat({ l: M.TILE }); const e = L / 2 + 0.5, z0 = W / 2 + 0.95, y0 = H + 0.10, yr = R + 0.28; for (const s of [1, -1]) { const a = [-s * e, y0, s * z0], b = [s * e, y0, s * z0], c = [s * e, yr, 0], d = [-s * e, yr, 0]; roofQuad(g, a, b, c, d); g.set({ ao: 0.65 }); const dn = p => [p[0], p[1] - 0.05, p[2]]; roofQuad(g, dn(b), dn(a), dn(d), dn(c)); g.set({ ao: 1 }); }
  g.mat({ l: M.TILE, c: [0.95, 0.9, 0.88] }); g.tube([[-e, yr + 0.02, 0], [0, yr + 0.02, 0], [e, yr + 0.02, 0]], 0.13, 8);
  // parede de tijolos ao norte e oitão leste
  g.mat({ l: M.BRICK }); g.box(1.5, 1.55, -W / 2 + 0.2, L - 5, 3.1, 0.24, 0.01); g.mat({ l: M.CONCRETE, c: [0.85, 0.84, 0.82] }); g.box(1.5, 0.12, -W / 2 + 0.2, L - 4.8, 0.36, 0.36, 0.02); g.box(0, 0.02, W / 2 + 0.15, L, 0.24, 0.8, 0.03);
  for (const x of [-7, 4]) decal(D, 'MARINGA', x, H - 0.28, W / 2 + 0.45, 1.5, 0);
}
export function chainPost(g) { paint(g, GREEN, 0.75); g.cyl([0, 0, 0], [0, 1.02, 0], 0.045, 0.045, 10); g.ball([0, 1.02, 0], 0.046, 10); }
export function chain(g, L) { metal(g, [0.62, 0.55, 0.36], 0.8); const N = 13; for (let i = 0; i < N; i++) { const t = (i + 0.5) / N, z = (t - 0.5) * L, y = 0.92 - 0.26 * (1 - Math.pow(2 * t - 1, 2)); g.push(trs([0, y, z], qmul(qx(Math.atan((2 * t - 1) * -1.04 * 1.0)), qz(i % 2 ? PI / 2 : 0)))); g.box(0, 0, 0, 0.030, 0.012, L / N * 1.12, 0.004); g.pop(); } }

// ---------- torii vermelho ----------
export function torii(g, D) { // passagem ao longo de z
  paint(g, RED, 0.95); for (const s of [-1, 1]) { g.box(s * 2.15, 2.05, 0, 0.34, 4.1, 0.34, 0.02); g.box(s * 2.15, 0.10, 0, 0.62, 0.22, 0.62, 0.03); g.box(s * 2.15, 3.18, 0.0, 0.16, 0.50, 0.46, 0.01); }
  g.box(0, 3.18, 0, 6.3, 0.36, 0.20, 0.015); g.box(0, 3.72, 0, 0.30, 0.76, 0.18, 0.015); const N = 10; for (let i = 0; i < N; i++) { const f = t => { const x = lerp(-3.5, 3.5, t), k = Math.pow(Math.abs(x) / 3.5, 2.4) * 0.22; return [x, 4.22 + k, 0]; }, a = f(i / N), b = f((i + 1) / N); g.beam(a, b, 0.36, 0.26, 0.012); g.beam(add(a, [0, 0.25, 0]), add(b, [0, 0.25, 0]), 0.46, 0.26, 0.012); }
  paint(g, [0.10, 0.05, 0.045], 0.8); for (let i = 0; i < N; i++) { const f = t => { const x = lerp(-3.6, 3.6, t), k = Math.pow(Math.abs(x) / 3.6, 2.4) * 0.23; return [x, 4.63 + k, 0]; }; g.beam(f(i / N), f((i + 1) / N), 0.58, 0.07, 0.01); }
  wood(g, DARKWOOD); for (const x of [3.35, 4.35]) g.box(x, 0.8, 0.5, 0.09, 1.7, 0.09, 0.01); g.box(3.85, 1.42, 0.5, 1.24, 0.68, 0.04, 0.008); decal(D, 'JARDIM', 3.85, 1.42, 0.525, 1.18);
}
// telhado de quatro águas com telha escura; w em x, d em z
function hip(g, w, d, y, h, ridge) { const a = [-w / 2, y, d / 2], b = [w / 2, y, d / 2], c = [w / 2, y, -d / 2], e = [-w / 2, y, -d / 2], r0 = [-ridge / 2, y + h, 0], r1 = [ridge / 2, y + h, 0]; g.mat({ l: M.KAWARA }); roofQuad(g, a, b, r1, r0); roofQuad(g, c, e, r0, r1); const T = (p, q, t) => { const n = norm(cross(sub(q, p), sub(t, p))), s = g.ts, W = len(sub(q, p)); g.tri(g.v(p, n, 0, 0), g.v(q, n, W * s, 0), g.v(t, n, W * s / 2, len(sub(t, mul(add(p, q), 0.5))) * s)); }; T(b, c, r1); T(e, a, r0); wood(g, LACQ, 0.7); g.set({ ao: 0.55 }); const k = y - 0.05; g.quad([-w / 2, k, -d / 2], [w / 2, k, -d / 2], [w / 2, k, d / 2], [-w / 2, k, d / 2]); g.set({ ao: 1, c: DARKWOOD }); g.box(0, y - 0.02, d / 2, w + 0.1, 0.12, 0.08, 0.01); g.box(0, y - 0.02, -d / 2, w + 0.1, 0.12, 0.08, 0.01); g.box(w / 2, y - 0.02, 0, 0.08, 0.12, d, 0.01); g.box(-w / 2, y - 0.02, 0, 0.08, 0.12, d, 0.01); g.mat({ l: M.KAWARA, c: [0.8, 0.8, 0.85] }); g.tube([add(r0, [-0.15, 0.03, 0]), add(r1, [0.15, 0.03, 0])], 0.11, 8, { cap: 1 }); for (const [p, r] of [[a, r0], [b, r1], [c, r1], [e, r0]]) g.tube([add(p, [0, 0.04, 0]), add(r, [0, 0.04, 0])], 0.075, 6, { cap: 1 }); }
const rail = (g, a, b, h = 0.95, bal = true) => { const L = len(sub(b, a)), n = Math.max(1, Math.round(L / 1.6)), d = mul(sub(b, a), 1 / n); wood(g, LACQ, 0.75); for (let i = 0; i <= n; i++) g.box(a[0] + d[0] * i, a[1] + h / 2, a[2] + d[2] * i, 0.09, h + 0.08, 0.09, 0.01); for (const y of [h, h * 0.55]) g.beam([a[0], a[1] + y, a[2]], [b[0], b[1] + y, b[2]], 0.055, 0.075); if (bal) { const m = Math.round(L / 0.16); for (let i = 0; i < m; i++) { const t = (i + 0.5) / m; g.box(lerp(a[0], b[0], t), lerp(a[1], b[1], t) + h * 0.28, lerp(a[2], b[2], t), 0.03, h * 0.5, 0.03, 0.003); } } };
export { rail };
// portão de madeira do jardim revitalizado
export function gardenGate(g) { // passagem em z
  wood(g, LACQ, 0.72); for (const s of [-1, 1]) { g.box(s * 1.25, 1.55, 0, 0.26, 3.1, 0.26, 0.02); g.box(s * 1.25, 0.20, 0, 0.34, 0.42, 0.34, 0.02); g.beam([s * 1.25, 2.4, 0], [s * 0.6, 2.95, 0], 0.1, 0.12); g.box(s * 1.25, 2.95, 0, 0.18, 0.16, 1.4, 0.015); } g.box(0, 2.60, 0, 3.3, 0.30, 0.16, 0.015); g.box(0, 3.08, 0, 3.9, 0.20, 0.22, 0.015); for (const z of [-0.62, 0.62]) g.box(0, 3.06, z, 3.9, 0.14, 0.12, 0.01);
  g.mat({ l: M.KAWARA }); for (const s of [1, -1]) roofQuad(g, [-s * 2.1, 3.12, s * 0.95], [s * 2.1, 3.12, s * 0.95], [s * 2.1, 3.62, 0], [-s * 2.1, 3.62, 0]); wood(g, LACQ, 0.75); g.set({ ao: 0.6 }); for (const s of [1, -1]) roofQuad(g, [s * 2.1, 3.07, s * 0.95], [-s * 2.1, 3.07, s * 0.95], [-s * 2.1, 3.56, 0], [s * 2.1, 3.56, 0]); g.set({ ao: 1 }); g.mat({ l: M.KAWARA, c: [0.8, 0.8, 0.85] }).tube([[-2.2, 3.66, 0], [2.2, 3.66, 0]], 0.10, 8, { cap: 1 });
  // folhas abertas com treliça
  for (const s of [-1, 1]) { g.push(at(s * 1.12, 0, 0.0, s > 0 ? -1.35 : PI + 1.35)); wood(g, DARKWOOD, 0.7); g.box(0.52, 0.72, 0, 1.0, 1.15, 0.05, 0.01); for (const x of [0.05, 1.0]) g.box(x, 1.0, 0, 0.08, 1.8, 0.07, 0.01); g.box(0.52, 1.88, 0, 1.0, 0.08, 0.07, 0.01); for (let i = 0; i < 7; i++) { g.box(0.12 + i * 0.135, 1.58, 0, 0.018, 0.56, 0.02, 0.002); if (i < 5) g.box(0.52, 1.36 + i * 0.115, 0, 0.92, 0.018, 0.02, 0.002); } g.pop(); }
}
export function pavilion(g, w, d) { // piso elevado, telhado de quatro águas
  const H = 2.75; g.mat({ l: M.CONCRETE, c: [0.75, 0.72, 0.68] }).box(0, -0.05, 0, w + 0.3, 0.5, d + 0.3, 0.03); wood(g, WOODC, 0.7); const n = Math.round(w / 0.145); for (let i = 0; i < n; i++) g.box(-w / 2 + (i + 0.5) * w / n, 0.225, 0, w / n - 0.012, 0.05, d, 0.006, { grain: 0 });
  wood(g, LACQ, 0.72); for (const x of [-1, -0.33, 0.33, 1]) for (const s of [-1, 1]) { g.box(x * (w / 2 - 0.2), 0.2 + H / 2, s * (d / 2 - 0.2), 0.2, H, 0.2, 0.015); } for (const s of [-1, 1]) { g.box(0, 0.2 + H - 0.12, s * (d / 2 - 0.2), w, 0.22, 0.14, 0.012); g.box(s * (w / 2 - 0.2), 0.2 + H - 0.12, 0, 0.14, 0.22, d, 0.012); const m = Math.round(w / 0.2); for (let i = 0; i < m; i++) g.box(-w / 2 + (i + 0.5) * w / m, H - 0.18, s * (d / 2 - 0.2), 0.03, 0.26, 0.04, 0.003); }
  hip(g, w + 1.8, d + 1.8, H + 0.32, 1.15, Math.max(0.4, w - d + 0.6));
}
export function gazebo(g, R = 2.6) { // hexagonal
  const H = 2.55, P = (i, r, y) => { const a = i / 6 * TAU + PI / 6; return [Math.cos(a) * r, y, Math.sin(a) * r]; }; g.mat({ l: M.CONCRETE, c: [0.75, 0.72, 0.68] }); g.push(trs([0, -0.3, 0], qx(-PI / 2))); g.extrude([0, 1, 2, 3, 4, 5].map(i => { const p = P(i, R + 0.25, 0); return [p[0], -p[2]]; }), 0, 0.48); g.pop(); wood(g, WOODC, 0.7); const n = 34; for (let i = 0; i < n; i++) { const x = -R + (i + 0.5) * 2 * R / n, ax = Math.abs(x), c = Math.cos(PI / 6) * R; if (ax > c + 0.02) continue; const hz = R - ax * Math.tan(PI / 6); g.box(x, 0.205, 0, 2 * R / n - 0.012, 0.05, hz * 2, 0.006, { grain: 0 }); }
  for (let i = 0; i < 6; i++) { const a = P(i, R - 0.12, 0), b = P(i + 1, R - 0.12, 0); wood(g, LACQ, 0.72); g.box(a[0], 0.2 + H / 2, a[2], 0.18, H, 0.18, 0.015); g.beam([a[0], H + 0.05, a[2]], [b[0], H + 0.05, b[2]], 0.12, 0.2); if (i !== 3 && i !== 0) rail(g, [a[0], 0.2, a[2]], [b[0], 0.2, b[2]], 0.9); }
  g.mat({ l: M.KAWARA }); const T = [0, H + 1.45, 0]; for (let i = 0; i < 6; i++) { const a = P(i, R + 0.75, H + 0.20), b = P(i + 1, R + 0.75, H + 0.20), n = norm(cross(sub(a, b), sub(T, b))), s = g.ts, w = len(sub(a, b)); g.tri(g.v(b, n, 0, 0), g.v(a, n, w * s, 0), g.v(T, n, w * s / 2, len(sub(T, mul(add(a, b), 0.5))) * s)); } wood(g, LACQ, 0.8); g.set({ ao: 0.5 }); const T2 = [0, H + 1.38, 0]; for (let i = 0; i < 6; i++) { const a = P(i, R + 0.72, H + 0.15), b = P(i + 1, R + 0.72, H + 0.15), n = norm(cross(sub(b, a), sub(T2, a))); g.tri(g.v(a, n, 0, 0), g.v(b, n, 1, 0), g.v(T2, n, 0.5, 1)); g.set({ ao: 0.8 }); g.beam(a, T2, 0.07, 0.09); g.set({ ao: 0.5 }); } g.mat({ l: M.KAWARA, c: [0.8, 0.8, 0.85] }); for (let i = 0; i < 6; i++) g.tube([add(P(i, R + 0.8, H + 0.20), [0, 0.04, 0]), add(T, [0, 0.05, 0])], 0.07, 6, { cap: 1 }); g.lathe([[0.2, -0.05], [0.2, 0.1], [0.1, 0.18], [0.14, 0.3], [0.02, 0.5]], 12, T[0], T[1], T[2]);
}
// ponte arqueada; altura do tablado em função de t (0..1)
export const bridgeY = t => 0.18 + 1.05 * Math.sin(PI * clamp(t, 0, 1));
export function archBridge(g, L = 9, W = 1.9) { // ao longo de x
  const n = 46, P = t => [(t - 0.5) * L, bridgeY(t), 0]; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, a = Math.atan2(bridgeY(t + 0.01) - bridgeY(t - 0.01), 0.02 * L); g.push(trs(P(t), qz(a))); wood(g, WOODC, 0.72); g.box(0, 0, 0, L / n * 1.02 - 0.012, 0.06, W, 0.008, { grain: 0, rot: i }); g.pop(); }
  for (const s of [-1, 1]) { wood(g, LACQ, 0.72); const m = 12; for (let i = 0; i < m; i++) { const a = P(i / m), b = P((i + 1) / m); g.beam([a[0], a[1] - 0.16, s * W * 0.44], [b[0], b[1] - 0.16, s * W * 0.44], 0.12, 0.26); g.beam([a[0], a[1] + 0.88, s * W * 0.5], [b[0], b[1] + 0.88, s * W * 0.5], 0.08, 0.10); g.beam([a[0], a[1] + 0.46, s * W * 0.5], [b[0], b[1] + 0.46, s * W * 0.5], 0.05, 0.07); } for (let i = 0; i <= m; i++) { const p = P(i / m), e = i % 6 === 0; g.box(p[0], p[1] + 0.44, s * W * 0.5, e ? 0.13 : 0.07, e ? 1.12 : 0.95, e ? 0.13 : 0.07, 0.01); if (e) { metal(g, [0.4, 0.42, 0.40], 0.9); g.lathe([[0.09, 0], [0.09, 0.04], [0.05, 0.07], [0.09, 0.15], [0.05, 0.24], [0.0, 0.3]], 10, p[0], p[1] + 1.0, s * W * 0.5); wood(g, LACQ, 0.72); } } }
}
export function boardwalkSeg(g, L, W = 1.5) { // ao longo de z
  const n = Math.round(L / 0.16); wood(g, [0.50, 0.42, 0.34], 1.0); for (let i = 0; i < n; i++) g.box(0, 0, -L / 2 + (i + 0.5) * L / n, W + ((i * 37 % 5) - 2) * 0.012, 0.045, L / n - 0.014, 0.006, { grain: 0, rot: i * 0.7 }); for (const s of [-1, 1]) { g.box(s * W * 0.36, -0.10, 0, 0.1, 0.16, L, 0.01); g.cyl([s * W * 0.42, -1.3, -L / 2 + 0.2], [s * W * 0.42, 0.04, -L / 2 + 0.2], 0.075, 0.07, 8); }
}
// lanterna de pedra (tōrō)
export function lantern(g) { g.mat({ l: M.ROCK, c: [1.0, 0.98, 0.95], f: FLAG_TRI }); g.lathe([[0.34, 0], [0.34, 0.12], [0.24, 0.17], [0.15, 0.20], [0.125, 0.45], [0.14, 0.72], [0.26, 0.80], [0.30, 0.88], [0.30, 0.95], [0.0, 0.95]], 6); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; g.box(Math.cos(a) * 0.19, 1.10, -Math.sin(a) * 0.19, 0.065, 0.32, 0.065, 0.012); } g.lathe([[0.0, 1.25], [0.24, 1.25], [0.44, 1.23], [0.46, 1.28], [0.28, 1.42], [0.12, 1.54], [0.08, 1.56], [0.11, 1.64], [0.05, 1.76], [0.0, 1.78]], 6); emis(g, [1.0, 0.56, 0.22], 0.30); g.box(0, 1.10, 0, 0.2, 0.24, 0.2, 0.03); }

const smoothT = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function dock(g, w, d) { // módulos plásticos de 0,5 m
  g.mat({ l: M.DOCK, c: [0.46, 0.47, 0.48], r: 1 }); g.box(0, -0.18, 0, w, 0.36, d, 0.035); }
export function deckRoof(g, D, w, d) { // galpão do píer
  const H = 2.7; wood(g, [0.46, 0.36, 0.27], 0.95); const n = Math.round(w / 0.15); for (let i = 0; i < n; i++) g.box(-w / 2 + (i + 0.5) * w / n, -0.03, 0, w / n - 0.012, 0.06, d, 0.006, { grain: 0, rot: i * 1.3 }); g.box(0, -0.18, d / 2 - 0.1, w, 0.24, 0.16, 0.01); g.box(0, -0.18, -d / 2 + 0.1, w, 0.24, 0.16, 0.01); for (const x of [-1, -0.33, 0.33, 1]) for (const s of [-1, 1]) { g.cyl([x * (w / 2 - 0.2), -2.4, s * (d / 2 - 0.2)], [x * (w / 2 - 0.2), 0, s * (d / 2 - 0.2)], 0.13, 0.12, 10); }
  paint(g, [0.10, 0.42, 0.33], 0.9); for (const x of [-1, -0.33, 0.33, 1]) for (const s of [-1, 1]) g.box(x * (w / 2 - 0.2), H / 2, s * (d / 2 - 0.2), 0.12, H, 0.12, 0.01); wood(g, [0.50, 0.36, 0.24], 0.95); for (const s of [-1, 1]) g.box(0, H, s * (d / 2 - 0.2), w + 0.4, 0.2, 0.1, 0.01); for (const x of [-1, -0.5, 0, 0.5, 1]) { const X = x * (w / 2 - 0.2); g.beam([X, H + 0.1, -d / 2 - 0.3], [X, H + 1.15, 0], 0.08, 0.14); g.beam([X, H + 1.15, 0], [X, H + 0.1, d / 2 + 0.3], 0.08, 0.14); g.box(X, H, 0, 0.09, 0.16, d, 0.01); }
  g.mat({ l: M.TILE, c: [0.92, 0.88, 0.85] }); const e = w / 2 + 0.6, z0 = d / 2 + 0.6; for (const s of [1, -1]) { const a = [-s * e, H + 0.1, s * z0], b = [s * e, H + 0.1, s * z0], c = [s * e, H + 1.32, 0], dd = [-s * e, H + 1.32, 0]; roofQuad(g, a, b, c, dd); g.set({ ao: 0.6 }); const dn = p => [p[0], p[1] - 0.05, p[2]]; roofQuad(g, dn(b), dn(a), dn(dd), dn(c)); g.set({ ao: 1 }); }
}

// ---------- gruta de Nossa Senhora Aparecida ----------
export function gruta(g) { // abre para +x
  const q = rng(12); g.mat({ l: M.ROCK, c: [0.92, 0.86, 0.82] }); const st = [[-1.7, 0.9, 0, 1.7, 2.2, 2.4], [-0.9, 0.8, -2.3, 1.7, 1.7, 1.3], [-0.9, 0.8, 2.3, 1.7, 1.7, 1.3], [-1.3, 2.6, -1.1, 1.5, 1.2, 1.5], [-1.3, 2.6, 1.2, 1.5, 1.2, 1.5], [-0.6, 3.15, 0, 1.4, 0.75, 1.7], [0.2, 0.35, -2.9, 1.0, 0.8, 0.9], [0.2, 0.35, 2.95, 1.0, 0.75, 0.9], [-2.6, 1.6, 1.4, 1.5, 1.9, 1.7], [-2.6, 1.6, -1.4, 1.5, 1.9, 1.7]]; st.forEach((s, i) => g.rocha([s[0], s[1], s[2]], [s[3] * 1.10, s[4] * 1.08, s[5] * 1.10], 40 + i * 3, 15, { rough: 0.72, pl: 10 })); for (let i = 0; i < 16; i++) { const a = -1.9 + i / 15 * 3.8; g.rocha([1.5 + Math.cos(a) * 1.3 + (q() - 0.5) * 0.2, 0.08, Math.sin(a) * 3.4], [0.34 + q() * 0.16, 0.25 + q() * 0.11, 0.34 + q() * 0.14], 80 + i, 6, { rough: 0.9 }); }
  // altar: base de pedra, tampo caiado, toalha de renda e nicho da imagem
  g.mat({ l: M.ROCK, c: [1.0, 0.95, 0.90] }).box(0.15, 0.33, 0, 0.84, 0.86, 1.62, 0.035); g.mat({ l: M.PLASTER, c: [0.60, 0.57, 0.51], r: 0.9 }).box(0.15, 0.785, 0, 0.94, 0.075, 1.76, 0.014); g.mat({ l: M.PLASTER, c: [0.44, 0.41, 0.36], r: 0.95 }).box(-0.12, 0.98, 0, 0.44, 0.34, 0.62, 0.03);
  const renda = [[-0.52, 0.829], [0.52, 0.829]]; for (let k = 0; k < 13; k++) for (let j = 0; j < 5; j++) { const t = (k + j / 5) / 13; renda.push([0.52 - t * 1.04, 0.640 - 0.030 * Math.sin(j / 5 * PI)]); } renda.push([-0.52, 0.640]); g.mat({ l: M.CLOTH, c: [0.74, 0.72, 0.68], r: 0.95 }); g.push(trs([0.6225, 0, 0], qy(PI / 2))); g.extrude(renda, 0, 0.004); g.pop(); g.box(0.16, 0.826, 0, 0.93, 0.006, 1.04, 0.002);
  g.push(trs([-0.10, 1.15, 0], qy(PI / 2))); imagem(g, 1.12); g.pop();
  // vasos com flores
  for (const s of [-1, 1]) { const x = -0.02, z = s * 0.56, y = 0.823; g.mat({ l: M.TILE, c: [0.90, 0.90, 0.92], r: 0.4 }); g.lathe([[0.0, 0], [0.050, 0], [0.066, 0.05], [0.058, 0.11], [0.036, 0.15], [0.046, 0.175], [0.040, 0.176]], 20, x, y, z); for (let i = 0; i < 26; i++) { const a = q() * TAU, e = Math.sqrt(q()) * 0.105, h = 0.235 + (0.105 - e) * 0.9 + q() * 0.05, p = [x + Math.cos(a) * e, y + h, z + Math.sin(a) * e]; if (i < 9) { g.mat({ l: M.CLOTH, c: [0.05, 0.13, 0.04], r: 0.8 }); g.ball([p[0], p[1] - 0.05, p[2]], [0.030, 0.007, 0.016], 8); g.tube([[x, y + 0.15, z], [(x + p[0]) / 2, y + 0.20, (z + p[2]) / 2], [p[0], p[1] - 0.02, p[2]]], 0.0022, 4); } else { const c = [[0.86, 0.84, 0.76], [0.80, 0.52, 0.10], [0.66, 0.16, 0.24], [0.84, 0.70, 0.72]][i % 4]; g.mat({ l: M.CLOTH, c, r: 0.85 }); const r = 0.017 + q() * 0.010; for (let k = 0; k < 5; k++) { const b = k / 5 * TAU + a; g.ball([p[0] + Math.cos(b) * r * 0.75, p[1], p[2] + Math.sin(b) * r * 0.75], [r * 0.72, r * 0.34, r * 0.72], 7); } g.mat({ l: M.CLOTH, c: [0.72, 0.46, 0.08], r: 0.9 }); g.ball([p[0], p[1] + r * 0.25, p[2]], r * 0.40, 6); } } }
  // velas: cera escorrida, algumas em copinho vermelho
  for (let i = 0; i < 15; i++) { const x = 0.34 + q() * 0.22, z = (i / 14 - 0.5) * 0.92 + (q() - 0.5) * 0.05, h = 0.05 + q() * 0.13, y = 0.829, R = 0.017 + q() * 0.008; if (i % 4 === 1) { g.mat({ l: M.TILE, c: [0.50, 0.03, 0.03], r: 0.25 }); g.lathe([[0.0, 0], [0.026, 0], [0.032, 0.07], [0.030, 0.071], [0.024, 0.006]], 14, x, y, z); emis(g, [1.0, 0.34, 0.12], 0.45); g.cyl([x, y + 0.036, z], [x, y + 0.040, z], 0.024, 0.024, 12); emis(g, [1.0, 0.55, 0.16], 0.85); g.ball([x, y + 0.060, z], [0.006, 0.016, 0.006], 6); continue; } g.mat({ l: M.PLASTER, c: [0.95, 0.92, 0.82], r: 0.5 }); g.lathe([[R * 1.7, 0], [R * 1.25, 0.004], [R * 1.05, 0.012], [R, h * 0.5], [R * 1.04, h * 0.9], [R * 0.9, h], [R * 0.55, h - 0.004], [0, h - 0.005]], 12, x, y, z); for (let k = 0; k < 3; k++) { const b = q() * TAU, l = h * (0.3 + q() * 0.5); g.tube([[x + Math.cos(b) * R, y + h, z + Math.sin(b) * R], [x + Math.cos(b) * R * 1.10, y + h - l * 0.5, z + Math.sin(b) * R * 1.10], [x + Math.cos(b) * R * 1.12, y + h - l, z + Math.sin(b) * R * 1.12]], t => 0.0028 + 0.0022 * t, 5); } g.mat({ l: M.POLY, c: [0.03, 0.02, 0.02], r: 1 }); g.cyl([x, y + h - 0.005, z], [x, y + h + 0.007, z], 0.0011, 0.0009, 5); emis(g, [1.0, 0.55, 0.16], 0.85); g.ball([x, y + h + 0.022, z], [0.0062, 0.017, 0.0062], 7); }
}
// imagem esculpida: devolve ao construtor os vértices guardados em mesh_santa.js
function imagem(g, k) { const b64 = s => { const r = atob(s), u = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) u[i] = r.charCodeAt(i); return u; }; const b = b64(SANTA.vb), d = new DataView(b.buffer), I = new Uint16Array(b64(SANTA.ib).buffer), st = g.n; g.mat({ l: M.PLASTER }); for (let i = 0; i < SANTA.v; i++) { const o = i * 15, p = [0, 2, 4].map(a => (SANTA.lo + d.getUint16(o + a, true) / 65535 * SANTA.sp) * k), n = [6, 7, 8].map(a => d.getInt8(o + a) / 127), c = [9, 10, 11].map(a => Math.pow(b[o + a] / 255, 2.2)); g.set({ c, r: b[o + 13] / 128, m: b[o + 14] / 255 }); g.v(p, n, (p[0] + p[2]) * 0.4, p[1] * 0.4, b[o + 12] / 255); } for (let i = 0; i < I.length; i += 3) g.tri(st + I[i], st + I[i + 1], st + I[i + 2]); }

// ---------- mobiliário e postes ----------
export function lampPost(g) { // poste com luminária pendente; luz em (0.95, 3.72)
  paint(g, [0.07, 0.17, 0.12], 0.75); g.lathe([[0.17, 0], [0.17, 0.08], [0.11, 0.16], [0.085, 0.45], [0.055, 0.6]], 12); g.cyl([0, 0.5, 0], [0, 3.95, 0], 0.052, 0.040, 10); g.tube([[0, 3.6, 0], [0.12, 3.95, 0], [0.42, 4.12, 0], [0.78, 4.08, 0], [0.95, 3.92, 0]], 0.026, 8); g.tube([[0, 3.2, 0], [0.25, 3.45, 0], [0.42, 3.8, 0], [0.44, 4.1, 0]], 0.014, 6); g.lathe([[0.02, 0.20], [0.06, 0.18], [0.09, 0.08], [0.25, -0.02], [0.27, -0.05]], 16, 0.95, 3.74, 0); g.mat({ l: M.METAL, c: [0.85, 0.85, 0.85], r: 0.7, m: 1 }); g.lathe([[0.26, -0.052], [0.24, -0.02], [0.08, 0.06]].reverse().map(p => [p[0], p[1]]), 16, 0.95, 3.74, 0);
}
export function lampBulb(g, x = 0.95, y = 3.70, r = 0.075) { emis(g, [1, 1, 1], 1); g.ball([x, y, 0], [r, r * 0.8, r], 12); }
export function bench(g) { wood(g, [0.46, 0.30, 0.18], 0.95); for (let i = 0; i < 4; i++) g.box(0, 0.44, -0.18 + i * 0.12, 1.6, 0.035, 0.10, 0.008, { grain: 0 }); for (let i = 0; i < 3; i++) g.box(0, 0.60 + i * 0.125, -0.27 - i * 0.035, 1.6, 0.10, 0.03, 0.008); metal(g, [0.13, 0.13, 0.14], 1.1); for (const s of [-1, 1]) { g.box(s * 0.68, 0.21, 0.15, 0.05, 0.42, 0.05, 0.01); g.box(s * 0.68, 0.21, -0.20, 0.05, 0.42, 0.05, 0.01); g.box(s * 0.68, 0.40, -0.02, 0.05, 0.04, 0.44, 0.006); g.beam([s * 0.68, 0.4, -0.22], [s * 0.68, 0.95, -0.36], 0.05, 0.04); } }
export function sign(g, D, name) { wood(g, DARKWOOD); for (const s of [-1, 1]) g.box(s * 0.62, 0.85, 0, 0.09, 1.8, 0.09, 0.01); g.box(0, 1.35, 0, 1.36, 0.52, 0.05, 0.01); decal(D, name, 0, 1.35, 0.03, 1.28); decal(D, name, 0, 1.35, -0.03, 1.28, PI); }

export function floodStand(g, h = 3.0) { paint(g, [0.72, 0.52, 0.08], 0.9); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; g.cyl([Math.cos(a) * 0.62, 0.02, Math.sin(a) * 0.62], [0, 1.0, 0], 0.022, 0.022, 6); } g.cyl([0, 0.7, 0], [0, h, 0], 0.03, 0.024, 8); g.box(0, h, 0, 0.9, 0.05, 0.05, 0.01); paint(g, [0.08, 0.08, 0.09], 0.9); for (const s of [-1, 1]) { g.push(trs([s * 0.27, h + 0.12, 0.05], qx(0.45))); g.box(0, 0, 0, 0.42, 0.28, 0.13, 0.025); g.pop(); } }
export function floodGlow(g, h = 3.0) { for (const s of [-1, 1]) { g.push(trs([s * 0.27, h + 0.12, 0.05], qx(0.45))); emis(g, [1, 1, 1], 1); g.box(0, 0, 0.068, 0.36, 0.22, 0.01, 0.003); g.pop(); } }
export function van(g) { // frente em +x
  paint(g, [0.075, 0.08, 0.09], 0.36); const body = [[-2.5, 0.45], [2.35, 0.45], [2.5, 0.62], [2.48, 0.95], [2.30, 1.12], [1.62, 1.28], [1.05, 1.98], [0.85, 2.06], [-2.42, 2.10], [-2.52, 1.95]]; g.extrude(body, -0.92, 0.92); g.set({ r: 0.4 }); for (const s of [-1, 1]) g.box(-0.2, 0.62, s * 0.93, 4.4, 0.12, 0.03, 0.01);
  g.mat({ l: M.POLY, c: [0.015, 0.018, 0.02], r: 0.10 }); g.push(trs([1.345, 1.63, 0], qz(-0.885 + PI / 2 - PI / 2))); g.box(0, 0, 0, 0.84, 0.03, 1.62, 0.01); g.pop(); for (const s of [-1, 1]) { g.box(0.62, 1.60, s * 0.925, 0.72, 0.52, 0.02, 0.01); g.box(-0.4, 1.62, s * 0.925, 0.9, 0.5, 0.02, 0.01); } g.box(-2.53, 1.6, 0, 0.02, 0.55, 1.4, 0.01);
  g.mat({ l: M.POLY, c: [0.03, 0.03, 0.032], r: 1.1 }); for (const x of [-1.6, 1.55]) for (const s of [-1, 1]) roda(g, x, 0.36, s * 0.85, 0.36, 0.23, s, { aro: [0.34, 0.34, 0.35] }); paint(g, [0.04, 0.04, 0.045], 0.8); g.box(2.46, 0.55, 0, 0.14, 0.22, 1.75, 0.03); g.box(2.49, 0.86, 0, 0.03, 0.18, 1.0, 0.01); for (const s of [-1, 1]) g.box(1.25, 1.35, s * 1.05, 0.10, 0.18, 0.22, 0.03);
}
export function vanLights(g) { emis(g, [1, 1, 1], 1); for (const s of [-1, 1]) g.box(2.47, 0.86, s * 0.70, 0.04, 0.16, 0.28, 0.02); emis(g, [1.0, 0.06, 0.03], 0.35); for (const s of [-1, 1]) g.box(-2.53, 1.0, s * 0.80, 0.02, 0.34, 0.10, 0.01); }
export function table(g) { metal(g, [0.30, 0.31, 0.32], 1.0); g.box(0, 0.76, 0, 1.4, 0.04, 0.7, 0.008); for (const x of [-0.62, 0.62]) for (const z of [-0.28, 0.28]) g.box(x, 0.38, z, 0.035, 0.76, 0.035, 0.004); }
export function laptop(g) { g.mat({ l: M.POLY, c: [0.07, 0.075, 0.08], r: 0.9 }); g.box(0, 0.012, 0, 0.36, 0.022, 0.25, 0.004); g.push(trs([0, 0.13, -0.155], qx(-0.28))); g.box(0, 0, 0, 0.36, 0.24, 0.012, 0.004); emis(g, [0.30, 0.75, 1.0], 0.55); g.box(0, 0.002, 0.008, 0.325, 0.20, 0.004, 0.001); g.pop(); }
export function deviceCase(g) { g.mat({ l: M.POLY, c: [0.09, 0.11, 0.08], r: 1 }); g.box(0, 0.08, 0, 0.56, 0.16, 0.40, 0.025); for (const x of [-0.2, 0.2]) g.box(x, 0.08, 0.0, 0.05, 0.175, 0.42, 0.01); g.push(trs([0, 0.31, -0.20], qx(-0.35))); g.box(0, 0, 0, 0.56, 0.36, 0.06, 0.02); g.pop(); metal(g, [0.5, 0.5, 0.5], 0.8); g.box(0, 0.17, 0, 0.46, 0.02, 0.30, 0.006); emis(g, [1.0, 0.62, 0.10], 0.9); g.box(-0.1, 0.185, 0.05, 0.12, 0.012, 0.05, 0.003); for (let i = 0; i < 5; i++) g.box(0.05 + i * 0.03, 0.185, -0.06, 0.014, 0.012, 0.014, 0.003); }
export function jammer(g) { paint(g, [0.13, 0.14, 0.12], 0.95); g.box(0, 0.35, 0, 0.6, 0.7, 0.45, 0.03); g.cyl([0, 0.7, 0], [0, 3.6, 0], 0.03, 0.02, 8); for (let i = 0; i < 5; i++) g.box(0, 2.2 + i * 0.28, 0, 0.9 - i * 0.13, 0.02, 0.02, 0.004); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; g.cyl([Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9], [0, 1.8, 0], 0.008, 0.008, 4, { cap: false }); } emis(g, [1.0, 0.10, 0.06], 1.0); g.ball([0, 3.63, 0], 0.035, 8); }
export function droneBody(g) { g.mat({ l: M.POLY, c: [0.05, 0.055, 0.06], r: 0.7 }); g.ball([0, 0, 0], [0.24, 0.10, 0.30], 14); for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { g.beam([x * 0.12, 0.02, z * 0.14], [x * 0.44, 0.06, z * 0.44], 0.035, 0.03); g.cyl([x * 0.44, 0.03, z * 0.44], [x * 0.44, 0.12, z * 0.44], 0.035, 0.03, 10); } g.ball([0, -0.13, 0.12], 0.075, 12); emis(g, [1, 1, 1], 1); g.cyl([0, -0.18, 0.16], [0, -0.195, 0.17], 0.045, 0.045, 12); emis(g, [1, 0.08, 0.05], 0.8); g.box(0, 0.03, -0.29, 0.05, 0.02, 0.02, 0.004); }
export function rotor(g) { g.mat({ l: M.POLY, c: [0.08, 0.08, 0.09], r: 1 }); g.box(0, 0, 0, 0.5, 0.006, 0.035, 0.002); g.box(0, 0, 0, 0.035, 0.0065, 0.5, 0.002); }

// ---------- horizonte: prédios e a Catedral ----------
export function building(g, w, h, d, seed) { g.mat({ l: M.PLASTER, c: [0.55, 0.56, 0.6], f: 16, r: 1, uo: seed }); const s = 1; for (const [a, b, n] of [[[-w / 2, d / 2], [w / 2, d / 2], [0, 0, 1]], [[w / 2, d / 2], [w / 2, -d / 2], [1, 0, 0]], [[w / 2, -d / 2], [-w / 2, -d / 2], [0, 0, -1]], [[-w / 2, -d / 2], [-w / 2, d / 2], [-1, 0, 0]]]) { const L = Math.hypot(a[0] - b[0], a[1] - b[1]); g.set({ uo: 0 }); g.quad([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], h, b[1]], [a[0], h, a[1]], { n, uv: [[seed * 7, 0], [seed * 7 + L * s, 0], [seed * 7 + L * s, h * s], [seed * 7, h * s]] }); } g.mat({ l: M.CONCRETE, c: [0.4, 0.4, 0.45] }); g.box(0, h, 0, w * 0.5, 6, d * 0.5, 0.1); }
export function cathedral(g) { g.mat({ l: M.CONCRETE, c: [0.80, 0.80, 0.84], f: 32 }); const R = 25, H = 114, n = 16; for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU; for (let j = 0; j < 8; j++) { const r = t => R * Math.pow(1 - t, 1.22) + 0.8, y = t => t * H, t0 = j / 8, t1 = (j + 1) / 8, m = (a + b) / 2; const P = (an, t, k = 1) => [Math.cos(an) * r(t) * k, y(t), Math.sin(an) * r(t) * k]; g.quad(P(m, t0, 0.90), P(a, t0), P(a, t1), P(m, t1, 0.90)); g.quad(P(b, t0), P(m, t0, 0.90), P(m, t1, 0.90), P(b, t1)); } } g.box(0, H + 5, 0, 0.7, 10, 0.7, 0.05); g.box(0, H + 7, 0, 0.7, 0.7, 5, 0.05); }
void noise2;
