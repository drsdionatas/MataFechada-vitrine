// Vigias e drone. Ninguém anda armado: o vigia ronda, escuta, enxerga, chama os outros pelo rádio,
// corre atrás e tenta encostar no jogador. O drone filma o lago.
import * as L from './layout.js';
import * as C from './characters.js';
import { amola, amolaAng } from './fluido.js';
import { DRONE, FALAS, FALAS_DIA } from './data.js';
import { add, sub, mul, mad, cross, dot, norm, len, dist, distXZ, lerp, clamp, sat, smooth, damp, damp3, dampAngle, wrapPi, yawDir, approach, qrot, TAU, PI } from './math.js';

const OLHO = 1.62, ALCANCE = 1.0; // altura do olho; distância em que ele encosta no jogador
const CHAMADO = { grito: 1, corre: 1 };

export class Guard {
  constructor(g, def, i) {
    this.g = g; this.def = def; this.i = i; this.name = def.n; this.kind = def.k; this.actor = new C.Actor(g.meshes[def.k], 2); this.tp = C.newPose();
    this.light = { p: [0, -50, 0], dir: [0, 0, 1], r: 17, i: 1.9, ang: 0.36, soft: 0.75, col: [1, 0.96, 0.86], on: false, fade: 0, elec: false, shadow: true, dyn: true, vol: 1.6, kind: 'lanterna_mao', near: 0.25, size: 0.04 }; this.reset();
  }
  reset() {
    const r = this.def.r[0], t = !!this.def.t && !this.g.R.day;
    Object.assign(this, { pos: [r[0], 0, r[1]], yaw: (r[3] || 0) * PI / 180, v: 0, ph: this.i * 0.13, state: 'patrulha', wp: 0, wait: this.def.ini ? this.para(this.def.ini) : this.para(r[2]) * 0.6, arr: true, thru: false, path: null, pi: 0, det: 0, seen: false, los: 0, stim: null, tm: 0, look: 0, tl: 0, torch: t, lit: t, wary: 0, lkp: null, pt: this.i * 0.03, alerted: false, touched: false, hide: false, locked: false, marked: 0, bark: 0, known: 0, stuck: 0, spts: null, hunt: false, radio: true, pane: 0, falhas: 0, modo: '', mk: 0, susto: 0, liga: 0, pega: 0, rp: 0, fol: 1 });
    this.pos[1] = L.groundY(this.pos[0], this.pos[2]); this.actor.hide = false; this.actor.corte(); this.ay = this.yaw; this.ady = 0; this.pv = 0; this.ap = null; this.dv = [0, 0]; this.sob = 0;
  }
  para(t = 0) { return t < 3.5 ? t : t * (this.g.D.espera || 1); } // parada longa é a chance de passar: no Fácil dura mais
  get active() { return !this.hide; }
  say(k, p = 1) { const g = this.g; if (this.bark > 0 || g.rnd() > p) return; this.bark = 3.2; const s = g.pick((g.R.day && FALAS_DIA[k]) || FALAS[k]), d = distXZ(this.pos, g.P.pos); if (d < 34) g.ui.sub(this.name, s, 2.4 + s.length * 0.03, d); }
  eye() { return [this.pos[0], this.pos[1] + OLHO, this.pos[2]]; }
  face(p, dt, k = 6) { this.yaw = dampAngle(this.yaw, Math.atan2(p[0] - this.pos[0], p[2] - this.pos[2]), k, dt); }
  go(p, sp) { this.path = L.findPath(this.pos, p); this.pi = 0; this.stk = 0; this.sp = sp; return !!this.path; }

  // segue o caminho; devolve true ao chegar
  walkTo(dt) {
    const P = this.path; if (!P || this.pi >= P.length) { this.v = damp(this.v, 0, 9, dt); return true; }
    const t = P[this.pi], dx = t[0] - this.pos[0], dz = t[2] - this.pos[2], d = Math.hypot(dx, dz), last = this.pi === P.length - 1 && !this.thru, cola = this.state === 'patrulha' ? 0.24 : this.state === 'alerta' ? 0.55 : 0.75; if (d < (last ? cola : 0.42)) { this.pi++; this.stk = 0; return this.pi >= P.length; }
    const y = Math.atan2(dx, dz), e = Math.abs(wrapPi(y - this.yaw)); this.yaw = dampAngle(this.yaw, y, this.sp > 2 ? 9 : 5.5, dt); const v = this.sp * (e > 1.2 ? 0.15 : e > 0.6 ? 0.55 : 1) * (last && this.state !== 'alerta' ? clamp(d * 1.6, 0.35, 1) : 1); this.v = damp(this.v, v, this.sp > 3 ? 4.5 : 7, dt); const s = Math.min(d, this.v * dt), q = yawDir(e > 1.2 ? this.yaw : y), o = [this.pos[0], this.pos[2]]; this.pos[0] += q[0] * s; this.pos[2] += q[2] * s; L.pushOut(this.pos, 0.27, this.pos[1] + 0.4, this.pos[1] + 1.6); this.afasta();
    const mv = Math.hypot(this.pos[0] - o[0], this.pos[2] - o[1]); this.stuck = mv < s * 0.25 ? this.stuck + dt : 0; if (this.pos[1] < L.WATER - 0.25) { const w = L.nearestWalk(this.pos[0], this.pos[2]); if (w >= 0) { const c = L.cellPos(w); this.pos = [c[0], L.groundY(c[0], c[2]), c[2]]; this.path = null; return true; } }
    if (this.stuck > 0.9) { this.stuck = 0; const f = P[P.length - 1]; if (++this.stk > 2 || distXZ(this.pos, f) < 1.7) { this.stk = 0; return true; } this.path = L.findPath(this.pos, f); this.pi = 0; if (!this.path) return true; } return false;
  }
  afasta() { for (const h of this.g.guards) if (h !== this && h.active) { const ax = this.pos[0] - h.pos[0], az = this.pos[2] - h.pos[2], k = Math.hypot(ax, az); if (k < 0.62 && k > 0.01) { this.pos[0] += ax / k * (0.62 - k) * 0.5; this.pos[2] += az / k * (0.62 - k) * 0.5; } } }

  // ---------- sentidos ----------
  sense(dt) {
    const g = this.g, P = g.P; this.seen = false; const cai = k => { this.los += dt; this.det = Math.max(0, this.det - dt * k); }; if (P.pego || g.over || P.safe || P.graca > 0) return cai(0.4);
    const e = this.eye(), d = dist(e, [P.pos[0], P.pos[1] + 1, P.pos[2]]); if (d > 46) return cai(0.3);
    const ang = Math.abs(wrapPi(Math.atan2(P.pos[0] - e[0], P.pos[2] - e[2]) - this.yaw - this.look * 0.9)), al = this.state === 'alerta', bs = this.state === 'busca', dia = g.R.day, mexe = this.pane > 0, fov = al ? 1.75 : bs ? 1.35 : mexe ? 0.8 : 1.18, lit = clamp(P.lit, 0, 1);
    // com sol, agachar vale mais e a distância conta; deitado, mais ainda
    let R = lerp(this.wary ? 6.2 : 4.6, dia ? 23 : 30, Math.pow(lit, 0.85)) * lerp(1, dia ? 0.62 : 0.78, P.c) * lerp(1, 0.60, P.d) * (g.D.alc || 1); if (al) R = Math.max(R * 1.1, 12); if (bs) R *= 1.12; if (mexe) R = Math.min(R, 3); const bush = P.c > 0.5 || P.mode === 'cover' ? Math.min(1, P.bush * (1 + 0.6 * P.d)) : P.bush * 0.4; R *= 1 - 0.88 * bush * (d > 1.8 ? 1 : 0.4); let rate = 0;
    if (d < R && ang < fov) { const alto = P.pos[1] + lerp(lerp(1.62, 1.02, P.c), 0.42, P.d), meio = P.pos[1] + lerp(lerp(1.15, 0.62, P.c), 0.20, P.d); if (L.sees(e, [P.pos[0], alto, P.pos[2]]) || L.sees(e, [P.pos[0], meio, P.pos[2]])) { const k = Math.pow(1 - d / R, 0.85); rate = lerp(0.30, 3.4, k) * lerp(1, 0.42, smooth(0.45, fov, ang)) * g.D.det * (P.mode === 'dash' ? 0.75 : P.v > 3 ? 1.3 : P.v < 0.2 ? 0.75 : 1) * (this.wary ? 1.35 : 1); } }
    if (!rate && d < 1.25 && P.v > 1.0 && ang < 2.2 && P.mode === 'livre' && L.sees(e, [P.pos[0], P.pos[1] + 1, P.pos[2]])) rate = 1.6 * g.D.det;
    if (rate > 0) { this.seen = true; this.los = 0; this.det = Math.min(1.05, this.det + rate * dt); this.known = 4; } else cai(al ? 0 : 0.17);
  }
  hear(p, k) { // k: passo, luz, isca, corre
    if (!this.active || this.state === 'alerta' || this.pane > 0) return; if (this.state === 'busca') { this.stim = p.slice(); this.spts = [p.slice(), ...(this.spts || [])]; this.go(p, 2.6); return; }
    this.stim = p.slice(); if (this.state !== 'investiga') { this.state = 'curioso'; this.tm = 1.15; this.why = k; this.say(k === 'luz' ? 'luz' : 'curioso', 0.9); this.g.snd.sus(); } else this.go(p, 1.7);
  }
  alert(p, first) {
    if (!this.active || this.locked) return; const was = this.state === 'alerta'; if (!was && !first && this.g.guards.filter(h => h.active && h.state === 'alerta').length >= (this.g.D.max || 3)) { if (this.state !== 'busca') this.search(p); return; } // já tem gente demais correndo: este só procura
    this.state = 'alerta'; this.lkp = p.slice(); this.alerted = true; this.wary = 1; this.det = 1; this.path = null; this.rp = 0; if (was) return;
    this.pane = 0; this.susto = first ? 1.05 : 0.5; this.liga = 0; this.pega = 0; this.g.onAlert(this, first); if (first) this.say('alerta');
  }
  search(p) {
    if (!this.active) return; const g = this.g; this.state = 'busca'; this.det = Math.min(this.det, 0.3); this.tm = g.D.busca || 24; this.lkp = p.slice(); this.wary = 1; const r = []; for (let i = 0; i < 5; i++) { const a = g.rnd() * TAU, d = 3 + g.rnd() * 9, q = [p[0] + Math.cos(a) * d, 0, p[2] + Math.sin(a) * d]; if (L.walkable(q[0], q[2])) r.push(q); } this.spts = [p.slice(), ...r]; this.hold = 0; this.go(p, 2.9); if (g.dark || L.skyAt(this.pos[0], this.pos[2]) < 0.6) this.torchOn();
  }
  back() { this.state = 'patrulha'; this.path = null; this.arr = false; this.wait = 0; this.det = 0; if (this.hunt) { this.hunt = false; this.def.r = this.hr; this.wp = 0; } if (!this.def.t && !this.g.dark) { this.torch = false; this.lit = false; } }
  torchOn() { if (this.g.R.day || this.pane > 0) return; if (this.kind !== 2) this.torch = true; this.lit = true; }
  // o pulso trava rádio e lanterna: ele para e fica cutucando o aparelho. Correndo atrás, perde só um instante
  trava() { if (!this.active) return; const c = this.state === 'alerta'; this.pane = c ? 3.2 : 9; this.falhas++; this.lit = false; this.path = null; this.modo = 'mexe'; if (!c) { this.state = this.state === 'busca' ? 'busca' : 'patrulha'; this.det = Math.min(this.det, 0.25); } this.bark = 0; this.say('pane'); }

  // ---------- quadro ----------
  update(dt) {
    const g = this.g, P = g.P; this.bark -= dt; this.known -= dt; if (this.hide) return; if ((this.pt -= dt) <= 0) { this.sense(0.1 - this.pt); this.pt = 0.1; if (this.pane <= 0 && this.det >= 1 && this.state !== 'alerta' && !this.locked) this.alert(P.pos, true); }
    this.look = damp(this.look, this.tl, 3.2, dt); this.tl = 0; const A = this.state === 'alerta'; if (!A) this.fol = Math.min(1, this.fol + dt / 7); if (!A && this.wary) this.wary = Math.max(0.01, this.wary - dt * 0.004); let modo = ''; if (this.locked || P.pego) { this.v = damp(this.v, 0, 9, dt); if (P.pego && A) this.face(P.pos, dt, 7); return this.gesto('', dt); }
    if (this.pane > 0) { // cutucando o rádio que travou
      this.pane -= dt; this.v = damp(this.v, 0, 9, dt); if (this.det >= 1 && !A) { this.pane = 0; this.alert(P.pos, true); return; } if (this.pane <= 0) { this.lit = this.torch; this.path = null; if (!A) { this.arr = true; this.wait = 0.6; if (this.state === 'busca') this.hold = 0.6; this.say('voltou', 0.8); } } return this.gesto('mexe', dt);
    }
    if (this[this.state]) modo = this[this.state](dt, P, g) || ''; this.gesto(modo, dt);
  }
  gesto(m, dt) { if (m && m !== this.modo && this.mk < 0.05) this.modo = m; this.mk = approach(this.mk, m && m === this.modo ? 1 : 0, dt * 4.5); }

  patrulha(dt, P, g) {
    if (this.det > 0.30) { this.state = 'curioso'; this.stim = P.pos.slice(); this.tm = 1.2; this.why = 'visao'; this.say('curioso'); g.snd.sus(); return ''; } const R = this.def.r; if (this.wp >= R.length) this.wp = 0; const w = R[this.wp];
    if (this.arr) { this.v = damp(this.v, 0, w[2] ? 8 : 1, dt); if (w[3] !== undefined) this.yaw = dampAngle(this.yaw, w[3] * PI / 180, 3, dt); this.tl = this.def.fone ? 0 : Math.sin(g.time * 0.85 + this.i * 1.7) * 0.75; this.wait -= dt; if (this.wait <= 0) { if (R.length === 1) this.wait = 1e9; else { this.wp = (this.wp + 1) % R.length; this.arr = false; this.path = null; } } }
    else { if (!this.path && !this.go([w[0], 0, w[1]], this.wary ? 1.55 : 1.25)) { this.arr = true; this.wait = 1; return ''; } this.thru = !w[2]; if (this.walkTo(dt)) { this.arr = true; this.wait = this.para(w[2]); this.path = null; } this.thru = false; this.tl = Math.sin(g.time * 0.7 + this.i) * 0.5 * smooth(0.3, 1, Math.sin(g.time * 0.31 + this.i * 2)); }
    return this.def.fone ? 'mexe' : (this.papo = (this.papo || 0) - dt) > 0 ? 'radio' : '';
  }
  curioso(dt, P, g) {
    this.v = damp(this.v, 0, 9, dt); this.face(this.stim, dt, 5); this.tm -= dt; if (this.seen && this.det > 0.3) this.stim = P.pos.slice(); if (this.tm > 0) return ''; this.state = 'investiga'; this.hold = 0; this.tent = 1; this.say('investiga', 0.6); if (g.dark || this.def.t) this.torchOn(); if (!this.go(this.stim, 1.55)) { this.path = null; this.hold = 1.5; }
  }
  investiga(dt, P, g) {
    if (this.seen && this.det > 0.45) { this.v = damp(this.v, 0, 6, dt); this.face(P.pos, dt, 6); this.stim = P.pos.slice(); this.path = null; this.hold = 0; this.tent = 0; if (this.los > 0.1) return ''; }
    if (this.path) { if (this.walkTo(dt)) { this.path = null; this.hold = 3.6; } this.tl = Math.sin(g.time * 2.1 + this.i) * 0.55; return ''; }
    if (this.hold <= 0 && !this.tent && distXZ(this.pos, this.stim) > 1.2 && !this.seen) { this.tent = 1; if (!this.go(this.stim, 1.55)) this.hold = 1.5; } this.v = damp(this.v, 0, 8, dt); this.hold -= dt; this.tl = Math.sin(g.time * 1.7) * 1.05; if (this.hold <= 0 && !this.path && !this.seen) { this.say('nada', 0.85); this.back(); }
  }
  alerta(dt, P, g) { // aponta e grita, avisa pelo rádio e corre atrás até encostar
    const d = distXZ(this.pos, P.pos); if (this.seen) { this.lkp = P.pos.slice(); g.lkp = P.pos.slice(); g.lkpT = g.time; } if (this.susto > 0) { this.susto -= dt; this.v = damp(this.v, 0, 9, dt); this.face(this.lkp, dt, 9); if (this.susto <= 0 && this.radio && g.lider === this) this.liga = 1.6; return 'aponta'; }
    if (this.v > 3) { const f = this.fol; this.fol = Math.max(0, f - dt / (g.D.folego || 9)); if (f > 0.12 && this.fol <= 0.12) this.say('cansou', 0.8); } // ninguém corre para sempre
    const sp = (this.kind === 2 ? 3.4 : 4.3) * (g.D.corre || 1) * lerp(0.60, 1, smooth(0, 0.30, this.fol)); this.liga -= dt; this.rp -= dt; if (this.seen && d < 3.0) { this.path = [[P.pos[0], 0, P.pos[2]]]; this.pi = 0; this.sp = sp; } else if (this.rp <= 0 || !this.path && this.los < 0.3) { this.rp = this.seen ? 0.45 : 1.3; this.go(this.lkp, sp); } if (this.walkTo(dt)) { this.path = null; if (!this.seen) this.tl = Math.sin(g.time * 2.6 + this.i) * 1.0; }
    if (this.seen && d < ALCANCE && Math.abs(P.pos[1] - this.pos[1]) < 0.9) { this.face(P.pos, dt, 10); if ((this.pega += dt) > 0.18) g.pego(this); } else this.pega = Math.max(0, this.pega - dt * 2); if (this.los > (g.D.perde || 2.6)) { this.say('perdeu', 0.8); this.search(this.lkp); } return this.liga > 0 ? 'radio' : '';
  }
  busca(dt, P, g) {
    if (this.det > 0.42 && this.seen) { this.alert(P.pos, false); return ''; } this.tm -= dt; if (this.tm < -10) { this.back(); return ''; } if (this.path) { if (this.walkTo(dt)) { this.path = null; this.hold = 1.6 + g.rnd(); this.say('busca', 0.35); } this.tl = Math.sin(g.time * 2.4 + this.i * 2) * 0.7; return ''; }
    this.v = damp(this.v, 0, 8, dt); this.hold -= dt; this.tl = Math.sin(g.time * 1.9 + this.i) * 1.1; if (this.hold > 0) return ''; let n = this.spts && this.spts.shift(); if (!n && this.tm > 9 && this.lkp) for (let i = 0; i < 6 && !n; i++) { const a = g.rnd() * TAU, d = 4 + g.rnd() * 7, q = [this.lkp[0] + Math.cos(a) * d, 0, this.lkp[2] + Math.sin(a) * d]; if (L.walkable(q[0], q[2])) n = q; } if (n && this.tm > 0) this.go(n, 2.0); else if (this.tm <= 0 || !n) this.back();
  }

  animate(dt) {
    const a = this.actor, T = this.tp, P = this.g.P, p = this.pos; if (!this.ap || distXZ(this.ap, p) > 0.6) { this.ap = p.slice(); this.ay = this.yaw; this.ady = 0; this.dv = [0, 0]; }
    if (dt > 0) { // ao parar ele ainda desliza um passo curto em vez de travar no lugar
      const mx = (p[0] - this.ap[0]) / dt, mz = (p[2] - this.ap[2]) / dt; if (Math.hypot(mx, mz) > 0.05) this.dv = [mx, mz]; else if (!this.locked && Math.hypot(this.dv[0], this.dv[1]) > 0.06) { const k = Math.exp(-9 * dt), q = [p[0] + this.dv[0] * k * dt, p[1], p[2] + this.dv[1] * k * dt]; this.dv = [this.dv[0] * k, this.dv[1] * k]; L.pushOut(q, 0.27, p[1] + 0.4, p[1] + 1.6); if (L.groundY(q[0], q[2], p[1] + 0.3) > L.WATER - 0.05) { p[0] = q[0]; p[2] = q[2]; } } this.ap[0] = p[0]; this.ap[2] = p[2];
    }
    [this.ay, this.ady] = amolaAng(this.ay, this.ady, this.yaw, 17, dt); a.pos = p; a.yaw = this.ay; [p[1], this.sob] = amola(p[1], this.sob, L.groundY(p[0], p[2], p[1] + 0.3), 19, dt); if (this.v < 0.10) this.pv = 1; else if (this.pv) { this.pv = 0; this.ph = wrapPi(this.yaw - this.ay) >= 0 ? 0.80 : 0.30; } const o = this.ph; this.ph = (this.ph + dt / C.cycleTime(this.v, 0)) % 1; if (this.v > 0.4 && Math.floor(o * 2) !== Math.floor(this.ph * 2)) this.g.snd.step(this.pos, L.surfaceAt(this.pos[0], this.pos[2]), this.v > 2 ? 1.5 : 1);
    C.guardPose(T, { t: this.g.time + this.i * 3, ph: this.ph, v: this.v, look: this.look, torch: this.torch && this.kind !== 2 ? 1 : 0, modo: this.modo, k: this.mk, pitch: this.modo === 'aponta' ? clamp(Math.atan2(P.pos[1] + 1 - this.pos[1] - 1.4, Math.max(1, distXZ(this.pos, P.pos))), -0.5, 0.4) : 0 }); const perto = distXZ(p, this.g.cam.eye) < 26; a.apply(T, dt, perto ? L.groundY : null, { k: this.modo === 'aponta' ? 0.5 : 1, pisa: perto }); a.upload(L.groundY);
  }
  lamp(dt) { const l = this.light, on = this.active && this.lit && this.torch && this.pane <= 0; l.on = on; l.fade = approach(l.fade, on ? 1 : 0, dt * 9); if (l.fade > 0 && this.actor.info.P[8]) { const i = this.actor.info, f = qrot(i.Q[8], norm(sub(C.J.foreL, C.J.armL))), p = add(i.P[8], mul(f, 0.22)); l.p = [p[0], p[1], p[2]]; l.dir = norm([f[0], clamp(f[1], -0.45, 0.25), f[2]]); } }
}
void CHAMADO; void sat;

export class Drone {
  constructor(g) { this.g = g; this.light = { p: [0, -50, 0], dir: [0, -1, 0], r: 15, i: 2.4, ang: 0.34, soft: 0.5, col: [0.78, 0.90, 1.0], on: true, fade: 1, elec: false, shadow: true, dyn: true, vol: 2.4, kind: 'drone', size: 0.05, dia: 9 }; this.reset(); }
  reset() { Object.assign(this, { pos: [19, 5.2, 41], i: 6, det: 0, zonzo: 0, yaw: 0, sw: 0, hide: false, al: 0, known: 0 }); this.light.fade = 1; this.light.on = true; if (this.g.R && this.g.R.anel) this.g.R.anel.hide = true; }
  // de manhã o facho some no sol: um anel vermelho no chão mostra a área filmada
  anel() {
    const R = this.g.R, l = this.light; if (!R.day || this.zonzo > 0 || this.hide) { if (R.anel) R.anel.hide = true; return; } const A = R.anel || (R.anel = R.novoAnel()), d = l.dir, k = Math.tan(l.ang * 0.92) / 0.94, u = norm(cross(d, [0, 0, 1])), v = cross(u, d); let y = -0.17; const at = (e, h) => mad(l.p, e, (h - l.p[1]) / Math.min(e[1], -0.2)), c = at(d, y); y = Math.max(y, L.groundY(c[0], c[2], 1.5) + 0.06);
    A.por([[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => at(norm(add(d, add(mul(u, a * k), mul(v, b * k)))), y))); const q = this.det > 0.02 ? 1.5 + Math.sin(this.g.time * 22) * 0.9 : 1; A.tint = [1.7 * q, 0.13 * q, 0.05 * q, 1]; A.hide = false;
  }
  trava() { this.zonzo = 22; this.det = 0; this.al = 0; this.g.snd.pane(this.pos); }
  update(dt) {
    const g = this.g, l = this.light, P = g.P; this.anel(); if (this.zonzo > 0) { // travado: câmera apagada, desce e gira devagar até religar
      this.zonzo -= dt; this.det = 0; this.yaw += dt * 0.9; this.pos[1] = damp(this.pos[1], this.zonzo > 1.6 ? 3.0 + Math.sin(g.time * 2.1) * 0.12 : 5.2, 1.3, dt); l.fade = approach(l.fade, this.zonzo > 1.2 ? 0 : 0.5 + 0.5 * Math.sin(g.time * 31), dt * 9); l.on = l.fade > 0.02; if (this.zonzo <= 0) { l.on = true; g.snd.click(1500, 0.06); } return;
    }
    l.on = true; l.fade = approach(l.fade, 1, dt * 5); const w = DRONE[this.i], tx = this.al > 0 ? P.pos[0] : w[0], tz = this.al > 0 ? P.pos[2] - 3 : w[1], dx = tx - this.pos[0], dz = tz - this.pos[2], d = Math.hypot(dx, dz); if (d < 1.2 && this.al <= 0) this.i = (this.i + 1) % DRONE.length; const s = Math.min(1, 2.1 * dt / Math.max(d, 0.01)); if (d > 0.6) { this.pos[0] += dx * s; this.pos[2] += dz * s; this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 2, dt); } this.pos[1] = damp(this.pos[1], 5.2 + Math.sin(g.time * 1.3) * 0.18, 3, dt); this.sw += dt; this.al -= dt; this.known -= dt;
    const f = yawDir(this.yaw), a = Math.sin(this.sw * 0.7) * 0.42; l.p = add(this.pos, [f[0] * 0.17, -0.22, f[2] * 0.17]); let aim = norm([f[0] * 0.55 + f[2] * a, -1, f[2] * 0.55 - f[0] * a]); if (this.al > 0) aim = norm(sub(add(P.pos, [0, 0.6, 0]), l.p)); l.dir = norm(damp3(l.dir, aim, 4, dt));
    const q = sub(add(P.pos, [0, 0.8, 0]), l.p), D = len(q), on = !P.pego && !P.safe && !(P.graca > 0) && D < l.r && Math.acos(clamp(dot(mul(q, 1 / D), l.dir), -1, 1)) < l.ang * 0.92 && L.sees(l.p, add(P.pos, [0, lerp(0.9, 0.3, P.d), 0])) && P.bush < 0.5; this.det = clamp(this.det + (on ? dt * 0.95 * g.D.det : -dt * 0.35), 0, 1); if (on) this.known = 4;
    if (this.det >= 1) { this.det = 0.98; if (this.al <= 0) { this.al = 9; g.snd.spot(); g.ui.toast('O drone te viu', 1); const n = g.guards.filter(h => h.active && distXZ(h.pos, P.pos) < 30).sort((x, y) => distXZ(x.pos, P.pos) - distXZ(y.pos, P.pos)).slice(0, g.D.chama || 3); for (const h of n) h.alert(P.pos, false); } }
  }
}
