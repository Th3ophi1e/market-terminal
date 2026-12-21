// Actions américaines du S&P 500 (+ Anthropic et quelques ETF) : liste dans data/universe.json,
// cours dans l'archive Alpaca publiée sur Cloudflare R2 (voir scripts/fetch_alpaca.py).
import { STOCKS } from '../config.js';
import { query } from './minute.js';

let universeP = null;
let summaryP = null;
const byId = new Map();

/** Liste des titres : [{ s, n, sector }]. Chargée une fois. */
export function loadUniverse() {
  universeP ??= fetch('data/universe.json')
    .then((r) => r.json())
    .then((j) => { j.symbols.forEach((u) => byId.set(u.s, u)); return j.symbols; })
    .catch(() => []);
  return universeP;
}

export const stockInfo = (id) => byId.get(id?.toUpperCase());
export const universeList = () => [...byId.values()];

/** Dernier cours et variations de chaque titre (fichier régénéré à chaque collecte). */
export function stockSummary(force = false) {
  if (force) summaryP = null;
  summaryP ??= fetch(`${STOCKS.baseUrl}/summary.json`, { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : { symbols: {} }))
    .catch(() => ({ symbols: {} }));
  return summaryP;
}

/** Bougies quotidiennes d'un titre depuis 2016 : [{t, o, h, l, c, v}]. */
export async function dailyBars(id) {
  const rows = await query(`SELECT t, o, h, l, c, v FROM read_parquet('${STOCKS.baseUrl}/daily/${id}.parquet') ORDER BY t`);
  return rows.map((r) => ({ t: Number(r.t), o: r.o, h: r.h, l: r.l, c: r.c, v: r.v }));
}
