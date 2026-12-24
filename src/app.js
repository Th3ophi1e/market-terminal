// Point d'entrée : routeur, barre de commande, horloges, barre d'état, info-bulles.
import { BRAND } from './config.js';
import { startMarket, subscribe, hasInstrument as hasLoaded, schedule, refreshNow, allInstruments, ensureStock } from './data/market.js';
import { loadUniverse, stockInfo, universeList } from './data/stocks.js';
import { portfolio } from './portfolio/portfolio.js';
import { onPortfolio, placeOrder, checkOrders } from './portfolio/portfolio.js';
import { GLOSSARY } from './glossary.js';
import { $, esc, toast, fmt, ago } from './ui/dom.js';
import monitor from './ui/views/monitor.js';
import instrument from './ui/views/instrument.js';
import signals from './ui/views/signals.js';
import portfolioView from './ui/views/portfolio.js';
import glossary from './ui/views/glossary.js';
import help from './ui/views/help.js';
import equities from './ui/views/equities.js';
import radarView from './ui/views/radar.js';

const hasInstrument = (id) => hasLoaded(id) || !!stockInfo(id);

const ROUTES = { '': monitor, mon: monitor, q: instrument, sig: signals, pf: portfolioView, glos: glossary, help, eq: equities, radar: radarView };
const view = $('#view');
let active = null;

// ── Routeur (hash) ────────────────────────────────────────────
function route() {
  const [name = '', ...params] = location.hash.replace(/^#\/?/, '').split('/');
  const v = ROUTES[name.toLowerCase()] || monitor;
  active?.unmount?.();
  active = v;
  v.mount(view, params.map(decodeURIComponent));
  document.querySelectorAll('.fkeys a').forEach((a) => a.classList.toggle('on', a.dataset.v === v.title));
  $('#crumb').textContent = v === instrument ? `${params[0]?.toUpperCase()} <DES>` : `<${v.title}>`;
  document.title = `${v === instrument ? params[0]?.toUpperCase() + ' · ' : ''}${BRAND.name}`;
  window.scrollTo(0, 0);
}

const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };

// Navigation par clic sur les lignes [data-go]
document.addEventListener('click', (e) => {
  if (e.target.closest('button, a, input, select')) return;
  const el = e.target.closest('[data-go]');
  if (el) go(el.dataset.go);
});

// ── Barre de commande ─────────────────────────────────────────
const cmd = $('#cmd');
const suggest = $('#suggest');
const COMMANDS = { MON: '#/', SIG: '#/sig', PF: '#/pf', GLOS: '#/glos', HELP: '#/help', HOME: '#/', EQ: '#/eq', RADAR: '#/radar', RAD: '#/radar' };

function runCommand(raw) {
  const parts = raw.trim().toUpperCase().replace(/<GO>$/, '').trim().split(/\s+/);
  const [c, a, b] = parts;
  if (!c) return;
  if (COMMANDS[c]) return go(COMMANDS[c]);
  if (c === 'REFRESH') { refreshNow(); return toast('Actualisation en cours…'); }
  if ((c === 'BUY' || c === 'SELL') && a) {
    if (!hasLoaded(a)) return toast(hasInstrument(a) ? `Ouvrez d'abord la fiche de ${a}` : `Instrument inconnu : ${a}`, 'err');
    try {
      const t = placeOrder(a, c, parseFloat(b || '1'));
      return toast(`Exécuté : ${t.side} ${fmt(t.qty, 2)} ${t.id} @ ${fmt(t.price, 4)}`, 'ok');
    } catch (e) { return toast(e.message, 'err'); }
  }
  const id = c.replace('/', '');
  if (hasInstrument(id)) return go('#/q/' + id);
  toast(`Commande inconnue : ${c}. Tapez HELP.`, 'err');
}

function renderSuggest() {
  const q = cmd.value.trim().toUpperCase();
  if (!q) { suggest.hidden = true; return; }
  const items = [
    ...Object.keys(COMMANDS).filter((k) => k !== 'HOME').map((k) => ({ k, d: { MON: 'Monitor', SIG: 'Signal Scanner', PF: 'Portfolio', GLOS: 'Glossary', HELP: 'Aide', EQ: 'Actions du S&P 500' }[k] })),
    ...allInstruments().map((i) => ({ k: i.id, d: i.name })),
    ...universeList().filter((u) => !hasLoaded(u.s)).map((u) => ({ k: u.s, d: u.n })),
  ].filter((x) => x.k.startsWith(q) || x.d.toUpperCase().includes(q)).slice(0, 8);
  suggest.innerHTML = items.map((x, i) => `<div class="${i === 0 ? 'on' : ''}" data-k="${x.k}"><b>${x.k}</b> <span>${esc(x.d)}</span></div>`).join('');
  suggest.hidden = !items.length;
}

cmd.addEventListener('input', renderSuggest);
cmd.addEventListener('keydown', (e) => {
  const items = [...suggest.querySelectorAll('div')];
  const idx = items.findIndex((x) => x.classList.contains('on'));
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (!items.length) return;
    const n = (idx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items.forEach((x, i) => x.classList.toggle('on', i === n));
  } else if (e.key === 'Enter') {
    const typed = cmd.value.trim();
    const pick = !suggest.hidden && items[idx] && !/\s/.test(typed) ? items[idx].dataset.k : typed;
    runCommand(pick);
    cmd.value = '';
    suggest.hidden = true;
    cmd.blur();
  } else if (e.key === 'Escape') {
    cmd.value = '';
    suggest.hidden = true;
    cmd.blur();
  }
});
suggest.addEventListener('mousedown', (e) => {
  const d = e.target.closest('[data-k]');
  if (d) { e.preventDefault(); runCommand(d.dataset.k); cmd.value = ''; suggest.hidden = true; cmd.blur(); }
});
cmd.addEventListener('blur', () => setTimeout(() => { suggest.hidden = true; }, 100));

// Raccourcis clavier
const FKEYS = { F1: '#/help', F2: '#/', F3: '#/sig', F4: '#/pf', F5: '#/glos', F6: '#/eq', F7: '#/radar' };
document.addEventListener('keydown', (e) => {
  if (FKEYS[e.key]) { e.preventDefault(); go(FKEYS[e.key]); return; }
  const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName);
  if (e.key === '/' && !typing) { e.preventDefault(); cmd.focus(); }
});

// ── Info-bulles du glossaire ──────────────────────────────────
const tip = $('#termtip');
document.addEventListener('mouseover', (e) => {
  const t = e.target.closest('.term');
  if (!t) { tip.hidden = true; return; }
  const key = t.dataset.term;
  tip.innerHTML = `<b>${esc(key)}</b><br>${esc(GLOSSARY[key] || '')}`;
  tip.hidden = false;
  const r = t.getBoundingClientRect();
  const left = Math.min(r.left, window.innerWidth - 340);
  tip.style.left = Math.max(8, left) + 'px';
  tip.style.top = (r.bottom + 6 + tip.offsetHeight > window.innerHeight ? r.top - tip.offsetHeight - 6 : r.bottom + 6) + 'px';
});

// ── Horloges et barre d'état ──────────────────────────────────
function clocks() {
  const now = new Date();
  const f = (tz) => now.toLocaleTimeString('fr-FR', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  $('#clocks').innerHTML = `<span>PAR ${f('Europe/Paris')}</span><span>LDN ${f('Europe/London')}</span><span>NYC ${f('America/New_York')}</span><span>TYO ${f('Asia/Tokyo')}</span>`;
  const left = (t) => { const s = Math.max(0, Math.round((t - Date.now()) / 1000)); return s >= 60 ? `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}` : `${s}s`; };
  const st = (name, s) => `<span class="${s.error ? 'down' : 'up'}">●</span> ${name} ${s.last ? 'maj ' + ago(s.last) : 'connexion…'}${s.next ? ' · next ' + left(s.next) : ''}${s.error ? ' · ' + esc(s.error) : ''}`;
  $('#status').innerHTML = `${st('FX', schedule.fx)} <span class="sep">│</span> ${st('METALS', schedule.metals)} <span class="sep">│</span> ${st('COMMOD', schedule.history)}`;
}

// ── Démarrage ─────────────────────────────────────────────────
$('#brand').innerHTML = `${BRAND.name}<small>${BRAND.tagline}</small>`;
window.addEventListener('hashchange', route);
let resizeTimer;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => active?.resize?.(), 150); });
subscribe(() => {
  // Ordres en attente, take profit et stop loss : vérifiés à chaque nouveau prix.
  for (const ev of checkOrders()) toast(ev.text, ev.ok ? 'ok' : 'err');
  active?.update(view);
});
onPortfolio(() => active?.update(view));
setInterval(clocks, 1000);
clocks();
route();
startMarket();
// Liste des actions, puis chargement de celles qui sont en portefeuille ou en ordre (pour leur valorisation).
loadUniverse().then(() => {
  const ids = new Set([...Object.keys(portfolio().positions), ...portfolio().orders.map((o) => o.id)]);
  ids.forEach((id) => { if (!hasLoaded(id) && stockInfo(id)) ensureStock(id); });
  if (active === instrument) route(); // fiche d'une action ouverte directement par son adresse
});

