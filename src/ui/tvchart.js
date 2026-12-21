// Graphique de trading en bougies japonaises, construit sur Lightweight Charts
// (librairie open source, licence Apache 2.0 : https://github.com/tradingview/lightweight-charts).
// Zoom à la molette ou au pincement, déplacement à la souris, échelles réglables à la souris,
// intervalles minute à quotidien, indicateurs, volumes, lignes de prix et plein écran.
import { sma, bollinger, rsi } from '../analysis/indicators.js';
import { minuteBars } from '../data/minute.js';
import { storage } from '../data/storage.js';
import { fmt } from '../analysis/engine.js';
import { esc } from './dom.js';
import { Drawings, TOOLS } from './drawings.js';

const LIB = 'https://cdn.jsdelivr.net/npm/lightweight-charts@5.4.0/dist/lightweight-charts.standalone.production.mjs';
let libP = null;
const lib = () => (libP ??= import(LIB));

// [libellé, minutes par bougie, jours chargés]
const INTRADAY = [['1m', 1, 3], ['5m', 5, 12], ['15m', 15, 35], ['1h', 60, 120], ['4h', 240, 540]];
// Raccourcis de période : [libellé, jours, intervalle conseillé quand la minute existe]
const PERIODS = [['1J', 1, '1m'], ['5J', 5, '5m'], ['1M', 30, '1h'], ['3M', 91, '4h'], ['6M', 182, 'D'], ['YTD', 'ytd', 'D'], ['1A', 365, 'D'], ['Tout', Infinity, 'D']];
const INDICATORS = [['sma20', 'SMA 20'], ['sma50', 'SMA 50'], ['sma200', 'SMA 200'], ['boll', 'Bollinger 20, 2σ'], ['vol', 'Volume'], ['rsi', 'RSI 14']];
const PREFS_KEY = 'chart.prefs';

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const prefs = () => ({ type: 'candles', ind: { sma20: true, sma50: true, sma200: false, boll: false, vol: true, rsi: true }, ...storage.get(PREFS_KEY, {}) });
// Lightweight Charts affiche l'heure UTC : on décale pour afficher l'heure locale.
const toTime = (ms) => Math.floor(ms / 1000) - new Date(ms).getTimezoneOffset() * 60;

export class TradingChart {
  constructor(root) {
    this.root = root;
    this.inst = null;
    this.minute = null;     // entrée du catalogue minute, ou null
    this.interval = 'D';
    this.bars = [];
    this.loadedAt = 0;
    this.token = 0;
    this.prefs = prefs();
    this.root.innerHTML = `
      <div class="tv-toolbar">
        <div class="tv-seg" data-role="iv"></div>
        <span class="tv-div"></span>
        <div class="tv-seg" data-role="type">
          <button data-type="candles" title="Bougies japonaises">Bougies</button><button data-type="line" title="Ligne de clôture">Ligne</button>
        </div>
        <span class="tv-div"></span>
        <div class="tv-menu">
          <button data-role="ind-btn">Indicateurs ▾</button>
          <div class="tv-pop" hidden>${INDICATORS.map(([k, l]) => `<label><input type="checkbox" data-ind="${k}"> ${l}</label>`).join('')}</div>
        </div>
        <span class="tv-div"></span>
        <div class="tv-seg tv-drawtools">${TOOLS.map(([k, icon, title]) => `<button data-draw="${k}" title="${title}">${icon}</button>`).join('')}
          <button data-tool="undo" title="Annuler le dernier dessin">↶</button>
          <button data-tool="clear" title="Effacer tous les dessins de cet instrument (double-clic sur un dessin : le supprimer seul)">🗑</button>
        </div>
        <div class="tv-tools">
          <button data-tool="fit" title="Recentrer sur les dernières bougies">⟲</button>
          <button data-tool="full" title="Plein écran">⤢</button>
        </div>
      </div>
      <div class="tv-host"><div class="tv-legend"></div><div class="tv-msg" hidden></div></div>
      <div class="tv-footer">
        <div class="tv-seg" data-role="periods">${PERIODS.map(([k]) => `<button data-period="${k}">${k}</button>`).join('')}</div>
        <span class="tv-note"></span>
      </div>`;
    this.host = root.querySelector('.tv-host');
    this.legend = root.querySelector('.tv-legend');
    this.msg = root.querySelector('.tv-msg');
    this.draw = new Drawings(this);
    this.tradeLines = [];
    this.wire();
    this.syncToolbar();
  }

  wire() {
    const r = this.root;
    r.querySelector('[data-role="iv"]').addEventListener('click', (e) => {
      const b = e.target.closest('[data-iv]');
      if (b) this.setInterval(b.dataset.iv);
    });
    r.querySelector('[data-role="type"]').addEventListener('click', (e) => {
      const b = e.target.closest('[data-type]');
      if (!b) return;
      this.prefs.type = b.dataset.type;
      this.savePrefs();
      this.rebuild(true);
    });
    const pop = r.querySelector('.tv-pop');
    r.querySelector('[data-role="ind-btn"]').addEventListener('click', (e) => { e.stopPropagation(); pop.hidden = !pop.hidden; });
    document.addEventListener('click', (e) => { if (!e.target.closest('.tv-menu')) pop.hidden = true; });
    pop.addEventListener('change', (e) => {
      const k = e.target.dataset.ind;
      this.prefs.ind[k] = e.target.checked;
      this.savePrefs();
      this.rebuild(true);
    });
    r.querySelector('.tv-drawtools').addEventListener('click', (e) => {
      const b = e.target.closest('[data-draw]');
      if (b) this.draw.setTool(b.dataset.draw);
    });
    r.querySelector('.tv-toolbar').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tool]');
      if (!b) return;
      const t = b.dataset.tool;
      if (t === 'undo') this.draw.undo();
      if (t === 'clear' && confirm('Effacer tous les dessins de ' + this.inst.id + ' ?')) this.draw.clear();
      if (t === 'fit') this.showLast();
      if (t === 'full') this.toggleFullscreen();
    });
    r.querySelector('[data-role="periods"]').addEventListener('click', (e) => {
      const b = e.target.closest('[data-period]');
      if (b) this.setPeriod(b.dataset.period);
    });
    const onFs = () => { this.root.classList.toggle('tv-fullscreen', !!(document.fullscreenElement || document.webkitFullscreenElement)); };
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('webkitfullscreenchange', onFs);
  }

  savePrefs() { storage.set(PREFS_KEY, this.prefs); }

  syncToolbar() {
    const r = this.root;
    const ivs = (this.minute ? INTRADAY.map(([k]) => k) : []).concat('D');
    r.querySelector('[data-role="iv"]').innerHTML = ivs.map((k) => `<button data-iv="${k}" class="${k === this.interval ? 'on' : ''}">${k === 'D' ? '1D' : k}</button>`).join('');
    r.querySelectorAll('[data-type]').forEach((b) => b.classList.toggle('on', b.dataset.type === this.prefs.type));
    r.querySelectorAll('[data-ind]').forEach((c) => { c.checked = !!this.prefs.ind[c.dataset.ind]; });
    r.querySelectorAll('[data-draw]').forEach((b) => b.classList.toggle('on', b.dataset.draw === this.draw?.tool));
    const note = r.querySelector('.tv-note');
    const src = this.interval === 'D'
      ? (this.inst?.kind === 'fx' ? 'Bougies quotidiennes Yahoo Finance' : 'Bougies quotidiennes')
      : `Bougies ${this.interval} : ${this.minute?.proxy ? 'équivalent ' : ''}${esc(this.minute?.source || '')}${this.minute?.live === false ? ' · différé, mis à jour chaque heure' : ''}`;
    note.innerHTML = src;
    note.title = 'Molette ou pincement : zoom · glisser : se déplacer · glisser l\'échelle des prix ou du temps : étirer · double-clic sur une échelle : la réinitialiser';
  }

  /** Change d'instrument (ou met à jour les données du même instrument). */
  async setInstrument(inst, minuteMeta) {
    const changed = this.inst?.id !== inst.id;
    this.inst = inst;
    if (changed) { this.interval = 'D'; this.bars = []; this.minute = null; if (this.draw.tool) this.draw.setTool(this.draw.tool); this.draw.measure = null; }
    if (minuteMeta !== undefined) this.minute = minuteMeta;
    this.syncToolbar();
    await this.load(changed);
  }

  setInterval(iv) {
    if (iv === this.interval) return;
    this.interval = iv;
    this.syncToolbar();
    this.load(true);
  }

  setPeriod(key) {
    const [, days, iv] = PERIODS.find((p) => p[0] === key);
    const target = this.minute && iv !== 'D' ? iv : 'D';
    const apply = () => this.showDays(days);
    if (target !== this.interval) {
      this.interval = target;
      this.syncToolbar();
      this.load(true).then(apply);
    } else apply();
  }

  /** Données du graphique pour l'intervalle courant. */
  async load(reset) {
    const inst = this.inst;
    const token = ++this.token;
    if (this.interval === 'D') {
      this.bars = inst.ohlc?.length ? inst.ohlc : inst.series.map((p) => ({ t: p.t, o: p.v, h: p.v, l: p.v, c: p.v, v: null }));
      this.lineOnly = !inst.ohlc?.length;
      this.loadedAt = Date.now();
    } else {
      const [, step, days] = INTRADAY.find((x) => x[0] === this.interval);
      if (reset || Date.now() - this.loadedAt > 60_000) {
        if (reset) this.message('Chargement des bougies…');
        try {
          const bars = await minuteBars(inst.id, step, Date.now() - days * 864e5);
          if (token !== this.token) return;
          this.bars = bars;
          this.lineOnly = false;
          this.loadedAt = Date.now();
        } catch (e) {
          if (token === this.token) this.message(`Données minute indisponibles : ${e.message || e}`);
          return;
        }
      }
    }
    this.message(null);
    await this.rebuild(reset);
  }

  message(text) {
    this.msg.hidden = !text;
    this.msg.textContent = text || '';
  }

  /** (Re)crée le graphique. `reset` = recadrer sur les dernières bougies. */
  async rebuild(reset) {
    const L = await lib();
    if (!this.inst) return;
    const keepRange = !reset && this.chart ? this.chart.timeScale().getVisibleLogicalRange() : null;
    if (this.chart) { this.draw.detach(); this.chart.remove(); this.chart = null; }
    const text = css('--muted') || '#8b95a7', grid = '#1d2330', up = css('--up') || '#34c38f', down = css('--down') || '#f06a6a';
    const digits = this.inst.digits;
    const chart = L.createChart(this.host, {
      autoSize: true,
      layout: { background: { type: L.ColorType.Solid, color: 'transparent' }, textColor: text, fontFamily: getComputedStyle(document.body).fontFamily, fontSize: 11, attributionLogo: true, panes: { separatorColor: '#242b38', enableResize: true } },
      grid: { vertLines: { color: grid }, horzLines: { color: grid } },
      crosshair: { mode: L.CrosshairMode.Normal },
      rightPriceScale: { borderColor: '#242b38' },
      timeScale: { borderColor: '#242b38', timeVisible: this.interval !== 'D', secondsVisible: false, rightOffset: 6, barSpacing: 7 },
      localization: { locale: 'fr-FR' },
    });
    this.chart = chart;
    const bars = this.bars.filter((b, i, a) => i === 0 || toTime(b.t) > toTime(a[i - 1].t));
    const times = bars.map((b) => toTime(b.t));
    const closes = bars.map((b) => b.c);
    const lineData = (vals) => vals.map((v, i) => (v == null ? { time: times[i] } : { time: times[i], value: v }));
    const pf = { type: 'custom', formatter: (p) => fmt(p, digits), minMove: 1 / 10 ** digits };

    const useLine = this.prefs.type === 'line' || this.lineOnly;
    this.main = useLine
      ? chart.addSeries(L.AreaSeries, { lineColor: '#5b8def', topColor: 'rgba(91,141,239,0.25)', bottomColor: 'rgba(91,141,239,0)', lineWidth: 2, priceFormat: pf })
      : chart.addSeries(L.CandlestickSeries, { upColor: up, downColor: down, borderUpColor: up, borderDownColor: down, wickUpColor: up, wickDownColor: down, priceFormat: pf });
    this.main.setData(useLine ? bars.map((b, i) => ({ time: times[i], value: b.c })) : bars.map((b, i) => ({ time: times[i], open: b.o, high: b.h, low: b.l, close: b.c })));

    const ind = this.prefs.ind;
    const line = (vals, color, title, width = 1) => chart.addSeries(L.LineSeries, { color, lineWidth: width, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, title, priceFormat: pf }).setData(lineData(vals));
    this.overlays = [];
    if (ind.sma20) { line(sma(closes, 20), css('--sma20') || '#f0b44c', ''); this.overlays.push(['SMA 20', sma(closes, 20), css('--sma20')]); }
    if (ind.sma50) { line(sma(closes, 50), '#5b8def', ''); this.overlays.push(['SMA 50', sma(closes, 50), '#5b8def']); }
    if (ind.sma200) { line(sma(closes, 200), '#b490f5', ''); this.overlays.push(['SMA 200', sma(closes, 200), '#b490f5']); }
    if (ind.boll) {
      const bb = bollinger(closes, 20, 2);
      line(bb.upper, 'rgba(139,149,167,0.6)', '');
      line(bb.lower, 'rgba(139,149,167,0.6)', '');
    }
    const hasVol = bars.some((b) => b.v > 0);
    if (ind.vol && hasVol) {
      const vol = chart.addSeries(L.HistogramSeries, { priceScaleId: 'vol', priceFormat: { type: 'volume' }, priceLineVisible: false, lastValueVisible: false });
      vol.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      vol.setData(bars.map((b, i) => ({ time: times[i], value: b.v || 0, color: b.c >= b.o ? 'rgba(52,195,143,0.35)' : 'rgba(240,106,106,0.35)' })));
    }
    if (ind.rsi) {
      const r = rsi(closes, 14);
      const s = chart.addSeries(L.LineSeries, { color: css('--cyan') || '#4cc9d6', lineWidth: 1, priceLineVisible: false, lastValueVisible: true, priceFormat: { type: 'custom', formatter: (p) => fmt(p, 1), minMove: 0.1 } }, 1);
      s.setData(lineData(r));
      s.createPriceLine({ price: 70, color: '#3a4456', lineWidth: 1, lineStyle: L.LineStyle.Dashed, axisLabelVisible: false });
      s.createPriceLine({ price: 30, color: '#3a4456', lineWidth: 1, lineStyle: L.LineStyle.Dashed, axisLabelVisible: false });
      const pane = chart.panes()[1];
      if (pane) pane.setHeight(110);
      this.rsiVals = r;
    } else this.rsiVals = null;

    this.times = times;
    this.barsShown = bars;
    this.drawTradeLines();
    this.draw.attach(chart, this.main);
    chart.subscribeCrosshairMove((p) => this.updateLegend(p));
    this.updateLegend(null);
    if (keepRange) chart.timeScale().setVisibleLogicalRange(keepRange);
    else this.showLast();
  }

  showLast() {
    if (!this.chart || !this.times?.length) return;
    const n = this.times.length;
    const visible = this.interval === 'D' ? 130 : 150;
    this.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - visible), to: n + 5 });
  }

  showDays(days) {
    if (!this.chart || !this.times?.length) return;
    const last = this.times.at(-1);
    if (days === Infinity) return this.chart.timeScale().fitContent();
    const from = days === 'ytd' ? toTime(Date.UTC(new Date().getFullYear(), 0, 1)) : last - days * 86400;
    const i = this.times.findIndex((t) => t >= from);
    this.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, i), to: this.times.length + 3 });
  }

  updateLegend(p) {
    const bars = this.barsShown;
    if (!bars?.length) { this.legend.innerHTML = ''; return; }
    let i = bars.length - 1;
    if (p?.time != null) {
      const k = this.times.indexOf(p.time);
      if (k >= 0) i = k;
    }
    const b = bars[i], prev = bars[i - 1];
    const d = this.inst.digits;
    const ch = prev ? b.c - prev.c : null;
    const cls = ch == null ? '' : ch >= 0 ? 'up' : 'down';
    const date = new Date(b.t);
    const when = this.interval === 'D'
      ? date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })
      : date.toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    const ov = (this.overlays || []).map(([name, vals, color]) => vals[i] != null ? `<span style="color:${color}">${name} ${fmt(vals[i], d)}</span>` : '').join('');
    const rsiTxt = this.rsiVals?.[i] != null ? `<span style="color:${css('--cyan')}">RSI ${fmt(this.rsiVals[i], 1)}</span>` : '';
    this.legend.innerHTML = `
      <div class="tv-l1"><b>${esc(this.inst.id)}</b> <span class="muted">${this.interval === 'D' ? '1D' : this.interval} · ${when}</span>
        <span>O <b class="${cls}">${fmt(b.o, d)}</b></span><span>H <b class="${cls}">${fmt(b.h, d)}</b></span>
        <span>L <b class="${cls}">${fmt(b.l, d)}</b></span><span>C <b class="${cls}">${fmt(b.c, d)}</b></span>
        ${ch != null ? `<span class="${cls}">${ch >= 0 ? '+' : ''}${fmt(ch, d)} (${ch >= 0 ? '+' : ''}${fmt((ch / prev.c) * 100, 2)} %)</span>` : ''}
        ${b.v ? `<span class="muted">Vol ${fmt(b.v, b.v < 100 ? 2 : 0)}</span>` : ''}</div>
      <div class="tv-l2">${ov}${rsiTxt}</div>`;
  }

  /** Ordres en attente, position, TP et SL affichés sur l'échelle des prix. */
  setTradeLines(lines) {
    const sig = JSON.stringify(lines);
    if (sig === this.tradeSig) return;
    this.tradeSig = sig;
    this.tradeLines = lines;
    this.drawTradeLines();
  }

  /** Aperçu du ticket d'ordre en cours de saisie : prix d'entrée, TP et SL. */
  setPreview(side, tp, sl, entry) {
    const lines = [];
    if (entry) lines.push({ price: entry, color: side > 0 ? '#34c38f' : '#f06a6a', title: `${side > 0 ? 'BUY' : 'SELL'} ?`, style: 1 });
    if (tp) lines.push({ price: tp, color: 'rgba(52,195,143,0.7)', title: 'TP ?', style: 3 });
    if (sl) lines.push({ price: sl, color: 'rgba(240,106,106,0.7)', title: 'SL ?', style: 3 });
    const sig = JSON.stringify(lines);
    if (sig === this.previewSig) return;
    this.previewSig = sig;
    this.preview = lines;
    this.drawTradeLines();
  }

  drawTradeLines() {
    if (!this.main) return;
    (this.priceLines || []).forEach((l) => this.main.removePriceLine(l));
    this.priceLines = [...this.tradeLines, ...(this.preview || [])].map((l) => this.main.createPriceLine({
      price: l.price, color: l.color, lineWidth: l.width || 1, lineStyle: l.style ?? 2, axisLabelVisible: true, title: l.title,
    }));
  }

  toggleFullscreen() {
    const doc = document;
    if (doc.fullscreenElement || doc.webkitFullscreenElement) (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc);
    else (this.root.requestFullscreen || this.root.webkitRequestFullscreen)?.call(this.root);
  }

  /** Appelé à chaque actualisation des données de marché. */
  refresh(inst) {
    this.inst = inst;
    if (this.interval === 'D') {
      const fresh = inst.ohlc?.length ? inst.ohlc : null;
      if (fresh && this.bars !== fresh) { this.bars = fresh; this.rebuild(false); }
    } else if (Date.now() - this.loadedAt > 60_000) {
      this.load(false);
    }
  }

  destroy() {
    this.token++;
    this.draw.destroy();
    if (this.chart) this.chart.remove();
    this.chart = null;
  }
}
