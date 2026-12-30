/**
 * World Currency Monitor page. Plain modules, no framework.
 * L(en, id) holds every visible sentence in both languages, side by side.
 */
import {
  CURRENCY_GEO, BASE_CURRENCIES, fetchSummary, fetchCurrencyDetail, fetchAuditLog, fetchGlobalFactors, fetchCvSummary,
  convertDetailToBase, invertDetailQuote, weakening, loadWatchlist, saveWatchlist
} from './data.js?v=13';
import { createEditorialGlobe } from './globe.js?v=37';
import { controlPlot, rangePlot, comparePlot, HUES } from './plots.js?v=1';
import { createChatAssistant } from './chat.js?v=2';

const $ = (id) => document.getElementById(id);
const store = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const has = (v) => typeof v === 'number' && Number.isFinite(v);

const S = {
  lang: store('wcm-lang') ?? (navigator.language?.toLowerCase().startsWith('id') ? 'id' : 'en'),
  page: 'home', sheetTab: 'control', methodTab: 'output',
  code: null, base: 'USD', flip: false, chart: 'move', span: 180, model: null, bands: 'standard', amount: 1000,
  compare: ['IDR', 'MYR', 'SGD', 'THB'], compareSpan: 180, sort: 'unusual', query: '', region: '', only: 'all', map: 'all', stars: loadWatchlist(),
  sum: null, by: new Map(), raw: null, detail: null, display: null, audit: null, factors: null, cv: null, open: new Set()
};
const PAGES = new Set(['home', 'overview', 'explorer', 'compare', 'method']);
const L = (en, id) => (S.lang === 'id' ? id : en);

/* ---------- Words and numbers ---------- */
const loc = () => (S.lang === 'id' ? 'id-ID' : 'en-US');
const num = (v, d = 2) => (has(v) ? v.toLocaleString(loc(), { minimumFractionDigits: Math.min(d, 6), maximumFractionDigits: d }) : '–');
const rate = (v) => num(v, v === 0 || v >= 1000 ? 0 : v >= 10 ? 2 : v >= 0.1 ? 4 : 6);
const pct = (v, d = 2) => { if (!has(v)) return '–'; const s = num(Math.abs(v), d); return `${/[1-9]/.test(s) ? (v > 0 ? '+' : '−') : ''}${s}%`; };
const date = (iso, o = { day: 'numeric', month: 'short', year: 'numeric' }) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString(loc(), { ...o, timeZone: 'UTC' }) : '');
const tickDate = (iso) => date(iso, { day: 'numeric', month: 'short' });
const names = {};
function currencyName(code) {
  names[S.lang] ??= new Intl.DisplayNames([S.lang], { type: 'currency' });
  const n = names[S.lang].of(code).replace('—', '–');
  return n === code ? S.by.get(code)?.name ?? code : n;
}
const place = (code) => CURRENCY_GEO[code]?.[3] ?? code;
const REGIONS = { 'Southeast Asia': 'Asia Tenggara', 'East & South Asia': 'Asia Timur dan Selatan', Europe: 'Eropa', 'North & Central America': 'Amerika Utara dan Tengah', 'South America': 'Amerika Selatan', 'Middle East': 'Timur Tengah', Africa: 'Afrika', Oceania: 'Oseania' };
const tone = (v) => (v > 0 ? 'weak' : v < 0 ? 'strong' : '');
const out = (c) => ['Action (±3σ)', 'Warning (±2σ)'].includes(c.spc_status);

function status(c) {
  if (c.regime === 'pegged') return L('Fixed rate', 'Kurs tetap');
  if (c.spc_status === 'Action (±3σ)') return L('Far outside its limits', 'Jauh di luar batas');
  if (c.spc_status === 'Warning (±2σ)') return L('Outside its limits', 'Di luar batas');
  if (c.spc_status === 'Watch (5d)') return L('Within limits, recent signal', 'Dalam batas, ada sinyal baru-baru ini');
  return L('Within its limits', 'Dalam batas');
}
/** One plain sentence: what the currency did today and whether that is unusual. */
function headline(c) {
  const n = currencyName(c.code);
  if (c.regime === 'pegged') return L(`${n} is held at a fixed rate`, `${n} dijaga pada kurs tetap`);
  const m = c.chg_1d_pct, size = num(Math.abs(m), 2);
  const did = Math.abs(m) < 0.005 ? L('barely moved', 'hampir tidak bergerak')
    : m > 0 ? L(`weakened ${size}%`, `melemah ${size}%`) : L(`strengthened ${size}%`, `menguat ${size}%`);
  return out(c)
    ? L(`${n} ${did}, an unusual move for it`, `${n} ${did}, gerakan yang tidak biasa`)
    : L(`${n} ${did}, a normal day for it`, `${n} ${did}, masih gerakan yang biasa`);
}

const WORDS = {
  home: () => L('Home', 'Beranda'), cover1: () => L('Track World Currencies', 'Pantau Mata Uang Dunia'), cover2: () => L('Spot Shocks Early', 'Tangkap Guncangan Awal'),
  coverSub: () => L('Daily 30-day forecasts and control charts for 150 currencies.', 'Ramalan 30 hari dan control chart harian untuk 150 mata uang.'),
  coverGo: () => L('Open dashboard', 'Buka dashboard'),
  overview: () => L('Overview', 'Ringkasan'), explorer: () => L('Explorer', 'Jelajah'), compare: () => L('Compare', 'Bandingkan'), method: () => L('Methodology', 'Metodologi'),
  title: () => L('Global Currency Pulse', 'Denyut Mata Uang Dunia'), intro: () => L('150 currencies against the US dollar, each compared with its own normal range every day.', '150 mata uang terhadap dolar AS. Tiap mata uang dibandingkan dengan rentang normalnya sendiri setiap hari.'),
  skip: () => L('Skip to the currency sheet', 'Langsung ke lembar mata uang'),
  map: () => L('World map of today\'s moves', 'Peta dunia gerakan hari ini'),
  whole: () => L('Whole move', 'Gerakan total'), countryPart: () => L('Country part', 'Bagian negara'), loading: () => L('Loading…', 'Memuat…'),
  askAi: () => L('Ask AI', 'Tanya AI')
};
const MODELS = () => ({
  combined: L('Weighted volatility models', 'Gabungan model volatilitas berbobot'), naive: L('Naive (last rate)', 'Naive (kurs terakhir)'), arima: 'ARIMA', garch: 'ARIMA + GARCH-t', gjr_garch: 'ARIMA + GJR-GARCH-t',
  ets: L('Exponential smoothing (ETS)', 'Exponential smoothing (ETS)'), theta: 'Theta', kfas: L('Local level (state space)', 'Local level (state space)'), ensemble: L('Equal-weight ensemble', 'Ensemble bobot sama')
});
const POOL = () => ({ const: L('Constant', 'Konstan'), ewma: 'EWMA', har: 'HAR', garch: 'GARCH-t', gjr: 'GJR-GARCH-t', figarch: 'FIGARCH-t' });
const seg = (name, options, value, label) => `<div class="seg" role="group" aria-label="${label}">${options.map(([v, t]) => `<button type="button" data-set="${name}" data-value="${v}" aria-pressed="${String(v) === String(value)}">${t}</button>`).join('')}</div>`;
const pick = (name, options, value, label) => `<label class="note">${label} <select class="pick" data-pick="${name}">${options.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(value) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;

/* ---------- Top of the page ---------- */
function renderChrome() {
  document.documentElement.lang = S.lang;
  document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = WORDS[e.dataset.t](); });
  document.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.lang === S.lang));
  $('lang').setAttribute('aria-label', L('Language', 'Bahasa'));
  $('map-mode').setAttribute('aria-label', L('What the map shows', 'Isi peta'));
  const dark = document.documentElement.dataset.theme !== 'light';
  $('theme').textContent = dark ? L('Light', 'Terang') : L('Dark', 'Gelap');
  $('theme').setAttribute('aria-label', dark ? L('Use the light theme', 'Pakai tema terang') : L('Use the dark theme', 'Pakai tema gelap'));
  document.querySelector('meta[name=theme-color]').content = dark ? '#07070d' : '#f5f2f8';
  $('pages').setAttribute('aria-label', L('Sections', 'Bagian halaman'));
  $('map-filter').innerHTML = seg('map', [['all', L('All', 'Semua')], ['safe', L('Within limits', 'Dalam batas')], ['orange', L('Outside', 'Di luar')], ['red', L('Far outside', 'Jauh di luar')], ['pegged', L('Fixed', 'Kurs tetap')]], S.map, L('Show on the map', 'Tampilkan di peta'));
  $('foot').innerHTML = `<a href="classic/">${L('Classic view', 'Tampilan klasik')}</a><a href="https://github.com/Fadhlialfarizi/world-currency-monitor">${L('Code and data', 'Kode dan data')}</a><a href="https://fadhlialfarizi.github.io">Muhamad Fadhli Alfarizi</a><span style="align-self:center">${L('A statistical tool, not investment advice.', 'Alat statistik, bukan saran investasi.')}</span>`;
}

function renderDay() {
  const m = S.sum.meta, act = S.sum.currencies.filter((c) => c.regime === 'active');
  const o = act.filter(out), t = m.typical_2s_alerts, age = (Date.now() - Date.parse(m.updated_at_utc)) / 864e5;
  const usual = has(t?.high) ? L(` On most days it is ${t.low} to ${t.high}.`, ` Biasanya ${t.low} sampai ${t.high} per hari.`) : '';
  const old = age > 4 ? ` <strong class="weak">${L(`The data are ${Math.floor(age)} days old.`, `Data ini sudah berumur ${Math.floor(age)} hari.`)}</strong>` : '';
  $('day').innerHTML = `<h3>${L('Today', 'Hari ini')}</h3><p style="margin-top:6px">${date(m.history_end, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}. ${L(`<strong>${o.length} of ${act.length}</strong> floating currencies moved outside their own limits.`, `<strong>${o.length} dari ${act.length}</strong> mata uang mengambang bergerak di luar batasnya sendiri.`)}${usual}${old}</p>`;
  const mood = { Calm: L('Calm', 'Tenang'), Elevated: L('Elevated', 'Meningkat'), 'Systemic Stress': L('Stressed', 'Tertekan') }[m.global_stress_status] ?? m.global_stress_status;
  const kpi = [
    [L('Currencies tracked', 'Mata uang dipantau'), m.total_currencies, L(`${act.length} floating, ${m.pegged_currencies} fixed`, `${act.length} mengambang, ${m.pegged_currencies} kurs tetap`)],
    [L('Outside limits today', 'Di luar batas hari ini'), o.length, L(`${o.filter((c) => c.spc_status === 'Action (±3σ)').length} of them far outside`, `${o.filter((c) => c.spc_status === 'Action (±3σ)').length} di antaranya jauh di luar`)],
    [L('Market mood', 'Suasana pasar'), mood, L(`The dollar drives ${num(m.global_pc1_var_pct, 0)}% of all moves`, `Dolar mendorong ${num(m.global_pc1_var_pct, 0)}% dari seluruh gerakan`)],
    [L('Forecast error, 1 day', 'Galat ramalan 1 hari'), `${num(m.median_oos_mape_1d, 2)}%`, has(m.recommended_winners?.naive) ? L(`Last rate recommended for ${m.recommended_winners.naive} currencies`, `Kurs terakhir disarankan untuk ${m.recommended_winners.naive} mata uang`) : L('Median of all currencies', 'Median semua mata uang')]
  ];
  $('kpis').innerHTML = kpi.map(([a, b, c]) => `<div class="card"><span>${a}</span><strong>${b}</strong><span>${c}</span></div>`).join('');
  $('cover-date').textContent = L(`${m.total_currencies} currencies · ${o.length} alerts · ${date(m.history_end)}`, `${m.total_currencies} mata uang · ${o.length} sinyal · ${date(m.history_end)}`);
  const top = [...act].sort((a, b) => out(b) - out(a) || Math.abs(b.latest_z) - Math.abs(a.latest_z)).slice(0, 5);
  $('movers').innerHTML = `<h3>${L('Most unusual moves', 'Gerakan paling tidak biasa')}</h3><ul>${top.map((c) => `<li><button type="button" data-code="${c.code}"><span>${esc(currencyName(c.code))}</span><span class="${tone(c.chg_1d_pct)}">${pct(c.chg_1d_pct)}</span><span class="${out(c) ? '' : 'mute'}">${num(Math.abs(c.latest_z), 1)} ${L('SD', 'SB')}</span></button></li>`).join('')}</ul>
    <p class="note" style="margin-top:8px">${L('SD: how many of its own standard deviations the currency moved, after its model.', 'SB: berapa simpangan baku gerakannya menurut model mata uang itu sendiri.')}</p>`;
}

/* ---------- Currency sheet ---------- */
const withCombined = (d) => (d?.forecast.combined?.point ? { ...d, models: { ...d.models, combined: { id: 'combined', fc: d.forecast.combined } } } : d);
function view(detail, base, baseDetail) {
  return convertDetailToBase(withCombined(detail), base, withCombined(baseDetail)).detail;
}
function modelIds(d) { return Object.keys(MODELS()).filter((id) => Array.isArray(d.models[id]?.fc?.point) && d.models[id].available !== false); }
function activeModel(d) {
  const ids = modelIds(d);
  return ids.includes(S.model) ? S.model : ids.includes('combined') ? 'combined' : ids.includes(d.recommended_model) ? d.recommended_model : ids[0];
}

function gauge(c, d) {
  const w = d.spc.fattail_warn, z = d.spc.latest_z, max = Math.max(w * 1.6, Math.min(Math.abs(z) * 1.1, w * 3));
  const X = (v) => `${(50 + (v / max) * 49).toFixed(2)}%`, bar = (v, y1, y2, col, sw) => `<line x1="${X(v)}" x2="${X(v)}" y1="${y1}" y2="${y2}" stroke="var(${col})" stroke-width="${sw}"/>`;
  const past = d.series.z_scores.slice(-21, -1).map((v) => `<circle cx="${X(Math.max(-max, Math.min(max, v)))}" cy="36" r="4" fill="var(--mute)" opacity=".45"/>`).join('');
  const word = (v, t) => `<text x="${X(v)}" y="78" text-anchor="middle">${t}</text>`;
  return `<svg class="gauge" role="img" aria-label="${L(`Today ${num(z, 1)} standard deviations, limits plus and minus ${num(w, 1)}`, `Hari ini ${num(z, 1)} simpangan baku, batas plus minus ${num(w, 1)}`)}"><rect x="${X(-w)}" y="24" width="${((w / max) * 98).toFixed(2)}%" height="24" fill="var(--soft)"/><line x1="1%" x2="99%" y1="36" y2="36" stroke="var(--rule)"/>${bar(0, 18, 54, '--centre', 2)}${bar(-w, 18, 54, '--ink', 2)}${bar(w, 18, 54, '--ink', 2)}${past}${bar(Math.max(-max, Math.min(max, z)), 10, 62, out(c) ? (z > 0 ? '--weak' : '--strong') : '--ink', 7)}${word(-w, L('Lower limit', 'Batas bawah'))}${word(0, L('Expected', 'Perkiraan'))}${word(w, L('Upper limit', 'Batas atas'))}</svg>`;
}

function factorBlock(d) {
  const f = d.factor;
  if (!has(f?.today?.dollar)) return '';
  const { dollar, country, verdict } = f.today, max = Math.max(2, Math.abs(dollar), Math.abs(country));
  const n = currencyName(d.code);
  const say = {
    normal: L(`Nothing unusual in either part. The dollar usually explains ${num(f.r2_pct, 0)}% of this currency's daily variation.`, `Tidak ada yang tidak biasa di kedua bagian. Biasanya dolar menjelaskan ${num(f.r2_pct, 0)}% variasi harian mata uang ini.`),
    dollar: L(`Mostly the dollar: other currencies moved the same way.`, `Sebagian besar karena dolar: mata uang lain bergerak ke arah yang sama.`),
    country: L(`Mostly something specific to ${place(d.code)}: other currencies did not move like this.`, `Sebagian besar karena faktor ${place(d.code)} sendiri: mata uang lain tidak bergerak seperti ini.`),
    both: L('The dollar and the country both pushed.', 'Dolar dan faktor negaranya sama-sama mendorong.')
  }[verdict];
  const bar = (name, v) => `<span>${name}</span><svg viewBox="-100 0 200 18" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0V18" stroke="var(--centre)" stroke-width=".8"/><rect x="${Math.min(0, (v / max) * 96)}" y="4" width="${Math.abs((v / max) * 96)}" height="10" fill="var(${v > 0 ? '--weak' : '--strong'})"/></svg><span class="num">${v > 0 ? '+' : v < 0 ? '−' : ''}${num(Math.abs(v), 1)} ${L('SD', 'SB')}</span>`;
  return `<section><h2>${L('The dollar, or the country?', 'Karena dolar, atau karena negaranya?')}</h2><p style="margin-top:6px">${say}</p><div class="parts">${bar(L('Dollar part', 'Bagian dolar'), dollar)}${bar(L('Country part', 'Bagian negara'), country)}</div></section>`;
}

const CHARTS = () => [['move', L('Daily move', 'Gerakan harian')], ['country', L('Country part', 'Bagian negara')], ['cusum', 'CUSUM'], ['ewma', 'EWMA'], ['aewma', L('Adaptive EWMA', 'EWMA adaptif')], ['vol', L('Volatility', 'Volatilitas')]];
const EXPLAIN = {
  move: () => L('Each point is one day\'s surprise: the move the model did not expect, in standard deviations. Points outside the dashed limits are signals.', 'Tiap titik adalah kejutan satu hari: gerakan yang tidak diperkirakan model, dalam simpangan baku. Titik di luar garis putus-putus adalah sinyal.'),
  country: () => L('The same surprise after taking out what other currencies did that day.', 'Kejutan yang sama setelah gerakan mata uang lain di hari itu dikeluarkan.'),
  cusum: () => L('Adds up small surprises in the same direction. It finds slow shifts that no single day shows.', 'Menjumlahkan kejutan kecil yang searah. Pergeseran pelan terlihat di sini walau tidak ada satu hari pun yang menonjol.'),
  ewma: () => L('A moving average of the surprises that gives recent days more weight.', 'Rata-rata bergerak dari kejutan, dengan bobot lebih besar untuk hari-hari terakhir.'),
  aewma: () => L('EWMA that reacts faster when a surprise is large.', 'EWMA yang bereaksi lebih cepat saat kejutannya besar.'),
  vol: () => L('How much the currency moves on a typical day, estimated from recent days.', 'Seberapa besar mata uang ini biasanya bergerak dalam sehari, ditaksir dari hari-hari terakhir.')
};

function drawControl(d) {
  const host = $('control');
  if (!host) return;
  const n = d.series.dates.length, from = S.span ? Math.max(0, n - S.span) : 0, cut = (a) => a.slice(from), dates = cut(d.series.dates);
  const p1 = d.series.dates.indexOf(d.spc.phase1_fit_end ?? d.spc.phase1_end_date) - from;
  const h = innerWidth >= 1000 && innerHeight >= 620 ? Math.max(190, Math.min(420, Math.round(innerHeight * 0.38))) : 260;
  const shared = { dates, fmtDate: tickDate, fmt: (v) => num(v, Math.abs(v) % 1 ? 1 : 0), height: h, split: p1, splitLabel: L('Monitoring starts', 'Mulai dipantau'), label: `${currencyName(d.code)}: ${CHARTS().find(([k]) => k === S.chart)[1]}` };
  if (S.chart === 'vol') { // no limits here, so a plain line
    const v = cut(d.series.sigma_pct);
    comparePlot(host, { ...shared, series: [{ code: '%', values: v }], fmt: (x) => num(x, 2), height: h, tip: (i) => `<strong>${date(dates[i])}</strong><br>${num(v[i], 2)}%` });
    return;
  }
  const one = { move: [d.series.z_scores, d.spc.fattail_warn, d.spc.fattail_crit], country: [d.factor?.country_z, d.factor?.country_warn, d.factor?.country_crit], ewma: [d.series.ewma, d.spc.ewma_ucl, 99], aewma: [d.series.aewma, d.spc.aewma_ucl, 99], cusum: [d.series.cusum_pos, d.spc.cusum_h, 99] }[S.chart];
  const v = cut(one[0]), low = S.chart === 'cusum' ? cut(d.series.cusum_neg) : null;
  controlPlot(host, {
    ...shared, values: v, warn: one[1], crit: one[2], second: low, limitLabel: `${L('Limit', 'Batas')} ${num(one[1], 1)}`,
    tip: (i) => `<strong>${date(dates[i])}</strong><br>${S.chart === 'cusum' ? `${L('Weaker', 'Melemah')} ${num(v[i], 1)}<br>${L('Stronger', 'Menguat')} ${num(Math.abs(low[i]), 1)}` : `${num(v[i], 2)} ${L('SD', 'SB')}`}`
  });
}
function bandsOf(d, id) {
  const fc = d.models[id].fc, cal = d.forecast.conformal;
  return S.bands === 'calibrated' && id === d.recommended_model && cal?.point ? { ...cal, point: fc.point } : fc;
}
function drawRange(d) {
  const host = $('range');
  if (!host) return;
  const h = innerWidth >= 1000 && innerHeight >= 620 ? Math.max(200, Math.min(460, Math.round(innerHeight * 0.44))) : 280;
  const id = activeModel(d), fc = bandsOf(d, id), past = d.series.actual.slice(-(S.span || 523)), dates = d.series.dates.slice(-past.length).concat(d.forecast.dates);
  rangePlot(host, {
    dates, past, fc, height: h, fmtDate: tickDate, fmt: rate, label: `${currencyName(d.code)}: ${L('rate and 30-day range', 'kurs dan rentang 30 hari')}`,
    tip: (i) => { const k = i - past.length; return k < 0 ? `<strong>${date(dates[i])}</strong><br>${rate(past[i])}` : `<strong>${date(dates[i])}</strong><br>95%: ${rate(fc.lo95[k])} – ${rate(fc.hi95[k])}<br>80%: ${rate(fc.lo80[k])} – ${rate(fc.hi80[k])}`; }
  });
}

const fold = (id, title, body) => (body ? `<details data-fold="${id}"${S.open.has(id) ? ' open' : ''}><summary>${title}</summary><div>${body}</div></details>` : '');
const table = (head, rows) => `<div class="scroll"><table><thead><tr>${head.map(([t, n]) => `<th scope="col"${n ? ' class="num"' : ''}>${t}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
const td = (v, n = true) => `<td${n ? ' class="num"' : ''}>${v}</td>`;

function weightsBlock(d) {
  const w = d.vol_weights;
  if (!w?.weights) return '';
  const name = POOL(), top = Math.max(...Object.values(w.weights));
  const q = w.qlike, how = w.method === 'xgboost' ? L('XGBoost weights', 'bobot XGBoost') : L('weights from past errors', 'bobot dari galat masa lalu');
  return `<p>${L(`Six models estimate how much this currency will move. In use: <strong>${how}</strong>, trained on data up to ${date(w.trained_on)}.`, `Enam model menaksir seberapa besar mata uang ini akan bergerak. Yang dipakai: <strong>${how}</strong>, dilatih dengan data sampai ${date(w.trained_on)}.`)}</p>
    <div class="weights">${Object.entries(w.weights).map(([k, v]) => `<span>${name[k]}</span><i style="width:${(v / top) * 100}%"></i><span class="num">${num(v * 100, 0)}%</span>`).join('')}</div>
    ${q ? `<p class="note">${L(`Every week both ways of weighting are scored on days they have not seen, and XGBoost is used only when it wins. Last score (lower is better): XGBoost ${num(q.xgboost, 4)}, past errors ${num(q.past_loss, 4)}, equal weights ${num(q.equal, 4)}, GARCH-t alone ${num(q.garch, 4)}.`, `Setiap minggu kedua cara pembobotan dinilai pada hari yang belum pernah dilihatnya, dan XGBoost dipakai hanya kalau menang. Nilai terakhir (makin kecil makin baik): XGBoost ${num(q.xgboost, 4)}, galat masa lalu ${num(q.past_loss, 4)}, bobot sama rata ${num(q.equal, 4)}, GARCH-t sendirian ${num(q.garch, 4)}.`)}</p>` : ''}`;
}
function modelsBlock(d) {
  const rows = modelIds(d).filter((id) => id !== 'combined').map((id) => {
    const m = d.models[id], dm = d.backtest.cv_metrics?.[id], win = dm && (dm.dm_sig_h1 || dm.dm_sig_h5);
    return `<tr class="${id === d.recommended_model ? 'is-on' : ''}">${td(`${MODELS()[id]}${id === d.recommended_model ? ` <strong>${L('(recommended)', '(disarankan)')}</strong>` : ''}`, false)}${td(`${num(m.mape_1d, 3)}%`)}${td(`${num(m.mape_30d, 2)}%`)}${td(has(m.cov_95) ? `${num(m.cov_95, 0)}%` : '–')}${td(id === 'naive' ? L('Yardstick', 'Pembanding') : win ? L('Better', 'Lebih baik') : L('No clear gain', 'Tidak jelas lebih baik'), false)}</tr>`;
  });
  return `${table([[L('Model', 'Model')], [L('Error, 1 day', 'Galat 1 hari'), 1], [L('Error, 30 days', 'Galat 30 hari'), 1], [L('Inside the 95% range', 'Masuk rentang 95%'), 1], [L('Against the last rate', 'Terhadap kurs terakhir')]], rows)}
    <p class="note" style="margin-top:10px">${L(`Scored on ${d.backtest.n_origins ?? '–'} past starting days. When no model clearly beats the last rate, the last rate is recommended.`, `Dinilai dari ${d.backtest.n_origins ?? '–'} titik awal di masa lalu. Kalau tidak ada model yang jelas mengalahkan kurs terakhir, kurs terakhir yang disarankan.`)}</p>`;
}
const signalsBlock = (d) => (d.spc.events?.length ? table([[L('Date', 'Tanggal')], [L('Change', 'Perubahan'), 1], [L('Surprise', 'Kejutan'), 1], [L('Signal', 'Sinyal')]], d.spc.events.map((e) => `<tr>${td(date(e.date), false)}${td(`<span class="${tone(e.chg_1d_pct)}">${pct(e.chg_1d_pct)}</span>`)}${td(`${num(e.z_score, 1)} ${L('SD', 'SB')}`)}${td(e.severity.startsWith('Action') ? L('Far outside', 'Jauh di luar') : L('Outside', 'Di luar'), false)}</tr>`)) : `<p>${L('No signals in this window.', 'Tidak ada sinyal di rentang ini.')}</p>`);
function auditBlock(d) {
  const r = (S.audit?.records ?? []).filter((x) => x.code === d.code);
  if (!r.length) return '';
  return table([[L('Forecast made', 'Dibuat')], [L('Model', 'Model')], [L('Forecast, 5 days', 'Ramalan 5 hari'), 1], [L('Actual', 'Aktual'), 1], [L('Error', 'Galat'), 1], [L('Error of the last rate', 'Galat kurs terakhir'), 1]], r.map((x) => `<tr>${td(date(x.origin_date), false)}${td(esc(x.model), false)}${td(rate(x.fc_5d))}${td(has(x.actual_5d) ? rate(x.actual_5d) : L(`due ${tickDate(x.target_5d)}`, `jatuh ${tickDate(x.target_5d)}`))}${td(has(x.ape_5d) ? `${num(x.ape_5d, 2)}%` : '–')}${td(has(x.naive_ape_5d) ? `${num(x.naive_ape_5d, 2)}%` : '–')}</tr>`));
}
function checksBlock(d) {
  const g = d.diagnostics, p2 = d.spc.phase2_alarms, ok = (b) => (b ? L('Passed', 'Lolos') : L('Not passed', 'Tidak lolos'));
  const rows = [
    [L('No pattern left in the residuals (Ljung-Box)', 'Tidak ada pola tersisa di residual (Ljung-Box)'), g.box_ljung_p, g.white_noise_pass],
    [L('Steady variance after the volatility model (ARCH)', 'Varians stabil setelah model volatilitas (ARCH)'), g.arch_p, g.homoscedastic_pass],
    [L('Normal or Student-t tails', 'Ekor normal atau Student-t'), g.jb_p, g.normality_pass]
  ].map(([t, p, b]) => `<tr>${td(t, false)}${td(has(p) ? num(p, 3) : '–')}${td(ok(b), false)}</tr>`);
  const alarm = p2 ? `<p style="margin-top:12px">${L(`Since monitoring started ${p2.days} trading days ago: ${p2.warn} signals, ${p2.crit} of them far outside. By chance alone about ${num((p2.days * p2.warn_nominal_pct) / 100, 1)} and ${num((p2.days * p2.crit_nominal_pct) / 100, 1)} would be expected.`, `Sejak pemantauan dimulai ${p2.days} hari bursa lalu: ${p2.warn} sinyal, ${p2.crit} di antaranya jauh di luar batas. Kalau hanya kebetulan, perkiraannya sekitar ${num((p2.days * p2.warn_nominal_pct) / 100, 1)} dan ${num((p2.days * p2.crit_nominal_pct) / 100, 1)}.`)}</p>` : '';
  return `${table([[L('Check', 'Pemeriksaan')], ['p', 1], [L('Result', 'Hasil')]], rows)}<p class="note" style="margin-top:10px">${esc(d.model.label)}</p>${alarm}`;
}

function renderSheet() {
  const d = S.display;
  if (!d) return;
  const c = S.by.get(S.code), peg = c.regime === 'pegged', star = S.stars.includes(c.code);
  const self = S.code === S.base, unit = S.flip ? `${S.base} ${L('per 1', 'per 1')} ${c.code}` : `${c.code} ${L('per 1', 'per 1')} ${S.base}`;
  const id = activeModel(d), fc = bandsOf(d, id), k = fc.lo95.length - 1;
  const month = d.chg_30d_pct;
  const title = S.base === 'USD' && !S.flip ? headline(c) : currencyName(c.code);
  document.title = c.code + ': ' + title + ' | World Currency Monitor';
  const brk = c.regime_change && typeof c.break_date === 'string' ? `<p class="note">${L(`This currency changed its behaviour around ${date(c.break_date)}. Read older days with care.`, `Perilaku mata uang ini berubah sekitar ${date(c.break_date)}. Baca hari-hari sebelumnya dengan hati-hati.`)}</p>` : '';
  const charts = CHARTS().filter(([x]) => x !== 'country' || Array.isArray(d.factor?.country_z));
  if (!charts.some(([x]) => x === S.chart)) S.chart = 'move';
  const tabs = self
    ? [['control', L('Control chart', 'Control chart')], ['details', L('Models & checks', 'Model & pemeriksaan')]]
    : [['control', L('Control chart', 'Control chart')], ['forecast', L('30-day forecast', 'Ramalan 30 hari')], ['details', L('Models & checks', 'Model & pemeriksaan')]];
  if (!tabs.some(([t]) => t === S.sheetTab)) S.sheetTab = 'control';
  const tabBar = peg ? '' : `<div class="seg" role="tablist" aria-label="${L('Sheet views', 'Tampilan lembar')}">${tabs.map(([t, label]) => `<button type="button" role="tab" data-sheet-tab="${t}" aria-pressed="${S.sheetTab === t}" aria-selected="${S.sheetTab === t}">${label}</button>`).join('')}</div>`;
  const bodyHtml = peg
    ? `<p>${L('A fixed rate has no daily surprise to monitor, so there are no control limits and no forecast here.', 'Kurs tetap tidak punya kejutan harian untuk dipantau, jadi di sini tidak ada batas kendali dan ramalan.')}</p>`
    : S.sheetTab === 'forecast' && !self
      ? `<section class="sheet__chart-sec"><div class="row"><h2>${L('The next 30 trading days', '30 hari bursa ke depan')}</h2>${pick('model', modelIds(d).map((m) => [m, `${MODELS()[m]}${m === d.recommended_model ? ` ${L('(recommended)', '(disarankan)')}` : ''}`]), id, L('Model', 'Model'))}</div>
          <p>${L(`By ${date(d.forecast.dates[k])} the rate should be between <strong>${rate(fc.lo95[k])}</strong> and <strong>${rate(fc.hi95[k])}</strong>, with 95% confidence.`, `Sampai ${date(d.forecast.dates[k])} kursnya diperkirakan antara <strong>${rate(fc.lo95[k])}</strong> dan <strong>${rate(fc.hi95[k])}</strong>, dengan keyakinan 95%.`)}</p>
          <div id="range" class="plot" style="margin-top:6px"></div>
          <div class="row" style="margin-top:6px"><label class="note">${L('Amount in', 'Jumlah dalam')} ${S.flip ? c.code : S.base} <input class="pick" id="amount" type="number" min="0" step="any" inputmode="decimal" value="${S.amount}" style="width:9rem" /></label><p id="amount-out"></p>
          ${id === d.recommended_model && d.forecast.conformal?.point ? seg('bands', [['standard', L('Model range', 'Rentang model')], ['calibrated', L('Calibrated range', 'Rentang terkalibrasi')]], S.bands, L('Range type', 'Jenis rentang')) : ''}</div></section>`
      : S.sheetTab === 'details'
        ? `${fold('weights', L('How the volatility models are weighted', 'Cara model volatilitas dibobot'), weightsBlock(S.raw))}${fold('models', L('All forecast models and their errors', 'Semua model ramalan dan galatnya'), modelsBlock(S.raw))}${fold('signals', L('Past signals', 'Sinyal sebelumnya'), signalsBlock(S.raw))}${fold('audit', L('Earlier forecasts against what happened', 'Ramalan lama dan kenyataannya'), auditBlock(S.raw))}${fold('checks', L('Model checks', 'Pemeriksaan model'), checksBlock(S.raw))}`
        : `<div class="sheet__summary-grid">
            <section><h2>${L('Is today unusual?', 'Apakah hari ini tidak biasa?')}</h2><div style="margin-top:6px">${gauge(c, S.raw)}</div>
              <p class="note">${L('Thick mark: today. Pale dots: prior 20 days.', 'Garis tebal: hari ini. Titik pucat: 20 hari sebelumnya.')}${S.base === 'USD' && !S.flip ? '' : ` ${L('Monitored vs USD.', 'Dipantau terhadap USD.')}`}</p></section>
            ${factorBlock(S.raw)}
          </div>
          <section class="sheet__chart-sec"><div class="row"><h2>${L('Control chart', 'Control chart')}</h2>${seg('span', [[60, L('3m', '3b')], [180, L('9m', '9b')], [0, L('2y', '2t')]], S.span, L('Period', 'Periode'))}</div>
            <div>${seg('chart', charts, S.chart, L('Chart type', 'Jenis grafik'))}</div>
            <div id="control" class="plot" style="margin-top:4px"></div><p class="note">${EXPLAIN[S.chart]()}</p></section>`;
  $('sheet').innerHTML = `
    <header class="sheet__head">
      <div class="sheet__title-row">
        <div>
          <h2 class="verdict">${esc(title)}</h2>
          <p class="mute" style="margin-top:4px;font-size:0.86rem;">${esc(place(c.code))} · ${status(c)}</p>
        </div>
        <div class="sheet__tools">
          <button type="button" class="btn" data-star="${c.code}" aria-pressed="${star}">${star ? '★' : '☆'} ${star ? L('Saved', 'Tersimpan') : L('Save', 'Simpan')}</button>
          <button type="button" class="btn" data-act="link">${L('Copy link', 'Salin tautan')}</button>
          ${pick('base', Object.keys(BASE_CURRENCIES).map((b) => [b, b]), S.base, L('In', 'Dalam'))}
          <button type="button" class="btn" data-act="flip" aria-pressed="${S.flip}">${L('Flip', 'Balik')}</button>
        </div>
      </div>
      <div class="sheet__bar">
        <p class="rate"><span><strong>${rate(d.spot)}</strong> ${unit}</span><span>${L('1d', '1h')} <span class="${tone(weakening(d, d.chg_1d_pct))}">${pct(d.chg_1d_pct)}</span></span><span>${L('1m', '1b')} <span class="${tone(weakening(d, month))}">${pct(month)}</span></span></p>
        ${tabBar}
      </div>
      ${brk}
    </header>
    <div class="sheet__body">${bodyHtml}</div>`;
  if (!peg) {
    if (S.sheetTab === 'control') drawControl(S.raw);
    else if (S.sheetTab === 'forecast' && !self) { drawRange(d); showAmount(d); }
  }
}
function showAmount(d = S.display) {
  const o = $('amount-out');
  if (!o || !d) return;
  const fc = bandsOf(d, activeModel(d)), k = fc.lo95.length - 1, u = S.flip ? S.base : S.code;
  o.innerHTML = `${L('Today', 'Hari ini')} <strong>${num(S.amount * d.spot, 2)} ${u}</strong>. ${L('In 30 days', '30 hari lagi')} ${num(S.amount * fc.lo95[k], 2)} – ${num(S.amount * fc.hi95[k], 2)} ${u}`;
}

/** The line above the globe: which currency is selected, with a way to its charts. */
function renderPicked() {
  const c = S.display;
  if (!c) return;
  $('picked').innerHTML = `<strong>${esc(currencyName(c.code))}</strong> ${S.flip ? S.base : c.code} ${L('per', 'per')} ${S.flip ? c.code : S.base} <span class="${tone(weakening(c, c.chg_1d_pct))}">${pct(c.chg_1d_pct)}</span> <a class="btn" href="#explorer" style="margin-left:8px">${L('Open charts', 'Buka grafik')}</a>`;
}

let requestId = 0;
let requestedBase = S.base, requestedCode = S.code;
async function select(code, { openExplorer = false, push = true, base = requestedBase } = {}) {
  if (!S.by.has(code)) return false;
  const id = ++requestId;
  requestedBase = base;
  requestedCode = code;
  try {
    const [raw, other] = await Promise.all([fetchCurrencyDetail(code), base === 'USD' ? null : fetchCurrencyDetail(base)]);
    if (id !== requestId) return false;
    // Commit the pair together. A slow response must never relabel a different quote.
    const detail = view(raw, base, other);
    Object.assign(S, { code, base, raw, detail, display: S.flip ? invertDetailQuote(detail) : detail });
  } catch (err) {
    if (id !== requestId) return false;
    requestedBase = S.base;
    requestedCode = S.code;
    console.error(err);
    renderSheet();
    const message = document.createElement('p');
    message.setAttribute('role', 'alert');
    message.textContent = L('Could not load ', 'Gagal memuat ') + code + '/' + base + L('. Try again.', '. Coba lagi.');
    if (!S.detail) $('sheet').replaceChildren();
    $('sheet').prepend(message);
    return;
  }
  if (openExplorer) showPage('explorer', { push: false });
  if (push) history.replaceState(null, '', '#' + code);
  renderSheet(); renderPicked(); globe?.focusCurrency(code); chat?.sync();
  if (S.page === 'method') renderMethod();
  document.querySelectorAll('[data-row]').forEach((r) => r.classList.toggle('is-on', r.dataset.row === code));
  return true;
}

/* ---------- Compare ---------- */
let compareId = 0;
async function renderCompare() {
  const id = ++compareId;
  let ds;
  try {
    ds = await Promise.all(S.compare.map(fetchCurrencyDetail));
  } catch (error) {
    if (id !== compareId) return;
    $('compare').innerHTML = '<button class="btn" type="button" data-act="retry-compare">' +
      L('Retry comparison', 'Coba bandingkan lagi') + '</button>';
    return;
  }
  if (id !== compareId) return;
  const n = ds[0].series.dates.length, from = S.compareSpan ? n - S.compareSpan : 0;
  const dates = ds[0].series.dates.slice(from), series = ds.map((d) => ({ code: d.code, values: d.series.actual.slice(from).map((v, _, a) => (v / a[0]) * 100) }));
  const blocs = S.factors?.hca_clusters ?? [];
  $('compare').innerHTML = `<div class="row"><h2>${L('Compare currencies', 'Bandingkan mata uang')}</h2>${seg('compareSpan', [[60, L('3 months', '3 bulan')], [180, L('9 months', '9 bulan')], [0, L('2 years', '2 tahun')]], S.compareSpan, L('Period', 'Periode'))}</div>
    <p class="note">${L('All start at 100. A rising line is a currency losing value against the dollar.', 'Semua dimulai dari 100. Garis naik berarti mata uang itu melemah terhadap dolar.')}</p>
    <div class="chips">${series.map((s, i) => `<button type="button" class="btn" data-drop="${s.code}" aria-label="${L('Remove', 'Hapus')} ${s.code}"><i style="width:14px;height:4px;background:var(${HUES[i]})"></i>${esc(currencyName(s.code))} <span class="${tone(s.values.at(-1) - 100)}">${pct(s.values.at(-1) - 100, 1)}</span> ×</button>`).join('')}
      ${S.compare.length < 4 ? pick('add', [['', L('Add a currency', 'Tambah mata uang')], ...S.sum.currencies.filter((c) => !S.compare.includes(c.code)).map((c) => [c.code, `${c.code} ${currencyName(c.code)}`]).sort()], '', '') : ''}</div>
    <div id="cmp" class="plot"></div>
    ${blocs.length ? `<h3>${L('Currencies that move together', 'Mata uang yang bergerak bersama')}</h3><div class="chips">${blocs.map((b) => `<button type="button" class="btn" data-bloc="${b.anchors.slice(0, 4).join()}">${b.anchors.slice(0, 4).join(', ')} <span class="mute">${b.size > b.anchors.slice(0, 4).length ? `${L(`and ${b.size - Math.min(4, b.anchors.length)} more`, `dan ${b.size - Math.min(4, b.anchors.length)} lainnya`)} · ` : ''}r ${num(b.avg_correlation, 2)}</span></button>`).join('')}</div>` : ''}`;
  const cmpH = innerWidth >= 1000 && innerHeight >= 620 ? Math.max(260, Math.min(520, Math.round(innerHeight * 0.46))) : 300;
  comparePlot($('cmp'), { dates, series, height: cmpH, fmtDate: tickDate, fmt: (v) => num(v, 0), label: `${L('Compare currencies', 'Bandingkan mata uang')}: ${S.compare.join(', ')}`, tip: (i) => `<strong>${date(dates[i])}</strong>${series.map((s) => `<br>${s.code} ${num(s.values[i], 1)}`).join('')}` });
}

/* ---------- All currencies ---------- */
const SORTS = () => [['unusual', L('Most unusual', 'Paling tidak biasa')], ['day', L('Change today', 'Perubahan hari ini')], ['month', L('Change, 1 month', 'Perubahan 1 bulan')], ['name', L('Name', 'Nama')]];
const ORDER = {
  unusual: (a, b) => out(b) - out(a) || Math.abs(b.latest_z ?? 0) - Math.abs(a.latest_z ?? 0), name: (a, b) => currencyName(a.code).localeCompare(currencyName(b.code), loc()),
  day: (a, b) => b.chg_1d_pct - a.chg_1d_pct, month: (a, b) => b.chg_30d_pct - a.chg_30d_pct
};
const found = (c, q) => [c.code, currencyName(c.code), c.name, place(c.code), CURRENCY_GEO[c.code]?.[2] ?? ''].some((s) => s.toLowerCase().includes(q));
const listed = () => S.sum.currencies.filter((c) => (!S.query || found(c, S.query)) && (!S.region || CURRENCY_GEO[c.code]?.[4] === S.region) && (S.only === 'all' || (S.only === 'out' && out(c)) || (S.only === 'stars' && S.stars.includes(c.code)) || (S.only === 'fixed' && c.regime === 'pegged'))).sort(ORDER[S.sort]);
function renderAll() {
  const select = (name, options) => `<select class="pick" data-pick="${name}" aria-label="${name === 'region' ? L('Region', 'Wilayah') : L('Sort by', 'Urutkan')}">${options.map(([v, t]) => `<option value="${v}"${v === S[name] ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  const hint = L('Search country or currency', 'Cari negara atau mata uang');
  $('all').innerHTML = `<div class="row" style="margin-bottom:0"><h2>${L('Currencies', 'Mata uang')}</h2><span class="mute" id="count" aria-live="polite"></span></div>
    <input id="find" type="search" autocomplete="off" placeholder="${hint}" aria-label="${hint}" value="${esc(S.query)}" />
    <div class="two">${select('region', [['', L('All regions', 'Semua wilayah')], ...Object.entries(REGIONS).map(([en, id]) => [en, L(en, id)])])}${select('sort', SORTS())}</div>
    ${seg('only', [['all', L('All', 'Semua')], ['out', L('Outside', 'Di luar')], ['stars', L('Saved', 'Tersimpan')], ['fixed', L('Fixed', 'Tetap')]], S.only, L('Show', 'Tampilkan'))}<ul id="rows"></ul>`;
  renderRows();
}
function renderRows() {
  const rows = listed(), why = (c) => ({ dollar: L('dollar', 'dolar'), country: L('country', 'negara'), both: L('dollar and country', 'dolar dan negara') })[c.factor_verdict];
  $('count').textContent = `${rows.length} / ${S.sum.currencies.length}`;
  $('rows').innerHTML = rows.map((c) => {
    const s = S.stars.includes(c.code), note = c.regime === 'pegged' ? L('Fixed rate', 'Kurs tetap') : `${num(Math.abs(c.latest_z), 1)} ${L('SD', 'SB')}${out(c) ? `, ${L('outside', 'di luar')}` : ''}${why(c) ? ` (${why(c)})` : ''}`;
    return `<li data-row="${c.code}" class="${c.code === S.code ? 'is-on' : ''}"><button type="button" class="star" data-star="${c.code}" aria-pressed="${s}" aria-label="${L('Save', 'Simpan')} ${c.code}">${s ? '★' : '☆'}</button><a href="#${c.code}"><span>${esc(currencyName(c.code))}</span><span>${rate(c.spot)}</span><span class="${out(c) ? tone(c.latest_z) : 'mute'}">${c.code} · ${note}</span><span class="${tone(c.chg_1d_pct)}">${pct(c.chg_1d_pct)}</span></a></li>`;
  }).join('') || `<li><p class="wait" style="margin:auto;padding:40px 16px">${S.only === 'stars' && !S.stars.length ? L('Nothing saved yet. Press the star next to a currency.', 'Belum ada yang disimpan. Tekan bintang di samping mata uang.') : L('No currency matches this search.', 'Tidak ada mata uang yang cocok.')}</p></li>`;
}

/* ---------- Method & Time-Series Model Workbench ---------- */
const SHORT_MODEL = () => ({
  combined: L('Combined Vol', 'Vol Gabungan'),
  naive: 'Naive',
  arima: 'ARIMA',
  garch: 'GARCH-t',
  gjr_garch: 'GJR-GARCH-t',
  ets: 'ETS',
  theta: 'Theta',
  kfas: 'KFAS',
  ensemble: 'Ensemble'
});

function diagnosticsGrid(d) {
  const g = d.diagnostics ?? {};
  const lm = d.model?.long_memory;
  const rows = [
    [L('ADF level / diff p', 'ADF level / diff p'), `${has(g.adf_level_p) ? num(g.adf_level_p, 3) : '–'} / ${has(g.adf_diff_p) ? num(g.adf_diff_p, 3) : '–'}`],
    [L('KPSS diff p', 'KPSS diff p'), has(g.kpss_diff_p) ? num(g.kpss_diff_p, 3) : '–'],
    [L('Box-Ljung p (lag ' + (g.box_ljung_lag ?? 10) + ')', 'Box-Ljung p (lag ' + (g.box_ljung_lag ?? 10) + ')'), `${has(g.box_ljung_p) ? num(g.box_ljung_p, 3) : '–'} · ${g.white_noise_pass ? L('Pass', 'Lolos') : L('Fail', 'Gagal')}`],
    [L('ARCH-LM before → after', 'ARCH-LM sebelum → sesudah'), `${has(g.arch_p_before) ? num(g.arch_p_before, 4) : '–'} → ${has(g.arch_p) ? num(g.arch_p, 4) : '–'}`],
    [L('Excess kurtosis / JB p', 'Excess kurtosis / JB p'), `${has(g.excess_kurtosis) ? num(g.excess_kurtosis, 2) : '–'} / ${has(g.jb_p) ? num(g.jb_p, 3) : '–'}`],
    [L('Long memory d (ret / vol)', 'Long memory d (ret / vol)'), lm ? `${num(lm.d_ret, 3)} / ${num(lm.d_vol, 3)}` : '–']
  ];
  return `<div class="method-diags">${rows.map(([k, v]) => `<div><span>${k}</span><strong>${v}</strong></div>`).join('')}</div>`;
}

function modelOutputTable(d, id) {
  const diag = diagnosticsGrid(d);
  if (id === 'combined') {
    const w = d.vol_weights;
    if (!w?.weights) return `<p class="note">${L('Combined volatility weights are not available for this currency.', 'Bobot volatilitas gabungan tidak tersedia untuk mata uang ini.')}</p>${diag}`;
    const name = POOL(), top = Math.max(...Object.values(w.weights));
    const q = w.qlike;
    const how = w.method === 'xgboost' ? 'XGBoost' : L('Past-loss weighting', 'Pembobotan galat lalu');
    return `<p class="note" style="margin-bottom:8px">${L(`Method in use: <strong>${how}</strong> (trained up to ${date(w.trained_on)}).`, `Metode aktif: <strong>${how}</strong> (dilatih s/d ${date(w.trained_on)}).`)}</p>
      <div class="weights" style="max-width:none">${Object.entries(w.weights).map(([k, v]) => `<span>${name[k] ?? k}</span><i style="width:${(v / top) * 100}%"></i><span class="num">${num(v * 100, 1)}%</span>`).join('')}</div>
      ${q ? table([[L('Weighting Scheme', 'Skema Bobot')], ['QLIKE ↓', 1]], [
        ['XGBoost', q.xgboost], [L('Past loss', 'Galat lalu'), q.past_loss], [L('Equal weights', 'Bobot sama'), q.equal], ['GARCH-t', q.garch]
      ].map(([k, v]) => `<tr${(w.method === 'xgboost' && k === 'XGBoost') || (w.method !== 'xgboost' && (k === 'Past loss' || k === 'Galat lalu')) ? ' class="is-on"' : ''}>${td(k, false)}${td(has(v) ? num(v, 4) : '–')}</tr>`)) : ''}
      ${diag}`;
  }
  if (id === 'kfas' && d.model?.kfas) {
    const k = d.model.kfas, snr = has(k.sigma_eps) && k.sigma_eps > 0 ? k.sigma_eta / k.sigma_eps : null;
    const rows = [
      ['σ_η (level noise)', num(k.sigma_eta, 5)],
      ['σ_ε (obs noise)', num(k.sigma_eps, 5)],
      [L('Signal-to-noise (σ_η / σ_ε)', 'Rasio sinyal-derau (σ_η / σ_ε)'), has(snr) ? num(snr, 3) : '–']
    ].map(([p, v]) => `<tr>${td(p, false)}${td(v)}</tr>`);
    return `${table([[L('State-Space Parameter', 'Parameter State-Space')], [L('Estimate', 'Estimasi'), 1]], rows)}${diag}`;
  }
  if (['arima', 'garch', 'gjr_garch'].includes(id)) {
    const params = Array.isArray(d.model?.params) ? d.model.params : [];
    const pTable = params.length
      ? table([[L('Parameter', 'Parameter')], [L('Estimate', 'Estimasi'), 1], ['SE', 1], ['z', 1], ['p-value', 1]],
        params.map((p) => `<tr>${td(`<code>${esc(p.name)}</code>`, false)}${td(has(p.estimate) ? num(p.estimate, 6) : '–')}${td(has(p.se) ? num(p.se, 5) : '–')}${td(has(p.z) ? num(p.z, 2) : '–')}${td(has(p.p_value) ? num(p.p_value, 4) : '–')}</tr>`))
      : `<p class="note">${L('No parameter table stored for this currency.', 'Tabel parameter belum tersimpan untuk mata uang ini.')}</p>`;
    const vSpec = id === 'gjr_garch' ? d.model?.gjr_garch : id === 'garch' ? d.model?.garch : null;
    const vBlock = vSpec
      ? `<div class="method-diags" style="margin-top:8px">
          <div><span>${L('Variance eq.', 'Pers. varians')}</span><strong>${esc(vSpec.model_type ?? id)}</strong></div>
          <div><span>ω / α₁ / β₁</span><strong>${has(vSpec.omega) ? vSpec.omega.toExponential(1) : '–'} / ${num(vSpec.alpha1, 4)} / ${num(vSpec.beta1, 4)}</strong></div>
          <div><span>${L('γ₁ / Persistence', 'γ₁ / Persistensi')}</span><strong>${num(vSpec.gamma1, 4)} / ${num(vSpec.persistence, 4)}</strong></div>
          <div><span>${L('Student-t df / σ today', 'df Student-t / σ hari ini')}</span><strong>${num(vSpec.df_student, 2)} / ${num(vSpec.sigma_today_pct, 3)}%</strong></div>
        </div>`
      : '';
    return `${pTable}${vBlock}${diag}`;
  }
  const mObj = d.models?.[id];
  const dm = d.backtest?.cv_metrics?.[id];
  const verdict = id === 'naive'
    ? L('Random-walk benchmark', 'Pembanding random walk')
    : dm?.dm_sig_h1 || dm?.dm_sig_h5
      ? L('Beats baseline (Diebold-Mariano p < 0.05)', 'Mengalahkan baseline (Diebold-Mariano p < 0,05)')
      : L('Equivalent to random walk', 'Setara random walk');
  const metaRows = [
    [L('Model', 'Model'), esc(mObj?.label ?? MODELS()[id] ?? id)],
    [L('Rolling CV origins', 'Titik uji rolling CV'), has(d.backtest?.n_origins) ? String(d.backtest.n_origins) : '–'],
    [L('1d / 30d RMSE', 'RMSE 1h / 30h'), has(mObj?.rmse_1d) ? `${num(mObj.rmse_1d, 3)}` : '–'],
    [L('DM verdict', 'Hasil DM'), verdict]
  ].map(([k, v]) => `<tr>${td(k, false)}${td(v, false)}</tr>`);
  return `${table([[L('Specification', 'Spesifikasi')], [L('Value', 'Nilai'), 1]], metaRows)}${diag}`;
}

function modelHorizonsTable(d, id) {
  const cvId = id === 'combined' ? d.recommended_model : id;
  const bh = d.backtest?.cv_metrics?.[cvId]?.by_horizon;
  if (!bh) return `<p class="note">${L('Horizon-by-horizon CV scores are not stored for this model.', 'Skor CV per horizon belum tersimpan untuk model ini.')}</p>`;
  const note = id === 'combined'
    ? `<p class="note" style="margin-bottom:8px">${L(`Showing rolling CV horizons for the active base model (${MODELS()[cvId] ?? cvId}).`, `Menampilkan horizon rolling CV untuk model dasar aktif (${MODELS()[cvId] ?? cvId}).`)}</p>`
    : '';
  const rows = Object.values(bh).map((h) => `<tr>
    ${td(`h=${h.h}d`, false)}
    ${td(has(h.mape) ? `${num(h.mape, 3)}%` : '–')}
    ${td(has(h.rmse) ? num(h.rmse, 3) : '–')}
    ${td(has(h.mase) ? num(h.mase, 3) : '–')}
    ${td(has(h.crps) ? num(h.crps, 2) : '–')}
    ${td(has(h.cov_80) ? `${num(h.cov_80, 1)}%` : '–')}
    ${td(has(h.cov_95) ? `${num(h.cov_95, 1)}%` : '–')}
    ${td(has(h.dm_vs_naive_p) ? num(h.dm_vs_naive_p, 3) : '–')}
  </tr>`);
  return `${note}${table([
    [L('Horizon', 'Horizon')], ['MAPE', 1], ['RMSE', 1], ['MASE', 1], ['CRPS', 1], ['Cov 80%', 1], ['Cov 95%', 1], ['DM p', 1]
  ], rows)}`;
}

function modelScheduleTable(d, id) {
  const fc = d.models?.[id]?.fc;
  const dates = d.forecast?.dates ?? [];
  if (!fc?.point?.length || !dates.length) return `<p class="note">${L('30-day forecast schedule is unavailable for this model.', 'Jadwal ramalan 30 hari tidak tersedia untuk model ini.')}</p>`;
  const rows = fc.point.map((pt, i) => {
    const spread = has(pt) && pt !== 0 && has(fc.hi95[i]) && has(fc.lo95[i]) ? ((fc.hi95[i] - fc.lo95[i]) / (2 * Math.abs(pt))) * 100 : null;
    return `<tr>
      ${td(`+${i + 1}`, false)}
      ${td(tickDate(dates[i]), false)}
      ${td(rate(pt))}
      ${td(`${rate(fc.lo80[i])} – ${rate(fc.hi80[i])}`)}
      ${td(`${rate(fc.lo95[i])} – ${rate(fc.hi95[i])}`)}
      ${td(has(spread) ? `±${num(spread, 2)}%` : '–')}
    </tr>`;
  });
  return table([[L('Day', 'Hari')], [L('Date', 'Tanggal')], [L('Point', 'Titik'), 1], ['80%', 1], ['95%', 1], [L('±Half 95%', '±½ 95%'), 1]], rows);
}

function globalLeaderboardTable(selectedId, recId) {
  const board = S.cv?.summary?.model_leaderboard ?? [];
  if (!board.length) return `<p class="note">${L('Loading global CV leaderboard…', 'Memuat papan skor CV global…')}</p>`;
  const activeKey = selectedId === 'combined' ? recId : selectedId;
  const rows = board.map((b) => {
    const name = SHORT_MODEL()[b.id] ?? (b.id === 'drift' ? 'Drift' : b.id);
    const selectable = Boolean(MODELS()[b.id]);
    return `<tr class="${b.id === activeKey ? 'is-on' : ''}"${selectable ? ` data-method-model="${b.id}" role="button" tabindex="0"` : ''}>
      ${td(`${name}${b.id === recId ? ' ★' : ''}`, false)}
      ${td(has(b.median_mape_1d) ? `${num(b.median_mape_1d, 3)}%` : '–')}
      ${td(has(b.median_mape_30d) ? `${num(b.median_mape_30d, 2)}%` : '–')}
      ${td(has(b.median_mase_1d) ? num(b.median_mase_1d, 3) : '–')}
      ${td(has(b.mean_cov_95) ? `${num(b.mean_cov_95, 1)}%` : '–')}
      ${td(has(b.dm_verified_wins) ? String(b.dm_verified_wins) : '0')}
    </tr>`;
  });
  return table([
    [L('Model', 'Model')],
    [L('1d MAPE', 'MAPE 1h'), 1],
    [L('30d MAPE', 'MAPE 30h'), 1],
    [L('1d MASE', 'MASE 1h'), 1],
    [L('Cov 95%', 'Cak. 95%'), 1],
    [L('DM Wins', 'Menang DM'), 1]
  ], rows);
}

function renderMethod() {
  if (!S.sum) return;
  const m = S.sum.meta, cv = S.cv?.summary;
  const d = withCombined(S.raw);
  const activeCurrencies = S.sum.currencies.filter((c) => c.regime === 'active').sort((a, b) => a.code.localeCompare(b.code));
  const curOpts = activeCurrencies.map((c) => [c.code, `${c.code} · ${currencyName(c.code)}`]);
  const ids = d ? modelIds(d) : [];
  const id = d && ids.length ? activeModel(d) : null;
  const peg = d?.regime === 'pegged';

  const items = [
    [L('Data source', 'Sumber data'), L(`${m.total_currencies} daily rates from fawazahmed0 currency-api (${date(m.history_start)} – ${date(m.history_end)}). Free open feed; 1-day glitches repaired & logged.`, `${m.total_currencies} kurs harian dari currency-api fawazahmed0 (${date(m.history_start)} – ${date(m.history_end)}). Sumber terbuka; anomali 1 hari diperbaiki & dicatat.`)],
    [L('Control limits', 'Batas kendali'), L('Phase I learns each currency up to a fixed cut-off, then locks settings. Phase II monitors 1-step-ahead surprises with fat-tail-adjusted limits.', 'Fase I mempelajari tiap mata uang s/d tanggal potong, lalu dikunci. Fase II memantau kejutan 1-hari-ke-depan dengan batas sadar ekor tebal.')],
    [L('Dollar vs country', 'Dolar vs negara'), L('Leave-one-out PCA extracts the global USD factor without a currency explaining itself; the residual captures country-specific shocks.', 'PCA leave-one-out memisahkan faktor dolar global tanpa melibatkan mata uang itu sendiri; sisanya adalah guncangan spesifik negara.')],
    [L('Forecast limits', 'Batas ramalan'), `${L('FX rates approximate a random walk, so interval calibration matters more than direction.', 'Kurs mendekati random walk, jadi kalibrasi rentang lebih penting dari arah.')} ${has(cv?.parametric_cov_95) ? L(`60-origin 95% coverage: ${num(cv.parametric_cov_95, 1)}%.`, `Cakupan 95% (60 origin): ${num(cv.parametric_cov_95, 1)}%.`) : ''}`],
    [L('Multiple testing', 'Uji ganda'), L('Across 136 floating currencies, false alarms cluster during USD spikes. Single alarms invite inspection, not certainty.', 'Pada 136 mata uang mengambang, alarm palsu bergerombol saat dolar melonjak. Satu alarm adalah pemicu cek, bukan kepastian.')],
    [L('Foundation study', 'Penelitian dasar'), `Alfarizi, M. F., &amp; Fadani, R. I. (2026). <cite>Deteksi Sinyal Out-of-Control pada Peramalan Nilai Tukar Melalui Pendekatan ARIMA-Control Chart</cite>. SNS XIV, Unpad.`]
  ];

  let labBody = '';
  if (!d) {
    labBody = `<p class="wait">${L('Loading model outputs…', 'Memuat output model…')}</p>`;
  } else if (peg) {
    labBody = `<div class="card method-lab__empty"><p>${L(`${d.code} uses a fixed (pegged) rate, so no time-series forecast or model parameters are estimated.`, `${d.code} memakai kurs tetap (pegged), sehingga tidak ada ramalan deret waktu maupun parameter model.`)}</p><button type="button" class="btn" data-code="IDR">${L('Inspect IDR models', 'Lihat model IDR')}</button></div>`;
  } else {
    const rec = d.recommended_model;
    const mObj = d.models?.[id];
    const dm = d.backtest?.cv_metrics?.[id === 'combined' ? rec : id];
    const fc = mObj?.fc;
    const k = fc?.lo95?.length ? fc.lo95.length - 1 : -1;
    const dmText = d.backtest?.dm_beats_baseline
      ? L('Beats RW (DM p < 0.05)', 'Unggul vs RW (DM p < 0,05)')
      : L('Equivalent to RW', 'Setara RW');
    const recTag = id === rec ? ` · ★ ${L('Recommended', 'Disarankan')}` : '';
    const modelBar = `<div class="method-models" role="group" aria-label="${L('Select time-series model', 'Pilih model deret waktu')}">${ids.map((mid) => `<button type="button" class="btn method-mbtn${mid === id ? ' is-on' : ''}" data-method-model="${mid}" aria-pressed="${mid === id}">${SHORT_MODEL()[mid] ?? mid}${mid === rec ? ' ★' : ''}</button>`).join('')}</div>`;
    const tabs = [
      ['output', L('Parameters & checks', 'Parameter & uji')],
      ['horizons', L('CV by horizon', 'CV per horizon')],
      ['schedule', L('30d schedule', 'Jadwal 30 hari')]
    ];
    const tabBar = `<div class="seg" role="tablist" aria-label="${L('Model output tabs', 'Tab output model')}">${tabs.map(([t, label]) => `<button type="button" role="tab" data-method-tab="${t}" aria-pressed="${S.methodTab === t}" aria-selected="${S.methodTab === t}">${label}</button>`).join('')}</div>`;
    const tabBody = S.methodTab === 'horizons'
      ? modelHorizonsTable(d, id)
      : S.methodTab === 'schedule'
        ? modelScheduleTable(d, id)
        : modelOutputTable(d, id);
    const kpis = [
      [L('1d MAPE', 'MAPE 1h'), has(mObj?.mape_1d) ? `${num(mObj.mape_1d, 3)}%` : has(d.models?.[rec]?.mape_1d) ? `${num(d.models[rec].mape_1d, 3)}%` : '–'],
      [L('30d MAPE', 'MAPE 30h'), has(mObj?.mape_30d) ? `${num(mObj.mape_30d, 2)}%` : has(d.models?.[rec]?.mape_30d) ? `${num(d.models[rec].mape_30d, 2)}%` : '–'],
      [L('1d MASE', 'MASE 1h'), has(mObj?.mase_1d) ? num(mObj.mase_1d, 3) : has(dm?.mase_1d) ? num(dm.mase_1d, 3) : '–'],
      [L('95% Coverage', 'Cakupan 95%'), has(mObj?.cov_95) ? `${num(mObj.cov_95, 1)}%` : has(dm?.cov_95_avg) ? `${num(dm.cov_95_avg, 1)}%` : '–']
    ];
    labBody = `
      ${modelBar}
      <div class="method-lab__grid">
        <section class="card method-card method-lab__output">
          <div class="method-card__head">
            <div>
              <h3>${esc(MODELS()[id] ?? id)}${recTag}</h3>
              <p class="method-spec">${esc(d.model?.label ?? '')}${has(d.model?.aic) ? ` · AIC ${num(d.model.aic, 1)}` : ''}${has(d.model?.bic) ? ` · BIC ${num(d.model.bic, 1)}` : ''} · ${dmText}</p>
            </div>
          </div>
          <div class="method-kpis">${kpis.map(([a, b]) => `<div><span>${a}</span><strong>${b}</strong></div>`).join('')}</div>
          <div class="row" style="margin:6px 0">${tabBar}</div>
          <div class="method-table-wrap">${tabBody}</div>
        </section>
        <div class="method-lab__viz">
          <section class="card method-card">
            <div class="method-card__head">
              <h3>${esc(d.code)} · ${esc(SHORT_MODEL()[id] ?? id)} ${L('30-day forecast', 'ramalan 30 hari')}</h3>
              <p class="method-spec">${k >= 0 ? `${date(d.forecast.dates[k])}: <strong>${rate(fc.point[k])}</strong> (${rate(fc.lo95[k])} – ${rate(fc.hi95[k])})` : ''}</p>
            </div>
            <div id="method-plot" class="plot" style="min-height:195px"></div>
          </section>
          <section class="card method-card">
            <div class="method-card__head">
              <h3>${L('Global CV leaderboard', 'Papan skor CV global')}</h3>
              <p class="method-spec">${cv ? L(`${cv.evaluated_active} floating currencies · ${S.cv.n_origins} origins · Click row to switch model`, `${cv.evaluated_active} mata uang mengambang · ${S.cv.n_origins} origin · Klik baris untuk ganti model`) : ''}</p>
            </div>
            <div class="method-table-wrap">${globalLeaderboardTable(id, rec)}</div>
          </section>
        </div>
      </div>`;
  }

  $('method-body').innerHTML = `
    <div class="method-lab">
      <div class="method-lab__bar">
        <div>
          <h2>${L('Time-Series Model Output', 'Output Model Deret Waktu')}</h2>
          <p class="note">${L('Pick any floating currency and model to inspect estimated parameters, diagnostics, rolling CV scores, and 30-day forecasts.', 'Pilih mata uang mengambang dan model untuk melihat parameter estimasi, uji diagnostik, skor rolling CV, dan ramalan 30 hari.')}</p>
        </div>
        ${pick('methodCode', curOpts, d && !peg ? d.code : 'IDR', L('Currency', 'Mata uang'))}
      </div>
      ${labBody}
    </div>
    <section class="method-notes">
      <h3 class="method-notes__title">${L('Methodology specifications', 'Ringkasan metodologi')}</h3>
      <div class="cols">${items.map(([h, p]) => `<div><h3>${h}</h3><p>${p}</p></div>`).join('')}</div>
    </section>`;

  if (d && !peg && id && d.models?.[id]?.fc?.point?.length && $('method-plot')) {
    const pastLen = Math.min(90, d.series.actual.length);
    const past = d.series.actual.slice(-pastLen);
    const dates = d.series.dates.slice(-pastLen).concat(d.forecast.dates);
    const fc = d.models[id].fc;
    const h = innerWidth >= 1000 && innerHeight >= 620 ? Math.max(190, Math.min(250, Math.round(innerHeight * 0.24))) : 210;
    rangePlot($('method-plot'), {
      dates, past, fc, height: h, fmtDate: tickDate, fmt: rate, label: `${d.code} ${SHORT_MODEL()[id] ?? id}: ${L('30-day forecast', 'ramalan 30 hari')}`,
      tip: (i) => { const idx = i - past.length; return idx < 0 ? `<strong>${date(dates[i])}</strong><br>${rate(past[i])}` : `<strong>${date(dates[i])}</strong><br>${L('Point', 'Titik')}: ${rate(fc.point[idx])}<br>95%: ${rate(fc.lo95[idx])} – ${rate(fc.hi95[idx])}`; }
    });
  }
}

/* ---------- Start and events ---------- */
let globe = null, cover = null, chat = null, compareOn = false, factorsLoading = false;

function ensureCover() {
  if (cover || !S.sum) return cover;
  cover = createEditorialGlobe('cover-globe', {
    scene: (w, h) => {
      const copy = document.querySelector('.cover__copy');
      const r = Math.min(Math.max(0.38 * w, 250), 0.66 * h);
      const top = copy ? copy.offsetTop + copy.offsetHeight + 36 : h * 0.44;
      const y = top + r;
      const home = $('home');
      if (home) { home.style.setProperty('--ring-y', `${Math.round(y)}px`); home.style.setProperty('--ring-d', `${Math.round(r * 2.18)}px`); }
      return { x: w / 2, y, r };
    },
    glow: true, text: () => ({})
  });
  S.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  cover?.setCurrencies(S.sum.currencies);
  cover?.setAutoSpin(true);
  cover?.pause(S.page !== 'home' || S.still);
  return cover;
}

function ensureGlobe() {
  if (globe || !S.sum) return globe;
  globe = createEditorialGlobe('globe', {
    onSelectCurrency: (c) => select(c),
    glow: { on: true, off: false }[store('wcm-glow')], onGlow: (on) => store('wcm-glow', on ? 'on' : 'off'),
    tip: (c) => `<strong>${esc(currencyName(c.code))}</strong><br>${rate(c.spot)} ${L('per 1 USD', 'per 1 USD')}<br><span class="${tone(c.chg_1d_pct)}">${pct(c.chg_1d_pct)}</span> ${L('today', 'hari ini')}<br>${status(c)}`,
    say: (c) => `${headline(c)}. ${status(c)}.`,
    text: () => ({ label: L('World map. Arrow keys turn it, plus and minus zoom, Enter opens the country in the middle. The list of currencies below holds the same data.', 'Peta dunia. Tombol panah memutar, plus dan minus memperbesar atau memperkecil, Enter membuka negara di tengah. Daftar mata uang di bawah memuat data yang sama.'), zoomIn: L('Zoom in', 'Perbesar'), zoomOut: L('Zoom out', 'Perkecil'), glow: L('Moving light', 'Cahaya bergerak'), stronger: L('Stronger', 'Menguat'), normal: L('Normal', 'Biasa'), weaker: L('Weaker', 'Melemah'), fixed: L('Fixed or US dollar', 'Kurs tetap atau dolar AS'), failed: L('The map could not be loaded. The list below holds the same data.', 'Peta gagal dimuat. Daftar di bawah memuat data yang sama.') })
  });
  globe?.setCurrencies(S.sum.currencies);
  globe?.setSpcFilter(S.map);
  const mode = document.querySelector('[data-mode][aria-pressed="true"]')?.dataset.mode;
  if (mode) globe?.setLayerMode(mode);
  if (S.code) globe?.focusCurrency(S.code, true);
  return globe;
}

function showPage(next, { push = true } = {}) {
  const target = PAGES.has(next) ? next : 'home';
  S.page = target;
  for (const id of PAGES) {
    const el = $(id);
    if (el) el.classList.toggle('is-active', id === target);
  }
  document.querySelectorAll('#pages a').forEach((a) => {
    if (a.hash === `#${target}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (push) history.replaceState(null, '', `#${target}`);
  scrollTo(0, 0);
  if (target === 'home') {
    globe?.pause(true);
    ensureCover();
    cover?.pause(S.still);
    requestAnimationFrame(() => cover?.resize());
  } else if (target === 'overview') {
    cover?.pause(true);
    ensureGlobe();
    globe?.pause(false);
    requestAnimationFrame(() => { globe?.resize(); globe?.focusCurrency(S.code); });
  } else {
    cover?.pause(true);
    globe?.pause(true);
    if (target === 'explorer') requestAnimationFrame(() => renderSheet());
    else if (target === 'method') requestAnimationFrame(() => renderMethod());
    else if (target === 'compare') {
      if (!S.factors && !factorsLoading) {
        factorsLoading = true;
        fetchGlobalFactors().then((f) => { S.factors = f; compareOn = true; renderCompare(); }).catch(() => { compareOn = true; renderCompare(); });
      } else {
        compareOn = true;
        requestAnimationFrame(() => renderCompare());
      }
    }
  }
}

function renderEverything() {
  renderChrome(); renderDay(); renderPicked(); renderSheet(); renderAll(); renderMethod(); globe?.relabel(); chat?.sync();
  if (compareOn && S.page === 'compare') renderCompare();
}

document.addEventListener('click', async (e) => {
  const link = e.target.closest('a[href^="#"]');
  if (link) {
    const h = link.getAttribute('href').slice(1);
    if (PAGES.has(h)) {
      e.preventDefault();
      showPage(h);
      return;
    }
    const code = h.toUpperCase();
    if (S.by.has(code)) {
      e.preventDefault();
      select(code, { openExplorer: true });
      return;
    }
  }
  const mRow = e.target.closest?.('tr[data-method-model]');
  if (mRow) { S.model = mRow.dataset.methodModel; renderMethod(); renderSheet(); return; }
  const b = e.target.closest('button');
  if (!b) return;
  const D = b.dataset;
  if (D.sheetTab) { S.sheetTab = D.sheetTab; renderSheet(); $('sheet').querySelector(`[data-sheet-tab="${D.sheetTab}"]`)?.focus({ preventScroll: true }); }
  else if (D.methodTab) { S.methodTab = D.methodTab; renderMethod(); $('method-body').querySelector(`[data-method-tab="${D.methodTab}"]`)?.focus({ preventScroll: true }); }
  else if (D.methodModel) { S.model = D.methodModel; renderMethod(); renderSheet(); }
  else if (D.lang) { S.lang = D.lang; store('wcm-lang', S.lang); renderEverything(); }
  else if (b.id === 'theme') { const r = document.documentElement, light = r.dataset.theme !== 'light'; if (light) r.dataset.theme = 'light'; else delete r.dataset.theme; store('wcm-theme', light ? 'light' : 'dark'); renderChrome(); globe?.setTheme(); cover?.setTheme(); }
  else if (D.mode) { globe?.setLayerMode(D.mode); document.querySelectorAll('[data-mode]').forEach((x) => x.setAttribute('aria-pressed', x === b)); }
  else if (D.star) { S.stars = S.stars.includes(D.star) ? S.stars.filter((c) => c !== D.star) : [...S.stars, D.star]; saveWatchlist(S.stars); const inSheet = $('sheet').contains(b); renderSheet(); renderRows(); (inSheet ? $('sheet') : $('all')).querySelector(`[data-star="${D.star}"]`)?.focus({ preventScroll: true }); }
  else if (D.set) {
    S[D.set] = ['span', 'compareSpan'].includes(D.set) ? Number(D.value) : D.value;
    const again = () => document.querySelector(`[data-set="${D.set}"][data-value="${D.value}"]`)?.focus({ preventScroll: true });
    if (D.set === 'compareSpan') { await renderCompare(); again(); } else if (D.set === 'only') { renderAll(); again(); } else if (D.set === 'map') { globe?.setSpcFilter(S.map); renderChrome(); again(); } else { renderSheet(); again(); }
  }
  else if (D.act === 'retry-compare') renderCompare();
  else if (D.drop) { if (S.compare.length > 1) { S.compare = S.compare.filter((c) => c !== D.drop); renderCompare(); } }
  else if (D.bloc) { S.compare = D.bloc.split(','); renderCompare(); }
  else if (D.act === 'flip') { S.flip = !S.flip; S.display = S.flip ? invertDetailQuote(S.detail) : S.detail; renderSheet(); renderPicked(); $('sheet').querySelector('[data-act=flip]').focus(); }
  else if (D.act === 'link') { const ok = await navigator.clipboard?.writeText(location.href).then(() => true, () => false); b.textContent = ok ? L('Copied', 'Tersalin') : location.href; }
  else if (D.code) select(D.code, { openExplorer: S.page === 'overview' && S.code === D.code });
});
document.addEventListener('change', async (e) => {
  const k = e.target.dataset.pick, v = e.target.value;
  if (!k) return;
  if (k === 'add') { if (v) { S.compare.push(v); renderCompare(); } return; }
  if (k === 'methodCode') { await select(v, { openExplorer: false, push: false }); renderMethod(); return; }
  if (k === 'base') {
    if (!await select(requestedCode, { base: v })) return;
  } else {
    S[k] = v;
    if (k === 'region' || k === 'sort') { renderRows(); return; }
    renderSheet();
  }
  document.querySelector(`[data-pick=${k}]`)?.focus({ preventScroll: true });
});
document.addEventListener('input', (e) => { if (e.target.id === 'find') { S.query = e.target.value.trim().toLowerCase(); renderRows(); $('rows').scrollTop = 0; } if (e.target.id === 'amount') { S.amount = Math.max(0, Number(e.target.value) || 0); showAmount(); } });
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'find') { const c = listed()[0]; if (c) { select(c.code, { openExplorer: true }); $('sheet').focus({ preventScroll: true }); } } });
document.addEventListener('toggle', (e) => { const f = e.target.dataset?.fold; if (f) S.open[e.target.open ? 'add' : 'delete'](f); }, true);
addEventListener('hashchange', () => {
  const h = location.hash.slice(1);
  if (PAGES.has(h)) showPage(h, { push: false });
  else if (S.by.has(h.toUpperCase())) select(h.toUpperCase(), { push: false, openExplorer: true });
});

renderChrome();
try {
  S.sum = await fetchSummary();
  S.by = new Map(S.sum.currencies.map((c) => [c.code, c]));
  renderDay(); renderMethod();
  $('map-mode').hidden = !S.sum.currencies.some((c) => has(c.country_z));
  const rawHash = location.hash.slice(1);
  const wish = rawHash.toUpperCase();
  const initialPage = PAGES.has(rawHash) ? rawHash : S.by.has(wish) ? 'explorer' : 'home';
  await select(S.by.has(wish) ? wish : 'IDR', { push: false });
  renderAll();
  S.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  fetchAuditLog().then((a) => { S.audit = a; if (S.sheetTab === 'details') renderSheet(); });
  fetchCvSummary().then((c) => { S.cv = c; renderMethod(); });
  chat = createChatAssistant({
    getContext: () => ({
      lang: S.lang, page: S.page, sum: S.sum, by: S.by, code: S.code, detail: S.display, raw: S.raw,
      factors: S.factors, cv: S.cv, audit: S.audit,
      loadDetail: fetchCurrencyDetail,
      loadFactors: async () => (S.factors ??= await fetchGlobalFactors().catch(() => null)),
      currencyName, place
    }),
    onAction: async (a) => {
      if (a.type === 'page') showPage(a.page);
      else if (a.type === 'explorer' && a.code) await select(a.code, { openExplorer: true });
      else if (a.type === 'focus' && a.code) {
        await select(a.code, { openExplorer: false });
        showPage('overview');
      } else if (a.type === 'sheet' && a.code) {
        S.sheetTab = a.tab || 'control';
        await select(a.code, { openExplorer: true });
      } else if (a.type === 'compare' && a.codes?.length) {
        S.compare = a.codes.filter((c) => S.by.has(c)).slice(0, 4);
        if (!S.factors && !factorsLoading) {
          factorsLoading = true;
          S.factors = await fetchGlobalFactors().catch(() => null);
        }
        compareOn = true;
        showPage('compare');
      }
    }
  });
  showPage(initialPage, { push: false });
} catch (err) {
  console.error(err);
  $('day').innerHTML = $('sheet').innerHTML = `<p class="wait">${L('The data could not be loaded. Check your connection and reload the page.', 'Data gagal dimuat. Periksa koneksi lalu muat ulang halaman.')}</p>`;
}
