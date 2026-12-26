import { h, raw, esc } from './util.js';
import { S } from './store.js';

// ---- Icons (24px stroke) ----
const I = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', plan: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', play: 'M8 5l11 7-11 7z', history: 'M12 7v5l3 2M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4',
  progress: 'M4 19h16M6 15l4-5 3 3 5-7', library: 'M3 9v6M6 6v12M18 6v12M21 9v6M6 12h12', settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M13 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  pause: 'M8 5v14M16 5v14', close: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7.5', half: 'M12 4a8 8 0 1 0 0 16z', skip: 'M6 12h12', swap: 'M4 8h13l-3-3M20 16H7l3 3', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  note: 'M5 4h14v16H5zM9 9h6M9 13h6', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', left: 'M15 6l-6 6 6 6', right: 'M9 6l6 6-6 6', plus: 'M12 5v14M5 12h14', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', edit: 'M5 19h4L19 9l-4-4L5 15z',
  arrowUp: 'M12 19V5M6 11l6-6 6 6', link: 'M9 15l6-6M8 11l-2 2a3.5 3.5 0 0 0 5 5l2-2M16 13l2-2a3.5 3.5 0 0 0-5-5l-2 2', info: 'M12 11v6M12 7.5v.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18',
};
export const icon = (n) => raw(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${I[n]}"/></svg>`);

// ---- Events: markup names an action, handlers are registered here ----
const acts = {}, changes = {};
export const on = (map) => Object.assign(acts, map);
export const onChange = (map) => Object.assign(changes, map);

export function wire(root) {
  root.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el || el.disabled) return;
    acts[el.dataset.act]?.(el.dataset, el, ev);
  });
  const change = (ev) => {
    const el = ev.target.closest(ev.type === 'input' ? '[data-live]' : '[data-chg]');
    if (!el) return;
    const v = el.type === 'checkbox' ? el.checked : el.value;
    changes[ev.type === 'input' ? el.dataset.live : el.dataset.chg]?.(v, el.dataset, el);
  };
  root.addEventListener('change', change);
  root.addEventListener('input', change);
}

on({
  step({ d, for: id }) {
    const el = document.getElementById(id);
    const step = Number(el.dataset.step || 1), min = Number(el.dataset.min ?? 0), max = Number(el.dataset.max ?? 999);
    const cur = parseNum(el.value);
    let v = cur === null ? Number(el.dataset.first ?? min) : Math.round((cur + step * Number(d)) * 100) / 100;
    el.value = Math.min(max, Math.max(min, v));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  },
});

export function parseNum(v) {
  const t = String(v ?? '').trim().replace(',', '.');
  return t === '' || !Number.isFinite(Number(t)) ? null : Math.max(0, Number(t));
}

export const stepper = ({ id, value, label, chg, step = 1, min = 0, max = 999, first, unit = '', data = {}, big = false, live = '' }) => h`
  <div class="stepper ${big ? 'big' : ''}">
    <button type="button" data-act="step" data-for="${id}" data-d="-1" aria-label="Decrease ${label}">−</button>
    <label><input id="${id}" inputmode="decimal" autocomplete="off" value="${value ?? ''}" placeholder="–" aria-label="${label}" data-chg="${chg}" ${raw(live ? `data-live="${live}"` : '')} data-step="${step}" data-min="${min}" data-max="${max}" data-first="${first ?? min}" ${raw(Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' '))}>${unit ? h`<span>${unit}</span>` : ''}</label>
    <button type="button" data-act="step" data-for="${id}" data-d="1" aria-label="Increase ${label}">+</button>
  </div>`;

export const toggle = (label, chg, value, hint, data = '') => h`<label class="row toggle"><span>${label}${hint ? h`<small>${hint}</small>` : ''}</span><input type="checkbox" role="switch" data-chg="${chg}" data-k="${data}" ${raw(value ? 'checked' : '')}></label>`;
export const segmented = (act, options, value, label) => h`<div class="segmented" role="group" aria-label="${label}">${options.map(([v, t]) => h`<button type="button" data-act="${act}" data-v="${v}" aria-pressed="${String(v === value)}">${t}</button>`)}</div>`;
export const options = (list, value) => list.map(([v, t]) => h`<option value="${v}" ${raw(String(v) === String(value) ? 'selected' : '')}>${t}</option>`);

/** Weight-plate marker: colour is the workout kind, fill is the state. */
export const plate = (kind, state = '', text = '') => h`<span class="plate k-${kind} ${state}">${{ full: icon('check'), short: icon('check'), partial: icon('half'), missed: icon('close'), skipped: icon('skip') }[state] || text}</span>`;

// ---- Sheets, confirmations, toasts ----
const dlg = () => document.getElementById('sheet');
let settle = null;
export function sheet(title, body, cls = '') {
  const d = dlg();
  d.className = cls;
  d.innerHTML = h`<div class="sheet-head"><h2>${title}</h2><button type="button" class="icon-btn" data-act="close-sheet" aria-label="Close">${icon('close')}</button></div><div class="sheet-body">${body}</div>`.s;
  if (!d.open) d.showModal();
  d.querySelector('.sheet-body').scrollTop = 0;
  return d;
}
export function closeSheet(result) {
  const s = settle;
  settle = null;
  if (dlg().open) dlg().close();
  s?.(result);
}
export function ask(title, text, yes, { danger = false, extra = [] } = {}) {
  sheet(title, h`<p>${text}</p><div class="stack">
    <button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-act="answer" data-v="yes">${yes}</button>
    ${extra.map(([v, t]) => h`<button type="button" class="btn" data-act="answer" data-v="${v}">${t}</button>`)}
    <button type="button" class="btn quiet" data-act="close-sheet">Cancel</button></div>`, 'small');
  return new Promise((r) => { settle = r; });
}
on({ 'close-sheet': () => closeSheet(null), answer: ({ v }) => closeSheet(v) });

let toastT;
export function toast(text, action) {
  const t = document.getElementById('toast');
  t.innerHTML = h`<span>${text}</span>${action ? h`<button type="button" data-act="${action.act}">${action.label}</button>` : ''}`.s;
  t.classList.add('show');
  clearTimeout(toastT);
  if (!action?.sticky) toastT = setTimeout(() => t.classList.remove('show'), action ? 6000 : 3200);
}

// ---- Sound and screen ----
let ctx;
export function unlockAudio() {
  try { ctx ??= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state !== 'running') ctx.resume(); } catch { /* no audio */ }
}
export function beep(kind) {
  if (!S.settings.sound) return;
  navigator.vibrate?.(kind === 'go' ? [120, 60, 120] : 80);
  if (!ctx || ctx.state !== 'running') return;
  const notes = { go: [660, 880], done: [520], tick: [440] }[kind];
  notes.forEach((f, i) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.16;
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(kind === 'tick' ? 0.12 : 0.35, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'tick' ? 0.08 : 0.28));
    o.connect(g).connect(ctx.destination);
    o.start(t); o.stop(t + 0.3);
  });
}
let lock = null, wanted = false;
export async function keepAwake(want) {
  wanted = want && S.settings.wake;
  if (!wanted) { lock?.release?.().catch(() => {}); lock = null; return; }
  if (lock || document.visibilityState !== 'visible') return;
  try {
    const l = await navigator.wakeLock?.request('screen');
    if (!l) return;
    if (!wanted) { l.release(); return; }
    lock = l;
    l.addEventListener('release', () => { if (lock === l) lock = null; });
  } catch { /* low battery or unsupported */ }
}

// ---- Files ----
export async function saveFile(name, text, type) {
  const file = new File([text], name, { type });
  // On iPhone the share sheet offers Save to Files, AirDrop and Mail.
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return true;
}

// ---- Navigation ----
let renderFn = () => {};
export const setRender = (f) => { renderFn = f; };
export const render = () => renderFn();
export const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

export const SAFETY = 'Advice from your surgeon or physio comes first. Stop any exercise that causes pain, instability or apprehension.';
export const safety = () => h`<p class="safety">${icon('info')}<span>${SAFETY}</span></p>`;
export const page = (title, sub, actions) => h`<header class="page-head"><div><h1>${title}</h1>${sub ? h`<p>${sub}</p>` : ''}</div>${actions || ''}</header>`;
