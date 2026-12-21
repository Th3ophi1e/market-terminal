// Données minute : archive Parquet (Cloudflare R2) interrogée en SQL dans le navigateur par
// DuckDB-WASM, complétée par les minutes du jour lues en direct chez Binance.
// DuckDB n'est téléchargé (~7 Mo) qu'au premier affichage d'un intervalle minute.
import { MINUTE } from '../config.js';

let catalogP = null;
let connP = null;

const getJson = (url) => fetch(url, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : { series: {} })).catch(() => ({ series: {} }));

/** Catalogue minute : Binance + Yahoo (catalog.json) et actions Alpaca (catalog-stocks.json). */
export function minuteCatalog() {
  catalogP ??= Promise.all([getJson(`${MINUTE.baseUrl}/catalog.json`), getJson(`${MINUTE.baseUrl}/catalog-stocks.json`)])
    .then(([a, b]) => ({ series: { ...a.series, ...b.series } }));
  return catalogP;
}

/** Exécute une requête SQL DuckDB (fichiers Parquet distants lus par morceaux). */
export async function query(sql) {
  const conn = await connect();
  return (await conn.query(sql)).toArray();
}

async function connect() {
  connP ??= (async () => {
    const duckdb = await import(MINUTE.duckdb);
    const bundle = await duckdb.selectBundle(duckdb.getJsDelivrBundles());
    const workerUrl = URL.createObjectURL(new Blob([`importScripts("${bundle.mainWorker}");`], { type: 'text/javascript' }));
    const db = new duckdb.AsyncDuckDB(new duckdb.ConsoleLogger(duckdb.LogLevel.WARNING), new Worker(workerUrl));
    await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
    URL.revokeObjectURL(workerUrl);
    return db.connect();
  })();
  connP.catch(() => { connP = null; });
  return connP;
}

// Minutes postérieures à l'archive (la journée en cours), depuis l'API publique de Binance.
async function liveMinutes(id, fromMs) {
  const symbol = MINUTE.live[id];
  if (!symbol) return [];
  const out = [];
  let start = fromMs;
  for (let page = 0; page < 3 && start < Date.now() - 60_000; page++) {
    const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=1m&startTime=${start}&limit=1000`);
    if (!r.ok) break;
    const rows = await r.json();
    if (!rows.length) break;
    rows.forEach((k) => out.push({ t: k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] }));
    start = rows.at(-1)[0] + 60_000;
    if (rows.length < 1000) break;
  }
  return out;
}

/**
 * Bougies de `stepMin` minutes depuis `fromMs` : [{t, o, h, l, c, v}].
 * L'archive est lue en SQL (seuls les blocs d'une semaine concernés sont téléchargés),
 * puis complétée par les minutes du jour lues en direct.
 */
export async function minuteBars(id, stepMin, fromMs) {
  const meta = (await minuteCatalog()).series[id];
  if (!meta) return [];
  const step = stepMin * 60_000;
  const years = Object.keys(meta.years).filter((y) => Date.UTC(+y + 1, 0, 1) > fromMs);
  let bars = [];
  if (years.length) {
    const files = years.map((y) => `'${MINUTE.baseUrl}/${id}/${y}.parquet'`).join(', ');
    const conn = await connect();
    const res = await conn.query(
      `SELECT (t // ${step}) * ${step} AS b, arg_min(o, t) AS o, max(h) AS h, min(l) AS l, arg_max(c, t) AS c, sum(v) AS v
       FROM read_parquet([${files}]) WHERE t >= ${Math.floor(fromMs)} GROUP BY b ORDER BY b`);
    bars = res.toArray().map((r) => ({ t: Number(r.b), o: r.o, h: r.h, l: r.l, c: r.c, v: r.v }));
  }
  const live = await liveMinutes(id, Math.max(meta.last + 60_000, fromMs)).catch(() => []);
  for (const m of live) {
    const t = Math.floor(m.t / step) * step;
    const last = bars.at(-1);
    if (last && last.t === t) {
      last.h = Math.max(last.h, m.h); last.l = Math.min(last.l, m.l); last.c = m.c; last.v += m.v;
    } else if (!last || t > last.t) {
      bars.push({ ...m, t });
    }
  }
  return bars;
}
