// MON — vue d'ensemble des marchés + Market Brief automatique.
import { allInstruments } from '../../data/market.js';
import { analyze, marketBrief } from '../../analysis/engine.js';
import { valuation } from '../../portfolio/portfolio.js';
import { sparkline } from '../chart.js';
import { term } from '../../glossary.js';
import { esc, sign, price, pct, fmt, biasTag, usd, signedUsd } from '../dom.js';

function row(inst) {
  const a = analyze(inst);
  const status = inst.status === 'error' ? '<span class="tag down" title="' + esc(inst.error) + '">ERR</span>'
    : inst.status === 'loading' ? '<span class="blink">…</span>' : '';
  const spark = sparkline(inst.series.slice(inst.freq === 'daily' ? -60 : -120).map((p) => p.v));
  return `<tr class="click" data-go="#/q/${inst.id}">
    <td class="tk">${inst.id}</td>
    <td class="nm">${esc(inst.name)}</td>
    <td class="num b">${inst.last != null ? price(inst) : status || '—'}</td>
    <td class="num ${sign(inst.change)}">${inst.change != null ? (inst.change > 0 ? '+' : '') + price(inst, inst.change) : '—'}</td>
    <td class="num ${sign(inst.changePct)}">${pct(inst.changePct)}<small>${inst.changeLabel === 'SESS' ? ' s' : ''}</small></td>
    <td class="spk">${spark}</td>
    <td>${biasTag(a)}</td>
    <td class="num">${a.ok ? fmt(a.stats.rsi, 0) : '—'}</td>
    <td class="num">${a.ok ? fmt(a.stats.vol, 1) : '—'}</td>
  </tr>`;
}

function table(title, list, note = '') {
  return `<section class="panel">
    <header><h2>${title}</h2><span class="note">${note}</span></header>
    <table class="grid-t">
      <thead><tr><th>Ticker</th><th>Name</th><th class="num">Last</th><th class="num">Chg</th><th class="num">Chg %</th><th>60P</th>
      <th>${term('Bias')}</th><th class="num">${term('RSI')}</th><th class="num">${term('Realized Volatility', 'Vol %')}</th></tr></thead>
      <tbody>${list.map(row).join('')}</tbody>
    </table>
  </section>`;
}

function sessions() {
  // Horaires approximatifs des sessions Forex (UTC).
  const h = new Date().getUTCHours() + new Date().getUTCMinutes() / 60;
  const day = new Date().getUTCDay();
  const weekend = day === 6 || (day === 0 && h < 21) || (day === 5 && h >= 21);
  const S = [['Sydney', 21, 6], ['Tokyo', 0, 9], ['London', 7, 16], ['New York', 12, 21]];
  return S.map(([n, o, c]) => {
    const open = !weekend && (o < c ? h >= o && h < c : h >= o || h < c);
    return `<div class="sess ${open ? 'open' : ''}"><span class="dot"></span>${n}<small>${String(o).padStart(2, '0')}:00–${String(c).padStart(2, '0')}:00 UTC</small></div>`;
  }).join('');
}

function render(el) {
  const list = allInstruments();
  const fx = list.filter((i) => i.kind === 'fx');
  const byGroup = (g) => list.filter((i) => i.kind !== 'fx' && i.group === g);
  const brief = marketBrief(list);
  const v = valuation();

  el.innerHTML = `
  <div class="cols">
    <div class="col main">
      <section class="panel brief">
        <header><h2>MARKET BRIEF <small>analyse automatique</small></h2><span class="note">${brief.analyzed}/${brief.total} instruments analysés</span></header>
        <div class="brief-body">${brief.paragraphs.map((p) => `<p>› ${esc(p)}</p>`).join('')}</div>
      </section>
      ${table('FOREX', fx, `Source : ${term('ECB reference rate')} — clôture quotidienne`)}
      ${table('METALS', byGroup('Metals'), `${term('Spot')} gold-api.com, actualisé chaque minute · historique ${term('Futures')} Yahoo Finance`)}
      ${table('ENERGY', byGroup('Energy'), `${term('Futures')} Yahoo Finance — différé, mis à jour toutes les heures`)}
      ${table('AGRICULTURE', byGroup('Agriculture'), `${term('Futures')} Yahoo Finance — cotés en ${term('USX', 'US cents')}, sauf le cacao (USD/t)`)}
      ${table('STOCKS', byGroup('Stocks'), 'Actions Nasdaq — Yahoo Finance, différé, mis à jour toutes les heures')}
      ${table('INDICES', byGroup('Indices'), 'Yahoo Finance — différé, mis à jour toutes les heures')}
      ${table('CRYPTO', byGroup('Crypto'), `Binance en direct — cotation 7 j/7, historique minute sur la fiche`)}
    </div>
    <div class="col side">
      <section class="panel click" data-go="#/pf">
        <header><h2>PORTFOLIO</h2><span class="note">${term('Paper trading')}</span></header>
        <div class="kv"><span>${term('Equity')}</span><b>${usd(v.equity)}</b></div>
        <div class="kv"><span>Return</span><b class="${sign(v.returnPct)}">${pct(v.returnPct)}</b></div>
        <div class="kv"><span>Unrealized ${term('P&L')}</span><b class="${sign(v.unrealized)}">${signedUsd(v.unrealized)}</b></div>
        <div class="kv"><span>Positions</span><b>${v.rows.length}</b></div>
      </section>
      <section class="panel">
        <header><h2>FX SESSIONS</h2></header>
        <div class="sessions">${sessions()}</div>
      </section>
      <section class="panel">
        <header><h2>TOP SIGNALS</h2></header>
        <table class="grid-t compact"><tbody>
          ${[...brief.bulls, ...brief.bears].map((x) => `<tr class="click" data-go="#/q/${x.inst.id}"><td class="tk">${x.inst.id}</td><td>${biasTag(x.a)}</td><td class="num muted">${x.a.confidence}</td></tr>`).join('') || '<tr><td class="muted">Aucun signal marqué.</td></tr>'}
        </tbody></table>
        <a class="more" href="#/sig">Tous les signaux ›</a>
      </section>
      <section class="panel disclaimer">
        <p>Analyses algorithmiques à but éducatif. Elles ne constituent pas un conseil en investissement.</p>
      </section>
    </div>
  </div>`;
}

export default {
  title: 'MON',
  mount(el) { render(el); },
  update(el) { render(el); },
};
