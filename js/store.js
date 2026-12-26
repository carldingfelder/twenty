// All app data lives on this device.
//   IndexedDB "twenty": store "sessions" (one record per workout) and store "kv"
//   (settings, templates, plan, skips, custom exercises, meta).
//   localStorage "twenty.active": the workout in progress, written synchronously on every
//   change so closing or refreshing mid-set loses nothing.
import { BUILT_IN, EQUIPMENT, MUSCLES } from './exercises.js';
import { TEMPLATES, SCHEDULES } from './programme.js';
import { clone, today } from './util.js';

export const DEFAULT_SETTINGS = {
  minWeight: 2.5, maxWeight: 20, increment: 2.5, barWeight: 5,
  equipment: { dumbbells: true, bench: true, barbell: true, mat: true, 'long-band': true, 'short-band': true, roller: true, step: true, kettlebell: false },
  restAdjust: 0, transition: 15, autoRest: true, autoTimed: true,
  warmup: true, cooldown: true, effort: true, sound: true, wake: true, theme: 'auto',
};

export const S = {
  sessions: [], settings: clone(DEFAULT_SETTINGS), templates: {}, plan: null, skips: {}, custom: [],
  meta: { startDate: today(), lastBackup: null }, active: null,
};
const KV = ['settings', 'templates', 'plan', 'skips', 'custom', 'meta'];
const ACTIVE = 'twenty.active';

let db = null;
let onError = () => {};
export const onStorageError = (fn) => { onError = fn; };

const open = () => new Promise((res, rej) => {
  const r = indexedDB.open('twenty', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('sessions', { keyPath: 'id' }); };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
const tx = (stores, mode, fn) => new Promise((res, rej) => {
  const t = db.transaction(stores, mode);
  const v = fn(t);
  t.oncomplete = () => res(v && 'result' in v ? v.result : undefined);
  t.onerror = t.onabort = () => rej(t.error);
});
async function write(stores, fn) {
  try {
    if (!db) throw new Error('Storage is not available');
    await tx(stores, 'readwrite', fn);
    return true;
  } catch (e) {
    console.error(e);
    onError(e);
    return false;
  }
}

const freshPlan = () => ({ mode: 5, days: clone(SCHEDULES), log: [] });
const freshTemplates = () => Object.fromEntries(TEMPLATES.map((t) => [t.id, clone(t)]));

export async function load() {
  S.templates = freshTemplates();
  S.plan = freshPlan();
  try {
    db = await open();
    db.onversionchange = () => { db.close(); db = null; };
    const rows = await Promise.all(KV.map((k) => tx(['kv'], 'readonly', (t) => t.objectStore('kv').get(k))));
    KV.forEach((k, i) => { if (rows[i] !== undefined) S[k] = rows[i]; });
    S.sessions = sortSessions(await tx(['sessions'], 'readonly', (t) => t.objectStore('sessions').getAll()));
  } catch (e) {
    console.error(e);
    onError(e);
  }
  S.settings = mergeSettings(S.settings);
  for (const t of TEMPLATES) S.templates[t.id] ??= clone(t);
  if (!S.plan.log.length) { logPlan(); await save('plan', 'meta', 'templates', 'settings'); }
  try { S.active = JSON.parse(localStorage.getItem(ACTIVE)); } catch { S.active = null; }
}
const mergeSettings = (s) => ({ ...clone(DEFAULT_SETTINGS), ...s, equipment: { ...DEFAULT_SETTINGS.equipment, ...(s?.equipment || {}) } });
const sortSessions = (a) => a.sort((x, y) => x.startedAt - y.startedAt);

export const save = (...keys) => write(['kv'], (t) => { keys.forEach((k) => t.objectStore('kv').put(clone(S[k]), k)); });

export function saveActive() {
  try {
    if (S.active) localStorage.setItem(ACTIVE, JSON.stringify(S.active));
    else localStorage.removeItem(ACTIVE);
  } catch (e) { onError(e); }
}

export async function putSession(s) {
  const i = S.sessions.findIndex((x) => x.id === s.id);
  if (i >= 0) S.sessions[i] = s; else S.sessions.push(s);
  sortSessions(S.sessions);
  return write(['sessions'], (t) => { t.objectStore('sessions').put(clone(s)); });
}
export async function deleteSession(id) {
  S.sessions = S.sessions.filter((s) => s.id !== id);
  return write(['sessions'], (t) => { t.objectStore('sessions').delete(id); });
}

// ---- Exercises ----
export const exercises = () => [...BUILT_IN, ...S.custom];
const gone = { name: 'Deleted exercise', m: [], eq: [], how: [], cues: [], bad: [], alts: [], load: 'none', unit: 'reps', side: false, sets: 3, lo: 8, hi: 12, missing: true };
export const exercise = (id) => BUILT_IN.find((e) => e.id === id) || S.custom.find((e) => e.id === id) || { ...gone, id };
export const owned = (ex) => ex.eq.every((q) => S.settings.equipment[q] !== false);

// ---- Plan ----
/** Record what is scheduled from today, so later edits never rewrite which past days were missed. */
export function logPlan() {
  const entry = { from: today(), days: clone(S.plan.days[S.plan.mode]) };
  S.plan.log = [...S.plan.log.filter((e) => e.from !== entry.from), entry].sort((a, b) => (a.from < b.from ? -1 : 1));
}
export function changePlan(fn) { fn(S.plan); logPlan(); return save('plan'); }
export function resetProgramme() {
  for (const t of TEMPLATES) S.templates[t.id] = clone(t);
  S.plan.days = clone(SCHEDULES);
  S.plan.mode = 5;
  logPlan();
  return save('templates', 'plan');
}
export const originalTemplate = (id) => { const t = TEMPLATES.find((x) => x.id === id); return t && clone(t); };

// ---- Backup ----
export const backup = () => ({
  app: 'twenty', version: 1, exportedAt: new Date().toISOString(),
  settings: S.settings, templates: S.templates, plan: S.plan, skips: S.skips, custom: S.custom, meta: S.meta, sessions: S.sessions,
});

const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const numOr = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v, d = '') => (typeof v === 'string' ? v : d);

function cleanSession(s) {
  if (!isObj(s) || !str(s.id) || !DATE.test(s.date) || !Array.isArray(s.entries)) throw new Error('A workout in this file is damaged.');
  return {
    ...s, name: str(s.name, 'Workout'), kind: str(s.kind, 'other'), type: str(s.type, 'strength'), startedAt: numOr(s.startedAt, 0), duration: numOr(s.duration, 0), notes: str(s.notes),
    status: ['full', 'partial', 'short'].includes(s.status) ? s.status : 'full',
    shoulder: { score: numOr(s.shoulder?.score, null), note: str(s.shoulder?.note) },
    entries: s.entries.filter((e) => isObj(e) && Array.isArray(e.sets)).map((e) => ({
      ...e, name: str(e.name, 'Exercise'), lo: numOr(e.lo, 0), hi: numOr(e.hi, 0),
      sets: e.sets.filter(isObj).map((x) => ({ ...x, w: numOr(x.w, null), r: numOr(x.r, null), rir: numOr(x.rir, null) })),
    })),
  };
}
const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
export function cleanExercise(e) {
  if (!isObj(e) || !str(e.id) || !str(e.name)) throw new Error('A custom exercise in this file is damaged.');
  const image = str(e.image), video = str(e.video);
  return {
    id: e.id, name: e.name, custom: true, cat: str(e.cat, 'other'), sh: !!e.sh,
    m: list(e.m).filter((x) => MUSCLES.includes(x)), eq: list(e.eq).filter((x) => x in EQUIPMENT),
    load: ['pair', 'single', 'bar', 'none'].includes(e.load) ? e.load : 'none',
    unit: e.unit === 'time' ? 'time' : 'reps', side: !!e.side,
    sets: numOr(e.sets, 3), lo: numOr(e.lo, 8), hi: numOr(e.hi, 12),
    how: list(e.how), cues: list(e.cues), bad: list(e.bad), alts: list(e.alts),
    image: /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(image) ? image : '',
    video: /^https?:\/\//i.test(video) ? video : '',
  };
}
function cleanTemplate(t) {
  if (!isObj(t) || !str(t.id) || !Array.isArray(t.items)) throw new Error('A workout template in this file is damaged.');
  const move = (m) => ({ ex: str(m.ex), sec: numOr(m.sec, 30) });
  return {
    ...t, name: str(t.name, 'Workout'), focus: str(t.focus), kind: str(t.kind, 'other'),
    type: ['strength', 'circuit', 'mobility'].includes(t.type) ? t.type : 'strength',
    warm: (Array.isArray(t.warm) ? t.warm : []).filter(isObj).map(move), cool: (Array.isArray(t.cool) ? t.cool : []).filter(isObj).map(move),
    items: t.items.filter(isObj).map((i) => ({
      ex: str(i.ex), sets: numOr(i.sets, 2), lo: numOr(i.lo, 8), hi: numOr(i.hi, 12), unit: i.unit === 'time' ? 'time' : 'reps',
      side: !!i.side, rest: numOr(i.rest, 60), ss: !!i.ss })),
  };
}
const cleanDays = (days) => {
  if (!Array.isArray(days) || days.length !== 7) throw new Error('The weekly plan in this file is damaged.');
  return days.map((d) => (isObj(d) && str(d.t) ? { t: d.t, p: d.p === 'optional' ? 'optional' : 'core' } : null));
};

export function readBackup(text) {
  let b;
  try { b = JSON.parse(text); } catch { throw new Error('That file is not valid JSON.'); }
  if (!isObj(b) || b.app !== 'twenty' || !Array.isArray(b.sessions)) throw new Error('That is not a Twenty backup file.');
  if (b.version > 1) throw new Error('This backup is from a newer version of the app.');
  const templates = isObj(b.templates) ? Object.fromEntries(Object.values(b.templates).map((t) => { const c = cleanTemplate(t); return [c.id, c]; })) : {};
  const plan = isObj(b.plan) && isObj(b.plan.days) ? {
    mode: [3, 4, 5].includes(b.plan.mode) ? b.plan.mode : 5,
    days: Object.fromEntries([3, 4, 5].map((m) => [m, b.plan.days[m] ? cleanDays(b.plan.days[m]) : clone(SCHEDULES[m])])),
    log: (Array.isArray(b.plan.log) ? b.plan.log : []).filter((e) => isObj(e) && DATE.test(e.from)).map((e) => ({ from: e.from, days: cleanDays(e.days) })),
  } : freshPlan();
  const settings = mergeSettings(isObj(b.settings) ? b.settings : {});
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) if (typeof settings[k] !== typeof v) settings[k] = clone(v);
  return {
    sessions: b.sessions.map(cleanSession), templates, plan, settings,
    custom: (Array.isArray(b.custom) ? b.custom : []).map(cleanExercise),
    skips: Object.fromEntries(Object.entries(isObj(b.skips) ? b.skips : {}).filter(([k]) => DATE.test(k))),
    meta: { startDate: DATE.test(b.meta?.startDate) ? b.meta.startDate : today(), lastBackup: str(b.meta?.lastBackup, null) },
  };
}

/** replace: the file becomes the whole state. merge: only adds workouts and exercises not already here. */
export async function restore(data, mode) {
  if (mode === 'replace') {
    Object.assign(S, data);
    for (const t of TEMPLATES) S.templates[t.id] ??= clone(t);
    if (!S.plan.log.length) logPlan();
  } else {
    const ids = new Set(S.sessions.map((s) => s.id));
    S.sessions.push(...data.sessions.filter((s) => !ids.has(s.id)));
    const ex = new Set(S.custom.map((e) => e.id));
    S.custom.push(...data.custom.filter((e) => !ex.has(e.id)));
    S.skips = { ...data.skips, ...S.skips };
  }
  sortSessions(S.sessions);
  return write(['kv', 'sessions'], (t) => {
    const s = t.objectStore('sessions');
    if (mode === 'replace') s.clear();
    S.sessions.forEach((x) => s.put(clone(x)));
    KV.forEach((k) => t.objectStore('kv').put(clone(S[k]), k));
  });
}

export async function eraseAll() {
  S.active = null;
  saveActive();
  Object.assign(S, { sessions: [], settings: clone(DEFAULT_SETTINGS), templates: freshTemplates(), plan: freshPlan(), skips: {}, custom: [], meta: { startDate: today(), lastBackup: null } });
  logPlan();
  return write(['kv', 'sessions'], (t) => {
    t.objectStore('sessions').clear();
    KV.forEach((k) => t.objectStore('kv').put(clone(S[k]), k));
  });
}

const cell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stop spreadsheets running text as a formula
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function toCSV(sessions) {
  const rows = [['date', 'workout', 'status', 'duration_min', 'exercise', 'set', 'weight_kg', 'weight_applies_to', 'reps', 'seconds', 'per_side', 'reps_in_reserve', 'set_status', 'shoulder_comfort_1_to_5', 'shoulder_notes', 'session_notes']];
  for (const s of sessions) for (const e of s.entries) e.sets.forEach((x, i) => rows.push([
    s.date, s.name, { full: 'completed', partial: 'ended early', short: '10-minute version' }[s.status], Math.round(s.duration / 60),
    e.name, i + 1, x.done ? x.w : null, { pair: 'each dumbbell', single: 'one weight', bar: 'bar' }[e.load] || '',
    x.done && e.unit !== 'time' ? x.r : null, x.done && e.unit === 'time' ? x.r : null, e.side ? 'yes' : 'no', x.rir,
    x.done ? 'done' : 'skipped', s.shoulder?.score, s.shoulder?.note || '', s.notes || '']));
  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}
