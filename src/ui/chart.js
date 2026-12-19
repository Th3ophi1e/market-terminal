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
