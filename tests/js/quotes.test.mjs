import test from 'node:test';
import assert from 'node:assert/strict';
import * as main from '../../docs/js/data.js?v=13';
import * as classic from '../../docs/classic/js/data.js';

const close = (actual, expected) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
function make(code, start, previous, spot) {
  // The 21-day reference deliberately differs from the R pipeline's 22-day reference.
  const actual = [start, ...Array(20).fill(start * 1.5), previous, spot];
  const band = { point: [spot], lo80: [spot * 0.9], hi80: [spot * 1.1], lo95: [spot * 0.8], hi95: [spot * 1.2] };
  return {
    code, spot, chg_1d_pct: (spot / previous - 1) * 100, chg_30d_pct: (spot / start - 1) * 100,
    series: { actual, fitted: actual, dates: actual.map((_, i) => String(i)) },
    forecast: { ...band, dates: ['next'], rw_drift: [spot] }
  };
}

test('Classic shares geography, conversions and the in-flight cache with the main page', () => {
  for (const key of ['CURRENCY_GEO', 'convertDetailToBase', 'invertDetailQuote', 'fetchCurrencyDetail']) {
    assert.equal(classic[key], main[key]);
  }
});

test('the IDR/EUR daily move reverses sign from IDR/USD and uses the same monthly dates', () => {
  const idr = make('IDR', 18229.09, 18432.61, 18422.17);
  const eur = make('EUR', 0.92, 0.93568, 0.93432);
  const source = structuredClone(idr);
  const cross = main.convertDetailToBase(idr, 'EUR', eur).detail;
  assert.ok(idr.chg_1d_pct < 0);
  close(cross.chg_1d_pct, 0.08883921341076295);
  close(cross.chg_30d_pct, (18422.17 / 0.93432 / (18229.09 / 0.92) - 1) * 100);
  const flip = classic.invertDetailQuote(cross);
  close(flip.chg_1d_pct, (0.93432 / 18422.17 / (0.93568 / 18432.61) - 1) * 100);
  close(flip.chg_30d_pct, (0.93432 / 18422.17 / (0.92 / 18229.09) - 1) * 100);
  close(main.invertDetailQuote(idr).chg_30d_pct, -1.0480849975871398);
  close(flip.forecast.lo95[0], 1 / cross.forecast.hi95[0]);
  assert.deepEqual(idr, source);
});

test('inversion uses reciprocal growth, and a currency against itself never moves', () => {
  const a = make('EUR', 100, 100, 110);
  close(main.invertDetailQuote(a).chg_1d_pct, -100 / 11);
  const self = classic.convertDetailToBase(a, 'EUR', a).detail;
  assert.deepEqual([self.spot, self.chg_1d_pct, self.chg_30d_pct], [1, 0, 0]);
  assert.equal(main.convertDetailToBase(a, 'USD', null).detail, a);
});

test('the colour follows the selected currency, also when the rate is flipped', () => {
  const idr = make('IDR', 100, 100, 110);
  const flip = main.invertDetailQuote(idr);
  assert.ok(main.weakening(idr, idr.chg_1d_pct) > 0);
  assert.ok(flip.chg_1d_pct < 0 && main.weakening(flip, flip.chg_1d_pct) > 0);
  assert.equal(main.weakening(flip, null), null);
});

test('short or invalid history yields no change, and 260 steps require 261 observations', () => {
  for (const v of [0, null, Infinity, NaN, -1]) assert.equal(main.changePct([v, 1], 1), null);
  assert.equal(main.changePct(Array(22).fill(1), 22), null);
  assert.equal(main.changePct(Array(260).fill(1), 260), null);
  close(main.changePct([2, ...Array(260).fill(3)], 260), 50);
});

test('incompatible calendars or a missing denominator cannot silently use today’s rate', () => {
  const a = make('IDR', 4, 5, 6);
  for (const key of ['series', 'forecast']) {
    const b = make('EUR', 1, 2, 3);
    b[key].dates[0] = 'other';
    assert.throws(() => main.convertDetailToBase(a, 'EUR', b), /calendar/);
  }
  const invalid = make('EUR', 1, 2, 3);
  invalid.series.actual[0] = null;
  assert.throws(() => main.convertDetailToBase(a, 'EUR', invalid), /base observation/);
});

test('parallel detail reads share work, including failures, then allow retry', async (t) => {
  let offline = true;
  const request = t.mock.method(globalThis, 'fetch', async url => {
    assert.match(url.pathname, /\/docs\/data\/currencies\/EUR\.json$/);
    if (offline) return { ok: false, status: 503 };
    return { ok: true, json: async () => ({ code: 'EUR' }) };
  });
  const first = main.fetchCurrencyDetail('EUR');
  assert.equal(first, classic.fetchCurrencyDetail('EUR'));
  await assert.rejects(first, /503/);
  offline = false;
  const retry = classic.fetchCurrencyDetail('EUR');
  assert.equal(retry, main.fetchCurrencyDetail('EUR'));
  assert.equal((await retry).code, 'EUR');
  assert.equal(request.mock.callCount(), 2);
});

test('a refreshed summary invalidates details only when the snapshot changes', async t => {
  let version = 'first';
  let reads = 0;
  t.mock.method(globalThis, 'fetch', async url => ({
    ok: true, json: async () => url.pathname.endsWith('/summary.json')
      ? { meta: { updated_at_utc: version } } : { code: 'JPY', reads: ++reads }
  }));
  await main.fetchSummary();
  const detail = await main.fetchCurrencyDetail('JPY');
  await classic.fetchSummary();
  assert.equal(await classic.fetchCurrencyDetail('JPY'), detail);
  version = 'second';
  await classic.fetchSummary();
  assert.equal((await main.fetchCurrencyDetail('JPY')).reads, 2);
});
