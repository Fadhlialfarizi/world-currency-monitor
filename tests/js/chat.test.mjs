import test from 'node:test';
import assert from 'node:assert/strict';
import { answerQuestion, detectCurrencies } from '../../docs/js/chat.js';

const currencies = [
  { code: 'IDR', name: 'Indonesian Rupiah', spot: 16200, chg_1d_pct: 0.12, chg_30d_pct: 1.4, latest_z: 0.4, spc_status: 'In-Control', regime: 'active' },
  { code: 'JPY', name: 'Japanese Yen', spot: 156.5, chg_1d_pct: -0.35, chg_30d_pct: -0.8, latest_z: -0.9, spc_status: 'In-Control', regime: 'active' },
  { code: 'VES', name: 'Venezuelan Bolívar', spot: 52.1, chg_1d_pct: -0.73, chg_30d_pct: 4.2, latest_z: -5.1, spc_status: 'Action (±3σ)', regime: 'active' },
  { code: 'ALL', name: 'Albanian Lek', spot: 94.0, chg_1d_pct: 0.05, chg_30d_pct: 0.1, latest_z: 0.2, spc_status: 'In-Control', regime: 'active' },
  { code: 'TOP', name: 'Tongan Paʻanga', spot: 2.35, chg_1d_pct: 0.01, chg_30d_pct: 0.0, latest_z: 0.1, spc_status: 'In-Control', regime: 'active' },
  { code: 'TRY', name: 'Turkish Lira', spot: 35.1, chg_1d_pct: 0.2, chg_30d_pct: 1.9, latest_z: 0.8, spc_status: 'In-Control', regime: 'active' }
];

const sum = {
  meta: {
    history_end: '2026-12-28',
    total_currencies: 6,
    pegged_currencies: 0,
    typical_2s_alerts: { low: 1, high: 3 },
    global_stress_status: 'Calm',
    global_pc1_var_pct: 27,
    median_oos_mape_1d: 0.26
  },
  currencies
};

const sampleDetail = {
  code: 'IDR',
  recommended_model: 'naive',
  backtest: { n_origins: 60 },
  spc: { latest_z: 0.4, fattail_warn: 2.4, fattail_crit: 3.8 },
  factor: { r2_pct: 42, today: { dollar: 0.3, country: 0.1, verdict: 'normal' } },
  forecast: {
    dates: ['2026-12-29', '2027-02-08'],
    combined: { point: [16200, 16210], lo95: [16100, 15800], hi95: [16300, 16650] }
  },
  models: {
    naive: { mape_1d: 0.241, mape_30d: 1.12, cov_95: 94, fc: { point: [16200, 16200], lo95: [16090, 15790], hi95: [16310, 16620] } }
  },
  vol_weights: { method: 'xgboost', weights: { garch: 0.45, ewma: 0.35, har: 0.2 } }
};

const ctx = (overrides = {}) => ({
  lang: 'en',
  sum,
  by: new Map(currencies.map((c) => [c.code, c])),
  code: 'IDR',
  raw: sampleDetail,
  detail: sampleDetail,
  factors: { hca_clusters: [{ anchors: ['IDR', 'JPY', 'VES'], avg_correlation: 0.58 }] },
  loadDetail: async (c) => (c === 'IDR' ? sampleDetail : null),
  ...overrides
});

test('detectCurrencies matches ISO codes and bilingual names without colliding with English words', () => {
  const c = ctx();
  assert.deepEqual(detectCurrencies('show all top moves to try today', c), []);
  assert.deepEqual(detectCurrencies('check ALL and TRY', c), ['ALL', 'TRY']);
  assert.deepEqual(detectCurrencies('bagaimana kondisi rupiah dan venezuela?', c), ['IDR', 'VES']);
});

test('answerQuestion returns live briefing in both English and Indonesian', async () => {
  const en = await answerQuestion('Today alert briefing', ctx({ lang: 'en' }));
  assert.match(en.text, /1 of 6/);
  assert.match(en.text, /VES/);
  assert.equal(en.actions[0].type, 'explorer');
  assert.equal(en.actions[0].code, 'VES');

  const id = await answerQuestion('Ringkasan sinyal hari ini', ctx({ lang: 'id' }));
  assert.match(id.text, /1 dari 6/);
  assert.match(id.text, /Tenang/);
});

test('answerQuestion handles multi-currency comparisons with a Compare action', async () => {
  const res = await answerQuestion('bandingkan IDR dan JPY', ctx({ lang: 'id' }));
  assert.match(res.text, /IDR vs JPY/);
  assert.deepEqual(res.actions[0], { label: 'Buka IDR / JPY di Bandingkan', type: 'compare', codes: ['IDR', 'JPY'] });
});

test('answerQuestion answers factor, model, and SPC questions with live detail numbers', async () => {
  const factor = await answerQuestion('Dolar atau negara untuk IDR?', ctx({ lang: 'id' }));
  assert.match(factor.text, /42%/);
  assert.match(factor.text, /0,58/);

  const model = await answerQuestion('What is the best model and forecast for IDR?', ctx({ lang: 'en' }));
  assert.match(model.text, /Naive/);
  assert.match(model.text, /0\.241%/);
  assert.match(model.text, /XGBoost/);

  const spc = await answerQuestion('Explain SPC limits for IDR', ctx({ lang: 'en' }));
  assert.match(spc.text, /±2\.4 SD/);
  assert.match(spc.text, /±3\.8 SD/);
});

test('answerQuestion falls back cleanly when optional remote endpoint fails', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('network down'); };
  try {
    const res = await answerQuestion('analisis VES', ctx({ lang: 'id', endpoint: 'https://example.invalid/chat' }));
    assert.match(res.text, /VES/);
    assert.match(res.text, /5,1 SB/);
  } finally {
    globalThis.fetch = origFetch;
  }
});
