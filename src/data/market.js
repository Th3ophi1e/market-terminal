// ─────────────────────────────────────────────────────────────
//  Store des données de marché.
//  Les vues ne parlent jamais directement aux API : elles lisent ce store
//  et s'abonnent à ses changements. Changer de fournisseur = changer un provider.
// ─────────────────────────────────────────────────────────────
import { FX_PAIRS, COMMODITIES, REFRESH } from '../config.js';
import { frankfurter } from './providers/frankfurter.js';
import { goldapi } from './providers/goldapi.js';
import { storage, cached, putCache } from './storage.js';

const MAX_TICKS = 3000;
const listeners = new Set();
const instruments = new Map();

let fxRates = null;            // { dates, rates } base USD
const timers = {};
export const schedule = { fx: { next: 0, last: 0, error: null }, metals: { next: 0, last: 0, error: null } };

// ── Instruments ──────────────────────────────────────────────
function blank(meta, kind, extra = {}) {
  return {
    id: meta.id, kind, meta,
    name: meta.name, group: meta.group, digits: meta.digits,
    quoteCcy: 'USD', baseCcy: null, tradeable: true,
    last: null, prev: null, change: null, changePct: null, changeLabel: '1D',
    series: [], freq: kind === 'fx' ? 'daily' : 'tick',
    updatedAt: null, source: null, status: 'loading', error: null,
    ...extra,
  };
}

for (const p of FX_PAIRS) instruments.set(p.id, blank(p, 'fx', { quoteCcy: p.quote, baseCcy: p.base, source: frankfurter.label }));
for (const c of COMMODITIES) instruments.set(c.id, blank(c, 'metal', { baseCcy: c.symbol, source: goldapi.label }));
instruments.set('XAUEUR', blank({ id: 'XAUEUR', name: 'Gold in Euro', group: 'Derived', digits: 2 }, 'derived', { quoteCcy: 'EUR', baseCcy: 'XAU', source: 'XAUUSD ÷ EURUSD', freq: 'tick' }));
instruments.set('GSR', blank({ id: 'GSR', name: 'Gold / Silver Ratio', group: 'Derived', digits: 2 }, 'derived', { quoteCcy: '', tradeable: false, source: 'XAUUSD ÷ XAGUSD', freq: 'tick' }));

export const getInstrument = (id) => instruments.get(id?.toUpperCase());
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

function setPrice(inst, series, prev, changeLabel) {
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

// ── Conversion de devises (pour le portefeuille) ─────────────
/** Combien d'USD vaut 1 unité de `ccy` (dernier taux connu). */
export function usdPer(ccy) {
  if (!ccy || ccy === 'USD') return 1;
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
      const inst = instruments.get(p.id);
      const series = data.dates.map((d, i) => ({
        t: Date.parse(d + 'T16:00:00+01:00'),
        v: data.rates[p.quote][i] / data.rates[p.base][i],
      })).filter((x) => Number.isFinite(x.v));
      setPrice(inst, series, series.at(-2)?.v, '1D');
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
  recomputeDerived();
  emit('fx');
}

// ── Métaux : historique construit à partir des ticks reçus ─────
function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function referencePrice(ticks) {
  const sod = startOfToday();
  const before = ticks.filter((x) => x.t < sod);
  if (before.length) return { prev: before.at(-1).v, label: '1D' };
  return { prev: ticks[0]?.v, label: 'SESS' };
}

function appendTick(key, t, v) {
  const ticks = storage.get('ticks.' + key, []);
  const lastTick = ticks.at(-1);
  if (!lastTick || lastTick.t !== t) ticks.push({ t, v });
  while (ticks.length > MAX_TICKS) ticks.shift();
  storage.set('ticks.' + key, ticks);
  return ticks;
}

async function loadMetals() {
  const results = await Promise.allSettled(COMMODITIES.map((c) => goldapi.quote(c.symbol)));
  let errors = 0;
  results.forEach((r, i) => {
    const c = COMMODITIES[i];
    const inst = instruments.get(c.id);
    if (r.status === 'fulfilled') {
      const ticks = appendTick(c.id, r.value.updatedAt, r.value.price);
      const { prev, label } = referencePrice(ticks);
      setPrice(inst, ticks, prev, label);
    } else {
      errors++;
      // On garde l'historique local même si l'API est indisponible.
      const ticks = storage.get('ticks.' + c.id, []);
      if (ticks.length) {
        const { prev, label } = referencePrice(ticks);
        setPrice(inst, ticks, prev, label);
        inst.status = 'stale';
      } else {
        inst.status = 'error';
      }
      inst.error = r.reason?.message || 'Erreur réseau';
    }
  });
  schedule.metals.error = errors ? `${errors} cotation(s) indisponible(s)` : null;
  schedule.metals.last = Date.now();
  schedule.metals.next = Date.now() + REFRESH.metals;
  recomputeDerived();
  emit('metals');
}

function recomputeDerived() {
  const xau = instruments.get('XAUUSD');
  const xag = instruments.get('XAGUSD');
  const eur = usdPer('EUR');

  const xauEur = instruments.get('XAUEUR');
  if (xau.series.length && eur) {
    const series = xau.series.map((x) => ({ t: x.t, v: x.v / eur }));
    setPrice(xauEur, series, xau.prev != null ? xau.prev / eur : null, xau.changeLabel);
  }

  const gsr = instruments.get('GSR');
  if (xau.series.length && xag.series.length) {
    // Alignement : pour chaque tick d'or, dernier tick d'argent connu.
    const series = [];
    let j = 0;
    for (const x of xau.series) {
      while (j + 1 < xag.series.length && xag.series[j + 1].t <= x.t) j++;
      if (xag.series[j] && xag.series[j].t <= x.t + 5 * 60000) series.push({ t: x.t, v: x.v / xag.series[j].v });
    }
    if (series.length) {
      const prev = xau.prev != null && xag.prev != null ? xau.prev / xag.prev : null;
      setPrice(gsr, series, prev, xau.changeLabel);
    }
  }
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
  // Affichage immédiat de l'historique local des métaux avant la première requête.
  for (const c of COMMODITIES) {
    const ticks = storage.get('ticks.' + c.id, []);
    if (ticks.length) {
      const { prev, label } = referencePrice(ticks);
      setPrice(instruments.get(c.id), ticks, prev, label);
      instruments.get(c.id).status = 'stale';
    }
  }
  emit('init');
  await Promise.all([loop('fx', loadFx, REFRESH.fx), loop('metals', loadMetals, REFRESH.metals)]);
}

export function refreshNow() {
  storage.remove('cache.fx.timeseries');
  loop('fx', loadFx, REFRESH.fx);
  loop('metals', loadMetals, REFRESH.metals);
}
