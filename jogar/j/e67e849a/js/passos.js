// Passada humana: onde o pé e o quadril ficam em cada instante do ciclo, para andar, correr, andar agachado e correr abaixado.
// q vai de 0 (o calcanhar toca o chão) a 1 (toca de novo). Metros e radianos, no espaço do personagem.
import { lerp, clamp, smooth, TAU } from './math.js';
const { sin, cos, min, max, pow } = Math;

// O pé apoiado gira primeiro no calcanhar (ponta para cima, a < 0) e depois na bola do pé (calcanhar para cima, a > 0).
// zf é onde o tornozelo ficaria com o pé chapado; devolve [z, y] do tornozelo.
export function pisada(zf, a) {
  if (a < 0) { const s = sin(-a), c = cos(a); return [zf - 0.07 + 0.07 * c - 0.095 * s, 0.07 * s + 0.095 * c]; }
  const s = sin(a), c = cos(a); return [zf + 0.13 - 0.13 * c + 0.065 * s, 0.03 + 0.13 * s + 0.065 * c];
}
// curva suave por pontos [u, valor], sem passar do ponto
function curva(K, u) {
  let i = 0; while (i < K.length - 2 && u > K[i + 1][0]) i++;
  const a = K[i], b = K[i + 1], h = b[0] - a[0], t = clamp((u - a[0]) / h, 0, 1);
  const d = j => { const p = K[j - 1], q = K[j], r = K[j + 1]; if (!p) return (r[1] - q[1]) / (r[0] - q[0]); if (!r) return (q[1] - p[1]) / (q[0] - p[0]); const e = (q[1] - p[1]) / (q[0] - p[0]), f = (r[1] - q[1]) / (r[0] - q[0]); return e * f <= 0 ? 0 : 2 * e * f / (e + f); };
  return vaivem(a[1], b[1], d(i) * h, d(i + 1) * h, t);
}
const vaivem = (a, b, m0, m1, t) => { const t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b + (t3 - t2) * m1; };

// ---------- estilos ----------
// L: comprimento do ciclo; D: fração com o pé no chão; z0: tornozelo na chegada; h: quando o calcanhar começa a subir;
// chega/sai: ângulo do pé ao tocar e ao sair; by/ba: altura e sobe e desce do quadril; fase: quando o quadril está mais baixo
export function estiloAndar(v, L = 1.13 * pow(max(v, 0.01), 0.52)) { // o quadril desce só o que a perna da frente, quase esticada, precisa para alcançar o chão
  const k = min(1.25, L / 1.5), z0 = 0.262 * L, a = max(0, z0 - 0.047), lo = 0.163 + Math.sqrt(0.692 - min(0.2, a * a)), hi = 0.974;
  return { L, D: 0.665 - 0.036 * v, z0, h: 0.40 - 0.045 * k, chega: -0.37 * min(1, k * 1.02), sai: 1.04 * min(1, 0.45 * min(1, k * 4) + 0.55 * k), pico: 0.052 * k, by: (hi + min(lo, hi)) / 2, ba: max(0, hi - lo) / 2, fase: 0.045, sx: 0.026 - 0.004 * v, gira: 0.035 + 0.034 * v, cai: 0.045 + 0.018 * v };
}
export function estiloCorrer(v, L = v * (0.745 - 0.019 * v)) { const f = smooth(2.4, 5.2, v), D = min(0.43, lerp(0.86, 0.915, f) / L); return { L, D, z0: lerp(0.29, 0.335, f), h: D * lerp(0.52, 0.40, f), chega: lerp(-0.16, -0.02, f), sai: lerp(0.90, 1.16, f), f, by: lerp(0.938, 0.926, f), ba: lerp(0.024, 0.034, f), fase: D * 0.48, sx: 0.010, gira: lerp(0.08, 0.15, f), cai: 0.055 }; }
export function estiloAgachado(v, L = 0.95 * pow(max(v, 0.01), 0.60)) { const k = min(1.2, L / 1.25), D = 0.672 - 0.034 * v; return { L, D, z0: 0.50 * D * L, h: 0.40, chega: -0.20 * k, sai: 0.86 * min(1, 0.3 + 0.7 * k), pico: 0.030 * k, by: 0.655, ba: 0.010 * k, fase: 0.05, sx: 0.030, gira: 0.05 + 0.03 * v, cai: 0.03 }; }
// corrida abaixada, de um obstáculo a outro: passada comprida, sem salto
export function estiloVulto(v, L = v * (0.70 - 0.028 * v)) { const D = min(0.46, 0.92 / L); return { L, D, z0: 0.40, h: D * 0.42, chega: -0.10, sai: 1.0, f: 0.12, by: 0.755, ba: 0.016, fase: D * 0.48, sx: 0.016, gira: 0.14, cai: 0.03 }; }

// pé no ciclo: [z, y, ângulo, dedos]
export function peAndar(q, W) {
  const { L, D, z0, h, chega, sai } = W;
  if (q < D) { const a = q < 0.12 ? chega * (1 - smooth(0, 0.115, q)) : q > h ? sai * pow((q - h) / (D - h), 2.1) : 0, [z, y] = pisada(z0 - L * q, a); return [z, y, a, a > 0 ? -min(a, 0.95) : 0]; }
  const u = (q - D) / (1 - D), [za, ya] = pisada(z0 - L * D, sai), [zb, yb] = pisada(z0, chega), P = W.pico;
  const z = vaivem(za, zb, -0.20 * L * (1 - D), -0.50 * L * (1 - D), u);
  const y = curva([[0, ya], [0.12, ya + P * 0.75], [0.25, ya + P], [0.46, lerp(ya, yb, 0.62) + P * 0.5], [0.66, yb + 0.012], [0.85, yb - 0.004], [1, yb]], u);
  const a = curva([[0, sai], [0.08, sai * 1.07], [0.26, sai * 0.74], [0.46, sai * 0.26], [0.62, chega * 0.10], [0.82, chega * 0.92], [1, chega]], u);
  return [z, y, a, -0.35 * (1 - u) * (1 - u)];
}
export function peCorrer(q, W) {
  const { L, D, z0, h, chega, sai, f } = W;
  if (q < D) { const a = q < h * 0.4 ? chega * (1 - smooth(0, h * 0.4, q)) : q > h ? sai * pow((q - h) / (D - h), 1.6) : 0, [z, y] = pisada(z0 - L * q, a); return [z, y, a, a > 0 ? -min(a, 0.95) : 0]; }
  const u = (q - D) / (1 - D), [za, ya] = pisada(z0 - L * D, sai), [zb, yb] = pisada(z0, chega), H = lerp(0.64, 1, f), R = lerp(0.72, 1, f);
  const z = curva([[0, za], [0.13, za - 0.045 * f], [0.34, -0.30 * R], [0.52, 0.0], [0.70, 0.30 * R], [0.87, max(zb + 0.055, 0.40 * R)], [1, zb]], u);
  const y = curva([[0, ya], [0.14, lerp(0.26, 0.37, f)], [0.34, 0.565 * H], [0.52, 0.50 * H], [0.70, 0.385 * H], [0.87, lerp(0.16, 0.235, f)], [1, yb]], u);
  const a = curva([[0, sai], [0.14, sai + 0.22], [0.34, lerp(1.10, 1.50, f)], [0.52, lerp(0.62, 0.95, f)], [0.72, 0.22], [0.88, -0.08], [1, chega]], u);
  return [z, y, a, -0.35 * (1 - u) * (1 - u)];
}
// quadril: [x, y, giro, queda de lado] (o giro leva à frente o lado do pé que chega; a queda baixa o lado que balança)
export const bacia = (ph, W) => [W.sx * sin(TAU * (ph - 0.05)), W.by - W.ba * cos(2 * TAU * (ph - W.fase)), -W.gira * cos(TAU * (ph - 0.02)), W.cai * sin(TAU * (ph + 0.10))];

// ---------- mistura ----------
export const correndo = (v, c) => smooth(2.15, 3.0, v) * (1 - 0.6 * c); // 0 andando, 1 correndo
export const disparada = v => smooth(2.4, 5.2, v); // dentro da corrida: 0 trote, 1 disparada
export const abaixado = v => smooth(2.3, 3.3, v); // agachado: 0 andando, 1 correndo abaixado
// quanto dura um ciclo; o comprimento da passada é sempre v * cycleTime, para o pé apoiado nunca patinar
export function cycleTime(v, c, d = 0) {
  const w = max(v, 0.18), a = estiloAndar(min(w, 2.4)).L / min(w, 2.4), T = lerp(a, 0.745 - 0.019 * v, smooth(2.15, 3.0, v)), g = estiloAgachado(min(w, 2.6)).L / min(w, 2.6), Ta = lerp(min(g, 2.2), 0.70 - 0.028 * v, abaixado(v)), r = lerp(T, Ta, c);
  return d > 0 ? lerp(r, clamp(0.70 / max(v, 0.2), 0.62, 2.6), d) : r;
}
