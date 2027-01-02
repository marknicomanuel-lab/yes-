// presscal.js — draai met: node onderzoek/code/presscal.js [d]
// r61 (ChatGPT r47/r48): drukkalibratie met STILSTAAND water, vóór we SPHERIC-druk vertrouwen.
// Een vast blok grensdeeltjes (zoals de doos in spheric02.js) staat in stil water. Kracht op elk
// grensdeeltje = directe PBF-impuls (stats.Jfixed) + uitduwimpuls, over ALLE lagen (niet alleen de voorste).
// Elk grensdeeltje hoort bij het dichtstbijzijnde zijvlak; per vlak en hoogteband:
//   p = (normale kracht van die deeltjes) / (bandoppervlak).
// Elk deeltje telt precies één keer, dus de som over vlakken = de totale kracht (gewichten sommeren tot 1).
// Verwachting: p = ρ·g·(h − y), en horizontale kracht per vlak ½ρgh²·breedte.
import { createState, FRAME_DT } from './state.js';
import { pbfStep } from './pbf.js';
const d = +(process.argv[2] ?? 0.025), ITERS = +(process.argv[3] ?? 2), SUB = +(process.argv[4] ?? 2), EMPTY = process.argv[5] === 'leeg', BS = +(process.argv[6] ?? 1) * d, /* BS: tussenruimte grensdeeltjes (r62) */ H = 2 * d, g = -9.81, RHO = 1000;
const rhoRel = 315 * (64 + 162 + 96 + 8) / (32768 * Math.PI);
const LX = 0.6, LY = 0.6, LZ = 0.4, h0 = 0.3;
const SCHEID = process.argv[5] === 'scheid', ANA = process.argv[5] === 'analytisch'; // ANA (r63): blok als analytische doorsnede van halfruimtes // r62: scheidingswand over de volle breedte, water alleen links (strikte impulsbalans)
const blk = SCHEID ? { x0: 0.3, x1: 0.35, z0: -0.001, z1: LZ + 0.001, y1: 0.4 } : process.argv[5] === 'groot' ? { x0: 0.1, x1: 0.5, z0: 0.1, z1: 0.3, y1: 0.4 } : { x0: 0.2, x1: 0.4, z0: 0.15, z1: 0.25, y1: 0.4 }; // steekt boven het water uit
const walls = [{ n: [0, 1, 0], o: 0 }, { n: [1, 0, 0], o: 0 }, { n: [-1, 0, 0], o: -LX }, { n: [0, 0, 1], o: 0 }, { n: [0, 0, -1], o: -LZ }];
const inBlk = (x, y, z) => !EMPTY && x > blk.x0 && x < blk.x1 && z > blk.z0 && z < blk.z1 && y < blk.y1;
const water = [], bnd = [];
for (let x = d / 2; x < LX; x += d) for (let y = d / 2; y < h0; y += d) for (let z = d / 2; z < LZ; z += d) if (!inBlk(x, y, z) && (!SCHEID || x < blk.x0)) water.push([x, y, z]);
if (!EMPTY && !ANA) for (let x = blk.x0 + BS / 2; x < blk.x1; x += BS) for (let y = BS / 2; y < blk.y1; y += BS) for (let z = (SCHEID ? 0 : blk.z0) + BS / 2; z < (SCHEID ? LZ : blk.z1); z += BS) bnd.push([x, y, z]);
const nw = water.length, n = nw + bnd.length, s = createState(n, 0), fixed = new Uint8Array(n);
const Vb = bnd.length ? (blk.x1 - blk.x0) * blk.y1 * (blk.z1 - blk.z0) / bnd.length : 0;
[...water, ...bnd].forEach(([x, y, z], i) => { s.x[i] = x; s.y[i] = y; s.z[i] = z; s.volume[i] = i < nw ? d ** 3 : Vb; s.mass[i] = RHO * s.volume[i]; if (i >= nw) fixed[i] = 1; });
const SOL = ANA ? [{ box: { x0: blk.x0, x1: blk.x1, y0: 0, y1: blk.y1, z0: blk.z0, z1: blk.z1 }, J: new Float64Array(18), hidden: [2] }] : [];
const P = { H, rhoRel, iters: ITERS, omega: 1, gravity: g, walls, fixed, solids: SOL }, sub = SUB, dt = FRAME_DT / sub;
// Vlak per grensdeeltje: dichtstbijzijnd zijvlak (−x, +x, −z, +z); normaal naar buiten.
const faces = [{ k: '−x', n: [-1, 0, 0], w: SCHEID ? LZ : blk.z1 - blk.z0, dist: p => p[0] - blk.x0 }, { k: '+x', n: [1, 0, 0], w: blk.z1 - blk.z0, dist: p => blk.x1 - p[0] },
  { k: '−z', n: [0, 0, -1], w: blk.x1 - blk.x0, dist: p => p[2] - blk.z0 }, { k: '+z', n: [0, 0, 1], w: blk.x1 - blk.x0, dist: p => blk.z1 - p[2] }];
const faceOf = SCHEID ? bnd.map(() => 0) : bnd.map(p => faces.reduce((b, f, m) => f.dist(p) < faces[b].dist(p) ? m : b, 0));
const BAND = 0.05, nb = Math.ceil(h0 / BAND) + 1;
const Jacc = new Float64Array(3 * bnd.length); let Tacc = 0, pushed = 0;
// Snedeflux (r62): verticaal vlak 1,5d vóór het −x-vlak van het blok, over de breedte van het blok; en een referentiesnede ver weg.
const cutNear = { x: blk.x0 - 1.5 * d, z0: blk.z0, z1: blk.z1, band: 0.05, acc: new Float64Array(8) };
const stats = { Jfixed: new Float64Array(3 * n), JwallI: new Float64Array(3 * n), cut: null };
// Analytische wanden (r62): x = 0 (links) en z = 0 (voor): deeltjes in die helft; y: vloer (alle deeltjes).
let WL = 0, WF = 0, WY = 0;
const TSETTLE = 2, TMEAS = 1.5, JA = new Float64Array(18);
for (let f = 0; f * FRAME_DT < TSETTLE + TMEAS; f++) {
  const meas = f * FRAME_DT >= TSETTLE;
  for (let k = 0; k < sub; k++) {
    stats.cut = meas && !EMPTY && !SCHEID ? cutNear : null; if (ANA) SOL[0].J.fill(0); pbfStep(s, dt, P, stats); if (ANA && meas) for (let k = 0; k < 18; k++) JA[k] += SOL[0].J[k];
    if (meas) for (let i = 0; i < nw; i++) { if (s.x[i] < LX / 2) WL += stats.JwallI[3 * i]; if (s.z[i] < LZ / 2) WF += stats.JwallI[3 * i + 2]; WY += stats.JwallI[3 * i + 1]; }
    if (meas) for (let q = 0; q < bnd.length; q++) for (let c = 0; c < 3; c++) Jacc[3 * q + c] += stats.Jfixed[3 * (nw + q) + c];
    const Jsum = ANA ? new Float64Array(18) : null; if (ANA) { /* J per aanroep: hier optellen en terugzetten */ }
    for (let i = 0; i < (ANA ? 0 : nw); i++) { // uitduwen naar het dichtstbijzijnde zijvlak (of de bovenkant), impuls +m·v_voor naar dat vlak
      const x = s.x[i], y = s.y[i], z = s.z[i]; if (!inBlk(x, y, z)) continue;
      const c = [[x - blk.x0, 0, blk.x0, 0], [blk.x1 - x, 0, blk.x1, 1], [z - blk.z0, 2, blk.z0, 2], [blk.z1 - z, 2, blk.z1, 3], [blk.y1 - y, 1, blk.y1, -1]].sort((a, b) => a[0] - b[0])[0];
      const ax = ['x', 'y', 'z'][c[1]], vk = ['vx', 'vy', 'vz'][c[1]];
      if (meas) { pushed++; // naar het dichtstbijzijnde grensdeeltje van dat vlak
        let best = -1, bd = Infinity; bnd.forEach((p, q) => { if (c[3] >= 0 && faceOf[q] !== c[3]) return; const dd = Math.hypot(p[0] - x, p[1] - y, p[2] - z); if (dd < bd) { bd = dd; best = q; } });
        Jacc[3 * best + c[1]] += s.mass[i] * s[vk][i]; }
      s[ax][i] = c[2]; s[vk][i] = 0;
    }
    bnd.forEach(([x, y, z], q) => { const i = nw + q; s.x[i] = x; s.y[i] = y; s.z[i] = z; s.vx[i] = s.vy[i] = s.vz[i] = 0; });
  }
  if (meas) Tacc += FRAME_DT;
}
// Werkelijke waterhoogte: mediaan van de hoogste deeltjes per kolom is ruis; neem volume / vrij oppervlak + d/2-correctie niet: volume is exact.
const hEff = SCHEID ? nw * d ** 3 / (blk.x0 * LZ) : nw * d ** 3 / (LX * LZ - (EMPTY ? 0 : (blk.x1 - blk.x0) * (blk.z1 - blk.z0)));
console.log(`Drukkalibratie stil water: d = ${d} m, ${SUB}×${ITERS}, grensafstand ${(BS / d).toFixed(2)} d, ${nw} water + ${bnd.length} grensdeeltjes, h (volume) = ${(1000 * hEff).toFixed(1)} mm, gemiddeld over ${Tacc.toFixed(2)} s na ${TSETTLE} s rust, uitduw-gevallen ${pushed}`);
const e = (F, E) => `${F.toFixed(1)} N tegen ${E.toFixed(1)} (${(100 * (F / E - 1)).toFixed(0)}%)`;
console.log(`analytische wanden: links (x=0) ${e(WL / Tacc, 0.5 * RHO * 9.81 * hEff ** 2 * LZ)}, voor (z=0) ${e(WF / Tacc, 0.5 * RHO * 9.81 * hEff ** 2 * LX)}, vloer verticaal ${e(WY / Tacc, nw * d ** 3 * RHO * 9.81)} (gewicht; minus wat het blok draagt)`);
if (!EMPTY && !SCHEID) { const w = cutNear.z1 - cutNear.z0; console.log(`snedeflux x = ${cutNear.x.toFixed(4)} (1,5d vóór −x-vlak), per band gemeten/ρg(h−y): ${[...cutNear.acc].slice(0, 6).map((F, b) => { const y0 = b * 0.05, y1 = Math.min(y0 + 0.05, hEff); return `${(F / Tacc / (0.05 * w)).toFixed(0)}/${(RHO * 9.81 * (hEff - (y0 + y1) / 2)).toFixed(0)}`; }).join('; ')} Pa; totaal ${( [...cutNear.acc].reduce((t, v) => t + v, 0) / Tacc).toFixed(1)} N tegen ${(0.5 * RHO * 9.81 * hEff ** 2 * w).toFixed(1)}`); }
if (ANA) { const nm = ['−x', '+x', '−y (bodem)', '+y (top)', '−z', '+z'], Fb = [0, 0, 0];
  nm.forEach((k, f) => { const F = [0, 1, 2].map(c => -JA[3 * f + c] / Tacc); F.forEach((v, c) => { Fb[c] += v; }); const N = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]][f];
    const fn = -(F[0] * N[0] + F[1] * N[1] + F[2] * N[2]), w = f < 2 ? blk.z1 - blk.z0 : f > 3 ? blk.x1 - blk.x0 : 0;
    console.log(`analytisch vlak ${k}: normaalkracht ${fn.toFixed(1)} N${w ? `, verwacht ½ρgh²b ${(0.5 * RHO * 9.81 * hEff ** 2 * w).toFixed(1)} N (${(100 * (fn / (0.5 * RHO * 9.81 * hEff ** 2 * w) - 1)).toFixed(0)}%)` : ''} | vector (${F.map(v => v.toFixed(1)).join(', ')})`); });
  console.log(`analytisch blok totaal: (${Fb.map(v => v.toFixed(1)).join(', ')}) N`); }
let Ftot = [0, 0, 0];
for (let m = 0; m < (EMPTY ? 0 : 4); m++) {
  const F = faces[m], band = new Float64Array(nb); let Fn = 0, Ft = 0, Fedge = 0, nEdge = 0; // r62 (ChatGPT r49): tangentieel (verticaal) en ribdeeltjes apart
  bnd.forEach((p, q) => { if (faceOf[q] !== m) return; const Fq = [0, 1, 2].map(c => Jacc[3 * q + c] / Tacc); const fn = -(Fq[0] * F.n[0] + Fq[2] * F.n[2]); // druk duwt naar binnen: −n·F
    Fn += fn; Ft += Fq[1]; band[Math.min(nb - 1, Math.floor(p[1] / BAND))] += fn;
    const ds = faces.map(G => G.dist(p)).sort((u, v) => u - v); if (ds[1] - ds[0] < 1e-9 || ds[1] < d) { Fedge += fn; nEdge++; } });
  const Fexp = 0.5 * RHO * 9.81 * hEff ** 2 * F.w;
  const prof = [...band].slice(0, nb - 1).map((fb, b) => { const y0 = b * BAND, y1 = Math.min((b + 1) * BAND, hEff); const pe = y1 > y0 ? RHO * 9.81 * (hEff - (y0 + y1) / 2) : 0; return `${(100 * y0).toFixed(0)}–${(100 * (b + 1) * BAND).toFixed(0)} cm: ${(fb / (BAND * F.w)).toFixed(0)}/${pe.toFixed(0)} Pa`; });
  console.log(`vlak ${F.k}: tangentieel (y) ${Ft.toFixed(1)} N, waarvan ribdeeltjes (${nEdge}) normaal ${Fedge.toFixed(1)} N | normaalkracht ${Fn.toFixed(1)} N, verwacht ½ρgh²b ${Fexp.toFixed(1)} N (${(100 * (Fn / Fexp - 1)).toFixed(0)}%) | per band (gemeten/ρg(h−y)): ${prof.join('; ')}`);
}
bnd.forEach((p, q) => { for (let c = 0; c < 3; c++) Ftot[c] += Jacc[3 * q + c] / Tacc; });
const Vsub = (blk.x1 - blk.x0) * (blk.z1 - blk.z0) * hEff;
console.log(`totale kracht op het blok: (${Ftot.map(v => v.toFixed(1)).join(', ')}) N; verticaal verwacht 0 (zijwanden) — bodem staat op de vloer, dus geen opwaartse druk onder het blok`);
void Vsub;
