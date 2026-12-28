import test from 'node:test';
import assert from 'node:assert/strict';
import { moveOf } from '../../docs/js/globe.js';

const cur = (z, status, extra = {}) => ({ regime: 'active', latest_z: z, spc_status: status, ...extra });

test('only currencies outside their limits get the strong colour', () => {
  const size = (z, status) => moveOf(cur(z, status)).size;
  assert.ok(size(1.9, 'In-Control') < 1);
  assert.ok(size(-2.3, 'Warning (±2σ)') >= 1);
  assert.equal(size(4.5, 'Action (±3σ)'), 2);
});

test('direction follows the sign, pegs and missing values have no move', () => {
  assert.equal(moveOf(cur(1, 'In-Control')).weaker, true);
  assert.equal(moveOf(cur(-1, 'In-Control')).weaker, false);
  assert.equal(moveOf({ regime: 'pegged', latest_z: 0 }), null);
  assert.equal(moveOf(cur(1, 'In-Control'), 'country'), null);
  assert.ok(moveOf(cur(0.2, 'In-Control', { country_z: -2.6, factor_verdict: 'country' }), 'country').size >= 1);
});
