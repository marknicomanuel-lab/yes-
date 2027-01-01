// test.js — draai met: node onderzoek/code/test.js
// Juistheidstoetsen voor stap 1 (referentie) en stap 2 (hashgrid).
// Geen snelheidsmeting: die staat in bench.js.
import { createState, MATERIAL, FRAME_DT } from './state.js';
import {
  step, validate, bruteForcePairs, totalMass, totalMomentum, kineticEnergy,
  potentialEnergy, STATE_ARRAYS, count, posX, rad,
} from './reference.js';
import { gridPairs, buildGrid } from './hashgrid.js';

import { rng } from './test-rng.js';

let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'OK  ' : 'FOUT'} ${name}: ${detail}`); if (!ok) fail++; };

// ---------------------------------------------------------------------------
// Contactparameters. De botsingstijd hangt af van de GEREDUCEERDE massa
// μ = mᵢmⱼ/(mᵢ+mⱼ), niet van m (ChatGPT r29, punt 3). Twee waterdeeltjes:
// μ = 0,5 kg, ongedempte periode 2π·sqrt(μ/k) ≈ 9,9 ms; het contact duurt
// ongeveer een halve periode ≈ 5 ms, dus maar ~6 stappen bij dt = 0,83 ms.
// Deeltje tegen een zware bol: μ ≈ 0,98 kg (niet 50), ~8 stappen.
const SUBSTEPS = 20;
const DT = FRAME_DT / SUBSTEPS;
const K = 2e5, C = 20;
const params = { k: K, c: C, gravity: 0 }; // zonder zwaartekracht moet impuls exact blijven

// ---------------------------------------------------------------------------
// 1) Gemengde scène: 300 deeltjes (water en zand), 3 zware bollen.
function scene(seed) {
  const r = rng(seed);
  const s = createState(300, 3);
  // Startraster zonder overlap (afstand 0,12 > 2·straal 0,06). Een start met
  // overlap stopt veerenergie in de scène (zo faalde de eerste versie in r32).
  for (let i = 0; i < s.n; i++) {
    const gx = i % 7, gy = Math.floor(i / 7) % 7, gz = Math.floor(i / 49);
    s.x[i] = 0.12 * gx + 0.01 * r(); s.y[i] = 0.12 * gy + 0.01 * r(); s.z[i] = 0.12 * gz + 0.01 * r();
    s.vx[i] = r() - 0.5; s.vy[i] = r() - 0.5; s.vz[i] = r() - 0.5;
    s.radius[i] = 0.03;
    s.material[i] = i % 2 ? MATERIAL.SAND : MATERIAL.WATER;
    s.mass[i] = s.material[i] === MATERIAL.SAND ? 1.6 : 1.0;
  }
  for (let b = 0; b < s.nb; b++) {
    // Boven het blok, vallend met 2 m/s; de bollen raken ook elkaar niet bij de start.
    s.bx[b] = 0.15 + 0.25 * b; s.by[b] = 1.1; s.bz[b] = 0.4; s.bvy[b] = -2;
    s.bradius[b] = 0.1; s.bmass[b] = 50;
  }
  validate(s);
  return s;
}

const energy = s => kineticEnergy(s) + potentialEnergy(s, K);

function runScene(seed, frames, usePairs) {
  const s = scene(seed);
  const m0 = totalMass(s), p0 = totalMomentum(s), e0 = energy(s);
  let eMax = e0;
  for (let f = 0; f < frames * SUBSTEPS; f++) {
    step(s, DT, params, usePairs(s));
    // Energie na ELKE substep: ook een tijdelijke piek telt (ChatGPT r29, punt 4).
    const e = energy(s); if (e > eMax) eMax = e;
  }
  return { s, m0, p0, e0, eMax, e1: energy(s) };
}

const A = runScene(42, 120, bruteForcePairs); // 2 s fysieke tijd
check('massa behouden', totalMass(A.s) === A.m0, `${A.m0}`);
const p1 = totalMomentum(A.s);
const dp = Math.hypot(p1[0] - A.p0[0], p1[1] - A.p0[1], p1[2] - A.p0[2]) / Math.hypot(...A.p0);
check('impuls behouden (ook koppeling en lichaam–lichaam)', dp < 1e-12, `relatieve drift ${dp.toExponential(2)}`);
check('energie (kinetisch + veer) nooit > 10% boven de start (r18)', A.eMax <= 1.1 * A.e0,
  `start ${A.e0.toFixed(3)}, max ${A.eMax.toFixed(3)}, eind ${A.e1.toFixed(3)} (afname = demping)`);
const allFinite = STATE_ARRAYS.every(k => A.s[k].every(Number.isFinite));
check('geen NaN of oneindig in alle 16 toestandsarrays', allFinite, allFinite ? 'alles eindig' : 'NaN gevonden');
const B = runScene(42, 120, bruteForcePairs);
const same = STATE_ARRAYS.every(k => A.s[k].every((v, i) => Object.is(v, B.s[k][i])));
check('deterministisch: twee runs bitgelijk in elke array', same, same ? 'identiek' : 'verschil');

// ---------------------------------------------------------------------------
// 2) Eén geïsoleerde frontale botsing: impuls exact, en de restitutie
//    (uitgaande/ingaande snelheid) moet convergeren naar de analytische
//    waarde e = exp(−ζπ/√(1−ζ²)), ζ = c / (2√(kμ)), als dt kleiner wordt.
function headOn(v0, dt, mB = 1, rB = 0.03) {
  const s = createState(1, 1);
  s.x[0] = -0.2; s.vx[0] = v0; s.mass[0] = 1; s.radius[0] = 0.03;
  s.bx[0] = 0; s.bmass[0] = mB; s.bradius[0] = rB;
  const p0 = totalMomentum(s)[0];
  let maxPen = 0;
  const steps = Math.ceil((0.4 / Math.max(v0, 0.1)) / dt) + 400;
  for (let t = 0; t < steps; t++) {
    step(s, dt, params);
    const pen = (0.03 + rB) - Math.abs(s.x[0] - s.bx[0]);
    if (pen > maxPen) maxPen = pen;
  }
  const rel = (s.bvx[0] - s.vx[0]) / v0; // restitutie
  return { e: rel, maxPen, dp: Math.abs(totalMomentum(s)[0] - p0), passed: s.x[0] > s.bx[0] };
}
{
  const mu = 0.5, zeta = C / (2 * Math.sqrt(K * mu));
  const eTheory = Math.exp(-zeta * Math.PI / Math.sqrt(1 - zeta * zeta));
  const r1 = headOn(1, DT), r2 = headOn(1, DT / 2), r4 = headOn(1, DT / 4);
  check('botsing: impuls exact', Math.max(r1.dp, r2.dp, r4.dp) < 1e-14, `max |Δp| ${Math.max(r1.dp, r2.dp, r4.dp).toExponential(1)}`);
  const errs = [r1, r2, r4].map(r => Math.abs(r.e - eTheory));
  check('botsing: restitutie convergeert naar theorie bij kleinere dt', errs[2] < errs[0] && errs[2] < 0.02,
    `theorie ${eTheory.toFixed(4)}; dt, dt/2, dt/4 → ${[r1, r2, r4].map(r => r.e.toFixed(4)).join(', ')}`);
  console.log(`     (afwijking bij de standaard-dt: ${(100 * errs[0] / eTheory).toFixed(1)}%; dit is de prijs van ~6 stappen per contact)`);
}

// ---------------------------------------------------------------------------
// 3) Exact samenvallende deeltjes worden uit elkaar geduwd, niet overgeslagen.
{
  const s = createState(2, 0);
  for (let i = 0; i < 2; i++) { s.mass[i] = 1; s.radius[i] = 0.03; }
  for (let t = 0; t < 200; t++) step(s, DT, params);
  const sep = Math.abs(s.x[0] - s.x[1]);
  check('samenvallen: deeltjes komen los, impuls blijft 0', sep >= 0.06 && Math.abs(totalMomentum(s)[0]) < 1e-15,
    `afstand ${sep.toFixed(4)} (≥ 0,06 nodig), p = ${totalMomentum(s)[0]}`);
}

// ---------------------------------------------------------------------------
// 4) Penetratie en tunneling bij hoge snelheid, tegen een zware bol (r = 0,1).
//    Limiet r18: penetratie max 50% van de tussenruimte, geen tunneling.
//    Tussenruimte hier = deeltjesdiameter 0,06 m.
{
  const rows = [];
  let vOk = 0;
  for (const v of [1, 2, 5, 10, 20, 40]) {
    const r = headOn(v, DT, 50, 0.1);
    const frac = r.maxPen / 0.06;
    rows.push(`${v} m/s: ${(100 * frac).toFixed(0)}%${r.passed ? ' TUNNELT' : ''}`);
    if (frac <= 0.5 && !r.passed) vOk = v;
  }
  console.log(`     penetratie / diameter: ${rows.join(' | ')}`);
  check('penetratie ≤ 50% en geen tunneling tot ten minste 2 m/s', vOk >= 2, `veilig tot ${vOk} m/s`);
}

// ---------------------------------------------------------------------------
// 5) Hashgrid geeft EXACT dezelfde contactset als brute kracht.
//    Moeilijke gevallen (ChatGPT r29): negatieve coördinaten, punten precies
//    op celranden, verschillende stralen, grote bollen, veel overlap.
function randomScene(seed, n, nb) {
  const r = rng(seed);
  const s = createState(n, nb);
  for (let i = 0; i < n; i++) {
    s.radius[i] = 0.01 + 0.02 * r();
    s.mass[i] = 1;
    // Een kwart van de punten precies op een celrand (veelvoud van 0,06).
    const snap = v => (r() < 0.25 ? Math.round(v / 0.06) * 0.06 : v);
    s.x[i] = snap(2 * r() - 1); s.y[i] = snap(2 * r() - 1); s.z[i] = snap(0.6 * r() - 0.3);
  }
  for (let b = 0; b < nb; b++) {
    s.bx[b] = 2 * r() - 1; s.by[b] = 2 * r() - 1; s.bz[b] = 0;
    s.bradius[b] = 0.05 + 0.3 * r(); s.bmass[b] = 10;
  }
  return s;
}
{
  let scenes = 0, pairsTotal = 0, allEqual = true;
  for (let seed = 1; seed <= 40; seed++) {
    const s = randomScene(seed, 400, 4);
    const a = bruteForcePairs(s), g = gridPairs(s);
    pairsTotal += a.length / 2; scenes++;
    if (a.length !== g.length || !a.every((v, i) => v === g[i])) { allEqual = false; break; }
  }
  check('hashgrid = brute kracht (contactset)', allEqual, `${scenes} scènes, ${pairsTotal} contacten, negatieve coördinaten, celranden, grote bollen`);
  // Geen paar twee keer, ook niet als twee buurcellen op dezelfde hash uitkomen.
  const s = randomScene(99, 400, 4);
  check('hashgrid zonder dubbele paren', new Set(Array.from({ length: gridPairs(s).length / 2 }, (_, i) =>
    `${gridPairs(s)[2 * i]},${gridPairs(s)[2 * i + 1]}`)).size === gridPairs(s).length / 2, 'elk paar één keer');
}

// 6) Dezelfde simulatie met hashgrid-paren is bitgelijk aan brute kracht,
//    omdat de paren in dezelfde volgorde staan (dus dezelfde optelvolgorde).
{
  const G = runScene(42, 30, s => gridPairs(s));
  const R = runScene(42, 30, bruteForcePairs);
  const eq = STATE_ARRAYS.every(k => G.s[k].every((v, i) => Object.is(v, R.s[k][i])));
  check('simulatie met hashgrid bitgelijk aan referentie (0,5 s)', eq, eq ? 'identiek' : 'verschil');
}

process.exit(fail ? 1 : 0);
