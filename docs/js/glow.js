/**
 * Soft pinpoint aura particles around and over the globe:
 * - corona rim embers orbiting slowly outside the limb
 * - gently radiating outer dust fading outward
 * - subtle 3D surface orbs drifting over the front hemisphere
 * Every position follows from a seed and time inside the shader, on a canvas of its own.
 */
const CORONA = 18, AURA = 48, SURFACE = 38;

const VS = `#version 300 es
in vec2 at; in vec4 seed; in vec4 more;
uniform mat3 rot; uniform vec3 view; uniform vec2 size; uniform float time; uniform highp float cam; uniform highp int kind;
out vec2 vQ; out vec3 vP; out float vA; out float vHue;
vec4 project(vec3 p){ return vec4(p.xy * view.xy * view.z, 0., cam - p.z); }
void main(){
  vHue = more.w;
  vQ = at;
  float zLimb = 1.0 / cam;
  float rLimb = sqrt(max(0.0, 1.0 - zLimb * zLimb));
  float dir = seed.x < 0.5 ? 1.0 : -1.0;
  vec3 p;
  float s;

  if (kind == 0) {
    // Tight corona embers orbiting slowly right outside the globe rim
    float ang = seed.y * 6.2831853 + time * dir * mix(0.045, 0.105, seed.z);
    float pulse = 0.5 + 0.5 * sin(time * mix(0.9, 2.0, more.x) + seed.w * 6.2831853);
    float dist = rLimb * (mix(1.03, 1.15, more.y) + (pulse - 0.5) * 0.025);
    vec2 par = (rot * vec3(0.0, 0.0, 1.0)).xy * 0.006;
    p = vec3(cos(ang) * dist + par.x, sin(ang) * dist + par.y, zLimb);
    s = mix(5.0, 9.5, more.z);
    vA = mix(0.28, 0.68, pulse) * mix(0.75, 1.0, more.x);
  } else if (kind == 1) {
    // Soft pinpoint dust radiating outward and fading smoothly with golden-angle respawn
    float rate = mix(0.09, 0.19, seed.z);
    float phase = time * rate + seed.w;
    float life = fract(phase);
    float cycle = floor(phase);
    float swirl = dir * mix(0.05, 0.16, more.x);
    float ang = seed.y * 6.2831853 + cycle * 2.3999632 + swirl * life;
    float easeOut = 1.0 - pow(1.0 - life, 1.55);
    float dist = rLimb * (0.99 + easeOut * mix(0.16, 0.44, more.y));
    vec2 par = (rot * vec3(0.0, 0.0, 1.0)).xy * 0.006;
    p = vec3(cos(ang) * dist + par.x, sin(ang) * dist + par.y, zLimb);
    float fade = sin(life * 3.14159265);
    vA = fade * sqrt(max(fade, 0.0)) * mix(0.42, 0.78, more.z);
    s = mix(4.5, 9.5, seed.x) * (0.65 + (1.0 - life) * 0.42);
  } else {
    // Subtle 3D pinpoint orbs drifting over the front hemisphere of the globe
    float lat = (seed.x - 0.5) * 2.35; // ~+-67 deg
    float lon = seed.y * 6.2831853 + time * mix(0.035, 0.085, seed.z);
    vec3 localP = vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon)) * mix(1.015, 1.045, more.y);
    p = rot * localP;
    float front = smoothstep(0.10, 0.52, p.z);
    float pulse = 0.55 + 0.45 * sin(time * mix(0.8, 1.8, more.x) + seed.w * 6.2831853);
    s = mix(3.8, 7.5, more.z) * (0.72 + 0.28 * max(p.z, 0.0));
    vA = front * pulse * mix(0.32, 0.64, more.x);
  }

  vec4 c = project(p);
  c.xy += at * s / size * 2.0 * c.w;
  gl_Position = c;
  vP = p;

  // Fade softly before canvas edges and above the bottom legend
  vec2 n = c.xy / c.w;
  float low = (n.y + 1.0) * 0.5 * size.y;
  vA *= (1.0 - smoothstep(0.84, 0.97, max(abs(n.x), abs(n.y)))) * smoothstep(26.0, 58.0, low);
}`;
const FS = `#version 300 es
precision highp float;
in vec2 vQ; in vec3 vP; in float vA; in float vHue;
uniform highp int kind; uniform highp float cam; uniform vec3 cool; uniform vec3 warm; uniform float add;
out vec4 o;
void main(){
  // Outer layers stay behind the sphere silhouette; surface orbs (kind == 2) shimmer above it
  if (kind != 2) {
    vec3 d = vec3(vP.xy, vP.z - cam); float l = length(d); d /= l;
    float b = cam * d.z, q = b * b - cam * cam + 1.0;
    if (q > 0.0 && -b < l) discard;
  }

  float r = length(vQ);
  if (r >= 1.0) discard;

  float edge = 1.0 - smoothstep(0.62, 1.0, r);
  float core = exp(-r * r * 34.0);
  float halo = exp(-r * r * 6.5) * 0.38;
  float shape = (core + halo) * edge;

  vec3 darkTint = mix(mix(vec3(0.95, 0.94, 0.99), cool, 0.55), warm, smoothstep(0.65, 1.0, vHue) * 0.75);
  vec3 lightTint = mix(cool, warm, smoothstep(0.55, 1.0, vHue) * 0.65);
  vec3 tint = mix(lightTint, darkTint, add);
  vec3 c = mix(tint, vec3(1.0), add * smoothstep(0.35, 1.0, core) * 0.75);

  float layerGain = kind == 2 ? mix(0.58, 0.84, add) : mix(0.68, 0.92, add);
  float a = clamp(shape * vA * layerGain, 0.0, 1.0);
  o = vec4(c * a, a * (1.0 - add * 0.75));
}`;

/** Same picture on every visit: a small seeded generator instead of Math.random. */
function seeds(n, start) {
  let s = start;
  return Float32Array.from({ length: n * 8 }, () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; });
}

/** Returns null without WebGL2. draw(view, seconds) takes the view of the globe; cam is its camera distance. */
export function createGlow(canvas, cam) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false });
  if (!gl) return null;
  const P = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(P, s);
  }
  gl.linkProgram(P);
  if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(P));
  gl.useProgram(P);
  const U = Object.fromEntries(['rot', 'view', 'size', 'time', 'cam', 'kind', 'cool', 'warm', 'add'].map((k) => [k, gl.getUniformLocation(P, k)]));
  const part = (corners, count, start) => {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const attr = (name, size, stride, off, step) => {
      const l = gl.getAttribLocation(P, name);
      gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, stride, off); gl.vertexAttribDivisor(l, step);
    };
    const fill = (data) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); };
    fill(new Float32Array(corners)); attr('at', 2, 8, 0, 0);
    fill(seeds(count, start)); attr('seed', 4, 32, 0, 1); attr('more', 4, 32, 16, 1);
    return { vao, points: corners.length / 2, count };
  };
  const quad = [-1, -1, 1, -1, -1, 1, 1, 1];
  const parts = [part(quad, CORONA, 17), part(quad, AURA, 73), part(quad, SURFACE, 131)];
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.uniform1f(U.cam, cam);
  return {
    /** On a dark page the light adds up; on a light page it is drawn as ink. */
    theme(t) { gl.uniform3fv(U.cool, t.glowCool); gl.uniform3fv(U.warm, t.glowWarm); gl.uniform1f(U.add, t.dark ? 1 : 0); },
    draw(v, seconds) {
      gl.viewport(...(v.box ?? [0, 0, canvas.width, canvas.height])); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniformMatrix3fv(U.rot, false, v.rot); gl.uniform3f(U.view, v.sx, v.sy, v.zoom); gl.uniform2f(U.size, v.w, v.h); gl.uniform1f(U.time, seconds);
      parts.forEach((p, kind) => { gl.uniform1i(U.kind, kind); gl.bindVertexArray(p.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, p.points, p.count); });
    },
    clear() { gl.clear(gl.COLOR_BUFFER_BIT); }
  };
}
