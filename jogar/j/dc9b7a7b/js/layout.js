// Traçado do parque. Segue a planta real (lago alongado N-S, jardim japonês
// ao norte, locomotiva e portaria a oeste), comprimida para uma missão curta.
// x cresce para leste, z para o sul, y para cima. Tudo em metros.
import { clamp, lerp, smooth, rng, fbm2, noise2, TAU, PI, distXZ } from './math.js';
import { bridgeY } from './landmarks.js';

export const WATER = -0.55;
export const T = { x0: -108, z0: -96, size: 192, n: 256 }; T.cell = T.size / T.n;
export const LAKE = [[6, -22], [14, -23], [20, -12], [24, 6], [28, 20], [34, 30], [39, 48], [44, 64], [48, 84], [50, 100], [12, 100], [9, 88], [3, 78], [-2, 64], [-3.4, 52], [-2.6, 40], [-5, 28], [-7, 14], [-6, 2], [-2, -9], [2, -16]];
export const POND = [[0, -52], [6, -49.5], [13, -50.5], [17, -55], [18, -62], [14, -67], [13.4, -77], [7.6, -78], [7, -69], [3, -66], [0.5, -61], [2, -57]];
export const STREAM = [[7, -50], [9, -42], [6.5, -33], [10, -23]];
export const PATHS = [
  { t: 0, w: 3.0, p: [[-10.5, 62], [-9.5, 50], [-8.6, 42], [-10.5, 32], [-12.5, 22], [-14, 10], [-13.5, 0], [-10.5, -9], [-9, -17.5]] },
  { t: 0, w: 3.0, p: [[-13.6, 0], [-22, -2.5], [-31, -6], [-39, -6.5]] },
  { t: 0, w: 3.0, p: [[-61, -3], [-66, 1.5], [-70.5, 5.8], [-80, 7]] },
  { t: 1, w: 2.9, p: [[-9, -17], [-9, -24], [-9, -31], [-8, -39], [-6.5, -46]] },
  { t: 2, w: 2.2, p: [[-6.5, -45], [-5.4, -50], [-4.2, -56], [-4.4, -62], [-3.6, -70]] },
  { t: 2, w: 2.0, p: [[0.0, -72.4], [5.4, -72]] },
  { t: 2, w: 2.0, p: [[15.2, -72], [18.4, -70.2], [20.4, -67.5]] },
  { t: 2, w: 2.0, p: [[22, -64], [22, -56], [20, -50], [16.4, -45]] },
  { t: 3, w: 1.6, p: [[-12.6, 21], [-18, 22], [-23.5, 18.8]] },
  { t: 3, w: 1.5, p: [[-26, 22.5], [-33, 19], [-40, 10], [-45, 2], [-47, -2]] },
  { t: 3, w: 1.5, p: [[-39.5, -22], [-35, -28], [-27, -35], [-20, -41], [-16.5, -49], [-11, -55], [-5, -58]] },
  { t: 3, w: 1.4, p: [[-63.5, -12], [-64.5, -20], [-60, -24.4], [-50, -24.2], [-41, -23]] },
];
export const PLAZA = { x: -50, z: -6.6, hx: 12.6, hz: 6.6 };
export const GARDEN = { x: 6, z: -61, r: 25 };
export const SHELTER = { x: -50, z: -17.2, L: 23, W: 7.4 }, LOCO = { x: -48, z: -17.2 };
export const ARCH = { x: -76, z: 7 }, TORII = { x: -9, z: -31 }, GATE = { x: -6.5, z: -45.5 };
export const PAV = { x: -3.4, z: -73.5, w: 7.6, d: 5 }, GAZ = { x: 21.3, z: -66, r: 2.6 }, BRIDGE = { x: 10.3, z: -72, L: 10.2, W: 1.9 };
export const GRUTA = { x: -28.5, z: 18.5 }, PIER = { x: 4, z: 42, w: 10, d: 7 }, SPAWN = [11.2, -0.22, 55.2];
export const BOARD = [[16.3, -45.2], [13, -38], [5.5, -31], [-3.5, -25], [-8.8, -20.4]];

// ---------- geometria 2D ----------
export function sdPoly(p, x, z) {
  let d = 1e9, s = 1; const n = p.length;
  for (let i = 0, j = n - 1; i < n; j = i++) { const ax = p[i][0], az = p[i][1], ex = p[j][0] - ax, ez = p[j][1] - az, wx = x - ax, wz = z - az, t = clamp((wx * ex + wz * ez) / (ex * ex + ez * ez), 0, 1), bx = wx - ex * t, bz = wz - ez * t; d = Math.min(d, bx * bx + bz * bz); const a = z >= az, b = z < p[j][1], c = ex * wz > ez * wx; if ((a && b && c) || (!a && !b && !c)) s = -s; }
  return s * Math.sqrt(d);
}
export function sdLine(p, x, z) { let d = 1e9; for (let i = 0; i < p.length - 1; i++) { const ax = p[i][0], az = p[i][1], ex = p[i + 1][0] - ax, ez = p[i + 1][1] - az, wx = x - ax, wz = z - az, t = clamp((wx * ex + wz * ez) / (ex * ex + ez * ez), 0, 1); d = Math.min(d, Math.hypot(wx - ex * t, wz - ez * t)); } return d; }
const sdBox = (b, x, z) => { const dx = Math.abs(x - b.x) - b.hx, dz = Math.abs(z - b.z) - b.hz; return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0); };
// suaviza as trilhas com Catmull-Rom
for (const q of PATHS) { const o = [], p = q.p; for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)], n = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 2.2)); for (let k = 0; k < n; k++) { const t = k / n; o.push([0, 1].map(j => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t))); } } o.push(p[p.length - 1]); q.s = o; }

export const pathD = (x, z, type = -1) => { let d = 1e9; for (const q of PATHS) if (type < 0 || q.t === type) d = Math.min(d, sdLine(q.s, x, z) - q.w / 2); if (type <= 0) d = Math.min(d, sdBox(PLAZA, x, z)); return d; };

// ---------- relevo ----------
const N = T.n + 1; export const H = new Float32Array(N * N); export const PD = new Float32Array(N * N); // altura e distância às trilhas
let PLY = 0;
function rawH(x, z, pd) {
  const dl = sdPoly(LAKE, x, z), dp = sdPoly(POND, x, z), ds = sdLine(STREAM, x, z) - 1.5, ga = smooth(12, 40, Math.hypot(x - 4, z + 58)), w = Math.min(dl, dp, ds);
  if (w < 0) { const dep = dl < 0 ? Math.min(2.3, -dl * 0.42) : dp < 0 ? Math.min(0.9, -dp * 0.45) : 0.35; return WATER - 0.04 - dep + (noise2(x * 0.9, z * 0.9) - 0.5) * 0.12; }
  let h = WATER + smooth(-0.1, 2.4, w) * 0.66; h += 4.3 * smooth(7, 80, dl) * ga * smooth(24, -22, x) + 0.16 * smooth(3, 9, w) * (1 - ga);
  const off = smooth(0.4, 5, pd); h += off * smooth(2, 7, w) * ((fbm2(x * 0.075 + 7, z * 0.075) - 0.45) * 1.5 + (noise2(x * 0.45, z * 0.45) - 0.5) * 0.22);
  // brejo entre o jardim e o lago
  const marsh = smooth(12, 4, Math.hypot((x - 6) * 0.8, (z + 33) * 0.62)); h = lerp(h, WATER + 0.02 + (fbm2(x * 0.32, z * 0.32) - 0.5) * 0.75, marsh * smooth(0.5, 3, pd));
  return h;
}
export function buildTerrain() {
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = T.x0 + i * T.cell, z = T.z0 + j * T.cell; PD[j * N + i] = pathD(x, z); }
  PLY = rawH(PLAZA.x, PLAZA.z, 0);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = T.x0 + i * T.cell, z = T.z0 + j * T.cell; let h = rawH(x, z, PD[j * N + i]);
    // praça da locomotiva plana, junto com o abrigo
    const d = Math.max(Math.abs(x + 50) - 14.5, Math.abs(z + 11.5) - 12.5); h = lerp(PLY, h, smooth(0, 9, d));
    const fl = (cx, cz, r, y) => { h = lerp(y, h, smooth(r, r + 3, Math.hypot(x - cx, z - cz))); };
    fl(PAV.x, PAV.z, 4.6, 0.12); fl(GAZ.x, GAZ.z, 3.0, 0.12); fl(GRUTA.x + 1, GRUTA.z, 4.4, rawH(GRUTA.x + 3, GRUTA.z, 0));
    H[j * N + i] = h;
  }
}
const bil = (A, x, z) => { const u = clamp((x - T.x0) / T.cell, 0, T.n - 1e-3), v = clamp((z - T.z0) / T.cell, 0, T.n - 1e-3), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * N + i; return (A[k] * (1 - f) + A[k + 1] * f) * (1 - g) + (A[k + N] * (1 - f) + A[k + N + 1] * f) * g; };
export const terrainY = (x, z) => bil(H, x, z);
export const pathDist = (x, z) => bil(PD, x, z);
export const plazaY = () => PLY;

// ---------- pisos acima do terreno ----------
export const floors = [];
const toLocal = (o, x, z) => { const c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0), dx = x - o.x, dz = z - o.z; return [dx * c - dz * s, dx * s + dz * c]; };
export function groundY(x, z, y = 1e9) { // y: altura atual, para não "subir" em telhados
  let g = terrainY(x, z);
  for (const f of floors) { const [u, v] = toLocal(f, x, z); if (Math.abs(u) > f.hx || Math.abs(v) > f.hz) continue; const h = f.fn ? f.fn(u, v) : f.y; if (h > g && h < y + 0.6) g = h; }
  return g;
}
export const onDeck = (x, z) => { for (const f of floors) { const [u, v] = toLocal(f, x, z); if (Math.abs(u) <= f.hx && Math.abs(v) <= f.hz) return f; } return null; };
export function surfaceAt(x, z) { const f = onDeck(x, z); if (f) return f.kind || 'madeira'; if (terrainY(x, z) < WATER + 0.06) return 'agua'; const d0 = pathD(x, z, 0), d1 = pathD(x, z, 1), d2 = pathD(x, z, 2); if (Math.min(d0, d1, d2) < 0.1) return 'pedra'; return 'folhas'; }

// ---------- colisores ----------
export const colliders = []; const CG = 3, CN = T.size / CG, cgrid = Array.from({ length: CN * CN }, () => []);
export function box(x, z, hx, hz, y0, y1, o = {}) { const rot = o.rot || 0, c = Math.cos(rot), s = Math.sin(rot); const k = { k: 0, x, z, hx, hz, y0, y1, rot, c, s, r: Math.hypot(hx, hz), see: true, cover: true, ...o }; add(k); return k; }
export function cyl(x, z, r, y0, y1, o = {}) { const k = { k: 1, x, z, r, y0, y1, see: true, cover: false, ...o }; add(k); return k; }
function add(k) { k.id = colliders.length; colliders.push(k); const i0 = clamp(Math.floor((k.x - k.r - 0.5 - T.x0) / CG), 0, CN - 1), i1 = clamp(Math.floor((k.x + k.r + 0.5 - T.x0) / CG), 0, CN - 1), j0 = clamp(Math.floor((k.z - k.r - 0.5 - T.z0) / CG), 0, CN - 1), j1 = clamp(Math.floor((k.z + k.r + 0.5 - T.z0) / CG), 0, CN - 1); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cgrid[j * CN + i].push(k); }
export function near(x, z) { const i = Math.floor((x - T.x0) / CG), j = Math.floor((z - T.z0) / CG); return i < 0 || j < 0 || i >= CN || j >= CN ? [] : cgrid[j * CN + i]; }
// empurra um círculo para fora dos obstáculos
export function pushOut(p, r, y0, y1, skip) {
  let hit = null; for (let it = 0; it < 3; it++) { let any = false; for (const k of near(p[0], p[2])) {
    if (k.off || k === skip || y1 < k.y0 || y0 > k.y1) continue; const dx = p[0] - k.x, dz = p[2] - k.z;
    if (k.k) { const d = Math.hypot(dx, dz), m = k.r + r; if (d < m) { const s = d > 1e-4 ? (m - d) / d : 0; p[0] += dx * s; p[2] += dz * s; if (d <= 1e-4) p[0] += m; any = true; hit = k; } }
    else { const u = dx * k.c - dz * k.s, v = dx * k.s + dz * k.c, cu = clamp(u, -k.hx, k.hx), cv = clamp(v, -k.hz, k.hz); let du = u - cu, dv = v - cv, d = Math.hypot(du, dv); if (d >= r) continue; let nu, nv, m; if (d > 1e-5) { nu = du / d; nv = dv / d; m = r - d; } else { const px = k.hx - Math.abs(u), pz = k.hz - Math.abs(v); if (px < pz) { nu = Math.sign(u) || 1; nv = 0; m = px + r; } else { nu = 0; nv = Math.sign(v) || 1; m = pz + r; } } p[0] += (nu * k.c + nv * k.s) * m; p[2] += (-nu * k.s + nv * k.c) * m; any = true; hit = k; }
  } if (!any) break; }
  return hit;
}
// raio a->b contra colisores; devolve a fração do primeiro toque (1 = livre)
export function ray(a, b, o = {}) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; let best = 1, hk = null, hn = null; const L = Math.hypot(dx, dz) || 1e-6; const seen = o.stamp = ++STAMP; const n = Math.ceil(L / (CG * 0.5)) + 1;
  for (let s = 0; s <= n; s++) { const t = s / n; if (t > best + CG / L) break; for (const k of near(a[0] + dx * t, a[2] + dz * t)) {
    if (k._s === seen) continue; k._s = seen; if (k.off || k === o.skip || (o.see && !k.see) || (o.shot && k.soft)) continue; const ox = a[0] - k.x, oz = a[2] - k.z; let t0, t1, nx = 0, nz = 0;
    if (k.k) { const A = dx * dx + dz * dz, B = ox * dx + oz * dz, C = ox * ox + oz * oz - k.r * k.r, D = B * B - A * C; if (D < 0 || A < 1e-9) continue; const q = Math.sqrt(D); t0 = (-B - q) / A; t1 = (-B + q) / A; nx = ox + dx * t0; nz = oz + dz * t0; }
    else { const u = ox * k.c - oz * k.s, v = ox * k.s + oz * k.c, du = dx * k.c - dz * k.s, dv = dx * k.s + dz * k.c; t0 = -1e9; t1 = 1e9; let ax = 0; for (const [p, d, h, i] of [[u, du, k.hx, 0], [v, dv, k.hz, 1]]) { if (Math.abs(d) < 1e-9) { if (Math.abs(p) > h) { t0 = 1e9; } continue; } let q0 = (-h - p) / d, q1 = (h - p) / d; if (q0 > q1) { const m = q0; q0 = q1; q1 = m; } if (q0 > t0) { t0 = q0; ax = i ? [0, -Math.sign(d)] : [-Math.sign(d), 0]; } t1 = Math.min(t1, q1); } if (ax) { nx = ax[0] * k.c + ax[1] * k.s; nz = -ax[0] * k.s + ax[1] * k.c; } }
    // intervalo vertical
    if (Math.abs(dy) > 1e-9) { let q0 = (k.y0 - a[1]) / dy, q1 = (k.y1 - a[1]) / dy; if (q0 > q1) { const m = q0; q0 = q1; q1 = m; } if (q0 > t0) { t0 = q0; nx = nz = 0; } t1 = Math.min(t1, q1); } else if (a[1] < k.y0 || a[1] > k.y1) continue;
    if (t0 > t1 || t1 < 0 || t0 >= best) continue; if (t0 < 0) { if (o.inside === false) continue; t0 = 0; } best = t0; hk = k; const l = Math.hypot(nx, nz) || 1; hn = [nx / l, 0, nz / l];
  } }
  if (o.terrain) { const m = Math.ceil(L / 0.9); for (let i = 1; i <= m; i++) { const t = i / m; if (t >= best) break; if (a[1] + dy * t < terrainY(a[0] + dx * t, a[2] + dz * t)) { best = t; hk = null; hn = [0, 1, 0]; break; } } }
  o.hit = hk; o.n = hn; return best;
}
let STAMP = 0;
export const sees = (a, b, skip) => ray(a, b, { see: true, skip }) >= 0.999;

// ---------- moitas que escondem ----------
export const bushes = [];
export const inBush = (x, z) => { let m = 0; for (const b of bushes) { const d = Math.hypot(x - b.x, z - b.z); if (d < b.r) m = Math.max(m, smooth(b.r, b.r * 0.45, d)); } return m; };

// ---------- vegetação ----------
export const veg = { canopy: [], palm: [], bamboo: [], shrub: [], fern: [], tuft: [], reed: [], topiary: [], litter: [], far: [], stones: [], rocks: [], seixos: [], galhos: [], relva: [] };
const blocked = []; export const keep = (x, z, r) => blocked.push([x, z, r]);
const free = (x, z, r = 0) => { for (const b of blocked) if (Math.hypot(x - b[0], z - b[1]) < b[2] + r) return false; return true; };
const wet = (x, z) => Math.min(sdPoly(LAKE, x, z), sdPoly(POND, x, z), sdLine(STREAM, x, z) - 1.6);
const inPlaza = (x, z, m) => Math.abs(x + 50) < 13.5 + m && z > -22 - m && z < 0.5 + m;

export function buildVegetation(dens = 1) {
  const r = rng(2024), sp = [];
  const ok = (x, z, d) => { for (const s of sp) if ((s[0] - x) ** 2 + (s[1] - z) ** 2 < (s[2] + d) ** 2) return false; return true; };
  const garden = (x, z) => Math.hypot((x - GARDEN.x) * 0.92, z - GARDEN.z) < GARDEN.r && z < -46.5;
  // dossel
  for (let i = 0; i < 9000 && veg.canopy.length < 470; i++) {
    const x = r.range(-98, 74), z = r.range(-94, 92), pd = pathDist(x, z), w = wet(x, z); if (w < 1.4 || pd < 1.5 || x < -79 && Math.abs(z - 7) < 13 || x < -83 || inPlaza(x, z, 0.6) || !free(x, z, 0.6)) continue; if (garden(x, z) && r() > 0.03) continue; if (z < -28 && z > -46 && x > -4 && x < 17) continue; const nr = pd < 16; const d = nr ? 2.35 : 2.7; if (!ok(x, z, d)) continue; sp.push([x, z, d]);
    const isPalm = r() < 0.13; const s = r.range(0.82, 1.22); if (isPalm) veg.palm.push({ x, z, s, v: r.int(0, 1), a: r() * TAU }); else veg.canopy.push({ x, z, s: s * (nr ? 1 : 1.05), v: r.int(0, 4), a: r() * TAU, g: r() });
  }
  // árvores soltas em posições marcantes
  for (const [x, z, v, s] of [[-17.8, 6, 0, 1.15], [-17, -9, 3, 1.05], [-5.2, -14.5, 1, 0.9], [-13.6, -35, 2, 1.1], [-4.6, -36.5, 0, 1.0], [-33, -10.6, 1, 1.15], [-32, -0.5, 2, 1.0], [-16, 28, 3, 1.1], [-15.5, 44, 1, 1.15], [27, -70, 0, 1.1], [27, -52, 3, 1.05], [-12, -80, 1, 1.15], [3, -83, 2, 1.1], [18, -80, 0, 1.05], [-66, -9, 1, 1.0], [-37, 3.4, 0, 1.0]]) if (ok(x, z, 1.2)) { sp.push([x, z, 2]); veg.canopy.push({ x, z, s, v, a: x * 1.7, g: 0.4 }); }
  for (const [x, z] of [[-14.5, -63], [-11.5, -75], [26.5, -73.5], [27, -60.5], [-17.5, -53.5], [1.5, -80]]) { sp.push([x, z, 1.6]); veg.bamboo.push({ x, z, s: r.range(0.85, 1.1), v: 0, a: r() * TAU }); }
  for (const t of veg.canopy) t.R = [3.9, 4.6, 4.2, 3.7, 4.9][t.v] * t.s;
  // barreira densa no limite da área jogável + moitas de esconderijo perto das trilhas
  const bush = (x, z, k, s, hide) => { veg.shrub.push({ x, z, s, v: k, a: r() * TAU, g: r() }); if (hide) bushes.push({ x, z, r: 1.05 * s }); };
  for (let i = 0; i < 26000 && veg.shrub.length < 1050 * dens; i++) {
    const x = r.range(-84, 40), z = r.range(-88, 68), pd = pathDist(x, z), w = wet(x, z); if (w < 0.7 || pd < 0.75 || pd > 14 || inPlaza(x, z, -0.2) || !free(x, z, 0.4) || garden(x, z)) continue; const lim = 6.6 + 2.6 * noise2(x * 0.11, z * 0.11); const p = pd > lim - 0.8 ? 1 : pd < 2.2 ? 0.30 : 0.18; if (r() > p) continue; const s = pd > lim - 0.8 ? r.range(1.0, 1.5) : r.range(0.75, 1.15); if (!ok(x, z, 0.42 * s)) continue; sp.push([x, z, 0.55 * s]); bush(x, z, r.int(0, 4), s, pd < lim);
  }
  // esconderijos colocados à mão, junto às rotas dos vigias
  for (const [x, z] of [[-6.8, 37], [-7.2, 35.6], [-6.6, 47.6], [-12.9, 38.2], [-13.3, 36.7], [-9.2, 25], [-16.2, 15.6], [-16.9, 14.2], [-10.6, 4.6], [-10.4, 6.1], [-18.4, -4.8], [-19.8, -5.2], [-27, -1.6], [-28.4, -2.2], [-34.6, -3.2], [-6.6, -20.4], [-6.4, -22], [-12.1, -25.2], [-12.4, -26.8], [-5.8, -29], [-4.6, -40.4], [-11.4, -43], [-12.6, -43.6], [-8.4, -51.6], [-8.8, -53.2], [-8.2, -60.8], [24.8, -62.2], [25, -60.6], [18.6, -56.4], [24.4, -53.2], [18.0, -48.4], [-1.2, -54.4], [-23.6, 23.4], [-24.4, 14.6], [-35, 14.6], [-43.4, 6.8], [-64.6, -4.6], [-66.4, -2.2], [-65.2, 5.6], [-67.4, 9.8], [-72, 11.4], [-71.6, 1.4], [-37.0, -10.2], [-36.6, -11.8]]) if (wet(x, z) > 0.3) bush(x, z, r.int(0, 4), r.range(1.0, 1.25), true);
  for (let i = 0; i < 9000 && veg.fern.length < 640 * dens; i++) { const x = r.range(-80, 36), z = r.range(-86, 66), pd = pathDist(x, z); if (wet(x, z) < 0.5 || pd < 0.5 || pd > 9 || inPlaza(x, z, 0) || !free(x, z, 0.2) || (garden(x, z) && r() > 0.12) || !ok(x, z, 0.12)) continue; veg.fern.push({ x, z, s: r.range(0.6, 1.25), v: 0, a: r() * TAU, g: r() }); }
  // capim nas bordas ensolaradas e na beira do lago
  for (let i = 0; i < 40000 && veg.tuft.length < 2600 * dens; i++) { const x = r.range(-80, 36), z = r.range(-86, 70), pd = pathDist(x, z), w = wet(x, z); if (w < 0.15 || pd < 0.12 || pd > 7 || inPlaza(x, z, -0.1) || !free(x, z, 0)) continue; const g = garden(x, z) ? 0.35 : (w < 7 ? 0.95 : pd < 1.0 ? 0.55 : 0.10); if (r() > g) continue; veg.tuft.push({ x, z, s: r.range(0.55, 1.2) * (garden(x, z) ? 0.45 : 1), v: r.int(0, 1), a: r() * TAU, g: r() }); }
  for (let i = 0; i < 26000 && veg.reed.length < 620 * dens; i++) { const x = r.range(-12, 40), z = r.range(-50, 92), w = Math.min(sdPoly(LAKE, x, z), sdLine(STREAM, x, z) - 1.4), marsh = z < -22 && z > -47 && x > -6 && x < 18; if (w > (marsh ? 7 : 0.5) || w < -1.6 || !free(x, z, 0.2) || sdLine(BOARD, x, z) < 1.0 || (z > 34 && z < 60 && x < 16) || (z > -47 && z < -26 && sdLine(STREAM, x, z) < 3.4)) continue; if (!marsh && noise2(x * 0.16, z * 0.16) < 0.52) continue; veg.reed.push({ x, z, s: r.range(0.7, 1.15), v: 0, a: r() * TAU, g: r() }); if (marsh && w > -0.2 && r() < 0.4) bushes.push({ x, z, r: 0.9 }); }
  for (const [x, z, v] of [[-3.0, -48.2, 0], [-2.0, -50.8, 1], [-7.6, -56.4, 0], [-1.9, -57.8, 1], [-7.4, -64.4, 0], [-1.4, -64.2, 0], [-1.0, -67.6, 1], [19.4, -61.4, 1], [24.4, -57.6, 0], [19.2, -52.6, 0], [23.2, -50.6, 1], [18.6, -46.8, 0], [17.4, -73.8, 1], [24.8, -69.2, 0], [4.8, -74.6, 0], [2.6, -69.6, 1]]) veg.topiary.push({ x, z, s: r.range(0.85, 1.15), v, a: r() * TAU });
  for (let i = 0; i < 9000 && veg.litter.length < 760 * dens; i++) { const x = r.range(-78, 28), z = r.range(-84, 64), pd = pathDist(x, z); if (wet(x, z) < 1 || pd > 6 || !free(x, z, -0.2) || r() > (pd < 0 ? 0.35 : 0.8)) continue; veg.litter.push({ x, z, s: r.range(0.8, 1.4), v: r.int(0, 2), a: r() * TAU, g: r() }); }
  // meio-fio de pedras caiadas (marca registrada das trilhas do parque)
  for (const q of PATHS) { if (q.t === 3 || q.t === 2) continue; let acc = 0; for (let i = 0; i < q.s.length - 1; i++) { const a = q.s[i], b = q.s[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L; while (acc < L) { for (const s of [-1, 1]) { const o = q.w / 2 + 0.10 + r() * 0.05, x = a[0] + dx * acc - dz * s * o, z = a[1] + dz * acc + dx * s * o; if (pathDist(x, z) > -0.02 && !onDeck(x, z) && x > -77 && r() > 0.03) veg.stones.push({ x, z, s: r.range(0.8, 1.15), v: r.int(0, 3), a: Math.atan2(dx, dz) + (r() - 0.5) * 0.35, g: r() }); } acc += 0.42 + r() * 0.05; } acc -= L; } }
  // pedras na margem do laguinho
  const ring = (poly, step, lo, hi, pr) => { for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let d = r() * step; d < L; d += step * (0.7 + r() * 0.6)) { if (r() > pr) continue; const x = lerp(a[0], b[0], d / L) + (r() - 0.5) * 0.5, z = lerp(a[1], b[1], d / L) + (r() - 0.5) * 0.5; if (onDeck(x, z) || z > 95) continue; veg.rocks.push({ x, z, s: r.range(lo, hi), v: r.int(0, 3), a: r() * TAU, g: r() }); } } }; ring(POND, 0.75, 0.22, 0.62, 0.85); ring(LAKE, 2.4, 0.2, 0.7, 0.45);
  for (const [x, z, s] of [[-10.5, -65.5, 0.7], [-12.4, -67.6, 0.45], [-13.0, -65.2, 0.3], [-17.6, 9.6, 0.8], [-9.6, 18.6, 0.6], [-6.2, -26.4, 0.7], [-11.8, -21.2, 0.55], [-25.4, 1.2, 0.75], [25.6, -66.4, 0.6]]) { veg.rocks.push({ x, z, s, v: r.int(0, 3), a: r() * TAU, g: 0.6 }); }
  // riacho raso: pedras com musgo nas duas margens e algumas no meio da corrente; sorteio próprio, para não mexer no resto do parque
  { const q = rng(4242), S = []; for (let i = 0; i < STREAM.length - 1; i++) { const a = STREAM[i], b = STREAM[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L; for (let d = 0; d < L; d += 0.62) for (const s of [-1, 1]) { const g = noise2(a[0] + dx * d * 0.5 + s * 9, a[1] * 0.5 + d * 0.45); if (q() > 0.35 + g * 0.8) continue; const o = 1.15 + q() * 1.5, x = a[0] + dx * d - dz * s * o, z = a[1] + dz * d + dx * s * o, big = q(); S.push([x, z, big > 0.80 ? q.range(0.95, 1.55) : big > 0.42 ? q.range(0.5, 0.9) : q.range(0.2, 0.45)]); } for (let d = 1; d < L; d += 2.1) if (q() < 0.72) { const o = (q() - 0.5) * 1.7; S.push([a[0] + dx * d - dz * o, a[1] + dz * d + dx * o, q.range(0.42, 0.78)]); } }
    for (const [x, z, s] of S) { const db = sdLine(BOARD, x, z); if (onDeck(x, z) || db < 0.9 + s * 0.9 || !free(x, z, 0.1) || pathDist(x, z) < 0.3) continue; veg.rocks.push({ x, z, s, v: q.int(0, 5), a: q() * TAU, g: q(), dy: Math.max(-0.10 * s, WATER - 0.16 * s - terrainY(x, z)) }); }
    // rochedos com musgo ao lado das trilhas, longe das moitas de esconderijo
    let nr = 0; for (let i = 0; i < 20000 && nr < 34; i++) { const x = q.range(-72, 26), z = q.range(-50, 58), pd = pathDist(x, z), s = q.range(0.55, 1.25); if (pd < 0.55 + s * 0.85 || pd > 3.4 || wet(x, z) < 0.8 || inPlaza(x, z, 1.2) || onDeck(x, z) || !free(x, z, 0.8) || garden(x, z) || !ok(x, z, s * 0.9)) continue; let c = false; for (const b of bushes) if (Math.hypot(b.x - x, b.z - z) < b.r + s) { c = true; break; } for (const k of veg.rocks) if (!c && Math.hypot(k.x - x, k.z - z) < (nr % 3 ? 9 : 0) && k.t) { c = true; break; } if (c) continue; sp.push([x, z, s]); nr++; veg.rocks.push({ x, z, s, v: q.int(0, 5), a: q() * TAU, g: q(), dy: -0.12 * s, t: 1 }); for (let j = q.int(1, 3); j--;) { const a = q() * TAU, d = s * (0.95 + q() * 0.5), u = x + Math.cos(a) * d, w = z + Math.sin(a) * d; if (pathDist(u, w) > 0.35) veg.rocks.push({ x: u, z: w, s: s * q.range(0.22, 0.45), v: q.int(0, 5), a: q() * TAU, g: q(), dy: -0.04 }); } }
    // seixos soltos na beira das trilhas, na margem da água e no leito do riacho; galhos caídos na mata
    for (let i = 0; i < 30000 && veg.seixos.length < 900 * dens; i++) { const x = q.range(-80, 36), z = q.range(-86, 66), pd = pathDist(x, z), w = wet(x, z); if (onDeck(x, z) || inPlaza(x, z, -0.4) || !free(x, z, 0) || w < -1.2) continue; const st = sdLine(STREAM, x, z); const p = st < 3.2 ? 1 : w < 2.2 ? 0.55 : pd > -0.25 && pd < 0.9 ? 0.42 : pd > 0.9 && pd < 4 ? 0.06 : 0; if (q() > p) continue; veg.seixos.push({ x, z, s: q.range(0.7, 1.35), v: q.int(0, 2), a: q() * TAU, g: q() }); }
    for (let i = 0; i < 9000 && veg.galhos.length < 150 * dens; i++) { const x = q.range(-80, 34), z = q.range(-86, 64), pd = pathDist(x, z); if (wet(x, z) < 0.8 || pd < 0.35 || pd > 6 || inPlaza(x, z, 0.5) || onDeck(x, z) || !free(x, z, 0.5) || garden(x, z)) continue; veg.galhos.push({ x, z, s: q.range(0.75, 1.3), v: q.int(0, 2), a: q() * TAU, g: q() }); } }
  // anel distante de retratos de árvores
  for (let i = 0; i < 4000 && veg.far.length < 520; i++) { const a = r() * TAU, d = r.range(88, 150), x = -12 + Math.cos(a) * d, z = Math.sin(a) * d; if (x < -84 && Math.abs(z - 7) < 40) continue; if (Math.abs(x + 12) < 92 && Math.abs(z) < 92) continue; if (sdPoly(LAKE, x, z) < 2) continue; if (!ok(x, z, 2.2)) continue; sp.push([x, z, 2.2]); veg.far.push({ x, z, s: r.range(0.9, 1.35), v: r.int(0, 4), a: r() * TAU, g: r() }); }
}

// ---------- céu visível por entre as copas (0 mata fechada, 1 clareira) ----------
export const SKYN = 128; export const SKY = new Float32Array(SKYN * SKYN).fill(1);
export function buildSky() {
  const c = T.size / SKYN; for (const t of veg.canopy) { const R = t.R * 1.15, i0 = Math.floor((t.x - R - T.x0) / c), i1 = Math.ceil((t.x + R - T.x0) / c), j0 = Math.floor((t.z - R - T.z0) / c), j1 = Math.ceil((t.z + R - T.z0) / c); for (let j = Math.max(0, j0); j <= Math.min(SKYN - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(SKYN - 1, i1); i++) { const d = Math.hypot(T.x0 + (i + 0.5) * c - t.x, T.z0 + (j + 0.5) * c - t.z) / R; if (d < 1) SKY[j * SKYN + i] *= 1 - 0.55 * (1 - d * d); } }
  const A = SKY.slice(); for (let j = 1; j < SKYN - 1; j++) for (let i = 1; i < SKYN - 1; i++) { let s = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) s += A[(j + b) * SKYN + i + a]; SKY[j * SKYN + i] = s / 9; }
}
export const skyAt = (x, z) => { const u = clamp((x - T.x0) / T.size * SKYN - 0.5, 0, SKYN - 1.001), v = clamp((z - T.z0) / T.size * SKYN - 0.5, 0, SKYN - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * SKYN + i; return (SKY[k] * (1 - f) + SKY[k + 1] * f) * (1 - g) + (SKY[k + SKYN] * (1 - f) + SKY[k + SKYN + 1] * f) * g; };

// ---------- navegação ----------
export const NG = 256, NC = T.size / NG; export const walk = new Uint8Array(NG * NG), WY = new Float32Array(NG * NG); // célula livre e altura do piso nela
const cellOf = (x, z) => [clamp(Math.floor((x - T.x0) / NC), 0, NG - 1), clamp(Math.floor((z - T.z0) / NC), 0, NG - 1)];
export const cellPos = i => [T.x0 + (i % NG + 0.5) * NC, 0, T.z0 + (Math.floor(i / NG) + 0.5) * NC];
export function playable(x, z) { const f = onDeck(x, z); if (f) return true; if (terrainY(x, z) < WATER - 0.02) return false; if (x < -80.5 || x > 32 || z > 60 || z < -84) return false; for (const q of floors) { const [u, v] = toLocal(q, x, z); if (Math.abs(u) < q.hx + 1.1 && Math.abs(v) < q.hz + 1.1) return true; } const d = pathDist(x, z), gd = Math.hypot((x - GARDEN.x) * 0.92, z - GARDEN.z) < GARDEN.r - 1 && z < -46; return gd || d < 6.6 + 2.6 * noise2(x * 0.11, z * 0.11); }
export function buildNav() {
  for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) { const x = T.x0 + (i + 0.5) * NC, z = T.z0 + (j + 0.5) * NC; let w = playable(x, z) ? 1 : 0; const hc = NC * 0.5; if (w && !onDeck(x, z) && !(playable(x - hc, z) && playable(x + hc, z) && playable(x, z - hc) && playable(x, z + hc))) w = 0; if (w) { const y = groundY(x, z); for (const k of near(x, z)) { if (k.nonav || k.y1 < y + 0.35 || k.y0 > y + 1.6) continue; const dx = x - k.x, dz = z - k.z; if (k.k) { if (Math.hypot(dx, dz) < k.r + 0.36) { w = 0; break; } } else { const u = dx * k.c - dz * k.s, v = dx * k.s + dz * k.c; if (Math.abs(u) < k.hx + 0.36 && Math.abs(v) < k.hz + 0.36) { w = 0; break; } } } } if (w) w = pathDist(x, z) < 0.6 || onDeck(x, z) ? 1 : 2; if (w && onDeck(x, z)) { const y = groundY(x, z); for (let a = 0; a < 8; a++) if (y - groundY(x + Math.cos(a * PI / 4) * 0.36, z + Math.sin(a * PI / 4) * 0.36) > 0.5) { w = 3; break; } } /* 3: beirada, só se não houver outro jeito */ walk[j * NG + i] = w; WY[j * NG + i] = groundY(x, z); }
}
const DEGRAU = 0.55; // ninguém sobe nem despenca mais que isso num passo
// folga real até os colisores (a grade sozinha deixa passar rente às quinas)
export function roomy(x, z, r) { const y = groundY(x, z); for (const k of near(x, z)) { if (k.off || k.nonav || k.y1 < y + 0.35 || k.y0 > y + 1.6) continue; const dx = x - k.x, dz = z - k.z; if (k.k) { if (Math.hypot(dx, dz) < k.r + r) return false; } else { const u = Math.max(Math.abs(dx * k.c - dz * k.s) - k.hx, 0), v = Math.max(Math.abs(dx * k.s + dz * k.c) - k.hz, 0); if (Math.hypot(u, v) < r) return false; } } return true; }
export const walkable = (x, z) => { const [i, j] = cellOf(x, z); return walk[j * NG + i] > 0; };
const beira = (x, z) => { const [i, j] = cellOf(x, z); return walk[j * NG + i] === 3; };
export function nearestWalk(x, z) { const [ci, cj] = cellOf(x, z); if (walk[cj * NG + ci]) return cj * NG + ci; for (let r = 1; r < 14; r++) { let b = -1, bd = 1e9; for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) { if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < 0 || j < 0 || i >= NG || j >= NG || !walk[j * NG + i]) continue; const d = (i - ci) ** 2 + (j - cj) ** 2; if (d < bd) { bd = d; b = j * NG + i; } } if (b >= 0) return b; } return -1; }
const gs = new Float32Array(NG * NG), from = new Int32Array(NG * NG), mark = new Int32Array(NG * NG); let mk = 0;
export function findPath(a, b, maxN = 24000) {
  const s = nearestWalk(a[0], a[2]), e = nearestWalk(b[0], b[2]); if (s < 0 || e < 0) return null; if (s === e) return [[b[0], 0, b[2]]]; mk++; const heap = [], ei = e % NG, ej = (e / NG) | 0; const hf = i => { const dx = Math.abs(i % NG - ei), dy = Math.abs(((i / NG) | 0) - ej); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
  const push = (i, f) => { let k = heap.length; heap.push([f, i]); while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } }, pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let k = 0; for (; ;) { const c = 2 * k + 1; let m = k; if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (c + 1 < heap.length && heap[c + 1][0] < heap[m][0]) m = c + 1; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return t; };
  gs[s] = 0; from[s] = -1; mark[s] = mk; push(s, hf(s)); let n = 0, ok = false, mel = s, mh = hf(s), fim = e; const done = new Set(); // mel: ponto alcançável mais perto do destino
  while (heap.length && n++ < maxN) { const [, c] = pop(); if (c === e) { ok = true; break; } if (done.has(c)) continue; done.add(c); { const h = hf(c); if (h < mh) { mh = h; mel = c; } } const ci = c % NG, cj = (c / NG) | 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= NG || j >= NG) continue; const q = j * NG + i; if (!walk[q] || Math.abs(WY[q] - WY[c]) > DEGRAU) continue; if (di && dj && (!walk[cj * NG + i] || !walk[j * NG + ci] || Math.abs(WY[cj * NG + i] - WY[c]) > DEGRAU || Math.abs(WY[j * NG + ci] - WY[c]) > DEGRAU)) continue; const g = gs[c] + (di && dj ? 1.414 : 1) * (walk[q] === 3 ? 4 : walk[q] === 2 ? 1.55 : 1); if (mark[q] !== mk || g < gs[q]) { mark[q] = mk; gs[q] = g; from[q] = c; push(q, g + hf(q)); } } }
  if (!ok) { if (mel === s) return null; fim = mel; } const raw = []; for (let c = fim; c >= 0; c = from[c]) raw.push(cellPos(c)); raw.reverse(); if (ok) raw[raw.length - 1] = walkable(b[0], b[2]) && roomy(b[0], b[2], 0.30) ? [b[0], 0, b[2]] : raw[raw.length - 1];
  // encurta o caminho enquanto houver linha livre
  const o = [], clear = (p, q) => { const L = distXZ(p, q), m = Math.ceil(L / 0.25); let y = groundY(p[0], p[2]); for (let i = 1; i < m; i++) { const x = lerp(p[0], q[0], i / m), z = lerp(p[2], q[2], i / m), h = groundY(x, z); if (!walkable(x, z) || beira(x, z) || Math.abs(h - y) > 0.42 || !roomy(x, z, 0.33)) return false; y = h; } return L < 14; }; let i = 0; while (i < raw.length - 1) { let j = Math.min(raw.length - 1, i + 26); while (j > i + 1 && !clear(raw[i], raw[j])) j--; o.push(raw[j]); i = j; } return o;
}

// ---------- pisos e colisores das construções ----------
export const lamps = []; export const props = {};
// como um objeto de base 2hx por 2hz assenta no terreno: altura e inclinação, sem deixar canto no ar
export function assenta(x, z, a, hx, hz, max = 0.16) {
  const c = Math.cos(a), s = Math.sin(a), h = (u, v) => terrainY(x + u * c + v * s, z - u * s + v * c), A = h(hx, hz), B = h(hx, -hz), C = h(-hx, hz), D = h(-hx, -hz), lim = v => Math.max(-max, Math.min(max, v));
  const sx = lim((A + B - C - D) / (4 * hx)), sz = lim((A + C - B - D) / (4 * hz)); return { sx, sz, y: Math.min(A - sx * hx - sz * hz, B - sx * hx + sz * hz, C + sx * hx - sz * hz, D + sx * hx + sz * hz) };
}
export const VAN = { x: -68.6, z: 1.6, a: 0.28, hx: 1.6, hz: 0.85, max: 0.3 };
const lamp = (o) => { lamps.push({ on: true, elec: true, r: 11, i: 1, col: [1, 0.62, 0.30], ang: 1.05, soft: 0.45, dir: [0, -1, 0], shadow: true, vol: 1, ...o }); return lamps[lamps.length - 1]; };
export const POSTS = [[-6.0, 46.4, PI * 0.80], [-13.1, 31.4, 0.15], [-11.4, 14.6, PI * 0.95], [-16.3, -2.4, -0.55], [-25.3, -6.3, -0.9], [-12.0, -13.0, 0.1], [-11.5, -29.0, 0.12], [-10.2, -41.0, 0.2], [-36.6, -4.2, PI * 0.9], [-64.4, 2.6, 0.75]];
export function buildStructures() {
  const py = PLY, G = (x, z) => terrainY(x, z), F = (x, z, hx, hz, y, o = {}) => floors.push({ x, z, hx, hz, y, ...o });
  // píer
  F(PIER.x, PIER.z, PIER.w / 2, PIER.d / 2, 0.06); F(-4.2, 42, 3.4, 1.2, 0.06); F(3.2, 51, 1.25, 5.6, -0.22, { kind: 'plastico' }); F(9.2, 55.2, 4.85, 1.25, -0.22, { kind: 'plastico' });
  for (const x of [-1, -0.33, 0.33, 1]) for (const s of [-1, 1]) box(PIER.x + x * 4.8, PIER.z + s * 3.3, 0.09, 0.09, -1, 2.9, { cover: false });
  box(1.0, 39.9, 1.15, 0.9, 0, 1.12); box(6.9, 43.9, 0.55, 0.55, 0, 1.1); box(5.7, 44.4, 0.5, 0.45, 0, 1.0); box(3.9, 40.0, 0.62, 0.40, 0, 0.66); box(2.45, 50.6, 0.42, 0.62, -0.3, 0.55); box(8.7, 39.4, 0.45, 0.4, 0, 0.62);
  box(PIER.x + 1.6, PIER.z - 3.45, 3.3, 0.05, 0, 1.0, { cover: false, see: false }); floors[floors.length - 1].kind = 'plastico'; box(1.05, 45.45, 0.95, 0.05, 0, 1.0, { cover: false, see: false }); box(6.85, 45.45, 2.2, 0.05, 0, 1.0, { cover: false, see: false }); box(9.0, 42, 0.05, 3.45, 0, 1.0, { cover: false, see: false });
  keep(-3.5, 42, 3); keep(2, 42, 7);
  // gruta
  const gy = G(GRUTA.x + 2, GRUTA.z); box(GRUTA.x - 1.6, GRUTA.z, 1.7, 2.9, gy - 1, gy + 3.6); box(GRUTA.x + 0.1, GRUTA.z, 0.5, 0.9, gy, gy + 0.85); for (const s of [-1, 1]) cyl(GRUTA.x + 0.2, GRUTA.z + s * 2.9, 0.85, gy - 1, gy + 1.0, { cover: false }); keep(GRUTA.x, GRUTA.z, 5);
  // locomotiva, abrigo e praça
  box(LOCO.x - 2, LOCO.z, 8.4, 1.1, py, py + 3.2); box(LOCO.x + 5.9, LOCO.z, 0.7, 0.95, py, py + 0.95);
  box(SHELTER.x + 1.5, SHELTER.z - 3.5, 9.0, 0.14, py, py + 3.2); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) box(SHELTER.x - 11 + i * 4.4, SHELTER.z + s * 3.45, 0.14, 0.14, py, py + 3.8, { cover: false }); for (let i = 0; i < 11; i++) if (i !== 2 && i !== 8) box(-60 + i * 2 + 1, -13.0, 0.95, 0.05, py, py + 0.95, { see: false, cover: false }); keep(SHELTER.x, SHELTER.z, 13); keep(-39, -17, 3); keep(-61, -17, 3);
  box(-44.2, -2.6, 2.05, 1.0, py, py + 2.35); box(-59.2, -6.4, 0.62, 1.2, py, py + 1.55, { tag: 'gerador' }); for (const [x, z] of [[-49.4, -5.0], [-53.6, -8.6]]) box(x, z, 0.80, 0.92, py, py + 0.78, { cover: false }); for (const [x, z, a, h] of [[-52.2, -11.4, 0.2, 0.62], [-46.4, -10.2, -0.3, 1.0], [-55.4, -3.4, 0.5, 1.0], [-56.5, -10.6, 0, 0.68], [-41.4, -9.0, 0.1, 1.0], [-40.8, -7.8, 0.5, 0.62]]) box(x, z, 0.60, 0.44, py, py + h, { rot: a });
  cyl(-61.4, -10.4, 0.25, py, py + 3, { cover: false }); cyl(-39.6, -11.2, 0.25, py, py + 3, { cover: false }); box(-57.9, -11.6, 0.35, 0.3, py, py + 0.75, { cover: false }); keep(-50, -6.6, 11);
  // van e portal
  const vy = G(-69, 1.4); box(-68.6, 1.6, 2.55, 0.98, vy, vy + 2.1, { rot: 0.28 }); keep(-68.6, 1.6, 3); const ay = G(ARCH.x, ARCH.z); for (const s of [-1, 1]) box(ARCH.x, ARCH.z + s * 9.4, 1.4, 0.7, ay - 0.5, ay + 1.2); box(ARCH.x + 0.6, ARCH.z + 6.6, 1.5, 1.3, ay, ay + 3); keep(ARCH.x, ARCH.z, 9); box(ARCH.x + 0.5, ARCH.z - 7.4, 0.1, 2.6, ay, ay + 2.2, { see: false, cover: false });
  // torii, portão e cercas do jardim
  const ty = G(TORII.x, TORII.z); for (const s of [-1, 1]) box(TORII.x + s * 2.15, TORII.z, 0.22, 0.22, ty, ty + 4.2, { cover: false }); box(TORII.x + 3.85, TORII.z + 0.5, 0.62, 0.06, ty, ty + 1.75); keep(TORII.x, TORII.z, 3); keep(TORII.x + 3.8, TORII.z, 1.2);
  const ky = G(GATE.x, GATE.z); for (const s of [-1, 1]) box(GATE.x + s * 1.25, GATE.z, 0.18, 0.7, ky, ky + 3.1); box(GATE.x - 4.6, GATE.z, 3.1, 0.07, ky, ky + 1.55, { tag: 'cerca' }); box(GATE.x + 3.4, GATE.z, 1.9, 0.07, ky, ky + 1.55, { tag: 'cerca' }); keep(GATE.x, GATE.z, 3.2); keep(GATE.x - 4.5, GATE.z, 1); keep(GATE.x - 7, GATE.z, 1); keep(GATE.x + 4, GATE.z, 1.4);
  // pavilhão, gazebo, ponte
  F(PAV.x, PAV.z, PAV.w / 2 + 0.1, PAV.d / 2 + 0.1, 0.12 + 0.25); for (const x of [-1, -0.33, 0.33, 1]) for (const s of [-1, 1]) box(PAV.x + x * (PAV.w / 2 - 0.2), PAV.z + s * (PAV.d / 2 - 0.2), 0.12, 0.12, 0, 3, { cover: false }); box(PAV.x - 0.6, PAV.z - 1.4, 0.72, 0.38, 0.3, 1.16); box(PAV.x + 2.6, PAV.z - 1.5, 0.6, 0.44, 0.3, 1.0); keep(PAV.x, PAV.z, 6);
  F(GAZ.x, GAZ.z, 2.35, 2.35, 0.12 + 0.23); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + PI / 6; cyl(GAZ.x + Math.cos(a) * 2.48, GAZ.z + Math.sin(a) * 2.48, 0.12, 0, 3, { cover: false }); if (i !== 3 && i !== 0) { const m = a + PI / 6; box(GAZ.x + Math.cos(m) * 2.15, GAZ.z + Math.sin(m) * 2.15, 0.06, 1.18, 0.3, 1.3, { rot: -m, cover: true, tag: 'rail' }); } } box(GAZ.x, GAZ.z, 0.5, 0.35, 0.3, 1.14, { tag: 'mesa', cover: false }); keep(GAZ.x, GAZ.z, 3.6);
  F(BRIDGE.x, BRIDGE.z, BRIDGE.L / 2 + 0.1, 0.90, 0, { fn: u => 0.05 + bridgeY(u / BRIDGE.L + 0.5) }); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const t = (i + 0.5) / 5, y = bridgeY(t); box(BRIDGE.x + (t - 0.5) * BRIDGE.L, BRIDGE.z + s * 0.97, BRIDGE.L / 10, 0.05, y, y + 1.1, { cover: false, see: false }); } keep(BRIDGE.x, BRIDGE.z, 5.6);
  for (let i = 0; i < BOARD.length - 1; i++) { const a = BOARD[i], b = BOARD[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); F((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0.75, L / 2 + 0.35, 0.02, { rot: Math.atan2(b[0] - a[0], b[1] - a[1]) }); } keep(16, -45, 1.2); keep(-9, -20, 1);
  props.lanterns = [[-8.9, -44.0], [-2.4, -52.6], [-7.0, -58.6], [2.8, -70.6], [17.2, -68.8], [19.6, -58.8], [14.6, -46.6]]; for (const [x, z] of props.lanterns) { cyl(x, z, 0.24, 0, 1.75, { cover: false }); keep(x, z, 0.7); const y = G(x, z); lamp({ p: [x, y + 1.10, z], r: 5.2, i: 0.55, col: [1, 0.50, 0.20], point: true, elec: false, shadow: false, vol: 0.5, kind: 'lanterna' }); }
  // postes
  for (const [x, z, a] of POSTS) { cyl(x, z, 0.10, -1, 5, { cover: false }); keep(x, z, 0.9); const y = G(x, z); lamp({ p: [x + Math.cos(a) * 0.95, y + 3.64, z - Math.sin(a) * 0.95], r: 11.5, i: 1.5, ang: 1.12, col: [1, 0.71, 0.41], kind: 'poste', base: [x, y, z], rot: a }); }
  lamp({ p: [1.6, 2.42, 42], r: 9, i: 0.9, ang: 1.2, col: [1, 0.78, 0.52], kind: 'bulbo' }); lamp({ p: [6.6, 2.42, 41.6], r: 9, i: 0.9, ang: 1.2, col: [1, 0.78, 0.52], kind: 'bulbo' });
  lamp({ p: [-54.2, py + 3.3, -14.6], r: 9, i: 0.95, ang: 1.15, col: [0.80, 1.0, 0.78], kind: 'bulbo' }); lamp({ p: [-45.0, py + 3.3, -14.6], r: 9, i: 0.95, ang: 1.15, col: [0.80, 1.0, 0.78], kind: 'bulbo' });
  lamp({ p: [-61.3, py + 3.1, -10.3], r: 22, i: 3.4, ang: 0.86, dir: [0.78, -0.52, 0.30], col: [0.86, 0.94, 1.0], kind: 'refletor', base: [-61.4, py, -10.4], rot: Math.atan2(0.78, 0.30) }); lamp({ p: [-39.7, py + 3.1, -11.1], r: 22, i: 3.2, ang: 0.82, dir: [-0.70, -0.50, 0.46], col: [0.86, 0.94, 1.0], kind: 'refletor', base: [-39.6, py, -11.2], rot: Math.atan2(-0.70, 0.46) });
  lamp({ p: [PAV.x, 2.72, PAV.z], r: 8, i: 0.8, ang: 1.2, col: [1, 0.75, 0.47], kind: 'bulbo' }); lamp({ p: [GAZ.x, 2.62, GAZ.z], r: 8, i: 0.95, ang: 1.2, col: [1, 0.75, 0.47], kind: 'bulbo' });
  lamp({ p: [GRUTA.x + 0.74, gy + 1.34, GRUTA.z], r: 6.5, i: 0.72, col: [1, 0.52, 0.20], point: true, elec: false, shadow: false, vol: 0.8, kind: 'velas', flick: 1 });
  const vi = assenta(VAN.x, VAN.z, VAN.a, VAN.hx, VAN.hz, VAN.max), vd = [Math.cos(0.28), vi.sx - 0.10, -Math.sin(0.28)]; lamp({ p: [-68.6 + vd[0] * 2.65, vi.y + 0.86 + vi.sx * 2.65, 1.6 + vd[2] * 2.65], r: 24, i: 3.0, ang: 0.40, soft: 0.6, dir: vd, col: [0.95, 0.97, 1.0], elec: false, kind: 'farol', vol: 1.5 });
  for (const s of [-1, 1]) lamp({ p: [ARCH.x + 0.1, ay + 0.35, ARCH.z + s * 7.2], r: 10, i: 1.2, ang: 0.7, dir: [0, 0.86, -s * 0.5], col: [1, 0.78, 0.52], kind: 'chao', elec: false, shadow: false, vol: 0.8 });
  lamp({ p: [-88, 9, -6], r: 24, i: 2.4, ang: 1.1, col: [1, 0.72, 0.42], elec: false, kind: 'rua', shadow: false }); lamp({ p: [-88, 9, 22], r: 24, i: 2.4, ang: 1.1, col: [1, 0.72, 0.42], elec: false, kind: 'rua', shadow: false });
  // mobiliário
  props.benches = [[-11.7, 37.2, 1.45], [-14.9, 27, 1.35], [-10.5, 9.4, -1.6], [-11.7, -6, -1.2], [-23.6, 14.0, -0.9], [-18.2, 0.8, 0.25], [-1.6, -62.4, -1.5], [24.0, -55.0, -1.55], [-7.1, -34.4, -1.6]]; for (const [x, z, a] of props.benches) { box(x, z, 0.85, 0.30, G(x, z) - 0.1, G(x, z) + 0.92, { rot: a }); keep(x, z, 1.1); }
  props.bins = [[-11.4, 41], [-16.2, 3.6], [-11.4, -18.4], [-38.4, -1.0], [-62.2, -0.4], [-9.0, -47.6]]; for (const [x, z] of props.bins) { cyl(x, z, 0.24, 0, G(x, z) + 1.1, { cover: false }); keep(x, z, 0.5); }
  props.signs = [['P_LAGO', -12.0, 2.8, 1.2], ['P_608', -17.6, 1.8, 0.5], ['P_GRUTA', -15.2, 23.4, 1.0], ['P_BICHOS', -6.9, 33.2, -1.3]]; for (const [, x, z, a] of props.signs) { box(x, z, 0.70, 0.06, G(x, z), G(x, z) + 1.65, { rot: a }); keep(x, z, 1); }
  // caixas dos invasores ao longo da rota: coberturas
  props.crates = [[-7.7, 39.0, 0.3, 1.0, 1], [-14.6, 18.2, 0.5, 0.95, 1], [-10.6, -1.2, 0.2, 1.0, 1], [-30.0, -7.8, 0.4, 1.0, 1], [-11.0, -36.0, 0.15, 1.0, 1], [-9.6, -49.0, 0.3, 0.95, 0], [-6.9, -66.6, 0.1, 1.0, 1], [18.2, -64.2, 0.4, 0.95, 0], [23.8, -61.2, 0.2, 0.9, 1], [17.9, -53.2, -0.3, 1.0, 1], [-63.8, 5.0, 0.3, 1.0, 1], [-71.0, 8.4, 0.1, 1.0, 1]]; for (const [x, z, a, s] of props.crates) { const y = G(x, z); box(x, z, s * 0.5, s * 0.5, y - 0.1, y + s, { rot: a }); keep(x, z, 0.8); }
}
export function treeColliders() { for (const t of veg.canopy) if (pathDist(t.x, t.z) < 11) { t.k = cyl(t.x, t.z, [0.36, 0.44, 0.40, 0.30, 0.50][t.v] * t.s, -3, 14, { tree: true, cover: false }); } for (const t of veg.palm) if (pathDist(t.x, t.z) < 11) cyl(t.x, t.z, 0.17 * t.s, -3, 14, { tree: true, cover: false }); for (const t of veg.bamboo) cyl(t.x, t.z, 0.85 * t.s, -3, 6, { bambu: true, cover: false }); for (const t of veg.rocks) if (t.s > 0.42) { const y = terrainY(t.x, t.z); cyl(t.x, t.z, t.s * 0.75, y - 1, y + t.s * 0.75, { cover: false }); } for (const t of veg.topiary) { const y = terrainY(t.x, t.z); cyl(t.x, t.z, 0.34 * t.s, y, y + 1.2, { see: false, cover: false }); } }

// relva baixa em 3D por cima da textura de capim, só onde a textura também é capim
function buildRelva(dens) { const q = rng(909), bin = new Set(); for (let i = 0; i < 90000 && veg.relva.length < 5600 * dens; i++) { const x = q.range(-74, 34), z = q.range(-86, 62), pd = pathDist(x, z); if (pd < 0.16 || pd > 7.5 || inPlaza(x, z, 0) || onDeck(x, z)) continue; const w = wet(x, z); if (w < 0.25) continue; const dl = sdPoly(LAKE, x, z), g = Math.hypot((x - GARDEN.x) * 0.92, z - GARDEN.z); let gr = smooth(0.55, 0.95, skyAt(x, z)) * 0.7; gr = Math.max(gr, smooth(GARDEN.r, GARDEN.r - 4, g) * (z < -46 ? 1 : 0), 0.85 * smooth(6.5, 2, dl)); if (Math.hypot((x + 11.6) / 3.2, (z + 66.2) / 4) < 1.1 || q() > (gr - 0.30) * 1.5 || !free(x, z, -0.2)) continue; const k = Math.round(x * 3.2) + '_' + Math.round(z * 3.2); if (bin.has(k)) continue; bin.add(k); veg.relva.push({ x, z, s: q.range(0.75, 1.35), v: q.int(0, 1), a: q() * TAU, g: q() }); } }
export function buildLayout(dens) { buildTerrain(); buildStructures(); buildVegetation(dens); treeColliders(); buildSky(); buildRelva(dens); buildNav(); }
