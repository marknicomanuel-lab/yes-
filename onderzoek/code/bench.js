// bench.js — draai met: node onderzoek/code/bench.js
// Tijd voor het zoeken van buren: brute kracht tegen hashgrid, op deze CPU.
// Dit zegt niets over een GPU; het vergelijkt alleen varianten onderling.
// Meet inclusief het bouwen van het rooster, na opwarmen, met p95.
import { createState } from './state.js';
import { bruteForcePairs } from './reference.js';
import { gridPairs } from './hashgrid.js';
import { rng } from './test-rng.js';

function scene(n, seed) {
  // Vaste dichtheid: ~1 deeltje per (0,06 m)³, dus de kubus groeit met n.
  const L = 0.06 * Math.cbrt(n), r = rng(seed);
  const s = createState(n, 5);
  for (let i = 0; i < n; i++) {
    s.x[i] = L * r(); s.y[i] = L * r(); s.z[i] = L * r();
    s.radius[i] = 0.03; s.mass[i] = 1;
  }
  for (let b = 0; b < 5; b++) { s.bx[b] = L * r(); s.by[b] = L * r(); s.bz[b] = L * r(); s.bradius[b] = 0.2; s.bmass[b] = 50; }
  return s;
}

function time(fn, reps, warm = 3) {
  for (let i = 0; i < warm; i++) fn();
  const t = [];
  for (let i = 0; i < reps; i++) { const a = performance.now(); fn(); t.push(performance.now() - a); }
  t.sort((a, b) => a - b);
  return { med: t[Math.floor(t.length / 2)], p95: t[Math.min(t.length - 1, Math.ceil(0.95 * t.length) - 1)] };
}

console.log('n       | brute kracht p95 | hashgrid mediaan | hashgrid p95 | contacten');
for (const n of [1000, 5000, 20000]) {
  const s = scene(n, 7);
  // Gelijke aantallen runs voor beide methoden (ChatGPT r30).
  const g = time(() => gridPairs(s), 10, 2);
  const bf = n <= 5000 ? time(() => bruteForcePairs(s), 10, 2).p95.toFixed(1) + ' ms' : 'overgeslagen';
  console.log(`${String(n).padEnd(7)} | ${bf.padEnd(16)} | ${g.med.toFixed(2).padStart(8)} ms      | ${g.p95.toFixed(2).padStart(8)} ms  | ${gridPairs(s).length / 2}`);
}

// ---------------------------------------------------------------------------
// Substeps × iteraties (ChatGPT r29/r30), zelfde scène en fysieke tijd (2 s),
// zonder zwaartekracht: 300 deeltjes en 3 zware bollen die erin vallen.
// XPBD krijgt e = 0,907, gelijk aan de DEM-restitutie (Schwager & Pöschel), zodat de
// energie vergelijkbaar is. Beide gebruiken de hashgrid voor het zoeken van buren.
// Tijd per frame inclusief swept zoekstap en rooster. Alleen CPU-vergelijking.
import { createState as cs, FRAME_DT } from './state.js';
import { step as demStep, totalMomentum, kineticEnergy } from './reference.js';
import { xpbdStep } from './xpbd.js';
function mixed() {
  const r = rng(42), s = cs(300, 3);
  for (let i = 0; i < 300; i++) {
    s.x[i] = 0.12 * (i % 7) + 0.01 * r(); s.y[i] = 0.12 * (Math.floor(i / 7) % 7) + 0.01 * r(); s.z[i] = 0.12 * Math.floor(i / 49) + 0.01 * r();
    s.vx[i] = r() - 0.5; s.vy[i] = r() - 0.5; s.vz[i] = r() - 0.5; s.radius[i] = 0.03; s.mass[i] = i % 2 ? 1.6 : 1;
  }
  for (let b = 0; b < 3; b++) { s.bx[b] = 0.15 + 0.25 * b; s.by[b] = 1.1; s.bz[b] = 0.4; s.bvy[b] = -2; s.bradius[b] = 0.1; s.bmass[b] = 50; }
  return s;
}
function maxOverlap(s) {
  let m = 0;
  const N = s.n + s.nb, P = id => id < s.n ? [s.x[id], s.y[id], s.z[id], s.radius[id]] : [s.bx[id - s.n], s.by[id - s.n], s.bz[id - s.n], s.bradius[id - s.n]];
  for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) {
    const A = P(a), B = P(b), o = A[3] + B[3] - Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
    if (o > m) m = o;
  }
  return m;
}
console.log('\nmethode            | ms/frame mediaan | p95   | p99   | max overlap/diameter | E eind/start | impulsdrift | splits / max diepte / onopgelost');
const configs = [['DEM 20 substeps', null], ['XPBD 1×4', [1, 4]], ['XPBD 2×2', [2, 2]], ['XPBD 4×1', [4, 1]], ['XPBD 4×4', [4, 4]], ['XPBD 20×1', [20, 1]]];
for (const [name, cfg] of configs) {
  const s = mixed(), p0 = totalMomentum(s), E0 = kineticEnergy(s), M = 300 * 1.3 + 150;
  const t = []; let ov = 0, splits = 0, depth = 0, unres = 0;
  for (let f = 0; f < 120; f++) {
    const a = performance.now();
    if (cfg) { const st = xpbdStep(s, FRAME_DT, cfg[0], cfg[1], { e: 0.907 }); splits += st.splits; depth = Math.max(depth, st.maxDepth); unres += st.unresolved; }
    else for (let k = 0; k < 20; k++) demStep(s, FRAME_DT / 20, { k: 2e5, c: 20, gravity: 0 }, gridPairs(s));
    t.push(performance.now() - a);
    ov = Math.max(ov, maxOverlap(s)); // elk frame, buiten de tijd (ChatGPT r35)
  }
  t.sort((a, b) => a - b);
  const p1 = totalMomentum(s), dp = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) / M;
  console.log(`${name.padEnd(18)} | ${t[60].toFixed(2).padStart(8)} ms      | ${t[113].toFixed(2).padStart(5)} | ${t[118].toFixed(2).padStart(5)} | ${(100 * ov / 0.06).toFixed(1).padStart(8)}%            | ${(kineticEnergy(s) / E0).toFixed(3).padStart(8)}     | ${dp.toExponential(1)}     | ${cfg ? `${splits} / ${depth} / ${unres}` : '—'}`);
}
