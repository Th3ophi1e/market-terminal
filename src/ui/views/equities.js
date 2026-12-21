// EQ — actions du S&P 500 (+ Anthropic et ETF) : recherche, filtre par secteur, tri, palmarès.
import { loadUniverse, stockSummary } from '../../data/stocks.js';
import { $, $$, esc, sign, fmt, pct } from '../dom.js';

const SECTORS_FR = {
  'Information Technology': 'Technologie', 'Communication Services': 'Communication', 'Consumer Discretionary': 'Consommation cyclique',
  'Consumer Staples': 'Consommation de base', 'Health Care': 'Santé', 'Financials': 'Finance', 'Industrials': 'Industrie',
  'Energy': 'Énergie', 'Materials': 'Matériaux', 'Real Estate': 'Immobilier', 'Utilities': 'Services publics', 'ETF': 'ETF (fonds indiciels)',
};
const state = { q: '', sector: '', sort: 'd1', dir: -1 };
let rows = [];
let generatedAt = null;

async function load(el) {
  const [list, sum] = await Promise.all([loadUniverse(), stockSummary(true)]);
  generatedAt = sum.generatedAt;
  rows = list.map((u) => {
    const x = sum.symbols?.[u.s];
    return { ...u, c: x?.c ?? null, d1: x?.p ? (x.c / x.p - 1) * 100 : null, y1: x?.y1 ?? null, t: x?.t ?? null };
  });
  render(el);
}

function body() {
  const q = state.q.toUpperCase();
  const list = rows
    .filter((r) => !state.sector || r.sector === state.sector)
    .filter((r) => !q || r.s.includes(q) || r.n.toUpperCase().includes(q))
    .sort((a, b) => {
      const k = state.sort;
      const va = a[k], vb = b[k];
      if (typeof va === 'string') return va.localeCompare(vb) * state.dir;
      return ((va ?? -Infinity) - (vb ?? -Infinity)) * state.dir;
    });
  return list.map((r) => `<tr class="click" data-go="#/q/${r.s}">
      <td class="tk">${esc(r.s)}</td><td>${esc(r.n)}</td><td class="muted small-s">${esc(SECTORS_FR[r.sector] || r.sector)}</td>
      <td class="num b">${r.c != null ? fmt(r.c, 2) : '—'}</td>
      <td class="num ${sign(r.d1)}">${r.d1 != null ? pct(r.d1) : '—'}</td>
      <td class="num ${sign(r.y1)}">${r.y1 != null ? pct(r.y1) : '—'}</td></tr>`).join('')
    || '<tr><td colspan="6" class="muted">Aucun titre ne correspond.</td></tr>';
}

function movers(title, list) {
  return `<section class="panel"><header><h2>${title}</h2><span class="note">dernière séance</span></header>
    <table class="grid-t compact"><tbody>${list.map((r) => `<tr class="click" data-go="#/q/${r.s}"><td class="tk">${esc(r.s)}</td>
      <td class="small-s">${esc(r.n)}</td><td class="num ${sign(r.d1)}">${pct(r.d1)}</td></tr>`).join('')}</tbody></table></section>`;
}

function render(el) {
  const priced = rows.filter((r) => r.d1 != null);
  const up = priced.filter((r) => r.d1 > 0).sort((a, b) => b.d1 - a.d1).slice(0, 8);
  const down = priced.filter((r) => r.d1 < 0).sort((a, b) => a.d1 - b.d1).slice(0, 8);
  const sectors = [...new Set(rows.map((r) => r.sector))].sort((a, b) => (SECTORS_FR[a] || a).localeCompare(SECTORS_FR[b] || b));
  const breadth = priced.length ? priced.filter((r) => r.d1 > 0).length : 0;
  const th = (k, label, num = true) => `<th class="${num ? 'num ' : ''}sort${state.sort === k ? ' on' : ''}" data-sort="${k}">${label}${state.sort === k ? (state.dir < 0 ? ' ▼' : ' ▲') : ''}</th>`;
  el.innerHTML = `
  <div class="cols">
    <div class="col main">
      <section class="panel">
        <header><h2>ACTIONS <small>S&amp;P 500 + Anthropic + ETF · ${rows.length} titres</small></h2>
          <span class="note">${generatedAt ? `Alpaca · collecte du ${new Date(generatedAt).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}</span></header>
        ${priced.length < rows.length ? `<p class="small muted">Téléchargement de l'historique en cours : ${priced.length} / ${rows.length} titres disponibles. Les autres arrivent au fil des collectes automatiques (une par heure).</p>` : ''}
        <div class="eq-filters">
          <input id="eq-q" class="search" placeholder="Rechercher un titre (ex. Apple, NVDA)…" value="${esc(state.q)}">
          <select id="eq-sector"><option value="">Tous les secteurs</option>${sectors.map((s) => `<option value="${esc(s)}" ${s === state.sector ? 'selected' : ''}>${esc(SECTORS_FR[s] || s)}</option>`).join('')}</select>
        </div>
        <div class="eq-table"><table class="grid-t compact">
          <thead><tr>${th('s', 'Ticker', false)}${th('n', 'Société', false)}${th('sector', 'Secteur', false)}${th('c', 'Dernier $')}${th('d1', 'Séance')}${th('y1', '1 an')}</tr></thead>
          <tbody id="eq-body">${body()}</tbody></table></div>
      </section>
    </div>
    <div class="col side">
      ${priced.length ? `<section class="panel"><header><h2>LARGEUR DU MARCHÉ</h2></header>
        <div class="kv"><span>En hausse</span><b class="up">${breadth}</b></div>
        <div class="kv"><span>En baisse</span><b class="down">${priced.length - breadth}</b></div>
        <div class="progress"><div style="width:${(breadth / priced.length) * 100}%"></div></div></section>` : ''}
      ${up.length ? movers('PLUS FORTES HAUSSES', up) : ''}
      ${down.length ? movers('PLUS FORTES BAISSES', down) : ''}
    </div>
  </div>`;
  $('#eq-q', el).addEventListener('input', (e) => { state.q = e.target.value; $('#eq-body', el).innerHTML = body(); });
  $('#eq-sector', el).addEventListener('change', (e) => { state.sector = e.target.value; $('#eq-body', el).innerHTML = body(); });
  $$('th[data-sort]', el).forEach((t) => t.addEventListener('click', () => {
    const k = t.dataset.sort;
    state.dir = state.sort === k ? -state.dir : (['s', 'n', 'sector'].includes(k) ? 1 : -1);
    state.sort = k;
    render(el);
  }));
}

function mount(el) {
  el.innerHTML = '<section class="panel"><p class="muted">Chargement des actions…</p></section>';
  load(el);
}

export default { title: 'EQ', mount, update: () => {} };
