// DES — fiche instrument : graphique, analyse automatique, statistiques, ticket d'ordre.
import { getInstrument, unitValueUSD } from '../../data/market.js';
import { analyze, MIN_POINTS } from '../../analysis/engine.js';
import { placeOrder, valuation } from '../../portfolio/portfolio.js';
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

function positionInfo(inst) {
  const v = valuation();
  const row = v.rows.find((r) => r.id === inst.id);
  if (!row) return '<p class="muted small">Aucune position ouverte sur cet instrument.</p>';
  return `<div class="kv"><span>Position</span><b class="${sign(row.qty)}">${row.qty > 0 ? 'LONG' : 'SHORT'} ${fmt(Math.abs(row.qty), 2)}</b></div>
    <div class="kv"><span>Avg price</span><b>${price(inst, row.avgPrice)}</b></div>
    <div class="kv"><span>Unrealized ${term('P&L')}</span><b class="${sign(row.pnlUSD)}">${signedUsd(row.pnlUSD, 2)}</b></div>`;
}

function ticket(inst) {
  if (!inst.tradeable) return `<header><h2>ORDER TICKET</h2></header><p class="muted">${inst.id} est un indicateur dérivé, non négociable.</p>`;
  const unit = inst.kind === 'fx' ? inst.baseCcy : inst.meta.unit || 'unit';
  return `<header><h2>ORDER TICKET</h2><span class="note">${term('Market Order')} · ${term('Paper trading')}</span></header>
    <div class="ticket">
      <div class="sidesel"><button class="buy on" data-side="BUY">BUY / ${term('Long')}</button><button class="sell" data-side="SELL">SELL / ${term('Short')}</button></div>
      <label>Notional (USD)<input id="t-notional" type="number" min="0" step="1000" value="10000"></label>
      <div class="presets">${[5000, 10000, 25000, 50000].map((x) => `<button data-n="${x}">${x / 1000}k</button>`).join('')}</div>
      <label>Quantité (${esc(unit)})<input id="t-qty" type="number" min="0" step="any"></label>
      <button id="t-send" class="send buy">BUY ${inst.id}</button>
      <div id="t-pos">${positionInfo(inst)}</div>
    </div>`;
}

function wireTicket(el, inst) {
  let side = 'BUY';
  refillTicket = () => {};
  const n = $('#t-notional', el), q = $('#t-qty', el), send = $('#t-send', el);
  if (!n) return;
  const fromNotional = () => { const u = unitValueUSD(inst); if (u) q.value = +(n.value / u).toPrecision(6); };
  const fromQty = () => { const u = unitValueUSD(inst); if (u) n.value = Math.round(q.value * u); };
  fromNotional();
  refillTicket = () => { if (!q.value) fromNotional(); };
  n.addEventListener('input', fromNotional);
  q.addEventListener('input', fromQty);
  $$('.presets button', el).forEach((b) => b.addEventListener('click', () => { n.value = b.dataset.n; fromNotional(); }));
  $$('.sidesel button', el).forEach((b) => b.addEventListener('click', () => {
    side = b.dataset.side;
    $$('.sidesel button', el).forEach((x) => x.classList.toggle('on', x === b));
    send.className = 'send ' + (side === 'BUY' ? 'buy' : 'sell');
    send.textContent = `${side} ${inst.id}`;
  }));
  send.addEventListener('click', () => {
    try {
      if (!q.value) fromNotional();
      const t = placeOrder(inst.id, side, parseFloat(q.value));
      toast(`Exécuté : ${t.side} ${fmt(t.qty, 2)} ${inst.id} @ ${price(inst, t.price)}`, 'ok');
      $('#t-pos', el).innerHTML = positionInfo(inst);
    } catch (e) {
      toast(e.message, 'err');
    }
  });
}

function mount(el, [id]) {
  const inst = getInstrument(id);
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
  minuteCatalog().then((c) => { if (current === inst.id && tc) tc.setInstrument(inst, c.series[inst.id] || null); });
}

function update(el) {
  const inst = getInstrument(current);
  if (!inst) return;
  $('#q-head', el).innerHTML = head(inst);
  $('#q-analysis', el).innerHTML = analysisPanel(inst);
  $('#q-stats', el).innerHTML = statsPanel(inst);
  const pos = $('#t-pos', el);
  if (pos) pos.innerHTML = positionInfo(inst);
  refillTicket();
  tc?.refresh(inst);
}

export default { title: 'DES', mount, update, unmount: () => { tc?.destroy(); tc = null; } };
