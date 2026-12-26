import { S, save, exercise } from '../store.js';
import { planned, dayStatus, sessionsOn, weekProgress, estimateTemplate, suggest, STATUS, mainEntries, doneSets } from '../logic.js';
import { h, today, addDays, dLong, dow, DAYS, mins, plural, dayDiff, sum, secs, num } from '../util.js';
import { KINDS } from '../programme.js';
import { icon, on, plate, safety, segmented, render, toast, go, page } from '../ui.js';
import { elapsed } from '../session.js';
import * as W from '../session.js';

let short = false;
export const isShort = () => short;
export const setShort = (v) => { short = v; };

export const target = (x) => `${x.lo === x.hi ? x.hi : `${x.lo}–${x.hi}`}${x.unit === 'time' ? ' s' : ''}${x.side ? ' each side' : ''}`;
export const itemLine = (tpl, x) => (tpl.type === 'strength' ? `${x.sets} × ${target(x)}` : secs(x.hi));

export function resumeCard() {
  const a = S.active;
  if (!a) return '';
  const main = a.entries.filter((e) => e.kind === 'main');
  return h`<section class="card resume">
    <div><h2>${a.name} in progress</h2><p>${sum(main, (e) => doneSets(e).length)} of ${sum(main, (e) => e.sets.length)} sets, ${mins(elapsed(a))}${a.date !== today() ? `, started ${dLong(a.date)}` : ''}</p></div>
    <a class="btn primary" href="#/workout">${icon('play')}Resume workout</a></section>`;
}

function hero(date) {
  const p = planned(date), st = dayStatus(date), done = sessionsOn(date).at(-1);
  if (done) {
    const next = [1, 2, 3, 4, 5, 6, 7].map((n) => addDays(date, n)).find((d) => planned(d));
    const np = next && planned(next);
    const main = mainEntries(done);
    return h`<section class="card hero done k-${done.kind}"><div class="hero-top">${plate(done.kind, done.status)}<div><p class="over">${STATUS[done.status]} today</p><h2>${done.name}</h2></div></div>
      <p>${mins(done.duration)}, ${plural(sum(main, (e) => doneSets(e).length), 'set')} recorded.${np ? ` Next up: ${np.tpl.name} on ${DAYS[dow(next)]}.` : ''}</p>
      <div class="actions"><a class="btn" href="#/session/${done.id}">View summary</a><a class="btn quiet" href="#/workout">Train again</a></div></section>`;
  }
  if (!p) return h`<section class="card hero"><div class="hero-top">${plate('other')}<div><p class="over">Today</p><h2>Rest day</h2></div></div><p>Nothing is scheduled. You can still pick any workout if you feel like moving.</p><div class="actions"><a class="btn" href="#/workout">Choose a workout</a></div></section>`;
  const { tpl } = p;
  if (st === 'skipped') return h`<section class="card hero"><div class="hero-top">${plate(tpl.kind, 'skipped')}<div><p class="over">Skipped today</p><h2>${tpl.name}</h2></div></div><p>The rest of the week stays as planned.</p><div class="actions"><button class="btn" data-act="unskip">Undo skip</button></div></section>`;
  const est = estimateTemplate(tpl, { short });
  return h`<section class="card hero k-${tpl.kind}">
    <div class="hero-top">${plate(tpl.kind, 'solid', Math.round(est / 60))}<div><p class="over">Today${p.optional ? ', optional' : ''}</p><h2>${tpl.name}</h2><p>${tpl.focus}</p></div></div>
    ${segmented('variant', [['20', 'Full workout'], ['10', '10-minute version']], short ? '10' : '20', 'Workout length')}
    <ul class="mini">${tpl.items.map((x) => h`<li><span>${exercise(x.ex).name}</span><span>${itemLine(tpl, x)}</span></li>`)}</ul>
    ${short ? h`<p class="hint">The short version trims the warm-up and keeps the main exercises.</p>` : ''}
    <button class="btn primary xl" data-act="start" data-id="${tpl.id}" ${S.active ? 'disabled' : ''}>${icon('play')}Start, about ${Math.round(est / 60)} min</button>
    <div class="actions"><a class="btn quiet" href="#/workout">Different workout</a><button class="btn quiet" data-act="skip-day">Skip today</button></div></section>`;
}

export function weekStrip(date) {
  const wk = weekProgress(date), now = today();
  return h`<ol class="week">${wk.days.map((d, i) => {
    const s = dayStatus(d), p = planned(d), done = sessionsOn(d).at(-1);
    const kind = done?.kind || p?.tpl.kind || 'other';
    const state = ['full', 'short', 'partial', 'missed', 'skipped'].includes(s) ? s : p ? (p.optional ? 'optional' : '') : 'empty';
    const name = done?.name || p?.tpl.name || 'Rest';
    return h`<li class="${d === now ? 'now' : ''}"><a href="${done ? `#/session/${done.id}` : '#/plan'}" aria-label="${DAYS[i]}: ${name}. ${STATUS[s]}"><b>${DAYS[i].slice(0, 3)}</b>${plate(kind, state)}<span>${name === 'Rest' ? 'Rest' : { cardio: 'Circuit', other: 'Workout' }[kind] || KINDS[kind]}</span></a></li>`;
  })}</ol>`;
}

function ready() {
  const seen = new Set(), out = [];
  for (const t of new Set(S.plan.days[S.plan.mode].filter(Boolean).flatMap((d) => (d.t === 'rotate' ? ['fullA', 'fullB'] : [d.t])))) {
    for (const x of S.templates[t]?.items || []) {
      if (seen.has(x.ex)) continue;
      seen.add(x.ex);
      const s = suggest(x.ex, x);
      if (s?.kind === 'weight') out.push({ x, s });
    }
  }
  const now = new Set(planned(today())?.tpl.items.map((x) => x.ex));
  return out.sort((a, b) => now.has(b.x.ex) - now.has(a.x.ex));
}

export function home() {
  const date = today(), wk = weekProgress(date), up = ready();
  const b = S.meta.lastBackup, since = b ? S.sessions.filter((s) => s.endedAt > Date.parse(b)).length : S.sessions.length;
  const left = wk.target - wk.done;
  return h`${page(dLong(date), wk.target ? (left > 0 ? `${plural(left, 'priority workout')} to go this week` : 'Priority workouts done for the week') : 'No priority workouts this week')}
    <div class="cols"><div class="stack-lg">${resumeCard()}${hero(date)}</div>
    <div class="stack-lg">
      <section class="card"><div class="card-head"><h2>This week</h2><a href="#/plan">Weekly plan</a></div>${weekStrip(date)}
        <dl class="stats"><div><dt>Priority workouts</dt><dd>${wk.done}<small> of ${wk.target}</small></dd></div><div><dt>Time trained</dt><dd>${num(Math.round(wk.seconds / 60))}<small> min</small></dd></div><div><dt>All workouts</dt><dd>${wk.sessions.length}</dd></div></dl></section>
      ${up.length ? h`<section class="card"><div class="card-head"><h2>Ready to go heavier</h2></div><ul class="lines">${up.slice(0, 4).map(({ x, s }) => h`<li><a href="#/exercise/${x.ex}"><span>${exercise(x.ex).name}<small>${s.text}</small></span>${icon('right')}</a></li>`)}</ul>${up.length > 4 ? h`<p class="hint">And ${plural(up.length - 4, 'other exercise')}. You will see the suggestion when you get to each one.</p>` : ''}</section>` : ''}
      ${since >= 8 && (!b || dayDiff(b.slice(0, 10), date) > 14) ? h`<section class="card note"><p>${plural(since, 'workout')} ${since === 1 ? 'has' : 'have'} not been backed up. Your history is stored only on this device.</p><button class="btn" data-act="backup">Back up now</button></section>` : ''}
      ${safety()}
    </div></div>`;
}

on({
  variant: ({ v }) => { short = v === '10'; render(); },
  start: ({ id }) => { if (S.active) { go('#/workout'); return; } W.begin(S.templates[id], { short }); short = false; go('#/workout'); render(); },
  'skip-day': async () => { S.skips[today()] = true; await save('skips'); toast('Skipped. Tomorrow stays as planned.'); render(); },
  unskip: async () => { delete S.skips[today()]; await save('skips'); render(); },
});
