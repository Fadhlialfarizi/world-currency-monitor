// The small part of a browser that the canvas modules need, so they can run under node --test.
// Frames and timers run only when a test asks for them.
const frames = [];
export const drawn = []; // every point the fake canvas was asked to draw
export const byId = new Map();

const ctx = new Proxy({}, {
  get: (o, k) => {
    if (k in o) return o[k];
    if (k === 'measureText') return () => ({ width: 40 });
    if (k === 'getImageData') return () => ({ data: [90, 90, 90, 255] });
    if (String(k).startsWith('create')) return () => ({ addColorStop() {} });
    return (...a) => { if (k === 'moveTo' || k === 'lineTo') drawn.push([a[0], a[1]]); if (k === 'fill' || k === 'fillRect') drawn.push(k); };
  },
  set: (o, k, v) => { o[k] = v; return true; }
});

export class El extends EventTarget {
  constructor(tag = 'div') {
    super();
    const on = new Set();
    Object.assign(this, { tag, style: { setProperty() {} }, dataset: {}, children: [], attrs: {}, textContent: '', clientWidth: 800, clientHeight: 400, offsetWidth: 100, offsetHeight: 50 });
    this.classList = { add: (...c) => c.forEach((x) => on.add(x)), remove: (...c) => c.forEach((x) => on.delete(x)), toggle: (c, f) => (f ?? !on.has(c) ? on.add(c) : on.delete(c)), contains: (c) => on.has(c) };
  }
  // markup is kept as text; only its buttons become elements
  get innerHTML() { return this.html ?? ''; }
  set innerHTML(v) { this.html = v; this.children = []; for (const _ of String(v).matchAll(/<button/g)) this.append(new El('button')); }
  getContext(kind) { return kind === '2d' ? ctx : null; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 400, right: 800, bottom: 400 }; }
  append(...n) { this.children.push(...n); for (const c of n) c.parent = this; }
  appendChild(n) { this.append(n); return n; }
  replaceChildren(...n) { this.children = []; this.append(...n); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  removeAttribute(k) { delete this.attrs[k]; }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  closest() { return null; }
  setPointerCapture() {}
  releasePointerCapture() {}
  find(test) { for (const c of this.children) { const hit = test(c) ? c : c.find?.(test); if (hit) return hit; } return null; }
}

const page = new El('document');
Object.assign(page, { documentElement: new El('html'), head: new El('head'), body: new El('body'), hidden: false, createElement: (t) => new El(t), createElementNS: (_, t) => new El(t), getElementById: (id) => byId.get(id) ?? null, elementFromPoint: () => ({ dataset: { code: 'IDR' } }) });
class Observer { observe() {} disconnect() {} }
const define = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
define('document', page);
define('window', globalThis);
const windowEvents = new EventTarget();
for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent']) define(k, windowEvents[k].bind(windowEvents));
define('devicePixelRatio', 1);
define('matchMedia', () => ({ matches: false, addEventListener() {} }));
define('getComputedStyle', () => ({ getPropertyValue: () => '' }));
define('ResizeObserver', Observer);
define('IntersectionObserver', Observer);
define('requestAnimationFrame', (f) => frames.push(f));
define('cancelAnimationFrame', (id) => { frames[id - 1] = null; });
define('top', globalThis); define('self', globalThis);

export function mount(id) { const e = new El(); byId.set(id, e); return e; }
export function fire(target, type, props = {}) { target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { clientX: 0, clientY: 0, pointerId: 1, pointerType: 'mouse' }, props)); }

let clock = performance.now();
/** Runs n animation frames, 20 ms apart. Returns how many callbacks actually ran. */
export function runFrames(n = 1) {
  let ran = 0;
  for (let i = 0; i < n; i++) {
    clock += 20;
    const now = frames.map((f) => f); const len = frames.length;
    for (let k = 0; k < len; k++) if (now[k]) { frames[k] = null; now[k](clock); ran++; }
  }
  return ran;
}
