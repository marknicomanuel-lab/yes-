// walltab.js — opzoektabellen voor de hoekcorrectie op de GPU (Claude r56).
// Φ₂ en Φ₃ hangen alleen af van a/H, b/H (, c/H); afgeleiden schalen met 1/H.
// Argumenten buiten [−H, H] klemmen is exact: bij a ≤ −H telt de hele u-richting mee
// (Φ₂(−H, b) = Φ(b)), bij a ≥ H is alles 0, en ∂/∂a is aan beide randen 0.
// De afgeleiden komen uit een EIGEN tabel (exacte integraal), niet uit het verschil van
// de Φ-tabel: zo blijft de gradiënt continu (r42: een geknikte gradiënt ontplofte).
// Symmetrie: Φ₂(a,b) = Φ₂(b,a), dus ∂/∂b = D₂(b,a); Φ₃ symmetrisch, ∂/∂b = D₃(b,a,c) enz.
import { wallPhi2, wallPhi2da, wallPhi3, wallPhi3da } from '../code/pbf.js';
export const N2 = 129, N3 = 33;
export function buildTables() {
  const H = 1, t = new Float32Array(2 * N2 * N2 + 2 * N3 ** 3), at = (k, N) => -1 + 2 * k / (N - 1);
  for (let j = 0; j < N2; j++) for (let i = 0; i < N2; i++) { t[j * N2 + i] = wallPhi2(at(i, N2), at(j, N2), H); t[N2 * N2 + j * N2 + i] = wallPhi2da(at(i, N2), at(j, N2), H); }
  const o = 2 * N2 * N2, M = N3 ** 3;
  for (let k = 0; k < N3; k++) for (let j = 0; j < N3; j++) for (let i = 0; i < N3; i++) {
    const q = (k * N3 + j) * N3 + i; t[o + q] = wallPhi3(at(i, N3), at(j, N3), at(k, N3), H); t[o + M + q] = wallPhi3da(at(i, N3), at(j, N3), at(k, N3), H);
  }
  return t;
}
// Zelfde interpolatie als de shader (voor de toets op de CPU).
const idx = (a, N) => { const u = (Math.min(Math.max(a, -1), 1) + 1) / 2 * (N - 1), i = Math.min(Math.floor(u), N - 2); return [i, u - i]; };
export function lerp2(t, off, a, b) { const [i, fi] = idx(a, N2), [j, fj] = idx(b, N2), g = (x, y) => t[off + y * N2 + x];
  return (g(i, j) * (1 - fi) + g(i + 1, j) * fi) * (1 - fj) + (g(i, j + 1) * (1 - fi) + g(i + 1, j + 1) * fi) * fj; }
export function lerp3(t, off, a, b, c) { const [i, fi] = idx(a, N3), [j, fj] = idx(b, N3), [k, fk] = idx(c, N3), g = (x, y, z) => t[off + (z * N3 + y) * N3 + x];
  const l = (y, z) => g(i, y, z) * (1 - fi) + g(i + 1, y, z) * fi;
  return (l(j, k) * (1 - fj) + l(j + 1, k) * fj) * (1 - fk) + (l(j, k + 1) * (1 - fj) + l(j + 1, k + 1) * fj) * fk; }
