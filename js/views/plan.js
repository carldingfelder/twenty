import { S, save, exercise, exercises, owned, changePlan, resetProgramme, originalTemplate } from '../store.js';
import { planned, estimateTemplate, STATUS, dayStatus, weekProgress } from '../logic.js';
import { KINDS } from '../programme.js';
import { h, raw, uid, clone, DAYS, dow, today, dShort, clamp, secs } from '../util.js';
import { icon, on, onChange, plate, stepper, sheet, closeSheet, ask, toast, render, go, page, segmented, options, parseNum } from '../ui.js';
import { itemLine } from './home.js';
import { pickExercise } from './workout.js';

export const allTemplates = () => Object.values(S.templates);
const days = () => S.plan.days[S.plan.mode];
const slotName = (s) => (!s ? 'Rest' : s.t === 'rotate' ? 'Full Body A/B' : S.templates[s.t]?.name || 'Rest');

const MODES = {
  5: 'Monday to Friday are the priority. Saturday and Sunday are optional extras.',
  4: 'The four strength sessions are the priority. Shoulder stability work is added to upper-body warm-ups, and the other days become optional.',
  3: 'Full Body A and B alternate across three days, so a missed day never leaves a gap.',
};

export function plan() {
  const wk = weekProgress(today()), now = dow(today());
  return h`${page('Weekly plan', 'Missed days stay where they are. Tomorrow is always tomorrow’s workout.')}
    <section class="card"><h2>How many days can you train?</h2>${segmented('mode', [['5', '5 days'], ['4', '4 days'], ['3', '3 days']], String(S.plan.mode), 'Training days per week')}<p class="hint">${MODES[S.plan.mode]}</p></section>
    <div class="days">${DAYS.map((name, i) => {
    const slot = days()[i], date = wk.days[i];
    const tpl = slot && (slot.t === 'rotate' ? planned(date)?.tpl || S.templates.fullA : S.templates[slot.t]);
    const st = dayStatus(date);
    return h`<article class="card day ${i === now ? 'now' : ''} k-${tpl?.kind || 'other'}">
      <div class="hero-top">${plate(tpl?.kind || 'other', tpl ? (slot.p === 'optional' ? 'optional' : 'solid') : 'empty', tpl ? Math.round(estimateTemplate(tpl) / 60) : '')}
        <div><p class="over">${name}${['full', 'short', 'partial', 'missed', 'skipped', 'today'].includes(st) ? `, ${STATUS[st].toLowerCase()}` : ''}</p><h2>${tpl ? tpl.name : 'Rest day'}</h2>${tpl ? h`<p>${slot.p === 'optional' ? 'Optional. ' : ''}${slot.t === 'rotate' ? 'Alternates with the other full-body day. ' : ''}${tpl.focus}</p>` : ''}</div></div>
      ${tpl ? h`<ul class="mini">${tpl.items.map((x) => h`<li><a href="#/exercise/${x.ex}">${exercise(x.ex).name}</a><span>${itemLine(tpl, x)}</span></li>`)}</ul>` : ''}
      <div class="actions">${tpl ? h`<a class="btn small" href="#/edit/${tpl.id}">${icon('edit')}Edit</a><button class="btn small" data-act="move-day" data-i="${i}">${icon('swap')}Move</button>` : ''}<button class="btn small" data-act="change-day" data-i="${i}">Change</button></div></article>`;
  })}</div>
    <h2 class="sec">All workout templates</h2>
    <ul class="lines card">${allTemplates().map((t) => h`<li><a href="#/edit/${t.id}">${plate(t.kind, 'solid', Math.round(estimateTemplate(t) / 60))}<span>${t.name}<small>${t.items.length} exercises${originalTemplate(t.id) ? '' : ', your template'}</small></span>${icon('right')}</a></li>`)}</ul>
    <div class="actions"><button class="btn" data-act="new-template">${icon('plus')}New template</button><button class="btn quiet" data-act="reset-plan">Restore original programme</button></div>`;
}

on({
  mode: async ({ v }) => { await changePlan((p) => { p.mode = Number(v); }); toast(`Switched to the ${v}-day plan.`); render(); },
  'move-day': ({ i }) => sheet(`Move ${slotName(days()[i])}`, h`<p>The two days swap places, from today onwards.</p><ul class="lines">${DAYS.map((n, j) => (j === Number(i) ? '' : h`<li><button data-act="do-move" data-i="${i}" data-j="${j}"><span>${n}<small>Swaps with ${slotName(days()[j])}</small></span>${icon('right')}</button></li>`))}</ul>`),
  'do-move': async ({ i, j }) => { closeSheet(); await changePlan((p) => { const d = p.days[p.mode]; [d[i], d[j]] = [d[j], d[i]]; }); toast(`Moved to ${DAYS[j]}.`); render(); },
  'change-day': ({ i }) => {
    const s = days()[i];
    sheet(DAYS[i], h`${s ? h`<label class="row toggle"><span>Priority workout<small>Counts towards your weekly target, and shows as missed if not done</small></span><input type="checkbox" role="switch" data-chg="day-core" data-i="${i}" ${raw(s.p === 'core' ? 'checked' : '')}></label>` : ''}
      <ul class="lines">${[null, 'rotate', ...allTemplates().map((t) => t.id)].map((t) => h`<li><button data-act="set-day" data-i="${i}" data-t="${t || ''}">${plate(t === 'rotate' ? 'core' : S.templates[t]?.kind || 'other', t ? 'solid' : 'empty')}<span>${slotName(t && { t })}${(s?.t || null) === t ? h`<small>Current</small>` : ''}</span></button></li>`)}</ul>`);
  },
  'set-day': async ({ i, t }) => { closeSheet(); await changePlan((p) => { const d = p.days[p.mode]; d[i] = t ? { t, p: d[i]?.p || 'core' } : null; }); render(); },
  'reset-plan': async () => {
    if (!(await ask('Restore the original programme?', 'The built-in workouts and weekly schedule go back to how they started. Your history, own templates and own exercises are kept.', 'Restore', { danger: true }))) return;
    await resetProgramme(); toast('Original programme restored.'); render();
  },
  'new-template': async () => {
    const id = uid();
    S.templates[id] = { id, name: 'My workout', focus: '', kind: 'other', type: 'strength', warm: clone(S.templates.upperA.warm), cool: clone(S.templates.upperA.cool), items: [], custom: true };
    await save('templates'); go(`#/edit/${id}`);
  },
});
onChange({ 'day-core': async (v, { i }) => { await changePlan((p) => { p.days[p.mode][i].p = v ? 'core' : 'optional'; }); render(); } });

// ---- Template editor: every change saves straight away ----
let cur = null;
const T = () => S.templates[cur];
const commit = async () => { await save('templates'); render(); };

function moves(key, label) {
  const t = T();
  return h`<section class="card"><div class="card-head"><h2>${label}</h2><button class="btn small" data-act="add-move" data-k="${key}">${icon('plus')}Add</button></div>
    ${t[key].length ? t[key].map((m, i) => h`<div class="row"><span>${exercise(m.ex).name}</span>${stepper({ id: `${key}${i}`, value: m.sec, label: `seconds of ${exercise(m.ex).name}`, chg: 'move-sec', step: 5, min: 5, max: 900, unit: 's', data: { k: key, i } })}<button class="icon-btn" data-act="del-move" data-k="${key}" data-i="${i}" aria-label="Remove ${exercise(m.ex).name}">${icon('trash')}</button></div>`) : h`<p class="hint">None. This template goes straight ${key === 'warm' ? 'into the exercises' : 'to the summary'}.</p>`}</section>`;
}

export function editor(id) {
  cur = id;
  const t = T();
  if (!t) return h`${page('Template not found')}<a class="btn" href="#/plan">Back to weekly plan</a>`;
  const circuit = t.type === 'circuit', est = estimateTemplate(t) / 60;
  return h`<a class="back" href="#/plan">${icon('left')}Weekly plan</a>${page(t.name, `About ${Math.round(est)} minutes. Changes save as you make them.`)}
    ${est > 24 ? h`<p class="hint warn">This is running past 20 minutes. Trim a set, shorten rests, or pair two exercises as a superset.</p>` : ''}
    <section class="card form"><label><span class="lab">Name</span><input data-chg="t-name" value="${t.name}" maxlength="60"></label><label><span class="lab">Focus</span><input data-chg="t-focus" value="${t.focus}" maxlength="120"></label>
      <div class="two"><label><span class="lab">Category</span><select data-chg="t-kind">${options(Object.entries(KINDS), t.kind)}</select></label><label><span class="lab">Format</span><select data-chg="t-type">${options([['strength', 'Sets and reps'], ['circuit', 'Timed circuit'], ['mobility', 'Timed mobility']], t.type)}</select></label></div></section>
    ${circuit ? h`<section class="card"><h2>Circuit</h2>
      <div class="row"><span>Rounds</span>${stepper({ id: 'rounds', value: t.rounds ?? 3, label: 'rounds', chg: 't-num', min: 1, max: 10, data: { k: 'rounds' } })}</div>
      <div class="row"><span>Rest after each round</span>${stepper({ id: 'rr', value: t.roundRest ?? 40, label: 'round rest seconds', chg: 't-num', step: 5, max: 300, unit: 's', data: { k: 'roundRest' } })}</div>
      <div class="row"><span>Changeover between exercises</span>${stepper({ id: 'chg', value: t.change ?? 10, label: 'changeover seconds', chg: 't-num', step: 5, max: 60, unit: 's', data: { k: 'change' } })}</div></section>` : ''}
    ${moves('warm', 'Warm-up')}
    <h2 class="sec">Exercises</h2>
    ${t.items.map((x, i) => {
    const e = exercise(x.ex), time = x.unit === 'time', last = i === t.items.length - 1;
    const st = (k, label, o = {}) => h`<div class="cell"><span class="lab">${label}</span>${stepper({ id: `${k}${i}`, value: x[k], label: `${label} for ${e.name}`, chg: 'item-num', data: { i, k }, ...o })}</div>`;
    return h`<section class="card item"><div class="card-head"><h3>${e.name}${owned(e) ? '' : h`<small class="warn">Needs equipment you have not ticked in Settings</small>`}</h3><div class="tight"><button class="icon-btn" data-act="item-move" data-i="${i}" data-d="-1" aria-label="Move ${e.name} up" ${raw(i ? '' : 'disabled')}>${icon('up')}</button><button class="icon-btn" data-act="item-move" data-i="${i}" data-d="1" aria-label="Move ${e.name} down" ${raw(last ? 'disabled' : '')}>${icon('down')}</button></div></div>
      <div class="cells">${t.type === 'strength' ? st('sets', 'Sets', { min: 1, max: 10 }) : ''}${time ? st('hi', 'Seconds', { step: t.type === 'mobility' ? 30 : 5, min: 5, max: 1200, unit: 's' }) : h`${st('lo', 'Reps from', { min: 1, max: 100 })}${st('hi', 'Reps to', { min: 1, max: 100 })}`}${circuit ? '' : st('rest', 'Rest', { step: 5, max: 600, unit: 's' })}</div>
      ${t.type === 'strength' ? h`<div class="checks"><label><input type="checkbox" data-chg="item-flag" data-k="side" data-i="${i}" ${raw(x.side ? 'checked' : '')}> Each side</label><label><input type="checkbox" data-chg="item-flag" data-k="time" data-i="${i}" ${raw(time ? 'checked' : '')}> Timed</label>${last ? '' : h`<label><input type="checkbox" data-chg="item-flag" data-k="ss" data-i="${i}" ${raw(x.ss ? 'checked' : '')}> Superset with next</label>`}</div>` : ''}
      <div class="actions"><button class="btn small" data-act="item-swap" data-i="${i}">${icon('swap')}Substitute</button><button class="btn small quiet" data-act="item-del" data-i="${i}">${icon('trash')}Remove</button></div></section>${x.ss && !last && t.type === 'strength' ? h`<p class="ss">${icon('link')}Superset</p>` : ''}`;
  })}
    <button class="btn" data-act="item-add">${icon('plus')}Add exercise</button>
    ${moves('cool', 'Cooldown')}
    <div class="actions"><button class="btn" data-act="save-as">Save a copy as a new template</button>${originalTemplate(id) ? h`<button class="btn quiet" data-act="reset-template">Restore original</button>` : h`<button class="btn quiet" data-act="del-template">Delete template</button>`}</div>`;
}

const blank = (id) => {
  const e = exercise(id), t = T();
  if (t.type !== 'strength') return { ex: id, sets: 1, lo: 40, hi: 40, unit: 'time', side: false, rest: 5, ss: false };
  return { ex: id, sets: e.unit === 'time' ? 2 : e.sets, lo: e.lo, hi: e.hi, unit: e.unit, side: e.side, rest: 60, ss: false };
};
on({
  'item-add': () => pickExercise('Add an exercise', { onPick: (id) => { T().items.push(blank(id)); closeSheet(); commit(); } }),
  'item-swap': ({ i }) => pickExercise(`Substitute ${exercise(T().items[i].ex).name}`, { from: T().items[i].ex, onPick: (id) => {
    const old = T().items[i], b = blank(id);
    T().items[i] = T().type !== 'strength' ? { ...old, ex: id } : { ...b, sets: old.sets, rest: old.rest, ss: old.ss, ...(b.unit === old.unit && b.side === old.side ? { lo: old.lo, hi: old.hi } : {}) };
    closeSheet(); commit();
  } }),
  'item-del': ({ i }) => { const it = T().items; if (it[i - 1] && !it[i].ss) it[i - 1].ss = false; it.splice(i, 1); if (it.length) it.at(-1).ss = false; commit(); },
  'item-move': ({ i, d }) => { const it = T().items, a = Number(i), b = a + Number(d); if (!it[b]) return; const sa = it[a].ss, sb = it[b].ss; [it[a], it[b]] = [it[b], it[a]]; it[a].ss = sa; it[b].ss = sb; commit(); },
  'add-move': ({ k }) => pickExercise('Add a movement', { onPick: (id) => { T()[k].push({ ex: id, sec: 40 }); closeSheet(); commit(); } }),
  'del-move': ({ k, i }) => { T()[k].splice(i, 1); commit(); },
  'save-as': async () => {
    const id = uid();
    S.templates[id] = { ...clone(T()), id, name: `${T().name} (copy)`, custom: true };
    await save('templates'); toast('Saved as a new template. Rename it here.'); go(`#/edit/${id}`);
  },
  'reset-template': async () => { if (await ask(`Restore ${T().name}?`, 'Your changes to this workout will be replaced by the original.', 'Restore', { danger: true })) { S.templates[cur] = originalTemplate(cur); commit(); } },
  'del-template': async () => {
    if (!(await ask(`Delete ${T().name}?`, 'Days using it become rest days. Workouts already in your history are kept.', 'Delete', { danger: true }))) return;
    const id = cur;
    await changePlan((p) => { for (const m of Object.values(p.days)) m.forEach((d, i) => { if (d?.t === id) m[i] = null; }); });
    delete S.templates[id]; await save('templates'); go('#/plan');
  },
});
const limit = (v, el, min = 0) => clamp(Math.round(parseNum(v) ?? 0), Number(el.dataset.min) || min, Number(el.dataset.max) || 999);
onChange({
  't-name': (v) => { T().name = v.trim() || 'Workout'; commit(); },
  't-focus': (v) => { T().focus = v.trim(); commit(); },
  't-kind': (v) => { T().kind = v; commit(); },
  't-type': (v) => {
    const t = T();
    t.type = v;
    if (v === 'circuit') Object.assign(t, { rounds: t.rounds ?? 3, roundRest: t.roundRest ?? 40, change: t.change ?? 10 });
    if (v !== 'strength') t.items.forEach((x) => { if (x.unit !== 'time') Object.assign(x, { unit: 'time', lo: 40, hi: 40 }); x.side = false; x.ss = false; x.rest = 5; });
    commit();
  },
  't-num': (v, { k }, el) => { T()[k] = limit(v, el); commit(); },
  'move-sec': (v, { k, i }, el) => { T()[k][i].sec = limit(v, el); commit(); },
  'item-num': (v, { i, k }, el) => {
    const x = T().items[i];
    x[k] = limit(v, el);
    if (x.unit === 'time') x.lo = x.hi;
    else if (k === 'lo') x.hi = Math.max(x.hi, x.lo);
    else if (k === 'hi') x.lo = Math.min(x.lo, x.hi);
    commit();
  },
  'item-flag': (v, { i, k }) => {
    const x = T().items[i];
    if (k === 'time') Object.assign(x, v ? { unit: 'time', lo: 30, hi: 30 } : { unit: 'reps', lo: 10, hi: 12 });
    else x[k] = v;
    commit();
  },
});
