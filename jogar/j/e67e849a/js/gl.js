// Camada fina sobre o WebGL2: programas, texturas, alvos de renderização.

export let gl = null;
export const caps = { aniso: 0, floatRT: false };

export function initGL(canvas) {
  const o = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false };
  gl = canvas.getContext('webgl2', o);
  if (!gl) return null;
  const f = gl.getExtension('EXT_color_buffer_float'), h = gl.getExtension('EXT_color_buffer_half_float');
  gl.getExtension('OES_texture_float_linear');
  gl.getExtension('EXT_float_blend');
  const an = gl.getExtension('EXT_texture_filter_anisotropic');
  caps.aniso = an ? gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 0;
  caps.anisoP = an && an.TEXTURE_MAX_ANISOTROPY_EXT;
  caps.floatRT = !!(f || h);
  const d = gl.getExtension('WEBGL_debug_renderer_info');
  caps.renderer = d ? String(gl.getParameter(d.UNMASKED_RENDERER_WEBGL)) : '';
  caps.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  return caps.floatRT ? gl : null;
}

// ---------- programas ----------
const HEAD = `#version 300 es
precision highp float; precision highp int;
precision highp sampler2D; precision highp sampler2DArray; precision highp sampler2DShadow; precision highp usampler2D; precision highp samplerCube;
`;
function sh(type, src, name) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); s._src = src; s._n = name; return s;
}
const BLOCKS = { Frame: 0, Lights: 1, Bones: 2 };

export class Program {
  constructor(name, vs, fs, defs = '') {
    this.name = name;
    const d = defs ? defs.split(' ').filter(Boolean).map(x => '#define ' + x.replace('=', ' ')).join('\n') + '\n' : '';
    this.v = sh(gl.VERTEX_SHADER, HEAD + d + vs, name); this.f = sh(gl.FRAGMENT_SHADER, HEAD + d + fs, name);
    this.p = gl.createProgram(); gl.attachShader(this.p, this.v); gl.attachShader(this.p, this.f);
    ATTR.forEach((n, i) => gl.bindAttribLocation(this.p, i, n));
    gl.linkProgram(this.p); this.ready = false;
  }
  del() { gl.deleteProgram(this.p); gl.deleteShader(this.v); gl.deleteShader(this.f); }
  finish() {
    if (this.ready) return this;
    if (!gl.getProgramParameter(this.p, gl.LINK_STATUS)) {
      for (const s of [this.v, this.f]) if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s) || ''; const ln = +(log.match(/\d+:(\d+)/) || [])[1] || 0;
        const L = s._src.split('\n').slice(Math.max(0, ln - 3), ln + 2).join('\n');
        throw new Error('Shader ' + this.name + ': ' + log + '\n' + L);
      }
      throw new Error('Programa ' + this.name + ': ' + gl.getProgramInfoLog(this.p));
    }
    this.u = {}; this.unit = {}; let t = 0;
    const n = gl.getProgramParameter(this.p, gl.ACTIVE_UNIFORMS);
    gl.useProgram(this.p);
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(this.p, i), nm = a.name.replace(/\[0\]$/, ''), loc = gl.getUniformLocation(this.p, a.name);
      if (!loc) continue;
      this.u[nm] = loc;
      if (SAMPLERS.has(a.type)) { this.unit[nm] = t; gl.uniform1i(loc, t++); }
    }
    for (const b in BLOCKS) { const i = gl.getUniformBlockIndex(this.p, b); if (i !== gl.INVALID_INDEX && i !== 4294967295) gl.uniformBlockBinding(this.p, i, BLOCKS[b]); }
    this.ready = true; gl.deleteShader(this.v); gl.deleteShader(this.f); this.v = this.f = null;
    return this;
  }
  use() { this.finish(); gl.useProgram(this.p); return this; }
  tex(name, t) { const k = this.unit[name]; if (k === undefined || !t) return this; gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(t.target, t.id); return this; }
  f1(n, a) { const l = this.u[n]; l && gl.uniform1f(l, a); return this; }
  f2(n, a, b) { const l = this.u[n]; l && gl.uniform2f(l, a, b); return this; }
  f3(n, v) { const l = this.u[n]; l && gl.uniform3f(l, v[0], v[1], v[2]); return this; }
  f4(n, a, b, c, d) { const l = this.u[n]; l && gl.uniform4f(l, a, b, c, d); return this; }
  fv(n, v) { const l = this.u[n]; l && gl.uniform4fv(l, v); return this; }
  i1(n, a) { const l = this.u[n]; l && gl.uniform1i(l, a); return this; }
  m4(n, m) { const l = this.u[n]; l && gl.uniformMatrix4fv(l, false, m); return this; }
}
// posições fixas de atributos, iguais em todos os programas
export const ATTR = ['aPos', 'aNrm', 'aUV', 'aMat', 'aCol', 'aI0', 'aI1', 'aI2', 'aI3', 'aBone', 'aWgt', 'aTan'];
let SAMPLERS = new Set();
export function initSamplers() { SAMPLERS = new Set([gl.SAMPLER_2D, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_2D_SHADOW, gl.UNSIGNED_INT_SAMPLER_2D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_ARRAY_SHADOW]); }

// ---------- texturas ----------
export function texture({ target = gl.TEXTURE_2D, w, h, d = 0, ifmt, fmt, type, data = null, min = gl.LINEAR, mag = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE, mips = false, cmp = false, aniso = 0 }) {
  const id = gl.createTexture(), t = { id, target, w, h, d, ifmt, fmt, type, mips };
  gl.bindTexture(target, id);
  const lv = mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1;
  if (target === gl.TEXTURE_2D_ARRAY) gl.texStorage3D(target, lv, ifmt, w, h, d); else gl.texStorage2D(target, lv, ifmt, w, h);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : min);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, mag);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
  if (cmp) { gl.texParameteri(target, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(target, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); }
  if (aniso && caps.aniso) gl.texParameterf(target, caps.anisoP, Math.min(aniso, caps.aniso));
  if (data) { gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); target === gl.TEXTURE_2D_ARRAY ? gl.texSubImage3D(target, 0, 0, 0, 0, w, h, d, fmt, type, data) : gl.texSubImage2D(target, 0, 0, 0, w, h, fmt, type, data); }
  return t;
}
export const rgba8 = (w, h, data, o = {}) => texture({ w, h, ifmt: gl.RGBA8, fmt: gl.RGBA, type: gl.UNSIGNED_BYTE, data, ...o });
export const rgba16 = (w, h, o = {}) => texture({ w, h, ifmt: gl.RGBA16F, fmt: gl.RGBA, type: gl.HALF_FLOAT, ...o });
export const depthTex = (w, h, o = {}) => texture({ w, h, ifmt: gl.DEPTH_COMPONENT24, fmt: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_INT, min: gl.NEAREST, mag: gl.NEAREST, ...o });
export const freeTex = t => t && gl.deleteTexture(t.id);

export function target(colors, depth, layer) {
  const id = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, id);
  colors.forEach((c, i) => c.target === gl.TEXTURE_2D_ARRAY
    ? gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, c.id, 0, layer || 0)
    : gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, c.id, 0));
  if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth.id, 0);
  gl.drawBuffers(colors.length ? colors.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]);
  if (!colors.length) gl.readBuffer(gl.NONE);
  const r = colors[0] || depth;
  return { id, w: r.w, h: r.h, tex: colors[0], colors, depth };
}
export function bindTarget(t, w, h) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.id : null); gl.viewport(0, 0, w || t.w, h || t.h);
}
// alvo que será coberto por inteiro: avisa a GPU para não recarregar o conteúdo antigo
const WHOLE = [0x8CE0]; export function fresh(t) { bindTarget(t); gl.invalidateFramebuffer(gl.FRAMEBUFFER, WHOLE); }
export const freeTarget = t => { if (!t) return; gl.deleteFramebuffer(t.id); };

// ---------- blocos de uniformes ----------
export function ubo(slot, bytes) {
  const b = gl.createBuffer(); gl.bindBuffer(gl.UNIFORM_BUFFER, b); gl.bufferData(gl.UNIFORM_BUFFER, bytes, gl.DYNAMIC_DRAW);
  gl.bindBufferBase(gl.UNIFORM_BUFFER, slot, b);
  return { b, slot, set(data) { gl.bindBuffer(gl.UNIFORM_BUFFER, b); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, data); }, bind() { gl.bindBufferBase(gl.UNIFORM_BUFFER, slot, b); } };
}

// ---------- triângulo de tela cheia ----------
let fsVao = null;
export function fullscreen() {
  if (!fsVao) fsVao = gl.createVertexArray();
  gl.bindVertexArray(fsVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
}
export const FSVS = `out vec2 vUV; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vUV=p; gl_Position=vec4(p*2.0-1.0,0.0,1.0); }`;
