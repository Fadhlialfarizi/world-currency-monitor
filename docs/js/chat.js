/**
 * World Currency Monitor assistant (live-data-aware, bilingual ID/EN).
 * Runs 100% locally on GitHub Pages using live summary, detail, factor, and CV JSON data,
 * and can optionally delegate to a remote LLM endpoint via window.WCM_CHAT_ENDPOINT.
 */
import { CURRENCY_GEO } from './data.js?v=13';

const has = (v) => typeof v === 'number' && Number.isFinite(v);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmtRich = (text) => esc(text).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');

const AMBIGUOUS_CODES = new Set([
  'ALL', 'TOP', 'TRY', 'MAD', 'PEN', 'CUP', 'GEL', 'BAM', 'BOB',
  'RON', 'SOS', 'MOP', 'ERN', 'STD', 'WST', 'GIP', 'BTN', 'SBD'
]);

const ALIASES = [
  ['IDR', ['rupiah', 'indonesia', 'jakarta', 'indo']],
  ['USD', ['dolar as', 'us dollar', 'usd']],
  ['EUR', ['euro', 'eropa', 'europe', 'eurozone']],
  ['JPY', ['yen', 'jepang', 'japan', 'tokyo']],
  ['GBP', ['pound', 'poundsterling', 'sterling', 'inggris', 'uk', 'britain', 'london']],
  ['SGD', ['singapura', 'singapore', 'sgd']],
  ['MYR', ['ringgit', 'malaysia', 'kuala lumpur']],
  ['THB', ['baht', 'thailand', 'bangkok']],
  ['PHP', ['peso filipina', 'filipina', 'philippines', 'manila']],
  ['VND', ['dong', 'vietnam', 'hanoi']],
  ['CNY', ['yuan', 'renminbi', 'rmb', 'china', 'tiongkok', 'beijing']],
  ['KRW', ['won', 'korea selatan', 'korea', 'seoul']],
  ['INR', ['rupee', 'india', 'mumbai', 'delhi']],
  ['AUD', ['dolar australia', 'australia', 'sydney', 'aussie']],
  ['NZD', ['selandia baru', 'new zealand', 'kiwi']],
  ['CHF', ['franc swiss', 'swiss', 'switzerland', 'zurich']],
  ['CAD', ['dolar kanada', 'kanada', 'canada', 'loonie']],
  ['BRL', ['real brazil', 'brazil', 'brasil', 'sao paulo']],
  ['MXN', ['meksiko', 'mexico']],
  ['TRY', ['lira turki', 'turki', 'turkey', 'turkiye', 'lira']],
  ['VES', ['bolivar', 'venezuela', 'caracas']],
  ['MNT', ['tugrik', 'mongolia']],
  ['ARS', ['argentina']],
  ['EGP', ['mesir', 'egypt']],
  ['NGN', ['nigeria', 'naira']],
  ['ZAR', ['rand', 'afrika selatan', 'south africa']],
  ['SAR', ['riyal', 'arab saudi', 'saudi']],
  ['AED', ['dirham', 'uae', 'emirat', 'dubai']],
  ['AOA', ['kwanza', 'angola']],
  ['VUV', ['vatu', 'vanuatu']],
  ['BTN', ['ngultrum', 'bhutan']],
  ['TWD', ['taiwan']],
  ['HKD', ['hong kong']],
  ['SEK', ['swedia', 'sweden']],
  ['NOK', ['norwegia', 'norway']],
  ['PLN', ['polandia', 'poland', 'zloty']]
];

const MODEL_NAMES = (id) => ({
  combined: id ? 'Gabungan model volatilitas berbobot' : 'Weighted volatility models',
  naive: id ? 'Naive (kurs terakhir)' : 'Naive (last rate)',
  arima: 'ARIMA',
  garch: 'ARIMA + GARCH-t',
  gjr_garch: 'ARIMA + GJR-GARCH-t',
  ets: 'Exponential smoothing (ETS)',
  theta: 'Theta',
  kfas: id ? 'Local level (state space)' : 'Local level (state space)',
  ensemble: id ? 'Ensemble bobot sama' : 'Equal-weight ensemble'
});

const out = (c) => Boolean(c && ['Action (±3σ)', 'Warning (±2σ)'].includes(c.spc_status));

function numFmt(v, lang, d = 2) {
  if (!has(v)) return '–';
  return v.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US', {
    minimumFractionDigits: Math.min(d, 6),
    maximumFractionDigits: d
  });
}
function rateFmt(v, lang) {
  return numFmt(v, lang, v === 0 || v >= 1000 ? 0 : v >= 10 ? 2 : v >= 0.1 ? 4 : 6);
}
function pctFmt(v, lang, d = 2) {
  if (!has(v)) return '–';
  const s = numFmt(Math.abs(v), lang, d);
  return `${/[1-9]/.test(s) ? (v > 0 ? '+' : '−') : ''}${s}%`;
}
function dateFmt(iso, lang) {
  if (!iso) return '';
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(
    lang === 'id' ? 'id-ID' : 'en-US',
    { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }
  );
}
function statusText(c, isId) {
  if (!c) return '';
  if (c.regime === 'pegged') return isId ? 'Kurs tetap (pegged)' : 'Fixed rate (pegged)';
  if (c.spc_status === 'Action (±3σ)') return isId ? 'Jauh di luar batas (±3σ)' : 'Far outside its limits (±3σ)';
  if (c.spc_status === 'Warning (±2σ)') return isId ? 'Di luar batas (±2σ)' : 'Outside its limits (±2σ)';
  if (c.spc_status === 'Watch (5d)') return isId ? 'Dalam batas, ada sinyal baru-baru ini' : 'Within limits, recent signal';
  return isId ? 'Dalam batas normal' : 'Within normal limits';
}
function moodText(status, isId) {
  const map = {
    Calm: isId ? 'Tenang' : 'Calm',
    Elevated: isId ? 'Meningkat' : 'Elevated',
    'Systemic Stress': isId ? 'Tertekan' : 'Stressed'
  };
  return map[status] ?? status ?? '–';
}

function getCurrencyLabel(code, ctx) {
  if (ctx.currencyName) return ctx.currencyName(code);
  return ctx.by?.get(code)?.name ?? code;
}
function getPlaceLabel(code, ctx) {
  if (ctx.place) return ctx.place(code);
  return CURRENCY_GEO[code]?.[3] ?? code;
}

/**
 * Extracts ISO currency codes mentioned in query without triggering false positives on
 * common lowercase English words such as "all", "top", "try", "mad", "pen".
 */
export function detectCurrencies(query, ctx = {}) {
  const raw = String(query ?? '');
  const low = raw.toLowerCase();
  const by = ctx.by ?? new Map();
  const found = [];
  const add = (code) => {
    if (code && by.has(code) && !found.includes(code)) found.push(code);
  };

  // 1. Exact word-boundary ISO codes (ambiguous words require ALL-CAPS)
  for (const m of raw.matchAll(/\b([A-Za-z]{3})\b/g)) {
    const tok = m[1];
    const up = tok.toUpperCase();
    if (!by.has(up)) continue;
    if (AMBIGUOUS_CODES.has(up) && tok !== up) continue;
    add(up);
  }

  // 2. Curated bilingual aliases
  for (const [code, words] of ALIASES) {
    if (!by.has(code)) continue;
    if (words.some((w) => new RegExp(`(?:^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z])`, 'i').test(low))) {
      add(code);
    }
  }

  // 3. Dynamic matching against country/city names from CURRENCY_GEO & summary names
  if (found.length < 4) {
    for (const [code, c] of by.entries()) {
      if (found.includes(code)) continue;
      const geo = CURRENCY_GEO[code];
      const candidates = [c?.name, geo?.[2], geo?.[3]].filter((s) => typeof s === 'string' && s.length >= 5);
      if (candidates.some((name) => low.includes(name.toLowerCase()))) add(code);
      if (found.length >= 4) break;
    }
  }

  return found.slice(0, 4);
}

async function resolveDetail(target, ctx) {
  if (!target) return null;
  if (ctx.raw && ctx.raw.code === target) return ctx.raw;
  if (ctx.detail && ctx.detail.code === target && ctx.detail.forecast) return ctx.detail;
  if (typeof ctx.loadDetail === 'function') {
    try { return await ctx.loadDetail(target); } catch { return null; }
  }
  return null;
}

function buildCompactContext(ctx) {
  const m = ctx.sum?.meta ?? {};
  const act = (ctx.sum?.currencies ?? []).filter((c) => c.regime === 'active');
  const alerts = act.filter(out).sort((a, b) => Math.abs(b.latest_z ?? 0) - Math.abs(a.latest_z ?? 0));
  const cur = ctx.by?.get(ctx.code);
  return JSON.stringify({
    date: m.history_end,
    total_currencies: m.total_currencies,
    floating: act.length,
    alerts_count: alerts.length,
    typical_alerts: m.typical_2s_alerts,
    global_mood: m.global_stress_status,
    pc1_var_pct: m.global_pc1_var_pct,
    median_mape_1d: m.median_oos_mape_1d,
    top_alerts: alerts.slice(0, 6).map((c) => ({ code: c.code, chg_1d: c.chg_1d_pct, z: c.latest_z, status: c.spc_status })),
    selected: cur ? { code: cur.code, spot: cur.spot, chg_1d: cur.chg_1d_pct, chg_30d: cur.chg_30d_pct, z: cur.latest_z, status: cur.spc_status, factor_verdict: cur.factor_verdict, country_z: cur.country_z } : null,
    recommended_model: ctx.raw?.recommended_model
  });
}

async function tryRemoteEndpoint(query, ctx) {
  const endpoint = ctx.endpoint ?? globalThis.WCM_CHAT_ENDPOINT;
  if (!endpoint || typeof fetch !== 'function') return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        message: query,
        lang: ctx.lang,
        selected: ctx.code,
        context: buildCompactContext(ctx)
      })
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.reply || data?.text || data?.answer;
    if (typeof text !== 'string' || !text.trim()) return null;
    return {
      text: text.trim(),
      actions: [],
      suggestions: ctx.lang === 'id'
        ? ['Ringkasan sinyal hari ini', `Analisis ${ctx.code || 'IDR'}`, 'Bandingkan IDR dan JPY']
        : ['Today’s alert briefing', `Analyze ${ctx.code || 'IDR'}`, 'Compare IDR and JPY']
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function currencySummaryReply(c, detail, ctx, isId) {
  const lang = isId ? 'id' : 'en';
  const name = getCurrencyLabel(c.code, ctx);
  const place = getPlaceLabel(c.code, ctx);
  const lines = [
    `**${name} (${c.code})** · ${place}`,
    isId
      ? `Kurs saat ini: **${rateFmt(c.spot, lang)}** per 1 USD (1 hari **${pctFmt(c.chg_1d_pct, lang)}**, 1 bulan **${pctFmt(c.chg_30d_pct, lang)}**).`
      : `Current rate: **${rateFmt(c.spot, lang)}** per 1 USD (1d **${pctFmt(c.chg_1d_pct, lang)}**, 1m **${pctFmt(c.chg_30d_pct, lang)}**).`,
    isId
      ? `Status SPC: **${statusText(c, true)}**${c.regime === 'active' ? ` (kejutan ${numFmt(Math.abs(c.latest_z), lang, 1)} SB).` : '.'}`
      : `SPC status: **${statusText(c, false)}**${c.regime === 'active' ? ` (${numFmt(Math.abs(c.latest_z), lang, 1)} SD surprise).` : '.'}`
  ];

  if (detail?.factor?.today && has(detail.factor.today.dollar)) {
    const f = detail.factor.today;
    const verdict = {
      normal: isId ? 'normal pada kedua bagian' : 'normal on both parts',
      dollar: isId ? 'terutama didorong dolar AS' : 'mostly driven by the US dollar',
      country: isId ? `terutama faktor spesifik ${place}` : `mostly specific to ${place}`,
      both: isId ? 'didorong dolar sekaligus faktor negara' : 'driven by both the dollar and country factors'
    }[f.verdict] ?? f.verdict;
    lines.push(
      isId
        ? `Dekomposisi: **${verdict}** (dolar ${pctSignedSd(f.dollar, lang)} SB, negara ${pctSignedSd(f.country, lang)} SB; R² dolar ${numFmt(detail.factor.r2_pct, lang, 0)}%).`
        : `Driver split: **${verdict}** (dollar ${pctSignedSd(f.dollar, lang)} SD, country ${pctSignedSd(f.country, lang)} SD; dollar R² ${numFmt(detail.factor.r2_pct, lang, 0)}%).`
    );
  }

  if (c.regime !== 'pegged' && detail?.forecast?.dates?.length) {
    const rec = detail.recommended_model;
    const fc = detail.forecast.combined?.point ? detail.forecast.combined : detail.models?.[rec]?.fc;
    if (fc?.lo95?.length && fc?.hi95?.length) {
      const k = fc.lo95.length - 1;
      const mName = MODEL_NAMES(isId)[rec] ?? rec;
      lines.push(
        isId
          ? `Rentang 95% hingga ${dateFmt(detail.forecast.dates[k], lang)}: **${rateFmt(fc.lo95[k], lang)} – ${rateFmt(fc.hi95[k], lang)}** (model disarankan: **${mName}**).`
          : `95% range through ${dateFmt(detail.forecast.dates[k], lang)}: **${rateFmt(fc.lo95[k], lang)} – ${rateFmt(fc.hi95[k], lang)}** (recommended: **${mName}**).`
      );
    }
  }

  return {
    text: lines.join('\n'),
    actions: [
      { label: isId ? `Buka ${c.code} di Jelajah` : `Open ${c.code} in Explorer`, type: 'explorer', code: c.code },
      { label: isId ? `Fokus ${c.code} di Globe` : `Focus ${c.code} on Globe`, type: 'focus', code: c.code }
    ],
    suggestions: isId
      ? [`Dolar atau negara untuk ${c.code}?`, `Model & ramalan ${c.code}`, 'Ringkasan sinyal hari ini']
      : [`Dollar vs country for ${c.code}?`, `${c.code} model & forecast`, 'Today’s alert briefing']
  };
}

const pctSignedSd = (v, lang) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${numFmt(Math.abs(v), lang, 1)}`;

/** Pure bilingual Q&A engine backed by live World Currency Monitor data. */
export async function answerQuestion(query, ctx = {}) {
  const isId = ctx.lang === 'id';
  const lang = isId ? 'id' : 'en';
  const q = String(query ?? '').trim();
  const low = q.toLowerCase();

  const remote = await tryRemoteEndpoint(q, ctx);
  if (remote) return remote;

  if (!ctx.sum?.currencies?.length) {
    return {
      text: isId
        ? 'Data mata uang masih dimuat. Coba tanyakan lagi sebentar.'
        : 'Currency data is still loading. Please try again in a moment.',
      actions: [],
      suggestions: []
    };
  }

  const m = ctx.sum.meta;
  const act = ctx.sum.currencies.filter((c) => c.regime === 'active');
  const alerts = act.filter(out).sort((a, b) => Math.abs(b.latest_z ?? 0) - Math.abs(a.latest_z ?? 0));
  const topMovers = [...act].sort((a, b) => out(b) - out(a) || Math.abs(b.latest_z ?? 0) - Math.abs(a.latest_z ?? 0)).slice(0, 4);
  const mentioned = detectCurrencies(q, ctx);
  const activeCode = mentioned[0] ?? (ctx.by?.has(ctx.code) ? ctx.code : topMovers[0]?.code ?? 'IDR');
  const activeCur = ctx.by?.get(activeCode);

  const isGreeting = /^(hi|halo|hai|hello|hey|selamat|p|help|bantuan|apa yang bisa|what can you)/i.test(low);
  const isCompare = /\b(compare|bandingkan|banding|perbandingan|vs|versus)\b/i.test(low) || mentioned.length >= 2;
  const isBriefing = /\b(today|hari ini|briefing|ringkasan|summary|alert|alerts|sinyal|signal|signals|unusual|tidak biasa|anomali|anomaly|mover|movers|mood|suasana|market|pasar|outside|di luar batas)\b/i.test(low);
  const isFactor = /\b(dollar|dolar|country|negara|factor|faktor|pca|driver|drivers|penyebab|cause|cluster|klaster|bloc|bergerak bersama|co-moving|hca)\b/i.test(low);
  const isModel = /\b(model|models|forecast|ramalan|prediksi|predict|arima|garch|gjr|ets|theta|kfas|naive|xgboost|weight|weights|bobot|mape|error|galat|accuracy|akurasi|coverage|conformal|diebold|audit|ljung|arch|diagnostic|uji|check|checks)\b/i.test(low);
  const isSpc = /\b(spc|control chart|batas|limit|limits|sigma|standard deviation|simpangan baku|ewma|aewma|cusum|fat[- ]?tail|ekor tebal|phase|fase|pegged|fixed|kurs tetap)\b/i.test(low);
  const isNav = /\b(open|buka|go to|pergi ke|lihat|show page|halaman)\b/i.test(low) && /\b(overview|ringkasan|explorer|jelajah|compare|bandingkan|method|metodologi|home|cover|beranda)\b/i.test(low);

  // 1. Greeting / Help
  if (isGreeting && !mentioned.length && !isBriefing && !isFactor && !isModel && !isSpc) {
    return {
      text: isId
        ? `Halo! Saya asisten **World Currency Monitor**. Saya membaca langsung data ${m.total_currencies} mata uang hingga **${dateFmt(m.history_end, lang)}**.\nKamu bisa menanyakan:\n• **Sinyal hari ini** & mata uang paling tidak biasa\n• **Analisis kurs** (mis. IDR, VES, JPY) & rentang ramalan 30 hari\n• **Dolar vs negara** (dekomposisi PCA) & blok mata uang\n• **Model, galat MAPE, & batas SPC** (EWMA, AEWMA, CUSUM)\n• **Perbandingan** hingga 4 mata uang sekaligus`
        : `Hi! I’m the **World Currency Monitor** assistant. I read live data for ${m.total_currencies} currencies through **${dateFmt(m.history_end, lang)}**.\nYou can ask about:\n• **Today’s alerts** & most unusual moves\n• **Any currency** (e.g. IDR, VES, JPY) & its 30-day range\n• **Dollar vs country** drivers (PCA) & co-moving blocs\n• **Models, MAPE errors, & SPC limits** (EWMA, AEWMA, CUSUM)\n• **Side-by-side comparisons** of up to 4 currencies`,
      actions: [
        { label: isId ? 'Buka Ringkasan' : 'Open Overview', type: 'page', page: 'overview' },
        { label: isId ? 'Buka Metodologi' : 'Open Methodology', type: 'page', page: 'method' }
      ],
      suggestions: isId
        ? ['Ringkasan sinyal hari ini', `Analisis ${activeCode}`, 'Bandingkan IDR dan JPY']
        : ['Today’s alert briefing', `Analyze ${activeCode}`, 'Compare IDR and JPY']
    };
  }

  // 2. Navigation shortcuts
  if (isNav && !isCompare && !isFactor && !isModel && !isSpc) {
    const page = /\b(method|metodologi)\b/i.test(low) ? 'method'
      : /\b(compare|bandingkan)\b/i.test(low) ? 'compare'
        : /\b(explorer|jelajah)\b/i.test(low) ? 'explorer'
          : /\b(home|cover|beranda)\b/i.test(low) ? 'home' : 'overview';
    const pageLabel = {
      home: isId ? 'Beranda' : 'Home',
      overview: isId ? 'Ringkasan' : 'Overview',
      explorer: isId ? 'Jelajah' : 'Explorer',
      compare: isId ? 'Bandingkan' : 'Compare',
      method: isId ? 'Metodologi' : 'Methodology'
    }[page];
    return {
      text: isId
        ? `Silakan langsung pindah ke halaman **${pageLabel}**.`
        : `Jump straight to **${pageLabel}**.`,
      actions: [{ label: isId ? `Buka ${pageLabel}` : `Go to ${pageLabel}`, type: 'page', page }],
      suggestions: isId
        ? ['Ringkasan sinyal hari ini', `Analisis ${activeCode}`]
        : ['Today’s alert briefing', `Analyze ${activeCode}`]
    };
  }

  // 3. Compare (2+ currencies or explicit compare keyword)
  if (isCompare) {
    const picks = mentioned.length >= 2
      ? mentioned
      : [activeCode, ...(mentioned[0] === 'IDR' ? ['MYR', 'SGD'] : ['IDR', 'JPY'])].filter((v, i, a) => a.indexOf(v) === i && ctx.by?.has(v)).slice(0, 3);
    const lines = [
      isId
        ? `Perbandingan singkat (**${picks.join(' vs ')}**) per **${dateFmt(m.history_end, lang)}**:`
        : `Quick comparison (**${picks.join(' vs ')}**) as of **${dateFmt(m.history_end, lang)}**:`
    ];
    for (const code of picks) {
      const c = ctx.by.get(code);
      if (!c) continue;
      lines.push(`• **${code}** (${getCurrencyLabel(code, ctx)}): **${rateFmt(c.spot, lang)}** · ${isId ? '1h' : '1d'} **${pctFmt(c.chg_1d_pct, lang)}** · ${isId ? '1b' : '1m'} **${pctFmt(c.chg_30d_pct, lang)}** · ${statusText(c, isId)}`);
    }
    lines.push(
      isId
        ? 'Klik tombol di bawah untuk memplot semuanya mulai dari Base = 100 di halaman Bandingkan.'
        : 'Click below to plot them together from Base = 100 on the Compare page.'
    );
    return {
      text: lines.join('\n'),
      actions: [{ label: isId ? `Buka ${picks.join(' / ')} di Bandingkan` : `Load ${picks.join(' / ')} in Compare`, type: 'compare', codes: picks }],
      suggestions: isId
        ? ['Ringkasan sinyal hari ini', `Dolar atau negara untuk ${picks[0]}?`]
        : ['Today’s alert briefing', `Dollar vs country for ${picks[0]}?`]
    };
  }

  // 4. Dollar vs Country Factor & Co-moving Blocs
  if (isFactor && activeCur) {
    const detail = await resolveDetail(activeCode, ctx);
    let factors = ctx.factors;
    if (!factors && typeof ctx.loadFactors === 'function') {
      factors = await ctx.loadFactors();
    }
    const f = detail?.factor;
    const place = getPlaceLabel(activeCode, ctx);
    const lines = [];
    if (f?.today && has(f.today.dollar)) {
      const verdict = {
        normal: isId ? 'tidak ada anomali pada bagian dolar maupun negara' : 'no unusual move in either part',
        dollar: isId ? 'sebagian besar karena pergerakan dolar AS global' : 'mostly driven by the global US dollar factor',
        country: isId ? `sebagian besar karena faktor spesifik **${place}**` : `mostly specific to **${place}**`,
        both: isId ? 'didorong oleh dolar AS sekaligus faktor negara' : 'pushed by both the US dollar and local country factors'
      }[f.today.verdict] ?? f.today.verdict;
      lines.push(
        isId
          ? `Untuk **${activeCode} (${getCurrencyLabel(activeCode, ctx)})**: ${verdict}.`
          : `For **${activeCode} (${getCurrencyLabel(activeCode, ctx)})**: ${verdict}.`,
        isId
          ? `• Bagian dolar: **${pctSignedSd(f.today.dollar, lang)} SB**\n• Bagian negara: **${pctSignedSd(f.today.country, lang)} SB**\n• Secara historis, dolar menjelaskan **${numFmt(f.r2_pct, lang, 0)}%** variasi harian mata uang ini.`
          : `• Dollar part: **${pctSignedSd(f.today.dollar, lang)} SD**\n• Country part: **${pctSignedSd(f.today.country, lang)} SD**\n• Historically, the dollar explains **${numFmt(f.r2_pct, lang, 0)}%** of its daily variation.`
      );
    } else {
      lines.push(
        isId
          ? `**Bagian dolar** adalah gerakan yang juga dialami mata uang lain hari itu (dihitung tanpa memakai dirinya sendiri). Sisanya adalah **bagian negara**. Secara global, dolar menjelaskan **${numFmt(m.global_pc1_var_pct, lang, 0)}%** variasi hari ini.`
          : `The **dollar part** captures what other currencies moved together that day (leave-one-out PCA so a currency never explains itself). The remainder is the **country part**. Globally, the dollar explains **${numFmt(m.global_pc1_var_pct, lang, 0)}%** of today’s moves.`
      );
    }

    const bloc = factors?.hca_clusters?.find((b) => (b.members ?? b.anchors ?? []).includes(activeCode));
    if (bloc) {
      const peers = (bloc.anchors ?? []).slice(0, 4);
      lines.push(
        isId
          ? `Blok seirama terdekat: **${peers.join(', ')}** (rata-rata korelasi **r = ${numFmt(bloc.avg_correlation, lang, 2)}**).`
          : `Nearest co-moving bloc: **${peers.join(', ')}** (avg correlation **r = ${numFmt(bloc.avg_correlation, lang, 2)}**).`
      );
    }

    const actions = [
      { label: isId ? `Lihat Grafik Negara ${activeCode}` : `View ${activeCode} Control Chart`, type: 'sheet', code: activeCode, tab: 'control' }
    ];
    if (bloc?.anchors?.length >= 2) {
      actions.push({ label: isId ? 'Buka Blok di Bandingkan' : 'Load Bloc in Compare', type: 'compare', codes: bloc.anchors.slice(0, 4) });
    }
    return {
      text: lines.join('\n'),
      actions,
      suggestions: isId
        ? [`Model & ramalan ${activeCode}`, 'Apa arti batas SPC?', 'Ringkasan sinyal hari ini']
        : [`${activeCode} model & forecast`, 'How do SPC limits work?', 'Today’s alert briefing']
    };
  }

  // 5. Models, Forecasts, Weights & Diagnostics
  if (isModel && activeCur) {
    const detail = await resolveDetail(activeCode, ctx);
    if (activeCur.regime === 'pegged') {
      return {
        text: isId
          ? `**${activeCode}** berada pada **kurs tetap (pegged)**, sehingga tidak dimodelkan dengan peramalan atau batas kendali harian.`
          : `**${activeCode}** follows a **fixed (pegged) rate**, so daily forecasting and control limits are not applied.`,
        actions: [{ label: isId ? 'Lihat Mata Uang Lain' : 'Open Overview', type: 'page', page: 'overview' }],
        suggestions: isId ? ['Ringkasan sinyal hari ini', 'Analisis IDR'] : ['Today’s alert briefing', 'Analyze IDR']
      };
    }
    const rec = detail?.recommended_model;
    const mName = MODEL_NAMES(isId)[rec] ?? rec ?? 'ARIMA / GARCH-t';
    const recRow = rec ? detail?.models?.[rec] : null;
    const fc = detail?.forecast?.combined?.point ? detail.forecast.combined : recRow?.fc;
    const lines = [];
    if (detail) {
      lines.push(
        isId
          ? `Untuk **${activeCode}**, model yang disarankan saat ini adalah **${mName}** (dinilai dari **${detail.backtest?.n_origins ?? '–'}** titik awal historis; jika tidak ada model yang mengalahkan kurs terakhir secara signifikan, *Naive* yang dipilih).`
          : `For **${activeCode}**, the recommended model is **${mName}** (scored across **${detail.backtest?.n_origins ?? '–'}** rolling origins; when nothing clearly beats the last rate, *Naive* wins).`
      );
      if (recRow) {
        lines.push(
          isId
            ? `• Galat MAPE 1 hari: **${numFmt(recRow.mape_1d, lang, 3)}%** · 30 hari: **${numFmt(recRow.mape_30d, lang, 2)}%**\n• Cakupan rentang 95% empiris: **${has(recRow.cov_95) ? `${numFmt(recRow.cov_95, lang, 0)}%` : '–'}**`
            : `• 1-day MAPE: **${numFmt(recRow.mape_1d, lang, 3)}%** · 30-day MAPE: **${numFmt(recRow.mape_30d, lang, 2)}%**\n• Empirical 95% range coverage: **${has(recRow.cov_95) ? `${numFmt(recRow.cov_95, lang, 0)}%` : '–'}**`
        );
      }
      if (fc?.lo95?.length && detail.forecast?.dates?.length) {
        const k = fc.lo95.length - 1;
        lines.push(
          isId
            ? `• Rentang 95% sampai ${dateFmt(detail.forecast.dates[k], lang)}: **${rateFmt(fc.lo95[k], lang)} – ${rateFmt(fc.hi95[k], lang)}**`
            : `• 95% range through ${dateFmt(detail.forecast.dates[k], lang)}: **${rateFmt(fc.lo95[k], lang)} – ${rateFmt(fc.hi95[k], lang)}**`
        );
      }
      const w = detail.vol_weights?.weights;
      if (w) {
        const topW = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k.toUpperCase()} ${numFmt(v * 100, lang, 0)}%`).join(', ');
        lines.push(
          isId
            ? `• Bobot volatilitas utama (${detail.vol_weights.method === 'xgboost' ? 'XGBoost' : 'galat masa lalu'}): **${topW}**.`
            : `• Top volatility weights (${detail.vol_weights.method === 'xgboost' ? 'XGBoost' : 'past-error'}): **${topW}**.`
        );
      }
    } else {
      lines.push(
        isId
          ? `Median galat ramalan 1 hari lintas semua mata uang saat ini **${numFmt(m.median_oos_mape_1d, lang, 2)}%**.`
          : `Median 1-day forecast error across all currencies is currently **${numFmt(m.median_oos_mape_1d, lang, 2)}%**.`
      );
    }
    return {
      text: lines.join('\n'),
      actions: [
        { label: isId ? `Buka Ramalan ${activeCode}` : `Open ${activeCode} Forecast`, type: 'sheet', code: activeCode, tab: 'forecast' },
        { label: isId ? 'Model & Pemeriksaan' : 'Models & Checks', type: 'sheet', code: activeCode, tab: 'details' }
      ],
      suggestions: isId
        ? [`Dolar atau negara untuk ${activeCode}?`, 'Apa arti batas SPC?', 'Bandingkan IDR dan JPY']
        : [`Dollar vs country for ${activeCode}?`, 'How do SPC limits work?', 'Compare IDR and JPY']
    };
  }

  // 6. SPC & Control Charts
  if (isSpc && activeCur) {
    const detail = await resolveDetail(activeCode, ctx);
    const spc = detail?.spc;
    const lines = [
      isId
        ? `**Control chart (SPC)** memantau *kejutan harian* (selisih kurs aktual vs perkiraan model sehari sebelumnya) terhadap batas yang dibekukan pada Fase I dan sudah memperhitungkan **ekor tebal (fat tails)**.`
        : `The **SPC control chart** tracks each day’s *surprise* (actual move minus the model’s prior-day expectation) against frozen Phase I limits adjusted for **fat tails**.`
    ];
    if (spc && activeCur.regime === 'active') {
      lines.push(
        isId
          ? `Untuk **${activeCode}** hari ini:\n• Kejutan terbaru: **${numFmt(Math.abs(spc.latest_z), lang, 1)} SB** (${statusText(activeCur, true)})\n• Batas peringatan: **±${numFmt(spc.fattail_warn, lang, 1)} SB** · Batas kritis: **±${numFmt(spc.fattail_crit, lang, 1)} SB**`
          : `For **${activeCode}** today:\n• Latest surprise: **${numFmt(Math.abs(spc.latest_z), lang, 1)} SD** (${statusText(activeCur, false)})\n• Warning limit: **±${numFmt(spc.fattail_warn, lang, 1)} SD** · Critical limit: **±${numFmt(spc.fattail_crit, lang, 1)} SD**`
      );
    }
    lines.push(
      isId
        ? `Grafik tambahan: **CUSUM** menangkap pergeseran pelan yang searah, **EWMA** memberi bobot lebih ke hari terbaru, dan **AEWMA** bereaksi lebih cepat saat lonjakan besar.`
        : `Extra charts: **CUSUM** catches slow one-way drifts, **EWMA** weights recent days higher, and **AEWMA** reacts faster to sudden shocks.`
    );
    return {
      text: lines.join('\n'),
      actions: [{ label: isId ? `Buka Control Chart ${activeCode}` : `Open ${activeCode} Control Chart`, type: 'sheet', code: activeCode, tab: 'control' }],
      suggestions: isId
        ? [`Model & ramalan ${activeCode}`, 'Ringkasan sinyal hari ini']
        : [`${activeCode} model & forecast`, 'Today’s alert briefing']
    };
  }

  // 7. Global Briefing / Alerts / Top Movers
  if (isBriefing) {
    const t = m.typical_2s_alerts;
    const usual = has(t?.high)
      ? (isId ? ` (biasanya ${t.low}–${t.high} per hari)` : ` (typically ${t.low}–${t.high} per day)`)
      : '';
    const lines = [
      isId
        ? `Ringkasan **${dateFmt(m.history_end, lang)}**: **${alerts.length} dari ${act.length}** mata uang mengambang bergerak di luar batasnya${usual}.`
        : `Briefing for **${dateFmt(m.history_end, lang)}**: **${alerts.length} of ${act.length}** floating currencies moved outside their limits${usual}.`,
      isId
        ? `Suasana pasar: **${moodText(m.global_stress_status, true)}** (dolar mendorong **${numFmt(m.global_pc1_var_pct, lang, 0)}%** variasi; median galat 1 hari **${numFmt(m.median_oos_mape_1d, lang, 2)}%**).`
        : `Market mood: **${moodText(m.global_stress_status, false)}** (USD drives **${numFmt(m.global_pc1_var_pct, lang, 0)}%** of variation; median 1d error **${numFmt(m.median_oos_mape_1d, lang, 2)}%**).`,
      isId ? 'Gerakan paling tidak biasa:' : 'Most unusual moves:'
    ];
    for (const c of topMovers) {
      lines.push(`• **${c.code}** (${getCurrencyLabel(c.code, ctx)}): **${pctFmt(c.chg_1d_pct, lang)}** · ${numFmt(Math.abs(c.latest_z), lang, 1)} ${isId ? 'SB' : 'SD'}`);
    }
    const lead = topMovers[0];
    return {
      text: lines.join('\n'),
      actions: [
        ...(lead ? [{ label: isId ? `Periksa ${lead.code}` : `Inspect ${lead.code}`, type: 'explorer', code: lead.code }] : []),
        { label: isId ? 'Buka Peta Global' : 'Open Global Map', type: 'page', page: 'overview' }
      ],
      suggestions: lead
        ? (isId ? [`Analisis ${lead.code}`, `Dolar atau negara untuk ${lead.code}?`, 'Bandingkan IDR dan JPY'] : [`Analyze ${lead.code}`, `Dollar vs country for ${lead.code}?`, 'Compare IDR and JPY'])
        : []
    };
  }

  // 8. Specific Currency Snapshot (when a currency was mentioned or user asked for analysis)
  if ((mentioned.length > 0 || /\b(analisis|analyze|status|kurs|rate|jelaskan|explain|info|cek|check)\b/i.test(low)) && activeCur) {
    const detail = await resolveDetail(activeCode, ctx);
    return currencySummaryReply(activeCur, detail, ctx, isId);
  }

  // 9. Helpful Fallback grounded in live context
  return {
    text: isId
      ? `Saat ini ada **${alerts.length} sinyal** dari ${act.length} mata uang mengambang (per ${dateFmt(m.history_end, lang)}), dan kamu sedang melihat **${activeCode}**.\nCoba pilih salah satu pertanyaan cepat di bawah atau sebutkan kode mata uang (mis. *"analisis VES"*, *"bandingkan IDR dan JPY"*, *"dolar atau negara untuk MNT?"*).`
      : `There are currently **${alerts.length} alerts** across ${act.length} floating currencies (as of ${dateFmt(m.history_end, lang)}), and you’re viewing **${activeCode}**.\nTry a quick prompt below or mention any currency code (e.g. *"analyze VES"*, *"compare IDR and JPY"*, *"dollar vs country for MNT?"*).`,
    actions: activeCur ? [{ label: isId ? `Buka ${activeCode}` : `Open ${activeCode}`, type: 'explorer', code: activeCode }] : [],
    suggestions: isId
      ? ['Ringkasan sinyal hari ini', `Analisis ${activeCode}`, 'Apa arti batas SPC?']
      : ['Today’s alert briefing', `Analyze ${activeCode}`, 'How do SPC limits work?']
  };
}

/** UI drawer controller mounted on #chat-panel & toggled by #chat-toggle. */
export function createChatAssistant({ panelId = 'chat-panel', toggleId = 'chat-toggle', getContext, onAction } = {}) {
  const panel = document.getElementById(panelId);
  const toggle = document.getElementById(toggleId);
  if (!panel || !toggle) return null;

  let isOpen = false;
  let busy = false;
  const messages = []; // { role: 'user'|'bot', text, actions?, suggestions? }

  panel.innerHTML = `
    <div class="chat__head">
      <div class="chat__brand">
        <span class="chat__spark" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M12 2.5c.6 5.4 2.7 7.6 8.5 8.5-5.8.9-7.9 3.1-8.5 8.5-.6-5.4-2.7-7.6-8.5-8.5 5.8-.9 7.9-3.1 8.5-8.5Z"/></svg></span>
        <div>
          <h2 id="chat-title"></h2>
          <p class="chat__ctx" id="chat-ctx"></p>
        </div>
      </div>
      <div class="chat__head-tools">
        <button type="button" class="chat__icon-btn" id="chat-clear" title=""></button>
        <button type="button" class="chat__icon-btn" id="chat-close" aria-label="">×</button>
      </div>
    </div>
    <div class="chat__log" id="chat-log" role="log" aria-live="polite"></div>
    <div class="chat__chips" id="chat-chips"></div>
    <form class="chat__form" id="chat-form">
      <input type="text" id="chat-input" autocomplete="off" />
      <button type="submit" class="btn chat__send" id="chat-send"></button>
    </form>`;

  const log = panel.querySelector('#chat-log');
  const chips = panel.querySelector('#chat-chips');
  const form = panel.querySelector('#chat-form');
  const input = panel.querySelector('#chat-input');
  const sendBtn = panel.querySelector('#chat-send');
  const clearBtn = panel.querySelector('#chat-clear');
  const closeBtn = panel.querySelector('#chat-close');
  const titleEl = panel.querySelector('#chat-title');
  const ctxEl = panel.querySelector('#chat-ctx');

  const ctx = () => getContext?.() ?? { lang: 'en' };
  const isId = () => ctx().lang === 'id';

  const quickPrompts = () => {
    const c = ctx().code || 'IDR';
    return isId()
      ? ['Ringkasan sinyal hari ini', `Analisis ${c}`, `Dolar atau negara untuk ${c}?`, 'Bandingkan IDR dan JPY']
      : ['Today’s alert briefing', `Analyze ${c}`, `Dollar vs country for ${c}?`, 'Compare IDR and JPY'];
  };

  function renderChips() {
    chips.innerHTML = quickPrompts()
      .map((p) => `<button type="button" class="chat__chip" data-prompt="${esc(p)}">${esc(p)}</button>`)
      .join('');
  }

  function renderMessages() {
    if (!messages.length) {
      const c = ctx().code || 'IDR';
      const welcome = isId()
        ? `Tanyakan tentang sinyal hari ini, **${c}**, ramalan 30 hari, model statistik, atau perbandingan mata uang.`
        : `Ask about today’s alerts, **${c}**, 30-day forecasts, statistical models, or currency comparisons.`;
      log.innerHTML = `<div class="chat__msg chat__msg--bot"><p>${fmtRich(welcome)}</p></div>`;
      return;
    }
    log.innerHTML = messages.map((msg, idx) => {
      const acts = msg.actions?.length
        ? `<div class="chat__actions">${msg.actions.map((a, ai) => `<button type="button" class="chat__act" data-msg="${idx}" data-act-i="${ai}">${esc(a.label)}</button>`).join('')}</div>`
        : '';
      const sugs = idx === messages.length - 1 && msg.suggestions?.length
        ? `<div class="chat__sugs">${msg.suggestions.map((s) => `<button type="button" class="chat__chip" data-prompt="${esc(s)}">${esc(s)}</button>`).join('')}</div>`
        : '';
      return `<div class="chat__msg chat__msg--${msg.role}"><p>${fmtRich(msg.text)}</p>${acts}${sugs}</div>`;
    }).join('');
    if (busy) {
      log.insertAdjacentHTML('beforeend', `<div class="chat__msg chat__msg--bot chat__msg--typing" aria-label="${isId() ? 'Menulis jawaban' : 'Thinking'}"><span></span><span></span><span></span></div>`);
    }
    log.scrollTop = log.scrollHeight;
  }

  function sync() {
    const id = isId();
    const c = ctx();
    const mode = globalThis.WCM_CHAT_ENDPOINT ? (id ? 'Live AI' : 'Live AI') : (id ? 'Data langsung' : 'Live data');
    titleEl.textContent = id ? 'Asisten Mata Uang' : 'Currency Assistant';
    ctxEl.textContent = c.code ? `${mode} · ${c.code}` : mode;
    clearBtn.textContent = id ? 'Hapus' : 'Clear';
    clearBtn.title = id ? 'Bersihkan percakapan' : 'Clear conversation';
    closeBtn.setAttribute('aria-label', id ? 'Tutup asisten' : 'Close assistant');
    input.placeholder = id ? 'Tanya kurs, sinyal, model...' : 'Ask about rates, alerts, models...';
    input.setAttribute('aria-label', input.placeholder);
    sendBtn.textContent = id ? 'Kirim' : 'Send';
    renderChips();
    renderMessages();
  }

  function setOpen(next) {
    isOpen = Boolean(next);
    panel.hidden = !isOpen;
    toggle.setAttribute('aria-expanded', String(isOpen));
    if (isOpen) {
      sync();
      setTimeout(() => input.focus({ preventScroll: true }), 20);
    } else {
      toggle.focus({ preventScroll: true });
    }
  }

  async function ask(text) {
    const q = String(text ?? '').trim();
    if (!q || busy) return;
    messages.push({ role: 'user', text: q });
    input.value = '';
    busy = true;
    renderMessages();
    try {
      const reply = await answerQuestion(q, ctx());
      messages.push({ role: 'bot', ...reply });
    } catch {
      messages.push({
        role: 'bot',
        text: isId() ? 'Maaf, terjadi gangguan saat membaca data.' : 'Sorry, something went wrong while reading live data.'
      });
    } finally {
      busy = false;
      renderMessages();
    }
  }

  toggle.addEventListener('click', () => setOpen(!isOpen));
  closeBtn.addEventListener('click', () => setOpen(false));
  clearBtn.addEventListener('click', () => { messages.length = 0; renderMessages(); input.focus(); });
  form.addEventListener('submit', (e) => { e.preventDefault(); ask(input.value); });
  panel.addEventListener('click', (e) => {
    const promptBtn = e.target.closest('[data-prompt]');
    if (promptBtn) { ask(promptBtn.dataset.prompt); return; }
    const actBtn = e.target.closest('[data-act-i]');
    if (actBtn) {
      const a = messages[Number(actBtn.dataset.msg)]?.actions?.[Number(actBtn.dataset.actI)];
      if (a) onAction?.(a);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen) setOpen(false);
    else if (e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(!isOpen); }
  });

  sync();
  return { sync, open: () => setOpen(true), close: () => setOpen(false), ask };
}
