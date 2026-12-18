// HELP — commandes, raccourcis, sources de données.
import { allInstruments, schedule } from '../../data/market.js';
import { BRAND, REFRESH } from '../../config.js';
import { esc, ago } from '../dom.js';

function render(el) {
  const groups = {};
  allInstruments().forEach((i) => { (groups[i.group] ||= []).push(i); });
  el.innerHTML = `
  <div class="cols">
    <div class="col main">
      <section class="panel">
        <header><h2>COMMANDES</h2></header>
        <p class="small">Tapez une commande dans la barre du haut puis <b>Entrée</b> (ou cliquez dessus avec <b>/</b>).</p>
        <table class="grid-t compact"><tbody>
          <tr><td class="tk">EURUSD, XAUUSD…</td><td>Ouvre la fiche d'un instrument (graphique, analyse, ordre)</td></tr>
          <tr><td class="tk">MON</td><td>Monitor : vue d'ensemble + Market Brief</td></tr>
          <tr><td class="tk">SIG</td><td>Signal Scanner : toutes les analyses automatiques</td></tr>
          <tr><td class="tk">PF</td><td>Portfolio fictif</td></tr>
          <tr><td class="tk">BUY EURUSD 10000</td><td>Achète 10 000 unités (ordre rapide). <b>SELL</b> pour vendre / shorter</td></tr>
          <tr><td class="tk">GLOS</td><td>Glossaire</td></tr>
          <tr><td class="tk">REFRESH</td><td>Force l'actualisation des données</td></tr>
          <tr><td class="tk">HELP</td><td>Cette page</td></tr>
        </tbody></table>
        <p class="small muted">Raccourcis : <b>/</b> focus commande · <b>F1</b> HELP · <b>F2</b> MON · <b>F3</b> SIG · <b>F4</b> PF · <b>F5</b> GLOS · <b>Échap</b> quitte la commande.</p>
      </section>
      <section class="panel">
        <header><h2>UNIVERS</h2></header>
        ${Object.entries(groups).map(([g, l]) => `<p class="small"><b>${esc(g)}</b> : ${l.map((i) => `<a href="#/q/${i.id}">${i.id}</a>`).join(' · ')}</p>`).join('')}
      </section>
    </div>
    <div class="col side">
      <section class="panel">
        <header><h2>DATA SOURCES</h2></header>
        <div class="kv"><span>Forex</span><b>BCE via Frankfurter</b></div>
        <div class="kv"><span>Fréquence</span><b>${REFRESH.fx / 3600000} h (publication quotidienne)</b></div>
        <div class="kv"><span>Dernière requête</span><b>${ago(schedule.fx.last)}</b></div>
        <div class="kv"><span>Métaux (spot)</span><b>gold-api.com</b></div>
        <div class="kv"><span>Fréquence</span><b>${REFRESH.metals / 1000} s</b></div>
        <div class="kv"><span>Dernière requête</span><b>${ago(schedule.metals.last)}</b></div>
        <div class="kv"><span>Matières premières</span><b>Yahoo Finance (futures)</b></div>
        <div class="kv"><span>Fréquence</span><b>1 h en semaine</b></div>
        <div class="kv"><span>Données générées</span><b>il y a ${ago(schedule.history.generatedAt)}</b></div>
        <p class="small muted">Sources gratuites et sans clé. Les taux BCE sont des taux de référence quotidiens, pas des cotations temps réel.
        L'historique des matières premières (2 ans, quotidien) est collecté toutes les heures par GitHub Actions
        (<code>scripts/fetch_history.py</code>). Pour les métaux, il est ramené au niveau du prix spot.</p>
      </section>
      <section class="panel">
        <header><h2>À PROPOS</h2></header>
        <p class="small">${BRAND.name} v${BRAND.version} — terminal d'analyse des marchés. Nom et identité visuelle provisoires.</p>
        <p class="disclaimer small">Outil éducatif. Aucune information ici ne constitue un conseil en investissement.</p>
      </section>
    </div>
  </div>`;
}

export default { title: 'HELP', mount: render, update: render };
