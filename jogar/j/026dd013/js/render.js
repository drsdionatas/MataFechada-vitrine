// Renderizador HDR: sombras -> reflexo planar -> cena -> AO -> volumétrico
// -> junção -> TAA -> partículas -> bloom -> ACES + color grading.
import { gl, caps, ATTR, Program, texture, rgba8, rgba16, depthTex, target, bindTarget, fresh, fullscreen, FSVS, ubo, freeTex, freeTarget } from './gl.js';
import * as S from './shaders.js';
import { defaultInstance, layoutStatic, ISTRIDE } from './mesh.js';
import { m4, mmul, minv, persp, ortho, lookAt, mirrorY, frustum, sphereIn, halton, norm, clamp, lerp, mpoint, sub, add, mul, len } from './math.js';

export const QUALITY = {
  // out: menor lado da imagem final; dpr: teto de densidade; scale: fração desenhada por quadro (o resto vem da reconstrução temporal)
  baixa: { scale: 0.54, out: 720, dpr: 1.7, mt: 4, st: 3, nl: 4, vs: 7, vd: 3, vl: 3, ao: 0, an: 5, moon: 1024, atlas: 1024, refl: 0.42, lod: 0.62, pom: 0, dens: 0.6, tex: 256, fol: 256, bl: 5, sl: 2 },
  media: { scale: 0.60, out: 960, dpr: 2.2, mt: 5, st: 4, nl: 6, vs: 9, vd: 3, vl: 4, ao: 1, an: 6, moon: 1024, atlas: 2048, refl: 0.42, lod: 0.8, pom: 0, dens: 0.8, tex: 512, fol: 512, bl: 5, sl: 2 },
  alta: { scale: 0.75, out: 1440, dpr: 2, mt: 7, st: 5, nl: 8, vs: 14, vd: 2, vl: 6, ao: 1, an: 9, moon: 2048, atlas: 2048, refl: 0.5, lod: 1.0, pom: 1, dens: 1, tex: 512, fol: 512, bl: 6, sl: 4 },
  ultra: { scale: 1.0, out: 2160, dpr: 2.6, mt: 9, st: 7, nl: 8, vs: 22, vd: 2, vl: 8, ao: 1, an: 14, moon: 2048, atlas: 4096, refl: 0.7, lod: 1.35, pom: 1, dens: 1, tex: 1024, fol: 512, bl: 6, sl: 6 },
};
const NEAR = 0.12, FAR = 900, GN = 48, GC = 4;
const LAYERS = ['ruido', 'normal', 'rugosidade', 'ao', 'sombras', 'sss', 'reflexo', 'causticas', 'rim', 'nevoa', 'bloom', 'aces', 'cor'];

// a mesma mata em dois horários; de dia as lâmpadas ficam apagadas e o que se gastava nelas vai para a sombra do sol
const HORA = {
  madrugada: { dir: [0.30, 0.66, -0.69], sol: [1, 1, 0.085, 0], fx: { vig: 0.55, grain: 0.030, ca: 0.0045 }, q: {}, env: { moon: 1.0, moonC: [0.62, 0.74, 1.0], top: [0.016, 0.022, 0.036], bot: [0.012, 0.011, 0.009], fogC: [0.0145, 0.0180, 0.0250], fog: 0.0122, fall: 0.17, base: 0, rain: 1, wet: 1, wind: 1, vol: 1.35, exp: 1.0 } },
  manha: { dir: [0.589, 0.799, 0.125], sol: [0.52, 0.60, 0.315, 0.32], fx: { vig: 0.20, grain: 0.014, ca: 0.0025 }, q: { nl: 2, st: 1, atlas: 512 }, env: { moon: 1.0, moonC: [4.05, 3.55, 2.80], top: [0.480, 0.512, 0.540], bot: [0.262, 0.208, 0.150], fogC: [0.30, 0.37, 0.44], fog: 0.0022, fall: 0.08, base: 0, rain: 0, wet: 0.05, wind: 1, vol: 1.10, exp: 1.0 } },
};
export class Renderer {
  constructor(canvas, qname) {
    this.cv = canvas; this.setQ(qname); this.on = {}; LAYERS.forEach(k => (this.on[k] = true));
    this.fd = new Float32Array(188); this.ld = new Float32Array(1024); this.uF = ubo(0, 752); this.uLt = ubo(1, 4096);
    this.static = []; this.sets = []; this.chars = []; this.decals = []; this.props = []; this.terrain = null; this.water = null; this.lights = []; this.parts = null; this.marks = [];
    this.fx = { nvg: 0, alert: 0, hidden: 0, liga: 0, focus: 0 }; this.setHora('madrugada');
    this.frame = 0; this.ring = gl.createBuffer(); this.inst = new Float32Array(16 * 24576); this.ip = 0;
    this.grid = new Uint8Array(GN * 2 * GN * 4); this.gridT = texture({ w: GN * 2, h: GN, ifmt: gl.RGBA8UI, fmt: gl.RGBA_INTEGER, type: gl.UNSIGNED_BYTE, min: gl.NEAREST, mag: gl.NEAREST });
    this.tiles = Array(16).fill(null); this.prevVP = m4(); this.reset = true; this.farT = 0; this.farC = null; this.stats = {}; this.mainOnly = false; this.sm = {};
  }
  setQ(n) { this.qname = n; const h = HORA[this.hora || 'madrugada']; this.q = { ...QUALITY[n], ...h.q }; if (h.q.nl) { this.q.moon = { baixa: 1536, media: 2048, alta: 2048, ultra: 4096 }[n]; if (n === 'media') Object.assign(this.q, { pom: 1, mt: 6, an: 8 }); } this.dyn = this.dyn || 1; }
  setHora(h) { this.hora = h; this.day = h === 'manha'; const p = HORA[h]; this.moon = norm(p.dir); this.base = p.env; this.env = { ...p.env }; this.sol = p.sol; Object.assign(this.fx, p.fx); if (this.qname) this.setQ(this.qname); this.farC = null; this.mv0s = null; }
  compile() {
    const q = this.q, D = `MTAPS=${q.mt} STAPS=${q.st} SRAD=${q.atlas >= 4096 ? '0.00075' : '0.0012'} NLOC=${q.nl} NEAR=${NEAR} FAR=${FAR.toFixed(1)} VSTEPS=${q.vs} VLOC=${q.vl} VMAX=46.0 AON=${q.an}` + (q.pom ? ' POM' : '') + (this.qname === 'baixa' ? '' : ' FINA') + (this.day ? ' DAY' : ''), R = D.replace(/MTAPS=\d+/, 'MTAPS=1').replace(/STAPS=\d+/, 'STAPS=1').replace(/NLOC=\d+/, 'NLOC=4') + ' REFL';
    const P = (n, v, f, d = D) => new Program(n, v, f, d);
    this.p = { st: P('static', S.VS_STATIC, S.FS_STATIC), fo: P('folha', S.VS_FOL, S.FS_FOL, D + ' PRE'), prs: P('pre', S.VS_STATIC, S.FS_SHS), prf: P('preF', S.VS_FOL, S.FS_FPRE), prt: P('preT', S.VS_TER, S.FS_SHS), prk: P('preC', S.VS_SKIN, S.FS_SHS), te: P('terreno', S.VS_TER, S.FS_TER), wa: P('agua', S.VS_WAT, S.FS_WAT), sk: P('pele', S.VS_SKIN, S.FS_SKIN), de: P('letreiro', S.VS_DEC, S.FS_DEC), sy: P('ceu', FSVS.replace('0.0,1.0', '1.0,1.0'), S.FS_SKY),
      str: P('staticR', S.VS_STATIC, S.FS_STATIC, R), for: P('folhaR', S.VS_FOL, S.FS_FOL, R), skr: P('peleR', S.VS_SKIN, S.FS_SKIN, R), der: P('letreiroR', S.VS_DEC, S.FS_DEC, R),
      ss: P('sombra', S.VS_SHS, S.FS_SHS), sf: P('sombraF', S.VS_SHF, S.FS_SHF), sc: P('sombraC', S.VS_SKIN, S.FS_SHS, D + ' SHADOW'),
      ao: P('ao', FSVS, S.FS_AO), aob: P('aob', FSVS, S.FS_AOB), vo: P('vol', FSVS, S.FS_VOL), vob: P('volb', FSVS, S.FS_VOLB), co: P('comb', FSVS, S.FS_COMB), ta: P('taa', FSVS, S.FS_TAA), dn: P('down', FSVS, S.FS_DOWN), up: P('up', FSVS, S.FS_UP), ad: P('adapt', FSVS, S.FS_ADAPT), fi: P('final', FSVS, S.FS_FINAL), pa: P('part', S.VS_PART, S.FS_PART), ma: P('mark', S.VS_MARK, S.FS_MARK) };
    return Object.values(this.p);
  }
  initShadows() {
    const q = this.q, dt = (s, w) => depthTex(s, w, { min: gl.LINEAR, mag: gl.LINEAR, cmp: true }); for (const k of ['sh0', 'sh1', 'atl']) if (this[k]) { freeTarget(this[k + 'F']); freeTex(this[k]); }
    this.sh0 = dt(q.moon, q.moon); this.sh0F = target([], this.sh0); this.sh1 = dt(q.moon, q.moon); this.sh1F = target([], this.sh1); this.atl = dt(q.atlas, q.atlas); this.atlF = target([], this.atl); this.tiles.fill(null); this.farC = null;
    for (const f of [this.sh0F, this.sh1F, this.atlF]) { bindTarget(f); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); }
  }
  resize(cssW, cssH, force) {
    const q = this.q, dpr = Math.min(window.devicePixelRatio || 1, q.dpr), k0 = Math.min(1, q.out / (Math.min(cssW, cssH) * dpr)); const cw = Math.max(200, Math.round(cssW * dpr * k0)), ch = Math.max(160, Math.round(cssH * dpr * k0));
    const k = Math.min(1, q.scale * this.dyn); const w = Math.max(160, Math.round(cw * k / 2) * 2), h = Math.max(120, Math.round(ch * k / 2) * 2); if (!force && this.w === w && this.h === h && this.cw === cw && this.ch === ch) return;
    if (this.cv.width !== cw || this.cv.height !== ch) { this.cv.width = cw; this.cv.height = ch; } this.cw = cw; this.ch = ch; this.w = w; this.h = h; for (const t of this.rt || []) { freeTarget(t); t.colors.forEach(freeTex); t.depth && freeTex(t.depth); }
    const C = (a, b, o) => target([rgba16(a, b, o)]), hw = w >> 1, hh = h >> 1, vw = Math.ceil(w / q.vd), vh = Math.ceil(h / q.vd), rw = Math.max(96, Math.round(w * q.refl)), rh = Math.max(96, Math.round(h * q.refl));
    this.hdr = target([rgba16(w, h)], depthTex(w, h)); this.ref = target([rgba16(rw, rh)], depthTex(rw, rh)); const R8 = (a, b) => target([rgba16(a, b)]); this.ao = [R8(hw, hh), R8(hw, hh)]; this.vol = [C(vw, vh), C(vw, vh)]; this.cmb = C(w, h, { min: gl.NEAREST, mag: gl.NEAREST }); this.his = [C(cw, ch), C(cw, ch)]; this.wrk = C(cw, ch); this.blm = []; let a = cw, b = ch; this.mip = Math.log2(w / cw) - 0.30; for (let i = 0; i < q.bl; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.blm.push(C(a, b)); } this.adp = [C(1, 1, { min: gl.NEAREST, mag: gl.NEAREST }), C(1, 1, { min: gl.NEAREST, mag: gl.NEAREST })]; for (const x of this.adp) { bindTarget(x); gl.clearColor(0.05, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
    this.rt = [this.hdr, this.ref, ...this.ao, ...this.vol, this.cmb, ...this.his, this.wrk, ...this.blm, ...this.adp]; this.reset = true;
  }
  addMesh(m, o = {}) { const b = { m, shadow: true, reflect: true, tint: [1, 1, 1, 1], ...o }; this.static.push(b); return b; }

  // ---------- blocos de uniformes ----------
  setFrame(vp, vpn, view, eye, w, h, refl, clipY) {
    const f = this.fd, e = this.env, o = this.on; f.set(vp, 0); f.set(vpn, 16); f.set(this.prevVP, 32); f.set(minv(vp), 48); f.set(view, 64); f.set(this.mv0, 80); f.set(this.mv1, 96);
    f.set([eye[0], eye[1], eye[2], this.time], 112); f.set([w, h, 1 / w, 1 / h], 116); f.set([this.jx, this.jy, refl ? 0 : this.mip, 0], 120); f.set([...this.moon, e.moon], 124); f.set([...e.moonC, e.rain], 128); f.set([...e.top, e.wet], 132); f.set([...e.bot, this.waterY], 136); f.set([e.fog, e.fall, e.base, 0.4], 140); f.set([...e.fogC, e.vol], 144); const n = this.q.moon; f.set([(n > 1500 ? 3.2 : 2.0) / n, (n > 1500 ? 2.4 : 1.6) / n, 0.0009, 0.0016], 148);
    f.set([0.83, 0.55, e.wind, this.time], 152); f.set([this.gx, this.gz, 1 / GC, GN], 156); f.set([this.map.x0, this.map.z0, 1 / this.map.size, 0], 160); f.set([o.normal ? 1 : 0, o.rugosidade ? 1 : 0, (o.sombras ? 1 : -1) * (o.ao ? 1 : 0.1), o.sss ? 1 : 0], 164); f.set([o.causticas ? 1 : 0, o.rim ? 1 : 0, !refl && this.refOn ? 1 : 0, o.ruido ? 1 : 0], 168); f.set([this.frame % 1024, refl ? 1 : 0, this.fx.nvg, 0], 172); f.set([...(this.player || [0, 0, 0]), this.verH || 0], 176); f.set([clipY, this.planeY, 0, 0], 180); f.set(this.sol, 184); this.uF.set(f);
  }
  bindCommon(p) { p.tex('uGridT', this.gridT).tex('uAtlas', this.atl).tex('uSh0', this.sh0).tex('uSh1', this.sh1).tex('uSkyV', this.tx.sky).tex('uNoise', this.tx.noise).tex('uHgt', this.tx.hgt).tex('uCaus', this.tx.caus).tex('uAlb', this.tx.mat.alb).tex('uNrm', this.tx.mat.nrm).tex('uDet', this.tx.det).tex('uRefl', this.refl0 ? this.tx.black : this.ref.tex); return p; }

  // ---------- luzes ----------
  updateLights(focus) {
    const L = this.lights, d = this.ld, g = this.grid; g.fill(255); this.gx = this.map.x0; this.gz = this.map.z0; const act = []; for (const l of L) { l.idx = -1; if (l.on && l.fade > 0.002 || l.fade > 0.002) { const dx = l.p[0] - focus[0], dz = l.p[2] - focus[2]; l.d2 = dx * dx + dz * dz; act.push(l); } } act.sort((a, b) => a.d2 - b.d2); if (act.length > 48) act.length = 48;
    // azulejos do atlas: ficam com as luzes mais próximas, sem trocar à toa
    const want = act.filter(l => l.shadow && l.d2 < 48 * 48).slice(0, 16); for (let i = 0; i < 16; i++) if (this.tiles[i] && !want.includes(this.tiles[i].l)) this.tiles[i] = null; for (const l of want) { if (this.tiles.some(t => t && t.l === l)) continue; const k = this.tiles.indexOf(null); if (k >= 0) this.tiles[k] = { l, dirty: true, age: 999 }; }
    const cnt = this._cnt || (this._cnt = new Uint8Array(GN * GN)); cnt.fill(0); const ord = act.slice().sort((a, b) => b.i * b.r - a.i * a.r);
    act.forEach((l, i) => { l.idx = i; const fl = l.fade * (l.flick ? 0.82 + 0.18 * Math.sin(this.time * 11 + l.p[0]) * Math.sin(this.time * 7.3 + 1) : 1), k = l.i * 17.0 * fl * (this.day ? l.dia || 1 : 1), o = i * 16, t = this.tiles.findIndex(t => t && t.l === l); d[o] = l.p[0]; d[o + 1] = l.p[1]; d[o + 2] = l.p[2]; d[o + 3] = 1 / (l.r * l.r); d[o + 4] = l.col[0] * k; d[o + 5] = l.col[1] * k; d[o + 6] = l.col[2] * k; d[o + 7] = l.point ? 0.05 : 0.055; d[o + 8] = l.dir[0]; d[o + 9] = l.dir[1]; d[o + 10] = l.dir[2]; d[o + 11] = t; const c = Math.cos(l.ang); d[o + 12] = l.point ? -2 : c; d[o + 13] = l.point ? -1.9 : Math.cos(l.ang * (1 - l.soft)); d[o + 14] = l.size || 0.10; d[o + 15] = l.point ? 0.6 : Math.min(3.5, l.r * 0.32); });
    for (const l of ord) { const i = l.idx, r = l.r, a = clamp(Math.floor((l.p[0] - r - this.gx) / GC), 0, GN - 1), b = clamp(Math.floor((l.p[0] + r - this.gx) / GC), 0, GN - 1), c = clamp(Math.floor((l.p[2] - r - this.gz) / GC), 0, GN - 1), e = clamp(Math.floor((l.p[2] + r - this.gz) / GC), 0, GN - 1); for (let z = c; z <= e; z++) for (let x = a; x <= b; x++) { const cx = clamp(l.p[0], this.gx + x * GC, this.gx + x * GC + GC), cz = clamp(l.p[2], this.gz + z * GC, this.gz + z * GC + GC), dx = cx - l.p[0], dz = cz - l.p[2]; if (dx * dx + dz * dz > r * r) continue; const q = z * GN + x; if (cnt[q] >= 8) continue; g[q * 8 + cnt[q]++] = i; } }
    gl.bindTexture(gl.TEXTURE_2D, this.gridT.id); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, GN * 2, GN, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, g);
    for (let i = 0; i < 16; i++) { const t = this.tiles[i]; if (!t) continue; const l = t.l, key = l.p.concat(l.dir).join(); if (key !== t.key) { t.key = key; t.dirty = true; const fov = Math.min(2.62, l.ang * 2.06), up = Math.abs(l.dir[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]; const v = lookAt(l.p, add(l.p, l.dir), up), pr = persp(fov, 1, l.near || 0.18, l.r + 0.5); t.vp = mmul(pr, v); t.fr = frustum(t.vp); const s = 0.125, tx = (i & 3) * 0.25 + s, ty = (i >> 2) * 0.25 + s; const bi = new Float32Array([s, 0, 0, 0, 0, s, 0, 0, 0, 0, 0.5, 0, tx, ty, 0.5, 1]); t.m = mmul(bi, t.vp); } d.set(t.m, 768 + i * 16); }
    this.uLt.set(d); this.act = act;
  }

  // ---------- instâncias ----------
  // Primeiro escolhe o que cada passe desenha, depois sobe tudo de uma vez, só então desenha.
  // GPU de celular trabalha por blocos: enviar dados no meio de um passe faria ela recarregar a imagem inteira.
  // kind: 'solid' | 'fol'; pass: 0 principal, 1 reflexo, 2 sombra. Devolve [conjunto, nível, início, quantos, ...]
  cull(kind, fr, eye, pass, maxR = 1e9, c = null, cache = null) {
    const q = this.q.lod, out = [], cnt = [0, 0, 0, 0], ids = this._ids || (this._ids = [0, 1, 2, 3].map(() => new Int32Array(12000)));
    for (const s of this.sets) {
      if ((kind === 'fol') !== s.foliage || (pass === 1 && !s.reflect) || (pass === 2 && !s.shadow)) continue; const NL = s.lods.length, P = s.pos, md = Math.min(s.maxDist * q, maxR); cnt.fill(0); let list = null; if (cache) { list = cache.get(s); if (!list) { list = []; for (let i = 0; i < s.n; i++) if (sphereIn(fr, P[i * 4], P[i * 4 + 1], P[i * 4 + 2], P[i * 4 + 3])) list.push(i); cache.set(s, list); } }
      const N = list ? list.length : s.n; for (let a = 0; a < N; a++) { const i = list ? list[a] : a, k = i * 4, x = P[k], y = P[k + 1], z = P[k + 2], r = P[k + 3], dx = x - eye[0], dy = y - eye[1], dz = z - eye[2], d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d - r > md) continue; if (c) { const ex = x - c[0], ez = z - c[2]; if (ex * ex + ez * ez > (c[3] + r) ** 2) continue; } if (!list && !sphereIn(fr, x, y, z, r)) continue; let l = 0; const dd = pass ? d * (pass === 2 ? (maxR > 1e8 ? 2.6 : 1.4) : 1.7) : d; while (l < NL - 1 && dd > s.lods[l].dist * q) l++; if (s.lods[l].mesh) ids[l][cnt[l]++] = i; }
      for (let l = 0; l < NL; l++) { const n = cnt[l]; if (!n) continue; if ((this.ip + n) * 16 > this.inst.length) { const b = new Float32Array(this.inst.length * 2); b.set(this.inst); this.inst = b; } const D = this.inst, S = s.data, I = ids[l]; let o = this.ip * 16; for (let a = 0; a < n; a++) { let u = I[a] * 16; for (let k = 0; k < 16; k++) D[o++] = S[u++]; } out.push(s, l, this.ip, n); this.ip += n; }
    }
    return out;
  }
  flush() { gl.bindBuffer(gl.ARRAY_BUFFER, this.ring); const n = this.ip * 16, sz = Math.max(1, Math.ceil(n * 4 / 262144)) * 262144; gl.bufferData(gl.ARRAY_BUFFER, sz, gl.DYNAMIC_DRAW); if (n) gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.inst, 0, n); if (this.parts && this.parts.n) this.parts.up(); }
  drawInst(mesh, first, n) {
    if (!mesh.ivao) { mesh.ivao = gl.createVertexArray(); gl.bindVertexArray(mesh.ivao); gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vb); layoutStatic(); for (let i = 5; i < 9; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); } gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ib); }
    gl.bindVertexArray(mesh.ivao); gl.bindBuffer(gl.ARRAY_BUFFER, this.ring); const o = first * ISTRIDE; for (let i = 0; i < 4; i++) gl.vertexAttribPointer(5 + i, 4, gl.FLOAT, false, ISTRIDE, o + i * 16); gl.drawElementsInstanced(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0, n); this.stats.dc++; this.stats.tri += mesh.count / 3 * n;
  }
  drawList(kind, rec, prog) { for (let i = 0; i < rec.length; i += 4) { const s = rec[i], L = s.lods[rec[i + 1]]; if (!!L.alt !== !!this._alt) { this._alt = !!L.alt; prog.tex('uFol', L.alt ? this.tx.imp.col : this.tx.fol.col).tex('uFon', L.alt ? this.tx.imp.nrm : this.tx.fol.nrm); } if (kind === 'fol') prog.f4('uTint', 1, s.push ? 1 : 0, 1, s.sway ?? 1); this.drawInst(L.mesh, rec[i + 2], rec[i + 3]); } }
  drawStatic(fr, pass, prog, c) {
    defaultInstance(); for (const b of this.static) { const m = b.longe ? b.lo : b.m; if (b.hide || (pass === 1 && !b.reflect) || (pass === 2 && !b.shadow)) continue; if (!sphereIn(fr, m.c[0], m.c[1], m.c[2], m.r)) continue; if (c) { const dx = Math.max(m.min[0] - c[0], 0, c[0] - m.max[0]), dz = Math.max(m.min[2] - c[2], 0, c[2] - m.max[2]); if (dx * dx + dz * dz > c[3] * c[3]) continue; } if (pass !== 2) prog.f4('uTint', ...b.tint); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0); this.stats.dc++; this.stats.tri += m.count / 3; }
    for (const p of this.props) { if (p.hide || (pass === 1 && p.noref) || (pass === 2 && p.noshadow)) continue; const M = p.m, m = pass && p.lo ? p.lo : p.mesh, w = mpoint(M, m.c); if (!sphereIn(fr, w[0], w[1], w[2], m.r * (p.sc || 1))) continue; for (let r = 0; r < 3; r++) gl.vertexAttrib4f(5 + r, M[r], M[4 + r], M[8 + r], M[12 + r]); gl.vertexAttrib4f(8, 1, 1, 1, 0); if (pass !== 2) prog.f4('uTint', ...(p.tint || [1, 1, 1, 1])); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0); this.stats.dc++; this.stats.tri += m.count / 3; } defaultInstance();
  }
  drawChars(fr, pass, prog, c) { for (const k of this.chars) { if (k.hide || k.dist > (pass ? 46 : 68) || (pass === 0 && k.close)) continue; const p = k.pos; if (!sphereIn(fr, p[0], p[1] + 0.9, p[2], 1.4)) continue; if (c && Math.hypot(p[0] - c[0], p[2] - c[2]) > c[3] + 1.2) continue; k.ubo.bind(); if (pass !== 2) k.patches && prog.fv('uDc', k.patches); if (pass !== 2) prog.f4('uTint', ...(k.tint || [1, 1, 1, 0])).f1('uFlag', k.flag).f1('uGhost', 0).f1('uXray', 0); const m = k.mesh, q = this.q.lod, [of, n] = m.lods[pass === 0 && k.dist < 9 * q ? 0 : pass !== 2 && k.dist < 26 * q ? 1 : 2]; if (pass !== 2) { prog.f1('uTx', m.pa ? m.esc : 0); prog.tex('uPA', m.pa || this.tx.black).tex('uPB', m.pb || this.tx.black); } gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, of); this.stats.dc++; this.stats.tri += n / 3; } }

  // ---------- sombras ----------
  planDepth(M, fr, eye, maxR, c, chars, cache) { return { M, fr, c, chars, so: this.cull('solid', fr, eye, 2, maxR, c, cache), fo: this.cull('fol', fr, eye, 2, maxR, c, cache) }; }
  depthPass(d) { const a = this.p.ss.use(); a.m4('uM', d.M); this._alt = false; this.drawList('solid', d.so, a); this.drawStatic(d.fr, 2, a, d.c); gl.disable(gl.CULL_FACE); const b = this.p.sf.use(); b.m4('uM', d.M).tex('uFol', this.tx.fol.col); this._alt = false; this.drawList('fol', d.fo, b); if (d.chars) { const k = this.p.sc.use(); k.m4('uM', d.M); this.drawChars(d.fr, 2, k, d.c); } }
  moonMat(c, R, n) { const d = this.moon, e = add(c, mul(d, 70)), v = lookAt(e, c, [0, 0, 1]), p = ortho(-R, R, -R, R, 1, 150); const o = mpoint(v, [0, 0, 0]), t = 2 * R / n; v[12] -= ((o[0] % t) + t) % t; v[13] -= ((o[1] % t) + t) % t; const vp = mmul(p, v), b = new Float32Array([0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, 0.5, 0.5, 0.5, 1]); return [vp, mmul(b, vp)]; }
  planShadows(cam) {
    const q = this.q, f = add(cam.focus, mul([cam.fwd[0], 0, cam.fwd[2]], 5)), J = [];
    if (!this.farC || Math.hypot(f[0] - this.farC[0], f[2] - this.farC[2]) > 9) { this.farC = f.slice(); this.farM = this.moonMat(f, 62, q.moon); J.push([this.sh1F, this.planDepth(this.farM[0], frustum(this.farM[0]), f, 1e9, null, false)]); }
    const n = this.moonMat(f, 15, q.moon); this.nearM = n; if (!this.lowShadow || this.frame % 2 === 0 || !this.mv0s) { this.mv0s = n; J.push([this.sh0F, this.planDepth(n[0], frustum(n[0]), f, 60, null, true)]); }
    this.mv0 = this.mv0s[1]; this.mv1 = this.farM[1]; return J;
  }
  planAtlas() {
    const q = this.q, job = []; this.tiles.forEach((t, i) => { if (!t) return; t.age++; const l = t.l, mv = this.chars.some(k => !k.hide && Math.hypot(k.pos[0] - l.p[0], k.pos[2] - l.p[2]) < l.r * 0.9 + 0.5); const w = t.dirty ? 1000 : mv || t.mv ? (l.dyn ? 60 : 20) + t.age * 4 - Math.sqrt(l.d2) : 0; if (w > 0) job.push([w, t, i, mv]); }); job.sort((a, b) => b[0] - a[0]);
    return job.slice(0, this.warm ? 16 : q.sl).map(([, t, i, mv]) => { const l = t.l; let ch = null; if (!l.dyn) ch = l.cache || (l.cache = new Map()); t.dirty = false; t.age = 0; t.mv = mv; return [i, this.planDepth(t.vp, t.fr, l.p, l.r + 2, [l.p[0], 0, l.p[2], l.r], true, ch)]; });
  }
  drawShadows(moon, spots) {
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LESS); gl.disable(gl.BLEND); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 2.5); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.clearDepth(1);
    for (const [t, d] of moon) { bindTarget(t); gl.clear(gl.DEPTH_BUFFER_BIT); this.depthPass(d); }
    if (spots.length) { const ts = this.q.atlas >> 2; gl.enable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, this.atlF.id); for (const [i, d] of spots) { const x = (i & 3) * ts, y = (i >> 2) * ts; gl.viewport(x, y, ts, ts); gl.scissor(x, y, ts, ts); gl.clear(gl.DEPTH_BUFFER_BIT); this.depthPass(d); } gl.disable(gl.SCISSOR_TEST); } gl.disable(gl.POLYGON_OFFSET_FILL);
  }

  // anel tracejado que mostra no chão o que a câmera do drone enxerga
  novoAnel() {
    const n = 256, o = new Uint8Array(n * n * 4), st = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + 0.5) / n * 2 - 1, y = (j + 0.5) / n * 2 - 1, r = Math.hypot(x, y), t = (Math.atan2(y, x) / 6.28318 + 1) * 26 % 1, v = st(0.895, 0.915, r) * (1 - st(0.965, 0.985, r)) * (t < 0.70 ? 1 : 0.12); o[(j * n + i) * 4 + 3] = 255 * Math.max(v, 0.055 * (1 - st(0.90, 0.92, r))); }
    const tex = rgba8(n, n, o, { mips: true }); gl.bindTexture(gl.TEXTURE_2D, tex.id); gl.generateMipmap(gl.TEXTURE_2D); const vb = gl.createBuffer(), vao = gl.createVertexArray(), V = new Float32Array(20); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, 80, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); const u = ATTR.indexOf('aUV'); gl.enableVertexAttribArray(u); gl.vertexAttribPointer(u, 2, gl.FLOAT, false, 20, 12); gl.bindVertexArray(null);
    return { vao, tex, tint: [1, 0, 0, 0], hide: true, por: pts => { pts.forEach((p, i) => V.set([p[0], p[1], p[2], i & 1, i >> 1], i * 5)); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, V); } };
  }
  // Sol que chega ao chão, medido uma vez na própria sombra das árvores e telhados: a mancha de sol que
  // o jogador vê é a mesma que o denuncia. Devolve uma grade com a luz na altura agachada e em pé.
  mapaSol(alt) {
    const T = this.map, N = 256, c = T.size / N, H = new Float32Array(N * N), n = 2048, cx = T.x0 + T.size / 2, cz = T.z0 + T.size / 2, R = T.size * 0.54; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = alt(T.x0 + (i + 0.5) * c, T.z0 + (j + 0.5) * c);
    const d = depthTex(n, n, { min: gl.LINEAR, mag: gl.LINEAR, cmp: true }), F = target([], d), hT = texture({ w: N, h: N, ifmt: gl.R32F, fmt: gl.RED, type: gl.FLOAT, data: H, min: gl.NEAREST, mag: gl.NEAREST }), cor = rgba8(N, N, null), O = target([cor]), M = this.moonMat([cx, 0, cz], R, n), lod = this.q.lod;
    this.ip = 0; this.q.lod = 40; const rec = this.planDepth(M[0], frustum(M[0]), [cx, 0, cz], 1e9, null, false); this.q.lod = lod; this.flush(); this.drawShadows([[F, rec]], []);
    const p = new Program('mapaSol', FSVS, `in vec2 vUV; out vec4 o; uniform sampler2DShadow uS; uniform sampler2D uH; uniform mat4 uM; uniform vec3 uT; uniform float uR; float s(vec3 P){ vec3 q=(uM*vec4(P,1.0)).xyz; float v=0.0; for(int i=0;i<20;i++){ float a=float(i)*2.39996,r=sqrt((float(i)+0.5)/20.0)*uR; v+=texture(uS,vec3(q.xy+vec2(cos(a),sin(a))*r,q.z-0.0012)); } return v/20.0; } void main(){ float h=texture(uH,vUV).x; vec3 P=vec3(uT.x+vUV.x*uT.z,h,uT.y+vUV.y*uT.z); o=vec4(s(P+vec3(0.0,0.62,0.0)),s(P+vec3(0.0,1.18,0.0)),0.0,1.0); }`);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); bindTarget(O); p.use().tex('uS', d).tex('uH', hT).m4('uM', M[1]).f3('uT', [T.x0, T.z0, T.size]).f1('uR', 0.36 / (2 * R)); fullscreen(); const px = new Uint8Array(N * N * 4); gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px);
    freeTarget(F); freeTarget(O); freeTex(d); freeTex(hT); freeTex(cor); p.del && p.del(); this.farC = null; this.mv0s = null; return { n: N, c, x0: T.x0, z0: T.z0, px };
  }

  // ---------- quadro ----------
  prepass(fr, rec) { // só profundidade: folha recortada e tudo que tapa a vista
    const p = this.p; gl.colorMask(false, false, false, false); gl.depthFunc(gl.LESS); this.drawChars(fr, 0, p.prk.use()); const s = p.prs.use(); this.drawStatic(fr, 0, s); this._alt = false; this.drawList('solid', rec.so, s); p.prt.use(); this.drawTerrain(fr); gl.disable(gl.CULL_FACE); const f = p.prf.use().tex('uFol', this.tx.fol.col); this._alt = false; this.drawList('fol', rec.fo, f); gl.enable(gl.CULL_FACE); gl.colorMask(true, true, true, true); gl.depthMask(false); gl.depthFunc(gl.EQUAL);
  }
  drawTerrain(fr) { const eye = this.eyeP; for (const c of this.terrain.chunks) { if (!sphereIn(fr, c.c[0], c.c[1], c.c[2], c.r)) continue; const d = Math.hypot(c.c[0] - eye[0], c.c[2] - eye[2]), lo = d > 52 * this.q.lod ? 1 : 0; gl.bindVertexArray(lo ? c.vao1 : c.vao0); gl.drawElements(gl.TRIANGLES, lo ? this.terrain.n1 : this.terrain.n0, gl.UNSIGNED_SHORT, 0); this.stats.dc++; this.stats.tri += (lo ? this.terrain.n1 : this.terrain.n0) / 3; } }
  planScene(pass, fr, eye) { return { so: this.cull('solid', fr, eye, pass, pass ? 70 : 1e9), fo: this.cull('fol', fr, eye, pass, pass ? 90 : 1e9) }; }
  scene(pass, fr, eye, rec) {
    const R = pass === 1, p = this.p; gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    if (!R) { this.eyeP = eye; this.prepass(fr, rec); }
    const K = this.bindCommon((R ? p.skr : p.sk).use()).tex('uDec', this.tx.dec); this.drawChars(fr, pass, K);
    const s = this.bindCommon((R ? p.str : p.st).use()); this.drawStatic(fr, pass, s); this._alt = false; this.drawList('solid', rec.so, s);
    if (!R) { this.bindCommon(p.te.use()).tex('uSpl', this.tx.spl).tex('uEnv', this.tx.env); this.drawTerrain(fr); }
    gl.depthFunc(gl.LEQUAL); gl.depthMask(true); /* letra solta no ar precisa gravar profundidade, senão o céu passa por cima */ const d = this.bindCommon((R ? p.der : p.de).use()).tex('uDec', this.tx.dec); defaultInstance(); for (const b of this.decals) { if (!sphereIn(fr, b.c[0], b.c[1], b.c[2], b.r)) continue; gl.bindVertexArray(b.vao); gl.drawElements(gl.TRIANGLES, b.count, gl.UNSIGNED_INT, 0); } void d; gl.depthMask(R);
    gl.disable(gl.CULL_FACE); if (!R) gl.depthFunc(gl.EQUAL); const f = this.bindCommon((R ? p.for : p.fo).use()).tex('uFol', this.tx.fol.col).tex('uFon', this.tx.fol.nrm); this._alt = false; this.drawList('fol', rec.fo, f); gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false); const y = p.sy.use().tex('uNoise', this.tx.noise); void y; fullscreen(); gl.depthMask(true);
  }
  render(cam, dt) {
    if (!this.w) return; const q = this.q, o = this.on; this.time = (this.time || 0) + dt; this.frame++; this.stats = { dc: 0, tri: 0 }; const w = this.w, h = this.h, asp = w / h; const i = this.frame % Math.max(8, Math.min(32, Math.round(8 * (this.cw / w) ** 2))) + 1; this.jx = (halton(i, 2) - 0.5) * 2 / w; this.jy = (halton(i, 3) - 0.5) * 2 / h; if (this.still) this.jx = this.jy = 0;
    const V = lookAt(cam.eye, cam.at, cam.up || [0, 1, 0]), P = persp(cam.fov, asp, NEAR, FAR), VPn = mmul(P, V), Pj = P.slice(); Pj[8] += this.jx; Pj[9] += this.jy; const VP = mmul(Pj, V), fr = frustum(VPn); cam.fwd = norm(sub(cam.at, cam.eye)); cam.vp = VPn; if (this.reset) this.prevVP.set(VPn);
    for (const k of this.chars) k.dist = Math.hypot(k.pos[0] - cam.eye[0], k.pos[1] - cam.eye[1], k.pos[2] - cam.eye[2]);
    const I = m4(); this.mv0 = this.mv0 || I; this.mv1 = this.mv1 || I; this.planeY = cam.plane ?? this.waterY; this.refOn = o.reflexo; this.updateLights(cam.focus);
    // planejamento: tudo que será desenhado sobe num envio só
    for (const b of this.static) if (b.lo) { const e = cam.eye, c = b.m.c, d = Math.hypot(e[0] - c[0], e[1] - c[1], e[2] - c[2]) - b.m.r; b.longe = d > (b.longe ? b.lim - 1 : b.lim); }
    for (const p of this.props) if (p.lods) { const d = Math.hypot(p.m[12] - cam.eye[0], p.m[14] - cam.eye[2]); p.mesh = p.lods[d < 6 ? 2 : d < 15 ? 1 : 0]; }
    this.ip = 0; const moon = o.sombras ? this.planShadows(cam) : [], spots = o.sombras ? this.planAtlas() : [], doR = this.refOn && (!this.lowRefl || this.frame % 2 === 0); let RP, ee, fR, recR; if (doR) { const hy = this.planeY; RP = mmul(VPn, mirrorY(hy)); ee = [cam.eye[0], 2 * hy - cam.eye[1], cam.eye[2]]; fR = frustum(RP); recR = this.planScene(1, fR, ee); } const recM = this.planScene(0, fr, cam.eye); this.flush();
    this.setFrame(VP, VPn, V, cam.eye, w, h, false, -99); this.drawShadows(moon, spots);
    // [7] reflexo planar
    this.refl0 = true; if (doR) { this.setFrame(RP, RP, V, ee, this.ref.w, this.ref.h, true, this.planeY + 0.02); bindTarget(this.ref); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.frontFace(gl.CW); this.scene(1, fR, ee, recR); gl.frontFace(gl.CCW); gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]); } this.refl0 = false;
    this.setFrame(VP, VPn, V, cam.eye, w, h, false, -99);
    bindTarget(this.hdr); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); this.scene(0, fr, cam.eye, recM);
    // água por cima, com transparência pré-multiplicada
    if (this.water) { this.bindCommon(this.p.wa.use()).tex('uWN', this.tx.wn).tex('uFol', this.tx.fol.col).fv('uBo', this.boias || (this.boias = new Float32Array(40))); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.bindVertexArray(this.water.vao); gl.drawElements(gl.TRIANGLES, this.water.count, gl.UNSIGNED_INT, 0); gl.disable(gl.BLEND); }
    // fantasma da última posição vista e contornos do sonar
    if (this.ghosts && this.ghosts.length) { const k = this.bindCommon(this.p.sk.use()).tex('uDec', this.tx.dec).tex('uPA', this.tx.black).tex('uPB', this.tx.black).f1('uTx', 0); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); gl.depthMask(false); for (const g of this.ghosts) { g.ubo.bind(); k.f1('uFlag', 1).f1('uGhost', g.xray ? 0 : g.a).f1('uXray', g.xray ? g.a : 0).f4('uTint', ...(g.tint || [1, 1, 1, 1])); if (g.xray) gl.disable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); const [of, n] = g.mesh.lods[1]; gl.bindVertexArray(g.mesh.vao); gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, of); gl.enable(gl.DEPTH_TEST); } gl.depthMask(true); gl.disable(gl.BLEND); }
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); const D = this.hdr.depth, ty = Math.tan(cam.fov / 2), aoOn = q.ao && o.ao, vOn = o.nevoa;
    if (aoOn) { fresh(this.ao[0]); this.p.ao.use().tex('uD', D).f4('uK', ty * asp, ty, 0.62, 0); fullscreen(); for (const [a, b, x, y] of [[0, 1, 1, 0], [1, 0, 0, 1]]) { fresh(this.ao[b]); this.p.aob.use().tex('uA', this.ao[a].tex).f2('uS', x / this.ao[0].w, y / this.ao[0].h); fullscreen(); } }
    if (vOn) { fresh(this.vol[0]); this.bindCommon(this.p.vo.use()).tex('uD', D); fullscreen(); for (const [a, b, x, y] of [[0, 1, 1, 0], [1, 0, 0, 1]]) { fresh(this.vol[b]); this.p.vob.use().tex('uA', this.vol[a].tex).tex('uD', D).f2('uS', x / this.vol[0].w, y / this.vol[0].h); fullscreen(); } }
    fresh(this.cmb); this.p.co.use().tex('uC', this.hdr.tex).tex('uA', this.ao[0].tex).tex('uVl', this.vol[0].tex).tex('uD', D).f2('uOn', aoOn ? 1 : 0, vOn ? 1 : 0); fullscreen();
    const cur = this.frame & 1, H = this.his[cur]; fresh(H); const pd = cam.pdelta || [0, 0, 0]; this.p.ta.use().tex('uC', this.cmb.tex).tex('uH', this.his[cur ^ 1].tex).tex('uD', D).f4('uPd', pd[0], pd[1], pd[2], 0).f4('uOut', this.cw, this.ch, 1 / this.cw, 1 / this.ch).f1('uRst', this.reset ? 1 : 0); fullscreen(); this.reset = false;
    // partículas entram depois do TAA para não borrar
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, H.id); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.wrk.id); gl.blitFramebuffer(0, 0, this.cw, this.ch, 0, 0, this.cw, this.ch, gl.COLOR_BUFFER_BIT, gl.NEAREST); bindTarget(this.wrk); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); const mk = this.anel && !this.anel.hide ? [...this.marks, this.anel] : this.marks; if (mk.length) { const a = this.p.ma.use().tex('uD', D).f2('uPo', 1 / this.cw, 1 / this.ch); for (const m of mk) if (!m.hide) { a.tex('uT', m.tex).f4('uTint', ...m.tint); gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } } if (this.parts && this.parts.n) { this.p.pa.use().tex('uD', D).tex('uNoise', this.tx.noise).f2('uPo', 1 / this.cw, 1 / this.ch); this.parts.draw(); } gl.disable(gl.BLEND);
    // [11] bloom
    let src = this.wrk; if (o.bloom) { for (let k = 0; k < this.blm.length; k++) { const t = this.blm[k]; fresh(t); this.p.dn.use().tex('uC', src.tex).f4('uP', 1 / src.w, 1 / src.h, k ? 0 : 1, 0); fullscreen(); src = t; } fresh(this.adp[cur]); this.p.ad.use().tex('uC', src.tex).tex('uP', this.adp[cur ^ 1].tex).f1('uK', this.warm ? 1 : 1 - Math.exp(-dt * 1.3)); fullscreen(); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let k = this.blm.length - 1; k > 0; k--) { const a = this.blm[k], b = this.blm[k - 1]; bindTarget(b); this.p.up.use().tex('uC', a.tex).f4('uP', 1 / a.w, 1 / a.h, 0.82, 0); fullscreen(); } gl.disable(gl.BLEND); }
    const fx = this.fx; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.cw, this.ch); this.p.fi.use().tex('uC', this.wrk.tex).tex('uB', this.blm[0].tex).tex('uL1', this.adp[cur].tex).tex('uD', D).tex('uNoise', this.tx.noise).f4('uG', this.env.exp * 1.0, o.bloom ? 0.050 : 0, o.aces ? 1 : 0, o.cor ? 1 : 0).f4('uG2', fx.nvg, fx.alert, fx.hidden, fx.liga).f4('uG3', o.cor ? fx.vig : 0, o.cor ? fx.grain : 0, o.cor ? fx.ca : 0, fx.focus).f2('uPx', 1 / this.cw, 1 / this.ch).f1('uShp', this.sharp ?? 0.85).f1('uG2x', (1 - 0.82 ** this.blm.length) / 0.18); fullscreen();
    this.prevVP.set(VPn); this.warm = false;
  }
}

// ---------- partículas ----------
export class Particles {
  constructor(max) { this.max = max; this.d = new Float32Array(max * 12); this.n = 0; this.vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.bufferData(gl.ARRAY_BUFFER, this.d.byteLength, gl.DYNAMIC_DRAW); this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null); }
  begin() { this.n = 0; }
  // tipo: 0 fumaça, 1 brilho, 2 chuva, 3 lasca sólida, 4 cápsula de latão
  put(x, y, z, s, r, g, b, a, rot = 0, k = 0, u = 0, v = 0) { if (this.n >= this.max) return; const o = this.n++ * 12, d = this.d; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = s; d[o + 4] = r; d[o + 5] = g; d[o + 6] = b; d[o + 7] = a; d[o + 8] = rot; d[o + 9] = k; d[o + 10] = u; d[o + 11] = v; }
  up() { gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.bufferData(gl.ARRAY_BUFFER, this.d.byteLength, gl.DYNAMIC_DRAW); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.d, 0, this.n * 12); }
  draw() { gl.bindVertexArray(this.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n); }
}
void caps; void rgba8; void lerp; void len;
export { NEAR, FAR, LAYERS };
