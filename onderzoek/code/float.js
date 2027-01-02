// float.js — draai met: node onderzoek/code/float.js
// Stap 8: water + starre bol, tweezijdig gekoppeld (Archimedes-standaardtest).
//
// De bol is een star lichaam (massa M, straal R). Voor het water bestaat hij uit
// vaste grensdeeltjes (Akinci e.a. 2012): een rooster met afstand d dat de bol
// vult, volume d³ per deeltje, dat met de bol meebeweegt en niet meedoet in de
// druk (fixed: inverse massa 0). Water ziet er dus "vaste dichtheid".
// Terugkoppeling, exact via de impulsbalans van het water per substep:
//   J_bol→water = ΔP_water − M_w·g·dt − J_wand − J_klem,
// dus de bol krijgt −J (derde wet van Newton). Plus: waterdeeltjes die in de
// bol belanden, worden naar het oppervlak geduwd; die impuls gaat ook naar de bol.
// Meting: ondergedompelde volumefractie tegen ρ_bol/ρ_water, en stabiliteit.
import { createState, FRAME_DT, submergedSphereVolume } from './state.js';
import { pbfStep } from './pbf.js';

const rhoRel = 315 * (64 + 162 + 96 + 8) / (32768 * Math.PI), g = -9.81, RHO = 1000;

function run({ d = 0.025, R = 0.075, rhoBall, sub = 2, iters = 2, seconds = 4, Lx = 0.4, Lz = 0.4, depth = 0.25 }) {
  const H = 2 * d;
  const walls = [{ n: [0, 1, 0], o: 0 }, { n: [1, 0, 0], o: 0 }, { n: [-1, 0, 0], o: -Lx }, { n: [0, 0, 1], o: 0 }, { n: [0, 0, -1], o: -Lz }];
  // Bol begint met zijn middelpunt op het wateroppervlak, in het midden.
  const b = { x: Lx / 2, y: depth, z: Lz / 2, vx: 0, vy: 0, vz: 0, M: rhoBall * 4 / 3 * Math.PI * R ** 3 };
  const water = [];
  for (let i = 0; i < Lx / d; i++) for (let j = 0; j < depth / d; j++) for (let k = 0; k < Lz / d; k++) {
    const p = [(i + 0.5) * d, (j + 0.5) * d, (k + 0.5) * d];
    if (Math.hypot(p[0] - b.x, p[1] - b.y, p[2] - b.z) > R) water.push(p); // geen water in de bol
  }
  const rel = []; // grensdeeltjes: rooster binnen de bol (relatief tot het middelpunt)
  const m = Math.ceil(R / d);
  for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) for (let k = -m; k <= m; k++)
    if (Math.hypot(i * d, j * d, k * d) <= R - 0.5 * d) rel.push([i * d, j * d, k * d]);
  const nw = water.length, n = nw + rel.length, s = createState(n, 0), fixed = new Uint8Array(n);
  water.forEach(([x, y, z], i) => { s.x[i] = x; s.y[i] = y; s.z[i] = z; });
  // Volumecorrectie (Akinci 2012): het rooster binnen R − d/2 vult maar ~72% van de bol
  // (81 · d³ tegen 4/3πR³), en dan kan de bol hoogstens 72% van zijn volume aan water
  // verplaatsen (gemeten: ρ = 750 zonk). Dus: volume per grensdeeltje = V_bol / N.
  const Vb = (4 / 3) * Math.PI * R ** 3 / rel.length;
  for (let i = 0; i < n; i++) { s.volume[i] = i < nw ? d ** 3 : Vb; s.mass[i] = RHO * s.volume[i]; if (i >= nw) fixed[i] = 1; }
  const place = () => rel.forEach(([x, y, z], k) => { const i = nw + k; s.x[i] = b.x + x; s.y[i] = b.y + y; s.z[i] = b.z + z; s.vx[i] = s.vy[i] = s.vz[i] = 0; });
  const P = { H, rhoRel, iters, omega: 1, gravity: g, walls, fixed };
  const Mw = nw * s.mass[0], F = Math.round(seconds / FRAME_DT), dt = FRAME_DT / sub;
  const ys = []; let maxPen = 0, tms = 0;
  for (let f = 0; f < F; f++) for (let k = 0; k < sub; k++) {
    const t0 = performance.now();
    // 1) Bol: zwaartekracht en voorspelling; grensdeeltjes erheen.
    const ox = b.x, oy = b.y, oz = b.z;
    b.vy += g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    place();
    // 2) Water (de bol is vast voor de druk).
    const P0 = [0, 0, 0]; for (let i = 0; i < nw; i++) { P0[0] += s.mass[i] * s.vx[i]; P0[1] += s.mass[i] * s.vy[i]; P0[2] += s.mass[i] * s.vz[i]; }
    const st = pbfStep(s, dt, P);
    const P1 = [0, 0, 0]; for (let i = 0; i < nw; i++) { P1[0] += s.mass[i] * s.vx[i]; P1[1] += s.mass[i] * s.vy[i]; P1[2] += s.mass[i] * s.vz[i]; }
    // 3) Impuls die de bol aan het water gaf; de bol krijgt het tegengestelde (als positiecorrectie).
    const J = [0, 1, 2].map(c => P1[c] - P0[c] - (c === 1 ? Mw * g * dt : 0) - st.Jwall[c] - st.Jclamp[c]);
    b.x -= J[0] * dt / b.M; b.y -= J[1] * dt / b.M; b.z -= J[2] * dt / b.M;
    // 4) Water uit de bol duwen (met de impuls naar de bol), en bol boven de vloer.
    for (let i = 0; i < nw; i++) {
      const dx = s.x[i] - b.x, dy = s.y[i] - b.y, dz = s.z[i] - b.z, r = Math.hypot(dx, dy, dz);
      if (r >= R || r === 0) continue;
      maxPen = Math.max(maxPen, (R - r) / d);
      const push = (R - r) * s.mass[i] / (s.mass[i] + b.M); // massagewogen: beide bewegen
      const ux = dx / r, uy = dy / r, uz = dz / r, pw = (R - r) - push;
      s.x[i] += pw * ux; s.y[i] += pw * uy; s.z[i] += pw * uz; s.vx[i] += pw * ux / dt; s.vy[i] += pw * uy / dt; s.vz[i] += pw * uz / dt;
      b.x -= push * ux; b.y -= push * uy; b.z -= push * uz;
    }
    if (b.y < R) b.y = R;
    b.vx = (b.x - ox) / dt; b.vy = (b.y - oy) / dt; b.vz = (b.z - oz) / dt;
    tms += performance.now() - t0;
    if (k === sub - 1) ys.push(b.y);
  }
  // Waterhoogte ver van de bol (p90 van de bovenste laag + d/2), ondergedompelde fractie.
  const far = []; for (let i = 0; i < nw; i++) if (Math.hypot(s.x[i] - b.x, s.z[i] - b.z) > R + 2 * H) far.push(s.y[i]);
  far.sort((x, y) => x - y); const level = far[Math.floor(0.97 * far.length)] + d / 2;
  const late = ys.slice(Math.floor(ys.length / 2)), mean = late.reduce((t, x) => t + x, 0) / late.length;
  const sub_depth = Math.min(Math.max(level - (mean - R), 0), 2 * R);
  const frac = submergedSphereVolume(R, sub_depth) / (4 / 3 * Math.PI * R ** 3);
  const amp = (Math.max(...late) - Math.min(...late)) / 2;
  return { nw, nb: rel.length, frac, target: Math.min(rhoBall / RHO, 1), amp, mean, level, maxPen, ms: tms / F, bottom: mean - R };
}

console.log('Drijvende bol (R = 0,075 m, d = 0,025 m), koud PBF 2×2, 4 s; gemeten over de tweede helft:');
for (const rhoBall of [250, 500, 750, 1500]) {
  const r = run({ rhoBall });
  const ok = rhoBall < RHO ? Math.abs(r.frac - r.target) <= 0.2 * r.target : r.bottom < 0.01;
  console.log(`ρ_bol ${rhoBall}: ondergedompeld ${(100 * r.frac).toFixed(1)}% (Archimedes ${(100 * r.target).toFixed(0)}%) ${ok ? 'OK' : 'FOUT'} | schommeling ±${(1000 * r.amp).toFixed(1)} mm | onderkant bol ${(1000 * r.bottom).toFixed(0)} mm, waterhoogte ${(1000 * r.level).toFixed(0)} mm | max indringing ${r.maxPen.toFixed(2)} d | ${r.nw}+${r.nb} deeltjes, ${r.ms.toFixed(1)} ms/frame`);
}
