// mm.js — draai met: node onderzoek/code/mm.js [seconden rustkolom, standaard 10]
// Stap 7: standaardtest dambreak tegen Martin & Moyce (1952), plus rust en
// impulsboekhouding. Koud PBF 2×2 (snel) tegen 3×2 (nauwkeurig).
//
// Martin & Moyce, kolom breedte a, hoogte n²a met n² = 2:
//   Z = front/a, T = n·t·√(g/a) = t·√(2g/a), kolomhoogte H = η/(n²a).
// MM_Z en MM_T hieronder zijn de VAAK GEDIGITALISEERDE waarden voor n² = 2 (o.a.
// gebruikt in MPS/SPH-validaties). Nog te controleren tegen de originele
// figuur (Phil. Trans. R. Soc. A 244, 1952). Het experiment meet het front
// vanaf de wand met start Z = 1; wij meten het VERBONDEN front bij de bodem:
// het verste deeltje onder y < 2d met ≥ 3 buren binnen H, plus d/2
// (deeltjesrand, niet het centrum). Bak lang genoeg (Lx = 7a) zodat er tot
// Z ≈ 6 geen reflectie is. Let op: 3D-bak met 4 deeltjes diep, 512 deeltjes:
// grof (a/d = 8).
import { createState, FRAME_DT } from './state.js';
import { pbfStep } from './pbf.js';

const d = 0.05, H = 2 * d, a = 0.4, Lz = 0.2, g = -9.81;
const rhoRel = 315 * (64 + 162 + 96 + 8) / (32768 * Math.PI);
const MM_T = [0.41, 0.84, 1.19, 1.43, 1.63, 1.83, 1.98, 2.20, 2.32, 2.51, 2.65, 2.83, 2.98];
const MM_Z = [1.11, 1.22, 1.44, 1.67, 1.89, 2.11, 2.33, 2.56, 2.78, 3.00, 3.22, 3.44, 3.67];
const box = Lx => [{ n: [0, 1, 0], o: 0 }, { n: [1, 0, 0], o: 0 }, { n: [-1, 0, 0], o: -Lx }, { n: [0, 0, 1], o: 0 }, { n: [0, 0, -1], o: -Lz }];
function column() {
  const pts = [];
  for (let i = 0; i < a / d; i++) for (let j = 0; j < 2 * a / d; j++) for (let k = 0; k < Lz / d; k++) pts.push([(i + 0.5) * d, (j + 0.5) * d, (k + 0.5) * d]);
  const s = createState(pts.length, 0);
  pts.forEach(([x, y, z], i) => { s.x[i] = x; s.y[i] = y; s.z[i] = z; s.volume[i] = d ** 3; s.mass[i] = 1000 * d ** 3; });
  return s;
}
function front(s) {
  let best = 0;
  for (let i = 0; i < s.n; i++) {
    if (s.y[i] > 2 * d || s.x[i] + d / 2 <= best) continue;
    let nb = 0; for (let j = 0; j < s.n && nb < 3; j++) if (j !== i && (s.x[j] - s.x[i]) ** 2 + (s.y[j] - s.y[i]) ** 2 + (s.z[j] - s.z[i]) ** 2 < H * H) nb++;
    if (nb >= 3) best = s.x[i] + d / 2;
  }
  return best / a;
}
const height = s => { let h = 0; for (let i = 0; i < s.n; i++) if (s.x[i] < d) h = Math.max(h, s.y[i] + d / 2); return h / (2 * a); };
const interp = (ts, zs, t) => { if (t <= ts[0]) return zs[0]; for (let k = 1; k < ts.length; k++) if (t <= ts[k]) return zs[k - 1] + (zs[k] - zs[k - 1]) * (t - ts[k - 1]) / (ts[k] - ts[k - 1]); return zs.at(-1); };

const TR = Number(process.argv[2] ?? 10);
for (const [sub, iters] of [[2, 2], [3, 2]]) {
  // a) Dambreak tegen Martin & Moyce.
  const s = column(), P = { H, rhoRel, iters, omega: 1, gravity: g, walls: box(7 * a) };
  const Ts = [], Zs = [], Hs = [];
  for (let f = 0; f < 45; f++) {
    for (let k = 0; k < sub; k++) pbfStep(s, FRAME_DT / sub, P);
    Ts.push((f + 1) * FRAME_DT * Math.sqrt(2 * -g / a)); Zs.push(front(s)); Hs.push(height(s));
  }
  const rows = [], rel = [];
  for (let k = 0; k < MM_T.length; k++) { const z = interp(Ts, Zs, MM_T[k]); rel.push((z - MM_Z[k]) / MM_Z[k]); if (k % 3 === 0) rows.push(`T=${MM_T[k]}: ${z.toFixed(2)} (MM ${MM_Z[k]})`); }
  const rms = Math.sqrt(rel.reduce((t, e) => t + e * e, 0) / rel.length), worst = Math.max(...rel.map(Math.abs));
  const hrow = [1, 2, 3].map(T => `T=${T}: ${interp(Ts, Hs, T).toFixed(2)}`).join(', ');
  console.log(`koud ${sub}×${iters} | front Z ${rows.join(', ')} | rel. fout RMS ${(100 * rms).toFixed(1)}%, max ${(100 * worst).toFixed(1)}% | kolomhoogte η/2a ${hrow}`);

  // b) Rustkolom TR s met impulsboekhouding.
  const r = column(), W = box(a), PR = { H, rhoRel, iters, omega: 1, gravity: g, walls: W };
  const M = r.n * r.mass[0], h0 = 2 * a;
  let maxRes = 0, Jw = 0, Jc = 0, steps = 0, t0 = performance.now();
  const F = Math.round(TR / FRAME_DT), late = [];
  for (let f = 0; f < F; f++) for (let k = 0; k < sub; k++) {
    let P0 = [0, 0, 0]; for (let i = 0; i < r.n; i++) { P0[0] += r.mass[i] * r.vx[i]; P0[1] += r.mass[i] * r.vy[i]; P0[2] += r.mass[i] * r.vz[i]; }
    const dt = FRAME_DT / sub, st = pbfStep(r, dt, PR);
    let P1 = [0, 0, 0]; for (let i = 0; i < r.n; i++) { P1[0] += r.mass[i] * r.vx[i]; P1[1] += r.mass[i] * r.vy[i]; P1[2] += r.mass[i] * r.vz[i]; }
    for (let c = 0; c < 3; c++) maxRes = Math.max(maxRes, Math.abs(P1[c] - P0[c] - (c === 1 ? M * g * dt : 0) - st.Jwall[c] - st.Jclamp[c]));
    if (f >= F / 2) { Jw += st.Jwall[1]; Jc += st.Jclamp[1]; steps++; }
    if (k === sub - 1 && f >= F / 2 && f % 6 === 0) {
      const v = []; let ek = 0; for (let i = 0; i < r.n; i++) { const vv = Math.hypot(r.vx[i], r.vy[i], r.vz[i]); v.push(vv); ek += 0.5 * r.mass[i] * vv * vv; }
      v.sort((x, y) => x - y);
      late.push({ mean: v.reduce((t, x) => t + x, 0) / r.n, rms: Math.sqrt(v.reduce((t, x) => t + x * x, 0) / r.n), p95: v[Math.floor(0.95 * r.n)], max: v.at(-1), ek: ek / (M * -g * h0) });
    }
  }
  const avg = key => late.reduce((t, x) => t + x[key], 0) / late.length, mx = key => Math.max(...late.map(x => x[key]));
  const Tsec = steps * FRAME_DT / sub;
  console.log(`          rust ${TR} s (2e helft): |v| gem ${avg('mean').toFixed(4)}, RMS ${avg('rms').toFixed(4)}, p95 ${avg('p95').toFixed(4)}, max ${mx('max').toFixed(3)} m/s; E_kin/(M g h) gem ${avg('ek').toExponential(1)} | `
    + `vloer: wanddruk ${(Jw / Tsec / (M * -g)).toFixed(3)} Mg + klemmen ${(Jc / Tsec / (M * -g)).toFixed(3)} Mg | impulsrest max ${maxRes.toExponential(1)} N·s | ${((performance.now() - t0) / F).toFixed(1)} ms/frame`);
}
