// PF — portefeuille fictif : positions, performance, courbe d'equity, journal.
import { getInstrument } from '../../data/market.js';
import { portfolio, valuation, stats, closePosition, cancelOrder, resetPortfolio, setLeverage, snapshot } from '../../portfolio/portfolio.js';
import { PORTFOLIO } from '../../config.js';
import { renderChart } from '../chart.js';
import { term } from '../../glossary.js';
import { $, sign, price, pct, fmt, usd, signedUsd, toast } from '../dom.js';

function kpi(label, value, cls = '') {
  return `<div class="kpi"><span>${label}</span><b class="${cls}">${value}</b></div>`;
}

function render(el) {
  snapshot();
  const st = portfolio();
  const v = valuation();
  const s = stats();

  el.innerHTML = `
  <section class="panel">
    <header><h2>PORTFOLIO <small>${term('Paper trading')} — capital virtuel ${usd(st.initialCash)}</small></h2>
      <div class="ranges">
        <label class="small muted">${term('Leverage')} max
          <select id="pf-lev">${[1, 2, 3, 5, 10].filter((x) => x <= PORTFOLIO.maxLeverage).map((x) => `<option ${x === st.leverage ? 'selected' : ''} value="${x}">${x}x</option>`).join('')}</select>
        </label>
        <button id="pf-reset" class="danger">RESET</button>
      </div>
    </header>
    <div class="kpis">
      ${kpi(term('Equity'), usd(v.equity))}
      ${kpi('Total Return', pct(v.returnPct), sign(v.returnPct))}
      ${kpi('Cash', usd(v.cash))}
      ${kpi('Unrealized ' + term('P&L'), signedUsd(v.unrealized), sign(v.unrealized))}
      ${kpi('Realized ' + term('P&L'), signedUsd(v.realized), sign(v.realized))}
      ${kpi(term('Gross Exposure'), usd(v.gross))}
      ${kpi(term('Leverage') + ' used', fmt(v.leverageUsed, 2) + 'x')}
      ${kpi(term('Win Rate'), s.winRate == null ? '—' : fmt(s.winRate, 0) + ' %')}
      ${kpi(term('Profit Factor'), s.profitFactor == null ? '—' : fmt(s.profitFactor, 2))}
      ${kpi(term('Drawdown', 'Max DD'), pct(s.maxDrawdown), s.maxDrawdown < 0 ? 'down' : '')}
    </div>
  </section>
  <div class="cols">
    <div class="col main">
      <section class="panel">
        <header><h2>POSITIONS</h2><span class="note">valorisées en USD au dernier prix</span></header>
        ${v.rows.length ? `<table class="grid-t">
          <thead><tr><th>Ticker</th><th>Side</th><th class="num">Qty</th><th class="num">Avg price</th><th class="num">Last</th>
          <th class="num">TP</th><th class="num">SL</th><th class="num">Value $</th><th class="num">P&L $</th><th class="num">P&L %</th><th></th></tr></thead>
          <tbody>${v.rows.map((r) => {
            const inst = getInstrument(r.id);
            return `<tr>
              <td class="tk click" data-go="#/q/${r.id}">${r.id}</td>
              <td class="${sign(r.qty)}">${r.qty > 0 ? 'LONG' : 'SHORT'}</td>
              <td class="num">${fmt(Math.abs(r.qty), 2)}</td>
              <td class="num">${price(inst, r.avgPrice)}</td>
              <td class="num b">${inst.last != null ? price(inst) : '—'}</td>
              <td class="num up">${r.tp != null ? price(inst, r.tp) : '—'}</td>
              <td class="num down">${r.sl != null ? price(inst, r.sl) : '—'}</td>
              <td class="num">${fmt(r.valueUSD, 0)}</td>
              <td class="num ${sign(r.pnlUSD)}">${signedUsd(r.pnlUSD, 2)}</td>
              <td class="num ${sign(r.pnlPct)}">${pct(r.pnlPct)}</td>
              <td><button class="mini" data-close="${r.id}">CLOSE</button></td></tr>`;
          }).join('')}</tbody></table>`
          : `<p class="muted">Aucune position. Ouvrez une fiche instrument (ex. tapez <b>EURUSD</b> puis Entrée) pour passer un ordre.</p>`}
      </section>
      <section class="panel">
        <header><h2>ORDRES EN ATTENTE</h2><span class="note">${term('Limit Order', 'Limit')} et ${term('Stop Order', 'Stop')} : exécutés quand le prix atteint le niveau</span></header>
        ${st.orders.length ? `<table class="grid-t">
          <thead><tr><th>Ticker</th><th>Ordre</th><th class="num">Qty</th><th class="num">Prix</th><th class="num">Dernier</th><th class="num">TP</th><th class="num">SL</th><th>Placé</th><th></th></tr></thead>
          <tbody>${st.orders.map((o) => {
            const inst = getInstrument(o.id);
            return `<tr><td class="tk click" data-go="#/q/${o.id}">${o.id}</td>
              <td class="${o.side === 'BUY' ? 'up' : 'down'}">${o.side} ${o.type}</td>
              <td class="num">${fmt(o.qty, 2)}</td><td class="num b">${price(inst, o.price)}</td>
              <td class="num">${inst.last != null ? price(inst) : '—'}</td>
              <td class="num up">${o.tp != null ? price(inst, o.tp) : '—'}</td><td class="num down">${o.sl != null ? price(inst, o.sl) : '—'}</td>
              <td class="muted small">${new Date(o.createdAt).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td>
              <td><button class="mini" data-cancel="${o.oid}">ANNULER</button></td></tr>`;
          }).join('')}</tbody></table>` : '<p class="muted small">Aucun ordre en attente. Choisissez Limit ou Stop dans le ticket d\'une fiche instrument.</p>'}
      </section>
      <section class="panel">
        <header><h2>EQUITY CURVE</h2></header>
        <div id="pf-chart" class="chart-wrap"></div>
      </section>
    </div>
    <div class="col side">
      <section class="panel">
        <header><h2>BLOTTER <small>journal des ordres</small></h2></header>
        ${st.trades.length ? `<table class="grid-t compact"><tbody>${st.trades.slice(0, 40).map((t) => `<tr>
          <td class="muted small">${new Date(t.t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td>
          <td class="${t.side === 'BUY' ? 'up' : 'down'}">${t.side}</td><td class="tk">${t.id}</td>
          <td class="num">${fmt(t.qty, 2)}</td><td class="num">@ ${getInstrument(t.id) ? price(getInstrument(t.id), t.price) : fmt(t.price, 4)}</td>
          <td class="num ${sign(t.realizedUSD)}">${t.realizedUSD ? signedUsd(t.realizedUSD, 2) : ''}</td>
          <td class="muted small">${t.note && t.note !== 'Market' ? t.note.replace(/^(LIMIT|STOP) .*/, '$1') : ''}</td></tr>`).join('')}</tbody></table>`
          : '<p class="muted small">Aucun ordre.</p>'}
      </section>
      <section class="panel">
        <header><h2>RÈGLES</h2></header>
        <p class="small">Ordres exécutés au dernier prix disponible, sans spread ni frais.
        Les ordres en attente, ${term('Take profit')} et ${term('Stop loss')} sont vérifiés à chaque nouveau prix, tant que le site est ouvert :
        chaque minute pour les métaux et les cryptos, chaque heure pour les autres matières premières, une fois par jour pour le Forex (taux BCE).
        L'${term('Gross Exposure')} ne peut dépasser l'${term('Equity')} × ${term('Leverage')} choisi.
        Les données sont stockées dans votre navigateur (localStorage).</p>
      </section>
    </div>
  </div>`;

  const curve = st.equityCurve.length ? [{ t: st.createdAt, v: st.initialCash }, ...st.equityCurve] : [];
  renderChart($('#pf-chart', el), { series: curve, digits: 0, intraday: true, height: 200, label: 'Equity (USD)' });

  $('#pf-lev', el).addEventListener('change', (e) => { setLeverage(+e.target.value); toast(`Leverage max : ${e.target.value}x`); });
  $('#pf-reset', el).addEventListener('click', () => {
    if (confirm('Réinitialiser le portefeuille ? Toutes les positions et l\'historique seront effacés.')) {
      resetPortfolio();
      toast('Portefeuille réinitialisé.');
    }
  });
  el.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', () => { cancelOrder(b.dataset.cancel); toast('Ordre annulé'); }));
  el.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => {
    try {
      const t = closePosition(b.dataset.close);
      toast(`Position ${t.id} clôturée : ${signedUsd(t.realizedUSD, 2)}`, t.realizedUSD >= 0 ? 'ok' : 'err');
    } catch (e) { toast(e.message, 'err'); }
  }));
}

export default { title: 'PF', mount: render, update: render };

