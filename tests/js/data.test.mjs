import test from 'node:test';
import assert from 'node:assert/strict';
import { convertDetailToBase, resolveActiveModelView } from '../../docs/js/data.js';

// deterministic daily moves; b shares part of a's moves
const moves = (seed) => Array.from({ length: 300 }, (_, i) => Math.sin(seed * (i + 1) * 12.9898) * 0.01);
const path = (r, start) => r.reduce((y, x) => [...y, y.at(-1) * Math.exp(x)], [start]);
const ra = moves(1), rb = moves(2);
const band = (p, w80, w95) => ({ point: [p], lo80: [p * Math.exp(-w80)], hi80: [p * Math.exp(w80)], lo95: [p * Math.exp(-w95)], hi95: [p * Math.exp(w95)] });
const make = (code, r, start, w = 0.05) => {
  const actual = path(r, start), spot = actual.at(-1), fc = band(spot, w * 0.65, w);
  return { code, spot, digits: 4, series: { actual, fitted: actual }, models: { arima: { id: 'arima', fc } }, forecast: { dates: ['d'], ...fc, rw_drift: [spot], conformal: {} } };
};
const sd = (r) => { const m = r.reduce((a, b) => a + b) / r.length; return Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1)); };
const width = (f) => Math.log(f.hi95[0] / f.lo95[0]) / 2;

test('cross-rate band follows how much the cross itself moves', () => {
  const a = make('AAA', ra, 100), b = make('EUR', rb, 1);
  const f = convertDetailToBase(a, 'EUR', b).detail.forecast;
  const ref = Math.max(sd(ra.slice(-250)), sd(rb.slice(-250)));
  const cross = sd(ra.map((x, i) => x - rb[i]).slice(-250));
  assert.ok(Math.abs(width(f) - 0.05 * cross / ref) < 1e-9);
  assert.ok(f.lo95[0] < f.lo80[0] && f.lo80[0] < f.point[0] && f.point[0] < f.hi80[0] && f.hi80[0] < f.hi95[0]);
  assert.equal(f.conformal, null);
});

test('a dollar peg seen from another base inherits that base\'s uncertainty', () => {
  const peg = make('SAR', ra.map(() => 0), 3.75, 1e-5), b = make('IDR', rb, 18000);
  assert.ok(Math.abs(width(convertDetailToBase(peg, 'IDR', b).detail.forecast) - 0.05) < 1e-9);
});

test('with a wilder base, every model keeps its own band in the cross rate', () => {
  const quote = make('SAR', ra.map(() => 0), 3.75, 1e-5), base = make('IDR', rb, 18000);
  const spot = base.spot;
  quote.models.garch = { id: 'garch', fc: quote.models.arima.fc };
  base.models.garch = { id: 'garch', fc: band(spot, 0.08, 0.12) };
  const m = convertDetailToBase(quote, 'IDR', base).detail.models;
  assert.ok(Math.abs(width(m.arima.fc) - 0.05) < 1e-9);
  assert.ok(Math.abs(width(m.garch.fc) - 0.12) < 1e-9);
  // a model that the base does not have falls back to the base's published band
  delete base.models.garch;
  assert.ok(Math.abs(width(convertDetailToBase(quote, 'IDR', base).detail.models.garch.fc) - 0.05) < 1e-9);
});

test('the base against itself is exactly one', () => {
  const b = make('EUR', rb, 1);
  const f = convertDetailToBase(b, 'EUR', b).detail.forecast;
  assert.deepEqual([f.lo95[0], f.point[0], f.hi95[0]], [1, 1, 1]);
});

test('a blend and its members are scored on the same days', () => {
  const m = (id, p) => ({ id, name: id, short_name: id, label: id, mape_1d: 99, oos_pred_1d: p, oos_pred_30d: p, fc: band(1, .1, .2) });
  const d = { digits: 2, recommended_model: 'naive', oos_actual_30d: [100, 100], models: { arima: m('arima', [110, 110]), ets: m('ets', [90, 90]), naive: m('naive', [100, 100]) } };
  const v = resolveActiveModelView(d, ['arima', 'ets']);
  assert.equal(v.mape1d, 0);
  assert.deepEqual(v.memberMape1d.map((x) => x.mape), [10, 10]);
  assert.equal(resolveActiveModelView(d, []).ids[0], 'naive');
});
