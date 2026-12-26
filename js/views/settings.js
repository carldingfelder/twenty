import { S, save, backup, readBackup, restore, eraseAll, toCSV, saveActive } from '../store.js';
import { EQUIPMENT } from '../exercises.js';
import { h, today, dFull, num, plural } from '../util.js';
import { on, onChange, page, toggle, stepper, segmented, render, toast, ask, saveFile, safety, parseNum, icon, go } from '../ui.js';

const line = (label, hint, o) => h`<div class="row"><span>${label}${hint ? h`<small>${hint}</small>` : ''}</span>${stepper({ id: `s-${o.k}`, chg: 'set-num', value: S.settings[o.k], label, data: { k: o.k }, ...o })}</div>`;
export const applyTheme = () => { const t = S.settings.theme; if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t; };

let usage = '';
export async function storageInfo() {
  try {
    const kept = await navigator.storage?.persisted?.();
    usage = kept ? 'This browser has marked the data as protected, so it will not be cleared to free up space.' : 'This browser has not promised to keep the data if space runs low. Installing to your Home Screen and backing up both help.';
  } catch { usage = ''; }
  const el = document.getElementById('storage-info');
  if (el) el.textContent = usage;
}

export function settings() {
  const s = S.settings, b = S.meta.lastBackup;
  storageInfo();
  return h`${page('Settings')}
    <div class="cols"><div class="stack-lg">
    <section class="card"><h2>Workout</h2>
      ${toggle('Warm-up', 'set', s.warmup, '', 'warmup')}${toggle('Cooldown', 'set', s.cooldown, '', 'cooldown')}
      ${line('Adjust all rests', 'Added to every rest period. Set each one individually in the weekly plan', { k: 'restAdjust', step: 5, min: -45, max: 120, unit: 's' })}
      ${line('Changeover in supersets', 'Time to move between paired exercises', { k: 'transition', step: 5, max: 60, unit: 's' })}
      ${toggle('Start rest automatically', 'set', s.autoRest, 'After you complete a set', 'autoRest')}
      ${toggle('Run timed exercises automatically', 'set', s.autoTimed, 'Warm-ups, circuits and mobility flow without tapping', 'autoTimed')}
      ${toggle('Ask how hard each set was', 'set', s.effort, 'Reps in reserve, always optional', 'effort')}
      ${toggle('Timer sounds', 'set', s.sound, 'On iPhone, the silent switch mutes these', 'sound')}
      ${toggle('Keep the screen on during workouts', 'set', s.wake, '', 'wake')}</section>
    <section class="card"><h2>Weights</h2>${line('Lightest dumbbell', '', { k: 'minWeight', step: 0.5, min: 0.5, max: 100, unit: 'kg' })}${line('Heaviest dumbbell', '', { k: 'maxWeight', step: 2.5, min: 1, max: 200, unit: 'kg' })}${line('Increment', 'Used for the + and − buttons and for suggestions', { k: 'increment', step: 0.5, min: 0.5, max: 20, unit: 'kg' })}${line('Barbell', '', { k: 'barWeight', step: 2.5, max: 100, unit: 'kg' })}</section>
    <section class="card"><h2>My equipment</h2><p class="hint">Swaps you can do now are listed first. Tick new kit when you buy it.</p>${Object.entries(EQUIPMENT).map(([k, n]) => toggle(n, 'set-eq', s.equipment[k], '', k))}</section>
    </div><div class="stack-lg">
    <section class="card"><h2>Appearance</h2>${segmented('theme', [['auto', 'Match device'], ['light', 'Light'], ['dark', 'Dark']], s.theme, 'Theme')}</section>
    <section class="card"><h2>Your data</h2>
      <p>Everything is stored on this device, in this browser. There is no account and nothing is uploaded. The Home Screen app and Safari keep separate copies, so use one of them consistently.</p><p class="hint" id="storage-info">${usage}</p>
      <h3>Back up</h3><p class="hint">${b ? `Last backup ${dFull(b.slice(0, 10))}.` : 'Not backed up yet.'} The backup file holds your history, plan, exercises and settings. Save it to iCloud Drive or email it to yourself.</p>
      <div class="actions"><button class="btn primary" data-act="backup">Back up everything (JSON)</button><button class="btn" data-act="csv" ${S.sessions.length ? '' : 'disabled'}>Export history (CSV)</button></div>
      <h3>Restore</h3><p class="hint">Choose a backup file to bring your data to this device.</p><label class="btn file">Choose backup file<input type="file" accept=".json,application/json" data-chg="restore"></label></section>
    <section class="card"><h2>Programme</h2><div class="actions"><a class="btn" href="#/plan">Edit weekly plan</a><button class="btn quiet" data-act="reset-plan">Restore original programme</button></div></section>
    <section class="card"><h2>Put it on your iPhone</h2><ol class="text"><li>Open this page in Safari.</li><li>Tap Share, then Add to Home Screen.</li><li>Open Twenty from the new icon. It works offline.</li></ol></section>
    ${safety()}
    <button class="btn quiet" data-act="erase">${icon('trash')}Erase all data</button></div></div>`;
}

onChange({
  set: async (v, { k }) => { S.settings[k] = v; await save('settings'); render(); },
  'set-eq': async (v, { k }) => { S.settings.equipment[k] = v; await save('settings'); render(); },
  'set-num': async (v, { k, min, max }) => {
    const n = String(v).trim().startsWith('-') ? -(parseNum(String(v).trim().slice(1)) ?? 0) : parseNum(v);
    if (n !== null) S.settings[k] = Math.min(Number(max), Math.max(Number(min), n));
    if (S.settings.maxWeight < S.settings.minWeight) S.settings.maxWeight = S.settings.minWeight;
    await save('settings'); render();
  },
  restore: async (v, d, el) => {
    const file = el.files[0];
    el.value = '';
    if (!file) return;
    let data;
    try { data = readBackup(await file.text()); } catch (e) { toast(e.message); return; }
    const c = await ask('Restore this backup?', `It holds ${plural(data.sessions.length, 'workout')}. Replacing swaps out everything on this device, which has ${plural(S.sessions.length, 'workout')}. Adding keeps what is here and brings in only the workouts and exercises you do not have.`, 'Replace everything', { danger: true, extra: [['merge', 'Add missing workouts only']] });
    if (!c) return;
    if (await restore(data, c === 'merge' ? 'merge' : 'replace')) toast('Backup restored.');
    applyTheme(); render();
  },
});
on({
  theme: async ({ v }) => { S.settings.theme = v; await save('settings'); applyTheme(); render(); },
  backup: async () => {
    const at = new Date().toISOString();
    if (!(await saveFile(`twenty-backup-${today()}.json`, JSON.stringify({ ...backup(), meta: { ...S.meta, lastBackup: at } }, null, 1), 'application/json'))) return;
    S.meta.lastBackup = at; await save('meta'); toast('Backup file created.'); render();
  },
  csv: async () => { if (await saveFile(`twenty-history-${today()}.csv`, `\ufeff${toCSV(S.sessions)}`, 'text/csv')) toast(`${num(S.sessions.length)} workouts exported.`); },
  erase: async () => {
    if (!(await ask('Erase all data?', 'This deletes every workout, template and setting on this device. Without a backup file it cannot be recovered.', 'Erase everything', { danger: true }))) return;
    await eraseAll(); applyTheme(); toast('All data erased.'); go('#/');
  },
});
