/**
 * Light around the globe: comet trails and four-pointed glints. Decoration only, it shows no data,
 * so it stays away from the pink and lavender that mean weaker and stronger.
 * Every position follows from a seed and the time inside the shader, on a canvas of its own,
 * so the map is not redrawn and no particle is moved in JavaScript.
 */
const TRAILS = 60, STEPS = 32, GLINTS = 64;

const VS = `#version 300 es
in vec2 at; in vec4 seed; in vec4 more;
uniform mat3 rot; uniform vec3 view; uniform vec2 size; uniform float time; uniform highp float cam; uniform highp int kind;
out vec2 vQ; out vec3 vP; out float vA; out float vHue;
vec4 project(vec3 p){ return vec4(p.xy * view.xy * view.z, 0., cam - p.z); }
// Orbits lean at most about 40 degrees, all in one direction, so the trails read as one current
vec3 orbit(float a){
  float lean = .7 * sqrt(seed.x), turn = seed.y * 6.28318;
  vec3 n = vec3(sin(lean) * cos(turn), cos(lean), sin(lean) * sin(turn)), u = normalize(cross(n, vec3(0, 0, 1))), v = cross(n, u);
  float h = (more.y * 2. - 1.) * .78, r = 1.05 + .3 * more.z * more.z + .02 * sin(a * 3. + seed.x * 9.);
  return rot * (((u * cos(a) + v * sin(a)) * sqrt(1. - h * h) + n * (h + .04 * sin(a * 2. + seed.y * 9.))) * r);
}
void main(){
  vHue = more.w; vQ = at;
  float life, fade;
  if (kind != 1) {
    life = fract(time / mix(10., 19., seed.z) + seed.w);
    fade = smoothstep(0., .2, life) * (1. - smoothstep(.7, 1., life)) * mix(.5, 1., more.x);
  }
  float head = seed.w * 40. - time * mix(.09, .2, more.x), len = mix(.5, 1.25, seed.z);
  if (kind == 0) { // the trail: a ribbon that is widest just behind the head
    vec3 p = orbit(head + at.x * len);
    vec4 c = project(p), d = project(orbit(head + (at.x + .02) * len));
    vec2 along = (c.xy / c.w - d.xy / d.w) * size, side = normalize(vec2(-along.y, along.x) + 1e-5);
    float wide = 8. * (1. - .8 * at.x) * mix(.7, 1.2, more.x);
    c.xy += side * at.y * wide / size * 2. * c.w;
    gl_Position = c; vP = p; vA = at.x > 0. ? pow(1. - at.x, 1.8) * fade : 0.;
  } else {
    vec3 p; float s, a = 0.;
    if (kind == 2) { p = orbit(head + .012); s = mix(13., 24., more.x); vA = fade; } // light at the head
    else { // a glint that flares up, turns slowly and goes out
      float z = seed.x * 2. - 1., t = seed.y * 6.28318, w = sqrt(1. - z * z);
      life = fract(time / mix(4., 9., seed.z) + seed.w); vA = pow(max(0., sin(life * 3.14159)), 5.);
      p = rot * (vec3(w * cos(t), z, w * sin(t)) * (1.05 + .5 * more.z));
      a = .3 * sin(seed.w * 20. + time * .1); s = mix(10., 28., more.y * more.y) * (.6 + .4 * vA);
    }
    vec4 c = project(p); c.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * at * s / size * 2. * c.w;
    gl_Position = c; vP = p;
  }
  // nothing is cut off at the frame, and the legend at the bottom stays clear
  vec2 n = gl_Position.xy / gl_Position.w; float low = (n.y + 1.) * .5 * size.y;
  vA *= (1. - smoothstep(.86, .98, max(abs(n.x), n.y))) * smoothstep(34., 74., low);
}`;
const FS = `#version 300 es
precision highp float;
in vec2 vQ; in vec3 vP; in float vA; in float vHue;
uniform highp int kind; uniform highp float cam; uniform vec3 cool; uniform vec3 warm; uniform float add;
out vec4 o;
void main(){
  // the globe hides what is behind it; in front of the map the light is faint, so the map stays readable
  vec3 d = vec3(vP.xy, vP.z - cam); float l = length(d); d /= l;
  float b = cam * d.z, q = b * b - cam * cam + 1.; // q > 0: the line of sight meets the globe
  float over = smoothstep(-.06, .1, q);
  if (q > 0. && -b < l) discard;
  float x = abs(vQ.x), y = abs(vQ.y), core, halo;
  if (kind == 0) {
    float edge = 1. - smoothstep(.7, 1., y);
    core = exp(-y * y * 38.) * edge; halo = exp(-y * y * 4.5) * .4 * edge;
  } else if (kind == 2) {
    float r = length(vQ), edge = 1. - smoothstep(.6, 1., r);
    core = exp(-r * r * 70.) * edge; halo = exp(-r * r * 7.) * .5 * edge;
  } else {
    float r = length(vQ);
    core = exp(-r * r * 90.) + (exp(-y * 26.) * exp(-x * 4.5) + exp(-x * 26.) * exp(-y * 4.5)) * .8;
    halo = exp(-r * r * 9.) * .22;
    float edge = 1. - smoothstep(.7, 1., max(x, y)); core *= edge; halo *= edge;
  }
  vec3 tint = mix(cool, warm, vHue);
  float a = clamp((core + halo) * vA * mix(1., .3, over), 0., 1.);
  vec3 c = mix(tint, vec3(1.), add * clamp(core - .25, 0., 1.) * .85); // white-hot centre on the dark theme
  o = vec4(c * a, a * (1. - add * .9));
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
  const ribbon = Array.from({ length: STEPS + 1 }, (_, i) => [(i / STEPS) ** 2, -1, (i / STEPS) ** 2, 1]).flat(); // shorter steps near the head
  const parts = [part(ribbon, TRAILS, 7), part([-1, -1, 1, -1, -1, 1, 1, 1], GLINTS, 99), part([-1, -1, 1, -1, -1, 1, 1, 1], TRAILS, 7)];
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
