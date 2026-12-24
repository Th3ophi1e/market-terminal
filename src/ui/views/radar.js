// RADAR — marchés où un mouvement fort (hausse ou baisse) est plus probable que d'habitude.
import { allInstruments } from '../../data/market.js';
import { radar, histText } from '../../analysis/radar.js';
import { term } from '../../glossary.js';
import { esc, sign, price, pct, fmt } from '../dom.js';

let filter = 'ALL';

const DIR = {
  HAUSSE: { cls: 'up', label: '▲ POTENTIEL HAUSSE' },
  BAISSE: { cls: 'down', label: '▼ POTENTIEL BAISSE' },
  'LES DEUX': { cls: 'flat', label: '◆ DIRECTION À CONFIRMER' },
};

function gauge(p) {
  const cls = p >= 60 ? 'hot' : p >= 35 ? 'warm' : '';
  return `<div class="rgauge ${cls}"><div style="width:${p}%"></div></div>`;
}

function card({ inst, r }) {
  const top = r.setups[0];
  const ht = histText(top, r.stats.base);
  const dir = DIR[r.direction];
  return `<article class="rcard click" data-go="#/q/${inst.id}">
    <div class="rc-head">
      <div><b class="tk">${inst.id}</b> <span class="muted small">${esc(inst.name)}</span></div>
      <div class="num b">${price(inst)} <span class="${sign(inst.changePct)} small">${pct(inst.changePct)}</span></div>
    </div>
    <div class="rc-score"><span class="tag ${dir.cls}">${dir.label}</span><span class="muted small">Potentiel ${r.potential}/100</span></div>
    ${gauge(r.potential)}
    <div class="rc-tags">${r.setups.map((s) => `<span class="tag muted">${term(s.label.replace(/ [↑↓]$/, ''), s.label)}</span>`).join(' ')}</div>
    <p class="small">${top.text}</p>
    ${ht ? `<p class="small rc-hist">📊 ${ht}</p>` : ''}
    <div class="rc-lv small">
      <span>Cassure ↑ <b>${price(inst, r.levels.hi20)}</b></span>
      <span>Cassure ↓ <b>${price(inst, r.levels.lo20)}</b></span>
      <span>Amplitude 1 mois ±${fmt(r.stats.move1m, 1)} %</span>
    </div>
  </article>`;
}

function column(title, sub, list, empty) {
  return `<section class="panel rcol">
    <header><h2>${title} <small>${sub}</small></h2></header>
    ${list.length ? list.map(card).join('') : `<p class="muted small">${empty}</p>`}
  </section>`;
}

function render(el) {
  const rows = allInstruments().filter((i) => i.last != null).map((inst) => ({ inst, r: radar(inst) }));
  const ok = rows.filter((x) => x.r.ok);
  const active = ok.filter((x) => x.r.setups.length).sort((a, b) => b.r.potential - a.r.potential);
  const ups = active.filter((x) => x.r.direction === 'HAUSSE').slice(0, 3);
  const downs = active.filter((x) => x.r.direction === 'BAISSE').slice(0, 3);
  const both = active.filter((x) => x.r.direction === 'LES DEUX').slice(0, 3);
  const shown = (filter === 'ALL' ? ok : ok.filter((x) => x.r.direction === filter))
    .sort((a, b) => b.r.potential - a.r.potential);
  const count = (d) => active.filter((x) => x.r.direction === d).length;

  el.innerHTML = `
  <section class="panel">
    <header><h2>RADAR <small>marchés à étudier en priorité · ${active.length} signaux actifs sur ${ok.length} marchés</small></h2></header>
    <p class="small">Le radar scanne chaque marché pour repérer les situations qui, par le passé, ont souvent précédé un
    <b>mouvement plus fort que d'habitude</b> : ${term('Squeeze', 'compression')} de volatilité, ${term('Breakout', 'cassure')} d'un plus haut ou d'un plus bas,
    excès (${term('Overbought')} / ${term('Oversold')}) ou ${term('Momentum')} anormal. Pour chaque signal, il vérifie ce qui s'est passé
    <b>les fois précédentes sur le même marché</b>. Un potentiel élevé veut dire « ça risque de bouger », pas « ça va monter ».</p>
  </section>

  <div class="radar-cols">
    ${column('POTENTIEL DE HAUSSE', 'setups haussiers', ups, 'Aucun setup haussier marqué en ce moment.')}
    ${column('POTENTIEL DE BAISSE', 'setups baissiers', downs, 'Aucun setup baissier marqué en ce moment.')}
    ${column('MOUVEMENT FORT, DIRECTION INCONNUE', 'compressions', both, 'Aucune compression marquée en ce moment.')}
  </div>

  <section class="panel">
    <header><h2>TOUS LES MARCHÉS <small>triés par potentiel</small></h2>
      <div class="ranges">
        ${[['ALL', 'Tous', ok.length], ['HAUSSE', '▲ Hausse', count('HAUSSE')], ['BAISSE', '▼ Baisse', count('BAISSE')], ['LES DEUX', '◆ À confirmer', count('LES DEUX')]]
          .map(([k, l, n]) => `<button data-f="${k}" class="${filter === k ? 'on' : ''}">${l} ${n}</button>`).join('')}
      </div>
    </header>
    <table class="grid-t">
      <thead><tr><th>Ticker</th><th>Direction</th><th style="width:130px">Potentiel</th><th>Signaux</th>
        <th class="num">Last</th><th class="num">${term('RSI')}</th><th class="num">20 j</th><th class="num">${term('ATR')} / moy.</th>
        <th class="num">Cassure ↑</th><th class="num">Cassure ↓</th></tr></thead>
      <tbody>${shown.map(({ inst, r }) => `<tr class="click" data-go="#/q/${inst.id}">
        <td class="tk">${inst.id}</td>
        <td>${r.direction ? `<span class="tag ${DIR[r.direction].cls}">${r.direction}</span>` : '<span class="muted small">calme</span>'}</td>
        <td>${gauge(r.potential)} <span class="small muted">${r.potential}</span></td>
        <td class="small">${r.setups.map((s) => s.label).join(' · ') || '—'}</td>
        <td class="num b">${price(inst)}</td><td class="num">${fmt(r.stats.rsi, 0)}</td>
        <td class="num ${sign(r.stats.ret20)}">${pct(r.stats.ret20, 1)}</td><td class="num">${fmt(r.stats.atrRatio, 2)}×</td>
        <td class="num">${price(inst, r.levels.hi20)}</td><td class="num">${price(inst, r.levels.lo20)}</td></tr>`).join('')}
      </tbody>
    </table>
    ${rows.length > ok.length ? `<p class="muted small">Historique daily trop court pour : ${rows.filter((x) => !x.r.ok).map((x) => x.inst.id).join(', ')}.</p>` : ''}
  </section>

  <section class="panel">
    <header><h2>MÉTHODOLOGIE</h2></header>
    <p class="small"><b>${term('Squeeze')}</b> : largeur des Bollinger Bands parmi les 20 % les plus basses de l'année. <b>${term('Breakout')}</b> : clôture
    au-delà du plus haut / plus bas des 20 séances précédentes (bonus si plus haut / bas sur 1 an, ${term('ATR')} en hausse ou volume 1,5× la moyenne).
    <b>Excès</b> : ${term('RSI')} ≥ 72 ou ≤ 28, ou prix à plus de 3,5 ${term('ATR')} de sa SMA 50 avec un ${term('RSI')} déjà tendu (≥ 62 ou ≤ 38). <b>${term('Momentum')}</b> : variation sur 20 séances
    supérieure à 1,8 écart-type, ou ${term('ATR')} 1,5× sa moyenne de 100 séances.
    Le potentiel (0-100) additionne la force des signaux, chacune multipliée par 0,5 à 1,5 selon que le signal a bien ou mal fonctionné par le passé sur ce marché ; la direction pondère leur sens. « Amplitude 1 mois » = 1 écart-type de variation sur 20 séances,
    d'après la volatilité des 60 dernières séances. Les statistiques historiques portent sur toutes les bougies daily disponibles du marché.
    Code : <code>src/analysis/radar.js</code>.</p>
    <p class="small">Les actions du S&amp;P 500 entrent dans le radar dès que leur fiche a été ouverte (leur historique est alors chargé).</p>
    <p class="disclaimer small">Signaux statistiques produits automatiquement, à des fins éducatives. Le passé ne garantit pas l'avenir et ce n'est pas un conseil en investissement :
    teste tes idées dans le portefeuille virtuel (F4).</p>
  </section>`;

  el.querySelector('.ranges')?.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-f]');
    if (b) { filter = b.dataset.f; render(el); }
  });
}

export default { title: 'RADAR', mount: render, update: render };
