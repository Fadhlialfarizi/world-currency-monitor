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
import { createGlow } from './glow.js?v=1';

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
uniform int mode; uniform ivec2 hot; uniform vec3 hi; uniform vec3 lo; uniform vec3 line; uniform vec3 ink; uniform sampler2D codes;
out vec4 o;
float ruler(float v, float s, float w){ float g = abs(fract(v / s - .5) - .5) * s; return w > s * .5 ? 0. : 1. - smoothstep(0., w * 1.2, g); }
bool lit(int k){ if (vI < 0 || k < 0) return false; return int(texelFetch(codes, ivec2(vI, 0), 0).r + .5) == k; }
void main(){
  if (mode == 2) { int k = vI + 1; o = vec4(float(k & 255) / 255., float(k >> 8) / 255., 0., 1.); return; }
  if (mode == 3) { bool h = lit(hot.x) || lit(hot.y); float a = h ? 1. : .6; o = vec4((h ? ink : line) * a, a); return; }
  vec3 n = normalize(vN);
  float light = max(dot(n, normalize(vec3(-.45, .6, .75))), 0.);
  if (mode == 0) {
    vec3 c = mix(lo, hi, light);
    float lat = degrees(asin(clamp(vDir.y, -1., 1.))), lon = degrees(atan(vDir.x, vDir.z));
    float w = min(fwidth(lon), fwidth(degrees(atan(-vDir.x, -vDir.z)))); // atan jumps at longitude 180
    float g = max(ruler(lat, 30., fwidth(lat)), abs(lat) > 75. ? 0. : ruler(lon, 30., w));
    o = vec4(mix(c, ink, g * .07), 1.); return;
  }
  vec3 c = vCol * (.72 + .36 * light);
  if (lit(hot.x)) c = mix(c, ink, .22);
  o = vec4(c, 1.);
}`;

function createGl(canvas, mesh, items) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!gl) return null;
  const shader = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const P = gl.createProgram();
  gl.attachShader(P, shader(gl.VERTEX_SHADER, VS)); gl.attachShader(P, shader(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(P);
  if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(P));
  gl.useProgram(P);
  const U = Object.fromEntries(['rot', 'view', 'pick', 'data', 'codes', 'lift', 'mode', 'hot', 'hi', 'lo', 'line', 'ink'].map((k) => [k, gl.getUniformLocation(P, k)]));
  const vao = {};
  for (const k of ['sphere', 'land', 'line']) {
    vao[k] = gl.createVertexArray(); gl.bindVertexArray(vao[k]);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, mesh[k], gl.STATIC_DRAW);
    for (const [name, size, off] of [['pos', 3, 0], ['idx', 1, 12]]) {
      const l = gl.getAttribLocation(P, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 16, off);
    }
  }
  const texture = (slot) => {
    gl.activeTexture(gl.TEXTURE0 + slot); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST);
  };
  // countries that share a currency light up together
  const codes = [...new Set(items.map((it) => it.code))];
  const codeOf = (code) => (code ? codes.indexOf(code) : -1);
  texture(1); gl.uniform1i(U.codes, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, items.length, 1, 0, gl.RED, gl.FLOAT, new Float32Array(items.map((it) => codeOf(it.code))));
  texture(0); gl.uniform1i(U.data, 0);
  // 1 x 1 target to read the country under the pointer
  const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  for (const [fmt, at] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT16, gl.DEPTH_ATTACHMENT]]) {
    const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, fmt, 1, 1);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, rb);
  }
  gl.enable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const px = new Uint8Array(4);
  const pass = (mode, part, prim) => { gl.uniform1i(U.mode, mode); gl.bindVertexArray(vao[part]); gl.drawArrays(prim, 0, mesh[part].length / 4); };
  const common = (v) => { gl.uniformMatrix3fv(U.rot, false, v.rot); gl.uniform3f(U.view, v.sx, v.sy, v.zoom); gl.uniform1f(U.lift, 0); gl.uniform2i(U.hot, codeOf(v.hover), codeOf(v.selected)); };
  return {
    paint(values) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, items.length, 1, 0, gl.RGBA, gl.FLOAT, values); },
    theme(t) { gl.uniform3fv(U.hi, t.seaHi); gl.uniform3fv(U.lo, t.seaLo); gl.uniform3fv(U.line, t.line); gl.uniform3fv(U.ink, t.ink); },
    draw(v) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(...(v.box ?? [0, 0, canvas.width, canvas.height]));
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      common(v); gl.uniform4f(U.pick, 0, 0, 1, 1);
      pass(0, 'sphere', gl.TRIANGLES); pass(1, 'land', gl.TRIANGLES);
      gl.enable(gl.BLEND); gl.uniform1f(U.lift, 0.0012); pass(3, 'line', gl.LINES); gl.disable(gl.BLEND);
    },
    pick(v, x, y) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, 1, 1); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      common(v); gl.uniform4f(U.pick, (x / v.w) * 2 - 1, 1 - (y / v.h) * 2, v.w, v.h);
      pass(2, 'sphere', gl.TRIANGLES); pass(2, 'land', gl.TRIANGLES);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return items[px[0] + px[1] * 256 - 1]?.code ?? null;
    }
  };
}

/** Without WebGL2: a flat map with the same colours, hover and selection. */
function createFlat(host, items) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '-180 -84 360 144'); svg.setAttribute('class', 'globe-flat');
  const ring = (raw) => {
    const r = unwrap(raw), x = r.map((q) => q[0]);
    const at = (d) => `M${r.map((q) => `${(q[0] + d).toFixed(2)} ${(-q[1]).toFixed(2)}`).join('L')}Z`;
    return at(0) + (Math.max(...x) > 180 ? at(-360) : '') + (Math.min(...x) < -180 ? at(360) : '');
  };
  svg.innerHTML = items.map((it) => `<path data-code="${it.code ?? ''}" d="${it.polygons.flat().map(ring).join('')}"/>`).join('');
  host.append(svg);
  const paths = [...svg.children];
  let t = null;
  return {
    paint(values) { paths.forEach((p, i) => p.setAttribute('fill', toCss([...values.slice(4 * i, 4 * i + 3)]))); },
    theme(next) { t = next; },
    draw(v) { paths.forEach((p) => { const on = p.dataset.code && (p.dataset.code === v.hover || p.dataset.code === v.selected); p.setAttribute('stroke', toCss(on ? t.ink : t.line)); p.setAttribute('stroke-width', on ? 0.9 : 0.2); }); },
    pick(v, x, y) { const b = host.getBoundingClientRect(); return document.elementFromPoint(b.left + x, b.top + y)?.dataset?.code || null; }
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
  const canvas = make('canvas', 'globe3d__canvas');
  const light = make('canvas', 'globe3d__glow'); light.setAttribute('aria-hidden', 'true');
  const live = make('span', 'sr-only'); live.setAttribute('aria-live', 'polite');
  const zoomBox = make('div', 'globe-zoom-stack', '<button type="button" class="globe-zoom-btn" data-zoom="1.3">+</button><button type="button" class="globe-zoom-btn" data-zoom="0.77">−</button><button type="button" class="globe-zoom-btn" data-glow hidden><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 1.5c.7 6.6 3.2 9.4 10.5 10.5C15.2 13.1 12.7 15.9 12 22.5 11.3 15.9 8.8 13.1 1.5 12 8.8 10.9 11.3 8.1 12 1.5Z"/></svg></button>');
  const legend = make('div', 'globe3d__legend');
  const tip = make('div', 'globe-tooltip'); tip.setAttribute('aria-hidden', 'true');

  const s = { items: [], byCode: new Map(), selected: null, hover: null, mode: 'total', filter: 'all', lon: 112, lat: 4, zoom: 1, W: 0, H: 0 };
  let draw = null, now = null, from = null, to = null, morph = 0, turn = null, spin = null, queued = false, seen = true, dead = false;
  let still = false, auto = false, rest = 0, tick = 0; // slow rotation, off until a caller turns it on; it waits after every interaction
  const off = new AbortController(), on = { signal: off.signal };

  // A scene draws a square larger than the canvas, so the light is not cut off beside the globe
  const frameOf = (ratio) => {
    if (!scene) return {};
    const { x, y, r } = scene(s.W, s.H), d = 2 * r / FIT * 1.6;
    return { w: d, h: d, zoom: 1 / 1.6, box: [x - d / 2, s.H - y - d / 2, d, d].map((n) => Math.round(n * ratio)) };
  };
  const view = (ratio = canvas.width / s.W) => {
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
    if (queued || t - glowLast > 30) { glowLast = t; if (s.W && s.H) glow.draw(view(light.width / s.W), t / 1000); }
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
    if (s.W && s.H) { draw.draw(view()); if (still && glowOn) glow?.draw(view(light.width / s.W), (glowLast || 4e4) / 1000); }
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
    if (!w || !h || (w === s.W && h === s.H && canvas.width === Math.round(w * dpr))) return;
    s.W = w; s.H = h; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const soft = Math.min(1.5, dpr); light.width = Math.round(w * soft); light.height = Math.round(h * soft); // soft light needs fewer pixels
    queue();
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
    if (!was) { if (e.pointerType !== 'touch' && !e.target.closest('button')) setHover(draw.pick(view(), ...p), p); return; }
    const dx = p[0] - was[0], dy = p[1] - was[1], before = gap();
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved < 5) return;
    if (s.hover) setHover(null);
    ptr.set(e.pointerId, p);
    const k = 60 / ((FIT * Math.min(s.W, s.H)) / 2 * s.zoom) / ptr.size;
    move(-dx * k, dy * k);
    if (before) s.zoom = clamp((s.zoom * gap()) / before, ...ZOOM);
    const dt = Math.max(1, e.timeStamp - last.t);
    last = { t: e.timeStamp, x: 0.6 * last.x - (0.4 * dx * k) / dt, y: 0.6 * last.y + (0.4 * dy * k) / dt };
    queue();
  }, on);
  const release = (e) => {
    rest = performance.now() + 3200;
    if (!ptr.delete(e.pointerId) || ptr.size || e.type === 'pointercancel') return;
    if (moved < 5) choose(draw.pick(view(), ...xy(e)));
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
    const step = 10 / s.zoom, m = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (m) { spin = turn = null; move(...m); } else if (e.key === '+' || e.key === '=') zoomBy(1.3);
    else if (e.key === '-') zoomBy(0.77);
    else if (e.key === 'Enter') choose(draw.pick(view(), s.W / 2, s.H / 2));
    else return;
    e.preventDefault();
    if (m) { s.hover = draw.pick(view(), s.W / 2, s.H / 2); const c = s.byCode.get(s.hover); live.textContent = c ? options.say(c) : ''; }
    queue();
  }, on);
  host.addEventListener('blur', () => setHover(null), on);

  const start = ({ items, mesh }) => {
    if (dead) return;
    s.items = items;
    try { draw = createGl(canvas, mesh, items); } catch (e) { console.warn('WebGL2 not used:', e.message); }
    if (!draw) { canvas.remove(); light.remove(); draw = createFlat(host, items); }
    else {
      try { glow = createGlow(light, CAM); } catch (e) { console.warn('Globe light not used:', e.message); }
      zoomBox.children[2].hidden = !glow; setGlow(glowOn);
    }
    now = null; repaint();
  };
  light.addEventListener('webglcontextlost', (e) => { e.preventDefault(); glow = null; zoomBox.children[2].hidden = true; }, on);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); draw = null; }, on);
  canvas.addEventListener('webglcontextrestored', () => loadItems().then(start), on);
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
    destroy() { dead = true; auto = false; off.abort(); ro.disconnect(); io.disconnect(); host.replaceChildren(); }
  };
}
