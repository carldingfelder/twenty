import { S, save, exercise, exercises, owned, cleanExercise } from '../store.js';
import { EQUIPMENT, MUSCLES } from '../exercises.js';
import { performances, setsText } from '../logic.js';
import { h, raw, uid, dFull, secs, plural } from '../util.js';
import { icon, on, onChange, page, render, go, toast, ask, sheet, closeSheet, options, stepper, parseNum } from '../ui.js';
import { thumb, animated } from '../figure.js';
import { allTemplates } from './plan.js';
import { target } from './home.js';

const f = { q: '', m: '', eq: '', mine: false };
const rec = (e) => (e.unit === 'time' ? `${e.sets > 1 ? `${e.sets} × ` : ''}${e.lo === e.hi ? secs(e.hi) : `${e.lo}–${e.hi} sec`}${e.side ? ' each side' : ''}` : `${e.sets} × ${target(e)}`);

function results() {
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = exercises().filter((e) => {
    const text = `${e.name} ${e.m.join(' ')} ${e.eq.map((q) => EQUIPMENT[q]).join(' ')}`.toLowerCase();
    return words.every((w) => text.includes(w)) && (!f.m || e.m.includes(f.m)) && (!f.eq || (f.eq === 'none' ? !e.eq.length : e.eq.includes(f.eq))) && (!f.mine || owned(e));
  });
  return h`<p class="hint">${plural(hit.length, 'exercise')}</p>${hit.length ? h`<div class="lib">${hit.map((e) => h`<a class="card ex" href="#/exercise/${e.id}">${raw(thumb(e))}<div><h3>${e.name}</h3><p>${e.m.join(', ')}</p><small>${rec(e)}${owned(e) ? '' : '. Equipment not ticked'}</small></div></a>`)}</div>` : h`<section class="card empty"><p>Nothing matches. Clear a filter, or add the exercise yourself.</p><button class="btn" data-act="lib-clear">Clear filters</button></section>`}`;
}
export const library = () => h`${page('Exercise library', '', h`<a class="btn" href="#/new-exercise">${icon('plus')}Add exercise</a>`)}
  <div class="filters lib-f"><input type="search" class="search" placeholder="Search by name, muscle or equipment" aria-label="Search exercises" value="${f.q}" data-live="lib-q">
    <select aria-label="Muscle group" data-chg="lib-m">${options([['', 'All muscles'], ...MUSCLES.map((m) => [m, m])], f.m)}</select>
    <select aria-label="Equipment" data-chg="lib-eq">${options([['', 'All equipment'], ['none', 'No equipment'], ...Object.entries(EQUIPMENT)], f.eq)}</select>
    <label class="check"><input type="checkbox" data-chg="lib-mine" ${raw(f.mine ? 'checked' : '')}> Only what I can do with my equipment</label></div>
  <div id="lib">${results()}</div>`;
const refresh = () => { document.getElementById('lib').innerHTML = results().s; };
onChange({ 'lib-q': (v) => { f.q = v; refresh(); }, 'lib-m': (v) => { f.m = v; refresh(); }, 'lib-eq': (v) => { f.eq = v; refresh(); }, 'lib-mine': (v) => { f.mine = v; refresh(); } });
on({ 'lib-clear': () => { Object.assign(f, { q: '', m: '', eq: '', mine: false }); render(); } });

export function detail(id) {
  const e = exercise(id);
  if (e.missing) return h`${page('Exercise not found')}<a class="btn" href="#/library">Back to library</a>`;
  const past = performances(id).slice(-5).reverse();
  const list = (t, l, tag = 'ul') => (l.length ? h`<section class="card"><h2>${t}</h2>${raw(`<${tag} class="text">`)}${l.map((x) => h`<li>${x}</li>`)}${raw(`</${tag}>`)}</section>` : '');
  return h`<a class="back" href="#/library">${icon('left')}Exercise library</a>${page(e.name, e.m.join(', '))}
    <div class="cols"><div class="stack-lg">${e.demo || e.image ? h`<section class="card show">${raw(animated(e))}</section>` : ''}
      <section class="card"><dl class="facts"><div><dt>Equipment</dt><dd>${e.eq.length ? e.eq.map((q) => EQUIPMENT[q]).join(', ') : 'None'}</dd></div><div><dt>Recommended</dt><dd>${rec(e)}</dd></div></dl>
      <div class="actions"><button class="btn" data-act="add-to" data-id="${id}">${icon('plus')}Add to a workout</button><a class="btn quiet" target="_blank" rel="noopener noreferrer" href="${e.video || `https://www.youtube.com/results?search_query=${encodeURIComponent(`${e.name} exercise form`)}`}">${e.video ? 'Watch your video' : 'Find a video on YouTube'}</a></div></section>
      ${past.length ? h`<section class="card"><div class="card-head"><h2>Your last sessions</h2><a href="#/progress/${id}">Chart</a></div><ul class="lines">${past.map((p) => h`<li><a href="#/session/${p.session.id}"><span>${setsText(p.sets, p.entry.unit)}<small>${dFull(p.session.date)}</small></span>${icon('right')}</a></li>`)}</ul></section>` : ''}</div>
    <div class="stack-lg">${list('How to do it', e.how, 'ol')}${list('Technique cues', e.cues)}${list('Common mistakes', e.bad)}
      ${e.alts.length ? h`<section class="card"><h2>Alternatives</h2><ul class="picks">${e.alts.map(exercise).filter((a) => !a.missing).map((a) => h`<li><a href="#/exercise/${a.id}">${raw(thumb(a))}<span><b>${a.name}</b><small>${a.m.join(', ')}</small></span></a></li>`)}</ul></section>` : ''}
      ${e.custom ? h`<div class="actions"><a class="btn" href="#/new-exercise/${id}">${icon('edit')}Edit</a><button class="btn quiet" data-act="del-ex" data-id="${id}">${icon('trash')}Delete</button></div>` : ''}</div></div>`;
}

let image = '';
export function exerciseForm(id) {
  const old = id ? S.custom.find((x) => x.id === id) : null;
  const e = old || { name: '', m: [], eq: [], load: 'pair', unit: 'reps', side: false, sets: 3, lo: 8, hi: 12, how: [], cues: [], bad: [], alts: [], video: '', image: '', cat: 'other', sh: false };
  image = e.image || '';
  const checks = (n, all, have) => h`<div class="checks">${all.map(([v, t]) => h`<label><input type="checkbox" name="${n}" value="${v}" ${raw(have.includes(v) ? 'checked' : '')}> ${t}</label>`)}</div>`;
  const area = (n, label, v) => h`<label><span class="lab">${label}, one per line</span><textarea name="${n}" rows="3">${v.join('\n')}</textarea></label>`;
  const cats = [['push', 'Push'], ['pull', 'Pull'], ['shoulder', 'Shoulders'], ['cuff', 'Shoulder stability'], ['arms', 'Arms'], ['squat', 'Squat or lunge'], ['hinge', 'Hinge'], ['hips', 'Hips'], ['calf', 'Calves'], ['core', 'Core'], ['cardio', 'Cardio'], ['mobility', 'Mobility'], ['other', 'Other']];
  return h`<a class="back" href="${old ? `#/exercise/${id}` : '#/library'}">${icon('left')}Back</a>${page(old ? 'Edit exercise' : 'Add an exercise')}
    <form id="exform" class="stack-lg" data-id="${id || ''}"><section class="card form"><label><span class="lab">Name</span><input name="name" value="${e.name}" maxlength="80" required></label>
      <label><span class="lab">Movement type, used to suggest swaps</span><select name="cat">${options(cats, e.cat)}</select></label>
      <fieldset><legend class="lab">Muscles</legend>${checks('m', MUSCLES.map((m) => [m, m]), e.m)}</fieldset><fieldset><legend class="lab">Equipment</legend>${checks('eq', Object.entries(EQUIPMENT), e.eq)}</fieldset></section>
    <section class="card form"><h2>How it is logged</h2><div class="two"><label><span class="lab">Weight</span><select name="load">${options([['pair', 'Two dumbbells'], ['single', 'One weight'], ['bar', 'Bar'], ['none', 'No weight']], e.load)}</select></label><label><span class="lab">Measured in</span><select name="unit">${options([['reps', 'Reps'], ['time', 'Seconds']], e.unit)}</select></label></div>
      <div class="cells">${[['sets', 'Sets', 10], ['lo', 'From', 600], ['hi', 'To', 600]].map(([k, l, max]) => h`<div class="cell"><span class="lab">${l}</span>${stepper({ id: `x-${k}`, value: e[k], label: l, chg: 'none', min: 1, max })}</div>`)}</div>
      <label class="check"><input type="checkbox" name="side" ${raw(e.side ? 'checked' : '')}> Done on each side</label><label class="check"><input type="checkbox" name="sh" ${raw(e.sh ? 'checked' : '')}> Works the shoulder, so consider shoulder comfort before suggesting more weight</label></section>
    <section class="card form"><h2>Guidance</h2>${area('how', 'Instructions', e.how)}${area('cues', 'Technique cues', e.cues)}${area('bad', 'Common mistakes', e.bad)}
      <label><span class="lab">Video link</span><input name="video" type="url" placeholder="https://" value="${e.video}"></label>
      <label><span class="lab">Photo</span><input type="file" accept="image/*" data-chg="ex-image"></label><div id="ex-prev">${image ? h`<img class="demo big" src="${image}" alt="Current photo"><button type="button" class="btn small quiet" data-act="ex-noimg">Remove photo</button>` : ''}</div>
      <label><span class="lab">Main alternative</span><select name="alt">${options([['', 'None'], ...exercises().filter((x) => x.id !== id).map((x) => [x.id, x.name])], e.alts[0] || '')}</select></label></section>
    <button type="button" class="btn primary" data-act="ex-save">Save exercise</button></form>`;
}
onChange({
  'ex-image': async (v, d, el) => {
    const file = el.files[0];
    if (!file) return;
    try {
      // Shrink before storing so backups stay small.
      const url = URL.createObjectURL(file), img = new Image();
      img.src = url;
      await img.decode();
      const k = Math.min(1, 640 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = img.width * k; c.height = img.height * k;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      image = c.toDataURL('image/jpeg', 0.8);
      document.getElementById('ex-prev').innerHTML = `<img class="demo big" src="${image}" alt="New photo">`;
    } catch { toast('That image could not be read. Try a JPEG or PNG.'); }
  },
});
on({
  'ex-noimg': () => { image = ''; document.getElementById('ex-prev').innerHTML = ''; },
  'ex-save': async () => {
    const form = document.getElementById('exform');
    if (!form.reportValidity()) return;
    const d = new FormData(form), lines = (k) => d.get(k).split('\n').map((x) => x.trim()).filter(Boolean);
    const n = (k) => Math.max(1, Math.round(parseNum(document.getElementById(`x-${k}`).value) || 1));
    const name = d.get('name').trim();
    if (!name) { toast('Give the exercise a name.'); return; }
    const video = d.get('video').trim();
    if (video && !/^https?:\/\//i.test(video)) { toast('Video links need to start with https://'); return; }
    const old = S.custom.find((x) => x.id === form.dataset.id), alt = d.get('alt');
    const e = cleanExercise({ id: old?.id || `my-${uid()}`, name, cat: d.get('cat'), m: d.getAll('m'), eq: d.getAll('eq'), load: d.get('load'), unit: d.get('unit'), side: d.has('side'), sh: d.has('sh'),
      sets: n('sets'), lo: Math.min(n('lo'), n('hi')), hi: Math.max(n('lo'), n('hi')), how: lines('how'), cues: lines('cues'), bad: lines('bad'), alts: alt ? [alt, ...(old?.alts || []).slice(1)] : [], video, image });
    if (old) S.custom[S.custom.indexOf(old)] = e; else S.custom.push(e);
    if (await save('custom')) toast('Exercise saved.');
    go(`#/exercise/${e.id}`);
  },
  'del-ex': async ({ id }) => {
    const used = allTemplates().filter((t) => [...t.items, ...t.warm, ...t.cool].some((x) => x.ex === id));
    if (!(await ask('Delete this exercise?', `${used.length ? `It will be removed from ${used.map((t) => t.name).join(', ')}. ` : ''}Sets already in your history are kept.`, 'Delete', { danger: true }))) return;
    for (const t of used) for (const k of ['items', 'warm', 'cool']) t[k] = t[k].filter((x) => x.ex !== id);
    S.custom = S.custom.filter((e) => e.id !== id);
    await save('custom', 'templates'); go('#/library');
  },
  'add-to': ({ id }) => sheet('Add to a workout', h`<ul class="lines">${allTemplates().map((t) => h`<li><button data-act="do-add" data-id="${id}" data-t="${t.id}"><span>${t.name}<small>${plural(t.items.length, 'exercise')}</small></span>${icon('plus')}</button></li>`)}</ul>`),
  'do-add': async ({ id, t }) => {
    const e = exercise(id), tpl = S.templates[t], timed = tpl.type !== 'strength';
    tpl.items.push(timed ? { ex: id, sets: 1, lo: 40, hi: 40, unit: 'time', side: false, rest: 5, ss: false } : { ex: id, sets: Math.max(1, e.sets), lo: e.lo, hi: e.hi, unit: e.unit, side: e.side, rest: 60, ss: false });
    await save('templates'); closeSheet(); toast(`Added to ${tpl.name}.`);
  },
});
