// The workout in progress. State is plain data in S.active; every change is saved immediately.
import { S, saveActive, exercise, putSession } from './store.js';
import { build, steps, restBetween, lastPerformance, doneSets } from './logic.js';
import { uid, today, sum } from './util.js';

export const AWAY_MS = 10 * 60e3;
export const now = () => Date.now();
const A = () => S.active;

export function begin(tpl, { short = false } = {}) {
  S.active = {
    id: uid(), templateId: tpl.id, name: tpl.name, kind: tpl.kind, type: tpl.type, short, date: today(),
    startedAt: now(), pausedMs: 0, pausedAt: null, seen: now(), notes: '',
    entries: build(tpl, { short }), pos: 0, rest: null, work: null,
  };
  saveActive();
}

export const elapsed = (a = A()) => ((a.pausedAt || now()) - a.startedAt - a.pausedMs) / 1000;
export const order = () => steps(A().entries);
const open = (st) => { const s = A().entries[st.e].sets[st.s]; return !s.done && !s.skipped; };
export function current() {
  const o = order();
  const st = o[A().pos];
  return st ? { ...st, entry: A().entries[st.e], set: A().entries[st.e].sets[st.s] } : null;
}
export function upNext(after = A().pos) {
  const o = order();
  const i = o.findIndex((x, k) => k > after && open(x));
  const j = i >= 0 ? i : o.findIndex((x, k) => k !== after && open(x));
  return j >= 0 ? { i: j, ...o[j], entry: A().entries[o[j].e] } : null;
}
export const allDone = () => !order().some(open);
export const isAuto = (e) => e.unit === 'time' && S.settings.autoTimed && (e.kind !== 'main' || A().type !== 'strength');

/** Move to the next open set and start the right rest period. */
function advance({ rest = true } = {}) {
  const a = A(), o = order(), from = o[a.pos], nx = upNext();
  a.work = null;
  a.rest = null;
  if (!nx) { a.pos = o.length; saveActive(); return; }
  a.pos = nx.i;
  const sec = rest ? restBetween(a.entries, from, o[nx.i]) : 0;
  if (sec > 0 && (S.settings.autoRest || isAuto(nx.entry))) a.rest = { end: now() + sec * 1000, total: sec };
  else if (isAuto(nx.entry)) startWork();
  saveActive();
}

export function completeSet({ w = null, r = null }) {
  const c = current();
  if (!c) return;
  Object.assign(c.set, { done: true, skipped: false, w, r, rir: c.set.rir ?? null, at: now() });
  A().lastDone = { e: c.e, s: c.s };
  advance();
}
export function skipSet() {
  const c = current();
  if (!c) return;
  c.set.skipped = true;
  advance({ rest: false });
}
export function skipExercise(ei = current()?.e) {
  if (ei === undefined) return;
  const cur = current();
  A().entries[ei].sets.forEach((s) => { if (!s.done) s.skipped = true; });
  if (cur?.e === ei) advance({ rest: false }); else saveActive();
}
export function skipPhase(kind) {
  A().entries.forEach((e) => { if (e.kind === kind) e.sets.forEach((s) => { if (!s.done) s.skipped = true; }); });
  advance({ rest: false });
}
export function jumpTo(ei) {
  const a = A(), o = order();
  const e = a.entries[ei];
  if (!e.sets.some((s) => !s.done && !s.skipped)) e.sets.forEach((s) => { if (s.skipped) s.skipped = false; });
  const i = o.findIndex((x) => x.e === ei && open(x));
  if (i < 0) return false;
  a.pos = i; a.rest = null; a.work = null;
  saveActive();
  return true;
}

/** Swap an exercise. Sets already logged stay with the original exercise. */
export function substitute(ei, newId) {
  const a = A(), e = a.entries[ei], ex = exercise(newId), cur = current();
  const sameUnit = ex.unit === e.unit;
  const conv = a.type !== 'strength' && e.unit === 'time' ? { unit: 'time', side: false, lo: e.lo, hi: e.hi }
    : { unit: ex.unit, side: ex.side, lo: sameUnit && ex.unit === 'time' ? e.lo : ex.lo, hi: sameUnit && ex.unit === 'time' ? e.hi : ex.hi };
  const swap = { ...e, ex: newId, name: ex.name, load: ex.load, ...conv, from: e.from || e.name };
  const onIt = cur?.e === ei;
  const logged = e.sets.filter((s) => s.done);
  if (logged.length) {
    const left = e.sets.filter((s) => !s.done).map((s) => ({ n: s.n }));
    if (!left.length) return false;
    e.sets = logged;
    a.entries.splice(ei + 1, 0, { ...swap, sets: left });
    ei += 1;
  } else a.entries[ei] = { ...swap, sets: e.sets.map((s) => ({ n: s.n })) };
  a.lastDone = null;
  a.draft = null;
  if (onIt || !cur) jumpTo(ei);
  else {
    // Keep the lifter on the set they were doing.
    a.pos = order().findIndex((x) => a.entries[x.e].sets[x.s] === cur.set);
    saveActive();
  }
  return true;
}
export function addSet(ei) {
  const e = A().entries[ei], cur = current();
  e.sets.push({ n: Math.max(-1, ...e.sets.map((s) => s.n)) + 1 });
  const o = order();
  if (cur) A().pos = o.findIndex((x) => x.e === cur.e && x.s === cur.s);
  else A().pos = o.findIndex(open);
  saveActive();
}

// ---- Timers ----
export function startWork() {
  const c = current();
  if (!c) return;
  const e = c.entry;
  const phases = e.side ? [{ l: 'First side', sec: e.hi }, { l: 'Change sides', sec: 5, gap: true }, { l: 'Second side', sec: e.hi }] : [{ l: 'Go', sec: e.hi }];
  A().rest = null;
  A().work = { phases, i: 0, end: now() + phases[0].sec * 1000 };
  saveActive();
}
/** Stop a timed set and log what was actually held. */
export function stopWork(w) {
  const wk = A().work;
  if (!wk) return;
  const left = Math.max(0, (wk.end - now()) / 1000), p = wk.phases[wk.i];
  const held = Math.round(sum(wk.phases.slice(0, wk.i).filter((x) => !x.gap), (x) => x.sec) + (p.gap ? 0 : p.sec - left));
  completeSet({ w, r: current().entry.side ? Math.round(held / 2) : held });
}
export function cancelWork() { A().work = null; saveActive(); }
export function endRest() {
  A().rest = null;
  if (current() && isAuto(current().entry)) startWork();
  saveActive();
}
export function addRest(sec) {
  const r = A().rest;
  if (!r) return;
  const left = r.end - now() + sec * 1000;
  if (left <= 0) return endRest();
  r.end += sec * 1000;
  r.total = Math.max(r.total, Math.round(left / 1000));
  saveActive();
}
export function pause(at = now()) { if (!A().pausedAt) { A().pausedAt = at; saveActive(); } }
export function resume() {
  const a = A();
  if (!a.pausedAt) return;
  const d = now() - a.pausedAt;
  a.pausedMs += d;
  if (a.rest) a.rest.end += d;
  if (a.work) a.work.end += d;
  a.pausedAt = null;
  a.away = false;
  a.seen = now();
  saveActive();
}
/** A long gap (phone locked, app closed) pauses the workout from when it was last seen. */
export function checkAway() {
  const a = A();
  if (a && !a.pausedAt && now() - a.seen > AWAY_MS) { a.away = true; pause(a.seen); }
}

/** Advance timers. Returns an event name when something changed. */
export function tick(weight) {
  const a = A();
  if (!a || a.pausedAt) return null;
  if (now() - a.seen > 5000) { a.seen = now(); saveActive(); }
  if (a.rest && now() >= a.rest.end) { endRest(); return 'go'; }
  if (a.work && now() >= a.work.end) {
    const wk = a.work;
    if (wk.i < wk.phases.length - 1) {
      wk.i += 1;
      wk.end = now() + wk.phases[wk.i].sec * 1000;
      saveActive();
      return wk.phases[wk.i].gap ? 'done' : 'go';
    }
    completeSet({ w: weight ?? null, r: current().entry.hi });
    return 'done';
  }
  return null;
}

// ---- Prefill and finish ----
/** Start from this session's previous set, then last time. Never from a suggestion. */
export function prefill(c) {
  const last = lastPerformance(c.entry.ex, A().id);
  const mine = c.entry.sets.filter((s) => s.done).at(-1);
  const before = last?.sets[Math.min(c.s, last.sets.length - 1)];
  const isBar = c.entry.load === 'bar';
  return {
    w: c.entry.load === 'none' ? null : mine?.w ?? before?.w ?? (isBar ? S.settings.barWeight : null),
    r: c.entry.unit === 'time' ? c.entry.hi : before && last.entry.unit !== 'time' ? before.r : c.entry.lo,
  };
}

export const hasWork = () => A().entries.some((e) => e.kind === 'main' && doneSets(e).length);

export async function finish() {
  const a = A();
  const main = a.entries.filter((e) => e.kind === 'main');
  const pending = main.some((e) => e.sets.some((s) => !s.done && !s.skipped));
  const secs = Math.max(1, Math.round(elapsed(a)));
  const rec = {
    id: a.id, templateId: a.templateId, name: a.name, kind: a.kind, type: a.type, date: a.date, startedAt: a.startedAt, endedAt: now(), duration: secs,
    status: a.short ? 'short' : pending ? 'partial' : 'full', endedEarly: pending,
    entries: a.entries.map(({ ex, name, kind, load, unit, side, lo, hi, from, sets }) => ({
      ex, name, kind, load, unit, side, lo, hi, ...(from ? { from } : {}),
      sets: sets.map((s) => (s.done ? { done: true, w: s.w, r: s.r, rir: s.rir ?? null } : { done: false })),
    })),
    notes: a.notes, shoulder: { score: null, note: '' },
  };
  // Only drop the in-progress copy once the history record is safely written.
  if (!(await putSession(rec))) return null;
  S.active = null;
  saveActive();
  return rec;
}
export function discard() { S.active = null; saveActive(); }
