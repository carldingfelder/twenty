export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(s);
const out = (v) => (v === null || v === undefined || v === false || v === true ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(out).join('') : esc(v));
/** Tagged template that escapes every interpolated value unless it is already markup. */
export const h = (parts, ...vals) => new Raw(parts.reduce((acc, p, i) => acc + p + (i < vals.length ? out(vals[i]) : ''), ''));

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const clone = (o) => JSON.parse(JSON.stringify(o));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const sum = (a, f = (x) => x) => a.reduce((t, x) => t + f(x), 0);

// Dates are local-calendar strings (YYYY-MM-DD) so a workout stays on the day it was done.
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => ymd(new Date());
export const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return ymd(d); };
export const dow = (s) => (parseDay(s).getDay() + 6) % 7;
export const weekStart = (s) => addDays(s, -dow(s));
export const dayDiff = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 864e5);
const fmt = (o) => { const f = new Intl.DateTimeFormat('en-AU', o); return (s) => f.format(parseDay(s)); };
export const dShort = fmt({ day: 'numeric', month: 'short' });
export const dLong = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
export const dFull = fmt({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const dMonth = fmt({ month: 'long', year: 'numeric' });

export const clock = (sec) => {
  const s = Math.max(0, Math.round(sec)), hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60), ss = String(s % 60).padStart(2, '0');
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
};
export const secs = (s) => (s < 60 ? `${s} sec` : s % 60 ? `${Math.floor(s / 60)} min ${s % 60} sec` : `${s / 60} min`);
export const mins = (sec) => { const m = Math.round(sec / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
export const num = (v) => (Math.round(v * 10) / 10).toLocaleString('en-AU');
export const plural = (n, w, p = w + 's') => `${num(n)} ${n === 1 ? w : p}`;
