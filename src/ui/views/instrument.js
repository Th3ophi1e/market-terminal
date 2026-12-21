// DES — fiche instrument : graphique, analyse automatique, statistiques, ticket d'ordre.
import { getInstrument, unitValueUSD, ensureStock } from '../../data/market.js';
import { stockInfo } from '../../data/stocks.js';
import { analyze, MIN_POINTS } from '../../analysis/engine.js';
import { marketOrder, pendingOrder, cancelOrder, setBrackets, closePosition, portfolio, valuation } from '../../portfolio/portfolio.js';
import { TradingChart } from '../tvchart.js';
import { minuteCatalog } from '../../data/minute.js';
import { term } from '../../glossary.js';
import { $, $$, esc, sign, price, pct, fmt, biasTag, scoreBar, usd, signedUsd, ago, toast } from '../dom.js';

let current = null;
let tc = null; // graphique de trading (bougies)
let refillTicket = () => {};

function head(inst) {
  return `<div class="qhead">
    <div><span class="tk big">${inst.id}</span> <span class="nm">${esc(inst.name)}</span> <span class="tag muted">${inst.meta.group}</span></div>
    <div class="qprice">
      <span class="big b">${inst.last != null ? price(inst) : '—'}</span>
      <span class="${sign(inst.change)}">${inst.change != null ? (inst.change > 0 ? '+' : '') + price(inst, inst.change) : ''} (${pct(inst.changePct)}) ${inst.changeLabel}</span>
    </div>
    <div class="muted small">${inst.quoteCcy ? 'Coté en ' + (inst.quoteCcy === 'USX' ? 'US cents (USX)' : inst.quoteCcy) + (inst.meta.unit ? ' / ' + inst.meta.unit : '') + ' · ' : ''}Source : ${esc(inst.source)} · Mis à jour il y a ${ago(inst.updatedAt)}${inst.status === 'stale' ? ' · <span class="down">données locales, source indisponible</span>' : ''}</div>
  </div>`;
}

function analysisPanel(inst) {
  const a = analyze(inst);
  if (!a.ok) {
    const prog = Math.round((a.have / MIN_POINTS) * 100);
    return `<header><h2>AI ANALYSIS</h2></header><p>${esc(a.summary)}</p><div class="progress"><div style="width:${prog}%"></div></div>`;
  }
  return `<header><h2>AI ANALYSIS <small>${a.horizon}</small></h2><span class="note">recalculée à chaque actualisation</span></header>
    <div class="verdict">${biasTag(a)} <span class="muted">${term('Score')}</span> ${scoreBar(a.score)} <span class="tag muted">Confidence ${a.confidence}</span>
      <span class="tag muted">${a.regime.trend}</span> <span class="tag muted">${a.regime.vol}</span></div>
    <p class="summary">${esc(a.summary)}</p>
    <table class="grid-t compact">
      <thead><tr><th>Signal</th><th class="num">Value</th><th>Stance</th><th class="num">Weight</th><th>Lecture</th></tr></thead>
      <tbody>${a.signals.map((s) => `<tr>
        <td class="tk">${s.label}</td><td class="num">${s.value}</td>
        <td><span class="${sign(s.stance)}">${s.stance > 0.1 ? '▲' : s.stance < -0.1 ? '▼' : '■'} ${fmt(s.stance, 2)}</span></td>
        <td class="num muted">${s.weight}%</td><td class="small">${esc(s.text)}</td></tr>`).join('')}</tbody>
    </table>
    <p class="disclaimer small">Analyse algorithmique à but éducatif, pas un conseil en investissement.</p>`;
}

function statsPanel(inst) {
  const a = analyze(inst);
  const s = a.ok ? a.stats : null;
  const p = inst.freq === 'daily' ? ['1D', '5D', '20D', '60D'] : ['1P', '5P', '20P', '60P'];
  const kv = (k, v, cls = '') => `<div class="kv"><span>${k}</span><b class="${cls}">${v}</b></div>`;
  return `<header><h2>KEY STATS</h2></header>
    ${kv('Return ' + p[0], pct(s?.ret1), sign(s?.ret1))}
    ${kv('Return ' + p[1], pct(s?.ret5), sign(s?.ret5))}
    ${kv('Return ' + p[2], pct(s?.ret20), sign(s?.ret20))}
    ${kv('Return ' + p[3], pct(s?.ret60), sign(s?.ret60))}
    ${kv('High (période)', s ? price(inst, s.high) : '—')}
    ${kv('Low (période)', s ? price(inst, s.low) : '—')}
    ${kv(term('Support / Resistance', 'Support'), a.ok ? price(inst, a.levels.support) : '—')}
    ${kv(term('Support / Resistance', 'Resistance'), a.ok ? price(inst, a.levels.resistance) : '—')}
    ${kv(term('Realized Volatility', 'Vol 20 (ann.)'), s ? fmt(s.vol, 1) + ' %' : '—')}
    ${kv(term('Drawdown', 'Max Drawdown'), s ? pct(s.mdd) : '—', 'down')}
    ${kv(term('%B'), s ? fmt(s.pctB, 2) : '—')}
    ${kv('Points', inst.series.length)}`;
}

const num = (v) => { const x = parseFloat(String(v).replace(',', '.')); return Number.isFinite(x) ? x : null; };

function positionInfo(inst) {
  const v = valuation();
  const row = v.rows.find((r) => r.id === inst.id);
  const orders = portfolio().orders.filter((o) => o.id === inst.id);
  let html = '';
  if (row) {
    const d = inst.digits;
    html += `<div class="pos-box">
      <div class="kv"><span>Position</span><b class="${sign(row.qty)}">${row.qty > 0 ? 'LONG' : 'SHORT'} ${fmt(Math.abs(row.qty), 4)}</b></div>
      <div class="kv"><span>Prix moyen</span><b>${price(inst, row.avgPrice)}</b></div>
      <div class="kv"><span>${term('P&L')} latent</span><b class="${sign(row.pnlUSD)}">${signedUsd(row.pnlUSD, 2)}</b></div>
      <div class="brk">
        <label>${term('Take profit', 'TP')}<input id="p-tp" type="text" inputmode="decimal" placeholder="aucun" value="${row.tp != null ? row.tp.toFixed(d) : ''}"></label>
        <label>${term('Stop loss', 'SL')}<input id="p-sl" type="text" inputmode="decimal" placeholder="aucun" value="${row.sl != null ? row.sl.toFixed(d) : ''}"></label>
      </div>
      <div class="pos-actions"><button id="p-brk">Appliquer TP / SL</button><button id="p-close" class="sell">Clôturer</button></div>
    </div>`;
  }
  if (orders.length) {
    html += `<div class="orders-box"><div class="muted small">Ordres en attente</div>${orders.map((o) => `
      <div class="ord-row"><span class="${o.side === 'BUY' ? 'up' : 'down'}">${o.side} ${o.type}</span>
        <span>${fmt(o.qty, 4)} @ ${price(inst, o.price)}${o.tp != null ? ` · TP ${price(inst, o.tp)}` : ''}${o.sl != null ? ` · SL ${price(inst, o.sl)}` : ''}</span>
        <button data-cancel="${o.oid}" title="Annuler l'ordre">✕</button></div>`).join('')}</div>`;
  }
  return html || '<p class="muted small">Aucune position ouverte sur cet instrument.</p>';
}

function ticket(inst) {
  if (!inst.tradeable) return `<header><h2>ORDER TICKET</h2></header><p class="muted">${inst.id} est un indicateur dérivé, non négociable.</p>`;
  const unit = inst.kind === 'fx' ? inst.baseCcy : inst.meta.unit || 'unit';
  return `<header><h2>ORDER TICKET</h2><span class="note">${term('Paper trading')}</span></header>
    <div class="ticket">
      <div class="sidesel"><button class="buy on" data-side="BUY">BUY / ${term('Long')}</button><button class="sell" data-side="SELL">SELL / ${term('Short')}</button></div>
      <div class="typesel"><button class="on" data-type="MARKET" title="Exécuté tout de suite au prix actuel">Market</button><button data-type="LIMIT">${term('Limit Order', 'Limit')}</button><button data-type="STOP">${term('Stop Order', 'Stop')}</button></div>
      <label id="t-price-l" hidden>Prix de l'ordre<input id="t-price" type="text" inputmode="decimal"></label>
      <label>Notional (USD)<input id="t-notional" type="number" min="0" step="1000" value="10000"></label>
      <div class="presets">${[5000, 10000, 25000, 50000].map((x) => `<button data-n="${x}">${x / 1000}k</button>`).join('')}</div>
      <label>Quantité (${esc(unit)})<input id="t-qty" type="number" min="0" step="any"></label>
      <div class="brk">
        <label><span><input type="checkbox" id="t-tp-on"> ${term('Take profit')}</span><input id="t-tp" type="text" inputmode="decimal" disabled></label>
        <label><span><input type="checkbox" id="t-sl-on"> ${term('Stop loss')}</span><input id="t-sl" type="text" inputmode="decimal" disabled></label>
      </div>
      <div id="t-risk" class="small muted"></div>
      <button id="t-send" class="send buy">BUY ${inst.id}</button>
      <div id="t-pos">${positionInfo(inst)}</div>
    </div>`;
}

function wireTicket(el, inst) {
  let side = 'BUY', type = 'MARKET';
  refillTicket = () => {};
  const n = $('#t-notional', el), q = $('#t-qty', el), send = $('#t-send', el);
  if (!n) return;
  const px = $('#t-price', el), tp = $('#t-tp', el), sl = $('#t-sl', el), tpOn = $('#t-tp-on', el), slOn = $('#t-sl-on', el);
  const d = inst.digits;
  const ref = () => (type === 'MARKET' ? inst.last : num(px.value) ?? inst.last);
  const fromNotional = () => { const u = unitValueUSD(inst); if (u) q.value = +(n.value / u).toPrecision(6); risk(); };
  const fromQty = () => { const u = unitValueUSD(inst); if (u) n.value = Math.round(q.value * u); risk(); };
  // Valeurs par défaut des TP / SL : ±1 % et ∓0,5 % autour du prix d'entrée.
  const defaults = () => {
    const r = ref(); if (r == null) return;
    const s = side === 'BUY' ? 1 : -1;
    if (!tpOn.checked) tp.value = (r * (1 + s * 0.01)).toFixed(d);
    if (!slOn.checked) sl.value = (r * (1 - s * 0.005)).toFixed(d);
  };
  // Gain / perte estimés si le TP ou le SL est atteint.
  const risk = () => {
    const r = ref(), qty = num(q.value), k = unitValueUSD(inst) / inst.last;
    const s = side === 'BUY' ? 1 : -1;
    const parts = [];
    if (tpOn.checked && num(tp.value) && r && qty) parts.push(`<span class="up">TP : +${fmt(Math.abs((num(tp.value) - r) * qty * k), 2)} $</span>`);
    if (slOn.checked && num(sl.value) && r && qty) parts.push(`<span class="down">SL : −${fmt(Math.abs((num(sl.value) - r) * qty * k), 2)} $</span>`);
    if (parts.length === 2) parts.push(`${term('Risk/Reward', 'ratio')} ${fmt(Math.abs(num(tp.value) - r) / Math.abs(num(sl.value) - r), 2)}`);
    $('#t-risk', el).innerHTML = parts.join(' · ');
    tc?.setPreview?.(s, tpOn.checked ? num(tp.value) : null, slOn.checked ? num(sl.value) : null, type !== 'MARKET' ? num(px.value) : null);
  };
  const label = () => {
    send.className = 'send ' + (side === 'BUY' ? 'buy' : 'sell');
    send.textContent = `${side} ${inst.id}${type === 'MARKET' ? '' : ` ${type} @ ${px.value || '…'}`}`;
  };
  fromNotional();
  defaults();
  refillTicket = () => { if (!q.value) fromNotional(); if (type !== 'MARKET' && !px.value && inst.last) px.value = inst.last.toFixed(d); defaults(); };
  n.addEventListener('input', fromNotional);
  q.addEventListener('input', fromQty);
  px.addEventListener('input', () => { defaults(); label(); risk(); });
  [tp, sl].forEach((x) => x.addEventListener('input', risk));
  [[tpOn, tp], [slOn, sl]].forEach(([c, x]) => c.addEventListener('change', () => { x.disabled = !c.checked; risk(); }));
  $$('.presets button', el).forEach((b) => b.addEventListener('click', () => { n.value = b.dataset.n; fromNotional(); }));
  $$('.sidesel button', el).forEach((b) => b.addEventListener('click', () => {
    side = b.dataset.side;
    $$('.sidesel button', el).forEach((x) => x.classList.toggle('on', x === b));
    tpOn.checked = slOn.checked = false; tp.disabled = sl.disabled = true;
    defaults(); label(); risk();
  }));
  $$('.typesel button', el).forEach((b) => b.addEventListener('click', () => {
    type = b.dataset.type;
    $$('.typesel button', el).forEach((x) => x.classList.toggle('on', x === b));
    $('#t-price-l', el).hidden = type === 'MARKET';
    if (type !== 'MARKET' && inst.last) px.value = inst.last.toFixed(d);
    defaults(); label(); risk();
  }));
  send.addEventListener('click', () => {
    try {
      if (!q.value) fromNotional();
      const qty = parseFloat(q.value);
      const brackets = { tp: tpOn.checked ? num(tp.value) : null, sl: slOn.checked ? num(sl.value) : null };
      if (type === 'MARKET') {
        const t = marketOrder(inst.id, side, qty, brackets);
        toast(`Exécuté : ${t.side} ${fmt(t.qty, 2)} ${inst.id} @ ${price(inst, t.price)}`, 'ok');
      } else {
        const o = pendingOrder(inst.id, side, qty, type, num(px.value), brackets);
        toast(`Ordre ${o.side} ${o.type} placé : ${fmt(o.qty, 2)} ${inst.id} @ ${price(inst, o.price)}`, 'ok');
      }
      tpOn.checked = slOn.checked = false; tp.disabled = sl.disabled = true;
      defaults(); risk();
    } catch (e) {
      toast(e.message, 'err');
    }
  });
  // Position et ordres (contenu redessiné à chaque mise à jour : délégation d'événements).
  $('#t-pos', el).addEventListener('click', (e) => {
    try {
      const c = e.target.closest('[data-cancel]');
      if (c) { cancelOrder(c.dataset.cancel); toast('Ordre annulé', 'ok'); }
      if (e.target.id === 'p-close') { const t = closePosition(inst.id); toast(`Position clôturée @ ${price(inst, t.price)} : ${signedUsd(t.realizedUSD, 2)}`, 'ok'); }
      if (e.target.id === 'p-brk') {
        setBrackets(inst.id, { tp: num($('#p-tp', el).value), sl: num($('#p-sl', el).value) });
        toast('TP / SL mis à jour', 'ok');
      }
    } catch (err) {
      toast(err.message, 'err');
    }
  });
  label();
  risk();
}

/** Lignes du graphique : position, TP, SL et ordres en attente. */
function tradeLines(inst) {
  const lines = [];
  const pos = portfolio().positions[inst.id];
  if (pos) {
    lines.push({ price: pos.avgPrice, color: '#5b8def', title: `${pos.qty > 0 ? 'LONG' : 'SHORT'} ${+Math.abs(pos.qty).toPrecision(4)}`, style: 0, width: 2 });
    if (pos.tp != null) lines.push({ price: pos.tp, color: '#34c38f', title: 'TP' });
    if (pos.sl != null) lines.push({ price: pos.sl, color: '#f06a6a', title: 'SL' });
  }
  for (const o of portfolio().orders.filter((x) => x.id === inst.id)) {
    lines.push({ price: o.price, color: o.side === 'BUY' ? '#34c38f' : '#f06a6a', title: `${o.side} ${o.type} ${+o.qty.toPrecision(4)}`, style: 1 });
    if (o.tp != null) lines.push({ price: o.tp, color: 'rgba(52,195,143,0.6)', title: 'TP (ordre)', style: 3 });
    if (o.sl != null) lines.push({ price: o.sl, color: 'rgba(240,106,106,0.6)', title: 'SL (ordre)', style: 3 });
  }
  return lines;
}

function mount(el, [id]) {
  const inst = getInstrument(id);
  if (!inst && stockInfo(id)) {
    // Action du S&P 500 : chargée à la demande depuis l'archive.
    current = id.toUpperCase();
    el.innerHTML = `<section class="panel"><p class="muted">Chargement de ${esc(stockInfo(id).n)} (${esc(current)})…</p></section>`;
    ensureStock(id).then((x) => {
      if (current !== id.toUpperCase() || !el.isConnected) return;
      if (x) mount(el, [id]);
      else el.innerHTML = `<section class="panel"><p>${esc(stockInfo(id).n)} (${esc(current)}) fait partie de la liste, mais ses cours ne sont pas encore téléchargés : la collecte automatique est en cours. Réessayez plus tard.</p></section>`;
    });
    return;
  }
  if (!inst) {
    el.innerHTML = `<section class="panel"><p>Instrument « ${esc(id)} » inconnu. Tapez HELP pour la liste.</p></section>`;
    current = null;
    return;
  }
  current = inst.id;
  el.innerHTML = `
    <section class="panel" id="q-head">${head(inst)}</section>
    <div class="cols">
      <div class="col main">
        <section class="panel tv-panel"><div id="q-tv" class="tv"></div></section>
        <section class="panel" id="q-analysis">${analysisPanel(inst)}</section>
      </div>
      <div class="col side">
        <section class="panel" id="q-ticket">${ticket(inst)}</section>
        <section class="panel" id="q-stats">${statsPanel(inst)}</section>
      </div>
    </div>`;
  wireTicket(el, inst);
  tc?.destroy();
  tc = new TradingChart($('#q-tv', el));
  tc.setInstrument(inst);
  tc.setTradeLines(tradeLines(inst));
  minuteCatalog().then((c) => { if (current === inst.id && tc) tc.setInstrument(inst, c.series[inst.id] || null); });
}

function update(el) {
  const inst = getInstrument(current);
  if (!inst || !$('#q-head', el)) return; // fiche pas encore affichée (action en cours de chargement)
  $('#q-head', el).innerHTML = head(inst);
  $('#q-analysis', el).innerHTML = analysisPanel(inst);
  $('#q-stats', el).innerHTML = statsPanel(inst);
  const pos = $('#t-pos', el);
  if (pos && !pos.contains(document.activeElement)) pos.innerHTML = positionInfo(inst); // pas pendant la saisie d'un TP / SL
  refillTicket();
  tc?.refresh(inst);
  tc?.setTradeLines(tradeLines(inst));
}

export default { title: 'DES', mount, update, unmount: () => { tc?.destroy(); tc = null; } };
