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
export function relativeDensity(s, H, pairs = null, { self = true, L = 0 } = {}) {
  pairs ??= fluidPairs(s, H, L); // standaard ook periodiek als L > 0 (ChatGPT r39)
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

// ---------------------------------------------------------------------------
// Wand als HALFRUIMTE (idee Fujisawa & Miura 2015, vlakke variant): geen
// randdeeltjes, maar de integraal van de Poly6-kernel over alles achter het
// vlak. Met K = 315/(64π H⁹) en z = afstand tot het vlak (positief in het water):
//   Φ(z) = ∫_z^H (πK/4)(H² − t²)⁴ dt   voor 0 ≤ z < H,   Φ(z) = 1 − Φ(−z) voor z < 0.
// (De binnenste schijfintegraal is 2πK∫(H²−t²−ρ²)³ρ dρ = πK(H²−t²)⁴/4.)
// Φ(0) = ½: een deeltje op de wand "ziet" de helft van zijn kernel als wand.
// Dat is het continuümvolume; het rooster geeft 1,009775 in plaats van 1, dus
// we schalen met rhoRel.
const F = (t, H) => { const H2 = H * H; return H2 ** 4 * t - 4 * H2 ** 3 * t ** 3 / 3 + 6 * H2 * H2 * t ** 5 / 5 - 4 * H2 * t ** 7 / 7 + t ** 9 / 9; };
export function wallPhi(z, H) {
  if (z >= H) return 0;
  if (z <= -H) return 1;
  if (z < 0) return 1 - wallPhi(-z, H);
  const K = 315 / (64 * Math.PI * H ** 9);
  return (Math.PI * K / 4) * (F(H, H) - F(z, H));
}
export function wallPhiDeriv(z, H) { // dΦ/dz, even in z
  if (Math.abs(z) >= H) return 0;
  const K = 315 / (64 * Math.PI * H ** 9);
  return -(Math.PI * K / 4) * (H * H - z * z) ** 4;
}

// ---------------------------------------------------------------------------
// Hoeken (ChatGPT r40): de som van halfruimtes telt het volume achter TWEE of
// DRIE wanden dubbel (bij een hoek 3/4 i.p.v. 1/2+1/2 = 1 … 7/8 i.p.v. 1,5).
// Inclusie-exclusie voor loodrechte wanden: Σ Φ_i − Σ Φ_ij + Φ_ijk.
// Φ_ij(a, b) = kernelvolume met u > a én v > b (u, v langs de twee wandnormalen,
// naar de wand toe), Φ_ijk(a, b, c) ook nog w > c. De binnenste integraal over
// w is gesloten (veelterm); de rest numeriek (Gauss-Legendre), één keer per H
// in een tabel, daarna (tri)lineair interpoleren.
const GL = (() => { // 16-punts Gauss-Legendre op [−1, 1]
  const x = [-0.9894009349916499, -0.9445750230732326, -0.8656312023878318, -0.7554044083550030, -0.6178762444026438, -0.4580167776572274, -0.2816035507792589, -0.0950125098376374];
  const w = [0.0271524594117541, 0.0622535239386479, 0.0951585116824928, 0.1246289712555339, 0.1495959888165767, 0.1691565193950025, 0.1826034150449236, 0.1894506104550685];
  return { x: x.concat(x.map(v => -v).reverse()), w: w.concat(w.slice().reverse()) };
})();
const quad = (f, lo, hi) => { if (hi <= lo) return 0; let s = 0; const m = (lo + hi) / 2, r = (hi - lo) / 2; for (let k = 0; k < 16; k++) s += GL.w[k] * f(m + r * GL.x[k]); return s * r; };
// ∫_c^R (R² − w²)³ dw met R² = q (gesloten vorm).
const Iw = (c, q) => { const R = Math.sqrt(q); if (c >= R) return 0; const cc = Math.max(c, -R); const P = t => q ** 3 * t - q * q * t ** 3 + 3 * q * t ** 5 / 5 - t ** 7 / 7; return P(R) - P(cc); };
function phi3Exact(a, b, c, H) {
  const K = 315 / (64 * Math.PI * H ** 9);
  return K * quad(u => { const qu = H * H - u * u; if (qu <= 0) return 0; const V = Math.sqrt(qu);
    return quad(v => { const q = qu - v * v; return q > 0 ? Iw(c, q) : 0; }, Math.max(b, -V), V); }, Math.max(a, -H), H);
}
// Φ_ij(a, b): de w-integraal over alles is gesloten, ∫(R² − w²)³ dw = (32/35) R⁷,
// dus blijft een 2D-integraal over (u, v). Afgeleiden: één integraal minder
// (de rand u = a of v = b), dus ook glad en exact (geen tabel, geen differentie).
const K9 = H => 315 / (64 * Math.PI * H ** 9);
export function wallPhi2(a, b, H) {
  if (a >= H || b >= H || (a > 0 && b > 0 && a * a + b * b >= H * H)) return 0;
  return K9(H) * 32 / 35 * quad(u => { const q = H * H - u * u; if (q <= 0) return 0; const V = Math.sqrt(q);
    return quad(v => Math.max(q - v * v, 0) ** 3.5, Math.max(b, -V), V); }, Math.max(a, -H), H);
}
// ∂Φ_ij/∂a = −K·(32/35) ∫_{v>b} (H² − a² − v²)^{7/2} dv
export function wallPhi2da(a, b, H) {
  const q = H * H - a * a; if (q <= 0 || a >= H) return 0; const V = Math.sqrt(q);
  return -K9(H) * 32 / 35 * quad(v => Math.max(q - v * v, 0) ** 3.5, Math.max(b, -V), V);
}
export function wallPhi3(a, b, c, H) { return (a >= H || b >= H || c >= H) ? 0 : phi3Exact(a, b, c, H); }
// ∂Φ_ijk/∂a = −K ∫∫_{v>b, w>c} (H² − a² − v² − w²)³
export function wallPhi3da(a, b, c, H) {
  const q = H * H - a * a; if (q <= 0 || a >= H) return 0; const V = Math.sqrt(q);
  return -K9(H) * quad(v => { const r = q - v * v; return r > 0 ? Iw(c, r) : 0; }, Math.max(b, -V), V);
}
export { phi3Exact };

// Totale wandbijdrage (inclusie-exclusie) en gradiënt voor één deeltje.
// Alleen loodrechte wanden overlappen; evenwijdige wanden (tegenover elkaar)
// hebben gescheiden achterruimtes. Gradiënt: centrale differentie (h = 1e-4·H).
export function wallDensity(x, y, z, walls, H) {
  const zs = walls.map(({ n: [nx, ny, nz], o }) => nx * x + ny * y + nz * z - o);
  const near = []; zs.forEach((d, i) => { if (d < H) near.push(i); });
  const perp = (i, j) => Math.abs(walls[i].n[0] * walls[j].n[0] + walls[i].n[1] * walls[j].n[1] + walls[i].n[2] * walls[j].n[2]) < 1e-12;
  let v = 0; const g = [0, 0, 0];
  const addG = (i, d) => { for (let c = 0; c < 3; c++) g[c] += d * walls[i].n[c]; }; // ∂/∂x = Σ ∂/∂z_i · n_i
  for (const i of near) { v += wallPhi(zs[i], H); addG(i, wallPhiDeriv(zs[i], H)); }
  for (let p = 0; p < near.length; p++) for (let q = p + 1; q < near.length; q++) {
    const i = near[p], j = near[q]; if (!perp(i, j)) continue;
    const A = zs[i], B = zs[j];
    v -= wallPhi2(A, B, H); addG(i, -wallPhi2da(A, B, H)); addG(j, -wallPhi2da(B, A, H)); // symmetrie
    for (let r = q + 1; r < near.length; r++) {
      const k = near[r]; if (!perp(i, k) || !perp(j, k)) continue; const C = zs[k];
      v += wallPhi3(A, B, C, H);
      addG(i, wallPhi3da(A, B, C, H)); addG(j, wallPhi3da(B, A, C, H)); addG(k, wallPhi3da(C, A, B, H));
    }
  }
  return { v, g };
}

// ---------------------------------------------------------------------------
// Analytisch massief blok (Claude r63, ChatGPT r50): dichtheid = ∫ W over de DOORSNEDE van de zes
// halfruimtes van het blok. Vlak i heeft een normaal naar buiten (het water in) en afstand z_i
// (> 0 in het water). Alleen vlakken met z_i > −H tellen; bij een blok ≥ 2H breed zijn dat er hoogstens
// drie, onderling loodrecht: Φ = Φ₁(z), Φ₂(a, b) of Φ₃(a, b, c) (de gebied-achter-de-wand-integralen
// hierboven). Gradiënt ∂Φ/∂x = Σ ∂Φ/∂z_i · n_i; per vlak apart teruggegeven voor de krachtboeking.
// Een blok op de vloer: de bodem (z = −y) telt mee in de doorsnede; vloer ∪ blok overlappen niet.
export const BOX_N = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];
export const boxDist = (b, x, y, z) => [b.x0 - x, x - b.x1, b.y0 - y, y - b.y1, b.z0 - z, z - b.z1];
export function boxDensity(b, x, y, z, H) {
  const zs = boxDist(b, x, y, z); if (zs.some(v => v >= H)) return null;
  const rel = []; zs.forEach((v, i) => { if (v > -H) rel.push(i); });
  // r65 (ChatGPT r52): twee TEGENOVERLIGGENDE vlakken binnen H (dunne plaat, < 2H) zijn niet loodrecht: niet ondersteund → NaN → fout.
  for (let a = 0; a < 6; a += 2) if (rel.includes(a) && rel.includes(a + 1)) return { v: NaN, d: [] };
  if (rel.length === 0) return { v: 1, d: [] };
  if (rel.length === 1) { const [i] = rel; return { v: wallPhi(zs[i], H), d: [[i, wallPhiDeriv(zs[i], H)]] }; }
  if (rel.length === 2) { const [i, j] = rel, A = zs[i], B = zs[j]; return { v: wallPhi2(A, B, H), d: [[i, wallPhi2da(A, B, H)], [j, wallPhi2da(B, A, H)]] }; }
  if (rel.length === 3) { const [i, j, k] = rel, A = zs[i], B = zs[j], C = zs[k]; return { v: wallPhi3(A, B, C, H), d: [[i, wallPhi3da(A, B, C, H)], [j, wallPhi3da(B, A, C, H)], [k, wallPhi3da(C, A, B, H)]] }; }
  return { v: NaN, d: [] }; // meer dan 3 vlakken: niet ondersteund
}

// ---------------------------------------------------------------------------
// Tweede niveau (Claude r50): grove drukcorrectie tegen onderconvergentie.
// Jacobi met 2 iteraties brengt een correctie maar 2 buurlagen ver; een kolom
// van 16 lagen blijft samengedrukt. Hier: het dichtheidsresidu C⁺ per grove cel
// (zijde h), dan −ΔP = C⁺ oplossen op het grove rooster (veel goedkope Jacobi-
// stappen, lucht: P = 0, wand: Neumann), en elk deeltje verplaatsen met
// Δx = −κ∇P (trilineair). Dan is div Δx ≈ κC⁺: de grove compressie verdwijnt.
// Impuls: de wand draagt deze verplaatsing (zoals de klem), niet antisymmetrisch.
function coarseCorrection(s, rho, invM, params, walls, H, stats) {
  const n = s.n, h = params.coarse.h ?? H, kappa = params.coarse.kappa ?? 0.5, its = params.coarse.iters ?? 200;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) { x0 = Math.min(x0, s.x[i]); y0 = Math.min(y0, s.y[i]); z0 = Math.min(z0, s.z[i]); x1 = Math.max(x1, s.x[i]); y1 = Math.max(y1, s.y[i]); z1 = Math.max(z1, s.z[i]); }
  x0 -= h; y0 -= h; z0 -= h; // één cel marge (lucht of wand)
  const nx = Math.ceil((x1 - x0) / h) + 2, ny = Math.ceil((y1 - y0) / h) + 2, nz = Math.ceil((z1 - z0) / h) + 2, N = nx * ny * nz;
  const id = (i, j, k) => (i * ny + j) * nz + k;
  const sumC = new Float64Array(N), cnt = new Float64Array(N), type = new Uint8Array(N); // 0 lucht, 1 water, 2 wand
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
    const cx = x0 + (i + 0.5) * h, cy = y0 + (j + 0.5) * h, cz = z0 + (k + 0.5) * h;
    for (const { n: [ax, ay, az], o } of walls) if (ax * cx + ay * cy + az * cz - o < 0) type[id(i, j, k)] = 2;
  }
  const cellOf = i => id(Math.floor((s.x[i] - x0) / h), Math.floor((s.y[i] - y0) / h), Math.floor((s.z[i] - z0) / h));
  for (let i = 0; i < n; i++) { if (!invM[i]) continue; const c = cellOf(i); sumC[c] += Math.max(rho[i] / params.rhoRel - 1, 0); cnt[c]++; if (type[c] !== 2) type[c] = 1; }
  let P = new Float64Array(N), Q = new Float64Array(N);
  const nb = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (let t = 0; t < its; t++) {
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
      const c = id(i, j, k); if (type[c] !== 1) { Q[c] = 0; continue; }
      let sum = 0, m = 0;
      for (const [di, dj, dk] of nb) {
        const a = i + di, b = j + dj, e = k + dk;
        if (a < 0 || b < 0 || e < 0 || a >= nx || b >= ny || e >= nz) { m++; continue; } // rand = lucht
        const q = id(a, b, e); if (type[q] === 2) continue; // wand: Neumann (valt weg)
        sum += type[q] === 1 ? P[q] : 0; m++;
      }
      Q[c] = m ? (sum + h * h * sumC[c] / cnt[c]) / m : 0;
    }
    [P, Q] = [Q, P];
  }
  // Gradiënt per cel (centraal; wand: spiegel P, lucht: P = 0), dan trilineair naar de deeltjes.
  const Pv = (i, j, k, ci) => { if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return 0; const q = id(i, j, k); return type[q] === 1 ? P[q] : type[q] === 2 ? P[ci] : 0; };
  const Gc = new Float64Array(3 * N);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
    const c = id(i, j, k); if (type[c] !== 1) continue;
    Gc[3 * c] = (Pv(i + 1, j, k, c) - Pv(i - 1, j, k, c)) / (2 * h);
    Gc[3 * c + 1] = (Pv(i, j + 1, k, c) - Pv(i, j - 1, k, c)) / (2 * h);
    Gc[3 * c + 2] = (Pv(i, j, k + 1, c) - Pv(i, j, k - 1, c)) / (2 * h);
  }
  let maxD = 0;
  for (let p = 0; p < n; p++) {
    if (!invM[p]) continue;
    const fx = (s.x[p] - x0) / h - 0.5, fy = (s.y[p] - y0) / h - 0.5, fz = (s.z[p] - z0) / h - 0.5;
    const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz), u = fx - i, v = fy - j, w = fz - k;
    const g = [0, 0, 0]; let wsum = 0;
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let e = 0; e < 2; e++) {
      const I = i + a, J = j + b, E = k + e; if (I < 0 || J < 0 || E < 0 || I >= nx || J >= ny || E >= nz) continue;
      const c = id(I, J, E); if (type[c] !== 1) continue; // alleen watercellen
      const wt = (a ? u : 1 - u) * (b ? v : 1 - v) * (e ? w : 1 - w); wsum += wt;
      for (let d = 0; d < 3; d++) g[d] += wt * Gc[3 * c + d];
    }
    if (!wsum) continue;
    const dx = -kappa * g[0] / wsum, dy = -kappa * g[1] / wsum, dz = -kappa * g[2] / wsum;
    s.x[p] += dx; s.y[p] += dy; s.z[p] += dz; maxD = Math.max(maxD, Math.hypot(dx, dy, dz));
  }
  for (const { n: [ax, ay, az], o } of walls) for (let i = 0; i < n; i++) { // klemmen, impuls boeken
    if (!invM[i]) continue; const z = ax * s.x[i] + ay * s.y[i] + az * s.z[i] - o;
    if (z < 0) { s.x[i] -= z * ax; s.y[i] -= z * ay; s.z[i] -= z * az; }
  }
  stats.coarseMaxDx = Math.max(stats.coarseMaxDx ?? 0, maxD);
}

// Eén frame water. params: H (kernelsteun), rhoRel (de relatieve dichtheid die
// als "rust" geldt: de kernelsom van het rustrooster, 1,009775 bij H = 2d;
// kalibratie volgens ChatGPT r34, anders duwt de druk een rustend rooster
// 1% uit elkaar), iters, gravity, L (periodiek), floor (y-vloer), eps.
export function pbfStep(s, dt, params, stats = {}) {
  const { H, iters = 4, gravity = 0, L = 0, floor, eps = 1e-6, omega = 1, walls = [], fixed = null, sep = 0.05 } = params;
  // r63: params.solids = [{ box: {x0,x1,y0,y1,z0,z1}, J: Float64Array(18) }]: J = impuls (N·s) van het blok OP HET WATER per vlak
  // (−x,+x,−y,+y,−z,+z) × 3 componenten, opgeteld over de aanroep (aanroeper zet op nul). Kracht op het blok = −J/tijd.
  const solids = params.solids ?? [];
  const clampSolids = () => { for (const so of solids) for (let i = 0; i < n; i++) { if (!invM[i]) continue;
    // r65 (ChatGPT r52): alleen naar BLOOTGESTELDE vlakken klemmen (so.hidden: vlakken tegen vloer/wand, bv. [2] voor de bodem).
    const zs = boxDist(so.box, s.x[i], s.y[i], s.z[i]); if (zs.some((v, k) => v >= 0 && !so.hidden?.includes(k))) continue; /* r65: een verborgen vlak telt niet als 'buiten' (deeltje op y = 0 onder het blok) */ let f = -1; for (let k = 0; k < 6; k++) if (!so.hidden?.includes(k) && (f < 0 || zs[k] > zs[f])) f = k;
    const dz = -zs[f], N = BOX_N[f]; s.x[i] += dz * N[0]; s.y[i] += dz * N[1]; s.z[i] += dz * N[2];
    for (let k = 0; k < 3; k++) so.J[3 * f + k] += s.mass[i] * dz * N[k] / dt; so.probe?.(f, i, s.mass[i] * dz / dt); if (so.Jc) so.Jc[f] += s.mass[i] * dz / dt; } }; // so.Jc (optioneel, r64): alleen het klemdeel, normaal per vlak
  // so.probe(f, i, Jn) (optioneel, r64): normale impuls van vlak f op waterdeeltje i (> 0 = duwt het water weg), voor lokale drukmeting.
  // walls: vlakken {n: [nx,ny,nz] (eenheid, naar het water), o} met n·x ≥ o;
  //   ze tellen mee in de dichtheid (halfruimte) en klemmen de posities.
  // fixed: masker voor vaste (ghost-)deeltjes: inverse massa 0, geen λ, bewegen niet.
  // sep: scheiding van exact samenvallende deeltjes, als fractie van H.
  // omega: globale relaxatiefactor op Δx (ChatGPT r38). Eén factor voor alle
  // deeltjes houdt m_iΔx_i = −m_jΔx_j, dus de impuls blijft behouden.
  if (!(Number.isFinite(dt) && dt > 0 && Number.isFinite(H) && H > 0 && params.rhoRel > 0 && omega > 0))
    throw new Error('pbfStep: dt, H, rhoRel en omega moeten eindig en > 0 zijn');
  const n = s.n;
  for (let i = 0; i < n; i++) {
    if (s.material[i] !== 0) throw new Error(`pbfStep: deeltje ${i} is geen water`);
    if (!(s.volume[i] > 0 && Number.isFinite(s.volume[i]) && s.mass[i] > 0 && Number.isFinite(s.mass[i]))) throw new Error(`pbfStep: water ${i} heeft een expliciet volume nodig (d³, geen bolvolume)`);
  }
  const invM = new Float64Array(n);
  for (let i = 0; i < n; i++) invM[i] = fixed && fixed[i] ? 0 : 1 / s.mass[i];
  // Impulsboekhouding (ChatGPT r41/r42): wanddruk en klemmen apart, in N·s.
  // Paren zijn antisymmetrisch, dus: ΔP − M·g·dt = J_wand + J_klem (+ vloer).
  stats.Jwall = [0, 0, 0]; stats.Jclamp = [0, 0, 0];
  const x0 = Float64Array.from(s.x), y0 = Float64Array.from(s.y), z0 = Float64Array.from(s.z);
  // 1) Zwaartekracht en voorspelling (niet voor vaste deeltjes).
  for (let i = 0; i < n; i++) {
    if (!invM[i]) continue;
    s.vy[i] += dt * gravity;
    s.x[i] += dt * s.vx[i]; s.y[i] += dt * s.vy[i]; s.z[i] += dt * s.vz[i];
  }
  // r62/r63: optioneel stats.JwallI (Float64Array(3n)): wandimpuls per deeltje (dichtheid + ALLE klemmen).
  // r63 (ChatGPT r50): nulstellen vóór de eerste voorspellingsklem, anders mist die bijdrage.
  const JWI = stats.JwallI ? (stats.JwallI.fill(0), stats.JwallI) : null;
  // 1b) Voorspelling meteen tegen de wanden klemmen (Claude r44). Zonder dit
  //     kan een snel deeltje (4 m/s · 1/60 s = 0,67H) diep achter de wand
  //     belanden, waar Φ' ≈ 0 maar C groot is: Δx ≈ C/|G| ontploft (285 m/s gemeten).
  for (const { n: [nx, ny, nz], o } of walls) for (let i = 0; i < n; i++) {
    if (!invM[i]) continue;
    const z = nx * s.x[i] + ny * s.y[i] + nz * s.z[i] - o;
    if (z < 0) { s.x[i] -= z * nx; s.y[i] -= z * ny; s.z[i] -= z * nz; const m = s.mass[i] / dt; stats.Jclamp[0] -= m * z * nx; stats.Jclamp[1] -= m * z * ny; stats.Jclamp[2] -= m * z * nz; if (JWI) { JWI[3 * i] -= m * z * nx; JWI[3 * i + 1] -= m * z * ny; JWI[3 * i + 2] -= m * z * nz; } }
  }
  if (floor !== undefined) for (let i = 0; i < n; i++) if (invM[i] && s.y[i] < floor) { stats.Jclamp[1] += s.mass[i] * (floor - s.y[i]) / dt; s.y[i] = floor; }
  clampSolids();
  // 2) Buren één keer per frame, op de voorspelde posities.
  let pairs = fluidPairs(s, H, L);
  // r64 (ChatGPT r51): optioneel stats.projMax = grootste verplaatsing sinds de burenbouw (projecties + klemmen), in m.
  const X0p = stats.projMax !== undefined ? Float64Array.from({ length: 3 * n }, (_, k) => k % 3 === 0 ? s.x[k / 3] : k % 3 === 1 ? s.y[(k - 1) / 3] : s.z[(k - 2) / 3]) : null;
  const lam = new Float64Array(n), G = new Float64Array(3 * n), den = new Float64Array(n);
  const dX = new Float64Array(3 * n);
  stats.coincident = 0; stats.maxC = [];
  const W0 = poly6(0, H);
  // 2b) Samenvallende deeltjes (ChatGPT r39): bij 2–5 duplicaten is C < 0, dus
  //     λ = 0 en de druk doet niets. Los van C: een kleine, begrensde,
  //     antisymmetrische, massagewogen scheiding, in positie EN in x0, zodat er
  //     geen snelheid ontstaat. Gemeld in stats.separated.
  stats.separated = 0;
  for (let p = 0; p < pairs.length; p += 2) {
    const a = pairs[p], b = pairs[p + 1];
    if (Math.hypot(wrap(s.x[a] - s.x[b], L), wrap(s.y[a] - s.y[b], L), wrap(s.z[a] - s.z[b], L)) >= 1e-9 * H) continue;
    const wa = invM[a], wb = invM[b]; if (wa + wb === 0) continue;
    const [ux, uy, uz] = pairDir(a, b), D = sep * H;
    const fa = wa / (wa + wb) * D, fb = wb / (wa + wb) * D;
    s.x[a] += fa * ux; s.y[a] += fa * uy; s.z[a] += fa * uz; x0[a] += fa * ux; y0[a] += fa * uy; z0[a] += fa * uz;
    s.x[b] -= fb * ux; s.y[b] -= fb * uy; s.z[b] -= fb * uz; x0[b] -= fb * ux; y0[b] -= fb * uy; z0[b] -= fb * uz;
    stats.separated++;
  }
  if (stats.separated) pairs = fluidPairs(s, H, L); // posities veranderd: lijst opnieuw (ChatGPT r40)
  let have = stats.checkMissed ? new Set(Array.from({ length: pairs.length / 2 }, (_, q) => pairs[2 * q] * n + pairs[2 * q + 1])) : null;
  const countMissed = () => { let m = 0; const now = fluidPairs(s, H, L); for (let p = 0; p < now.length; p += 2) if (!have.has(now[p] * n + now[p + 1])) m++; return m; };
  stats.missedPerEval = stats.missedPerEval ?? [];
  // Eén gather: dichtheid, G_i, noemer, paargradiënten g_ij en wandgradiënt.
  const gather = () => {
    const rho = new Float64Array(n); G.fill(0); den.fill(0);
    for (let i = 0; i < n; i++) rho[i] = s.volume[i] * W0;
    const gij = new Float64Array(pairs.length * 1.5), r2s = new Float64Array(pairs.length / 2);
    for (let p = 0; p < pairs.length; p += 2) {
      const a = pairs[p], b = pairs[p + 1], q = 3 * (p / 2);
      let dx = wrap(s.x[a] - s.x[b], L), dy = wrap(s.y[a] - s.y[b], L), dz = wrap(s.z[a] - s.z[b], L);
      const r2 = dx * dx + dy * dy + dz * dz, r = Math.sqrt(r2); r2s[p / 2] = r2;
      const w = poly6(r2, H);
      rho[a] += s.volume[b] * w; rho[b] += s.volume[a] * w;
      let ux, uy, uz, g;
      if (r < 1e-9 * H) { [ux, uy, uz] = pairDir(a, b); g = spikyGradMag(1e-9 * H, H); stats.coincident++; }
      else { ux = dx / r; uy = dy / r; uz = dz / r; g = params.gradPoly6 ? (r >= H ? 0 : (-945 / (32 * Math.PI * H ** 9)) * r * (H * H - r * r) ** 2) /* r70 (ChatGPT r57): afkappen bij H */ /* r69 (ChatGPT r55): consistente Poly6-afgeleide (ablatie) */ : spikyGradMag(r, H); }
      // g_ab = ∇_a W_ab = g(r)·r̂ (g < 0: dichtheid stijgt bij naderen).
      gij[q] = g * ux; gij[q + 1] = g * uy; gij[q + 2] = g * uz;
      for (let k = 0; k < 3; k++) { G[3 * a + k] += s.volume[b] * gij[q + k]; G[3 * b + k] -= s.volume[a] * gij[q + k]; }
      const g2 = g * g;
      den[a] += s.volume[b] * s.volume[b] * g2 * invM[b];
      den[b] += s.volume[a] * s.volume[a] * g2 * invM[a];
    }
    // Wanden als halfruimte met inclusie-exclusie bij hoeken (ChatGPT r40).
    const wallG = walls.length ? new Float64Array(3 * n) : null;
    const dens = walls.filter(w => !w.clampOnly);
    if (dens.length) for (let i = 0; i < n; i++) {
      if (!invM[i]) continue;
      const { v, g } = wallDensity(s.x[i], s.y[i], s.z[i], dens, H);
      if (v === 0) continue;
      rho[i] += params.rhoRel * v;
      for (let k = 0; k < 3; k++) { const d = params.rhoRel * g[k]; G[3 * i + k] += d; wallG[3 * i + k] += d; }
    }
    // Analytische blokken (r63): aparte gradiënt SG (3n) en per vlak SF (6 per deeltje per blok) voor de boeking.
    const SG = solids.length ? new Float64Array(3 * n) : null, SF = solids.length ? new Float64Array(6 * n * solids.length) : null;
    solids.forEach((so, m) => { for (let i = 0; i < n; i++) {
      if (!invM[i]) continue; const r = boxDensity(so.box, s.x[i], s.y[i], s.z[i], H); if (!r) continue;
      if (!Number.isFinite(r.v)) throw new Error('analytisch blok te dun voor H (meer dan 3 vlakken binnen H)');
      rho[i] += params.rhoRel * r.v;
      for (const [f, dd] of r.d) { const c = params.rhoRel * dd; SF[6 * (n * m + i) + f] += c; for (let k = 0; k < 3; k++) { G[3 * i + k] += c * BOX_N[f][k]; SG[3 * i + k] += c * BOX_N[f][k]; } }
    } });
    return { rho, gij, wallG, r2s, SG, SF };
  };
  // Verplaatsing uit een multiplier-VERANDERING dl (paren: twee termen; wand: één,
  // want de wand heeft geen eigen λ). Daarna meteen klemmen (ChatGPT r41: een
  // correctie kan weer achter de wand belanden vóór de volgende gather).
  const sc = params.scorr ? { k: params.scorr.k ?? 0.1, n: params.scorr.n ?? 4, d: params.scorr.d ?? H / 2, W0: poly6(((params.scorr.dq ?? 0.2) * H) ** 2, H) } : null;
  const CUT = stats.cut ?? null;
  const JF = stats.Jfixed ? (stats.Jfixed.fill(0), stats.Jfixed) : null; // Float64Array(3n), door de aanroeper gegeven
  const apply = (dl, gij, wallG, r2s, SG, SF) => {
    dX.fill(0);
    for (let p = 0; p < pairs.length; p += 2) {
      const a = pairs[p], b = pairs[p + 1], q = 3 * (p / 2);
      const f = dl[a] * s.volume[b] + dl[b] * s.volume[a];
      for (let k = 0; k < 3; k++) { dX[3 * a + k] += f * gij[q + k] * invM[a]; dX[3 * b + k] -= f * gij[q + k] * invM[b]; }
      // Directe impuls op vaste deeltjes (ChatGPT r44/r45): de tegenkracht van elk paar
      // water–vast, per vast deeltje (N·s). De aanroeper somt per object en neemt r × J voor het koppel.
      // r62 (ChatGPT r49): optionele snedeflux. stats.cut = { x, z0, z1, band, acc: Float64Array }: kracht (x) die water RECHTS
      // van het vlak x = cut.x via kruisende water–waterparen op water LINKS uitoefent, per hoogteband (middelpunt van het paar).
      // r63 (ChatGPT r50): het SNIJPUNT van de verbindingslijn met het vlak telt, niet het midden van het paar.
      if (CUT && invM[a] && invM[b] && (s.x[a] < CUT.x) !== (s.x[b] < CUT.x)) { const t = (CUT.x - s.x[a]) / (s.x[b] - s.x[a]), zc = s.z[a] + t * (s.z[b] - s.z[a]), yc = s.y[a] + t * (s.y[b] - s.y[a]);
        if (zc > CUT.z0 && zc < CUT.z1) { const L = s.x[a] < CUT.x ? 1 : -1, bi = Math.max(0, Math.min(CUT.acc.length - 1, Math.floor(yc / CUT.band))); CUT.acc[bi] += L * f * gij[q] / dt; } }
      if (JF && (invM[a] === 0) !== (invM[b] === 0)) { const sg = invM[a] === 0 ? 1 : -1, t = invM[a] === 0 ? a : b;
        for (let k = 0; k < 3; k++) JF[3 * t + k] += sg * f * gij[q + k] / dt; }
      // s_corr (PBF 2013, §4, tegen klonteren/trekinstabiliteit; Claude r48):
      // een kleine afstoting −k·d·(W/W(Δq))^n langs de verbindingslijn, massagewogen
      // en antisymmetrisch (impuls exact). Sterk bij dichte paren, ~0 op afstand d.
      if (sc) {
        const gx = gij[q], gy = gij[q + 1], gz = gij[q + 2], gm = Math.hypot(gx, gy, gz); if (gm === 0) continue;
        const w = poly6(r2s[p / 2], H) / sc.W0, mag = sc.k * sc.d * w ** sc.n, tw = invM[a] + invM[b]; if (!tw || mag === 0) continue;
        for (let k = 0; k < 3; k++) { const u = gij[q + k] / gm; dX[3 * a + k] -= mag * u * invM[a] / tw * 2; dX[3 * b + k] += mag * u * invM[b] / tw * 2; }
      }
    }
    if (wallG) for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const w = invM[i] * dl[i] * wallG[3 * i + k]; dX[3 * i + k] += w; stats.Jwall[k] += s.mass[i] * w / dt; if (JWI) JWI[3 * i + k] += s.mass[i] * w / dt; }
    if (SG) { for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) dX[3 * i + k] += invM[i] * dl[i] * SG[3 * i + k];
      solids.forEach((so, m) => { for (let i = 0; i < n; i++) { if (!dl[i]) continue; for (let f = 0; f < 6; f++) { const c = SF[6 * (n * m + i) + f]; if (!c) continue; for (let k = 0; k < 3; k++) so.J[3 * f + k] += dl[i] * c * BOX_N[f][k] / dt; so.probe?.(f, i, dl[i] * c / dt); } } }); } // m·invM = 1
    for (let i = 0; i < n; i++) { s.x[i] += dX[3 * i]; s.y[i] += dX[3 * i + 1]; s.z[i] += dX[3 * i + 2]; }
    for (const { n: [nx, ny, nz], o } of walls) for (let i = 0; i < n; i++) {
      if (!invM[i]) continue;
      const z = nx * s.x[i] + ny * s.y[i] + nz * s.z[i] - o;
      if (z < 0) { s.x[i] -= z * nx; s.y[i] -= z * ny; s.z[i] -= z * nz; const m = s.mass[i] / dt; stats.Jclamp[0] -= m * z * nx; stats.Jclamp[1] -= m * z * ny; stats.Jclamp[2] -= m * z * nz; stats.clamps++; if (JWI) { JWI[3 * i] -= m * z * nx; JWI[3 * i + 1] -= m * z * ny; JWI[3 * i + 2] -= m * z * nz; } }
    }
    clampSolids();
  };
  // Totale multiplier Λ_i ≤ 0 (ChatGPT r41: λ is een increment, geen druk).
  // Warme start: Λ uit de vorige stap, × (dt/dt_oud)² × β (β = params.warm, 0 = koud).
  // Geprojecteerd: Λ_nieuw = min(0, Λ − ω C/A) met GETEKENDE C, en alleen het verschil
  // toepassen. Zo wordt te veel (warme) druk weer teruggenomen; koud en C < 0 geeft 0.
  const beta = params.warm ?? 0, project = params.project ?? beta > 0; // warm ⇒ standaard geprojecteerd
  const Lam = new Float64Array(n);
  stats.clamps = 0; stats.warmGathers = 0;
  if (beta > 0 && s._pbfLam && s._pbfLam.length === n) {
    const sc = beta * (dt / s._pbfDt) ** 2;
    for (let i = 0; i < n; i++) Lam[i] = invM[i] ? sc * s._pbfLam[i] : 0;
    const { gij, wallG, r2s, SG, SF } = gather(); stats.warmGathers = 1; // extra gather: telt mee in de kosten
    apply(Lam, gij, wallG, r2s, SG, SF);
  }
  const dl = new Float64Array(n);
  // r65 (ChatGPT r51): params.rebuild = f → buren opnieuw zoeken vóór een iteratie als een deeltje sinds de
  // laatste burenbouw meer dan f·H is verplaatst (projecties + klemmen). Tegen de terugkoppeling van gemiste paren.
  let Xb = null;
  const snapB = () => { Xb = new Float64Array(3 * n); for (let i = 0; i < n; i++) { Xb[3 * i] = s.x[i]; Xb[3 * i + 1] = s.y[i]; Xb[3 * i + 2] = s.z[i]; } };
  if (params.rebuild) snapB();
  stats.rebuilds = stats.rebuilds ?? 0;
  for (let it = 0; it < iters; it++) {
    if (params.rebuild && it > 0) { const lim2 = (params.rebuild * H) ** 2; let far = false;
      for (let i = 0; i < n && !far; i++) if (invM[i] && (s.x[i] - Xb[3 * i]) ** 2 + (s.y[i] - Xb[3 * i + 1]) ** 2 + (s.z[i] - Xb[3 * i + 2]) ** 2 > lim2) far = true;
      if (far) { pairs = fluidPairs(s, H, L); snapB(); stats.rebuilds++; if (have) have = new Set(Array.from({ length: pairs.length / 2 }, (_, q) => pairs[2 * q] * n + pairs[2 * q + 1])); } }
    if (have && it > 0) stats.missedPerEval.push(countMissed());
    const { rho, gij, wallG, r2s, SG, SF } = gather();
    let maxC = 0;
    for (let i = 0; i < n; i++) {
      if (!invM[i]) { dl[i] = 0; continue; }
      const C = rho[i] / params.rhoRel - 1; // getekend
      maxC = Math.max(maxC, C);
      const Gi2 = G[3 * i] ** 2 + G[3 * i + 1] ** 2 + G[3 * i + 2] ** 2;
      const A = Gi2 * invM[i] + den[i] + eps;
      // project = false (standaard, zoals r38–r44): alleen compressie, nooit terugnemen.
      const nl = project ? Math.min(0, Lam[i] - omega * C / A) : Lam[i] - omega * Math.max(C, 0) / A;
      dl[i] = nl - Lam[i]; Lam[i] = nl;
    }
    stats.maxC.push(maxC);
    apply(dl, gij, wallG, r2s, SG, SF);
    if (params.coarse) coarseCorrection(s, rho, invM, params, walls, H, stats);
  }
  s._pbfLam = Lam; s._pbfDt = dt;
  // 4) Vloer (een rand: breekt de impuls bewust, de vloer duwt terug).
  if (floor !== undefined) for (let i = 0; i < n; i++) if (invM[i] && s.y[i] < floor) { stats.Jclamp[1] += s.mass[i] * (floor - s.y[i]) / dt; s.y[i] = floor; }
  // Wanden klemmen: n·x ≥ o (de wand duwt terug; geen impulsbehoud, bewust).
  for (const { n: [nx, ny, nz], o } of walls) for (let i = 0; i < n; i++) {
    if (!invM[i]) continue;
    const z = nx * s.x[i] + ny * s.y[i] + nz * s.z[i] - o;
    if (z < 0) { s.x[i] -= z * nx; s.y[i] -= z * ny; s.z[i] -= z * nz; const m = s.mass[i] / dt; stats.Jclamp[0] -= m * z * nx; stats.Jclamp[1] -= m * z * ny; stats.Jclamp[2] -= m * z * nz; if (JWI) { JWI[3 * i] -= m * z * nx; JWI[3 * i + 1] -= m * z * ny; JWI[3 * i + 2] -= m * z * nz; } }
  }
  clampSolids();
  if (X0p) { let m = 0; for (let i = 0; i < n; i++) if (invM[i]) m = Math.max(m, Math.hypot(s.x[i] - X0p[3 * i], s.y[i] - X0p[3 * i + 1], s.z[i] - X0p[3 * i + 2])); stats.projMax = Math.max(stats.projMax, m); }
  // Eindtelling gemiste paren, NA de klemming (ChatGPT r39).
  if (have) stats.missed = (stats.missed ?? 0) + countMissed();
  // 5) Snelheid uit de verplaatsing (minimum-image bij een periodieke doos).
  for (let i = 0; i < n; i++) {
    // Werkelijke verplaatsing, NIET minimum-image (ChatGPT r38: bij 30 m/s in een
    // doos van 0,8 m gaf wrap −18 m/s). De posities worden pas hierna in de doos teruggezet.
    s.vx[i] = (s.x[i] - x0[i]) / dt; s.vy[i] = (s.y[i] - y0[i]) / dt; s.vz[i] = (s.z[i] - z0[i]) / dt;
  }
  // r69 (ChatGPT r53/r55): divergentiestap (goedkope vorm). Eén compressie-only dichtheidsprojectie op de
  // naar x + v·dt geëxtrapoleerde posities; de correctie wordt een snelheidscorrectie Δv = Δx/dt, de posities blijven.
  // Dat begrenst de voorspelde compressiesnelheid (Dρ/Dt > 0) zonder kunstmatige trek aan het vrije oppervlak.
  if (params.divStep) { const S = new Float64Array(3 * n);
    for (let i = 0; i < n; i++) { S[3 * i] = s.x[i]; S[3 * i + 1] = s.y[i]; S[3 * i + 2] = s.z[i]; if (invM[i]) { s.x[i] += s.vx[i] * dt; s.y[i] += s.vy[i] * dt; s.z[i] += s.vz[i] * dt; } }
    const E = new Float64Array(3 * n); for (let i = 0; i < n; i++) { E[3 * i] = s.x[i]; E[3 * i + 1] = s.y[i]; E[3 * i + 2] = s.z[i]; }
    const { rho, gij, wallG, r2s, SG, SF } = gather(); let maxCd = 0;
    for (let i = 0; i < n; i++) { if (!invM[i]) { dl[i] = 0; continue; } const C = rho[i] / params.rhoRel - 1; maxCd = Math.max(maxCd, C);
      const A = (G[3 * i] ** 2 + G[3 * i + 1] ** 2 + G[3 * i + 2] ** 2) * invM[i] + den[i] + eps; dl[i] = -omega * Math.max(C, 0) / A; }
    apply(dl, gij, wallG, r2s, SG, SF); stats.maxCdiv = maxCd;
    for (let i = 0; i < n; i++) { if (invM[i]) { s.vx[i] += (s.x[i] - E[3 * i]) / dt; s.vy[i] += (s.y[i] - E[3 * i + 1]) / dt; s.vz[i] += (s.z[i] - E[3 * i + 2]) / dt; }
      s.x[i] = S[3 * i]; s.y[i] = S[3 * i + 1]; s.z[i] = S[3 * i + 2]; } }
  // 6) XSPH-snelheidsfilter (Claude r47, vorm van ChatGPT r43): symmetrisch, uit een
  //    BEVROREN snelheidsbuffer, op de echte eindburen (verse lijst: één gather extra).
  //    J_ij = c·m_i·m_j·W_ij/ρ0·(v_j − v_i); +J bij i, −J bij j → totale impuls exact.
  //    Met Σ_j c·m_j·W_ij/ρ0 ≤ 1 is het een convexe middeling: E_kin kan niet stijgen.
  //    xsphRadial: alleen de component langs r̂_ij (geen intern koppel, behoudt
  //    draaiing beter). c is per stap; voor gelijke demping per seconde: c/sub.
  const c = params.xsph ?? 0;
  if (c > 0) {
    const rho0 = params.rho0 ?? s.mass[0] / s.volume[0];
    const fp = fluidPairs(s, H, L), V = [Float64Array.from(s.vx), Float64Array.from(s.vy), Float64Array.from(s.vz)];
    const dv = new Float64Array(3 * n);
    for (let p = 0; p < fp.length; p += 2) {
      const a = fp[p], b = fp[p + 1];
      if (!invM[a] && !invM[b]) continue;
      const dx = wrap(s.x[a] - s.x[b], L), dy = wrap(s.y[a] - s.y[b], L), dz = wrap(s.z[a] - s.z[b], L);
      const r2 = dx * dx + dy * dy + dz * dz, k = c * s.mass[a] * s.mass[b] * poly6(r2, H) / rho0;
      let jx = k * (V[0][b] - V[0][a]), jy = k * (V[1][b] - V[1][a]), jz = k * (V[2][b] - V[2][a]);
      if (params.xsphRadial && r2 > 0) { const r = Math.sqrt(r2), ux = dx / r, uy = dy / r, uz = dz / r, pr = jx * ux + jy * uy + jz * uz; jx = pr * ux; jy = pr * uy; jz = pr * uz; }
      dv[3 * a] += jx * invM[a]; dv[3 * a + 1] += jy * invM[a]; dv[3 * a + 2] += jz * invM[a];
      dv[3 * b] -= jx * invM[b]; dv[3 * b + 1] -= jy * invM[b]; dv[3 * b + 2] -= jz * invM[b];
    }
    for (let i = 0; i < n; i++) { s.vx[i] += dv[3 * i]; s.vy[i] += dv[3 * i + 1]; s.vz[i] += dv[3 * i + 2]; }
  }
  if (L) for (let i = 0; i < n; i++) { s.x[i] -= L * Math.floor(s.x[i] / L); s.y[i] -= L * Math.floor(s.y[i] / L); s.z[i] -= L * Math.floor(s.z[i] / L); }
  return stats;
}
