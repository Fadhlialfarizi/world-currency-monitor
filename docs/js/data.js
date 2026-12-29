/**
 * World Currency Monitor — Data Layer, 8-Region Geographic Registry & Editorial Narratives
 * Preserves 100% of R-pipeline JSON schema (docs/data/summary.json & docs/data/currencies/<CODE>.json).
 */

// ISO 3166-1 numeric ID (world-atlas countries-110m.json) -> ISO-4217 currency code
export const NUM_TO_CURR = {
  '004':'AFN','008':'ALL','012':'DZD','024':'AOA','032':'ARS','036':'AUD','040':'EUR','044':'BSD',
  '048':'BHD','050':'BDT','051':'AMD','052':'BBD','056':'EUR','064':'BTN','068':'BOB','070':'BAM',
  '072':'BWP','076':'BRL','084':'BZD','090':'SBD','096':'BND','100':'BGN','104':'MMK','108':'BIF',
  '112':'BYN','116':'KHR','120':'XAF','124':'CAD','132':'CVE','140':'XAF','144':'LKR','148':'XAF',
  '152':'CLP','156':'CNY','158':'TWD','170':'COP','174':'KMF','178':'XAF','180':'CDF','188':'CRC',
  '191':'EUR','192':'CUP','196':'EUR','203':'CZK','204':'XOF','208':'DKK','214':'DOP','222':'USD',
  '226':'XAF','231':'ETB','232':'ERN','233':'EUR','238':'FKP','242':'FJD','246':'EUR','250':'EUR',
  '262':'DJF','266':'XAF','268':'GEL','270':'GMD','275':'ILS','276':'EUR','288':'GHS','300':'EUR',
  '304':'DKK','320':'GTQ','324':'GNF','328':'GYD','332':'HTG','340':'HNL','344':'HKD','348':'HUF',
  '352':'ISK','356':'INR','360':'IDR','364':'IRR','368':'IQD','372':'EUR','376':'ILS','380':'EUR',
  '384':'XOF','388':'JMD','392':'JPY','398':'KZT','400':'JOD','404':'KES','410':'KRW','414':'KWD',
  '417':'KGS','418':'LAK','422':'LBP','426':'LSL','428':'EUR','430':'LRD','434':'LYD','440':'EUR',
  '442':'EUR','450':'MGA','454':'MWK','458':'MYR','462':'MVR','466':'XOF','470':'EUR','478':'MRU',
  '480':'MUR','484':'MXN','496':'MNT','498':'MDL','499':'EUR','504':'MAD','508':'MZN','512':'OMR',
  '516':'NAD','524':'NPR','528':'EUR','540':'XPF','548':'VUV','554':'NZD','558':'NIO','562':'XOF',
  '566':'NGN','578':'NOK','586':'PKR','591':'PAB','598':'PGK','600':'PYG','604':'PEN','608':'PHP',
  '616':'PLN','620':'EUR','624':'XOF','630':'USD','634':'QAR','642':'RON','643':'RUB','646':'RWF',
  '682':'SAR','686':'XOF','688':'RSD','694':'SLE','702':'SGD','703':'EUR','704':'VND','705':'EUR',
  '706':'SOS','710':'ZAR','728':'SSP','724':'EUR','729':'SDG','740':'SRD','748':'SZL','752':'SEK',
  '756':'CHF','760':'SYP','762':'TJS','764':'THB','768':'XOF','776':'TOP','780':'TTD','784':'AED',
  '788':'TND','792':'TRY','795':'TMT','800':'UGX','804':'UAH','807':'MKD','818':'EGP','826':'GBP',
  '834':'TZS','840':'USD','854':'XOF','858':'UYU','860':'UZS','862':'VES','882':'WST','887':'YER',
  '894':'ZMW'
};

// Complete 8-Region Registry: CODE -> [lat, lon, city, country, region]
export const CURRENCY_GEO = {
  // Southeast Asia
  IDR:[-6.21,106.85,'Jakarta','Indonesia','Southeast Asia'],
  SGD:[1.35,103.82,'Singapore','Singapore','Southeast Asia'],
  MYR:[3.14,101.69,'Kuala Lumpur','Malaysia','Southeast Asia'],
  THB:[13.76,100.50,'Bangkok','Thailand','Southeast Asia'],
  PHP:[14.60,120.98,'Manila','Philippines','Southeast Asia'],
  VND:[10.82,106.63,'Ho Chi Minh City','Vietnam','Southeast Asia'],
  BND:[4.90,114.94,'Bandar Seri Begawan','Brunei','Southeast Asia'],
  KHR:[11.56,104.92,'Phnom Penh','Cambodia','Southeast Asia'],
  LAK:[17.97,102.63,'Vientiane','Laos','Southeast Asia'],
  MMK:[16.84,96.17,'Yangon','Myanmar','Southeast Asia'],
  // East & South Asia
  JPY:[35.68,139.65,'Tokyo','Japan','East & South Asia'],
  CNY:[31.23,121.47,'Shanghai','China','East & South Asia'],
  KRW:[37.57,126.98,'Seoul','South Korea','East & South Asia'],
  HKD:[22.32,114.17,'Hong Kong','Hong Kong','East & South Asia'],
  TWD:[25.03,121.57,'Taipei','Taiwan','East & South Asia'],
  MOP:[22.20,113.54,'Macau','Macau','East & South Asia'],
  MNT:[47.89,106.91,'Ulaanbaatar','Mongolia','East & South Asia'],
  INR:[19.08,72.88,'Mumbai','India','East & South Asia'],
  PKR:[24.86,67.01,'Karachi','Pakistan','East & South Asia'],
  BDT:[23.81,90.41,'Dhaka','Bangladesh','East & South Asia'],
  LKR:[6.93,79.86,'Colombo','Sri Lanka','East & South Asia'],
  NPR:[27.72,85.32,'Kathmandu','Nepal','East & South Asia'],
  BTN:[27.47,89.64,'Thimphu','Bhutan','East & South Asia'],
  MVR:[4.18,73.51,'Malé','Maldives','East & South Asia'],
  AFN:[34.55,69.21,'Kabul','Afghanistan','East & South Asia'],
  KZT:[51.17,71.47,'Astana','Kazakhstan','East & South Asia'],
  UZS:[41.30,69.24,'Tashkent','Uzbekistan','East & South Asia'],
  KGS:[42.87,74.57,'Bishkek','Kyrgyzstan','East & South Asia'],
  TJS:[38.56,68.77,'Dushanbe','Tajikistan','East & South Asia'],
  TMT:[37.96,58.33,'Ashgabat','Turkmenistan','East & South Asia'],
  // Europe
  EUR:[50.11,8.68,'Frankfurt','Eurozone','Europe'],
  GBP:[51.51,-0.13,'London','United Kingdom','Europe'],
  CHF:[47.37,8.54,'Zurich','Switzerland','Europe'],
  SEK:[59.33,18.07,'Stockholm','Sweden','Europe'],
  NOK:[59.91,10.75,'Oslo','Norway','Europe'],
  DKK:[55.68,12.57,'Copenhagen','Denmark','Europe'],
  PLN:[52.23,21.01,'Warsaw','Poland','Europe'],
  CZK:[50.08,14.44,'Prague','Czechia','Europe'],
  HUF:[47.50,19.04,'Budapest','Hungary','Europe'],
  RON:[44.43,26.10,'Bucharest','Romania','Europe'],
  BGN:[42.70,23.32,'Sofia','Bulgaria','Europe'],
  TRY:[41.01,28.98,'Istanbul','Turkey','Europe'],
  RUB:[55.76,37.62,'Moscow','Russia','Europe'],
  UAH:[50.45,30.52,'Kyiv','Ukraine','Europe'],
  ISK:[64.15,-21.94,'Reykjavík','Iceland','Europe'],
  RSD:[44.79,20.45,'Belgrade','Serbia','Europe'],
  BAM:[43.86,18.41,'Sarajevo','Bosnia & Herzegovina','Europe'],
  ALL:[41.33,19.82,'Tirana','Albania','Europe'],
  MKD:[42.00,21.43,'Skopje','North Macedonia','Europe'],
  MDL:[47.01,28.86,'Chișinău','Moldova','Europe'],
  BYN:[53.90,27.57,'Minsk','Belarus','Europe'],
  GEL:[41.72,44.83,'Tbilisi','Georgia','Europe'],
  AMD:[40.18,44.51,'Yerevan','Armenia','Europe'],
  AZN:[40.41,49.87,'Baku','Azerbaijan','Europe'],
  GIP:[36.14,-5.35,'Gibraltar','Gibraltar','Europe'],
  // North & Central America
  CAD:[43.65,-79.38,'Toronto','Canada','North & Central America'],
  MXN:[19.43,-99.13,'Mexico City','Mexico','North & Central America'],
  CRC:[9.93,-84.09,'San José','Costa Rica','North & Central America'],
  GTQ:[14.63,-90.51,'Guatemala City','Guatemala','North & Central America'],
  HNL:[14.07,-87.19,'Tegucigalpa','Honduras','North & Central America'],
  NIO:[12.11,-86.24,'Managua','Nicaragua','North & Central America'],
  PAB:[8.98,-79.52,'Panama City','Panama','North & Central America'],
  DOP:[18.49,-69.93,'Santo Domingo','Dominican Republic','North & Central America'],
  JMD:[18.00,-76.79,'Kingston','Jamaica','North & Central America'],
  TTD:[10.66,-61.51,'Port of Spain','Trinidad & Tobago','North & Central America'],
  BSD:[25.04,-77.35,'Nassau','Bahamas','North & Central America'],
  BBD:[13.10,-59.61,'Bridgetown','Barbados','North & Central America'],
  BZD:[17.25,-88.77,'Belmopan','Belize','North & Central America'],
  BMD:[32.29,-64.78,'Hamilton','Bermuda','North & Central America'],
  KYD:[19.29,-81.37,'George Town','Cayman Islands','North & Central America'],
  XCD:[17.12,-61.85,"St. John's",'Eastern Caribbean','North & Central America'],
  AWG:[12.52,-70.03,'Oranjestad','Aruba','North & Central America'],
  ANG:[12.11,-68.93,'Willemstad','Curaçao','North & Central America'],
  HTG:[18.54,-72.34,'Port-au-Prince','Haiti','North & Central America'],
  CUP:[23.11,-82.37,'Havana','Cuba','North & Central America'],
  // South America
  BRL:[-23.55,-46.63,'São Paulo','Brazil','South America'],
  ARS:[-34.60,-58.38,'Buenos Aires','Argentina','South America'],
  CLP:[-33.45,-70.67,'Santiago','Chile','South America'],
  COP:[4.71,-74.07,'Bogotá','Colombia','South America'],
  PEN:[-12.05,-77.04,'Lima','Peru','South America'],
  UYU:[-34.90,-56.16,'Montevideo','Uruguay','South America'],
  PYG:[-25.26,-57.58,'Asunción','Paraguay','South America'],
  BOB:[-16.50,-68.15,'La Paz','Bolivia','South America'],
  VES:[10.48,-66.90,'Caracas','Venezuela','South America'],
  GYD:[6.80,-58.16,'Georgetown','Guyana','South America'],
  SRD:[5.85,-55.20,'Paramaribo','Suriname','South America'],
  FKP:[-51.70,-57.85,'Stanley','Falkland Islands','South America'],
  // Middle East
  AED:[24.45,54.38,'Abu Dhabi','United Arab Emirates','Middle East'],
  SAR:[24.71,46.68,'Riyadh','Saudi Arabia','Middle East'],
  QAR:[25.29,51.53,'Doha','Qatar','Middle East'],
  KWD:[29.38,47.98,'Kuwait City','Kuwait','Middle East'],
  BHD:[26.23,50.59,'Manama','Bahrain','Middle East'],
  OMR:[23.59,58.41,'Muscat','Oman','Middle East'],
  JOD:[31.95,35.93,'Amman','Jordan','Middle East'],
  ILS:[32.09,34.78,'Tel Aviv','Israel','Middle East'],
  EGP:[30.04,31.24,'Cairo','Egypt','Middle East'],
  LBP:[33.89,35.50,'Beirut','Lebanon','Middle East'],
  IQD:[33.31,44.37,'Baghdad','Iraq','Middle East'],
  IRR:[35.69,51.39,'Tehran','Iran','Middle East'],
  YER:[15.37,44.19,"Sana'a",'Yemen','Middle East'],
  SYP:[33.51,36.28,'Damascus','Syria','Middle East'],
  // Africa
  ZAR:[-26.20,28.05,'Johannesburg','South Africa','Africa'],
  NGN:[6.52,3.38,'Lagos','Nigeria','Africa'],
  KES:[-1.29,36.82,'Nairobi','Kenya','Africa'],
  GHS:[5.60,-0.19,'Accra','Ghana','Africa'],
  MAD:[33.57,-7.59,'Casablanca','Morocco','Africa'],
  TND:[36.81,10.18,'Tunis','Tunisia','Africa'],
  DZD:[36.75,3.06,'Algiers','Algeria','Africa'],
  LYD:[32.89,13.19,'Tripoli','Libya','Africa'],
  ETB:[9.03,38.74,'Addis Ababa','Ethiopia','Africa'],
  TZS:[-6.79,39.21,'Dar es Salaam','Tanzania','Africa'],
  UGX:[0.35,32.58,'Kampala','Uganda','Africa'],
  RWF:[-1.94,30.06,'Kigali','Rwanda','Africa'],
  XOF:[14.72,-17.47,'Dakar','West Africa (WAEMU)','Africa'],
  XAF:[3.85,11.50,'Yaoundé','Central Africa (CEMAC)','Africa'],
  MUR:[-20.16,57.50,'Port Louis','Mauritius','Africa'],
  SCR:[-4.62,55.45,'Victoria','Seychelles','Africa'],
  BWP:[-24.63,25.91,'Gaborone','Botswana','Africa'],
  NAD:[-22.56,17.07,'Windhoek','Namibia','Africa'],
  SZL:[-26.31,31.14,'Mbabane','Eswatini','Africa'],
  LSL:[-29.32,27.48,'Maseru','Lesotho','Africa'],
  ZMW:[-15.39,28.32,'Lusaka','Zambia','Africa'],
  MWK:[-13.96,33.77,'Lilongwe','Malawi','Africa'],
  MZN:[-25.97,32.57,'Maputo','Mozambique','Africa'],
  AOA:[-8.84,13.23,'Luanda','Angola','Africa'],
  CDF:[-4.44,15.27,'Kinshasa','DR Congo','Africa'],
  MGA:[-18.88,47.51,'Antananarivo','Madagascar','Africa'],
  SDG:[15.50,32.56,'Khartoum','Sudan','Africa'],
  SSP:[4.86,31.57,'Juba','South Sudan','Africa'],
  SOS:[2.05,45.32,'Mogadishu','Somalia','Africa'],
  DJF:[11.59,43.15,'Djibouti','Djibouti','Africa'],
  ERN:[15.32,38.93,'Asmara','Eritrea','Africa'],
  GMD:[13.45,-16.58,'Banjul','Gambia','Africa'],
  GNF:[9.64,-13.58,'Conakry','Guinea','Africa'],
  LRD:[6.30,-10.80,'Monrovia','Liberia','Africa'],
  SLL:[8.48,-13.23,'Freetown','Sierra Leone','Africa'],
  SLE:[8.46,-13.23,'Freetown','Sierra Leone','Africa'],
  CVE:[14.93,-23.51,'Praia','Cape Verde','Africa'],
  KMF:[-11.70,43.26,'Moroni','Comoros','Africa'],
  BIF:[-3.38,29.36,'Bujumbura','Burundi','Africa'],
  MRU:[18.07,-15.96,'Nouakchott','Mauritania','Africa'],
  STN:[0.34,6.73,'São Tomé','São Tomé & Príncipe','Africa'],
  SHP:[-15.93,-5.72,'Jamestown','Saint Helena','Africa'],
  // Oceania
  AUD:[-33.87,151.21,'Sydney','Australia','Oceania'],
  NZD:[-36.85,174.76,'Auckland','New Zealand','Oceania'],
  FJD:[-18.14,178.44,'Suva','Fiji','Oceania'],
  PGK:[-9.44,147.18,'Port Moresby','Papua New Guinea','Oceania'],
  SBD:[-9.43,159.97,'Honiara','Solomon Islands','Oceania'],
  VUV:[-17.73,168.32,'Port Vila','Vanuatu','Oceania'],
  WST:[-13.83,-171.76,'Apia','Samoa','Oceania'],
  TOP:[-21.14,-175.20,"Nuku'alofa",'Tonga','Oceania'],
  XPF:[-17.55,-149.56,'Papeete','French Polynesia','Oceania']
};

/* ---------- Caching Data Fetchers ---------- */
// Resolve relative to this module so the dashboard and Classic use the same data.
const detailCache = new Map();
async function loadJson(path) {
  const response = await fetch(new URL('../data/' + path, import.meta.url), { cache: 'no-cache' });
  if (!response.ok) throw new Error('Unable to load ' + path + ' (HTTP ' + response.status + ')');
  return response.json();
}

let snapshot;
export async function fetchSummary() {
  const summary = await loadJson('summary.json');
  const version = summary.meta.updated_at_utc;
  if (snapshot !== version) {
    detailCache.clear();
    snapshot = version;
  }
  return summary;
}
export const fetchAuditLog = () => loadJson('audit_log.json').catch(() => null);
export const fetchGlobalFactors = () => loadJson('global_factors.json').catch(() => null);
export const fetchCvSummary = () => loadJson('cv_summary.json').catch(() => null);
export const fetchAnomalies = () => loadJson('anomalies.json').catch(() => null);

export function fetchCurrencyDetail(code) {
  if (!detailCache.has(code)) {
    const pending = loadJson('currencies/' + encodeURIComponent(code) + '.json')
      .catch(error => {
        if (detailCache.get(code) === pending) detailCache.delete(code);
        throw error;
      });
    detailCache.set(code, pending);
  }
  return detailCache.get(code);
}

const WATCHLIST_KEY = 'currency-monitor-watchlist';
export function loadWatchlist() {
  try {
    const raw = localStorage.getItem(WATCHLIST_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}
export function saveWatchlist(codes) {
  try { localStorage.setItem(WATCHLIST_KEY, JSON.stringify([...new Set(codes)])); } catch (_) {}
}

export const BASE_CURRENCIES = {
  USD: { code: 'USD', symbol: '$', name: 'US Dollar' },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro' },
  IDR: { code: 'IDR', symbol: 'Rp', name: 'Indonesian Rupiah' },
  JPY: { code: 'JPY', symbol: '¥', name: 'Japanese Yen' },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound' }
};

// The R pipeline compares the last observation to n - 1 and n - 22.
export function changePct(values, lag) {
  const last = values.at(-1), start = values.at(-1 - lag);
  if (![last, start].every(v => Number.isFinite(v) && v > 0)) return null;
  return (last / start - 1) * 100;
}

function quoteChanges(actual) {
  return { chg_1d_pct: changePct(actual, 1), chg_30d_pct: changePct(actual, 22) };
}

// The two legs must share a calendar. Never substitute today's spot for a missing past rate.
function checkCalendar(quote, base, field) {
  const size = quote[field].length;
  const sameDates = (!quote.dates && !base.dates) ||
    (quote.dates?.length === size && base.dates?.length === size &&
     quote.dates.every((date, i) => date === base.dates[i]));
  if (!sameDates || size !== base[field].length) throw new Error('Currency calendars do not match');
}

/**
 * Triangulates currency rates & forecast into a chosen base currency (USD, EUR, IDR, JPY, GBP).
 */
export function convertDetailToBase(detail, baseCode, baseDetail) {
  if (!detail || baseCode === 'USD' || !baseDetail) return { detail, scale: 1, baseCode: 'USD' };
  checkCalendar(detail.series, baseDetail.series, 'actual');
  checkCalendar(detail.forecast, baseDetail.forecast, 'point');
  const bSpot = baseDetail.spot;
  if (!Number.isFinite(bSpot) || bSpot <= 0) throw new Error('Invalid base rate');
  const isSelf = detail.code === baseCode;
  const divArr = (arr, refArr) => arr.map((v, i) => {
    if (isSelf) return 1;
    const denom = refArr[i];
    if (!Number.isFinite(denom) || denom <= 0) throw new Error('Invalid base observation');
    return Number.isFinite(v) ? v / denom : null;
  });

  const baseHist = baseDetail.series.actual;
  const baseFc = baseDetail.forecast.point;
  const spotCross = isSelf ? 1 : (detail.spot / bSpot);
  const digits = spotCross >= 1000 ? 2 : spotCross >= 10 ? 4 : spotCross >= 0.1 ? 5 : 6;

  const crossActual = divArr(detail.series.actual, baseHist);
  // Band width of the cross rate: take the wider-moving leg's band and scale it, on the log
  // scale, by how much the cross itself moves. Assumes the last year's ratio holds ahead.
  const dailySd = (y) => {
    const r = y.slice(-251).flatMap((v, i, a) => (i && v > 0 && a[i - 1] > 0 ? [Math.log(v / a[i - 1])] : []));
    const mu = r.reduce((x, v) => x + v, 0) / (r.length || 1);
    return Math.sqrt(r.reduce((x, v) => x + (v - mu) ** 2, 0) / Math.max(1, r.length - 1));
  };
  const sdQuote = dailySd(detail.series.actual);
  const sdBase = dailySd(baseHist);
  const useBase = sdBase > sdQuote;
  const widen = dailySd(crossActual) / (Math.max(sdQuote, sdBase) || 1);
  // baseFor is the base currency's band from the same model
  const crossFc = (f, baseFor) => {
    if (!f?.point) return f;
    const point = divArr(f.point, baseFc);
    if (isSelf) return { ...f, point, lo80: point, hi80: point, lo95: point, hi95: point };
    const ref = useBase ? (baseFor?.point ? baseFor : baseDetail.forecast) : f;
    // a high base rate means a low cross rate, so the base's upper edge gives the lower one
    const edge = (side) => point.map((p, i) => p * Math.pow(useBase ? ref.point[i] / ref[side][i] : ref[side][i] / ref.point[i], widen));
    return {
      ...f, point,
      lo80: edge(useBase ? 'hi80' : 'lo80'), hi80: edge(useBase ? 'lo80' : 'hi80'),
      lo95: edge(useBase ? 'hi95' : 'lo95'), hi95: edge(useBase ? 'lo95' : 'hi95')
    };
  };

  const convModels = {};
  for (const [id, m] of Object.entries(detail.models || {})) convModels[id] = { ...m, fc: crossFc(m.fc, baseDetail.models?.[id]?.fc) };

  return {
    baseCode,
    scale: 1 / bSpot,
    detail: {
      ...detail,
      base: baseCode,
      digits,
      spot: spotCross,
      ...quoteChanges(crossActual),
      models: convModels,
      series: {
        ...detail.series,
        actual: crossActual,
        fitted: divArr(detail.series.fitted, baseHist)
      },
      forecast: {
        ...crossFc(detail.forecast),
        rw_drift: divArr(detail.forecast.rw_drift, baseFc),
        conformal: detail.forecast.conformal?.point ? crossFc(detail.forecast.conformal, baseDetail.forecast.conformal) : null
      }
    }
  };
}

/** A change as seen from the selected currency: above zero means it weakened, also when the rate is flipped. */
export const weakening = (detail, change) => (Number.isFinite(change) ? (detail.inverted ? -change : change) : null);

/**
 * Inverts quote direction: "per 1 Base" (e.g., 1 USD = 16,800 IDR) -> "per 1 Foreign" (1 IDR = 0.0000595 USD).
 */
export function invertDetailQuote(detail) {
  if (!detail || !detail.spot) return detail;
  const invArr = (arr) => (Array.isArray(arr) ? arr.map((v) => (Number.isFinite(v) && v > 0 ? 1 / v : null)) : arr);
  const invFc = (f) => (!f ? f : ({
    ...f,
    point: invArr(f.point),
    lo80: invArr(f.hi80),
    hi80: invArr(f.lo80),
    lo95: invArr(f.hi95),
    hi95: invArr(f.lo95)
  }));
  const actual = invArr(detail.series.actual);
  const spotInv = 1 / Number(detail.spot);
  const dig = spotInv >= 1000 ? 2 : spotInv >= 10 ? 4 : spotInv >= 0.01 ? 5 : 6;
  const invModels = {};
  if (detail.models) {
    for (const [id, m] of Object.entries(detail.models)) {
      invModels[id] = { ...m, fc: invFc(m.fc) };
    }
  }
  return {
    ...detail,
    inverted: true,
    digits: dig,
    spot: spotInv,
    ...quoteChanges(actual),
    models: invModels,
    series: {
      ...detail.series,
      actual,
      fitted: invArr(detail.series.fitted)
    },
    forecast: {
      ...invFc(detail.forecast),
      dates: detail.forecast.dates,
      rw_drift: invArr(detail.forecast.rw_drift),
      vol_forecast_pct: detail.forecast.vol_forecast_pct,
      conformal: invFc(detail.forecast.conformal)
    }
  };
}

export function fmtCoord(lat, lon) {
  return `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(1)}°${lon >= 0 ? 'E' : 'W'}`;
}

export function spcBucket(c) {
  if (!c) return 'none';
  if (c.regime === 'pegged' || c.spc_status === 'Pegged') return 'pegged';
  if (c.spc_status === 'Action (±3σ)') return 'red';
  if (c.spc_status === 'Warning (±2σ)' || c.spc_status === 'Watch (5d)') return 'orange';
  return 'safe';
}
