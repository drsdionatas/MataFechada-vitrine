// Esqueleto, cinemática inversa e animações procedurais dos personagens.
// Uma pose é um vetor de números no espaço do personagem (pés em y=0, frente em +z).
import { gl, ubo, ATTR } from './gl.js';
import { Fluido } from './fluido.js';
import { NV_PINO, NV_BRACO } from './gear.js';
import { estiloAndar, estiloCorrer, estiloAgachado, estiloVulto, peAndar, peCorrer, bacia, cycleTime, correndo, disparada, abaixado } from './passos.js';
import { add, sub, mul, mad, cross, dot, norm, len, qid, qx, qy, qz, qmul, qconj, qrot, qeuler, qslerp, qbasis, qnorm, qaxis, lerp, clamp, sat, smooth, ease, TAU, PI, trs, mmul } from './math.js';

export const BONES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'clavL', 'armL', 'foreL', 'handL', 'clavR', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'toeL', 'thighR', 'shinR', 'footR', 'toeR', 'joeL', 'joeR', 'quaL', 'quaR', 'cotL', 'cotR', 'moch']; // joe, qua e cot ficam no meio da dobra, com metade do giro: joelho, quadril e cotovelo não murcham. moch é a mochila, solta das costas
const J = { pelvis: [0, .98, 0], spine: [0, 1.10, 0], chest: [0, 1.28, -.01], neck: [0, 1.50, -.015], head: [0, 1.58, 0], clavL: [.04, 1.44, 0], armL: [.185, 1.435, -.01], foreL: [.371, 1.213, -.015], handL: [.538, 1.014, 0], thighL: [.095, .93, 0], shinL: [.105, .51, 0], footL: [.11, .095, -.015], toeL: [.115, .03, .115], joeL: [.105, .51, 0], quaL: [.095, .93, 0], cotL: [.371, 1.213, -.015], moch: [0, 1.46, -.14] };
for (const k of Object.keys(J)) if (k.endsWith('L')) J[k.slice(0, -1) + 'R'] = [-J[k][0], J[k][1], J[k][2]];
const JA = BONES.map(b => J[b]);
const AD = { L: norm(sub(J.foreL, J.armL)), R: norm(sub(J.foreR, J.armR)) }, Z = [0, 0, 1];
const L1 = len(sub(J.foreL, J.armL)), L2 = len(sub(J.handL, J.foreL)), G1 = len(sub(J.shinL, J.thighL)), G2 = len(sub(J.footL, J.shinL));
const frame = (x, n) => { const y = norm(mad(n, x, -dot(n, x))); return qbasis(x, y, cross(x, y)); };
const AF = { L: qconj(frame(AD.L, norm(cross(AD.L, Z)))), R: qconj(frame(AD.R, norm(cross(AD.R, Z)))) };
const AF2 = { L: qconj(frame(norm(sub(J.handL, J.foreL)), norm(cross(AD.L, Z)))), R: qconj(frame(norm(sub(J.handR, J.foreR)), norm(cross(AD.R, Z)))) };
const LF = { L: [qconj(frame(norm(sub(J.shinL, J.thighL)), [1, 0, 0])), qconj(frame(norm(sub(J.footL, J.shinL)), [1, 0, 0]))], R: [qconj(frame(norm(sub(J.shinR, J.thighR)), [1, 0, 0])), qconj(frame(norm(sub(J.footR, J.shinR)), [1, 0, 0]))] };
// orientação da mão: antebraço aponta para f, polegar para u
export function handQ(side, f, u) { const y = norm(mad(u, f, -dot(u, f))), T = qbasis(f, y, cross(f, y)), R = qbasis(AD[side], Z, cross(AD[side], Z)); return qmul(T, qconj(R)); }

// ---------- pose ----------
export const PL = 63; const I = { aL: 58, aR: 59, mo: 60,  pel: 0, pr: 3, sp: 6, ch: 9, nk: 12, hd: 15, fL: 18, fLr: 21, tL: 24, kL: 25, fR: 26, fRr: 29, tR: 32, kR: 33, hL: 34, hLq: 37, eL: 41, wL: 44, hR: 45, hRq: 48, eR: 52, wR: 55, cL: 56, cR: 57 };
export const newPose = () => { const p = new Float32Array(PL); p[I.hLq + 3] = p[I.hRq + 3] = 1; return p; };
const set = (p, i, v) => { for (let k = 0; k < v.length; k++) p[i + k] = v[k]; }, get3 = (p, i) => [p[i], p[i + 1], p[i + 2]];
export function mixPose(a, b, t, o) { for (let i = 0; i < PL; i++) o[i] = a[i] + (b[i] - a[i]) * t; for (const i of [I.hLq, I.hRq]) { const d = a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3], s = d < 0 ? -1 : 1; for (let k = 0; k < 4; k++) o[i + k] = a[i + k] * (1 - t) + b[i + k] * s * t; const l = Math.hypot(o[i], o[i + 1], o[i + 2], o[i + 3]) || 1; for (let k = 0; k < 4; k++) o[i + k] /= l; } return o; }
const qe = (p, i) => qeuler(p[i], p[i + 1], p[i + 2]);
// referencial do peito, para prender mãos e armas ao tronco
export function chestOf(p) { const q0 = qe(p, I.pr), s = add(get3(p, I.pel), qrot(q0, sub(J.spine, J.pelvis))), q1 = qmul(q0, qe(p, I.sp)), c = add(s, qrot(q1, sub(J.chest, J.spine))), q2 = qmul(q1, qe(p, I.ch)); return [c, q2]; }

const TN = ['L', 'R'].map(s => sub(J['thigh' + s], J.pelvis)), DM = sub(J.moch, J.chest);
export const quadrilDe = (p, s) => add(get3(p, I.pel), qrot(qe(p, I.pr), TN[s === 'L' ? 0 : 1]));
const MEIO = [[21, 13, 14], [22, 17, 18], [23, 0, 13], [24, 0, 17], [25, 6, 7], [26, 10, 11]];
const OUT = { P: BONES.map(() => [0, 0, 0]), Q: BONES.map(() => qid()) };
function limb(s, t, l1, l2, pole, f1, f2) { // duas juntas; devolve [meio, fim, rot1, rot2]
  let d = sub(t, s), D = len(d); const mx = (l1 + l2) * 0.9985; if (D > mx) { d = mul(d, mx / D); D = mx; } if (D < 0.12) { D = 0.12; } const u = norm(d), a = clamp((l1 * l1 - l2 * l2 + D * D) / (2 * D), -l1, l1), h = Math.sqrt(Math.max(1e-6, l1 * l1 - a * a)); let pp = mad(pole, u, -dot(pole, u)); if (len(pp) < 1e-3) pp = cross(u, [1, 0, 0]); pp = norm(pp); const m = add(mad(s, u, a), mul(pp, h)), e = mad(s, u, D), d1 = norm(sub(m, s)), d2 = norm(sub(e, m)), n = norm(cross(d1, mul(pp, -1))); return [m, e, qmul(frame(d1, n), f1), qmul(frame(d2, n), f2)];
}
// a coxa não torce o quanto o joelho aponta: além de uns 30 graus sobra só metade, senão o pano da virilha estica
const EC = { L: norm(sub(J.shinL, J.thighL)), R: norm(sub(J.shinR, J.thighR)) };
function coxa(q0, r, s) { const e = qmul(qconj(q0), r), a = EC[s], w = e[0] * a[0] + e[1] * a[1] + e[2] * a[2]; let t = 2 * Math.atan2(w, e[3]); if (t > PI) t -= TAU; else if (t < -PI) t += TAU; const k = Math.abs(t); if (k < 0.5) return r; const m = (0.5 + (k - 0.5) * 0.45) * Math.sign(t) - t; return qmul(r, qaxis(a, m)); }
export function solve(p, root, yaw, dst, info) {
  const P = OUT.P, Q = OUT.Q; Q[0] = qe(p, I.pr); P[0] = get3(p, I.pel); Q[1] = qmul(Q[0], qe(p, I.sp)); P[1] = add(P[0], qrot(Q[0], sub(J.spine, J.pelvis))); Q[2] = qmul(Q[1], qe(p, I.ch)); P[2] = add(P[1], qrot(Q[1], sub(J.chest, J.spine))); Q[3] = qmul(Q[2], qe(p, I.nk)); P[3] = add(P[2], qrot(Q[2], sub(J.neck, J.chest))); Q[4] = qmul(Q[3], qe(p, I.hd)); P[4] = add(P[3], qrot(Q[3], sub(J.head, J.neck)));
  for (const [s, b, h, q, e, w, c] of [['L', 5, I.hL, I.hLq, I.eL, I.wL, I.cL], ['R', 9, I.hR, I.hRq, I.eR, I.wR, I.cR]]) {
    const sg = s === 'L' ? 1 : -1; Q[b] = qmul(Q[2], qz(sg * p[c])); P[b] = add(P[2], qrot(Q[2], sub(J['clav' + s], J.chest))); P[b + 1] = add(P[b], qrot(Q[b], sub(J['arm' + s], J['clav' + s]))); const [m, en, r1, r2] = limb(P[b + 1], get3(p, h), L1, L2, get3(p, e), AF[s], AF2[s]); P[b + 2] = m; P[b + 3] = en; Q[b + 1] = r1; const hq = [p[q], p[q + 1], p[q + 2], p[q + 3]], H = qslerp(r2, hq, p[w]); const rel = qmul(qconj(r2), H), a = AD[s], tw = rel[0] * a[0] + rel[1] * a[1] + rel[2] * a[2], tq = qnorm([a[0] * tw, a[1] * tw, a[2] * tw, rel[3]]); Q[b + 2] = qmul(r2, qslerp(qid(), tq, 0.55)); Q[b + 3] = H;
  }
  for (const [s, b, f, r, t, k] of [['L', 13, I.fL, I.fLr, I.tL, I.kL], ['R', 17, I.fR, I.fRr, I.tR, I.kR]]) { P[b] = add(P[0], qrot(Q[0], sub(J['thigh' + s], J.pelvis))); const [m, e, r1, r2] = limb(P[b], get3(p, f), G1, G2, qrot(Q[0], qrot(qy(p[k]), [0, 0.15, 1])), LF[s][0], LF[s][1]); P[b + 1] = m; P[b + 2] = e; Q[b] = coxa(Q[0], r1, s); Q[b + 1] = r2; Q[b + 2] = qe(p, r); P[b + 3] = add(e, qrot(Q[b + 2], sub(J['toe' + s], J['foot' + s]))); Q[b + 3] = qmul(Q[b + 2], qx(p[t])); }
  for (const [i, a, b] of MEIO) { P[i] = P[b]; Q[i] = qslerp(Q[a], Q[b], 0.5); } P[27] = add(P[2], qrot(Q[2], [DM[0], DM[1] + p[I.mo + 2], DM[2]])); Q[27] = qmul(Q[2], qeuler(p[I.mo], 0, p[I.mo + 1]));
  const ry = qy(yaw); for (let i = 0; i < BONES.length; i++) { const w = add(root, qrot(ry, P[i])), q = qmul(ry, Q[i]), o = i * 12; const [x, y, z, s] = q, x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = s * x2, wy = s * y2, wz = s * z2, j = JA[i]; const m = [1 - yy - zz, xy - wz, xz + wy, xy + wz, 1 - xx - zz, yz - wx, xz - wy, yz + wx, 1 - xx - yy]; for (let r = 0; r < 3; r++) { const a = m[r * 3], b = m[r * 3 + 1], c = m[r * 3 + 2]; dst[o + r * 4] = a; dst[o + r * 4 + 1] = b; dst[o + r * 4 + 2] = c; dst[o + r * 4 + 3] = w[r] - (a * j[0] + b * j[1] + c * j[2]); } if (info) { info.P[i] = w; info.Q[i] = q; } }
}

// ---------- geradores de movimento ----------
const D2 = Math.PI / 180;
// Passada: v velocidade, c agachamento 0..1, dir ângulo do movimento em relação à frente. As curvas dos pés e do quadril estão em passos.js.
export { cycleTime, correndo };
const LE = [[1, I.fL, I.fLr, I.tL, I.kL, 0, I.aL], [-1, I.fR, I.fRr, I.tR, I.kR, 0.5, I.aR]];
const m4 = (a, b, t) => t <= 0 ? a : t >= 1 ? b : [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)];
export function gait(p, ph, v, c, dir, t, o = {}) {
  const L = v * cycleTime(v, c), run = smooth(2.15, 3.0, v), vu = abaixado(v), mv = smooth(0, 0.55, v), pa = 1 - mv, re = Math.cos(dir) < -0.17, fr = re ? dir + PI : dir, dx = Math.sin(fr), dz = Math.cos(fr), lado = Math.abs(dx); // andando de costas o ciclo roda ao contrário
  const Wa = estiloAndar(v, L), Wc = run > 0 && c < 1 ? estiloCorrer(v, L) : null, Wg = estiloAgachado(v, L), Wv = vu > 0 && c > 0 ? estiloVulto(v, L) : null, f = re ? 1 - ph : ph;
  const alto = Wc ? m4(bacia(f, Wa), bacia(f, Wc), run) : bacia(f, Wa), baixo = Wv ? m4(bacia(f, Wg), bacia(f, Wv), vu) : bacia(f, Wg), br = Math.sin(t * 1.7) * 0.004;
  // parado em pé o peso descansa num lado; parado agachado, um pé à frente e o calcanhar de trás erguido
  const peso = Math.sin(t * 0.42) * 0.014, B = m4([lerp(alto[0], peso, pa), lerp(alto[1], 0.966, pa), alto[2] * mv, lerp(alto[3], peso * 1.6, pa)], [lerp(baixo[0], 0.015, pa), lerp(baixo[1], 0.525, pa), baixo[2] * mv, baixo[3] * mv], c);
  const inc = lerp(lerp(0.035 + 0.075 * v * mv, 0.14 + 0.034 * v, run) * (re ? -0.35 : 1 - 0.6 * lado), lerp(0.62, lerp(0.86, 0.98, vu), mv), c), gi = pa * c * 0.13, tw = B[2] * (1 - 0.7 * lado), tor = -tw * lerp(1.75, 1.95, run * (1 - c)); // tor: o peito gira contra o quadril
  set(p, I.pel, [B[0], B[1] + br, lerp(0.012 * mv + 0.02 * run, lerp(-0.085, -0.115, mv), c)]);
  set(p, I.pr, [inc * 0.46, tw - gi, B[3] - dx * 0.05 * run * (1 - c)]); set(p, I.sp, [inc * 0.30 + br * 2, tor * 0.45 + gi * 0.5, -B[3] * 0.55]); set(p, I.ch, [inc * 0.24 - br * 3, tor * 0.55 + gi * 0.5, -B[3] * 0.65]);
  set(p, I.nk, [-inc * 0.42, (-tw - tor) * 0.45, 0]); set(p, I.hd, [-inc * 0.44, (-tw - tor) * 0.55, B[3] * 0.2]); // a cabeça fica firme, olhando para onde vai
  const wd = lerp(lerp(lerp(0.060, 0.046, run), 0.100, pa), lerp(lerp(0.092, 0.085, vu), 0.140, pa), c), cz = lerp(-0.02 * mv - 0.05 * run, 0.045 * mv, c), Da = Wc ? lerp(Wa.D, Wc.D, run) : Wa.D, Dg = Wv ? lerp(Wg.D, Wv.D, vu) : Wg.D, DD = lerp(Da, Dg, c);
  for (const [s, F, r, tt, k, of, ap] of LE) {
    const q = (f + of) % 1; p[ap] = mv < 0.10 || q < DD ? 1 : 0; const A = c < 1 ? (Wc ? m4(peAndar(q, Wa), peCorrer(q, Wc), run) : peAndar(q, Wa)) : null, G = c > 0 ? (Wv ? m4(peAndar(q, Wg), peCorrer(q, Wv), vu) : peAndar(q, Wg)) : null, N = A && G ? m4(A, G, c) : A || G;
    const atras = pa * c * (s < 0 ? 1 : 0), e = lerp(1, 0.35, lado), pt = N[2] * mv * e + atras * 0.62, st = pa * lerp(0.030 * s, s > 0 ? 0.215 : -0.165, c), turn = s * lerp(lerp(0.10, 0.05, run), 0.15, Math.max(c, pa * 0.6)) - atras * 0.22;
    set(p, F, [s * wd + dx * N[0], lerp(0.095, N[1], mv) - (1 - e) * mv * Math.max(0, N[1] - 0.095) * 0.35 + atras * 0.067, dz * N[0] + st + cz + lado * s * 0.055 + atras * 0.024]); set(p, r, [pt, turn + (o.fy || 0), 0]); p[tt] = (N[3] * mv * e - atras * 0.55); p[k] = turn * lerp(1.1, 1.35, c);
  }
  p[I.cL] = p[I.cR] = 0; return p;
}
// braços livres: cada um vai à frente com a perna do outro lado; na corrida o cotovelo fecha em ângulo reto e a mão vai do quadril ao peito
export function armsFree(p, ph, v, c, k = [1, 1]) {
  const run = correndo(v, c), f = disparada(v), mv = smooth(0.1, 1.3, v), [C, q] = chestOf(p), inc = p[I.pr] + p[I.sp] + p[I.ch];
  for (const [s, h, e, w, i] of [[1, I.hL, I.eL, I.wL, 0], [-1, I.hR, I.eR, I.wR, 1]]) {
    const g = -s * Math.cos((ph - lerp(0.045, 0.02, run)) * TAU), am = k[i], a = lerp((g * lerp(0.28, 0.40, sat((v - 1) / 1.1)) * mv + 0.02) * am - inc * 0.7, g * lerp(0.50, 0.74, f) - lerp(0.20, 0.30, f), run), dob = lerp(0.26 + 0.34 * mv * (g * 0.5 + 0.5) + (1 - am) * 0.30, lerp(1.42, 1.62, f) + g * 0.24, run);
    const u = [s * lerp(0.17, 0.22, run), -Math.cos(a), Math.sin(a)], d = [s * lerp(0.03, -0.20 - Math.max(0, g) * 0.24, run), -Math.cos(a + dob), Math.sin(a + dob)], S = [s * 0.205, 0.155, 0], hp = add(add(S, mul(norm(u), L1)), mul(norm(d), L2));
    set(p, h, add(C, qrot(q, hp))); set(p, e, qrot(q, [s * 0.45, -0.3, -1])); p[w] = 0;
  }
}
const A = newPose(), B = newPose(), Q4 = newPose(), RJ = newPose(), K1 = newPose();
const palma = (side, x, y = -0.10) => side > 0 ? handQ('L', norm([x, y, 1]), [-1, 0.12, 0]) : handQ('R', norm([-x, y, 1]), [1, 0.12, 0]); // mão espalmada para baixo, dedos à frente
const LB = [[1, I.hL, I.eL, I.wL, I.hLq], [-1, I.hR, I.eR, I.wR, I.hRq]];
// aparelho na mão direita: o cano do antebraço aponta para f e o polegar para u
function segura(p, pos, f, u, k = 1) { set(p, I.hR, mad(add(add(pos, mul(f, -0.055)), mul(u, -0.030)), f, -0.04)); set(p, I.hRq, handQ('R', f, u)); p[I.wR] = k; set(p, I.eR, [-0.75, -0.85, -0.15]); }

// ---------- rastejar ----------
// Deitado de bruços, apoiado nos antebraços: o braço de um lado puxa junto com a perna do outro, e o quadril serpenteia.
export function rastejo(p, s) {
  const v = s.v, mv = smooth(0.04, 0.32, v), aim = ease(s.aim || 0), L = v * cycleTime(v, 1, 1), ph = s.ph, D = 0.62, w = TAU * ph, br = Math.sin(s.t * 1.5) * 0.004, tras = Math.cos(s.dir || 0) < -0.2 ? -1 : 1;
  p.fill(0); p[I.hLq + 3] = p[I.hRq + 3] = 1;
  const g = Math.sin(w) * mv, k = Math.cos(w) * mv, up = lerp(0, 0.03, aim); // g: de que lado está o puxão
  set(p, I.pel, [g * 0.030, 0.158 + Math.abs(g) * 0.012 + br, -0.10]); set(p, I.pr, [1.46, -k * 0.10, g * 0.10]); set(p, I.sp, [-0.13 - up, k * 0.10, -g * 0.05]); set(p, I.ch, [-0.25 - up + br * 2, k * 0.10, -g * 0.07]); set(p, I.nk, [-0.44, -k * 0.05, 0]); set(p, I.hd, [-0.46, -k * 0.05, g * 0.02]);
  const passo = (q, a) => { if (q < D) return [a - L * q * tras + (tras < 0 ? L * D : 0), 0]; const u = (q - D) / (1 - D), e = u * u * (3 - 2 * u); return [tras > 0 ? a - L * D + L * D * e : a + L * D * (1 - e), Math.sin(PI * u)]; };
  for (const [sg, F, r, tt, kn, of] of LE) { // pernas: joelho aberto para o lado, rente ao chão
    const [z, u] = passo((ph + of + 0.5) % 1, -0.545), zz = lerp(sg > 0 ? -0.84 : -0.95, -0.965 + (z + 0.98) * 0.80, mv), dobra = sat((zz + 0.97) / 0.42), ab = lerp(0.125, 0.225, dobra);
    set(p, F, [sg * (ab + 0.02 * u), 0.142 + 0.035 * u * mv + 0.012 * (1 - dobra), zz]); set(p, r, [lerp(1.30, 1.18, dobra), sg * lerp(0.55, 0.30, dobra), 0]); p[tt] = -0.35 * dobra; p[kn] = sg * lerp(0.72, 1.42, smooth(0.05, 0.75, dobra));
  }
  // braços: um puxa enquanto o outro avança; parado, os antebraços descansam no chão, mãos quase juntas
  for (const [sg, h, e, wq, hq] of LB) {
    const [z, u] = passo((ph + (sg > 0 ? 0 : 0.5)) % 1, 0.80), y = 0.062 + 0.050 * u * mv; set(p, h, [sg * lerp(0.075, 0.19 + 0.05 * u, mv), lerp(0.060, y, mv), lerp(sg > 0 ? 0.62 : 0.57, z, mv)]); set(p, e, [sg, lerp(-0.45, -0.10 - 0.25 * sat((z - 0.45) / 0.3), mv), -0.45]); p[wq] = 0.9; set(p, hq, palma(sg, lerp(-0.35, -0.14, mv), -0.08 + 0.25 * u * mv));
  }
  if (aim > 0) { // aponta o aparelho sem tirar o peito do chão
    B.set(p); const pt = clamp(s.pitch || 0, -0.22, 0.60), f = [0, Math.sin(pt), Math.cos(pt)], u = [0, Math.cos(pt), -Math.sin(pt)]; segura(B, [-0.10, 0.31 + Math.sin(pt) * 0.20 + (s.recoil || 0) * 0.01, 0.80 - (s.recoil || 0) * 0.02], f, u); set(B, I.eR, [-0.85, -0.75, -0.30]); mixPose(p, B, aim, p);
  }
  return p;
}
// de quatro, a meio caminho entre agachado e deitado
function quatro(p) { p.fill(0); p[I.hLq + 3] = p[I.hRq + 3] = 1; set(p, I.pel, [0, 0.43, -0.10]); set(p, I.pr, [1.22, 0, 0]); set(p, I.sp, [0.06, 0, 0]); set(p, I.ch, [-0.02, 0, 0]); set(p, I.nk, [-0.50, 0, 0]); set(p, I.hd, [-0.45, 0, 0]); set(p, I.fL, [0.13, 0.13, -0.42]); set(p, I.fR, [-0.13, 0.13, -0.56]); set(p, I.fLr, [1.05, 0.15, 0]); set(p, I.fRr, [1.10, -0.15, 0]); p[I.tL] = p[I.tR] = -0.5; p[I.kL] = 0.25; p[I.kR] = -0.25; for (const [sg, h, e, w, hq] of LB) { set(p, h, [sg * 0.21, 0.075, sg > 0 ? 0.46 : 0.51]); set(p, e, [sg * 0.9, -0.2, -0.8]); set(p, hq, palma(sg, 0, -0.30)); p[w] = 0.9; } return p; }
// d: 0 agachado .. 1 deitado; as mãos vão primeiro ao chão, depois as pernas esticam para trás
export function deita(p, s, d) { if (d <= 0) return p; rastejo(RJ, s); if (s.look) { RJ[I.nk + 1] += s.look * 0.30; RJ[I.hd + 1] += s.look * 0.45; } if (d < 1) { quatro(Q4); mixPose(p, Q4, smooth(0, 0.52, d), p); mixPose(p, RJ, smooth(0.40, 1, d), p); } else p.set(RJ); return p; }

// ---------- jogador ----------
// agachado: parado, um antebraço na coxa da frente e a outra mão perto do chão; andando, as mãos vão à frente do corpo, prontas
function bracosAgachado(p, s) {
  const mv = smooth(0.10, 0.75, s.v), g = Math.cos((s.ph - 0.04) * TAU) * mv, br = Math.sin(s.t * 1.7) * 0.004, [C, q] = chestOf(p); A.set(p);
  set(A, I.hL, [0.150, 0.560 + br, 0.335]); set(A, I.hLq, handQ('L', norm([-0.45, -0.30, 0.85]), [-0.6, 0.8, 0])); A[I.wL] = 0.6; set(A, I.eL, [0.95, -0.25, -0.35]); set(A, I.hR, [-0.215, 0.400 + br, 0.300]); set(A, I.hRq, handQ('R', norm([0.10, -0.75, 0.65]), [0.95, 0.2, 0.1])); A[I.wR] = 0.6; set(A, I.eR, [-0.8, -0.2, -0.75]);
  B.set(p); for (const [sg, h, e, w] of LB) { const k = -sg * g; set(B, h, add(C, qrot(q, [sg * (0.165 - 0.02 * k), -0.055 - 0.020 * Math.abs(k), 0.345 + 0.085 * k]))); set(B, e, qrot(q, [sg * 0.8, -0.75, -0.35])); B[w] = 0; } mixPose(A, B, mv, p); return p;
}
// s: {t, ph, v, c agachado, d deitado, dir, aim, pitch, recoil, look, lean}
export function playerPose(p, s) {
  gait(p, s.ph, s.v, s.c, s.dir, s.t); const k = s.lean || 0; if (k) { p[I.pr + 2] += k * 0.10; p[I.ch + 2] += k * 0.05; } if (s.look) { p[I.nk + 1] += s.look * 0.40; p[I.hd + 1] += s.look * 0.60; }
  const baixo = s.c * (1 - abaixado(s.v)); K1.set(p); armsFree(p, s.ph, s.v, 0); if (baixo > 0) { bracosAgachado(K1, s); mixPose(p, K1, baixo, p); }
  if (s.aim > 0) mixPose(p, aponta(K1, p, s), ease(s.aim), p); return s.d > 0 ? deita(p, s, s.d) : p;
}
// aponta o aparelho com o braço direito esticado; o esquerdo fica junto ao peito
function aponta(o, p, s) {
  o.set(p); const pt = s.pitch, f = [0, Math.sin(pt), Math.cos(pt)], u = [0, Math.cos(pt), -Math.sin(pt)], rc = s.recoil || 0; o[I.ch] -= pt * 0.35 + s.c * 0.10; o[I.sp] -= pt * 0.20 + s.c * 0.16; o[I.ch + 1] = 0.30; o[I.sp + 1] = 0.12; o[I.pr + 1] *= 0.3; o[I.nk + 1] = -0.18; o[I.hd + 1] = -0.22; o[I.nk] = -pt * 0.2 - o[I.pr] * 0.45; o[I.hd] = -pt * 0.25 - o[I.pr] * 0.45;
  const [C, q] = chestOf(o), S = add(C, qrot(q, [-0.19, 0.16, 0.02])); segura(o, add(add(mad(S, f, 0.56 - rc * 0.04), mul(u, 0.02 + rc * 0.02)), [0.05, 0, 0]), f, u); set(o, I.eR, [-0.55, -1, -0.10]); set(o, I.hL, add(C, qrot(q, [0.10, -0.11, 0.27]))); set(o, I.eL, [0.9, -0.7, -0.3]); o[I.wL] = 0; return o;
}
// apanha algo do chão: abaixa, pega e volta
export function pickPose(p, t, c0, d = 0) {
  const k = Math.sin(PI * Math.min(1, t * 1.05)); if (d > 0.5) { for (let i = 0; i < 3; i++) p[I.hR + i] = lerp(p[I.hR + i], [-0.14, 0.09, 0.84][i], k); return p; }
  const c = lerp(c0, 1, 0.35 + 0.65 * k); gait(p, 0, 0, c, 0, 0); p[I.pr] += 0.34 * k; p[I.sp] += 0.24 * k; p[I.ch] += 0.12 * k; p[I.hd] -= 0.20 * k; armsFree(p, 0, 0, c); const [C, q] = chestOf(p), h = add(C, qrot(q, [-0.10, -0.10, 0.36])), g = [-0.06, lerp(h[1], 0.10, k), lerp(h[2], 0.50, k)]; set(p, I.hR, g); set(p, I.eR, [-0.8, 0.1, -0.5]); set(p, I.hRq, handQ('R', norm([0.05, -0.85, 0.5]), [0.9, 0.2, 0.2])); p[I.wR] = 0.8; set(p, I.hL, add(C, qrot(q, [0.20, -0.22, 0.26]))); set(p, I.eL, [1, -0.5, -0.3]); return p;
}
export function interactPose(p, t, c) { gait(p, 0, 0, c, 0, t); armsFree(p, 0, 0, c); const [C, q] = chestOf(p), k = Math.sin(t * 9) * 0.02; for (const [sg, h, e, w, hq] of LB) { set(p, h, add(C, qrot(q, [sg * (sg > 0 ? 0.12 - k : 0.10 - k), sg > 0 ? -0.12 : -0.10 + Math.abs(k), sg > 0 ? 0.42 : 0.46]))); set(p, e, [sg, -0.8, -0.2]); set(p, hq, handQ(sg > 0 ? 'L' : 'R', qrot(q, norm([-sg * 0.15, -0.35, 0.9])), qrot(q, [-sg * 0.9, 0.4, 0]))); p[w] = 0.8; } p[I.hd] += 0.22; return p; }
// chega por trás e desliga o rádio no cinto do vigia: um passo à frente, a mão direita estica devagar e volta
export function mexeNoRadio(p, t, tm) { const k = smooth(0.05, 0.38, t) * (1 - smooth(0.74, 0.98, t)), c = lerp(0.35, 0.50, k); gait(p, 0.05, 0, c, 0, tm); p[I.pel + 2] += 0.07 * k; set(p, I.fL, [0.13, 0.095, 0.20]); set(p, I.fR, [-0.14, 0.13, -0.24]); set(p, I.fRr, [0.35, -0.25, 0]); armsFree(p, 0, 0, 0); const w = Math.sin(tm * 21) * 0.006 * k, g = [-0.055 + w, 1.02, 0.50]; for (let i = 0; i < 3; i++) p[I.hR + i] = lerp(p[I.hR + i], g[i], k); set(p, I.eR, [-0.9, -0.55, -0.35]); set(p, I.hRq, handQ('R', norm([0.10, 0.10, 1]), [0.75, 0.6, 0])); p[I.wR] = k; const h = [0.19, 1.05, 0.24]; for (let i = 0; i < 3; i++) p[I.hL + i] = lerp(p[I.hL + i], h[i], k); set(p, I.eL, [0.8, -0.7, -0.2]); p[I.hd] += 0.20 * k; return p; }
export function whistlePose(p, k) { const [C, q] = chestOf(p); const h = add(C, qrot(q, [0.05, 0.27, 0.13])); for (let i = 0; i < 3; i++) p[I.hL + i] = lerp(p[I.hL + i], h[i], k); const e = [0.9, -0.6, 0.35]; for (let i = 0; i < 3; i++) p[I.eL + i] = lerp(p[I.eL + i], e[i], k); const a = handQ('L', norm([-0.6, 0.7, -0.1]), [0, 0.3, 1]), b = [p[I.hLq], p[I.hLq + 1], p[I.hLq + 2], p[I.hLq + 3]], m = qslerp(b, a, k); set(p, I.hLq, m); return p; }
// t: 0 a 0,45 arma o braço, até 0,62 lança. No preparo da mira o tempo fica parado em 0,45
export function throwPose(p, t) { const [C, q] = chestOf(p), a = smooth(0, 0.45, t), b = smooth(0.45, 0.62, t), r = smooth(0.7, 1, t); const h0 = [-0.34, 0.34, -0.22], h1 = [-0.10, 0.30, 0.48]; const cur = [p[I.hR], p[I.hR + 1], p[I.hR + 2]]; const h = add(C, qrot(q, [0, 1, 2].map(i => lerp(h0[i], h1[i], b)))); for (let i = 0; i < 3; i++) p[I.hR + i] = lerp(cur[i], h[i], a * (1 - r)); set(p, I.eR, [-1, 0.2 - 0.6 * b, -0.3]); p[I.ch + 1] += lerp(-0.4 * a, 0.35, b) * (1 - r); p[I.wR] = lerp(p[I.wR], 0, a * (1 - r)); return p; }
export function vaultPose(p, t) { gait(p, 0.3, 0, 0.5, 0, 0); p[I.aL] = p[I.aR] = 0; const u = Math.sin(PI * t); set(p, I.pel, [-0.06, 0.62 + 0.62 * u, 0]); set(p, I.pr, [0.55 * u + 0.25, 0.25 * u, -0.40 * u]); set(p, I.sp, [0.25, 0.1, -0.1 * u]); armsFree(p, 0, 0, 0.3); set(p, I.hL, [0.30, 0.90 + 0.05 * u, lerp(0.45, -0.25, t)]); set(p, I.eL, [1, 0.1, -0.2]); set(p, I.fL, [0.02 - 0.18 * u, 0.12 + 0.80 * u, lerp(0.15, 0.42, t)]); set(p, I.fR, [-0.18 - 0.18 * u, 0.10 + 0.86 * u, lerp(-0.30, 0.55, t)]); set(p, I.fLr, [0.4 * u, 0.2, 0]); set(p, I.fRr, [0.6 * u, -0.1, 0]); return p; }
// ---------- óculos de visão noturna ----------
// s: 0 rebatido em cima do capacete, 1 na frente do olho direito. Posições na cabeça em repouso; o braço gira no pino do suporte e o tubo gira na ponta do braço
const OA = [0, 1.743, 0.143], O0 = 125 * D2, O1 = -60 * D2, OF = 140 * D2;
function oculosEm(s) { const a = lerp(O0, O1, s), f = OF * (1 - s), c = Math.cos(f), k = Math.sin(f), [x, y, z] = NV_PINO; return { a, f, c: [-x, OA[1] + NV_BRACO * Math.sin(a) - y * c - z * k, OA[2] + NV_BRACO * Math.cos(a) + y * k - z * c] }; }
export function oculosM(info, s) { const o = oculosEm(ease(s)), P = info.P[4], Q = info.Q[4], h = v => add(P, qrot(Q, sub(v, J.head))), c = h(o.c); return { braco: trs(h(OA), qmul(Q, qx(-o.a))), tubo: trs(c, qmul(Q, qx(-o.f))), c, q: Q }; }
// a mão esquerda vai ao tubo, desce com ele e volta. k: 0 no lugar dela, 1 segurando
export function maoNoOculos(p, k, s) {
  const e = ease(k), z = ease(s); p[I.hd] += 0.09 * e; p[I.nk] += 0.04 * e; const [C, q2] = chestOf(p), q3 = qmul(q2, qe(p, I.nk)), n = add(C, qrot(q2, sub(J.neck, J.chest))), q = qmul(q3, qe(p, I.hd)), H = add(n, qrot(q3, sub(J.head, J.neck))), o = oculosEm(z);
  const f = norm([lerp(-0.45, -0.74, z), lerp(0.86, 0.50, z), lerp(-0.06, -0.14, z)]), w = add(H, qrot(q, sub(mad(add(o.c, [0.028, -0.012, 0.006]), f, -0.082), J.head))), b = Math.sin(PI * e) * (s > 0 && s < 1 ? 0 : 1), fora = [0.10, 0, 0.13], el = [0.85, -0.70, 0.22];
  for (let i = 0; i < 3; i++) { p[I.hL + i] = lerp(p[I.hL + i], w[i], e) + fora[i] * b; p[I.eL + i] = lerp(p[I.eL + i], el[i], e); } const Q = handQ('L', qrot(q, f), qrot(q, [0.10, -0.15, -1])); set(p, I.hLq, p[I.wL] < 0.05 ? Q : qslerp([p[I.hLq], p[I.hLq + 1], p[I.hLq + 2], p[I.hLq + 3]], Q, e)); p[I.wL] = lerp(p[I.wL], 1, e); return p;
}
// escondido: parado, costas no obstáculo, palmas apoiadas nele e a cabeça virada para espiar; andando, vai rente
export function coverPose(p, s) { // s.c: 1 abaixado, 0 em pé; s.lado: 1 ou -1, de que lado do corpo está o obstáculo
  const c = s.c, mv = smooth(0.15, 0.7, s.v), br = Math.sin(s.t * 1.7) * 0.004, l = -s.lado; gait(p, s.ph, s.v, c, 0, s.t); p[I.pr + 2] -= s.lado * 0.05 * mv; p[I.pel] += s.lado * 0.03 * mv; bracosAgachado(p, { ...s, v: Math.max(s.v, 0.6) }); // andando, mãos à frente
  if (mv < 1) {
    K1.fill(0); K1[I.hLq + 3] = K1[I.hRq + 3] = K1[I.aL] = K1[I.aR] = 1; // l: lado da frente, por onde ele espia
    set(K1, I.pel, [0, lerp(0.925, 0.425, c) + br, lerp(0.01, -0.05, c)]); set(K1, I.pr, [lerp(-0.10, 0.10, c), 0, -l * 0.03]); set(K1, I.sp, [lerp(0.03, 0.15, c) + br * 2, -l * 0.06, 0]); set(K1, I.ch, [lerp(0.05, 0.17, c) - br * 3, -l * 0.08, 0]); set(K1, I.nk, [lerp(0.02, -0.20, c), 0, 0]); set(K1, I.hd, [lerp(0.02, -0.20, c), 0, 0]);
    set(K1, I.fL, [lerp(0.13, 0.17, c), 0.095, lerp(l > 0 ? 0.20 : 0.10, l > 0 ? 0.40 : 0.30, c)]); set(K1, I.fR, [-lerp(0.13, 0.17, c), 0.095, lerp(l > 0 ? 0.10 : 0.20, l > 0 ? 0.30 : 0.40, c)]); set(K1, I.fLr, [0, 0.20, 0]); set(K1, I.fRr, [0, -0.20, 0]); K1[I.kL] = 0.24; K1[I.kR] = -0.24;
    for (const [sg, h, e, w, hq] of LB) { const lv = sg === l; set(K1, h, [sg * lerp(0.36, lv ? 0.17 : 0.33, c), lerp(0.86, lv ? 0.58 : 0.16, c) + br, lerp(-0.12, lv ? 0.36 : -0.05, c)]); set(K1, e, [sg * 0.9, -0.1, lerp(-0.4, -0.7, c)]); set(K1, hq, handQ(sg > 0 ? 'L' : 'R', norm([sg * lerp(0.25, lv ? -0.4 : 0.35, c), lerp(-0.95, lv ? -0.25 : -0.6, c), lerp(0.1, lv ? 0.9 : 0.6, c)]), c > 0.5 ? [-sg, 0.2, 0] : [0, 0.1, 1])); K1[w] = 0.75; } mixPose(K1, p, mv, p);
  }
  const k = clamp(s.look || 0, -1.25, 1.25); p[I.nk + 1] += k * 0.42; p[I.hd + 1] += k * 0.58; p[I.ch + 1] += k * 0.10; return p;
}
// pego: endireita o corpo, leva a mão ao capacete e balança a cabeça
export function pegoPose(p, from, t, tm) { gait(K1, 0, 0, 0, 0, tm); armsFree(K1, 0, 0, 0); const k = smooth(0.35, 0.75, t), n = Math.sin(tm * 5.2) * smooth(0.6, 0.9, t) * smooth(1.9, 1.3, t), [C, q] = chestOf(K1); K1[I.hd] += 0.32 * k; K1[I.nk] += 0.14 * k; K1[I.hd + 1] += 0.22 * n; const h = add(C, qrot(q, [-0.10, 0.44, 0.13])); for (let i = 0; i < 3; i++) K1[I.hR + i] = lerp(K1[I.hR + i], h[i], k); set(K1, I.eR, [-1, 0.05, 0.25]); set(K1, I.hRq, handQ('R', norm([0.65, 0.45, -0.15]), [0.2, -0.3, -0.9])); K1[I.wR] = 0.8 * k; return mixPose(from, K1, smooth(0, 0.55, t), p); }

// ---------- vigias ----------
// s: {t, ph, v, look, torch, tp, modo: 'radio' | 'mexe' | 'aponta', k: 0..1, pitch}
export function guardPose(p, s) {
  const lk = s.look || 0; gait(p, s.ph, s.v, 0, s.dir || 0, s.t); p[I.nk + 1] += lk * 0.45; p[I.hd + 1] += lk * 0.55; p[I.ch + 1] += lk * 0.12; armsFree(p, s.ph, s.v, 0, [0.9, 0.9]);
  if (s.torch) { const [C, q] = chestOf(p), sw = Math.sin(s.ph * TAU * 2) * 0.008 * sat(s.v) + Math.sin(s.t * 1.6) * 0.003, f = norm([Math.sin(lk) * 0.9, -0.16 + (s.tp || 0), 1]); set(p, I.hL, add(C, qrot(q, [0.24, 0.02 + sw, 0.34]))); set(p, I.hLq, handQ('L', f, [0, 1, 0])); p[I.wL] = 1; set(p, I.eL, [0.8, -0.7, -0.2]); }
  const k = s.k || 0; if (k <= 0) return p; B.set(p); const e = ease(k);
  if (s.modo === 'mexe') { B[I.hd] += 0.42; B[I.nk] += 0.18; const [C, q] = chestOf(B), w = Math.sin(s.t * 11) * 0.008; for (const [sg, h, el, wt] of LB) { set(B, h, add(C, qrot(q, [sg * (0.055 + (sg > 0 ? w : 0)), -0.045 + (sg > 0 ? 0.03 + w : 0), 0.29]))); set(B, el, [sg * 0.8, -0.9, -0.1]); B[wt] = sg > 0 ? 0 : 1; } set(B, I.hRq, handQ('R', norm([0.30, 0.55, 0.62]), norm([0.2, 0.6, -0.7]))); } // cabeça baixa, cutucando o aparelho
  else if (s.modo === 'radio') { const [C, q] = chestOf(B); set(B, I.hR, add(C, qrot(q, [-0.095, 0.235, 0.215]))); set(B, I.eR, [-0.9, -0.75, 0.1]); set(B, I.hRq, handQ('R', norm([0.30, 0.88, -0.05]), norm([0.45, 0, -0.85]))); B[I.wR] = 1; B[I.hd + 2] += 0.08; }
  else { const pt = s.pitch || 0, f = [0, Math.sin(pt), Math.cos(pt)]; B[I.ch + 1] += 0.35; B[I.nk + 1] -= 0.18; B[I.hd + 1] -= 0.17; const [C, q] = chestOf(B), S = add(C, qrot(q, [-0.19, 0.16, 0.02])); set(B, I.hR, mad(S, f, 0.52)); set(B, I.hRq, handQ('R', f, [0.55, 0.83, 0])); B[I.wR] = 1; set(B, I.eR, [-0.6, -1, 0]); } // braço esticado: "Ei, você!"
  return mixPose(p, B, e, p);
}
export { I as PI_, J };

// ---------- malha com ossos ----------
export function loadSkin(a, irmao) { // a: {v,lo,hi,f,vb(base64),ib(base64)}; f diz quantos índices tem cada nível de detalhe; irmao empresta os vértices
  const b64 = s => { const r = atob(s), u = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) u[i] = r.charCodeAt(i); return u; }, n = a.v, S = 36, D = 40, vb = irmao ? irmao.vb : gl.createBuffer(), eb = gl.createBuffer(), vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb);
  if (!irmao) { const src = b64(a.vb), dv = new DataView(src.buffer), out = new ArrayBuffer(n * D), f = new Float32Array(out), u8 = new Uint8Array(out); for (let i = 0; i < n; i++) { const s = i * S, d = i * D; for (let k = 0; k < 3; k++) f[d / 4 + k] = a.lo[k] + dv.getUint16(s + k * 2, true) / 65535 * (a.hi[k] - a.lo[k]); u8.set(src.subarray(s + 8, s + S), d + 12); } gl.bufferData(gl.ARRAY_BUFFER, out, gl.STATIC_DRAW); }
  const at = (nm, sz, ty, no, of) => { const l = ATTR.indexOf(nm); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, sz, ty, no, D, of); }; at('aPos', 3, gl.FLOAT, false, 0); at('aNrm', 4, gl.BYTE, true, 12); at('aMat', 4, gl.UNSIGNED_BYTE, false, 16); at('aCol', 4, gl.UNSIGNED_BYTE, true, 20); at('aBone', 4, gl.UNSIGNED_BYTE, false, 24); at('aWgt', 4, gl.UNSIGNED_BYTE, true, 28); at('aUV', 2, gl.UNSIGNED_SHORT, true, 32); at('aTan', 4, gl.BYTE, true, 36);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, b64(a.ib), gl.STATIC_DRAW); gl.bindVertexArray(null); let o = 0; return { vao, vb, v: n, lods: a.f.map(c => { const l = [o * 2, c]; o += c; return l; }) };
}
export class Actor {
  constructor(mesh, flag) { this.mesh = mesh; this.flag = flag; this.ubo = ubo(2, 1536); this.data = new Float32Array(384); this.pos = [0, 0, 0]; this.yaw = 0; this.pose = newPose(); this.flu = new Fluido(I, PL, chestOf, quadrilDe); this.info = { P: [], Q: [] }; this.tint = [1, 1, 1, 0]; this.dist = 0; }
  // a pose vai mudar de jeito: a diferença some em cerca de d segundos, sem corte
  blend(d = 0.2) { this.flu.corta(d); }
  corte() { this.flu.zera(); }
  // o: { k: quanto o corpo sente a partida, a freada e a curva; pisa: prende no chão o pé que está apoiado }
  apply(target, dt, gy, o) { const F = this.flu; F.passa(target, dt, this.pose); F.inercia(this.pose, this.pos, this.yaw, dt, o ? o.k : 0); F.pisa(this.pose, this.pos, this.yaw, dt, gy, !!(o && o.pisa)); }
  upload(gy) {
    const p = this.pose, F = this.flu; if (!gy) { solve(p, this.pos, this.yaw, this.data, this.info); this.ubo.set(this.data); return; }
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), h = (x, z) => gy(this.pos[0] + x * c + z * s, this.pos[2] - x * s + z * c) - this.pos[1], w = i => h(p[i], p[i + 2]), q = this._q || (this._q = newPose()), d = this.deit || 0; q.set(p);
    const a = F.chao(0, clamp(w(I.fL), -0.3, 0.3)), b = F.chao(1, clamp(w(I.fR), -0.3, 0.3)), lo = F.quadrilBaixo(Math.min(a, b, 0)) * (1 - d); q[I.fL + 1] += a; q[I.fR + 1] += b; q[I.pel + 1] += lo; q[I.hL + 1] += lo; q[I.hR + 1] += lo;
    if (d > 0) { // deitado, o corpo inteiro acompanha o chão: cada mão na sua altura e o tronco na inclinação do terreno
      const m = v => clamp(v, -0.4, 0.4) * d, hq = h(p[I.pel], p[I.pel + 2]), hp = h(0, 0.40), hl = h(0.24, 0.15), hr = h(-0.24, 0.15); q[I.pel + 1] += m(Math.max(hq, (hp + h(0, -0.6)) / 2)); q[I.hL + 1] += m(w(I.hL)); q[I.hR + 1] += m(w(I.hR)); q[I.pr] -= clamp(Math.atan2(hp - hq, 0.50), -0.45, 0.45) * d; q[I.pr + 1] -= clamp(Math.atan2(hl - hr, 0.48), -0.35, 0.35) * d * 0.0; q[I.pr + 2] += clamp(Math.atan2(hl - hr, 0.48), -0.35, 0.35) * d * 0.8;
    }
    solve(q, this.pos, this.yaw, this.data, this.info); this.ubo.set(this.data);
  }
  // matriz de um objeto preso à mão direita/esquerda
  handM(side, off, q) { const i = side === 'R' ? 12 : 8, Q = this.info.Q[i], P = this.info.P[i]; return trs(add(P, qrot(Q, off)), qmul(Q, q)); }
}
// aparelho na mão: frente ao longo do antebraço, topo para o polegar
export const GRIP = { pulsador: side => mad(mul(AD[side], 0.095), Z, 0.030), lanterna: side => mad(mul(AD[side], 0.055), Z, 0.0), radio: side => mad(mul(AD[side], 0.075), Z, 0.012) };
export const gripQ = side => { const f = AD[side]; return qbasis(norm(cross(Z, f)), Z, f); };
// insígnias projetadas na pose de repouso: centro+espessura, eixo u, eixo v, retângulo no atlas
export function patches(DEC) {
  const o = new Float32Array(96), n = norm([0.766, 0.643, 0]), ad = AD.L; let k = 0; const put = (c, d, u, w, v, h, name) => { const r = DEC[name]; o.set([...c, d, ...u, 1 / w, ...v, 1 / h, r[0], r[1], r[2], r[3]], k); k += 16; };
  const c = add(add(J.armL, mul(ad, 0.125)), mul(n, 0.075)); put(c, 0.03, [0, 0, -1], 0.082, mul(ad, -1), 0.057, 'FLAG'); const c2 = [-c[0], c[1], c[2]]; put(c2, 0.03, [0, 0, 1], 0.082, mul(AD.R, -1), 0.057, 'FLAG');
  put([0, 1.398, -0.337], 0.03, [-1, 0, 0], 0.112, [0, 1, 0], 0.0784, 'FLAG'); put([0, 1.316, -0.325], 0.045, [-1, 0, 0], 0.17, [0, 1, 0], 0.0243, 'EB'); put([0, 1.4015, 0.150], 0.05, [1, 0, 0], 0.104, [0, 1, 0], 0.0150, 'NOME'); put([0.040, 1.334, 0.178], 0.04, [1, 0, 0], 0.079, [0, 1, 0], 0.0555, 'FLAG'); return o;
}
void mmul;
