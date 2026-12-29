// Runs the globe of the main page and the chart, globe and list modules of docs/classic/ in a stand-in browser
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, fire, runFrames, drawn } from './dom.mjs';

const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const text = () => ({});
const land = { objects: { countries: {} } };
globalThis.topojson = { feature: () => ({ features: [{ id: '360', geometry: { type: 'Polygon', coordinates: [[[100, 0], [120, 0], [110, 8], [100, 0]]] } }] }) };
let online = true, requests = 0;
globalThis.fetch = async () => { requests++; if (!online) throw new TypeError('offline'); return { ok: true, json: async () => land }; };

for (const dir of ['js', 'classic/js']) {
  const { createEditorialGlobe, loadWorldFeatures, loadItems } = await import(`../../docs/${dir}/globe.js`);
  const classic = dir !== 'js', load = classic ? loadWorldFeatures : loadItems;
  // the new page draws its charts and lists in plots.js and monitor.js
  const { createControlChart, createForecastChart } = classic ? await import(`../../docs/${dir}/charts.js`) : {};
  const old = classic ? test : () => {};

  const dates = Array.from({ length: 10 }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}`);
  const flat = (v) => dates.map(() => v);
  const detail = (z) => ({
    code: 'IDR', name: 'Rupiah', digits: 2, spc: { fattail_warn: 2.6, fattail_crit: 4.2, latest_z: z },
    series: { dates, actual: flat(100), fitted: flat(100), residuals: flat(0), z_scores: flat(z), ewma: flat(0), ewma_ucl: flat(1), aewma: flat(0), aewma_ucl: flat(1), aewma_weight: flat(0.1), cusum_pos: flat(0), cusum_neg: flat(0), sigma_pct: flat(0.3) }
  });

  old(`docs/${dir}: the control chart tooltip uses the limits that are drawn`, () => {
    const host = mount('spc'), chart = createControlChart('spc');
    const status = (z) => {
      chart.render(detail(z), { spcUnit: 'z', histWindow: 'all', show3s: true });
      fire(host.find((e) => e.tag === 'canvas'), 'pointermove', { clientX: 400, clientY: 200 });
      return host.find((e) => e.className?.includes('chart-tooltip')).innerHTML;
    };
    assert.match(status(2.3), /Safe Zone/);
    assert.match(status(3.5), /Warning \(±2\.6σ\)/);
    assert.match(status(4.5), /Critical \(±4\.2σ\)/);
  });

  old(`docs/${dir}: a wide calibrated band stays inside the forecast chart`, () => {
    mount('fc');
    const next = ['2026-02-01', '2026-02-02'], two = (v) => [v, v];
    const forecast = { dates: next, point: two(100), lo80: two(99.5), hi80: two(100.5), lo95: two(99), hi95: two(101), rw_drift: two(100), conformal: { point: two(100), lo80: two(80), hi80: two(120), lo95: two(60), hi95: two(140) } };
    drawn.length = 0;
    createForecastChart('fc').render({ ...detail(0), forecast }, { histWindow: 'all', showCI: true, intervalMode: 'conformal' });
    const y = drawn.filter(Array.isArray).map((p) => p[1]);
    assert.ok(y.length > 20);
    assert.ok(Math.min(...y) >= 0 && Math.max(...y) <= 400, `drawn from ${Math.min(...y)} to ${Math.max(...y)}`);
  });

  test(`docs/${dir}: a failed map download is tried again and never remembered`, async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    online = false; requests = 0;
    const first = load().then((x) => x, () => 'failed');
    await settle(); t.mock.timers.tick(1500);
    await settle(); t.mock.timers.tick(6000);
    assert.deepEqual(await first, classic ? [] : 'failed');
    assert.equal(requests, 3);
    const second = load();
    await settle(); online = true; t.mock.timers.tick(1500);
    assert.ok((await second)[classic ? 'length' : 'items']);
    requests = 0; await load();
    assert.equal(requests, 0);
  });

  test(`docs/${dir}: the globe stops drawing when nothing moves`, async () => {
    const host = mount('globe'), globe = createEditorialGlobe('globe', { text });
    await load(); await settle();
    globe.setAutoSpin(false);
    runFrames(400);
    assert.equal(runFrames(50), 0);
    // a slow release must come to rest too
    const canvas = classic ? host.find((e) => e.tag === 'canvas' && e.attrs['aria-hidden'] !== 'true') : host;
    fire(canvas, 'pointerdown', { clientX: 100 });
    fire(canvas, 'pointermove', { clientX: 100.09 });
    fire(classic ? globalThis : host, 'pointerup', { clientX: 100.09 });
    if (classic) assert.ok(runFrames(1) > 0);
    runFrames(400);
    assert.equal(runFrames(50), 0);
    globe.setAutoSpin(true);
    assert.equal(globe.getAutoSpin(), true);
    assert.ok(runFrames(50) > 40);
    globe.destroy();
  });

  test(`docs/${dir}: a destroyed globe ignores later clicks`, async () => {
    const host = mount('globe'), picked = [], make = (name) => createEditorialGlobe('globe', { text, tip: () => '', say: () => '', onSelectCurrency: (c) => picked.push([name, c]) });
    const list = [{ code: 'IDR', name: 'Rupiah', spot: 1, digits: 2, regime: 'active', latest_z: 0, spc_status: 'In-Control', chg_1d_pct: 0 }];
    const first = make('old'); await load(); await settle(); first.setCurrencies(list); first.destroy();
    const now = make('new'); await load(); await settle(); now.setCurrencies(list); runFrames(5);
    const click = () => { fire(classic ? host.children.at(1) : host, 'pointerdown', { clientX: 400, clientY: 200 }); fire(classic ? globalThis : host, 'pointerup', { clientX: 400, clientY: 200 }); };
    click();
    assert.ok(picked.every(([name]) => name === 'new'), JSON.stringify(picked));
    if (!classic) assert.deepEqual(picked, [['new', 'IDR']]);
    now.destroy(); click();
    assert.ok(picked.length <= 1);
  });

  if (!classic) {
    test(`docs/${dir}: without WebGL2 the globe uses a 3D canvas sphere, never a flat 2D map`, async () => {
      const host = mount('globe'), picked = [];
      host.clientWidth = 0; host.clientHeight = 0;
      const globe = createEditorialGlobe('globe', { text, tip: () => '', say: () => '', onSelectCurrency: (c) => picked.push(c) });
      await load(); await settle();
      globe.setCurrencies([{ code: 'IDR', name: 'Rupiah', spot: 1, digits: 2, regime: 'active', latest_z: 0, spc_status: 'In-Control', chg_1d_pct: 0 }]);
      drawn.length = 0;
      globe.resize();
      assert.equal(host.find((e) => e.attrs?.class === 'globe-flat' || e.tag === 'svg'), null);
      assert.ok(host.find((e) => e.tag === 'canvas' && e.className === 'globe3d__canvas'));
      host.clientWidth = 800; host.clientHeight = 400;
      globe.resize();
      runFrames(3);
      assert.ok(drawn.length > 0, '3D sphere fallback should draw to canvas');
      for (const item of drawn) {
        if (Array.isArray(item)) assert.ok(Number.isFinite(item[0]) && Number.isFinite(item[1]), `non-finite coordinate: ${item}`);
      }
      fire(host, 'pointerdown', { clientX: 10, clientY: 10 }); fire(host, 'pointerup', { clientX: 10, clientY: 10 });
      assert.deepEqual(picked, []);
      fire(host, 'pointerdown', { clientX: 400, clientY: 200 }); fire(host, 'pointerup', { clientX: 400, clientY: 200 });
      assert.deepEqual(picked, ['IDR']);
      globe.destroy();
    });
  }

  const { renderKpisAndBriefing, renderExplorerList } = classic ? await import(`../../docs/${dir}/ui.js`) : {};

  old(`docs/${dir}: the alert subtitle needs both ends of the usual range`, () => {
    const sub = mount('kpi-today-sub');
    const text = (typical) => {
      renderKpisAndBriefing({ meta: { total_currencies: 2, expected_2s_alerts: 6.2, typical_2s_alerts: typical }, currencies: [] }, []);
      return sub.textContent;
    };
    assert.match(text({ low: 1, high: 23 }), /1 to 23 on most days/);
    for (const bad of [{ low: 1, high: null }, { low: null, high: 23 }, {}, null, undefined]) {
      assert.match(text(bad), /6\.2 if currencies moved independently/);
    }
  });

  old(`docs/${dir}: the search does not find the word undefined`, () => {
    for (const id of ['watchlist-count', 'watchlist-body', 'load-more-slot']) mount(id);
    const row = { code: 'XOF', name: 'CFA Franc', country: 'West Africa', region8: 'Africa', spc_status: 'In-Control', regime: 'active', spot: 560, digits: 2, chg_1d_pct: 0.1, latest_z: 0.2 };
    const hits = (query) => { const state = { query, enriched: [row], filter: 'all', region: 'all', sort: 'code' }; renderExplorerList(state); return state.filtered.length; };
    assert.equal(hits('undefined'), 0);
    assert.equal(hits('null'), 0);
    assert.equal(hits('west'), 1);
  });
}
