import { S, load, onStorageError, exercise } from './store.js';
import { wire, icon, setRender, toast, unlockAudio, closeSheet, on } from './ui.js';
import { h, today } from './util.js';
import { play } from './figure.js';
import { mountCharts } from './charts.js';
import { checkAway } from './session.js';
import { home } from './views/home.js';
import { workout, heartbeat, flush } from './views/workout.js';
import { plan, editor } from './views/plan.js';
import { history as historyView, session } from './views/history.js';
import { progress } from './views/progress.js';
import { library, detail, exerciseForm } from './views/library.js';
import { settings, applyTheme } from './views/settings.js';

const NAV = [['', 'home', 'Dashboard', 'Home'], ['plan', 'plan', 'Weekly plan', 'Plan'], ['workout', 'play', 'Start workout', 'Start'], ['history', 'history', 'History', 'History'], ['progress', 'progress', 'Progress', 'Progress'], ['library', 'library', 'Exercise library', 'Library']];
const ROUTES = {
  '': home, plan, workout, history: historyView, progress, library, settings,
  edit: editor, exercise: detail, 'new-exercise': exerciseForm, session: (id, f) => session(id, f === 'new'),
};
const PARENT = { edit: 'plan', exercise: 'library', 'new-exercise': 'library', session: 'history' };
const view = document.getElementById('view');
let lastHash = null, day = today();

function render() {
  const [name = '', a, b] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const fn = ROUTES[name] || home;
  const moved = lastHash !== location.hash;
  // Redrawing replaces the markup, so put keyboard focus and open details back where they were.
  const f = document.activeElement;
  const key = !moved && f && view.contains(f) ? f.id || Object.entries(f.dataset).map(([k, v]) => `[data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${CSS.escape(v)}"]`).join('') : '';
  const opened = moved ? [] : [...view.querySelectorAll('details')].map((d) => d.open);
  const running = (name === 'workout' && !!S.active);
  view.innerHTML = fn(a, b).s;
  document.body.classList.toggle('in-workout', running);
  if (!moved) [...view.querySelectorAll('details')].forEach((d, i) => { if (opened[i] !== undefined) d.open = opened[i]; });
  if (key) { try { (document.getElementById(key) || (key.startsWith('[') && view.querySelector(key)))?.focus({ preventScroll: true }); } catch { /* element gone */ } }
  const at = PARENT[name] ?? name;
  document.getElementById('nav').innerHTML = h`<a class="brand" href="#/">Twenty</a>${NAV.map(([p, i, long, short]) => h`<a href="#/${p}" class="${p === 'workout' ? 'go' : ''}" ${at === p ? h`aria-current="page"` : ''}>${icon(i)}<span class="long">${p === 'workout' && S.active ? 'Resume workout' : long}</span><span class="short">${p === 'workout' && S.active ? 'Resume' : short}</span></a>`)}<a class="set" href="#/settings" ${at === 'settings' ? h`aria-current="page"` : ''}>${icon('settings')}<span class="long">Settings</span></a>`.s;
  document.title = running ? `${S.active.name} · Twenty` : 'Twenty';
  mountCharts(view);
  play(view, exercise);
  if (moved) { scrollTo(0, 0); lastHash = location.hash; }
}

document.getElementById('gear').innerHTML = icon('settings').s;
setRender(render);
wire(document.body);
onStorageError(() => toast('Could not save to this browser. Check that private browsing is off and there is free space.'));
const dlg = document.getElementById('sheet');
dlg.addEventListener('close', () => { closeSheet(null); flush(); });
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
addEventListener('hashchange', () => { closeSheet(null); render(); });
addEventListener('pointerdown', () => { if (S.active) unlockAudio(); }, { passive: true });
let rz, width = innerWidth;
addEventListener('resize', () => { if (innerWidth === width) return; width = innerWidth; clearTimeout(rz); rz = setTimeout(() => mountChartsAgain(), 150); });
const mountChartsAgain = () => { if (view.querySelector('[data-chart]')) mountCharts(view); };
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const paused = S.active?.pausedAt;
  checkAway();
  if (S.active?.pausedAt !== paused || day !== today()) { day = today(); render(); }
});

await load();
applyTheme();
checkAway();
render();
setInterval(heartbeat, 200);
navigator.storage?.persist?.().catch(() => {});

if ('serviceWorker' in navigator && !['localhost', '127.0.0.1'].includes(location.hostname)) {
  const hadOne = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const offer = () => { if (reg.waiting && hadOne) toast('An update is ready.', { act: 'update', label: 'Reload', sticky: true }); };
    offer();
    reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', offer));
    on({ update: () => { navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true }); reg.waiting?.postMessage('activate'); } });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
}
