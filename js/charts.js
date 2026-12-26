// Small SVG charts with a crosshair or per-bar readout, usable by pointer and keyboard.
import { num, esc } from './util.js';

const configs = new Map();
let seq = 0;
export const chart = (cfg) => { const id = `c${++seq}`; configs.set(id, cfg); return id; };

function niceTicks(min, max, n = 4) {
  if (min === max) { min = Math.max(0, min - 1); max += 1; }
  const raw = (max - min) / n, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const lo = Math.max(0, Math.floor(min / step) * step), out = [];
  for (let v = lo; ; v += step) { out.push(Math.round(v * 1000) / 1000); if (v >= max - 1e-9) break; }
  return out;
}
const axisNum = (v, top) => (top >= 10000 ? `${num(v / 1000)}K` : num(v));

function render(el, cfg) {
  const W = Math.max(260, el.clientWidth), H = cfg.height || 190;
  const pts = cfg.points, bars = cfg.type === 'bar';
  const ys = pts.map((p) => p.y);
  const top = Math.max(...ys, cfg.ref?.v || 0, bars ? 1 : 0);
  const ticks = bars ? niceTicks(0, top, 3) : niceTicks(Math.min(...ys), Math.max(...ys), 3);
  const y0 = ticks[0], y1 = ticks.at(-1);
  const m = { l: 12 + Math.max(...ticks.map((t) => axisNum(t, y1).length)) * 7, r: 14, t: 22, b: 24 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const y = (v) => m.t + ih - ((v - y0) / (y1 - y0)) * ih;
  const x0 = pts[0].x, x1 = pts.at(-1).x;
  const band = iw / pts.length;
  const x = (p, i) => (bars ? m.l + band * (i + 0.5) : x1 === x0 ? m.l + iw / 2 : m.l + 6 + ((p.x - x0) / (x1 - x0)) * (iw - 12));
  const xs = pts.map(x);
  let s = '';
  for (const t of ticks) s += `<path class="grid" d="M${m.l},${y(t)}H${W - m.r}"/><text class="tick" x="${m.l - 7}" y="${y(t) + 4}" text-anchor="end">${axisNum(t, y1)}</text>`;
  // X labels: as many as fit without touching.
  const max = Math.max(2, Math.floor(iw / 62));
  const every = Math.ceil(pts.length / max);
  let lastX = -99;
  pts.forEach((p, i) => {
    const fromEnd = pts.length - 1 - i;
    if (fromEnd % every || (xs[i] - lastX < 50 && i !== 0)) return;
    lastX = xs[i];
    const anchor = xs[i] > W - 32 ? 'end' : xs[i] < m.l + 14 ? 'start' : 'middle';
    s += `<text class="tick" x="${anchor === 'end' ? W - 4 : xs[i]}" y="${H - 6}" text-anchor="${anchor}">${esc(p.label)}</text>`;
  });
  if (bars) {
    const bw = Math.max(2, Math.min(24, band - 2));
    pts.forEach((p, i) => {
      if (p.y <= 0) return;
      const yy = y(p.y), hh = y(y0) - yy, r = Math.min(4, bw / 2, hh);
      s += `<path class="bar" data-i="${i}" d="M${xs[i] - bw / 2},${y(y0)}v${-(hh - r)}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}v${hh - r}z"/>`;
    });
    if (cfg.ref) s += `<path class="ref" d="M${m.l},${y(cfg.ref.v)}H${W - m.r}"/><text class="reft" x="${W - m.r}" y="${y(cfg.ref.v) - 6}" text-anchor="end">${esc(cfg.ref.name)} ${num(cfg.ref.v)}</text>`;
  } else {
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${xs[i].toFixed(1)},${y(p.y).toFixed(1)}`).join('');
    if (pts.length > 1) s += `<path class="line" d="${d}"/>`;
    if (pts.length <= 16) pts.forEach((p, i) => { s += `<circle class="dot" cx="${xs[i]}" cy="${y(p.y)}" r="4"/>`; });
    const e = pts.length - 1;
    s += `<circle class="dot" cx="${xs[e]}" cy="${y(pts[e].y)}" r="5"/><text class="endt" x="${Math.min(xs[e], W - 6)}" y="${y(pts[e].y) - 11}" text-anchor="${xs[e] > W - 60 ? 'end' : 'middle'}">${num(pts[e].y)}${cfg.unit ? ' ' + esc(cfg.unit) : ''}</text>`;
  }
  s += `<path class="cross" d=""/><circle class="dot hot" r="6" hidden/>`;
  el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" tabindex="0" role="img" aria-label="${esc(cfg.label)}. Use left and right arrow keys to read values.">${s}</svg><div class="tip" hidden></div>`;
  const svg = el.firstElementChild, tip = el.lastElementChild, cross = svg.querySelector('.cross'), hot = svg.querySelector('.hot');
  let at = -1;
  const show = (i) => {
    at = i;
    const p = pts[i];
    tip.replaceChildren();
    const b = document.createElement('strong');
    b.textContent = `${num(p.y)}${cfg.unit ? ' ' + cfg.unit : ''}`;
    const t = document.createElement('span');
    t.textContent = p.tip || p.label;
    tip.append(b, t);
    tip.hidden = false;
    tip.style.left = `${Math.min(Math.max(0, xs[i] - tip.offsetWidth / 2), W - tip.offsetWidth)}px`;
    tip.style.top = `${Math.max(-6, y(p.y) - tip.offsetHeight - 14)}px`;
    if (bars) svg.querySelectorAll('.bar').forEach((x) => x.classList.toggle('dim', x.dataset.i !== String(i)));
    else { cross.setAttribute('d', `M${xs[i]},${m.t}V${H - m.b}`); hot.removeAttribute('hidden'); hot.setAttribute('cx', xs[i]); hot.setAttribute('cy', y(p.y)); }
  };
  const hide = () => { at = -1; tip.hidden = true; hot.setAttribute('hidden', ''); cross.setAttribute('d', ''); svg.querySelectorAll('.dim').forEach((x) => x.classList.remove('dim')); };
  const nearest = (ev) => {
    const px = ev.clientX - svg.getBoundingClientRect().left;
    let b = 0;
    xs.forEach((v, i) => { if (Math.abs(v - px) < Math.abs(xs[b] - px)) b = i; });
    show(b);
  };
  svg.addEventListener('pointermove', nearest);
  svg.addEventListener('pointerdown', nearest);
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('blur', hide);
  svg.addEventListener('focus', () => { if (svg.matches(':focus-visible')) show(pts.length - 1); });
  svg.addEventListener('keydown', (ev) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key];
    if (!d) return;
    ev.preventDefault();
    show(Math.min(pts.length - 1, Math.max(0, (at < 0 ? pts.length : at) + d)));
  });
}

export function mountCharts(root) {
  const live = new Set();
  root.querySelectorAll('[data-chart]').forEach((el) => { live.add(el.dataset.chart); const c = configs.get(el.dataset.chart); if (c) render(el, c); });
  for (const k of configs.keys()) if (!live.has(k)) configs.delete(k);
}

/** Tiny trend line for a card. */
export function spark(vals) {
  if (vals.length < 2) return '';
  const lo = Math.min(...vals), hi = Math.max(...vals), W = 100, H = 28;
  const p = vals.map((v, i) => [4 + (i / (vals.length - 1)) * (W - 8), hi === lo ? H / 2 : H - 5 - ((v - lo) / (hi - lo)) * (H - 10)]);
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="M${p.map((q) => q.map((n) => n.toFixed(1)).join(',')).join('L')}"/><circle cx="${p.at(-1)[0]}" cy="${p.at(-1)[1]}" r="3.5"/></svg>`;
}
