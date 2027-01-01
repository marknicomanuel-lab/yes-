// test.js — draai met: node onderzoek/code/test.js
// Toetst de invarianten van stap 1 (geen GPU-benchmark).
import { createState, MATERIAL, FRAME_DT } from './state.js';
import { step, totalMass, totalMomentum, kineticEnergy, checksum } from './reference.js';

// Vaste pseudo-random generator (mulberry32): elke run exact dezelfde scène.
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function scene(seed) {
  const r = rng(seed);
  const s = createState(300, 3);
  // Startraster zonder overlap (afstand 0,12 > 2·straal 0,06). Een willekeurige
  // start met overlap stopt veerenergie in de scène die daarna als snelheid
  // vrijkomt: dat faalde de energietoets in de eerste versie (ronde 32).
  for (let i = 0; i < s.n; i++) {
    const gx = i % 7, gy = Math.floor(i / 7) % 7, gz = Math.floor(i / 49);
    s.x[i] = 0.12 * gx + 0.01 * r(); s.y[i] = 0.12 * gy + 0.01 * r(); s.z[i] = 0.12 * gz + 0.01 * r();
    s.vx[i] = r() - 0.5; s.vy[i] = r() - 0.5; s.vz[i] = r() - 0.5;
    s.radius[i] = 0.03;
    s.material[i] = i % 2 ? MATERIAL.SAND : MATERIAL.WATER;
    s.mass[i] = s.material[i] === MATERIAL.SAND ? 1.6 : 1.0; // zand zwaarder
  }
  for (let b = 0; b < s.nb; b++) {
    // Lichamen starten boven het blok en vallen erin (vx = 0, vy = −2 m/s).
    s.bx[b] = 0.15 + 0.25 * b; s.by[b] = 1.1; s.bz[b] = 0.4; s.bvy[b] = -2;
    s.bradius[b] = 0.1;
    s.bmass[b] = 50; // groot massaverschil: de moeilijke koppelingscase
  }
  return s;
}

const SUBSTEPS = 20;
const dt = FRAME_DT / SUBSTEPS;
// Stijfheid k en demping c: contactperiode 2π·sqrt(m/k) ≈ 14 ms bij m = 1,
// met dt ≈ 0,83 ms dus ~17 stappen per contact (DEM-vuistregel: ≥ ~10).
// Het zware lichaam (m = 50) heeft een langere periode en is dus veiliger.
const params = { k: 2e5, c: 20, gravity: 0 }; // zwaartekracht uit: impuls moet exact blijven

function run(seed, frames) {
  const s = scene(seed);
  const m0 = totalMass(s), p0 = totalMomentum(s), e0 = kineticEnergy(s);
  for (let f = 0; f < frames * SUBSTEPS; f++) step(s, dt, params);
  return { s, m0, p0, e0 };
}

let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'OK  ' : 'FOUT'} ${name}: ${detail}`); if (!ok) fail++; };

const t0 = performance.now();
const a = run(42, 120); // 2 s fysieke tijd
const ms = performance.now() - t0;

const m1 = totalMass(a.s);
check('massa behouden', m1 === a.m0, `${a.m0} -> ${m1}`);

const p1 = totalMomentum(a.s);
const pScale = a.s.n * 1.6 * 0.5; // typische impulsgrootte
const dp = Math.hypot(p1[0] - a.p0[0], p1[1] - a.p0[1], p1[2] - a.p0[2]) / pScale;
check('impuls behouden (actie = reactie, ook in de koppeling)', dp < 1e-9, `relatieve drift ${dp.toExponential(2)}`);

const e1 = kineticEnergy(a.s);
check('geen energietoename > 10% (limiet r18)', e1 <= 1.1 * a.e0, `${a.e0.toFixed(3)} -> ${e1.toFixed(3)}`);

let finite = true;
for (const arr of [a.s.x, a.s.vx, a.s.bx]) for (const v of arr) if (!Number.isFinite(v)) finite = false;
check('geen NaN of oneindig', finite, finite ? 'alles eindig' : 'NaN gevonden');

const b = run(42, 120);
check('deterministisch', checksum(a.s) === checksum(b.s), `checksum ${checksum(a.s)}`);

console.log(`CPU-tijd: ${ms.toFixed(0)} ms voor 2 s fysiek (${a.s.n} deeltjes, ${a.s.nb} lichamen, O(n²)); alleen ter vergelijking tussen varianten.`);
process.exit(fail ? 1 : 0);
