// spheric02.js — draai met: node onderzoek/code/spheric02.js [d] [seconden]
// Stap 9: SPHERIC-test 2 (MARIN, Kleefsman e.a. 2005), 3D-dambreak met obstakel, grof op de CPU.
// Geometrie (x langs de tank, y omhoog, z dwars; meter):
//   tank 3,22 × 1 × 1; waterkolom x ∈ [1,992; 3,22], hoogte 0,55, volle breedte;
//   obstakel (doos) x ∈ [0,6635; 0,8245], z ∈ [0,295; 0,698], hoogte 0,161;
//   hoogteprobes op z = 0,5: H1 x = 0,496, H2 x = 0,992, H3 x = 1,488, H4 x = 2,638.
// H1, H2, H4, de tank en de kolomhoogte zijn bevestigd via secundaire bronnen (arXiv 2512.01027);
// kolomlengte, obstakelpositie en H3 komen uit de SPHERIC-beschrijving (origineel niet bereikbaar).
// Referentie (Fluidcraft-validatie van dezelfde proef): aankomst bij H2 gemeten 0,406 s.
// Het obstakel: vaste grensdeeltjes (zoals de bol in float.js), plus water uit de doos duwen.
import { createState, FRAME_DT } from './state.js';
import { pbfStep, relativeDensity, wallDensity, boxDensity } from './pbf.js';
import { dfsphStep } from './dfsph.js'; // r76: SOLVER=dfsph (DFSPH-waterkern i.p.v. PBF)
import { readFileSync, writeFileSync } from 'node:fs';
// Meetdata (r57): spheric02_exp.csv, per 0,05 s. LET OP de probenamen: in de data komt het water
// eerst bij "H1" (0,218 s), dan "H2" (0,368 s), dan "H3" (0,92 s). Fysisch past dat bij
// H1 ↔ x = 1,488, H2 ↔ 0,992, H3 ↔ 0,496 (achter de doos), H4 ↔ 2,638 (in het reservoir).
// Die koppeling gebruiken we; nog te controleren tegen de officiële fig. 6–7.
const EXP = readFileSync(new URL('./spheric02_exp.csv', import.meta.url), 'utf8').split('\n').filter(l => l && l[0] !== '#').map(l => l.split(',').map(Number));
const EXPCOL = { 1.488: 2, 0.992: 3, 0.496: 4, 2.638: 5 }; // kolom in EXP per probe-x

const ANA = process.argv[4] === 'ana', SUBS = +(process.argv[5] ?? 2), ITS = +(process.argv[6] ?? 2), OMEGA = +(process.argv[7] ?? 1); // r67: dt/ω-reeks (ChatGPT r53) // r64: doos als analytisch lichaam (pbf.js solids) i.p.v. grensdeeltjes
const d = +(process.argv[2] ?? 0.05), T = +(process.argv[3] ?? 1.5), H = 2 * d, g = -9.81, RHO = 1000;
const rhoRel = 315 * (64 + 162 + 96 + 8) / (32768 * Math.PI);
const LX = 3.22, LY = 1, LZ = 1, box = { x0: 0.6635, x1: 0.8245, z0: 0.295, z1: 0.698, y1: 0.161 };
const walls = [{ n: [0, 1, 0], o: 0 }, /* open bovenkant (ChatGPT r44) */ { n: [1, 0, 0], o: 0 }, { n: [-1, 0, 0], o: -LX }, { n: [0, 0, 1], o: 0 }, { n: [0, 0, -1], o: -LZ }];
const water = [];
if (process.env.INIT) { /* r73: beginposities uit een bestand (bv. het SPlisHSPlasH-beginblok, DUMP0) voor een gepaarde vergelijking */
  for (const l of readFileSync(process.env.INIT, 'utf8').trim().split('\n')) water.push(l.split(',').map(Number));
} else for (let i = 0; i < Math.round(1.228 / d); i++) for (let j = 0; j < Math.round(0.55 / d); j++) for (let k = 0; k < Math.round(LZ / d); k++)
  water.push([LX - (i + 0.5) * d, (j + 0.5) * d, (k + 0.5) * d]);
// Beginvolume (ChatGPT r46): aantallen worden afgerond, dus het volume verschilt per d. Kies d = 0,55/k
// zodat de hoogte exact klopt; de lengte wijkt dan hoogstens ~2% af. Wordt gemeld.
const Vwater = water.length * d ** 3, Vtarget = 1.228 * 0.55 * 1;
const bnd = [];
if (!ANA) for (let x = box.x0 + d / 2; x < box.x1; x += d) for (let y = d / 2; y < box.y1; y += d) for (let z = box.z0 + d / 2; z < box.z1; z += d) bnd.push([x, y, z]);
const nw = water.length, n = nw + bnd.length, s = createState(n, 0), fixed = new Uint8Array(n);
const Vb = bnd.length ? (box.x1 - box.x0) * box.y1 * (box.z1 - box.z0) / bnd.length : 0; // volumecorrectie (Akinci)
[...water, ...bnd].forEach(([x, y, z], i) => { s.x[i] = x; s.y[i] = y; s.z[i] = z; s.volume[i] = i < nw ? d ** 3 : Vb; s.mass[i] = RHO * s.volume[i]; if (i >= nw) fixed[i] = 1; });
const SOL = ANA ? [{ box: { x0: box.x0, x1: box.x1, y0: 0, y1: box.y1, z0: box.z0, z1: box.z1 }, J: new Float64Array(18), Jc: new Float64Array(6), hidden: [2] }] : []; // bodem staat op de vloer: niet blootgesteld (r65)
const FxClamp = []; let JcFrame = 0; // r64: klemdeel van de kracht op het voorvlak
const P = { H, rhoRel, iters: ITS, omega: OMEGA, project: process.env.PROJECT === '1' /* r69 (ChatGPT r55) */, xsph: +(process.env.XSPH ?? 0), gradPoly6: process.env.GRADP6 === '1', divStep: process.env.DIV === '1', gravity: g, walls, fixed, solids: SOL }, sub = SUBS, dt = FRAME_DT / sub;
const probes = { H1: 0.496, H2: 0.992, H3: 1.488, H4: 2.638 };
// Waterhoogte bij een probe: VERBONDEN water vanaf de vloer (ChatGPT r44: niet de hoogste spat).
// Deeltjes in een kolom met straal d rond (x, z = 0,5), van onder naar boven; stop bij een gat > 1,5d.
// r58 (ChatGPT r45): VASTE fysieke footprint (halve zijde 0,05 m), niet meeschalend met d.
const FP = 0.05;
const height = px => { const ys = []; for (let i = 0; i < nw; i++) if (Math.abs(s.x[i] - px) < FP && Math.abs(s.z[i] - 0.5) < FP) ys.push(s.y[i]); ys.sort((a, b) => a - b);
  if (!ys.length || ys[0] > 1.5 * d) return 0; let top = ys[0]; for (const y of ys) { if (y - top > 1.5 * d) break; top = y; } return top + d / 2; };
const stats = { Jfixed: new Float64Array(3 * n) }, Fx = []; let JxFrame = 0;
// Lokale druk (r59): sensoren P1–P4 op het voorvlak x = 0,8245, hoogten 0,021/0,061/0,101/0,141,
// dwars 0,176 vanaf een doosrand (ChatGPT r44). Elk sensorpunt krijgt het dichtstbijzijnde
// grensdeeltje uit de voorste laag; druk = x-impuls op dat deeltje / dt / (voorvlak / aantal voorste deeltjes).
const xFront = ANA ? 0 : Math.max(...bnd.map(p => p[0])), front = bnd.map((p, k) => [p, nw + k]).filter(([p]) => p[0] > xFront - 1e-9);
let aPer = ANA ? 0.04 * 0.04 : (box.z1 - box.z0) * box.y1 / front.length;
const sensY = [0.021, 0.061, 0.101, 0.141], sensZ = box.z0 + 0.176;
const sens = ANA ? [] : sensY.map(y => front.reduce((b, [p, i]) => { const dd = Math.hypot(p[1] - y, p[2] - sensZ); return dd < b[0] ? [dd, i] : b; }, [Infinity, -1])[1]);
const Jsens = [0, 0, 0, 0], Psens = [], JobsFrame = [0, 0, 0];
// Analytisch (r64): sensor = vast venster 4 × 4 cm rond het sensorpunt op het voorvlak (+x), fysiek vast over resoluties.
// Elke normale bijdrage van het voorvlak telt bij het venster waarin het waterdeeltje ligt (y, z).
// r65 (ChatGPT r52): niet meer op het deeltjescentrum (venster 1,16d ≪ H), maar verdeeld volgens de kernelsteun:
// gewicht_m = ∫_{venster m ∩ vlak} W dA / ∫_{vlak} W dA in het vlak op afstand z van het deeltje (W ∝ (R² − ρ²)³, R² = H² − z²).
// Som over een volledige verdeling van het vlak = de hele impuls.
const QN = +(process.env.QN ?? 14) /* r67: ablatie 14/28/56 */, faceWin = [box.z0, box.z1, 0, box.y1];
const sensW = (yc, zc, dz) => { const R2 = H * H - dz * dz; if (R2 <= 0) return null; const R = Math.sqrt(R2), w = [0, 0, 0, 0]; let tot = 0;
  for (let a = 0; a < QN; a++) for (let b = 0; b < QN; b++) { const u = -R + (a + 0.5) * 2 * R / QN, v = -R + (b + 0.5) * 2 * R / QN, r2 = u * u + v * v; if (r2 >= R2) continue;
    const Y = yc + u, Z = zc + v; if (Z < faceWin[0] || Z > faceWin[1] || Y < faceWin[2] || Y > faceWin[3]) continue; const k = (R2 - r2) ** 3; tot += k;
    for (let m = 0; m < 4; m++) if (Math.abs(Y - sensY[m]) < 0.02 && Math.abs(Z - sensZ) < 0.02) w[m] += k; }
  return tot > 0 ? w.map(x => x / tot) : null; };
if (ANA) SOL[0].probe = (f, i, Jn) => { if (f !== 1) return; const w = sensW(s.y[i], s.z[i], s.x[i] - box.x1); /* r66 (ChatGPT r53): werkelijke getekende afstand tot het vlak (kwadraat), niet max(0, …) */ if (w) for (let m = 0; m < 4; m++) Jsens[m] -= w[m] * Jn; };
const nearestFront = (y, z) => front.reduce((b, [p, i]) => { const dd = Math.hypot(p[1] - y, p[2] - z); return dd < b[0] ? [dd, i] : b; }, [Infinity, -1])[1];
const PF = [], FACEV = [], FTR = [], runup = [], rows = [], all = [], arrive = {}; let tms = 0, inBox = 0, frames = 0; // frames: expliciete teller (r58: tms/rows/6 was fout)
// r68 (ChatGPT r54): SETTLE=<s> laat de kolom eerst rusten achter een tijdelijke poort (hydrostatische begintoestand, zoals in het experiment), daarna snelheden op nul en poort weg.
if (+process.env.SETTLE > 0) { let xmin = Infinity; for (let i = 0; i < nw; i++) xmin = Math.min(xmin, s.x[i]); const gate = { n: [1, 0, 0], o: xmin - d / 2 }; /* x ≥ poort */ walls.push(gate);
  for (let f = 0; f * FRAME_DT < +process.env.SETTLE; f++) { for (let k = 0; k < sub; k++) pbfStep(s, dt, P, stats); for (let i = 0; i < nw; i++) { s.vx[i] *= 0.5; s.vy[i] *= 0.5; s.vz[i] *= 0.5; } }
  walls.pop(); for (let i = 0; i < nw; i++) s.vx[i] = s.vy[i] = s.vz[i] = 0; let ym = 0; for (let i = 0; i < nw; i++) ym = Math.max(ym, s.y[i]); console.log(`bezonken ${process.env.SETTLE} s achter poort x ${(xmin - d / 2).toFixed(3)}; hoogste deeltje ${ym.toFixed(3)} m`); }
const HC = ['t,H1,H2,H3,H4'], RL = []; process.on('exit', () => { if (RL.length) console.log('compressie: ' + RL.join(' | ')); }); process.on('exit', () => { if (process.env.HCSV) writeFileSync(process.env.HCSV, HC.join('\n') + '\n'); });
const PPT = process.env.PROBE === 'punt' ? [0, 0, 0, 0] : null;
const DF = process.env.SOLVER === 'dfsph'; if (DF && !ANA) throw new Error('SOLVER=dfsph vereist de analytische doos (ana)');
const PD = { H, rhoRel, gravity: g, walls, solids: SOL, xsph: +(process.env.XSPH ?? 0.05), warm: +(process.env.WARM ?? 0.5) };
for (let f = 0; f * FRAME_DT < T; f++) {
  const t0 = performance.now();
  for (let k = 0; k < sub; k++) {
    if (ANA) { SOL[0].J.fill(0); SOL[0].Jc.fill(0); }
    if (DF) { dfsphStep(s, dt, PD, stats); stats.Jfixed ??= new Float64Array(3 * n); } else pbfStep(s, dt, P, stats); for (let q = nw; q < n; q++) JxFrame += stats.Jfixed[3 * q]; // directe impuls op de doos (x)
    if (ANA) { for (let f = 0; f < 6; f++) JxFrame -= SOL[0].J[3 * f]; JcFrame += SOL[0].Jc[1]; } // impuls op de doos = −impuls op het water
    sens.forEach((q, m) => { Jsens[m] += stats.Jfixed[3 * q]; });
    if (PPT) { /* r73 (ChatGPT r58/r59): puntprobe zoals bij DFSPH: p_i = −Λ_i ρ0 /(m_i dt²) (PBF-multiplier ↔ SPH-drukstap), Shepard Poly6 steun 2d rond (x_vlak + d/2, y_s, z0 + 0,176), per substap, alleen de overlap met 0,40–0,60 s */
      const tt = (f * sub + k + 1) * dt, w0 = Math.max(0, Math.min(tt, 0.6) - Math.max(tt - dt, 0.4)), L = s._pbfLam, R2 = 4 * d * d; // DF: stats.p = dichtheidsdruk (zoals het SPlisHSPlasH-veld)
      [0.021, 0.061, 0.101, 0.141].forEach((yy, m) => { let sw = 0, sp = 0; const qx = box.x1 + d / 2, qz = box.z0 + 0.176;
        for (let i = 0; i < nw; i++) { const r2 = (s.x[i] - qx) ** 2 + (s.y[i] - yy) ** 2 + (s.z[i] - qz) ** 2; if (r2 >= R2) continue; const w = (R2 - r2) ** 3; sw += w; sp += w * (DF ? stats.p[i] : -L[i] * 1000 / (s.mass[i] * dt * dt)); }
        PPT[m] += (sw > 0 ? sp / sw : 0) * w0; });
      if (process.env.PCAL && f === 3 && k === sub - 1) { /* r73: kalibratie in de kolom (t ≈ 0,067 s), zoals bij DFSPH */
        let top = 0; for (let i = 0; i < nw; i++) if (s.x[i] > 2.9 && Math.abs(s.z[i] - 0.5) < 0.1) top = Math.max(top, s.y[i]); top += d / 2;
        console.log('kalibratie kolom: ' + [0.05, 0.15, 0.3].map(yy => { let sw = 0, sp = 0; for (let i = 0; i < nw; i++) { const r2 = (s.x[i] - 3.0) ** 2 + (s.y[i] - yy) ** 2 + (s.z[i] - 0.5) ** 2; if (r2 >= R2) continue; const w = (R2 - r2) ** 3; sw += w; sp += w * (-L[i] * 1000 / (s.mass[i] * dt * dt)); }
          return `y ${yy}: hydrostatisch ${(1000 * 9.81 * (top - yy)).toFixed(0)} Pa, B ${(sp / sw).toFixed(0)} Pa`; }).join(' | '));
      }
    }
    for (let i = 0; i < (ANA ? 0 : nw); i++) { // water uit de doos duwen, naar het dichtstbijzijnde vlak
      const x = s.x[i], y = s.y[i], z = s.z[i];
      if (x <= box.x0 || x >= box.x1 || z <= box.z0 || z >= box.z1 || y >= box.y1) continue;
      inBox++;
      const c = [[x - box.x0, 'x', box.x0], [box.x1 - x, 'x', box.x1], [z - box.z0, 'z', box.z0], [box.z1 - z, 'z', box.z1], [box.y1 - y, 'y', box.y1]].sort((a, b) => a[0] - b[0])[0];
      const v = c[1] === 'x' ? 'vx' : c[1] === 'z' ? 'vz' : 'vy';
      // Tegenimpuls op de doos = −Δp_water = +m·v_voor (de snelheidscomponent gaat naar 0).
      // r59 (ChatGPT r46): eerder −m·Δx/dt, fout (positieprojectie ≠ snelheidsimpuls). Alle drie componenten.
      const vOld = s[v][i], Jo = s.mass[i] * vOld;
      JobsFrame[c[1] === 'x' ? 0 : c[1] === 'y' ? 1 : 2] += Jo;
      if (c[1] === 'x') { JxFrame += Jo; if (c[2] === box.x1) { const q = nearestFront(y, z), m = sens.indexOf(q); if (m >= 0) Jsens[m] += Jo; } }
      s[c[1]][i] = c[2]; s[v][i] = 0;
    }
    bnd.forEach(([x, y, z], k) => { const i = nw + k; s.x[i] = x; s.y[i] = y; s.z[i] = z; s.vx[i] = s.vy[i] = s.vz[i] = 0; });
  }
  tms += performance.now() - t0; frames++; Fx.push([(f + 1) * FRAME_DT, JxFrame / FRAME_DT]); JxFrame = 0; FxClamp.push(JcFrame / FRAME_DT); JcFrame = 0;
  Psens.push([(f + 1) * FRAME_DT, Jsens.map(J => -J / FRAME_DT / aPer)]); Jsens.fill(0);
  const t = (f + 1) * FRAME_DT, hs = Object.fromEntries(Object.entries(probes).map(([k, x]) => [k, height(x)]));
  for (const k of ['H1', 'H2', 'H3']) if (arrive[k] === undefined && hs[k] > 0.02) arrive[k] = t;
  if (process.env.FRONT && t <= 0.42) { /* r68 (ChatGPT r54): fronttrace. Front = kleinste x van een deeltje onder 2 cm met ≥ 3 buren binnen 1,5d (connectiviteit) */
    let xf = Infinity; const lo = []; for (let i = 0; i < nw; i++) if (s.y[i] < 0.02 + d) lo.push(i);
    lo.sort((a, b) => s.x[a] - s.x[b]); for (const i of lo.slice(0, 400)) { let c = 0; for (const j of lo) if (j !== i && Math.hypot(s.x[i] - s.x[j], s.y[i] - s.y[j], s.z[i] - s.z[j]) < 1.5 * d && ++c >= 3) break; if (c >= 3) { xf = s.x[i]; break; } }
    let ek = 0, ep = 0; for (let i = 0; i < nw; i++) { ek += 0.5 * (s.vx[i] ** 2 + s.vy[i] ** 2 + s.vz[i] ** 2); ep += 9.81 * s.y[i]; }
    /* r69 (ChatGPT r55): front met dezelfde definitie als de probes (hoogte > 2 cm, vaste footprint), verbonden: scan vanaf de poort naar links tot de eerste x zonder water */
    let xp = LX - Math.round(1.228 / d) * d; for (let x = xp; x > 0; x -= 0.01) { if (height(x) > 0.02) xp = x; else break; } PF.push([t, xp]);
    FTR.push([t, xf, hs.H4, ek * 1000 * d ** 3, ep * 1000 * d ** 3]); }
  if (process.env.RHOLOG && f % 10 === 9) { /* r76: compressie: ρ̂ = (vloeistof + wand + doos)/rhoRel per waterdeeltje, mediaan/p95 */
    const r = relativeDensity(s, H); const q = [];
    for (let i = 0; i < nw; i++) { let v = r[i] + wallDensity(s.x[i], s.y[i], s.z[i], walls, H).v * (DF ? 0.88993 : 1); for (const so of SOL) { const bd = boxDensity(so.box, s.x[i], s.y[i], s.z[i], H); if (bd && Number.isFinite(bd.v)) v += bd.v * (DF ? 0.88993 : 1); } q.push(v / rhoRel); }
    q.sort((a, b) => a - b); RL.push(`${t.toFixed(2)} s: ρ̂ p50 ${q[nw >> 1].toFixed(4)} p95 ${q[Math.floor(0.95 * nw)].toFixed(4)} max ${q[nw - 1].toFixed(3)}`); }
  all.push([t, hs]); if (process.env.HCSV) HC.push(`${t.toFixed(4)},${hs.H1.toFixed(4)},${hs.H2.toFixed(4)},${hs.H3.toFixed(4)},${hs.H4.toFixed(4)}`); /* r76: hoogtereeks voor vergelijk.py */ if ((f + 1) % 3 === 0) rows.push([t, hs]);
  // r66: oploop vlak vóór het voorvlak (x ∈ [x1, x1 + 2d], z = sensorkolom ± 0,05): hoogste verbonden water.
  { const ys = []; for (let i = 0; i < nw; i++) if (s.x[i] >= box.x1 && s.x[i] < box.x1 + 0.05 /* r68: vaste fysieke strook 5 cm, niet 2d */ && Math.abs(s.z[i] - sensZ) < 0.05) ys.push(s.y[i]); ys.sort((a, b) => a - b);
    let top = 0; if (ys.length && ys[0] < 1.5 * d) { top = ys[0]; for (const y of ys) { if (y - top > 1.5 * d) break; top = y; } top += d / 2; } runup.push([t, top]);
    /* r68: stroming vlak vóór het vlak bij P3/P4 (y 0,08–0,16): gemiddelde vx (naar het vlak < 0) en vy, aantal deeltjes */
    let c = 0, vx = 0, vy = 0; for (let i = 0; i < nw; i++) if (s.x[i] >= box.x1 && s.x[i] < box.x1 + 0.05 && Math.abs(s.z[i] - sensZ) < 0.05 && s.y[i] > 0.08 && s.y[i] < 0.16) { c++; vx += s.vx[i]; vy += s.vy[i]; }
    FACEV.push([t, c, c ? vx / c : 0, c ? vy / c : 0]); }
}
console.log(`beginvolume ${Vwater.toFixed(4)} m³ tegen ${Vtarget.toFixed(4)} (${(100 * (Vwater / Vtarget - 1)).toFixed(1)}%), kolom ${(Math.round(1.228 / d) * d).toFixed(4)} × ${(Math.round(0.55 / d) * d).toFixed(4)} m`);
console.log(`SPHERIC 02 grof: d = ${d} m, ${nw} water + ${bnd.length} obstakeldeeltjes, ${DF ? `DFSPH ${sub} substappen (dt ${(1000 * dt).toFixed(2)} ms, XSPH ${PD.xsph})` : `koud PBF ${sub}×${ITS}, ω ${OMEGA}`}, ${(tms / frames).toFixed(0)} ms/frame (CPU, ${frames} frames)`);
// Vergelijking met de meting: per probe de RMS-fout over de tijd en de aankomsttijd (> 2 cm).
const expAt = (t, col) => { const r = EXP.find(r => Math.abs(r[0] - t) < 0.026); return r ? r[col] : null; };
const arrExp = col => EXP.find(r => r[col] > 0.02)?.[0];
// Gelijk gefilterd (ChatGPT r45): de meting is gemiddeld over ±0,025 s, dus de simulatie ook
// (alle frames in hetzelfde venster), naast de momentane waarde. Twee meetlatten, vooraf gekozen:
// RMS / gemiddelde gemeten hoogte (strenge, hoofdmaat) en RMS / beginhoogte 0,55 m.
// Ruwe aankomsttijden uit de volledige meetreeks (> 2 cm): x 1,488: 0,218 s; 0,992: 0,368 s; 0,496: 0,92 s.
const simAvg = (t, k) => { const w = all.filter(([u]) => Math.abs(u - t) <= 0.025 + 1e-9); return w.reduce((a, [, h]) => a + h[k], 0) / w.length; };
const ARR_RAW = { 1.488: 0.218, 0.992: 0.368, 0.496: 0.92 };
console.log('probe (x) | RMS momentaan | RMS gefilterd | gem. gemeten | RMS/gem. | RMS/0,55 m | aankomst sim / meting (ruw)');
for (const [k, x] of Object.entries(probes)) {
  const col = EXPCOL[x]; let se = 0, sf = 0, m = 0, cnt = 0;
  for (const [t, h] of rows) { const e = expAt(t, col); if (e === null) continue; se += (h[k] - e) ** 2; sf += (simAvg(t, k) - e) ** 2; m += e; cnt++; }
  const rm = Math.sqrt(se / cnt), rf = Math.sqrt(sf / cnt), mean = m / cnt;
  console.log(`${k} (x ${x}) | ${(rm * 1000).toFixed(0)} mm | ${(rf * 1000).toFixed(0)} mm | ${(mean * 1000).toFixed(0)} mm | ${(100 * rf / mean).toFixed(0)}% | ${(100 * rf / 0.55).toFixed(1)}% | ${k === 'H4' ? '—' : `${arrive[k]?.toFixed(3)} / ${ARR_RAW[x]} s`}`);
}
console.log('t (s) | sim H(x=1,488) H(0,992) H(0,496) H(2,638) | meting idem');
for (const [t, h] of rows) if (Math.round(t * 20) % 10 === 0) console.log(`${t.toFixed(2)} | ${['H3', 'H2', 'H1', 'H4'].map(k => h[k].toFixed(3)).join(' ')} | ${[1.488, 0.992, 0.496, 2.638].map(x => (expAt(t, EXPCOL[x]) ?? NaN).toFixed(3)).join(' ')}`);
console.log(`water in de doos geduwd: ${inBox}×`);
if (process.env.FRONT) console.log('fronttrace (t, x_front, H4 in de kolom, E_kin, E_pot J):\n' + FTR.filter((_, k) => k % 3 === 2 || k === 0).map(r => `${r[0].toFixed(3)} ${r[1].toFixed(3)} ${(1000 * r[2]).toFixed(0)} mm ${r[3].toFixed(0)} ${r[4].toFixed(0)}`).join('\n'));
console.log(`oploop vóór het voorvlak (sensorkolom): ${runup.filter(([t]) => t >= 0.35 && t <= 0.8 && Math.round(t * 60) % 3 === 0).map(([t, h]) => `${t.toFixed(2)} s ${(1000 * h).toFixed(0)} mm`).join(', ')} | max ${(1000 * Math.max(...runup.map(r => r[1]))).toFixed(0)} mm (sensoren op 21/61/101/141 mm)`);

// Kracht op de doos in −x (de stroming komt van +x) en gemiddelde druk op het voorvlak (0,403 × 0,161 m²).
// Indicatief: P1 is LOKAAL (laag, y = 0,021) en dus hoger dan het vlakgemiddelde.
const A = (box.z1 - box.z0) * box.y1, pk = Fx.reduce((m, [t, F]) => (-F > m[1] ? [t, -F] : m), [0, 0]);
const avgWin = (t0, t1) => { const w = Fx.filter(([t]) => t >= t0 && t < t1); return -w.reduce((a, [, F]) => a + F, 0) / w.length; };
console.log(`kracht op de doos: piek ${pk[1].toFixed(0)} N bij ${pk[0].toFixed(3)} s (vlakgemiddelde ${(pk[1] / A / 1000).toFixed(1)} kPa); gemiddeld 0,4–0,6 s ${(avgWin(0.4, 0.6) / A / 1000).toFixed(1)} kPa, 1–2 s ${(avgWin(1, 2) / A / 1000).toFixed(1)} kPa`);
if (ANA) { const top = Fx.map(([t, F], k) => [t, -F, FxClamp[k]]).sort((u, v) => v[1] - u[1]).slice(0, 5);
  console.log(`grootste krachtframes (t, kracht −x, waarvan klem voorvlak): ${top.map(([t, F, c]) => `${t.toFixed(3)} s ${F.toFixed(0)} N (klem ${c.toFixed(0)})`).join('; ')}`);
  const w = Fx.filter(([t]) => t > 0.4 && t < 0.6).length; console.log(`klemdeel 0,4–0,6 s: ${(Fx.reduce((a, [t], k) => a + (t > 0.4 && t < 0.6 ? FxClamp[k] : 0), 0) / w).toFixed(0)} N gem.`); }
const P1 = t0 => { const w = EXP.filter(r => r[0] >= t0[0] && r[0] < t0[1]); return w.reduce((a, r) => a + r[1], 0) / w.length / 1000; };
console.log(`meting P1 (lokaal, 0,05-s-bins): 0,4–0,6 s ${P1([0.4, 0.6]).toFixed(1)} kPa, 1–2 s ${P1([1, 2]).toFixed(1)} kPa (ruwe piek 11,2 kPa bij 0,415 s)`);

// Lokale druk tegen P1–P4 (gefilterd zoals de meting: ±0,025 s). 50-ms-bins vangen de smalle piek NIET (ChatGPT r45).
const PCOL = [1, 6, 7, 8]; // kolommen in spheric02_exp.csv
console.log(ANA ? `lokale druk (analytische doos, sensorvenster 4 × 4 cm op het voorvlak):` : `lokale druk (sensor = voorste grensdeeltje, ${front.length} voorste deeltjes, ${(aPer * 1e4).toFixed(0)} cm² elk):`);
for (let m = 0; m < 4; m++) {
  const filt = t => { const w = Psens.filter(([u]) => Math.abs(u - t) <= 0.025 + 1e-9); return w.reduce((a, [, P]) => a + P[m], 0) / w.length; };
  let best = [0, -Infinity], bestE = [0, -Infinity], se = 0, me = 0, cnt = 0;
  for (const r of EXP) { if (r[0] > T || r[0] < 0.05) continue; const v = filt(r[0]), e = r[PCOL[m]]; if (v > best[1]) best = [r[0], v]; if (e > bestE[1]) bestE = [r[0], e]; if (r[0] >= 1) { se += (v - e) ** 2; me += e; cnt++; } }
  // r68 (ChatGPT r54): drukimpuls ∫p dt in een VOORAF vastgelegd impactvenster 0,40–0,60 s (meting: trapezium over de 0,05-s-monsters; sim: alle frames)
  if (m === 0) globalThis.IMP = [];
  { const ew = EXP.filter(r => r[0] >= 0.4 - 1e-9 && r[0] <= 0.6 + 1e-9); let ie = 0; for (let k = 1; k < ew.length; k++) ie += 0.5 * (ew[k][PCOL[m]] + ew[k - 1][PCOL[m]]) * (ew[k][0] - ew[k - 1][0]);
    const is = Psens.filter(([u]) => u > 0.4 + 1e-9 && u <= 0.6 + 1e-9).reduce((a, [, P]) => a + P[m] * FRAME_DT, 0); IMP.push([is, ie]); }
  console.log(`P${m + 1} (y ${sensY[m]}): gefilterde piek sim ${(best[1] / 1000).toFixed(1)} kPa bij ${best[0].toFixed(2)} s, meting ${(bestE[1] / 1000).toFixed(1)} kPa bij ${bestE[0].toFixed(2)} s | na 1 s: RMS ${(Math.sqrt(se / cnt) / 1000).toFixed(2)} kPa bij gem. ${(me / cnt / 1000).toFixed(2)} kPa`);
}
if (process.env.FRONT) { const x0 = LX - Math.round(1.228 / d) * d, h0 = 0.55, Ts = Math.sqrt(9.81 / h0); console.log(`genormaliseerd front (probe-definitie, poort x ${x0.toFixed(3)}): ` + PF.filter((_, k) => k % 3 === 2).map(([t, x]) => `T ${(t * Ts).toFixed(2)} X ${((x0 - x) / h0).toFixed(2)}`).join(' | ') + ` || meting (aankomst > 2 cm): T ${(0.218 * Ts).toFixed(2)} X ${((x0 - 1.488) / h0).toFixed(2)}, T ${(0.368 * Ts).toFixed(2)} X ${((x0 - 0.992) / h0).toFixed(2)}`); }
if (process.env.FRONT) console.log('hoogte H3/H2 sim (±0,025 s) tegen meting (mm): ' + EXP.filter(r => r[0] >= 0.2 && r[0] <= Math.min(T, 0.6) + 1e-9).map(r => `${r[0].toFixed(2)} H3 ${(1000 * simAvg(r[0], 'H3')).toFixed(0)}/${(1000 * r[2]).toFixed(0)} H2 ${(1000 * simAvg(r[0], 'H2')).toFixed(0)}/${(1000 * r[3]).toFixed(0)}`).join(' | '));
console.log('stroming vóór het vlak bij P3/P4 (t, n, vx, vy m/s): ' + FACEV.filter(([t]) => t >= 0.42 && t <= 0.62).map(([t, c, a, b]) => `${t.toFixed(3)} ${c} ${a.toFixed(2)} ${b.toFixed(2)}`).join(' | '));
if (T >= 0.6 && PPT) console.log(`drukimpuls puntprobe 0,40–0,60 s (Pa·s), sim / meting: ${PPT.map((a, m) => `P${m + 1} ${a.toFixed(0)} / ${IMP[m][1].toFixed(0)} (${(100 * a / IMP[m][1]).toFixed(0)}%)`).join(', ')}`);
if (T >= 0.6) console.log(`drukimpuls 0,40–0,60 s (Pa·s), sim / meting: ${IMP.map(([a, b], m) => `P${m + 1} ${a.toFixed(0)} / ${b.toFixed(0)} (${(100 * a / b).toFixed(0)}%)`).join(', ')}`);
