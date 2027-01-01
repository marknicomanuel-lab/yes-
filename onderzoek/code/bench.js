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
