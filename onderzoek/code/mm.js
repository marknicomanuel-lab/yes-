// mm.js — draai met: node onderzoek/code/mm.js [seconden rust, standaard 10] [a/d-lijst, standaard 8]
// Stap 7: standaardtest dambreak tegen Martin & Moyce (1952), n² = 2, plus rust,
// impulsboekhouding en XSPH-demping. Koud PBF.
//
// Referentie (ChatGPT r43 las de originele scan):
//  - front, tabel 2 (a = 2¼ inch): Z = z/a, T = n·t·√(g/a) = t·√(2g/a);
//  - hoogte, tabel 6 (n² = 2, a = 2¼ inch, gemiddelde kolom): H = η/(n²a) tegen
//    τ = t·√(g/a), dus T = √2·τ. De tijdnul van de hoogtereeks ligt niet
//    gegarandeerd gelijk met die van het front (membraan; eerste beweging ≤ τ = 0,16).
// Geometrie: kolom a × 2a × Lz met Lz = a (zoals M&M: breedte 2¼ inch = a),
// bak 7a lang (geen reflectie tot Z ≈ 6).
// Front: het verste deeltje (+d/2) onder y < 2d in de VERBONDEN component van de
// hoofdplas (buren binnen H, start bij het deeltje in de hoek bij de wand),
// zodat losse druppels niet meetellen (ChatGPT r43).
import { createState, FRAME_DT } from './state.js';
import { pbfStep, kernelPairs } from './pbf.js';

const a = 0.4, g = -9.81;
const rhoRel = 315 * (64 + 162 + 96 + 8) / (32768 * Math.PI);
const MM_T = [0.41, 0.84, 1.19, 1.43, 1.63, 1.83, 1.98, 2.20, 2.32, 2.51, 2.65, 2.83, 2.97];
const MM_Z = [1.11, 1.22, 1.44, 1.67, 1.89, 2.11, 2.33, 2.56, 2.78, 3.00, 3.22, 3.44, 3.67];
const MM_H = [1, .94, .89, .83, .78, .72, .67, .61, .56, .50, .44, .39, .33, .28, .22, .17, .11, .06];
const MM_TH = [0, .56, .77, .93, 1.08, 1.28, 1.46, 1.66, 1.84, 2, 2.21, 2.45, 2.70, 3.06, 3.44, 4.20, 5.25, 7.40].map(t => Math.SQRT2 * t);

function setup(ad) {
  const d = a / ad, H = 2 * d, Lz = a;
  const box = Lx => [{ n: [0, 1, 0], o: 0 }, { n: [1, 0, 0], o: 0 }, { n: [-1, 0, 0], o: -Lx }, { n: [0, 0, 1], o: 0 }, { n: [0, 0, -1], o: -Lz }];
  const column = () => {
    const pts = [];
    for (let i = 0; i < ad; i++) for (let j = 0; j < 2 * ad; j++) for (let k = 0; k < ad; k++) pts.push([(i + 0.5) * d, (j + 0.5) * d, (k + 0.5) * d]);
    const s = createState(pts.length, 0);
    pts.forEach(([x, y, z], i) => { s.x[i] = x; s.y[i] = y; s.z[i] = z; s.volume[i] = d ** 3; s.mass[i] = 1000 * d ** 3; });
    return s;
  };
  return { d, H, box, column };
}
// Verbonden component van de hoofdplas (buren binnen H, start in de hoek bij de wand),
// zodat losse druppels niet meetellen (ChatGPT r43). Front en hoogte uit dezelfde component.
function mainComponent(s, H) {
  const pairs = kernelPairs(s, H), adj = Array.from({ length: s.n }, () => []);
  for (let p = 0; p < pairs.length; p += 2) { adj[pairs[p]].push(pairs[p + 1]); adj[pairs[p + 1]].push(pairs[p]); }
  let seed = 0; for (let i = 1; i < s.n; i++) if (s.x[i] + s.y[i] < s.x[seed] + s.y[seed]) seed = i;
  const seen = new Uint8Array(s.n), stack = [seed]; seen[seed] = 1;
  while (stack.length) { const i = stack.pop(); for (const j of adj[i]) if (!seen[j]) { seen[j] = 1; stack.push(j); } }
  return seen;
}
function front(s, d, H, comp = mainComponent(s, H)) {
  let best = 0; for (let i = 0; i < s.n; i++) if (comp[i] && s.y[i] < 2 * d) best = Math.max(best, s.x[i] + d / 2);
  return best / a;
}
const height = (s, d, H, comp = mainComponent(s, H)) => { let h = 0; for (let i = 0; i < s.n; i++) if (comp[i] && s.x[i] < d) h = Math.max(h, s.y[i] + d / 2); return h / (2 * a); };
const interp = (ts, zs, t) => { if (t <= ts[0]) return zs[0]; for (let k = 1; k < ts.length; k++) if (t <= ts[k]) return zs[k - 1] + (zs[k] - zs[k - 1]) * (t - ts[k - 1]) / (ts[k] - ts[k - 1]); return zs.at(-1); };

function dambreak(ad, sub, iters, xsph, scorr = 0) {
  const { d, H, box, column } = setup(ad), s = column();
  const P = { H, rhoRel, iters, omega: 1, gravity: g, walls: box(7 * a), xsph: xsph / sub, scorr: scorr ? { k: scorr } : null };
  const Ts = [], Zs = [], Hs = [], ms = [];
  for (let f = 0; f < 45; f++) {
    const t0 = performance.now();
    for (let k = 0; k < sub; k++) pbfStep(s, FRAME_DT / sub, P);
    ms.push(performance.now() - t0); // alleen de fysica, zonder diagnostiek
    Ts.push((f + 1) * FRAME_DT * Math.sqrt(2 * -g / a)); const comp = mainComponent(s, H); Zs.push(front(s, d, H, comp)); Hs.push(height(s, d, H, comp));
  }
  // Fouten: relatief op Z, én op de afgelegde afstand (Z − 1) alleen waar Z_ref − 1 ≥ 0,4
  // (geen deling door bijna nul), én absoluut in eenheden a.
  // M&M normaliseerden hun tijden zo dat Z = 1,44 bij T = 1,19 (ChatGPT r43, tabel 2).
  // Eerlijk vergelijken: onze curve op dezelfde manier verschuiven (shift = 1,19 − T*(Z = 1,44)).
  let Tstar = Ts.at(-1); for (let k = 1; k < Ts.length; k++) if (Zs[k] >= 1.44) { Tstar = Ts[k - 1] + (Ts[k] - Ts[k - 1]) * (1.44 - Zs[k - 1]) / (Zs[k] - Zs[k - 1]); break; }
  const shift = 1.19 - Tstar, TsN = Ts.map(t => t + shift);
  const eZ = [], eD = [], eA = [], eDn = [];
  MM_T.forEach((T, k) => { if (MM_Z[k] - 1 >= 0.4) eDn.push((interp(TsN, Zs, T) - MM_Z[k]) / (MM_Z[k] - 1)); });
  MM_T.forEach((T, k) => { const z = interp(Ts, Zs, T); eZ.push((z - MM_Z[k]) / MM_Z[k]); eA.push(z - MM_Z[k]); if (MM_Z[k] - 1 >= 0.4) eD.push((z - MM_Z[k]) / (MM_Z[k] - 1)); });
  const eH = []; MM_TH.forEach((T, k) => { if (T > 0 && T <= 3.2) eH.push(interp(Ts, Hs, T) - MM_H[k]); });
  const rms = e => Math.sqrt(e.reduce((t, x) => t + x * x, 0) / e.length), mx = e => Math.max(...e.map(Math.abs));
  const sorted = ms.slice(5).sort((x, y) => x - y);
  return { n: s.n, eZ, eD, eA, eH, eDn, shift, rms, mx, med: sorted[Math.floor(sorted.length / 2)], p95: sorted[Math.floor(0.95 * sorted.length)] };
}

function rest(ad, sub, iters, xsph, TR, scorr = 0) {
  const { H, box, column } = setup(ad), r = column(), P = { H, rhoRel, iters, omega: 1, gravity: g, walls: box(a), xsph: xsph / sub, scorr: scorr ? { k: scorr } : null };
  const M = r.n * r.mass[0], F = Math.round(TR / FRAME_DT), late = [];
  let maxRes = 0, Jw = 0, Jc = 0, steps = 0;
  for (let f = 0; f < F; f++) for (let k = 0; k < sub; k++) {
    const dt = FRAME_DT / sub, P0 = [0, 0, 0]; for (let i = 0; i < r.n; i++) { P0[0] += r.mass[i] * r.vx[i]; P0[1] += r.mass[i] * r.vy[i]; P0[2] += r.mass[i] * r.vz[i]; }
    const st = pbfStep(r, dt, P), P1 = [0, 0, 0]; for (let i = 0; i < r.n; i++) { P1[0] += r.mass[i] * r.vx[i]; P1[1] += r.mass[i] * r.vy[i]; P1[2] += r.mass[i] * r.vz[i]; }
    for (let c = 0; c < 3; c++) maxRes = Math.max(maxRes, Math.abs(P1[c] - P0[c] - (c === 1 ? M * g * dt : 0) - st.Jwall[c] - st.Jclamp[c]));
    if (f >= F / 2) { Jw += st.Jwall[1]; Jc += st.Jclamp[1]; steps++; }
    if (k === sub - 1 && f >= F / 2 && f % 6 === 0) {
      let sm = 0, s2 = 0, ek = 0; const v = [];
      for (let i = 0; i < r.n; i++) { const vv = Math.hypot(r.vx[i], r.vy[i], r.vz[i]); v.push(vv); sm += vv; s2 += vv * vv; ek += 0.5 * r.mass[i] * vv * vv; }
      v.sort((x, y) => x - y); late.push({ mean: sm / r.n, rms: Math.sqrt(s2 / r.n), p95: v[Math.floor(0.95 * r.n)], max: v.at(-1), ek: ek / (M * -g * 2 * a) });
    }
  }
  const avg = key => late.reduce((t, x) => t + x[key], 0) / late.length;
  const T = steps * FRAME_DT / sub;
  return { mean: avg('mean'), rms: avg('rms'), p95: avg('p95'), max: Math.max(...late.map(x => x.max)), ek: avg('ek'), wall: Jw / T / (M * -g), clamp: Jc / T / (M * -g), maxRes };
}

const TR = Number(process.argv[2] ?? 10), ADS = (process.argv[3] ?? '8').split(',').map(Number);
const pct = x => (100 * x).toFixed(1) + '%';
console.log(`Martin & Moyce (Lz = a, bak 7a), koud PBF; XSPH c per frame (per substep c/sub). Rust ${TR} s, 2e helft.`);
// [substeps, iteraties, XSPH c, s_corr k]
for (const ad of ADS) for (const [sub, iters, c, k] of [[2, 2, 0, 0], [2, 2, 0.05, 0], [3, 2, 0, 0], [2, 2, 0, 0.03], [3, 2, 0, 0.03], [8, 2, 0, 0.03]]) {
  const D = dambreak(ad, sub, iters, c, k);
  let line = `a/d=${ad} (${D.n}) ${sub}×${iters} c=${c} k=${k} | front: RMS ${pct(D.rms(D.eZ))} op Z, ${pct(D.rms(D.eD))} op Z−1 (max ${pct(D.mx(D.eD))}), abs max ${D.mx(D.eA).toFixed(2)}a; genormaliseerd zoals M&M (ΔT ${D.shift.toFixed(2)}): Z−1 RMS ${pct(D.rms(D.eDn))}, max ${pct(D.mx(D.eDn))} | hoogte abs RMS ${D.rms(D.eH).toFixed(3)}, max ${D.mx(D.eH).toFixed(3)} | ${D.med.toFixed(1)} ms mediaan, p95 ${D.p95.toFixed(1)}`;
  if (ad === 8 && TR > 0) { const R = rest(ad, sub, iters, c, TR, k); line += `\n     rust: |v| gem ${R.mean.toFixed(4)}, RMS ${R.rms.toFixed(4)}, p95 ${R.p95.toFixed(4)}, max ${R.max.toFixed(3)} m/s, E_kin/(Mgh) ${R.ek.toExponential(1)} | vloer ${R.wall.toFixed(3)} + klem ${R.clamp.toFixed(3)} Mg | impulsrest ${R.maxRes.toExponential(1)}`; }
  console.log(line);
}
