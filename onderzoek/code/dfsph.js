// DFSPH-waterkern (Claude r74; Bender & Koschier 2015/2017), als vervanging van de PBF-waterkern binnen B.
// Zelfde kernels en wanden als pbf.js: Poly6-dichtheid, Spiky-gradiënt, halfruimtewanden en het analytische blok
// (dichtheid = ∫W over het wandgebied, pbf.js wallDensity/boxDensity). Relatieve dichtheid ρ̂ = ρ/(ρ0·rhoRel).
//
// Eén stap (vaste dt, buren één keer op de beginposities):
//   1. ρ̂_i = Σ_j V_j W_ij + Φ_i,  G_i = Σ_j V_j ∇W_ij + ∇Φ_i,  α_i = 1 / (|G_i|² + Σ_j |V_j ∇W_ij|² + ε)
//   2. divergentieoplosser (met de huidige v): D_i = Σ_j V_j (v_i − v_j)·∇W_ij + v_i·∇Φ_i (wanden stil);
//      κ_i = α_i max(D_i, 0) (alleen samendrukkend, vrij oppervlak); Δv_i = −Σ_j V_j (κ_i + κ_j) ∇W_ij − κ_i ∇Φ_i
//   3. zwaartekracht
//   4. dichtheidsoplosser: ρ̂*_i = ρ̂_i + dt D_i(v);  μ_i = α_i max(ρ̂*_i − 1, 0);  Δv_i = −(1/dt)[Σ_j V_j (μ_i + μ_j) ∇W_ij + μ_i ∇Φ_i]
//   5. x += dt v; klemmen aan wanden en blok.
// Per paar m_i Δv_i = −m_j Δv_j (V = m/ρ0), dus de impuls tussen waterdeeltjes blijft behouden; alleen wand- en bloktermen
// zijn extern (geboekt in stats.Jwall en so.J).
// Druk (voor sensoren): Δx = −dt² Σ V_j (p_i + p_j)/ρ0 ∇W  ⇒  p_i = ρ0 · Σμ_i / (rhoRel · dt²)  (alleen de dichtheidsoplosser, zoals het
// SPlisHSPlasH-veld; de divergentiedruk is apart: stats.pDiv).
import { poly6, spikyGradMag, fluidPairs, wallDensity, boxDensity, boxDist, BOX_N } from './pbf.js';

// Wandschaal γ (r74): de continue wandintegraal Φ telt bij een rooster (afstand d, H = 2d) 2,4% te veel per wand t.o.v. de
// ontbrekende roosterrijen, zodat een wanddeeltje op d/2 met ρ̂ = 1,024 start en DFSPH het met een schok (63 kPa) oplost.
// γ = (1 − roostersom aan één kant)/Φ(d/2), onafhankelijk van d bij H = 2d; ribben 0,992, hoeken 0,979 (iets onder rust: geen druk).
export const WALL_GAMMA = (() => { const H = 2, R = 2; let inside = 0, all = 0;
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) { const w = poly6(i * i + j * j + k * k, H); all += w; if (j >= 0) inside += w; }
  // deeltje op y = 0,5 (d = 1) boven de wand y = 0: roosterpunten j ≥ 0 liggen op y = j + 0,5 ≥ 0,5 (in het water)
  return (all - inside) / wallDensity(0, 0.5, 0, [{ n: [0, 1, 0], o: 0 }], H).v; })(); // all = roostersom = rhoRel (d = 1)
export function dfsphStep(s, dt, params, stats = {}) {
  const { H, gravity = 0, walls = [], rhoRel = 1, wallScale = WALL_GAMMA, maxErr = 0.0005, maxErrV = 0.001, minIt = 2, maxIt = 100, maxItV = 100, eps = 1e-6, warm = 0.5, minNb = 20 } = params;
  const solids = params.solids ?? [], GP6 = params.grad === 'poly6';
  if (!(Number.isFinite(dt) && dt > 0 && H > 0 && rhoRel > 0)) throw new Error('dfsphStep: dt, H en rhoRel moeten eindig en > 0 zijn');
  const n = s.n;
  for (let i = 0; i < n; i++) if (s.material[i] !== 0 || !(s.volume[i] > 0)) throw new Error(`dfsphStep: deeltje ${i} is geen water met volume`);
  const V = Float64Array.from(s.volume, v => v / rhoRel);  // ρ̂ = Σ V W / rhoRel
  stats.Jwall = [0, 0, 0]; stats.Jclamp = [0, 0, 0]; stats.nClamp = 0;
  // 1) buren, dichtheid, wandgradiënten, α
  const pairs = fluidPairs(s, H);
  const np = pairs.length / 2, gx = new Float64Array(np), gy = new Float64Array(np), gz = new Float64Array(np);
  const rho = new Float64Array(n), G = new Float64Array(3 * n), S2 = new Float64Array(n), alpha = new Float64Array(n);
  const WG = new Float64Array(3 * n);       // ∇Φ van halfruimtewanden
  const SG = new Float64Array(3 * n);       // ∇Φ van blokken (som)
  const SF = solids.map(() => new Float64Array(6 * n)); // dΦ/dz per blokvlak, voor de krachtboeking
  const W0 = poly6(0, H), NN = new Uint16Array(n);
  for (let i = 0; i < n; i++) rho[i] = V[i] * W0;
  for (let p = 0; p < np; p++) { NN[pairs[2 * p]]++; NN[pairs[2 * p + 1]]++; }
  for (let p = 0; p < np; p++) {
    const a = pairs[2 * p], b = pairs[2 * p + 1];
    const dx = s.x[a] - s.x[b], dy = s.y[a] - s.y[b], dz = s.z[a] - s.z[b], r2 = dx * dx + dy * dy + dz * dz, r = Math.sqrt(r2);
    const w = poly6(r2, H); rho[a] += V[b] * w; rho[b] += V[a] * w;
    const gm = r > 1e-12 ? (GP6 ? (r < H ? (-945 / (32 * Math.PI * H ** 9)) * (H * H - r2) ** 2 : 0) : spikyGradMag(r, H) / r) : 0; /* r74: GP6 = consistente Poly6-gradiënt */ gx[p] = gm * dx; gy[p] = gm * dy; gz[p] = gm * dz; // ∇_a W_ab
    G[3 * a] += V[b] * gx[p]; G[3 * a + 1] += V[b] * gy[p]; G[3 * a + 2] += V[b] * gz[p];
    G[3 * b] -= V[a] * gx[p]; G[3 * b + 1] -= V[a] * gy[p]; G[3 * b + 2] -= V[a] * gz[p];
    const g2 = gx[p] ** 2 + gy[p] ** 2 + gz[p] ** 2; S2[a] += V[b] * V[b] * g2; S2[b] += V[a] * V[a] * g2;
  }
  for (let i = 0; i < n; i++) {
    const { v, g } = wallDensity(s.x[i], s.y[i], s.z[i], walls, H); rho[i] += wallScale * v / rhoRel;
    for (let k = 0; k < 3; k++) { WG[3 * i + k] = wallScale * g[k] / rhoRel; }
    solids.forEach((so, m) => { const bd = boxDensity(so.box, s.x[i], s.y[i], s.z[i], H); if (!bd) return; if (!Number.isFinite(bd.v)) throw new Error('dfsphStep: blok niet ondersteund (dunne plaat of > 3 vlakken)');
      rho[i] += wallScale * bd.v / rhoRel; for (const [f, dd] of bd.d) { SF[m][6 * i + f] = wallScale * dd / rhoRel; for (let k = 0; k < 3; k++) SG[3 * i + k] += wallScale * dd * BOX_N[f][k] / rhoRel; } });
    const Gx = G[3 * i] + WG[3 * i] + SG[3 * i], Gy = G[3 * i + 1] + WG[3 * i + 1] + SG[3 * i + 1], Gz = G[3 * i + 2] + WG[3 * i + 2] + SG[3 * i + 2];
    alpha[i] = 1 / (Gx * Gx + Gy * Gy + Gz * Gz + S2[i] + eps);
  }
  // D_i = Dρ̂_i/Dt bij snelheden (vx, vy, vz)
  const D = new Float64Array(n);
  const div = () => { D.fill(0);
    for (let p = 0; p < np; p++) { const a = pairs[2 * p], b = pairs[2 * p + 1];
      const dv = (s.vx[a] - s.vx[b]) * gx[p] + (s.vy[a] - s.vy[b]) * gy[p] + (s.vz[a] - s.vz[b]) * gz[p]; D[a] += V[b] * dv; D[b] += V[a] * dv; }
    for (let i = 0; i < n; i++) D[i] += s.vx[i] * (WG[3 * i] + SG[3 * i]) + s.vy[i] * (WG[3 * i + 1] + SG[3 * i + 1]) + s.vz[i] * (WG[3 * i + 2] + SG[3 * i + 2]); };
  // Δv uit een veld k (per deeltje), schaal c: Δv_i = −c[Σ_j V_j (k_i + k_j) ∇W_ij + k_i ∇Φ_i]; boekt wand-/blokimpuls (op het water)
  const applyK = (k, c, book) => {
    for (let p = 0; p < np; p++) { const a = pairs[2 * p], b = pairs[2 * p + 1]; if (!k[a] && !k[b]) continue;
      const f = c * (k[a] + k[b]); // V_a = V_b bij gelijke deeltjes; algemeen: a krijgt V_b, b krijgt V_a
      s.vx[a] -= f * V[b] * gx[p]; s.vy[a] -= f * V[b] * gy[p]; s.vz[a] -= f * V[b] * gz[p];
      s.vx[b] += f * V[a] * gx[p]; s.vy[b] += f * V[a] * gy[p]; s.vz[b] += f * V[a] * gz[p]; }
    for (let i = 0; i < n; i++) { if (!k[i]) continue; const f = c * k[i];
      for (let q = 0; q < 3; q++) { const dvw = -f * WG[3 * i + q], dvs = -f * SG[3 * i + q]; (q === 0 ? (s.vx[i] += dvw + dvs) : q === 1 ? (s.vy[i] += dvw + dvs) : (s.vz[i] += dvw + dvs));
        if (book) stats.Jwall[q] += s.mass[i] * (dvw + dvs); }
      if (book) solids.forEach((so, m) => { for (let fc = 0; fc < 6; fc++) { const dd = SF[m][6 * i + fc]; if (!dd) continue; const jn = -f * dd * s.mass[i]; // impuls van vlak fc op water i
        for (let q = 0; q < 3; q++) so.J[3 * fc + q] += jn * BOX_N[fc][q]; so.probe?.(fc, i, jn); } }); }
  };
  // Opmerking: V_j in de paren gebruikt V = m/(ρ0 rhoRel); de impuls per paar: m_a V_b = m_b V_a bij m ∝ V, dus behouden.
  // 2) divergentieoplosser
  const kap = new Float64Array(n), kapTot = new Float64Array(n); let itV = 0, errV = 0;
  for (; itV < maxItV; itV++) { div(); errV = 0; let cnt = 0;
    for (let i = 0; i < n; i++) { const Dp = NN[i] >= minNb ? Math.max(D[i], 0) : 0; /* r74: zoals SPlisHSPlasH: geen divergentiecorrectie bij < 20 buren (oppervlak) */ kap[i] = alpha[i] * Dp; errV += Dp; cnt++; }
    errV /= Math.max(cnt, 1); if (errV * dt <= maxErrV && itV >= 1) break;
    applyK(kap, 1, true); for (let i = 0; i < n; i++) kapTot[i] += kap[i]; }
  // 2b) XSPH-viscositeit (optioneel, params.xsph = c): v_i += c Σ_j V_j (v_j − v_i) W_ij (impulsbehoudend per paar bij gelijke V)
  if (params.xsph > 0) { const c = params.xsph, ux = new Float64Array(n), uy = new Float64Array(n), uz = new Float64Array(n);
    for (let p = 0; p < np; p++) { const a = pairs[2 * p], b = pairs[2 * p + 1];
      const w = poly6((s.x[a] - s.x[b]) ** 2 + (s.y[a] - s.y[b]) ** 2 + (s.z[a] - s.z[b]) ** 2, H);
      const dx = s.vx[b] - s.vx[a], dy = s.vy[b] - s.vy[a], dz = s.vz[b] - s.vz[a];
      ux[a] += V[b] * w * dx; uy[a] += V[b] * w * dy; uz[a] += V[b] * w * dz; ux[b] -= V[a] * w * dx; uy[b] -= V[a] * w * dy; uz[b] -= V[a] * w * dz; }
    for (let i = 0; i < n; i++) { s.vx[i] += c * ux[i]; s.vy[i] += c * uy[i]; s.vz[i] += c * uz[i]; } }
  // 3) zwaartekracht
  for (let i = 0; i < n; i++) s.vy[i] += dt * gravity;
  // 4) dichtheidsoplosser (met warme start uit de vorige stap, geschaald)
  const mu = new Float64Array(n), muTot = new Float64Array(n); let it = 0, err = 0;
  if (warm > 0 && s._dfMu && s._dfMu.length === n) { for (let i = 0; i < n; i++) muTot[i] = warm * s._dfMu[i]; applyK(muTot, 1 / dt, true); }
  for (; it < maxIt; it++) { div(); err = 0;
    for (let i = 0; i < n; i++) { const e = Math.max(rho[i] + dt * D[i] - 1, 0); mu[i] = alpha[i] * e; err += e; }
    err /= n; if (err <= maxErr && it >= minIt) break;
    applyK(mu, 1 / dt, true); for (let i = 0; i < n; i++) muTot[i] += mu[i]; }
  s._dfMu = muTot;
  // 5) posities en klemmen
  for (let i = 0; i < n; i++) { s.x[i] += dt * s.vx[i]; s.y[i] += dt * s.vy[i]; s.z[i] += dt * s.vz[i]; }
  for (const { n: [nx, ny, nz], o } of walls) for (let i = 0; i < n; i++) { const z = nx * s.x[i] + ny * s.y[i] + nz * s.z[i] - o; if (z >= 0) continue;
    s.x[i] -= z * nx; s.y[i] -= z * ny; s.z[i] -= z * nz; const vn = s.vx[i] * nx + s.vy[i] * ny + s.vz[i] * nz;
    if (vn < 0) { s.vx[i] -= vn * nx; s.vy[i] -= vn * ny; s.vz[i] -= vn * nz; stats.Jwall[0] -= s.mass[i] * vn * nx; stats.Jwall[1] -= s.mass[i] * vn * ny; stats.Jwall[2] -= s.mass[i] * vn * nz; stats.Jclamp[0] -= s.mass[i] * vn * nx; stats.Jclamp[1] -= s.mass[i] * vn * ny; stats.Jclamp[2] -= s.mass[i] * vn * nz; stats.nClamp++; } }
  for (const so of solids) for (let i = 0; i < n; i++) { const zs = boxDist(so.box, s.x[i], s.y[i], s.z[i]); if (zs.some((v, k) => v >= 0 && !so.hidden?.includes(k))) continue;
    let f = -1; for (let k = 0; k < 6; k++) if (!so.hidden?.includes(k) && (f < 0 || zs[k] > zs[f])) f = k; const N = BOX_N[f], dz = -zs[f];
    s.x[i] += dz * N[0]; s.y[i] += dz * N[1]; s.z[i] += dz * N[2]; const vn = s.vx[i] * N[0] + s.vy[i] * N[1] + s.vz[i] * N[2];
    if (vn < 0) { for (let q = 0; q < 3; q++) { const dv = -vn * N[q]; (q === 0 ? (s.vx[i] += dv) : q === 1 ? (s.vy[i] += dv) : (s.vz[i] += dv)); so.J[3 * f + q] += s.mass[i] * dv; } so.probe?.(f, i, -s.mass[i] * vn); if (so.Jc) so.Jc[f] -= s.mass[i] * vn; } }
  // druk per deeltje (Pa) en statistiek
  const p = stats.p && stats.p.length === n ? stats.p : (stats.p = new Float64Array(n));
  for (let i = 0; i < n; i++) p[i] = 1000 * muTot[i] / (rhoRel * dt * dt);
  const pD = stats.pDiv && stats.pDiv.length === n ? stats.pDiv : (stats.pDiv = new Float64Array(n)); // r74: druk uit de divergentieoplosser (κ = dt·rhoRel·p/ρ0)
  for (let i = 0; i < n; i++) pD[i] = 1000 * kapTot[i] / (rhoRel * dt);
  stats.it = it; stats.itV = itV; stats.err = err; stats.errV = errV * dt;
  let vmax = 0; for (let i = 0; i < n; i++) vmax = Math.max(vmax, Math.hypot(s.vx[i], s.vy[i], s.vz[i])); stats.vmax = vmax; stats.cfl = vmax * dt / (H / 2);
  return stats;
}
