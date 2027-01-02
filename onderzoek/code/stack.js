// stack.js — draai met: node onderzoek/code/stack.js [aantal bollen, standaard 10]
// Stap 4a: rustende stapel onder zwaartekracht (proefopzet van ChatGPT r32).
// Tien gelijke bollen op elkaar op een vaste vloer (w = 0). Alles ligt exact
// op één verticale lijn, dus de proef is zuiver 1D: dx = dz = 0 blijft 0.
// Verwachting in evenwicht: de vloer draagt N·m·g, en contact j (van onderaf,
// j = 1 is vloer–bol 1) draagt (N − j + 1)·m·g. XPBD-kracht ≈ λ/h².
import { createState, FRAME_DT } from './state.js';
import { xpbdStep } from './xpbd.js';

const N = Number(process.argv[2] || 10), R = 0.03, M = 1, G = -9.81, D = 2 * R;

function stack() {
  const s = createState(N, 1);
  for (let i = 0; i < N; i++) { s.y[i] = R + D * i; s.radius[i] = R; s.mass[i] = M; }
  // Vloer: een enorme vaste bol, oppervlak op y = 0.
  s.bx[0] = 0; s.by[0] = -1000; s.bradius[0] = 1000; s.bmass[0] = 1;
  s.bfixed[0] = 1; // vast lichaam (state.js)
  return s;
}

const rows = [];
for (const [sub, it] of [[1, 4], [1, 20], [4, 1], [4, 4], [20, 1]]) {
  const s = stack();
  const times = [], pens = [];
  let jitter = 0, forces = null, swaps = 0;
  for (let f = 0; f < 180; f++) { // 3 s fysiek; meten over de laatste 2 s
    const st = {};
    const t0 = performance.now();
    xpbdStep(s, FRAME_DT, sub, it, { gravity: G, e: 0 }, st);
    times.push(performance.now() - t0);
    if (f < 60) continue;
    // Overlap per contact, gedeeld door de bol-diameter (lokale maat).
    pens.push(Math.max(0, R - s.y[0]) / D);
    // Overlap alleen zolang de volgorde klopt; een omgekeerd paar is tunneling,
    // geen overlap (ChatGPT r33: anders ontstaan >100%-waarden).
    for (let i = 1; i < N; i++) {
      if (s.y[i] < s.y[i - 1]) { swaps++; continue; }
      pens.push(Math.max(0, D - (s.y[i] - s.y[i - 1])) / D);
    }
    for (let i = 0; i < N; i++) jitter = Math.max(jitter, Math.abs(s.vy[i]));
    // Contactkrachten uit λ/h² van de laatste substep.
    forces = new Array(N).fill(0);
    for (let p = 0; p < st.lastPairs.length; p += 2) {
      const a = st.lastPairs[p], b = st.lastPairs[p + 1];
      const F = st.lastLambda[p / 2] / (st.h * st.h);
      if (b === N) forces[a] += F;                 // vloer–bol a (lichaam-id = N)
      else if (b === a + 1) forces[b] += F;        // bol a onder bol b
    }
  }
  pens.sort((a, b) => a - b);
  times.sort((a, b) => a - b);
  // Krachtfout: |F_j − (N − j + 1)mg| / (N·m·g), over alle contacten.
  const W = N * M * -G;
  const fErr = Math.max(...forces.map((F, j) => Math.abs(F - (N - j) * M * -G) / W));
  const sag = (R + D * (N - 1) - s.y[N - 1]) / (N * D); // relatief tot de stapelhoogte N·D (ChatGPT r33)
  rows.push({
    cfg: `${sub}×${it}`, swaps, max: pens[pens.length - 1], p95: pens[Math.floor(0.95 * pens.length)],
    sag, jitter, fErr, ms: times[90], floor: forces[0] / W,
  });
}

console.log(`Stapel van ${N} bollen op een vaste vloer, zwaartekracht ${G} m/s², e = 0; meting over 2 s na 1 s inzakken.`);
console.log('config | overlap max | p95   | inzakking/N·D | wissels | max |vy|  | vloer / N·m·g | max krachtfout | ms/frame');
for (const r of rows)
  console.log(`${r.cfg.padEnd(6)} | ${(100 * r.max).toFixed(2).padStart(8)}%   | ${(100 * r.p95).toFixed(2).padStart(5)}% | ${(100 * r.sag).toFixed(2).padStart(8)}%    | ${String(r.swaps).padStart(7)} | ${r.jitter.toExponential(1).padStart(8)} | ${r.floor.toFixed(3).padStart(10)}    | ${(100 * r.fErr).toFixed(1).padStart(10)}%    | ${r.ms.toFixed(3)}`);
console.log('Grens r18: overlap p95 ≤ 20% en max ≤ 50% van de tussenruimte (hier de diameter).');
