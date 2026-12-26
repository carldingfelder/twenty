import { S, exercise } from '../store.js';
import { performances, weekProgress, sessionVolume, setVolume, setsText } from '../logic.js';
import { h, raw, today, addDays, weekStart, dShort, dFull, num, sum, plural, parseDay, dayDiff } from '../util.js';
import { on, onChange, page, render, segmented, options, icon } from '../ui.js';
import { chart, spark } from '../charts.js';

const KEY = [['db-bench', 'Bench press'], ['chest-row', 'Supported row'], ['one-arm-row', 'Single-arm row'], ['goblet-squat', 'Goblet squat'], ['db-rdl', 'Romanian deadlift'], ['shoulder-press', 'Shoulder press']];
const RANGES = [['28', '4 weeks'], ['84', '12 weeks'], ['182', '6 months'], ['0', 'All time']];
let range = '84', ex = null, metric = null;

const e1rm = (s) => s.w * (1 + s.r / 30);
const METRICS = {
  weight: { t: 'Top weight', unit: 'kg', f: (p) => Math.max(...p.sets.map((s) => s.w || 0)), of: 'heaviest set' },
  reps: { t: 'Best reps', unit: 'reps', f: (p) => { const w = Math.max(...p.sets.map((s) => s.w || 0)); return Math.max(...p.sets.filter((s) => (s.w || 0) === w).map((s) => s.r || 0)); }, of: 'most reps at the heaviest weight' },
  max: { t: 'Est. max', unit: 'kg', f: (p) => Math.round(Math.max(...p.sets.map(e1rm)) * 10) / 10, of: 'estimated one-rep maximum, from weight and reps together' },
  volume: { t: 'Volume', unit: 'kg', f: (p) => sum(p.sets, (s) => setVolume(p.entry, s)), of: 'weight × reps, both dumbbells and both sides' },
  hold: { t: 'Longest hold', unit: 's', f: (p) => Math.max(...p.sets.map((s) => s.r || 0)), of: 'longest set' },
  total: { t: 'Total reps', unit: 'reps', f: (p) => sum(p.sets, (s) => s.r || 0), of: 'reps across all sets' },
};
const metricsFor = (perf) => (perf.some((p) => p.entry.unit === 'time') ? ['hold'] : perf.some((p) => p.sets.some((s) => s.w)) ? ['weight', 'reps', 'max', 'volume'] : ['reps', 'total']);

const figure = (cfg, head, rows) => h`<div class="chart" data-chart="${chart(cfg)}"></div><details class="table"><summary>View as table</summary><table><thead><tr>${head.map((x, i) => h`<th class="${i ? 'n' : ''}">${x}</th>`)}</tr></thead><tbody>${rows.map((r) => h`<tr>${r.map((c, i) => h`<td class="${i ? 'n' : ''}">${c}</td>`)}</tr>`)}</tbody></table></details>`;

function buckets(from) {
  const out = [], end = today();
  let w = weekStart(from);
  if (dayDiff(w, end) <= 371) { for (; w <= end; w = addDays(w, 7)) { const k = weekProgress(w); out.push({ label: dShort(w), tip: `Week of ${dShort(w)}`, sessions: k.sessions, done: k.done, target: k.target }); } return { by: 'week', out }; }
  const byM = new Map();
  for (const s of S.sessions) { const k = s.date.slice(0, 7); byM.set(k, [...(byM.get(k) || []), s]); }
  for (let d = parseDay(`${from.slice(0, 7)}-01`); d <= parseDay(end); d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, l = d.toLocaleDateString('en-AU', { month: 'short', year: '2-digit' });
    out.push({ label: l, tip: l, sessions: byM.get(k) || [] });
  }
  return { by: 'month', out };
}

export function progress(arg) {
  if (!S.sessions.length) return h`${page('Progress')}<section class="card empty"><h2>Nothing to chart yet</h2><p>Finish your first workout and your weights, reps and weekly consistency will show up here.</p><a class="btn primary" href="#/workout">Start a workout</a></section>`;
  const first = S.sessions[0].date;
  const from = range === '0' ? first : addDays(today(), 1 - Number(range));
  const ids = [...new Set(S.sessions.flatMap((s) => s.entries.filter((e) => e.kind === 'main' && e.sets.some((x) => x.done)).map((e) => e.ex)))];
  if (arg && ids.includes(arg)) ex = arg;
  if (!ids.includes(ex)) ex = KEY.map((k) => k[0]).find((k) => ids.includes(k)) || ids[0];
  const nameOf = (id) => { const e = exercise(id); return e.missing ? performances(id).at(-1).entry.name : e.name; };
  const inRange = (p) => p.session.date >= from;
  const perf = performances(ex).filter(inRange), avail = metricsFor(performances(ex));
  if (!avail.includes(metric)) metric = avail[0];
  const M = METRICS[metric];
  const pts = perf.map((p) => ({ x: parseDay(p.session.date).getTime(), y: M.f(p), label: dShort(p.session.date), tip: `${dShort(p.session.date)}: ${setsText(p.sets, p.entry.unit)}` }));
  const delta = pts.length > 1 ? Math.round((pts.at(-1).y - pts[0].y) * 10) / 10 : null;
  const sess = S.sessions.filter((s) => s.date >= from);
  const tot = sum(sess, (s) => s.duration);
  const { by, out } = buckets(from < first ? first : from);
  const bar = (y, unit, label, ref) => ({ type: 'bar', unit, label, ref, points: out.map((b, i) => ({ x: i, y: y(b), label: b.label, tip: b.tip })) });
  const tbl = (y) => [...out].reverse().map((b) => [b.tip, num(y(b))]);
  const cnt = (b) => b.sessions.length, mn = (b) => Math.round(sum(b.sessions, (s) => s.duration) / 60), vol = (b) => Math.round(sum(b.sessions, sessionVolume));
  const wks = by === 'week' ? out.filter((b) => b.target) : [];
  const hit = wks.filter((b) => b.done >= b.target).length;
  const target = weekProgress(today()).target;
  return h`${page('Progress')}
    <div class="filters">${segmented('range', RANGES, range, 'Date range')}<label class="sel"><span class="lab">Exercise</span><select data-chg="prog-ex">${options(ids.map((i) => [i, nameOf(i)]).sort((a, b) => a[1].localeCompare(b[1])), ex)}</select></label></div>
    <dl class="stats card"><div><dt>Workouts</dt><dd>${sess.length}</dd></div><div><dt>Time trained</dt><dd>${tot >= 7200 ? h`${num(tot / 3600)}<small> h</small>` : h`${Math.round(tot / 60)}<small> min</small>`}</dd></div><div><dt>Weight moved</dt><dd>${num(Math.round(sum(sess, sessionVolume)))}<small> kg</small></dd></div>${wks.length ? h`<div><dt>Weeks on target</dt><dd>${hit}<small> of ${wks.length}</small></dd></div>` : ''}</dl>
    <section class="card"><div class="card-head"><div><h2>${nameOf(ex)}</h2><p class="hint">${M.t}: ${M.of}${delta !== null ? `. ${delta > 0 ? 'Up' : delta < 0 ? 'Down' : 'No change'}${delta ? ` ${num(Math.abs(delta))} ${M.unit}` : ''} over this period` : ''}</p></div></div>
      ${avail.length > 1 ? segmented('metric', avail.map((k) => [k, METRICS[k].t]), metric, 'Measure') : ''}
      ${pts.length ? figure({ type: 'line', unit: M.unit, label: `${M.t} for ${nameOf(ex)}`, points: pts, height: 220 }, ['Date', M.t, 'Sets'], [...perf].reverse().map((p) => [dFull(p.session.date), `${num(M.f(p))} ${M.unit}`, setsText(p.sets, p.entry.unit)])) : h`<p>No sets of this exercise in this period. Try a longer range.</p>`}</section>
    <h2 class="sec">Main lifts</h2><div class="lifts">${KEY.map(([id, n]) => {
    const p = performances(id).filter(inRange), v = p.map(METRICS.weight.f), best = p.at(-1);
    return h`<button class="card lift" data-act="lift" data-id="${id}" ${raw(p.length ? '' : 'disabled')} aria-pressed="${String(id === ex)}"><span>${n}</span>${best ? h`<b>${num(v.at(-1))}<small> kg × ${METRICS.reps.f(best)}</small></b>${raw(spark(p.map(METRICS.max.f)))}<small>${p.length > 1 && v.at(-1) !== v[0] ? `${v.at(-1) > v[0] ? '+' : '−'}${num(Math.abs(v.at(-1) - v[0]))} kg since ${dShort(p[0].session.date)}` : plural(p.length, 'session')}</small>` : h`<small>Not recorded in this period</small>`}</button>`;
  })}</div>
    <h2 class="sec">All training</h2>
    <div class="grid"><section class="card"><h2>Workouts per ${by}</h2>${figure(bar(cnt, 'workouts', `Workouts per ${by}`, by === 'week' && target ? { v: target, name: 'Target' } : null), [by === 'week' ? 'Week' : 'Month', 'Workouts'], tbl(cnt))}</section>
    <section class="card"><h2>Minutes per ${by}</h2>${figure(bar(mn, 'min', `Minutes trained per ${by}`), [by === 'week' ? 'Week' : 'Month', 'Minutes'], tbl(mn))}</section>
    <section class="card"><h2>Volume per ${by}</h2><p class="hint">Weight × reps across every weighted set</p>${figure(bar(vol, 'kg', `Training volume per ${by}`), [by === 'week' ? 'Week' : 'Month', 'Volume (kg)'], tbl(vol))}</section></div>`;
}
on({
  range: ({ v }) => { range = v; render(); },
  metric: ({ v }) => { metric = v; render(); },
  lift: ({ id }) => { ex = id; if (location.hash !== '#/progress') history.replaceState(null, '', '#/progress'); render(); scrollTo(0, 0); },
});
onChange({ 'prog-ex': (v) => { ex = v; if (location.hash !== '#/progress') history.replaceState(null, '', '#/progress'); render(); } });
