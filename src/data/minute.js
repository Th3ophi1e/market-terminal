// Données minute : archive Parquet (Cloudflare R2) interrogée en SQL dans le navigateur par
// DuckDB-WASM, complétée par les minutes du jour lues en direct chez Binance.
// DuckDB n'est téléchargé (~7 Mo) qu'au premier affichage d'un intervalle minute.
import { MINUTE } from '../config.js';

let catalogP = null;
let connP = null;

export function minuteCatalog() {
  catalogP ??= fetch(`${MINUTE.baseUrl}/catalog.json`, { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : { series: {} }))
    .catch(() => ({ series: {} }));
  return catalogP;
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
    rows.forEach((k) => out.push({ t: k[0], c: +k[4] }));
    start = rows.at(-1)[0] + 60_000;
    if (rows.length < 1000) break;
  }
  return out;
}

/**
 * Clôtures agrégées par pas de `stepMin` minutes depuis `fromMs` : [{t, v}].
 * L'archive est lue en SQL (seuls les blocs d'une semaine concernés sont téléchargés).
 */
export async function minuteBars(id, stepMin, fromMs) {
  const meta = (await minuteCatalog()).series[id];
  if (!meta) return [];
  const step = stepMin * 60_000;
  const years = Object.keys(meta.years).filter((y) => Date.UTC(+y + 1, 0, 1) > fromMs);
  let points = [];
  if (years.length) {
    const files = years.map((y) => `'${MINUTE.baseUrl}/${id}/${y}.parquet'`).join(', ');
    const conn = await connect();
    const res = await conn.query(
      `SELECT (t // ${step}) * ${step} AS b, arg_max(c, t) AS c
       FROM read_parquet([${files}]) WHERE t >= ${Math.floor(fromMs)} GROUP BY b ORDER BY b`);
    points = res.toArray().map((r) => ({ t: Number(r.b), v: r.c }));
  }
  const after = Math.max(meta.last + 60_000, fromMs);
  const live = await liveMinutes(id, after).catch(() => []);
  const buckets = new Map();
  live.forEach((m) => buckets.set(Math.floor(m.t / step) * step, m.c));
  const lastArchived = points.at(-1)?.t ?? -Infinity;
  for (const [t, v] of buckets) {
    if (t === lastArchived) points[points.length - 1].v = v; // bougie à cheval : la minute live la plus récente l'emporte
    else if (t > lastArchived) points.push({ t, v });
  }
  return points;
}
