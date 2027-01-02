// Rusttanktoets DFSPH-kern (Claude r74, ChatGPT r59/r60): gesloten tank 0,4 × 0,5 × 0,4 m, water 0,3 m hoog, d = 0,02.
// Na bezinken: druk (punt, Shepard Poly6 steun 2d) = ρ g (h_vrij − y) ± 5%, verticale wandimpuls per tijd = M g ± 1%,
// v_max klein. argv: dt [tijd s] [d].
import { createState } from './state.js';
import { dfsphStep } from './dfsph.js';
const dt = +(process.argv[2] ?? 0.002), T = +(process.argv[3] ?? 2), d = +(process.argv[4] ?? 0.02), H = 2 * d, g = -9.81, RHO = 1000;
const rhoRel = 315 * (64 + 162 + 96 + 8) / (32768 * Math.PI);
const LX = 0.4, LZ = 0.4, HW = 0.3;
const walls = [{ n: [0, 1, 0], o: 0 }, { n: [1, 0, 0], o: 0 }, { n: [-1, 0, 0], o: -LX }, { n: [0, 0, 1], o: 0 }, { n: [0, 0, -1], o: -LZ }];
const P0 = []; for (let i = 0; i < Math.round(LX / d); i++) for (let j = 0; j < Math.round(HW / d); j++) for (let k = 0; k < Math.round(LZ / d); k++) P0.push([(i + 0.5) * d, (j + 0.5) * d, (k + 0.5) * d]);
const n = P0.length, s = createState(n, 0);
P0.forEach(([x, y, z], i) => { s.x[i] = x; s.y[i] = y; s.z[i] = z; s.volume[i] = d ** 3; s.mass[i] = RHO * d ** 3; });
const M = n * RHO * d ** 3, P = { H, rhoRel, gravity: g, walls, warm: +(process.env.WARM ?? 0.5), grad: process.env.GRAD ?? 'spiky', xsph: +(process.env.XSPH ?? 0), minNb: +(process.env.MINNB ?? 20) }, st = {};
let Jy = 0, Jc = 0, nc = 0, tJ = 0, t0 = performance.now(), steps = Math.round(T / dt);
const NL = Math.round(HW / d), LAY = new Float64Array(NL), LAYD = new Float64Array(NL), LAYN = new Float64Array(NL), LAY0 = new Float64Array(NL); let nAvg = 0;
for (let k = 0; k < steps; k++) { dfsphStep(s, dt, P, st);
  if (k * dt >= T - 0.5) { nAvg++; for (let i = 0; i < n; i++) { if (Math.abs(s.x[i] - LX / 2) > 0.1 || Math.abs(s.z[i] - LZ / 2) > 0.1) continue; const L = Math.min(NL - 1, Math.floor(s.y[i] / d)); LAY[L] += st.p[i]; LAYD[L] += st.pDiv[i]; LAYN[L]++; if (st.p[i] === 0) LAY0[L]++; } } if (k * dt >= T - 0.5) { Jy += st.Jwall[1]; Jc += st.Jclamp[1]; nc += st.nClamp; tJ += dt; } }
const ms = (performance.now() - t0) / steps;
let top = 0; for (let i = 0; i < n; i++) if (Math.abs(s.x[i] - LX / 2) < 0.1 && Math.abs(s.z[i] - LZ / 2) < 0.1) top = Math.max(top, s.y[i]); top += d / 2;
const R2 = H * H, pr = [0.05, 0.1, 0.15, 0.2].map(yy => { let sw = 0, sp = 0; for (let i = 0; i < n; i++) { const r2 = (s.x[i] - LX / 2) ** 2 + (s.y[i] - yy) ** 2 + (s.z[i] - LZ / 2) ** 2; if (r2 >= R2) continue; const w = (R2 - r2) ** 3; sw += w; sp += w * (st.p[i] + (process.env.PDIV === '0' ? 0 : st.pDiv[i])); } return [yy, sp / sw, RHO * 9.81 * (top - yy)]; });
console.log(`DFSPH rusttank: n ${n}, dt ${dt * 1e3} ms, ${steps} stappen, ${ms.toFixed(1)} ms/stap, laatste stap it ${st.it}/${st.itV} (dichtheid/divergentie), fout ${(100 * st.err).toFixed(3)}%, v_max ${st.vmax.toFixed(3)} m/s, oppervlak ${top.toFixed(4)} m (begin ${HW})`);
console.log('druk (punt) tegen ρg(h − y): ' + pr.map(([y, p, h]) => `y ${y}: ${p.toFixed(0)} / ${h.toFixed(0)} Pa (${(100 * p / h).toFixed(0)}%)`).join(' | '));
{ const sp = Array.from({ length: n }, (_, i) => Math.hypot(s.vx[i], s.vy[i], s.vz[i])).sort((a, b) => a - b); console.log(`snelheid p50/p95/p99/max ${[0.5, 0.95, 0.99, 1].map(q => sp[Math.min(n - 1, Math.floor(q * n))].toFixed(3)).join("/")} m/s; hoogste 1% deeltjes y ≥ ${Array.from(s.y).sort((a, b) => b - a)[Math.floor(n / 100)].toFixed(3)} m`); }
console.log(`verticale wandreactie laatste 0,5 s: ${(Jy / tJ).toFixed(1)} N tegen M g ${(M * 9.81).toFixed(1)} N (${(100 * (Jy / tJ) / (M * 9.81)).toFixed(2)}%), waarvan klemmen ${(100 * Jc / Jy).toFixed(1)}% (${(nc / (tJ / dt)).toFixed(0)} klemmen/stap)`);
if (process.env.LAGEN) { console.log('laag (y) | p_dicht gem | p_div gem | ρg(h−y) | fractie μ=0');
  for (let L = 0; L < NL; L++) if (LAYN[L]) console.log(`${((L + 0.5) * d).toFixed(3)} | ${(LAY[L] / LAYN[L]).toFixed(0)} | ${(LAYD[L] / LAYN[L]).toFixed(0)} | ${(RHO * 9.81 * (top - (L + 0.5) * d)).toFixed(0)} | ${(LAY0[L] / LAYN[L]).toFixed(2)}`); }
