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

function run({ d = 0.025, R = 0.075, rhoBall, sub = 2, iters = 2, seconds = 4, Lx = 0.4, Lz = 0.4, depth = 0.25, fill = 0, drop = 0 }) {
  const H = 2 * d;
  const walls = [{ n: [0, 1, 0], o: 0 }, { n: [1, 0, 0], o: 0 }, { n: [-1, 0, 0], o: -Lx }, { n: [0, 0, 1], o: 0 }, { n: [0, 0, -1], o: -Lz }];
  // Bol begint met zijn middelpunt op het wateroppervlak, in het midden.
  const b = { x: Lx / 2, y: depth + (drop ? R + drop : 0), z: Lz / 2, vx: 0, vy: 0, vz: 0, M: rhoBall * 4 / 3 * Math.PI * R ** 3 };
  const water = [];
  for (let i = 0; i < Lx / d; i++) for (let j = 0; j < depth / d; j++) for (let k = 0; k < Lz / d; k++) {
    const p = [(i + 0.5) * d, (j + 0.5) * d, (k + 0.5) * d];
    if (Math.hypot(p[0] - b.x, p[1] - b.y, p[2] - b.z) > R) water.push(p); // geen water in de bol
  }
  const rel = []; // grensdeeltjes: rooster binnen de bol (relatief tot het middelpunt)
  const m = Math.ceil(R / d);
  for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) for (let k = -m; k <= m; k++)
    if (Math.hypot(i * d, j * d, k * d) <= R - fill * d) rel.push([i * d, j * d, k * d]); // fill: afstand tot het oppervlak (in d)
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
  const ys = []; let maxPen = 0, tms = 0, minY = Infinity, vImpact = 0;
  // r58 (ChatGPT r44/r45): directe impuls en koppel per object naast de globale rest, en p95-indringing.
  const stats = { Jfixed: new Float64Array(3 * n) }, pens = [], pensEnd = []; let maxPenEnd = 0, wallPen = 0, Jfloor = 0; let sumDiff = 0, sumJ = 0, sumTorque = 0;
  for (let f = 0; f < F; f++) for (let k = 0; k < sub; k++) {
    const t0 = performance.now();
    // 1) Bol: zwaartekracht en voorspelling; grensdeeltjes erheen.
    const ox = b.x, oy = b.y, oz = b.z;
    b.vy += g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    place();
    // 2) Water (de bol is vast voor de druk).
    const P0 = [0, 0, 0]; for (let i = 0; i < nw; i++) { P0[0] += s.mass[i] * s.vx[i]; P0[1] += s.mass[i] * s.vy[i]; P0[2] += s.mass[i] * s.vz[i]; }
    const st = pbfStep(s, dt, P, stats);
    const P1 = [0, 0, 0]; for (let i = 0; i < nw; i++) { P1[0] += s.mass[i] * s.vx[i]; P1[1] += s.mass[i] * s.vy[i]; P1[2] += s.mass[i] * s.vz[i]; }
    // 3) Impuls die de bol aan het water gaf; de bol krijgt het tegengestelde (als positiecorrectie).
    const J = [0, 1, 2].map(c => P1[c] - P0[c] - (c === 1 ? Mw * g * dt : 0) - st.Jwall[c] - st.Jclamp[c]);
    const Jd = [0, 0, 0], Ld = [0, 0, 0];
    for (let q = nw; q < n; q++) { const jx = stats.Jfixed[3 * q], jy = stats.Jfixed[3 * q + 1], jz = stats.Jfixed[3 * q + 2], rx = s.x[q] - b.x, ry = s.y[q] - b.y, rz = s.z[q] - b.z;
      Jd[0] += jx; Jd[1] += jy; Jd[2] += jz; Ld[0] += ry * jz - rz * jy; Ld[1] += rz * jx - rx * jz; Ld[2] += rx * jy - ry * jx; }
    // Let op teken: J is de impuls die het WATER kreeg; Jd is die op de BOL, dus Jd ≈ −J.
    sumDiff += Math.hypot(Jd[0] + J[0], Jd[1] + J[1], Jd[2] + J[2]); sumJ += Math.hypot(...J); sumTorque += Math.hypot(...Ld) / R;
    // r59 (ChatGPT r46): de dynamica gebruikt nu de DIRECTE impuls Jd (gelijk aan −J, maar onafhankelijk berekend).
    b.x += Jd[0] * dt / b.M; b.y += Jd[1] * dt / b.M; b.z += Jd[2] * dt / b.M;
    // Indringing: p95 én max op HETZELFDE moment (na de bolverplaatsing, vóór het wegduwen).
    for (let i = 0; i < nw; i++) { const r = Math.hypot(s.x[i] - b.x, s.y[i] - b.y, s.z[i] - b.z); if (r < R + d) { const pe = Math.max(0, R - r) / d; pens.push(pe); maxPen = Math.max(maxPen, pe); } }
    // 4) Water uit de bol duwen (met de impuls naar de bol), en bol boven de vloer.
    for (let i = 0; i < nw; i++) {
      const dx = s.x[i] - b.x, dy = s.y[i] - b.y, dz = s.z[i] - b.z, r = Math.hypot(dx, dy, dz);
      if (r >= R) continue;
      // r = 0 (water precies in het middelpunt): deterministische normaal omhoog (ChatGPT r47).
      const rr = r > 0 ? r : 1e-12, [nx0, ny0, nz0] = r > 0 ? [dx / r, dy / r, dz / r] : [0, 1, 0];
      const push = (R - r) * s.mass[i] / (s.mass[i] + b.M); // massagewogen: beide bewegen
      const ux = nx0, uy = ny0, uz = nz0, pw = (R - r) - push; void rr;
      s.x[i] += pw * ux; s.y[i] += pw * uy; s.z[i] += pw * uz; s.vx[i] += pw * ux / dt; s.vy[i] += pw * uy / dt; s.vz[i] += pw * uz / dt;
      b.x -= push * ux; b.y -= push * uy; b.z -= push * uz;
    }
    // Vloerimpuls apart boeken (ChatGPT r47): de vloer duwt de bol terug.
    if (b.y < R) { Jfloor += b.M * (R - b.y) / dt; b.y = R; }
    // Eind-indringing (na wegduwen en vloer): een eerder gecorrigeerd deeltje kan opnieuw indringen
    // doordat de bol tijdens het wegduwen beweegt. Plus indringing van water in de vloer.
    for (let i = 0; i < nw; i++) { const r = Math.hypot(s.x[i] - b.x, s.y[i] - b.y, s.z[i] - b.z); if (r < R + d) { const pe = Math.max(0, R - r) / d; pensEnd.push(pe); maxPenEnd = Math.max(maxPenEnd, pe); } if (s.y[i] < 0) wallPen = Math.max(wallPen, -s.y[i] / d); }
    b.vx = (b.x - ox) / dt; b.vy = (b.y - oy) / dt; b.vz = (b.z - oz) / dt;
    tms += performance.now() - t0;
    if (k === sub - 1) ys.push(b.y);
    minY = Math.min(minY, b.y); vImpact = Math.min(vImpact, b.vy);
  }
  // Waterhoogte ver van de bol (p90 van de bovenste laag + d/2), ondergedompelde fractie.
  const far = []; for (let i = 0; i < nw; i++) if (Math.hypot(s.x[i] - b.x, s.z[i] - b.z) > R + 2 * H) far.push(s.y[i]);
  far.sort((x, y) => x - y);
  const late = ys.slice(Math.floor(ys.length / 2)), mean = late.reduce((t, x) => t + x, 0) / late.length;
  const fracAt = lv => submergedSphereVolume(R, Math.min(Math.max(lv - (mean - R), 0), 2 * R)) / (4 / 3 * Math.PI * R ** 3);
  // Drie schattingen van de waterhoogte (r52: de bias "te diep" scheiden):
  //  p97: het 97e percentiel van alle deeltjes ver van de bol, + d/2 (zoals r51);
  //  kolom: de mediaan over kolommen (d × d) van het hoogste deeltje, + d/2;
  //  volume: (watervolume + ondergedompeld bolvolume) / bodemoppervlak, zonder compressie.
  const level = far[Math.floor(0.97 * far.length)] + d / 2;
  const tops = new Map(); for (let i = 0; i < nw; i++) if (Math.hypot(s.x[i] - b.x, s.z[i] - b.z) > R + 2 * H) { const key = Math.floor(s.x[i] / d) * 1000 + Math.floor(s.z[i] / d); tops.set(key, Math.max(tops.get(key) ?? -1, s.y[i])); }
  const tv = [...tops.values()].sort((x, y) => x - y), levelCol = tv[Math.floor(tv.length / 2)] + d / 2;
  let levelVol = (nw * d ** 3) / (Lx * Lz); for (let k = 0; k < 30; k++) levelVol = (nw * d ** 3 + submergedSphereVolume(R, Math.min(Math.max(levelVol - (mean - R), 0), 2 * R))) / (Lx * Lz);
  const frac = fracAt(level), fracCol = fracAt(levelCol), fracVol = fracAt(levelVol);
  const amp = (Math.max(...late) - Math.min(...late)) / 2;
  pens.sort((x, y) => x - y); pensEnd.sort((x, y) => x - y); const penFreq = pens.filter(v => v > 0).length / pens.length, penFreq2 = pens.filter(v => v > 0.2).length / pens.length;
  return { p95End: pensEnd[Math.floor(0.95 * pensEnd.length)] ?? 0, maxPenEnd, wallPen, Jfloor, penFreq, penFreq2, p95Pen: pens[Math.floor(0.95 * pens.length)] ?? 0, directVsGlobal: sumDiff / sumJ, torqueRel: sumTorque / sumJ, minY, vImpact, nw, nb: rel.length, frac, fracCol, fracVol, levelCol, levelVol, target: Math.min(rhoBall / RHO, 1), amp, mean, level, maxPen, ms: tms / F, bottom: mean - R };
}

console.log('Drijvende bol (R = 0,075 m, d = 0,025 m), koud PBF 2×2, 4 s; gemeten over de tweede helft:');
// fill = 0: grensdeeltjes tot R (r52: met R − d/2 dreef de bol +6–14% te diep).
for (const [rhoBall, fill] of [[250, 0], [500, 0], [750, 0], [1500, 0], [500, 0.5]]) {
  const r = run({ rhoBall, fill });
  const ok = rhoBall < RHO ? Math.abs(r.frac - r.target) <= 0.2 * r.target : r.bottom < 0.01;
  console.log(`ρ_bol ${rhoBall}, grens tot R − ${fill}d: ondergedompeld ${(100 * r.frac).toFixed(1)}% (Archimedes ${(100 * r.target).toFixed(0)}%) ${ok ? 'OK' : 'FOUT'}; met kolomhoogte ${(100 * r.fracCol).toFixed(1)}%, met volumehoogte ${(100 * r.fracVol).toFixed(1)}% | schommeling ±${(1000 * r.amp).toFixed(1)} mm | onderkant bol ${(1000 * r.bottom).toFixed(0)} mm, waterhoogte ${(1000 * r.level).toFixed(0)} mm | indringing p95 ${r.p95Pen.toFixed(3)} d, max ${r.maxPen.toFixed(2)} d, frequentie >0: ${(100 * r.penFreq).toFixed(1)}%, >0,2d: ${(100 * r.penFreq2).toFixed(2)}%; na wegduwen p95 ${r.p95End.toFixed(3)} d, max ${r.maxPenEnd.toFixed(3)} d; vloer max ${r.wallPen.toFixed(3)} d | directe tegen globale impuls ${(100 * r.directVsGlobal).toFixed(2)}%, koppel |L|/R ${(100 * r.torqueRel).toFixed(2)}% van |J| | ${r.nw}+${r.nb} deeltjes, ${r.ms.toFixed(1)} ms/frame`);
}

// Vallende bol (plons): ρ = 500, losgelaten 0,15 m boven het water (~1,7 m/s bij inslag).
console.log('\nVallende bol (ρ 500, 0,15 m boven het water), 4 s:');
for (const sub of [2, 4]) {
  const r = run({ rhoBall: 500, drop: 0.15, sub });
  console.log(`${sub}×2: max valsnelheid ${(-r.vImpact).toFixed(2)} m/s, diepste punt onderkant ${(1000 * (r.minY - 0.075)).toFixed(0)} mm (vloer 0), indringing p95 ${r.p95Pen.toFixed(3)} d, max ${r.maxPen.toFixed(2)} d, >0,2d: ${(100 * r.penFreq2).toFixed(2)}%; na wegduwen max ${r.maxPenEnd.toFixed(3)} d; vloerimpuls bol ${r.Jfloor.toFixed(2)} N·s | daarna ondergedompeld ${(100 * r.frac).toFixed(1)}% (Archimedes 50%), schommeling ±${(1000 * r.amp).toFixed(1)} mm | ${r.ms.toFixed(1)} ms/frame`);
}
