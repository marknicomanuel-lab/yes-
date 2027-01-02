// pbf.js — eerste stap naar water (Position Based Fluids, Macklin & Müller 2013).
// Deze stap: alleen de DICHTHEID, nog geen beweging. Eerst moet een rustende
// vloeistof de juiste dichtheid geven; anders duwt de drukstap vanaf frame 1
// de verkeerde kant op (toets van ChatGPT r36).
import { gridPairs } from './hashgrid.js';
import { volumeOf } from './state.js';

// Minimum-image voor een periodieke doos met zijde L (L > 2H), anders gewoon.
// Alleen voor PAARAFSTANDEN, niet voor de verplaatsing van één deeltje.
const wrap = (d, L) => (L ? d - L * Math.round(d / L) : d);

// Poly6-kernel (Müller 2003, vgl. 20): W(r) = 315/(64π H⁹) · (H² − r²)³ voor r < H.
// Glad en goedkoop (geen wortel nodig), en de integraal over de bol is 1.
export function poly6(r2, H) {
  if (r2 >= H * H) return 0;
  const t = H * H - r2;
  return (315 / (64 * Math.PI * H ** 9)) * t * t * t;
}

// Spiky-gradiënt (Müller 2003, vgl. 21): ∇W = −45/(π H⁶) · (H − r)² · r̂.
// Poly6 zelf heeft een gradiënt die naar 0 gaat als deeltjes samenvallen;
// Spiky niet, zodat de druk ze uit elkaar blijft duwen. Nodig in stap 2.
export function spikyGradMag(r, H) {
  if (r >= H || r <= 0) return 0;
  return (-45 / (Math.PI * H ** 6)) * (H - r) * (H - r);
}

// Buren binnen de kernelsteun H. APART van de contactlijst: de contactlijst
// zoekt tot r_a + r_b (voor water met r = d/2 is dat d), de dichtheid heeft
// alles tot H = 2d nodig. Hetzelfde rooster (hashgrid.js) wordt hergebruikt,
// op een tijdelijke kopie met straal H/2 per deeltje.
export function kernelPairs(s, H) {
  const t = { ...s, radius: new Float64Array(s.n).fill(H / 2), nb: 0 };
  const out = gridPairs(t);
  // gridPairs geeft paren met afstand ≤ H; W(H) = 0, dus precies H valt weg.
  return out;
}

// Relatieve dichtheid ρ_i/ρ₀ = Σ_j V_j · W(|x_i − x_j|), inclusief j = i.
// Met V_j = m_j/ρ₀ is dit hetzelfde als Σ m_j W / ρ₀, maar zonder massa: de
// dichtheid van water hangt van het volume af (stap 4b).
// L > 0: periodieke doos; dan MOET de paarafstand met minimum-image, anders
// telt een deeltje bij de rand zijn buren aan de overkant niet mee (ChatGPT r38:
// hoekdeeltje 0,5152 in plaats van 1).
export function relativeDensity(s, H, pairs = kernelPairs(s, H), { self = true, L = 0 } = {}) {
  const rho = new Float64Array(s.n);
  const W0 = poly6(0, H);
  if (self) for (let i = 0; i < s.n; i++) rho[i] = volumeOf(s, i) * W0;
  for (let p = 0; p < pairs.length; p += 2) {
    const a = pairs[p], b = pairs[p + 1];
    if (a >= s.n || b >= s.n) continue;
    const dx = wrap(s.x[a] - s.x[b], L), dy = wrap(s.y[a] - s.y[b], L), dz = wrap(s.z[a] - s.z[b], L);
    const w = poly6(dx * dx + dy * dy + dz * dz, H);
    rho[a] += volumeOf(s, b) * w;
    rho[b] += volumeOf(s, a) * w;
  }
  return rho;
}

// ---------------------------------------------------------------------------
// Stap 2: de drukcorrectie (PBF, Jacobi, impulsbehoudend; formule ChatGPT r37).
//
// Per waterdeeltje i de constraint C_i = ρ_i/ρ₀ − 1, alleen bij compressie
// (max(C,0): water mag niet samengedrukt worden, maar trekt niet). Met
// V_i = m_i/ρ₀ (rustvolume), w_i = 1/m_i en g_ij = ∇_i W_ij (Spiky):
//   G_i  = Σ_j V_j g_ij                             (gradiënt van ρ_i/ρ₀ naar x_i)
//   λ_i  = −C_i / (w_i |G_i|² + Σ_j w_j V_j² |g_ij|² + ε)
//   Δx_i = Σ_j w_i (λ_i V_j + λ_j V_i) g_ij
// Per paar is m_i Δx_i = −m_j Δx_j (want g_ji = −g_ij), dus de totale impuls
// blijft exact behouden. NIET delen door het eigen aantal buren: dan is de
// deler per deeltje anders en breekt die symmetrie. Jacobi: alle λ uit
// dezelfde posities, dus parallel op de GPU (twee gathers per iteratie).


// Buren binnen H; periodiek via brute kracht met minimum-image (O(N²): alleen
// voor toetsen, een periodiek rooster komt later).
export function fluidPairs(s, H, L = 0) {
  if (!L) return kernelPairs(s, H);
  if (L <= 2 * H) throw new Error('periodieke doos moet groter zijn dan 2H');
  const out = [];
  for (let a = 0; a < s.n; a++) for (let b = a + 1; b < s.n; b++) {
    const dx = wrap(s.x[a] - s.x[b], L), dy = wrap(s.y[a] - s.y[b], L), dz = wrap(s.z[a] - s.z[b], L);
    if (dx * dx + dy * dy + dz * dz < H * H) out.push(a, b);
  }
  return out;
}

// Samenvallende deeltjes (ChatGPT r37): Spiky heeft bij r = 0 geen richting,
// dus de druk kan ze nooit scheiden. Vaste, deterministische, antisymmetrische
// richting per paar uit de indices (a < b), zodat a en b tegengesteld gaan.
function pairDir(a, b) {
  let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b);
  const u = ((h >>> 0) / 4294967296) * 2 - 1;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  const phi = ((h >>> 0) / 4294967296) * 2 * Math.PI, q = Math.sqrt(1 - u * u);
  return [q * Math.cos(phi), q * Math.sin(phi), u];
}

// Eén frame water. params: H (kernelsteun), rhoRel (de relatieve dichtheid die
// als "rust" geldt: de kernelsom van het rustrooster, 1,009775 bij H = 2d;
// kalibratie volgens ChatGPT r34, anders duwt de druk een rustend rooster
// 1% uit elkaar), iters, gravity, L (periodiek), floor (y-vloer), eps.
export function pbfStep(s, dt, params, stats = {}) {
  const { H, iters = 4, gravity = 0, L = 0, floor, eps = 1e-6, omega = 1 } = params;
  // omega: globale relaxatiefactor op Δx (ChatGPT r38). Eén factor voor alle
  // deeltjes houdt m_iΔx_i = −m_jΔx_j, dus de impuls blijft behouden.
  if (!(Number.isFinite(dt) && dt > 0 && Number.isFinite(H) && H > 0 && params.rhoRel > 0 && omega > 0))
    throw new Error('pbfStep: dt, H, rhoRel en omega moeten eindig en > 0 zijn');
  const n = s.n;
  for (let i = 0; i < n; i++) {
    if (s.material[i] !== 0) throw new Error(`pbfStep: deeltje ${i} is geen water`);
    if (!(s.volume[i] > 0 && Number.isFinite(s.volume[i]) && s.mass[i] > 0 && Number.isFinite(s.mass[i]))) throw new Error(`pbfStep: water ${i} heeft een expliciet volume nodig (d³, geen bolvolume)`);
  }
  const x0 = Float64Array.from(s.x), y0 = Float64Array.from(s.y), z0 = Float64Array.from(s.z);
  // 1) Zwaartekracht en voorspelling.
  for (let i = 0; i < n; i++) {
    s.vy[i] += dt * gravity;
    s.x[i] += dt * s.vx[i]; s.y[i] += dt * s.vy[i]; s.z[i] += dt * s.vz[i];
  }
  // 2) Buren één keer per frame, op de voorspelde posities.
  const pairs = fluidPairs(s, H, L);
  const lam = new Float64Array(n), G = new Float64Array(3 * n), den = new Float64Array(n);
  const dX = new Float64Array(3 * n);
  stats.coincident = 0; stats.maxC = [];
  const W0 = poly6(0, H);
  for (let it = 0; it < iters; it++) {
    // 3a) Dichtheid, G_i en de noemer in één gather over de paren.
    const rho = new Float64Array(n); G.fill(0); den.fill(0);
    for (let i = 0; i < n; i++) rho[i] = s.volume[i] * W0;
    const gij = new Float64Array(pairs.length * 1.5);
    for (let p = 0; p < pairs.length; p += 2) {
      const a = pairs[p], b = pairs[p + 1], q = 3 * (p / 2);
      let dx = wrap(s.x[a] - s.x[b], L), dy = wrap(s.y[a] - s.y[b], L), dz = wrap(s.z[a] - s.z[b], L);
      const r2 = dx * dx + dy * dy + dz * dz, r = Math.sqrt(r2);
      const w = poly6(r2, H);
      rho[a] += s.volume[b] * w; rho[b] += s.volume[a] * w;
      let ux, uy, uz, g;
      if (r < 1e-9 * H) { [ux, uy, uz] = pairDir(a, b); g = spikyGradMag(1e-9 * H, H); stats.coincident++; } // elke iteratie geteld
      else { ux = dx / r; uy = dy / r; uz = dz / r; g = spikyGradMag(r, H); }
      // g_ab = ∇_a W_ab = g(r)·r̂ (g < 0: wijst van b naar a toe, dus dichtheid stijgt bij naderen).
      gij[q] = g * ux; gij[q + 1] = g * uy; gij[q + 2] = g * uz;
      for (let k = 0; k < 3; k++) { G[3 * a + k] += s.volume[b] * gij[q + k]; G[3 * b + k] -= s.volume[a] * gij[q + k]; }
      const g2 = g * g;
      den[a] += s.volume[b] * s.volume[b] * g2 / s.mass[b];
      den[b] += s.volume[a] * s.volume[a] * g2 / s.mass[a];
    }
    // 3b) λ_i, alleen bij compressie.
    let maxC = 0;
    for (let i = 0; i < n; i++) {
      const C = Math.max(rho[i] / params.rhoRel - 1, 0); // rhoRel: kalibratie, zie pbf-test
      maxC = Math.max(maxC, C);
      const Gi2 = G[3 * i] ** 2 + G[3 * i + 1] ** 2 + G[3 * i + 2] ** 2;
      lam[i] = -C / (Gi2 / s.mass[i] + den[i] + eps);
    }
    stats.maxC.push(maxC);
    // 3c) Δx_i = Σ_j w_i (λ_i V_j + λ_j V_i) g_ij, tweede gather.
    dX.fill(0);
    for (let p = 0; p < pairs.length; p += 2) {
      const a = pairs[p], b = pairs[p + 1], q = 3 * (p / 2);
      const f = omega * (lam[a] * s.volume[b] + lam[b] * s.volume[a]);
      for (let k = 0; k < 3; k++) { dX[3 * a + k] += f * gij[q + k] / s.mass[a]; dX[3 * b + k] -= f * gij[q + k] / s.mass[b]; }
    }
    for (let i = 0; i < n; i++) { s.x[i] += dX[3 * i]; s.y[i] += dX[3 * i + 1]; s.z[i] += dX[3 * i + 2]; }
  }
  // Diagnose (ChatGPT r38): de lijst is op de voorspelde posities gebouwd,
  // zonder marge. Hoeveel paren liggen na de correcties binnen H maar ontbreken?
  if (stats.checkMissed) {
    const have = new Set(); for (let p = 0; p < pairs.length; p += 2) have.add(pairs[p] * n + pairs[p + 1]);
    const now = fluidPairs(s, H, L); let missed = 0;
    for (let p = 0; p < now.length; p += 2) if (!have.has(now[p] * n + now[p + 1])) missed++;
    stats.missed = (stats.missed ?? 0) + missed;
  }
  // 4) Vloer (een rand: breekt de impuls bewust, de vloer duwt terug).
  if (floor !== undefined) for (let i = 0; i < n; i++) if (s.y[i] < floor) s.y[i] = floor;
  // 5) Snelheid uit de verplaatsing (minimum-image bij een periodieke doos).
  for (let i = 0; i < n; i++) {
    // Werkelijke verplaatsing, NIET minimum-image (ChatGPT r38: bij 30 m/s in een
    // doos van 0,8 m gaf wrap −18 m/s). De posities worden pas hierna in de doos teruggezet.
    s.vx[i] = (s.x[i] - x0[i]) / dt; s.vy[i] = (s.y[i] - y0[i]) / dt; s.vz[i] = (s.z[i] - z0[i]) / dt;
    if (L) { s.x[i] -= L * Math.floor(s.x[i] / L); s.y[i] -= L * Math.floor(s.y[i] / L); s.z[i] -= L * Math.floor(s.z[i] / L); }
  }
  return stats;
}
