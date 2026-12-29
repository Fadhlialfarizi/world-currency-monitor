/** SVG charts drawn to the size of their box, with a crosshair for mouse, touch and arrow keys. */
const line = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
const area = (top, low) => `${line(top)}${line([...low].reverse()).replace('M', 'L')}Z`;

export function niceTicks(lo, hi, n = 5) {
  const raw = (hi - lo) / n || 1, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

const observers = new WeakMap();
/**
 * draw({ x(i), y(v), w, h, left, right, top, bottom }) returns SVG; tip(i) returns the text for point i.
 * n = number of points along x, domain = [low, high].
 */
function plot(host, { n, domain, dates, height = 300, right = 14, label, fmt, fmtDate, draw, tip, ticks }) {
  const paint = () => {
    const w = host.clientWidth;
    if (!w) return;
    const h = Math.max(110, host.clientHeight || height), top = 12, bottom = 26, tk = ticks ?? niceTicks(...domain);
    const left = 12 + 7.4 * Math.max(...tk.map((v) => fmt(v).length));
    const x = (i) => left + (i / Math.max(1, n - 1)) * (w - left - right);
    const y = (v) => top + ((domain[1] - v) / (domain[1] - domain[0])) * (h - top - bottom);
    const every = Math.ceil(n / Math.max(2, Math.floor((w - left) / 110)));
    let axis = tk.map((v) => `<line class="rule" x1="${left}" x2="${w - right}" y1="${y(v)}" y2="${y(v)}"/><text x="${left - 8}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`).join('');
    for (let i = 0; i < n; i += every) {
      const near = x(i) > w - right - 40;
      axis += `<text x="${x(i)}" y="${h - 6}" text-anchor="${near ? 'end' : i ? 'middle' : 'start'}">${fmtDate(dates[i])}</text>`;
    }
    host.innerHTML = `<svg viewBox="0 0 ${w} ${h}" height="${h}" role="img" aria-label="${label}" tabindex="0">${axis}${draw({ x, y, w, h, left, right, top, bottom })}<line class="hair" y1="${top}" y2="${h - bottom}" hidden/></svg><div class="tip" hidden></div>`;
    const svg = host.firstChild, hair = svg.lastChild, box = host.lastChild;
    let at = n - 1;
    const show = (i) => {
      at = Math.min(n - 1, Math.max(0, i));
      hair.removeAttribute('hidden'); hair.setAttribute('x1', x(at)); hair.setAttribute('x2', x(at));
      box.hidden = false; box.innerHTML = tip(at);
      box.style.top = '8px'; box.style.left = `${x(at) + 14 + box.offsetWidth > w ? Math.max(0, x(at) - box.offsetWidth - 14) : x(at) + 14}px`;
    };
    const hide = () => { hair.setAttribute('hidden', ''); box.hidden = true; };
    svg.onpointermove = svg.onpointerdown = (e) => show(Math.round(((e.clientX - svg.getBoundingClientRect().left - left) / (w - left - right)) * (n - 1)));
    svg.onpointerleave = svg.onblur = hide;
    svg.onkeydown = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); show(at + d); } };
  };
  observers.get(host)?.disconnect();
  let last = '';
  const ro = new ResizeObserver(() => { const size = `${host.clientWidth} ${host.clientHeight}`; if (size !== last) { last = size; paint(); } });
  observers.set(host, ro); ro.observe(host);
}

/** Control chart: values against a centre line and limits, with points beyond the limit marked by direction. */
export function controlPlot(host, { dates, values, warn, crit, second, split, splitLabel, limitLabel, ...o }) {
  const all = second ? values.concat(second) : values, peak = Math.max(...all.map(Math.abs));
  // one extreme day would flatten the rest, so it sits on the edge of the chart; its tooltip has the real value
  const top = Math.max(warn * 1.25, Math.min(peak * 1.05, warn * 4));
  plot(host, {
    n: values.length, domain: [-top, top], dates, right: 14, ...o,
    draw: ({ x, y: at, w, left, right, h, bottom }) => {
      const y = (v) => at(Math.max(-top, Math.min(top, v)));
      const hline = (v, cls) => `<line class="${cls}" x1="${left}" x2="${w - right}" y1="${y(v)}" y2="${y(v)}"/>`;
      const marks = all.map((v, k) => { const i = k % values.length; return Math.abs(v) > warn ? `<circle cx="${x(i)}" cy="${y(v)}" r="${Math.abs(v) > crit ? 6 : 4.5}" fill="var(${v > 0 ? '--weak' : '--strong'})" stroke="var(--card)"/>` : ''; }).join('');
      const s = split > 0 ? `<line class="hair" x1="${x(split)}" x2="${x(split)}" y1="12" y2="${h - bottom}"/><text x="${x(split) + (x(split) > w * 0.6 ? -6 : 6)}" y="${h - bottom - 6}" text-anchor="${x(split) > w * 0.6 ? 'end' : 'start'}">${splitLabel}</text>` : '';
      return `<rect x="${left}" y="${y(warn)}" width="${w - left - right}" height="${y(-warn) - y(warn)}" fill="var(--soft)" opacity=".55"/>${s}${hline(0, 'centre')}${hline(warn, 'limit')}${hline(-warn, 'limit')}${crit < top ? hline(crit, 'far') + hline(-crit, 'far') : ''}<text x="${w - right}" y="${y(warn) - 6}" text-anchor="end">${limitLabel}</text>${second ? `<path class="trace" d="${line(second.map((v, i) => [x(i), y(v)]))}"/>` : ''}<path class="trace" d="${line(values.map((v, i) => [x(i), y(v)]))}"/>${marks}`;
    }
  });
}

/** Past rates and the range ahead. */
export function rangePlot(host, { dates, past, fc, ...o }) {
  const n = past.length + fc.point.length, k = past.length - 1, last = past[k];
  const v = past.concat(fc.lo95, fc.hi95), lo = Math.min(...v), hi = Math.max(...v), pad = (hi - lo) * 0.06 || hi * 0.001;
  plot(host, {
    n, domain: [lo - pad, hi + pad], dates, ...o,
    draw: ({ x, y }) => {
      const f = (a) => [[x(k), y(last)], ...a.map((q, i) => [x(k + 1 + i), y(q)])];
      return `<path d="${area(f(fc.hi95), f(fc.lo95))}" fill="var(--band)"/><path d="${area(f(fc.hi80), f(fc.lo80))}" fill="var(--band2)"/><path class="trace" d="${line(past.map((q, i) => [x(i), y(q)]))}"/><path class="trace" stroke-dasharray="5 4" d="${line(f(fc.point))}"/><circle cx="${x(k)}" cy="${y(last)}" r="4" fill="var(--ink)"/>`;
    }
  });
}

export const DASHES = ['', '8 4', '2 4', '10 3 2 3'];
export const HUES = ['--ink', '--weak', '--strong', '--centre'];
/** Several currencies from a common start of 100. */
export function comparePlot(host, { dates, series, ...o }) {
  const v = series.flatMap((s) => s.values), lo = Math.min(...v), hi = Math.max(...v), pad = (hi - lo) * 0.06 || 1;
  plot(host, {
    n: dates.length, domain: [lo - pad, hi + pad], dates, right: 48, height: 340, ...o,
    draw: ({ x, y }) => {
      // end labels pushed apart so they never overlap
      const ends = series.map((s, i) => ({ i, at: y(s.values.at(-1)) })).sort((a, b) => a.at - b.at);
      ends.forEach((e, k) => { if (k) e.at = Math.max(e.at, ends[k - 1].at + 16); });
      return series.map((s, i) => `<path class="trace" style="stroke:var(${HUES[i]})" stroke-dasharray="${DASHES[i]}" d="${line(s.values.map((q, j) => [x(j), y(q)]))}"/>`).join('')
        + ends.map((e) => `<text x="${x(dates.length - 1) + 8}" y="${e.at + 4}" style="fill:var(${HUES[e.i]});font-weight:650">${series[e.i].code}</text>`).join('');
    }
  });
}
