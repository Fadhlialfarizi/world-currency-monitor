import test from 'node:test';
import assert from 'node:assert/strict';
import { createGlow } from '../../docs/js/glow.js';

// Records what is asked of WebGL. It draws nothing.
function fakeGl() {
  const log = { shaders: [], draws: [], clears: 0 };
  const own = {
    shaderSource: (_, src) => log.shaders.push(src),
    getShaderParameter: () => true, getProgramParameter: () => true,
    drawArraysInstanced: (...a) => log.draws.push(a), clear: () => { log.clears += 1; },
  };
  const gl = new Proxy({}, { get: (_, key) => own[key] || (/^[A-Z_0-9]+$/.test(String(key)) ? 1 : () => ({})) });
  return { gl, log };
}
const canvas = (gl) => ({ getContext: () => gl, width: 300, height: 200, clientWidth: 300, clientHeight: 200 });

test('the light is left out where WebGL2 is missing', () => {
  assert.equal(createGlow(canvas(null), 3), null);
});

test('uniforms used by both shaders have the same precision', () => {
  // A mismatch only shows as a link error in the browser, and then the light is silently missing
  const { gl, log } = fakeGl();
  createGlow(canvas(gl), 3);
  const uniforms = (src) => new Map([...src.matchAll(/uniform\s+((?:highp|mediump|lowp)\s+)?(\w+)\s+(\w+)\s*;/g)].map((m) => [m[3], `${m[1] || ''}${m[2]}`]));
  const [a, b] = log.shaders.map(uniforms);
  const both = [...a.keys()].filter((k) => b.has(k));
  assert.ok(both.length > 0);
  for (const k of both) { assert.equal(a.get(k), b.get(k), k); assert.match(a.get(k), /^highp /, k); }
});

test('a scene is drawn in its own box, which may be larger than the canvas', () => {
  const { gl } = fakeGl(), boxes = [];
  const spy = new Proxy(gl, { get: (t, k) => (k === 'viewport' ? (...a) => boxes.push(a) : t[k]) });
  const glow = createGlow(canvas(spy), 3), v = { rot: new Array(9).fill(0), sx: 1, sy: 1, zoom: 1, w: 900, h: 900 };
  glow.draw(v, 1); glow.draw({ ...v, box: [-300, -500, 900, 900] }, 1);
  assert.deepEqual(boxes, [[0, 0, 300, 200], [-300, -500, 900, 900]]);
});
