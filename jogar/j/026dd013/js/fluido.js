// Fluidez: a pose chega ao corpo com inércia, o pé apoiado fica preso no chão e o tronco sente a partida, a freada e a curva.
import { clamp, lerp, damp, wrapPi, ease, smooth, add, sub, qrot, qconj, qmul, PI } from './math.js';

const SUB = 1 / 120; // passo da integração
// mola que chega sem passar do ponto. Solução exata: não muda com o tamanho do quadro
export function amola(x, v, alvo, w, dt) { const a = x - alvo, b = v + a * w, e = Math.exp(-w * dt); return [alvo + (a + b * dt) * e, (v - b * w * dt) * e]; }
export const amolaAng = (x, v, alvo, w, dt) => amola(x, v, x + wrapPi(alvo - x), w, dt);
// mola com balanço, em s[i] (posição) e s[i + 1] (velocidade)
function mola(s, i, alvo, w, z, dt) { const n = Math.max(1, Math.ceil(dt / SUB)), h = dt / n; for (let k = 0; k < n; k++) { s[i + 1] += (w * w * (alvo - s[i]) - 2 * z * w * s[i + 1]) * h; s[i] += s[i + 1] * h; } return s[i]; }
function balanco(s, i, f, w, z, lim, dt) { const n = Math.max(1, Math.ceil(dt / SUB)), h = dt / n; for (let k = 0; k < n; k++) { s[i + 1] += (-w * w * s[i] - 2 * z * w * s[i + 1] + f) * h; s[i] = clamp(s[i] + s[i + 1] * h, -lim, lim); } }
// quanto o tornozelo anda à frente quando o pé gira no calcanhar (a < 0) ou na bola do pé (a > 0): o contato no chão fica parado, o tornozelo não
const rola = a => a < 0 ? -0.07 + 0.07 * Math.cos(a) + 0.095 * Math.sin(a) : 0.13 - 0.13 * Math.cos(a) + 0.065 * Math.sin(a);
const PERNA = 0.829; // coxa mais canela, com o joelho ainda um pouco dobrado

export class Fluido {
  // I: índices da pose; PL: tamanho dela; peito(p): [centro, giro] do peito; quadril(p, lado): onde a coxa prende
  constructor(I, PL, peito, quadril) {
    this.I = I; this.PL = PL; this.peito = peito; this.quadril = quadril; this.x = new Float32Array(PL); this.v = new Float32Array(PL); this.tp = new Float32Array(PL); this.a = new Float32Array(PL);
    // aceleração máxima de cada canal: metros ou radianos por segundo ao quadrado. Zero: passa direto (os pés têm regra própria)
    const p = (i, n, a) => { for (let k = 0; k < n; k++) this.a[i + k] = a; }; p(I.pel, 3, 34); p(I.pr, 9, 75); p(I.nk, 6, 90); p(I.kL, 1, 90); p(I.kR, 1, 90); p(I.hL, 3, 130); p(I.hR, 3, 130); p(I.hLq, 4, 420); p(I.hRq, 4, 420); p(I.eL, 3, 240); p(I.eR, 3, 240); p(I.wL, 1, 160); p(I.wR, 1, 160); p(I.cL, 2, 60);
    this.r = new Float32Array(16); this.dp = new Float32Array(8); // r: o que sobra dos pés numa troca de pose; dp: onde eles ficaram no quadro anterior
    this.pe = [0, 1].map(() => ({})); this.s = new Float32Array(20); this.zera();
  }
  zera() { this.novo = true; this.troca = false; this.bt = 0; this.bT = 1; this.bw = 32; this.ult = null; this.vx = this.vz = this.ax = this.az = this.gy = this.ar = this.arT = this.vy = this.baixa = this.desce = this.dt = 0; this.sobe = [0, 0]; this.r.fill(0); this.s.fill(0); this.solta(); }
  solta() { for (const S of this.pe) Object.assign(S, { on: false, st: -1, rt: 1, rx: 0, rz: 0, rw: 0, T: 0.3, h: 0, inc: 0, esp: 0, m: 0 }); }
  // avisa que a pose vai mudar de jeito: a diferença some em cerca de d segundos
  corta(d) { this.bw = clamp(5.2 / d, 10, 40); this.bt = this.bT = d * 1.5; this.troca = true; }

  // passa a pose desejada pelo corpo: cada canal persegue o alvo com a velocidade dele, sem nunca acelerar mais do que um corpo aguenta
  passa(t, dt, o) {
    const { x, v, tp, a, I, PL, r } = this; this.dt = dt; if (this.novo) { x.set(t); v.fill(0); tp.set(t); r.fill(0); this.novo = this.troca = false; o.set(x); this.guarda(o); return o; } if (dt <= 0) { o.set(x); return o; }
    if (this.bt > 0) this.bt = Math.max(0, this.bt - dt); const w = this.bt > 0 ? lerp(32, this.bw, smooth(0, 0.35, this.bt / this.bT)) : 32, n = Math.max(1, Math.ceil(dt / SUB)), h = dt / n;
    for (const i of [I.hLq, I.hRq]) { if (x[i] * t[i] + x[i + 1] * t[i + 1] + x[i + 2] * t[i + 2] + x[i + 3] * t[i + 3] < 0) for (let k = i; k < i + 4; k++) { x[k] *= -1; v[k] *= -1; } if (tp[i] * t[i] + tp[i + 1] * t[i + 1] + tp[i + 2] * t[i + 2] + tp[i + 3] * t[i + 3] < 0) for (let k = i; k < i + 4; k++) tp[k] *= -1; }
    for (let i = 0; i < PL; i++) {
      const A = a[i]; if (!A) { x[i] = t[i]; continue; } const de = this.troca ? t[i] : tp[i], vt = (t[i] - de) / dt; let X = x[i], V = v[i]; for (let k = 1; k <= n; k++) { V += clamp(w * w * (de + (t[i] - de) * k / n - X) + 2 * w * (vt - V), -A, A) * h; X += V * h; } x[i] = X; v[i] = V;
    }
    for (const i of [I.hLq, I.hRq]) { const l = Math.hypot(x[i], x[i + 1], x[i + 2], x[i + 3]) || 1; for (let k = i; k < i + 4; k++) x[k] /= l; }
    [I.fL, I.fR].forEach((f, j) => { for (let k = 0; k < 4; k++) { const i = f + (k < 3 ? k : 4), q = j * 8 + k * 2; if (this.troca) { r[q] = this.dp[j * 4 + k] - t[i]; r[q + 1] = 0; } if (r[q] || r[q + 1]) { mola(r, q, 0, this.bw * 1.15, 1, dt); if (Math.abs(r[q]) < 1e-4 && Math.abs(r[q + 1]) < 1e-3) r[q] = r[q + 1] = 0; } x[i] = t[i] + r[q]; } });
    tp.set(t); this.troca = false; o.set(x); return o;
  }
  // o que o corpo sente do próprio deslocamento. k: 0 a 1, quanto vale (deitado e mirando vale menos)
  inercia(p, pos, yaw, dt, k) {
    const I = this.I, S = this.s; if (!this.ult || Math.hypot(pos[0] - this.ult[0], pos[2] - this.ult[1]) > 0.9) { this.ult = [pos[0], pos[2], yaw]; this.vx = this.vz = this.ax = this.az = this.gy = 0; this.solta(); return; } if (dt <= 0) return;
    const vx = (pos[0] - this.ult[0]) / dt, vz = (pos[2] - this.ult[1]) / dt, ox = this.vx, oz = this.vz; this.vx = damp(ox, vx, 24, dt); this.vz = damp(oz, vz, 24, dt); this.ax = damp(this.ax, (this.vx - ox) / dt, 13, dt); this.az = damp(this.az, (this.vz - oz) / dt, 13, dt); this.gy = damp(this.gy, wrapPi(yaw - this.ult[2]) / dt, 15, dt); this.ult[0] = pos[0]; this.ult[1] = pos[2]; this.ult[2] = yaw;
    const c = Math.cos(yaw), s = Math.sin(yaw), lx = this.ax * c - this.az * s, lz = this.ax * s + this.az * c, V = Math.hypot(this.vx, this.vz); // lx: para a esquerda dele; lz: para a frente
    mola(S, 0, clamp(lz * 0.0185, -0.17, 0.17) * k, 10, 0.72, dt); mola(S, 2, clamp(-lx * 0.0150, -0.16, 0.16) * k, 10, 0.75, dt); mola(S, 4, clamp(-this.gy * 0.050, -0.26, 0.26) * k, 11, 0.70, dt); balanco(S, 6, -lx * 0.62 * k, 9, 0.5, 0.12, dt); balanco(S, 8, -lz * 0.62 * k, 9, 0.5, 0.12, dt);
    const P = S[0], R = S[2], T = S[4], antes = this.peito(p), lead = clamp(this.gy * 0.055, -0.30, 0.30) * k; p[I.pr] += P * 0.42; p[I.sp] += P * 0.36; p[I.ch] += P * 0.22; p[I.nk] -= P * 0.34; p[I.hd] -= P * 0.42; p[I.pr + 2] += R * 0.55; p[I.sp + 2] += R * 0.28; p[I.ch + 2] += R * 0.17; p[I.nk + 2] -= R * 0.30; p[I.hd + 2] -= R * 0.38; p[I.sp + 1] += T * 0.40; p[I.ch + 1] += T * 0.60; p[I.nk + 1] += lead * 0.45 - T * 0.45; p[I.hd + 1] += lead * 0.55 - T * 0.55;
    p[I.pel + 2] -= P * 0.10; p[I.pel] -= R * 0.09; p[I.pel + 1] -= Math.abs(P) * 0.10 + Math.abs(R) * 0.12;
    // fôlego: depois de correr ele respira fundo, os ombros sobem e descem
    this.ar = clamp(this.ar + (V > 3.6 ? dt / 5 : -dt / 9), 0, 1); this.arT += dt * lerp(1.7, 4.4, this.ar); const b = Math.sin(this.arT) * this.ar * smooth(3.2, 1.2, V) * k; p[I.cL] += b * 0.050; p[I.cR] += b * 0.050; p[I.ch] -= b * 0.022; p[I.sp] += b * 0.008;
    // as mãos vão junto com o peito e chegam um pouco depois
    const depois = this.peito(p), giro = qmul(depois[1], qconj(antes[1])); for (const [h, w, m] of [[I.hL, I.wL, 1], [I.hR, I.wR, -1]]) { const n = add(depois[0], qrot(giro, sub([p[h], p[h + 1], p[h + 2]], antes[0]))), q = 1 - clamp(p[w], 0, 1); p[h] = n[0] + S[6] * q; p[h + 1] = n[1] + Math.min(0.03, Math.abs(S[8]) * 0.35) * q + b * 0.012; p[h + 2] = n[2] + S[8] * q; void m; }
    // mochila: solta um pouco do corpo e responde ao sobe e desce do passo
    const vy = this.v[I.pel + 1], ay = clamp((vy - this.vy) / dt, -30, 30); this.vy = vy; balanco(S, 10, ay * 0.55 + lz * 0.9, 17, 0.30, 0.055, dt); balanco(S, 12, lx * 0.8 + this.gy * 0.9, 15, 0.32, 0.05, dt); balanco(S, 14, -ay * 0.16, 21, 0.34, 0.013, dt); p[I.mo] = S[10]; p[I.mo + 1] = S[12]; p[I.mo + 2] = S[14];
  }
  // pé apoiado não patina: o contato fica no ponto do chão onde pisou, com o corpo virando por cima, e só sai no passo seguinte.
  // Parado, se a base ficou torta, ele dá um passo curto de acerto, um pé de cada vez
  pisa(q, pos, yaw, dt, gy, ativo) {
    const I = this.I, c = Math.cos(yaw), s = Math.sin(yaw), V = Math.hypot(this.vx, this.vz), pe = this.pe; if (!ativo || !this.ult) { this.solta(); this.desce = damp(this.desce, 0, 12, dt); q[I.pel + 1] -= this.desce; this.guarda(q); return; }
    let sway = 0; [[I.fL, I.aL, I.kL, 1], [I.fR, I.aR, I.kR, -1]].forEach(([f, a, kn, lado], j) => {
      const S = pe[j], O = pe[1 - j], tw = yaw + q[f + 4], ro = rola(q[f + 3]), tx = pos[0] + q[f] * c + q[f + 2] * s - Math.sin(tw) * ro, tz = pos[2] - q[f] * s + q[f + 2] * c - Math.cos(tw) * ro, ap = q[a] > 0.5; let dx = tx, dz = tz, dw = tw, up = 0;
      const larga = T => { S.on = false; S.st = -1; S.rx = S.px - tx; S.rz = S.pz - tz; S.rw = wrapPi(S.pw - tw); S.rt = 0; S.T = T; };
      if (S.st >= 0) { // passo de acerto
        if (!ap) larga(0.24); else { S.st = Math.min(1, S.st + dt / S.T); const e = ease(S.st); dx = lerp(S.x0, tx, e); dz = lerp(S.z0, tz, e); dw = S.w0 + wrapPi(tw - S.w0) * e; up = Math.sin(PI * S.st) * S.h; sway -= lado * Math.sin(PI * S.st); if (S.st >= 1) { S.st = -1; S.on = true; S.x = dx; S.z = dz; S.w = dw; S.esp = 0.06; } }
      } else if (S.on) {
        if (!ap) larga(0.30); else {
          const ex = S.x - tx, ez = S.z - tz, ew = wrapPi(S.w - tw), m = Math.hypot(ex, ez); S.esp = Math.max(0, S.esp - dt); S.m = m + Math.abs(ew) * 0.22;
          if (V < 0.25 && (m > 0.075 || Math.abs(ew) > 0.36) && S.esp <= 0 && (O.on && S.m >= O.m || O.st > 0.62)) { S.st = 0; S.on = false; S.x0 = S.x; S.z0 = S.z; S.w0 = S.w; S.T = clamp(0.19 + 0.42 * m + 0.05 * Math.abs(ew), 0.21, 0.36); S.h = 0.026 + 0.11 * Math.min(0.5, m) + 0.012 * Math.abs(ew); }
          const lim = 0.30 + 0.03 * V; if (m > lim) { S.x = tx + ex * lim / m; S.z = tz + ez * lim / m; } if (Math.abs(ew) > 0.85) S.w = tw + Math.sign(ew) * 0.85; dx = S.x; dz = S.z; dw = S.w;
        }
      }
      if (!S.on && S.st < 0) { S.rt = Math.min(1, S.rt + dt / S.T); const k = 1 - ease(S.rt); dx = tx + S.rx * k; dz = tz + S.rz * k; dw = tw + S.rw * k; if (ap) { S.on = true; S.x = dx; S.z = dz; S.w = dw; S.esp = 0.10; S.m = 0; } }
      S.px = dx; S.pz = dz; S.pw = dw; const rx = dx + Math.sin(dw) * ro - pos[0], rz = dz + Math.cos(dw) * ro - pos[2], dif = wrapPi(dw - tw); q[f] = rx * c - rz * s; q[f + 2] = rx * s + rz * c; q[f + 1] += up; q[f + 3] += up * 2.4; q[f + 4] += dif; q[kn] += dif * 0.55;
      if (gy) { const fx = Math.sin(dw), fz = Math.cos(dw), h = gy(dx + fx * 0.16, dz + fz * 0.16) - gy(dx - fx * 0.09, dz - fz * 0.09); S.inc = damp(S.inc, ap ? clamp(-Math.atan2(h, 0.25), -0.42, 0.42) : 0, 13, dt); q[f + 3] += S.inc; } // a sola acompanha a inclinação do chão
    });
    q[I.pel] += sway * 0.020; q[I.pr + 2] += sway * 0.016; // o peso passa para o pé que ficou
    let d = 0; for (const [f, l] of [[I.fL, 'L'], [I.fR, 'R']]) { const h = this.quadril(q, l), r = Math.hypot(h[0] - q[f], h[2] - q[f + 2]), al = Math.sqrt(Math.max(0.05, PERNA * PERNA - r * r)); d = Math.max(d, h[1] - q[f + 1] - al); } this.desce = damp(this.desce, clamp(d, 0, 0.16) * smooth(1.2, 0.3, V), 14, dt); q[I.pel + 1] -= this.desce; // base larga abaixa o quadril
    this.guarda(q);
  }
  guarda(q) { const I = this.I, d = this.dp; [I.fL, I.fR].forEach((f, j) => { d[j * 4] = q[f]; d[j * 4 + 1] = q[f + 1]; d[j * 4 + 2] = q[f + 2]; d[j * 4 + 3] = q[f + 4]; }); }
  // altura do chão debaixo de cada pé: o que está pisando usa a altura certa, o que está no ar sobe e desce o degrau aos poucos
  chao(j, h) { const dt = this.dt; return (this.sobe[j] = this.pe[j].on ? damp(this.sobe[j], h, 45, dt) : damp(this.sobe[j], h, 15, dt)); }
  quadrilBaixo(h) { return (this.baixa = damp(this.baixa, h, 12, this.dt)); }
}
