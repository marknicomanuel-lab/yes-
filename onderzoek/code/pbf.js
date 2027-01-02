// pbf.js — eerste stap naar water (Position Based Fluids, Macklin & Müller 2013).
// Deze stap: alleen de DICHTHEID, nog geen beweging. Eerst moet een rustende
// vloeistof de juiste dichtheid geven; anders duwt de drukstap vanaf frame 1
// de verkeerde kant op (toets van ChatGPT r36).
import { gridPairs } from './hashgrid.js';
import { volumeOf } from './state.js';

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
export function relativeDensity(s, H, pairs = kernelPairs(s, H), { self = true } = {}) {
  const rho = new Float64Array(s.n);
  const W0 = poly6(0, H);
  if (self) for (let i = 0; i < s.n; i++) rho[i] = volumeOf(s, i) * W0;
  for (let p = 0; p < pairs.length; p += 2) {
    const a = pairs[p], b = pairs[p + 1];
    if (a >= s.n || b >= s.n) continue;
    const dx = s.x[a] - s.x[b], dy = s.y[a] - s.y[b], dz = s.z[a] - s.z[b];
    const w = poly6(dx * dx + dy * dy + dz * dz, H);
    rho[a] += volumeOf(s, b) * w;
    rho[b] += volumeOf(s, a) * w;
  }
  return rho;
}
