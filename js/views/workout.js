import { S, exercise, exercises, owned, saveActive } from '../store.js';
import { planned, estimateTemplate, suggest, lastPerformance, setsText, setText, doneSets, estimate } from '../logic.js';
import * as W from '../session.js';
import { h, raw, today, clock, clamp, dShort, plural, esc, secs } from '../util.js';
import { icon, on, onChange, plate, stepper, sheet, closeSheet, ask, toast, render, go, page, segmented, parseNum, beep, unlockAudio, keepAwake, SAFETY } from '../ui.js';
import { animated, thumb } from '../figure.js';
import { isShort, target, itemLine, resumeCard } from './home.js';
import { allTemplates } from './plan.js';

// ---- Choosing a workout ----
function chooser() {
  const p = planned(today()), short = isShort();
  const card = (t, now) => h`<article class="card pick k-${t.kind}"><div class="hero-top">${plate(t.kind, 'solid', Math.round(estimateTemplate(t, { short }) / 60))}<div>${now ? h`<p class="over">Today's plan</p>` : ''}<h2>${t.name}</h2><p>${t.focus}</p></div></div>
    <ul class="mini">${t.items.map((x) => h`<li><span>${exercise(x.ex).name}</span><span>${itemLine(t, x)}</span></li>`)}</ul>
    <button class="btn ${now ? 'primary xl' : ''}" data-act="start" data-id="${t.id}" ${S.active || !t.items.length ? 'disabled' : ''}>${icon('play')}Start</button></article>`;
  return h`${page('Start workout', 'Today is loaded first. Any other workout works too, and the rest of your week stays put.')}
    ${resumeCard()}
    ${segmented('variant', [['20', 'Full workout'], ['10', '10-minute version']], short ? '10' : '20', 'Workout length')}
    ${p ? card(p.tpl, true) : ''}
    <h2 class="sec">${p ? 'Other workouts' : 'Workouts'}</h2><div class="grid">${allTemplates().filter((t) => t.id !== p?.tpl.id).map((t) => card(t))}</div>`;
}

// ---- The active workout ----
const RING = 2 * Math.PI * 88;
const ring = (left, total, kind, label) => h`<div class="ring k-${kind}" role="timer" aria-label="${label}"><svg viewBox="0 0 200 200" aria-hidden="true"><circle class="trk" cx="100" cy="100" r="88"/><circle id="arc" class="arc" cx="100" cy="100" r="88" stroke-dasharray="${RING}" stroke-dashoffset="${RING * (1 - clamp(left / total, 0, 1))}"/></svg><div><b id="count">${clock(Math.ceil(left))}</b><span>${label}</span></div></div>`;
const at = (a) => a.pausedAt || W.now();
const remain = (a, t) => Math.max(0, (t.end - at(a)) / 1000);

const PHASE = { warm: 'Warm-up', cool: 'Cooldown' };
const setWord = (c) => (c.entry.kind !== 'main' ? PHASE[c.entry.kind] : S.active.type === 'circuit' ? `Round ${c.n + 1} of ${c.entry.sets.length}` : S.active.type === 'mobility' ? 'Mobility' : `Set ${c.entry.sets.indexOf(c.set) + 1} of ${c.entry.sets.length}`);
const needsWeight = (e) => e.load !== 'none' && e.kind === 'main';
const loadUnit = { pair: 'kg each', single: 'kg', bar: 'kg' };

function draft(c) {
  const a = S.active, key = `${c.entry.ex}:${c.e}:${c.s}`;
  if (a.draft?.key !== key) a.draft = { key, ...W.prefill(c) };
  return a.draft;
}

function progressBar(a) {
  const cur = W.current();
  return h`<div class="segs" aria-hidden="true">${a.entries.map((e, i) => h`<span class="${e.kind} ${cur?.e === i ? 'cur' : ''}" style="flex:${e.sets.length}"><i style="width:${(100 * e.sets.filter((s) => s.done || s.skipped).length) / e.sets.length}%"></i></span>`)}</div>`;
}

function weightStepper(d) {
  const s = S.settings;
  return h`<div class="field"><span class="lab">Weight</span>${stepper({ id: 'aw', value: d.w, label: 'weight in kilograms', chg: 'aw', live: 'aw-live', step: s.increment, max: 300, first: s.minWeight, unit: loadUnit[W.current().entry.load], big: true })}</div>`;
}

function effort(a) {
  const l = a.lastDone;
  if (!S.settings.effort || !l) return '';
  const e = a.entries[l.e], s = e?.sets[l.s];
  if (!s?.done || e.kind !== 'main' || e.unit === 'time') return '';
  return h`<div class="effort"><p><b>${setText(s, e.unit)}</b> logged. How many more could you have done?</p><div class="chips" role="group" aria-label="Reps in reserve">${[0, 1, 2, 3, 4].map((v) => h`<button data-act="rir" data-v="${v}" aria-pressed="${String(s.rir === v)}">${v === 4 ? '4+' : v}</button>`)}</div></div>`;
}

const mini = (e, label) => h`<div class="next">${raw(thumb(exercise(e.ex)))}<div><small>${label}</small><b>${e.name}</b><span>${e.unit === 'time' ? `${secs(e.hi)}${e.side ? ' each side' : ''}` : `${target(e)} reps`.replace('each side reps', 'reps each side')}</span></div></div>`;

function restStage(a, c) {
  const d = draft(c), last = lastPerformance(c.entry.ex, a.id);
  return h`<div class="stage rest"><div class="col">${ring(remain(a, a.rest), a.rest.total, a.kind, W.isAuto(c.entry) ? 'Get ready' : 'Rest')}
      <div class="tri"><button class="btn" data-act="rest-add" data-v="-15">−15 s</button><button class="btn primary" data-act="rest-end">Start now</button><button class="btn" data-act="rest-add" data-v="15">+15 s</button></div></div>
    <div class="col">${effort(a)}<div class="card">${mini(c.entry, `Next: ${setWord(c)}`)}
      ${c.entry.kind === 'main' && last ? h`<p class="last">Last time: <b>${setsText(last.sets, last.entry.unit)}</b></p>` : ''}
      ${needsWeight(c.entry) && c.entry.unit !== 'time' ? h`<p class="hint">Set up ${d.w ? `${d.w} kg` : 'your weight'}${c.entry.load === 'pair' ? ' in each hand' : ''}.</p>` : ''}</div></div></div>`;
}

function tips(ex) {
  return h`<details class="howto" ${raw(matchMedia('(min-width: 900px)').matches ? 'open' : '')}><summary>How to do it</summary><ol>${ex.how.map((x) => h`<li>${x}</li>`)}</ol>${ex.cues.length ? h`<p><b>Focus on:</b> ${ex.cues.join('. ')}.</p>` : ''}${ex.bad.length ? h`<p><b>Avoid:</b> ${ex.bad.join('. ')}.</p>` : ''}</details>`;
}

function setStage(a, c) {
  const e = c.entry, ex = exercise(e.ex), d = draft(c), time = e.unit === 'time', main = e.kind === 'main';
  const last = main ? lastPerformance(e.ex, a.id) : null;
  const tip = main && a.type === 'strength' ? suggest(e.ex, e, a.id) : null;
  const wk = a.work, ph = wk?.phases[wk.i];
  const nx = W.upNext();
  const goal = time ? h`<b>${e.hi}</b> seconds${e.side ? ' each side' : ''}` : h`<b>${e.lo === e.hi ? e.hi : `${e.lo}–${e.hi}`}</b> reps${e.side ? ' each side' : ''}`;
  return h`<div class="stage">
    <div class="col">
      <div class="title"><p class="over">${setWord(c)}</p><h1>${e.name}</h1><p class="goal">${goal}</p></div>
      ${wk ? ring(remain(a, wk), ph.sec, a.kind, e.side ? ph.l : 'Keep going') : h`<div class="show">${raw(animated(ex))}</div>`}
      ${tips(ex)}
    </div>
    <div class="col">
      ${main && a.type === 'strength' ? h`<div class="prev">${last ? h`<p>Last time, ${dShort(last.session.date)}: <b>${setsText(last.sets, last.entry.unit)}</b></p>` : h`<p>First time recording this one.${needsWeight(e) ? ' Pick a weight that leaves two or three reps in the tank.' : ''}</p>`}
        ${tip ? h`<p class="tip-${tip.kind}">${icon(tip.kind === 'weight' ? 'arrowUp' : 'info')}<span>${tip.text}</span>${tip.next && d.w !== tip.next ? h`<button class="btn small" data-act="use-weight" data-v="${tip.next}">Use ${tip.next} kg</button>` : ''}</p>` : ''}</div>` : ''}
      ${needsWeight(e) ? weightStepper(d) : ''}
      ${!time ? h`<div class="field"><span class="lab">Reps${e.side ? ' each side' : ''}</span>${stepper({ id: 'ar', value: d.r, label: 'repetitions', chg: 'ar', live: 'ar-live', max: 200, big: true })}</div>` : ''}
      ${main && e.sets.length > 1 ? h`<ol class="sets" aria-label="Sets">${e.sets.map((s, i) => h`<li class="${s === c.set ? 'cur' : ''} ${s.done ? 'ok' : ''}"><button data-act="edit-set" data-e="${c.e}" data-s="${i}" ${s.done ? '' : 'disabled'}><small>${a.type === 'circuit' ? 'Round' : 'Set'} ${i + 1}</small>${s.done ? setText(s, e.unit).replace(' reps', '') : s.skipped ? 'Skipped' : s === c.set ? 'Now' : '–'}</button></li>`)}</ol>` : ''}
      <div class="cta">
        ${time ? (wk ? h`<button class="btn primary xl" data-act="work-stop">${icon('check')}Finish now</button>` : h`<button class="btn primary xl" data-act="work-start">${icon('play')}Start ${secs(e.hi)}${e.side ? ' each side' : ''}</button>`)
    : h`<button class="btn primary xl" data-act="complete">${icon('check')}Complete set</button>`}
        ${nx ? h`<p class="nextline">Next: <b>${nx.entry.name}</b>${nx.e === c.e ? `, set ${nx.s + 1}` : ''}</p>` : h`<p class="nextline">Last one. Then you are done.</p>`}
      </div>
    </div></div>`;
}

function active() {
  const a = S.active, c = W.current();
  if (c) draft(c);
  const mid = !c ? h`<div class="stage end"><div class="col">${plate(a.kind, 'full')}<h1>That's everything</h1><p>${clock(W.elapsed())} on the clock. Save it to see your summary.</p><button class="btn primary xl" data-act="finish">Finish and save</button></div></div>` : a.rest ? restStage(a, c) : setStage(a, c);
  return h`<section class="active k-${a.kind} ${a.pausedAt ? 'is-paused' : ''}">
    <header class="abar"><button class="icon-btn" data-act="leave" aria-label="Back to dashboard. Your workout stays open.">${icon('down')}</button><div><b>${a.name}</b><span id="elapsed">${clock(W.elapsed())}</span></div><button class="icon-btn" data-act="${a.pausedAt ? 'resume' : 'pause'}" aria-label="${a.pausedAt ? 'Resume' : 'Pause'} workout">${icon(a.pausedAt ? 'play' : 'pause')}</button></header>
    ${progressBar(a)}
    ${a.pausedAt ? h`<div class="stage end"><div class="col"><h1>Paused</h1><p>${a.away ? 'You were away for a while, so the clock stopped when you left. ' : ''}Everything so far is saved.</p><button class="btn primary xl" data-act="resume">${icon('play')}Resume</button><button class="btn" data-act="finish">Finish here</button><button class="btn quiet" data-act="discard">Discard workout</button></div></div>` : mid}
    <nav class="tools" aria-label="Workout tools">
      ${c && !a.pausedAt ? h`<button data-act="skip-set">${icon('skip')}Skip ${c.entry.kind === 'main' && a.type === 'strength' ? 'set' : 'this'}</button>
      ${c.entry.kind === 'main' ? h`<button data-act="swap" data-e="${c.e}">${icon('swap')}Swap</button>` : h`<button data-act="skip-phase" data-k="${c.entry.kind}">${icon('right')}Skip ${PHASE[c.entry.kind].toLowerCase()}</button>`}` : ''}
      <button data-act="overview">${icon('list')}Exercises</button><button data-act="notes">${icon('note')}Notes</button><button data-act="finish">${icon('check')}Finish</button></nav>
    <p class="fine">${SAFETY}</p></section>`;
}

export const workout = () => (S.active ? active() : chooser());

// ---- Live clock: updates text only, so typing is never interrupted ----
let beeped = null;
export function heartbeat() {
  const a = S.active;
  const showing = document.querySelector('.active');
  keepAwake(!!(a && !a.pausedAt && showing));
  if (!a) return;
  const ev = W.tick(a.draft?.w);
  if (ev) { beep(ev); beeped = null; if (showing) { if (document.getElementById('sheet').open) pending = true; else render(); } return; }
  if (!showing || a.pausedAt) return;
  document.getElementById('elapsed').textContent = clock(W.elapsed());
  const t = a.rest || a.work, el = document.getElementById('count');
  if (!t || !el) return;
  const left = remain(a, t), total = a.rest ? a.rest.total : a.work.phases[a.work.i].sec, n = Math.ceil(left);
  el.textContent = clock(n);
  document.getElementById('arc').setAttribute('stroke-dashoffset', RING * (1 - clamp(left / total, 0, 1)));
  if (n <= 3 && n > 0 && beeped !== n) { beeped = n; beep('tick'); }
}
// A timer can end while a sheet is open; refresh behind it once it closes.
let pending = false;
export const flush = () => { if (pending) { pending = false; render(); } };

// ---- Choosing a replacement ----
let picking = null;
export function pickExercise(title, { from, onPick }) {
  picking = onPick;
  const base = from && exercise(from);
  sheet(title, h`<input type="search" class="search" placeholder="Search all exercises" aria-label="Search exercises" data-live="pick-q" data-from="${from || ''}"><div id="picks">${pickList('', base)}</div>`);
}
function pickList(q, base) {
  const row = (e) => h`<li><button data-act="pick" data-id="${e.id}">${raw(thumb(e))}<span><b>${e.name}</b><small>${e.m.join(', ')}${owned(e) ? '' : '. Needs equipment you have not ticked'}</small></span></button></li>`;
  const all = exercises().filter((e) => e.id !== base?.id);
  const sect = (t, l) => (l.length ? h`<h3>${t}</h3><ul class="picks">${l.map(row)}</ul>` : '');
  if (q) { const hit = all.filter((e) => `${e.name} ${e.m.join(' ')}`.toLowerCase().includes(q)); return hit.length ? h`<ul class="picks">${hit.map(row)}</ul>` : h`<p>No exercise matches “${q}”. You can add your own in the library.</p>`; }
  const best = base ? base.alts.map(exercise).filter((e) => !e.missing).sort((x, y) => owned(y) - owned(x)) : [];
  const near = base ? all.filter((e) => e.cat === base.cat && !best.includes(e)) : [];
  return h`${sect('Good swaps', best)}${sect('Similar', near)}${sect(base ? 'Everything else' : 'All exercises', all.filter((e) => !best.includes(e) && !near.includes(e)))}`;
}
onChange({
  'pick-q': (v, d) => { document.getElementById('picks').innerHTML = pickList(v.trim().toLowerCase(), d.from && exercise(d.from)).s; },
  aw: (v, d, el) => { S.active.draft.w = parseNum(v); el.value = S.active.draft.w ?? ''; saveActive(); },
  ar: (v, d, el) => { const n = parseNum(v); S.active.draft.r = n === null ? null : Math.round(n); el.value = S.active.draft.r ?? ''; saveActive(); },
  notes: (v) => { S.active.notes = v; saveActive(); },
});
// Keep half-typed numbers too, without touching the field being typed in.
onChange({
  'aw-live': (v) => { S.active.draft.w = parseNum(v); saveActive(); },
  'ar-live': (v) => { const n = parseNum(v); S.active.draft.r = n === null ? null : Math.round(n); saveActive(); },
});
onChange({ 'notes-live': (v) => { S.active.notes = v; saveActive(); } });

function overview() {
  const a = S.active, cur = W.current();
  sheet('Exercises', h`<ul class="over-list">${a.entries.map((e, i) => {
    const done = doneSets(e).length, all = e.sets.length, sk = e.sets.every((s) => s.skipped || s.done) && done < all;
    return h`<li class="${cur?.e === i ? 'cur' : ''}"><button class="main" data-act="jump" data-e="${i}"><b>${e.name}</b><small>${PHASE[e.kind] ? `${PHASE[e.kind]}, ` : ''}${done === all ? 'done' : sk ? `skipped${done ? ` after ${plural(done, 'set')}` : ''}` : `${done} of ${plural(all, 'set')}`}${e.from ? `, instead of ${e.from}` : ''}</small></button>
      ${e.kind === 'main' ? h`<button class="icon-btn" data-act="add-set" data-e="${i}" aria-label="Add a set of ${e.name}">${icon('plus')}</button>${done < all ? h`<button class="icon-btn" data-act="swap" data-e="${i}" aria-label="Swap ${e.name}">${icon('swap')}</button><button class="icon-btn" data-act="skip-ex" data-e="${i}" aria-label="Skip ${e.name}">${icon('close')}</button>` : ''}` : ''}</li>`;
  })}</ul><p class="hint">Tap an exercise to jump to it. Use the cross to skip one completely.</p>`);
}

const guard = (fn) => (...x) => { unlockAudio(); if (S.active) fn(...x); };
export const wrapSets = (e, s) => ({ e: Number(e), s: Number(s) });
on({
  complete: guard(() => {
    const c = W.current();
    // Read the fields directly in case a value was typed but not yet committed.
    const w = needsWeight(c.entry) ? parseNum(document.getElementById('aw').value) : null;
    const r = parseNum(document.getElementById('ar').value);
    if (needsWeight(c.entry) && w === null) { toast('Add the weight first. Use 0 for bodyweight.'); document.getElementById('aw').focus(); return; }
    if (!r) { toast('Add your reps, or use Skip set.'); document.getElementById('ar').focus(); return; }
    W.completeSet({ w, r: Math.round(r) });
    beep('done');
    render();
    scrollTo(0, 0);
  }),
  'work-start': guard(() => {
    const c = W.current();
    if (needsWeight(c.entry) && S.active.draft.w === null) { toast('Add the weight first. Use 0 for bodyweight.'); return; }
    W.startWork(); beep('go'); render();
  }),
  'work-stop': guard(() => { W.stopWork(S.active.draft?.w ?? null); beep('done'); render(); }),
  'use-weight': guard(({ v }) => { S.active.draft.w = Number(v); saveActive(); render(); }),
  'skip-set': guard(() => { W.skipSet(); render(); }),
  'skip-phase': guard(({ k }) => { W.skipPhase(k); render(); }),
  'skip-ex': guard(({ e }) => { W.skipExercise(Number(e)); render(); overview(); }),
  'add-set': guard(({ e }) => { W.addSet(Number(e)); render(); overview(); }),
  jump: guard(({ e }) => { closeSheet(); if (!W.jumpTo(Number(e))) toast('Every set is done. Use + to add another.'); render(); }),
  swap: guard(({ e }) => {
    const i = Number(e), old = S.active.entries[i];
    pickExercise(`Swap ${old.name}`, { from: old.ex, onPick: (id) => { closeSheet(); if (W.substitute(i, id)) toast('Swapped for this workout only.'); render(); } });
  }),
  pick: ({ id }) => picking?.(id),
  rir: guard(({ v }) => {
    const l = S.active.lastDone, s = S.active.entries[l.e].sets[l.s];
    s.rir = s.rir === Number(v) ? null : Number(v);
    saveActive(); render();
  }),
  'rest-add': guard(({ v }) => { W.addRest(Number(v)); render(); }),
  'rest-end': guard(() => { W.endRest(); render(); }),
  pause: guard(() => { W.pause(); render(); }),
  resume: guard(() => { W.resume(); render(); }),
  leave: () => go('#/'),
  overview: guard(overview),
  notes: guard(() => sheet('Session notes', h`<textarea rows="6" data-live="notes-live" aria-label="Session notes" placeholder="Anything worth remembering next time">${S.active.notes}</textarea><button class="btn primary" data-act="close-sheet">Done</button>`)),
  'edit-set': guard(({ e, s }) => {
    const { e: ei, s: si } = wrapSets(e, s), en = S.active.entries[ei], st = en.sets[si];
    editSet(en, st, si, () => { saveActive(); render(); });
  }),
  finish: guard(async () => {
    const a = S.active;
    if (!W.hasWork()) {
      if (await ask('Nothing recorded yet', 'No sets have been completed, so there is nothing to save.', 'Discard workout', { danger: true })) { W.discard(); go('#/'); }
      return;
    }
    const left = a.entries.filter((e) => e.kind === 'main').some((e) => e.sets.some((s) => !s.done && !s.skipped));
    if (left && !(await ask('Finish early?', 'The sets you completed will be saved. The rest will be marked as not done.', 'Finish and save'))) return;
    const rec = await W.finish();
    if (!rec) return;
    keepAwake(false);
    location.hash = `#/session/${rec.id}/new`;
  }),
  discard: guard(async () => { if (await ask('Discard this workout?', 'Everything recorded in it will be deleted.', 'Discard', { danger: true })) { W.discard(); go('#/'); render(); } }),
});

/** Shared editor for one logged set, used live and in history. */
export function editSet(entry, set, i, done) {
  const time = entry.unit === 'time';
  sheet(`${entry.name}, set ${i + 1}`, h`<div class="stack">
    ${entry.load !== 'none' ? h`<div class="field"><span class="lab">Weight</span>${stepper({ id: 'ew', value: set.w, label: 'weight in kilograms', chg: 'none', step: S.settings.increment, max: 300, first: S.settings.minWeight, unit: loadUnit[entry.load], big: true })}</div>` : ''}
    <div class="field"><span class="lab">${time ? 'Seconds' : 'Reps'}${entry.side ? ' each side' : ''}</span>${stepper({ id: 'er', value: set.r, label: time ? 'seconds' : 'repetitions', chg: 'none', step: time ? 5 : 1, max: 3600, big: true })}</div>
    ${S.settings.effort && !time ? h`<label class="field"><span class="lab">Reps in reserve</span><select id="erir"><option value="">Not recorded</option>${[0, 1, 2, 3, 4].map((v) => h`<option value="${v}" ${raw(set.rir === v ? 'selected' : '')}>${v === 4 ? '4 or more' : v}</option>`)}</select></label>` : ''}
    <button class="btn primary" data-act="save-set">Save set</button></div>`);
  onSaveSet = () => {
    const r = parseNum(document.getElementById('er').value), we = document.getElementById('ew'), ri = document.getElementById('erir');
    if (!r) { toast(`Add the ${time ? 'seconds' : 'reps'}.`); return; }
    set.done = true;
    set.r = Math.round(r);
    if (we) set.w = parseNum(we.value);
    if (ri) set.rir = ri.value === '' ? null : Number(ri.value);
    closeSheet();
    done();
  };
}
let onSaveSet = null;
on({ 'save-set': () => onSaveSet?.() });
