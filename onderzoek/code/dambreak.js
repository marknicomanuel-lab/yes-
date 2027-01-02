// dambreak.js — draai met: node onderzoek/code/dambreak.js
// Stap 5: een instortende waterkolom (dambreak) in een bak met vloer en wanden.
// Vergelijkt twee wandmethoden (halfruimte-integraal tegen vaste ghost-deeltjes)
// en drukinstellingen: substeps × iteraties (met relaxatie ω).
//
// Kolom a × 2a × 0,2 m (a = 0,4 m), deeltjesafstand d = 0,05 m (512 deeltjes),
// bak 1,6 × … × 0,2 m. Meetlat voor het front: de Ritter-oplossing (ondiep
// water, wrijvingsloos) x = a + 2·√(g·h₀)·t is een BOVENGRENS; echte fronten
// blijven achter (vooral in het begin). Dit is CPU, dus alleen relatieve tijden.
import { createState, FRAME_DT } from './state.js';
import { pbfStep, relativeDensity, kernelPairs, wallDensity } from './pbf.js';

const d = 0.05, H = 2 * d, a = 0.4, Lx = 1.6, Lz = 0.2, g = -9.81;
const rhoRel = 315 * (64 + 162 + 96 + 8) / (32768 * Math.PI);
const planes = [
  { n: [0, 1, 0], o: 0 }, { n: [1, 0, 0], o: 0 }, { n: [-1, 0, 0], o: -Lx },
  { n: [0, 0, 1], o: 0 }, { n: [0, 0, -1], o: -Lz },
];

function scene(ghost) {
  const water = [];
  for (let i = 0; i < a / d; i++) for (let j = 0; j < 2 * a / d; j++) for (let k = 0; k < Lz / d; k++)
    water.push([(i + 0.5) * d, (j + 0.5) * d, (k + 0.5) * d]);
  const ghosts = [];
  if (ghost) { // 2 lagen achter elke wand (H = 2d), tot 1,0 m hoog
    const xs = [], ys = [], zs = [];
    for (let x = -1.5 * d; x < Lx + 2 * d; x += d) xs.push(x);
    for (let y = -1.5 * d; y < 1.0; y += d) ys.push(y);
    for (let z = -1.5 * d; z < Lz + 2 * d; z += d) zs.push(z);
    for (const x of xs) for (const y of ys) for (const z of zs)
      if (x < 0 || x > Lx || y < 0 || z < 0 || z > Lz) ghosts.push([x, y, z]);
  }
  const all = water.concat(ghosts), s = createState(all.length, 0);
  all.forEach(([x, y, z], i) => { s.x[i] = x; s.y[i] = y; s.z[i] = z; s.volume[i] = d ** 3; s.mass[i] = 1000 * d ** 3; s.radius[i] = d / 2; });
  const fixed = new Uint8Array(all.length); for (let i = water.length; i < all.length; i++) fixed[i] = 1;
  return { s, nw: water.length, fixed };
}

const results = [];
const configs = [['halfruimte', 1, 1, 0.5], ['halfruimte', 1, 2, 1], ['halfruimte', 1, 2, 0.5], ['halfruimte', 1, 4, 1], ['halfruimte', 1, 4, 0.5], ['halfruimte', 2, 2, 0.5], ['halfruimte', 2, 2, 1], ['halfruimte', 4, 1, 0.5],
  ['ghost', 1, 2, 1], ['ghost', 2, 2, 1]];
for (const [wall, sub, iters, omega] of configs) {
  const { s, nw, fixed } = scene(wall === 'ghost');
  const params = { H, rhoRel, iters, omega, gravity: g, walls: wall === 'halfruimte' ? planes : planes, fixed: wall === 'ghost' ? fixed : null };
  // Bij ghost tellen de wanden niet in de dichtheid (dat doen de ghosts), maar klemmen wel.
  if (wall === 'ghost') params.walls = planes.map(p => ({ ...p, clampOnly: true }));
  const energy = () => { let E = 0; for (let i = 0; i < nw; i++) E += s.mass[i] * (0.5 * (s.vx[i] ** 2 + s.vy[i] ** 2 + s.vz[i] ** 2) - g * s.y[i]); return E; };
  const E0 = energy(), times = [], front = [];
  let leak = 0, maxDens = 0, p95Dens = 0, vmax = 0;
  const vPhys = Math.sqrt(2 * -g * 2 * a); // vrije val over de kolomhoogte: fysieke bovengrens voor |v|
  for (let f = 0; f < 60; f++) {
    const t0 = performance.now();
    for (let k = 0; k < sub; k++) pbfStep(s, FRAME_DT / sub, params);
    times.push(performance.now() - t0);
    let xf = 0; for (let i = 0; i < nw; i++) { xf = Math.max(xf, s.x[i]); if (s.x[i] < -1e-9 || s.x[i] > Lx + 1e-9 || s.y[i] < -1e-9 || s.z[i] < -1e-9 || s.z[i] > Lz + 1e-9) leak++; }
    front.push(xf);
    for (let i = 0; i < nw; i++) vmax = Math.max(vmax, Math.hypot(s.vx[i], s.vy[i], s.vz[i]));
    if (f % 5 === 4) {
      // Dichtheid zoals de solver haar ziet: water + ghosts, of water + halfruimte.
      // Alleen OVERcompressie telt als fout (onderdruk aan het vrije oppervlak is normaal).
      const rho = relativeDensity(s, H, kernelPairs(s, H));
      const over = [];
      for (let i = 0; i < nw; i++) {
        let r = rho[i];
        if (wall === 'halfruimte') r += rhoRel * wallDensity(s.x[i], s.y[i], s.z[i], planes, H).v; // met inclusie-exclusie
        over.push(Math.max(0, r / rhoRel - 1));
      }
      over.sort((x, y) => x - y);
      p95Dens = Math.max(p95Dens, over[Math.floor(0.95 * nw)]); maxDens = Math.max(maxDens, over[nw - 1]);
    }
  }
  times.sort((x, y) => x - y);
  const T = t => t * Math.sqrt(2 * -g / a); // dimensieloze tijd
  const ritter = t => (a + 2 * Math.sqrt(-g * 2 * a) * t) / a;
  const idx = [5, 10, 15, 20].map(f => `T=${T((f + 1) * FRAME_DT).toFixed(2)}: ${(front[f] / a).toFixed(2)} (Ritter ≤ ${Math.min(ritter((f + 1) * FRAME_DT), Lx / a).toFixed(2)})`);
  results.push(`${wall.padEnd(10)} ${sub} sub × ${iters} it ω${omega} | front x/a ${idx.join(', ')} | lek ${leak} | overcompressie p95 ${(100 * p95Dens).toFixed(1)}%, max ${(100 * maxDens).toFixed(1)}% | max |v| ${vmax.toFixed(1)} m/s (fysiek ≤ ${vPhys.toFixed(1)}) | E eind/start ${(energy() / E0).toFixed(3)} | ${times[30].toFixed(1)} ms mediaan, p95 ${times[56].toFixed(1)} ms (${s.n} deeltjes)`);
}
console.log('Dambreak, 512 waterdeeltjes, 1 s:');
for (const r of results) console.log(r);

// ---------------------------------------------------------------------------
// Rustkolom (ChatGPT r40): dezelfde kolom in een bak van precies haar breedte
// (Lx = a). Moet stil blijven staan; de vloer moet gemiddeld M·g dragen.
console.log('\nRustkolom (bak = kolom), 1 s:');
for (const [wall, sub, iters, omega] of [['halfruimte', 1, 4, 0.5], ['halfruimte', 2, 2, 1], ['halfruimte', 2, 2, 0.5], ['ghost', 2, 2, 1]]) {
  const bx = [{ n: [0, 1, 0], o: 0 }, { n: [1, 0, 0], o: 0 }, { n: [-1, 0, 0], o: -a }, { n: [0, 0, 1], o: 0 }, { n: [0, 0, -1], o: -Lz }];
  const { s, nw, fixed } = scene(wall === 'ghost');
  let keep = [];
  if (wall === 'ghost') { // ghosts alleen rond de smalle bak
    for (let i = 0; i < s.n; i++) if (i < nw || (s.x[i] < a + 2 * d && (s.x[i] < 0 || s.x[i] > a || s.y[i] < 0 || s.z[i] < 0 || s.z[i] > Lz))) keep.push(i);
  }
  let S = s, F = null;
  if (wall === 'ghost') {
    S = createState(keep.length, 0); F = new Uint8Array(keep.length);
    keep.forEach((i, k) => { S.x[k] = s.x[i]; S.y[k] = s.y[i]; S.z[k] = s.z[i]; S.volume[k] = s.volume[i]; S.mass[k] = s.mass[i]; F[k] = i >= nw ? 1 : 0; });
  }
  const params = { H, rhoRel, iters, omega, gravity: g, walls: wall === 'ghost' ? bx.map(p => ({ ...p, clampOnly: true })) : bx, fixed: F };
  let vmax = 0, over = 0, Pfloor = 0;
  for (let f = 0; f < 60; f++) {
    let py0 = 0; for (let i = 0; i < nw; i++) py0 += S.mass[i] * S.vy[i];
    for (let k = 0; k < sub; k++) pbfStep(S, FRAME_DT / sub, params);
    let py1 = 0; for (let i = 0; i < nw; i++) py1 += S.mass[i] * S.vy[i];
    if (f >= 30) Pfloor += (py1 - py0) / FRAME_DT - nw * S.mass[0] * g; // impulsbalans: vloerkracht = dP/dt − M·g
    for (let i = 0; i < nw; i++) vmax = Math.max(vmax, Math.hypot(S.vx[i], S.vy[i], S.vz[i]));
  }
  const rho = relativeDensity(S, H, kernelPairs(S, H));
  for (let i = 0; i < nw; i++) { let r = rho[i]; if (wall === 'halfruimte') r += rhoRel * wallDensity(S.x[i], S.y[i], S.z[i], bx, H).v; over = Math.max(over, r / rhoRel - 1); }
  const Mg = -nw * S.mass[0] * g;
  console.log(`${wall.padEnd(10)} ${sub} sub × ${iters} it ω${omega} | max |v| ${vmax.toFixed(3)} m/s | max overcompressie eind ${(100 * over).toFixed(1)}% | vloerkracht (gem. laatste 0,5 s) / Mg ${(Pfloor / 30 / Mg).toFixed(3)}`);
}
