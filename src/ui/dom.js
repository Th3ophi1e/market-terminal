import { fmt, pct } from '../analysis/engine.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const sign = (v) => (v == null ? '' : v > 0 ? 'up' : v < 0 ? 'down' : 'flat');
export const price = (inst, v = inst.last) => fmt(v, inst.digits);
export const usd = (v, d = 0) => (v == null ? '—' : fmt(v, d) + ' $');
export const signedUsd = (v, d = 0) => (v == null ? '—' : (v > 0 ? '+' : '') + fmt(v, d) + ' $');
export { fmt, pct };

export function biasTag(a) {
  if (!a?.ok) return '<span class="tag muted">N/A</span>';
  const cls = a.bias === 'BULLISH' ? 'up' : a.bias === 'BEARISH' ? 'down' : 'flat';
  return `<span class="tag ${cls}">${a.bias} ${a.score > 0 ? '+' : ''}${a.score}</span>`;
}

export function scoreBar(score) {
  const w = Math.abs(score) / 2;
  const cls = score >= 0 ? 'up' : 'down';
  const left = score >= 0 ? 50 : 50 - w;
  return `<div class="scorebar"><div class="mid"></div><div class="fill ${cls}" style="left:${left}%;width:${w}%"></div></div>`;
}

export function ago(t) {
  if (!t) return '—';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  return `${Math.floor(s / 86400)} j`;
}

let toastTimer;
export function toast(msg, kind = 'info') {
  const el = $('#toast');
  el.className = `toast show ${kind}`;
  el.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 4000);
}
