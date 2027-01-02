// test.js — draai met: node onderzoek/code/test.js
// Juistheidstoetsen voor stap 1 (referentie) en stap 2 (hashgrid).
// Geen snelheidsmeting: die staat in bench.js.
import { createState, MATERIAL, FRAME_DT } from './state.js';
import {
  step, validate, bruteForcePairs, totalMass, totalMomentum, kineticEnergy,
  potentialEnergy, STATE_ARRAYS, count, posX, rad,
} from './reference.js';
import { gridPairs } from './hashgrid.js';
import { ccdStep } from './ccd.js';
import { xpbdStep } from './xpbd.js';
import { pavaStack } from './pava.js';
import { relativeDensity, kernelPairs, poly6, pbfStep, fluidPairs, wallPhi, wallDensity } from './pbf.js';
import { volumeOf, buoyancy, submergedSphereVolume } from './state.js';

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
  validate(s, DT, params);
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
// Schaal = totale massa × 1 m/s, vast gekozen: |p0| kan bij netto impuls 0
// willekeurig klein zijn en maakt de toets dan zinloos (ChatGPT r30).
const dp = Math.hypot(p1[0] - A.p0[0], p1[1] - A.p0[1], p1[2] - A.p0[2]) / (A.m0 * 1);
check('impuls behouden (ook koppeling en lichaam–lichaam)', dp < 1e-12, `relatieve drift ${dp.toExponential(2)}`);
check('energie (kinetisch + veer) nooit > 10% boven de start (r18)', A.eMax <= 1.1 * A.e0,
  `start ${A.e0.toFixed(3)}, max ${A.eMax.toFixed(3)}, eind ${A.e1.toFixed(3)} (afname = demping)`);
const allFinite = STATE_ARRAYS.every(k => A.s[k].every(Number.isFinite));
check('geen NaN of oneindig in alle 17 toestandsarrays', allFinite, allFinite ? 'alles eindig' : 'NaN gevonden');
const B = runScene(42, 120, bruteForcePairs);
const same = STATE_ARRAYS.every(k => A.s[k].every((v, i) => Object.is(v, B.s[k][i])));
check('deterministisch: twee runs bitgelijk in elke array', same, same ? 'identiek' : 'verschil');

// ---------------------------------------------------------------------------
// 2) Eén geïsoleerde frontale botsing: impuls exact, en de restitutie
//    (uitgaande/ingaande snelheid) tegen de analytische waarde.
//    Let op: bij een NIET-trekkende veer-demper stopt het contact al vóór de
//    overlap nul is. Dan geldt niet e = exp(−ζπ/√(1−ζ²)) (dat was de fout in
//    r33), maar Schwager & Pöschel 2007, vgl. 17–21:
//    β = c/(2μ), ω = √(k/μ − β²), t_c = [π − atan2(2βω, ω² − β²)]/ω, e = exp(−β·t_c).
function headOn(v0, dt, mB = 1, rB = 0.03, phase = 0) {
  const s = createState(1, 1);
  // `phase` schuift de start een fractie van een stap op: zo valt het eerste
  // contact op verschillende momenten binnen een substep (ChatGPT r30).
  s.x[0] = -0.2 - phase * v0 * dt; s.vx[0] = v0; s.mass[0] = 1; s.radius[0] = 0.03;
  s.bx[0] = 0; s.bmass[0] = mB; s.bradius[0] = rB;
  const p0 = totalMomentum(s)[0];
  let maxPen = 0, tunneled = false;
  const steps = Math.ceil((0.4 / Math.max(v0, 0.1)) / dt) + 400;
  for (let t = 0; t < steps; t++) {
    step(s, dt, params);
    const pen = (0.03 + rB) - Math.abs(s.x[0] - s.bx[0]);
    if (pen > maxPen) maxPen = pen;
    // Tunneling per substep: het middelpunt is aan de andere kant gekomen.
    if (s.x[0] > s.bx[0]) tunneled = true;
  }
  const rel = (s.bvx[0] - s.vx[0]) / v0; // restitutie
  return { e: rel, maxPen, dp: Math.abs(totalMomentum(s)[0] - p0), tunneled };
}
{
  const mu = 0.5, beta = C / (2 * mu), w = Math.sqrt(K / mu - beta * beta);
  const tc = (Math.PI - Math.atan2(2 * beta * w, w * w - beta * beta)) / w;
  const eTheory = Math.exp(-beta * tc);
  const r1 = headOn(1, DT), r2 = headOn(1, DT / 2), r4 = headOn(1, DT / 4);
  check('botsing: impuls exact', Math.max(r1.dp, r2.dp, r4.dp) < 1e-14, `max |Δp| ${Math.max(r1.dp, r2.dp, r4.dp).toExponential(1)}`);
  const errs = [r1, r2, r4].map(r => Math.abs(r.e - eTheory));
  const pct = [r1, r2, r4].map(r => (100 * (r.e - eTheory) / eTheory).toFixed(2) + '%');
  check('botsing: restitutie binnen 0,5% van theorie bij dt/2 en dt/4', errs[1] / eTheory < 0.005 && errs[2] / eTheory < 0.005,
    `theorie ${eTheory.toFixed(5)} (t_c = ${(tc * 1000).toFixed(3)} ms); dt, dt/2, dt/4 → ${pct.join(', ')}`);
  console.log('     (bij de standaard-dt ~5% te veerkrachtig; de convergentie is niet monotoon)');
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
// 4) Penetratie en tunneling bij hoge snelheid, tegen een zware bol (r = 0,1),
//    over 8 startfasen per snelheid: maximum én p95. Limiet r18: penetratie
//    max 50% van de tussenruimte (hier de deeltjesdiameter 0,06 m), geen tunneling.
{
  const rows = [];
  let vOk = 0, anyTunnel = false;
  for (const v of [1, 2, 5, 10, 20, 40]) {
    const pens = [];
    let tun = false;
    for (let ph = 0; ph < 8; ph++) { const r = headOn(v, DT, 50, 0.1, ph / 8); pens.push(r.maxPen / 0.06); tun ||= r.tunneled; }
    pens.sort((a, b) => a - b);
    const max = pens[7], p95 = pens[Math.ceil(0.95 * 8) - 1];
    rows.push(`${v} m/s: max ${(100 * max).toFixed(0)}%${tun ? ' TUNNELT' : ''}`);
    if (max <= 0.5 && !tun) vOk = v;
    anyTunnel ||= tun;
  }
  console.log(`     penetratie / diameter (8 fasen): ${rows.join(' | ')}`);
  check('DEM: penetratie ≤ 50% zonder tunneling tot ten minste 10 m/s', vOk >= 10,
    `veilig tot ${vOk} m/s${anyTunnel ? '; tunneling gezien' : '; geen tunneling, wel te diep boven die snelheid'}`);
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

// ---------------------------------------------------------------------------
// 7) Lege en randgevallen van de hashgrid (ChatGPT r30).
{
  const s0 = createState(0, 3);
  for (let b = 0; b < 3; b++) { s0.bx[b] = 0.15 * b; s0.bradius[b] = 0.1; s0.bmass[b] = 1; }
  const g0 = gridPairs(s0), b0 = bruteForcePairs(s0);
  check('hashgrid zonder deeltjes (alleen lichamen)', g0.length === b0.length && g0.every((v, i) => v === b0[i]), `${g0.length / 2} paren, geen oneindige lus`);
  const big = randomScene(7, 300, 2); big.bradius[0] = 50; // R/h ≈ 800: reuzenbol
  const gb = gridPairs(big), bb = bruteForcePairs(big);
  check('hashgrid met reuzenbol (R/h ≈ 800)', gb.length === bb.length && gb.every((v, i) => v === bb[i]), `${gb.length / 2} paren`);
  let threw = false;
  try { const bad = createState(1, 0); bad.mass[0] = Infinity; bad.radius[0] = 0.03; validate(bad); } catch { threw = true; }
  check('validate weigert oneindige massa', threw, threw ? 'geweigerd' : 'NIET geweigerd');
}

// ---------------------------------------------------------------------------
// 8) CCD-referentie (ccd.js): botsing van 40 m/s in ÉÉN stap van 1/60 s.
//    Het deeltje legt 0,67 m af, veel meer dan de opening van 0,07 m.
{
  const mk = () => {
    const s = createState(1, 1);
    s.x[0] = -0.2; s.vx[0] = 40; s.mass[0] = 1; s.radius[0] = 0.03;
    s.bx[0] = 0; s.bmass[0] = 50; s.bradius[0] = 0.1;
    return s;
  };
  for (const e of [1, 0.5]) {
    const s = mk();
    const p0 = totalMomentum(s)[0], E0 = kineticEnergy(s);
    const res = ccdStep(s, FRAME_DT, e);
    const gap = Math.abs(s.x[0] - s.bx[0]) - 0.13;
    const eMeas = (s.bvx[0] - s.vx[0]) / 40;
    check(`CCD e=${e}: geen tunneling of penetratie, impuls exact, restitutie exact`,
      s.x[0] < s.bx[0] && gap >= -1e-12 && Math.abs(totalMomentum(s)[0] - p0) < 1e-12 && Math.abs(eMeas - e) < 1e-12,
      `${res.events} botsing, opening ${gap.toFixed(3)} m, e gemeten ${eMeas.toFixed(6)}, E ${E0.toFixed(1)} → ${kineticEnergy(s).toFixed(1)}`);
  }
  // Ketting: drie bollen op een rij, de eerste raakt de tweede, die de derde.
  const s = createState(3, 0);
  for (let i = 0; i < 3; i++) { s.x[i] = [-0.5, 0, 0.0601][i]; s.radius[i] = 0.03; s.mass[i] = 1; }
  s.vx[0] = 40;
  const p0 = totalMomentum(s)[0], E0 = kineticEnergy(s);
  const res = ccdStep(s, FRAME_DT, 1);
  check('CCD: kettingbotsing in één stap, impuls en energie exact (e=1)',
    Math.abs(totalMomentum(s)[0] - p0) < 1e-12 && Math.abs(kineticEnergy(s) - E0) < 1e-9 && s.x[0] < s.x[1] && s.x[1] < s.x[2],
    `${res.events} botsingen, snelheden ${Array.from(s.vx).map(v => v.toFixed(2)).join(', ')}`);
  // Scherende botsing: raakt net, onder een hoek.
  const t = createState(2, 0);
  t.x[0] = -0.3; t.y[0] = 0.05; t.vx[0] = 40; t.x[1] = 0; t.y[1] = 0;
  for (let i = 0; i < 2; i++) { t.radius[i] = 0.03; t.mass[i] = [1, 3][i]; }
  const q0 = totalMomentum(t);
  ccdStep(t, FRAME_DT, 1);
  const q1 = totalMomentum(t);
  check('CCD: scherende botsing, impuls in x en y exact', Math.abs(q1[0] - q0[0]) < 1e-12 && Math.abs(q1[1] - q0[1]) < 1e-12,
    `p = (${q1[0].toFixed(6)}, ${q1[1].toFixed(6)})`);
}

// ---------------------------------------------------------------------------
// 9) CCD-randgevallen (ChatGPT r31).
{
  // Exact raken telt niet als startoverlap; een scheidende overlap wel.
  const a = createState(2, 0);
  for (let i = 0; i < 2; i++) { a.radius[i] = 0.03; a.mass[i] = 1; }
  a.x[1] = 0.06;                       // precies rakend
  const r0 = ccdStep(a, FRAME_DT, 1);
  const b = createState(2, 0);
  for (let i = 0; i < 2; i++) { b.radius[i] = 0.03; b.mass[i] = 1; }
  b.x[1] = 0.05; b.vx[1] = 1;          // overlap, maar al uit elkaar bewegend
  const r1 = ccdStep(b, FRAME_DT, 1);
  check('CCD: exact raken ≠ startoverlap; scheidende overlap wordt wel geteld', r0.startOverlaps === 0 && r1.startOverlaps === 1,
    `rakend ${r0.startOverlaps}, scheidend ${r1.startOverlaps}`);
  let threw = 0;
  for (const [dt, e] of [[NaN, 1], [FRAME_DT, 1.5], [FRAME_DT, -0.1]]) { try { ccdStep(createState(1, 0), dt, e); } catch { threw++; } }
  check('CCD: ongeldige dt of e geweigerd', threw === 3, `${threw}/3 geweigerd`);
  // Permutatie: twee bollen raken een middelste TEGELIJK van twee kanten.
  // Een sequentiële referentie is dan niet uniek; we meten hoe groot het verschil is.
  const sim = order => {
    const s = createState(3, 0);
    const xs = [-0.2, 0, 0.2], vs = [10, 0, -10];
    const ms = [1, 2, 3]; // ongelijke massa's: bij gelijke massa's verbergt symmetrie het effect
    order.forEach((o, i) => { s.x[i] = xs[o]; s.vx[i] = vs[o]; s.radius[i] = 0.03; s.mass[i] = ms[o]; });
    const p0 = totalMomentum(s)[0], E0 = kineticEnergy(s);
    ccdStep(s, FRAME_DT, 1);
    const out = []; order.forEach((o, i) => { out[o] = s.vx[i]; });
    return { v: out, dp: Math.abs(totalMomentum(s)[0] - p0), dE: Math.abs(kineticEnergy(s) - E0) };
  };
  const A1 = sim([0, 1, 2]), A2 = sim([2, 1, 0]);
  const diff = Math.max(...A1.v.map((v, i) => Math.abs(v - A2.v[i])));
  check('CCD: gelijktijdige botsing behoudt impuls en energie bij elke volgorde', Math.max(A1.dp, A2.dp) < 1e-12 && Math.max(A1.dE, A2.dE) < 1e-9,
    `snelheden ${A1.v.map(v => v.toFixed(2))} tegen ${A2.v.map(v => v.toFixed(2))}; max verschil ${diff.toFixed(2)} m/s (volgorde-afhankelijk: ${diff > 1e-9 ? 'ja' : 'nee'})`);
}

// ---------------------------------------------------------------------------
// 10) XPBD (xpbd.js) tegen de CCD-referentie, bij 40 m/s in ÉÉN substep.
{
  const mk = () => {
    const s = createState(1, 1);
    s.x[0] = -0.2; s.vx[0] = 40; s.mass[0] = 1; s.radius[0] = 0.03;
    s.bx[0] = 0; s.bmass[0] = 50; s.bradius[0] = 0.1;
    return s;
  };
  const miss = () => { // rakelings voorbij: 0,07 m naast elkaar, nodig 0,06
    const s = createState(2, 0);
    s.x[0] = -0.3; s.y[0] = 0.07; s.vx[0] = 40;
    for (let i = 0; i < 2; i++) { s.radius[i] = 0.03; s.mass[i] = 1; }
    return s;
  };
  const rows = [];
  for (const normal of ['recompute', 'fixed', 'toi']) {
    const h = mk(); xpbdStep(h, FRAME_DT, 1, 1, { e: 1, normal });
    const m = miss(); xpbdStep(m, FRAME_DT, 1, 1, { e: 1, normal });
    rows.push(`${normal}: ${h.x[0] > h.bx[0] ? 'TUNNELT' : 'e=' + ((h.bvx[0] - h.vx[0]) / 40).toFixed(3)}, spookbotsing ${Math.abs(m.vx[1]) > 1e-9 ? m.vx[1].toFixed(1) + ' m/s' : 'nee'}`);
  }
  console.log(`     normaalkeuze bij 1 substep × 1 iteratie: ${rows.join(' | ')}`);
  // Na ÉÉN frame vergelijken met CCD: posities én snelheden, bij 4 botsfasen,
  // 3 restituties, frontaal en schuin (ChatGPT r32). Plus hoekimpuls bij schuin.
  const angMom = s => { let L = 0; for (let i = 0; i < s.n; i++) L += s.mass[i] * (s.x[i] * s.vy[i] - s.y[i] * s.vx[i]);
    for (let b = 0; b < s.nb; b++) L += s.bmass[b] * (s.bx[b] * s.bvy[b] - s.by[b] * s.bvx[b]); return L; };
  let worstX = 0, worstV = 0, worstL = 0, cases = 0, tunnel = false;
  for (const yOff of [0, 0.05, 0.11]) for (const ph of [0, 0.25, 0.5, 0.9]) for (const e of [1, 0.5, 0]) {
    const mk2 = () => { const s = mk(); s.x[0] = -0.2 - ph * 40 * FRAME_DT * 0.5; s.y[0] = yOff; return s; };
    const c = mk2(), x = mk2();
    const L0 = angMom(x);
    ccdStep(c, FRAME_DT, e);
    xpbdStep(x, FRAME_DT, 1, 1, { e });
    const dX = Math.max(Math.abs(c.x[0] - x.x[0]), Math.abs(c.y[0] - x.y[0]), Math.abs(c.bx[0] - x.bx[0]), Math.abs(c.by[0] - x.by[0]));
    const dV = Math.max(Math.abs(c.vx[0] - x.vx[0]), Math.abs(c.vy[0] - x.vy[0]), Math.abs(c.bvx[0] - x.bvx[0]), Math.abs(c.bvy[0] - x.bvy[0]));
    worstX = Math.max(worstX, dX); worstV = Math.max(worstV, dV); worstL = Math.max(worstL, Math.abs(angMom(x) - L0)); cases++;
    tunnel ||= x.x[0] > x.bx[0] && yOff === 0;
  }
  const m = miss(); xpbdStep(m, FRAME_DT, 1, 1, { e: 1 });
  check("XPBD ('toi', 1×1) = CCD na één frame: posities, snelheden en hoekimpuls, geen spookbotsing",
    worstX < 1e-9 && worstV < 1e-9 && worstL < 1e-9 && !tunnel && m.vx[1] === 0 && m.vy[0] === 0,
    `${cases} gevallen (frontaal en schuin, 4 fasen, e = 1/0,5/0): max |Δx| ${worstX.toExponential(1)} m, |Δv| ${worstV.toExponential(1)} m/s, |ΔL| ${worstL.toExponential(1)}`);
  // Driebol-tegenproef (ChatGPT r33): C ligt stil achter A. Na de botsing met B
  // schuift de resttijd A door C heen, tenzij de substep gesplitst wordt.
  {
    const mk3 = () => { const s = createState(2, 1); s.x[0] = -0.2; s.vx[0] = 40; s.x[1] = -0.5;
      for (const i of [0, 1]) { s.radius[i] = 0.03; s.mass[i] = 1; } s.bmass[0] = 50; s.bradius[0] = 0.1; return s; };
    const c3 = mk3(), x3 = mk3(); ccdStep(c3, FRAME_DT, 1); const st3 = xpbdStep(x3, FRAME_DT, 1, 1, { e: 1 });
    const d = Math.max(Math.abs(c3.x[0] - x3.x[0]), Math.abs(c3.x[1] - x3.x[1]), Math.abs(c3.vx[0] - x3.vx[0]), Math.abs(c3.vx[1] - x3.vx[1]));
    check('XPBD 1×1 driebol (A–B en daarna A–C in één frame) = CCD, A niet door C', d < 1e-9 && x3.x[0] > x3.x[1],
      `A ${x3.x[0].toFixed(4)} m (CCD ${c3.x[0].toFixed(4)}), C ${x3.vx[1].toFixed(3)} m/s; ${st3.splits} substep-splitsingen, max |Δ| ${d.toExponential(1)}`);
  }
  // Kniktest (ChatGPT r34): C ligt op de UITGAANDE baan van A na de botsing met
  // B. De rechte koorde begin → eind mist C (0,083 m > 0,06), de geknikte baan niet.
  {
    const mkK = () => { const s = createState(2, 1); s.x[0] = -0.2; s.y[0] = 0.091924; s.vx[0] = 40;
      s.x[1] = -0.089571; s.y[1] = 0.209571; for (const i of [0, 1]) { s.radius[i] = 0.03; s.mass[i] = 1; }
      s.bmass[0] = 50; s.bradius[0] = 0.1; return s; };
    const c = mkK(); ccdStep(c, FRAME_DT, 1);
    const rows = []; let worst = 0, unres = 0;
    for (const [sub, it] of [[1, 1], [1, 4], [4, 4]]) {
      const x = mkK(), st = xpbdStep(x, FRAME_DT, sub, it, { e: 1 });
      const d = Math.max(...['x', 'y', 'vx', 'vy'].flatMap(k => [0, 1].map(i => Math.abs(c[k][i] - x[k][i]))));
      worst = Math.max(worst, d); unres += st.unresolved;
      rows.push(`${sub}×${it}: ${st.splits} splitsingen, diepte ${st.maxDepth}`);
    }
    check('XPBD kniktest: derde bol op de uitgaande baan wordt geraakt, = CCD, niets onopgelost', worst < 1e-9 && unres === 0,
      `C na één frame (${c.vx[1].toFixed(3)}, ${c.vy[1].toFixed(3)}) m/s; max |Δ| ${worst.toExponential(1)}; ${rows.join('; ')}`);
  }
  // e = 0-tegenproef (ChatGPT r35): A (50 kg) duwt B schuin weg; B wordt door de
  // PROJECTIE (niet door de resttijd, die is 0 bij e = 0) in C geschoven. B–C
  // stond niet in de swept lijst. Vóór de fix: 37,9% overlap, 0 onopgelost.
  {
    const mk0 = () => { const s = createState(3, 0); [[-0.2, 0.03, 50, 40], [0, 0, 1, 0], [0.35, -0.2, 1, 0]]
      .forEach(([x, y, m, v], i) => { s.x[i] = x; s.y[i] = y; s.mass[i] = m; s.vx[i] = v; s.radius[i] = 0.03; }); return s; };
    const ov = s => { let m = 0; for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) m = Math.max(m, (0.06 - Math.hypot(s.x[a] - s.x[b], s.y[a] - s.y[b])) / 0.06); return m; };
    const c = mk0(); ccdStep(c, FRAME_DT, 0);
    let worst = 0, ovMax = 0; const rows = [];
    for (const [sub, it] of [[1, 1], [1, 4], [4, 4]]) {
      const x = mk0(), st = xpbdStep(x, FRAME_DT, sub, it, { e: 0 });
      worst = Math.max(worst, ...['x', 'y', 'vx', 'vy'].flatMap(k => [0, 1, 2].map(i => Math.abs(c[k][i] - x[k][i]))));
      ovMax = Math.max(ovMax, ov(x)); rows.push(`${sub}×${it}: ${st.splits} splitsing(en), ${st.unresolved} onopgelost`);
    }
    check('XPBD e = 0: projectie schuift B in C → gedetecteerd en gesplitst, = CCD', worst < 1e-9 && ovMax < 1e-9,
      `max overlap ${(100 * ovMax).toFixed(2)}%, max |Δ| met CCD ${worst.toExponential(1)}; ${rows.join('; ')}`);
  }
  // Ketting: één CCD-frame tegen één XPBD-frame (4×4).
  const chain = (f) => {
    const s = createState(3, 0);
    for (let i = 0; i < 3; i++) { s.x[i] = [-0.5, 0, 0.0601][i]; s.radius[i] = 0.03; s.mass[i] = 1; }
    s.vx[0] = 40; const p0 = totalMomentum(s)[0], E0 = kineticEnergy(s);
    f(s); return { s, v: Array.from(s.vx), x: Array.from(s.x), dp: Math.abs(totalMomentum(s)[0] - p0), Er: kineticEnergy(s) / E0 };
  };
  const cc = chain(s => ccdStep(s, FRAME_DT, 1));
  const xc = chain(s => xpbdStep(s, FRAME_DT, 4, 4, { e: 1 }));
  const dvC = Math.max(...cc.v.map((v, i) => Math.abs(v - xc.v[i]))), dxC = Math.max(...cc.x.map((v, i) => Math.abs(v - xc.x[i])));
  check('XPBD 4×4 ketting na één frame: posities (tot 10 µm) en snelheden als CCD, impuls exact', dvC < 1e-6 && dxC < 1e-5 && xc.dp < 1e-12,
    `CCD v ${cc.v.map(v => v.toFixed(2))}, XPBD v ${xc.v.map(v => v.toFixed(2))}; |Δv| ${dvC.toExponential(1)}, positieverschil ${dxC.toExponential(1)} m, E ${xc.Er.toFixed(3)}`);
  // Bij 1×1 liggen de twee inslagen 2,5 µs uit elkaar: kleiner dan h/64. Dan
  // moet de code dat als onopgelost MELDEN (ChatGPT r34), niet verzwijgen.
  const x1 = chain(s => { const st = xpbdStep(s, FRAME_DT, 1, 1, { e: 1 }); s.st = st; });
  const dx1 = Math.max(...cc.x.map((v, i) => Math.abs(v - x1.x[i])));
  check('XPBD 1×1 ketting: restfout wordt gemeld als onopgelost', x1.s.st.unresolved > 0 && x1.dp < 1e-12,
    `positiefout ${dx1.toFixed(4)} m, ${x1.s.st.unresolved} onopgelost na ${x1.s.st.splits} splitsingen (diepte ${x1.s.st.maxDepth})`);
}

// ---------------------------------------------------------------------------
// 11) Volume los van massa (stap 4b, gedachte-experiment ChatGPT r31).
{
  const s = createState(2, 0);
  for (const i of [0, 1]) s.radius[i] = 0.05;
  s.mass[0] = 0.2; s.mass[1] = 2; // gelijke bollen, dichtheid 382 en 3820 kg/m³
  const rho0 = 1000, g = -9.81;
  const B0 = buoyancy(s, 0, rho0, g), B1 = buoyancy(s, 1, rho0, g);
  const a = [0, 1].map(i => g + buoyancy(s, i, rho0, g) / s.mass[i]); // netto versnelling onder water
  // Een expliciet volume gaat voor de straal: een holle schil met half volume.
  s.volume[1] = volumeOf(s, 0) / 2;
  const Bhalf = buoyancy(s, 1, rho0, g);
  let bad = 0; s.volume[0] = -1; try { validate(s); } catch { bad++; } s.volume[0] = NaN; try { validate(s); } catch { bad++; }
  check('volume ≠ massa: gelijke bollen krijgen dezelfde opwaartse kracht, de lichte stijgt, de zware zinkt',
    Math.abs(B0 - B1) < 1e-12 && a[0] > 0 && a[1] < 0 && Math.abs(Bhalf - B0 / 2) < 1e-12 && bad === 2,
    `F_op ${B0.toFixed(3)} en ${B1.toFixed(3)} N; a ${a[0].toFixed(2)} en ${a[1].toFixed(2)} m/s²; half volume → ${Bhalf.toFixed(3)} N; ongeldig volume ${bad}/2 geweigerd`);
}

// Gedeeltelijk ondergedompeld (ChatGPT r34): een bol van 0,2 kg, r = 0,05 m
// drijft als ρ₀·V_sub = m. Zoek de diepte z met bisectie; droog/half/vol als randen.
{
  const R = 0.05, m = 0.2, rho0 = 1000, Vfull = (4 / 3) * Math.PI * R ** 3;
  let lo = 0, hi = 2 * R;
  for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (rho0 * submergedSphereVolume(R, mid) < m) lo = mid; else hi = mid; }
  const frac = submergedSphereVolume(R, lo) / Vfull;
  const edges = [submergedSphereVolume(R, 0), submergedSphereVolume(R, R) / Vfull, submergedSphereVolume(R, 2 * R) / Vfull];
  check('drijfdiepte: droog 0, half 50%, vol 100%, bol van 0,2 kg drijft op ~38,2% volume', edges[0] === 0 && Math.abs(edges[1] - 0.5) < 1e-12 && Math.abs(edges[2] - 1) < 1e-12 && Math.abs(frac - 0.382) < 0.001,
    `ondergedompeld ${(100 * frac).toFixed(1)}% van het volume, diepte ${(lo / (2 * R) * 100).toFixed(1)}% van de diameter`);
}

// ---------------------------------------------------------------------------
// 12) PAVA: exacte projectie van een geleide 1D-stapel (pava.js), met ongelijke
//     stralen en massa's. XPBD met veel iteraties moet ernaartoe convergeren.
{
  const R = rng(7), N = 40, h = FRAME_DT;
  const r = Array.from({ length: N }, () => 0.02 + 0.02 * R()), m = Array.from({ length: N }, () => 0.5 + 3 * R());
  const y0 = []; let c = 0;
  for (let i = 0; i < N; i++) { c += (i ? r[i - 1] : 0) + r[i] + 0.002 * R(); y0.push(c); }
  const v = Array.from({ length: N }, () => (R() - 0.5) * 2);
  const P = pavaStack(y0.map((y, i) => y + h * v[i]), r, m);
  // Geldig: geen overlap, vloer gerespecteerd.
  let okP = P[0] >= r[0] - 1e-15;
  for (let i = 1; i < N; i++) okP &&= P[i] - P[i - 1] >= r[i - 1] + r[i] - 1e-12;
  const rows = []; let last = 0;
  for (const it of [4, 100, 1000]) {
    const s = createState(N, 1);
    for (let i = 0; i < N; i++) { s.y[i] = y0[i]; s.vy[i] = v[i]; s.radius[i] = r[i]; s.mass[i] = m[i]; }
    s.by[0] = -1000; s.bradius[0] = 1000; s.bmass[0] = 1; s.bfixed[0] = 1;
    xpbdStep(s, h, 1, it, { e: 0 });
    last = Math.max(...P.map((p, i) => Math.abs(s.y[i] - p)));
    rows.push(`${it} iteraties: ${last.toExponential(1)} m`);
  }
  check('PAVA: geldige stapel, en XPBD 1×N convergeert naar de exacte PAVA-projectie', okP && last < 1e-10, rows.join(', '));
  // KKT (ChatGPT r37): de "kracht" in contact j (j = 0 is de vloer) is
  // λ_j = Σ_{i≥j} m_i (y_i − y*_i). Optimaal als λ_j ≥ 0, gap_j ≥ 0 en λ_j·gap_j = 0.
  const yS = y0.map((y, i) => y + h * v[i]);
  let minLam = Infinity, minGap = Infinity, maxComp = 0, acc = 0;
  for (let j = N - 1; j >= 0; j--) {
    acc += m[j] * (P[j] - yS[j]);
    const gap = j === 0 ? P[0] - r[0] : P[j] - P[j - 1] - r[j - 1] - r[j];
    minLam = Math.min(minLam, acc); minGap = Math.min(minGap, gap); maxComp = Math.max(maxComp, Math.abs(acc * gap));
  }
  check('PAVA voldoet aan KKT: λ ≥ 0, gap ≥ 0, λ·gap = 0', minLam > -1e-12 && minGap > -1e-12 && maxComp < 1e-12,
    `min λ ${minLam.toExponential(1)}, min gap ${minGap.toExponential(1)}, max |λ·gap| ${maxComp.toExponential(1)}`);
}

// ---------------------------------------------------------------------------
// 13) Dichtheid van een rustend kubisch rooster (ChatGPT r36, analytisch).
//     Afstand d, V = d³, H = 2d. Binnen H liggen 26 buren: 6 op d, 12 op √2·d,
//     8 op √3·d. Verwacht Σ V·W = 315·(64+162+96+8)/(32768π) = 1,009775.
{
  const d = 0.1, n = 7, H = 2 * d, s = createState(n ** 3, 0);
  let k = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let l = 0; l < n; l++, k++) {
    s.x[k] = i * d; s.y[k] = j * d; s.z[k] = l * d; s.radius[k] = d / 2; s.mass[k] = 1000 * d ** 3; s.volume[k] = d ** 3;
  }
  const mid = 3 * n * n + 3 * n + 3; // middelste deeltje: alle buren binnen H aanwezig
  const exact = 315 * (64 + 162 + 96 + 8) / (32768 * Math.PI);
  const full = relativeDensity(s, H)[mid];
  const noSelf = relativeDensity(s, H, kernelPairs(s, H), { self: false })[mid];
  const contact = relativeDensity(s, H, gridPairs(s))[mid]; // FOUT: de contactlijst (afstand < r_a + r_b = d, strikt)
  // Analytisch (ChatGPT r36): zelfterm + de 6 buren op precies d = 0,691543.
  // Maar 'raken' is strikt <, en i·d in Float64 ligt soms net onder, soms net
  // boven d: welke van de 6 meetellen hangt van afronding af.
  const selfOnly = d ** 3 * poly6(0, H), six = selfOnly + 6 * d ** 3 * poly6(d * d, H);
  const nCounted = Math.round((contact - selfOnly) / (d ** 3 * poly6(d * d, H)));
  const sphere = (() => { const t = { ...s, volume: new Float64Array(s.n) }; return relativeDensity(t, H)[mid]; })(); // FOUT: bolvolume
  check('dichtheid rooster: volledige buurlijst 1,009775; de contactlijst hergebruiken faalt de 20%-grens',
    Math.abs(full - exact) < 1e-9 && Math.abs(six - 0.691543) < 1e-6 && Math.abs(noSelf - 0.813940) < 1e-6 && contact < 0.8,
    `volledig ${full.toFixed(6)} (analytisch ${exact.toFixed(6)}); contactlijst ${contact.toFixed(6)} (zelfterm + ${nCounted} van de 6 buren op afstand d, door afronding; alle 6: ${six.toFixed(6)}); zonder zelfterm ${noSelf.toFixed(6)}; bolvolume πd³/6 ${sphere.toFixed(6)}`);
}

// ---------------------------------------------------------------------------
// 14) PBF-druk (pbf.js), periodieke doos 8³, V = d³, H = 2d, zonder zwaartekracht.
{
  const d = 0.1, H = 2 * d, k = 8, L = k * d, rhoRel = 315 * (64 + 162 + 96 + 8) / (32768 * Math.PI);
  const box = (jit, seed, volJit = 0) => {
    const R = rng(seed), s = createState(k ** 3, 0); let i = 0;
    for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) for (let c = 0; c < k; c++, i++) {
      s.x[i] = (a + 0.5) * d + jit * d * (R() - 0.5); s.y[i] = (b + 0.5) * d + jit * d * (R() - 0.5); s.z[i] = (c + 0.5) * d + jit * d * (R() - 0.5);
      s.volume[i] = d ** 3 * (1 + volJit * (R() - 0.5)); s.mass[i] = 1000 * s.volume[i]; s.radius[i] = d / 2;
    }
    return s;
  };
  const dens = s => relativeDensity(s, H, fluidPairs(s, H, L), { L }).map(v => v / rhoRel - 1);
  const maxErr = s => Math.max(...dens(s));
  const p95Abs = s => { const a = Array.from(dens(s), Math.abs).sort((x, y) => x - y); return a[Math.floor(0.95 * a.length)]; };
  const mom = s => { const p = [0, 0, 0]; for (let i = 0; i < s.n; i++) { p[0] += s.mass[i] * s.vx[i]; p[1] += s.mass[i] * s.vy[i]; p[2] += s.mass[i] * s.vz[i]; } return Math.hypot(...p); };
  // a) Rust: een perfect rooster blijft stil liggen.
  const r0 = box(0, 1); pbfStep(r0, FRAME_DT, { H, rhoRel, iters: 4, L });
  const vmax = Math.max(...[r0.vx, r0.vy, r0.vz].flatMap(a => Array.from(a, Math.abs)));
  const rest = dens(box(0, 1)), restSpread = Math.max(...rest.map(Math.abs));
  check('PBF rust: periodiek rooster blijft in rust, ALLE 512 deeltjes dichtheid 1,009775 (minimum-image)', vmax < 1e-10 && restSpread < 1e-12,
    `max |v| ${vmax.toExponential(1)} m/s, max |ρ/ρ_rust − 1| ${restSpread.toExponential(1)} (zonder minimum-image: hoekdeeltje ${(relativeDensity(box(0, 1), H, fluidPairs(box(0, 1), H, L))[0] / rhoRel).toFixed(6)})`);
  // Translatie (ChatGPT r38): alles 30 m/s; verplaatsing 0,5 m > L/2. Snelheid moet 30 blijven.
  const tr = box(0, 1); tr.vx.fill(30); pbfStep(tr, FRAME_DT, { H, rhoRel, iters: 2, L });
  const vxr = [Math.min(...tr.vx), Math.max(...tr.vx)];
  check('PBF translatie over de periodieke rand: v blijft 30 m/s', Math.abs(vxr[0] - 30) < 1e-9 && Math.abs(vxr[1] - 30) < 1e-9, `vx ${vxr[0].toFixed(6)} … ${vxr[1].toFixed(6)} m/s`);
  // b) Lokale compressie (verschoven rooster, ±15% van d) en fout-tijdcurve, 1/2/4 iteraties.
  const rows = []; let ok = true;
  for (const it of [1, 2, 4]) for (const volJit of [0, 0.5]) {
    const s = box(0.3, 2, volJit), e0 = maxErr(s), q0 = p95Abs(s); const curve = [], cp = []; const st = { checkMissed: true };
    for (let f = 0; f < 30; f++) { pbfStep(s, FRAME_DT, { H, rhoRel, iters: it, L }, st); if (f % 10 === 9) { curve.push(maxErr(s)); cp.push(p95Abs(s)); } }
    let E = 0; for (let i = 0; i < s.n; i++) E += 0.5 * s.mass[i] * (s.vx[i] ** 2 + s.vy[i] ** 2 + s.vz[i] ** 2);
    const dp = mom(s);
    // Bij ongelijk volume is de rustdichtheid van het rooster zelf niet 1,009775
    // (Σ V_j W hangt dan van de buren af), dus daar een ruimere grens van 5%.
    if (it >= 2) ok &&= curve[2] < (volJit ? 0.05 : 0.01);
    ok &&= dp < 1e-9;
    rows.push(`${it} it${volJit ? ', volume ±25%' : ''}: max ${(100 * e0).toFixed(1)}% → ${curve.map(c => (100 * c).toFixed(1) + '%').join('/')}; p95 |fout| ${(100 * q0).toFixed(1)}% → ${cp.map(c => (100 * c).toFixed(1) + '%').join('/')}; E_kin ${E.toFixed(1)} J; gemiste paren ${st.missed}; |p| ${dp.toExponential(0)}`);
  }
  console.log('     PBF compressie (max ρ-fout na 0 → 10/20/30 frames):\n       ' + rows.join('\n       '));
  check('PBF compressie: ≥ 2 iteraties onder 1% (gelijk volume) en 5% (ongelijk) na 30 frames, impuls exact', ok, 'zie tabel hierboven');
  // b2) Eén relaxerende iteratie (ChatGPT r38): ω = 0,25 … 1 tegen 2 gewone.
  {
    const rows2 = []; const res = {};
    for (const [it, om] of [[1, 0.25], [1, 0.5], [1, 0.75], [1, 1], [2, 1]]) {
      const s = box(0.3, 2), c = [];
      for (let f = 0; f < 30; f++) { pbfStep(s, FRAME_DT, { H, rhoRel, iters: it, L, omega: om }); if (f % 10 === 9) c.push(maxErr(s)); }
      let E = 0; for (let i = 0; i < s.n; i++) E += 0.5 * s.mass[i] * (s.vx[i] ** 2 + s.vy[i] ** 2 + s.vz[i] ** 2);
      res[`${it}/${om}`] = { e: c[2], E, p: mom(s) };
      rows2.push(`${it} it ω=${om}: ${c.map(v => (100 * v).toFixed(1)).join('/')}%, E_kin ${E.toFixed(2)} J`);
    }
    console.log('     PBF relaxatie (max ρ-fout na 10/20/30 frames):\n       ' + rows2.join('\n       '));
    const a = res['1/0.5'], b = res['2/1'];
    check('PBF 1 iteratie met ω = 0,5: onder 2% na 30 frames, minder energie dan 2 iteraties, impuls exact', a.e < 0.02 && a.E < b.E && a.p < 1e-9,
      `1×ω0,5: ${(100 * a.e).toFixed(2)}%, ${a.E.toFixed(2)} J; 2×ω1: ${(100 * b.e).toFixed(2)}%, ${b.E.toFixed(2)} J`);
  }
  // c) 2–7 samenvallende deeltjes (ChatGPT r37/r39). Bij 2–5 is C < 0 (Σ V W =
  //    k·315/(512π) < 1,0098), dus λ = 0 en de druk alléén scheidt ze nooit.
  //    Nu: een aparte, begrensde scheiding los van C, zonder snelheid.
  {
    const rows = []; let ok = true;
    for (let kdup = 2; kdup <= 7; kdup++) {
      const c = createState(kdup, 0);
      for (let i = 0; i < kdup; i++) { c.x[i] = c.y[i] = c.z[i] = 1; c.volume[i] = d ** 3; c.mass[i] = 1 + 0.5 * i; }
      const C0 = kdup * 315 / (512 * Math.PI) / rhoRel - 1;
      const st = pbfStep(c, FRAME_DT, { H, rhoRel, iters: 1, omega: 0.5 });
      let minD = Infinity; for (let i = 0; i < kdup; i++) for (let j = i + 1; j < kdup; j++) minD = Math.min(minD, Math.hypot(c.x[i] - c.x[j], c.y[i] - c.y[j], c.z[i] - c.z[j]));
      let E = 0; for (let i = 0; i < kdup; i++) E += 0.5 * c.mass[i] * (c.vx[i] ** 2 + c.vy[i] ** 2 + c.vz[i] ** 2);
      ok &&= minD > 1e-6 && mom(c) < 1e-12 && st.separated >= 1; // sequentieel: na een scheiding vallen latere paren niet meer samen
      rows.push(`${kdup}: C₀ ${C0.toFixed(3)}, ${st.separated} paren gescheiden, min. afstand ${(1000 * minD).toFixed(2)} mm, E_kin ${E.toExponential(1)} J`);
    }
    console.log('     PBF duplicaten (ongelijke massa):\n       ' + rows.join('\n       '));
    check('PBF 2–7 samenvallende deeltjes: altijd gescheiden (ook bij C < 0), impuls 0', ok, 'zie tabel hierboven');
  }
  // d) Hoeken (ChatGPT r40): som van halfruimtes telt dubbel; inclusie-exclusie
  //    tegen een onafhankelijk fijn ghost-orakel (kubusjes van H/24 achter de wanden).
  {
    const w3 = [{ n: [1, 0, 0], o: 0 }, { n: [0, 1, 0], o: 0 }, { n: [0, 0, 1], o: 0 }];
    const oracle = (px, py, pz) => { const h = H / 24; let v = 0;
      for (let x = -H + h / 2; x < H + px; x += h) for (let y = -H + h / 2; y < H + py; y += h) for (let z = -H + h / 2; z < H + pz; z += h) {
        if (x >= 0 && y >= 0 && z >= 0) continue; // alleen achter minstens één wand
        v += poly6((x - px) ** 2 + (y - py) ** 2 + (z - pz) ** 2, H) * h ** 3; }
      return v; };
    let worst = 0, sumErr = 0; const rows = [];
    for (const [px, py, pz] of [[H / 4, H / 4, H / 4], [0, 0, 0], [0.3 * H, 0.7 * H, 0.1 * H], [0.5 * H, 0.5 * H, 2 * H], [0.9 * H, 0.05 * H, 0.4 * H]]) {
      const ie = wallDensity(px, py, pz, w3, H).v, naive = w3.reduce((t, { n, o }) => t + wallPhi(n[0] * px + n[1] * py + n[2] * pz - o, H), 0), or = oracle(px, py, pz);
      worst = Math.max(worst, Math.abs(ie - or)); sumErr = Math.max(sumErr, Math.abs(naive - or));
      rows.push(`(${(px / H).toFixed(2)},${(py / H).toFixed(2)},${(pz / H).toFixed(2)})H: orakel ${or.toFixed(4)}, incl-excl ${ie.toFixed(4)}, som ${naive.toFixed(4)}`);
    }
    console.log('     Hoekdichtheid:\n       ' + rows.join('\n       '));
    check('Wanden: inclusie-exclusie klopt met ghost-orakel bij hoeken (som van halfruimtes niet)', worst < 5e-3 && sumErr > 0.1, `max fout incl-excl ${worst.toExponential(1)}, som ${sumErr.toFixed(3)}`);
  }
  let refused = 0; const bad = createState(1, 0); bad.mass[0] = 1; try { pbfStep(bad, FRAME_DT, { H, rhoRel }); } catch { refused++; }
  bad.volume[0] = 1; bad.material[0] = 1; try { pbfStep(bad, FRAME_DT, { H, rhoRel }); } catch { refused++; }
  check('PBF weigert water zonder expliciet volume, en niet-water', refused === 2, `${refused}/2 geweigerd`);
}

process.exit(fail ? 1 : 0);
