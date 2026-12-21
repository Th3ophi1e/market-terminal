// Outils de dessin du graphique : ligne de tendance, ligne horizontale, retracement de Fibonacci,
// rectangle de zone, et règle de mesure. Les dessins sont tracés en SVG par-dessus le graphique,
// ancrés sur (date, prix) : ils suivent le zoom, le déplacement et le changement d'intervalle.
// Ils sont enregistrés dans le navigateur, séparément pour chaque instrument.
import { storage } from '../data/storage.js';
import { fmt } from '../analysis/engine.js';

export const TOOLS = [
  ['trend', '╱', 'Ligne de tendance : cliquer-glisser d\'un point à un autre'],
  ['hline', '─', 'Ligne de prix horizontale (support / résistance) : un clic'],
  ['fib', 'Fib', 'Retracement de Fibonacci : glisser d\'un creux à un sommet (ou l\'inverse)'],
  ['rect', '▭', 'Rectangle : délimiter une zone'],
  ['measure', '⇕', 'Règle : variation en %, durée et nombre de bougies entre deux points'],
];
const FIB = [[0, '#8b95a7'], [0.236, '#f06a6a'], [0.382, '#f0b44c'], [0.5, '#34c38f'], [0.618, '#4cc9d6'], [0.786, '#5b8def'], [1, '#8b95a7']];
const NS = 'http://www.w3.org/2000/svg';

export class Drawings {
  constructor(tc) {
    this.tc = tc;
    this.tool = null;
    this.pending = null;   // { a, b, x0, y0 } tracé en cours
    this.measure = null;   // { a, b } mesure affichée (non enregistrée)
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.classList.add('tv-draw');
    tc.host.appendChild(this.svg);
    this.wire();
  }

  key() { return `chart.draw.${this.tc.inst?.id}`; }

  list() {
    const id = this.tc.inst?.id;
    let list = storage.get(this.key(), null);
    if (list == null) {
      // Reprise des lignes de prix de la version précédente.
      list = storage.get(`chart.lines.${id}`, []).map((p) => ({ type: 'hline', p }));
      storage.remove(`chart.lines.${id}`);
      storage.set(this.key(), list);
    }
    return list;
  }

  save(list) { storage.set(this.key(), list); this.sig = null; }
  undo() { const l = this.list(); l.pop(); this.save(l); }
  clear() { this.save([]); this.measure = null; }

  setTool(tool) {
    this.tool = this.tool === tool ? null : tool;
    this.pending = null;
    if (tool === 'measure') this.measure = null;
    this.svg.classList.toggle('active', !!this.tool);
    this.sig = null;
    this.tc.syncToolbar();
  }

  attach(chart, main) {
    this.chart = chart;
    this.main = main;
    this.sig = null;
    cancelAnimationFrame(this.raf);
    const loop = () => { this.render(); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }

  detach() { cancelAnimationFrame(this.raf); this.chart = null; this.main = null; }

  // ── Conversions (date en secondes « graphique », prix) ↔ pixels ──
  step() {
    const t = this.tc.times;
    const d = [];
    for (let i = Math.max(1, t.length - 21); i < t.length; i++) d.push(t[i] - t[i - 1]);
    d.sort((a, b) => a - b);
    return d[d.length >> 1] || 60;
  }

  timeToLogical(time) {
    const t = this.tc.times;
    const n = t.length;
    if (!n) return null;
    if (time <= t[0]) return (time - t[0]) / this.step();
    if (time >= t[n - 1]) return n - 1 + (time - t[n - 1]) / this.step();
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t[m] <= time) lo = m; else hi = m; }
    return lo + (time - t[lo]) / (t[hi] - t[lo]);
  }

  logicalToTime(l) {
    const t = this.tc.times;
    const n = t.length;
    if (l <= 0) return t[0] + l * this.step();
    if (l >= n - 1) return t[n - 1] + (l - n + 1) * this.step();
    const i = Math.floor(l);
    return t[i] + (l - i) * (t[i + 1] - t[i]);
  }

  x(time) {
    const l = this.timeToLogical(time);
    return l == null ? null : this.chart.timeScale().logicalToCoordinate(l);
  }
  y(price) { return this.main.priceToCoordinate(price); }

  point(e) {
    const r = this.svg.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const l = this.chart.timeScale().coordinateToLogical(x);
    const p = this.main.coordinateToPrice(y);
    if (l == null || p == null) return null;
    return { t: this.logicalToTime(l), p, x, y };
  }

  // ── Souris ──
  wire() {
    const s = this.svg;
    s.addEventListener('pointerdown', (e) => {
      if (!this.tool || e.button !== 0) return;
      const pt = this.point(e);
      if (!pt) return;
      e.preventDefault();
      e.stopPropagation();
      s.setPointerCapture(e.pointerId);
      if (this.tool === 'hline') { this.add({ type: 'hline', p: pt.p }); return; }
      if (this.pending) { this.pending.b = pt; this.finish(); return; }
      this.pending = { a: pt, b: pt, x0: pt.x, y0: pt.y };
      this.sig = null;
    });
    s.addEventListener('pointermove', (e) => {
      if (!this.pending) return;
      const pt = this.point(e);
      if (pt) { this.pending.b = pt; this.sig = null; }
    });
    s.addEventListener('pointerup', (e) => {
      if (!this.pending) return;
      const pt = this.point(e) || this.pending.b;
      // Glisser = tracé terminé ; simple clic = attendre le second clic.
      if (Math.hypot(pt.x - this.pending.x0, pt.y - this.pending.y0) > 6) { this.pending.b = pt; this.finish(); }
    });
    // Double-clic sur un dessin : le supprimer.
    s.addEventListener('dblclick', (e) => {
      const g = e.target.closest('[data-i]');
      if (!g) return;
      e.stopPropagation();
      const l = this.list();
      l.splice(+g.dataset.i, 1);
      this.save(l);
    });
    this.onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (this.tool || this.pending) { this.pending = null; this.tool = null; this.svg.classList.remove('active'); this.tc.syncToolbar(); }
      this.measure = null;
      this.sig = null;
    };
    document.addEventListener('keydown', this.onKey);
    // Un clic sur le graphique (sans outil) efface la mesure affichée.
    this.tc.host.addEventListener('pointerdown', () => { if (!this.tool && this.measure) { this.measure = null; this.sig = null; } });
  }

  finish() {
    const { a, b } = this.pending;
    const d = { type: this.tool, a: { t: a.t, p: a.p }, b: { t: b.t, p: b.p } };
    this.pending = null;
    if (this.tool === 'measure') {
      this.measure = d;
      this.tool = null;
      this.svg.classList.remove('active');
      this.tc.syncToolbar();
      this.sig = null;
    } else this.add(d);
  }

  add(d) {
    const l = this.list();
    l.push(d);
    this.save(l);
    this.tool = null;
    this.svg.classList.remove('active');
    this.tc.syncToolbar();
  }

  // ── Rendu ──
  render() {
    if (!this.chart || !this.main || !this.tc.times?.length) return;
    const ts = this.chart.timeScale();
    const range = ts.getVisibleLogicalRange();
    const w = ts.width();
    const h = this.chart.panes()[0]?.getHeight() ?? this.tc.host.clientHeight;
    const sig = [range?.from, range?.to, w, h, this.y(this.tc.times.length ? this.tc.barsShown.at(-1).c : 0), this.tc.inst?.id].join('|');
    if (sig === this.sig) return;
    this.sig = sig;
    const digits = this.tc.inst.digits;
    const parts = [`<defs><clipPath id="tvclip"><rect x="0" y="0" width="${w}" height="${h}"/></clipPath></defs><g clip-path="url(#tvclip)">`];
    const items = this.list().map((d, i) => [d, i]);
    if (this.pending) items.push([{ type: this.tool, a: this.pending.a, b: this.pending.b }, -1]);
    if (this.measure) items.push([this.measure, -1]);
    for (const [d, i] of items) {
      const g = (inner) => `<g class="dw" ${i >= 0 ? `data-i="${i}"` : ''}>${inner}</g>`;
      if (d.type === 'hline') {
        const y = this.y(d.p);
        if (y == null) continue;
        parts.push(g(`<line class="hit" x1="0" x2="${w}" y1="${y}" y2="${y}"/><line x1="0" x2="${w}" y1="${y}" y2="${y}" stroke="#f0b44c" stroke-dasharray="6 4"/>
          <text x="${w - 6}" y="${y - 5}" text-anchor="end" fill="#f0b44c">${fmt(d.p, digits)}</text>`));
        continue;
      }
      const xa = this.x(d.a.t), xb = this.x(d.b.t), ya = this.y(d.a.p), yb = this.y(d.b.p);
      if ([xa, xb, ya, yb].some((v) => v == null)) continue;
      if (d.type === 'trend') {
        parts.push(g(`<line class="hit" x1="${xa}" y1="${ya}" x2="${xb}" y2="${yb}"/><line x1="${xa}" y1="${ya}" x2="${xb}" y2="${yb}" stroke="#5b8def" stroke-width="2"/>
          <circle cx="${xa}" cy="${ya}" r="3" fill="#5b8def"/><circle cx="${xb}" cy="${yb}" r="3" fill="#5b8def"/>`));
      } else if (d.type === 'rect') {
        const x0 = Math.min(xa, xb), y0 = Math.min(ya, yb);
        parts.push(g(`<rect class="hit-fill" x="${x0}" y="${y0}" width="${Math.abs(xb - xa)}" height="${Math.abs(yb - ya)}" fill="rgba(91,141,239,0.12)" stroke="#5b8def"/>`));
      } else if (d.type === 'fib') {
        const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb);
        let s = `<line class="hit" x1="${xa}" y1="${ya}" x2="${xb}" y2="${yb}"/><line x1="${xa}" y1="${ya}" x2="${xb}" y2="${yb}" stroke="#8b95a7" stroke-dasharray="3 3"/>`;
        let prevY = null;
        for (const [lv, color] of FIB) {
          const price = d.b.p - (d.b.p - d.a.p) * lv;
          const y = this.y(price);
          if (y == null) continue;
          if (prevY != null) s += `<rect x="${x0}" y="${Math.min(y, prevY)}" width="${x1 - x0}" height="${Math.abs(y - prevY)}" fill="${color}" opacity="0.07"/>`;
          s += `<line class="hit" x1="${x0}" x2="${x1}" y1="${y}" y2="${y}"/><line x1="${x0}" x2="${x1}" y1="${y}" y2="${y}" stroke="${color}"/>
            <text x="${x0 + 4}" y="${y - 4}" fill="${color}">${lv} (${fmt(price, digits)})</text>`;
          prevY = y;
        }
        parts.push(g(s));
      } else if (d.type === 'measure') {
        const diff = d.b.p - d.a.p;
        const pct = (diff / d.a.p) * 100;
        const bars = Math.round(this.timeToLogical(d.b.t) - this.timeToLogical(d.a.t));
        const color = diff >= 0 ? '52,195,143' : '240,106,106';
        const x0 = Math.min(xa, xb), y0 = Math.min(ya, yb);
        const label = `${diff >= 0 ? '+' : ''}${fmt(diff, digits)} (${diff >= 0 ? '+' : ''}${fmt(pct, 2)} %) · ${bars} bougies · ${duration(Math.abs(d.b.t - d.a.t))}`;
        const lx = (xa + xb) / 2, ly = diff >= 0 ? y0 - 10 : y0 + Math.abs(yb - ya) + 20;
        parts.push(g(`<rect x="${x0}" y="${y0}" width="${Math.abs(xb - xa)}" height="${Math.abs(yb - ya)}" fill="rgba(${color},0.15)" stroke="rgb(${color})"/>
          <line x1="${xa}" y1="${ya}" x2="${xb}" y2="${yb}" stroke="rgb(${color})" stroke-dasharray="4 3"/>
          <rect x="${lx - label.length * 3.6 - 10}" y="${ly - 14}" width="${label.length * 7.2 + 20}" height="20" rx="5" fill="rgb(${color})"/>
          <text x="${lx}" y="${ly}" text-anchor="middle" fill="#0e1117" font-weight="600">${label}</text>`));
      }
    }
    parts.push('</g>');
    this.svg.setAttribute('width', this.tc.host.clientWidth);
    this.svg.setAttribute('height', this.tc.host.clientHeight);
    this.svg.innerHTML = parts.join('');
  }

  destroy() {
    this.detach();
    document.removeEventListener('keydown', this.onKey);
  }
}

function duration(s) {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.round((s % 3600) / 60);
  if (d >= 3) return `${d} j`;
  if (d) return `${d} j ${h} h`;
  if (h) return `${h} h ${m ? m + ' min' : ''}`.trim();
  return `${m} min`;
}
