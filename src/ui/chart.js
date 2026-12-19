// Graphiques SVG maison : aucune dépendance externe, rendu net à toutes les tailles.
import { fmt } from '../analysis/engine.js';

export function sparkline(values, w = 90, h = 22) {
  const v = values.filter((x) => Number.isFinite(x));
  if (v.length < 2) return `<svg width="${w}" height="${h}"></svg>`;
  const min = Math.min(...v), max = Math.max(...v), r = max - min || 1;
  const pts = v.map((x, i) => `${((i / (v.length - 1)) * w).toFixed(1)},${(h - 2 - ((x - min) / r) * (h - 4)).toFixed(1)}`).join(' ');
  const cls = v.at(-1) >= v[0] ? 'up' : 'down';
  return `<svg class="spark ${cls}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polyline points="${pts}"/></svg>`;
}

function niceTicks(min, max, count = 5) {
  const span = max - min || Math.abs(max) || 1;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) || 10 * mag;
  const out = [];
  for (let x = Math.ceil(min / step) * step; x <= max + 1e-12; x += step) out.push(x);
  return out;
}

function timeLabel(t, intraday, multiDay) {
  const d = new Date(t);
  const hm = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const day = d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
  return intraday ? (multiDay ? `${day} ${hm}` : hm) : day;
}

/**
 * Graphique principal avec overlays (SMA), bandes (Bollinger) et sous-panneau (RSI).
 * opts = { series:[{t,v}], overlays:[{values,cls,label}], band:{upper,lower}, sub:{values,min,max,lines,label}, digits, intraday, height }
 */
export function renderChart(el, opts) {
  const { series, overlays = [], band, sub, digits = 4, intraday = false } = opts;
  const W = el.clientWidth || 800;
  const mainH = opts.height || 300;
  const subH = sub ? 80 : 0;
  const H = mainH + subH + 22;
  const L = 6, R = 70, T = 8;
  const n = series.length;
  const multiDay = intraday && n > 1 && series[n - 1].t - series[0].t > 1.5 * 864e5;
  if (n < 2) {
    el.innerHTML = `<div class="chart-empty">Pas encore assez de données pour tracer le graphique (${n} point${n > 1 ? 's' : ''}).</div>`;
    return;
  }
  const vals = series.map((p) => p.v);
  const all = [...vals];
  overlays.forEach((o) => o.values.forEach((x) => x != null && all.push(x)));
  if (band) [...band.upper, ...band.lower].forEach((x) => x != null && all.push(x));
  let min = Math.min(...all), max = Math.max(...all);
  const pad = (max - min) * 0.06 || Math.abs(max) * 0.001 || 1;
  min -= pad; max += pad;

  const x = (i) => L + (i / (n - 1)) * (W - L - R);
  const y = (v) => T + (1 - (v - min) / (max - min)) * (mainH - T);
  const path = (arr, yf = y) => {
    let d = '', pen = false;
    arr.forEach((v, i) => {
      if (v == null) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${yf(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };

  let svg = `<svg class="chart" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
  // Grille + axe Y
  for (const tk of niceTicks(min, max, 6)) {
    svg += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(tk)}" y2="${y(tk)}"/>`;
    svg += `<text class="axis" x="${W - R + 6}" y="${y(tk) + 3}">${fmt(tk, digits)}</text>`;
  }
  // Axe X
  const xticks = Math.max(2, Math.min(7, n, Math.floor(W / 120)));
  for (let k = 0; k < xticks; k++) {
    const i = Math.round((k / (xticks - 1)) * (n - 1));
    svg += `<text class="axis" x="${x(i)}" y="${mainH + subH + 16}" text-anchor="${k === 0 ? 'start' : k === xticks - 1 ? 'end' : 'middle'}">${timeLabel(series[i].t, intraday, multiDay)}</text>`;
  }
  // Bandes de Bollinger
  if (band) {
    const up = [], lo = [];
    band.upper.forEach((v, i) => { if (v != null) { up.push(`${x(i)},${y(v)}`); lo.unshift(`${x(i)},${y(band.lower[i])}`); } });
    if (up.length) svg += `<polygon class="band" points="${up.join(' ')} ${lo.join(' ')}"/>`;
  }
  // Aire + prix
  const first = vals[0], last = vals.at(-1);
  const dir = last >= first ? 'up' : 'down';
  svg += `<path class="area ${dir}" d="${path(vals)}L${x(n - 1)},${mainH}L${x(0)},${mainH}Z"/>`;
  overlays.forEach((o) => { svg += `<path class="ov ${o.cls}" d="${path(o.values)}"/>`; });
  svg += `<path class="price ${dir}" d="${path(vals)}"/>`;
  // Dernier prix
  svg += `<line class="lastline" x1="${L}" x2="${W - R}" y1="${y(last)}" y2="${y(last)}"/>`;
  svg += `<rect class="lasttag ${dir}" x="${W - R + 1}" y="${y(last) - 8}" width="${R - 2}" height="16"/>`;
  svg += `<text class="lasttxt" x="${W - R + 6}" y="${y(last) + 4}">${fmt(last, digits)}</text>`;

  // Sous-panneau (RSI)
  if (sub) {
    const top = mainH + 6, h = subH - 8;
    const ys = (v) => top + (1 - (v - sub.min) / (sub.max - sub.min)) * h;
    svg += `<rect class="subbg" x="${L}" y="${top}" width="${W - L - R}" height="${h}"/>`;
    (sub.lines || []).forEach((lv) => {
      svg += `<line class="subline" x1="${L}" x2="${W - R}" y1="${ys(lv)}" y2="${ys(lv)}"/><text class="axis" x="${W - R + 6}" y="${ys(lv) + 3}">${lv}</text>`;
    });
    svg += `<path class="ov sub" d="${path(sub.values, ys)}"/>`;
    svg += `<text class="axis sublabel" x="${L + 4}" y="${top + 10}">${sub.label}</text>`;
  }
  // Crosshair
  svg += `<g class="xh" style="display:none"><line class="xhl" y1="${T}" y2="${mainH + subH}"/><line class="xhh" x1="${L}" x2="${W - R}"/><circle r="3"/></g>`;
  svg += `<rect class="hit" x="${L}" y="0" width="${W - L - R}" height="${mainH + subH}"/>`;
  svg += `</svg><div class="tip" style="display:none"></div>`;

  // Légende
  const legend = [`<span class="lg price ${dir}">${opts.label || 'Prix'}</span>`, ...overlays.map((o) => `<span class="lg ${o.cls}">${o.label}</span>`)];
  if (band) legend.push('<span class="lg band">Bollinger 20, 2σ</span>');
  if (opts.toolbar) {
    legend.push(`<span class="zoomtools" title="Molette ou pincement : zoom · Glisser : se déplacer · Double-clic : réinitialiser">
      <span class="muted">${opts.toolbar}</span>
      <button data-zoom="in" aria-label="Zoomer">+</button><button data-zoom="out" aria-label="Dézoomer">−</button><button data-zoom="reset" aria-label="Réinitialiser">⟲</button></span>`);
  }
  el.innerHTML = `<div class="legend">${legend.join('')}</div>` + svg;

  const svgEl = el.querySelector('svg');
  const xh = svgEl.querySelector('.xh');
  const tip = el.querySelector('.tip');
  svgEl.querySelector('.hit').addEventListener('mousemove', (e) => {
    const rect = svgEl.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const i = Math.max(0, Math.min(n - 1, Math.round(((px - L) / (W - L - R)) * (n - 1))));
    const p = series[i];
    xh.style.display = '';
    xh.querySelector('.xhl').setAttribute('x1', x(i));
    xh.querySelector('.xhl').setAttribute('x2', x(i));
    xh.querySelector('.xhh').setAttribute('y1', y(p.v));
    xh.querySelector('.xhh').setAttribute('y2', y(p.v));
    xh.querySelector('circle').setAttribute('cx', x(i));
    xh.querySelector('circle').setAttribute('cy', y(p.v));
    const d = new Date(p.t);
    let html = `<b>${d.toLocaleDateString('fr-FR')}${intraday ? ' ' + d.toLocaleTimeString('fr-FR') : ''}</b><br>Prix ${fmt(p.v, digits)}`;
    overlays.forEach((o) => { if (o.values[i] != null) html += `<br>${o.label} ${fmt(o.values[i], digits)}`; });
    if (sub && sub.values[i] != null) html += `<br>${sub.label} ${fmt(sub.values[i], 1)}`;
    tip.innerHTML = html;
    tip.style.display = '';
    const left = (x(i) / W) * rect.width;
    tip.style.left = (left > rect.width / 2 ? left - tip.offsetWidth - 12 : left + 12) + 'px';
    tip.style.top = '28px';
  });
  svgEl.querySelector('.hit').addEventListener('mouseleave', () => { xh.style.display = 'none'; tip.style.display = 'none'; });
}

/**
 * Graphique zoomable : mêmes options que renderChart, mais avec les séries COMPLÈTES
 * (`series`, `overlays[].values`, `band`, `sub.values` de même longueur), plus :
 *   initial : nombre de points affichés au départ (les plus récents)
 *   zoomKey : identifie la vue ; tant qu'il ne change pas, le zoom est conservé
 *             (y compris quand de nouveaux points arrivent : la vue suit le bord droit).
 * Molette / pincement = zoom autour du curseur, glisser = déplacement,
 * double-clic ou ⟲ = retour à la vue de départ.
 */
export function zoomableChart(el, opts) {
  const total = opts.series.length;
  const initial = Math.min(total, opts.initial || total);
  let z = el._zoom;
  if (!z || z.key !== opts.zoomKey) z = el._zoom = { key: opts.zoomKey, size: initial, endOff: 0, touched: false };
  z.initial = initial;
  if (!z.touched) { z.size = initial; z.endOff = 0; } // les données peuvent arriver en plusieurs fois
  el._zoomCtx = { opts, total };
  if (!el._zoomWired) wireZoom(el);
  drawZoom(el);
}

const PLOT_L = 6, PLOT_R = 70; // marges de renderChart (axe des prix à droite)

function drawZoom(el) {
  const z = el._zoom, { opts, total } = el._zoomCtx;
  const minSize = Math.min(total, 15);
  z.size = Math.max(minSize, Math.min(total, z.size)); // pas d'arrondi ici : les petits gestes s'accumulent
  z.endOff = Math.max(0, Math.min(total - z.size, z.endOff));
  const size = Math.round(z.size);
  const end = Math.min(total, Math.round(total - z.endOff)), start = Math.max(0, end - size);
  const sl = (a) => a.slice(start, end);
  const zoomed = z.touched && (size !== z.initial || Math.round(z.endOff) !== 0);
  renderChart(el, {
    ...opts,
    series: sl(opts.series),
    overlays: (opts.overlays || []).map((o) => ({ ...o, values: sl(o.values) })),
    band: opts.band && { upper: sl(opts.band.upper), lower: sl(opts.band.lower) },
    sub: opts.sub && { ...opts.sub, values: sl(opts.sub.values) },
    toolbar: zoomed ? `${end - start} pts` : 'Molette / pincer : zoom · Glisser : déplacer · Double-clic : revenir',
  });
}

function wireZoom(el) {
  el._zoomWired = true;
  let frame = 0;
  const redraw = () => { el._zoom.touched = true; if (!frame) frame = requestAnimationFrame(() => { frame = 0; drawZoom(el); }); };
  const plot = () => {
    const svg = el.querySelector('svg.chart');
    if (!svg) return null;
    const r = svg.getBoundingClientRect();
    return { left: r.left + PLOT_L, width: Math.max(1, r.width - PLOT_L - PLOT_R), top: r.top, bottom: r.bottom };
  };
  // Zoom autour d'une position (0 = bord gauche, 1 = bord droit), facteur > 1 = dézoom.
  const zoomAt = (frac, factor) => {
    const z = el._zoom, { total } = el._zoomCtx;
    const end = total - z.endOff, start = end - z.size;
    const anchor = start + frac * z.size;
    const size = Math.max(Math.min(total, 15), Math.min(total, z.size * factor));
    const newStart = anchor - frac * size;
    z.size = size;
    z.endOff = total - (newStart + size);
    redraw();
  };

  el.addEventListener('wheel', (e) => {
    const p = plot();
    if (!p || e.clientY < p.top || e.clientY > p.bottom) return;
    e.preventDefault();
    const z = el._zoom;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { // glissement horizontal du trackpad = déplacement
      z.endOff -= (e.deltaX / p.width) * z.size;
      return redraw();
    }
    const frac = Math.max(0, Math.min(1, (e.clientX - p.left) / p.width));
    zoomAt(frac, Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
  }, { passive: false });

  // Pincement sur trackpad dans Safari (événements « gesture », propres à WebKit)
  let gesture = null;
  el.addEventListener('gesturestart', (e) => {
    const p = plot();
    if (!p) return;
    e.preventDefault();
    gesture = { size: el._zoom.size, frac: Math.max(0, Math.min(1, (e.clientX - p.left) / p.width)) };
  });
  el.addEventListener('gesturechange', (e) => {
    if (!gesture) return;
    e.preventDefault();
    const target = gesture.size / Math.max(0.05, e.scale);
    zoomAt(gesture.frac, target / el._zoom.size);
  });
  el.addEventListener('gestureend', (e) => { if (gesture) { e.preventDefault(); gesture = null; } });

  let drag = null;
  el.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.hit') || e.button !== 0) return;
    drag = { x: e.clientX, endOff: el._zoom.endOff, id: e.pointerId };
    el.setPointerCapture(e.pointerId);
    el.classList.add('dragging');
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const p = plot();
    if (!p) return;
    el._zoom.endOff = drag.endOff + ((e.clientX - drag.x) / p.width) * el._zoom.size;
    redraw();
  });
  const stop = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    el.classList.remove('dragging');
  };
  el.addEventListener('pointerup', stop);
  el.addEventListener('pointercancel', stop);

  const reset = () => { el._zoom.size = el._zoom.initial; el._zoom.endOff = 0; redraw(); el._zoom.touched = false; };
  el.addEventListener('dblclick', (e) => { if (e.target.closest('svg')) reset(); });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-zoom]');
    if (!b) return;
    if (b.dataset.zoom === 'reset') reset();
    else zoomAt(1, b.dataset.zoom === 'in' ? 0.7 : 1 / 0.7); // ancré sur les données les plus récentes
  });
}
