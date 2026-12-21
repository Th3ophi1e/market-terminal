// ─────────────────────────────────────────────────────────────
//  Portefeuille fictif (paper trading).
//  Modèle : chaque position détient `qty` unités de l'actif de base
//  (qty < 0 = position short). Tout est valorisé en USD au dernier prix.
//    equity = cash + Σ qty × valeur USD d'une unité
//  Acheter q unités : cash -= q × prix USD. Vendre : cash += q × prix USD.
// ─────────────────────────────────────────────────────────────
import { PORTFOLIO } from '../config.js';
import { storage } from '../data/storage.js';
import { getInstrument, unitValueUSD } from '../data/market.js';

const KEY = 'portfolio';
const listeners = new Set();

function fresh() {
  return {
    createdAt: Date.now(),
    cash: PORTFOLIO.initialCash,
    initialCash: PORTFOLIO.initialCash,
    leverage: PORTFOLIO.defaultLeverage,
    positions: {},       // id -> { qty, avgPrice (prix instrument), costUSD (coût moyen USD/unité), openedAt, tp, sl }
    orders: [],          // ordres en attente : { oid, id, side, qty, type: 'LIMIT'|'STOP', price, tp, sl, createdAt }
    trades: [],          // journal
    realizedUSD: 0,
    equityCurve: [],     // [{t, v}]
  };
}

let state = storage.get(KEY) || fresh();
state.orders ??= [];

const save = () => { storage.set(KEY, state); listeners.forEach((fn) => fn()); };
export const onPortfolio = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const portfolio = () => state;

export function valuation() {
  let mtm = 0, gross = 0, unrealized = 0;
  const rows = [];
  for (const [id, p] of Object.entries(state.positions)) {
    const inst = getInstrument(id);
    const u = inst ? unitValueUSD(inst) : null;
    const value = u != null ? p.qty * u : p.qty * p.costUSD;
    const pnl = u != null ? p.qty * (u - p.costUSD) : 0;
    mtm += value;
    gross += Math.abs(value);
    unrealized += pnl;
    rows.push({ id, ...p, inst, unitUSD: u, valueUSD: value, pnlUSD: pnl, pnlPct: p.costUSD ? (pnl / Math.abs(p.qty * p.costUSD)) * 100 : 0 });
  }
  const equity = state.cash + mtm;
  return {
    equity, cash: state.cash, gross, unrealized, realized: state.realizedUSD,
    returnPct: ((equity - state.initialCash) / state.initialCash) * 100,
    leverageUsed: equity > 0 ? gross / equity : 0,
    rows: rows.sort((a, b) => Math.abs(b.valueUSD) - Math.abs(a.valueUSD)),
  };
}

/**
 * Passe un ordre au marché.
 * @param {string} id instrument
 * @param {'BUY'|'SELL'} side
 * @param {number} qty unités de l'actif de base (> 0)
 */
export function placeOrder(id, side, qty, note = '', brackets = null) {
  const inst = getInstrument(id);
  if (!inst) throw new Error('Instrument inconnu');
  if (!inst.tradeable) throw new Error(`${id} n'est pas négociable (indicateur dérivé).`);
  if (side !== 'BUY' && side !== 'SELL') throw new Error('Sens d\'ordre invalide');
  if (!(qty > 0) || !Number.isFinite(qty)) throw new Error('Quantité invalide');
  const u = unitValueUSD(inst);
  if (u == null) throw new Error('Prix indisponible, réessayez dans un instant.');

  const signed = side === 'BUY' ? qty : -qty;
  const pos = state.positions[id] || { qty: 0, avgPrice: 0, costUSD: 0, openedAt: Date.now() };
  const newQty = pos.qty + signed;

  // Contrôle de risque : exposition brute après l'ordre ≤ equity × leverage.
  const v = valuation();
  const grossAfter = v.gross - Math.abs(pos.qty * u) + Math.abs(newQty * u);
  if (grossAfter > v.equity * state.leverage + 1e-6 && Math.abs(newQty) > Math.abs(pos.qty)) {
    throw new Error(`Exposition maximale dépassée : ${Math.round(grossAfter).toLocaleString('fr-FR')} $ > ` +
      `${Math.round(v.equity * state.leverage).toLocaleString('fr-FR')} $ (equity × leverage ${state.leverage}x).`);
  }

  let realized = 0;
  const sameDir = pos.qty === 0 || Math.sign(pos.qty) === Math.sign(signed);
  if (sameDir) {
    const tot = Math.abs(pos.qty) + qty;
    pos.costUSD = (Math.abs(pos.qty) * pos.costUSD + qty * u) / tot;
    pos.avgPrice = (Math.abs(pos.qty) * pos.avgPrice + qty * inst.last) / tot;
    if (pos.qty === 0) pos.openedAt = Date.now();
  } else {
    const closing = Math.min(Math.abs(pos.qty), qty);
    realized = closing * (u - pos.costUSD) * Math.sign(pos.qty);
    if (qty > Math.abs(pos.qty)) {
      // Retournement : le reliquat ouvre une position dans l'autre sens (TP / SL de l'ancienne position annulés).
      pos.costUSD = u;
      pos.avgPrice = inst.last;
      pos.openedAt = Date.now();
      delete pos.tp;
      delete pos.sl;
    }
  }
  pos.qty = Math.abs(newQty) < 1e-9 ? 0 : newQty;
  state.cash -= signed * u;
  state.realizedUSD += realized;

  if (pos.qty === 0) delete state.positions[id];
  else {
    if (brackets) {
      if (brackets.tp != null) pos.tp = brackets.tp;
      if (brackets.sl != null) pos.sl = brackets.sl;
    }
    state.positions[id] = pos;
  }

  state.trades.unshift({ t: Date.now(), id, side, qty, price: inst.last, priceUSD: u, notionalUSD: qty * u, realizedUSD: realized, note });
  state.trades = state.trades.slice(0, 500);
  snapshot(true);
  save();
  return state.trades[0];
}

export function closePosition(id, note = 'Close') {
  const p = state.positions[id];
  if (!p) return null;
  return placeOrder(id, p.qty > 0 ? 'SELL' : 'BUY', Math.abs(p.qty), note);
}

/**
 * Vérifie qu'un take profit / stop loss est du bon côté du prix pour une position
 * longue (BUY) ou courte (SELL) ouverte au prix `ref`.
 */
function checkBrackets(side, ref, { tp, sl } = {}) {
  const long = side === 'BUY';
  if (tp != null && (!(tp > 0) || (long ? tp <= ref : tp >= ref))) {
    throw new Error(`Take profit invalide : il doit être ${long ? 'au-dessus' : 'en dessous'} de ${ref.toLocaleString('fr-FR')} pour une position ${long ? 'longue' : 'courte'}.`);
  }
  if (sl != null && (!(sl > 0) || (long ? sl >= ref : sl <= ref))) {
    throw new Error(`Stop loss invalide : il doit être ${long ? 'en dessous' : 'au-dessus'} de ${ref.toLocaleString('fr-FR')} pour une position ${long ? 'longue' : 'courte'}.`);
  }
}

/** Ordre au marché avec take profit / stop loss facultatifs. */
export function marketOrder(id, side, qty, brackets = {}) {
  const inst = getInstrument(id);
  if (inst?.last != null) checkBrackets(side, inst.last, brackets);
  return placeOrder(id, side, qty, 'Market', brackets);
}

/**
 * Ordre en attente.
 *  LIMIT : acheter moins cher (sous le prix actuel) ou vendre plus cher (au-dessus).
 *  STOP  : acheter si le prix monte jusqu'au niveau, vendre s'il descend jusqu'au niveau (cassure).
 */
export function pendingOrder(id, side, qty, type, price, brackets = {}) {
  const inst = getInstrument(id);
  if (!inst) throw new Error('Instrument inconnu');
  if (!inst.tradeable) throw new Error(`${id} n'est pas négociable (indicateur dérivé).`);
  if (!(qty > 0) || !Number.isFinite(qty)) throw new Error('Quantité invalide');
  if (!(price > 0)) throw new Error('Prix de l\'ordre invalide');
  if (inst.last == null) throw new Error('Prix indisponible, réessayez dans un instant.');
  const below = price < inst.last;
  const ok = type === 'LIMIT' ? (side === 'BUY') === below : (side === 'BUY') === !below;
  if (!ok || price === inst.last) {
    const where = (side === 'BUY') === (type === 'LIMIT') ? 'en dessous' : 'au-dessus';
    throw new Error(`Un ordre ${side} ${type} doit être placé ${where} du prix actuel (${inst.last.toLocaleString('fr-FR')}). Sinon, utilisez ${type === 'LIMIT' ? 'un ordre Stop' : 'un ordre Limit'} ou Market.`);
  }
  checkBrackets(side, price, brackets);
  const order = { oid: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), id: inst.id, side, qty, type, price,
    tp: brackets.tp ?? null, sl: brackets.sl ?? null, createdAt: Date.now() };
  state.orders.push(order);
  save();
  return order;
}

export function cancelOrder(oid) {
  state.orders = state.orders.filter((o) => o.oid !== oid);
  save();
}

/** Modifie (ou supprime avec null) le take profit / stop loss d'une position ouverte. */
export function setBrackets(id, brackets) {
  const pos = state.positions[id];
  const inst = getInstrument(id);
  if (!pos || !inst) throw new Error('Aucune position ouverte');
  checkBrackets(pos.qty > 0 ? 'BUY' : 'SELL', inst.last, brackets);
  pos.tp = brackets.tp ?? null;
  pos.sl = brackets.sl ?? null;
  save();
}

/**
 * Exécute les ordres en attente et les TP / SL touchés par les derniers prix.
 * Appelée à chaque actualisation des données. Renvoie des messages à afficher.
 */
export function checkOrders() {
  const events = [];
  for (const o of [...state.orders]) {
    const inst = getInstrument(o.id);
    const last = inst?.last;
    if (last == null) continue;
    const hit = o.type === 'LIMIT' ? (o.side === 'BUY' ? last <= o.price : last >= o.price)
      : (o.side === 'BUY' ? last >= o.price : last <= o.price);
    if (!hit) continue;
    state.orders = state.orders.filter((x) => x.oid !== o.oid);
    try {
      const t = placeOrder(o.id, o.side, o.qty, `${o.type} ${o.price}`, { tp: o.tp, sl: o.sl });
      events.push({ ok: true, text: `Ordre ${o.side} ${o.type} exécuté : ${o.qty.toLocaleString('fr-FR', { maximumFractionDigits: 4 })} ${o.id} @ ${t.price.toLocaleString('fr-FR')}` });
    } catch (e) {
      events.push({ ok: false, text: `Ordre ${o.side} ${o.type} ${o.id} rejeté : ${e.message}` });
      save();
    }
  }
  for (const [id, p] of Object.entries(state.positions)) {
    const last = getInstrument(id)?.last;
    if (last == null) continue;
    const long = p.qty > 0;
    let why = null;
    if (p.tp != null && (long ? last >= p.tp : last <= p.tp)) why = 'Take profit';
    else if (p.sl != null && (long ? last <= p.sl : last >= p.sl)) why = 'Stop loss';
    if (!why) continue;
    try {
      const t = closePosition(id, why);
      events.push({ ok: why === 'Take profit', text: `${why} touché sur ${id} @ ${t.price.toLocaleString('fr-FR')} : ${t.realizedUSD >= 0 ? '+' : ''}${Math.round(t.realizedUSD).toLocaleString('fr-FR')} $` });
    } catch (e) {
      events.push({ ok: false, text: `${why} ${id} : ${e.message}` });
    }
  }
  return events;
}

export function setLeverage(x) {
  state.leverage = Math.max(1, Math.min(PORTFOLIO.maxLeverage, Math.round(x)));
  save();
}

export function resetPortfolio() {
  state = fresh();
  save();
}

/** Enregistre un point de la courbe d'equity (au plus toutes les 5 min, sauf après un trade). */
export function snapshot(force = false) {
  const v = valuation();
  const last = state.equityCurve.at(-1);
  if (!force && last && Date.now() - last.t < 5 * 60000) return;
  state.equityCurve.push({ t: Date.now(), v: v.equity });
  if (state.equityCurve.length > 2000) state.equityCurve.shift();
  storage.set(KEY, state);
}

export function stats() {
  const closes = state.trades.filter((t) => t.realizedUSD !== 0);
  const wins = closes.filter((t) => t.realizedUSD > 0);
  const losses = closes.filter((t) => t.realizedUSD < 0);
  const sum = (a) => a.reduce((s, t) => s + t.realizedUSD, 0);
  const curve = state.equityCurve.map((x) => x.v);
  let peak = -Infinity, mdd = 0;
  for (const e of curve) { peak = Math.max(peak, e); mdd = Math.min(mdd, (e - peak) / peak); }
  return {
    trades: state.trades.length,
    closedTrades: closes.length,
    winRate: closes.length ? (wins.length / closes.length) * 100 : null,
    avgWin: wins.length ? sum(wins) / wins.length : null,
    avgLoss: losses.length ? sum(losses) / losses.length : null,
    profitFactor: losses.length && sum(losses) ? Math.abs(sum(wins) / sum(losses)) : null,
    maxDrawdown: mdd * 100,
  };
}
