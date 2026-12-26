// Draws the exercise demonstrations: a jointed figure interpolated between two poses.
// Angles are degrees from straight down, positive towards the right (90 = right, 180 = up).
// f: foot anchor, h: hip anchor, t: torso, L/R: [thigh, shin], A/B: [upper arm, forearm].
// A limb can instead be {k:[x,y], b:±1}: solve the joint so the foot or hand lands on that point.
// c: spine curve, hd: head tilt, ft: foot angle relative to the shin.
const LEN = { torso: 40, thigh: 28, shin: 28, upper: 19, fore: 18 };
const rad = (d) => (d * Math.PI) / 180;
const go = ([x, y], a, l) => [x + l * Math.sin(rad(a)), y + l * Math.cos(rad(a))];
const mix = (a, b, t) => a + (b - a) * t;

function solve(from, to, l1, l2, bend) {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  const d = Math.min(Math.hypot(dx, dy), l1 + l2 - 0.01);
  const base = (Math.atan2(dx, dy) * 180) / Math.PI;
  const cos = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d || 1)));
  const a1 = base + bend * ((Math.acos(cos) * 180) / Math.PI);
  const mid = go(from, a1, l1);
  return [a1, (Math.atan2(to[0] - mid[0], to[1] - mid[1]) * 180) / Math.PI];
}

function limbAngles(spec, from, l1, l2, bend, flip) {
  if (Array.isArray(spec)) return flip ? [-spec[0], -spec[1]] : spec;
  return solve(from, spec.k, l1, l2, spec.b || bend);
}

function joints(pose, front) {
  const t = pose.t ?? 180;
  let hip = pose.h;
  const L = pose.L ?? [3, 0];
  if (!hip) {
    const foot = pose.f ?? [100, 127];
    const v = go(go([0, 0], L[0], LEN.thigh), L[1], LEN.shin);
    hip = front ? [100, 71] : [foot[0] - v[0], foot[1] - v[1]];
  }
  const neck = go(hip, t, LEN.torso);
  const head = go(neck, t + (pose.hd || 0), 13);
  const so = front ? 11 : 0, ho = front ? 6 : 0;
  const mirrorR = front && !pose.R;
  const R = pose.R ?? L, A = pose.A ?? [0, 0], B = pose.B ?? A;
  const limb = (origin, spec, l1, l2, bend, flip) => {
    const s = flip && !Array.isArray(spec) ? { ...spec, k: [2 * hip[0] - spec.k[0], spec.k[1]] } : spec;
    const [a1, a2] = limbAngles(s, origin, l1, l2, bend, flip);
    const mid = go(origin, a1, l1);
    return { origin, mid, end: go(mid, a2, l2), a2 };
  };
  return {
    hip, neck, head, t, c: pose.c || 0, ft: pose.ft,
    legL: limb([hip[0] + ho, hip[1]], L, LEN.thigh, LEN.shin, 1, false),
    legR: limb([hip[0] - ho, hip[1]], R, LEN.thigh, LEN.shin, front ? -1 : 1, mirrorR || (front && Array.isArray(R))),
    armA: limb([neck[0] + so, neck[1] + (front ? 3 : 2)], A, LEN.upper, LEN.fore, -1, false),
    armB: limb([neck[0] - so, neck[1] + (front ? 3 : 2)], B, LEN.upper, LEN.fore, front ? 1 : -1, front && Array.isArray(B)),
  };
}

function blend(a, b, t) {
  const spec = (x, y) => {
    if (x === undefined) return undefined;
    if (Array.isArray(x) && Array.isArray(y)) return x.map((v, i) => mix(v, y[i], t));
    if (x.k && y.k) return { k: x.k.map((v, i) => mix(v, y.k[i], t)), b: x.b };
    return null;
  };
  // Work on solved joints when the two poses describe a limb differently.
  const out = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k], y = b[k];
    if (typeof (x ?? y) === 'number') out[k] = mix(x ?? (k === 'ft' ? 90 : 0), y ?? (k === 'ft' ? 90 : 0), t);
    else out[k] = spec(x ?? y, y ?? x);
  }
  return out;
}

const n = (v) => v.toFixed(1);
const P = (p) => `${n(p[0])},${n(p[1])}`;

function normalise(pose, front) {
  // Resolve point-targeted limbs to angles so any two poses can be blended.
  const j = joints(pose, front);
  const ang = (o, m) => (Math.atan2(m[0] - o[0], m[1] - o[1]) * 180) / Math.PI;
  const toAngles = (l) => [ang(l.origin, l.mid), l.a2];
  return { j, toAngles };
}

function prepare(demo) {
  if (demo._ready) return demo._ready;
  const { front } = demo;
  const a = { ...demo.a }, b = { ...demo.b };
  const near = (x, y) => { while (y - x > 200) y -= 360; while (y - x < -200) y += 360; return y; };
  for (const [key, limb] of [['L', 'legL'], ['R', 'legR'], ['A', 'armA'], ['B', 'armB']]) {
    const x = a[key], y = b[key];
    if (x && y && Array.isArray(x) !== Array.isArray(y)) {
      const ax = normalise(demo.a, front), bx = normalise(demo.b, front);
      a[key] = ax.toAngles(ax.j[limb]);
      b[key] = bx.toAngles(bx.j[limb]).map((v, i) => near(a[key][i], v));
    } else if ((x && !y) || (y && !x)) {
      // Missing side copies its partner limb.
      const partner = { R: 'L', B: 'A' }[key];
      if (!x) a[key] = a[partner]; else b[key] = b[partner];
    }
  }
  return (demo._ready = { a, b });
}

function draw(demo, t) {
  const { a, b } = prepare(demo);
  const j = joints(blend(a, b, t), demo.front);
  const limb = (l, cls) => `<path class="${cls}" d="M${P(l.origin)}L${P(l.mid)}L${P(l.end)}"/>`;
  const foot = (l, cls) => demo.front
    ? `<path class="${cls}" d="M${P(l.end)}l${l === j.legL ? 5 : -5},2"/>`
    : `<path class="${cls}" d="M${P(l.end)}L${P(go(l.end, l.a2 + (j.ft ?? 90), 8))}"/>`;
  const far = demo.front ? 'fig' : 'fig far';
  const weight = (p) => demo.front || demo.db === 'hip'
    ? `<path class="wt" d="M${n(p[0] - 6)},${n(p[1])}h12"/><path class="wt cap" d="M${n(p[0] - 7)},${n(p[1] - 4)}v8M${n(p[0] + 7)},${n(p[1] - 4)}v8"/>`
    : `<circle class="disc" cx="${n(p[0])}" cy="${n(p[1])}" r="6"/>`;
  const at = (ref) => (Array.isArray(ref) ? ref : { A: j.armA.end, handB: j.armB.end, footL: j.legL.end }[ref]);
  const o = [];
  o.push('<path class="floor" d="M12,130H188"/>');
  if (demo.box) { const [x, y, w, hh] = demo.box; o.push(`<rect class="pad" x="${x}" y="${y}" width="${w}" height="${hh}" rx="2"/>`); }
  for (const [x1, y1, x2, y2] of demo.pads || []) {
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    o.push(`<path class="leg" d="M${mx},${my}V129"/><path class="pads" d="M${x1},${y1}L${x2},${y2}"/>`);
  }
  if (demo.roller) o.push(`<circle class="pad" cx="${demo.roller[0]}" cy="${demo.roller[1]}" r="8"/>`);
  o.push(limb(j.legR, far), foot(j.legR, far), limb(j.armB, far));
  if (demo.db === 1) o.push(weight(j.armB.end));
  const mid = [(j.hip[0] + j.neck[0]) / 2, (j.hip[1] + j.neck[1]) / 2];
  const ctl = go(mid, j.t + 90, j.c * 2);
  o.push(`<path class="fig body" d="M${P(j.hip)}Q${P(ctl)} ${P(j.neck)}"/>`);
  if (demo.front) o.push(`<path class="fig" d="M${P(j.armA.origin)}L${P(j.armB.origin)}M${P(j.legL.origin)}L${P(j.legR.origin)}"/>`);
  o.push(`<circle class="head" cx="${n(j.head[0])}" cy="${n(j.head[1])}" r="8"/>`);
  o.push(limb(j.legL, 'fig'), foot(j.legL, 'fig'));
  if (demo.loop) {
    const m1 = j.legL.mid, m2 = j.legR.mid;
    o.push(demo.front ? `<path class="band" d="M${P(m1)}L${P(m2)}"/>` : `<circle class="band" cx="${n(m1[0])}" cy="${n(m1[1])}" r="7"/>`);
  }
  if (demo.band) {
    const from = at(demo.band.from);
    o.push(`<path class="band" d="M${P(from)}L${P(at(demo.band.to))}"/>`);
    if (Array.isArray(demo.band.from)) o.push(`<circle class="anchor" cx="${from[0]}" cy="${from[1]}" r="3.5"/>`);
  }
  o.push(limb(j.armA, 'fig'));
  if (demo.db === 1 || demo.db === 'A') o.push(weight(j.armA.end));
  if (demo.db === 'hip') o.push(weight([j.hip[0], j.hip[1] - 9]));
  if (demo.db === 'mid') o.push(weight([(j.armA.end[0] + j.armB.end[0]) / 2, j.armA.end[1] + 4]));
  if (demo.bar) o.push(`<circle class="disc" cx="${n(j.armA.end[0])}" cy="${n(j.armA.end[1])}" r="4"/>`);
  return o.join('');
}

const VIEW = 'viewBox="0 -14 200 150"';

export function thumb(ex) {
  if (ex.image) return `<img class="demo" src="${ex.image}" alt="">`;
  if (!ex.demo) return '<span class="demo none" aria-hidden="true"></span>';
  return `<svg class="demo" ${VIEW} aria-hidden="true">${draw(ex.demo, 1)}</svg>`;
}

export function animated(ex) {
  if (ex.image) return `<img class="demo big" src="${ex.image}" alt="${ex.name.replace(/[&<>"]/g, '')}">`;
  if (!ex.demo) return '';
  return `<svg class="demo big" ${VIEW} data-demo="${ex.id}" role="img" aria-label="Demonstration figure moving between the start and finish positions">${draw(ex.demo, 0)}</svg>`;
}

let raf = 0;
export function play(root, find) {
  cancelAnimationFrame(raf);
  const nodes = [...root.querySelectorAll('[data-demo]')].map((el) => ({ el, demo: find(el.dataset.demo)?.demo })).filter((x) => x.demo);
  if (!nodes.length) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    nodes.forEach(({ el, demo }) => { el.innerHTML = `<g opacity=".28">${draw(demo, 0)}</g>${draw(demo, 1)}`; });
    return;
  }
  const PERIOD = 3400;
  let last = 0;
  const step = (now) => {
    raf = requestAnimationFrame(step);
    if (now - last < 33) return;
    last = now;
    const p = (now % PERIOD) / PERIOD;
    // Hold briefly at each end so both positions are readable.
    const tri = p < 0.5 ? p * 2 : 2 - p * 2;
    const c = Math.max(0, Math.min(1, (tri - 0.12) / 0.76));
    const e = c * c * (3 - 2 * c);
    nodes.forEach(({ el, demo }) => { el.innerHTML = draw(demo, e); });
  };
  raf = requestAnimationFrame(step);
}
