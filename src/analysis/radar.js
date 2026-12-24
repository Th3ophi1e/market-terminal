// ─────────────────────────────────────────────────────────────
//  RADAR : repère les marchés où un mouvement fort (hausse ou baisse) est
//  statistiquement plus probable que d'habitude, à partir des bougies daily.
//  Quatre familles de setups : Squeeze (compression), Breakout (cassure),
//  Exhaustion (excès, retour probable) et Momentum (choc en cours).
//  Pour chaque setup, on regarde ce qui s'est passé les fois précédentes
//  sur le même instrument (20 séances après) : c'est la colonne « historique ».
// ─────────────────────────────────────────────────────────────
import { sma, rsi, stdev } from './indicators.js';
import { fmt, pct } from './engine.js';

const H = 20;           // horizon de mesure : 20 séances ≈ 1 mois
const MIN_BARS = 120;

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

function atr(bars, n) {
  const out = new Array(bars.length).fill(null);
  let a = null;
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i], pc = bars[i - 1].c;
    const tr = Math.max(b.h - b.l, Math.abs(b.h - pc), Math.abs(b.l - pc));
    a = a == null ? tr : (a * (n - 1) + tr) / n;
    if (i >= n) out[i] = a;
  }
  return out;
}

/** Largeur des Bollinger Bands (4σ / SMA) pour chaque barre. */
function bandwidth(c, n = 20) {
  const out = new Array(c.length).fill(null);
  for (let i = n - 1; i < c.length; i++) {
    const w = c.slice(i - n + 1, i + 1);
    const m = w.reduce((a, b) => a + b, 0) / n;
    out[i] = m ? (4 * stdev(w)) / m : null;
  }
  return out;
}

/** Rang (0-1) de la valeur i parmi les `look` valeurs précédentes. */
function rankAt(arr, i, look = 250) {
  const v = arr[i];
  if (v == null) return null;
  let below = 0, n = 0;
  for (let j = Math.max(0, i - look); j < i; j++) if (arr[j] != null) { n++; if (arr[j] < v) below++; }
  return n >= 60 ? below / n : null;
}

/**
 * Ce qui s'est passé 20 séances après chaque occurrence passée d'une condition.
 * Occurrences espacées d'au moins 10 séances pour ne pas compter le même épisode.
 */
function history(c, cond, from) {
  const fwd = [];
  let lastHit = -99;
  for (let i = from; i < c.length - H; i++) {
    if (i - lastHit < 10 || !cond(i)) continue;
    lastHit = i;
    fwd.push((c[i + H] / c[i] - 1) * 100);
  }
  if (fwd.length < 3) return null;
  const absAvg = fwd.reduce((a, x) => a + Math.abs(x), 0) / fwd.length;
  const up = fwd.filter((x) => x > 0).length / fwd.length;
  const avg = fwd.reduce((a, x) => a + x, 0) / fwd.length;
  return { n: fwd.length, absAvg, up, avg };
}

/** Amplitude moyenne d'un mouvement de 20 séances sur tout l'historique. */
function baseline(c, from) {
  let s = 0, n = 0;
  for (let i = from; i < c.length - H; i += 5) { s += Math.abs(c[i + H] / c[i] - 1) * 100; n++; }
  return n ? s / n : null;
}

const memo = new Map();

export function radar(inst) {
  const bars = (inst.ohlc || []).filter((b) => b && Number.isFinite(b.c) && Number.isFinite(b.h) && Number.isFinite(b.l));
  const key = `${inst.id}:${bars.length}:${bars.at(-1)?.c}`;
  if (memo.get(inst.id)?.key === key) return memo.get(inst.id).value;
  const value = compute(inst, bars);
  memo.set(inst.id, { key, value });
  return value;
}

function compute(inst, bars) {
  if (bars.length < MIN_BARS) return { ok: false, have: bars.length, need: MIN_BARS };
  const d = inst.digits ?? 2;
  const c = bars.map((b) => b.c);
  const n = c.length, i = n - 1, last = c[i];
  const atr14 = atr(bars, 14), atr100 = atr(bars, 100);
  const bw = bandwidth(c);
  const r = rsi(c, 14);
  const s50 = sma(c, 50), s200 = sma(c, 200);
  const from = 120;

  const bwRank = rankAt(bw, i);
  const atrRatio = atr100[i] ? atr14[i] / atr100[i] : 1;
  const prior = bars.slice(-21, -1);
  const hi20 = Math.max(...prior.map((b) => b.h)), lo20 = Math.min(...prior.map((b) => b.l));
  const yr = c.slice(-252);
  const hi52 = Math.max(...yr), lo52 = Math.min(...yr);
  const extAt = (k) => (atr14[k] && s50[k] != null ? (c[k] - s50[k]) / atr14[k] : 0);
  const ext = extAt(i);
  // Excès : RSI extrême, ou prix très loin de sa SMA 50 avec un RSI déjà tendu.
  const hotAt = (k) => r[k] >= 72 || (extAt(k) >= 3.5 && r[k] >= 62);
  const coldAt = (k) => r[k] <= 28 || (extAt(k) <= -3.5 && r[k] <= 38);
  const rets = [];
  for (let k = Math.max(1, n - 60); k < n; k++) rets.push(Math.log(c[k] / c[k - 1]));
  const sdDay = stdev(rets);
  const ret20 = (last / c[i - 20] - 1) * 100;
  const z20 = sdDay ? Math.log(last / c[i - 20]) / (sdDay * Math.sqrt(20)) : 0;
  const vols = bars.slice(-21).map((b) => b.v).filter((v) => v > 0);
  const volRatio = vols.length >= 15 ? vols.at(-1) / (vols.slice(0, -1).reduce((a, b) => a + b, 0) / (vols.length - 1)) : null;
  const trend = (last > s50[i] ? 1 : -1) + (s200[i] != null ? (last > s200[i] ? 1 : -1) : 0);
  const move1m = sdDay * Math.sqrt(H) * 100;
  const base = baseline(c, from);

  const setups = [];
  const add = (s) => setups.push(s);

  // 1. Squeeze : volatilité comprimée → un mouvement fort se prépare, direction inconnue.
  if (bwRank != null && bwRank <= 0.2) {
    const h = history(c, (k) => { const q = rankAt(bw, k); return q != null && q <= 0.2; }, from);
    add({
      key: 'squeeze', label: 'Squeeze', strength: 30 + (0.2 - bwRank) * 150, dir: trend * 0.1,
      text: `Volatilité comprimée : les Bollinger Bands sont plus serrées que ${fmt((1 - bwRank) * 100, 0)} % des séances de l'année. ` +
        (last > hi20 ? `Le prix vient de sortir de cette zone calme par le haut (au-dessus de ${fmt(hi20, d)}) : une sortie de compression lance souvent un mouvement durable.`
          : last < lo20 ? `Le prix vient de sortir de cette zone calme par le bas (sous ${fmt(lo20, d)}) : une sortie de compression lance souvent un mouvement durable.`
          : `Les marchés calmes finissent par repartir fort ; la direction se décide à la cassure de ${fmt(hi20, d)} (hausse) ou de ${fmt(lo20, d)} (baisse).`),
      hist: h, histKind: 'amp',
    });
  }

  // 2. Breakout : cassure d'un plus haut / plus bas → continuation fréquente.
  const at52h = last >= hi52 * 0.998, at52l = last <= lo52 * 1.002;
  if (last > hi20 || last < lo20) {
    const up = last > hi20;
    const big = up ? at52h : at52l;
    const h = history(c, (k) => {
      const p = c.slice(k - 20, k);
      return up ? c[k] > Math.max(...p) : c[k] < Math.min(...p);
    }, from);
    add({
      key: 'breakout', label: up ? 'Breakout ↑' : 'Breakdown ↓', dir: up ? 1 : -1,
      strength: 25 + (big ? 20 : 0) + (atrRatio > 1.2 ? 10 : 0) + (volRatio > 1.5 ? 10 : 0),
      text: `Le prix ${up ? 'casse son plus haut' : 'enfonce son plus bas'} des 20 dernières séances` +
        (big ? ` et touche son plus ${up ? 'haut' : 'bas'} sur 1 an` : '') +
        (volRatio > 1.5 ? `, avec un volume ${fmt(volRatio, 1)}× supérieur à la moyenne` : '') +
        `. Une cassure a tendance à se prolonger tant que le prix ne revient pas ${up ? 'sous' : 'au-dessus de'} ${fmt(up ? hi20 : lo20, d)}.`,
      hist: h, histKind: 'dir', histUp: up,
    });
  }

  // 3. Exhaustion : excès → risque de retour en arrière (mean reversion).
  const rr = r[i];
  if (hotAt(i) || coldAt(i)) {
    const high = hotAt(i);
    const h = history(c, high ? hotAt : coldAt, from);
    add({
      key: 'exhaust', label: high ? 'Overbought' : 'Oversold', dir: high ? -0.8 : 0.8,
      strength: 20 + clamp(Math.abs(rr - 50) - 15, 0, 25) + Math.min(20, Math.max(0, Math.abs(ext) - 3) * 8),
      text: `${high ? 'Excès haussier' : 'Excès baissier'} : RSI à ${fmt(rr, 0)} et prix à ${fmt(Math.abs(ext), 1)} ATR ${ext > 0 ? 'au-dessus' : 'en dessous'} de sa SMA 50. ` +
        `Après un tel étirement, un ${high ? 'pullback (repli)' : 'rebond'} est fréquent, même si la tendance de fond peut continuer.`,
      hist: h, histKind: 'dir', histUp: !high,
    });
  }

  // 4. Momentum : mouvement statistiquement anormal en cours.
  if (Math.abs(z20) >= 1.8 || atrRatio >= 1.5) {
    const up = (Math.abs(z20) >= 1.8 ? z20 : ret20) > 0;
    add({
      key: 'momentum', label: atrRatio >= 1.5 && Math.abs(z20) < 1.8 ? 'Vol expansion' : up ? 'Momentum ↑' : 'Momentum ↓',
      dir: Math.abs(z20) >= 1.8 ? (up ? 0.6 : -0.6) : 0,
      strength: 15 + Math.min(25, Math.max(0, Math.abs(z20) - 1.5) * 12) + (atrRatio >= 1.5 ? 15 : 0),
      text: `${pct(ret20, 1)} en 20 séances, soit ${fmt(Math.abs(z20), 1)} écart-type : mouvement anormalement fort. ` +
        (atrRatio >= 1.5 ? `L'amplitude quotidienne (ATR) est ${fmt(atrRatio, 1)}× sa moyenne : le marché est agité, les écarts peuvent être larges.` : 'Le momentum est en place.'),
      hist: null,
    });
  }

  // L'historique du marché module la force : un signal qui a souvent marché pèse plus,
  // un signal démenti par le passé pèse moins (×0,5 à ×1,5).
  for (const s of setups) {
    const h = s.hist;
    if (!h) continue;
    s.factor = s.histKind === 'amp'
      ? clamp(base ? h.absAvg / base : 1, 0.6, 1.5)
      : 0.5 + (s.histUp ? h.up : 1 - h.up);
    s.strength *= s.factor;
  }

  const potential = Math.round(clamp(setups.reduce((a, s) => a + s.strength, 0), 0, 100));
  const lean = setups.reduce((a, s) => a + s.dir * s.strength, 0) / (setups.reduce((a, s) => a + s.strength, 0) || 1);
  const direction = !setups.length ? null : lean > 0.25 ? 'HAUSSE' : lean < -0.25 ? 'BAISSE' : 'LES DEUX';
  setups.sort((a, b) => b.strength - a.strength);

  return {
    ok: true, potential, direction, lean, setups,
    levels: { hi20, lo20, hi52, lo52, last },
    stats: { rsi: rr, bwRank, atrRatio, ext, ret20, z20, volRatio, move1m, base, bars: n, since: bars[0].t },
  };
}

/** Phrase « historique » d'un setup, ou null. */
export function histText(s, base) {
  const h = s.hist;
  if (!h) return null;
  if (s.histKind === 'amp') {
    return `Les ${h.n} fois précédentes : mouvement moyen de ±${fmt(h.absAvg, 1)} % sur les 20 séances suivantes` +
      (base ? ` (contre ±${fmt(base, 1)} % habituellement).` : '.');
  }
  const ok = s.histUp ? h.up : 1 - h.up;
  return `Les ${h.n} fois précédentes : le prix a ${s.histUp ? 'monté' : 'baissé'} ${fmt(ok * 100, 0)} % du temps sur les 20 séances suivantes (moyenne ${pct(h.avg, 1)}).` +
    (ok < 0.4 ? ' ⚠ Sur ce marché, ce signal a rarement fonctionné.' : ok >= 0.65 ? ' Signal plutôt fiable sur ce marché.' : '');
}
