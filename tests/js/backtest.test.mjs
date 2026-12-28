import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveActiveModelView } from '../../docs/classic/js/data.js';
import { backtestRows } from '../../docs/classic/js/ui.js';

const fc = { point: [1], lo80: [1], hi80: [1], lo95: [1], hi95: [1] };
const model = (id, extra) => ({ id, name: id, short_name: id, label: id, fc, ...extra });

test('blend RMSE and MAPE skip the same missing or zero days', () => {
  const pred = (p) => ({ oos_pred_1d: p, oos_pred_30d: p });
  const view = (actual, p) => resolveActiveModelView({
    digits: 2, oos_actual_30d: actual, models: { arima: model('arima', pred(p)), ets: model('ets', pred(p)) }
  }, ['arima', 'ets']);
  const clean = view([100, 200], [101, 202]);
  const gaps = view([100, null, 0, 200], [101, 150, 150, 202]);
  assert.equal(clean.mape1d, 1);
  assert.equal(gaps.mape1d, clean.mape1d);
  assert.equal(gaps.rmse1d, clean.rmse1d);
});

test('the naive baseline is in the table exactly once, whether or not the model is available', () => {
  const backtest = { naive_mape: 0.3, rwd_mape: 0.4 };
  const count = (models) => backtestRows({ backtest, models }, null).match(/<td class="">\s*Naive|<td>Naive/g)?.length ?? 0;
  const naive = (available) => model('naive', { name: 'Naive (last rate)', available });
  assert.equal(count({ arima: model('arima') }), 1);
  assert.equal(count({ arima: model('arima'), naive: naive(false) }), 1);
  assert.equal(count({ arima: model('arima'), naive: naive(true) }), 1);
});

test('a model without a forecast path is left out of a blend instead of crashing it', () => {
  const at = (p) => ({ fc: { point: [p], lo80: [p], hi80: [p], lo95: [p], hi95: [p] } });
  const models = { arima: model('arima', at(10)), ets: model('ets', at(20)), theta: model('theta', { fc: {} }), kfas: model('kfas', { fc: null }) };
  const v = resolveActiveModelView({ digits: 2, recommended_model: 'theta', models }, ['theta', 'arima', 'kfas', 'ets']);
  assert.deepEqual(v.ids, ['arima', 'ets']);
  assert.deepEqual(v.fc.point, [15]);
  assert.deepEqual(resolveActiveModelView({ digits: 2, recommended_model: 'theta', models }, []).ids, ['arima']);
  assert.equal(resolveActiveModelView({ models: { theta: models.theta } }, ['theta']), null);
  // one member without test forecasts: still no crash
  const half = { digits: 2, oos_actual_30d: [1], models: { arima: model('arima', { ...at(10), oos_pred_1d: [1], oos_pred_30d: [1] }), ets: models.ets } };
  assert.deepEqual(resolveActiveModelView(half, ['arima', 'ets']).fc.point, [15]);
});
