# Twenty

A home workout companion built around 20-minute sessions. Open it, press Start, follow the exercises with timers, and your sets are saved as you go.

It is an installable web app: it runs full screen from an iPhone Home Screen, works offline, and has no account, server or third-party code.

## What it does

- **Dashboard**: today's workout, a 10-minute version, the week at a glance, and exercises ready for more weight.
- **Weekly plan**: a seven-day programme. Edit sets, reps, rests, supersets and warm-ups, move days, save templates, or restore the original. Choose 5, 4 or 3 training days.
- **Start workout**: demonstrations, last time's numbers, set logging, rest and work timers, pause, skip, swap and notes. Survives a refresh or closing the app.
- **History**: calendar of completed, shortened, missed and skipped days, with every set editable.
- **Progress**: weight, reps, estimated max, volume and consistency, by exercise and date range.
- **Exercise library**: 62 exercises with animated demonstrations, plus your own.

Missed workouts are never moved to another day. Weight increases are only ever suggested.

## Put it on an iPhone

In Safari on the phone:

1. Open <https://carldingfelder.github.io/twenty/>.
2. Tap Share, then **Add to Home Screen**.
3. Always open it from that icon. Safari and the Home Screen app keep separate data.

Needs iOS 16.4 or later. Timer sounds follow the silent switch, and iOS stops them if the phone is locked, so the app keeps the screen on during a workout.

## Run it on a computer

```
python3 serve.py
```

Then open <http://localhost:8000>. Only Python 3 is needed.

## Where data is stored, and how to back it up

Everything stays in the browser on the device you use. Nothing is uploaded, and none of it is in this repository.

| Data | Where |
|---|---|
| Finished workouts, one record each | IndexedDB `twenty`, store `sessions` |
| Settings, templates, plan, skipped days, own exercises | IndexedDB `twenty`, store `kv` |
| Workout in progress | localStorage `twenty.active`, written on every change |

Deleting the app from the Home Screen, or clearing Safari's website data, deletes this data. So:

- **Settings → Back up everything (JSON)** makes one file with all of it. On iPhone, choose *Save to Files* and put it in iCloud Drive. The dashboard reminds you when a backup is due.
- **Settings → Choose backup file** restores it, on this or another device, either replacing everything or adding only missing workouts.
- **Settings → Export history (CSV)** gives one row per set for a spreadsheet. It is for analysis and cannot be restored.

### Data structure

- **Exercise**: muscles, equipment, instructions, cues, mistakes, alternatives, default sets and reps, and how weight is counted (`pair`, `single`, `bar`, `none`).
- **Template**: warm-up, exercises (sets, rep range, rest, superset link) and cooldown.
- **Plan**: which template falls on which day, with a dated log so later edits do not change which past days were missed.
- **Session**: date, duration, status, notes, shoulder comfort, and entries. Each entry holds its **sets**: weight, reps or seconds, and reps in reserve.

Volume counts both dumbbells and both sides.

## Hosting

Every push to `main` publishes the app to GitHub Pages (`.github/workflows/pages.yml`).

`python3 build.py` puts a release in `dist/`. Any static HTTPS host can serve that folder. The build stamps a version from the file contents, and installed copies offer to reload when it changes.

## Code

| Path | Purpose |
|---|---|
| `js/exercises.js`, `js/programme.js` | Exercise library and the original programme |
| `js/store.js` | Storage, backup and restore |
| `js/logic.js` | Schedule, time estimates, supersets, progression advice |
| `js/session.js` | Workout in progress and timers |
| `js/figure.js`, `js/charts.js` | Demonstration figures and charts |
| `js/views/` | One file per screen |
| `serve.py`, `build.py` | Local server and release build |
| `tests/test_app.py` | End-to-end tests in Chrome |

Tests: `python3 -m venv .venv && .venv/bin/pip install playwright && .venv/bin/python tests/test_app.py`
