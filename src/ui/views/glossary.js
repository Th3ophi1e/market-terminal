// GLOS — glossaire bilingue (terme anglais, explication française).
import { GLOSSARY } from '../../glossary.js';
import { esc } from '../dom.js';

let q = '';

function list() {
  const k = q.toLowerCase();
  return Object.entries(GLOSSARY)
    .filter(([t, d]) => !k || t.toLowerCase().includes(k) || d.toLowerCase().includes(k))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([t, d]) => `<dt>${esc(t)}</dt><dd>${esc(d)}</dd>`).join('') || '<p class="muted">Aucun résultat.</p>';
}

function mount(el) {
  el.innerHTML = `<section class="panel">
    <header><h2>GLOSSARY <small>${Object.keys(GLOSSARY).length} termes</small></h2>
      <input id="g-q" class="search" placeholder="Rechercher un terme…" value="${esc(q)}"></header>
    <p class="small muted">Les termes techniques restent en anglais (standard des salles de marché), les explications sont en français.
    Partout dans le terminal, survolez un terme <span class="term" data-term="RSI">souligné</span> pour voir sa définition.</p>
    <dl class="glossary" id="g-list">${list()}</dl>
  </section>`;
  el.querySelector('#g-q').addEventListener('input', (e) => { q = e.target.value; el.querySelector('#g-list').innerHTML = list(); });
}

export default { title: 'GLOS', mount, update() {} };
