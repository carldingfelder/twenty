import { S, putSession, deleteSession } from '../store.js';
import { dayStatus, STATUS, planned, sessionsOn, weekProgress, sessionVolume, mainEntries, doneSets, setText, setsText, suggest, performances } from '../logic.js';
import { h, raw, today, addDays, weekStart, dLong, dFull, dShort, dMonth, mins, num, sum, plural, DAYS, parseDay, ymd } from '../util.js';
import { icon, on, onChange, plate, render, go, page, ask, toast, safety } from '../ui.js';
import { editSet } from './workout.js';

let month = null, picked = null;
const shift = (m, n) => { const d = parseDay(m); return ymd(new Date(d.getFullYear(), d.getMonth() + n, 1)); };
const MARK = { full: 'full', short: 'short', partial: 'partial', skipped: 'skipped', missed: 'missed' };

export function sessionRow(s) {
  const m = mainEntries(s), v = sessionVolume(s);
  return h`<li><a href="#/session/${s.id}">${plate(s.kind, s.status)}<span>${s.name}<small>${dFull(s.date)}. ${STATUS[s.status]}, ${mins(s.duration)}, ${plural(sum(m, (e) => doneSets(e).length), 'set')}${v ? `, ${num(v)} kg` : ''}</small></span>${icon('right')}</a></li>`;
}

export function history() {
  const now = today();
  month ??= `${now.slice(0, 7)}-01`;
  picked ??= now;
  const first = weekStart(month), next = shift(month, 1), cells = [];
  for (let d = first; d < next || cells.length % 7; d = addDays(d, 1)) cells.push(d);
  const inMonth = S.sessions.filter((s) => s.date >= month && s.date < next);
  const count = (st) => cells.filter((d) => d >= month && d < next && dayStatus(d) === st).length;
  const weeks = [];
  for (let w = first; w < next; w = addDays(w, 7)) if (w <= now) weeks.push(weekProgress(w));
  const st = dayStatus(picked), on_ = sessionsOn(picked), p = planned(picked);
  return h`${page('History', S.sessions.length ? `${plural(S.sessions.length, 'workout')} recorded` : 'Your workouts will appear here')}
    <div class="cols"><div class="stack-lg"><section class="card"><div class="card-head"><button class="icon-btn" data-act="month" data-d="-1" aria-label="Previous month">${icon('left')}</button><h2>${dMonth(month)}</h2><button class="icon-btn" data-act="month" data-d="1" aria-label="Next month" ${raw(next > now ? 'disabled' : '')}>${icon('right')}</button></div>
      <div class="cal"><div class="cal-h" aria-hidden="true">${DAYS.map((d) => h`<span>${d.slice(0, 3)}</span>`)}</div>
      <div class="cal-g">${cells.map((d) => {
    const s = dayStatus(d), done = sessionsOn(d).at(-1), out = d < month || d >= next;
    return h`<button class="${out ? 'out' : ''} ${d === now ? 'now' : ''}" data-act="pick-day" data-d="${d}" aria-pressed="${String(d === picked)}" aria-label="${dLong(d)}${STATUS[s] ? `: ${STATUS[s]}` : ''}"><span>${Number(d.slice(8))}</span>${plate(done?.kind || 'other', MARK[s] || (s === 'rest' ? 'dot' : s === 'none' ? 'none' : 'empty'))}</button>`;
  })}</div></div>
      <ul class="legend">${['full', 'short', 'partial', 'skipped', 'missed'].map((k) => h`<li>${plate(k === 'skipped' || k === 'missed' ? 'other' : 'upper', k)}${STATUS[k]}</li>`)}<li>${plate('other', 'dot')}Rest or optional</li></ul></section>
      <section class="card"><h2>${dLong(picked)}</h2>${on_.length ? h`<ul class="lines">${on_.map(sessionRow)}</ul>` : h`<p>${{ missed: `Missed: ${p?.tpl.name}. It was not moved to another day.`, skipped: `Skipped${p ? `: ${p.tpl.name}` : ''}.`, today: `Planned: ${p?.tpl.name}.`, upcoming: `Planned: ${p?.tpl.name}${p?.optional ? ' (optional)' : ''}.`, none: 'Before you started using the app.' }[st] || (p ? `Rest day. ${p.tpl.name} was optional.` : 'Rest day.')}</p>`}</section></div>
    <div class="stack-lg"><section class="card"><h2>${dMonth(month)} summary</h2><dl class="stats"><div><dt>Workouts</dt><dd>${inMonth.length}</dd></div><div><dt>Time trained</dt><dd>${num(Math.round(sum(inMonth, (s) => s.duration) / 60))}<small> min</small></dd></div><div><dt>Weight moved</dt><dd>${num(Math.round(sum(inMonth, sessionVolume)))}<small> kg</small></dd></div><div><dt>Shortened</dt><dd>${inMonth.filter((s) => s.status !== 'full').length}</dd></div><div><dt>Missed</dt><dd>${count('missed')}</dd></div><div><dt>Skipped</dt><dd>${count('skipped')}</dd></div></dl></section>
      <section class="card"><h2>By week</h2><table><thead><tr><th>Week of</th><th class="n">Priority</th><th class="n">Workouts</th><th class="n">Minutes</th></tr></thead><tbody>${weeks.reverse().map((w) => h`<tr><td>${dShort(w.start)}</td><td class="n">${w.target ? `${w.done} of ${w.target}` : '–'}</td><td class="n">${w.sessions.length}</td><td class="n">${Math.round(w.seconds / 60)}</td></tr>`)}</tbody></table></section>
      ${inMonth.length ? h`<section class="card"><h2>Workouts</h2><ul class="lines">${[...inMonth].reverse().map(sessionRow)}</ul></section>` : ''}</div></div>`;
}
on({
  month: ({ d }) => { month = shift(month, Number(d)); const now = today(); picked = now.startsWith(month.slice(0, 7)) ? now : month; render(); },
  'pick-day': ({ d }) => { picked = d; render(); },
});

// ---- One workout: doubles as the end-of-workout summary ----
const COMFORT = ['Painful', 'Uneasy', 'Okay', 'Good', 'Great'];
export function session(id, fresh) {
  const s = S.sessions.find((x) => x.id === id);
  if (!s) return h`${page('Workout not found')}<a class="btn" href="#/history">Back to history</a>`;
  const main = mainEntries(s), v = sessionVolume(s);
  const doneEx = main.filter((e) => doneSets(e).length).length;
  const latest = (ex) => performances(ex).at(-1)?.session.id === s.id;
  return h`${fresh ? '' : h`<a class="back" href="#/history">${icon('left')}History</a>`}
    <header class="page-head sum k-${s.kind}">${plate(s.kind, s.status)}<div><p class="over">${fresh ? 'Workout saved' : dFull(s.date)}</p><h1>${s.name}</h1><p>${STATUS[s.status]}${s.status === 'short' && s.endedEarly ? ', ended early' : ''}</p></div></header>
    <dl class="stats card"><div><dt>Duration</dt><dd>${Math.floor(s.duration / 60)}<small> min ${s.duration % 60} s</small></dd></div><div><dt>Exercises</dt><dd>${doneEx}<small> of ${main.length}</small></dd></div><div><dt>Sets</dt><dd>${sum(main, (e) => doneSets(e).length)}<small> of ${sum(main, (e) => e.sets.length)}</small></dd></div>${v ? h`<div><dt>Weight moved</dt><dd>${num(v)}<small> kg</small></dd></div>` : ''}</dl>
    <div class="cols"><div class="stack-lg"><section class="card"><h2>Recorded</h2>${main.map((e) => {
    const i = s.entries.indexOf(e), tip = s.type === 'strength' && doneSets(e).length && latest(e.ex) ? suggest(e.ex, e) : null;
    return h`<div class="rec"><h3>${e.name}</h3><p class="hint">Target ${e.lo === e.hi ? e.hi : `${e.lo}–${e.hi}`} ${e.unit === 'time' ? 'seconds' : 'reps'}${e.side ? ' each side' : ''}${e.load === 'pair' ? ', weight per dumbbell' : ''}${e.from ? `. Instead of ${e.from}` : ''}</p>
      <ol class="sets">${e.sets.map((x, k) => h`<li class="${x.done ? 'ok' : ''}"><button data-act="hist-set" data-id="${s.id}" data-e="${i}" data-s="${k}"><small>Set ${k + 1}</small>${x.done ? setText(x, e.unit).replace(' reps', '') : 'Not done'}${x.done && x.rir !== null && x.rir !== undefined ? h`<em>${x.rir === 4 ? '4+' : x.rir} left</em>` : ''}</button></li>`)}</ol>
      ${tip ? h`<p class="tip-${tip.kind}">${icon(tip.kind === 'weight' ? 'arrowUp' : 'info')}<span>Next time: ${tip.text}</span></p>` : ''}</div>`;
  })}</section></div>
    <div class="stack-lg"><section class="card form"><h2>How did your shoulder feel?</h2><div class="chips wide" role="group" aria-label="Shoulder comfort">${COMFORT.map((c, i) => h`<button data-act="comfort" data-id="${s.id}" data-v="${i + 1}" aria-pressed="${String(s.shoulder?.score === i + 1)}"><b>${i + 1}</b>${c}</button>`)}</div>
      <label><span class="lab">Shoulder notes</span><textarea rows="2" data-chg="sh-note" data-id="${s.id}" placeholder="Optional">${s.shoulder?.note || ''}</textarea></label>${s.shoulder?.score && s.shoulder.score <= 2 ? safety() : ''}
      <label><span class="lab">Session notes</span><textarea rows="3" data-chg="s-note" data-id="${s.id}" placeholder="Optional">${s.notes || ''}</textarea></label></section>
      <div class="actions">${fresh ? h`<a class="btn primary" href="#/">Done</a><a class="btn" href="#/progress">See progress</a>` : ''}<button class="btn quiet" data-act="del-session" data-id="${s.id}">${icon('trash')}Delete workout</button></div></div></div>`;
}
const find = (id) => S.sessions.find((s) => s.id === id);
on({
  comfort: async ({ id, v }) => { const s = find(id), n = Number(v); s.shoulder = { note: '', ...s.shoulder, score: s.shoulder?.score === n ? null : n }; await putSession(s); render(); },
  'hist-set': ({ id, e, s }) => { const x = find(id), en = x.entries[e]; editSet(en, en.sets[s], Number(s), async () => { await putSession(x); toast('Set updated.'); render(); }); },
  'del-session': async ({ id }) => { if (await ask('Delete this workout?', 'It will be removed from your history and charts. This cannot be undone.', 'Delete', { danger: true })) { await deleteSession(id); go('#/history'); } },
});
onChange({
  'sh-note': async (v, { id }) => { const s = find(id); s.shoulder = { score: null, ...s.shoulder, note: v }; await putSession(s); toast('Saved.'); },
  's-note': async (v, { id }) => { const s = find(id); s.notes = v; await putSession(s); toast('Saved.'); },
});
