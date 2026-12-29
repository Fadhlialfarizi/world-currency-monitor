/**
 * World Currency Monitor — Data Layer, 8-Region Geographic Registry & Editorial Narratives
 * Preserves 100% of R-pipeline JSON schema (docs/data/summary.json & docs/data/currencies/<CODE>.json).
 */

export const USD_ORIGIN = { lat: 39.8, lon: -98.5, city: 'New York', country: 'United States' };

import { BASE_CURRENCIES, CURRENCY_GEO, fmtCoord } from '../../js/data.js?v=13';
export * from '../../js/data.js?v=13';

export const REGION_ANCHOR = {
  'Southeast Asia': 'IDR',
  'East & South Asia': 'JPY',
  'Europe': 'EUR',
  'North & Central America': 'MXN',
  'South America': 'BRL',
  'Middle East': 'SAR',
  'Africa': 'NGN',
  'Oceania': 'AUD'
};

if (typeof window !== 'undefined') {
  window.CURRENCY_GEO = CURRENCY_GEO;
}

export const MODEL_ORDER = ['arima', 'garch', 'gjr_garch', 'ets', 'theta', 'kfas', 'ensemble', 'naive'];

/**
 * Combines 1 or more selected models (equal-weight blend) and computes exact
 * 30-day out-of-sample 1-day MAPE, 30-day MAPE, RMSE, and 30-day forward forecast.
 */
export function resolveActiveModelView(detail, activeModelIds) {
  if (!detail || !detail.models) return null;
  // a model without a forecast path cannot be shown or blended
  const availableIds = MODEL_ORDER.filter((id) => detail.models[id] && detail.models[id].available !== false && Array.isArray(detail.models[id].fc?.point));
  if (!availableIds.length) return null;
  let ids = (activeModelIds || []).filter((id) => availableIds.includes(id));
  if (!ids.length) {
    const rec = detail.recommended_model;
    ids = availableIds.includes(rec) ? [rec] : [availableIds[0]];
  }

  const mods = ids.map((id) => detail.models[id]);
  const k = mods.length;
  // Mean of the members that have a value at step i
  const avgArr = (getter) => {
    const rows = mods.map(getter).filter(Array.isArray);
    return Array.from({ length: Math.max(0, ...rows.map((r) => r.length)) }, (_, i) => {
      const v = rows.map((r) => r[i]).filter((x) => x !== null && Number.isFinite(Number(x))).map(Number);
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    });
  };

  const fc = {
    point: avgArr((m) => m.fc.point),
    lo80:  avgArr((m) => m.fc.lo80),
    hi80:  avgArr((m) => m.fc.hi80),
    lo95:  avgArr((m) => m.fc.lo95),
    hi95:  avgArr((m) => m.fc.hi95)
  };

  let mape1d = mods[0].mape_1d;
  let mape30d = mods[0].mape_30d;
  let rmse1d = mods[0].rmse_1d;

  let memberMape1d = null;
  const scored = mods.every((m) => Array.isArray(m.oos_pred_1d) && Array.isArray(m.oos_pred_30d));
  if (k > 1 && scored && Array.isArray(detail.oos_actual_30d) && detail.oos_actual_30d.some(Number)) {
    // A blend has no cross-validation record, so it and its members are scored on the same last 30 days
    const act = detail.oos_actual_30d;
    // Every metric uses the same days: a missing or zero rate is not an observation
    const days = act.flatMap((a, i) => (Number(a) ? [i] : []));
    const mean = (f) => days.reduce((x, i) => x + f(i), 0) / days.length;
    const mape = (pred) => mean((i) => Math.abs((act[i] - pred[i]) / act[i])) * 100;
    const p1 = avgArr((m) => m.oos_pred_1d);
    mape1d = Number(mape(p1).toFixed(4));
    mape30d = Number(mape(avgArr((m) => m.oos_pred_30d)).toFixed(3));
    rmse1d = Number(Math.sqrt(mean((i) => (act[i] - p1[i]) ** 2)).toFixed(detail.digits >= 4 ? 5 : 3));
    memberMape1d = mods.map((m) => ({ name: m.short_name, mape: Number(mape(m.oos_pred_1d).toFixed(4)) }));
  }

  const label = k === 1
    ? mods[0].label
    : `Combined (${mods.map((m) => m.short_name).join(' + ')})`;
  const shortLabel = k === 1
    ? mods[0].name
    : `Blend: ${mods.map((m) => m.short_name).join(' + ')}`;

  return {
    ids,
    isCombined: k > 1,
    isRecommended: k === 1 && ids[0] === detail.recommended_model,
    label,
    shortLabel,
    mape1d,
    mape30d,
    rmse1d,
    memberMape1d,
    fc
  };
}

export function enrichCurrencies(currencies) {
  return currencies.map((c) => {
    const g = CURRENCY_GEO[c.code];
    return {
      ...c,
      city: g ? g[2] : '',
      country: g ? g[3] : c.name,
      region8: g ? g[4] : c.region
    };
  });
}

export function getGeoInfo(code) {
  const g = CURRENCY_GEO[code];
  if (!g) return null;
  return {
    lat: g[0],
    lon: g[1],
    city: g[2],
    country: g[3],
    region: g[4],
    coordStr: fmtCoord(g[0], g[1])
  };
}

/**
 * Checks whether the latest pipeline snapshot is stale (> 72h, accounting for weekends).
 */
export function checkDataFreshness(updatedAtUtc) {
  if (!updatedAtUtc) return { isStale: false, ageHours: 0, text: '' };
  const parsed = Date.parse(updatedAtUtc);
  if (Number.isNaN(parsed)) return { isStale: false, ageHours: 0, text: '' };
  const ageHours = (Date.now() - parsed) / 36e5;
  if (ageHours > 72) {
    const days = Math.floor(ageHours / 24);
    return {
      isStale: true,
      ageHours,
      text: `Data snapshot is ${days} days old (last updated ${updatedAtUtc.slice(0, 10)}). The automated pipeline refreshes daily at 02:00 UTC.`
    };
  }
  return { isStale: false, ageHours, text: '' };
}

/* ---------- Formatters & Status Encodings (Never Color-Only!) ---------- */
export function fmtNum(val, digits = 4) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  return Number(val).toLocaleString('en-US', {
    minimumFractionDigits: Math.min(digits, 4),
    maximumFractionDigits: digits
  });
}

export function fmtPct(val, showSign = true) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  const n = Number(val);
  return `${showSign && n > 0 ? '+' : ''}${n.toFixed(2)}%`;
}

export function fmtShortDate(iso) {
  if (!iso || iso.length < 10) return iso || '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[parseInt(iso.slice(5, 7), 10) - 1] || iso.slice(5, 7)} ${iso.slice(8, 10)}`;
}

export function statusMeta(status, regime) {
  if (regime === 'pegged' || status === 'Pegged') {
    return { key: 'fixed', glyph: '■', label: 'Fixed Rate', short: 'Fixed', badgeClass: 'status-badge--fixed', dotClass: 'chip__dot--fixed' };
  }
  if (status === 'Action (±3σ)') {
    return { key: 'crit', glyph: '▲', label: 'Critical Alert', short: 'Critical', badgeClass: 'status-badge--crit', dotClass: 'chip__dot--crit' };
  }
  if (status === 'Warning (±2σ)') {
    return { key: 'warn', glyph: '◆', label: 'Warning', short: 'Warning', badgeClass: 'status-badge--warn', dotClass: 'chip__dot--warn' };
  }
  if (status === 'Watch (5d)') {
    return { key: 'warn', glyph: '◇', label: 'Watchlist Alert', short: 'Watch', badgeClass: 'status-badge--warn', dotClass: 'chip__dot--warn' };
  }
  return { key: 'safe', glyph: '●', label: 'Safe', short: 'Safe', badgeClass: 'status-badge--safe', dotClass: 'chip__dot--safe' };
}

export function severityRank(c) {
  if (c.spc_status === 'Action (±3σ)') return 4;
  if (c.spc_status === 'Warning (±2σ)') return 3;
  if (c.spc_status === 'Watch (5d)') return 2;
  if (c.regime === 'active') return 1;
  return 0;
}

export function plainStatusSentence(c) {
  if (!c) return '';
  if (c.regime === 'pegged') return 'Fixed / pegged rate against the US Dollar with negligible daily movement.';
  if (c.spc_status === 'Action (±3σ)') return `Extreme shock today (${c.latest_z >= 0 ? '+' : ''}${Number(c.latest_z).toFixed(2)}σ) — well beyond normal volatility.`;
  if (c.spc_status === 'Warning (±2σ)') return `Early warning alert (${c.latest_z >= 0 ? '+' : ''}${Number(c.latest_z).toFixed(2)}σ) — unusual daily surprise detected.`;
  if (c.spc_status === 'Watch (5d)') return `Calm today, with ${c.ooc_last_5d} unusual shock(s) recorded in the past 5 trading days.`;
  const d = c.fc_30d_delta_pct || 0;
  const outlook = d > 0.25
    ? `projected to weaken ${d.toFixed(2)}% over 30 days`
    : d < -0.25
      ? `projected to strengthen ${Math.abs(d).toFixed(2)}% over 30 days`
      : 'expected to stay steady over 30 days';
  return `Stable inside safe bounds today; ${outlook}.`;
}

/* ---------- Clean Plain-English Summaries (Zero Jargon Clutter) ---------- */
export function buildNarratives(d, geo, activeView = null, baseCurrency = 'USD') {
  const country = geo ? geo.country : d.name;
  const baseInfo = BASE_CURRENCIES[baseCurrency] || BASE_CURRENCIES.USD;
  const fcUse = activeView ? activeView.fc : d.forecast;
  const fcEnd = fcUse.point[fcUse.point.length - 1];
  const fcLo95 = fcUse.lo95[fcUse.lo95.length - 1];
  const fcHi95 = fcUse.hi95[fcUse.hi95.length - 1];
  const fcDelta = ((fcEnd - d.spot) / d.spot) * 100;
  const fcDateEnd = fmtShortDate(d.forecast.dates[d.forecast.dates.length - 1]);
  const zNow = d.spc.latest_z;
  const unitTxt = d.inverted ? `${baseInfo.code} per 1 ${d.code}` : `per ${baseInfo.name}`;

  let execStory = '';
  if (d.regime === 'pegged') {
    execStory = `${country}'s currency (${d.name}) uses a fixed exchange rate near ${fmtNum(d.spot, d.digits)} ${unitTxt}. Because it stays tightly anchored, alerts are paused.`;
  } else {
    const dirPhrase = fcDelta > 0.25
      ? `move up ${fcDelta.toFixed(2)}%`
      : fcDelta < -0.25
        ? `move down ${Math.abs(fcDelta).toFixed(2)}%`
        : `stay roughly steady (${fmtPct(fcDelta)})`;
    const stabilityPhrase = Math.abs(zNow) > (d.spc.fattail_crit || 3)
      ? `Today's jump (${zNow >= 0 ? '+' : ''}${zNow.toFixed(1)}σ) crossed the critical alert line — signaling a rare external shock.`
      : Math.abs(zNow) > (d.spc.fattail_warn || 2)
        ? `Today's move (${zNow >= 0 ? '+' : ''}${zNow.toFixed(1)}σ) crossed the early warning line — worth watching closely.`
        : `Today's movement is calm and sits comfortably inside its normal daily range.`;
    execStory = `Over the next 30 trading days (to ${fcDateEnd}), the ${d.name} is projected to ${dirPhrase} toward ${fmtNum(fcEnd, d.digits)} ${unitTxt} (likely range: ${fmtNum(fcLo95, d.digits)} – ${fmtNum(fcHi95, d.digits)}). ${stabilityPhrase}`;
  }

  const explainFc = d.regime === 'pegged'
    ? 'Fixed-rate currency: the projected line remains flat.'
    : 'The dashed line shows the 30-day forecast, and the shaded bands show the 80% (inner) and 95% (outer) plausible range. Switch models or toggle "Calibrated" bands above to compare.';

  const explainSpc = d.regime === 'pegged'
    ? 'Daily shock tracking is paused for fixed-rate currencies.'
    : 'Points inside the middle band represent normal daily noise. Points outside the amber or red lines signal unusual market shocks; switch to Shift (CUSUM), Trend (EWMA), or Adaptive (AEWMA) to spot slower multi-day drifts.';

  const explainDiag = d.regime === 'pegged'
    ? 'Statistical checks are paused for fixed-rate currencies.'
    : `<strong>Model Health (${d.diagnostics.pass_count}/3 checks passed):</strong> ${d.diagnostics.white_noise_pass ? 'Residuals show no leftover pattern, confirming alert thresholds are well-calibrated.' : 'Mild short-term correlation remains in residuals; read warnings with extra context.'}`;

  const bt = d.backtest;
  const dmOk = Boolean(bt.dm_beats_baseline);
  const explainBt = d.regime === 'pegged'
    ? 'Forecast error is near zero under a fixed exchange rate.'
    : `Tested across <strong>${bt.n_origins || 60} historical forecast windows</strong> (1 to 30 days ahead). Verdict vs simple market baseline: <strong>${dmOk ? 'Statistically beats baseline' : 'Tracks market baseline (typical for efficient currencies)'}</strong>.`;

  return { execStory, explainFc, explainSpc, explainDiag, explainBt };
}

export function describeDriver(term, est, pVal) {
  const sig = pVal < 0.05;
  if (term === 'garch_alpha1') {
    return {
      label: 'Volatility Shock Reaction (GARCH α₁)',
      meaning: 'Measures how strongly today\'s unexpected currency surprise spikes tomorrow\'s market volatility.'
    };
  }
  if (term === 'garch_beta1') {
    return {
      label: 'Volatility Persistence (GARCH β₁)',
      meaning: 'Measures how long turbulent currency regimes linger before calming back toward baseline.'
    };
  }
  if (term === 'gjr_gamma1') {
    return {
      label: 'Asymmetric Leverage (GJR γ₁)',
      meaning: est > 0
        ? 'Positive leverage: sharp currency depreciation shocks amplify volatility more strongly than equivalent appreciation moves.'
        : 'Symmetric or negative asymmetry: strengthening and weakening shocks impact volatility similarly.'
    };
  }
  if (term === 'student_df') {
    return {
      label: 'Heavy-Tail Shape (Student-t df ν)',
      meaning: est < 10
        ? 'Low degrees of freedom confirm fat tails — extreme currency moves happen more often than a bell curve predicts.'
        : 'Moderate tail thickness — shocks are reasonably close to a normal distribution.'
    };
  }
  if (term === 'drift') {
    return {
      label: 'Daily Base Trend (Drift)',
      meaning: sig
        ? `Consistent directional drift: currency tends to ${est > 0 ? 'weaken' : 'strengthen'} by ~${Math.abs(est).toFixed(4)} per trading day.`
        : 'Mild background drift; statistically small.'
    };
  }
  const mAr = /^ar(\d+)$/i.exec(term);
  if (mAr) {
    return {
      label: `Lag-${mAr[1]} Momentum (AR-${mAr[1]})`,
      meaning: est > 0
        ? `Rate changes from ${mAr[1]} day(s) earlier tend to carry forward in the same direction.`
        : `Rate changes from ${mAr[1]} day(s) earlier tend to partially mean-revert today.`
    };
  }
  const mMa = /^ma(\d+)$/i.exec(term);
  if (mMa) {
    return {
      label: `Lag-${mMa[1]} Shock Adjustment (MA-${mMa[1]})`,
      meaning: est < 0
        ? `Market tends to cool down and correct unexpected jumps from ${mMa[1]} day(s) ago.`
        : `Lingering surprise from ${mMa[1]} day(s) ago still ripples into today's move.`
    };
  }
  return { label: term, meaning: 'Baseline level constant for the stationary series.' };
}
