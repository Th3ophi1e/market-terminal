// ─────────────────────────────────────────────────────────────
//  Store des données de marché.
//  Les vues ne parlent jamais directement aux API : elles lisent ce store
//  et s'abonnent à ses changements. Changer de fournisseur = changer un provider.
// ─────────────────────────────────────────────────────────────
import { FX_PAIRS, COMMODITIES, REFRESH, MINUTE } from '../config.js';
import { frankfurter } from './providers/frankfurter.js';
import { goldapi } from './providers/goldapi.js';
import { history } from './providers/history.js';
import { cached, putCache, storage } from './storage.js';
import { stockInfo, dailyBars } from './stocks.js';

const listeners = new Set();
const instruments = new Map();

let fxRates = null;            // { dates, rates } base USD
let hist = null;               // contenu de data/history.json
const spots = {};              // id -> { price, updatedAt } (métaux, gold-api.com)
const timers = {};
export const schedule = {
  fx: { next: 0, last: 0, error: null },
  metals: { next: 0, last: 0, error: null },
  history: { next: 0, last: 0, error: null, generatedAt: null },
};

// ── Instruments ──────────────────────────────────────────────
function blank(meta, kind, extra = {}) {
  return {
    id: meta.id, kind, meta,
    name: meta.name, group: meta.group, digits: meta.digits,
    quoteCcy: 'USD', baseCcy: null, tradeable: true,
    last: null, prev: null, change: null, changePct: null, changeLabel: '1D',
    series: [], freq: 'daily',
    updatedAt: null, source: null, status: 'loading', error: null,
    ...extra,
  };
}

for (const p of FX_PAIRS) instruments.set(p.id, blank(p, 'fx', { quoteCcy: p.quote, baseCcy: p.base, source: frankfurter.label }));
for (const c of COMMODITIES) {
  instruments.set(c.id, blank(c, 'commodity', {
    quoteCcy: c.quote, baseCcy: c.spot || c.id,
    source: c.spot ? `Spot ${goldapi.label} · historique ${history.label}, ajusté au spot`
      : c.group === 'Crypto' ? `Binance ${MINUTE.live[c.id] || ''} en direct · historique Yahoo Finance (${c.yahoo})`
      : ['Stocks', 'Indices'].includes(c.group) ? `Yahoo Finance (${c.yahoo}) — différé, mis à jour toutes les heures`
      : `${history.label} — différé, mis à jour toutes les heures`,
  }));
}
instruments.set('XAUEUR', blank({ id: 'XAUEUR', name: 'Gold in Euro', group: 'Metals', digits: 2 }, 'derived', { quoteCcy: 'EUR', baseCcy: 'XAU', source: 'XAUUSD ÷ EURUSD (BCE)' }));
instruments.set('GSR', blank({ id: 'GSR', name: 'Gold / Silver Ratio', group: 'Metals', digits: 2 }, 'derived', { quoteCcy: '', tradeable: false, source: 'XAUUSD ÷ XAGUSD' }));

export const getInstrument = (id) => instruments.get(id?.toUpperCase());

/**
 * Action du S&P 500 chargée à la demande (quand on ouvre sa fiche) depuis l'archive Alpaca.
 * Les actions déjà suivies via Yahoo (ANT, NVDA…) gardent leur instrument existant.
 */
const stockLoads = new Map();
export function ensureStock(id) {
  id = id?.toUpperCase();
  if (instruments.has(id)) return Promise.resolve(instruments.get(id));
  const info = stockInfo(id);
  if (!info) return Promise.resolve(null);
  if (stockLoads.has(id)) return stockLoads.get(id);
  const inst = blank({ id, name: info.n, group: info.sector === 'ETF' ? 'ETF' : 'S&P 500', sector: info.sector, unit: 'action', digits: 2 }, 'stock', {
    quoteCcy: 'USD', baseCcy: id, source: 'Alpaca (toutes bourses US) — cours de clôture, mis à jour chaque soir après New York',
  });
  const p = dailyBars(id).then((bars) => {
    if (!bars.length) throw new Error('vide');
    inst.ohlc = bars;
    const series = bars.map((b) => ({ t: b.t, v: b.c }));
    setPrice(inst, series, series.at(-2)?.v);
    instruments.set(id, inst);
    emit('stock');
    return inst;
  }).catch(() => {
    stockLoads.delete(id);
    return null;
  });
  stockLoads.set(id, p);
  return p;
}
export const allInstruments = () => [...instruments.values()];
export const hasInstrument = (id) => instruments.has(id?.toUpperCase());

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit(kind) {
  for (const fn of listeners) {
    try { fn(kind); } catch (e) { console.error(e); }
  }
}

function setPrice(inst, series, prev, changeLabel = '1D') {
  inst.series = series;
  const last = series.at(-1);
  inst.last = last?.v ?? null;
  inst.updatedAt = last?.t ?? null;
  inst.prev = prev ?? null;
  inst.change = inst.prev != null && inst.last != null ? inst.last - inst.prev : null;
  inst.changePct = inst.change != null && inst.prev ? (inst.change / inst.prev) * 100 : null;
  inst.changeLabel = changeLabel;
  inst.status = inst.last != null ? 'ok' : 'loading';
  inst.error = null;
}

const dayKey = (t) => new Date(t).toISOString().slice(0, 10);

// ── Conversion de devises (pour le portefeuille) ─────────────
/** Combien d'USD vaut 1 unité de `ccy` (dernier taux connu). */
export function usdPer(ccy) {
  if (!ccy || ccy === 'USD') return 1;
  if (ccy === 'USX') return 0.01; // cents de dollar
  if (fxRates?.rates[ccy]) return 1 / fxRates.rates[ccy].at(-1);
  return null;
}

/** Valeur en USD d'une unité de l'actif de base de l'instrument. */
export function unitValueUSD(inst) {
  if (inst.last == null) return null;
  const k = usdPer(inst.quoteCcy);
  return k == null ? null : inst.last * k;
}

// ── Forex ─────────────────────────────────────────────────────
async function loadFx() {
  const currencies = [...new Set(FX_PAIRS.flatMap((p) => [p.base, p.quote]))];
  try {
    let data = cached('fx.timeseries', REFRESH.fx);
    if (!data) {
      data = await frankfurter.timeseries(currencies, REFRESH.fxHistoryDays);
      putCache('fx.timeseries', data);
    }
    fxRates = data;
    for (const p of FX_PAIRS) {
      const series = data.dates.map((d, i) => ({
        t: Date.parse(d + 'T16:00:00+01:00'),
        v: data.rates[p.quote][i] / data.rates[p.base][i],
      })).filter((x) => Number.isFinite(x.v));
      setPrice(instruments.get(p.id), series, series.at(-2)?.v);
    }
    schedule.fx.error = null;
  } catch (e) {
    schedule.fx.error = e.message;
    for (const p of FX_PAIRS) {
      const inst = instruments.get(p.id);
      if (inst.last == null) { inst.status = 'error'; inst.error = e.message; }
    }
  }
  schedule.fx.last = Date.now();
  schedule.fx.next = Date.now() + REFRESH.fx;
  rebuildCommodities();
  emit('fx');
}

// ── Matières premières : historique quotidien + dernier prix ──
/**
 * Construit la série quotidienne d'une matière première.
 * Les métaux ont un prix spot temps réel : l'historique (contrat future) est ramené
 * au niveau du spot par un ratio, pour éviter un saut artificiel dû à l'écart future/spot.
 */
// Bougies quotidiennes (graphique) depuis data/history.json, éventuellement remises à l'échelle.
function ohlcFrom(h, k = 1) {
  if (!h?.o) return null;
  return h.t.map((t, i) => ({ t: t * 1000, o: h.o[i] * k, h: h.h[i] * k, l: h.l[i] * k, c: h.c[i] * k, v: h.v ? h.v[i] : null }));
}

function buildCommodity(c) {
  const inst = instruments.get(c.id);
  const h = hist?.series?.[c.yahoo];
  const spot = spots[c.id] || null; // métaux (gold-api.com) ou cryptos (Binance)
  let series = h ? h.t.map((t, i) => ({ t: t * 1000, v: h.c[i] })) : [];

  let lastPrice = null, lastTime = null;
  if (spot) { lastPrice = spot.price; lastTime = spot.updatedAt; }
  else if (h?.last != null) { lastPrice = h.last; lastTime = (h.lastTime || h.t.at(-1)) * 1000; }

  let k = 1;
  if (spot && series.length) {
    const ref = h.last ?? series.at(-1).v;
    k = spot.price / ref;
    series = series.map((p) => ({ t: p.t, v: p.v * k }));
  }
  inst.ohlc = ohlcFrom(h, k);
  if (inst.ohlc?.length && spot) {
    const bar = inst.ohlc.at(-1);
    if (dayKey(bar.t) === dayKey(spot.updatedAt)) Object.assign(bar, { c: spot.price, h: Math.max(bar.h, spot.price), l: Math.min(bar.l, spot.price) });
    else inst.ohlc.push({ t: spot.updatedAt, o: bar.c, h: Math.max(bar.c, spot.price), l: Math.min(bar.c, spot.price), c: spot.price, v: null });
  }
  if (lastPrice != null) {
    const point = { t: lastTime, v: lastPrice };
    if (series.length && dayKey(series.at(-1).t) === dayKey(lastTime)) series[series.length - 1] = point;
    else series.push(point);
  }
  if (!series.length) {
    inst.status = inst.error ? 'error' : 'loading';
    return;
  }
  setPrice(inst, series, series.at(-2)?.v, series.length > 1 ? '1D' : 'SESS');
  if (c.spot && !spot) inst.status = 'stale'; // historique seul, spot indisponible
}

function rebuildDerived() {
  const xau = instruments.get('XAUUSD');
  const xag = instruments.get('XAGUSD');

  // Or en euro : chaque jour converti au taux BCE du jour (ou le plus récent connu).
  if (xau.series.length && fxRates) {
    const eurByDay = new Map(fxRates.dates.map((d, i) => [d, 1 / fxRates.rates.EUR[i]]));
    let lastEur = 1 / fxRates.rates.EUR[0];
    const series = xau.series.map((p) => {
      lastEur = eurByDay.get(dayKey(p.t)) ?? lastEur;
      return { t: p.t, v: p.v / lastEur };
    });
    // Le dernier point utilise le taux le plus récent.
    series[series.length - 1] = { t: xau.series.at(-1).t, v: xau.last / usdPer('EUR') };
    setPrice(instruments.get('XAUEUR'), series, series.at(-2)?.v);
  }

  // Gold/Silver Ratio : alignement par date.
  if (xau.series.length && xag.series.length) {
    const silver = new Map(xag.series.map((p) => [dayKey(p.t), p.v]));
    const series = xau.series.filter((p) => silver.has(dayKey(p.t))).map((p) => ({ t: p.t, v: p.v / silver.get(dayKey(p.t)) }));
    if (series.length) setPrice(instruments.get('GSR'), series, series.at(-2)?.v);
  }
}

function rebuildCommodities() {
  COMMODITIES.forEach(buildCommodity);
  for (const p of FX_PAIRS) instruments.get(p.id).ohlc = ohlcFrom(hist?.series?.[p.yahoo]);
  rebuildDerived();
}

async function loadHistory() {
  try {
    hist = await history.load();
    schedule.history.error = null;
    schedule.history.generatedAt = hist.generatedAt * 1000;
  } catch (e) {
    schedule.history.error = e.message;
  }
  schedule.history.last = Date.now();
  schedule.history.next = Date.now() + REFRESH.history;
  rebuildCommodities();
  emit('history');
}

async function loadMetals() {
  const metals = COMMODITIES.filter((c) => c.spot);
  const results = await Promise.allSettled(metals.map((c) => goldapi.quote(c.spot)));
  let errors = 0;
  results.forEach((r, i) => {
    const c = metals[i];
    if (r.status === 'fulfilled') {
      spots[c.id] = r.value;
      instruments.get(c.id).error = null;
    } else {
      errors++;
      instruments.get(c.id).error = r.reason?.message || 'Erreur réseau';
    }
  });
  // Cryptos : dernier prix Binance (gratuit, sans clé, CORS ouvert).
  const crypto = COMMODITIES.filter((c) => c.group === 'Crypto' && MINUTE.live[c.id]);
  try {
    const syms = JSON.stringify(crypto.map((c) => MINUTE.live[c.id]));
    const r = await fetch(`https://data-api.binance.vision/api/v3/ticker/price?symbols=${encodeURIComponent(syms)}`);
    if (!r.ok) throw new Error(`Binance HTTP ${r.status}`);
    const bySym = Object.fromEntries((await r.json()).map((x) => [x.symbol, +x.price]));
    for (const c of crypto) if (bySym[MINUTE.live[c.id]]) spots[c.id] = { price: bySym[MINUTE.live[c.id]], updatedAt: Date.now() };
  } catch { errors++; }
  schedule.metals.error = errors ? `${errors} cotation(s) indisponible(s)` : null;
  schedule.metals.last = Date.now();
  schedule.metals.next = Date.now() + REFRESH.metals;
  rebuildCommodities();
  emit('metals');
}

// ── Planificateur ─────────────────────────────────────────────
function loop(name, fn, every) {
  clearTimeout(timers[name]);
  const run = async () => {
    if (document.hidden && schedule[name].last) {
      // Onglet masqué : on économise les requêtes, on réessaie plus tard.
      timers[name] = setTimeout(run, 5000);
      return;
    }
    await fn();
    timers[name] = setTimeout(run, every);
  };
  return run();
}

export async function startMarket() {
  // Nettoyage des ticks enregistrés par la v0.1 (remplacés par l'historique quotidien).
  try {
    Object.keys(localStorage).filter((k) => k.includes('.ticks.')).forEach((k) => localStorage.removeItem(k));
  } catch { /* ignore */ }
  emit('init');
  await Promise.all([
    loop('fx', loadFx, REFRESH.fx),
    loop('history', loadHistory, REFRESH.history),
    loop('metals', loadMetals, REFRESH.metals),
  ]);
}

export function refreshNow() {
  storage.remove('cache.fx.timeseries');
  loop('fx', loadFx, REFRESH.fx);
  loop('history', loadHistory, REFRESH.history);
  loop('metals', loadMetals, REFRESH.metals);
}
