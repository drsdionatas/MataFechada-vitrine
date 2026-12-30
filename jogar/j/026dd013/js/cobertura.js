// Esconder: acha os obstáculos em volta, escolhe o melhor para onde o jogador olha, leva o soldado até lá
// abaixado e sem barulho, e cuida dele encostado: anda rente, contorna tronco e sai na quina para apontar o pulso.
import * as L from './layout.js';
import { amola } from './fluido.js';
import { add, mad, dot, norm, distXZ, lerp, clamp, damp, dampAngle, wrapPi, yawDir, smooth } from './math.js';

const FOLGA = 0.37, LONGE = 12.5; // do centro do corpo até a face do obstáculo; até onde ele corre
// caixa, muro, banco, tronco grosso e touceira de bambu servem; poste e galho não
const serve = (k, y) => !k.off && (k.k ? (k.tree || k.bambu) && k.r > 0.27 : k.cover) && k.y1 > y + 0.72 && k.y0 < y + 0.6;
const FACES = [[1, 1], [1, -1], [0, 1], [0, -1]]; // eixo da face na caixa (1: z, 0: x) e lado

function monta(k, y, n, t, q, hw, f) { const p = mad(f, n, FOLGA); p[1] = L.groundY(p[0], p[2], y + 0.4); return { k, n, t, q, hw, p, high: k.y1 > p[1] + 1.42, cil: !!k.k }; }
// ponto encostado numa face da caixa, ou no tronco do lado de n
function face(k, p, [ax, s]) { const dx = p[0] - k.x, dz = p[2] - k.z, u = dx * k.c - dz * k.s, v = dx * k.s + dz * k.c, hw = ax ? k.hx : k.hz, q = clamp(ax ? u : v, -Math.max(0, hw - 0.18), Math.max(0, hw - 0.18)), lu = ax ? q : s * k.hx, lv = ax ? s * k.hz : q; return monta(k, p[1], ax ? [s * k.s, 0, s * k.c] : [s * k.c, 0, -s * k.s], ax ? [k.c, 0, -k.s] : [k.s, 0, k.c], q, hw, [k.x + lu * k.c + lv * k.s, 0, k.z - lu * k.s + lv * k.c]); }
function tronco(k, y, n) { return monta(k, y, n, [n[2], 0, -n[0]], 0, k.r, [k.x + n[0] * k.r, 0, k.z + n[2] * k.r]); }
// o lugar mais perto de p em volta do obstáculo
export function lugar(k, p) {
  if (k.k) return tronco(k, p[1], norm([p[0] - k.x + 1e-4, 0, p[2] - k.z])); const dx = p[0] - k.x, dz = p[2] - k.z, u = dx * k.c - dz * k.s, v = dx * k.s + dz * k.c; let ax = Math.abs(u) - k.hx > Math.abs(v) - k.hz ? 0 : 1; if (k.hx < 0.3) ax = 0; if (k.hz < 0.3) ax = 1; return face(k, p, [ax, Math.sign(ax ? v : u) || 1]);
}
// caminho reto sem água nem degrau grande: ninguém atravessa o lago correndo para se esconder
function seco(a, b) { const n = Math.max(1, Math.ceil(distXZ(a, b) / 0.35)); let y = a[1]; for (let i = 1; i <= n; i++) { const x = lerp(a[0], b[0], i / n), z = lerp(a[2], b[2], i / n), h = L.groundY(x, z, y + 0.3); if (!L.playable(x, z) || h < L.WATER - 0.04 || Math.abs(h - y) > 0.5) return false; y = h; } return true; }
const cabe = c => { if (!L.playable(c.p[0], c.p[2]) || c.p[1] < L.WATER - 0.02) return false; const z = c.p.slice(); L.pushOut(z, 0.24, c.p[1] + 0.4, c.p[1] + 1.2, c.k); return distXZ(z, c.p) < 0.14; };
function reto(a, b, o = {}) { const y = a[1] + 0.5; return L.ray([a[0], y, a[2]], [b[0], b[1] + 0.5, b[2]], o) >= 1 && seco(a, b); }
// direto, ou contornando uma quina do que estiver no meio
function rota(a, c) {
  const o = {}; if (reto(a, c.p, o)) return [c.p]; const k = o.hit; if (!k) return null; const W = []; if (k.k) { const d = norm([c.p[0] - a[0], 0, c.p[2] - a[2]]); for (const s of [-1, 1]) W.push([k.x + d[2] * s * (k.r + 0.46), 0, k.z - d[0] * s * (k.r + 0.46)]); } else for (const su of [-1, 1]) for (const sv of [-1, 1]) { const u = su * (k.hx + 0.42), v = sv * (k.hz + 0.42); W.push([k.x + u * k.c + v * k.s, 0, k.z - u * k.s + v * k.c]); }
  let b = null, bl = LONGE + 1; for (const w of W) { w[1] = L.groundY(w[0], w[2], a[1] + 0.4); const l = distXZ(a, w) + distXZ(w, c.p); if (l < bl && reto(a, w) && reto(w, c.p)) { bl = l; b = [w, c.p]; } } return b;
}

// o obstáculo para onde a câmera aponta; sem nenhum à frente, o mais perto. Prefere o lado que os vigias vistos não enxergam.
export function procura(G) {
  const P = G.P, me = P.pos, f = G.cam.fwd; if (!f) return null; const y = Math.atan2(f[0], f[2]), atual = P.mode === 'cover' && P.cov ? P.cov.k : null, viu = new Set(), A = [], olhos = [];
  for (const g of G.guards) if (g.active && g.known > 0 && distXZ(g.pos, me) < 32) olhos.push(g.eye()); const exposto = p => { let n = 0; for (const e of olhos) if (L.sees(e, [p[0], p[1] + 0.7, p[2]])) n++; return Math.min(2, n); };
  for (let x = me[0] - LONGE; x < me[0] + LONGE + 3; x += 3) for (let z = me[2] - LONGE; z < me[2] + LONGE + 3; z += 3) for (const k of L.near(x, z)) {
    if (viu.has(k)) continue; viu.add(k); if (k === atual || !serve(k, me[1])) continue; const c = lugar(k, me), d = distXZ(c.p, me); if (d > LONGE || Math.abs(c.p[1] - me[1]) > 1.6) continue; const an = Math.abs(wrapPi(Math.atan2(k.x - me[0], k.z - me[2]) - y)), larga = Math.atan2(k.k ? k.r : Math.min(k.hx, k.hz), Math.max(d, 0.6)), e = Math.max(0, an - larga * 0.7), frente = e < 0.46; if (!frente && (d > 3.2 || atual)) continue;
    A.push({ k, c, s: (frente ? e * 10 + d * 0.32 : 9 + d * 1.6 + an * 0.8) - (G.dash && G.dash.k === k ? 0.55 : 0) });
  }
  A.sort((a, b) => a.s - b.s); let b = null, bs = 1e9; for (const { k, c, s } of A.slice(0, 7)) {
    if (s > bs) break; const op = [c]; if (olhos.length && exposto(c.p)) { if (k.k) { const e = olhos[0]; op.push(tronco(k, me[1], norm([k.x - e[0], 0, k.z - e[2]]))); } else for (const q of FACES) if ((q[0] ? k.hx : k.hz) >= 0.3) { const z = face(k, me, q); if (dot(z.n, c.n) < 0.9) op.push(z); } }
    for (const q of op) { if (!cabe(q)) continue; const t = s + exposto(q.p) * 2.6 + (q === c ? 0 : 0.8); if (t >= bs) continue; const r = rota(me, q); if (!r) continue; bs = t; b = q; b.rota = r; }
  } return b;
}

export function vai(G, c) { // sai correndo abaixado até o lugar
  const P = G.P; let l = 0, a = P.pos; for (const p of c.rota) { l += distXZ(a, p); a = p; } P.mode = 'dash'; P.vw = 0; P.dst = c; P.ri = 0; P.dt = l / 2.6 + 1.4; P.cov = null; P.deita = false; P.crouch = true; G.dash = null; G.actor.blend(0.16); G.snd.cloth(P.pos, 0.35);
}
export function correndoAbaixado(G, dt, mv, mag) {
  const P = G.P, c = P.dst, R = c.rota, fim = P.ri >= R.length - 1, w = R[P.ri], d = distXZ(P.pos, w), y = Math.atan2(w[0] - P.pos[0], w[2] - P.pos[2]), q = yawDir(y), solta = () => { P.mode = 'livre'; P.vel = [q[0] * P.v, q[2] * P.v]; P.crouch = true; };
  if (d > 0.3) G.vira(y, 19, dt); [P.v, P.vw] = amola(P.v, P.vw, fim ? clamp(d * 4.2 + 0.7, 1.0, 4.5) : 4.5, 13, dt); const s = Math.min(d, P.v * dt), n = [P.pos[0] + q[0] * s, P.pos[1], P.pos[2] + q[2] * s]; if (L.groundY(n[0], n[2], P.pos[1]) < L.WATER - 0.06) return solta(); P.pos = n; if (d > 0.8 || !fim) L.pushOut(P.pos, 0.25, P.pos[1] + 0.42, P.pos[1] + 1.2);
  G.baixa(1, 14, dt); P.d = Math.max(0, P.d - dt * 3); P.dt -= dt; if (!fim) { if (d < 0.3) P.ri++; } else if (d < 0.14) return encosta(G, c); if (P.dt <= 0) return d < 1 && fim ? encosta(G, c) : solta(); if (mag > 0.5 && dot(mv, q) < -0.3) solta();
}
export function encosta(G, c) { const P = G.P, d = yawDir(P.yaw); P.mode = 'cover'; P.cov = c; P.cv = 0; P.cp = 0; P.q0 = null; P.edge = 0; P.gesto = null; const e = dot(c.t, d); P.side = Math.abs(e) > 0.25 ? Math.sign(e) : dot(c.t, yawDir(G.cy)) >= 0 ? 1 : -1; P.deita = false; P.crouch = !c.high || P.crouch; G.actor.blend(0.26); G.snd.cloth(P.pos, 0.35); }

// encostado: anda rente à face, ou em volta do tronco; ao mirar num obstáculo alto, sai o bastante para o pulso passar
export function encostado(G, dt, mv, mag, parado) {
  const P = G.P, c = P.cov, k = c.k, mira = P.aim > 0.3, o = dot(mv, c.n) * mag, a = dot(mv, c.t) * mag;
  // só sai se o jogador puxou para fora desde o começo do gesto: contornando o tronco, o mesmo polegar acaba apontando para fora sem querer
  const rel = Math.atan2(mv[0], mv[2]) - G.cy; if (mag < 0.25) P.gesto = null; else if (!P.gesto || Math.abs(wrapPi(rel - P.gesto.a)) > 0.6) P.gesto = { a: rel, fora: dot(mv, c.n) > 0.62 }; if (P.gesto && P.gesto.fora && o > 0.62 && !P.aim) { P.cp += dt; if (P.cp > 0.16) return false; } else P.cp = 0;
  const vai = !parado && !(mira && c.high) && Math.abs(a) > 0.15 ? Math.sign(a) * (mira ? 0.9 : c.high ? 1.4 : 1.5) * Math.min(1, Math.abs(a) * 1.3) : 0; if (P.cv !== P.cx) P.vw = 0; [P.cv, P.vw] = amola(P.cv, P.vw, vai, 14, dt); P.cx = P.cv; const antes = { p: P.pos.slice(), q: c.q, n: c.n, t: c.t };
  if (c.cil) { const R = k.r + FOLGA; if (Math.abs(P.cv) > 0.01 && !P.q0) { const g = P.cv * dt / R, n = c.n, t = c.t; c.n = norm([n[0] * Math.cos(g) + t[0] * Math.sin(g), 0, n[2] * Math.cos(g) + t[2] * Math.sin(g)]); c.t = [c.n[2], 0, -c.n[0]]; } } else { const lim = c.hw + 0.02; c.q = clamp(c.q + P.cv * dt, -lim, lim); if (Math.abs(c.q) >= lim) P.cv *= 0.5; }
  // sair na quina para usar o pulso: só se a mira aponta para dentro do obstáculo
  const f = yawDir(G.cy); let fora = 0; if (mira && c.high && dot(f, c.n) < -0.12) { const l = c.cil ? (Math.abs(dot(c.t, f)) > 0.30 ? Math.sign(dot(c.t, f)) : P.ladoM || P.side) : c.hw - Math.abs(c.q) < 0.85 ? Math.sign(c.q) || P.side : 0; P.ladoM = l; if (l) { fora = l * (c.hw + 0.30) - c.q; const r = [-f[2], 0, f[0]]; P.sh = Math.sign(dot([c.t[0] * l, 0, c.t[2] * l], r)) || P.sh; } } else P.ladoM = 0; P.fora = damp(P.fora || 0, fora, fora ? 9 : 11, dt); P.q0 = Math.abs(P.fora) > 0.05;
  const h = c.cil ? k.r : Math.abs(dot(c.n, [k.c, 0, -k.s])) > 0.7 ? k.hx : k.hz, alvo = mad(mad([k.x, 0, k.z], c.t, c.q + P.fora), c.n, h + FOLGA); P.pos[0] = damp(P.pos[0], alvo[0], 14, dt); P.pos[2] = damp(P.pos[2], alvo[2], 14, dt); L.pushOut(P.pos, 0.22, P.pos[1] + 0.4, P.pos[1] + 1.4, k);
  if (L.groundY(P.pos[0], P.pos[2], antes.p[1] + 0.1) < L.WATER - 0.06 || !L.playable(P.pos[0], P.pos[2])) { P.pos = antes.p; c.q = antes.q; c.n = antes.n; c.t = antes.t; P.cv = 0; P.fora = 0; } // a quina dá na água: para ali
  if (Math.abs(P.cv) > 0.2) P.side = Math.sign(P.cv); P.v = Math.abs(P.cv); P.edge = c.cil ? P.side : Math.abs(c.q) > c.hw - 0.12 ? Math.sign(c.q) : 0;
  const alt = k.y1 - P.pos[1]; G.baixa(mira ? (c.high ? (P.crouch ? 1 : 0) : clamp((1.34 - alt) / 0.5, 0, 0.62)) : c.high && !P.crouch ? 0 : 1, 14, dt); P.d = Math.max(0, P.d - dt * 3);
  // parado ele fica de costas para o obstáculo, meio virado para o lado por onde vai espiar; andando, vira para onde anda
  const m = smooth(0.2, 0.7, P.v), b = lerp(c.high ? 0.95 : 1.12, 1.45, m), z = add([c.n[0] * Math.cos(b), 0, c.n[2] * Math.cos(b)], [c.t[0] * P.side * Math.sin(b), 0, c.t[2] * P.side * Math.sin(b)]); G.vira(mira ? G.cy : Math.atan2(z[0], z[2]), mira ? 21 : 13, dt); return true;
}
