// Mini-harness de tests exécuté dans le navigateur (aucune dépendance).
import { sma, ema, rsi, macd, bollinger, roc, maxDrawdown, realizedVol } from '../src/analysis/indicators.js';
import { analyze } from '../src/analysis/engine.js';

const out = document.getElementById('out');
let pass = 0, fail = 0;
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
function test(name, fn) {
  try {
    fn();
    pass++;
    out.innerHTML += `<span class="ok">✓</span> ${name}\n`;
  } catch (e) {
    fail++;
    out.innerHTML += `<span class="ko">✗ ${name} — ${e.message}</span>\n`;
  }
}
const assert = (c, m = 'assertion échouée') => { if (!c) throw new Error(m); };

test('SMA', () => {
  const r = sma([1, 2, 3, 4, 5], 3);
  assert(r[0] === null && r[1] === null, 'nulls');
  assert(r[2] === 2 && r[3] === 3 && r[4] === 4, JSON.stringify(r));
});

test('EMA démarre sur la SMA puis lisse', () => {
  const r = ema([1, 2, 3, 4, 5, 6], 3);
  assert(r[2] === 2, 'seed');
  assert(near(r[3], 3) && near(r[5], 5), JSON.stringify(r));
});

test('RSI = 100 en hausse continue, 0 en baisse continue', () => {
  const up = Array.from({ length: 30 }, (_, i) => 100 + i);
  const dn = Array.from({ length: 30 }, (_, i) => 100 - i);
  assert(rsi(up).at(-1) === 100);
  assert(near(rsi(dn).at(-1), 0));
});

test('RSI ≈ 50 sur une oscillation symétrique', () => {
  const v = Array.from({ length: 200 }, (_, i) => 100 + (i % 2 ? 1 : -1));
  assert(Math.abs(rsi(v).at(-1) - 50) < 5, String(rsi(v).at(-1)));
});

test('MACD positif en tendance haussière', () => {
  const v = Array.from({ length: 100 }, (_, i) => 100 * 1.01 ** i);
  assert(macd(v).line.at(-1) > 0);
});

test('Bollinger : bandes symétriques et nulles sur série constante', () => {
  const b = bollinger(new Array(30).fill(5));
  assert(b.upper.at(-1) === 5 && b.lower.at(-1) === 5);
});

test('ROC et Max Drawdown', () => {
  assert(near(roc([100, 110], 1), 10));
  assert(near(maxDrawdown([100, 120, 90, 130]), -25));
});

test('Volatilité réalisée nulle sur croissance géométrique constante', () => {
  const v = Array.from({ length: 50 }, (_, i) => 100 * 1.001 ** i);
  assert(realizedVol(v) < 1e-6);
});

test('Moteur : BULLISH sur tendance haussière bruitée', () => {
  let p = 100;
  const series = Array.from({ length: 260 }, (_, i) => ({ t: i * 864e5, v: (p *= 1.002 + (i % 3 === 0 ? -0.003 : 0.001)) }));
  const a = analyze({ id: 'TEST1', series, freq: 'daily', digits: 2, updatedAt: 1 });
  assert(a.ok && a.score > 0 && a.bias !== 'BEARISH', `score ${a.score}`);
});

test('Moteur : BEARISH sur tendance baissière bruitée', () => {
  let p = 100;
  const series = Array.from({ length: 260 }, (_, i) => ({ t: i * 864e5, v: (p *= 0.998 - (i % 3 === 0 ? -0.003 : 0.001)) }));
  const a = analyze({ id: 'TEST2', series, freq: 'daily', digits: 2, updatedAt: 1 });
  assert(a.ok && a.score < 0 && a.bias !== 'BULLISH', `score ${a.score}`);
});

test('Moteur : historique insuffisant signalé', () => {
  const a = analyze({ id: 'TEST3', series: [{ t: 0, v: 1 }], freq: 'tick', digits: 2, updatedAt: 1 });
  assert(!a.ok && a.insufficient);
});

out.innerHTML += `\n<b class="${fail ? 'ko' : 'ok'}">${pass} réussi(s), ${fail} échec(s)</b>`;
document.title = fail ? `✗ ${fail} échec(s)` : `✓ ${pass} tests`;
