// The original programme. Reset restores exactly this.
// Template item: ex, sets, lo, hi, unit, side, rest (seconds), ss (superset with the next item).
const it = (ex, sets, lo, hi, o = {}) => ({ ex, sets, lo, hi, unit: 'reps', side: false, rest: 60, ss: false, ...o });
const timed = (ex, sec, o = {}) => it(ex, 1, sec, sec, { unit: 'time', rest: 5, ...o });
const w = (ex, sec) => ({ ex, sec });

const WARM_UPPER = [w('march', 40), w('shoulder-mobility', 40), w('cat-cow', 40), w('pull-apart', 40)];
const WARM_LOWER = [w('march', 40), w('bw-squat', 40), w('hip-flexor', 40), w('glute-bridge', 30)];
const COOL_UPPER = [w('thoracic-rotation', 60), w('breathing', 40)];
const COOL_LOWER = [w('hip-flexor', 50), w('hamstring', 50)];

export const TEMPLATES = [
  { id: 'upperA', name: 'Upper Body A', focus: 'Horizontal push and pull, shoulders, arms', kind: 'upper', type: 'strength', warm: WARM_UPPER, cool: COOL_UPPER, items: [
    it('db-bench', 3, 8, 12, { ss: true }), it('chest-row', 3, 10, 12),
    it('lateral-raise', 2, 12, 15, { ss: true }), it('hammer-curl', 2, 10, 12)] },
  { id: 'lowerA', name: 'Lower Body A', focus: 'Quads, glutes, hamstrings and calves', kind: 'lower', type: 'strength', warm: WARM_LOWER, cool: COOL_LOWER, items: [
    it('goblet-squat', 3, 10, 12, { ss: true }), it('db-rdl', 3, 10, 12),
    it('reverse-lunge', 2, 8, 8, { side: true, ss: true }), it('calf-raise', 2, 15, 15)] },
  { id: 'shoulderCore', name: 'Shoulder and Core', focus: 'Shoulder strength, stability and core', kind: 'core', type: 'strength', warm: [w('march', 40), w('shoulder-mobility', 40), w('cat-cow', 40)], cool: [w('childs-pose', 40), w('breathing', 30)], items: [
    it('band-er', 2, 12, 12, { side: true, rest: 30, ss: true }), it('face-pull', 2, 12, 15, { rest: 30 }),
    it('scaption', 2, 10, 12, { rest: 40 }),
    it('dead-bug', 3, 10, 10, { side: true, rest: 30 }), it('side-plank', 2, 30, 30, { unit: 'time', side: true, rest: 30 })] },
  { id: 'upperB', name: 'Upper Body B', focus: 'Back, chest, shoulders and triceps', kind: 'upper', type: 'strength', warm: WARM_UPPER, cool: COOL_UPPER, items: [
    it('incline-press', 3, 8, 12, { ss: true }), it('one-arm-row', 3, 10, 10, { side: true, rest: 45 }),
    it('shoulder-press', 2, 8, 10, { ss: true, rest: 45 }), it('band-triceps', 2, 12, 15, { rest: 45 })] },
  { id: 'lowerB', name: 'Lower Body B', focus: 'Single-leg strength and posterior chain', kind: 'lower', type: 'strength', warm: WARM_LOWER, cool: COOL_LOWER, items: [
    it('split-squat', 2, 8, 8, { side: true }), it('hip-thrust', 3, 12, 12),
    it('sl-rdl', 2, 10, 10, { side: true, ss: true }), it('glute-bridge', 2, 15, 15)] },
  { id: 'conditioning', name: 'Full-Body Conditioning', focus: 'Three-round circuit', kind: 'cardio', type: 'circuit', rounds: 3, roundRest: 40, change: 15,
    warm: [w('march', 60), w('shoulder-mobility', 45), w('hip-flexor', 45), w('glute-bridge', 30)], cool: [w('hamstring', 75), w('childs-pose', 45), w('breathing', 60)], items: [
      timed('bw-squat', 40), timed('step-up', 40), timed('band-row', 40), timed('march', 40)] },
  { id: 'mobility', name: 'Mobility and Recovery', focus: 'Easy movement and relaxed breathing', kind: 'mobility', type: 'mobility', warm: [], cool: [], items: [
    timed('cat-cow', 120), timed('thoracic-rotation', 180), timed('hip-flexor', 180), timed('hamstring', 180), timed('shoulder-mobility', 240), timed('breathing', 300)] },
  { id: 'fullA', name: 'Full Body A', focus: 'Squat, push and pull', kind: 'core', type: 'strength', warm: WARM_UPPER, cool: COOL_LOWER, items: [
    it('goblet-squat', 3, 10, 12, { ss: true }), it('db-bench', 3, 8, 12),
    it('chest-row', 3, 10, 12, { ss: true }), it('dead-bug', 2, 10, 10, { side: true, rest: 45 })] },
  { id: 'fullB', name: 'Full Body B', focus: 'Hinge, press and row', kind: 'core', type: 'strength', warm: WARM_UPPER, cool: COOL_LOWER, items: [
    it('db-rdl', 3, 10, 12, { ss: true }), it('incline-press', 3, 8, 12),
    it('reverse-lunge', 2, 8, 8, { side: true, ss: true, rest: 45 }), it('band-row', 2, 12, 15, { rest: 45 }),
    it('face-pull', 2, 12, 15, { rest: 30 })] },
];

// p: 'core' (counts towards the week) or 'optional'. t: 'rotate' alternates Full Body A and B.
const d = (t, p = 'core') => (t ? { t, p } : null);
export const SCHEDULES = {
  5: [d('upperA'), d('lowerA'), d('shoulderCore'), d('upperB'), d('lowerB'), d('conditioning', 'optional'), d('mobility', 'optional')],
  4: [d('upperA'), d('lowerA'), d('shoulderCore', 'optional'), d('upperB'), d('lowerB'), d('conditioning', 'optional'), d('mobility', 'optional')],
  3: [d('rotate'), null, d('rotate'), null, d('rotate'), null, d('mobility', 'optional')],
};

// Added to upper-body warm-ups on the four-day plan, replacing the dedicated shoulder day.
export const SHOULDER_WARM = [w('band-er', 40), w('face-pull', 40)];

export const KINDS = { upper: 'Upper', lower: 'Lower', core: 'Core', cardio: 'Conditioning', mobility: 'Mobility', other: 'Other' };
export const isRotating = (id) => id === 'fullA' || id === 'fullB';
