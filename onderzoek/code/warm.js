// warm.js — draai met: node onderzoek/code/warm.js [seconden rustkolom, standaard 2]
// Stap 6: koude tegen warme start van de waterdruk (ChatGPT r41).
// Warme start: de totale multiplier Λ uit de vorige stap, × (dt/dt_oud)² × β,
// toegepast in een extra gather, daarna geprojecteerd bijgewerkt met getekende C
// (Λ = min(0, Λ − ωC/A)), zodat te veel druk wordt teruggenomen.
// Meet: rustkolom (max |v| NA het inzakken, overcompressie p95/max), dambreak
// (p95, front), en een plotse wissel (zwaartekracht uit) om te zien of warme
// druk dan blijft duwen. CPU: alleen relatieve tijden.
import { createState, FRAME_DT } from './state.js';
import { pbfStep, relativeDensity, kernelPairs, wallDensity } from './pbf.js';

const d = 0.05, H = 2 * d, a = 0.4, Lz = 0.2, g = -9.81;
const rhoRel = 315 * (64 + 162 + 96 + 8) / (32768 * Math.PI);
const box = Lx => [{ n: [0, 1, 0], o: 0 }, { n: [1, 0, 0], o: 0 }, { n: [-1, 0, 0], o: -Lx }, { n: [0, 0, 1], o: 0 }, { n: [0, 0, -1], o: -Lz }];
function column() {
  const pts = [];
  for (let i = 0; i < a / d; i++) for (let j = 0; j < 2 * a / d; j++) for (let k = 0; k < Lz / d; k++) pts.push([(i + 0.5) * d, (j + 0.5) * d, (k + 0.5) * d]);
  const s = createState(pts.length, 0);
  pts.forEach(([x, y, z], i) => { s.x[i] = x; s.y[i] = y; s.z[i] = z; s.volume[i] = d ** 3; s.mass[i] = 1000 * d ** 3; });
  return s;
}
function overcompression(s, walls) {
  const rho = relativeDensity(s, H, kernelPairs(s, H)), o = [];
  for (let i = 0; i < s.n; i++) o.push(Math.max(0, (rho[i] + rhoRel * wallDensity(s.x[i], s.y[i], s.z[i], walls, H).v) / rhoRel - 1));
  o.sort((x, y) => x - y); return [o[Math.floor(0.95 * s.n)], o[s.n - 1]];
}
const vmaxOf = s => { let v = 0; for (let i = 0; i < s.n; i++) v = Math.max(v, Math.hypot(s.vx[i], s.vy[i], s.vz[i])); return v; };

const T = Number(process.argv[2] ?? 2), F = Math.round(T / FRAME_DT);
const configs = [
  // [naam, substeps, iteraties, β, geprojecteerd, ω]
  ['koud', 2, 2, 0, false, 1], ['koud, geprojecteerd', 2, 2, 0, true, 1],
  ['warm β0,5', 2, 2, 0.5, true, 1], ['warm β0,8', 2, 2, 0.8, true, 1], ['warm β1', 2, 2, 1, true, 1],
  ['warm β1 ω0,5', 2, 2, 1, true, 0.5], ['warm β0,8 ω0,5', 2, 2, 0.8, true, 0.5],
  ['koud', 1, 4, 0, false, 1], ['warm β1', 1, 2, 1, true, 1],
  ['koud (gelijke kosten)', 2, 3, 0, false, 1], ['koud (gelijke kosten)', 3, 2, 0, false, 1],
];
console.log(`Rustkolom ${T} s (bak = kolom), dambreak 1 s, daarna zwaartekracht uit:`);
for (const [name, sub, iters, warm, project, omega] of configs) {
  const P = walls => ({ H, rhoRel, iters, omega, gravity: g, walls, warm, project });
  // a) Rustkolom.
  const s = column(), W = box(a), p = P(W); let vLate = 0, t0 = performance.now(), gathers = 0;
  for (let f = 0; f < F; f++) {
    for (let k = 0; k < sub; k++) { const st = pbfStep(s, FRAME_DT / sub, p); gathers += iters + st.warmGathers; }
    if (f >= F / 2) vLate = Math.max(vLate, vmaxOf(s)); // na het inzakken (tweede helft)
  }
  const ms = (performance.now() - t0) / F, [r95, rmax] = overcompression(s, W);
  // b) Plotse wissel: zwaartekracht uit. Fysiek: water ontspant tot rust; warme
  //    druk mag niet blijven duwen (groei van |v| en hoogte meten).
  p.gravity = 0; let vSw = 0, yTop0 = Math.max(...s.y);
  for (let f = 0; f < 30; f++) { for (let k = 0; k < sub; k++) pbfStep(s, FRAME_DT / sub, p); vSw = Math.max(vSw, vmaxOf(s)); }
  const rise = Math.max(...s.y) - yTop0;
  // c) Dambreak.
  const sd = column(), WD = box(1.6), pd = P(WD); let d95 = 0, dmax = 0;
  for (let f = 0; f < 60; f++) { for (let k = 0; k < sub; k++) pbfStep(sd, FRAME_DT / sub, pd); if (f % 5 === 4) { const [q, m] = overcompression(sd, WD); d95 = Math.max(d95, q); dmax = Math.max(dmax, m); } }
  console.log(`${(name + ` ${sub}×${iters}`).padEnd(26)} | ${(gathers / F).toFixed(0)} gathers/frame, ${ms.toFixed(1)} ms | rust: max |v| 2e helft ${vLate.toFixed(3)} m/s, overcompr. p95 ${(100 * r95).toFixed(1)}%, max ${(100 * rmax).toFixed(1)}% | g uit: max |v| ${vSw.toFixed(2)} m/s, top +${(100 * rise).toFixed(1)} cm | dambreak p95 ${(100 * d95).toFixed(1)}%, max ${(100 * dmax).toFixed(1)}%, front ${(Math.max(...sd.x) / a).toFixed(2)}`);
}
