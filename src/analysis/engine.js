// ─────────────────────────────────────────────────────────────
//  Moteur d'analyse automatique.
//  Combine plusieurs indicateurs en un score, puis rédige une analyse en français
//  (termes techniques en anglais). Moteur à règles : transparent, gratuit,
//  déterministe. Un LLM pourra être branché plus tard (voir docs/ROADMAP.md).
// ─────────────────────────────────────────────────────────────
import { sma, rsi, macd, bollinger, realizedVol, roc, maxDrawdown, logReturns, stdev } from './indicators.js';

const clamp = (x, a = -1, b = 1) => Math.max(a, Math.min(b, x));

export function fmt(v, digits = 2) {
  if (v == null || !Number.isFinite(v)) return '—';
  return v.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
export const pct = (v, d = 2) => (v == null || !Number.isFinite(v) ? '—' : (v > 0 ? '+' : '') + fmt(v, d) + ' %');

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/** Nombre de périodes par an selon l'espacement des points de la série. */
function periodsPerYear(series, freq) {
  if (freq === 'daily') return 252;
  const dts = [];
  for (let i = 1; i < series.length; i++) dts.push(series[i].t - series[i - 1].t);
  const dt = median(dts.filter((x) => x > 0)) || 60000;
  return (252 * 23 * 3600 * 1000) / dt; // marchés des métaux : ~23 h/jour, 5 j/7
}

/** Efficiency Ratio de Kaufman : 1 = tendance pure, 0 = bruit pur. */
function efficiencyRatio(values, n) {
  if (values.length <= n) return null;
  const w = values.slice(-n - 1);
  const net = Math.abs(w.at(-1) - w[0]);
  let path = 0;
  for (let i = 1; i < w.length; i++) path += Math.abs(w[i] - w[i - 1]);
  return path === 0 ? 0 : net / path;
}

export const MIN_POINTS = 35;

const memo = new Map();

/** Analyse mémorisée : recalculée seulement quand la série change. */
export function analyze(inst) {
  const key = `${inst.id}:${inst.series?.length}:${inst.updatedAt}`;
  if (memo.get(inst.id)?.key === key) return memo.get(inst.id).value;
  const value = computeAnalysis(inst);
  memo.set(inst.id, { key, value });
  return value;
}

function computeAnalysis(inst) {
  const series = inst.series || [];
  const v = series.map((x) => x.v);
  const d = inst.digits ?? 4;
  const horizon = inst.freq === 'daily' ? 'Daily' : 'Intraday';

  if (v.length < MIN_POINTS) {
    return {
      ok: false, insufficient: true, have: v.length, need: MIN_POINTS, horizon,
      summary: inst.freq === 'daily'
        ? 'Historique insuffisant pour une analyse fiable.'
        : `Historique intraday en construction : ${v.length}/${MIN_POINTS} cotations enregistrées. ` +
          `La source gratuite ne fournit pas d'historique, nous l'enregistrons à chaque actualisation (1 / min). ` +
          `Gardez le terminal ouvert quelques minutes.`,
    };
  }

  const last = v.at(-1);
  const ppy = periodsPerYear(series, inst.freq);
  const s20 = sma(v, 20).at(-1);
  const s50 = sma(v, 50).at(-1);
  const s200 = v.length >= 200 ? sma(v, 200).at(-1) : null;
  const r = rsi(v, 14).at(-1);
  const m = macd(v);
  const hist = m.hist.at(-1);
  const histPrev = m.hist.at(-2);
  const bb = bollinger(v, 20, 2);
  const up = bb.upper.at(-1), lo = bb.lower.at(-1);
  const pctB = up !== lo ? (last - lo) / (up - lo) : 0.5;
  const vol = realizedVol(v, 20, ppy);
  const volBase = stdev(logReturns(v)) * Math.sqrt(ppy) * 100;
  const volRatio = volBase ? vol / volBase : 1;
  const roc20 = roc(v, 20);
  const er = efficiencyRatio(v, 20);
  const win = v.slice(-20);
  const support = Math.min(...win), resistance = Math.max(...win);

  const signals = [];
  const add = (key, label, value, stance, weight, text) => signals.push({ key, label, value, stance, weight, text });

  // 1. Trend (moyennes mobiles)
  let trend = 0;
  if (s50 != null) trend += last > s50 ? 0.4 : -0.4;
  if (s20 != null && s50 != null) trend += s20 > s50 ? 0.3 : -0.3;
  if (s200 != null) trend += last > s200 ? 0.3 : -0.3; else trend *= 1 / 0.7;
  trend = clamp(trend);
  add('trend', 'Trend (SMA 20/50/200)', `${fmt(s20, d)} / ${fmt(s50, d)} / ${fmt(s200, d)}`, trend, 30,
    s50 == null ? 'Pas assez de points pour la SMA 50.'
      : `Le prix est ${last > s50 ? 'au-dessus' : 'en dessous'} de sa SMA 50` +
        (s20 != null ? ` et la SMA 20 est ${s20 > s50 ? 'au-dessus' : 'en dessous'} de la SMA 50` : '') +
        (s200 != null ? `. Par rapport à la SMA 200 (tendance de long terme), le prix est ${last > s200 ? 'au-dessus' : 'en dessous'}.` : '.'));

  // 2. Momentum (MACD)
  let mom = 0;
  if (hist != null) {
    mom = hist > 0 ? 0.6 : -0.6;
    if (histPrev != null) mom += Math.abs(hist) > Math.abs(histPrev) ? Math.sign(hist) * 0.4 : -Math.sign(hist) * 0.2;
  }
  add('macd', 'Momentum (MACD 12/26/9)', hist == null ? '—' : (hist > 0 ? '+' : '') + hist.toExponential(2), clamp(mom), 20,
    hist == null ? 'MACD non disponible.'
      : `L'histogram MACD est ${hist > 0 ? 'positif' : 'négatif'} et ${histPrev != null && Math.abs(hist) > Math.abs(histPrev) ? "s'élargit : le momentum s'accélère" : 'se resserre : le momentum s\'essouffle'}.`);

  // 3. RSI
  let rs = 0, rsText;
  if (r >= 70) { rs = -0.4; rsText = `RSI à ${fmt(r, 0)} : zone d'overbought (surachat). Le mouvement haussier est étiré, risque de pullback.`; }
  else if (r >= 55) { rs = 0.6; rsText = `RSI à ${fmt(r, 0)} : momentum acheteur sain, sans excès.`; }
  else if (r > 45) { rs = 0; rsText = `RSI à ${fmt(r, 0)} : zone neutre, pas de domination claire.`; }
  else if (r > 30) { rs = -0.6; rsText = `RSI à ${fmt(r, 0)} : momentum vendeur, sans excès.`; }
  else { rs = 0.4; rsText = `RSI à ${fmt(r, 0)} : zone d'oversold (survente). Le mouvement baissier est étiré, rebond technique possible.`; }
  add('rsi', 'RSI (14)', fmt(r, 1), rs, 20, rsText);

  // 4. Rate of Change ajusté de la volatilité
  const sdPer = stdev(logReturns(v).slice(-60));
  const z = sdPer ? (roc20 / 100) / (sdPer * Math.sqrt(20)) : 0;
  add('roc', 'ROC 20 (vol-adjusted)', pct(roc20), clamp(z / 2), 15,
    `Variation de ${pct(roc20)} sur 20 périodes, soit ${fmt(z, 1)} écart-type : ` +
    (Math.abs(z) > 1.5 ? 'mouvement significatif.' : Math.abs(z) > 0.5 ? 'mouvement modéré.' : 'mouvement non significatif.'));

  // 5. Bollinger %B
  let bs;
  if (pctB > 1) bs = -0.5; else if (pctB < 0) bs = 0.5; else bs = pctB >= 0.5 ? 0.3 : -0.3;
  add('bb', 'Bollinger %B (20, 2σ)', fmt(pctB, 2), bs, 15,
    pctB > 1 ? 'Le prix sort au-dessus de la bande haute : extension statistique, retour vers la moyenne fréquent.'
      : pctB < 0 ? 'Le prix sort sous la bande basse : extension statistique, retour vers la moyenne fréquent.'
        : `Le prix est dans la moitié ${pctB >= 0.5 ? 'haute' : 'basse'} des bandes.`);

  const wsum = signals.reduce((a, s) => a + s.weight, 0);
  const score = Math.round((signals.reduce((a, s) => a + s.stance * s.weight, 0) / wsum) * 100);
  const bias = score > 20 ? 'BULLISH' : score < -20 ? 'BEARISH' : 'NEUTRAL';
  const agree = signals.filter((s) => Math.sign(s.stance) === Math.sign(score) && s.stance !== 0).reduce((a, s) => a + s.weight, 0) / wsum;
  const confidence = Math.abs(score) > 45 && agree > 0.6 ? 'HIGH' : Math.abs(score) > 20 ? 'MEDIUM' : 'LOW';
  const trendRegime = er == null ? '—' : er > 0.35 ? 'TRENDING' : er < 0.2 ? 'RANGING' : 'TRANSITION';
  const volRegime = volRatio > 1.3 ? 'HIGH VOL' : volRatio < 0.75 ? 'LOW VOL' : 'NORMAL VOL';

  const invalidation = bias === 'BULLISH' ? Math.min(s50 ?? support, support) : bias === 'BEARISH' ? Math.max(s50 ?? resistance, resistance) : null;

  const name = inst.id;
  const parts = [];
  parts.push(`${name} présente un biais ${bias} (score ${score > 0 ? '+' : ''}${score}/100, confiance ${confidence}) sur un horizon ${horizon.toLowerCase()}.`);
  parts.push(signals[0].text);
  parts.push(signals[1].text + ' ' + signals[2].text);
  parts.push(`Régime de marché : ${trendRegime} (Efficiency Ratio ${fmt(er, 2)}) et ${volRegime} — volatilité réalisée ${fmt(vol, 1)} % annualisée contre ${fmt(volBase, 1)} % en moyenne.`);
  parts.push(`Niveaux clés (20 périodes) : support ${fmt(support, d)}, resistance ${fmt(resistance, d)}.`);
  if (invalidation != null) parts.push(`Invalidation : un passage ${bias === 'BULLISH' ? 'sous' : 'au-dessus de'} ${fmt(invalidation, d)} remettrait en cause ce scénario.`);
  if (trendRegime === 'RANGING') parts.push('En régime de range, les signaux de tendance sont moins fiables : privilégier les retours vers les bornes.');

  return {
    ok: true, horizon, score, bias, confidence, signals,
    regime: { trend: trendRegime, vol: volRegime, er },
    stats: {
      last, vol, volBase, rsi: r, pctB, sma20: s20, sma50: s50, sma200: s200, macdHist: hist,
      ret1: roc(v, 1), ret5: roc(v, 5), ret20: roc20, ret60: roc(v, 60),
      high: Math.max(...v), low: Math.min(...v), mdd: maxDrawdown(v), points: v.length,
    },
    levels: { support, resistance, invalidation },
    summary: parts.join(' '),
  };
}

// ── Market Brief : synthèse transversale ──────────────────────
export function marketBrief(list) {
  const items = list.filter((i) => i.last != null).map((i) => ({ inst: i, a: analyze(i) }));
  const ok = items.filter((x) => x.a.ok);
  const paras = [];

  // Force du dollar : moyenne des variations de l'USD contre les majeures.
  const usdLegs = items.filter((x) => x.inst.kind === 'fx' && x.inst.meta.group === 'Majors' && x.inst.changePct != null);
  const usdIndex = usdLegs.length
    ? usdLegs.reduce((a, x) => a + (x.inst.baseCcy === 'USD' ? x.inst.changePct : -x.inst.changePct), 0) / usdLegs.length
    : null;
  if (usdIndex != null) {
    paras.push(`USD Strength : le dollar ${usdIndex > 0.05 ? 'se renforce' : usdIndex < -0.05 ? "s'affaiblit" : 'est stable'} ` +
      `(${pct(usdIndex)} en moyenne contre les majeures sur la dernière séance BCE).`);
  }

  const byScore = [...ok].sort((a, b) => b.a.score - a.a.score);
  const bulls = byScore.filter((x) => x.a.bias === 'BULLISH').slice(0, 3);
  const bears = byScore.filter((x) => x.a.bias === 'BEARISH').reverse().slice(0, 3);
  if (bulls.length) paras.push(`Biais BULLISH les plus marqués : ${bulls.map((x) => `${x.inst.id} (${x.a.score > 0 ? '+' : ''}${x.a.score})`).join(', ')}.`);
  if (bears.length) paras.push(`Biais BEARISH les plus marqués : ${bears.map((x) => `${x.inst.id} (${x.a.score})`).join(', ')}.`);

  const ob = ok.filter((x) => x.a.stats.rsi >= 70).map((x) => x.inst.id);
  const os = ok.filter((x) => x.a.stats.rsi <= 30).map((x) => x.inst.id);
  if (ob.length) paras.push(`Overbought (RSI ≥ 70) : ${ob.join(', ')} — mouvements étirés, attention aux prises de bénéfices.`);
  if (os.length) paras.push(`Oversold (RSI ≤ 30) : ${os.join(', ')} — rebonds techniques possibles.`);

  const hv = ok.filter((x) => x.a.regime.vol === 'HIGH VOL').map((x) => x.inst.id);
  if (hv.length) paras.push(`Volatilité anormalement élevée sur : ${hv.join(', ')}. Réduire la taille des positions est une pratique courante dans ce contexte.`);

  const gsr = list.find((i) => i.id === 'GSR');
  if (gsr?.last) {
    paras.push(`Gold/Silver Ratio à ${fmt(gsr.last, 1)} : ` +
      (gsr.last > 80 ? "l'argent est historiquement bon marché face à l'or (moyenne long terme ≈ 60-70)."
        : gsr.last < 60 ? "l'argent est historiquement cher face à l'or."
          : "dans sa zone historique habituelle."));
  }

  const movers = items.filter((x) => x.inst.changePct != null).sort((a, b) => Math.abs(b.inst.changePct) - Math.abs(a.inst.changePct)).slice(0, 3);
  if (movers.length) paras.push(`Top movers : ${movers.map((x) => `${x.inst.id} ${pct(x.inst.changePct)}`).join(', ')}.`);

  if (!paras.length) paras.push('Données en cours de chargement…');
  return { usdIndex, bulls, bears, paragraphs: paras, analyzed: ok.length, total: items.length };
}
