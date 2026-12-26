// Scheduling, history lookups and progression advice. No DOM access here.
import { S, exercise } from './store.js';
import { isRotating, SHOULDER_WARM } from './programme.js';
import { addDays, dow, today, weekStart, sum, num, clamp } from './util.js';

// ---- Schedule ----
export function slotFor(date) {
  let hit = null;
  for (const e of S.plan.log) if (e.from <= date) hit = e;
  return hit ? hit.days[dow(date)] : null;
}
/** Which of Full Body A/B falls on a date: alternates from the last one actually done. */
function rotation(date) {
  const last = S.sessions.filter((s) => isRotating(s.templateId) && s.date < date).at(-1);
  let next = last?.templateId === 'fullA' ? 'fullB' : 'fullA';
  const now = today();
  if (date > now) {
    let d = last && last.date >= now ? addDays(last.date, 1) : now;
    for (; d < date; d = addDays(d, 1)) if (slotFor(d)?.t === 'rotate') next = next === 'fullA' ? 'fullB' : 'fullA';
  }
  return next;
}
export function planned(date) {
  const slot = slotFor(date);
  if (!slot) return null;
  const id = slot.t === 'rotate' ? rotation(date) : slot.t;
  const tpl = S.templates[id];
  return tpl ? { tpl, optional: slot.p === 'optional', rotate: slot.t === 'rotate' } : null;
}
export const sessionsOn = (date) => S.sessions.filter((s) => s.date === date);

/** full | short | partial | skipped | missed | rest | today | upcoming | none */
export function dayStatus(date) {
  const done = sessionsOn(date);
  for (const k of ['full', 'short', 'partial']) if (done.some((s) => s.status === k)) return k;
  if (date < S.meta.startDate) return 'none';
  if (S.skips[date]) return 'skipped';
  const p = planned(date), now = today();
  if (!p) return 'rest';
  if (date === now) return 'today';
  if (date > now) return 'upcoming';
  return p.optional ? 'rest' : 'missed';
}
export const STATUS = {
  full: 'Completed', short: '10-minute version', partial: 'Ended early', skipped: 'Skipped', missed: 'Missed',
  rest: 'Rest or optional', today: 'Today', upcoming: 'Planned', none: '',
};

/** Priority workouts done against the number planned in the week containing `date`. */
export function weekProgress(date) {
  const start = weekStart(date);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const core = days.filter((d) => slotFor(d)?.p === 'core');
  const ids = new Set(core.flatMap((d) => { const t = slotFor(d).t; return t === 'rotate' ? ['fullA', 'fullB'] : [t]; }));
  const all = S.sessions.filter((s) => s.date >= start && s.date <= days[6]);
  const counted = new Set(all.filter((s) => ids.has(s.templateId) || core.includes(s.date)).map((s) => s.date));
  return { start, days, target: core.length, done: Math.min(counted.size, core.length), sessions: all, seconds: sum(all, (s) => s.duration) };
}

// ---- Building a workout ----
const slice = (tpl) => {
  // Groups of indexes joined by supersets.
  const groups = [];
  tpl.items.forEach((x, i) => { if (i && tpl.items[i - 1].ss) groups.at(-1).push(i); else groups.push([i]); });
  return groups;
};
export const restOf = (sec) => clamp(sec + S.settings.restAdjust, 0, 600);

function entry(ex, kind, o) {
  const e = exercise(ex);
  return { ex, name: e.name, kind, load: e.load, unit: 'time', side: false, lo: 30, hi: 30, rest: 5, g: null, sets: [{ n: 0 }], ...o };
}

export function build(tpl, { short = false, noWarm = false, noCool = false } = {}) {
  const st = S.settings;
  let warm = st.warmup && !noWarm ? [...tpl.warm] : [];
  let cool = st.cooldown && !noCool ? [...tpl.cool] : [];
  if (warm.length && S.plan.mode === 4 && tpl.kind === 'upper') {
    const have = new Set(warm.map((m) => m.ex));
    warm.push(...SHOULDER_WARM.filter((m) => !have.has(m.ex)));
  }
  if (short) {
    warm = warm.slice(0, 2).map((m) => ({ ...m, sec: Math.min(m.sec, 30) }));
    cool = cool.slice(0, 1).map((m) => ({ ...m, sec: Math.min(m.sec, 30) }));
  }
  const move = (kind) => (m) => entry(m.ex, kind, { lo: m.sec, hi: m.sec });
  let main;
  if (tpl.type === 'circuit') {
    const rounds = short ? Math.min(2, tpl.rounds) : tpl.rounds;
    main = tpl.items.map((x) => entry(x.ex, 'main', { ...pick(x), g: 0, change: tpl.change ?? 10, rest: tpl.roundRest ?? 40, sets: Array.from({ length: rounds }, (_, n) => ({ n })) }));
  } else {
    const groups = slice(tpl);
    main = tpl.items.map((x, i) => {
      const lohi = short && tpl.type === 'mobility' ? { lo: Math.round(x.lo / 10) * 5, hi: Math.round(x.hi / 10) * 5 } : {};
      return entry(x.ex, 'main', { ...pick(x), ...lohi, g: groups.findIndex((g) => g.includes(i)), sets: Array.from({ length: short ? Math.min(2, x.sets) : x.sets }, (_, n) => ({ n })) });
    });
  }
  const all = () => [...warm.map(move('warm')), ...main, ...cool.map(move('cool'))];
  if (short && tpl.type === 'strength') while (main.length > 2 && estimate(all()) > 630) main.pop();
  return all();
}
const pick = ({ lo, hi, unit, side, rest }) => ({ lo, hi, unit, side, rest });

/** Order of sets: supersets and circuits alternate exercises within each round. */
export function steps(entries) {
  const out = [];
  let i = 0;
  while (i < entries.length) {
    const g = entries[i].g;
    let j = i + 1;
    while (g !== null && j < entries.length && entries[j].g === g) j++;
    const block = entries.slice(i, j);
    const rounds = [...new Set(block.flatMap((e) => e.sets.map((s) => s.n)))].sort((a, b) => a - b);
    for (const n of rounds) block.forEach((e, k) => e.sets.forEach((s, si) => { if (s.n === n) out.push({ e: i + k, s: si, n }); }));
    i = j;
  }
  return out;
}

/** Rest after finishing `a` when `b` comes next. */
export function restBetween(entries, a, b) {
  if (!a || !b) return 0;
  const x = entries[a.e], y = entries[b.e];
  if (x.kind === 'warm') return y.kind === 'warm' ? 5 : 0;
  if (x.kind === 'cool') return 5;
  if (y.kind === 'cool') return 10;
  if (x.g !== null && x.g === y.g && a.n === b.n) return x.change ?? S.settings.transition;
  return x.rest <= 5 ? x.rest : restOf(x.rest);
}
export const setSeconds = (e) => (e.unit === 'time' ? e.hi * (e.side ? 2 : 1) + (e.side ? 5 : 0) : ((e.lo + e.hi) / 2) * 3 * (e.side ? 2 : 1) + 10);
export function estimate(entries) {
  const st = steps(entries);
  return sum(st, (x) => setSeconds(entries[x.e])) + sum(st.slice(1).map((b, i) => restBetween(entries, st[i], b)));
}
export const estimateTemplate = (tpl, opt) => estimate(build(tpl, opt));

// ---- History of one exercise ----
export const doneSets = (e) => e.sets.filter((s) => s.done);
export function performances(exId, { before = null } = {}) {
  const out = [];
  for (const s of S.sessions) {
    if (s.id === before) continue;
    const parts = s.entries.filter((e) => e.kind === 'main' && e.ex === exId && doneSets(e).length);
    if (parts.length) out.push({ session: s, entry: parts[0], sets: parts.flatMap(doneSets), planned: sum(parts, (e) => e.sets.length) });
  }
  return out;
}
export const lastPerformance = (exId, before) => performances(exId, { before }).at(-1) || null;

export const setText = (s, unit) => (s.w ? `${num(s.w)} kg × ${s.r ?? 0}${unit === 'time' ? ' s' : ''}` : `${s.r ?? 0}${unit === 'time' ? ' s' : ' reps'}`);
export function setsText(sets, unit) {
  if (!sets.length) return '';
  const w = sets[0].w ?? null, u = unit === 'time' ? ' s' : '';
  if (sets.every((s) => (s.w ?? null) === w)) return `${w ? `${num(w)} kg × ` : ''}${sets.map((s) => s.r ?? 0).join(', ')}${w ? u : u || ' reps'}`;
  return sets.map((s) => setText(s, unit)).join(', ');
}

/** Kilograms moved. Paired dumbbells count both; per-side reps count both sides. */
export const setVolume = (e, s) => (s.done && s.w && e.unit !== 'time' ? s.w * (s.r || 0) * (e.load === 'pair' ? 2 : 1) * (e.side ? 2 : 1) : 0);
export const entryVolume = (e) => sum(e.sets, (s) => setVolume(e, s));
export const sessionVolume = (s) => sum(s.entries, entryVolume);
export const mainEntries = (s) => s.entries.filter((e) => e.kind === 'main');

// ---- Progressive overload: advice only, weights are never changed automatically ----
const r25 = (v) => Math.round(v * 100) / 100;
export const nextWeight = (w) => { const { increment, maxWeight } = S.settings; const n = r25(w + increment); return n <= maxWeight ? n : null; };

export function suggest(exId, target, before) {
  const last = lastPerformance(exId, before);
  if (!last) return null;
  const ex = exercise(exId), { sets } = last;
  const { lo, hi, unit } = target;
  const time = unit === 'time' || last.entry.unit === 'time';
  if (time !== (last.entry.unit === 'time') || time !== (unit === 'time')) return null;
  const word = time ? 'seconds' : 'reps';
  const reps = sets.map((s) => s.r || 0), low = Math.min(...reps);
  const weights = sets.map((s) => s.w || 0), top = Math.max(...weights), same = weights.every((w) => w === top);
  const missed = sets.length < last.planned;
  const rirs = sets.map((s) => s.rir).filter((r) => r !== null && r !== undefined);
  const hard = rirs.length && Math.min(...rirs) === 0;
  const comfort = last.session.shoulder?.score;

  if (ex.sh && comfort && comfort <= 2) return { kind: 'hold', text: 'Your shoulder was less comfortable last time. Keep the load the same or lighter, or pick a substitute.' };
  if (missed) return { kind: 'hold', text: 'Aim to finish every set before adding more.' };
  if (low < lo) return { kind: 'hold', text: `Stay here until every set reaches ${lo} ${word}.` };
  if (low < hi || !same) return { kind: 'reps', text: !same && low >= hi ? `Bring every set up to ${num(top)} kg.` : `${top ? 'Same weight, aim' : 'Aim'} for one or two more ${word}, up to ${hi} on every set.` };
  if (hard) return { kind: 'hold', text: `You reached ${hi} on every set, but with nothing left. Repeat it until it feels comfortable.` };
  if (!top || ex.load === 'none') {
    const band = ex.eq.some((q) => q.includes('band'));
    return { kind: 'reps', text: band ? `Top of the range on every set. Try a stronger band or a slower return.` : `Top of the range on every set. Add ${time ? '5–10 seconds' : '2–3 reps'} or slow the lowering.` };
  }
  if (ex.load === 'bar') return { kind: 'reps', text: 'Top of the range on every set. Add reps, or lower over four seconds.' };
  const next = nextWeight(top);
  if (!next) return { kind: 'reps', text: 'You are at your heaviest dumbbell. Add reps, slow the lowering, or try a harder variation.' };
  const jump = (next - top) / top;
  if (jump > 0.3 && low < hi + 3) return { kind: 'reps', text: `Top of the range. ${num(next)} kg is a ${Math.round(jump * 100)}% jump, so build to ${hi + 3} ${word} with good control first.` };
  return { kind: 'weight', next, text: `Every set reached ${hi}. Try ${num(next)} kg when you feel ready.` };
}
