/**
 * World Currency Monitor globe.
 * Colour shows the direction of today's move against the dollar and gets stronger the
 * more unusual the move is. Quiet countries stay grey.
 * WebGL2 without a 3D library. The map is drawn only when something changes; the light around
 * it (glow.js) has its own canvas and stops when it is switched off or out of view.
 *
 * Mesh, shading and pointer handling adapted from World Salary Map
 * (MIT, (c) 2026 Gregorius Adiyatma Pradana, Febrianggi Caesar Immanuel;
 * see vendor/LICENSE-world-salary-map.txt).
 */
import { NUM_TO_CURR, CURRENCY_GEO, fmtCoord, spcBucket } from './data.js?v=13';
import earcut from '../vendor/earcut.js';
import { createGlow } from './glow.js?v=4';

const RAD = Math.PI / 180;
const CAM = 6;        // camera distance in globe radii
const FIT = 0.86;     // globe radius against half of the shorter side
const EDGE = 5;       // longest triangle side in degrees, so caps follow the curve
const ZOOM = [0.9, 5];
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const unit = (lon, lat) => { const c = Math.cos(lat * RAD); return [c * Math.sin(lon * RAD), Math.sin(lat * RAD), c * Math.cos(lon * RAD)]; };
const wrap = (d) => (((d + 540) % 360) + 360) % 360 - 180;
const ease = (u) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2);

/* ---------- Data to colour ---------- */

/** Direction and size of a move; size 1 = the warning limit, 2 = the critical limit or beyond. */
export function moveOf(c, mode = 'total') {
  if (!c || c.regime === 'pegged') return null;
  const country = mode === 'country';
  const z = Number(country ? c.country_z : c.latest_z);
  if (!Number.isFinite(z)) return null;
  const out = country ? ['country', 'both'].includes(c.factor_verdict)
    : ['Action (±3σ)', 'Warning (±2σ)'].includes(c.spc_status);
  const crit = !country && c.spc_status === 'Action (±3σ)';
  // currencies have their own limits, so the status decides the side of the line and z only the shade
  const size = crit ? 2 : out ? clamp(Math.abs(z) / 2.1, 1, 1.9) : Math.min(Math.abs(z) / 2.1, 0.95);
  return { weaker: z > 0, size };
}

function palette(node) {
  const cs = getComputedStyle(node);
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (name, fallback) => {
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = cs.getPropertyValue(name).trim() || fallback;
    probe.fillRect(0, 0, 1, 1);
    return Array.from(probe.getImageData(0, 0, 1, 1).data).slice(0, 3).map((x) => x / 255);
  };
  return {
    seaHi: rgb('--globe-sea-hi', '#402759'), seaLo: rgb('--globe-sea-lo', '#120c22'), land: rgb('--globe-land', '#766a90'),
    fixed: rgb('--globe-fixed-land', '#4a425e'), none: rgb('--globe-no-data', '#2f2740'), line: rgb('--globe-line', '#150e25'),
    glowCool: rgb('--globe-glow-cool', '#a98bff'), glowWarm: rgb('--globe-glow-warm', '#f0b8ff'), dark: cs.colorScheme !== 'light',
    weak: rgb('--globe-weak', '#ff7fa6'), strong: rgb('--globe-strong', '#93a5ff'), ink: rgb('--globe-ink', '#ffffff')
  };
}
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const toCss = (c) => `rgb(${c.map((x) => Math.round(x * 255)).join(' ')})`;

function colourOf(code, c, mode, t, filter) {
  if (!code || (!c && code !== 'USD')) return t.none;
  if (filter !== 'all' && c && spcBucket(c) !== filter) return t.none;
  if (code === 'USD' || c.regime === 'pegged') return t.fixed;
  const m = moveOf(c, mode);
  if (!m) return t.none;
  return mix(t.land, m.weaker ? t.weak : t.strong, m.size < 1 ? 0.28 * m.size : 0.8 + 0.2 * (m.size - 1));
}

/* ---------- Geometry ---------- */

const span = (a, b) => Math.hypot((a[0] - b[0]) * Math.cos(((a[1] + b[1]) / 2) * RAD), a[1] - b[1]);
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** Fiji and Russia cross longitude 180: keep counting up so an edge never runs around the globe. */
const unwrap = (ring) => { let turn = 0; return ring.map((q, j) => { if (j) turn -= 360 * Math.round((q[0] - ring[j - 1][0]) / 360); return [q[0] + turn, q[1]]; }); };

/** Vertex layout: x y z, item index. */
function buildMesh(items) {
  const tri = [], line = [];
  const put = (out, p, i) => out.push(p[0], p[1], p[2], i);
  // An edge is split at its middle by its own length only, so neighbouring triangles still meet
  const cap = (a, b, c, i) => {
    const ab = span(a, b), bc = span(b, c), ca = span(c, a), m = Math.max(ab, bc, ca);
    if (m <= EDGE) { for (const q of [a, b, c]) put(tri, unit(...q), i); return; }
    if (m === ab) { const h = mid(a, b); cap(a, h, c, i); cap(h, b, c, i); }
    else if (m === bc) { const h = mid(b, c); cap(a, b, h, i); cap(a, h, c, i); }
    else { const h = mid(c, a); cap(a, b, h, i); cap(h, b, c, i); }
  };
  const border = (a, b, i) => {
    if (span(a, b) > EDGE) { const h = mid(a, b); border(a, h, i); border(h, b, i); return; }
    put(line, unit(...a), i); put(line, unit(...b), i);
  };
  const polygon = (rings, i) => {
    const flat = [], holes = [];
    rings.forEach((raw, k) => {
      const r = unwrap(raw);
      if (k) holes.push(flat.length / 2);
      for (let j = 0; j < r.length - 1; j++) { flat.push(...r[j]); border(r[j], r[j + 1], i); }
    });
    const t = earcut(flat, holes, 2), at = (k) => [flat[2 * k], flat[2 * k + 1]];
    for (let k = 0; k < t.length; k += 3) cap(at(t[k]), at(t[k + 1]), at(t[k + 2]), i);
  };
  items.forEach((it, i) => it.polygons.forEach((rings) => polygon(rings, i)));
  const sphere = [], nx = 96, ny = 48;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    for (const [u, v] of [[x, y], [x + 1, y], [x + 1, y + 1], [x, y], [x + 1, y + 1], [x, y + 1]]) {
      put(sphere, unit((u / nx) * 360 - 180, (v / ny) * 180 - 90), -1);
    }
  }
  return { land: new Float32Array(tri), line: new Float32Array(line), sphere: new Float32Array(sphere) };
}

let atlas = null;
const RETRY_MS = [1500, 6000];
/**
 * Only a loaded map is remembered: a failed try is repeated twice and never blocks a later one.
 * One item per map shape; currencies whose land is too small to see also get a hexagon.
 */
export function loadItems(tries = 0) {
  atlas ??= Promise.all([
    window.topojson ?? new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = 'vendor/topojson-client.min.js'; s.onload = ok; s.onerror = () => { s.remove(); no(new Error(`Could not load ${s.src}`)); }; document.head.append(s);
    }),
    fetch('vendor/countries.json').then((r) => { if (!r.ok) throw new Error(`map ${r.status}`); return r.json(); })
  ]).then(([, topo]) => {
    const seen = new Set();
    const items = window.topojson.feature(topo, topo.objects.countries).features.filter((f) => f.geometry && f.id !== '010').map((f) => {
      const code = NUM_TO_CURR[String(f.id ?? '').padStart(3, '0')] ?? null;
      const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      const big = polygons.some(([r]) => { const x = r.map((q) => q[0]), y = r.map((q) => q[1]); return Math.max(...x) - Math.min(...x) > 1.6 || Math.max(...y) - Math.min(...y) > 1.6; });
      if (code && big) seen.add(code);
      return { code, polygons };
    });
    for (const [code, [lat, lon]] of Object.entries(CURRENCY_GEO)) {
      if (seen.has(code) || code === 'USD') continue;
      const ring = Array.from({ length: 7 }, (_, k) => { const a = (k % 6) * 60 * RAD; return [lon + (0.9 * Math.cos(a)) / Math.cos(lat * RAD), lat + 0.9 * Math.sin(a)]; });
      items.push({ code, polygons: [[ring]], dot: true });
    }
    return { items, mesh: buildMesh(items) };
  }).catch((e) => {
    atlas = null;
    if (tries >= RETRY_MS.length) throw e;
    return new Promise((done) => { setTimeout(done, RETRY_MS[tries]); }).then(() => loadItems(tries + 1));
  });
  return atlas;
}

/* ---------- WebGL2 ---------- */

const VS = `#version 300 es
in vec3 pos; in float idx;
uniform mat3 rot; uniform vec3 view; uniform vec4 pick; uniform sampler2D data; uniform float lift;
out vec3 vN; out vec3 vDir; flat out int vI; flat out vec3 vCol;
void main(){
  vI = int(idx + (idx < 0. ? -.5 : .5));
  vCol = idx < 0. ? vec3(0.) : texelFetch(data, ivec2(vI, 0), 0).rgb;
  vN = rot * pos; vDir = pos;
  vec3 p = vN * (idx < 0. ? 1. : 1.004 + lift); // land just above the sea, borders just above land
  float w = ${CAM.toFixed(1)} - p.z, n = ${(CAM - 1.5).toFixed(1)}, f = ${(CAM + 1.5).toFixed(1)};
  vec2 xy = (p.xy * view.xy * view.z - pick.xy * w) * pick.zw; // pick.zw blows one pixel up to the whole target
  gl_Position = vec4(xy, (w * (f + n) - 2. * f * n) / (f - n), w);
}`;
const FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vDir; flat in int vI; flat in vec3 vCol;
uniform int mode; uniform ivec2 hot; uniform vec3 hi; uniform vec3 lo; uniform vec3 line; uniform vec3 ink; uniform vec3 rimCol; uniform float dark; uniform sampler2D codes;
out vec4 o;
float ruler(float v, float s, float w){ float g = abs(fract(v / s - .5) - .5) * s; return w > s * .5 ? 0. : 1. - smoothstep(0., w * 1.2, g); }
bool lit(int k){
  if (vI < 0 || k < 0) return false;
  vec2 c = texelFetch(codes, ivec2(vI, 0), 0).rg;
  int idx = int(c.r * 255.0 + 0.5) + int(c.g * 255.0 + 0.5) * 256 - 1;
  return idx == k;
}
void main(){
  if (mode == 2) { int k = vI + 1; o = vec4(float(k & 255) / 255., float(k >> 8) / 255., 0., 1.); return; }
  if (mode == 3) { bool h = lit(hot.x) || lit(hot.y); float a = h ? 1. : .6; o = vec4((h ? ink : line) * a, a); return; }
  vec3 n = normalize(vN);
  float light = max(dot(n, normalize(vec3(-.45, .6, .75))), 0.);
  float rim = 1.0 - max(n.z, 0.0);
  if (mode == 0) {
    vec3 c = mix(lo, hi, pow(light, 0.85));
    float spec = pow(max(dot(n, normalize(vec3(-0.32, 0.48, 0.82))), 0.0), 22.0);
    c += mix(0.05, 0.14, dark) * spec;
    c *= (1.0 - 0.18 * pow(rim, 2.0));
    float lat = degrees(asin(clamp(vDir.y, -1., 1.))), lon = degrees(atan(vDir.x, vDir.z));
    float w = min(fwidth(lon), fwidth(degrees(atan(-vDir.x, -vDir.z)))); // atan jumps at longitude 180
    float g = max(ruler(lat, 30., fwidth(lat)), abs(lat) > 75. ? 0. : ruler(lon, 30., w));
    c = mix(c, ink, g * 0.095);
    vec3 atmo = mix(rimCol, vec3(0.95, 0.78, 0.98), dark * 0.34);
    c = mix(c, atmo, pow(rim, 2.7) * (dark > 0.5 ? 0.56 : 0.28));
    o = vec4(c, 1.); return;
  }
  vec3 c = vCol * (0.62 + 0.44 * light) * (1.0 - 0.16 * pow(rim, 2.2));
  vec3 atmoLand = mix(rimCol, vec3(0.95, 0.78, 0.98), dark * 0.30);
  c = mix(c, atmoLand, pow(rim, 3.2) * (dark > 0.5 ? 0.34 : 0.16));
  if (lit(hot.x)) c = mix(c, ink, .24);
  o = vec4(c, 1.);
}`;

function createGl(canvas, mesh, items) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, failIfMajorPerformanceCaveat: false });
  if (!gl) return null;
  const shader = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const P = gl.createProgram();
  const vs = shader(gl.VERTEX_SHADER, VS), fs = shader(gl.FRAGMENT_SHADER, FS);
  gl.attachShader(P, vs); gl.attachShader(P, fs); gl.linkProgram(P);
  if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(P));
  gl.useProgram(P);
  const U = Object.fromEntries(['rot', 'view', 'pick', 'data', 'codes', 'lift', 'mode', 'hot', 'hi', 'lo', 'line', 'ink', 'rimCol', 'dark'].map((k) => [k, gl.getUniformLocation(P, k)]));
  const vao = {}, bufs = [];
  for (const k of ['sphere', 'land', 'line']) {
    vao[k] = gl.createVertexArray(); gl.bindVertexArray(vao[k]);
    const buf = gl.createBuffer(); bufs.push(buf);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, mesh[k], gl.STATIC_DRAW);
    for (const [name, size, off] of [['pos', 3, 0], ['idx', 1, 12]]) {
      const l = gl.getAttribLocation(P, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 16, off);
    }
  }
  const makeTex = (slot) => {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + slot); gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  };
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  // countries that share a currency light up together
  const codes = [...new Set(items.map((it) => it.code))];
  const codeOf = (code) => (code ? codes.indexOf(code) : -1);
  const codeBytes = new Uint8Array(2 * items.length);
  items.forEach((it, i) => {
    const enc = codeOf(it.code) + 1; // 0 = no code, 1+ = code index + 1
    codeBytes[2 * i] = enc & 255;
    codeBytes[2 * i + 1] = (enc >> 8) & 255;
  });
  const codesTex = makeTex(1); gl.uniform1i(U.codes, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, items.length, 1, 0, gl.RG, gl.UNSIGNED_BYTE, codeBytes);
  const dataTex = makeTex(0); gl.uniform1i(U.data, 0);
  const dataBytes = new Uint8Array(4 * items.length);
  // 1 x 1 target to read the country under the pointer
  const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  const rbs = [];
  for (const [fmt, at] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT16, gl.DEPTH_ATTACHMENT]]) {
    const rb = gl.createRenderbuffer(); rbs.push(rb);
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, fmt, 1, 1);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, rb);
  }
  gl.enable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const px = new Uint8Array(4);
  const pass = (mode, part, prim) => { gl.uniform1i(U.mode, mode); gl.bindVertexArray(vao[part]); gl.drawArrays(prim, 0, mesh[part].length / 4); };
  const common = (v) => { gl.uniformMatrix3fv(U.rot, false, v.rot); gl.uniform3f(U.view, v.sx, v.sy, v.zoom); gl.uniform1f(U.lift, 0); gl.uniform2i(U.hot, codeOf(v.hover), codeOf(v.selected)); };
  return {
    paint(values) {
      for (let i = 0; i < dataBytes.length; i++) dataBytes[i] = Math.round(clamp(values[i], 0, 1) * 255);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dataTex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, items.length, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, dataBytes);
    },
    theme(t) {
      gl.uniform3fv(U.hi, t.seaHi); gl.uniform3fv(U.lo, t.seaLo); gl.uniform3fv(U.line, t.line); gl.uniform3fv(U.ink, t.ink);
      gl.uniform3fv(U.rimCol, t.glowCool); gl.uniform1f(U.dark, t.dark ? 1 : 0);
    },
    draw(v) {
      if (!v) return;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(...(v.box ?? [0, 0, canvas.width, canvas.height]));
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      common(v); gl.uniform4f(U.pick, 0, 0, 1, 1);
      pass(0, 'sphere', gl.TRIANGLES); pass(1, 'land', gl.TRIANGLES);
      gl.enable(gl.BLEND); gl.uniform1f(U.lift, 0.0012); pass(3, 'line', gl.LINES); gl.disable(gl.BLEND);
    },
    pick(v, x, y) {
      if (!v || !v.w || !v.h) return null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, 1, 1); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      common(v); gl.uniform4f(U.pick, (x / v.w) * 2 - 1, 1 - (y / v.h) * 2, v.w, v.h);
      pass(2, 'sphere', gl.TRIANGLES); pass(2, 'land', gl.TRIANGLES);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return items[px[0] + px[1] * 256 - 1]?.code ?? null;
    },
    destroy() {
      gl.deleteTexture?.(dataTex); gl.deleteTexture?.(codesTex);
      bufs.forEach((b) => gl.deleteBuffer?.(b));
      Object.values(vao).forEach((v) => gl.deleteVertexArray?.(v));
      rbs.forEach((r) => gl.deleteRenderbuffer?.(r));
      gl.deleteFramebuffer?.(fbo);
      gl.deleteShader?.(vs); gl.deleteShader?.(fs); gl.deleteProgram?.(P);
    }
  };
}

function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi) inside = !inside;
  }
  return inside;
}

/** Without WebGL2: a true 3D shaded orthographic/perspective sphere on Canvas 2D — never a flat 2D map. */
function createSphere2D(canvas, items) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const Z_LIMB = 1 / CAM, R_LIMB = Math.sqrt(1 - Z_LIMB * Z_LIMB);
  const LDIR = (() => { const l = Math.hypot(-0.45, 0.6, 0.75); return [-0.45 / l, 0.6 / l, 0.75 / l]; })();
  const subdivide = (raw) => {
    const r = unwrap(raw), out = [];
    const pushSeg = (a, b) => {
      if (span(a, b) > EDGE) { const h = mid(a, b); pushSeg(a, h); pushSeg(h, b); return; }
      out.push(unit(a[0], a[1]));
    };
    for (let i = 0; i < r.length - 1; i++) pushSeg(r[i], r[i + 1]);
    return { ring2d: r, pts3d: out };
  };
  const pre = items.map((it) => {
    const polys = it.polygons.map((rings) => {
      const sub = rings.map(subdivide);
      const outer = sub[0].ring2d;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const [x, y] of outer) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
      let sx = 0, sy = 0, sz = 0;
      for (const p of sub[0].pts3d) { sx += p[0]; sy += p[1]; sz += p[2]; }
      const cl = Math.hypot(sx, sy, sz) || 1;
      return { rings3d: sub.map((s) => s.pts3d), rings2d: sub.map((s) => s.ring2d), bbox: [minX, maxX, minY, maxY], center: [sx / cl, sy / cl, sz / cl] };
    });
    return { code: it.code, dot: Boolean(it.dot), polys };
  });
  const pickOrder = [...pre.filter((p) => p.dot), ...pre.filter((p) => !p.dot)];
  const graticule = [];
  for (let lat = -60; lat <= 60; lat += 30) graticule.push(Array.from({ length: 73 }, (_, i) => unit(i * 5 - 180, lat)));
  for (let lon = -180; lon < 180; lon += 30) graticule.push(Array.from({ length: 31 }, (_, i) => unit(lon, i * 5 - 75)));
  const colors = items.map(() => [0.5, 0.5, 0.5]);
  let t = null;
  const project = (p, r, cx, cy, hw, hh, vsx, vsy, zoom) => {
    const nx = r[0] * p[0] + r[3] * p[1] + r[6] * p[2];
    const ny = r[1] * p[0] + r[4] * p[1] + r[7] * p[2];
    const nz = r[2] * p[0] + r[5] * p[1] + r[8] * p[2];
    let px = nx, py = ny, pz = nz;
    if (pz < Z_LIMB) { const len = Math.hypot(px, py) || 1; px = (px / len) * R_LIMB; py = (py / len) * R_LIMB; pz = Z_LIMB; }
    const w = CAM - pz;
    return [cx + ((px * vsx * zoom) / w) * hw, cy - ((py * vsy * zoom) / w) * hh, nz];
  };
  const boxOf = (v) => {
    const [bx, by, bw, bh] = v.box ?? [0, 0, canvas.width, canvas.height];
    return { cx: bx + bw / 2, cy: canvas.height - (by + bh / 2), bw, bh, hw: bw / 2, hh: bh / 2 };
  };
  return {
    paint(values) { for (let i = 0; i < colors.length; i++) colors[i] = [values[4 * i], values[4 * i + 1], values[4 * i + 2]]; },
    theme(next) { t = next; },
    draw(v) {
      if (!v || !t || !canvas.width || !canvas.height) return;
      const { cx, cy, hw, hh } = boxOf(v);
      const R = Math.max(1, ((v.sx * v.zoom) / Math.sqrt(CAM * CAM - 1)) * hw);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
      const sea = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.32, R * 0.05, cx, cy, R);
      sea.addColorStop(0, toCss(t.seaHi)); sea.addColorStop(1, toCss(t.seaLo));
      ctx.fillStyle = sea; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
      ctx.strokeStyle = toCss(t.ink); ctx.globalAlpha = 0.09; ctx.lineWidth = Math.max(1, R * 0.003);
      for (const line of graticule) {
        let down = false; ctx.beginPath();
        for (const p of line) {
          const [sx, sy, nz] = project(p, v.rot, cx, cy, hw, hh, v.sx, v.sy, v.zoom);
          if (nz >= Z_LIMB) { if (!down) { ctx.moveTo(sx, sy); down = true; } else ctx.lineTo(sx, sy); }
          else down = false;
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      const r = v.rot;
      pre.forEach((it, idx) => {
        const hot = it.code && (it.code === v.hover || it.code === v.selected);
        const isHover = it.code && it.code === v.hover;
        for (const poly of it.polys) {
          let front = false;
          ctx.beginPath();
          for (const ring of poly.rings3d) {
            for (let j = 0; j < ring.length; j++) {
              const [sx, sy, nz] = project(ring[j], r, cx, cy, hw, hh, v.sx, v.sy, v.zoom);
              if (nz >= Z_LIMB) front = true;
              if (j === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
            }
            ctx.closePath();
          }
          if (!front) continue;
          const c = poly.center;
          const cn = [r[0] * c[0] + r[3] * c[1] + r[6] * c[2], r[1] * c[0] + r[4] * c[1] + r[7] * c[2], r[2] * c[0] + r[5] * c[1] + r[8] * c[2]];
          const light = Math.max(0, cn[0] * LDIR[0] + cn[1] * LDIR[1] + cn[2] * LDIR[2]);
          const base = colors[idx].map((ch) => clamp(ch * (0.68 + 0.34 * light), 0, 1));
          ctx.fillStyle = toCss(isHover ? mix(base, t.ink, 0.24) : base);
          ctx.fill('evenodd');
          ctx.strokeStyle = toCss(hot ? t.ink : t.line);
          ctx.lineWidth = hot ? Math.max(1.5, R * 0.008) : Math.max(0.7, R * 0.003);
          ctx.stroke();
        }
      });
      const rim = ctx.createRadialGradient(cx, cy, R * 0.78, cx, cy, R);
      rim.addColorStop(0, 'rgba(0,0,0,0)');
      const [rr, rg, rb] = t.glowCool.map((x) => Math.round(x * 255));
      rim.addColorStop(1, `rgba(${rr},${rg},${rb},${t.dark ? 0.38 : 0.22})`);
      ctx.fillStyle = rim; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
      ctx.restore();
    },
    pick(v, x, y) {
      if (!v || !v.w || !v.h || !canvas.width || !canvas.height) return null;
      const ratio = canvas.width / v.w;
      const { cx, cy, hw, hh } = boxOf(v);
      const ndcX = (x * ratio - cx) / hw, ndcY = -(y * ratio - cy) / hh;
      const dx = ndcX / (v.sx * v.zoom), dy = ndcY / (v.sy * v.zoom);
      const a = dx * dx + dy * dy + 1, b = -2 * CAM, c = CAM * CAM - 1, disc = b * b - 4 * a * c;
      if (disc < 0) return null;
      const hitT = (-b - Math.sqrt(disc)) / (2 * a);
      const nx = hitT * dx, ny = hitT * dy, nz = CAM - hitT;
      const r = v.rot;
      const ux = r[0] * nx + r[1] * ny + r[2] * nz;
      const uy = r[3] * nx + r[4] * ny + r[5] * nz;
      const uz = r[6] * nx + r[7] * ny + r[8] * nz;
      const lon = Math.atan2(ux, uz) / RAD, lat = Math.asin(clamp(uy, -1, 1)) / RAD;
      for (const it of pickOrder) {
        if (!it.code) continue;
        for (const poly of it.polys) {
          const [minX, maxX, minY, maxY] = poly.bbox;
          if (lat < minY || lat > maxY) continue;
          for (const dLon of [0, 360, -360]) {
            const l = lon + dLon;
            if (l < minX || l > maxX) continue;
            let inside = pointInRing(l, lat, poly.rings2d[0]);
            for (let k = 1; inside && k < poly.rings2d.length; k++) if (pointInRing(l, lat, poly.rings2d[k])) inside = false;
            if (inside) return it.code;
          }
        }
      }
      return null;
    }
  };
}

/* ---------- Component ---------- */

/**
 * options.text(): { label, zoomIn, zoomOut, glow, stronger, normal, weaker, fixed, failed }, read again by relabel().
 * options.tip(c) returns tooltip HTML, options.say(c) one plain sentence, options.onSelectCurrency(code).
 * options.scene(width, height) makes it a picture behind other content: it returns { x, y, r }, the centre and radius of the
 * globe in pixels, and the globe then takes no input and shows no controls. pause(true) holds a scene still.
 * options.glow starts the light on or off (default: on, unless the visitor asks for less motion); options.onGlow(flag) follows the button.
 */
export function createEditorialGlobe(containerId, options = {}) {
  const host = document.getElementById(containerId);
  if (!host) return null;
  host.replaceChildren();
  host.classList.add('globe3d');
  const scene = options.scene;
  if (scene) { host.classList.add('globe3d--scene'); host.inert = true; host.setAttribute('aria-hidden', 'true'); }
  else { host.tabIndex = 0; host.setAttribute('role', 'application'); }
  const make = (tag, cls, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; host.append(e); return e; };
  let canvas = make('canvas', 'globe3d__canvas');
  const light = make('canvas', 'globe3d__glow'); light.setAttribute('aria-hidden', 'true');
  const live = make('span', 'sr-only'); live.setAttribute('aria-live', 'polite');
  const zoomBox = make('div', 'globe-zoom-stack', '<button type="button" class="globe-zoom-btn" data-zoom="1.3">+</button><button type="button" class="globe-zoom-btn" data-zoom="0.77">−</button><button type="button" class="globe-zoom-btn" data-glow hidden><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 1.5c.7 6.6 3.2 9.4 10.5 10.5C15.2 13.1 12.7 15.9 12 22.5 11.3 15.9 8.8 13.1 1.5 12 8.8 10.9 11.3 8.1 12 1.5Z"/></svg></button>');
  const legend = make('div', 'globe3d__legend');
  const tip = make('div', 'globe-tooltip'); tip.setAttribute('aria-hidden', 'true');

  const s = { items: [], byCode: new Map(), selected: null, hover: null, mode: 'total', filter: 'all', lon: 112, lat: 4, zoom: 1, W: 0, H: 0 };
  let draw = null, now = null, from = null, to = null, morph = 0, turn = null, spin = null, queued = false, seen = true, dead = false, lostTimer = null;
  let still = false, auto = false, rest = 0, tick = 0; // slow rotation, off until a caller turns it on; it waits after every interaction
  const off = new AbortController(), on = { signal: off.signal };

  // A scene draws a square larger than the canvas, so the light is not cut off beside the globe
  const frameOf = (ratio) => {
    if (!scene) return {};
    const { x, y, r } = scene(s.W, s.H), d = 2 * r / FIT * 1.6;
    return { w: d, h: d, zoom: 1 / 1.6, box: [x - d / 2, s.H - y - d / 2, d, d].map((n) => Math.round(n * ratio)) };
  };
  const view = (ratio = s.W ? canvas.width / s.W : 1) => {
    if (!s.W || !s.H) return null;
    const a = -s.lon * RAD, b = s.lat * RAD, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    const k = FIT * Math.sqrt(CAM * CAM - 1), m = Math.min(s.W, s.H);
    return { rot: [ca, sb * sa, -cb * sa, 0, cb, sb, sa, -sb * ca, cb * ca], sx: scene ? k : (k * m) / s.W, sy: scene ? k : (k * m) / s.H, zoom: s.zoom, w: s.W, h: s.H, hover: s.hover, selected: s.selected, ...frameOf(ratio) };
  };
  // The light runs at 30 frames a second, or with the globe while that turns
  let glow = null, glowOn = options.glow ?? !reduced(), glowQueued = false, glowLast = 0;
  const shine = () => { if (glow && glowOn && seen && !still && !dead && !glowQueued) { glowQueued = true; requestAnimationFrame(glowFrame); } };
  function glowFrame(t) {
    glowQueued = false;
    if (!glow || !glowOn || still || dead) return;
    if (queued || t - glowLast > 30) {
      glowLast = t;
      const v = s.W && s.H ? view(light.width / s.W) : null;
      if (v) glow.draw(v, t / 1000);
    }
    shine();
  }
  function setGlow(flag) {
    glowOn = Boolean(flag);
    zoomBox.children[2].setAttribute('aria-pressed', glowOn);
    if (glowOn) shine(); else glow?.clear();
  }
  const queue = () => { if (!queued && seen && draw && !dead) { queued = true; requestAnimationFrame(frame); } };
  const move = (dx, dy) => { s.lon = wrap(s.lon + dx); s.lat = clamp(s.lat + dy, -80, 80); };

  function frame(t) {
    queued = false;
    if (!draw || dead) return;
    let busy = false;
    if (morph) {
      const k = Math.min(1, (t - morph) / 600), e = 1 - (1 - k) ** 3;
      now = from.map((x, i) => x + (to[i] - x) * e);
      if (k >= 1) morph = 0; else busy = true;
      draw.paint(now);
    }
    if (turn) {
      const u = clamp((t - turn.t0) / 900, 0, 1), e = ease(u);
      s.lon = wrap(turn.lon + turn.d[0] * e); s.lat = turn.lat + turn.d[1] * e; s.zoom = turn.zoom + turn.d[2] * e;
      if (u >= 1) turn = null; else busy = true;
    } else if (spin) {
      const dt = Math.min(40, t - spin.t); spin.t = t;
      move(spin.x * dt, spin.y * dt);
      spin.x *= Math.exp(-dt / 320); spin.y *= Math.exp(-dt / 320);
      if (Math.hypot(spin.x, spin.y) < 0.004) spin = null; else busy = true;
    } else if (auto && !still) {
      if (!ptr.size && t > rest) move(0.0034 * Math.min(40, t - tick), 0);
      busy = true;
    }
    tick = t;
    const v = view();
    if (v) {
      draw.draw(v);
      const gv = still && glowOn && glow ? view(light.width / s.W) : null;
      if (gv) glow.draw(gv, (glowLast || 4e4) / 1000);
    }
    if (busy) queue();
  }

  function repaint(instant = false) {
    if (!draw) return;
    const t = palette(host);
    draw.theme(t); glow?.theme(t);
    const next = new Float32Array(4 * s.items.length);
    s.items.forEach((it, i) => {
      next.set(colourOf(it.code, s.byCode.get(it.code), s.mode, t, s.filter), 4 * i);
    });
    from = now ?? next; to = next;
    if (instant || reduced()) { now = next; morph = 0; draw.paint(now); } else morph = performance.now();
    const w = options.text(), key = (c, name) => `<span><i style="background:${toCss(c)}"></i>${name}</span>`;
    legend.innerHTML = key(t.strong, w.stronger) + key(t.land, w.normal) + key(t.weak, w.weaker) + key(t.fixed, w.fixed);
    queue();
  }

  function focus(lon, lat, zoom = s.zoom) {
    spin = null; rest = performance.now() + 4500;
    const d = [wrap(lon - s.lon), clamp(lat, -70, 70) - s.lat, clamp(zoom, ...ZOOM) - s.zoom];
    if (reduced()) { move(d[0], d[1]); s.zoom += d[2]; turn = null; } else turn = { lon: s.lon, lat: s.lat, zoom: s.zoom, d, t0: performance.now() };
    queue();
  }
  const zoomBy = (f) => focus(s.lon, s.lat, (turn ? turn.zoom + turn.d[2] : s.zoom) * f);

  function resize() {
    const w = host.clientWidth, h = host.clientHeight, dpr = Math.min(scene ? 1.5 : 2, devicePixelRatio || 1);
    if (!w || !h) return;
    const rect = host.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < (globalThis.innerHeight || 1e9)) {
      seen = true;
    }
    const tw = Math.round(w * dpr), th = Math.round(h * dpr);
    if (w !== s.W || h !== s.H || canvas.width !== tw || canvas.height !== th) {
      s.W = w; s.H = h; canvas.width = tw; canvas.height = th;
      const soft = Math.min(1.5, dpr); light.width = Math.round(w * soft); light.height = Math.round(h * soft); // soft light needs fewer pixels
    }
    queue();
    shine();
  }

  function setHover(code, p) {
    if (code !== s.hover) { s.hover = code; host.style.cursor = code && s.byCode.has(code) ? 'pointer' : ''; queue(); }
    const c = code && s.byCode.get(code);
    tip.classList.toggle('is-visible', Boolean(c && p));
    if (!c || !p) return;
    tip.innerHTML = options.tip(c);
    const x = p[0] + 16 + tip.offsetWidth > s.W ? p[0] - tip.offsetWidth - 16 : p[0] + 16;
    tip.style.left = `${Math.max(4, x)}px`; tip.style.top = `${clamp(p[1] + 14, 4, Math.max(4, s.H - tip.offsetHeight - 4))}px`;
  }
  const choose = (code) => { if (code && s.byCode.has(code)) { setHover(null); options.onSelectCurrency(code); } };

  // One finger or the mouse turns the globe, two fingers also zoom
  const ptr = new Map();
  let moved = 0, last = null;
  const xy = (e) => { const b = host.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const gap = () => { const a = [...ptr.values()]; return a.length < 2 ? 0 : Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]); };
  host.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') || !draw) return;
    ptr.set(e.pointerId, xy(e)); moved = ptr.size > 1 ? 99 : 0; spin = turn = null; last = { t: e.timeStamp, x: 0, y: 0 };
    host.setPointerCapture?.(e.pointerId);
  }, on);
  host.addEventListener('pointermove', (e) => {
    if (!draw) return;
    const p = xy(e), was = ptr.get(e.pointerId);
    if (!was) {
      if (e.pointerType !== 'touch' && !e.target.closest('button')) {
        const v = view();
        if (v) setHover(draw.pick(v, ...p), p);
      }
      return;
    }
    const dx = p[0] - was[0], dy = p[1] - was[1], before = gap();
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved < 5) return;
    if (s.hover) setHover(null);
    ptr.set(e.pointerId, p);
    const minDim = Math.min(s.W, s.H);
    if (!minDim) return;
    const k = 60 / ((FIT * minDim) / 2 * s.zoom) / ptr.size;
    move(-dx * k, dy * k);
    if (before) s.zoom = clamp((s.zoom * gap()) / before, ...ZOOM);
    const dt = Math.max(1, e.timeStamp - last.t);
    last = { t: e.timeStamp, x: 0.6 * last.x - (0.4 * dx * k) / dt, y: 0.6 * last.y + (0.4 * dy * k) / dt };
    queue();
  }, on);
  const release = (e) => {
    rest = performance.now() + 3200;
    if (!ptr.delete(e.pointerId) || ptr.size || e.type === 'pointercancel' || !draw) return;
    if (moved < 5) { const v = view(); if (v) choose(draw.pick(v, ...xy(e))); }
    else if (e.timeStamp - last.t < 60 && !reduced()) { spin = { x: last.x, y: last.y, t: performance.now() }; queue(); }
  };
  host.addEventListener('pointerup', release, on);
  host.addEventListener('pointercancel', release, on);
  host.addEventListener('pointerleave', () => { if (!ptr.size) setHover(null); }, on);
  // The wheel scrolls the page; Ctrl + wheel or a trackpad pinch zooms
  host.addEventListener('wheel', (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); s.zoom = clamp(s.zoom * Math.exp(-e.deltaY / 200), ...ZOOM); turn = null; queue(); } }, { passive: false, signal: off.signal });
  zoomBox.addEventListener('click', (e) => { const f = Number(e.target.closest('[data-zoom]')?.dataset.zoom); if (f) zoomBy(f); else if (e.target.closest('[data-glow]')) { setGlow(!glowOn); options.onGlow?.(glowOn); } });
  host.addEventListener('keydown', (e) => {
    if (e.target !== host || e.altKey || e.ctrlKey || e.metaKey || !draw) return;
    const v = view();
    if (!v) return;
    const step = 10 / s.zoom, m = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (m) { spin = turn = null; move(...m); } else if (e.key === '+' || e.key === '=') zoomBy(1.3);
    else if (e.key === '-') zoomBy(0.77);
    else if (e.key === 'Enter') choose(draw.pick(v, s.W / 2, s.H / 2));
    else return;
    e.preventDefault();
    if (m) { const next = view(); if (next) { s.hover = draw.pick(next, s.W / 2, s.H / 2); const c = s.byCode.get(s.hover); live.textContent = c ? options.say(c) : ''; } }
    queue();
  }, on);
  host.addEventListener('blur', () => setHover(null), on);

  const fallback2d = (items, replaceCanvas = false) => {
    light.remove(); glow = null; zoomBox.children[2].hidden = true;
    if (replaceCanvas) {
      const next = document.createElement('canvas');
      next.className = 'globe3d__canvas';
      next.width = canvas.width; next.height = canvas.height;
      canvas.replaceWith(next);
      canvas = next;
    }
    draw = createSphere2D(canvas, items);
  };
  const onLost = (e) => {
    if (e.target !== canvas) return;
    e.preventDefault(); draw = null;
    clearTimeout(lostTimer);
    lostTimer = setTimeout(() => {
      if (dead || draw || !s.items.length) return;
      fallback2d(s.items, true);
      now = null; repaint(true);
    }, 450);
  };
  const onRestored = (e) => {
    if (e.target !== canvas) return;
    clearTimeout(lostTimer);
    if (!dead) loadItems().then(start);
  };
  const bindCanvas = () => {
    canvas.addEventListener('webglcontextlost', onLost, on);
    canvas.addEventListener('webglcontextrestored', onRestored, on);
  };
  const start = ({ items, mesh }) => {
    if (dead) return;
    clearTimeout(lostTimer);
    s.items = items;
    try { draw = createGl(canvas, mesh, items); } catch (e) { console.warn('WebGL2 not used:', e.message); }
    if (!draw) fallback2d(items, false);
    else {
      try { glow = createGlow(light, CAM); } catch (e) { console.warn('Globe light not used:', e.message); }
      zoomBox.children[2].hidden = !glow; setGlow(glowOn);
    }
    now = null; resize(); repaint();
  };
  bindCanvas();
  light.addEventListener('webglcontextlost', (e) => { e.preventDefault(); glow = null; zoomBox.children[2].hidden = true; }, on);
  const ro = new ResizeObserver(resize); ro.observe(host);
  const io = new IntersectionObserver((en) => { seen = en.at(-1).isIntersecting; if (seen) { queue(); shine(); } }, { rootMargin: '-64px 0px 0px' }); io.observe(host); // the page header covers the first 64px
  resize();
  loadItems().then(start).catch(() => dead || make('p', 'globe3d__error', options.text().failed));

  const relabel = () => {
    const w = options.text(), z = zoomBox.children;
    host.setAttribute('aria-label', w.label); z[0].setAttribute('aria-label', w.zoomIn); z[1].setAttribute('aria-label', w.zoomOut); z[2].setAttribute('aria-label', w.glow); z[2].title = w.glow ?? '';
    repaint(true);
  };
  relabel();

  const getGeo = (code) => { const g = CURRENCY_GEO[code]; return g ? { lat: g[0], lon: g[1], city: g[2], country: g[3], region: g[4], coordStr: fmtCoord(g[0], g[1]) } : null; };
  return {
    setCurrencies(list) { s.byCode = new Map((list ?? []).map((c) => [c.code, c])); repaint(); },
    focusCurrency(code, instant = false, zoomIn = false) {
      s.selected = code; setHover(null);
      const g = getGeo(code);
      if (g) focus(g.lon, g.lat, zoomIn ? Math.max(s.zoom, 1.35) : s.zoom); else queue();
      return g;
    },
    resetView() { const g = getGeo(s.selected); focus(g?.lon ?? 112, g?.lat ?? 4, 1); },
    setLayerMode(mode) { s.mode = mode === 'country' ? 'country' : 'total'; repaint(); },
    setSpcFilter(bucket) { s.filter = bucket || 'all'; repaint(); },
    relabel, setTheme() { repaint(true); },
    resize, getGeo,
    setAutoSpin(flag) { auto = Boolean(flag); rest = 0; tick = performance.now(); queue(); },
    getAutoSpin() { return auto; },
    pause(flag) { still = Boolean(flag); tick = performance.now(); queue(); shine(); },
    setGlow, getGlow() { return Boolean(glow && glowOn); },
    destroy() { dead = true; auto = false; clearTimeout(lostTimer); draw?.destroy?.(); draw = null; off.abort(); ro.disconnect(); io.disconnect(); host.replaceChildren(); }
  };
}
