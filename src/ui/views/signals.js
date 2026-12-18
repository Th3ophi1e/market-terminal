// SIG — scanner : analyse automatique de tous les instruments, triée et filtrable.
import { allInstruments } from '../../data/market.js';
import { analyze } from '../../analysis/engine.js';
import { term } from '../../glossary.js';
import { sign, price, pct, fmt, biasTag, scoreBar } from '../dom.js';

let filter = 'ALL';
let sortKey = 'score';

function render(el) {
  const rows = allInstruments().filter((i) => i.last != null).map((inst) => ({ inst, a: analyze(inst) }));
  const ok = rows.filter((r) => r.a.ok);
  const shown = ok.filter((r) => filter === 'ALL' || r.a.bias === filter);
  const key = {
    score: (r) => -r.a.score,
    abs: (r) => -Math.abs(r.a.score),
    rsi: (r) => -r.a.stats.rsi,
    vol: (r) => -r.a.stats.vol,
  }[sortKey];
  shown.sort((x, y) => key(x) - key(y));
  const pending = rows.filter((r) => !r.a.ok);
  const count = (b) => ok.filter((r) => r.a.bias === b).length;

  el.innerHTML = `
  <section class="panel">
    <header><h2>SIGNAL SCANNER <small>analyses automatiques permanentes</small></h2>
      <div class="ranges">
        ${['ALL', 'BULLISH', 'NEUTRAL', 'BEARISH'].map((b) => `<button data-f="${b}" class="${filter === b ? 'on' : ''}">${b} ${b === 'ALL' ? ok.length : count(b)}</button>`).join('')}
        <span class="sep"></span>
        ${[['score', 'Score'], ['abs', '|Score|'], ['rsi', 'RSI'], ['vol', 'Vol']].map(([k, l]) => `<button data-s="${k}" class="${sortKey === k ? 'on' : ''}">↓ ${l}</button>`).join('')}
      </div>
    </header>
    <table class="grid-t">
      <thead><tr><th>Ticker</th><th>Horizon</th><th>${term('Bias')}</th><th style="width:140px">${term('Score')}</th><th>Conf.</th><th>${term('Regime')}</th>
        <th class="num">Last</th><th class="num">${term('RSI')}</th><th class="num">${term('ROC')} 20</th><th class="num">Vol %</th><th class="num">${term('Invalidation')}</th></tr></thead>
      <tbody>${shown.map(({ inst, a }) => `<tr class="click" data-go="#/q/${inst.id}">
        <td class="tk">${inst.id}</td><td class="muted">${a.horizon}</td><td>${biasTag(a)}</td><td>${scoreBar(a.score)}</td>
        <td class="muted">${a.confidence}</td><td class="small">${a.regime.trend} · ${a.regime.vol}</td>
        <td class="num b">${price(inst)}</td><td class="num">${fmt(a.stats.rsi, 0)}</td>
        <td class="num ${sign(a.stats.ret20)}">${pct(a.stats.ret20)}</td><td class="num">${fmt(a.stats.vol, 1)}</td>
        <td class="num">${a.levels.invalidation != null ? price(inst, a.levels.invalidation) : '—'}</td></tr>`).join('')}
      </tbody>
    </table>
    ${pending.length ? `<p class="muted small">En attente d'historique : ${pending.map((r) => `${r.inst.id} (${r.a.have}/${r.a.need})`).join(', ')}.</p>` : ''}
  </section>
  <section class="panel">
    <header><h2>MÉTHODOLOGIE</h2></header>
    <p class="small">Chaque instrument reçoit un ${term('Score')} de −100 à +100 combinant 5 familles d'indicateurs :
    ${term('Trend')} via ${term('SMA')} 20/50/200 (30 %), ${term('MACD')} (20 %), ${term('RSI')} (20 %), ${term('ROC')} ajusté de la volatilité (15 %)
    et ${term('%B')} de Bollinger (15 %). Au-delà de +20 le ${term('Bias')} est BULLISH, en dessous de −20 BEARISH.
    Le ${term('Regime')} est déterminé par l'${term('Efficiency Ratio')} et la ${term('Realized Volatility')} relative.
    Le moteur est déterministe et entièrement auditable dans <code>src/analysis/engine.js</code>.</p>
    <p class="disclaimer small">Ces signaux sont produits automatiquement à des fins éducatives. Ils ne constituent pas un conseil en investissement.</p>
  </section>`;

  el.querySelector('.ranges').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.f) filter = b.dataset.f;
    if (b.dataset.s) sortKey = b.dataset.s;
    render(el);
  });
}

export default { title: 'SIG', mount: render, update: render };

